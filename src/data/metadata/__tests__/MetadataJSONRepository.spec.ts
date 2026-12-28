import { JSONDataSource } from "../../../domain/instance/entities/JSONDataSource";
import { TransformationD2ApiRepository } from "../../transformations/TransformationD2ApiRepository";
import { MetadataJSONRepository } from "../MetadataJSONRepository";

type SourceObject = { id: string; name: string; code?: string };

describe("MetadataJSONRepository", () => {
    describe("getMetadataByIds", () => {
        it("should not return a default object without code", async () => {
            const ids = await getReturnedIds("categories", [
                { id: "defaultCategory", name: "default" },
                { id: "genderCategory", name: "Gender" },
            ]);

            expect(ids).toEqual(["genderCategory"]);
        });

        it("should not return a default object with the default code", async () => {
            const ids = await getReturnedIds("categories", [
                { id: "defaultCategory", name: "default", code: "default" },
                { id: "genderCategory", name: "Gender" },
            ]);

            expect(ids).toEqual(["genderCategory"]);
        });

        it("should return an object of another type named default", async () => {
            const ids = await getReturnedIds("dataElements", [{ id: "dataElement", name: "default" }]);

            expect(ids).toEqual(["dataElement"]);
        });
    });

    describe("getDefaultIds", () => {
        it("should return the ids of the default objects", async () => {
            const repository = givenRepository({
                categories: [{ id: "defaultCategory", name: "default" }],
                categoryOptionCombos: [{ id: "defaultOptionCombo", name: "default", code: "default" }],
            });

            const ids = await repository.getDefaultIds();

            expect(ids.sort()).toEqual(["defaultCategory", "defaultOptionCombo"]);
        });

        it("should not take as default an object whose name only contains the word", async () => {
            const repository = givenRepository({ dataElements: [{ id: "dataElement", name: "Default dose" }] });

            const ids = await repository.getDefaultIds();

            expect(ids).toEqual([]);
        });

        it("should return only the default object of the requested type", async () => {
            const repository = givenRepository({
                categories: [{ id: "defaultCategory", name: "default" }],
                categoryOptions: [{ id: "defaultOption", name: "default" }],
            });

            const ids = await repository.getDefaultIds("categoryOptions");

            expect(ids).toEqual(["defaultOption"]);
        });
    });

    async function getReturnedIds(type: "categories" | "dataElements", objects: SourceObject[]): Promise<string[]> {
        const repository = givenRepository({ [type]: objects });

        const metadata = await repository.getMetadataByIds<SourceObject>(
            objects.map(({ id }) => id),
            { id: true }
        );

        return metadata[type]?.map(({ id }) => id) ?? [];
    }

    function givenRepository(metadata: Record<string, SourceObject[]>): MetadataJSONRepository {
        const dataSource = JSONDataSource.build("2.42", metadata);
        return new MetadataJSONRepository(dataSource, new TransformationD2ApiRepository());
    }
});
