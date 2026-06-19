(function (global) {
    const PAGE_TYPES = Object.freeze({
        ANALYTICS_MODEL: "analyticsModel",
        MODEL: "model",
        NOTIFICATION_COMMENTS: "notificationComments",
        POINTS: "points",
        REDEEM_HISTORY: "redeemHistory",
        UNSUPPORTED: "unsupported",
        USER_UPLOAD: "userUpload"
    });

    function normalizeRoute(route) {
        const normalized = String(route || "/");
        return normalized.startsWith("/") ? normalized : `/${normalized}`;
    }

    function decodeQueryValue(value) {
        try {
            return decodeURIComponent(String(value || "").replace(/\+/g, " "));
        } catch {
            return String(value || "");
        }
    }

    function getSearchParam(search, key) {
        if (search && typeof search.get === "function") return search.get(key);

        const query = String(search || "").replace(/^\?/, "");
        if (!query) return null;

        for (const part of query.split("&")) {
            const [rawKey, ...rawValue] = part.split("=");
            if (decodeQueryValue(rawKey) === key) return decodeQueryValue(rawValue.join("="));
        }

        return null;
    }

    function isModelRoute(route) {
        return /^\/models\//.test(normalizeRoute(route));
    }

    function isAnalyticsModelRoute(route) {
        return /^\/my\/data-overview\/model\/\d+/.test(normalizeRoute(route));
    }

    function isPointsRoute(route) {
        return /^\/points/.test(normalizeRoute(route));
    }

    function isNotificationCommentsRoute(route) {
        return /^\/my\/notification\/comments\/?$/.test(normalizeRoute(route));
    }

    function isRedeemHistoryRoute(route, search) {
        return isPointsRoute(route) && getSearchParam(search, "type") === "RedeemHistory";
    }

    function isUserUploadRoute(route) {
        return /^\/@[^/]+\/upload(\/\d+)?/.test(normalizeRoute(route));
    }

    function detectRoute(localizedRoute, search = "") {
        const route = normalizeRoute(localizedRoute);

        if (isModelRoute(route)) {
            return { type: PAGE_TYPES.MODEL, usesPolling: true };
        }

        if (isRedeemHistoryRoute(route, search)) {
            return { type: PAGE_TYPES.REDEEM_HISTORY, usesPolling: true };
        }

        if (isAnalyticsModelRoute(route)) {
            return { type: PAGE_TYPES.ANALYTICS_MODEL, usesPolling: false };
        }

        if (isNotificationCommentsRoute(route)) {
            return { type: PAGE_TYPES.NOTIFICATION_COMMENTS, usesPolling: true };
        }

        if (isPointsRoute(route)) {
            return { type: PAGE_TYPES.POINTS, usesPolling: false };
        }

        if (isUserUploadRoute(route)) {
            return { type: PAGE_TYPES.USER_UPLOAD, usesPolling: true };
        }

        return { type: PAGE_TYPES.UNSUPPORTED, usesPolling: false };
    }

    global.MakerWorldPlusRoutes = {
        PAGE_TYPES,
        detectRoute,
        getSearchParam,
        isAnalyticsModelRoute,
        isModelRoute,
        isNotificationCommentsRoute,
        isPointsRoute,
        isRedeemHistoryRoute,
        isUserUploadRoute,
        normalizeRoute
    };
})(globalThis);
