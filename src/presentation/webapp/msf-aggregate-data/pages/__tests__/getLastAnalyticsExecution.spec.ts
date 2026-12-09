import { describe, expect, it, vi } from "vitest";
import { CompositionRoot } from "../../../../CompositionRoot";
import { getLastAnalyticsExecution } from "../MSFHomePagePresenter";

vi.mock("../../../../../utils/i18n", () => ({ default: { t: (message: string) => message } }));

describe("getLastAnalyticsExecution", () => {
    it("reports an unknown date instead of aborting the MSF sync when the server time zone cannot be read", async () => {
        const compositionRoot = {
            systemInfo: { get: async () => Promise.reject(new Error("Unknown DHIS2 server time zone: undefined")) },
        } as unknown as CompositionRoot;

        await expect(getLastAnalyticsExecution(compositionRoot)).resolves.toBe("Unknown");
    });

    it("reports never when analytics has not run", async () => {
        const compositionRoot = {
            systemInfo: { get: async () => ({ lastAnalyticsTableSuccess: undefined }) },
        } as unknown as CompositionRoot;

        await expect(getLastAnalyticsExecution(compositionRoot)).resolves.toBe("never");
    });
});
