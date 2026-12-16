import { Response, Server } from "miragejs";
import { afterEach, describe, expect, it } from "vitest";
import { Instance } from "../../../domain/instance/entities/Instance";
import { StorageClientFactory } from "../../config/StorageClientFactory";
import { startDhis } from "../../../utils/dhisServer";
import { buildRoute, ROUTE_RESPONSE_TIMEOUT_SECONDS } from "../D2Route";
import { InstanceD2ApiRepository } from "../InstanceD2ApiRepository";

const baseUrl = "http://origin.test";
const targetUrl = "https://target.test/dhis2";

const localInstance = Instance.build({ url: baseUrl, name: "Local", version: "2.43", type: "local" });

const dhisInstance = Instance.build({
    id: "targetRoute",
    name: "Target",
    url: targetUrl,
    username: "user",
    password: "secret",
    type: "dhis",
});

const exchangeInstance = Instance.build({
    id: "exchangeId",
    name: "Exchange",
    url: "https://exchange.test",
    type: "aggregated-data-exchange",
});

const foreignRouteInstance = Instance.build({
    id: "foreignRoute",
    name: "Foreign",
    url: "https://foreign.test",
    username: "user",
    password: "secret",
    type: "dhis",
});

describe("InstanceD2ApiRepository", () => {
    const servers: Server[] = [];

    afterEach(() => servers.splice(0).forEach(server => server.shutdown()));

    describe("getAll", () => {
        it("returns only the instances stored by the app", async () => {
            const { repository } = givenAnInstanceRepository({
                storedInstances: [dhisInstance],
                foreignRoutes: [foreignRouteInstance],
            });

            const instances = await repository.getAll({});

            expect(instances.map(({ id }) => id)).toEqual([localInstance.id, "targetRoute"]);
        });

        it("sends no request through the routes of other apps", async () => {
            const { repository, routeRuns } = givenAnInstanceRepository({
                storedInstances: [dhisInstance],
                foreignRoutes: [foreignRouteInstance],
            });

            await repository.getAll({});

            expect(routeRuns).toEqual(["targetRoute"]);
        });
    });

    describe("save", () => {
        it("creates the route without fixed headers, so the client's Content-Type is sent only once", async () => {
            const { repository, postedRoutes } = givenAnInstanceRepository();

            await repository.save(dhisInstance);

            expect(postedRoutes).toEqual([
                {
                    auth: { type: "http-basic", username: "user", password: "secret" },
                    code: "target",
                    description: "",
                    disabled: false,
                    displayName: "Target",
                    headers: {},
                    id: "targetRoute",
                    name: "Target",
                    responseTimeoutSeconds: ROUTE_RESPONSE_TIMEOUT_SECONDS,
                    sharing: { external: false, owner: "", public: "--------", users: {}, userGroups: {} },
                    url: `${targetUrl}/**`,
                },
            ]);
        });

        it("writes the route before the instance entry", async () => {
            const { repository, writes } = givenAnInstanceRepository();

            await repository.save(dhisInstance);

            expect(writes).toEqual(["route POST targetRoute", "datastore save targetRoute"]);
        });

        it("does not store the instance entry when the route cannot be written", async () => {
            const { repository, writes } = givenAnInstanceRepository({ failingRouteWrites: true });

            await expect(repository.save(dhisInstance)).rejects.toThrow();

            expect(writes).toEqual(["route POST targetRoute"]);
        });

        it("lists the routes again after a save that failed", async () => {
            const { repository, routeListings } = givenAnInstanceRepository({ failingRouteWrites: true });
            await repository.getAll({});
            const listingsBeforeSave = routeListings();

            await expect(repository.save(dhisInstance)).rejects.toThrow();
            await repository.getAll({});

            expect(routeListings()).toBe(listingsBeforeSave + 1);
        });

        it("updates the route that a previous failed save left without its instance entry", async () => {
            const { repository, writes } = givenAnInstanceRepository({ orphanRoutes: [dhisInstance] });

            await repository.save(dhisInstance);

            expect(writes).toEqual(["route PUT targetRoute", "datastore save targetRoute"]);
        });

        it("stores an instance that has no route only in the datastore", async () => {
            const { repository, writes } = givenAnInstanceRepository();

            await repository.save(exchangeInstance);

            expect(writes).toEqual(["datastore save exchangeId"]);
        });
    });

    describe("delete", () => {
        it("deletes the route before the instance entry", async () => {
            const { repository, writes } = givenAnInstanceRepository({ storedInstances: [dhisInstance] });

            await repository.delete("targetRoute");

            expect(writes).toEqual(["route DELETE targetRoute", "datastore remove targetRoute"]);
        });

        it("keeps the instance entry when the route cannot be deleted", async () => {
            const { repository, writes } = givenAnInstanceRepository({
                storedInstances: [dhisInstance],
                failingRouteWrites: true,
            });

            await expect(repository.delete("targetRoute")).rejects.toThrow();

            expect(writes).toEqual(["route DELETE targetRoute"]);
        });

        it("lists the routes again after a delete that failed", async () => {
            const { repository, routeListings } = givenAnInstanceRepository({
                storedInstances: [dhisInstance],
                failingRouteWrites: true,
            });
            await repository.getAll({});
            const listingsBeforeDelete = routeListings();

            await expect(repository.delete("targetRoute")).rejects.toThrow();
            await repository.getAll({});

            expect(routeListings()).toBe(listingsBeforeDelete + 1);
        });

        it("deletes an instance that has no route only from the datastore", async () => {
            const { repository, writes } = givenAnInstanceRepository({ storedInstances: [exchangeInstance] });

            await repository.delete("exchangeId");

            expect(writes).toEqual(["datastore remove exchangeId"]);
        });
    });

    function givenAnInstanceRepository(
        options: {
            storedInstances?: Instance[];
            orphanRoutes?: Instance[];
            foreignRoutes?: Instance[];
            failingRouteWrites?: boolean;
        } = {}
    ) {
        const { storedInstances = [], orphanRoutes = [], foreignRoutes = [], failingRouteWrites = false } = options;
        const writes: string[] = [];
        const postedRoutes: unknown[] = [];
        const routeRuns: string[] = [];
        let listings = 0;

        const server = startDhis({ urlPrefix: baseUrl });
        servers.push(server);

        server.get("/routes", async (_schema, request) => {
            const wantedId = String(request.queryParams.filter ?? "").replace("id:eq:", "");
            const routes = [...storedInstances, ...orphanRoutes, ...foreignRoutes]
                .filter(({ type }) => type === "dhis")
                .map(buildRoute)
                .filter(route => !wantedId || route.id === wantedId);

            if (!wantedId) listings++;
            return { routes };
        });
        server.get("/routes/:id/run/api/system/info", async (_schema, request) => {
            routeRuns.push(request.params.id);
            return { version: "2.43" };
        });
        server.post("/routes", async (_schema, request) => {
            const route = JSON.parse(request.requestBody);
            writes.push(`route POST ${route.id}`);
            postedRoutes.push(route);
            return failingRouteWrites ? new Response(500, {}, { status: "ERROR" }) : { status: "OK" };
        });
        server.put("/routes/:id", async (_schema, request) => {
            writes.push(`route PUT ${request.params.id}`);
            return failingRouteWrites ? new Response(500, {}, { status: "ERROR" }) : { status: "OK" };
        });
        server.delete("/routes/:id", async (_schema, request) => {
            writes.push(`route DELETE ${request.params.id}`);
            return failingRouteWrites ? new Response(500, {}, { status: "ERROR" }) : { status: "OK" };
        });

        const storageClientFactory = {
            getStorageClientPromise: async () => ({
                saveObjectInCollection: async (_key: string, element: { id: string }) => {
                    writes.push(`datastore save ${element.id}`);
                },
                removeObjectInCollection: async (_key: string, id: string) => {
                    writes.push(`datastore remove ${id}`);
                },
                listObjectsInCollection: async () => storedInstances.map(instance => instance.toObject()),
            }),
        } as unknown as StorageClientFactory;

        const repository = new InstanceD2ApiRepository(localInstance, storageClientFactory);

        return { repository, writes, postedRoutes, routeRuns, routeListings: () => listings };
    }
});
