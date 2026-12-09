import { describe, expect, it } from "vitest";
import { SynchronizationReport } from "../SynchronizationReport";

const baseData = { user: "admin", status: "DONE" as const, types: [], type: "aggregated" as const };

describe("SynchronizationReport", () => {
    describe("labels", () => {
        it("keeps the labels it was built with, so they are saved with the report", () => {
            const report = SynchronizationReport.build({ ...baseData, labels: ["wmr-regional-step4-sync"] });

            expect(report.toObject().labels).toEqual(["wmr-regional-step4-sync"]);
        });

        it("has no labels when built without them", () => {
            expect(SynchronizationReport.build(baseData).toObject().labels).toBeUndefined();
        });
    });
});
