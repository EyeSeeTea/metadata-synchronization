import { anything, instance, mock, strictEqual, verify, when } from "ts-mockito";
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
                hospitalisationCocHospitalise: expect.objectContaining({ mappedId: EXCLUDED, conflicts: true }),
                hospitalisationCocExterne: expect.objectContaining({ mappedId: EXCLUDED, conflicts: true }),
            });
            expect(mapping.mapping?.categoryOptions).toEqual({
                "hospitalisationCat-hospitalisationCoHospitalise": expect.objectContaining({
                    mappedId: EXCLUDED,
                    conflicts: true,
                }),
                "hospitalisationCat-hospitalisationCoExterne": expect.objectContaining({
                    mappedId: EXCLUDED,
                    conflicts: true,
                }),
            });
        });
    });

    describe("data element whose category option combos exist in the destination", () => {
        it("maps them by name without a conflict", async () => {
            const { useCase, originInstance, destinationInstance } = givenABuildMappingUseCase({
                origin: dataElementWithCombo("originDe", "originOwnership", ["Public", "Private"]),
                destination: dataElementWithCombo("destDe", "ownership", ["Public", "Private"]),
            });

            const mapping = await useCase.execute({
                originInstance,
                destinationInstance,
                originalId: "originDe",
                mappedId: "destDe",
            });

            expect(mapping.mapping?.categoryOptionCombos).toEqual({
                originOwnershipCocPublic: expect.objectContaining({
                    mappedId: "ownershipCocPublic",
                    mappedName: "Public",
                    conflicts: false,
                }),
                originOwnershipCocPrivate: expect.objectContaining({
                    mappedId: "ownershipCocPrivate",
                    mappedName: "Private",
                    conflicts: false,
                }),
            });
            expect(mapping.mapping?.categoryOptions).toEqual({
                "originOwnershipCat-originOwnershipCoPublic": expect.objectContaining({
                    mappedId: "ownershipCoPublic",
                    conflicts: false,
                }),
                "originOwnershipCat-originOwnershipCoPrivate": expect.objectContaining({
                    mappedId: "ownershipCoPrivate",
                    conflicts: false,
                }),
            });
        });

        it("does not search the destination instance for each disaggregation", async () => {
            const { useCase, originInstance, destinationInstance, destinationRepository } = givenABuildMappingUseCase({
                origin: dataElementWithCombo("originDe", "originOwnership", ["Public", "Private"]),
                destination: dataElementWithCombo("destDe", "ownership", ["Public", "Private"]),
            });

            await useCase.execute({ originInstance, destinationInstance, originalId: "originDe", mappedId: "destDe" });

            verify(destinationRepository.lookupSimilar(anything())).never();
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
                    id: `${comboId}Cat`,
                    categoryOptions: optionNames.map(name => ({
                        id: `${comboId}Co${name}`,
                        name,
                        shortName: name,
                        code: name,
                    })),
                },
            ],
            categoryOptionCombos: optionNames.map(name => ({ id: `${comboId}Coc${name}`, name })),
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
    when(mockedRepositoryFactory.metadataRepository(strictEqual(originInstance))).thenReturn(
        instance(originRepository)
    );
    when(mockedRepositoryFactory.metadataRepository(strictEqual(destinationInstance))).thenReturn(
        instance(destinationRepository)
    );

    const useCase = new BuildMappingUseCase(instance(mockedRepositoryFactory), originInstance);

    return { useCase, originInstance, destinationInstance, destinationRepository };
}

function givenARepository(dataElement: object, defaultCoc: string, defaultCo: string): MetadataRepository {
    const mockedRepository = mock<MetadataRepository>();
    when(mockedRepository.getMetadataByIds(anything(), anything(), anything())).thenResolve({
        dataElements: [dataElement],
    } as never);
    when(mockedRepository.getDefaultIds("categoryOptionCombos")).thenResolve([defaultCoc]);
    when(mockedRepository.getDefaultIds("categoryOptions")).thenResolve([defaultCo]);
    when(mockedRepository.lookupSimilar(anything())).thenResolve({});
    return mockedRepository;
}

export {};
