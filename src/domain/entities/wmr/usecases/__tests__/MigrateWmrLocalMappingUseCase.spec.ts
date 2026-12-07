import { describe, expect, it } from "vitest";
import { MetadataMappingDictionary } from "../../../../mapping/entities/MetadataMapping";
import { MigrateWmrLocalMappingUseCase } from "../MigrateWmrLocalMappingUseCase";
import {
    dataElementMapping,
    givenWmrMappingRepositoryFactory,
    redopDefaults,
    redopInstance,
    whoDefaults,
    whoInstance,
} from "./mocks/givenWmrMappingRepositoryFactory";

const redopConfirmedCases = "redopCases1";
const redopTestedCases = "redopTests1";
const redopDeaths = "redopDeath1";
const redopOther = "redopOther1";
const countryConfirmedCases = "wmrCases001";
const countryTestedCases = "wmrTests001";
const countryDeaths = "wmrDeaths01";
const destinationIds = [countryConfirmedCases, countryTestedCases, countryDeaths];
const whoDistrictMapping = { redopDistr1: { mappedId: "whoDistric1" } };
const apply = { dryRun: false };
const dryRun = { dryRun: true };

const localMapping: MetadataMappingDictionary = {
    aggregatedDataElements: {
        [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, redopDefaults),
        [redopTestedCases]: dataElementMapping(countryTestedCases, redopDefaults),
        [redopDeaths]: dataElementMapping(countryDeaths, redopDefaults),
        [redopOther]: { mappedId: "whoOther001" },
    },
};

const whoMapping: MetadataMappingDictionary = {
    organisationUnits: whoDistrictMapping,
    aggregatedDataElements: {
        [redopTestedCases]: dataElementMapping(countryTestedCases, whoDefaults),
        [redopDeaths]: dataElementMapping(countryConfirmedCases, whoDefaults),
    },
};

function givenUseCase(stored: Readonly<Record<string, MetadataMappingDictionary>>) {
    const fakes = givenWmrMappingRepositoryFactory(stored);
    return { useCase: new MigrateWmrLocalMappingUseCase(fakes.repositoryFactory, redopInstance), ...fakes };
}

describe("MigrateWmrLocalMappingUseCase", () => {
    it("adds the missing local rows to the target mapping on the target defaults and keeps its rows", async () => {
        const { useCase, storedDictionary } = givenUseCase({
            [redopInstance.id]: localMapping,
            [whoInstance.id]: whoMapping,
        });

        await useCase.execute(whoInstance, destinationIds, apply);

        expect(storedDictionary(whoInstance.id)).toEqual({
            organisationUnits: whoDistrictMapping,
            aggregatedDataElements: {
                [redopTestedCases]: dataElementMapping(countryTestedCases, whoDefaults),
                [redopDeaths]: dataElementMapping(countryConfirmedCases, whoDefaults),
                [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, whoDefaults),
            },
        });
    });

    it("returns the added rows and the target rows that point to another data element", async () => {
        const { useCase } = givenUseCase({ [redopInstance.id]: localMapping, [whoInstance.id]: whoMapping });

        await expect(useCase.execute(whoInstance, destinationIds, apply)).resolves.toEqual({
            added: [redopConfirmedCases],
            conflicts: [{ sourceId: redopDeaths, localMappedId: countryDeaths, targetMappedId: countryConfirmedCases }],
        });
    });

    it("reports the plan without saving on a dry run", async () => {
        const { useCase, save, storedDictionary } = givenUseCase({
            [redopInstance.id]: localMapping,
            [whoInstance.id]: whoMapping,
        });

        const result = await useCase.execute(whoInstance, destinationIds, dryRun);

        expect(result).toEqual({
            added: [redopConfirmedCases],
            conflicts: [{ sourceId: redopDeaths, localMappedId: countryDeaths, targetMappedId: countryConfirmedCases }],
        });
        expect(save).not.toHaveBeenCalled();
        expect(storedDictionary(whoInstance.id)).toEqual(whoMapping);
    });

    it("creates the target mapping when the target instance has none", async () => {
        const { useCase, storedDictionary } = givenUseCase({ [redopInstance.id]: localMapping });

        await useCase.execute(whoInstance, destinationIds, apply);

        expect(storedDictionary(whoInstance.id)).toEqual({
            aggregatedDataElements: {
                [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, whoDefaults),
                [redopTestedCases]: dataElementMapping(countryTestedCases, whoDefaults),
                [redopDeaths]: dataElementMapping(countryDeaths, whoDefaults),
            },
        });
    });

    it("never saves the local mapping", async () => {
        const { useCase, save, storedDictionary } = givenUseCase({ [redopInstance.id]: localMapping });

        await useCase.execute(whoInstance, destinationIds, apply);

        expect(save.mock.calls.map(([mapping]) => mapping.owner.id)).toEqual([whoInstance.id]);
        expect(storedDictionary(redopInstance.id)).toEqual(localMapping);
    });

    it("does not save nor read defaults on a second run", async () => {
        const { useCase, save, getDefaultIds } = givenUseCase({
            [redopInstance.id]: localMapping,
            [whoInstance.id]: whoMapping,
        });
        await useCase.execute(whoInstance, destinationIds, apply);
        save.mockClear();
        getDefaultIds.mockClear();

        await useCase.execute(whoInstance, destinationIds, apply);

        expect(save).not.toHaveBeenCalled();
        expect(getDefaultIds).not.toHaveBeenCalled();
    });
});
