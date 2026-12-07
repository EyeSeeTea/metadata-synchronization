import { vi } from "vitest";
import { givenAggregatedRepositoryFactory } from "../../../../aggregated/builders/__tests__/mocks/givenAggregatedRepositoryFactory";
import { DataSynchronizationParams } from "../../../../aggregated/entities/DataSynchronizationParams";
import { DataValue } from "../../../../aggregated/entities/DataValue";
import { DynamicRepositoryFactory } from "../../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../../instance/entities/Instance";
import { MetadataMappingDictionary } from "../../../../mapping/entities/MetadataMapping";
import { DataElement, Indicator, MetadataPackage } from "../../../../metadata/entities/MetadataEntities";
import { WmrAggregatedSyncOptions, WmrAggregatedSyncUseCase, WmrSyncMapping } from "../WmrAggregatedSyncUseCase";

const localInstance = Instance.build({
    id: "LOCAL",
    name: "Local instance",
    type: "local",
    url: "http://localhost:8080",
});

const sourceDataSetId = "sourceDataSet";
const countrySyncDataSetId = "countrySyncDataSet";
const country = "ImspTQPwCqd";
const badjia = "YuQRtpLP10I";
const baoma = "vWbkYPRmKyS";
const defaultCategoryOptionCombo = "HllvX50cXC0";
const publicCategoryOptionCombo = "XS0jDrjreLW";
const privateCategoryOptionCombo = "Y0HU7KNK0qH";
const targetBadjia = "TargetBadj1";
const targetMonthlyDataSet = "targetMonthlyDataSet";
const submitMapping: WmrSyncMapping = { type: "submit" };
const emptyLocalWriteMapping: WmrSyncMapping = { type: "localWrite", dictionary: {} };

const targetInstance = Instance.build({
    id: "TARGET",
    name: "Target instance",
    type: "dhis",
    url: "http://target.example.org",
});

const sourceDataElement = givenDataElement("sourceDataElement", sourceDataSetId);
const countrySyncDataElement = givenDataElement("countrySyncDataElement", countrySyncDataSetId);
const indicator = { id: "sourceIndicator", name: "Source indicator" } as unknown as Indicator;

