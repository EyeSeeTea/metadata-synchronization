import _ from "lodash";
import { D2Api } from "../types/d2-api";
import { Id } from "../domain/common/entities/Schemas";
import { Instance } from "../domain/instance/entities/Instance";

export function getMajorVersion(version: string): number {
    const apiVersion = _.get(version.split("."), 1);
    if (!apiVersion) throw new Error(`Invalid version: ${version}`);
    return Number(apiVersion);
}

export function removeTrailingSlash(url: string): string {
    return url.replace(/\/+$/, "");
}

export function getRouteRunUrl(localInstance: Instance, routeId: Id): string {
    return `${removeTrailingSlash(localInstance.url)}/api/routes/${routeId}/run/`;
}

export function getD2ApiBaseUrl(localInstance: Instance, targetInstance?: Instance): string {
    return targetInstance === undefined || localInstance.id === targetInstance.id
        ? removeTrailingSlash(localInstance.url)
        : getRouteRunUrl(localInstance, targetInstance.id);
}

export function getD2APiFromInstance(localInstance: Instance, targetInstance?: Instance): D2Api {
    /*
    Problem: If we use Axios (XMLHttpRequest.withCredentials option), the session is lost when
    connecting to an instance in the same domain (even with a different path prefix or port).

    Solution: Use fetch API (now supported by d2-api), so it sends credentials=omit when auth is passed.

    Documentation:

    https://developer.mozilla.org/en-US/docs/Web/API/XMLHttpRequest/withCredentials
    https://developer.mozilla.org/en-US/docs/Web/API/Request/credentials
    */

    const url = getD2ApiBaseUrl(localInstance, targetInstance);

    return new D2Api({ baseUrl: url, auth: localInstance.auth, backend: "fetch" });
}
