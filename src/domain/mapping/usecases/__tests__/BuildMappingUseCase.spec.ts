import { anything, instance, mock, strictEqual, when } from "ts-mockito";
import { DynamicRepositoryFactory } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { MetadataRepository } from "../../../metadata/repositories/MetadataRepository";
import { BuildMappingUseCase } from "../BuildMappingUseCase";

const ORIGIN_DEFAULT_COC = "originDefCoc";
const ORIGIN_DEFAULT_CO = "originDefCo";
const DESTINATION_DEFAULT_COC = "destDefCoc";
const DESTINATION_DEFAULT_CO = "destDefCo";
const EXCLUDED = "DISABLED";

describe("BuildMappingUseCase", () => {
    describe("data element with a category combo that does not match the destination", () => {
        it("flags every unmatched category option combo as a conflict instead of mapping it to default", async () => {
            const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
                origin: dataElementWithCombo("originDe", "hospitalisation", ["Hospitalise", "Externe"]),
                destination: dataElementWithCombo("destDe", "ownership", ["Public", "Private"]),
            });

            const mapping = await useCase.execute({
                originInstance,
                destinationInstance,
                originalId: "originDe",
                mappedId: "destDe",
            });

            expect(mapping.mapping?.categoryOptionCombos).toEqual({
                "hospitalisation-coc-Hospitalise": expect.objectContaining({ mappedId: EXCLUDED, conflicts: true }),
                "hospitalisation-coc-Externe": expect.objectContaining({ mappedId: EXCLUDED, conflicts: true }),
            });
            expect(mapping.mapping?.categoryOptions).toEqual({
                "hospitalisation-cat-hospitalisation-co-Hospitalise": expect.objectContaining({
                    mappedId: EXCLUDED,
                    conflicts: true,
                }),
                "hospitalisation-cat-hospitalisation-co-Externe": expect.objectContaining({
                    mappedId: EXCLUDED,
                    conflicts: true,
                }),
            });
        });
    });

    describe("data element with the default category combo", () => {
        it("maps the origin default option combo and option to the destination defaults without conflict", async () => {
            const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
                origin: dataElementWithDefaultCombo("originDe", ORIGIN_DEFAULT_COC, ORIGIN_DEFAULT_CO),
                destination: dataElementWithCombo("destDe", "gender", ["Male", "Female"]),
            });

            const mapping = await useCase.execute({
                originInstance,
                destinationInstance,
                originalId: "originDe",
                mappedId: "destDe",
            });

            expect(mapping.mapping?.categoryOptionCombos).toEqual({
                [ORIGIN_DEFAULT_COC]: expect.objectContaining({ mappedId: DESTINATION_DEFAULT_COC, conflicts: false }),
            });
            expect(mapping.mapping?.categoryOptions).toEqual({
                [`defaultCat-${ORIGIN_DEFAULT_CO}`]: expect.objectContaining({
                    mappedId: DESTINATION_DEFAULT_CO,
                    conflicts: false,
                }),
            });
        });
    });
});

function dataElementWithCombo(id: string, comboId: string, optionNames: string[]) {
    return {
        id,
        name: id,
        domainType: "AGGREGATE",
        categoryCombo: {
            id: comboId,
            name: comboId,
            categories: [
                {
                    id: `${comboId}-cat`,
                    categoryOptions: optionNames.map(name => ({
                        id: `${comboId}-co-${name}`,
                        name,
                        shortName: name,
                        code: name,
                    })),
                },
            ],
            categoryOptionCombos: optionNames.map(name => ({ id: `${comboId}-coc-${name}`, name })),
        },
    };
}

function dataElementWithDefaultCombo(id: string, cocId: string, coId: string) {
    return {
        id,
        name: id,
        domainType: "AGGREGATE",
        categoryCombo: {
            id: "defaultCombo",
            name: "default",
            categories: [
                { id: "defaultCat", categoryOptions: [{ id: coId, name: "default", shortName: "default", code: "" }] },
            ],
            categoryOptionCombos: [{ id: cocId, name: "default" }],
        },
    };
}

function givenABuildMappingUseCase(options: { origin: object; destination: object }) {
    const originInstance = Instance.build({ type: "local", name: "Origin", url: "http://origin.test" });
    const destinationInstance = Instance.build({ type: "dhis", name: "Destination", url: "http://destination.test" });

    const originRepository = givenARepository(options.origin, ORIGIN_DEFAULT_COC, ORIGIN_DEFAULT_CO);
    const destinationRepository = givenARepository(
        options.destination,
        DESTINATION_DEFAULT_COC,
        DESTINATION_DEFAULT_CO
    );

    const mockedRepositoryFactory = mock(DynamicRepositoryFactory);
    when(mockedRepositoryFactory.metadataRepository(strictEqual(originInstance))).thenReturn(originRepository);
    when(mockedRepositoryFactory.metadataRepository(strictEqual(destinationInstance))).thenReturn(
        destinationRepository
    );

    const useCase = new BuildMappingUseCase(instance(mockedRepositoryFactory), originInstance);

    return { useCase, originInstance, destinationInstance };
}

function givenARepository(dataElement: object, defaultCoc: string, defaultCo: string): MetadataRepository {
    const mockedRepository = mock<MetadataRepository>();
    when(mockedRepository.getMetadataByIds(anything(), anything(), anything())).thenResolve({
        dataElements: [dataElement],
    } as never);
    when(mockedRepository.getDefaultIds("categoryOptionCombos")).thenResolve([defaultCoc]);
    when(mockedRepository.getDefaultIds("categoryOptions")).thenResolve([defaultCo]);
    when(mockedRepository.lookupSimilar(anything())).thenResolve({});
    return instance(mockedRepository);
}

export {};
