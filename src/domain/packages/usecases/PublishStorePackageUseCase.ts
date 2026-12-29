import _ from "lodash";
import moment from "moment";
import { Namespace } from "../../../data/storage/Namespaces";
import { Either } from "../../common/entities/Either";
import { UseCase } from "../../common/entities/UseCase";
import { DynamicRepositoryFactory } from "../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../instance/entities/Instance";
import { BaseModule } from "../../modules/entities/Module";
import { Store } from "../../stores/entities/Store";
import { GitHubError } from "../entities/Errors";
import { BasePackage } from "../entities/Package";
import { GitHubRepository, moduleFile } from "../repositories/GitHubRepository";

export type PublishStorePackageError =
    | GitHubError
    | "DEFAULT_STORE_NOT_FOUND"
    | "PACKAGE_NOT_FOUND"
    | "ALREADY_PUBLISHED";

export class PublishStorePackageUseCase implements UseCase {
    constructor(
        private repositoryFactory: DynamicRepositoryFactory,
        private gitHubRepository: GitHubRepository,
        private localInstance: Instance
    ) {}

    public async execute(packageId: string, force = false): Promise<Either<PublishStorePackageError, void>> {
        const storageClient = await this.repositoryFactory
            .configRepository(this.localInstance)
            .getStorageClientPromise();

        const defaultStore = await this.repositoryFactory.storeRepository(this.localInstance).getDefault();

        if (!defaultStore) return Either.error("DEFAULT_STORE_NOT_FOUND");

        const storedPackage = await storageClient.getObjectInCollection<BasePackage>(Namespace.PACKAGES, packageId);
        if (!storedPackage) return Either.error("PACKAGE_NOT_FOUND");

        const { contents, ...item } = storedPackage;
        const payload = { package: item, ...contents };
        const date = moment(item.created).format("YYYYMMDDHHmm");
        const folder = toPathName(item.module.name, "-") || item.module.id;
        const fileName = [
            toPathName(item.name, "-") || item.id,
            // The list of the store reads the version up to the next "-", so its tag cannot get new ones
            toPathName(item.version, "_"),
            item.dhisVersion,
            date,
        ].join("-");
        const path = `${folder}/${fileName}.json`;
        const branch = item.module.department.name.replace(/\s/g, "-");

        // Older versions of the app published with the original names
        const originalFileName = [item.name, item.version, item.dhisVersion, date].join("-");
        const originalPath = `${item.module.name}/${originalFileName}.json`;

        const published = await this.isPublished(defaultStore, branch, path, originalPath);
        if (published) return Either.error("ALREADY_PUBLISHED");

        const validation = await this.gitHubRepository.writeFile(
            defaultStore,
            branch,
            path,
            JSON.stringify(payload, null, 4)
        );

        if (validation.isError()) {
            if (force && validation.value.error === "BRANCH_NOT_FOUND") {
                await this.gitHubRepository.createBranch(defaultStore, branch);
                const validation = await this.gitHubRepository.writeFile(
                    defaultStore,
                    branch,
                    path,
                    JSON.stringify(payload, null, 4)
                );

                if (validation.isError()) return Either.error(validation.value.error);
            } else {
                return Either.error(validation.value.error);
            }
        }

        await this.createModuleFileIfRequired(defaultStore, branch, `${folder}/${moduleFile}`, item.module);

        return Either.success(undefined);
    }

    private async isPublished(store: Store, branch: string, path: string, originalPath: string): Promise<boolean> {
        const file = await this.gitHubRepository.readFile(store, branch, path);
        if (file.isSuccess()) return true;

        // The list of files is read by commit, so neither the branch nor the path go in the url
        const branches = await this.gitHubRepository.listBranches(store);
        const commit = branches.value.data?.find(({ name }) => name === branch)?.commit.sha;
        if (!commit) return false;

        const files = await this.gitHubRepository.listFiles(store, commit);
        return files.value.data?.some(file => [path, originalPath].includes(file.path)) ?? false;
    }

    private async createModuleFileIfRequired(
        store: Store,
        branch: string,
        path: string,
        moduleRef: Pick<BaseModule, "id" | "name" | "instance" | "department">
    ) {
        const validation = await this.gitHubRepository.writeFile(
            store,
            branch,
            path,
            JSON.stringify(moduleRef, null, 4)
        );

        if (validation.isError()) {
            return console.warn("An error creating the module file has ocurred");
        }
    }
}

/**
 * A path goes in the url of the request, and the Route of DHIS2 cannot forward spaces nor accents (2.42+),
 * while "#" and "?" cut the name short in every version.
 */
function toPathName(name: string, separator: string): string {
    return _.deburr(name)
        .replace(/[^\w.-]+/g, separator)
        .split(separator)
        .filter(part => part !== "")
        .join(separator);
}
