import { Server } from "miragejs";
import { afterEach, describe, expect, it } from "vitest";
import { Instance } from "../../../domain/instance/entities/Instance";
import { getD2APiFromInstance } from "../../../utils/d2-utils";
import { startDhis } from "../../../utils/dhisServer";
import { D2Route } from "../../instance/D2Route";
import { RoutesD2Api } from "../RoutesD2Api";

const baseUrl = "http://origin.test";
const route = { id: "routeId", code: "route-code", name: "Route" } as D2Route;

type StoredRoute = Pick<D2Route, "id" | "name">;

describe("RoutesD2Api", () => {
    const servers: Server[] = [];

    afterEach(() => servers.splice(0).forEach(server => server.shutdown()));

    describe("list", () => {
        it("returns every route", async () => {
            const { routes } = givenARoutesApiWithRoutes([
                { id: "route1", name: "One" },
                { id: "route2", name: "Two" },
            ]);

            const result = await routes.list();

            expect(result.map(({ id }) => id)).toEqual(["route1", "route2"]);
        });
    });

    describe("get", () => {
        it("returns the route with the given id", async () => {
            const { routes } = givenARoutesApiWithRoutes([
                { id: "route1", name: "One" },
                { id: "route2", name: "Two" },
            ]);

            const result = await routes.get("route2");

            expect(result?.name).toBe("Two");
        });

        it("returns undefined when the route does not exist", async () => {
            const { routes } = givenARoutesApiWithRoutes([]);

            expect(await routes.get("route2")).toBeUndefined();
        });
    });

    describe("exists", () => {
        it("is true only for an existing route", async () => {
            const { routes } = givenARoutesApiWithRoutes([{ id: "route1", name: "One" }]);

            expect(await routes.exists("route1")).toBe(true);
            expect(await routes.exists("route2")).toBe(false);
        });
    });

    describe("upsert", () => {
        it("creates the route when it does not exist", async () => {
            const { routes, writes } = givenARoutesApiWithRoutes([]);

            await routes.upsert(route);

            expect(writes).toEqual([`POST ${JSON.stringify(route)}`]);
        });

        it("updates the route when it already exists", async () => {
            const { routes, writes } = givenARoutesApiWithRoutes([{ id: "routeId", name: "Route" }]);

            await routes.upsert(route);

            expect(writes).toEqual([`PUT routeId ${JSON.stringify(route)}`]);
        });
    });

    describe("delete", () => {
        it("deletes an existing route", async () => {
            const { routes, writes } = givenARoutesApiWithRoutes([{ id: "routeId", name: "Route" }]);

            await routes.delete("routeId");

            expect(writes).toEqual(["DELETE routeId"]);
        });

        it("does nothing when the route does not exist", async () => {
            const { routes, writes } = givenARoutesApiWithRoutes([]);

            await routes.delete("routeId");

            expect(writes).toEqual([]);
        });
    });

    describe("saveSharing", () => {
        // Any update of the route without its auth wipes the stored secret, so only the sharing API may be used
        it("should write only the sharing of the route, without updating the route", async () => {
            const { routes, writes, sharings } = givenARoutesApiWithRoutes([{ id: "routeId", name: "Route" }]);

            await routes.saveSharing("routeId", {
                external: false,
                owner: "ownerId",
                public: "--------",
                users: { userId: { id: "userId", displayName: "User", access: "r-------" } },
                userGroups: { groupId: { id: "groupId", displayName: "Group", access: "rw------" } },
            });

            expect(writes).toEqual(["POST sharing route routeId"]);
            expect(sharings).toEqual([
                {
                    publicAccess: "--------",
                    externalAccess: false,
                    userAccesses: [{ id: "userId", displayName: "User", access: "r-------" }],
                    userGroupAccesses: [{ id: "groupId", displayName: "Group", access: "rw------" }],
                },
            ]);
        });
    });

    function givenARoutesApiWithRoutes(storedRoutes: StoredRoute[]) {
        const writes: string[] = [];
        const sharings: unknown[] = [];
        const server = startDhis({ urlPrefix: baseUrl });
        servers.push(server);

        server.get("/routes", async (_schema, request) => {
            const wantedId = String(request.queryParams.filter ?? "").replace("id:eq:", "");
            return { routes: storedRoutes.filter(stored => !wantedId || stored.id === wantedId) };
        });
        server.post("/routes", async (_schema, request) => {
            writes.push(`POST ${request.requestBody}`);
            return { status: "OK" };
        });
        server.put("/routes/:id", async (_schema, request) => {
            writes.push(`PUT ${request.params.id} ${request.requestBody}`);
            return { status: "OK" };
        });
        server.delete("/routes/:id", async (_schema, request) => {
            writes.push(`DELETE ${request.params.id}`);
            return { status: "OK" };
        });

        server.post("/sharing", async (_schema, request) => {
            const { type, id } = request.queryParams;
            writes.push(`POST sharing ${type} ${id}`);
            sharings.push(JSON.parse(request.requestBody).object);
            return { status: "OK" };
        });

        const localInstance = Instance.build({ url: baseUrl, name: "Local", version: "2.43", type: "local" });
        const routes = new RoutesD2Api(getD2APiFromInstance(localInstance));

        return { routes, writes, sharings };
    }
});
