import { Either } from "../../common/entities/Either";
import { UseCase } from "../../common/entities/UseCase";
import { DynamicRepositoryFactory } from "../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../instance/entities/Instance";
import { GitHubRepository } from "../../packages/repositories/GitHubRepository";
import { Store, StoreData, StoreDraft } from "../entities/Store";
import { StoreError } from "../entities/StoreError";

export class SaveStoreUseCase implements UseCase {
    constructor(
        private repositoryFactory: DynamicRepositoryFactory,
        private gitHubRepository: GitHubRepository,
        private localInstance: Instance
    ) {}

    public async execute(draft: StoreDraft, validate = true): Promise<Either<StoreError, StoreData>> {
        const built = (draft.id ? Store.createExisting({ ...draft, id: draft.id }) : Store.createNew(draft)).value;
        if (built.type === "error") return Either.error(built.error);
        const store = built.data;

        if (validate) {
            const validation = await this.gitHubRepository.validateStore(store);
            if (validation.isError()) return Either.error(validation.value.error ?? "UNKNOWN");
        }

        const storeRepository = this.repositoryFactory.storeRepository(this.localInstance);
        const currentStores = await storeRepository.list();

        const isFirstStore = !draft.id && currentStores.length === 0;
        const storeToSave = store.withDefault(isFirstStore || store.default);

        try {
            await storeRepository.save(storeToSave);
        } catch (error: any) {
            // The token is stored before the store, so a failure here with a token means it could not be stored
            if (!store.token) throw error;
            console.error("Cannot store the token of the store", error);
            return Either.error("TOKEN_STORAGE_ERROR");
        }

        return Either.success(storeToSave.toData());
    }
}
