import { Button, Paper } from "@material-ui/core";
import { makeStyles } from "@material-ui/styles";
import { ConfirmationDialog, useSnackbar } from "@eyeseetea/d2-ui-components";
import React, { useCallback, useEffect, useMemo } from "react";
import Linkify from "react-linkify";
import { useHistory, useParams } from "react-router-dom";
import i18n from "../../../../../utils/i18n";
import { useAppContext } from "../../../../react/core/contexts/AppContext";
import PageHeader from "../../../../react/core/components/page-header/PageHeader";
import StoreFields from "../../../../react/core/components/store-creation/StoreFields";
import { useStoreForm } from "../../../../react/core/components/store-creation/useStoreForm";
import helpStoreGithub from "../../../../assets/img/help-store-github.png";

const StoreCreationPage: React.FC = () => {
    const { compositionRoot } = useAppContext();
    const history = useHistory();
    const classes = useStyles();
    const snackbar = useSnackbar();

    const { id, action } = useParams<{ id: string; action: "edit" | "new" }>();

    const close = useCallback(() => {
        history.push("/dashboard");
    }, [history]);

    const { draft, loadStore, fieldErrors, changeField, confirmation, testConnection, save } = useStoreForm(close);

    const isEdit = action === "edit" && !!id;
    const title = !isEdit ? i18n.t(`New store`) : i18n.t(`Edit store`);

    useEffect(() => {
        if (id)
            compositionRoot.store.get(id).then(store => {
                if (store) {
                    loadStore(store);
                } else {
                    snackbar.error(i18n.t("Store not found: " + id));
                }
            });
    }, [compositionRoot, id, snackbar, loadStore]);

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
        <React.Fragment>
            {confirmation && <ConfirmationDialog isOpen={true} maxWidth={"xl"} {...confirmation} />}

            <PageHeader title={title} onBackClick={close} help={helpContainer} helpSize={"lg"} />

            <Paper className={classes.paper}>
                <StoreFields store={draft} errors={fieldErrors} onChange={changeField} />

                <div className={classes.buttonContainer}>
                    <div>
                        <Button variant="contained" className={classes.saveButton} onClick={save}>
                            {i18n.t("Save")}
                        </Button>
                        <Button variant="contained" className={classes.cancelButton} onClick={close}>
                            {i18n.t("Cancel")}
                        </Button>
                    </div>
                    <div className={classes.actionButtonsContainer}>
                        <Button variant="contained" onClick={testConnection} className={classes.actionButton}>
                            {i18n.t("Test Connection")}
                        </Button>
                    </div>
                </div>
            </Paper>
        </React.Fragment>
    );
};

const useStyles = makeStyles({
    paper: {
        paddingTop: 35,
        paddingLeft: 45,
        paddingRight: 45,
    },
    buttonContainer: {
        display: "flex",
        justifyContent: "space-between",
        paddingBottom: 30,
    },
    actionButtonsContainer: {
        marginTop: 10,
    },
    actionButton: {
        margin: 10,
    },
    saveButton: {
        margin: 10,
        backgroundColor: "#2b98f0",
        color: "white",
        height: 36,
        width: 140,
        borderRadius: 0,
        marginRight: 20,
        marginLeft: 0,
    },
    cancelButton: {
        margin: 10,
        backgroundColor: "white",
        borderRadius: 0,
        marginRight: 20,
        marginLeft: 0,
    },
    helpImage: {
        width: "75%",
    },
    center: {
        textAlign: "center",
    },
});

export default StoreCreationPage;
