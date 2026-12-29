import _ from "lodash";
import { Ref, SharedRef, Sharing } from "./Ref";
import { User } from "../../user/entities/User";

// Who can read or write something shared as in DHIS2: global admins, and the app configurators who own it or have access
export function hasPermissions(
    shared: Partial<Sharing> & { user?: Ref },
    permission: "read" | "write",
    currentUser: User
): boolean {
    if (currentUser.isGlobalAdmin) return true;

    const { publicAccess = "--------", userAccesses = [], userGroupAccesses = [], user } = shared;
    const token = permission === "read" ? "r" : "w";

    const isUserOwner = user?.id === currentUser.id;
    const isPublic = publicAccess.substring(0, 2).includes(token);

    const hasUserAccess = !!_(userAccesses)
        .filter(({ access }) => access.substring(0, 2).includes(token))
        .find(({ id }) => id === currentUser.id);

    const hasGroupAccess =
        _(userGroupAccesses)
            .filter(({ access }) => access.substring(0, 2).includes(token))
            .intersectionBy(currentUser.userGroups, "id")
            .value().length > 0;

    return currentUser.isAppConfigurator && (isUserOwner || isPublic || hasUserAccess || hasGroupAccess);
}

export class ShareableEntity<T extends SharedRef> {
    constructor(protected data: T) {}

    public hasPermissions(permission: "read" | "write", currentUser: User) {
        return hasPermissions(this.data, permission, currentUser);
    }
}
