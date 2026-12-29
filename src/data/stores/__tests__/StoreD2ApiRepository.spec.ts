import { Response, Server } from "miragejs";
import { afterEach, describe, expect, it } from "vitest";
import { Instance } from "../../../domain/instance/entities/Instance";
import { Store, StoreData } from "../../../domain/stores/entities/Store";
import { getD2APiFromInstance } from "../../../utils/d2-utils";
import { startDhis } from "../../../utils/dhisServer";
import { StorageClientFactory } from "../../config/StorageClientFactory";
import { RoutesD2Api } from "../../routes/RoutesD2Api";
import { StoreD2ApiRepository } from "../StoreD2ApiRepository";
import { buildGithubStoreRoute } from "../StoreRoute";

const localInstance = Instance.build({ url: "http://origin.test", name: "Local", type: "local" });

const storeData: StoreData = { id: "store01", account: "EyeSeeTea", repository: "metadata-store", default: false };
const store = Store.restore(storeData);
const legacyStoreData: StoreData = { ...storeData, token: "ghp_legacy" };

const withToken = (token: string) => Store.createExisting({ ...storeData, token }).getOrThrow();

const routeAccesses = {
    publicAccess: "--------",
    userAccesses: [{ id: "user01", displayName: "User", access: "r-------" }],
    userGroupAccesses: [],
};

const newAccesses = {
    publicAccess: "r-------",
    userAccesses: [],
    userGroupAccesses: [{ id: "group01", displayName: "Group", access: "rw------" }],
};

const creator = { id: "admin01", name: "Admin" };

const sharedRoute = {
    ...buildGithubStoreRoute(store, "ghp_old"),
    user: creator,
    sharing: {
        external: false,
        owner: "admin01",
        public: "--------",
        users: { user01: { id: "user01", displayName: "User", access: "r-------" } },
        userGroups: {},
    },
};

