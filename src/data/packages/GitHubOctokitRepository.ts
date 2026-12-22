import { Octokit } from "@octokit/rest";
import { generateUid } from "d2/uid";
import _ from "lodash";
import { Either } from "../../domain/common/entities/Either";
import { GitHubError, GitHubListError } from "../../domain/packages/entities/Errors";
import { GithubBranch } from "../../domain/packages/entities/GithubBranch";
import { GithubFile } from "../../domain/packages/entities/GithubFile";
import { Id } from "../../domain/common/entities/Schemas";
import { Instance } from "../../domain/instance/entities/Instance";
import { Store } from "../../domain/stores/entities/Store";
import { StorePermissions } from "../../domain/stores/entities/StorePermissions";
import { GitHubRepository } from "../../domain/packages/repositories/GitHubRepository";
import { cache } from "../../utils/cache";
import { getD2APiFromInstance, getRouteRunUrl, removeTrailingSlash } from "../../utils/d2-utils";
import { RoutesD2Api } from "../routes/RoutesD2Api";
import { buildGithubStoreRoute, GITHUB_API_URL } from "../stores/StoreRoute";

// Octokit encodes the slashes of a file path, and DHIS2 answers 400 to an encoded slash. The query is left as it is.
function fetchWithPlainSlashes(url: string, options?: RequestInit) {
    const urlWithPlainPath = url.replace(/^[^?]*/, path => path.replace(/%2F/gi, "/"));

    return fetch(urlWithPlainPath, options);
}

/**
 * Every request goes through the DHIS2 Route of the store, which holds the GitHub token.
 * The token of a store is only read to validate it before saving.
 */
export class GitHubOctokitRepository implements GitHubRepository {
    private routes: RoutesD2Api;

    constructor(private localInstance: Instance) {
        this.routes = new RoutesD2Api(getD2APiFromInstance(localInstance));
    }

    @cache()
    public async request<T>(store: Store, url: string): Promise<T> {
        const octokit = this.getOctoKit(store.id);
        // GitHub returns absolute urls (blobs) that ignore the base url and would skip the route, so they are rewritten
        const routeUrl = url.startsWith(`${GITHUB_API_URL}/`) ? url.slice(GITHUB_API_URL.length) : url;
        const result = await octokit.request(`GET ${routeUrl}`);
        return result.data as T;
    }

    public async listFiles(store: Store, branch: string): Promise<Either<GitHubListError, GithubFile[]>> {
        try {
            const { id, account, repository } = store;
            const octokit = this.getOctoKit(id);

            const { data } = await octokit.git.getTree({
                owner: account,
                repo: repository,
                tree_sha: branch,
                recursive: "true",
            });

            if (data.truncated) return Either.error("LIST_TRUNCATED");

            const items: GithubFile[] = data.tree.map(({ path = "", type, sha = "", url = "" }) => ({
                path,
                type: type as "blob" | "tree",
                sha,
                url,
            }));

            return Either.success(items);
        } catch (error: any) {
            return Either.error(this.validateError(error));
        }
    }

    public async readFile<T>(store: Store, branch: string, path: string): Promise<Either<GitHubError, T>> {
        try {
            const { encoding, content } = await this.getFile(store, branch, path);
            return this.readFileContents(encoding, content);
        } catch (error: any) {
            return Either.error(this.validateError(error));
        }
    }

    public readFileContents<T>(encoding: string, content: string): Either<GitHubError, T> {
        try {
            if (encoding !== "base64") throw new Error("File encoding not supported");
            const result = Buffer.from(content, "base64").toString("utf8");

            return Either.success(this.parseFileContents(result) as T);
        } catch (error: any) {
            return Either.error(this.validateError(error));
        }
    }

    public async writeFile(
        store: Store,
        branch: string,
        path: string,
        content: string
    ): Promise<Either<GitHubError, void>> {
        try {
            const { id, account, repository } = store;
            const octokit = this.getOctoKit(id);

            await octokit.repos.createOrUpdateFileContents({
                owner: account,
                repo: repository,
                branch,
                path,
                message: `Updating file ${path}`,
                content: Buffer.from(content).toString("base64"),
                sha: await this.getFileSha(store, branch, path),
                author: {
                    name: "Test",
                    email: "test@eyeseetea.com",
                },
                commiter: {
                    name: "Test",
                    email: "test@eyeseetea.com",
                },
            });

            return Either.success(undefined);
        } catch (error: any) {
            const reason = this.validateError(error);

            // GitHub API returns 404 if user does not have write permissions
            return Either.error(reason === "NOT_FOUND" ? "WRITE_PERMISSIONS" : reason);
        }
    }

    public async deleteFile(store: Store, branch: string, path: string): Promise<Either<GitHubError, void>> {
        try {
            const { id, account, repository } = store;
            const octokit = this.getOctoKit(id);
            const sha = await this.getFileSha(store, branch, path);
            if (!sha) return Either.error("NOT_FOUND");

            await octokit.repos.deleteFile({
                owner: account,
                repo: repository,
                branch,
                path,
                message: `Delete file ${path}`,
                sha,
                author: {
                    name: "Test",
                    email: "test@eyeseetea.com",
                },
                commiter: {
                    name: "Test",
                    email: "test@eyeseetea.com",
                },
            });

            return Either.success(undefined);
        } catch (error: any) {
            return Either.error(this.validateError(error));
        }
    }

