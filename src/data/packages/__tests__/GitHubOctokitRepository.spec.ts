import { Response, Server } from "miragejs";
import { afterEach, describe, expect, it } from "vitest";
import { Instance } from "../../../domain/instance/entities/Instance";
import { Store, StoreData } from "../../../domain/stores/entities/Store";
import { startDhis } from "../../../utils/dhisServer";
import { GitHubOctokitRepository } from "../GitHubOctokitRepository";

const localInstance = Instance.build({ url: "http://origin.test", name: "Local", type: "local" });

const storeData: StoreData = { id: "store01", account: "EyeSeeTea", repository: "metadata-store", default: false };
const store = Store.restore(storeData);
const token = "ghp_secret";

const withToken = (token: string) => Store.createExisting({ ...storeData, token }).getOrThrow();

const branch = { name: "main", commit: { sha: "abc", url: "" }, protected: false };
const contentsUrl = "http://origin.test/api/routes/store01/run/repos/EyeSeeTea/metadata-store/contents";

const fileRequestUrls = (requests: { url: string }[]) =>
    requests.map(({ url }) => url).filter(url => url.includes("/contents/"));
const withoutQuery = (url: string) => url.split("?")[0];

type GitHubFailure = { status: number; message: string };
const badCredentials: GitHubFailure = { status: 401, message: "Bad credentials" };
const notFound: GitHubFailure = { status: 404, message: "Not Found" };

// GitHub sends the url of its documentation with every error, and Octokit appends it to the message
const failureResponse = ({ status, message }: GitHubFailure) =>
    new Response(status, {}, { message, documentation_url: "https://docs.github.com/rest" });

