import { anything, instance, mock, when } from "ts-mockito";
import { DynamicRepositoryFactory } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { MetadataPackage } from "../../../metadata/entities/MetadataEntities";
import { BuildMappingUseCase } from "../BuildMappingUseCase";

describe("BuildMappingUseCase", () => {
    it("maps the default category option and combos to the destination defaults when the destination has a real category combo", async () => {
        const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
            origin: {
                programIndicators: [programIndicatorWithDefaultCategoryCombo],
                categoryOptionCombos: [defaultCategoryOptionCombo],
            },
            destination: {
                dataElements: [dataElementWithAgeGroups],
                categoryOptions: [defaultCategoryOption],
                categoryOptionCombos: [defaultCategoryOptionCombo],
            },
        });

        const mapping = await useCase.execute({
            originInstance,
            destinationInstance,
            originalId: "indicator",
            mappedId: "dataElementAgeGroups",
        });

        expect(mapping.mappedId).toEqual("dataElementAgeGroups");
        expect(mapping.conflicts).toBe(false);
        expect(mapping.mapping?.categoryCombos?.["originDefaultCC"]).toMatchObject({
            mappedId: "ageGroupsCC",
            conflicts: false,
        });
        expect(mapping.mapping?.categoryOptions?.["defaultCategory-defaultOption"]).toMatchObject({
            mappedId: "defaultOption",
            conflicts: false,
        });
        expect(mapping.mapping?.categoryOptionCombos?.["defaultCoc"]).toMatchObject({
            mappedId: "defaultCoc",
            conflicts: false,
        });
        expect(mapping.mapping?.attributeOptionCombos?.["defaultCoc"]).toMatchObject({
            mappedId: "defaultCoc",
            conflicts: false,
        });
    });

    it("matches each origin category option combo with the destination one that has the same name", async () => {
        const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
            origin: {
                dataElements: [dataElementWithGender("origin", { male: "originMale", female: "originFemale" })],
                categoryOptionCombos: genderCombos({ male: "originMale", female: "originFemale" }),
            },
            destination: {
                dataElements: [dataElementWithGender("destination", { male: "destMale", female: "destFemale" })],
                categoryOptionCombos: genderCombos({ male: "destMale", female: "destFemale" }),
            },
        });

        const mapping = await useCase.execute({
            originInstance,
            destinationInstance,
            originalId: "originDataElement",
            mappedId: "destinationDataElement",
        });

        expect(mapping.mapping?.categoryOptionCombos?.["originMale"]).toMatchObject({
            mappedId: "destMale",
            conflicts: false,
        });
        expect(mapping.mapping?.categoryOptionCombos?.["originFemale"]).toMatchObject({
            mappedId: "destFemale",
            conflicts: false,
        });
    });

    it("flags a conflict when an origin option has no equivalent in the destination", async () => {
        const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
            origin: { dataElements: [dataElementWithOptions("origin", [{ id: "originOption", name: "Alpha" }])] },
            destination: {
                dataElements: [dataElementWithOptions("destination", [{ id: "destinationOption", name: "Omega" }])],
                options: standaloneOptions([{ id: "destinationOption", name: "Omega" }]),
            },
        });

        const mapping = await useCase.execute({
            originInstance,
            destinationInstance,
            originalId: "originDataElement",
            mappedId: "destinationDataElement",
        });

        expect(mapping.mapping?.options?.["originOption"]).toMatchObject({ mappedId: "DISABLED", conflicts: true });
    });

    it("maps an origin option to the destination one that has the same words in a different order, ignoring case and punctuation", async () => {
        const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
            origin: { dataElements: [dataElementWithOptions("origin", [{ id: "originOption", name: "Alpha, Beta" }])] },
            destination: {
                dataElements: [
                    dataElementWithOptions("destination", [{ id: "destinationOption", name: "beta ALPHA" }]),
                ],
                options: standaloneOptions([{ id: "destinationOption", name: "beta ALPHA" }]),
            },
        });

        const mapping = await useCase.execute({
            originInstance,
            destinationInstance,
            originalId: "originDataElement",
            mappedId: "destinationDataElement",
        });

        expect(mapping.mapping?.options?.["originOption"]).toMatchObject({
            mappedId: "destinationOption",
            conflicts: false,
        });
    });

    it("does not map an origin option to a destination one that only shares some of its words", async () => {
        const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
            origin: { dataElements: [dataElementWithOptions("origin", [{ id: "originOption", name: "Alpha Beta" }])] },
            destination: {
                dataElements: [
                    dataElementWithOptions("destination", [{ id: "destinationOption", name: "Alpha Gamma" }]),
                ],
                options: standaloneOptions([{ id: "destinationOption", name: "Alpha Gamma" }]),
            },
        });

        const mapping = await useCase.execute({
            originInstance,
            destinationInstance,
            originalId: "originDataElement",
            mappedId: "destinationDataElement",
        });

        expect(mapping.mapping?.options?.["originOption"]).toMatchObject({ mappedId: "DISABLED", conflicts: true });
    });

    it("does not search the destination by name to map the children, as their candidates are already known", async () => {
        const { useCase, originInstance, destinationInstance, destinationRepository } = givenABuildMappingUseCase({
            origin: {
                dataElements: [dataElementWithGender("origin", { male: "originMale", female: "originFemale" })],
                categoryOptionCombos: genderCombos({ male: "originMale", female: "originFemale" }),
            },
            destination: {
                dataElements: [dataElementWithGender("destination", { male: "destMale", female: "destFemale" })],
                categoryOptionCombos: genderCombos({ male: "destMale", female: "destFemale" }),
            },
        });

        await useCase.execute({
            originInstance,
            destinationInstance,
            originalId: "originDataElement",
            mappedId: "destinationDataElement",
        });

        // A name search runs over the whole destination metadata and can take minutes on big instances
        expect(destinationRepository.lookupSimilarCalls).toEqual([]);
    });
});

