# Reverse Engineering Notes

Source analyzed: `../1.5.7_0`

Source extension version: `1.5.7`

Reconstructed manifest version: `1.7`

Reconstructed loadable build: `./`

## File Inventory

Confirmed from the unpacked source:

- `manifest.json`: MV3 manifest, action popup, localized extension metadata, one content script bundle.
- `i18n.js`: local UI dictionary and localized MakerWorld path helpers.
- `_locales/*/messages.json`: Chrome extension name and description localization.
- `popup.js`: popup localization bootstrap.
- `calculations.js`: shared number parsing, reward point, gift card, and currency conversion helpers.
- `routes.js`: shared route detector for localized MakerWorld routes.
- `storage.js`: localStorage key helpers with JSON fallback handling.
- `route-controller.js`: route-specific polling interval and cleanup callback manager.
- `content.js`: main runtime script, about 2000 lines.
- `popup.html`: static extension popup.
- `icon48.png`, `icon64.png`, `icon128.png`: extension icons.
- `popupImages/*.png`: popup artwork and link icons.
- `_metadata/*`: Chrome Web Store verification metadata, not needed for a local reconstruction.
- `.DS_Store`: macOS metadata, not needed.

## Manifest Behavior

The original manifest:

- Runs `content.js` on `*://makerworld.com/en/*`.
- Defines `popup.html` as the action popup.
- Declares host permission for the same MakerWorld URL scope.
- Includes Chrome Web Store package fields: `key` and `update_url`.

The reconstructed manifest:

- Keeps MV3, popup, icons, and content script behavior.
- Loads shared helpers before the content script: `i18n.js`, `calculations.js`, `routes.js`, `storage.js`, `route-controller.js`, then `content.js`.
- Expands content script matches to `makerworld.com/*` and `www.makerworld.com/*`; `content.js` then gates behavior by localized route.
- Removes `key`, `update_url`, and `_metadata`.
- Adds `run_at: "document_idle"` for explicit content script timing.
- Adds `default_locale` and Chrome `_locales` metadata for the supported language set.

## Localization Behavior

The reconstructed build supports localized MakerWorld path prefixes by stripping the first supported locale-like path segment before route matching. Supported UI catalogs:

- English: `en`
- Chinese Simplified: `zh-CN`, default MakerWorld path `/zh/`
- Chinese Traditional: `zh-TW`
- German: `de`
- French: `fr`
- Italian: `it`
- Spanish: `es`
- Japanese: `ja`
- Korean: `ko`
- Swedish: `sv`
- Portuguese: `pt`
- Russian: `ru`

Examples:

- `/en/models/123`
- `/zh/models/123`
- `/zh-TW/models/123`
- `/de/my/data-overview/model/123`
- `/fr/@user/upload`

Generated MakerWorld links preserve the current page locale segment when available. Popup MakerWorld links first use the active MakerWorld tab locale segment when available, then fall back to the browser UI locale. Traditional Chinese defaults to `/zh-tw/`.

UI strings are routed through `i18n.js`. Chinese URL locales such as `zh` and `zh-CN` use the Simplified Chinese catalog; `zh-TW`, `zh-HK`, `zh-MO`, and `zh-Hant-*` use the Traditional Chinese catalog.

## Security And Privacy Findings

Confirmed by static scan:

- No `fetch`, `XMLHttpRequest`, or `WebSocket` calls.
- The content script does not call `chrome.*` or `browser.*`. The popup calls `chrome.tabs.query` only to read the active MakerWorld tab URL for locale selection.
- No `eval`, `new Function`, `atob`, or `btoa` calls.
- No background/service worker.
- Local persistence uses `localStorage`.

Runtime HTML is injected with a mix of `createElement` and `innerHTML`. Most inserted HTML is static SVG or static labels. Dynamic numeric values are derived from existing page text and are not used as executable script.

Popup links prioritize the current reconstructed build maintainer and retain original author attribution:

- Primary MakerWorld profile/upload page for `@Shuwn_Hsu`.
- Original author MakerWorld profile/upload page for `@Hollandje`.
- Original author X/Twitter profile `hollandje97`.

## Runtime Routes

The script watches SPA navigation with `MutationObserver` and `window.location.href`.
`routes.js` classifies the locale-stripped path before `content.js` starts route-specific polling or one-shot DOM injection.

| Route | Confirmed Function Calls | Behavior |
| --- | --- | --- |
| `/<locale>/models/<id>` | `injectTotalDownloads`, `rewardData`, `injectButtonInDownloadArea`, `injectAdvancedCommentFilters`, `injectCreatorRecognitionBanner`, `injectQuickReplies` | Adds total download count, point and gift card value estimates, owner-only statistics link, advanced comment filters, creator banner, and quick reply buttons. |
| `/<locale>/@<user>/upload` | `injectTotalDownloadsUserpage` | Adds total download count and reward progress indicators to upload cards. |
| `/<locale>/points?type=RedeemHistory` | `injectGiftCardBlur` | Adds a toggle button to blur/unblur redeemed gift card entries. State is saved under `blurredGiftCards`. |
| `/<locale>/my/data-overview/model/<id>` | `injectGoToModelPage` | Adds a breadcrumb link back to the public model page. |
| `/<locale>/points` | `giftCardProgress` | Adds a progress bar showing points remaining until the next gift card redemption. |

