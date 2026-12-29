import { describe, expect, it } from "vitest";
import { Either } from "../../../common/entities/Either";
import { DynamicRepositoryFactory } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { Store } from "../../../stores/entities/Store";
import { GitHubRepository } from "../../repositories/GitHubRepository";
import { ListStorePackagesUseCase } from "../ListStorePackagesUseCase";
import { PublishStorePackageUseCase } from "../PublishStorePackageUseCase";

const localInstance = Instance.build({ type: "local", name: "Local", url: "http://origin.test" });
const store = Store.restore({ id: "store01", account: "EyeSeeTea", repository: "packages", default: true });

type PackageNames = { name?: string; version?: string; moduleName?: string; department?: string };

describe("Packages of a store", () => {
    // DHIS2 2.42+ rejects spaces and accents in the url of a Route, and the url also cuts a name at "#" or "?"
    it("should publish a package without spaces, accents or symbols in its path", async () => {
        const { publish, publishedPaths } = givenAStore();

        await publish({ name: "Vacunación Niños #1", moduleName: "TB / VIH (50%)" });

        expect(publishedPaths()).toEqual([
            "TB-VIH-50/Vacunacion-Ninos-1-1.0.0-2.43-202612291430.json",
            "TB-VIH-50/.module.json",
        ]);
    });

    it("should name the files after the ids when the names have no latin letters", async () => {
        const { publish, publishedPaths } = givenAStore();

        await publish({ name: "تطعيم", moduleName: "疫苗" });

        expect(publishedPaths()).toEqual(["module01/package01-1.0.0-2.43-202612291430.json", "module01/.module.json"]);
    });

    it("should list a published package with its version tag and the original name of its module", async () => {
        const { publish, list } = givenAStore();

        await publish({ name: "Package of Niños", version: "1.0.0-first try", moduleName: "Niños" });

        expect(await list()).toEqual([{ name: "Package-of-Ninos", version: "1.0.0-first_try", module: "Niños" }]);
    });

    // The name of a branch comes from the department, and it cannot travel in the url either
    it("should list the packages of a branch without putting its name in the request", async () => {
        const { publish, list, listedRefs } = givenAStore();
        await publish({ department: "España" });

        const packages = await list();

        expect(packages).toHaveLength(1);
        expect(listedRefs).toEqual(["commit-of-branch-1"]);
    });

    // On a branch with accents the file cannot be asked for by its name
    it("should not publish a package twice", async () => {
        const { publish } = givenAStore();
        await publish({ department: "España" });

        expect(await publish({ department: "España" })).toBe("ALREADY_PUBLISHED");
    });

    it("should publish a package to a branch that holds other packages", async () => {
        const { publish, givenAPublishedFile } = givenAStore();
        givenAPublishedFile("Staff", "Other/Other-1.0.0-2.43-202612291430.json");

        expect(await publish()).toBe("PUBLISHED");
    });

    it("should recognise a package published before with its original names", async () => {
        const { publish, givenAPublishedFile, publishedPaths } = givenAStore();
        const originalPath = "TB VIH/Vacunación Niños-1.0.0-2.43-202612291430.json";
        givenAPublishedFile("Staff", originalPath);

        const outcome = await publish({ name: "Vacunación Niños", moduleName: "TB VIH" });

        expect(outcome).toBe("ALREADY_PUBLISHED");
        expect(publishedPaths()).toEqual([originalPath]);
    });
});

function givenAStore() {
    const branches: { name: string; sha: string; files: Record<string, string> }[] = [];
    const listedRefs: string[] = [];
    let storedPackage: object;

    const branchNamed = (name: string) => {
        const existing = branches.find(branch => branch.name === name);
        if (existing) return existing;

        const branch = { name, sha: `commit-of-branch-${branches.length + 1}`, files: {} };
        branches.push(branch);
        return branch;
    };

    const gitHubRepository: Partial<GitHubRepository> = {
        readFile: async () => Either.error("NOT_FOUND"),
        writeFile: async (_store, branch, path, content) => {
            branchNamed(branch).files[path] = content;
            return Either.success(undefined);
        },
        listBranches: async () =>
            Either.success(branches.map(({ name, sha }) => ({ name, commit: { sha, url: "" }, protected: false }))),
        listFiles: async (_store, ref) => {
            listedRefs.push(ref);
            const branch = branches.find(branch => branch.sha === ref);
            if (!branch) return Either.error("NOT_FOUND");

            return Either.success(
                Object.entries(branch.files).map(([path, content]) => ({
                    path,
                    type: "blob" as const,
                    sha: path,
                    url: content,
                }))
            );
        },
        // The url of a fake file is its own content
        request: async <T>(_store: Store, url: string) => ({ encoding: "utf8", content: url } as unknown as T),
        readFileContents: <T>(_encoding: string, content: string) => Either.success(JSON.parse(content) as T),
    };

    const repositoryFactory = {
        configRepository: () => ({
            getStorageClientPromise: async () => ({ getObjectInCollection: async () => storedPackage }),
        }),
        storeRepository: () => ({ getDefault: async () => store, getById: async () => store }),
    } as unknown as DynamicRepositoryFactory;

    const repository = gitHubRepository as GitHubRepository;

    return {
        listedRefs,
        givenAPublishedFile: (branch: string, path: string) => {
            branchNamed(branch).files[path] = "{}";
        },
        publishedPaths: () => branches.flatMap(branch => Object.keys(branch.files)),
        publish: async (names: PackageNames = {}) => {
            storedPackage = aPackage(names);
            const useCase = new PublishStorePackageUseCase(repositoryFactory, repository, localInstance);
            const result = await useCase.execute("package01");
            return result.isError() ? result.value.error : "PUBLISHED";
        },
        list: async () => {
            const useCase = new ListStorePackagesUseCase(repositoryFactory, repository, localInstance);
            const result = await useCase.execute(store.id);

            return result.value.data?.map(({ name, version, module }) => ({ name, version, module: module.name }));
        },
    };
}

function aPackage({ name = "Package", version = "1.0.0", moduleName = "Module", department = "Staff" }: PackageNames) {
    return {
        id: "package01",
        name,
        version,
        dhisVersion: "2.43",
        created: new Date(2026, 11, 29, 14, 30),
        module: { id: "module01", name: moduleName, department: { id: "group01", name: department } },
        contents: {},
    };
}
