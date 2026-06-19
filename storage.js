(function (global) {
    const SELECTED_CURRENCY_KEY = "selectedCurrency";
    const BLURRED_GIFT_CARDS_KEY = "blurredGiftCards";
    const CUSTOM_QUICK_REPLIES_KEY = "customQuickReplies";
    const OPTIONS_LOCALE_KEY = "optionsLocale";
    const QUICK_REPLY_LANGUAGE_KEY = "quickReplyLanguage";

    function getLocalStorage() {
        return global.localStorage || null;
    }

    function getItem(key) {
        try {
            return getLocalStorage()?.getItem(key) ?? null;
        } catch {
            return null;
        }
    }

    function setItem(key, value) {
        try {
            getLocalStorage()?.setItem(key, value);
        } catch {
            // Ignore storage write failures so page injections can keep running.
        }
    }

    function parseJsonObject(value) {
        if (!value) return {};

        try {
            const parsed = JSON.parse(value);
            return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
        } catch {
            return {};
        }
    }

    function getSelectedCurrency(defaultCurrency = "US") {
        return getItem(SELECTED_CURRENCY_KEY) || defaultCurrency;
    }

    function setSelectedCurrency(currency) {
        if (!currency) return;
        setItem(SELECTED_CURRENCY_KEY, String(currency));
    }

    function normalizeCustomQuickReplies(replies) {
        const replyList = Array.isArray(replies) ? replies : String(replies || "").split(/\r?\n/);
        return replyList
            .map(reply => String(reply || "").trim())
            .filter(Boolean)
            .slice(0, 3);
    }

    function getCustomQuickReplies() {
        return normalizeCustomQuickReplies(parseJsonObject(getItem(CUSTOM_QUICK_REPLIES_KEY)).replies);
    }

    function setCustomQuickReplies(replies) {
        setItem(CUSTOM_QUICK_REPLIES_KEY, JSON.stringify({ replies: normalizeCustomQuickReplies(replies) }));
    }

    function normalizeQuickReplyLanguage(language) {
        return language === "en" ? "en" : "local";
    }

    function getQuickReplyLanguage() {
        return normalizeQuickReplyLanguage(getItem(QUICK_REPLY_LANGUAGE_KEY));
    }

    function setQuickReplyLanguage(language) {
        setItem(QUICK_REPLY_LANGUAGE_KEY, normalizeQuickReplyLanguage(language));
    }

    function getOptionsLocale() {
        return getItem(OPTIONS_LOCALE_KEY);
    }

    function setOptionsLocale(locale) {
        if (!locale) return;
        setItem(OPTIONS_LOCALE_KEY, String(locale));
    }

    function getBlurredGiftCards() {
        return parseJsonObject(getItem(BLURRED_GIFT_CARDS_KEY));
    }

    function setBlurredGiftCards(cards) {
        const normalizedCards = cards && typeof cards === "object" && !Array.isArray(cards) ? cards : {};
        setItem(BLURRED_GIFT_CARDS_KEY, JSON.stringify(normalizedCards));
    }

    function isGiftCardBlurred(cards, cardId) {
        return Boolean(cards?.[cardId]);
    }

    function toggleGiftCardBlur(cards, cardId) {
        const nextCards = cards && typeof cards === "object" && !Array.isArray(cards) ? { ...cards } : {};

        if (nextCards[cardId]) {
            delete nextCards[cardId];
        } else {
            nextCards[cardId] = true;
        }

        return nextCards;
    }

    global.MakerWorldPlusStorage = {
        BLURRED_GIFT_CARDS_KEY,
        CUSTOM_QUICK_REPLIES_KEY,
        OPTIONS_LOCALE_KEY,
        QUICK_REPLY_LANGUAGE_KEY,
        SELECTED_CURRENCY_KEY,
        getBlurredGiftCards,
        getCustomQuickReplies,
        getOptionsLocale,
        getQuickReplyLanguage,
        getSelectedCurrency,
        isGiftCardBlurred,
        normalizeCustomQuickReplies,
        normalizeQuickReplyLanguage,
        parseJsonObject,
        setBlurredGiftCards,
        setCustomQuickReplies,
        setOptionsLocale,
        setQuickReplyLanguage,
        setSelectedCurrency,
        toggleGiftCardBlur
    };
})(globalThis);
