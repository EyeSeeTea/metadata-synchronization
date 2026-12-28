export const typesWithDefaultObject = ["categories", "categoryCombos", "categoryOptions", "categoryOptionCombos"];

/**
 * DHIS2 default objects have code "default", but some instances have them without code. Their name is
 * only trusted for the types that have a default object, as other objects can be called "default" too.
 */
export function isDefaultObject(type: string, object: { name?: string; code?: string }): boolean {
    if (object.code) return object.code === "default";

    return typesWithDefaultObject.includes(type) && object.name === "default";
}
