import React from "react";
import { useLoading, useSnackbar } from "@eyeseetea/d2-ui-components";
import { Id } from "../../../../domain/common/entities/Schemas";
import { useAppContext } from "../../../react/core/contexts/AppContext";
import { WmrSettings } from "../../../../domain/entities/wmr/entities/WmrSettings";
import { Maybe } from "../../../../types/utils";
import { WmrDataMappingSelection } from "../../../../domain/entities/wmr/entities/WmrDataMapping";
import i18n from "../../../../utils/i18n";
import { useWmrContext } from "../context/WmrContext";

/**
 * Keep the global mapping store intact, but scope the IDs used by a WMR sync
 * to the data elements and indicators that belong to the selected source data set.
 */
export function filterMappedDataElementIds(
    mappedDataElementIds: ReadonlyArray<Id>,
    dataSetDataElementIds: ReadonlyArray<Id>
): Id[] {
    const dataSetDataElementIdsSet = new Set(dataSetDataElementIds);
    return mappedDataElementIds.filter(dataElementId => dataSetDataElementIdsSet.has(dataElementId));
}

export type WmrSyncIds = Readonly<{
    metadataIds: Id[];
    mappedIndicatorIds: Id[];
}>;

export function getWmrSyncIds(
    settings: WmrSettings,
    sourceDataSetId: Maybe<Id>,
    mappedIds: ReadonlyArray<Id>
): WmrSyncIds {
    const indicatorIds = settings.getIndicatorsIds(sourceDataSetId);
    const metadataIds = filterMappedDataElementIds(mappedIds, settings.getSourceMetadataIds(sourceDataSetId));
    return { metadataIds, mappedIndicatorIds: filterMappedDataElementIds(metadataIds, indicatorIds) };
}

export function useMappingDataElements(): Readonly<{ dataMapping: Maybe<WmrDataMappingSelection> }> {
    const { compositionRoot } = useAppContext();
    const { targetInstance, syncRule } = useWmrContext();
    const [dataMapping, setDataMapping] = React.useState<Maybe<WmrDataMappingSelection>>();
    const loading = useLoading();
    const snackbar = useSnackbar();
    const destinationIds = syncRule?.flow?.destination.dataElementsIds;

    React.useEffect(() => {
        setDataMapping(undefined);
        if (!targetInstance || !destinationIds) return;

        let active = true;
        loading.show();
        compositionRoot.wmr
            .getDataMapping(targetInstance, destinationIds)
            .then(selection => {
                if (active) setDataMapping(selection);
            })
            .catch((error: Error) =>
                snackbar.error(`${i18n.t("Failed to load data elements mapping")}: ${error.message}`)
            )
            .finally(() => loading.hide());

        return () => {
            active = false;
        };
    }, [compositionRoot, destinationIds, loading, snackbar, targetInstance]);

    return { dataMapping };
}
