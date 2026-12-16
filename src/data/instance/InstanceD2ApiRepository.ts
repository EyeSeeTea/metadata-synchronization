//import Cryptr from "cryptr";
import _ from "lodash";
import { ExchangeTargetType, Instance, InstanceType } from "../../domain/instance/entities/Instance";
import { InstanceMessage } from "../../domain/instance/entities/Message";
import { InstanceRepository, InstancesFilter } from "../../domain/instance/repositories/InstanceRepository";
import { D2Api } from "../../types/d2-api";
import { promiseMap } from "../../utils/common";
import { getD2APiFromInstance, removeTrailingSlash } from "../../utils/d2-utils";
import { InmemoryCache } from "../common/InmemoryCache";
import { StorageClientFactory } from "../config/StorageClientFactory";
import { Namespace } from "../storage/Namespaces";
import { buildRoute, D2Route } from "./D2Route";
import { StorageClient } from "../../domain/storage/repositories/StorageClient";
export class InstanceD2ApiRepository implements InstanceRepository {
    private api: D2Api;
    private cache = new InmemoryCache();

    constructor(private instance: Instance, private storageClientFactory: StorageClientFactory) {
        this.api = getD2APiFromInstance(instance);
    }

    async getAll({ search, ids, types }: InstancesFilter): Promise<Instance[]> {
        const objects = await this.getInstances();

        const filteredDataBySearch = search
            ? _.filter(objects, o =>
                  _(o)
                      .values()
                      .some(value =>
                          typeof value === "string" ? value.toLowerCase().includes(search.toLowerCase()) : false
                      )
              )
            : objects;

        const filteredDataByIds = filteredDataBySearch.filter(instanceData => !ids || ids.includes(instanceData.id));

        const filteredDataByType = filteredDataByIds.filter(
            instanceData => !types || types.includes(instanceData.type)
        );

        return filteredDataByType;
    }

    async getById(id: string): Promise<Instance | undefined> {
        const existingInstances = await this.getInstances();

        const instance = existingInstances?.find(instance => instance.id === id);

        return instance;
    }

    async save(instance: Instance): Promise<void> {
        try {
            // The route holds the credentials: write it first so a failure never leaves an instance without it.
            if (instance.type === "dhis") {
                await this.saveRoute(instance);
            }

            await this.saveInstanceInDataStore(instance);
        } finally {
            this.cache.clear();
        }
    }

    async delete(id: string): Promise<void> {
        try {
            const instance = await this.getById(id);

            // The route holds the credentials: delete it first so a failure never leaves it behind without an entry.
            if (instance === undefined || instance.type === "dhis") {
                await this.deleteRoute(id);
            }

            await this.deleteInstanceFromDataStore(id);
        } finally {
            this.cache.clear();
        }
    }

    private getStorageClient(): Promise<StorageClient> {
        return this.storageClientFactory.getStorageClientPromise();
    }

    private async saveInstanceInDataStore(instance: Instance) {
        const storageClient = await this.getStorageClient();

        const instanceData: InstanceDataStoreData =
            instance.type === "dhis"
                ? {
                      ..._.pick(instance.toObject(), "id"),
                  }
                : {
                      ..._.pick(instance.toObject(), "id", "name", "type", "url", "description", "exchangeTargetType"),
                  };

        await storageClient.saveObjectInCollection(Namespace.INSTANCES, instanceData);
    }

    private async saveRoute(instance: Instance) {
        const routeToUpload = buildRoute(instance);

        const existedRoute = await this.getById(instance.id);

        if (existedRoute) {
            await this.api.put(`/routes/${existedRoute.id}`, {}, routeToUpload).getData();
        } else {
            await this.api.post("/routes", {}, routeToUpload).getData();
        }
    }

    private async deleteInstanceFromDataStore(id: string) {
        const storageClient = await this.getStorageClient();

        await storageClient.removeObjectInCollection(Namespace.INSTANCES, id);
    }

    private async deleteRoute(id: string) {
        await this.api.delete(`/routes/${id}`, {}).getData();
    }

    private buildInstance(route: D2Route): Instance {
        return Instance.build({
            type: "dhis",
            id: route.id,
            name: route.name,
            url: removeTrailingSlash(route.url.replace("**", "")),
            authType: route.auth?.type,
            token: route.auth?.token,
            username: route.auth?.username,
            password: route.auth?.password,
            description: route.description,
            publicAccess: route.sharing.public,
            userAccesses: Object.values(route.sharing.users),
            userGroupAccesses: Object.values(route.sharing.userGroups),
            user: route.user,
            created: new Date(route.created || ""),
            lastUpdated: new Date(route.lastUpdated || ""),
            lastUpdatedBy: route.lastUpdatedBy,
        });
    }

    private async getInstances(): Promise<Instance[]> {
        try {
            return await this.getInstancesOrFail();
        } catch (error: any) {
            console.error(error);
            return [this.instance];
        }
    }

    private async getInstancesOrFail(): Promise<Instance[]> {
        const instances = await this.cache.getOrPromise("instances", async () => {
            const storageClient = await this.getStorageClient();
            const dataStoreInstances = await storageClient.listObjectsInCollection<InstanceDataStoreData>(
                Namespace.INSTANCES
            );

            const response = await this.api
                .get<{ routes: D2Route[] }>("/routes", {
                    paging: false,
                    fields: "*",
                })
                .getData();

            const routeInstances = response.routes.map(this.buildInstance);

            const routeInstancesWithVersion = await promiseMap(routeInstances, async targetInstance => {
                const d2ApiByInstance = getD2APiFromInstance(this.instance, targetInstance);

                const version = await d2ApiByInstance.system.info
                    .getData()
                    .then(data => data.version)
                    .catch(() => undefined);

                return targetInstance.update({ version });
            });

            const allInstances = dataStoreInstances
                .map(dataStoreInstance => {
                    if (dataStoreInstance.type === "aggregated-data-exchange") {
                        return Instance.build({
                            id: dataStoreInstance.id,
                            name: dataStoreInstance.name || "",
                            type: dataStoreInstance.type,
                            url: dataStoreInstance.url || "",
                            description: dataStoreInstance.description || "",
                            exchangeTargetType: dataStoreInstance.exchangeTargetType ?? "external",
                        });
                    } else {
                        const instance = routeInstancesWithVersion.find(
                            instance => instance.id === dataStoreInstance.id
                        );

                        return instance;
                    }
                })
                .filter((instance): instance is Instance => instance !== undefined);

            return [this.instance, ...allInstances];
        });

        return instances;
    }

    //TODO: this should not be here, may be a message repository?
    public async sendMessage(message: InstanceMessage): Promise<void> {
        //@ts-ignore https://github.com/EyeSeeTea/d2-api/pull/52
        await this.api.messageConversations.post(message).getData();
    }
}

export interface InstanceDataStoreData {
    type?: InstanceType;
    id: string;
    name?: string;
    url?: string;
    description?: string;
    exchangeTargetType?: ExchangeTargetType;
}
