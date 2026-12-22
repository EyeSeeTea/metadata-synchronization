import { ValidationError } from "../../common/entities/Validations";
import { GitHubError } from "../../packages/entities/Errors";

// Either the store is not valid, or GitHub or the storage of its token failed
export type StoreError = ValidationError[] | GitHubError;
