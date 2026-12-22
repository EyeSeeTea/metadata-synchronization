import { UseCase } from "../../common/entities/UseCase";
import { DynamicRepositoryFactory } from "../../common/factories/DynamicRepositoryFactory";
import { Instance } from "../../instance/entities/Instance";
import { StoreData } from "../entities/Store";

export class ListStoresUseCase implements UseCase {
    constructor(private repositoryFactory: DynamicRepositoryFactory, private localInstance: Instance) {}

    public async execute(): Promise<StoreData[]> {
        const stores = await this.repositoryFactory.storeRepository(this.localInstance).list();
        return stores.map(store => store.toData());
    }
}
