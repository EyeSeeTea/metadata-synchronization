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

    async function getReturnedIds(type: "categories" | "dataElements", objects: SourceObject[]): Promise<string[]> {
        const dataSource = JSONDataSource.build("2.42", { [type]: objects });
        const repository = new MetadataJSONRepository(dataSource, new TransformationD2ApiRepository());

        const metadata = await repository.getMetadataByIds<SourceObject>(
            objects.map(({ id }) => id),
            { id: true }
        );

        return metadata[type]?.map(({ id }) => id) ?? [];
    }
});
