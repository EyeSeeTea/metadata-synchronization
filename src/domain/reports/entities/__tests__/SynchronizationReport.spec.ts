import { describe, expect, it } from "vitest";
import { StoreData } from "../../../stores/entities/Store";
import { SynchronizationReport } from "../SynchronizationReport";
import { SynchronizationResult } from "../SynchronizationResult";

const store: StoreData = {
    id: "store01",
    token: "ghp_secret",
    account: "EyeSeeTea",
    repository: "metadata-store",
    default: false,
    publicAccess: "--------",
    userAccesses: [{ id: "user01", displayName: "User", access: "r-------" }],
    userGroupAccesses: [],
    user: { id: "admin01", name: "Admin" },
};

describe("SynchronizationReport.getResultsForSave", () => {
    it("should keep a store origin without its token, its sharing or its creator", () => {
        const report = givenAReportWithOrigin(store);

        const [saved] = report.getResultsForSave();

        expect(saved.origin).toEqual({
            id: "store01",
            account: "EyeSeeTea",
            repository: "metadata-store",
            default: false,
        });
    });

    it("keeps only the id and name of an instance origin", () => {
        const report = givenAReportWithOrigin({ id: "origin01", name: "Origin" });

        const [saved] = report.getResultsForSave();

        expect(saved.origin).toEqual({ id: "origin01", name: "Origin" });
    });
});

const givenAReportWithOrigin = (origin: SynchronizationResult["origin"]): SynchronizationReport => {
    const report = SynchronizationReport.create("metadata", "user01");

    report.addSyncResult({
        status: "SUCCESS",
        instance: { id: "target01", name: "Target" },
        origin,
        date: new Date("2026-12-16"),
        type: "metadata",
    });

    return report;
};
