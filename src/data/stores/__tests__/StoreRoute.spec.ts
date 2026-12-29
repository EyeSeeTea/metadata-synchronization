import { describe, expect, it } from "vitest";
import { D2Route } from "../../instance/D2Route";
import { buildGithubStoreRoute } from "../StoreRoute";

const store = { id: "store01", account: "EyeSeeTea", repository: "metadata-store" };

// What DHIS2 returns on read: the route as stored, without the write-only auth
const readableByAnyUser = (route: D2Route): string => JSON.stringify({ ...route, auth: undefined });

describe("buildGithubStoreRoute", () => {
    it("builds a route for the GitHub API identified by the store", () => {
        const route = buildGithubStoreRoute(store, "ghp_token");

        expect(route).toMatchObject({
            id: "store01",
            code: "github-store-store01",
            name: "GitHub store EyeSeeTea/metadata-store (store01)",
            url: "https://api.github.com/**",
            disabled: false,
        });
    });

    // DHIS2 rejects two routes with the same name, and several routes can point to the same repository
    it("gives a different name to the routes of the same repository", () => {
        const route = buildGithubStoreRoute(store, "ghp_token");
        const otherRoute = buildGithubStoreRoute({ ...store, id: "store02" }, "ghp_token");

        expect(otherRoute.name).not.toBe(route.name);
    });

    it("sends the token as a bearer authorization header", () => {
        const route = buildGithubStoreRoute(store, "ghp_token");

        expect(route.auth).toEqual({
            type: "api-headers",
            headers: { Authorization: "Bearer ghp_token" },
        });
    });

    it("does not put the token in the static headers, which DHIS2 returns on read", () => {
        const route = buildGithubStoreRoute(store, "ghp_token");

        expect(route.headers).toEqual({});
        expect(readableByAnyUser(route)).not.toContain("ghp_token");
    });

    it("is private by default", () => {
        const route = buildGithubStoreRoute(store, "ghp_token");

        expect(route.sharing).toEqual({
            external: false,
            owner: "",
            public: "--------",
            users: {},
            userGroups: {},
        });
    });
});
