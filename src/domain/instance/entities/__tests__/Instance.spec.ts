import { describe, expect, it } from "vitest";
import { Instance } from "../Instance";

describe("Instance", () => {
    describe("toPublicObject", () => {
        it("omits the password of a basic auth instance", () => {
            const instance = givenAnInstance({ authType: "http-basic", username: "user", password: "secret" });

            const publicObject = instance.toPublicObject();

            expect(publicObject).not.toHaveProperty("password");
            expect(publicObject.username).toBe("user");
        });

        it("omits the token of an api token instance", () => {
            const instance = givenAnInstance({ authType: "api-token", token: "d2pat_secret" });

            const publicObject = instance.toPublicObject();

            expect(publicObject).not.toHaveProperty("token");
            expect(publicObject.authType).toBe("api-token");
        });
    });

    function givenAnInstance(data: Partial<Parameters<typeof Instance.build>[0]>): Instance {
        return Instance.build({ id: "instanceId", name: "Target", url: "https://target.test", type: "dhis", ...data });
    }
});
