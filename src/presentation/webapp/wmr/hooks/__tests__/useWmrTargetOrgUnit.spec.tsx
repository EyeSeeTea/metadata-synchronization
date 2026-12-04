import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Future } from "../../../../../domain/common/entities/Future";
import { Instance } from "../../../../../domain/instance/entities/Instance";
import { useWmrTargetOrgUnit } from "../useWmrTargetOrgUnit";

const mocks = vi.hoisted(() => ({
    getTargetOrgUnit: vi.fn(),
    saveTargetOrgUnit: vi.fn(),
}));

vi.mock("../../../../react/core/contexts/AppContext", () => {
    const compositionRoot = {
        wmr: { getTargetOrgUnit: mocks.getTargetOrgUnit, saveTargetOrgUnit: mocks.saveTargetOrgUnit },
    };
    return { useAppContext: () => ({ compositionRoot }) };
});

const instance = Instance.build({ id: "widp", name: "widp", url: "https://target.test", type: "dhis" });
const savedOrgUnit = "jFOZHDZpjPL";
const otherOrgUnit = "ImspTQPwCqd";
const container = document.createElement("div");
let save: (orgUnitId: string) => void = () => {};

function HookProbe() {
    const { saveTargetOrgUnit } = useWmrTargetOrgUnit(instance);
    save = saveTargetOrgUnit;
    return null;
}

describe("useWmrTargetOrgUnit", () => {
    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        container.remove();
        vi.clearAllMocks();
    });

    it("does not write the stored org unit again when the validated id is unchanged", async () => {
        await renderHook();
        await act(async () => {
            save(savedOrgUnit);
            await Promise.resolve();
        });

        expect(mocks.saveTargetOrgUnit).not.toHaveBeenCalled();
    });

    it("saves a different org unit once", async () => {
        await renderHook();
        await act(async () => {
            save(otherOrgUnit);
            await Promise.resolve();
        });
        await act(async () => {
            save(otherOrgUnit);
            await Promise.resolve();
        });

        expect(mocks.saveTargetOrgUnit.mock.calls).toEqual([["widp", otherOrgUnit]]);
    });
});

async function renderHook() {
    mocks.getTargetOrgUnit.mockReturnValue(Future.success(savedOrgUnit));
    mocks.saveTargetOrgUnit.mockReturnValue(Future.success(undefined));
    document.body.appendChild(container);
    await act(async () => {
        ReactDOM.render(<HookProbe />, container);
        await Promise.resolve();
    });
}