describe("WmrAggregatedSyncUseCase", () => {
    describe("Global", () => {
        it("copies the raw yearly values of the source when no indicator is mapped", async () => {
            const rawValue = givenValue({ orgUnit: country, period: "2025", value: "600" });
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams: { orgUnitPaths: [`/${country}`], period: "LAST_YEAR" },
                metadata: { dataElements: [sourceDataElement] },
                options: { periods: ["2025"], mapping: emptyLocalWriteMapping },
            });
            aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues: [] });
            aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues: [rawValue] });

            await expect(useCase.buildPayload()).resolves.toEqual({ dataValues: [rawValue] });
            expect(
                aggregatedRepository.getAggregated.mock.calls.map(([, dataSets, , periods]) => ({
                    dataSets,
                    periods,
                }))
            ).toEqual([
                { dataSets: [], periods: ["2025"] },
                { dataSets: [sourceDataSetId], periods: ["2025"] },
            ]);
            expect(aggregatedRepository.getAnalytics).not.toHaveBeenCalled();
        });

        it("reads a data element with its category option combos and an indicator from yearly analytics", async () => {
            const dataParams = givenAggregationParams([`/${country}`], "YEARLY");
            const dataElementValues = [
                givenValue({ orgUnit: country, period: "2025", value: "199878" }, publicCategoryOptionCombo),
                givenValue({ orgUnit: country, period: "2025", value: "53391" }, privateCategoryOptionCombo),
            ];
            const indicatorValue = givenIndicatorValue({ orgUnit: country, period: "2025", value: "500" });
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams,
                metadata: { dataElements: [sourceDataElement], indicators: [indicator] },
                options: { periods: ["2025"], mapping: emptyLocalWriteMapping },
            });
            aggregatedRepository.getAnalytics.mockResolvedValueOnce({ dataValues: dataElementValues });
            aggregatedRepository.getAnalytics.mockResolvedValueOnce({ dataValues: [indicatorValue] });

            await expect(useCase.buildPayload()).resolves.toEqual({
                dataValues: [...dataElementValues, indicatorValue],
            });
            expect(aggregatedRepository.getAnalytics.mock.calls).toEqual([
                [
                    {
                        dataParams,
                        dimensionIds: [sourceDataElement.id],
                        includeCategories: true,
                        includeCategoryOptionCombos: true,
                    },
                ],
                [{ dataParams, dimensionIds: [indicator.id], includeCategories: false }],
            ]);
            expect(aggregatedRepository.getAggregated).not.toHaveBeenCalled();
        });
    });

    describe("Regional", () => {
        it("keeps monthly analytics values and category combinations in their original periods", async () => {
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams: givenAggregationParams([`/${country}/${badjia}`, `/${country}/${baoma}`], "MONTHLY"),
                metadata: { dataElements: [sourceDataElement] },
                options: { periods: ["202502", "202505", "202512"], mapping: emptyLocalWriteMapping },
            });
            aggregatedRepository.getAnalytics.mockResolvedValueOnce({
                dataValues: [
                    givenValue({ orgUnit: badjia, period: "202505", value: "7" }),
                    givenValue({ orgUnit: baoma, period: "202502", value: "2" }),
                    givenValue({ orgUnit: badjia, period: "202512", value: "16" }),
                    givenValue({ orgUnit: baoma, period: "202512", value: "6" }),
                ],
            });

            await expect(useCase.buildPayload()).resolves.toEqual({
                dataValues: [
                    givenValue({ orgUnit: badjia, period: "202505", value: "7" }),
                    givenValue({ orgUnit: baoma, period: "202502", value: "2" }),
                    givenValue({ orgUnit: badjia, period: "202512", value: "16" }),
                    givenValue({ orgUnit: baoma, period: "202512", value: "6" }),
                ],
            });
        });

        it("keeps an indicator in every monthly period returned by analytics", async () => {
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams: givenAggregationParams([`/${country}/${badjia}`], "MONTHLY"),
                metadata: { indicators: [indicator] },
                options: { periods: ["202505", "202512"], mapping: emptyLocalWriteMapping },
            });
            aggregatedRepository.getAnalytics.mockResolvedValueOnce({ dataValues: [] });
            aggregatedRepository.getAnalytics.mockResolvedValueOnce({
                dataValues: [
                    givenIndicatorValue({ orgUnit: badjia, period: "202505", value: "7" }),
                    givenIndicatorValue({ orgUnit: badjia, period: "202512", value: "3" }),
                ],
            });

            await expect(useCase.buildPayload()).resolves.toEqual({
                dataValues: [
                    givenIndicatorValue({ orgUnit: badjia, period: "202505", value: "7" }),
                    givenIndicatorValue({ orgUnit: badjia, period: "202512", value: "3" }),
                ],
            });
        });
    });

    describe("Local write", () => {
        it("maps with the injected dictionary and never reads a stored mapping", async () => {
            const sourceValue = givenValue(
                { orgUnit: country, period: "2025", value: "41" },
                publicCategoryOptionCombo
            );
            const dictionary = {
                aggregatedDataElements: {
                    [sourceDataElement.id]: {
                        mappedId: countrySyncDataElement.id,
                        mapping: {
                            categoryOptionCombos: {
                                [publicCategoryOptionCombo]: { mappedId: privateCategoryOptionCombo },
                            },
                        },
                    },
                },
            };
            const { useCase, aggregatedRepository, getByOwner } = givenUseCase({
                dataParams: givenDryRunParams([`/${country}`]),
                metadata: { dataElements: [sourceDataElement] },
                options: { periods: ["2025"], mapping: { type: "localWrite", dictionary } },
                targetMapping: { aggregatedDataElements: { [sourceDataElement.id]: { mappedId: "storedTarget" } } },
            });
            givenRawValues(aggregatedRepository, [sourceValue]);

            await useCase.postPayload(localInstance);

            expect(savedDataValues(aggregatedRepository)).toEqual([
                {
                    orgUnit: country,
                    dataElement: countrySyncDataElement.id,
                    categoryOptionCombo: privateCategoryOptionCombo,
                    period: "2025",
                    value: "41",
                },
            ]);
            expect(getByOwner).not.toHaveBeenCalled();
        });
    });

    describe("Submit", () => {
        it("reads the raw values of the Country Sync in the given periods", async () => {
            const countrySyncValue = {
                ...givenValue({ orgUnit: country, period: "2025", value: "23" }),
                dataElement: countrySyncDataElement.id,
            };
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams: { orgUnitPaths: [`/${country}`], period: "LAST_YEAR" },
                metadata: { dataElements: [countrySyncDataElement] },
                options: { periods: ["2025"], mapping: submitMapping },
            });
            aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues: [] });
            aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues: [countrySyncValue] });

            await expect(useCase.buildPayload()).resolves.toEqual({ dataValues: [countrySyncValue] });
            expect(aggregatedRepository.getAggregated).toHaveBeenLastCalledWith(
                { orgUnitPaths: [`/${country}`], period: "LAST_YEAR" },
                [countrySyncDataSetId],
                [],
                ["2025"]
            );
        });

        it("keeps the Country Sync data element even if the target mapping has an entry keyed by it", async () => {
            const countrySyncValue = givenCountrySyncValue(country, "2025");
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams: givenDryRunParams([`/${country}`]),
                metadata: { dataElements: [countrySyncDataElement] },
                options: { periods: ["2025"], mapping: submitMapping },
                targetMapping: {
                    aggregatedDataElements: { [countrySyncDataElement.id]: { mappedId: "otherTargetDE" } },
                    categoryOptionCombos: { [publicCategoryOptionCombo]: { mappedId: privateCategoryOptionCombo } },
                },
            });
            givenRawValues(aggregatedRepository, [countrySyncValue]);

            await useCase.postPayload(targetInstance);

            expect(savedDataValues(aggregatedRepository)).toEqual([
                {
                    orgUnit: country,
                    dataElement: countrySyncDataElement.id,
                    categoryOptionCombo: publicCategoryOptionCombo,
                    period: "2025",
                    value: "23",
                },
            ]);
        });

        it("sends the global values to the org unit override", async () => {
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams: givenDryRunParams([`/${country}`]),
                metadata: { dataElements: [countrySyncDataElement] },
                options: { periods: ["2025"], mapping: submitMapping, orgUnitIdOverride: targetBadjia },
                targetMapping: { organisationUnits: { [country]: { mappedId: "mappedCountry" } } },
            });
            givenRawValues(aggregatedRepository, [givenCountrySyncValue(country, "2025")]);

            await useCase.postPayload(targetInstance);

            expect(savedDataValues(aggregatedRepository).map(({ orgUnit }) => orgUnit)).toEqual([targetBadjia]);
        });

        it("sends a staged month to its mapped org unit and the selected target data set", async () => {
            const dataParams: DataSynchronizationParams = {
                orgUnitPaths: [`/${country}/${badjia}`],
                period: "LAST_YEAR",
                dryRun: true,
            };
            const countrySyncValue = {
                ...givenValue({ orgUnit: badjia, period: "202505", value: "23" }, publicCategoryOptionCombo),
                dataElement: countrySyncDataElement.id,
            };
            const { useCase, aggregatedRepository } = givenUseCase({
                dataParams,
                metadata: { dataElements: [countrySyncDataElement] },
                options: { periods: ["202505"], targetDataSetId: targetMonthlyDataSet, mapping: submitMapping },
                targetMapping: { organisationUnits: { [badjia]: { mappedId: targetBadjia } } },
            });
            aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues: [] });
            aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues: [countrySyncValue] });

            await useCase.postPayload(targetInstance);

            expect(aggregatedRepository.save).toHaveBeenCalledWith(
                {
                    dataValues: [
                        {
                            orgUnit: targetBadjia,
                            dataElement: countrySyncDataElement.id,
                            categoryOptionCombo: publicCategoryOptionCombo,
                            period: "202505",
                            value: "23",
                        },
                    ],
                    dataSet: targetMonthlyDataSet,
                },
                dataParams
            );
        });
    });
});

