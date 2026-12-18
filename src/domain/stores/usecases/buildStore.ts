import { Either } from "../../common/entities/Either";
import { ValidationError } from "../../common/entities/Validations";
import { GitHubError } from "../../packages/entities/Errors";
import { Store, StoreDraft } from "../entities/Store";

export function buildStore(draft: StoreDraft): Either<GitHubError, Store> {
    const store = draft.id ? Store.createExisting({ ...draft, id: draft.id }) : Store.createNew(draft);

    return store.mapError(toGitHubError);
}

function toGitHubError(errors: ValidationError[]): GitHubError {
    const isBadFormat = errors[0]?.error === "invalid_format";

    switch (errors[0]?.property) {
        case "token":
            return "NO_TOKEN";
        case "account":
            return isBadFormat ? "INVALID_ACCOUNT" : "NO_ACCOUNT";
        case "repository":
            return isBadFormat ? "INVALID_REPOSITORY" : "NO_REPOSITORY";
        default:
            return "UNKNOWN";
    }
}
