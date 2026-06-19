const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const i18nPath = path.join(root, "i18n.js");
const calculationsPath = path.join(root, "calculations.js");
const routesPath = path.join(root, "routes.js");
const storagePath = path.join(root, "storage.js");
const routeControllerPath = path.join(root, "route-controller.js");

const supportedLocales = ["en", "zh-CN", "zh-TW", "de", "fr", "it", "es", "ja", "ko", "sv", "pt", "ru"];
const chromeLocaleDirs = ["en", "zh_CN", "zh_TW", "de", "fr", "it", "es", "ja", "ko", "sv", "pt_PT", "pt_BR", "ru"];

function readText(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function readJson(relativePath) {
    return JSON.parse(readText(relativePath));
}

function loadI18n(pathname = "/en/models/1", language = "en") {
    const context = {
        document: null,
        globalThis: null,
        location: { pathname },
        navigator: { language, languages: [language] }
    };
    context.globalThis = context;
    vm.runInNewContext(fs.readFileSync(i18nPath, "utf8"), context, { filename: "i18n.js" });
    return context.MakerWorldPlusI18n;
}

function loadCalculations() {
    const context = {
        globalThis: null
    };
    context.globalThis = context;
    vm.runInNewContext(fs.readFileSync(calculationsPath, "utf8"), context, { filename: "calculations.js" });
    return context.MakerWorldPlusCalculations;
}

function loadRoutes() {
    const context = {
        globalThis: null
    };
    context.globalThis = context;
    vm.runInNewContext(fs.readFileSync(routesPath, "utf8"), context, { filename: "routes.js" });
    return context.MakerWorldPlusRoutes;
}

function createMemoryStorage(initialValues = {}) {
    const values = new Map(Object.entries(initialValues));

    return {
        getItem: (key) => values.has(key) ? values.get(key) : null,
        removeItem: (key) => values.delete(key),
        setItem: (key, value) => values.set(key, String(value))
    };
}

function loadStorage(initialValues = {}) {
    const context = {
        globalThis: null,
        localStorage: createMemoryStorage(initialValues)
    };
    context.globalThis = context;
    vm.runInNewContext(fs.readFileSync(storagePath, "utf8"), context, { filename: "storage.js" });
    return context.MakerWorldPlusStorage;
}

function loadRouteController() {
    const context = {
        globalThis: null
    };
    context.globalThis = context;
    vm.runInNewContext(fs.readFileSync(routeControllerPath, "utf8"), context, { filename: "route-controller.js" });
    return context.MakerWorldPlusRouteController;
}

function toPlainObject(value) {
    return JSON.parse(JSON.stringify(value));
}

function assertJsSyntax(relativePath) {
    execFileSync(process.execPath, ["--check", path.join(root, relativePath)], { stdio: "pipe" });
}

function collectUsedI18nKeys() {
    const source = ["content.js", "options.html", "options.js", "popup.html", "popup.js"].map(readText).join("\n");
    const keys = new Set();

    for (const match of source.matchAll(/\bt\(\s*['"]([A-Za-z0-9_]+)['"]/g)) keys.add(match[1]);
    for (const match of source.matchAll(/\bi18n\.list\(\s*['"]([A-Za-z0-9_]+)['"]/g)) keys.add(match[1]);
    for (const match of source.matchAll(/data-i18n(?:-alt|-aria-label|-title)?="([^"]+)"/g)) keys.add(match[1]);

    return [...keys].sort();
}

function testManifest() {
    const manifest = readJson("manifest.json");
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.default_locale, "en");
    assert.equal(manifest.name, "__MSG_extensionName__");
    assert.equal(manifest.description, "__MSG_extensionDescription__");
    assert.equal(manifest.version, "1.7");
    assert.equal(manifest.options_page, "options.html");
    assert.deepEqual(manifest.permissions, ["storage"]);

    const contentScript = manifest.content_scripts[0];
    assert.deepEqual(contentScript.matches, ["*://makerworld.com/*", "*://www.makerworld.com/*"]);
    assert.deepEqual(contentScript.js, ["i18n.js", "calculations.js", "routes.js", "storage.js", "route-controller.js", "content.js"]);
}

function testChromeLocales() {
    for (const localeDir of chromeLocaleDirs) {
        const messages = readJson(path.join("_locales", localeDir, "messages.json"));
        assert.ok(messages.extensionName?.message, `${localeDir} extensionName is missing`);
        assert.ok(messages.extensionDescription?.message, `${localeDir} extensionDescription is missing`);
    }
}

function testI18nKeyCoverage() {
    const keys = collectUsedI18nKeys();
    assert.equal(keys.length, 47);
    const localizedSettingsTitles = {
        "zh-CN": "快速回复设置",
        "zh-TW": "快速回覆設定",
        de: "Schnellantwort-Einstellungen",
        fr: "Paramètres des réponses rapides",
        it: "Impostazioni risposte rapide",
        es: "Configuración de respuestas rápidas",
        ja: "クイック返信設定",
        ko: "빠른 답장 설정",
        sv: "Inställningar för snabbsvar",
        pt: "Configurações de respostas rápidas",
        ru: "Настройки быстрых ответов"
    };

    for (const locale of supportedLocales) {
        const i18n = loadI18n(`/${locale}/models/1`, locale);
        for (const key of keys) {
            assert.notEqual(i18n.t(key), key, `${locale}:${key} is missing`);
        }

        assert.match(i18n.t("popupIntro"), /Hollandje/, `${locale} popupIntro should credit Hollandje`);
        assert.match(i18n.t("popupIntro"), /Shuwn Hsu/, `${locale} popupIntro should credit Shuwn Hsu`);
        if (locale !== "en") {
            assert.notEqual(i18n.t("popupMaintainerRole"), "Maintainer", `${locale} maintainer role should be localized`);
            assert.notEqual(i18n.t("popupOriginalRole"), "Original author", `${locale} original role should be localized`);
        }
        if (localizedSettingsTitles[locale]) {
            assert.equal(i18n.t("customQuickRepliesSettings"), localizedSettingsTitles[locale], `${locale} quick reply settings should be localized`);
        }

        assert.ok(i18n.list("quickReplies").length >= 5, `${locale} quickReplies needs at least five entries`);
    }
}

function testPrimaryOwnership() {
    const popup = readText("popup.html");
    const content = readText("content.js");
    const i18n = loadI18n("/zh-TW/models/1", "zh-TW");

    const primaryIndex = popup.indexOf("@Shuwn_Hsu");
    const originalIndex = popup.indexOf("@Hollandje");
    const boostTextIndex = popup.indexOf('data-i18n="popupBoost"');
    const profileGridIndex = popup.indexOf('class="profile-grid"');

    assert.ok(primaryIndex >= 0, "popup should link to Shuwn Hsu");
    assert.ok(originalIndex >= 0, "popup should retain original author attribution");
    assert.ok(primaryIndex < originalIndex, "Shuwn Hsu should appear before original author attribution");
    assert.ok(boostTextIndex >= 0, "popup should include the shared boost message");
    assert.ok(boostTextIndex < profileGridIndex, "shared boost message should appear above the author profiles");
    assert.match(popup, /class="profile-grid"/);
    assert.match(popup, /class="boostText" data-i18n="popupBoost"/);
    assert.match(popup, /class="profile-card primary-profile"[\s\S]+class="profile-card original-profile"/);
    assert.match(popup, /class="profile-card primary-profile"[\s\S]+class="profile-boost"[\s\S]+data-makerworld-path="\/@Shuwn_Hsu\/upload"/);
    assert.match(popup, /class="profile-card original-profile"[\s\S]+class="profile-boost"[\s\S]+data-makerworld-path="\/@Hollandje\/upload"/);
    assert.match(popup, /data-i18n="popupMaintainerRole"/);
    assert.match(popup, /data-i18n="popupOriginalRole"/);
    assert.match(popup, /<script src="storage\.js"><\/script>/);
    assert.match(popup, /id="quickReplySettingsButton"/);
    assert.match(popup, /data-i18n-aria-label="customQuickRepliesSettings"/);
    assert.doesNotMatch(popup, /id="customQuickRepliesInput"/);
    assert.doesNotMatch(popup, /<a class="profile-card primary-profile"/);
    assert.doesNotMatch(popup, /class="profile-links"/);
    assert.doesNotMatch(popup, /data-i18n="popupBoostNote"/);
    assert.doesNotMatch(popup, /data-i18n="popupOriginalMakerWorld"/);
    assert.doesNotMatch(popup, /data-i18n="popupOriginalSocial"/);
    assert.doesNotMatch(popup, /data-i18n="popupOriginalCredit"/);
    assert.doesNotMatch(popup, /class="footer-icons"/);
    assert.match(popup, /white-space: pre-line;/);
    assert.match(content, /const primaryCreatorHandle = "@Shuwn_Hsu";/);
    assert.doesNotMatch(content, /endsWith\("@Hollandje"\)/);
    assert.equal(
        i18n.t("popupIntro"),
        "感謝使用 MakerWorld Plus！\n\n原作者為 Hollandje 開發設計，重建版本則由 Shuwn Hsu 維護，用來強化 MakerWorld Plus 多國語系 瀏覽體驗。"
    );
    assert.equal(
        i18n.t("popupPrivacy"),
        "此擴充功能與 Bambu Lab 無關，屬於個人專案。\n它會在你的電腦本機執行，不會發送外部請求，以維護隱私。"
    );
    assert.equal(i18n.t("popupBoost"), "想支持我們嗎？你可以免費 Boost 我們在 MakerWorld 上的任一個作品！");
    assert.equal(i18n.t("popupVersion"), "MakerWorld Plus 版本：1.7");
    assert.equal(i18n.t("popupMaintainerRole"), "維護者");
    assert.equal(i18n.t("popupOriginalRole"), "原作者");
    assert.match(i18n.t("creatorRecognition"), /Shuwn Hsu/);
}

function testLocaleRoutes() {
    const i18n = loadI18n("/pt/models/1", "pt-BR");
    const traditionalChineseI18n = loadI18n("/models/1", "zh-TW");
    const tests = [
        ["/en/models/123", "/models/123", "en", "/en/models/999"],
        ["/zh/models/123", "/models/123", "zh-CN", "/zh/models/999"],
        ["/zh-CN/models/123", "/models/123", "zh-CN", "/zh-CN/models/999"],
        ["/zh-TW/models/123", "/models/123", "zh-TW", "/zh-TW/models/999"],
        ["/zh-tw/models/123", "/models/123", "zh-TW", "/zh-tw/models/999"],
        ["/de/models/123", "/models/123", "de", "/de/models/999"],
        ["/fr/models/123", "/models/123", "fr", "/fr/models/999"],
        ["/it/models/123", "/models/123", "it", "/it/models/999"],
        ["/es/models/123", "/models/123", "es", "/es/models/999"],
        ["/ja/models/123", "/models/123", "ja", "/ja/models/999"],
        ["/ko/models/123", "/models/123", "ko", "/ko/models/999"],
        ["/sv/models/123", "/models/123", "sv", "/sv/models/999"],
        ["/pt/models/123", "/models/123", "pt", "/pt/models/999"],
        ["/ru/models/123", "/models/123", "ru", "/ru/models/999"],
        ["/jp/models/123", "/models/123", "ja", "/jp/models/999"],
        ["/kr/models/123", "/models/123", "ko", "/kr/models/999"],
        ["/my/data-overview/model/123", "/my/data-overview/model/123", "pt", "/pt/models/999"],
        ["/en/@designer-name/upload", "/@designer-name/upload", "en", "/en/models/999"]
    ];

    for (const [pathname, route, locale, localizedPath] of tests) {
        assert.equal(i18n.getPathAfterLocale(pathname), route, `${pathname} route`);
        assert.equal(i18n.getCurrentLocale(pathname), locale, `${pathname} locale`);
        assert.equal(i18n.localizedPath("/models/999", pathname), localizedPath, `${pathname} localizedPath`);
    }

    assert.equal(traditionalChineseI18n.localizedPath("/@Shuwn_Hsu/upload", "/models/1"), "/zh-tw/@Shuwn_Hsu/upload");
}

function testPopupLocaleScopes() {
    const i18n = loadI18n("/popup.html", "en-US");
    const traditionalChineseScope = i18n.createScope({ pathname: "/zh-tw/models/1" });
    const japaneseScope = i18n.createScope({ pathname: "/ja/models/1" });
    const germanScope = i18n.createScope({ language: "de-DE" });
    const doc = { documentElement: {} };

    assert.equal(traditionalChineseScope.getCurrentLocale(), "zh-TW");
    assert.equal(traditionalChineseScope.t("popupMaintainerRole"), "維護者");
    assert.equal(traditionalChineseScope.localizedAbsolute("/@Shuwn_Hsu/upload"), "https://makerworld.com/zh-tw/@Shuwn_Hsu/upload");

    assert.equal(japaneseScope.getCurrentLocale(), "ja");
    assert.equal(japaneseScope.t("popupOriginalRole"), "原作者");
    assert.equal(japaneseScope.localizedPath("/@Hollandje/upload"), "/ja/@Hollandje/upload");
    japaneseScope.setDocumentLanguage(doc);
    assert.equal(doc.documentElement.lang, "ja");

    assert.equal(germanScope.getCurrentLocale(), "de");
    assert.equal(germanScope.t("popupMaintainerRole"), "Betreuer");
    assert.equal(germanScope.localizedPath("/@Shuwn_Hsu/upload"), "/de/@Shuwn_Hsu/upload");
}

function testPopupActiveTabLocalization() {
    const popup = readText("popup.js");

    assert.match(popup, /getActiveMakerWorldPathname/);
    assert.match(popup, /globalThis\.chrome\?\.tabs/);
    assert.match(popup, /tabsApi\.query\(\{ active: true, currentWindow: true \}/);
    assert.match(popup, /baseI18n\.createScope\(\{ pathname: activePathname \}\)/);
    assert.match(popup, /i18n\.localizedAbsolute\(element\.dataset\.makerworldPath\)/);
    assert.match(popup, /openOptionsPage/);
    assert.match(popup, /initQuickReplySettingsButton/);
    assert.match(popup, /const optionsLocale = i18n\.getCurrentLocale\(\)/);
    assert.match(popup, /storage\?\.setOptionsLocale\?\.\(optionsLocale\)/);
    assert.match(popup, /chromeStorage\.set\(\{ \[storage\.OPTIONS_LOCALE_KEY\]: optionsLocale \}, openOptions\)/);
}

function testOptionsPage() {
    const optionsHtml = readText("options.html");
    const optionsJs = readText("options.js");

    assert.match(optionsHtml, /data-custom-quick-reply="0"/);
    assert.match(optionsHtml, /data-custom-quick-reply="1"/);
    assert.match(optionsHtml, /data-custom-quick-reply="2"/);
    assert.match(optionsHtml, /id="saveCustomQuickRepliesButton"/);
    assert.match(optionsHtml, /<script src="storage\.js"><\/script>/);
    assert.match(optionsJs, /chrome\?\.storage\?\.local/);
    assert.match(optionsJs, /storage\.normalizeCustomQuickReplies/);
    assert.match(optionsJs, /storage\.CUSTOM_QUICK_REPLIES_KEY/);
    assert.match(optionsJs, /customQuickRepliesUnsaved/);
    assert.match(optionsJs, /document\.title = i18n\.t\("customQuickRepliesSettings"\)/);
    assert.match(optionsJs, /function getOptionsLocale\(callback\)/);
    assert.match(optionsJs, /storage\.getOptionsLocale\?\.\(\)/);
    assert.match(optionsJs, /baseI18n\.createScope \? baseI18n\.createScope\(\{ language: optionsLocale \}\) : baseI18n/);
    assert.match(optionsJs, /chromeStorage\.get\(\[storage\.OPTIONS_LOCALE_KEY\]/);
    assert.match(optionsJs, /chrome\?\.storage\?\.onChanged\?\.addListener/);
    assert.match(optionsJs, /applyOptionsLocale\(changes\[storage\.OPTIONS_LOCALE_KEY\]\.newValue\)/);
    assert.match(optionsJs, /setStatus\(\);/);
    assert.match(optionsJs, /saveButton\.disabled = !isDirty/);
    assert.match(optionsJs, /setButtonSavedFlash/);
    assert.match(optionsHtml, /button:disabled/);
    assert.match(optionsHtml, /is-dirty/);
    assert.match(optionsHtml, /is-saved/);
}

function testReviewGuardrails() {
    const content = readText("content.js");
    const popup = readText("popup.html");
    const routes = loadRoutes();

    assert.equal(routes.isUserUploadRoute("/@designer-name/upload"), true);
    assert.match(content, /const parentContainer = document\.querySelector\("\.mw-css-1b8wkj"\);\s*if \(!parentContainer\) return;/);
    assert.doesNotMatch(content, /computedStyleText\.textColor/);
    assert.doesNotMatch(content, /else if \(onlyNoMore\) \{/);
    assert.match(popup, /target="_blank" rel="noopener noreferrer"/);
}

function testRepeatedColonNormalization() {
    const i18n = loadI18n("/ja/models/1", "ja");
    const tests = [
        ["語言:: 日本語", "語言: 日本語"],
        ["語言：：日本語", "語言：日本語"],
        ["言語:：日本語", "言語:日本語"],
        ["通貨:: $ USD", "通貨: $ USD"]
    ];

    for (const [input, expected] of tests) {
        assert.equal(i18n.normalizeRepeatedColons(input), expected);
    }
}

function testCalculations() {
    const calculations = loadCalculations();

    assert.equal(calculations.parseAbbreviatedNumber("1.2k"), 1200);
    assert.equal(calculations.parseAbbreviatedNumber("2m"), 2000000);
    assert.equal(calculations.parseAbbreviatedNumber("3b"), 3000000000);
    assert.equal(calculations.parseAbbreviatedNumber("1,234"), 1234);
    assert.equal(calculations.parseAbbreviatedNumber("not a number"), 0);

    assert.deepEqual(toPlainObject(calculations.calculateTotalDownloads("100", "5")), {
        downloads: 100,
        makes: 5,
        isApproximate: false,
        totalDownloads: 110
    });
    assert.deepEqual(toPlainObject(calculations.calculateTotalDownloads("1.2k", "3")), {
        downloads: 1200,
        makes: 3,
        isApproximate: true,
        totalDownloads: 1206
    });

    assert.equal(calculations.calculateDownloadPoints(0), 0);
    assert.equal(calculations.calculateDownloadPoints(50), 75);
    assert.equal(calculations.calculateDownloadPoints(51), 75.48);
    assert.equal(calculations.calculateTotalPoints(50, 2, false), 99);
    assert.equal(calculations.calculateTotalPoints(50, 2, true), 123.75);

    assert.deepEqual(toPlainObject(calculations.getNextRewardProgress(9, false)), {
        adjustedPointsPerDownload: 15,
        downloadsNeeded: 1,
        progressPercentage: 90
    });
    assert.deepEqual(toPlainObject(calculations.getNextRewardProgress(10, true)), {
        adjustedPointsPerDownload: 18.75,
        downloadsNeeded: 10,
        progressPercentage: 0
    });

    assert.equal(calculations.calculatePointValue(490, "US"), "40.00");
    assert.equal(calculations.calculateGiftCardQuantity(980, "US"), "2.00");
    assert.deepEqual(toPlainObject(calculations.calculateGiftCardProgress(245, 490)), {
        pointsLeft: 245,
        progressPercentage: 50
    });
    assert.deepEqual(toPlainObject(calculations.calculateGiftCardProgress(490, 490)), {
        pointsLeft: 0,
        progressPercentage: 0
    });
    assert.deepEqual(toPlainObject(calculations.calculateGiftCardProgress(500, 490)), {
        pointsLeft: 480,
        progressPercentage: 10 / 490 * 100
    });
    assert.equal(calculations.calculateGiftCardProgress(500, 0), null);
}

function testRouteDetection() {
    const i18n = loadI18n("/en/models/1", "en");
    const routes = loadRoutes();

    const tests = [
        ["/en/models/123", "", "model", true],
        ["/zh-TW/models/123", "", "model", true],
        ["/zh-tw/models/123", "", "model", true],
        ["/ja/points", "?type=RedeemHistory", "redeemHistory", true],
        ["/ko/points", "type=RedeemHistory", "redeemHistory", true],
        ["/pt/points", "", "points", false],
        ["/de/my/data-overview/model/123", "", "analyticsModel", false],
        ["/zh-tw/my/notification/comments", "", "notificationComments", true],
        ["/sv/@designer.name/upload", "", "userUpload", true],
        ["/ru/@designer.name/upload/2", "", "userUpload", true],
        ["/fr/search", "", "unsupported", false]
    ];

    for (const [pathname, search, type, usesPolling] of tests) {
        const route = i18n.getPathAfterLocale(pathname);
        assert.deepEqual(toPlainObject(routes.detectRoute(route, search)), { type, usesPolling }, `${pathname}${search}`);
    }

    assert.equal(routes.getSearchParam("?type=RedeemHistory&tab=a%20b", "tab"), "a b");
}

function testStorageHelpers() {
    let storage = loadStorage();
    assert.equal(storage.getSelectedCurrency(), "US");
    storage.setSelectedCurrency("JP");
    assert.equal(storage.getSelectedCurrency(), "JP");
    assert.equal(storage.CUSTOM_QUICK_REPLIES_KEY, "customQuickReplies");
    assert.equal(storage.OPTIONS_LOCALE_KEY, "optionsLocale");
    assert.equal(storage.QUICK_REPLY_LANGUAGE_KEY, "quickReplyLanguage");
    assert.deepEqual(toPlainObject(storage.normalizeCustomQuickReplies([" Thanks! ", "", "Nice!"])), ["Thanks!", "Nice!"]);
    assert.deepEqual(toPlainObject(storage.normalizeCustomQuickReplies("A\n\nB\nC\nD")), ["A", "B", "C"]);
    storage.setCustomQuickReplies(["Thanks!", "Nice!"]);
    assert.deepEqual(toPlainObject(storage.getCustomQuickReplies()), ["Thanks!", "Nice!"]);
    assert.equal(storage.normalizeQuickReplyLanguage("en"), "en");
    assert.equal(storage.normalizeQuickReplyLanguage("zh-TW"), "local");
    storage.setQuickReplyLanguage("en");
    assert.equal(storage.getQuickReplyLanguage(), "en");
    storage.setOptionsLocale("ja");
    assert.equal(storage.getOptionsLocale(), "ja");

    storage = loadStorage({
        blurredGiftCards: "not json",
        selectedCurrency: "EU"
    });
    assert.deepEqual(toPlainObject(storage.getBlurredGiftCards()), {});
    assert.equal(storage.getSelectedCurrency(), "EU");

    storage = loadStorage({
        blurredGiftCards: JSON.stringify({ "2026-06-17-0": true })
    });
    const blurredCards = storage.getBlurredGiftCards();
    assert.equal(storage.isGiftCardBlurred(blurredCards, "2026-06-17-0"), true);

    const unblurredCards = storage.toggleGiftCardBlur(blurredCards, "2026-06-17-0");
    assert.deepEqual(toPlainObject(unblurredCards), {});

    const nextBlurredCards = storage.toggleGiftCardBlur(unblurredCards, "2026-06-17-1");
    assert.deepEqual(toPlainObject(nextBlurredCards), { "2026-06-17-1": true });
    storage.setBlurredGiftCards(nextBlurredCards);
    assert.deepEqual(toPlainObject(storage.getBlurredGiftCards()), { "2026-06-17-1": true });
}

function testRouteController() {
    const routeControllerModule = loadRouteController();
    const events = [];
    let nextTimerId = 1;

    const controller = routeControllerModule.createRouteController({
        clearIntervalFn: (timerId) => events.push(["clear", timerId]),
        setIntervalFn: (callback, intervalMs) => {
            events.push(["set", intervalMs]);
            return `timer-${nextTimerId++}`;
        }
    });

    assert.equal(controller.startPolling("model", () => {}, 500), "timer-1");
    assert.deepEqual(toPlainObject(controller.getState()), {
        activeRouteType: "model",
        cleanupCount: 0,
        hasPolling: true
    });

    controller.registerCleanup(() => events.push(["cleanup", "model"]));
    controller.stopPolling();
    assert.deepEqual(events, [
        ["set", 500],
        ["clear", "timer-1"]
    ]);
    assert.deepEqual(toPlainObject(controller.getState()), {
        activeRouteType: "model",
        cleanupCount: 1,
        hasPolling: false
    });

    controller.runOnce("points", () => () => events.push(["cleanup", "points"]));
    assert.deepEqual(events, [
        ["set", 500],
        ["clear", "timer-1"],
        ["cleanup", "model"]
    ]);
    assert.deepEqual(toPlainObject(controller.getState()), {
        activeRouteType: "points",
        cleanupCount: 1,
        hasPolling: false
    });

    controller.stopActiveRoute();
    assert.deepEqual(events, [
        ["set", 500],
        ["clear", "timer-1"],
        ["cleanup", "model"],
        ["cleanup", "points"]
    ]);
    assert.deepEqual(toPlainObject(controller.getState()), {
        activeRouteType: null,
        cleanupCount: 0,
        hasPolling: false
    });

    const cleanupErrors = [];
    const errorController = routeControllerModule.createRouteController({
        clearIntervalFn: () => {},
        onError: (error) => cleanupErrors.push(error.message),
        setIntervalFn: () => "timer"
    });
    errorController.registerCleanup(() => {
        throw new Error("cleanup failed");
    });
    errorController.stopActiveRoute();
    assert.deepEqual(cleanupErrors, ["cleanup failed"]);
}

function testJsSyntax() {
    ["i18n.js", "calculations.js", "routes.js", "storage.js", "route-controller.js", "content.js", "options.js", "popup.js"].forEach(assertJsSyntax);
}

function testObserverGuards() {
    const content = readText("content.js");
    assert.match(content, /let advancedCommentFiltersObserver = null;/);
    assert.match(content, /let quickRepliesObserver = null;/);
    assert.match(content, /function disconnectModelObservers\(\)/);
    assert.match(content, /function startPreferenceColonFix\(\)/);
    assert.match(content, /const routeController = routeLifecycle\.createRouteController\(\);/);
    assert.match(content, /routeController\.startPolling/);
    assert.match(content, /routeController\.stopPolling\(\)/);
    assert.match(content, /routeController\.registerCleanup\(disconnectModelObservers\)/);
    assert.match(content, /return \(\) => observer\.disconnect\(\);/);
    assert.match(content, /function collectQuickReplyContainers\(root\)/);
    assert.match(content, /function scanQuickReplyContainers\(root\)/);
    assert.match(content, /function injectQuickReplyStyles\(\)/);
    assert.match(content, /function isQuickReplyField\(field\)/);
    assert.match(content, /function findQuickReplyField\(container\)/);
    assert.match(content, /function startQuickReplyContentSync\(\)/);
    assert.match(content, /function createQuickReplyButton\(reply, quickRepliesDiv\)/);
    assert.match(content, /function renderCustomQuickReplies\(quickRepliesDiv\)/);
    assert.match(content, /function setCustomQuickReplies\(replies\)/);
    assert.match(content, /function setQuickReplyLanguage\(language\)/);
    assert.match(content, /function saveQuickReplyLanguage\(language\)/);
    assert.match(content, /function getBuiltInQuickReplies\(\)/);
    assert.match(content, /function createLanguageToggleButton\(\)/);
    assert.match(content, /const quickReplyFieldSelector = '\[contenteditable="true"\], textarea, input\[type="text"\]';/);
    assert.match(content, /maxLength >= 500/);
    assert.match(content, /makerworld-plus-quick-replies-style/);
    assert.match(content, /text-overflow: ellipsis;/);
    assert.match(content, /white-space: nowrap;/);
    assert.match(content, /replyButton\.title = reply;/);
    assert.match(content, /quick-replies-custom-row/);
    assert.match(content, /max-width: calc\(\(100% - 12px\) \/ 3\);/);
    assert.match(content, /nth-last-child\(2\)/);
    assert.match(content, /max-width: calc\(\(100% - 6px\) \/ 2\);/);
    assert.match(content, /getRandomReplies\(getBuiltInQuickReplies\(\), 5\)/);
    assert.match(content, /CUSTOM_QUICK_REPLIES_KEY/);
    assert.match(content, /QUICK_REPLY_LANGUAGE_KEY/);
    assert.match(content, /language-toggle/);
    assert.match(content, /stroke="currentColor"/);
    assert.match(content, /M13\.4 16\.6h4\.2/);
    assert.match(content, /quickRepliesDiv\.appendChild\(createLanguageToggleButton\(\)\)/);
    assert.match(content, /i18n\.list\("quickReplies", "\/", "en"\)/);
    assert.match(content, /flex-wrap: wrap;/);
    assert.match(content, /scanQuickReplyContainers\(document\.body\);/);
    assert.match(content, /scanQuickReplyContainers\(node\);/);
    assert.match(content, /normalizeRepeatedColons/);
    assert.match(content, /if \(!advancedCommentFiltersObserver\)/);
    assert.match(content, /if \(quickRepliesObserver\) return;/);
    assert.doesNotMatch(content, /let pollInterval =/);
    assert.doesNotMatch(content, /clearInterval\(pollInterval\)/);
    assert.doesNotMatch(content, /replyButton\.style\.padding/);
    assert.doesNotMatch(content, /sort\(\(\) =>/);
    assert.equal((content.match(/\binjectQuickReplies\(\);/g) || []).length, 1);
    assert.match(content, /route\.type === PAGE_TYPES\.NOTIFICATION_COMMENTS/);
    assert.match(content, /routeController\.startPolling\(route\.type, injectQuickReplies, 500\)/);
}

testManifest();
testChromeLocales();
testI18nKeyCoverage();
testPrimaryOwnership();
testLocaleRoutes();
testPopupLocaleScopes();
testPopupActiveTabLocalization();
testOptionsPage();
testReviewGuardrails();
testRepeatedColonNormalization();
testCalculations();
testRouteDetection();
testStorageHelpers();
testRouteController();
testObserverGuards();
testJsSyntax();

console.log("All extension tests passed.");
