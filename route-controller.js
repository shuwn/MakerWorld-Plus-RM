(function (global) {
    const DEFAULT_POLL_INTERVAL_MS = 500;

    function createRouteController(options = {}) {
        const setIntervalFn = options.setIntervalFn || global.setInterval.bind(global);
        const clearIntervalFn = options.clearIntervalFn || global.clearInterval.bind(global);
        const onError = typeof options.onError === "function" ? options.onError : () => {};

        let activeRouteType = null;
        let pollIntervalId = null;
        let cleanupCallbacks = [];

        function runCleanup(cleanup) {
            try {
                cleanup();
            } catch (error) {
                onError(error);
            }
        }

        function registerCleanup(cleanup) {
            if (typeof cleanup === "function") cleanupCallbacks.push(cleanup);
            return cleanup;
        }

        function stopActiveRoute() {
            stopPolling();

            while (cleanupCallbacks.length > 0) {
                runCleanup(cleanupCallbacks.pop());
            }

            activeRouteType = null;
        }

        function stopPolling() {
            if (pollIntervalId !== null) {
                clearIntervalFn(pollIntervalId);
                pollIntervalId = null;
            }
        }

        function startPolling(routeType, callback, intervalMs = DEFAULT_POLL_INTERVAL_MS) {
            stopActiveRoute();
            activeRouteType = routeType;
            if (typeof callback === "function") {
                pollIntervalId = setIntervalFn(callback, intervalMs);
            }
            return pollIntervalId;
        }

        function runOnce(routeType, callback) {
            stopActiveRoute();
            activeRouteType = routeType;
            const cleanup = typeof callback === "function" ? callback() : null;
            registerCleanup(cleanup);
            return cleanup;
        }

        function getState() {
            return {
                activeRouteType,
                cleanupCount: cleanupCallbacks.length,
                hasPolling: pollIntervalId !== null
            };
        }

        return {
            getState,
            registerCleanup,
            runOnce,
            startPolling,
            stopActiveRoute,
            stopPolling
        };
    }

    global.MakerWorldPlusRouteController = {
        DEFAULT_POLL_INTERVAL_MS,
        createRouteController
    };
})(globalThis);
