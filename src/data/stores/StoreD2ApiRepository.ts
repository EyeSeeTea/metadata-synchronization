import _ from "lodash";
import { StorageClient } from "../../domain/storage/repositories/StorageClient";
import { Store, StoreData } from "../../domain/stores/entities/Store";
import { StoreRepository } from "../../domain/stores/repositories/StoreRepository";
import { StorageClientFactory } from "../config/StorageClientFactory";
import { RoutesD2Api } from "../routes/RoutesD2Api";
import { Namespace } from "../storage/Namespaces";
import { buildGithubStoreRoute } from "./StoreRoute";

/**
 * The token of a store lives only in its DHIS2 Route, never in the data store.
 * Stores saved by older versions may still carry it, so it is dropped on every read and write.
 */
export class StoreD2ApiRepository implements StoreRepository {
    constructor(private storageClientFactory: StorageClientFactory, private routes: RoutesD2Api) {}

    public async list(): Promise<Store[]> {
        const stores = await this.listAll();
        return stores.filter(store => !store.deleted);
    }

    public async getById(id: string): Promise<Store | undefined> {
        const stores = await this.listAll();
        return stores.find(store => store.id === id);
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

    // A store with a token also writes its route first, so a failure leaves no store without its token.
    // Without a token the route is left alone: updating it without its auth would wipe the stored secret.
    public async save(store: Store): Promise<void> {
        if (store.token) await this.saveRoute(store, store.token);

        const storageClient = await this.getStorageClient();
        await storageClient.saveObjectInCollection(Namespace.STORES, this.toStoredData(store));
    }

    public async getDefault(): Promise<Store | undefined> {
        const stores = await this.list();
        return stores.find(store => store.default);
    }

    public async setDefault(id: string): Promise<void> {
        const stores = await this.list();
        const newStores = stores.map(store => this.toStoredData(store.withDefault(store.id === id)));

        const storageClient = await this.getStorageClient();
        await storageClient.saveObject(Namespace.STORES, newStores);
    }

    // The sharing of a store belongs to its route, so it is never persisted in the data store
    private toStoredData(store: Store): StoreData {
        return _.pick(store.toData(), ["id", "account", "repository", "branch", "basePath", "default", "deleted"]);
    }

    private async saveRoute(store: Store, token: string): Promise<void> {
        const existingRoute = await this.routes.get(store.id);
        const route = buildGithubStoreRoute(store, token);

        // Keep the sharing an administrator may have set on the route
        await this.routes.upsert(existingRoute ? { ...route, sharing: existingRoute.sharing } : route);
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