type ValueAttrs = Pick<DataValue, "orgUnit" | "period" | "value">;
type TestAggregatedRepository = ReturnType<typeof givenUseCase>["aggregatedRepository"];

function givenCountrySyncValue(orgUnit: string, period: string): DataValue {
    return {
        ...givenValue({ orgUnit, period, value: "23" }, publicCategoryOptionCombo),
        dataElement: countrySyncDataElement.id,
    };
}

function givenDryRunParams(orgUnitPaths: string[]): DataSynchronizationParams {
    return { orgUnitPaths, period: "LAST_YEAR", dryRun: true };
}

function givenRawValues(aggregatedRepository: TestAggregatedRepository, dataValues: DataValue[]) {
    aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues: [] });
    aggregatedRepository.getAggregated.mockResolvedValueOnce({ dataValues });
}

function savedDataValues(aggregatedRepository: TestAggregatedRepository): DataValue[] {
    return aggregatedRepository.save.mock.calls[0]?.[0]?.dataValues ?? [];
}

function givenValue(attrs: ValueAttrs, categoryOptionCombo = defaultCategoryOptionCombo): DataValue {
    return {
        dataElement: sourceDataElement.id,
        categoryOptionCombo,
        attributeOptionCombo: defaultCategoryOptionCombo,
        ...attrs,
    };
}

