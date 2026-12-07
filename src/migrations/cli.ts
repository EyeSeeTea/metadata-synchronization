import { Instance } from "../domain/instance/entities/Instance";
import { CompositionRoot } from "../presentation/CompositionRoot";
import { D2Api } from "../types/d2-api";
import { extractConnection } from "./cliParams";

async function main() {
    const [fullUrl] = process.argv.slice(2);
    const { baseUrl, username, password } = extractConnection(fullUrl);
    if (!username || !password || !baseUrl) throw new Error("Usage: index.ts DHIS2_URL");

    const api = new D2Api({
        baseUrl: baseUrl,
        backend: "fetch",
        auth: { username: username, password: password },
    });
    const version = await api.getVersion();
    const instance = Instance.build({
        type: "local",
        name: "This instance",
        url: baseUrl,
        username: username,
        password: password,
        version,
    });

    const compositionRoot = new CompositionRoot(instance);
    await compositionRoot.migrations.run(console.debug);
}

main();
