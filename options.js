(function () {
    const baseI18n = globalThis.MakerWorldPlusI18n;
    const storage = globalThis.MakerWorldPlusStorage;
    if (!baseI18n || !storage) return;

    let pageI18n = baseI18n;

    function createOptionsI18n(optionsLocale) {
        return baseI18n.createScope ? baseI18n.createScope({ language: optionsLocale }) : baseI18n;
    }

    function localizeOptions(i18n) {
        i18n.setDocumentLanguage(document);
        document.title = i18n.t("customQuickRepliesSettings");

        document.querySelectorAll("[data-i18n]").forEach((element) => {
            element.textContent = i18n.t(element.dataset.i18n);
        });
    }

    function applyOptionsLocale(optionsLocale) {
        pageI18n = createOptionsI18n(optionsLocale);
        localizeOptions(pageI18n);
    }

    function t(key) {
        return pageI18n.t(key);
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

    function getOptionsLocale(callback) {
        const fallbackLocale = storage.getOptionsLocale?.();
        const chromeStorage = globalThis.chrome?.storage?.local;
        if (!chromeStorage?.get || !storage.OPTIONS_LOCALE_KEY) {
            callback(fallbackLocale);
            return;
        }

        try {
            chromeStorage.get([storage.OPTIONS_LOCALE_KEY], (result) => {
                if (globalThis.chrome?.runtime?.lastError) {
                    callback(fallbackLocale);
                    return;
                }

                callback(result?.[storage.OPTIONS_LOCALE_KEY] || fallbackLocale);
            });
        } catch {
            callback(fallbackLocale);
        }
    }

    function initCustomQuickRepliesForm() {
        const inputs = Array.from(document.querySelectorAll("[data-custom-quick-reply]"));
        const saveButton = document.querySelector("#saveCustomQuickRepliesButton");
        const saveStatus = document.querySelector("#saveStatus");
        if (!inputs.length || !saveButton) return;

        let savedReplies = [];
        let savedButtonTimer = null;

        function setStatus(key, className) {
            if (!saveStatus) return;
            saveStatus.className = className || "";
            saveStatus.textContent = key ? t(key) : "";
        }

        function setButtonSavedFlash() {
            clearTimeout(savedButtonTimer);
            saveButton.classList.add("is-saved");
            saveButton.textContent = t("customQuickRepliesSaved");

            savedButtonTimer = setTimeout(() => {
                saveButton.classList.remove("is-saved");
                saveButton.textContent = t("customQuickRepliesSave");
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
                saveButton.textContent = t("customQuickRepliesSave");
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

    getOptionsLocale((optionsLocale) => {
        applyOptionsLocale(optionsLocale);
        initCustomQuickRepliesForm();
    });

    globalThis.chrome?.storage?.onChanged?.addListener?.((changes, areaName) => {
        if (areaName === "local" && changes?.[storage.OPTIONS_LOCALE_KEY]) {
            applyOptionsLocale(changes[storage.OPTIONS_LOCALE_KEY].newValue);
        }
    });
})();