describe("StoreD2ApiRepository", () => {
    const servers: Server[] = [];

    afterEach(() => servers.splice(0).forEach(server => server.shutdown()));

    describe("reading", () => {
        it("returns the stores without the token stored by older versions", async () => {
            const { repository } = givenAStoreRepository({ storedStores: [legacyStoreData] });

            expect(await repository.list()).toEqual([store]);
            expect(await repository.getById("store01")).toEqual(store);
        });
    });

    describe("reading the sharing and the creator", () => {
        it("should return each store with the sharing and the creator of its own route", async () => {
            const withoutRoute: StoreData = { ...storeData, id: "store02" };
            const { repository } = givenAStoreRepository({
                storedStores: [withoutRoute, storeData],
                routes: [sharedRoute],
            });

            const shared = Store.restore({ ...storeData, ...routeAccesses, user: creator });
            expect(await repository.list()).toEqual([Store.restore(withoutRoute), shared]);
            expect(await repository.getById("store01")).toEqual(shared);
        });
    });

    describe("saving the sharing", () => {
        it("should write only the sharing of the route when it changes without a new token", async () => {
            const { repository, writes, savedSharings } = givenAStoreRepository({ routes: [sharedRoute] });

            await repository.save(Store.restore({ ...storeData, ...newAccesses }));

            expect(writes).toEqual(["sharing POST store01", `datastore save ${JSON.stringify(storeData)}`]);
            expect(savedSharings).toEqual([{ ...newAccesses, externalAccess: false }]);
        });

        it("should not persist the creator in the data store", async () => {
            const { repository, writes } = givenAStoreRepository({ routes: [sharedRoute] });

            await repository.save(Store.restore({ ...storeData, ...routeAccesses, user: creator }));

            expect(writes).toEqual([`datastore save ${JSON.stringify(storeData)}`]);
        });

        it("should not write the sharing when nobody gains or loses access", async () => {
            const { repository, writes } = givenAStoreRepository({ routes: [sharedRoute] });
            const renamedUser = { id: "user01", displayName: "Renamed", access: "r-------" };

            await repository.save(Store.restore({ ...storeData, ...routeAccesses, userAccesses: [renamedUser] }));

            expect(writes).toEqual([`datastore save ${JSON.stringify(storeData)}`]);
        });

        it("should give the route the sharing of the store when the token is replaced", async () => {
            const { repository, updatedRoutes } = givenAStoreRepository({ routes: [sharedRoute] });
            const sharedStore = Store.createExisting({ ...storeData, ...newAccesses, token: "ghp_new" }).getOrThrow();

            await repository.save(sharedStore);

            expect(updatedRoutes[0]).toMatchObject({
                sharing: {
                    owner: "admin01",
                    public: "r-------",
                    users: {},
                    userGroups: { group01: { id: "group01", access: "rw------" } },
                },
            });
        });

        it("should not save the store when its sharing cannot be written", async () => {
            const { repository, writes } = givenAStoreRepository({ routes: [sharedRoute], failingRouteWrites: true });

            await expect(repository.save(Store.restore({ ...storeData, ...newAccesses }))).rejects.toThrow();

            expect(writes).toEqual(["sharing POST store01"]);
        });
    });

    describe("save", () => {
        it("does not persist the token in the data store", async () => {
            const { repository, writes } = givenAStoreRepository();

            await repository.save(withToken("ghp_legacy"));

            expect(writes).toContain(`datastore save ${JSON.stringify(storeData)}`);
        });

        it("should save the store in the data store without its sharing", async () => {
            const { repository, writes } = givenAStoreRepository();
            const sharedStore = Store.restore({
                ...storeData,
                publicAccess: "r-------",
                userAccesses: [],
                userGroupAccesses: [],
            });

            await repository.save(sharedStore);

            expect(writes).toEqual([`datastore save ${JSON.stringify(storeData)}`]);
        });

        it("creates a private route that carries the token, before saving the store", async () => {
            const { repository, writes, postedRoutes } = givenAStoreRepository();

            await repository.save(withToken("ghp_new"));

            expect(writes).toEqual(["route POST store01", `datastore save ${JSON.stringify(storeData)}`]);
            expect(postedRoutes).toEqual([buildGithubStoreRoute(store, "ghp_new")]);
        });

        it("keeps the sharing of an existing route when the token is replaced", async () => {
            const { repository, writes, updatedRoutes } = givenAStoreRepository({ routes: [sharedRoute] });

            await repository.save(withToken("ghp_new"));

            expect(writes[0]).toBe("route PUT store01");
            expect(updatedRoutes[0]).toMatchObject({
                auth: { type: "api-headers", headers: { Authorization: "Bearer ghp_new" } },
                sharing: sharedRoute.sharing,
            });
        });

        it("leaves the route alone when the store has no token", async () => {
            const { repository, writes } = givenAStoreRepository({ routes: [sharedRoute] });

            await repository.save(store);

            expect(writes).toEqual([`datastore save ${JSON.stringify(storeData)}`]);
        });

        it("does not save the store when its route cannot be written", async () => {
            const { repository, writes } = givenAStoreRepository({ failingRouteWrites: true });

            await expect(repository.save(withToken("ghp_new"))).rejects.toThrow();

            expect(writes).toEqual(["route POST store01"]);
        });
    });

    describe("delete", () => {
        it("deletes the route before marking the store as deleted", async () => {
            const { repository, writes } = givenAStoreRepository({ storedStores: [storeData], routes: [sharedRoute] });

            const deleted = await repository.delete("store01");

            expect(deleted).toBe(true);
            expect(writes).toEqual([
                "route DELETE store01",
                `datastore save ${JSON.stringify({ ...storeData, deleted: true })}`,
            ]);
        });

        it("keeps the store when its route cannot be deleted", async () => {
            const { repository, writes } = givenAStoreRepository({
                storedStores: [storeData],
                routes: [sharedRoute],
                failingRouteWrites: true,
            });

            await expect(repository.delete("store01")).rejects.toThrow();

            expect(writes).toEqual(["route DELETE store01"]);
        });

        it("does nothing for an unknown store", async () => {
            const { repository, writes } = givenAStoreRepository({ routes: [sharedRoute] });

            expect(await repository.delete("store01")).toBe(false);
            expect(writes).toEqual([]);
        });
    });

    describe("setDefault", () => {
        it("should mark only that store as default, without saving tokens or sharing", async () => {
            const other: StoreData = { ...storeData, id: "store02", default: true, token: "ghp_legacy" };
            const { repository, writes } = givenAStoreRepository({
                storedStores: [storeData, other],
                routes: [sharedRoute],
            });

            await repository.setDefault("store01");

            expect(writes).toEqual([
                `datastore saveObject ${JSON.stringify([
                    { ...storeData, default: true },
                    { ...storeData, id: "store02", default: false },
                ])}`,
            ]);
        });
    });

    function givenAStoreRepository(
        options: { storedStores?: StoreData[]; routes?: typeof sharedRoute[]; failingRouteWrites?: boolean } = {}
    ) {
        const { storedStores = [], routes = [], failingRouteWrites = false } = options;
        const writes: string[] = [];
        const postedRoutes: unknown[] = [];
        const updatedRoutes: unknown[] = [];
        const savedSharings: unknown[] = [];

        const server = startDhis({ urlPrefix: localInstance.url });
        servers.push(server);

        server.get("/routes", async (_schema, request) => {
            const wantedId = String(request.queryParams.filter ?? "").replace("id:eq:", "");
            return { routes: routes.filter(route => !wantedId || route.id === wantedId) };
        });
        server.post("/routes", async (_schema, request) => {
            const route = JSON.parse(request.requestBody);
            writes.push(`route POST ${route.id}`);
            postedRoutes.push(route);
            return failingRouteWrites ? new Response(500, {}, { status: "ERROR" }) : { status: "OK" };
        });
        server.put("/routes/:id", async (_schema, request) => {
            writes.push(`route PUT ${request.params.id}`);
            updatedRoutes.push(JSON.parse(request.requestBody));
            return { status: "OK" };
        });
        server.delete("/routes/:id", async (_schema, request) => {
            writes.push(`route DELETE ${request.params.id}`);
            return failingRouteWrites ? new Response(500, {}, { status: "ERROR" }) : { status: "OK" };
        });

        server.post("/sharing", async (_schema, request) => {
            writes.push(`sharing POST ${request.queryParams.id}`);
            savedSharings.push(JSON.parse(request.requestBody).object);
            return failingRouteWrites ? new Response(500, {}, { status: "ERROR" }) : { status: "OK" };
        });

        const storageClientFactory = {
            getStorageClientPromise: async () => ({
                listObjectsInCollection: async () => storedStores,
                getObjectInCollection: async (_key: string, id: string) => storedStores.find(s => s.id === id),
                saveObject: async (_key: string, element: StoreData[]) => {
                    writes.push(`datastore saveObject ${JSON.stringify(element)}`);
                },
                saveObjectInCollection: async (_key: string, element: StoreData) => {
                    writes.push(`datastore save ${JSON.stringify(element)}`);
                },
            }),
        } as unknown as StorageClientFactory;

        const repository = new StoreD2ApiRepository(
            storageClientFactory,
            new RoutesD2Api(getD2APiFromInstance(localInstance))
        );

        return { repository, writes, postedRoutes, updatedRoutes, savedSharings };
    }
});