## Preference Menu Fixes

MakerWorld can render duplicated separators in the language/currency preference rows, for example `語言:: 日本語`. The reconstructed build applies a narrow sanitizer:

- Text nodes with repeated ASCII/fullwidth colons are normalized to one colon.
- Preference labels that already end with a colon hide an additional generated `::after` colon when detected.

The sanitizer is limited to visible text nodes and known language/currency labels across the supported locales.

## Feature Reconstruction

### Number Parsing

`calculations.js` exposes the shared `parseAbbreviatedNumber` helper for MakerWorld compact numbers:

- `1.2k` -> `1200`
- `1.2m` -> `1200000`
- `1.2b` -> `1200000000`
- plain numeric text -> `parseFloat(text)`

`isAbbreviated` checks for `k`, `m`, or `b` suffixes.

### Total Downloads

The extension treats a make/print as two downloads:

```text
totalDownloads = downloads + makesOrPrints * 2
```

This is applied on model pages and upload/profile pages.

### Reward Point Estimation

Point milestones are hard-coded:

| Download Range | Points Per Download | Downloads Per Point Event |
| --- | ---: | ---: |
| 1-50 | 15 | 10 |
| 51-500 | 12 | 25 |
| 501-1000 | 20 | 50 |
| 1001+ | 30 | 100 |

Exclusive models get a 25% point multiplier.

Boosts are estimated as:

```text
boostPoints = totalBoosts * 12
```

Currency/gift card conversion is hard-coded for US, EU, UK, CA, AU, JP, and KR.

### Comment Tools

The comment filter UI supports:

- Rating filters for 1-5 stars and no rating.
- Boosted submission filter.
- Author replied / no author reply filters.
- Picture / no picture filters.
- A "Load All Comments" action that scrolls until a "No more" marker appears.

Quick replies inject five random canned replies and a refresh button into existing and dynamically added reply forms. The injected controls use one shared responsive CSS block so longer localized replies can wrap instead of overflowing narrow comment layouts.

### Gift Card Tools

Redeem history entries are grouped by timestamp and index to build local IDs. The blur state is saved in `localStorage` as JSON.
`storage.js` treats missing, malformed, or non-object blur state as an empty object so redeemed history controls do not fail when localStorage is polluted.

The points page reads current user points and a gift card redemption cost, then adds a progress bar and "points till next gift card" text.

## Known Fragility

- Selectors rely heavily on generated MakerWorld classes such as `mw-css-5kaps`; these can change without notice.
- Several selectors are positional, for example `nth-of-type(2)` and `nth-of-type(3)`.
- Some page-owned labels still depend on localized text matching. `i18n.js` includes initial multilingual keywords for designer replies, gift cards, "Most Replies", and "No more" comments, but fixture testing against live localized pages is still needed.
- The script still uses 500 ms polling on several routes, but the intervals are managed through `route-controller.js` and stopped on route changes.
- Some dead/commented code remains, including a BOM rewards feature block.
- `injectQuickReplies()` is started from the model-page polling path only, and the reconstructed build guards its observer so only one instance is registered.
- Model-page observers and the points-page gift card observer are disconnected through route cleanup callbacks before route-specific features restart.

## Automated Checks

Run `npm test` from `reconstructed-extension/`.

The current test suite checks:

- Manifest structure and content script ordering.
- Chrome `_locales/*/messages.json` validity.
- JavaScript syntax for `i18n.js`, `calculations.js`, `routes.js`, `storage.js`, `route-controller.js`, `content.js`, and `popup.js`.
- Number parsing, total downloads, reward points, next reward progress, point value, gift card quantity, and gift card progress helpers.
- Route classification for model, redeem history, points, analytics model, upload, and unsupported pages after locale stripping.
- localStorage helpers for selected currency and redeemed gift card blur state, including malformed JSON fallback.
- Route controller polling and cleanup behavior.
- i18n key coverage across the 12 UI catalogs.
- Locale route stripping and localized link generation for the supported MakerWorld path prefixes.
- Singleton observer guards for quick replies and advanced comment filters.
- Quick replies are only started from the model-page route.
- Quick reply controls use shared responsive CSS and stable random sampling.
- Repeated colon normalization for preference menu text.

The suite does not validate live MakerWorld DOM structure; that still needs fixture snapshots or browser QA.

## Rebuild Decisions

- Preserved `content.js` as the functional baseline so behavior can be tested before deeper refactoring.
- Preserved popup assets and popup markup.
- Removed store-only metadata and generated files.
- Added documentation before refactoring because selector-dependent DOM code is difficult to verify without live MakerWorld pages or DOM fixtures.

## Suggested Next Phase

1. Create `src/` modules for routing, DOM helpers, number parsing, points, comments, gift cards, and popup.
2. Add build output to `dist/` while keeping `reconstructed-extension/` loadable.
3. Add fixture-based tests for calculation logic and selector behavior.
4. Move route-specific DOM injection code behind feature modules owned by the route controller.
