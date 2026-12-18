import { Either } from "../../common/entities/Either";
import { UseCase } from "../../common/entities/UseCase";
import { GitHubRepository } from "../../packages/repositories/GitHubRepository";
import { Store, StoreDraft } from "../entities/Store";
import { StoreError } from "../entities/StoreError";
import { StorePermissions } from "../entities/StorePermissions";

export class ValidateStoreUseCase implements UseCase {
    constructor(private gitHubRepository: GitHubRepository) {}

    public async execute(draft: StoreDraft): Promise<Either<StoreError, StorePermissions>> {
        const built = (draft.id ? Store.createExisting({ ...draft, id: draft.id }) : Store.createNew(draft)).value;
        if (built.type === "error") return Either.error(built.error);

        return this.gitHubRepository.validateStore(built.data);
    }
}
