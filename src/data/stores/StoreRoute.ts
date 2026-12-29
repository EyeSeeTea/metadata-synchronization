import _ from "lodash";
import { Sharing } from "../../domain/common/entities/Ref";
import { Store } from "../../domain/stores/entities/Store";
import { D2ObjectSharing, D2Route, ROUTE_RESPONSE_TIMEOUT_SECONDS } from "../instance/D2Route";

export const GITHUB_API_URL = "https://api.github.com";

// Private by default: anyone who can read a Route can run it, and this one writes to GitHub
const privateRouteSharing: D2ObjectSharing = {
    external: false,
    owner: "",
    public: "--------",
    users: {},
    userGroups: {},
};

export function buildGithubStoreRoute(
    store: Pick<Store, "id" | "account" | "repository">,
    token: string,
    sharing: D2ObjectSharing = privateRouteSharing
): D2Route {
    // DHIS2 rejects repeated route names, and a temporary route or another store can point to the same repository
    const name = `GitHub store ${store.account}/${store.repository} (${store.id})`;

    return {
        auth: { type: "api-headers", headers: { Authorization: `Bearer ${token}` } },
        code: `github-store-${store.id}`,
        description: `Token of the GitHub store ${store.account}/${store.repository}`,
        disabled: false,
        displayName: name,
        headers: {},
        id: store.id,
        name,
        responseTimeoutSeconds: ROUTE_RESPONSE_TIMEOUT_SECONDS,
        sharing,
        url: `${GITHUB_API_URL}/**`,
    };
}

// The owner and the external access are not part of the sharing of a store, so the current ones are kept.
// A store that does not know its sharing keeps the current one as a whole
export function buildStoreRouteSharing(
    { publicAccess, userAccesses = [], userGroupAccesses = [] }: Partial<Sharing>,
    current = privateRouteSharing
): D2ObjectSharing {
    if (!publicAccess) return current;

    return {
        ...current,
        public: publicAccess,
        users: _.keyBy(userAccesses, "id"),
        userGroups: _.keyBy(userGroupAccesses, "id"),
    };
}
