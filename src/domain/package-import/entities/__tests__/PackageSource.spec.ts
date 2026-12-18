import { describe, expect, it } from "vitest";
import { Instance } from "../../../instance/entities/Instance";
import { Store } from "../../../stores/entities/Store";
import { isStore } from "../PackageSource";

const storeWithoutToken = Store.restore({
    id: "store01",
    account: "EyeSeeTea",
    repository: "metadata-store",
    default: false,
});

describe("isStore", () => {
    it("recognizes a store that has no token", () => {
        expect(isStore(storeWithoutToken)).toBe(true);
    });

    it("does not take an instance for a store", () => {
        const instance = Instance.build({ id: "instance01", type: "dhis", name: "Instance", url: "https://x.org" });

        expect(isStore(instance)).toBe(false);
    });
});
