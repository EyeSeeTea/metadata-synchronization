import _ from "lodash";
import { Response, Server } from "miragejs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SharingSetting } from "../../../domain/common/entities/SharingSetting";
import { Instance } from "../../../domain/instance/entities/Instance";
import { StorageClientFactory } from "../../config/StorageClientFactory";
import { startDhis } from "../../../utils/dhisServer";
import { ROUTE_RESPONSE_TIMEOUT_SECONDS } from "../D2Route";
import { InstanceD2ApiRepository } from "../InstanceD2ApiRepository";

const baseUrl = "http://origin.test";
const targetUrl = "https://target.test/dhis2";

const localInstance = Instance.build({ url: baseUrl, name: "Local", version: "2.43", type: "local" });

const storageClientFactory = {
    getStorageClientPromise: async () => ({
        saveObjectInCollection: async () => undefined,
        listObjectsInCollection: async () => [],
    }),
} as unknown as StorageClientFactory;

describe("InstanceD2ApiRepository", () => {
    let server: Server;
    let postedRoutes: unknown[];

    beforeEach(() => {
        postedRoutes = [];
        server = startDhis({ urlPrefix: baseUrl });
        server.get("/routes", async () => ({ routes: [] }));
        server.post("/routes", async (_schema, request) => {
            postedRoutes.push(JSON.parse(request.requestBody));
            return { status: "OK" };
        });
    });

    afterEach(() => {
        server.shutdown();
    });

    describe("save", () => {
        it("creates the route without fixed headers, so the client's Content-Type is sent only once", async () => {
            const target = Instance.build({
                id: "targetRoute",
                name: "Target",
                url: targetUrl,
                username: "user",
                password: "secret",
                type: "dhis",
            });

            await new InstanceD2ApiRepository(localInstance, storageClientFactory).save(target);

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
    });

    describe("save of an existing route", () => {
        const routeId = "targetRoute";
        const userAccesses = [{ id: "user1", access: "rw------", displayName: "User One" }];
        const userGroupAccesses = [{ id: "group1", access: "r-------", displayName: "Group One" }];

        it("changes the sharing and keeps the credentials when the instance has no password", async () => {
            const { repository, route } = givenAnInstanceRepositoryWithRoute(server, { id: routeId, secret: "secret" });

            await repository.save(
                anInstance({ id: routeId, publicAccess: "r-------", userAccesses, userGroupAccesses })
            );

            expect(route().sharing).toMatchObject({
                public: "r-------",
                users: { user1: userAccesses[0] },
                userGroups: { group1: userGroupAccesses[0] },
            });
            expect(route().auth?.password).toBe("secret");
        });

        it("replaces the credentials when a new password is given", async () => {
            const { repository, route } = givenAnInstanceRepositoryWithRoute(server, { id: routeId, secret: "secret" });

            await repository.save(anInstance({ id: routeId, password: "new secret" }));

            expect(route().auth?.password).toBe("new secret");
        });

        it("replaces the credentials when a new token is given", async () => {
            const { repository, route } = givenAnInstanceRepositoryWithRoute(server, {
                id: routeId,
                authType: "api-token",
                secret: "secret",
            });

            await repository.save(anInstance({ id: routeId, authType: "api-token", token: "new token" }));

            expect(route().auth?.token).toBe("new token");
        });

        it("makes the next read return the new sharing", async () => {
            const { repository } = givenAnInstanceRepositoryWithRoute(server, { id: routeId, secret: "secret" });
            await repository.getById(routeId);

            await repository.save(
                anInstance({ id: routeId, publicAccess: "r-------", userAccesses, userGroupAccesses })
            );

            const instance = await repository.getById(routeId);
            expect(instance?.publicAccess).toBe("r-------");
            expect(instance?.userAccesses).toEqual(userAccesses);
            expect(instance?.userGroupAccesses).toEqual(userGroupAccesses);
        });
    });
});

function anInstance(params: {
    id: string;
    authType?: AuthType;
    password?: string;
    token?: string;
    publicAccess?: string;
    userAccesses?: SharingSetting[];
    userGroupAccesses?: SharingSetting[];
}): Instance {
    return Instance.build({
        id: params.id,
        type: "dhis",
        name: "Target",
        url: targetUrl,
        authType: params.authType ?? "http-basic",
        username: "user",
        password: params.password,
        token: params.token,
        publicAccess: params.publicAccess,
        userAccesses: params.userAccesses,
        userGroupAccesses: params.userGroupAccesses,
    });
}

function givenAnInstanceRepositoryWithRoute(server: Server, route: RouteSetup) {
    const dhis2 = givenRouteInDhis2(server, route);

    const storageClientFactory = {
        getStorageClientPromise: async () => ({
            saveObjectInCollection: async () => undefined,
            listObjectsInCollection: async () => [{ id: route.id }],
        }),
    } as unknown as StorageClientFactory;

    return { repository: new InstanceD2ApiRepository(localInstance, storageClientFactory), ...dhis2 };
}

// Fake DHIS2 that behaves like the real one with routes (measured on 2.42.6): reading never returns the
// secret of the auth, and any update of the route (PUT or PATCH) drops the secret unless it is sent again.
// Only the sharing API changes the sharing and leaves the secret alone.
function givenRouteInDhis2(server: Server, route: RouteSetup) {
    let stored = buildStoredRoute(route);

    server.get("/routes", async () => ({ routes: [withoutSecret(stored)] }));
    server.get("/routes/:id/run/api/system/info", async () => ({ version: "2.42.6" }));
    server.put("/routes/:id", async (_schema, request) => {
        stored = JSON.parse(request.requestBody) as StoredRoute;
        return { status: "OK" };
    });
    server.patch("/routes/:id", async (_schema, request) => {
        const operations: { path: string; value: unknown }[] = JSON.parse(request.requestBody);
        const patched = operations.reduce(
            (acc, { path, value }) => _.set(acc, path.split("/").filter(Boolean), value),
            _.cloneDeep(stored)
        );
        stored = withoutSecret(patched);
        return { status: "OK" };
    });
    server.post("/sharing", async (_schema, request) => {
        const { type, id } = request.queryParams;
        if (type !== "route" || id !== stored.id) return new Response(404, {}, { status: "ERROR" });

        const { object } = JSON.parse(request.requestBody);
        stored = {
            ...stored,
            sharing: {
                ...stored.sharing,
                public: object.publicAccess,
                users: _.keyBy(object.userAccesses ?? [], "id"),
                userGroups: _.keyBy(object.userGroupAccesses ?? [], "id"),
            },
        };
        return { status: "OK" };
    });

    return { route: () => stored };
}

type AuthType = "http-basic" | "api-token";
type RouteSetup = { id: string; secret: string; authType?: AuthType };
type StoredAuth = { type: AuthType; username?: string; password?: string; token?: string };
type StoredRoute = ReturnType<typeof buildStoredRoute>;

function buildStoredRoute(route: RouteSetup) {
    const auth: StoredAuth =
        route.authType === "api-token"
            ? { type: "api-token", token: route.secret }
            : { type: "http-basic", username: "user", password: route.secret };

    return {
        id: route.id,
        code: "target",
        name: "Target",
        description: "",
        disabled: false,
        displayName: "Target",
        headers: {},
        url: `${targetUrl}/**`,
        user: { id: "owner1", name: "Owner" },
        auth,
        sharing: {
            external: false,
            owner: "owner1",
            public: "--------",
            users: {} as Record<string, unknown>,
            userGroups: {} as Record<string, unknown>,
        },
    };
}

function withoutSecret(route: StoredRoute): StoredRoute {
    return { ...route, auth: { ...route.auth, password: undefined, token: undefined } };
}
