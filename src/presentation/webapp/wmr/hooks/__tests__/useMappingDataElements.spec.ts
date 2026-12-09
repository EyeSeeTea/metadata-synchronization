import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { describe, expect, it, vi } from "vitest";
import { WmrDataMappingSelection } from "../../../../../domain/entities/wmr/entities/WmrDataMapping";
import { DataSetAttrs, WmrSettings } from "../../../../../domain/entities/wmr/entities/WmrSettings";
import { Instance } from "../../../../../domain/instance/entities/Instance";
import { Maybe } from "../../../../../types/utils";
import { filterMappedDataElementIds, getWmrSyncIds, useMappingDataElements } from "../useMappingDataElements";

const mocks = vi.hoisted(() => {
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: { getItem: () => null },
    });
    return {
        getDataMapping: vi.fn(),
        context: {} as Record<string, unknown>,
        loading: { show: () => {}, hide: () => {} },
        snackbar: { error: () => {} },
    };
});

vi.mock("@eyeseetea/d2-ui-components", () => ({
    useLoading: () => mocks.loading,
    useSnackbar: () => mocks.snackbar,
}));
vi.mock("../../../../react/core/contexts/AppContext", () => {
    const compositionRoot = { wmr: { getDataMapping: mocks.getDataMapping } };
    return { useAppContext: () => ({ compositionRoot }) };
});
vi.mock("../../context/WmrContext", () => ({ useWmrContext: () => mocks.context }));

describe("filterMappedDataElementIds", () => {
    it("keeps only mapped data elements belonging to the selected data set", () => {
        const mappedDataElementIds = ["dataset-a-de-1", "dataset-b-de-1", "dataset-a-de-2"];
        const selectedDataSetDataElementIds = ["dataset-a-de-1", "dataset-a-de-2"];

        expect(filterMappedDataElementIds(mappedDataElementIds, selectedDataSetDataElementIds)).toEqual([
            "dataset-a-de-1",
            "dataset-a-de-2",
        ]);
    });

    it("returns no IDs when the selected data set has no mapped elements", () => {
        expect(filterMappedDataElementIds(["dataset-a-de-1"], ["dataset-b-de-1"])).toEqual([]);
    });
});

describe("getWmrSyncIds", () => {
    const sourceDataElementIds = ["source-de-1", "source-de-2"];
    const sourceIndicatorIds = ["source-ind-1", "source-ind-2"];
    const otherDataElementId = "other-de-1";
    const otherIndicatorId = "other-ind-1";

    const toRefs = (ids: ReadonlyArray<string>) => ids.map(id => ({ id, name: id }));

    const dataSet = (
        id: string,
        dataElementIds: ReadonlyArray<string>,
        indicatorIds: ReadonlyArray<string>
    ): DataSetAttrs => ({
        id,
        name: id,
        periodType: "Yearly",
        dataElements: toRefs(dataElementIds),
        indicators: toRefs(indicatorIds),
        orgUnits: [],
    });

    const settings = new WmrSettings({
        dataSets: [
            dataSet("source", sourceDataElementIds, sourceIndicatorIds),
            dataSet("other", [otherDataElementId], [otherIndicatorId]),
        ],
        destinations: { global: undefined, regional: undefined },
        countryOrgUnit: { id: "ImspTQPwCqd", name: "Sierra Leone", path: "/ImspTQPwCqd" },
    });

    it("syncs the mapped data elements and indicators of the source and reports the mapped indicators", () => {
        expect(getWmrSyncIds(settings, "source", ["source-de-1", "source-ind-2"])).toEqual({
            metadataIds: ["source-de-1", "source-ind-2"],
            mappedIndicatorIds: ["source-ind-2"],
        });
    });

    it("reports no mapped indicators when only data elements are mapped", () => {
        expect(getWmrSyncIds(settings, "source", sourceDataElementIds)).toEqual({
            metadataIds: sourceDataElementIds,
            mappedIndicatorIds: [],
        });
    });

    it("excludes the unmapped data elements and indicators of the source", () => {
        expect(getWmrSyncIds(settings, "source", ["source-de-2"])).toEqual({
            metadataIds: ["source-de-2"],
            mappedIndicatorIds: [],
        });
    });

    it("excludes the mapped ids of other data sets", () => {
        expect(getWmrSyncIds(settings, "source", [otherDataElementId, otherIndicatorId, "source-ind-1"])).toEqual({
            metadataIds: ["source-ind-1"],
            mappedIndicatorIds: ["source-ind-1"],
        });
    });
});

describe("useMappingDataElements", () => {
    const whoInstance = Instance.build({ id: "whoInstance", name: "WHO", type: "dhis", url: "https://who.example" });
    const countrySyncIds = ["wmrCases001", "wmrTests001"];
    const selection: WmrDataMappingSelection = {
        dictionary: { aggregatedDataElements: { redopCases1: { mappedId: "wmrCases001" } } },
        entries: [{ sourceId: "redopCases1", mappedId: "wmrCases001" }],
        skipped: [],
    };
    const container = document.createElement("div");
    let rendered: Maybe<WmrDataMappingSelection>;

    function HookProbe() {
        rendered = useMappingDataElements().dataMapping;
        return null;
    }

    it("returns the mapping of the target instance for the destination data elements", async () => {
        mocks.getDataMapping.mockResolvedValue(selection);
        mocks.context = {
            targetInstance: whoInstance,
            syncRule: { flow: { destination: { dataElementsIds: countrySyncIds } } },
        };

        await act(async () => {
            ReactDOM.render(React.createElement(HookProbe), container);
        });

        expect(mocks.getDataMapping.mock.calls).toEqual([[whoInstance, countrySyncIds]]);
        expect(rendered).toEqual(selection);
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
    });
});
