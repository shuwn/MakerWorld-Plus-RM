(function (global) {
    const SELECTED_CURRENCY_KEY = "selectedCurrency";
    const BLURRED_GIFT_CARDS_KEY = "blurredGiftCards";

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
        SELECTED_CURRENCY_KEY,
        getBlurredGiftCards,
        getSelectedCurrency,
        isGiftCardBlurred,
        parseJsonObject,
        setBlurredGiftCards,
        setSelectedCurrency,
        toggleGiftCardBlur
    };
})(globalThis);
