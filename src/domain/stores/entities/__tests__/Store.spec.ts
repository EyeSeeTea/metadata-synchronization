import { describe, expect, it } from "vitest";
import { Sharing } from "../../../common/entities/Ref";
import { Store, StoreDraft } from "../Store";

const draft: StoreDraft = {
    account: "EyeSeeTea",
    repository: "metadata-store",
    token: "ghp_secret",
    default: false,
};

const sharing: Sharing = {
    publicAccess: "r-------",
    userAccesses: [{ id: "user01", displayName: "User", access: "r-------" }],
    userGroupAccesses: [{ id: "group01", displayName: "Group", access: "rw------" }],
};

describe("Store.createNew", () => {
    it("builds a store with a new id and its token", () => {
        const store = Store.createNew(draft).getOrThrow();

        expect(store).toMatchObject({ account: "EyeSeeTea", repository: "metadata-store", token: "ghp_secret" });
        expect(store.id).not.toBe("");
    });

    it("should be private until it is shared", () => {
        const store = Store.createNew(draft).getOrThrow();

        expect(store.toData()).toMatchObject({ publicAccess: "--------", userAccesses: [], userGroupAccesses: [] });
    });

    it("trims the token", () => {
        const store = Store.createNew({ ...draft, token: "  ghp_secret  " }).getOrThrow();

        expect(store.token).toBe("ghp_secret");
    });

    it("cannot exist without a token", () => {
        const noToken = Store.createNew({ ...draft, token: undefined });
        const blankToken = Store.createNew({ ...draft, token: "   " });

        expect(propertiesWithError(noToken)).toEqual(["token"]);
        expect(propertiesWithError(blankToken)).toEqual(["token"]);
    });

    it("reports every missing piece of the connection", () => {
        const store = Store.createNew({ ...draft, token: "", account: " ", repository: "" });

        expect(propertiesWithError(store)).toEqual(["token", "account", "repository"]);
    });
});

describe("Store.createExisting", () => {
    it("builds a store without token, which keeps the one already saved", () => {
        const store = Store.createExisting({ ...draft, id: "store01", token: "" }).getOrThrow();

        expect(store.id).toBe("store01");
        expect(store.token).toBeUndefined();
    });

    it("should keep the sharing it is given", () => {
        const store = Store.createExisting({ ...draft, ...sharing, id: "store01" }).getOrThrow();

        expect(store.toData()).toMatchObject(sharing);
    });

    it("should not make up a sharing when it is not known", () => {
        const store = Store.createExisting({ ...draft, id: "store01" }).getOrThrow();

        expect([store.publicAccess, store.userAccesses, store.userGroupAccesses]).toEqual([
            undefined,
            undefined,
            undefined,
        ]);
    });

    it("still needs its account and repository", () => {
        const store = Store.createExisting({ ...draft, id: "store01", account: "", repository: " " });

        expect(propertiesWithError(store)).toEqual(["account", "repository"]);
    });
});

describe("the GitHub names of a store", () => {
    it("are trimmed", () => {
        const store = Store.createNew({
            ...draft,
            account: " EyeSeeTea ",
            repository: " metadata-store ",
        }).getOrThrow();

        expect([store.account, store.repository]).toEqual(["EyeSeeTea", "metadata-store"]);
    });

    it.each(["https://github.com/EyeSeeTea", "Eye See Tea", "Eye/SeeTea", "*", "a".repeat(40)])(
        "reject %s as account",
        account => {
            const store = Store.createExisting({ ...draft, id: "store01", account });

            expect(propertiesWithError(store)).toEqual(["account"]);
        }
    );

    it.each(["EyeSeeTea/metadata-store", "metadata store", "**", ".", "..", "a".repeat(101)])(
        "reject %s as repository",
        repository => {
            const store = Store.createExisting({ ...draft, id: "store01", repository });

            expect(propertiesWithError(store)).toEqual(["repository"]);
        }
    );

    it("accept dots and underscores in a repository", () => {
        const store = Store.createNew({ ...draft, repository: ".github_metadata.v2" });

        expect(propertiesWithError(store)).toEqual([]);
    });
});

describe("Store.restore", () => {
    it("never carries the token of data saved by older versions", () => {
        const store = Store.restore({
            id: "store01",
            account: "EyeSeeTea",
            repository: "repo",
            token: "ghp_old",
            default: true,
        });

        expect(store.token).toBeUndefined();
        expect(store.default).toBe(true);
    });
});

describe("a store", () => {
    it("changes its default flag without altering the original", () => {
        const store = Store.createNew(draft).getOrThrow();

        const defaultStore = store.withDefault(true);

        expect(defaultStore.default).toBe(true);
        expect(store.default).toBe(false);
    });

    it("can be handed over as plain data without its token", () => {
        const store = Store.createNew(draft).getOrThrow();

        expect(store.toData()).toStrictEqual({
            id: store.id,
            account: "EyeSeeTea",
            repository: "metadata-store",
            default: false,
            publicAccess: "--------",
            userAccesses: [],
            userGroupAccesses: [],
        });
    });
});

function propertiesWithError(result: ReturnType<typeof Store.createNew>): string[] {
    return result.match({ success: () => [], error: errors => errors.map(error => error.property) });
}
