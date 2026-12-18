import { TextField } from "@material-ui/core";
import { makeStyles } from "@material-ui/styles";
import React from "react";
import { StoreDraft } from "../../../../../domain/stores/entities/Store";
import i18n from "../../../../../utils/i18n";
import { StoreField, StoreFieldErrors } from "./storeErrors";

interface StoreFieldsProps {
    store: StoreDraft;
    errors: StoreFieldErrors;
    onChange: (field: StoreField, value: string) => void;
}

const StoreFields: React.FC<StoreFieldsProps> = ({ store, errors, onChange }) => {
    const classes = useStyles();
    const isEdit = !!store.id;

    const fieldProps = (field: StoreField) => ({
        className: classes.row,
        fullWidth: true,
        value: store[field] ?? "",
        error: !!errors[field],
        helperText: errors[field],
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(field, event.target.value),
    });

    return (
        <React.Fragment>
            <TextField {...fieldProps("account")} label={i18n.t("GitHub account or organisation (*)")} />
            <TextField {...fieldProps("repository")} label={i18n.t("GitHub repository (*)")} />
            <TextField
                {...fieldProps("token")}
                type="password"
                autoComplete="new-password"
                label={isEdit ? i18n.t("GitHub personal access token") : i18n.t("GitHub personal access token (*)")}
                helperText={errors.token ?? (isEdit ? i18n.t("Leave empty to keep the current token") : undefined)}
            />
        </React.Fragment>
    );
};

const useStyles = makeStyles({
    row: {
        marginBottom: 25,
    },
});

export default StoreFields;
