import { Instance } from "../../instance/entities/Instance";
import { isStoreSource, StoreData } from "../../stores/entities/Store";

export type PackageSource = Instance | StoreData;

export const isInstance = (source: PackageSource): source is Instance => {
    return (source as Instance).version !== undefined;
};

export const isStore = (source: PackageSource): source is StoreData => {
    return isStoreSource(source);
};
