import { describe, expect, it } from "vitest";
import { MetadataMapping, MetadataMappingDictionary } from "../../../../mapping/entities/MetadataMapping";
import {
    dataElementMapping,
    malPublic,
    redopDefaults,
    whoDefaults,
} from "../../usecases/__tests__/mocks/givenWmrMappingRepositoryFactory";
import {
    filterBySources,
    isMapped,
    planWmrMappingMigration,
    selectWmrDataMapping,
    swapDefaultIds,
} from "../WmrDataMapping";

const redopConfirmedCases = "redopCases1";
const redopTestedCases = "redopTests1";
const redopDeaths = "redopDeath1";
const redopOther = "redopOther1";
const countryConfirmedCases = "wmrCases001";
const countryTestedCases = "wmrTests001";
const countryDeaths = "wmrDeaths01";
const otherWhoDataElement = "whoOther001";
const destinationIds = [countryConfirmedCases, countryTestedCases, countryDeaths];

const redopDistrict = "redopDistr1";
const whoDistrict = "whoDistric1";

const namedMapping = (mappedId: string, mappedName = mappedId): MetadataMapping => ({
    mappedId,
    mappedName,
    mappedCode: mappedName,
});

const defaultMapping = (mappedId: string): MetadataMapping => namedMapping(mappedId, "default");

