import { Store } from "../../domain/stores/entities/Store";
import { D2Route, ROUTE_RESPONSE_TIMEOUT_SECONDS } from "../instance/D2Route";

export const GITHUB_API_URL = "https://api.github.com";

// Private by default: anyone who can read a Route can run it, and this one writes to GitHub
export function buildGithubStoreRoute(store: Pick<Store, "id" | "account" | "repository">, token: string): D2Route {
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
        sharing: { external: false, owner: "", public: "--------", users: {}, userGroups: {} },
        url: `${GITHUB_API_URL}/**`,
    };
}
