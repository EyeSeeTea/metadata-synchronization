import _ from "lodash";
import { Id } from "../../../common/entities/Schemas";
import { MetadataMapping, MetadataMappingDictionary } from "../../../mapping/entities/MetadataMapping";
import { Maybe } from "../../../../types/utils";

export const defaultIdKinds = ["categoryCombos", "categoryOptions", "categoryOptionCombos"] as const;
export type DefaultIdKind = typeof defaultIdKinds[number];
export type DefaultIds = Readonly<Record<DefaultIdKind, Id>>;

const defaultIdKindBySection: Readonly<Record<string, DefaultIdKind>> = {
    categoryCombos: "categoryCombos",
    categoryOptions: "categoryOptions",
    categoryOptionCombos: "categoryOptionCombos",
    attributeOptionCombos: "categoryOptionCombos",
};

const excludedMappedId = "DISABLED";

type DataElementMappings = Readonly<Record<Id, MetadataMapping>>;

export type WmrMappedDataElement = Readonly<{ sourceId: Id; mappedId: Id }>;

export type WmrSkippedMapping = WmrMappedDataElement & Readonly<{ mappedName: Maybe<string> }>;

export type WmrDataMappingSelection = Readonly<{
    dictionary: MetadataMappingDictionary;
    entries: ReadonlyArray<WmrMappedDataElement>;
    skipped: ReadonlyArray<WmrSkippedMapping>;
}>;

export type WmrMappingConflict = Readonly<{ sourceId: Id; localMappedId: Id; targetMappedId: Maybe<Id> }>;

export type WmrMappingMigrationPlan = Readonly<{
    additions: DataElementMappings;
    conflicts: ReadonlyArray<WmrMappingConflict>;
}>;

export function isMapped(mapping: Maybe<MetadataMapping>): boolean {
    const mappedId = mapping?.mappedId;
    return Boolean(mappedId) && mappedId !== excludedMappedId;
}

export function swapDefaultIds(
    dictionary: MetadataMappingDictionary,
    from: DefaultIds,
    to: DefaultIds
): MetadataMappingDictionary {
    const swapped = swapSections(dictionary, from, to);
    const { aggregatedDataElements } = swapped;
    if (!aggregatedDataElements) return swapped;

    return {
        ...swapped,
        aggregatedDataElements: _.mapValues(aggregatedDataElements, entry =>
            entry.mapping ? { ...entry, mapping: swapSections(entry.mapping, from, to) } : entry
        ),
    };
}

export function selectWmrDataMapping(
    dictionary: MetadataMappingDictionary,
    destinationIds: ReadonlyArray<Id>
): WmrDataMappingSelection {
    const { organisationUnits: _organisationUnits, aggregatedDataElements, ...rest } = dictionary;
    const [selected, outside] = _.partition(mappedEntries(aggregatedDataElements), ({ mappedId }) =>
        destinationIds.includes(mappedId)
    );

    return {
        dictionary: { ...rest, aggregatedDataElements: toMappings(selected) },
        entries: selected.map(({ sourceId, mappedId }) => ({ sourceId, mappedId })),
        skipped: outside.map(({ sourceId, mappedId, mapping }) => ({
            sourceId,
            mappedId,
            mappedName: mapping.mappedName,
        })),
    };
}

export function filterBySources<Item extends WmrMappedDataElement>(
    items: ReadonlyArray<Item>,
    sourceIds: ReadonlyArray<Id>
): ReadonlyArray<Item> {
    const sources = new Set(sourceIds);
    return items.filter(({ sourceId }) => sources.has(sourceId));
}

export function planWmrMappingMigration(
    local: MetadataMappingDictionary,
    target: MetadataMappingDictionary,
    destinationIds: ReadonlyArray<Id>
): WmrMappingMigrationPlan {
    const targetMappings = target.aggregatedDataElements ?? {};
    const candidates = mappedEntries(local.aggregatedDataElements).filter(({ mappedId }) =>
        destinationIds.includes(mappedId)
    );

    return {
        additions: toMappings(candidates.filter(({ sourceId }) => !targetMappings[sourceId])),
        conflicts: candidates.flatMap(({ sourceId, mappedId }) => {
            const targetMapping = targetMappings[sourceId];
            return targetMapping && targetMapping.mappedId !== mappedId
                ? [{ sourceId, localMappedId: mappedId, targetMappedId: targetMapping.mappedId }]
                : [];
        }),
    };
}

type MappedEntry = Readonly<{ sourceId: Id; mappedId: Id; mapping: MetadataMapping }>;

function mappedEntries(mappings: Maybe<DataElementMappings>): ReadonlyArray<MappedEntry> {
    return _.toPairs(mappings ?? {}).flatMap(([sourceId, mapping]) => {
        const { mappedId } = mapping;
        return mappedId && isMapped(mapping) ? [{ sourceId, mappedId, mapping }] : [];
    });
}

function toMappings(entries: ReadonlyArray<MappedEntry>): DataElementMappings {
    return Object.fromEntries(entries.map(({ sourceId, mapping }) => [sourceId, mapping]));
}

function swapSections(
    dictionary: MetadataMappingDictionary,
    from: DefaultIds,
    to: DefaultIds
): MetadataMappingDictionary {
    return _.mapValues(dictionary, (items, section) => {
        const kind = defaultIdKindBySection[section];
        return kind ? _.mapValues(items, item => swapDefaultId(item, from[kind], to[kind])) : items;
    });
}

function swapDefaultId(mapping: MetadataMapping, from: Id, to: Id): MetadataMapping {
    return mapping.mappedId === from
        ? { ...mapping, mappedId: to, mappedCode: "default", mappedName: "default" }
        : mapping;
}
