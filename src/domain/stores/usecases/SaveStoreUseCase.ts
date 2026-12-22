import i18n from "../../../utils/i18n";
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

        const storeRepository = this.repositoryFactory.storeRepository(this.localInstance);
        const currentStores = await storeRepository.list();

        if (this.isGitHubRepositoryTaken(store, currentStores)) {
            return Either.error([
                {
                    property: "repository",
                    description: i18n.t("There is already a store for this repository"),
                    error: "already_exists",
                },
            ]);
        }

        if (validate) {
            const validation = await this.gitHubRepository.validateStore(store);
            if (validation.isError()) return Either.error(validation.value.error ?? "UNKNOWN");
        }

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

    // A store that keeps its repository is accepted: older versions allowed duplicates
    private isGitHubRepositoryTaken(store: Store, currentStores: Store[]): boolean {
        const previous = currentStores.find(({ id }) => id === store.id);
        if (previous?.hasSameRepository(store)) return false;

        return currentStores.some(other => other.id !== store.id && other.hasSameRepository(store));
    }
}
