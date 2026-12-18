import { describe, expect, it } from "vitest";
import { Store } from "../../../../../../domain/stores/entities/Store";
import { StoreError } from "../../../../../../domain/stores/entities/StoreError";
import { canSaveAnyway, getFieldErrors, getStoreErrorMessage } from "../storeErrors";

const invalidStore = invalidStoreError({ account: "Eye See Tea", repository: "" });

describe("errors of the store form", () => {
    it("places every validation error next to its field", () => {
        expect(getFieldErrors(invalidStore)).toEqual({
            account: "Field GitHub account is not valid",
            repository: "Field GitHub repository cannot be blank",
            token: "Field GitHub token cannot be blank",
        });
    });

    it("places a missing saved token next to the token field", () => {
        expect(getFieldErrors("NO_TOKEN")).toEqual({ token: "The token is empty" });
    });

    it("does not blame a field for a failed connection", () => {
        expect(getFieldErrors("BAD_CREDENTIALS")).toEqual({});
    });

    it("explains that the token is not valid", () => {
        expect(getStoreErrorMessage("BAD_CREDENTIALS")).toBe("The token is invalid");
    });

    it("explains that the token could not be stored", () => {
        expect(getStoreErrorMessage("TOKEN_STORAGE_ERROR")).toContain("could not be stored");
    });

    it.each<StoreError>(["BAD_CREDENTIALS", "NOT_FOUND", "UNKNOWN"])("allows saving anyway after %s", error => {
        expect(canSaveAnyway(error)).toBe(true);
    });

    it.each<StoreError>(["NO_TOKEN", "TOKEN_STORAGE_ERROR", invalidStore])("cannot save anyway after %s", error => {
        expect(canSaveAnyway(error)).toBe(false);
    });
});

function invalidStoreError(fields: { account: string; repository: string }): StoreError {
    return Store.createNew({ ...fields, default: false }).match<StoreError>({
        success: () => "UNKNOWN",
        error: errors => errors,
    });
}
