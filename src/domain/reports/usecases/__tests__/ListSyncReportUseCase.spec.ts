import { describe, expect, it } from "vitest";
import { DynamicRepositoryFactory } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { SynchronizationReport } from "../../entities/SynchronizationReport";
import { ListSyncReportUseCase } from "../ListSyncReportUseCase";

const globalLabel = "wmr-global-step4-sync";
const regionalLabel = "wmr-regional-step4-sync";

const reports = [
    givenReport("global", [globalLabel]),
    givenReport("regional", [regionalLabel]),
    givenReport("step3"),
    givenReport("coreRule"),
];

describe("ListSyncReportUseCase", () => {
    describe("labels filter", () => {
        it("keeps the reports with any of the labels", async () => {
            const { rows, pager } = await listWith({ labels: [globalLabel, regionalLabel] });

            expect({ ids: rows.map(({ id }) => id), total: pager.total }).toEqual({
                ids: ["global", "regional"],
                total: 2,
            });
        });

        it("keeps only one flow with one label", async () => {
            const { rows } = await listWith({ labels: [regionalLabel] });

            expect(rows.map(({ id }) => id)).toEqual(["regional"]);
        });

        it("keeps every report, labelled or not, without the filter", async () => {
            const { rows } = await listWith({});

            expect(rows.map(({ id }) => id)).toEqual(["coreRule", "global", "regional", "step3"]);
        });
    });
});

function givenReport(id: string, labels?: string[]): SynchronizationReport {
    return SynchronizationReport.build({ id, user: "admin", status: "DONE", types: [], type: "aggregated", labels });
}

function listWith(filters: { labels?: string[] }) {
    const repositoryFactory = {
        reportsRepository: () => ({ list: async () => reports }),
    } as unknown as DynamicRepositoryFactory;
    const localInstance = Instance.build({ url: "http://origin.test", name: "Local", type: "local" });

    return new ListSyncReportUseCase(repositoryFactory, localInstance).execute({ filters });
}
