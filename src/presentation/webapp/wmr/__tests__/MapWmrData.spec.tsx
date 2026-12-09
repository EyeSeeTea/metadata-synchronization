import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MapWmrData } from "../MapWmrData";

const mocks = vi.hoisted(() => ({
    context: {} as Record<string, unknown>,
    mounts: [] as string[],
}));

vi.mock("../context/WmrContext", () => ({ useWmrContext: () => mocks.context }));
vi.mock("../../../../utils/i18n", () => ({ default: { t: (message: string) => message } }));
vi.mock("@eyeseetea/d2-ui-components", () => ({ Dropdown: () => null }));
vi.mock("../components/NoticeBox", () => ({
    NoticeBox: ({ type, message }: { type: string; message?: string }) => <div data-type={type}>{message}</div>,
}));
vi.mock("../../core/pages/instance-mapping/InstanceMappingPage", async () => {
    const { useEffect } = await import("react");
    return {
        default: function InstanceMappingPage({ instanceId }: { instanceId: string }) {
            useEffect(() => {
                mocks.mounts.push(instanceId);
            }, [instanceId]);
            return <div data-mapping-page={instanceId} />;
        },
    };
});

const whoInstance = { id: "whoInstance", name: "WHO" };
const afroInstance = { id: "afroInstanc", name: "AFRO" };
const countrySyncIds = ["wmrCases001", "wmrDeaths01"];
const container = document.createElement("div");

function render(targetInstance: Readonly<{ id: string; name: string }> | undefined) {
    mocks.context = {
        settings: { getSelectableSources: () => [], getSourceMetadataIds: () => [] },
        syncRule: { localDataSetId: "redopDataSet", flow: { destination: { dataElementsIds: countrySyncIds } } },
        flowKind: "global",
        targetInstance,
        loadSettings: () => {},
        setRegionalPrepared: () => {},
    };
    act(() => {
        ReactDOM.render(<MapWmrData />, container);
    });
}

function mappingPageOwner() {
    return container.querySelector("[data-mapping-page]")?.getAttribute("data-mapping-page");
}

describe("MapWmrData", () => {
    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        mocks.mounts.length = 0;
    });

    it("shows the mapping of the target instance selected in step 1", () => {
        render(whoInstance);

        expect(mappingPageOwner()).toBe(whoInstance.id);
    });

    it("mounts a fresh mapping page when the target instance changes", () => {
        render(whoInstance);
        render(afroInstance);

        expect(mocks.mounts).toEqual([whoInstance.id, afroInstance.id]);
        expect(mappingPageOwner()).toBe(afroInstance.id);
    });

    it("waits for the target instance before showing a mapping", () => {
        render(undefined);

        expect(mappingPageOwner()).toBe(undefined);
        expect(container.querySelector('[data-type="loading"]')?.textContent).toBe("Loading settings...");
    });
});
