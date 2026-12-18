import { describe, expect, it } from "vitest";
import { Either } from "../../../common/entities/Either";
import { GitHubRepository } from "../../../packages/repositories/GitHubRepository";
import { Store, StoreDraft } from "../../entities/Store";
import { ValidateStoreUseCase } from "../ValidateStoreUseCase";

const draft: StoreDraft = { account: "EyeSeeTea", repository: "metadata-store", token: "ghp_new", default: false };

describe("ValidateStoreUseCase", () => {
    it("checks the store built from the draft against GitHub", async () => {
        const { useCase, validatedStores } = givenAValidateStoreUseCase();

        const result = await useCase.execute(draft);

        expect(result.value.data).toEqual({ read: true, write: true });
        expect(validatedStores).toEqual([expect.objectContaining({ account: "EyeSeeTea", token: "ghp_new" })]);
    });

    it("validates an existing store without a token, which uses the saved one", async () => {
        const { useCase, validatedStores } = givenAValidateStoreUseCase();

        await useCase.execute({ ...draft, id: "store01", token: "" });

        expect(validatedStores.map(store => [store.id, store.token])).toEqual([["store01", undefined]]);
    });

    it.each([
        { name: "token", draft: { ...draft, token: " " }, error: "NO_TOKEN" },
        { name: "account", draft: { ...draft, account: "" }, error: "NO_ACCOUNT" },
        { name: "repository", draft: { ...draft, repository: "" }, error: "NO_REPOSITORY" },
        { name: "account", draft: { ...draft, account: "Eye See Tea" }, error: "INVALID_ACCOUNT" },
        { name: "repository", draft: { ...draft, repository: "a/b" }, error: "INVALID_REPOSITORY" },
    ])("does not reach GitHub with a wrong $name ($error)", async ({ draft, error }) => {
        const { useCase, validatedStores } = givenAValidateStoreUseCase();

        const result = await useCase.execute(draft);

        expect(result.value.error).toBe(error);
        expect(validatedStores).toEqual([]);
    });
});

function givenAValidateStoreUseCase() {
    const validatedStores: Store[] = [];

    const gitHubRepository = {
        validateStore: async (store: Store) => {
            validatedStores.push(store);
            return Either.success({ read: true, write: true });
        },
    } as unknown as GitHubRepository;

    return { useCase: new ValidateStoreUseCase(gitHubRepository), validatedStores };
}
