import { generateUid } from "d2/uid";
import _ from "lodash";
import i18n from "../../../utils/i18n";
import { Either } from "../../common/entities/Either";
import { NamedRef, Sharing } from "../../common/entities/Ref";
import { Id } from "../../common/entities/Schemas";
import { ShareableEntity } from "../../common/entities/ShareableEntity";
import { SharingSetting } from "../../common/entities/SharingSetting";
import { ModelValidation, validateModel, ValidationError } from "../../common/entities/Validations";

// The sharing says who can use and manage a store. It is missing when it is not known, and then saving must not change it.
// The user is who created it, who can always use and manage it
export interface StoreData extends Partial<Sharing> {
    id: Id;
    token?: string;
    account: string;
    repository: string;
    branch?: string;
    basePath?: string;
    default: boolean;
    deleted?: boolean;
}

// What a form can hold while it is being filled: it may not be a valid store yet
export type StoreDraft = Omit<StoreData, "id" | "deleted"> & { id?: Id };

const connectionValidations: ModelValidation[] = [
    { property: "account", alias: "GitHub account", validation: "hasText" },
    { property: "repository", alias: "GitHub repository", validation: "hasText" },
];

const tokenValidation: ModelValidation = { property: "token", alias: "GitHub token", validation: "hasText" };

// A new store can only be used by its creator until they share it
const privateSharing: Sharing = { publicAccess: "--------", userAccesses: [], userGroupAccesses: [] };

// The name rules of GitHub. "_" is accepted in accounts for the ones managed by an enterprise
const connectionFormats = [
    { property: "account", alias: "GitHub account", pattern: /^[A-Za-z0-9_-]{1,39}$/ },
    { property: "repository", alias: "GitHub repository", pattern: /^(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/ },
] as const;

/**
 * A store is a GitHub repository where packages are published. It cannot be built without its account
 * and repository, and a new one cannot exist without a token. The token is only an input: a store that
 * is read back never carries it. A store whose sharing is not known can only be managed by a global admin.
 */
export class Store extends ShareableEntity<StoreData> {
    public readonly id: Id;
    public readonly token?: string;
    public readonly account: string;
    public readonly repository: string;
    public readonly branch?: string;
    public readonly basePath?: string;
    public readonly default: boolean;
    public readonly deleted?: boolean;
    public readonly publicAccess?: string;
    public readonly userAccesses?: SharingSetting[];
    public readonly userGroupAccesses?: SharingSetting[];
    public readonly user?: NamedRef;

    private constructor(data: StoreData) {
        super(data);
        this.id = data.id;
        this.token = data.token;
        this.account = data.account;
        this.repository = data.repository;
        this.branch = data.branch;
        this.basePath = data.basePath;
        this.default = data.default;
        this.deleted = data.deleted;
        this.publicAccess = data.publicAccess;
        this.userAccesses = data.userAccesses;
        this.userGroupAccesses = data.userGroupAccesses;
        this.user = data.user;
    }

    static createNew(draft: Omit<StoreDraft, "id">): Either<ValidationError[], Store> {
        return Store.build({ ...privateSharing, ...draft, id: generateUid() }, [
            tokenValidation,
            ...connectionValidations,
        ]);
    }

    // An empty token means keeping the one already saved for the store
    static createExisting(draft: StoreDraft & { id: Id }): Either<ValidationError[], Store> {
        return Store.build(draft, connectionValidations);
    }

    // Rebuilds a store that was already saved, so its data is trusted and its token never comes back
    static restore(data: StoreData): Store {
        return new Store(_.omit(data, "token"));
    }

    // GitHub does not distinguish between upper and lower case in accounts and repositories
    hasSameRepository(other: Store): boolean {
        const key = ({ account, repository }: Store) => `${account}/${repository}`.toLowerCase();

        return key(this) === key(other);
    }

    withDefault(isDefault: boolean): Store {
        return new Store({ ...this.data, default: isDefault });
    }

    // What leaves the domain or gets persisted: plain data that never carries the token
    toData(): StoreData {
        return _.omit(this.data, "token");
    }

    private static build(
        draft: StoreDraft & { id: Id },
        validations: ModelValidation[]
    ): Either<ValidationError[], Store> {
        const data = _.omitBy(
            {
                ...draft,
                account: draft.account.trim(),
                repository: draft.repository.trim(),
                token: draft.token?.trim() || undefined,
            },
            _.isUndefined
        ) as unknown as StoreData;
        const errors = [...validateModel(data, validations), ...Store.validateFormats(data)];

        return errors.length > 0 ? Either.error(errors) : Either.success(new Store(data));
    }

    // A blank value is already reported as such, so it has no format to check
    private static validateFormats(data: StoreData): ValidationError[] {
        return connectionFormats
            .filter(({ property, pattern }) => data[property] !== "" && !pattern.test(data[property]))
            .map(({ property, alias }) => ({
                property,
                description: i18n.t("Field {{field}} is not valid", { field: alias }),
                error: "invalid_format",
            }));
    }
}

// Only stores have an account, instances and named references do not
export const isStoreSource = (source: object): source is StoreData => "account" in source;
