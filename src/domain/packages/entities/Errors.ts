export type GitHubError =
    | "NOT_FOUND"
    | "NO_ACCOUNT"
    | "NO_REPOSITORY"
    | "NO_TOKEN"
    | "BAD_CREDENTIALS"
    | "WRITE_PERMISSIONS"
    | "BRANCH_NOT_FOUND"
    | "TOKEN_STORAGE_ERROR"
    | "INVALID_ACCOUNT"
    | "INVALID_REPOSITORY"
    | "UNKNOWN";

export type GitHubListError = GitHubError | "LIST_TRUNCATED";
