import { DynamicRepositoryFactory } from "../../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../../instance/entities/Instance";
import { DefaultIdKind, DefaultIds } from "../entities/WmrDataMapping";

export async function readWmrDefaultIds(
    repositoryFactory: DynamicRepositoryFactory,
    instance: Instance
): Promise<DefaultIds> {
    const metadataRepository = repositoryFactory.metadataRepository(instance);

    const readDefaultId = async (kind: DefaultIdKind) => {
        const [id] = await metadataRepository.getDefaultIds(kind);
        if (!id) throw new Error(`Default ${kind} not found in instance ${instance.name}`);
        return id;
    };

    const [categoryCombos, categoryOptions, categoryOptionCombos] = await Promise.all([
        readDefaultId("categoryCombos"),
        readDefaultId("categoryOptions"),
        readDefaultId("categoryOptionCombos"),
    ]);

    return { categoryCombos, categoryOptions, categoryOptionCombos };
}
