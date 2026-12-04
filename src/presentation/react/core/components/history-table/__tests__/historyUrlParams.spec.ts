import { describe, expect, it } from "vitest";
import { parseHistoryLabels, parseHistoryMode } from "../historyUrlParams";

describe("historyUrlParams", () => {
    describe("parseHistoryLabels", () => {
        it("splits the comma-separated labels, dropping spaces and empty items", () => {
            expect(parseHistoryLabels("?mode=WMR&labels=wmr-global-step4-sync, wmr-regional-step4-sync,")).toEqual([
                "wmr-global-step4-sync",
                "wmr-regional-step4-sync",
            ]);
        });

        it("has no labels without the parameter", () => {
            expect(parseHistoryLabels("")).toEqual([]);
        });
    });

    describe("parseHistoryMode", () => {
        it("reads the WMR mode", () => {
            expect(parseHistoryMode("?mode=WMR")).toBe("WMR");
        });

        it("ignores a missing or unknown mode, which keeps the core history", () => {
            expect([parseHistoryMode(""), parseHistoryMode("?mode=other")]).toEqual([undefined, undefined]);
        });
    });
});
