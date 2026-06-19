(function () {
    const baseI18n = globalThis.MakerWorldPlusI18n;
    const storage = globalThis.MakerWorldPlusStorage;
    if (!baseI18n) return;

    function getMakerWorldPathname(url) {
        try {
            const parsedUrl = new URL(url);
            const hostname = parsedUrl.hostname.toLowerCase();
            if (hostname === "makerworld.com" || hostname === "www.makerworld.com") return parsedUrl.pathname;
        } catch (error) {
            return null;
        }

        return null;
    }

    function getActiveMakerWorldPathname() {
        return new Promise((resolve) => {
            const tabsApi = globalThis.chrome?.tabs;
            if (!tabsApi?.query) {
                resolve(null);
                return;
            }

            try {
                tabsApi.query({ active: true, currentWindow: true }, (tabs) => {
                    if (globalThis.chrome?.runtime?.lastError) {
                        resolve(null);
                        return;
                    }

                    resolve(getMakerWorldPathname(tabs?.[0]?.url));
                });
            } catch (error) {
                resolve(null);
            }
        });
    }

    function localizePopup(i18n) {
        i18n.setDocumentLanguage(document);

        document.querySelectorAll("[data-i18n]").forEach((element) => {
            element.textContent = i18n.t(element.dataset.i18n);
        });

        document.querySelectorAll("[data-i18n-alt]").forEach((element) => {
            element.setAttribute("alt", i18n.t(element.dataset.i18nAlt));
        });

        document.querySelectorAll("[data-i18n-aria-label]").forEach((element) => {
            element.setAttribute("aria-label", i18n.t(element.dataset.i18nAriaLabel));
        });

        document.querySelectorAll("[data-i18n-title]").forEach((element) => {
            element.setAttribute("title", i18n.t(element.dataset.i18nTitle));
        });

        document.querySelectorAll("[data-makerworld-path]").forEach((element) => {
            element.href = i18n.localizedAbsolute(element.dataset.makerworldPath);
        });
    }

    function initQuickReplySettingsButton(i18n) {
        const settingsButton = document.querySelector("#quickReplySettingsButton");
        if (!settingsButton) return;

        settingsButton.addEventListener("click", () => {
            const optionsLocale = i18n.getCurrentLocale();
            storage?.setOptionsLocale?.(optionsLocale);

            const openOptions = () => {
                if (globalThis.chrome?.runtime?.openOptionsPage) {
                    globalThis.chrome.runtime.openOptionsPage();
                } else {
                    globalThis.open("options.html", "_blank", "noopener");
                }
            };

            const chromeStorage = globalThis.chrome?.storage?.local;
            if (!chromeStorage?.set || !storage?.OPTIONS_LOCALE_KEY) {
                openOptions();
                return;
            }

            try {
                chromeStorage.set({ [storage.OPTIONS_LOCALE_KEY]: optionsLocale }, openOptions);
            } catch {
                openOptions();
            }
        });
    }

    async function initPopup() {
        const activePathname = await getActiveMakerWorldPathname();
        const i18n = baseI18n.createScope ? baseI18n.createScope({ pathname: activePathname }) : baseI18n;
        localizePopup(i18n);
        initQuickReplySettingsButton(i18n);
    }

    initPopup();
})();
