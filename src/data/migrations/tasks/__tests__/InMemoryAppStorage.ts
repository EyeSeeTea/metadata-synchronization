import { ObjectSharing } from "../../../../domain/storage/repositories/StorageClient";
import { AppStorage } from "../../client/types";

export class InMemoryAppStorage implements AppStorage {
    private values: Readonly<Record<string, object>>;

    constructor(values: Readonly<Record<string, object>>) {
        this.values = values;
    }

    get keys(): ReadonlyArray<string> {
        return Object.keys(this.values);
    }

    async get<T extends object>(key: string): Promise<T | undefined> {
        // Test double: values are seeded by each test with the shape the migration reads.
        return this.values[key] as T | undefined;
    }

    async getOrCreate<T extends object>(key: string, defaultValue: T): Promise<T> {
        return (await this.get<T>(key)) ?? defaultValue;
    }

    async save<T extends object>(key: string, value: T): Promise<void> {
        this.values = { ...this.values, [key]: value };
    }

    async remove(key: string): Promise<void> {
        this.values = Object.fromEntries(Object.entries(this.values).filter(([existingKey]) => existingKey !== key));
    }

    async listKeys(): Promise<string[]> {
        return Object.keys(this.values);
    }

    async getObjectSharing(_key: string): Promise<ObjectSharing | undefined> {
        return undefined;
    }
}
