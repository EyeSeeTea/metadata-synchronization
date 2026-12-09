import { vi } from "vitest";
import { Either } from "../../../../../common/entities/Either";
import { Id } from "../../../../../common/entities/Schemas";
import { DynamicRepositoryFactory } from "../../../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../../../instance/entities/Instance";
import { DataSourceMapping } from "../../../../../mapping/entities/DataSourceMapping";
import { MappingOwner } from "../../../../../mapping/entities/MappingOwner";
import { MetadataMapping, MetadataMappingDictionary } from "../../../../../mapping/entities/MetadataMapping";
import { DefaultIdKind, DefaultIds } from "../../../entities/WmrDataMapping";

export const redopInstance = Instance.build({ id: "LOCAL", name: "ReDoP", type: "local", url: "http://localhost" });
export const whoInstance = Instance.build({ id: "whoInstance", name: "WHO", type: "dhis", url: "https://who.example" });

export const redopDefaults: DefaultIds = {
    categoryCombos: "bjDvmb4bfuf",
    categoryOptions: "xYerKDKCefk",
    categoryOptionCombos: "HllvX50cXC0",
};
export const whoDefaults: DefaultIds = {
    categoryCombos: "JzvGfLYkX17",
    categoryOptions: "Y7fcspgsU43",
    categoryOptionCombos: "Xr12mI7VPn3",
};
export const malPublic = "XS0jDrjreLW";

const defaultsByInstance: Readonly<Record<Id, DefaultIds>> = {
    [redopInstance.id]: redopDefaults,
    [whoInstance.id]: whoDefaults,
};

// Keys are ReDoP (source) ids; mappedIds use the defaults of the server the mapping points to.
export function dataElementMapping(mappedId: Id, mappedDefaults: DefaultIds): MetadataMapping {
    const defaultMapping = (id: Id): MetadataMapping => ({
        mappedId: id,
        mappedCode: "default",
        mappedName: "default",
    });
    return {
        mappedId,
        mapping: {
            categoryCombos: { [redopDefaults.categoryCombos]: defaultMapping(mappedDefaults.categoryCombos) },
            categoryOptions: { [redopDefaults.categoryOptions]: defaultMapping(mappedDefaults.categoryOptions) },
            categoryOptionCombos: {
                [redopDefaults.categoryOptionCombos]: defaultMapping(mappedDefaults.categoryOptionCombos),
                [malPublic]: { mappedId: malPublic },
            },
            attributeOptionCombos: {
                [redopDefaults.categoryOptionCombos]: defaultMapping(mappedDefaults.categoryOptionCombos),
            },
        },
    };
}

export function givenWmrMappingRepositoryFactory(stored: Readonly<Record<Id, MetadataMappingDictionary>>) {
    const store = new Map(Object.entries(stored));
    const getByOwner = vi.fn(async (owner: MappingOwner) => {
        const mappingDictionary = store.get(owner.id);
        return mappingDictionary ? DataSourceMapping.build({ owner, mappingDictionary }) : undefined;
    });
    const save = vi.fn(async (mapping: DataSourceMapping) => {
        store.set(mapping.owner.id, mapping.mappingDictionary);
        return Either.success<"UNEXPECTED_ERROR", void>(undefined);
    });
    const getDefaultIds = vi.fn(async (instance: Instance, kind: DefaultIdKind) => {
        const defaults = defaultsByInstance[instance.id];
        return defaults ? [defaults[kind]] : [];
    });
    const repositoryFactory = {
        mappingRepository: () => ({ getByOwner, save }),
        metadataRepository: (instance: Instance) => ({
            getDefaultIds: (kind: DefaultIdKind) => getDefaultIds(instance, kind),
        }),
    } as unknown as DynamicRepositoryFactory;

    return { repositoryFactory, save, getDefaultIds, storedDictionary: (ownerId: Id) => store.get(ownerId) };
}
