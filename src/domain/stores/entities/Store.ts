export interface Store {
    id: string;
    token?: string;
    account: string;
    repository: string;
    branch?: string;
    basePath?: string;
    default: boolean;
    deleted?: boolean;
}

// Only stores have an account, instances and named references do not
export const isStoreSource = (source: object): source is Store => "account" in source;