    public async listBranches(store: Store): Promise<Either<GitHubError, GithubBranch[]>> {
        try {
            const { id, account, repository } = store;
            const octokit = this.getOctoKit(id);

            const { data } = await octokit.repos.listBranches({
                owner: account,
                repo: repository,
            });

            const items: GithubBranch[] = data.map(branch => _.pick(branch, ["name", "commit", "protected"]));

            return Either.success(items);
        } catch (error: any) {
            return Either.error(this.validateError(error));
        }
    }

    public async createBranch(store: Store, branch: string): Promise<Either<GitHubError, void>> {
        try {
            const { id, account, repository } = store;
            const octokit = this.getOctoKit(id);

            const { default_branch } = await this.getRepoInfo(store);
            const branches = await this.listBranches(store);
            const baseBranch = branches.value.data?.find(({ name }) => name === default_branch);
            if (!baseBranch) return Either.error("BRANCH_NOT_FOUND");

            await octokit.git.createRef({
                owner: account,
                repo: repository,
                ref: `refs/heads/${branch}`,
                sha: baseBranch.commit.sha,
            });

            return Either.success(undefined);
        } catch (error: any) {
            return Either.error(this.validateError(error));
        }
    }

    // A token comes from the form and is checked with a temporary route, so a wrong token never replaces
    // the one saved. Without a token the saved route of the store is checked instead.
    public async validateStore(store: Store): Promise<Either<GitHubError, StorePermissions>> {
        const token = store.token?.trim();

        return token ? this.validateWithTemporaryRoute(store, token) : this.validateWithSavedRoute(store);
    }

    private async validateWithTemporaryRoute(
        store: Store,
        token: string
    ): Promise<Either<GitHubError, StorePermissions>> {
        const routeId = generateUid();

        try {
            await this.routes.upsert(buildGithubStoreRoute({ ...store, id: routeId }, token));
            return await this.getPermissions(store, routeId);
        } catch (error: any) {
            console.error("Cannot create the route to validate the store", error);
            return Either.error("TOKEN_STORAGE_ERROR");
        } finally {
            await this.routes.delete(routeId).catch(error => console.error("Cannot delete temporary route", error));
        }
    }

    private async validateWithSavedRoute(store: Store): Promise<Either<GitHubError, StorePermissions>> {
        try {
            if (!(await this.routes.exists(store.id))) return Either.error("NO_TOKEN");
        } catch (error: any) {
            console.error("Cannot check the route of the store", error);
            return Either.error("TOKEN_STORAGE_ERROR");
        }

        return this.getPermissions(store, store.id);
    }

    // Errors of GitHub are returned, never thrown
    private async getPermissions(
        { account, repository }: Store,
        routeId: Id
    ): Promise<Either<GitHubError, StorePermissions>> {
        try {
            const octokit = this.getOctoKit(routeId);
            const { data: user } = await octokit.users.getAuthenticated();

            const {
                data: { permission },
            } = await octokit.repos.getCollaboratorPermissionLevel({
                owner: account,
                repo: repository,
                username: user.login,
            });

            return Either.success({
                read: permission !== "none",
                write: permission === "admin" || permission === "write",
            });
        } catch (error: any) {
            return Either.error(this.validateError(error));
        }
    }

    private async getRepoInfo({ id, account, repository }: Store) {
        const octokit = this.getOctoKit(id);
        const { data } = await octokit.repos.get({
            owner: account,
            repo: repository,
        });
        return data;
    }

    @cache()
    private getOctoKit(routeId: Id): Octokit {
        const octokit = new Octokit({
            baseUrl: removeTrailingSlash(getRouteRunUrl(this.localInstance, routeId)),
            request: { fetch: fetchWithPlainSlashes },
        });

        // Only the credentials of the local instance (development): the GitHub token never gets here
        const { auth } = this.localInstance;
        if (auth) {
            octokit.hook.before("request", options => {
                options.headers.authorization = `Basic ${btoa(`${auth.username}:${auth.password}`)}`;
            });
        }

        return octokit;
    }

    private validateComplexErrors(error: Error): GitHubError | undefined {
        if (/Branch.*not found/.test(error.message)) {
            return "BRANCH_NOT_FOUND";
        }
    }

    // The status is compared because Octokit appends the url of the documentation to the message
    private validateError(error: Error & { status?: number }): GitHubError {
        const complexError = this.validateComplexErrors(error);
        if (complexError) return complexError;

        switch (error.status) {
            case 404:
                return "NOT_FOUND";
            case 401:
                return "BAD_CREDENTIALS";
            default:
                console.error("Unknown error", error);
                return "UNKNOWN";
        }
    }

    private async getFileSha(store: Store, branch: string, path: string): Promise<string | undefined> {
        try {
            const { sha } = await this.getFile(store, branch, path);
            return sha;
        } catch (error: any) {
            return undefined;
        }
    }

    private async getFile(
        store: Store,
        branch: string,
        path: string
    ): Promise<{ encoding: string; content: string; sha: string }> {
        const { id, account, repository } = store;
        const octokit = this.getOctoKit(id);

        try {
            const { data } = await octokit.repos.getContent({
                owner: account,
                repo: repository,
                ref: branch,
                path,
            });

            return data as { encoding: string; content: string; sha: string };
        } catch (error: any) {
            if (!error.errors?.find((error: { code?: string }) => error.code === "too_large")) {
                throw error;
            }

            const files = await this.listFiles(store, branch);
            const file = files.value.data?.find(file => file.path === path);
            if (!file) throw new Error("Not Found");

            const { data } = await octokit.git.getBlob({
                owner: account,
                repo: repository,
                file_sha: file.sha,
            });

            return data;
        }
    }

    private parseFileContents(contents: string): unknown {
        try {
            return JSON.parse(contents);
        } catch (error: any) {
            return contents;
        }
    }
}
