import _ from "lodash";
import { SharingSetting } from "../../domain/common/entities/SharingSetting";
import { StorageClient } from "../../domain/storage/repositories/StorageClient";
import { Store, StoreData } from "../../domain/stores/entities/Store";
import { StoreRepository } from "../../domain/stores/repositories/StoreRepository";
import { StorageClientFactory } from "../config/StorageClientFactory";
import { D2ObjectSharing, D2Route } from "../instance/D2Route";
import { RoutesD2Api } from "../routes/RoutesD2Api";
import { Namespace } from "../storage/Namespaces";
import { buildGithubStoreRoute, buildStoreRouteSharing } from "./StoreRoute";

/**
 * The token, the sharing and the creator of a store live only in its DHIS2 Route, never in the data store.
 * Stores saved by older versions may still carry it, so it is dropped on every read and write.
 */
export class StoreD2ApiRepository implements StoreRepository {
    constructor(private storageClientFactory: StorageClientFactory, private routes: RoutesD2Api) {}

    public async list(): Promise<Store[]> {
        const [stores, routes] = await Promise.all([this.listActive(), this.routes.list()]);
        const routesById = _.keyBy(routes, "id");

        return stores.map(store => this.withRouteSharing(store, routesById[store.id]));
    }

    public async getById(id: string): Promise<Store | undefined> {
        const [stores, route] = await Promise.all([this.listAll(), this.routes.get(id)]);
        const store = stores.find(store => store.id === id);

        return store ? this.withRouteSharing(store, route) : undefined;
    }

    public async delete(id: string): Promise<boolean> {
        const storageClient = await this.getStorageClient();

        const store = await storageClient.getObjectInCollection<StoreData>(Namespace.STORES, id);
        if (!store) return false;

        await this.routes.delete(id);

        await storageClient.saveObjectInCollection(Namespace.STORES, {
            ..._.omit(store, "token"),
            deleted: true,
        });

        return true;
    }

    // The route is written first, so a failure leaves no store without its token or its sharing.
    // Without a token the route is never updated: that would wipe the stored secret. Only its sharing is written.
    public async save(store: Store): Promise<void> {
        if (store.token) await this.saveRoute(store, store.token);
        else await this.saveSharing(store);

        const storageClient = await this.getStorageClient();
        await storageClient.saveObjectInCollection(Namespace.STORES, this.toStoredData(store));
    }

    public async getDefault(): Promise<Store | undefined> {
        const stores = await this.list();
        return stores.find(store => store.default);
    }

    public async setDefault(id: string): Promise<void> {
        const stores = await this.listActive();
        const newStores = stores.map(store => this.toStoredData(store.withDefault(store.id === id)));

        const storageClient = await this.getStorageClient();
        await storageClient.saveObject(Namespace.STORES, newStores);
    }

    // The sharing and the creator of a store belong to its route, so they are never persisted in the data store
    private toStoredData(store: Store): StoreData {
        return _.pick(store.toData(), ["id", "account", "repository", "branch", "basePath", "default", "deleted"]);
    }

    private async saveRoute(store: Store, token: string): Promise<void> {
        const current = (await this.routes.get(store.id))?.sharing;

        await this.routes.upsert(buildGithubStoreRoute(store, token, buildStoreRouteSharing(store, current)));
    }

    // Only written when it changes: editing a store must not require permission to share it
    private async saveSharing(store: Store): Promise<void> {
        const current = (await this.routes.get(store.id))?.sharing;
        if (!current) return;

        const sharing = buildStoreRouteSharing(store, current);
        if (!this.hasSameAccesses(current, sharing)) await this.routes.saveSharing(store.id, sharing);
    }

    // Names and order are only informative: what counts is who has which access
    private hasSameAccesses(first: D2ObjectSharing, second: D2ObjectSharing): boolean {
        const accesses = (entries: Record<string, SharingSetting>) => _.mapValues(entries, ({ access }) => access);
        const summary = ({ public: publicAccess, users, userGroups }: D2ObjectSharing) => ({
            publicAccess,
            users: accesses(users),
            userGroups: accesses(userGroups),
        });

        return _.isEqual(summary(first), summary(second));
    }

    // A store whose route does not exist, or cannot be seen by the user, has no known sharing
    private withRouteSharing(store: Store, route: D2Route | undefined): Store {
        if (!route) return store;

        return Store.restore({
            ...store.toData(),
            publicAccess: route.sharing.public,
            userAccesses: Object.values(route.sharing.users),
            userGroupAccesses: Object.values(route.sharing.userGroups),
            user: route.user,
        });
    }

    private async listActive(): Promise<Store[]> {
        const stores = await this.listAll();
        return stores.filter(store => !store.deleted);
    }

    private async listAll(): Promise<Store[]> {
        const storageClient = await this.getStorageClient();
        const stores = await storageClient.listObjectsInCollection<StoreData>(Namespace.STORES);
        return stores.map(store => Store.restore(store));
    }

    private getStorageClient(): Promise<StorageClient> {
        return this.storageClientFactory.getStorageClientPromise();
    }
}
