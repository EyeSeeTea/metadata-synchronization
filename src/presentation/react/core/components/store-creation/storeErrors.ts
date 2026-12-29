import { GitHubError } from "../../../../../domain/packages/entities/Errors";
import { StoreError } from "../../../../../domain/stores/entities/StoreError";
import i18n from "../../../../../utils/i18n";

export type StoreField = "account" | "repository" | "token";

export type StoreFieldErrors = Partial<Record<StoreField, string>>;

export function getStoreErrorMessage(error: StoreError): string {
    return Array.isArray(error) ? error.map(({ description }) => description).join("\n") : getGitHubErrorMessage(error);
}

export function getFieldErrors(error: StoreError): StoreFieldErrors {
    if (Array.isArray(error)) {
        return Object.fromEntries(error.map(({ property, description }) => [property, description]));
    }

    return error === "NO_TOKEN" ? { token: getGitHubErrorMessage(error) } : {};
}

// A failed connection can be saved anyway. An invalid store or a token that cannot be stored cannot
export function canSaveAnyway(error: StoreError): boolean {
    return !Array.isArray(error) && error !== "NO_TOKEN" && error !== "TOKEN_STORAGE_ERROR";
}

function getGitHubErrorMessage(error: GitHubError): string {
    switch (error) {
        case "NO_TOKEN":
            return i18n.t("The token is empty");
        case "BAD_CREDENTIALS":
            return i18n.t("The token is invalid");
        case "NOT_FOUND":
            return i18n.t("Repository not found");
        case "TOKEN_STORAGE_ERROR":
            return i18n.t("The token could not be stored or checked. Please check your permissions");
        default:
            return i18n.t("Unknown error");
    }
}
