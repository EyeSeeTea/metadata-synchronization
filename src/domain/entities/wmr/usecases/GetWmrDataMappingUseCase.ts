import { Id } from "../../../common/entities/Schemas";
import { DynamicRepositoryFactory } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { selectWmrDataMapping, swapDefaultIds, WmrDataMappingSelection } from "../entities/WmrDataMapping";
import { readWmrDefaultIds } from "./readWmrDefaultIds";

export class GetWmrDataMappingUseCase {
    constructor(private repositoryFactory: DynamicRepositoryFactory, private localInstance: Instance) {}

    async execute(targetInstance: Instance, destinationIds: ReadonlyArray<Id>): Promise<WmrDataMappingSelection> {
        const targetMapping = await this.repositoryFactory
            .mappingRepository(this.localInstance)
            .getByOwner({ type: "instance", id: targetInstance.id });
        const selection = selectWmrDataMapping(targetMapping?.mappingDictionary ?? {}, destinationIds);
        if (selection.entries.length === 0) return selection;

        const [targetDefaults, localDefaults] = await Promise.all([
            readWmrDefaultIds(this.repositoryFactory, targetInstance),
            readWmrDefaultIds(this.repositoryFactory, this.localInstance),
        ]);

        return { ...selection, dictionary: swapDefaultIds(selection.dictionary, targetDefaults, localDefaults) };
    }
}