describe("WmrDataMapping", () => {
    describe("swapDefaultIds", () => {
        it("replaces the WHO defaults by the ReDoP defaults inside every data element mapping", () => {
            const dictionary = {
                aggregatedDataElements: {
                    [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, whoDefaults),
                },
            };

            expect(swapDefaultIds(dictionary, whoDefaults, redopDefaults)).toEqual({
                aggregatedDataElements: {
                    [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, redopDefaults),
                },
            });
        });

        it("replaces the defaults of the global mappings and keeps their keys", () => {
            const dictionary = {
                categoryCombos: { [redopDefaults.categoryCombos]: namedMapping(whoDefaults.categoryCombos) },
                categoryOptions: { [redopDefaults.categoryOptions]: namedMapping(whoDefaults.categoryOptions) },
                categoryOptionCombos: {
                    [redopDefaults.categoryOptionCombos]: namedMapping(whoDefaults.categoryOptionCombos),
                },
                attributeOptionCombos: {
                    [redopDefaults.categoryOptionCombos]: namedMapping(whoDefaults.categoryOptionCombos),
                },
            };

            expect(swapDefaultIds(dictionary, whoDefaults, redopDefaults)).toEqual({
                categoryCombos: { [redopDefaults.categoryCombos]: defaultMapping(redopDefaults.categoryCombos) },
                categoryOptions: { [redopDefaults.categoryOptions]: defaultMapping(redopDefaults.categoryOptions) },
                categoryOptionCombos: {
                    [redopDefaults.categoryOptionCombos]: defaultMapping(redopDefaults.categoryOptionCombos),
                },
                attributeOptionCombos: {
                    [redopDefaults.categoryOptionCombos]: defaultMapping(redopDefaults.categoryOptionCombos),
                },
            });
        });

        it("keeps a category option combo that has the same id on both servers", () => {
            const dictionary = {
                aggregatedDataElements: {
                    [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, whoDefaults),
                },
            };

            const swapped = swapDefaultIds(dictionary, whoDefaults, redopDefaults);

            expect(
                swapped.aggregatedDataElements?.[redopConfirmedCases]?.mapping?.categoryOptionCombos?.[malPublic]
            ).toEqual({ mappedId: malPublic });
        });

        it("does not change the data elements and org units", () => {
            const dictionary = {
                organisationUnits: { [redopDistrict]: namedMapping(whoDistrict) },
                aggregatedDataElements: { [redopOther]: namedMapping(otherWhoDataElement) },
            };

            expect(swapDefaultIds(dictionary, whoDefaults, redopDefaults)).toEqual(dictionary);
        });

        it("restores the original dictionary when swapping back", () => {
            const dictionary = {
                aggregatedDataElements: {
                    [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, redopDefaults),
                },
            };

            const roundTrip = swapDefaultIds(
                swapDefaultIds(dictionary, redopDefaults, whoDefaults),
                whoDefaults,
                redopDefaults
            );

            expect(roundTrip).toEqual(dictionary);
        });
    });

    describe("selectWmrDataMapping", () => {
        const dictionary: MetadataMappingDictionary = {
            organisationUnits: { [redopDistrict]: namedMapping(whoDistrict) },
            categoryOptionCombos: { [malPublic]: namedMapping(malPublic) },
            aggregatedDataElements: {
                [redopConfirmedCases]: namedMapping(countryConfirmedCases),
                [redopTestedCases]: namedMapping(countryTestedCases),
                [redopOther]: namedMapping(otherWhoDataElement, "Other WHO data element"),
                [redopDeaths]: namedMapping("DISABLED"),
                redopEmpty1: {},
            },
        };

        it("keeps the data elements mapped to the destination and drops the org units", () => {
            expect(selectWmrDataMapping(dictionary, destinationIds).dictionary).toEqual({
                categoryOptionCombos: { [malPublic]: namedMapping(malPublic) },
                aggregatedDataElements: {
                    [redopConfirmedCases]: namedMapping(countryConfirmedCases),
                    [redopTestedCases]: namedMapping(countryTestedCases),
                },
            });
        });

        it("pairs each kept source data element with its destination", () => {
            expect(selectWmrDataMapping(dictionary, destinationIds).entries).toEqual([
                { sourceId: redopConfirmedCases, mappedId: countryConfirmedCases },
                { sourceId: redopTestedCases, mappedId: countryTestedCases },
            ]);
        });

        it("reports the data elements mapped outside the destination, ignoring disabled and empty ones", () => {
            expect(selectWmrDataMapping(dictionary, destinationIds).skipped).toEqual([
                { sourceId: redopOther, mappedId: otherWhoDataElement, mappedName: "Other WHO data element" },
            ]);
        });

        it("returns an empty selection for an empty dictionary", () => {
            expect(selectWmrDataMapping({}, destinationIds)).toEqual({
                dictionary: { aggregatedDataElements: {} },
                entries: [],
                skipped: [],
            });
        });
    });

    describe("filterBySources", () => {
        it("keeps the items whose source belongs to the given ids", () => {
            const items = [
                { sourceId: redopConfirmedCases, mappedId: countryConfirmedCases },
                { sourceId: redopOther, mappedId: otherWhoDataElement },
            ];

            expect(filterBySources(items, [redopConfirmedCases, redopTestedCases])).toEqual([
                { sourceId: redopConfirmedCases, mappedId: countryConfirmedCases },
            ]);
        });
    });

    describe("planWmrMappingMigration", () => {
        const local: MetadataMappingDictionary = {
            aggregatedDataElements: {
                [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, redopDefaults),
                [redopTestedCases]: dataElementMapping(countryTestedCases, redopDefaults),
                [redopDeaths]: dataElementMapping(countryDeaths, redopDefaults),
                [redopOther]: namedMapping(otherWhoDataElement),
            },
        };
        const target: MetadataMappingDictionary = {
            aggregatedDataElements: {
                [redopTestedCases]: dataElementMapping(countryTestedCases, whoDefaults),
                [redopDeaths]: dataElementMapping(countryConfirmedCases, whoDefaults),
            },
        };

        it("adds the local destination mappings missing in the target", () => {
            expect(planWmrMappingMigration(local, target, destinationIds).additions).toEqual({
                [redopConfirmedCases]: dataElementMapping(countryConfirmedCases, redopDefaults),
            });
        });

        it("reports the target mappings that point to another data element", () => {
            expect(planWmrMappingMigration(local, target, destinationIds).conflicts).toEqual([
                { sourceId: redopDeaths, localMappedId: countryDeaths, targetMappedId: countryConfirmedCases },
            ]);
        });

        it("plans nothing once the additions are in the target", () => {
            const migrated = {
                aggregatedDataElements: {
                    ...target.aggregatedDataElements,
                    ...planWmrMappingMigration(local, target, destinationIds).additions,
                },
            };

            expect(planWmrMappingMigration(local, migrated, destinationIds).additions).toEqual({});
        });
    });

    describe("isMapped", () => {
        it.each([
            ["a real id", namedMapping(whoDistrict), true],
            ["a disabled mapping", namedMapping("DISABLED"), false],
            ["an empty mapping", {}, false],
            ["no mapping", undefined, false],
        ])("returns whether %s is mapped", (_name, mapping, expected) => {
            expect(isMapped(mapping)).toBe(expected);
        });
    });
});
