import { Icon } from "@material-ui/core";
import {
    ConfirmationDialog,
    ObjectsTable,
    ObjectsTableDetailField,
    TableAction,
    TableColumn,
    TableSelection,
    TableState,
    useLoading,
    useSnackbar,
} from "@eyeseetea/d2-ui-components";
import React, { useEffect, useState } from "react";
import { useHistory } from "react-router-dom";
import { Store, StoreData } from "../../../../../domain/stores/entities/Store";
import { User } from "../../../../../domain/user/entities/User";
import i18n from "../../../../../utils/i18n";
import PageHeader from "../../../../react/core/components/page-header/PageHeader";
import { getStoreErrorMessage } from "../../../../react/core/components/store-creation/storeErrors";
import { useAppContext } from "../../../../react/core/contexts/AppContext";
import SettingsInputAntenaIcon from "@material-ui/icons/SettingsInputAntenna";

export const StoreListPage: React.FC = () => {
    const history = useHistory();
    const snackbar = useSnackbar();
    const [selection, setSelection] = useState<TableSelection[]>([]);
    const [rows, setRows] = useState<StoreData[]>([]);
    const [toDelete, setToDelete] = useState<string[]>([]);
    const [objectsTableKey, setObjectsTableKey] = useState(Math.random());
    const [user, setUser] = useState<User>();

    const loading = useLoading();
    const { compositionRoot } = useAppContext();
    const getStores = compositionRoot.store.list;
    const deleteStore = compositionRoot.store.delete;
    const setStoreAsDefault = compositionRoot.store.setAsDefault;

    useEffect(() => {
        getStores().then(setRows);
    }, [getStores, objectsTableKey]);

    useEffect(() => {
        compositionRoot.user.current().then(setUser);
    }, [compositionRoot.user]);

    const backHome = () => history.push("/dashboard");

    const handleCreateStore = () => history.push(`/stores/new`);

    const handleEditStore = (id: string) => {
        history.push(`/stores/edit/${id}`);
    };

    const handleSetStoreAsDefault = async (id: string) => {
        const result = await setStoreAsDefault(id);
        result.match({
            error: () => {
                snackbar.error(i18n.t("An error has occurred setting store as default"));
            },
            success: () => setObjectsTableKey(Math.random()),
        });
    };

    const handleTestConnection = async (id: string) => {
        loading.show(true, i18n.t("Testing GitHub connection"));

        const store = await compositionRoot.store.get(id);

        if (store) {
            const validation = await compositionRoot.store.validate(store);
            validation.match({
                error: error => {
                    snackbar.error(getStoreErrorMessage(error));
                },
                success: () => {
                    snackbar.success(i18n.t("Connected successfully"));
                },
            });
        } else {
            snackbar.error(i18n.t("Store not found:" + id));
        }

        loading.reset();
    };

    const updateTable = ({ selection }: TableState<StoreData>) => {
        setSelection(selection);
    };

    const confirmDelete = async () => {
        loading.show(true, "Deleting stores");

        for (const id of toDelete) {
            await deleteStore(id);
        }

        setObjectsTableKey(Math.random());
        setSelection([]);
        setToDelete([]);
        loading.reset();
    };

    const verifyUserCanEdit = (stores: StoreData[]) => {
        if (!user) return false;

        return stores.every(store => Store.restore(store).hasPermissions("write", user));
    };

    const columns: TableColumn<StoreData>[] = [
        { name: "id", text: i18n.t("Id"), sortable: true, hidden: true },
        { name: "account", text: i18n.t("Account"), sortable: true },
        { name: "repository", text: i18n.t("Repository"), sortable: true },
        {
            name: "default",
            text: i18n.t("Default"),
            sortable: true,
            getValue: store => (store.default ? <Icon>done</Icon> : ""),
        },
    ];

    const details: ObjectsTableDetailField<StoreData>[] = [
        { name: "id", text: i18n.t("ID") },
        { name: "account", text: i18n.t("Account") },
        { name: "repository", text: i18n.t("Repository") },
        { name: "default", text: i18n.t("Default") },
    ];

    const actions: TableAction<StoreData>[] = [
        {
            name: "details",
            text: i18n.t("Details"),
            multiple: false,
        },
        {
            name: "edit",
            text: i18n.t("Edit"),
            multiple: false,
            onClick: (ids: string[]) => handleEditStore(ids[0]),
            primary: true,
            icon: <Icon>edit</Icon>,
            isActive: verifyUserCanEdit,
        },
        {
            name: "delete",
            text: i18n.t("Delete"),
            multiple: true,
            onClick: setToDelete,
            icon: <Icon>delete</Icon>,
            isActive: verifyUserCanEdit,
        },
        {
            name: "setAsDefault",
            text: i18n.t("Set as default"),
            multiple: false,
            onClick: (ids: string[]) => handleSetStoreAsDefault(ids[0]),
            icon: <Icon>cloud_download</Icon>,
        },
        {
            name: "testConnection",
            text: i18n.t("Test conection"),
            multiple: false,
            onClick: (ids: string[]) => handleTestConnection(ids[0]),
            icon: <SettingsInputAntenaIcon />,
        },
    ];

    return (
        <React.Fragment>
            <PageHeader title={i18n.t("Stores")} onBackClick={backHome} />

            <ObjectsTable<StoreData>
                rows={rows}
                columns={columns}
                details={details}
                actions={actions}
                onActionButtonClick={handleCreateStore}
                forceSelectionColumn={true}
                selection={selection}
                onChange={updateTable}
            />

            {toDelete.length > 0 && (
                <ConfirmationDialog
                    isOpen={true}
                    onSave={confirmDelete}
                    onCancel={() => setToDelete([])}
                    title={i18n.t("Delete Stores?")}
                    description={
                        toDelete
                            ? i18n.t("Are you sure you want to delete {{total}} stores?", {
                                  total: toDelete.length,
                              })
                            : ""
                    }
                    saveText={i18n.t("Ok")}
                />
            )}
        </React.Fragment>
    );
};

export default StoreListPage;
