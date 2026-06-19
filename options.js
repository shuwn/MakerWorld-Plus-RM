(function () {
    const baseI18n = globalThis.MakerWorldPlusI18n;
    const storage = globalThis.MakerWorldPlusStorage;
    if (!baseI18n || !storage) return;

    function localizeOptions(i18n) {
        i18n.setDocumentLanguage(document);
        document.title = i18n.t("customQuickRepliesSettings");

        document.querySelectorAll("[data-i18n]").forEach((element) => {
            element.textContent = i18n.t(element.dataset.i18n);
        });
    }

    function getCustomQuickReplies(callback) {
        const fallbackReplies = storage.getCustomQuickReplies();
        const chromeStorage = globalThis.chrome?.storage?.local;
        if (!chromeStorage?.get) {
            callback(fallbackReplies);
            return;
        }

        try {
            chromeStorage.get([storage.CUSTOM_QUICK_REPLIES_KEY], (result) => {
                if (globalThis.chrome?.runtime?.lastError) {
                    callback(fallbackReplies);
                    return;
                }

                callback(storage.normalizeCustomQuickReplies(result?.[storage.CUSTOM_QUICK_REPLIES_KEY]));
            });
        } catch {
            callback(fallbackReplies);
        }
    }

    function setCustomQuickReplies(replies) {
        const normalizedReplies = storage.normalizeCustomQuickReplies(replies);
        storage.setCustomQuickReplies(normalizedReplies);

        const chromeStorage = globalThis.chrome?.storage?.local;
        if (!chromeStorage?.set) return;

        try {
            chromeStorage.set({ [storage.CUSTOM_QUICK_REPLIES_KEY]: normalizedReplies });
        } catch {
            // Keep the options page usable if extension storage is unavailable.
        }
    }

    function initCustomQuickRepliesForm(i18n) {
        const inputs = Array.from(document.querySelectorAll("[data-custom-quick-reply]"));
        const saveButton = document.querySelector("#saveCustomQuickRepliesButton");
        const saveStatus = document.querySelector("#saveStatus");
        if (!inputs.length || !saveButton) return;

        let savedReplies = [];
        let savedButtonTimer = null;

        function setStatus(key, className) {
            if (!saveStatus) return;
            saveStatus.className = className || "";
            saveStatus.textContent = key ? i18n.t(key) : "";
        }

        function setButtonSavedFlash() {
            clearTimeout(savedButtonTimer);
            saveButton.classList.add("is-saved");
            saveButton.textContent = i18n.t("customQuickRepliesSaved");

            savedButtonTimer = setTimeout(() => {
                saveButton.classList.remove("is-saved");
                saveButton.textContent = i18n.t("customQuickRepliesSave");
            }, 1200);
        }

        function getInputReplies() {
            return storage.normalizeCustomQuickReplies(inputs.map(input => input.value));
        }

        function setDirtyState() {
            const nextReplies = getInputReplies();
            const isDirty = JSON.stringify(nextReplies) !== JSON.stringify(savedReplies);
            inputs.forEach(input => input.classList.toggle("is-dirty", isDirty));
            saveButton.disabled = !isDirty;
            if (isDirty) {
                clearTimeout(savedButtonTimer);
                saveButton.classList.remove("is-saved");
                saveButton.textContent = i18n.t("customQuickRepliesSave");
                setStatus("customQuickRepliesUnsaved", "is-dirty");
            } else {
                setStatus();
            }
        }

        getCustomQuickReplies((replies) => {
            savedReplies = replies;
            inputs.forEach((input, index) => {
                input.value = replies[index] || "";
            });
            setDirtyState();
        });

        inputs.forEach(input => input.addEventListener("input", setDirtyState));

        saveButton.addEventListener("click", () => {
            const replies = inputs.map(input => input.value);
            const normalizedReplies = storage.normalizeCustomQuickReplies(replies);
            inputs.forEach((input, index) => {
                input.value = normalizedReplies[index] || "";
            });
            setCustomQuickReplies(normalizedReplies);
            savedReplies = normalizedReplies;
            setDirtyState();
            setButtonSavedFlash();
        });
    }

    const optionsLocale = storage.getOptionsLocale?.();
    const i18n = baseI18n.createScope ? baseI18n.createScope({ language: optionsLocale }) : baseI18n;
    localizeOptions(i18n);
    initCustomQuickRepliesForm(i18n);
})();
