import { Response, Server } from "miragejs";
import { afterEach, describe, expect, it } from "vitest";
import { Instance } from "../../../../domain/instance/entities/Instance";
import { StoreData } from "../../../../domain/stores/entities/Store";
import { startDhis } from "../../../../utils/dhisServer";
import { D2Route } from "../../../instance/D2Route";
import { Namespace } from "../../../storage/Namespaces";
import { migrate } from "../17.stores-as-routes";
import { InMemoryAppStorage } from "./InMemoryAppStorage";

const baseUrl = "http://origin.test";
const fakeToken = "fake-token";
const otherToken = "other-token";
const localInstance = Instance.build({ url: baseUrl, name: "Local", version: "2.43", type: "local" });

const store: StoreData = { id: "store1", account: "account", repository: "repository", default: true };
const otherStore: StoreData = { id: "store2", account: "account", repository: "other", default: false };

type Write = { method: "POST" | "PUT"; id?: string; route: D2Route };

describe("migration 17: stores as routes", () => {
    const servers: Server[] = [];

    afterEach(() => servers.splice(0).forEach(server => server.shutdown()));

    it("creates a route with the token of each store and saves the stores without it", async () => {
        const storage = givenStorage([
            { ...store, token: fakeToken },
            { ...otherStore, token: otherToken },
        ]);
        const { writes } = givenADhis([]);

        await runMigration(storage);

        expect(writes.map(({ method, route }) => [method, route.id])).toEqual([
            ["POST", "store1"],
            ["POST", "store2"],
        ]);
        expect(writes.map(({ route }) => route.auth)).toEqual([
            { type: "api-headers", headers: { Authorization: `Bearer ${fakeToken}` } },
            { type: "api-headers", headers: { Authorization: `Bearer ${otherToken}` } },
        ]);
        expect(await storedStores(storage)).toEqual([store, otherStore]);
    });

    it("updates the route that already exists and keeps its sharing", async () => {
        const storage = givenStorage([{ ...store, token: fakeToken }]);
        const sharing = { external: false, owner: "user1", public: "r-------", users: {}, userGroups: {} };
        const { writes } = givenADhis([{ id: "store1", sharing }]);

        await runMigration(storage);

        expect(writes.map(({ method, id }) => [method, id])).toEqual([["PUT", "store1"]]);
        expect(writes[0]?.route.sharing).toEqual(sharing);
    });

    it("drops the token of a deleted store without creating a route", async () => {
        const deletedStore = { ...otherStore, deleted: true };
        const storage = givenStorage([
            { ...store, token: fakeToken },
            { ...deletedStore, token: otherToken },
        ]);
        const { writes } = givenADhis([]);

        await runMigration(storage);

        expect(writes.map(({ route }) => route.id)).toEqual(["store1"]);
        expect(await storedStores(storage)).toEqual([store, deletedStore]);
    });

    it("leaves the stores untouched when a route cannot be written", async () => {
        const stores = [
            { ...store, token: fakeToken },
            { ...otherStore, token: otherToken },
        ];
        const storage = givenStorage(stores);
        givenADhis([], { failingRouteId: "store2" });

        await expect(runMigration(storage)).rejects.toThrow();

        expect(await storedStores(storage)).toEqual(stores);
    });

    it("does nothing when no store has a token", async () => {
        const storage = givenStorage([store]);
        const { writes } = givenADhis([]);

        await runMigration(storage);

        expect(writes).toEqual([]);
        expect(await storedStores(storage)).toEqual([store]);
    });

    it("does nothing when there are no stores", async () => {
        const storage = new InMemoryAppStorage({});
        const { writes } = givenADhis([]);

        await runMigration(storage);

        expect(writes).toEqual([]);
        expect(storage.keys).toEqual([]);
    });

    it("removes the token from the origin of the saved reports and keeps the rest", async () => {
        const storage = givenStorage([{ ...store, token: fakeToken }], {
            "history-report1": [resultWithOrigin({ ...store, token: fakeToken })],
        });
        givenADhis([]);

        await runMigration(storage);

        expect(await storage.get("history-report1")).toEqual([resultWithOrigin(store)]);
    });

    it("leaves the reports without a token as they are", async () => {
        const instanceOrigin = { id: "instance1", name: "Instance" };
        const withoutOrigin = { status: "SUCCESS", instance: { id: "instance2", name: "Instance 2" } };
        const reports = {
            "history-report1": [resultWithOrigin(instanceOrigin), withoutOrigin],
            "history-report2": [resultWithOrigin(store)],
        };
        const storage = givenStorage([store], reports);
        givenADhis([]);

        await runMigration(storage);

        expect(await storage.get("history-report1")).toEqual(reports["history-report1"]);
        expect(await storage.get("history-report2")).toEqual(reports["history-report2"]);
    });

    it("cleans the reports even when the stores no longer have a token", async () => {
        const storage = givenStorage([store], {
            "history-report1": [resultWithOrigin({ ...store, token: fakeToken })],
        });
        givenADhis([]);

        await runMigration(storage);

        expect(await storage.get("history-report1")).toEqual([resultWithOrigin(store)]);
    });

    it("keeps the reports untouched when a route cannot be written", async () => {
        const reports = { "history-report1": [resultWithOrigin({ ...store, token: fakeToken })] };
        const storage = givenStorage([{ ...store, token: fakeToken }], reports);
        givenADhis([], { failingRouteId: "store1" });

        await expect(runMigration(storage)).rejects.toThrow();

        expect(await storage.get("history-report1")).toEqual(reports["history-report1"]);
    });

    function resultWithOrigin(origin: object): object {
        return { status: "SUCCESS", instance: { id: "instance1", name: "Instance" }, origin };
    }

    function runMigration(storage: InMemoryAppStorage): Promise<void> {
        return migrate(storage, () => {}, { localInstance });
    }

    function givenStorage(stores: StoreData[], otherKeys: Record<string, object> = {}): InMemoryAppStorage {
        return new InMemoryAppStorage({ [Namespace.STORES]: stores, ...otherKeys });
    }

    async function storedStores(storage: InMemoryAppStorage): Promise<StoreData[] | undefined> {
        return storage.get<StoreData[]>(Namespace.STORES);
    }

    function givenADhis(
        storedRoutes: Array<Pick<D2Route, "id"> & Partial<D2Route>>,
        options: { failingRouteId?: string } = {}
    ) {
        const writes: Write[] = [];
        const server = startDhis({ urlPrefix: baseUrl, timing: 0 });
        servers.push(server);

        server.get("/routes", async (_schema, request) => {
            const wantedId = String(request.queryParams.filter ?? "").replace("id:eq:", "");
            return { routes: storedRoutes.filter(stored => !wantedId || stored.id === wantedId) };
        });
        server.post("/routes", async (_schema, request) => {
            const route: D2Route = JSON.parse(request.requestBody);
            if (route.id === options.failingRouteId) return new Response(500, {}, { status: "ERROR" });
            writes.push({ method: "POST", route });
            return { status: "OK" };
        });
        server.put("/routes/:id", async (_schema, request) => {
            writes.push({ method: "PUT", id: request.params.id, route: JSON.parse(request.requestBody) });
            return { status: "OK" };
        });

        return { writes };
    }
});