function givenIndicatorValue(attrs: ValueAttrs): DataValue {
    return { dataElement: indicator.id, categoryOptionCombo: defaultCategoryOptionCombo, ...attrs };
}

function givenDataElement(id: string, dataSetId: string): DataElement {
    return {
        id,
        name: id,
        valueType: "NUMBER",
        dataSetElements: [{ dataSet: { id: dataSetId } }],
        dataElementGroups: [],
    } as unknown as DataElement;
}

function givenAggregationParams(
    orgUnitPaths: string[],
    aggregationType: NonNullable<DataSynchronizationParams["aggregationType"]>
): DataSynchronizationParams {
    return { orgUnitPaths, period: "LAST_YEAR", enableAggregation: true, aggregationType };
}

function givenUseCase(attrs: {
    dataParams: DataSynchronizationParams;
    metadata: MetadataPackage;
    options: WmrAggregatedSyncOptions;
    targetMapping?: MetadataMappingDictionary;
}) {
    const { repositoryFactory: baseRepositoryFactory, aggregatedRepository: baseAggregatedRepository } =
        givenAggregatedRepositoryFactory(localInstance, attrs.metadata);
    const aggregatedRepository = {
        ...baseAggregatedRepository,
        save: vi.fn().mockResolvedValue({ status: "SUCCESS" }),
    };
    const getByOwner = vi.fn(async () => ({ mappingDictionary: attrs.targetMapping ?? {} }));
    const repositoryFactory = {
        ...baseRepositoryFactory,
        aggregatedRepository: () => aggregatedRepository,
        metadataRepository: () => ({
            getMetadataByIds: async () => attrs.metadata,
            getCategoryOptionCombos: async () => [],
            getDefaultIds: async () => [defaultCategoryOptionCombo],
        }),
        mappingRepository: () => ({ getByOwner }),
    } as unknown as DynamicRepositoryFactory;
    const metadataIds = [
        ...(attrs.metadata.dataElements ?? []).map(({ id }) => id),
        ...(attrs.metadata.indicators ?? []).map(({ id }) => id),
    ];
    const useCase = new WmrAggregatedSyncUseCase(
        {
            originInstance: localInstance.id,
            targetInstances: [localInstance.id],
            metadataIds,
            excludedIds: [],
            dataParams: attrs.dataParams,
        },
        repositoryFactory,
        localInstance
    );
    useCase.periods = attrs.options.periods;
    useCase.targetDataSetId = attrs.options.targetDataSetId;
    useCase.orgUnitIdOverride = attrs.options.orgUnitIdOverride;
    useCase.syncMapping = attrs.options.mapping;

    return { useCase, aggregatedRepository, getByOwner };
}
