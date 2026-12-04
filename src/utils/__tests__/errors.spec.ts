import { getErrorMessage } from "../errors";

describe("getErrorMessage", () => {
    it("should return the message of an error", () => {
        expect(getErrorMessage(new Error("DHIS2 unavailable"))).toBe("DHIS2 unavailable");
    });

    it("should return a thrown string as it is", () => {
        expect(getErrorMessage("DHIS2 unavailable")).toBe("DHIS2 unavailable");
    });

    it("should serialize a thrown object", () => {
        expect(getErrorMessage({ status: 500 })).toBe('{\n  "status": 500\n}');
    });

    it("should describe a value that cannot be serialized", () => {
        expect(getErrorMessage(undefined)).toBe("undefined");
    });
});
