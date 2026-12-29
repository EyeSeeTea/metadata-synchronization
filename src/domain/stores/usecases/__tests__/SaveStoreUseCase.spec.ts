import { describe, expect, it } from "vitest";
import { Either } from "../../../common/entities/Either";
import { DynamicRepositoryFactory, Repositories } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { GitHubError } from "../../../packages/entities/Errors";
import { GitHubRepository } from "../../../packages/repositories/GitHubRepository";
import { Store, StoreData, StoreDraft } from "../../entities/Store";
import { StoreRepository } from "../../repositories/StoreRepository";
import { SaveStoreUseCase } from "../SaveStoreUseCase";

const localInstance = Instance.build({ url: "http://origin.test", name: "Local", type: "local" });

const newStore: StoreDraft = { account: "EyeSeeTea", repository: "metadata-store", default: false };
const savedStoreData: StoreData = { ...newStore, id: "store01" };
const savedStore = Store.restore(savedStoreData);

describe("SaveStoreUseCase", () => {
    describe("creating a store", () => {
        it("requires a token", async () => {
            const { useCase, savedStores } = givenASaveStoreUseCase();

            const result = await useCase.execute({ ...newStore, token: "  " });

            expect(result.value.error).toEqual([expect.objectContaining({ property: "token" })]);
            expect(savedStores).toEqual([]);
        });

        it("saves the store with its token", async () => {
            const { useCase, savedStores } = givenASaveStoreUseCase();

            await useCase.execute({ ...newStore, token: " ghp_new " });

            expect(savedStores).toEqual([expect.objectContaining({ account: "EyeSeeTea", token: "ghp_new" })]);
        });

        it("returns the store with its new id and without the token", async () => {
            const { useCase, savedStores } = givenASaveStoreUseCase();

            const result = await useCase.execute({ ...newStore, token: "ghp_new" });

            expect(result.value.data?.id).toBe(savedStores[0]?.id);
            expect(result.value.data?.id).not.toBe("");
            expect(result.value.data).not.toHaveProperty("token");
        });

        it("makes the first store the default one", async () => {
            const { useCase, savedStores } = givenASaveStoreUseCase();

            await useCase.execute({ ...newStore, token: "ghp_new" });

            expect(savedStores[0]?.default).toBe(true);
        });

        it("does not make default a store added after the first one", async () => {
            const { useCase, savedStores } = givenASaveStoreUseCase({ currentStores: [savedStore] });

            await useCase.execute({ ...newStore, repository: "second-store", token: "ghp_new" });

            expect(savedStores[0]?.default).toBe(false);
        });
    });

    describe("editing a store", () => {
        it("keeps the saved token when the token is empty, validating the store without one", async () => {
            const { useCase, savedStores, validatedStores } = givenASaveStoreUseCase({ currentStores: [savedStore] });

            const result = await useCase.execute({ ...savedStoreData, repository: "other-repo", token: "" });

            expect(result.isSuccess()).toBe(true);
            expect(validatedStores[0]?.token).toBeUndefined();
            expect(savedStores.map(store => store.toData())).toEqual([{ ...savedStoreData, repository: "other-repo" }]);
        });

        it("does not save anything when the validation fails", async () => {
            const { useCase, savedStores } = givenASaveStoreUseCase({
                currentStores: [savedStore],
                validationError: "BAD_CREDENTIALS",
            });

            const result = await useCase.execute({ ...savedStoreData, token: "ghp_wrong" });

            expect(result.value.error).toBe("BAD_CREDENTIALS");
            expect(savedStores).toEqual([]);
        });

        it("saves without validating when asked to", async () => {
            const { useCase, savedStores, validatedStores } = givenASaveStoreUseCase({
                currentStores: [savedStore],
                validationError: "BAD_CREDENTIALS",
            });

            await useCase.execute({ ...savedStoreData, token: "ghp_unchecked" }, false);

            expect(validatedStores).toEqual([]);
            expect(savedStores).toEqual([expect.objectContaining({ id: "store01", token: "ghp_unchecked" })]);
        });
    });

    describe("stores of the same repository", () => {
        const otherStore = Store.restore({ ...savedStoreData, id: "store02", repository: "other-repo" });
        const alreadyExists = [expect.objectContaining({ property: "repository", error: "already_exists" })];

        it("does not create a second store for a repository, however it is written", async () => {
            const { useCase, savedStores, validatedStores } = givenASaveStoreUseCase({ currentStores: [savedStore] });

            const result = await useCase.execute({
                ...newStore,
                account: "eyeseetea",
                repository: "Metadata-Store",
                token: "ghp_new",
            });

            expect(result.value.error).toEqual(alreadyExists);
            expect(validatedStores).toEqual([]);
            expect(savedStores).toEqual([]);
        });

        it("accepts the same repository name in another account", async () => {
            const { useCase } = givenASaveStoreUseCase({ currentStores: [savedStore] });

            const result = await useCase.execute({ ...newStore, account: "other-account", token: "ghp_new" });

            expect(result.isSuccess()).toBe(true);
        });

        it("does not let a store move to the repository of another one", async () => {
            const { useCase, savedStores } = givenASaveStoreUseCase({ currentStores: [savedStore, otherStore] });

            const result = await useCase.execute({ ...savedStoreData, repository: "other-repo" });

            expect(result.value.error).toEqual(alreadyExists);
            expect(savedStores).toEqual([]);
        });

        // Older versions allowed them, and their tokens still have to be rotated
        it("still saves a duplicated store that keeps its repository", async () => {
            const duplicate = Store.restore({ ...savedStoreData, id: "store02" });
            const { useCase, savedStores } = givenASaveStoreUseCase({ currentStores: [savedStore, duplicate] });

            const result = await useCase.execute({ ...savedStoreData, token: "ghp_rotated" });

            expect(result.isSuccess()).toBe(true);
            expect(savedStores).toEqual([expect.objectContaining({ id: "store01", token: "ghp_rotated" })]);
        });
    });

    describe("when the token cannot be stored", () => {
        it("reports a token storage error if a token was being saved", async () => {
            const { useCase } = givenASaveStoreUseCase({ failingSave: true });

            const result = await useCase.execute({ ...newStore, token: "ghp_new" });

            expect(result.value.error).toBe("TOKEN_STORAGE_ERROR");
        });

        it("does not hide a failure that has nothing to do with the token", async () => {
            const { useCase } = givenASaveStoreUseCase({ currentStores: [savedStore], failingSave: true });

            await expect(useCase.execute({ ...savedStoreData, token: "" })).rejects.toThrow("save failed");
        });
    });

    it("should save the store with the sharing it is given", async () => {
        const sharing = { publicAccess: "r-------", userAccesses: [], userGroupAccesses: [] };
        const { useCase, savedStores } = givenASaveStoreUseCase({ currentStores: [savedStore] });

        await useCase.execute({ ...savedStoreData, ...sharing });

        expect(savedStores).toEqual([expect.objectContaining(sharing)]);
    });
});

function givenASaveStoreUseCase(
    options: { currentStores?: Store[]; validationError?: GitHubError; failingSave?: boolean } = {}
) {
    const { currentStores = [], validationError, failingSave = false } = options;
    const savedStores: Store[] = [];
    const validatedStores: Store[] = [];

    const storeRepository = {
        list: async () => currentStores,
        save: async (store: Store) => {
            if (failingSave) throw new Error("save failed");
            savedStores.push(store);
        },
    } as unknown as StoreRepository;

    const gitHubRepository = {
        validateStore: async (store: Store) => {
            validatedStores.push(store);
            return validationError ? Either.error(validationError) : Either.success({ read: true, write: true });
        },
    } as unknown as GitHubRepository;

    const repositoryFactory = new DynamicRepositoryFactory();
    repositoryFactory.bindByInstance(Repositories.StoreRepository, () => storeRepository);

    const useCase = new SaveStoreUseCase(repositoryFactory, gitHubRepository, localInstance);

    return { useCase, savedStores, validatedStores };
}
