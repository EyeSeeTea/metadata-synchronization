import moment from "moment";
import { describe, expect, it, vi } from "vitest";
import { wmrFlowDefinitions } from "../../../../../domain/entities/wmr/entities/WmrFlowKind";
import { WmrMonthRange } from "../../../../../domain/entities/wmr/entities/WmrSyncFlow";
import { SynchronizationReport } from "../../../../../domain/reports/entities/SynchronizationReport";
import { SynchronizationRule } from "../../../../../domain/rules/entities/SynchronizationRule";
import {
    buildWmrLocalSyncRule,
    describeWmrSkippedMappings,
    summarizeWmrLocalSync,
    syncWithDryRun,
} from "../useSyncLocalWmr";

vi.hoisted(() => {
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: { getItem: () => null },
    });
});

const buildReport = (result: Record<string, unknown>, status = "DONE") => {
    const report = SynchronizationReport.build({
        type: "aggregated",
        user: "test-user",
        status: status as "DONE",
        types: [],
    });
    report.addSyncResult({
        instance: { id: "LOCAL", name: "This instance" },
        date: new Date("2026-01-01T00:00:00.000Z"),
        type: "aggregated",
        ...result,
    } as any);
    return report;
};

const buildStatsReport = (imported: number, updated: number, ignored: number) =>
    buildReport({ status: "SUCCESS", stats: { imported, updated, ignored, deleted: 0 } });

describe("summarizeWmrLocalSync", () => {
    it("reports a failed result as an error", () => {
        expect(summarizeWmrLocalSync(buildReport({ status: "ERROR", message: "Source unavailable" }))).toEqual({
            type: "error",
            message: "Source unavailable",
        });
    });

    it("reports the import conflicts instead of the import description", () => {
        const periodNotOpen = "Period: `202505` is not open for this data set at this time: `CWuqJ3dtQC4`";
        const report = buildReport({
            status: "WARNING",
            message: "Import process completed successfully",
            stats: { imported: 0, updated: 0, ignored: 10, deleted: 0 },
            errors: [
                { id: "202505", message: periodNotOpen },
                { id: "202505", message: periodNotOpen },
            ],
        });

        expect(summarizeWmrLocalSync(report)).toEqual({ type: "error", message: periodNotOpen });
    });

    it("reports created, updated and unchanged values when any value was written", () => {
        expect(summarizeWmrLocalSync(buildStatsReport(2, 3, 1))).toEqual({
            type: "success",
            message: "2 created, 3 updated, 1 unchanged",
        });
    });

    it("reports an info when every value was already up to date", () => {
        expect(summarizeWmrLocalSync(buildStatsReport(0, 0, 4))).toEqual({
            type: "info",
            message: "The 4 values were already up to date",
        });
    });

    it("reports a warning when the period has no values for the mapped data elements", () => {
        expect(summarizeWmrLocalSync(buildStatsReport(0, 0, 0))).toEqual({
            type: "warning",
            message: "There are no values for the mapped data elements in the period",
        });
    });
});

describe("syncWithDryRun", () => {
    const periodAfterLatestOpen = "Period: `2026` is after latest open future period: `2025`";

    it("does not write when the dry run has conflicts", async () => {
        const conflictsReport = buildReport({
            status: "WARNING",
            stats: { imported: 0, updated: 0, ignored: 1, deleted: 0 },
            errors: [{ id: "2026", message: periodAfterLatestOpen }],
        });
        const synchronize = vi.fn(async (_dryRun: boolean) => conflictsReport);

        await expect(syncWithDryRun(synchronize)).resolves.toEqual({ type: "error", message: periodAfterLatestOpen });
        expect(synchronize.mock.calls).toEqual([[true]]);
    });

    it("writes after a dry run without conflicts and reports the real import", async () => {
        const synchronize = vi.fn(async (dryRun: boolean) =>
            dryRun ? buildStatsReport(5, 0, 0) : buildStatsReport(2, 3, 0)
        );

        await expect(syncWithDryRun(synchronize)).resolves.toEqual({
            type: "success",
            message: "2 created, 3 updated, 0 unchanged",
        });
        expect(synchronize.mock.calls).toEqual([[true], [false]]);
    });
});

describe("buildWmrLocalSyncRule", () => {
    const marchToJune: WmrMonthRange = { from: "202503", to: "202506" };
    const orgUnitPath = "/ImspTQPwCqd/O6uvpzGd5pu/YuQRtpLP10I";
    const yearRule = SynchronizationRule.createOnDemand("aggregated").updateDataSyncPeriod("LAST_YEAR");

    const buildRule = (flowKind: keyof typeof wmrFlowDefinitions, rule = yearRule) =>
        buildWmrLocalSyncRule(rule, {
            definition: wmrFlowDefinitions[flowKind],
            syncIds: { metadataIds: ["bjyXcVn0Slk"], mappedIndicatorIds: [] },
            orgUnitPaths: [orgUnitPath],
            monthRange: marchToJune,
        });

    const buildPeriodParams = (flowKind: keyof typeof wmrFlowDefinitions) => {
        const { period, startDate, endDate } = buildRule(flowKind).dataParams;
        const formatDay = (date: Date | undefined) => date && moment(date).format("YYYY-MM-DD");
        return { period, startDate: formatDay(startDate), endDate: formatDay(endDate) };
    };

    it("syncs the selected months in the regional flow", () => {
        expect(buildPeriodParams("regional")).toEqual({
            period: "FIXED",
            startDate: "2025-03-01",
            endDate: "2025-06-30",
        });
    });

    it("keeps the last year in the global flow", () => {
        expect(buildPeriodParams("global")).toEqual({
            period: "LAST_YEAR",
            startDate: undefined,
            endDate: undefined,
        });
    });

    it("writes to this instance even after a submission targeted the remote instance", () => {
        expect(buildRule("global", yearRule.updateTargetInstances(["whoInstance"])).targetInstances).toEqual(["LOCAL"]);
    });
});

describe("describeWmrSkippedMappings", () => {
    const flow = {
        source: {
            id: "redopDataSet",
            name: "ReDoP malaria",
            periodType: "Yearly" as const,
            dataElements: [{ id: "redopCases1", name: "Confirmed cases" }],
            indicators: [{ id: "redopRate01", name: "Positivity rate" }],
            orgUnits: [],
        },
        destination: {
            id: "countrySync",
            code: "WMR_COUNTRY_SYNC",
            name: "MAL - WMR Form - Country Sync",
            periodType: "Yearly" as const,
            dataElementsIds: [],
        },
    };

    it("lists the skipped rows with their source and mapped names", () => {
        const skipped = [
            { sourceId: "redopCases1", mappedId: "whoOther001", mappedName: "Other WHO data element" },
            { sourceId: "redopRate01", mappedId: "whoOther002", mappedName: undefined },
        ];

        expect(describeWmrSkippedMappings(skipped, flow)).toBe(
            "2 mapped rows are not in MAL - WMR Form - Country Sync and were not synchronized: " +
                "Confirmed cases → Other WHO data element, Positivity rate → whoOther002"
        );
    });

    it("returns no warning when every row was synchronized", () => {
        expect(describeWmrSkippedMappings([], flow)).toBeUndefined();
    });
});
