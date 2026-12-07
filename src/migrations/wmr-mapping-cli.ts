/* eslint-disable no-console -- command-line script: the console is its output */
import { WmrFlowKind, wmrFlowKinds } from "../domain/entities/wmr/entities/WmrFlowKind";
import { Instance } from "../domain/instance/entities/Instance";
import { CompositionRoot } from "../presentation/CompositionRoot";
import { D2Api } from "../types/d2-api";
import { extractConnection } from "./cliParams";

const usage =
    "Usage: yarn migrate-wmr-mapping DHIS2_URL --instance TARGET_INSTANCE_ID --flow global|regional [--apply]";

type CliArgs = Readonly<{ url: string; instanceId: string; flowKind: WmrFlowKind; apply: boolean }>;

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const { baseUrl, username, password } = extractConnection(args.url);
    if (!username || !password) throw new Error(usage);
    const api = new D2Api({ baseUrl, backend: "fetch", auth: { username, password } });
    const version = await api.getVersion();
    const localInstance = Instance.build({
        type: "local",
        name: "This instance",
        url: baseUrl,
        username,
        password,
        version,
    });
    const compositionRoot = new CompositionRoot(localInstance);

    const targetInstance = (await compositionRoot.instances.getById(args.instanceId)).match({
        success: instance => instance,
        error: () => {
            throw new Error(`Target instance not found: ${args.instanceId}`);
        },
    });
    const settings = await compositionRoot.wmr.settings();
    const destination = settings.destinations[args.flowKind];
    if (!destination) throw new Error(`The ${args.flowKind} destination data set is not installed`);

    const { added, conflicts } = await compositionRoot.wmr.migrateLocalMapping(
        targetInstance,
        destination.dataElementsIds,
        { dryRun: !args.apply }
    );

    console.info(`Target instance: ${targetInstance.name} (${targetInstance.id})`);
    console.info(`Destination data set: ${destination.name} (${destination.dataElementsIds.length} data elements)`);
    console.info(
        `Rows ${args.apply ? "copied" : "to copy"} from the LOCAL mapping: ${added.length} ${added.join(", ")}`
    );
    conflicts.forEach(({ sourceId, localMappedId, targetMappedId }) =>
        console.info(`Not copied, the target mapping maps ${sourceId} to ${targetMappedId} (LOCAL: ${localMappedId})`)
    );
    if (!args.apply) console.info("Dry run: nothing written. Run again with --apply to write the target mapping.");
}

function parseArgs(argv: ReadonlyArray<string>): CliArgs {
    const [url] = argv;
    const valueOf = (flag: string) => {
        const index = argv.indexOf(flag);
        return index >= 0 ? argv[index + 1] : undefined;
    };
    const instanceId = valueOf("--instance");
    const flowKind = wmrFlowKinds.find(kind => kind === valueOf("--flow"));
    if (!url || !instanceId || !flowKind) throw new Error(usage);

    return { url, instanceId, flowKind, apply: argv.includes("--apply") };
}

main().catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});
