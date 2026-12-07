import { Id } from "../../../common/entities/Schemas";
import { DynamicRepositoryFactory } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { DataSourceMapping } from "../../../mapping/entities/DataSourceMapping";
import { planWmrMappingMigration, swapDefaultIds, WmrMappingConflict } from "../entities/WmrDataMapping";
import { WmrSettings } from "../entities/WmrSettings";
import { readWmrDefaultIds } from "./readWmrDefaultIds";

export type WmrMappingMigrationOptions = Readonly<{ dryRun: boolean }>;

export type WmrMappingMigrationResult = Readonly<{
    added: ReadonlyArray<Id>;
    conflicts: ReadonlyArray<WmrMappingConflict>;
}>;

// One-off copy of the rows WMR mapped on the LOCAL owner into the target instance mapping, run by
// src/migrations/wmr-mapping-cli.ts. LOCAL stays untouched because Core also uses it as "This instance".
export class MigrateWmrLocalMappingUseCase {
    constructor(private repositoryFactory: DynamicRepositoryFactory, private localInstance: Instance) {}

    async execute(
        targetInstance: Instance,
        destinationIds: ReadonlyArray<Id>,
        options: WmrMappingMigrationOptions
    ): Promise<WmrMappingMigrationResult> {
        const mappingRepository = this.repositoryFactory.mappingRepository(this.localInstance);
        const [localMapping, targetMapping] = await Promise.all([
            mappingRepository.getByOwner({ type: "instance", id: WmrSettings.LOCAL_INSTANCE_ID }),
            mappingRepository.getByOwner({ type: "instance", id: targetInstance.id }),
        ]);
        const targetDictionary = targetMapping?.mappingDictionary ?? {};
        const { additions, conflicts } = planWmrMappingMigration(
            localMapping?.mappingDictionary ?? {},
            targetDictionary,
            destinationIds
        );
        const added = Object.keys(additions);
        if (added.length === 0 || options.dryRun) return { added, conflicts };

        const [localDefaults, targetDefaults] = await Promise.all([
            readWmrDefaultIds(this.repositoryFactory, this.localInstance),
            readWmrDefaultIds(this.repositoryFactory, targetInstance),
        ]);
        const { aggregatedDataElements: swappedAdditions } = swapDefaultIds(
            { aggregatedDataElements: additions },
            localDefaults,
            targetDefaults
        );
        const migratedDictionary = {
            ...targetDictionary,
            aggregatedDataElements: { ...targetDictionary.aggregatedDataElements, ...swappedAdditions },
        };
        const migratedMapping = targetMapping
            ? targetMapping.updateMappingDictionary(migratedDictionary)
            : DataSourceMapping.build({
                  owner: { type: "instance", id: targetInstance.id },
                  mappingDictionary: migratedDictionary,
              });

        const result = await mappingRepository.save(migratedMapping);
        if (result.isError()) throw new Error(`Could not save the mapping of instance ${targetInstance.name}`);

        return { added, conflicts };
    }
}
