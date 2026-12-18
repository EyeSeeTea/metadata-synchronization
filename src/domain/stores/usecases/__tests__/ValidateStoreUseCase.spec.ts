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
        { field: "token", draft: { ...draft, token: " " } },
        { field: "account", draft: { ...draft, account: "Eye See Tea" } },
        { field: "repository", draft: { ...draft, repository: "" } },
    ])("reports the wrong $field without reaching GitHub", async ({ field, draft }) => {
        const { useCase, validatedStores } = givenAValidateStoreUseCase();

        const result = await useCase.execute(draft);

        expect(result.value.error).toEqual([expect.objectContaining({ property: field })]);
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
