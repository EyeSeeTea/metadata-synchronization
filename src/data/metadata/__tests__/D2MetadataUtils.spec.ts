import _ from "lodash";
import { Server } from "miragejs";
import { Instance } from "../../../domain/instance/entities/Instance";
import { clear } from "../../../utils/cache";
import { getD2APiFromInstance } from "../../../utils/d2-utils";
import { startDhis } from "../../../utils/dhisServer";
import { D2MetadataUtils } from "../D2MetadataUtils";

const baseUrl = "http://origin.test";

const localInstance = Instance.build({ url: baseUrl, name: "Testing", version: "2.42", type: "local" });

type ServerObject = { id: string; name: string; code?: string };

describe("D2MetadataUtils", () => {
    let server: Server;
    let requestedFilters: string[];

    beforeEach(() => {
        clear(D2MetadataUtils.getDefaultIds, D2MetadataUtils);
        requestedFilters = [];
        server = startDhis({ urlPrefix: baseUrl });
    });

    afterEach(() => {
        server.shutdown();
    });

    describe("getDefaultIds", () => {
        it("should recognise the default objects by name when they have no code", async () => {
            givenServerMetadata({
                categories: [{ id: "defaultCategory", name: "default" }],
                categoryCombos: [{ id: "defaultCombo", name: "default" }],
                categoryOptions: [{ id: "defaultOption", name: "default" }],
                categoryOptionCombos: [{ id: "defaultOptionCombo", name: "default" }],
            });

            const ids = await getDefaultIds();

            expect(ids.sort()).toEqual(["defaultCategory", "defaultCombo", "defaultOption", "defaultOptionCombo"]);
        });

        it("should recognise by name the types that have no default object by code", async () => {
            givenServerMetadata({
                categories: [{ id: "defaultCategory", name: "default", code: "default" }],
                categoryOptions: [{ id: "defaultOption", name: "default" }],
            });

            const ids = await getDefaultIds();

            expect(ids.sort()).toEqual(["defaultCategory", "defaultOption"]);
        });

        it("should return only the default object of the requested type", async () => {
            givenServerMetadata({
                categories: [{ id: "defaultCategory", name: "default" }],
                categoryOptions: [{ id: "defaultOption", name: "default" }],
            });

            const ids = await getDefaultIds("categoryOptions");

            expect(ids).toEqual(["defaultOption"]);
        });

        it("should not search by name when every default object has its code", async () => {
            givenServerMetadata({
                categories: [{ id: "defaultCategory", name: "default", code: "default" }],
                categoryCombos: [{ id: "defaultCombo", name: "default", code: "default" }],
                categoryOptions: [{ id: "defaultOption", name: "default", code: "default" }],
                categoryOptionCombos: [{ id: "defaultOptionCombo", name: "default", code: "default" }],
            });

            await getDefaultIds();

            expect(requestedFilters).toEqual(["code:eq:default"]);
        });

        it("should prefer the object with the default code over another one named default", async () => {
            givenServerMetadata({
                categoryOptionCombos: [
                    { id: "defaultOptionCombo", name: "default", code: "default" },
                    { id: "otherOptionCombo", name: "default" },
                ],
            });

            const ids = await getDefaultIds();

            expect(ids).toEqual(["defaultOptionCombo"]);
        });

        it("should not take as default an object of another type just because of its name", async () => {
            givenServerMetadata({
                categoryOptions: [{ id: "defaultOption", name: "default" }],
                dataElements: [{ id: "dataElementNamedDefault", name: "default" }],
            });

            const ids = await getDefaultIds();

            expect(ids).toEqual(["defaultOption"]);
        });
    });

    function getDefaultIds(type?: string): Promise<string[]> {
        return D2MetadataUtils.getDefaultIds(getD2APiFromInstance(localInstance), type);
    }

    function givenServerMetadata(metadata: Record<string, ServerObject[]>) {
        server.get("/metadata", async (_schema, request) => {
            const filter = String(request.queryParams.filter);
            requestedFilters.push(filter);
            const [property, , value] = filter.split(":");

            const matches = _.mapValues(metadata, objects =>
                objects.filter(object => object[property as keyof ServerObject] === value).map(({ id }) => ({ id }))
            );

            return { system: { version: "2.42" }, ..._.omitBy(matches, _.isEmpty) };
        });
    }
});
