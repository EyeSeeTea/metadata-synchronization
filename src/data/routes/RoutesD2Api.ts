import { Id } from "../../domain/common/entities/Schemas";
import { D2Api } from "../../types/d2-api";
import { D2ObjectSharing, D2Route } from "../instance/D2Route";

/**
 * Thin client over the DHIS2 /routes endpoint, shared by everything the app stores as a Route.
 * DHIS2 never returns the credentials of a Route, so a route read back with `get`/`list`
 * has no secret and a full `upsert` replaces whatever secret the stored route had.
 */
export class RoutesD2Api {
    constructor(private api: D2Api) {}

    async list(): Promise<D2Route[]> {
        const { objects } = await this.api.models.routes.get({ fields: { $all: true }, paging: false }).getData();

        return objects as unknown as D2Route[];
    }

    async get(id: Id): Promise<D2Route | undefined> {
        const { objects } = await this.api.models.routes
            .get({ fields: { $all: true }, filter: { id: { eq: id } }, paging: false })
            .getData();

        return (objects as unknown as D2Route[])[0];
    }

    async exists(id: Id): Promise<boolean> {
        const { objects } = await this.api.models.routes
            .get({ fields: { id: true }, filter: { id: { eq: id } }, paging: false })
            .getData();

        return objects.length > 0;
    }

    async upsert(route: D2Route): Promise<void> {
        if (await this.exists(route.id)) {
            await this.api.put(`/routes/${route.id}`, {}, route).getData();
        } else {
            await this.api.post("/routes", {}, route).getData();
        }
    }

    // Writes through the sharing API, which keeps the credentials of the route (an update without them drops them)
    async saveSharing(id: Id, sharing: D2ObjectSharing): Promise<void> {
        await this.api.sharing
            .post(
                { type: "route", id },
                {
                    publicAccess: sharing.public,
                    externalAccess: sharing.external,
                    userAccesses: Object.values(sharing.users),
                    userGroupAccesses: Object.values(sharing.userGroups),
                }
            )
            .getData();
    }

    async delete(id: Id): Promise<void> {
        if (!(await this.exists(id))) return;

        await this.api.delete(`/routes/${id}`, {}).getData();
    }
}