const defaultCategoryOption = { id: "defaultOption", name: "default", shortName: "default", code: "default" };
const defaultCategoryOptionCombo = { id: "defaultCoc", name: "default", code: "default" };

const programIndicatorWithDefaultCategoryCombo = {
    id: "indicator",
    name: "Indicator",
    categoryCombo: {
        id: "originDefaultCC",
        name: "default",
        categories: [{ id: "defaultCategory", categoryOptions: [defaultCategoryOption] }],
        categoryOptionCombos: [{ id: "defaultCoc", name: "default" }],
    },
};

const dataElementWithAgeGroups = {
    id: "dataElementAgeGroups",
    name: "Data element with age groups",
    domainType: "AGGREGATE",
    categoryCombo: {
        id: "ageGroupsCC",
        name: "Age groups",
        categories: [
            {
                id: "ageCategory",
                categoryOptions: [
                    { id: "under5", name: "< 5 y", shortName: "< 5 y", code: "UNDER5" },
                    { id: "over5", name: ">= 5 y", shortName: ">= 5 y", code: "OVER5" },
                ],
            },
        ],
        categoryOptionCombos: [
            { id: "cocUnder5", name: "< 5 y" },
            { id: "cocOver5", name: ">= 5 y" },
        ],
    },
};

function dataElementWithGender(prefix: string, cocIds: { male: string; female: string }) {
    return {
        id: `${prefix}DataElement`,
        name: `${prefix} data element`,
        domainType: "AGGREGATE",
        categoryCombo: {
            id: `${prefix}GenderCC`,
            name: "Gender",
            categories: [],
            categoryOptionCombos: [
                { id: cocIds.male, name: "Male" },
                { id: cocIds.female, name: "Female" },
            ],
        },
    };
}

function genderCombos(ids: { male: string; female: string }) {
    return [
        { id: ids.male, name: "Male" },
        { id: ids.female, name: "Female" },
    ];
}

function dataElementWithOptions(prefix: string, options: { id: string; name: string }[]) {
    return {
        id: `${prefix}DataElement`,
        name: `${prefix} data element`,
        domainType: "AGGREGATE",
        optionSet: {
            options: options.map(option => ({ ...option, shortName: option.name, code: option.name.toUpperCase() })),
        },
    };
}

function standaloneOptions(options: { id: string; name: string }[]) {
    return options.map(option => ({ ...option, shortName: option.name, code: option.name.toUpperCase() }));
}

function givenABuildMappingUseCase(params: { origin: MetadataPackage<any>; destination: MetadataPackage<any> }) {
    const localInstance = Instance.build({ type: "local", name: "Local", url: "http://local.test" });
    const originInstance = Instance.build({ type: "local", name: "Origin", url: "http://origin.test" });
    const destinationInstance = Instance.build({ type: "dhis", name: "Destination", url: "http://destination.test" });

    const originRepository = new FakeMetadataRepository(params.origin);
    const destinationRepository = new FakeMetadataRepository(params.destination);

    const mockedRepositoryFactory = mock(DynamicRepositoryFactory);
    when(mockedRepositoryFactory.metadataRepository(anything())).thenCall((instanceArg: Instance) =>
        instanceArg === originInstance ? originRepository : destinationRepository
    );

    const useCase = new BuildMappingUseCase(instance(mockedRepositoryFactory), localInstance);

    return { useCase, originInstance, destinationInstance, destinationRepository };
}

// In-memory stand-in for the DHIS2 metadata API: the same lookup rules (id / code / name token) over a fixed package.
class FakeMetadataRepository {
    public lookupSimilarCalls: { id?: string; code?: string; name?: string }[] = [];

    constructor(private metadata: MetadataPackage<any>) {}

    async getMetadataByIds(ids: string[], _fields?: object | string, includeDefaults = false) {
        return filterPackage(this.metadata, item => ids.includes(item.id) && (includeDefaults || !isDefault(item)));
    }

    async lookupSimilar(query: { id?: string; code?: string; name?: string }) {
        this.lookupSimilarCalls.push(query);
        const name = (query.name ?? "").toLowerCase();

        return filterPackage(
            this.metadata,
            item =>
                (!!query.id && item.id === query.id) ||
                (!!query.code && item.code === query.code) ||
                (!!name && (item.name ?? "").toLowerCase().includes(name))
        );
    }

    async getDefaultIds(type?: string) {
        const defaults = filterPackage(this.metadata, isDefault);

        return Object.entries(defaults)
            .filter(([itemType]) => !type || itemType === type)
            .flatMap(([, items]) => items.map(item => item.id));
    }
}

function isDefault(item: { code?: string }) {
    return item.code === "default";
}

// Keeps, for every type in the package, only the objects that satisfy the predicate.
function filterPackage(metadata: MetadataPackage<any>, predicate: (item: any) => boolean): MetadataPackage<any> {
    return Object.fromEntries(Object.entries(metadata).map(([type, items]) => [type, (items ?? []).filter(predicate)]));
}
