import { IconButton, Tooltip } from "@material-ui/core";
import ListIcon from "@material-ui/icons/List";
import React from "react";
import { useHistory } from "react-router-dom";
import i18n from "../../../../utils/i18n";
import { wmrHistoryLabels } from "../../../../domain/entities/wmr/entities/WmrFlowKind";

const wmrHistoryPath = `/history/aggregated?mode=WMR&labels=${wmrHistoryLabels.join(",")}`;

export function WmrLogsButton() {
    const history = useHistory();
    const openLogs = React.useCallback(() => history.push(wmrHistoryPath), [history]);
    const label = i18n.t("Logs");

    return (
        <Tooltip title={label}>
            <IconButton aria-label={label} onClick={openLogs}>
                <ListIcon />
            </IconButton>
        </Tooltip>
    );
}
