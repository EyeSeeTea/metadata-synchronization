import { ConfirmationDialogProps, useLoading, useSnackbar } from "@eyeseetea/d2-ui-components";
import { useCallback, useState } from "react";
import { StoreData, StoreDraft } from "../../../../../domain/stores/entities/Store";
import { StoreError } from "../../../../../domain/stores/entities/StoreError";
import i18n from "../../../../../utils/i18n";
import { useAppContext } from "../../contexts/AppContext";
import { canSaveAnyway, getFieldErrors, getStoreErrorMessage, StoreField, StoreFieldErrors } from "./storeErrors";

const emptyStore: StoreDraft = { id: "", token: "", account: "", repository: "", default: false };

export function useStoreForm(onSaved: (store: StoreData) => void) {
    const { compositionRoot } = useAppContext();
    const snackbar = useSnackbar();
    const loading = useLoading();

    const [draft, setDraft] = useState<StoreDraft>(emptyStore);
    const [fieldErrors, setFieldErrors] = useState<StoreFieldErrors>({});
    const [confirmation, setConfirmation] = useState<ConfirmationDialogProps | null>(null);

    const changeField = useCallback((field: StoreField, value: string) => {
        setDraft(draft => ({ ...draft, [field]: value }));
        setFieldErrors(errors => ({ ...errors, [field]: undefined }));
    }, []);

    // Errors of a field are shown next to it, the rest as a message
    const showError = useCallback(
        (error: StoreError) => {
            const errors = getFieldErrors(error);
            setFieldErrors(errors);
            if (Object.keys(errors).length === 0) snackbar.error(getStoreErrorMessage(error));
        },
        [snackbar]
    );

    const finish = useCallback(
        (store: StoreData) => {
            setDraft(emptyStore);
            setFieldErrors({});
            onSaved(store);
        },
        [onSaved]
    );

    const testConnection = useCallback(async () => {
        loading.show(true, i18n.t("Testing GitHub connection"));

        const validation = await compositionRoot.store.validate(draft);
        validation.match({
            error: showError,
            success: () => {
                setFieldErrors({});
                snackbar.success(i18n.t("Connected successfully"));
            },
        });

        loading.reset();
    }, [compositionRoot, draft, showError, snackbar, loading]);

    const saveAnyway = useCallback(async () => {
        setConfirmation(null);
        const result = await compositionRoot.store.update(draft, false);
        result.match({ error: showError, success: finish });
    }, [compositionRoot, draft, showError, finish]);

    const save = useCallback(async () => {
        loading.show(true, i18n.t("Saving store connection"));

        const result = await compositionRoot.store.update(draft);
        result.match({
            success: finish,
            error: error => {
                if (!canSaveAnyway(error)) return showError(error);

                setConfirmation({
                    title: getStoreErrorMessage(error),
                    description: i18n.t(
                        "There are issues with the connection details you provided.\nDo you want to proceed?"
                    ),
                    onCancel: () => setConfirmation(null),
                    onSave: saveAnyway,
                    cancelText: i18n.t("Cancel"),
                    saveText: i18n.t("Proceed"),
                });
            },
        });

        loading.reset();
    }, [compositionRoot, draft, finish, showError, saveAnyway, loading]);

    return { draft, loadStore: setDraft, fieldErrors, changeField, confirmation, testConnection, save };
}
