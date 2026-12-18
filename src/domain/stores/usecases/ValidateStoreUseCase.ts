import { Either } from "../../common/entities/Either";
import { UseCase } from "../../common/entities/UseCase";
import { GitHubError } from "../../packages/entities/Errors";
import { GitHubRepository } from "../../packages/repositories/GitHubRepository";
import { StoreDraft } from "../entities/Store";
import { StorePermissions } from "../entities/StorePermissions";
import { buildStore } from "./buildStore";

export class ValidateStoreUseCase implements UseCase {
    constructor(private gitHubRepository: GitHubRepository) {}

    public async execute(draft: StoreDraft): Promise<Either<GitHubError, StorePermissions>> {
        const built = buildStore(draft).value;
        if (built.type === "error") return Either.error(built.error);

        return this.gitHubRepository.validateStore(built.data);
    }
}
