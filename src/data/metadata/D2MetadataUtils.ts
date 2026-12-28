import _ from "lodash";
import { Id } from "../../domain/common/entities/Schemas";
import { DataElement, DataSet, Program } from "../../domain/metadata/entities/MetadataEntities";
import { D2Api } from "../../types/d2-api";
import { cache } from "../../utils/cache";

const typesWithDefaultObject = ["categories", "categoryCombos", "categoryOptions", "categoryOptionCombos"];

export class D2MetadataUtils {
    static async excludeDefaults(metadata: GenericMetadata, defaultIds: Id[]) {
        // In DHIS 2.38.5 and above the defaults parameter is not working
        // /api/metadata.json?fields=id,categoryCombo&filter=id:eq:data_element_id&defaults=INCLUDE/EXCLUDE; this is not working
        // so manually removing the default categoryCombo
        const result = _(metadata)
            .mapValues(elements => {
                return elements.map(element => this.excludeDefaultsFromModels(element, defaultIds));
            })
            .value();
        return result;
    }

    @cache()
    static async getDefaultIds(api: D2Api, filter?: string): Promise<string[]> {
        const byCode = _.omit(await this.getMetadataIds(api, "code:eq:default"), "system");
        const typesWithoutCode = typesWithDefaultObject.filter(type => !byCode[type]);

        // Some instances have default objects without code. Their name is only trusted for the types
        // that have a default object in DHIS2, as objects of other types can be called "default" too.
        const byName = _.isEmpty(typesWithoutCode)
            ? {}
            : _.pick(await this.getMetadataIds(api, "name:eq:default"), typesWithoutCode);

        const defaults = { ...byCode, ...byName };
        const metadata = _.pickBy(defaults, (_value, type) => !filter || type === filter);

        return _(metadata)
            .values()
            .flatten()
            .map(({ id }) => id)
            .value();
    }

    private static async getMetadataIds(api: D2Api, filter: string) {
        return (await api.get("/metadata", { filter, fields: "id" }).getData()) as {
            [key: string]: { id: string }[];
        };
    }

    private static excludeDefaultsFromModels(fixedElement: MetadataDefaultCategoryCombo, defaultIds: Id[]) {
        return fixedElement.categoryCombo && defaultIds.includes(fixedElement.categoryCombo.id)
            ? _(fixedElement).omit("categoryCombo").value()
            : fixedElement;
    }
}

type GenericMetadata = { dataElements: DataElement[]; dataSets: DataSet[]; programs: Program[] };
type MetadataDefaultCategoryCombo = DataElement | DataSet | Program;