describe("GitHubOctokitRepository", () => {
    const servers: Server[] = [];

    afterEach(() => servers.splice(0).forEach(server => server.shutdown()));

    describe("requests of a saved store", () => {
        it("go through the route of the store, without any authorization", async () => {
            const { repository, runRequests } = givenAGitHubRepository();

            const result = await repository.listBranches(store);

            expect(result.value.data).toEqual([branch]);
            expect(runRequests).toEqual([
                { routeId: "store01", path: "repos/EyeSeeTea/metadata-store/branches", authorization: undefined },
            ]);
        });

        it("rewrites the absolute GitHub urls to the route", async () => {
            const { repository, runRequests } = givenAGitHubRepository();

            await repository.request(store, "https://api.github.com/repos/EyeSeeTea/metadata-store/git/blobs/abc");

            expect(runRequests).toEqual([
                { routeId: "store01", path: "repos/EyeSeeTea/metadata-store/git/blobs/abc", authorization: undefined },
            ]);
        });

        // DHIS2 answers 400 to an encoded slash in the path of a route
        it("keeps the slashes of a file path, without encoding them", async () => {
            const { repository, requests } = givenAGitHubRepository();

            await repository.writeFile(store, "main", "module/package.json", "{}");

            const fileUrl = `${contentsUrl}/module/package.json`;
            // The file is read to get its sha and then written
            expect(fileRequestUrls(requests).map(withoutQuery)).toEqual([fileUrl, fileUrl]);
        });

        it("leaves the slashes of a branch encoded in the query", async () => {
            const { repository, requests } = givenAGitHubRepository();

            await repository.readFile(store, "department/one", "package.json");

            expect(fileRequestUrls(requests)).toEqual([`${contentsUrl}/package.json?ref=department%2Fone`]);
        });

        it("does not fail for a store that comes without token", async () => {
            const { repository } = givenAGitHubRepository();

            const result = await repository.createBranch(store, "new-branch");

            expect(result.isSuccess()).toBe(true);
        });
    });

    describe("validateStore", () => {
        it("validates the token with a temporary route and deletes it afterwards", async () => {
            const { repository, routeWrites, runRequests } = givenAGitHubRepository();

            const result = await repository.validateStore(withToken(token));

            expect(result.value.data).toEqual({ read: true, write: true });
            const [created, deleted] = routeWrites;
            expect(created).toMatchObject({
                method: "POST",
                route: { auth: { headers: { Authorization: `Bearer ${token}` } } },
            });
            expect(deleted).toMatchObject({ method: "DELETE", routeId: created?.route?.id });
            expect(created?.route?.id).not.toBe(store.id);
            expect(runRequests.map(request => request.routeId)).toEqual([created?.route?.id, created?.route?.id]);
        });

        it("never touches the route saved for the store", async () => {
            const { repository, routeWrites } = givenAGitHubRepository({ existingRouteIds: [store.id] });

            await repository.validateStore(withToken(token));

            expect(routeWrites.map(write => write.route?.id ?? write.routeId)).not.toContain(store.id);
        });

        it("deletes the temporary route when GitHub rejects the token", async () => {
            const { repository, routeWrites } = givenAGitHubRepository({ failure: badCredentials });

            const result = await repository.validateStore(withToken(token));

            expect(result.value.error).toBe("BAD_CREDENTIALS");
            expect(routeWrites.map(write => write.method)).toEqual(["POST", "DELETE"]);
        });

        it("validates the route saved for the store when the token is empty", async () => {
            const { repository, routeWrites, runRequests } = givenAGitHubRepository({ existingRouteIds: [store.id] });

            const result = await repository.validateStore(store);

            expect(result.value.data).toEqual({ read: true, write: true });
            expect(routeWrites).toEqual([]);
            expect(runRequests.map(request => request.routeId)).toEqual([store.id, store.id]);
        });

        it("reports a token storage error when the temporary route cannot be created", async () => {
            const { repository, runRequests } = givenAGitHubRepository({ failingRouteWrites: true });

            const result = await repository.validateStore(withToken(token));

            expect(result.value.error).toBe("TOKEN_STORAGE_ERROR");
            expect(runRequests).toEqual([]);
        });

        it("reports a token storage error when the saved route cannot be checked", async () => {
            const { repository, runRequests } = givenAGitHubRepository({ failingRouteReads: true });

            const result = await repository.validateStore(store);

            expect(result.value.error).toBe("TOKEN_STORAGE_ERROR");
            expect(runRequests).toEqual([]);
        });

        it("does not create any route without token", async () => {
            const { repository, routeWrites } = givenAGitHubRepository();

            const result = await repository.validateStore(store);

            expect(result.value.error).toBe("NO_TOKEN");
            expect(routeWrites).toEqual([]);
        });
    });

    describe("errors of GitHub", () => {
        it("reports a repository that does not exist", async () => {
            const { repository } = givenAGitHubRepository({ existingRouteIds: [store.id], failure: notFound });

            const result = await repository.validateStore(store);

            expect(result.value.error).toBe("NOT_FOUND");
        });

        it("reports missing write permissions when GitHub does not find the file to write", async () => {
            const { repository } = givenAGitHubRepository({ failure: notFound });

            const result = await repository.writeFile(store, "main", "package.json", "{}");

            expect(result.value.error).toBe("WRITE_PERMISSIONS");
        });

        it("reports a branch that does not exist when writing a file", async () => {
            const { repository } = givenAGitHubRepository({
                failure: { status: 404, message: "Branch missing not found" },
            });

            const result = await repository.writeFile(store, "missing", "package.json", "{}");

            expect(result.value.error).toBe("BRANCH_NOT_FOUND");
        });
    });

    describe("contract", () => {
        it("sends the GitHub token only to the route endpoint of DHIS2, never to GitHub", async () => {
            const { repository, requests } = givenAGitHubRepository();

            await repository.validateStore(withToken(token));

            const runs = requests.filter(request => request.url.includes("/run/"));
            expect(runs.length).toBeGreaterThan(0);
            expect(requests.filter(request => request.url.includes("api.github.com"))).toEqual([]);
            expect(runs.filter(request => JSON.stringify(request).includes(token))).toEqual([]);
        });
    });

    function givenAGitHubRepository(
        options: {
            existingRouteIds?: string[];
            failure?: GitHubFailure;
            failingRouteWrites?: boolean;
            failingRouteReads?: boolean;
        } = {}
    ) {
        const { existingRouteIds = [], failure, failingRouteWrites = false, failingRouteReads = false } = options;
        const runRequests: { routeId: string; path: string; authorization: string | undefined }[] = [];
        const routeWrites: { method: string; routeId?: string; route?: { id: string } }[] = [];
        const requests: { url: string; headers: Record<string, string> }[] = [];
        const routeIds = new Set(existingRouteIds);

        const server = startDhis({ urlPrefix: localInstance.url });
        servers.push(server);

        server.pretender.handledRequest = (_verb: string, path: string, request: any) => {
            requests.push({ url: path, headers: request.requestHeaders });
        };

        server.get("/routes", async (_schema, request) => {
            if (failingRouteReads) return new Response(500, {}, { status: "ERROR" });

            const wantedId = String(request.queryParams.filter ?? "").replace("id:eq:", "");
            return { routes: [...routeIds].filter(id => id === wantedId).map(id => ({ id })) };
        });
        server.post("/routes", async (_schema, request) => {
            const route = JSON.parse(request.requestBody);
            if (failingRouteWrites) return new Response(403, {}, { status: "ERROR" });
            routeIds.add(route.id);
            routeWrites.push({ method: "POST", route });
            return { status: "OK" };
        });
        server.put("/routes/:id", async (_schema, request) => {
            routeWrites.push({ method: "PUT", route: JSON.parse(request.requestBody) });
            return { status: "OK" };
        });
        server.delete("/routes/:id", async (_schema, request) => {
            routeIds.delete(request.params.id);
            routeWrites.push({ method: "DELETE", routeId: request.params.id });
            return { status: "OK" };
        });

        server.get("/routes/:id/run/*path", async (_schema, request) => {
            const path = request.params.path;
            runRequests.push({
                routeId: request.params.id,
                path,
                authorization: request.requestHeaders.authorization,
            });

            if (failure) return failureResponse(failure);
            if (path === "user") return { login: "me" };
            if (path.endsWith("/permission")) return { permission: "write" };
            return path.endsWith("/branches") ? [branch] : { default_branch: "main" };
        });

        server.post("/routes/:id/run/*path", async () => ({ ref: "refs/heads/new-branch" }));
        server.put("/routes/:id/run/*path", async () => (failure ? failureResponse(failure) : {}));

        return { repository: new GitHubOctokitRepository(localInstance), runRequests, routeWrites, requests };
    }
});
