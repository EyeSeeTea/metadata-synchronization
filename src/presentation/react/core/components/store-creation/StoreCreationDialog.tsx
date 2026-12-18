import { Button, ButtonProps, DialogContent, Icon, IconButton, Tooltip } from "@material-ui/core";
import { makeStyles } from "@material-ui/styles";
import { ConfirmationDialog, DialogButton } from "@eyeseetea/d2-ui-components";
import React, { useMemo } from "react";
import { StoreData } from "../../../../../domain/stores/entities/Store";
import i18n from "../../../../../utils/i18n";
import Linkify from "react-linkify";
import helpStoreGithub from "../../../../assets/img/help-store-github.png";
import StoreFields from "./StoreFields";
import { useStoreForm } from "./useStoreForm";

interface StoreCreationDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onSaved: (store: StoreData) => void;
}

const StoreCreationDialog: React.FC<StoreCreationDialogProps> = ({ isOpen, onClose, onSaved }) => {
    const { draft, fieldErrors, changeField, confirmation, testConnection, save } = useStoreForm(onSaved);

    return (
        <React.Fragment>
            <ConfirmationDialog
                isOpen={isOpen}
                title={<DialogTitle />}
                onSave={save}
                onCancel={onClose}
                saveText={i18n.t("Save")}
                maxWidth={"lg"}
                fullWidth={true}
            >
                <DialogContent>
                    <StoreFields store={draft} errors={fieldErrors} onChange={changeField} />

                    <Button variant="contained" onClick={testConnection}>
                        {i18n.t("Test Connection")}
                    </Button>
                </DialogContent>
            </ConfirmationDialog>

            {confirmation && <ConfirmationDialog isOpen={true} maxWidth={"xl"} {...confirmation} />}
        </React.Fragment>
    );
};

const useStyles = makeStyles({
    helpImage: {
        width: "75%",
    },
    center: {
        textAlign: "center",
    },
});

export default StoreCreationDialog;

const HelpButton: React.FC<ButtonProps> = ({ onClick }) => (
    <Tooltip title={i18n.t("Help")}>
        <IconButton onClick={onClick}>
            <Icon color="primary">help</Icon>
        </IconButton>
    </Tooltip>
);

const DialogTitle: React.FC = () => {
    const classes = useStyles();

    const helpContainer = useMemo(
        () => (
            <Linkify>
                <p>{i18n.t("To connect with a module store you need to:")}</p>
                <p>
                    {i18n.t("- Create a repository at https://github.com/new", {
                        nsSeparator: false,
                    })}
                </p>
                <p>
                    {i18n.t("- Create a personal access token at https://github.com/settings/tokens/new", {
                        nsSeparator: false,
                    })}
                </p>
                <p>
                    {i18n.t(
                        "The personal access token requires either 'public_repo' or 'repo' scopes depending if the repository is public or private"
                    )}
                </p>
                <div className={classes.center}>
                    <img
                        className={classes.helpImage}
                        src={helpStoreGithub}
                        alt={i18n.t("Create a personal access token on GitHub")}
                    />
                </div>
            </Linkify>
        ),
        [classes]
    );

    return (
        <div>
            {i18n.t("New store")}
            <DialogButton
                buttonComponent={HelpButton}
                title={i18n.t("Help")}
                maxWidth={"lg"}
                fullWidth={true}
                contents={helpContainer}
            />
        </div>
    );
};
