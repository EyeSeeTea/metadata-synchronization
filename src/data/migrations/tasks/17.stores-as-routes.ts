import _ from "lodash";
import { MigrationParams } from ".";
import { Debug } from "../../../domain/migrations/entities/Debug";
import { StoreData } from "../../../domain/stores/entities/Store";
import { promiseMap } from "../../../utils/common";
import { getD2APiFromInstance } from "../../../utils/d2-utils";
import { RoutesD2Api } from "../../routes/RoutesD2Api";
import { Namespace } from "../../storage/Namespaces";
import { buildGithubStoreRoute } from "../../stores/StoreRoute";
import { AppStorage, Migration } from "../client/types";

/**
 * Moves the GitHub token of every store from the data store to a DHIS2 Route and removes the tokens that
 * older versions left in the sync reports.
 * DHIS2 never returns the token of a Route, so the stores are saved once, at the end of their part:
 * if any Route fails nothing is touched and the migration can be retried.
 */
export async function migrate(storage: AppStorage, _debug: Debug, { localInstance }: MigrationParams): Promise<void> {
    if (!localInstance) {
        throw new Error("localInstance is required");
    }

    await moveStoreTokensToRoutes(storage, new RoutesD2Api(getD2APiFromInstance(localInstance)));
    await removeTokensFromHistory(storage);
}

const migration: Migration<MigrationParams> = {
    name: "Migrate the token of the stores from data store to routes",
    migrate,
};

export default migration;

async function saveRoute(routes: RoutesD2Api, store: StoreData, token: string): Promise<void> {
    const existingRoute = await routes.get(store.id);
    const route = buildGithubStoreRoute(store, token);

    // Keep the sharing an administrator may have set on the route
    await routes.upsert(existingRoute ? { ...route, sharing: existingRoute.sharing } : route);
}

async function moveStoreTokensToRoutes(storage: AppStorage, routes: RoutesD2Api): Promise<void> {
    const stores = await storage.get<StoreData[]>(Namespace.STORES);
    if (!stores || !stores.some(store => "token" in store)) return;

    await promiseMap(stores, async store => {
        // A deleted store has no use for a token, so it only loses it
        if (store.token && !store.deleted) await saveRoute(routes, store, store.token);
    });

    await storage.save<StoreData[]>(
        Namespace.STORES,
        stores.map(store => _.omit(store, "token"))
    );
}

type StoredResult = { origin?: { token?: string } };

// Reports saved before the token was dropped on save keep the whole store as origin
async function removeTokensFromHistory(storage: AppStorage): Promise<void> {
    const keys = (await storage.listKeys()).filter(key => key.startsWith(`${Namespace.HISTORY}-`));

    await promiseMap(keys, async key => {
        const results = await storage.get<StoredResult[]>(key);
        if (!Array.isArray(results) || !results.some(result => result.origin && "token" in result.origin)) return;

        await storage.save<StoredResult[]>(
            key,
            results.map(result => (result.origin ? { ...result, origin: _.omit(result.origin, "token") } : result))
        );
    });
}
