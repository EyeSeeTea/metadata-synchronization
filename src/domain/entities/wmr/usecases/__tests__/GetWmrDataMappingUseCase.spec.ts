import { describe, expect, it } from "vitest";
import { Instance } from "../../../../instance/entities/Instance";
import { MetadataMappingDictionary } from "../../../../mapping/entities/MetadataMapping";
import { GetWmrDataMappingUseCase } from "../GetWmrDataMappingUseCase";
import {
    dataElementMapping,
    givenWmrMappingRepositoryFactory,
    redopDefaults,
    redopInstance,
    whoDefaults,
    whoInstance,
} from "./mocks/givenWmrMappingRepositoryFactory";

const redopConfirmedCases = "redopCases1";
const redopOther = "redopOther1";
const countryConfirmedCases = "wmrCases001";
const otherWhoDataElement = "whoOther001";
const destinationIds = [countryConfirmedCases];

const whoMapping = {
    organisationUnits: { redopDistr1: { mappedId: "whoDistric1" } },
    aggregatedDataElements: {
        [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, whoDefaults),
        [redopOther]: { mappedId: otherWhoDataElement, mappedName: "Other WHO data element" },
    },
};

function givenUseCase(stored: Readonly<Record<string, MetadataMappingDictionary>> = { [whoInstance.id]: whoMapping }) {
    const fakes = givenWmrMappingRepositoryFactory(stored);
    return { useCase: new GetWmrDataMappingUseCase(fakes.repositoryFactory, redopInstance), ...fakes };
}

describe("GetWmrDataMappingUseCase", () => {
    it("returns the target instance rows of the destination on the local defaults", async () => {
        const { useCase } = givenUseCase();

        await expect(useCase.execute(whoInstance, destinationIds)).resolves.toEqual({
            dictionary: {
                aggregatedDataElements: {
                    [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, redopDefaults),
                },
            },
            entries: [{ sourceId: redopConfirmedCases, mappedId: countryConfirmedCases }],
            skipped: [{ sourceId: redopOther, mappedId: otherWhoDataElement, mappedName: "Other WHO data element" }],
        });
    });

    it("ignores the rows mapped on the local instance", async () => {
        const { useCase } = givenUseCase({
            [redopInstance.id]: {
                aggregatedDataElements: { [redopConfirmedCases]: { mappedId: countryConfirmedCases } },
            },
        });

        await expect(useCase.execute(whoInstance, destinationIds)).resolves.toEqual({
            dictionary: { aggregatedDataElements: {} },
            entries: [],
            skipped: [],
        });
    });

    it("fails when the target instance has no default category option combo", async () => {
        const unknownInstance = Instance.build({ id: "unknown", name: "Unknown", type: "dhis", url: "https://x.org" });
        const { useCase } = givenUseCase({ [unknownInstance.id]: whoMapping });

        await expect(useCase.execute(unknownInstance, destinationIds)).rejects.toThrow(
            "Default categoryCombos not found in instance Unknown"
        );
    });
});
