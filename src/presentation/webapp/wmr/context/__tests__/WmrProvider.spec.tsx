import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Instance } from "../../../../../domain/instance/entities/Instance";
import { WmrContext, WmrContextState } from "../WmrContext";
import { WmrProvider } from "../WmrProvider";

vi.mock("@eyeseetea/d2-ui-components", () => ({ useSnackbar: () => ({ error: vi.fn() }) }));
vi.mock("../../../../react/core/contexts/AppContext", () => ({
    useAppContext: () => ({ compositionRoot: { wmr: { settings: vi.fn().mockResolvedValue(undefined) } } }),
}));

const container = document.createElement("div");
let context: WmrContextState | undefined;

const whoInstance = Instance.build({ id: "whoInstance", name: "WHO", type: "dhis", url: "https://who.example" });
const otherInstance = Instance.build({
    id: "otherInstance",
    name: "Other",
    type: "dhis",
    url: "https://other.example",
});

function renderProvider() {
    act(() => {
        ReactDOM.render(
            <WmrProvider>
                <Probe />
            </WmrProvider>,
            container
        );
    });
}

function givenPreparedRule() {
    const syncRule = context?.syncRule;
    if (!syncRule) throw new Error("WMR sync rule not provided");
    syncRule.rule = syncRule.rule.updateBuilder({ metadataIds: ["redopCases1"] }).updateDataSyncPeriod("THIS_QUARTER");
}

function preparedRule() {
    const rule = context?.syncRule?.rule;
    return { metadataIds: rule?.metadataIds, period: rule?.dataParams.period };
}

function Probe() {
    context = React.useContext(WmrContext) ?? undefined;
    return null;
}

describe("WmrProvider", () => {
    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        context = undefined;
    });

    it("keeps wrapped setter identities stable and invalidates preparation when values change", () => {
        renderProvider();
        const initialSetters = {
            outputUnits: context?.setRegionalOutputOrgUnits,
            targetInstance: context?.setTargetInstance,
            mapping: context?.setOrgUnitMapping,
            monthRange: context?.setRegionalMonthRange,
        };

        act(() => {
            context?.setRegionalPrepared(true);
        });
        expect(context?.regionalPrepared).toBe(true);
        act(() => {
            context?.setRegionalOutputOrgUnits([]);
        });
        expect(context?.regionalPrepared).toBe(false);

        renderProvider();
        expect(context?.setRegionalOutputOrgUnits).toBe(initialSetters.outputUnits);
        expect(context?.setTargetInstance).toBe(initialSetters.targetInstance);
        expect(context?.setOrgUnitMapping).toBe(initialSetters.mapping);
        expect(context?.setRegionalMonthRange).toBe(initialSetters.monthRange);
    });

    it("clears the selected destination dataset and preparation when target instance changes", () => {
        renderProvider();
        act(() => {
            context?.setTargetDataSetId("selected-dataset");
            context?.setRegionalPrepared(true);
        });
        expect(context?.targetDataSetId).toBe("selected-dataset");

        act(() => {
            context?.setTargetInstance(undefined);
        });

        expect(context?.targetDataSetId).toBeUndefined();
        expect(context?.regionalPrepared).toBe(false);
    });

    describe("when the target instance changes", () => {
        it("clears the prepared data elements and keeps the period", () => {
            renderProvider();
            act(() => context?.setTargetInstance(whoInstance));
            givenPreparedRule();

            act(() => context?.setTargetInstance(otherInstance));

            expect(preparedRule()).toEqual({ metadataIds: [], period: "THIS_QUARTER" });
        });

        it("keeps the prepared data elements when the same instance is selected again", () => {
            renderProvider();
            act(() => context?.setTargetInstance(whoInstance));
            givenPreparedRule();

            act(() => context?.setTargetInstance(Instance.build(whoInstance.toObject())));

            expect(preparedRule()).toEqual({ metadataIds: ["redopCases1"], period: "THIS_QUARTER" });
        });
    });
});
