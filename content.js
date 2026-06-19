(function () {
    let currentURL = ''; // Track the current URL
    let advancedCommentFiltersObserver = null;
    let quickRepliesObserver = null;
    let preferenceColonFixObserver = null;
    let preferenceColonFixScheduled = false;
    const i18n = globalThis.MakerWorldPlusI18n || {
        getPathAfterLocale: (pathname) => pathname || "/",
        list: () => [],
        localizedAbsolute: (path) => `https://makerworld.com/en${path.startsWith("/") ? path : `/${path}`}`,
        localizedPath: (path) => `/en${path.startsWith("/") ? path : `/${path}`}`,
        normalizeRepeatedColons: (text) => String(text).replace(/([:：])\s*[:：]+/g, "$1"),
        t: (key, replacements) => {
            const fallbackMessages = {
                allCommentsLoaded: "All comments loaded",
                sumOfDownloads: "Sum of downloads",
                totalDownloads: "Total Downloads: {total}",
                viewItemStatistics: "View Item Statistics"
            };
            return String(fallbackMessages[key] || key).replace(/\{(\w+)\}/g, (match, replacementKey) => replacements?.[replacementKey] ?? match);
        }
    };
    const t = (key, replacements) => i18n.t(key, replacements);
    const localizedPath = (path) => i18n.localizedPath(path, window.location.pathname);
    const localizedAbsolute = (path) => i18n.localizedAbsolute(path, window.location.pathname);
    const getLocalizedPath = () => i18n.getPathAfterLocale(window.location.pathname);
    const calculations = globalThis.MakerWorldPlusCalculations || {
        calculateDownloadPoints: () => 0,
        calculateGiftCardProgress: () => null,
        calculateGiftCardQuantity: (totalPoints) => (Number(totalPoints) || 0).toFixed(2),
        calculatePointValue: (totalPoints) => (Number(totalPoints) || 0).toFixed(2),
        calculateTotalDownloads: (downloadsText, makesText) => {
            const downloads = parseFloat(downloadsText) || 0;
            const makes = parseFloat(makesText) || 0;
            return {
                downloads,
                makes,
                isApproximate: false,
                totalDownloads: downloads + makes * 2
            };
        },
        calculateTotalPoints: () => 0,
        currencyData: {
            US: { symbol: "$", valuePerPoint: 40 / 490, giftcardPrice: 490 }
        },
        getNextRewardProgress: () => null,
        isAbbreviated: (text) => /[km]/i.test(String(text || "").trim().toLowerCase()),
        parseAbbreviatedNumber: (text) => parseFloat(text) || 0,
        pointMilestones: [
            { range: [1, 50], pointsPerDownload: 15, downloadsPerPoint: 10 },
            { range: [51, 500], pointsPerDownload: 12, downloadsPerPoint: 25 },
            { range: [501, 1000], pointsPerDownload: 20, downloadsPerPoint: 50 },
            { range: [1001, Infinity], pointsPerDownload: 30, downloadsPerPoint: 100 }
        ]
    };
    const routing = globalThis.MakerWorldPlusRoutes || {
        PAGE_TYPES: {
            ANALYTICS_MODEL: "analyticsModel",
            MODEL: "model",
            NOTIFICATION_COMMENTS: "notificationComments",
            POINTS: "points",
            REDEEM_HISTORY: "redeemHistory",
            UNSUPPORTED: "unsupported",
            USER_UPLOAD: "userUpload"
        },
        detectRoute: (localizedRoute, searchParams) => {
            const type = searchParams?.get?.("type");
            if (/^\/models\//.test(localizedRoute)) return { type: "model", usesPolling: true };
            if (/^\/points/.test(localizedRoute) && type === "RedeemHistory") return { type: "redeemHistory", usesPolling: true };
            if (/^\/my\/data-overview\/model\/\d+/.test(localizedRoute)) return { type: "analyticsModel", usesPolling: false };
            if (/^\/my\/notification\/comments\/?$/.test(localizedRoute)) return { type: "notificationComments", usesPolling: true };
            if (/^\/points/.test(localizedRoute)) return { type: "points", usesPolling: false };
            if (/^\/@[^/]+\/upload(\/\d+)?/.test(localizedRoute)) return { type: "userUpload", usesPolling: true };
            return { type: "unsupported", usesPolling: false };
        }
    };
    const storage = globalThis.MakerWorldPlusStorage || {
        getBlurredGiftCards: () => {
            try {
                return JSON.parse(localStorage.getItem("blurredGiftCards")) || {};
            } catch {
                return {};
            }
        },
        getSelectedCurrency: (defaultCurrency = "US") => {
            try {
                return localStorage.getItem("selectedCurrency") || defaultCurrency;
            } catch {
                return defaultCurrency;
            }
        },
        isGiftCardBlurred: (cards, cardId) => Boolean(cards?.[cardId]),
        setBlurredGiftCards: (cards) => {
            try {
                localStorage.setItem("blurredGiftCards", JSON.stringify(cards || {}));
            } catch {
                // Ignore storage write failures so page injections can keep running.
            }
        },
        setSelectedCurrency: (currency) => {
            try {
                if (currency) localStorage.setItem("selectedCurrency", currency);
            } catch {
                // Ignore storage write failures so page injections can keep running.
            }
        },
        toggleGiftCardBlur: (cards, cardId) => {
            const nextCards = { ...(cards || {}) };
            if (nextCards[cardId]) delete nextCards[cardId];
            else nextCards[cardId] = true;
            return nextCards;
        }
    };
    const routeLifecycle = globalThis.MakerWorldPlusRouteController || {
        createRouteController: () => {
            let pollIntervalId = null;
            let cleanupCallbacks = [];

            function registerCleanup(cleanup) {
                if (typeof cleanup === "function") cleanupCallbacks.push(cleanup);
                return cleanup;
            }

            function stopActiveRoute() {
                stopPolling();

                while (cleanupCallbacks.length > 0) {
                    const cleanup = cleanupCallbacks.pop();
                    try {
                        cleanup();
                    } catch {
                        // Ignore cleanup failures so route changes can continue.
                    }
                }
            }

            function stopPolling() {
                if (pollIntervalId !== null) {
                    clearInterval(pollIntervalId);
                    pollIntervalId = null;
                }
            }

            function startPolling(routeType, callback, intervalMs = 500) {
                stopActiveRoute();
                pollIntervalId = setInterval(callback, intervalMs);
                return pollIntervalId;
            }

            function runOnce(routeType, callback) {
                stopActiveRoute();
                return registerCleanup(typeof callback === "function" ? callback() : null);
            }

            return {
                registerCleanup,
                runOnce,
                startPolling,
                stopActiveRoute,
                stopPolling
            };
        }
    };
    const PAGE_TYPES = routing.PAGE_TYPES;
    const routeController = routeLifecycle.createRouteController();
    const TEXT_NODE = 3;
    const SHOW_TEXT = 4;

    function textMatchesMessageList(text, key) {
        const normalizedText = String(text || "").trim().toLowerCase();
        return i18n.list(key).some((candidate) => normalizedText === String(candidate).trim().toLowerCase());
    }

    function textIncludesMessageKeyword(text, key) {
        const normalizedText = String(text || "").trim().toLowerCase();
        return i18n.list(key).some((candidate) => normalizedText.includes(String(candidate).trim().toLowerCase()));
    }

    function disconnectModelObservers() {
        if (advancedCommentFiltersObserver) {
            advancedCommentFiltersObserver.disconnect();
            advancedCommentFiltersObserver = null;
        }

        if (quickRepliesObserver) {
            quickRepliesObserver.disconnect();
            quickRepliesObserver = null;
        }
    }

    const preferenceLabelPattern = /^(?:Language|Currency|語言|语言|言語|通貨|貨幣|货币|Sprache|Währung|Langue|Devise|Lingua|Valuta|Idioma|Moneda|언어|통화|Språk|Moeda|Язык|Валюта)$/i;

    function isPreferenceLabel(text) {
        return preferenceLabelPattern.test(String(text || "").trim());
    }

    function injectPreferenceColonFixStyle() {
        if (document.getElementById("makerworld-plus-preference-colon-fix-style")) return;

        const style = document.createElement("style");
        style.id = "makerworld-plus-preference-colon-fix-style";
        style.textContent = `[data-makerworld-plus-hide-generated-colon="true"]::after { content: "" !important; }`;
        document.documentElement.appendChild(style);
    }

    function shouldSkipTextNode(node) {
        const parent = node.parentElement;
        return !parent || parent.closest("script, style, textarea, input, select, option, [contenteditable='true']");
    }

    function normalizeDuplicatedColonTextNodes(root) {
        const walker = document.createTreeWalker(root, SHOW_TEXT);

        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (shouldSkipTextNode(node)) continue;
            if (!/[:：]\s*[:：]/.test(node.nodeValue)) continue;

            const normalized = i18n.normalizeRepeatedColons(node.nodeValue);
            if (normalized !== node.nodeValue) node.nodeValue = normalized;
        }
    }

    function getDirectText(element) {
        return Array.from(element.childNodes)
            .filter((node) => node.nodeType === TEXT_NODE)
            .map((node) => node.nodeValue)
            .join("")
            .trim();
    }

    function hideGeneratedColonForAlreadyDelimitedLabels(root) {
        root.querySelectorAll("*").forEach((element) => {
            const directText = getDirectText(element);
            if (!/[:：]\s*$/.test(directText)) return;

            const label = directText.replace(/\s*[:：]\s*$/, "");
            if (!isPreferenceLabel(label)) return;

            try {
                const afterContent = window.getComputedStyle?.(element, "::after")?.content || "";
                if (/^["']?[:：]["']?$/.test(afterContent)) {
                    element.dataset.makerworldPlusHideGeneratedColon = "true";
                }
            } catch {
                // Ignore style inspection failures on page-owned elements.
            }
        });
    }

    function normalizePreferenceMenuColons() {
        if (!document.body) return;

        try {
            injectPreferenceColonFixStyle();
            normalizeDuplicatedColonTextNodes(document.body);
            hideGeneratedColonForAlreadyDelimitedLabels(document.body);
        } catch {
            // Keep the rest of the extension running if MakerWorld changes this menu DOM.
        }
    }

    function schedulePreferenceColonFix() {
        if (preferenceColonFixScheduled) return;

        preferenceColonFixScheduled = true;
        requestAnimationFrame(() => {
            preferenceColonFixScheduled = false;
            normalizePreferenceMenuColons();
        });
    }

    function startPreferenceColonFix() {
        if (!document.body || preferenceColonFixObserver) return;

        preferenceColonFixObserver = new MutationObserver(schedulePreferenceColonFix);
        preferenceColonFixObserver.observe(document.body, {
            characterData: true,
            childList: true,
            subtree: true
        });
        schedulePreferenceColonFix();
    }

    // Helper function to parse and convert abbreviated numbers like 1.0k to 1000
    function parseAbbreviatedNumber(text) {
        return calculations.parseAbbreviatedNumber(text);
    }

    // Helper function to check if a value is abbreviated
    function isAbbreviated(text) {
        return calculations.isAbbreviated(text);
    }

    // Helper function to extract numbers from selectors
    function getCount(selector) {
        const element = document.querySelector(selector);
        return element ? parseAbbreviatedNumber(element.textContent) : 0;
    }

     //------------------------------------------------------------------------------




     //-------------------------------------------------------------------------------

    function injectTotalDownloadsUserpage() {
        // Helper function to create SVG element
        function createSvgIcon() {
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("width", "1em");
        svg.setAttribute("height", "1em");
        svg.setAttribute("viewBox", "0 0 32 32");
        svg.setAttribute("fill", "none");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", "m4.37 29.90997c.34002.67005 1.02001 1.09003 1.78002 1.09003h19.69995c1.11005 0 2-.90002 2-2v-5.46002c0-1.09998-.88995-2-2-2h-1.5c-1.09998 0-2 .90002-2 2v1.96002h-9.39996l5.95001-8.34003c.5-.69.5-1.62994 0-2.31995l-5.95001-8.34002h9.39996v1.96002c0 1.09998.90002 2 2 2h1.5c1.11005 0 2-.90002 2-2v-5.46002c0-1.09998-.88995-2-2-2h-19.69995c-.76001 0-1.44.41998-1.78002 1.09003-.34998.65997-.28998 1.45996.15002 2.06994l8.45996 11.84003-8.45996 11.84003c-.44.60998-.5 1.40997-.15002 2.06994z");
        path.setAttribute("fill", "currentColor");
        svg.appendChild(path);
        return svg;
        }

        // Helper function to abbreviate numbers
    function abbreviateNumber(value) {
        if (value >= 1000000) {
            return (value / 1000000).toFixed(1) + 'm';
        } else if (value >= 1000) {
            return (value / 1000).toFixed(1) + 'k';
        }
        return value.toString();
    }

        // Helper function to create progress bar
        function pointProgressBar(totalDownloads) {
        const milestones = [
            { range: [1, 50], pointsPerDownload: 15, downloadsPerPoint: 10 },
            { range: [51, 500], pointsPerDownload: 12, downloadsPerPoint: 25 },
            { range: [501, 1000], pointsPerDownload: 20, downloadsPerPoint: 50 },
            { range: [1001, Infinity], pointsPerDownload: 30, downloadsPerPoint: 100 },
        ];

        let milestone = milestones.find(m => totalDownloads >= m.range[0] && totalDownloads <= m.range[1]);

    // If totalDownloads is 0, set milestone to the first one
    if (totalDownloads === 0) {
        milestone = milestones[0];
    }

    if (!milestone) return null;

    const { downloadsPerPoint } = milestone;
    const pointsToNextReward = totalDownloads === 0
        ? downloadsPerPoint
        : downloadsPerPoint - (totalDownloads % downloadsPerPoint);
    const progressPercentage = totalDownloads === 0
        ? 0
        : ((downloadsPerPoint - pointsToNextReward) / downloadsPerPoint) * 100;

    // Determine progress bar color based on progressPercentage
        let progressColor = "#6592e0"; // Default color
        if (progressPercentage <= 30) {
            progressColor = "#91AFC1";
        } else if (progressPercentage >= 80 && progressPercentage <= 89) {
            progressColor = "#B1E065";
        } else if (progressPercentage >= 90) {
            progressColor = "#36A928";
        }

        // Create progress bar container
        const progressBarContainer = document.createElement("div");
        progressBarContainer.className = "progress-bar-container";
        progressBarContainer.style.marginTop = "10px";
        progressBarContainer.style.marginBottom = "10px";

        // Create progress bar
        const progressBar = document.createElement("div");
        progressBar.className = "progress-bar";
        progressBar.style.position = "relative";
        progressBar.style.height = "8px";
        progressBar.style.width = "100%";
        progressBar.style.backgroundColor = "#c9c9c9";
        progressBar.style.borderRadius = "4px";
        progressBar.style.overflow = "hidden";

        const progress = document.createElement("div");
        progress.style.height = "100%";
        progress.style.width = `0%`;
        progress.style.backgroundColor = progressColor;
        progress.style.borderRadius = "4px 0 0 4px";
        progress.style.transition = 'width 1s ease';

        progressBar.appendChild(progress);

        progressBarContainer.appendChild(progressBar);

        setTimeout(() => {
        progress.style.width = `${progressPercentage}%`;
        }, 50); // Slight delay to ensure smooth animation

        return progressBarContainer;
        }

        // Function to adjust the gap style if most span elements have abbreviated numbers
        function adjustGapForAbbreviatedNumbers(container) {
            const statsContainer = container.querySelector(".mw-css-1kap1iw");
            if (!statsContainer) return;

            // Find all span elements within the stats container
            const spanElements = statsContainer.querySelectorAll("span");
            if (!spanElements.length) return;

            // Count how many span elements have abbreviated numbers
            const abbreviatedCount = Array.from(spanElements).filter(span => {
                const text = span.textContent.trim();
                return text.endsWith("k") || text.endsWith("m");
            }).length;

            // If at least 4 out of 6 span elements are abbreviated, adjust the gap style
            if (abbreviatedCount >= 4) {
                const targetDivs = statsContainer.querySelectorAll(".mw-css-dtg2nl");
                targetDivs.forEach(div => {
                    div.style.gap = "4px"; // Adjust the gap style
                });
            }
        }


    // Main function logic
     document.querySelectorAll(".mw-css-1r0bebo, .is-editable.mw-css-1r0bebo").forEach((container) => {
    // Find the div with class mw-css-xlgty3 inside the container
    const statBlock = container.querySelector(".mw-css-xlgty3");
    if (!statBlock) return;

    // Get all the stat columns inside this block
    const statDivs = statBlock.querySelectorAll(".mw-css-1v0qg11");

    // Ensure we have at least 4 expected children
    if (statDivs.length < 4) return;

    const downloadDiv = statDivs[2]; // 3rd child = Downloads
    const printDiv = statDivs[3];    // 4th child = Prints

    if (!downloadDiv || !printDiv) return;

    const downloads = parseAbbreviatedNumber(downloadDiv.textContent);
    const prints = parseAbbreviatedNumber(printDiv.textContent);
    const totalDownloads = downloads + (prints * 2);

        // Check if total download node already exists to avoid duplication
if (container.querySelector(".total-downloads-container")) return;

// Adjust the gap if all span elements have abbreviated numbers
//adjustGapForAbbreviatedNumbers(container);

const totalContainer = document.createElement("div");
totalContainer.className = "total-downloads-container";
totalContainer.style.display = "flex";
totalContainer.style.justifyContent = "center";
totalContainer.style.alignItems = "center";
totalContainer.style.width = "100%";

// Check if totalContainer is already injected after progress bar
const existingAfterProgressBar = container.querySelector(".progress-bar-container + .total-downloads-container");
if (existingAfterProgressBar) return; // Avoid duplicate injection

const divider = document.createElement("span");
const svgIcon = createSvgIcon();
const span = document.createElement("span");
span.textContent = t("totalDownloads", {
    total: (isAbbreviated(downloadDiv.textContent) && isAbbreviated(printDiv.textContent))
        ? abbreviateNumber(totalDownloads)
        : totalDownloads.toLocaleString()
});
divider.textContent = "|";
divider.style.marginLeft = "0px";
divider.style.marginRight = "5px";
span.className = "mw-css-1v0qg11";
span.style.marginLeft = "0px";
span.style.marginBottom = "4px";
span.style.fontSize = "12px";

// totalContainer.appendChild(divider);
// totalContainer.appendChild(svgIcon);
totalContainer.appendChild(span);

// Inject progress bar above specific sibling (usually the print profile link)
let progressBar;
const siblingElement = container.querySelector(".mw-css-1opy2p9");
if (siblingElement) {
    progressBar = pointProgressBar(totalDownloads);
    if (progressBar) {
        siblingElement.parentNode.insertBefore(progressBar, siblingElement);
    }
}

// Inject totalContainer after the progress bar if injected, or after the print count
if (progressBar && progressBar.parentNode) {
    progressBar.after(totalContainer);
} else {
    const printCountContainer = container.querySelector(".download_count.mw-css-1v0qg11");
    if (printCountContainer) {
        printCountContainer.after(totalContainer);
    }
}

    });
}

    // Function to inject or update the total downloads element
    function injectTotalDownloads() {
        // Only run on valid model pages
        if (!/^\/models\/\d+/.test(getLocalizedPath())) return;

        // Check if the target elements exist
        const downloadsSelector = "div.mw-css-5kaps:nth-of-type(2) span.mw-css-81vkv1";
        const makesSelector = "div.mw-css-5kaps:nth-of-type(3) span.mw-css-81vkv1";
        const belowTargetSelector = "div.mw-css-m3gxdg";
        const downloadsElement = document.querySelector(downloadsSelector);
        const makesElement = document.querySelector(makesSelector);

        // Exit if the required elements are not yet loaded
        if (!downloadsElement || !makesElement) return;

        // Extract and check if values are abbreviated
        const downloadsText = downloadsElement.textContent;
        const makesText = makesElement.textContent;
        const downloadSummary = calculations.calculateTotalDownloads(downloadsText, makesText);
        const totalDownloads = downloadSummary.totalDownloads;
        const displayTotal = downloadSummary.isApproximate ? `± ${totalDownloads}` : totalDownloads;

        //bomProgress(totalDownloads);
        rewardData(totalDownloads);

        // Remove existing total downloads element to avoid duplicates
        const existingTotal = document.querySelector('#total-downloads-div');
        if (existingTotal) existingTotal.remove();

        // Create and insert the new total counter
        const totalDiv = document.createElement('div');
        totalDiv.id = 'total-downloads-div';
        totalDiv.className = 'MuiStack-root mw-css-5kaps';
        totalDiv.innerHTML = `<span class="mw-css-81vkv1">| </span>
            <div class="mw-css-mfpgd1" title="${t("sumOfDownloads")}">
                <svg width="1em" height="1em" viewBox="0 0 32 32" fill="none">
                    <path d="m4.37 29.90997c.34002.67005 1.02001 1.09003 1.78002 1.09003h19.69995c1.11005 0 2-.90002 2-2v-5.46002c0-1.09998-.88995-2-2-2h-1.5c-1.09998 0-2 .90002-2 2v1.96002h-9.39996l5.95001-8.34003c.5-.69.5-1.62994 0-2.31995l-5.95001-8.34002h9.39996v1.96002c0 1.09998.90002 2 2 2h1.5c1.11005 0 2-.90002 2-2v-5.46002c0-1.09998-.88995-2-2-2h-19.69995c-.76001 0-1.44.41998-1.78002 1.09003-.34998.65997-.28998 1.45996.15002 2.06994l8.45996 11.84003-8.45996 11.84003c-.44.60998-.5 1.40997-.15002 2.06994z" fill="currentColor"></path>
                </svg>
            </div>
            <span class="mw-css-81vkv1" title="${t("sumOfDownloads")}">${displayTotal}</span>
        `;

        // Find the target element and insert above
        const belowTarget = document.querySelector(belowTargetSelector);
        if (belowTarget && belowTarget.parentNode) {
            belowTarget.parentNode.insertBefore(totalDiv, belowTarget);
            routeController.stopPolling(); // Stop polling once injected
        }

        // Only add the statistics button under the download button
        injectButtonInDownloadArea();
    }

    //------------------------------------ BOM FUNCTION -----------------------------

     // Define the bomProgress function
   /* function bomProgress(totalDownloads) {
        
      // Constants
      const targetDownloads = 2000; // Downloads needed for the reward

        // Locate the Bill of Materials container with data-id="2"
        const bomContainers = document.querySelectorAll(".tab-anchor.mw-css-x172yv");
        const bomContainer = Array.from(bomContainers).find(container => container.getAttribute("data-id") === "2");
    if (!bomContainer) return console.error("Bill of Materials container not found.");

    // Locate all mw-css-0 sections inside bomContainer
    const makersSupplySection = Array.from(
      bomContainer.querySelectorAll(".MuiStack-root.mw-css-1i43dhb > .mw-css-0")
    ).find(section => {
      // Inside each mw-css-0, find the wrapper div MuiStack-root mw-css-lzfqul
      const wrapper = section.querySelector(".MuiStack-root.mw-css-lzfqul");
      if (!wrapper) return false; // Skip if wrapper is missing

      // Inside the wrapper, find the title div with class mw-css-1gqstxq
      const titleDiv = wrapper.querySelector(".mw-css-1gqstxq");
      return titleDiv && titleDiv.textContent.trim() === "Maker’s Supply Kits and Parts";
    });

    if (!makersSupplySection) {
      console.error("Maker's Supply Kits and Parts section not found.");
    } else {
      //console.log("Found Maker's Supply Kits and Parts section:", makersSupplySection);
    }


      // Check if BOMInfo already exists and remove it if necessary
      const existingBOMInfo = makersSupplySection.querySelector("#BOMInfo");
      const existingBOMToggle = makersSupplySection.querySelector("#BOMToggle");
      if (existingBOMInfo) existingBOMInfo.remove();
      if (existingBOMToggle) existingBOMToggle.remove();

     // Locate the items container
const itemsContainer = makersSupplySection.querySelector(".mw-css-19y0hmk");
if (!itemsContainer) return;

// Extract prices from the items
const itemDivs = itemsContainer.querySelectorAll(".mw-css-iwy053");
let totalPrice = 0;

for (const item of itemDivs) {
  const priceDiv = item.querySelector(".mw-css-e1s9lf");
  if (!priceDiv) continue;

  const priceText = priceDiv.textContent.trim();

  // Check if the price contains valid currency
  if (priceText.endsWith("EUR") || priceText.endsWith("USD") || priceText.startsWith("EUR") || priceText.startsWith("USD")) {
    const numericValue = parseFloat(priceText.replace(/[^\d.]/g, "").replace(",", "."));
    if (!isNaN(numericValue)) {
      totalPrice += numericValue;
    }
  }
}

      // Calculate potential BOM points
      const potentialBOMPoints = totalPrice * 200;

      // Create the BOMInfo container
      const bomInfo = document.createElement("div");
      bomInfo.id = "BOMInfo";
        bomInfo.style.transform = "translateY(-20px)";
        bomInfo.style.opacity = "0";
        bomInfo.style.transition = "transform 0.3s ease, opacity 0.3s ease";
      bomInfo.style.display = "none"; 

      const push = document.createElement("br");

      const breakLine = document.createElement("hr");
      breakLine.className = "mw-css-1a1ckuc";
      breakLine.style.marginTop = "10px";

      // Create BOMReward container
      const bomReward = document.createElement("div");
      bomReward.id = "BOMReward";
      bomReward.style.paddingTop = "6px";
      bomReward.innerHTML = `
        <div>
            <span class="mw-css-fdowp4">Total price Maker's supply parts: </span>
            <span class="mw-css-e1s9lf">€${totalPrice.toFixed(2)}</span>
          </div>
          <div>
            <span class="mw-css-fdowp4">Estimated bonus points to be earned through <a href="https://wiki.bambulab.com/en/makerworld/tutorials/makerssupply/creator-incentive" target="_blank" style="text-decoration-line: underline;">BOM incentives</a>: </span>
            <span class="mw-css-e1s9lf">${potentialBOMPoints} Points</span>
          </div>
          <div style="padding-top:0px; margin-top: 0px; line-height:18px;">
            <span style="font-size: 12px; color:#6d6d6d;">Note: This is a very rough estimate, using shop currency other than US dollar results in faulty calculations!</span>
          </div>
        <br>
        `;
      bomInfo.appendChild(breakLine.cloneNode(true));
      bomInfo.appendChild(bomReward);

      // Create BOMProgress container
      const bomProgress = document.createElement("div");
      bomProgress.id = "BOMProgress";

      // Calculate progress percentage
      const progressPercentage = Math.min((totalDownloads / targetDownloads) * 100, 100);
      const progressColor = totalDownloads >= targetDownloads ? "#00993a" : "#6592e0";

      const progressMessage = totalDownloads >= targetDownloads
        ? "Congratulations, the download goal was reached!"
        : `This model is ${Math.max(targetDownloads - totalDownloads, 0)} downloads away from getting a potential BOM reward!`;

      bomProgress.innerHTML = `
        <div>
          <div style="position: relative; width: 100%; height: 8px; background-color: #ccc; border-radius: 5px;">
            <div style="width: ${progressPercentage}%; height: 100%; background-color: ${progressColor}; border-radius: 5px;"></div>
          </div>
        </div>
        <div style="padding-top:8px;text-align: center;" class="mw-css-fdowp4">${progressMessage}</div>
      `;

      bomInfo.appendChild(bomProgress);
      bomInfo.appendChild(breakLine.cloneNode(true));

      // Create toggle button
      const toggleButton = document.createElement("div");
      toggleButton.id = "BOMToggle";
      toggleButton.textContent = "▼ BOM Rewards"; // Default to hidden state
      toggleButton.style.textAlign = "center";
      toggleButton.style.cursor = "pointer";
      toggleButton.style.marginTop = "10px";
      toggleButton.style.color = "#6592e0";
      toggleButton.style.transition = "transform 0.5s ease-out";
      toggleButton.style.display = "block";

      // Add toggle functionality
      toggleButton.addEventListener("click", () => {
        const currentlyHidden = bomInfo.style.display === "none";

        if (currentlyHidden) {
          bomInfo.style.display = "block";
          setTimeout(() => {
            bomInfo.style.transform = "translateY(0)";
            bomInfo.style.opacity = "1";
          }, 10); 
          toggleButton.textContent = "▼";
          toggleButton.style.transform = "rotate(180deg)";
        } else {
          bomInfo.style.transform = "translateY(-20px)";
          bomInfo.style.opacity = "0";
          setTimeout(() => {
            bomInfo.style.display = "none";
          }, 300); 
          toggleButton.style.transform = "rotate(0deg)";
          setTimeout(() => {
          toggleButton.textContent = "▼ BOM Rewards"; 
          }, 500);
        }
      });

      // Append BOMInfo to the Maker's Supply Kits and Parts section
        makersSupplySection.appendChild(toggleButton);
        makersSupplySection.appendChild(bomInfo);
    }

*/

    //------------------------------------------------------------------------------

    function rewardData(totalDownloads) {
    totalDownloads = calculations.parseAbbreviatedNumber(totalDownloads);

    const parentContainer = document.querySelector(".mw-css-1b8wkj");
    if (!parentContainer) return;

    const mainInfoContainer = parentContainer;
    
    // Check if rewardData and Breakline already exists and removes them if necessary
    const existingpointsInfoContainer = mainInfoContainer.querySelector("#pointsInfoContainer");

    if (existingpointsInfoContainer) {
        const selectedCurrency = document.querySelector("#currencyDropdown")?.value || "US"; // Default to US if null
        storage.setSelectedCurrency(selectedCurrency); // Save selection
        existingpointsInfoContainer.remove();
    }


       // Extract totalBoosts from the page
    const boostSpan = document.querySelector(".MuiStack-root.mw-css-17btsv6 > .MuiStack-root.mw-css-5kaps span.mw-css-81vkv1");
    const totalBoosts = boostSpan ? calculations.parseAbbreviatedNumber(boostSpan.textContent.trim()) : 0;


        // Check if the model is exclusive
    const modelContainer = document.querySelector(".mw-css-1ikri0q");
    const isExclusive = modelContainer && modelContainer.querySelector(".mw-css-1ygm9it");

    const totalPoints = calculations.calculateTotalPoints(totalDownloads, totalBoosts, isExclusive);

    // Currency and gift card data
    const currencyData = calculations.currencyData;

    const defaultCurrency = "US";
    const storedCurrency = storage.getSelectedCurrency(defaultCurrency); // Load last used currency

    // Create pointsInfoContainer and its children
    
    if (parentContainer) {
        const breakLine = document.createElement("hr");
        breakLine.className = "mw-css-1a1ckuc";
        breakLine.style.marginTop = "10px";
        breakLine.style.marginBottom = "14px";

        const pointsInfoContainer = document.createElement("div");

        pointsInfoContainer.id = "pointsInfoContainer";
        pointsInfoContainer.style.textAlign = "center";

        

      // pointsInfo
      const pointsInfo = document.createElement("div");
      pointsInfo.id = "pointsInfo";
      pointsInfo.style.display = "flex";
      pointsInfo.style.justifyContent = "space-between"; // Distribute items evenly
      pointsInfo.style.alignItems = "center";           // Vertically align items

      const totalPointsContainer = document.createElement("div");
      totalPointsContainer.style.display = "flex";
      totalPointsContainer.style.alignItems = "center";
      totalPointsContainer.style.gap = "8px";

      // Create SVG icon for totalPoints
      const totalPointsIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      totalPointsIcon.setAttribute("width", "24");
      totalPointsIcon.setAttribute("height", "24");
      totalPointsIcon.setAttribute("viewBox", "0 0 13000 13000");
      totalPointsIcon.setAttribute("fill", "currentColor");

      // Inserting SVG
      totalPointsIcon.innerHTML = `
      <path d="M6345 12791 c-38 -10 -90 -27 -115 -38 -25 -12 -1138 -640 -2475
      -1395 l-2430 -1375 -86 -84 c-67 -66 -94 -100 -122 -159 -72 -151 -67 130 -67
      -3275 0 -3396 -6 -3117 65 -3260 39 -80 97 -153 170 -212 52 -42 4892 -2783
      4980 -2820 136 -57 344 -57 480 0 65 27 4839 2724 4928 2784 90 61 169 150
      217 245 77 154 71 -136 68 3303 -3 2965 -4 3082 -21 3130 -47 125 -81 179
      -167 264 l-85 84 -2430 1374 c-1337 756 -2453 1385 -2481 1398 -122 55 -295
      69 -429 36z m318 -1100 c41 -11 95 -30 119 -42 150 -76 3843 -2169 3887 -2203
      74 -56 148 -147 187 -231 68 -146 64 40 64 -2723 0 -2456 0 -2500 -20 -2576
      -11 -43 -34 -105 -52 -139 -37 -69 -127 -170 -197 -221 -25 -18 -906 -520
      -1958 -1114 -1337 -757 -1935 -1090 -1990 -1109 -69 -24 -93 -27 -203 -27
      -110 0 -134 3 -204 27 -55 20 -646 349 -1990 1109 -1051 594 -1924 1090 -1941
      1101 -126 85 -218 205 -260 339 l-26 82 1 2520 c1 2800 -5 2592 69 2741 45 90
      104 162 183 222 43 33 3738 2127 3886 2202 118 60 304 78 445 42z"/>
      <path d="M6414 9913 c-226 -300 -2465 -3307 -2467 -3312 -1 -4 567 -773 1263
      -1709 992 -1335 1267 -1699 1276 -1689 28 28 2517 3383 2518 3393 1 11 -2515
      3393 -2525 3394 -4 0 -33 -35 -65 -77z"/>
      `;

      // Create totalPoints span
      const totalPointsSpan = document.createElement("span");
      totalPointsSpan.textContent = t("totalPoints", { points: Math.floor(totalPoints) });

      // Append icon and span to pointsInfo
      totalPointsContainer.appendChild(totalPointsIcon);
      totalPointsContainer.appendChild(totalPointsSpan);

      pointsInfo.appendChild(totalPointsContainer);

      // Create dropdown container
      const dropdownContainer = document.createElement("div");
      dropdownContainer.style.display = "flex";
      dropdownContainer.style.alignItems = "center";
      dropdownContainer.style.gap = "8px";

      // Create SVG icon for dropdown
      const dropdownIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      dropdownIcon.setAttribute("width", "24");
      dropdownIcon.setAttribute("height", "24");
      dropdownIcon.setAttribute("viewBox", "0 0 47 47");
      dropdownIcon.setAttribute("fill", "currentColor");

      // Insertrting SVG
      dropdownIcon.innerHTML = `
          <g> 
              <g id="Layer_1_129_">
                  <g>
                      <g>
                          <path d="M20.71,15.82c0.233-2.532,1.131-4.87,2.518-6.847C22.1,3.848,17.527,0,12.07,0C5.77,0,0.643,5.127,0.643,11.429
                              c0,5.484,3.884,10.075,9.046,11.174C12.286,19.064,16.201,16.563,20.71,15.82z M7.499,14.149c0-0.416,0.319-0.737,0.736-0.737
                              h2.345v-0.548l-0.321-0.548H8.234c-0.417,0-0.736-0.321-0.736-0.737s0.319-0.737,0.736-0.737h1.153l-2.494-4.1
                              c-0.132-0.227-0.264-0.51-0.264-0.775c0-1.039,0.964-1.379,1.624-1.379c0.794,0,1.153,0.624,1.286,0.888l2.532,4.819l2.53-4.819
                              c0.135-0.264,0.492-0.888,1.284-0.888c0.662,0,1.625,0.341,1.625,1.379c0,0.265-0.132,0.548-0.263,0.774l-2.495,4.101h1.152
                              c0.415,0,0.736,0.321,0.736,0.737s-0.321,0.737-0.736,0.737h-2.021l-0.321,0.548v0.548h2.343c0.415,0,0.736,0.321,0.736,0.737
                              s-0.321,0.737-0.736,0.737h-2.343v1.87c0,0.907-0.549,1.512-1.491,1.512c-0.945,0-1.492-0.605-1.492-1.512v-1.87H8.234
                              C7.817,14.886,7.499,14.565,7.499,14.149z"/>
                      </g>
                      <g>
                          <path d="M34.929,5.714c-5.769,0-10.541,4.302-11.309,9.864c2.181,0.016,4.259,0.447,6.175,1.207
                              c0.127-0.292,0.389-0.475,0.797-0.475h0.396c-0.396-0.567-0.566-1.285-0.566-2.022c0-2.342,2.078-3.986,4.742-3.986
                              c3.31,0,4.914,1.776,4.914,3.25c0,0.851-0.586,1.323-1.418,1.323c-1.662,0-0.643-2.305-3.193-2.305
                              c-1.114,0-2.172,0.662-2.172,1.889c0,0.643,0.32,1.285,0.623,1.852h2.06c0.774,0,1.172,0.284,1.172,0.907
                              s-0.397,0.906-1.172,0.906h-1.494c0.058,0.152,0.097,0.284,0.097,0.454c0,0.305-0.076,0.607-0.194,0.902
                              c0.618,0.51,1.188,1.076,1.729,1.667c0.524,0.106,0.991,0.228,1.545,0.228c0.319,0,1.098-0.208,1.397-0.208
                              c0.698,0,1.096,0.529,1.096,1.208c0,1.066-0.954,1.529-1.937,1.593c0.652,1.095,1.195,2.259,1.596,3.49
                              c3.861-1.835,6.545-5.763,6.545-10.317C46.356,10.841,41.229,5.714,34.929,5.714z"/>
                      </g>
                      <g>
              <path d="M24.257,34.076v4.676c1.415-0.094,2.905-0.755,2.905-2.314C27.162,34.831,25.529,34.359,24.257,34.076z"/>
            </g>
            <g>
              <path d="M20.193,28.479c0,1.183,0.875,1.865,2.645,2.221v-4.229C21.23,26.52,20.193,27.463,20.193,28.479z"/>
            </g>
            <g>
              <path d="M23.5,18.429c-7.877,0-14.287,6.409-14.287,14.286S15.623,47,23.5,47c7.877,0,14.288-6.407,14.288-14.285
                S31.377,18.429,23.5,18.429z M24.257,41.162v1.465c0,0.402-0.31,0.803-0.711,0.803c-0.401,0-0.708-0.4-0.708-0.803v-1.465
                c-3.99-0.094-5.976-2.48-5.976-4.348c0-0.942,0.566-1.486,1.464-1.486c2.645,0,0.589,3.26,4.512,3.425v-4.937
                c-3.498-0.637-5.62-2.172-5.62-4.795c0-3.211,2.668-4.865,5.62-4.959v-1.258c0-0.403,0.307-0.804,0.708-0.804
                c0.401,0,0.711,0.401,0.711,0.804v1.258c1.839,0.049,5.618,1.203,5.618,3.52c0,0.921-0.686,1.462-1.488,1.462
                c-1.535,0-1.514-2.524-4.129-2.573v4.487c3.118,0.662,5.879,1.582,5.879,5.222C30.137,39.344,27.773,40.951,24.257,41.162z"/>
            </g>
                  </g>
              </g>
          </g>
      `;

        // Retrieve last selected currency from localStorage (if available)
const storedCurrency = storage.getSelectedCurrency(defaultCurrency);

// Create dropdown
const dropdown = document.createElement("select");
dropdown.id = "currencyDropdown"; // Assign ID to easily reference later

dropdown.style.background = "color:#242424"; // Remove background
dropdown.style.border = "none";     // Remove border
dropdown.style.fontWeight = "semi-bold"; // Make text bold
dropdown.style.cursor = "pointer";  // Add pointer cursor for better UX
dropdown.style.outline = "none";    // Remove focus outline
dropdown.style.fontSize = "1em";    // Adjust font size if needed

Object.keys(currencyData).forEach((currency) => {
    const option = document.createElement("option");
    option.value = currency;
    option.textContent = currencyData[currency].symbol;
    if (currency === storedCurrency) option.selected = true; // Use stored currency
    dropdown.appendChild(option);
});

      // Append icon and dropdown to dropdown container


      dropdownContainer.appendChild(dropdownIcon);

      // Add dropdownContainer to pointsInfo
      pointsInfo.appendChild(dropdownContainer);

      // Create pointValue span
      const pointValueSpan = document.createElement("span");
      const calculatePointValue = () => {
          const selectedCurrency = dropdown.value;
          const pointValue = calculations.calculatePointValue(totalPoints, selectedCurrency);
          pointValueSpan.textContent = t("pointsValue", { value: pointValue });
      };

      // Append SVG, span, and dropdown to the dropdownContainer
      dropdownContainer.appendChild(dropdownIcon);
      dropdownContainer.appendChild(pointValueSpan);
      dropdownContainer.appendChild(dropdown); 

      // Add dropdownContainer to pointsInfo
      pointsInfo.appendChild(dropdownContainer);

      // Update point value dynamically
      dropdown.addEventListener("change", () => {
    storage.setSelectedCurrency(dropdown.value); // Store selection
    calculatePointValue();
    calculateGiftcardQuantity();
});

      // Create container div for gift card info
      const giftcardQuantityContainer = document.createElement("div");
      giftcardQuantityContainer.style.display = "flex";
      giftcardQuantityContainer.style.alignItems = "center";
      giftcardQuantityContainer.style.gap = "8px";

      // Create SVG icon
      const giftcardIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      giftcardIcon.setAttribute("width", "24");
      giftcardIcon.setAttribute("height", "24");
      giftcardIcon.setAttribute("viewBox", "0 0 24 24");
      giftcardIcon.setAttribute("fill", "currentColor");
      giftcardIcon.setAttribute("aria-label", t("giftCardIcon")); // Alt text for SVG
      giftcardIcon.setAttribute("xmlns", "http://www.w3.org/2000/svg");

      const svgTitle = document.createElementNS("http://www.w3.org/2000/svg", "title");
      svgTitle.textContent = t("giftCardIcon");
      giftcardIcon.appendChild(svgTitle);

      giftcardIcon.innerHTML = `
        <path d="M22.75 11.25h-8.12c-.175.536-.541 1.037-1.085 1.4-.501.336-1.279.512-2.045.571l1.498 1.499c.293.292.293.768 0 1.06-.293.293-.768.293-1.061 0l-1.655-1.655v5.625h9.718c.729 0 1.429-.29 1.945-.805.515-.516.805-1.216.805-1.945zm-18.38 0h-3.12v5.75c0 .729.29 1.429.805 1.945.516.515 1.216.805 1.945.805h4.782v-5.689l-1.719 1.719c-.293.293-.768.293-1.061 0-.293-.292-.293-.768 0-1.06l1.498-1.499c-.766-.059-1.544-.235-2.045-.571-.544-.363-.91-.864-1.085-1.4zm1.378-.798c.011-.127.054-.251.136-.362.321-.439 1.008-.449 1.524-.103.322.215.565.655.768 1.084.11.232.205.465.283.678-.25.004-.531-.001-.817-.021-.501-.037-1.025-.105-1.354-.325-.317-.212-.521-.532-.54-.843.001-.02.002-.04.002-.06 0-.016-.001-.032-.002-.048zm7.504.108c-.019.311-.223.631-.54.843-.329.22-.853.288-1.354.325-.286.02-.567.025-.817.021.078-.213.173-.446.283-.678.203-.429.446-.869.768-1.084.516-.346 1.203-.336 1.524.103.082.111.125.235.136.362-.001.016-.002.032-.002.048 0 .02.001.04.002.06zm-2.97-6.31v4.911c.151-.166.31-.31.476-.421 1.216-.813 2.811-.57 3.568.462.125.172.222.356.292.548h8.132v-2.75c0-.729-.29-1.429-.805-1.945-.516-.515-1.216-.805-1.945-.805zm-1.5 0h-4.782c-.729 0-1.429.29-1.945.805-.515.516-.805 1.216-.805 1.945v2.75h3.132c.07-.192.167-.376.292-.548.757-1.032 2.352-1.275 3.568-.462.19.127.371.297.54.495z" />
      `;

      // Create span for gift card quantity
      const giftcardQuantitySpan = document.createElement("span");
      giftcardQuantitySpan.setAttribute("aria-label", t("giftCardQuantity")); // Alt text for span
      const calculateGiftcardQuantity = () => {
          const selectedCurrency = dropdown.value;
          const giftcardQuantity = calculations.calculateGiftCardQuantity(totalPoints, selectedCurrency);
          giftcardQuantitySpan.textContent = t("totalGiftCards", { quantity: giftcardQuantity });
      };

        calculatePointValue();
        
      // Append SVG and span to the container
      giftcardQuantityContainer.appendChild(giftcardIcon);
      giftcardQuantityContainer.appendChild(giftcardQuantitySpan);

      // Add container to pointsInfo
      pointsInfo.appendChild(giftcardQuantityContainer);

      // Update gift card quantity dynamically
      dropdown.addEventListener("change", calculateGiftcardQuantity);
      calculateGiftcardQuantity();

        //pointsInfo.appendChild(pointValueSpan);
        //pointsInfo.appendChild(dropdown);
        pointsInfoContainer.appendChild(breakLine);
        pointsInfoContainer.appendChild(pointsInfo);

        // pointsProgress
const pointsProgress = document.createElement("div");
pointsProgress.id = "pointsProgress";

// Check for abbreviated numbers in the required spans
const modelStatsContainer = document.querySelector(".MuiStack-root.mw-css-17btsv6");
const childElements = modelStatsContainer?.querySelectorAll(".MuiStack-root.mw-css-5kaps");
let hasAbbreviatedNumbers = false;

if (childElements?.length >= 3) {
    const secondChildSpan = childElements[1].querySelector("span");
    const thirdChildSpan = childElements[2].querySelector("span");

    const isAbbreviated = (span) => span && /[kKmMbB]$/.test(span.textContent.trim());
    if (isAbbreviated(secondChildSpan) && isAbbreviated(thirdChildSpan)) {
        hasAbbreviatedNumbers = true;
    }
}

if (hasAbbreviatedNumbers) {
    const progressBarContainer = document.createElement("div");
    progressBarContainer.className = "progress-bar-container";
    progressBarContainer.style.marginTop = "14px";
    progressBarContainer.style.marginBottom = "10px";

    const progressBar = document.createElement("div");
    progressBar.className = "progress-bar";
    progressBar.style.position = "relative";
    progressBar.style.height = "8px";
    progressBar.style.width = "100%";
    progressBar.style.backgroundColor = "#c9c9c9";
    progressBar.style.borderRadius = "4px";
    progressBar.style.overflow = "hidden";

    const progress = document.createElement("div");
    progress.style.height = "100%";
    progress.style.width = "0%";
    progress.style.backgroundColor = "#6592E0";
    progress.style.borderRadius = "4px 0 0 4px";
    progress.style.transition = 'width 1s ease';


    setTimeout(() => {
        progress.style.width = `100%`;
        }, 50); // Slight delay to ensure smooth animation

    const progressText = document.createElement("span");
    progressText.className = "mw-css-fdowp4";
    progressText.textContent = t("inaccurateDownloads");

    progressBar.appendChild(progress);
    progressBarContainer.appendChild(progressBar);

    pointsProgress.appendChild(progressBarContainer);
    pointsProgress.appendChild(progressText);
} else {
    // Original logic for pointsProgress
    const rewardProgress = calculations.getNextRewardProgress(totalDownloads, isExclusive);

    if (rewardProgress) {
        const progressText = document.createElement("span");
        progressText.className = "mw-css-fdowp4";

        // Helper function to format points
        const formatPoints = (points) => {
            return points % 1 === 0 ? points.toFixed(0) : points.toFixed(2);
        };

        // Update progressText to use the formatted points
        progressText.textContent = t(rewardProgress.downloadsNeeded === 1 ? "modelOneDownloadAway" : "modelManyDownloadsAway", {
            downloads: rewardProgress.downloadsNeeded,
            points: formatPoints(rewardProgress.adjustedPointsPerDownload)
        });

        const progressBarContainer = document.createElement("div");
        progressBarContainer.className = "progress-bar-container";
        progressBarContainer.style.marginTop = "14px";
        progressBarContainer.style.marginBottom = "10px";

        const progressBar = document.createElement("div");
        progressBar.className = "progress-bar";
        progressBar.style.position = "relative";
        progressBar.style.height = "8px";
        progressBar.style.width = "100%";
        progressBar.style.backgroundColor = "#c9c9c9";
        progressBar.style.borderRadius = "4px";
        progressBar.style.overflow = "hidden";

        const progress = document.createElement("div");
        progress.style.height = "100%";
        progress.style.width = `0%`;
        progress.style.backgroundColor = "#6592e0";
        progress.style.borderRadius = "4px 0 0 4px";
        progress.style.transition = 'width 1s ease';

        setTimeout(() => {
        progress.style.width = `${rewardProgress.progressPercentage}%`;
        }, 50); // Slight delay to ensure smooth animation

        progressBar.appendChild(progress);
        progressBarContainer.appendChild(progressBar);

        pointsProgress.appendChild(progressBarContainer);
        pointsProgress.appendChild(progressText);
    } else {
        //console.error("Next milestone not found or has invalid range.");
    }
}

//console.log("Total Downloads:", totalDownloads);
//console.log("Next Milestone:", nextMilestone);
//console.log("total boosts:", totalBoosts);

pointsInfoContainer.appendChild(pointsProgress);
        parentContainer.appendChild(pointsInfoContainer);
    }
}



    //---------------------------------------------------------------------------

    // Function to inject button below the download button area
    function injectButtonInDownloadArea() {
        // Get the current user's avatar
        const loggedInUserAvatar = document.querySelector("div.mw-css-ye72ut img")?.src;
        // Get the model owner's avatar
        const modelOwnerAvatar = document.querySelector("div.mw-css-1q7wnvz img")?.src;

        // Check if both avatars exist and match
        if (!loggedInUserAvatar || !modelOwnerAvatar || loggedInUserAvatar !== modelOwnerAvatar) {
            //console.log("User is not the model owner or avatars not found. Statistics button will not be shown.");
            return;
        }

        const downloadArea = document.querySelector("div.mw-css-19midj6");
        if (downloadArea && !document.querySelector('#download-area-stats-button')) {
            const modelPageMatch = getLocalizedPath().match(/^\/models\/(\d+)/);
            if (!modelPageMatch) return;

            const modelNumber = modelPageMatch[1];
            const statsUrl = localizedPath(`/my/data-overview/model/${modelNumber}`);

            // Create the <hr> element
            const hrElement = document.createElement('hr');
            hrElement.id = 'stats-button-separator';
            hrElement.className = 'mw-css-klobpd';
            hrElement.style = 'margin-top: 10px; opacity: 0.2;'

            // Create the statistics button
            const button = document.createElement('a');
            button.id = 'download-area-stats-button';
            button.href = statsUrl;
            button.textContent = t("viewItemStatistics");
            button.style = `
                display: block; 
                width: 100%; 
                margin-top: 8px;
                padding: 10px 0; 
                background-color: #6592e0;
                color: #ffffff;
                border-radius: 8px;
                text-align: center; 
                text-decoration: none;
                font-size: 16px; 
                font-weight: bold;
                cursor: pointer;
                transition: background-color 0.3s ease;
            `;

            // Add hover effect using event listeners
            button.addEventListener('mouseenter', () => {
                button.style.backgroundColor = '#4b6fad'; // Darker blue on hover
            });
            button.addEventListener('mouseleave', () => {
                button.style.backgroundColor = '#6592e0'; // Original blue
            });

            // Append the <hr> element and button
            downloadArea.appendChild(hrElement);
            downloadArea.appendChild(button);

            //console.log("Statistics button injected successfully.");
        }
    }

    // Function to handle gift card status check feature
function injectGiftCardBlur() {
    const giftCardContainers = document.querySelectorAll("div.MuiBox-root.mw-css-12lckp3");
    let blurredCards = storage.getBlurredGiftCards();

    // Group cards by timestamp
    const timestampGroups = {};
    giftCardContainers.forEach(container => {
        const dateElement = container.querySelector("span.mw-css-vbfmpf");
        if (!dateElement) return;

        const timestamp = dateElement.textContent.trim();
        if (!timestampGroups[timestamp]) {
            timestampGroups[timestamp] = [];
        }
        timestampGroups[timestamp].push(container);
    });

    // Assign unique identifiers and handle blur logic
    Object.entries(timestampGroups).forEach(([timestamp, containers]) => {
        containers.forEach((container, index) => {
            const uniqueIdentifier = `${timestamp}-${index}`;

            // Check if the button already exists
            if (container.querySelector(".gift-card-toggle-button")) return;

            // Create the toggle button
            const toggleButton = document.createElement("button");
            toggleButton.className = "gift-card-toggle-button";
            toggleButton.style = `
                margin-top: 0px;
                padding: 5px;
                background-color: ${storage.isGiftCardBlurred(blurredCards, uniqueIdentifier) ? "#a1a1a1" : "#6592e0"};
                color: #000;
                border: none;
                border-radius: 0px;
                cursor: pointer;
                font-size: 14px;
                display: flex;
                align-items: center;
                justify-content: center;
                width: 40px;
                transition: background-color 0.3s ease;
            `;

            toggleButton.innerHTML = `
            <svg id="Layer_1" enable-background="new 0 0 512 512" height="24" viewBox="0 0 512 512" width="24" xmlns="http://www.w3.org/2000/svg">
                <g id="Layer_2_00000132080199098569258650000012909024675483830706_">
                    <g id="hide">
                        <path d="m502.6 223.3c-41.5-40.6-136.3-119.6-246.6-119.6-25.8.2-51.4 4.2-76 12l36.1 36.1c52.5-22 113 2.7 135 55.2 10.7 25.5 10.7 54.3 0 79.9l56.9 56.9c41.3-24.5 74.3-53.5 94.6-73.4 12.5-12.4 12.5-34.8 0-47.1z"/>
                        <path d="m256 174.7c-5.2 0-10.3.6-15.4 1.6l85.9 85.9c8.5-38.9-16.2-77.4-55.2-85.9-5-1.1-10.1-1.6-15.3-1.6z"/>
                        <path d="m73.5 63.4c-9.6-9.6-25.1-9.6-34.7 0-9.6 9.6-9.6 25.1 0 34.7l57 56.9c-37.5 23.4-67.5 49.9-86.4 68.4-12.6 12.3-12.6 34.7 0 47 41.4 40.5 136.3 119.5 246.6 119.5 22.2-.1 44.3-3.1 65.8-9l67.7 67.7c9.6 9.6 25.1 9.6 34.7 0 9.6-9.6 9.6-25.1 0-34.7zm182.5 286.6c-57 0-103.2-46.2-103.1-103.2 0-10.2 1.5-20.4 4.5-30.2l26.6 26.6c-.1 1.2-.1 2.5-.1 3.7 0 39.8 32.3 72.1 72.1 72.1 1.2 0 2.5 0 3.7-.1l26.6 26.6c-9.8 2.9-20 4.5-30.3 4.5z"/>
                    </g>
                </g>
            </svg>
        `;

            toggleButton.addEventListener('mouseenter', () => {
                toggleButton.style.backgroundColor = storage.isGiftCardBlurred(blurredCards, uniqueIdentifier) ? '#4b6fad' : '#4b6fad'; // Darker color on hover
            });
            toggleButton.addEventListener('mouseleave', () => {
                toggleButton.style.backgroundColor = storage.isGiftCardBlurred(blurredCards, uniqueIdentifier) ? '#a1a1a1' : '#6592e0'; // Original color
            });

            // Reapply blur to the card if it is in the blurredCards list
            if (storage.isGiftCardBlurred(blurredCards, uniqueIdentifier)) {
                container.style.filter = "grayscale(100%) blur(3px)";
                toggleButton.style.backgroundColor = "#a1a1a1"; // Ensure correct button state
            }

            // Add event listener for the toggle button
            toggleButton.addEventListener("click", () => {
                const nextBlurredCards = storage.toggleGiftCardBlur(blurredCards, uniqueIdentifier);
                const isNowBlurred = storage.isGiftCardBlurred(nextBlurredCards, uniqueIdentifier);

                if (isNowBlurred) {
                    // Blur the card
                    container.style.filter = "grayscale(100%) blur(3px)";
                    toggleButton.style.backgroundColor = "#a1a1a1";
                } else {
                    // Unblur the card
                    container.style.filter = "none";
                    toggleButton.style.backgroundColor = "#6592e0";
                }

                blurredCards = nextBlurredCards;
                storage.setBlurredGiftCards(blurredCards); // Save state
            });

            // Append the toggle button as the first child
            container.insertBefore(toggleButton, container.firstChild);
        });
    });
}


//-----------------------------------------------------------------------------------------

function injectAdvancedCommentFilters() {
    function injectFilters() {
        const targetButtons = document.querySelectorAll(
            ".MuiButtonBase-root.MuiButton-root.MuiButton-text.MuiButton-textPrimary.MuiButton-sizeMedium.MuiButton-textSizeMedium.MuiButton-colorPrimary.MuiButton-root.MuiButton-text.MuiButton-textPrimary.MuiButton-sizeMedium.MuiButton-textSizeMedium.MuiButton-colorPrimary.mw-css-irl3vw"
        );

        const targetButton = Array.from(targetButtons).find(
            (button) => textMatchesMessageList(button.textContent, "mostRepliesTexts")
        );

        if (targetButton && !document.querySelector("#advanced-filters-dropdown")) {
            const dropdownContainer = document.createElement("div");
            dropdownContainer.id = "advanced-filters-dropdown";
            dropdownContainer.style = `
                position: relative;
                margin-bottom: 15px;
            `;

            const toggleButton = document.createElement("button");
            toggleButton.id = "advanced-filters-toggle";
            toggleButton.textContent = t("advancedFiltersClosed");
            toggleButton.className = 'MuiButtonBase-root MuiButton-root MuiButton-text MuiButton-textPrimary MuiButton-sizeMedium MuiButton-textSizeMedium MuiButton-colorPrimary MuiButton-root MuiButton-text MuiButton-textPrimary MuiButton-sizeMedium MuiButton-textSizeMedium MuiButton-colorPrimary mw-css-irl3vw';

            const referenceElement = document.querySelector('.mw-css-1t5zcu7');
            let backgroundColor = '#ffffff'; // Default fallback color

            if (referenceElement) {
                const computedStyle = window.getComputedStyle(referenceElement);
                backgroundColor = computedStyle.backgroundColor; // Get the background color
            }

            const dropdownMenu = document.createElement("div");
            dropdownMenu.id = "advanced-filters-menu";
            dropdownMenu.style = `
                display: none; /* Hidden by default */
                padding: 15px;
                border: 1px solid #ccc;
                background-color: ${backgroundColor};
                box-shadow: 0px 4px 6px rgba(0, 0, 0, 0.1);
                border-radius: 4px;
                margin-top: 5px;
                top: 100%; /* Position directly below the button */
                right: 0; /* Align with the right edge of the parent container */
                z-index: 100; /* Ensure it's rendered above other elements */
                width: max-content; /* Make dropdown width fit its content */
                transition: display 0.3s ease;
            `;

            dropdownMenu.innerHTML = `
                <div style="margin-bottom: 15px;">
                    <h4 style="margin: 0 0 10px;">${t("rating")}</h4>
                    ${[1, 2, 3, 4, 5].map(star => `
                        <label style="display: flex; align-items: center; padding-bottom: 3px;">
                            <input type="checkbox" class="rating-checkbox" data-stars="${star}" style="margin-right: 10px;">
                            ${Array.from({ length: star }).map(() => `
                                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="#FEC90D" class="bi bi-star-fill" viewBox="0 0 16 16">
                                    <path d="M3.612 15.443c-.396.198-.86-.149-.746-.592l.83-4.73L.173 6.765c-.329-.32-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.63.283.95l-3.522 3.356.83 4.73c.114.443-.35.79-.746.592L8 13.187l-4.389 2.256z"/>
                                </svg>`).join("")}
                        </label>
                    `).join("")}
                    <label style="display: flex; align-items: center;">
                        <input type="checkbox" class="rating-checkbox" data-stars="no" style="margin-right: 10px;">
                        <span style="margin-left: 1px;">${t("noRating")}</span>
                    </label>
                </div>
                <div style="margin-bottom: 15px;">
                    <h4 style="margin: 0 0 10px;">${t("commentHas")}</h4>
                    <label><input type="checkbox" id="boosted-checkbox"> ${t("boostedSubmission")}</label><br>
                    <label><input type="checkbox" id="designer-reply-checkbox"> ${t("replyFromAuthor")}</label><br>
                    <label><input type="checkbox" id="no-designer-reply-checkbox"> ${t("noReplyFromAuthor")}</label><br>
                    <label><input type="checkbox" id="has-picture-checkbox"> ${t("pictures")}</label><br>
                    <label><input type="checkbox" id="no-picture-checkbox"> ${t("noPictures")}</label>
                </div>
                <div>
                    <button id="load-all-comments-button" style="
                        padding: 10px 20px;
                        background-color: #6592e0;
                        color: #fff;
                        border: none;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 14px;
                        font-weight: bold;
                        transition: background-color 0.3s ease;
                    ">${t("loadAllComments")}</button>
                <br>
                <p><em>${t("loadAllCommentsNote")}</em></p>
                </div>
            `;

            toggleButton.addEventListener("click", () => {
                const isHidden = dropdownMenu.style.display === "none";
                dropdownMenu.style.display = isHidden ? "block" : "none";
                toggleButton.textContent = isHidden ? t("advancedFiltersOpen") : t("advancedFiltersClosed"); // Change arrow direction
            });

            dropdownContainer.appendChild(toggleButton);
            dropdownContainer.appendChild(dropdownMenu);

            targetButton.insertAdjacentElement("afterend", dropdownContainer);

            const checkboxes = dropdownMenu.querySelectorAll("input[type='checkbox']");
            checkboxes.forEach(checkbox => {
                checkbox.addEventListener("change", () => {
                    const selectedStars = [...checkboxes]
                        .filter(cb => cb.classList.contains("rating-checkbox") && cb.checked)
                        .map(cb => cb.getAttribute("data-stars"));

                    const isBoostedChecked = document.querySelector("#boosted-checkbox").checked;
                    const isDesignerRepliedChecked = document.querySelector("#designer-reply-checkbox").checked;
                    const isNoDesignerRepliedChecked = document.querySelector("#no-designer-reply-checkbox").checked;
                    const hasPictureChecked = document.querySelector("#has-picture-checkbox").checked;
                    const noPictureChecked = document.querySelector("#no-picture-checkbox").checked;

                    filterComments(selectedStars, isBoostedChecked, isDesignerRepliedChecked, isNoDesignerRepliedChecked, hasPictureChecked, noPictureChecked);
                    updateDropdownMenuPosition();
                });
            });

        function updateDropdownMenuPosition() {
    // Refine the commentsContainer to ensure it is a child of portal-css-ew0ove
    const commentsContainer = document.querySelector(".mw-css-ew0ove .mw-css-1n7gm0j");
    const allComments = document.querySelectorAll(".mw-css-1n7gm0j .mw-css-15i9x3x");
    const allReplies = document.querySelectorAll(".mw-css-1n7gm0j .mw-css-1ehjd6o");
    const onlyNoMore = document.querySelectorAll (".mw-css-ew0ove .mw-css-10p2xez");

    /*if (commentsContainer) {
        dropdownMenu.style.position = "absolute";
        console.log("comments there, set to absolute");*/
    /*} else */if (
        allComments.length > 0 &&
        allReplies.length > 0 &&
        Array.from(allComments).every((comment) => comment.style.display === "none") &&
        Array.from(allReplies).every((reply) => reply.style.display === "none") 
    ) {
        dropdownMenu.style.position = "static";
        //console.log("comments set to hidden, set to static");
    } else if (allComments.length > 0) {
        dropdownMenu.style.position = "absolute";
        //console.log("comment containers detected, set to absolute");
    } else if (onlyNoMore.length > 0) {
        dropdownMenu.style.position = "static";
        //console.log("only no more text, set to static");
    } else {
        dropdownMenu.style.position = "static";
        //console.log("comments gone, set to static");
    }
    }


            // Monitor checkboxes for changes and update position

            // Initial check when the menu is injected
            updateDropdownMenuPosition();

        // Add functionality for "Load All Comments" button
        const loadAllButton = document.querySelector("#load-all-comments-button");
    loadAllButton.addEventListener("click", async () => {
    //console.log("Load All Comments button clicked.");

    // Create a pop-up overlay
    const loadingOverlay = document.createElement("div");
    loadingOverlay.id = "loading-overlay";
    loadingOverlay.style = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background-color: rgba(0, 0, 0, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1000;
    `;

    const loadingMessage = document.createElement("div");
    loadingMessage.style = `
        background-color: ${backgroundColor};
        padding: 20px;
        border-radius: 8px;
        box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
        text-align: center;
    `;
    loadingMessage.innerHTML = `
        <p>${t("loadingComments")}</p>
        <button id="stop-loading-button" style="
            margin-top: 10px;
            padding: 10px 20px;
            background-color: #e74c3c;
            color: #fff;
            border: none;
            border-radius: 4px;
            cursor: pointer;
            font-size: 14px;
        ">${t("stop")}</button>
    `;
    loadingOverlay.appendChild(loadingMessage);
    document.body.appendChild(loadingOverlay);

    let stopLoading = false;

    // Handle stop button
    const stopButton = document.querySelector("#stop-loading-button");
    stopButton.addEventListener("click", () => {
        stopLoading = true;
        document.body.removeChild(loadingOverlay);
        //console.log("Loading stopped by user.");
    });

    // Scroll to the bottom of the page while loading comments
    const scrollToBottom = () => {
        return new Promise((resolve) => {
            const interval = setInterval(() => {
                if (stopLoading) {
                    clearInterval(interval);
                    resolve();
                    return;
                }

                window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });

                // Check if "No more" span is detected
                const noMoreSpan = document.querySelector("div.mw-css-w9o6af div.mw-css-1pd9bbn span"); //FIXED
                if (noMoreSpan && textIncludesMessageKeyword(noMoreSpan.textContent, "noMoreCommentsKeywords")) {
                    //console.log("No more comments indicator detected. Stopping.");
                    clearInterval(interval);
                    resolve();
                }
            }, 500); // Scroll every 500ms
        });
    };

    // Start loading comments and scrolling
    await scrollToBottom();

    if (!stopLoading) {
        // Scroll back to the top of the comment section
        const commentSection = document.querySelector(".tab-anchor.js-comment-and-rating.mw-css-1t5zcu7"); //FIXED
        if (commentSection) {
            commentSection.scrollIntoView({ behavior: "smooth" });
           //console.log("Returned to the top of the comment section.");
        } else {
            //console.warn("Comment section not found. Unable to scroll to the top.");
        }

        // Update button text when done
        loadAllButton.textContent = t("allCommentsLoaded");
        loadAllButton.style.cursor = "default"; // Disable pointer cursor
        loadAllButton.disabled = true; // Disable the button

        // Remove loading overlay
        document.body.removeChild(loadingOverlay);
    }
    });

        // Add hover effect using event listeners
        loadAllButton.addEventListener("mouseenter", () => {
            if (!loadAllButton.disabled) {
                loadAllButton.style.backgroundColor = "#4b6fad"; // Darker blue on hover
            }
        });
        loadAllButton.addEventListener("mouseleave", () => {
            if (!loadAllButton.disabled) {
                loadAllButton.style.backgroundColor = "#6592e0"; // Original blue
            }
        });





        ;

        //console.log("injectAdvancedCommentFilters: Filters successfully injected.");
    }
}

    // Function to filter comments based on stars, boosted, and designer reply
    function filterComments(stars, isBoostedChecked, isDesignerRepliedChecked, isNoDesignerRepliedChecked, hasPictureChecked, noPictureChecked) {
    const comments = document.querySelectorAll("div.mw-css-15i9x3x"); //FIXED

    if (stars.length === 0 && !isBoostedChecked && !isDesignerRepliedChecked && !isNoDesignerRepliedChecked && !hasPictureChecked && !noPictureChecked) {
        comments.forEach(comment => {
            comment.style.display = ""; // Show parent comments
            const siblingReplies = getSiblingReplies(comment);
            siblingReplies.forEach(reply => reply.style.display = ""); // Show replies
        });
        return;
    }

    comments.forEach(comment => {
        const ratingContainer = comment.querySelector("div.mw-css-ew17yi"); //FIXED
        const isBoosted = comment.querySelector("div.mw-css-yidcll") !== null; //FIXED
        const designerReply = textMatchesMessageList(
            comment.querySelector("div.leftTime.MuiBox-root.mw-css-0 span:nth-of-type(2)")?.textContent,
            "designerReplyTexts"
        ); //FIXED

        const hasPictures = comment.querySelector(
            "div.mw-css-1irg2nl img, div.mw-css-1irg2nl div[class*='img']"
        ) !== null;

        const hasNoRating = !comment.querySelector("div.mw-css-1ewtuu1");

        const starsGiven = ratingContainer
            ? Array.from(ratingContainer.querySelectorAll("svg path"))
                .filter(path => path.getAttribute("fill") === "#FEC90D").length
            : 0;

        const showByStars = stars.length > 0 ? stars.includes(starsGiven.toString()) || (stars.includes("no") && hasNoRating) : true;
        const showByBoosted = isBoostedChecked ? isBoosted : true;
        const showByDesignerReply = isDesignerRepliedChecked ? designerReply : true;
        const showByNoDesignerReply = isNoDesignerRepliedChecked ? !designerReply : true;
        const showByHasPicture = hasPictureChecked ? hasPictures : true;
        const showByNoPicture = noPictureChecked ? !hasPictures : true;

        if (showByStars && showByBoosted && showByDesignerReply && showByNoDesignerReply && showByHasPicture && showByNoPicture) {
            comment.style.display = ""; // Show the comment
            const siblingReplies = getSiblingReplies(comment);
            siblingReplies.forEach(reply => reply.style.display = ""); // Show associated replies
        } else {
            comment.style.display = "none"; // Hide the comment
            const siblingReplies = getSiblingReplies(comment);
            siblingReplies.forEach(reply => reply.style.display = "none"); // Hide associated replies
        }
    });
}

    function getSiblingReplies(comment) {
        const siblings = [];
        let nextElement = comment.nextElementSibling;

        while (
            nextElement && 
            (nextElement.classList.contains("mw-css-1ehjd6o") || nextElement.classList.contains("mw-css-a4h21z"))
        ) {
            siblings.push(nextElement);
            nextElement = nextElement.nextElementSibling;
        }
        return siblings;
    }

    if (!advancedCommentFiltersObserver) {
        advancedCommentFiltersObserver = new MutationObserver(() => {
            injectFilters();
        });

        advancedCommentFiltersObserver.observe(document.body, { childList: true, subtree: true });
    }
    injectFilters();
}



//---------------------------------------------------------------------------------

const primaryCreatorHandle = "@Shuwn_Hsu";

function profileHrefMatchesHandle(href, handle) {
    try {
        const pathname = new URL(href, window.location.origin).pathname.toLowerCase();
        return pathname.split("/").some((segment) => segment === handle.toLowerCase());
    } catch {
        return String(href || "").toLowerCase().includes(handle.toLowerCase());
    }
}

function injectCreatorRecognitionBanner() {
    //console.log("Checking if user is Shuwn Hsu...");

    // Locate the container that identifies the uploader
    const personWrap = document.querySelector("div.person-wrap.mw-css-rdk02k a");

    // Locate the target container for the banner
    const targetContainer = document.querySelector("div.mw-css-vep4zj");
    const existingBanner = document.querySelector("#creator-recognition-banner");

    const referenceElement = document.querySelector('.mw-css-1t5zcu7');
    const referenceElementText = document.querySelector('.title-for-share.translated-text.mw-css-138ahmw');
        let backgroundColor = '#ffffff'; // Default fallback color
        let textColor = '#000'; // Default fallback color

        if (referenceElement) {
            const computedStyle = window.getComputedStyle(referenceElement);
            backgroundColor = computedStyle.backgroundColor; // Get the background color
        }

        if (referenceElementText) {
            const computedStyleText = window.getComputedStyle(referenceElementText);
            textColor = computedStyleText.color || textColor;
        }

    // Check if the user is the primary maintainer.
    if (personWrap && profileHrefMatchesHandle(personWrap.href, primaryCreatorHandle)) {
        //console.log("User is Shuwn Hsu. Injecting banner...");

        if (targetContainer && !existingBanner) {
            // Create the banner element
            const banner = document.createElement("div");
            banner.id = "creator-recognition-banner";
            banner.style = `
                width: 100%;
                background-color: ${backgroundColor};
                color: ${textColor};
                text-align: center;
                border-radius: 12px 12px 12px 12px;
                padding: 10px;
                font-size: 14px;
                font-weight: bold;
                box-shadow: rgba(0, 0, 0, 0.02) 0px 1px 3px 0px, rgba(27, 31, 35, 0.15) 0px 0px 0px 1px;
            `;
            // Use innerHTML to include the line break
            banner.innerHTML = t("creatorRecognition");

            // Inject the banner
            targetContainer.prepend(banner);
        } else if (existingBanner) {
            //console.log("Banner already exists.");
        }
    } else {
        //console.log("User is not Shuwn Hsu. Removing banner if it exists...");

        // Remove the banner if it exists
        if (existingBanner) {
            existingBanner.remove();
            //console.log("Banner removed.");
        }
    }
}

//------------------------------------------------------------------------------------



//--------------------------------------------------------------------------------------

// Function to get 5 random replies
function getRandomReplies(replies, count) {
    const shuffled = replies.slice();
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
        const randomIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
    }
    return shuffled.slice(0, count);
}

const quickReplyContainerSelector = '.mw-css-1is0qkf, .mw-css-l42r9l';
const quickReplyFieldSelector = '[contenteditable="true"], textarea, input[type="text"]';
const quickReplyStyleId = "makerworld-plus-quick-replies-style";
const ELEMENT_NODE = 1;
const DOCUMENT_NODE = 9;
const DOCUMENT_FRAGMENT_NODE = 11;

function isQuickReplyField(field) {
    if (!field?.matches?.(quickReplyFieldSelector) || field.closest('.quick-replies')) return false;
    if (!field.matches('input[type="text"]')) return true;

    const maxLength = Number(field.getAttribute('maxlength') || field.maxLength || 0);
    const placeholder = String(field.getAttribute('placeholder') || "").toLowerCase();
    return maxLength >= 500 || /opinion|comment|reply|意見|意见|留言|評論|评论|回覆|回复/.test(placeholder);
}

function findQuickReplyField(container) {
    return Array.from(container?.querySelectorAll?.(quickReplyFieldSelector) || []).find(isQuickReplyField) || null;
}

function injectQuickReplyStyles() {
    if (document.getElementById(quickReplyStyleId)) return;

    const style = document.createElement("style");
    style.id = quickReplyStyleId;
    style.textContent = `
        .quick-replies {
            align-items: center;
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-bottom: 10px;
            margin-top: 10px;
            max-width: 100%;
        }
        .quick-replies .reply-button {
            background: transparent;
            border: 1px solid #777;
            border-radius: 5px;
            color: inherit;
            cursor: pointer;
            flex: 0 1 auto;
            font: inherit;
            line-height: 1.25;
            max-width: min(240px, 100%);
            overflow-wrap: anywhere;
            padding: 5px 10px;
            white-space: normal;
        }
        .quick-replies .reply-button:hover,
        .quick-replies .refresh-icon:hover {
            border-color: currentColor;
        }
        .quick-replies .refresh-icon {
            align-items: center;
            background: transparent;
            border: 1px solid transparent;
            border-radius: 5px;
            color: inherit;
            cursor: pointer;
            display: inline-flex;
            flex: 0 0 auto;
            height: 28px;
            justify-content: center;
            padding: 5px;
            width: 28px;
        }
    `;
    document.documentElement.appendChild(style);
}

function getQuickReplySearchRoot(node) {
    if (!node) return null;
    if (node.nodeType === ELEMENT_NODE || node.nodeType === DOCUMENT_NODE || node.nodeType === DOCUMENT_FRAGMENT_NODE) return node;
    return node.parentElement || null;
}

function findQuickReplyButtonContainer(container) {
    if (!container?.querySelector) return null;

    const knownContainer = container.querySelector('.mw-css-unuab2') || container.querySelector('.comment-post-button')?.parentElement;
    if (knownContainer) return knownContainer;

    const actionButton = Array.from(container.querySelectorAll('button'))
        .reverse()
        .find(button => !button.closest('.quick-replies') && !button.closest('.form_box'));
    return actionButton?.parentElement || null;
}

function findQuickReplyFormContainer(formBox) {
    if (!formBox?.closest) return null;

    const legacyContainer = formBox.closest(quickReplyContainerSelector);
    if (legacyContainer) return legacyContainer;

    let container = formBox.parentElement;
    while (container && container !== document.body) {
        if ((container.querySelector('.form_box') || findQuickReplyField(container)) && findQuickReplyButtonContainer(container)) {
            return container;
        }
        container = container.parentElement;
    }

    return null;
}

function collectQuickReplyContainers(root) {
    const searchRoot = getQuickReplySearchRoot(root);
    if (!searchRoot) return [];

    const containers = new Set();
    const legacyContainers = [];
    const formBoxes = [];

    if (searchRoot.nodeType === ELEMENT_NODE) {
        if (searchRoot.matches?.(quickReplyContainerSelector)) legacyContainers.push(searchRoot);
        if (searchRoot.matches?.('.form_box')) formBoxes.push(searchRoot);
        if (isQuickReplyField(searchRoot)) formBoxes.push(searchRoot.closest('.form_box') || searchRoot);
    }

    searchRoot.querySelectorAll?.(quickReplyContainerSelector).forEach(container => legacyContainers.push(container));
    searchRoot.querySelectorAll?.('.form_box').forEach(formBox => formBoxes.push(formBox));
    searchRoot.querySelectorAll?.(quickReplyFieldSelector).forEach(field => {
        if (isQuickReplyField(field)) formBoxes.push(field.closest('.form_box') || field);
    });

    legacyContainers.forEach(container => {
        if (container.querySelector('.form_box') && findQuickReplyButtonContainer(container)) containers.add(container);
    });

    formBoxes.filter(Boolean).forEach(formBox => {
        const container = findQuickReplyFormContainer(formBox);
        if (container) containers.add(container);
    });

    return [...containers];
}

function getQuickReplyFormContainer(quickRepliesDiv) {
    return quickRepliesDiv.closest('[data-makerworld-plus-quick-reply-container="true"]') || quickRepliesDiv.closest(quickReplyContainerSelector);
}

// Function to refresh quick replies
function refreshQuickReplies(quickRepliesDiv) {
    // Remove all reply buttons except the refresh icon
    quickRepliesDiv.querySelectorAll('button.reply-button').forEach(button => button.remove());

    // Get 5 new random replies
    const randomReplies = getRandomReplies(i18n.list("quickReplies"), 5);

    // Add new reply buttons
    randomReplies.forEach(reply => {
        const replyButton = document.createElement('button');
        replyButton.className = 'reply-button';
        replyButton.textContent = reply;

        replyButton.addEventListener('click', (event) => {
            event.preventDefault(); // Prevent the default button behavior
            try {
                const formContainer = getQuickReplyFormContainer(quickRepliesDiv);
                const editableBox = findQuickReplyField(formContainer);
                if (editableBox) {
                    if (editableBox.matches?.('textarea, input')) editableBox.value = reply;
                    else editableBox.textContent = reply;

                    // Mimic STAGE 3 behavior
                    const placeholderSpan = editableBox.closest('.form_box')?.querySelector('.mw-css-gjyr9l');
                    if (placeholderSpan) {
                        placeholderSpan.style.display = 'none';
                    }

                    const replyBtn = formContainer?.querySelector('.comment-post-button') ||
                        Array.from(formContainer?.querySelectorAll('button') || []).reverse().find(button => !button.closest('.quick-replies'));
                    if (replyBtn) {
                        editableBox.focus();

                        const inputEvent = new InputEvent('input', { bubbles: true });
                        editableBox.dispatchEvent(inputEvent);

                        replyBtn.disabled = false;
                        replyBtn.classList.remove('Mui-disabled');
                    }
                }
            } catch (error) {
                //console.error("Error processing quick reply:", error);
            }
        });

        quickRepliesDiv.appendChild(replyButton);
    });
}

function injectQuickRepliesIntoContainer(container) {
    if (!container?.querySelector) return;
    injectQuickReplyStyles();

    const editableBox = findQuickReplyField(container);
    const replyContainer = container.querySelector('.form_box') || editableBox?.parentElement;
    const buttonContainer = findQuickReplyButtonContainer(container);

    if (!replyContainer || !buttonContainer || !buttonContainer.parentNode) return;
    if (container.querySelector('.quick-replies')) return;

    container.dataset.makerworldPlusQuickReplyContainer = "true";

    const quickRepliesDiv = document.createElement('div');
    quickRepliesDiv.className = 'quick-replies';

    // Get text color from the reference element outside the node
    const referenceElementText = document.querySelector('.mw-css-6yxps5');
    let refreshIconColour = '#000'; // Default fallback color
    if (referenceElementText && window.getComputedStyle) {
        const computedStyleText = window.getComputedStyle(referenceElementText);
        refreshIconColour = computedStyleText.color || refreshIconColour;
    }

    // Create refresh icon
    const refreshIcon = document.createElement('button');
    refreshIcon.className = 'refresh-icon';
    refreshIcon.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 438.542 438.542" fill="currentColor">
            <path d="M427.408,19.697c-7.803-3.23-14.463-1.902-19.986,3.999l-37.116,36.834C349.94,41.305,326.672,26.412,300.5,15.848
            C274.328,5.285,247.251,0.003,219.271,0.003c-29.692,0-58.052,5.808-85.08,17.417c-27.03,11.61-50.347,27.215-69.951,46.82
            c-19.605,19.607-35.214,42.921-46.824,69.949C5.807,161.219,0,189.575,0,219.271c0,29.687,5.807,58.05,17.417,85.079
            c11.613,27.031,27.218,50.347,46.824,69.952c19.604,19.599,42.921,35.207,69.951,46.818c27.028,11.611,55.388,17.419,85.08,17.419
            c32.736,0,63.865-6.899,93.363-20.7c29.5-13.795,54.625-33.26,75.377-58.386c1.52-1.903,2.234-4.045,2.136-6.424
            c-0.089-2.378-0.999-4.329-2.711-5.852l-39.108-39.399c-2.101-1.711-4.473-2.566-7.139-2.566c-3.045,0.38-5.232,1.526-6.566,3.429
            c-13.895,18.086-30.93,32.072-51.107,41.977c-20.173,9.894-41.586,14.839-64.237,14.839c-19.792,0-38.684-3.854-56.671-11.564
            c-17.989-7.706-33.551-18.127-46.682-31.261c-13.13-13.135-23.551-28.691-31.261-46.682c-7.708-17.987-11.563-36.874-11.563-56.671
            c0-19.795,3.858-38.691,11.563-56.674c7.707-17.985,18.127-33.547,31.261-46.678c13.135-13.134,28.693-23.555,46.682-31.265
            c17.983-7.707,36.879-11.563,56.671-11.563c38.259,0,71.475,13.039,99.646,39.116l-39.409,39.394
            c-5.903,5.711-7.231,12.279-4.001,19.701c3.241,7.614,8.856,11.42,16.854,11.42h127.906c4.949,0,9.23-1.807,12.848-5.424
            c3.613-3.616,5.42-7.898,5.42-12.847V36.55C438.542,28.558,434.84,22.943,427.408,19.697z"/>
        </svg>`;
    refreshIcon.style.color = refreshIconColour;

    refreshIcon.addEventListener('click', (event) => {
        event.preventDefault();
        refreshQuickReplies(quickRepliesDiv);
    });

    quickRepliesDiv.appendChild(refreshIcon);
    refreshQuickReplies(quickRepliesDiv);
    buttonContainer.parentNode.insertBefore(quickRepliesDiv, buttonContainer);
}

function scanQuickReplyContainers(root) {
    collectQuickReplyContainers(root).forEach(injectQuickRepliesIntoContainer);
}

// Function to inject the quick replies container
function injectQuickReplies() {
    if (!document.body) return;

    scanQuickReplyContainers(document.body);
    if (quickRepliesObserver) return;

    // Wait for the dynamically loaded container to appear
    quickRepliesObserver = new MutationObserver(mutations => {
        mutations.forEach(mutation => {
            if (mutation.addedNodes) {
                mutation.addedNodes.forEach(node => {
                    scanQuickReplyContainers(node);
                });
            }
        });
    });

    // Start observing for changes
    quickRepliesObserver.observe(document.body, { childList: true, subtree: true });
}

//------------------------------------------------------------------------------------

function injectGoToModelPage() {
    // Identify the breadcrumb container using its class
    const breadcrumbContainer = document.querySelector(".mw-css-1u26haz");

    if (breadcrumbContainer) {
        // Check if the "Go to model page" link already exists
        const existingLink = breadcrumbContainer.querySelector("a[href*='/models/']");
        if (existingLink) {
            //console.log("Go to model page link already exists. Skipping injection.");
            return; // Exit if the link is already present
        }

        // Extract the MODELNUMBER from the current URL
        const currentUrl = window.location.href;
        const modelNumberMatch = currentUrl.match(/model\/(\d+)/);
        if (modelNumberMatch) {
            const modelNumber = modelNumberMatch[1];

            // Create the grey line span
            const greyLineSpan = document.createElement("span");
            greyLineSpan.className = "grey line";
            greyLineSpan.style.color = "#6592e0";
            greyLineSpan.textContent = " - ";

            // Create the "Go to model page" link
            const modelPageLink = document.createElement("a");
            modelPageLink.textContent = t("goToModelPage");
            modelPageLink.href = localizedAbsolute(`/models/${modelNumber}`);
            modelPageLink.style.color = "#6592e0";
            modelPageLink.style.textDecoration = "none";

            // Append the new elements to the breadcrumb container
            breadcrumbContainer.appendChild(greyLineSpan);
            breadcrumbContainer.appendChild(modelPageLink);

            // Add hover effect using event listeners
            modelPageLink.addEventListener("mouseenter", () => {
                modelPageLink.style.color = "#4b6fad"; // Darker blue on hover
            });
            modelPageLink.addEventListener("mouseleave", () => {
                modelPageLink.style.color = "#6592e0"; // Original blue
            });
        }
    }
}

//------------------------------------------------------------------------------------

function giftCardProgress() {

    // Get the user's current points
    const pointsContainer = document.querySelector('.mw-css-1gjjkf7 .mw-css-yyek0l');
    if (!pointsContainer) {
        //console.error("Could not find user's points container.");
        return;
    }
    const userPoints = parseInt(pointsContainer.textContent.trim().replace(/,/g, ''));
    if (isNaN(userPoints)) {
        //console.error("Invalid user points value.");
        return;
    }

    // Find the gift card redemption container
    const redemptionContainers = document.querySelectorAll('.MuiBox-root.mw-css-1np7691');
    let giftCardContainer = null;
    let requiredPoints = null;

    redemptionContainers.forEach(container => {
        const titleElement = container.querySelector('.mw-css-ulhs3m h3');
        const descriptionElement = container.querySelector('.mw-css-ulhs3m p');

        if (titleElement && descriptionElement && (
            textIncludesMessageKeyword(titleElement.textContent, "giftCardKeywords") ||
            textIncludesMessageKeyword(descriptionElement.textContent, "giftCardKeywords")
        )) {
            giftCardContainer = container;

            // Extract the required points
            const pointsElement = container.querySelector('.mw-css-1n6lka9 .mw-css-12k9rnt .mw-css-1qenou9');
            if (pointsElement) {
                requiredPoints = parseInt(pointsElement.textContent.trim().replace(/,/g, ''));
            }
        }
    });

    if (!giftCardContainer || requiredPoints === null || isNaN(requiredPoints)) {
        //console.error("Could not find a valid gift card redemption container or required points.");
        return;
    }

    // Watch for changes in the required points value
    const pointsElement = giftCardContainer.querySelector('.mw-css-1n6lka9 .mw-css-12k9rnt .mw-css-1qenou9');
    if (!pointsElement) return;

    const observer = new MutationObserver(() => {
        const updatedRequiredPoints = parseInt(pointsElement.textContent.trim().replace(/,/g, ''));
        if (!isNaN(updatedRequiredPoints) && updatedRequiredPoints !== requiredPoints) {
            requiredPoints = updatedRequiredPoints;
            updateProgressBar();
        }
    });

    observer.observe(pointsElement, { childList: true, characterData: true, subtree: true });

    // Function to update the progress bar
    function updateProgressBar() {
        const progressState = calculations.calculateGiftCardProgress(userPoints, requiredPoints);
        if (!progressState) return;

        const { pointsLeft, progressPercentage } = progressState;

        // Find or create the progress bar container
        const progressBarParent = document.querySelector('.MuiBox-root.mw-css-1a40nq7');
        if (!progressBarParent) {
            return;
        }

        // Clear any existing progress bar
        let existingProgressBar = progressBarParent.querySelector('#pointProgressBar');
        if (existingProgressBar) {
            existingProgressBar.remove();
        }

        // Create the progress bar container
        const progressBarContainer = document.createElement('div');
        progressBarContainer.id = 'pointProgressBar';

        // Create the text element
        const progressText = document.createElement('div');
        progressText.className = 'mw-css-1j4wcu1';
        progressText.textContent = t("pointsTillNextGiftCard", { points: pointsLeft > 0 ? pointsLeft : 0 });
        progressText.style.marginTop = '8px';

        // Create the progress bar element
        const progressBar = document.createElement('div');
        progressBar.style.position = 'relative';
        progressBar.style.width = '100%';
        progressBar.style.height = '6px';
        progressBar.style.backgroundColor = '#e0e0e0';
        progressBar.style.borderRadius = '5px';
        progressBar.style.marginTop = '5px';
        
        const progressBarFill = document.createElement('div');
        progressBarFill.style.position = 'absolute';
        progressBarFill.style.height = '100%';
        progressBarFill.style.width = `0%`;
        progressBarFill.style.backgroundColor = '#FED000';
        progressBarFill.style.borderRadius = '5px';
        progressBarFill.style.transition = 'width 1s ease';

        progressBar.appendChild(progressBarFill);

        // Inject elements
        progressBarContainer.appendChild(progressBar);
        progressBarParent.appendChild(progressBarContainer);
        progressBarContainer.appendChild(progressText);

        setTimeout(() => {
        progressBarFill.style.width = `${progressPercentage}%`;
        }, 50); // Slight delay to ensure smooth animation

        // Adjust margin-top of mw-css-um0su7
        const marginContainer = progressBarParent.querySelector('.mw-css-um0su7');
        if (marginContainer) {
            marginContainer.style.marginTop = '50px';
        }
    }

    // Initial progress bar rendering
    updateProgressBar();
    return () => observer.disconnect();
}

//-------------------------------------------------------------------------------------

    // Function to handle URL changes and wait for content to load
    function handleURLChange() {
        if (currentURL !== window.location.href) {
            currentURL = window.location.href; // Update current URL
            const localizedRoute = getLocalizedPath();
            const searchParams = new URLSearchParams(window.location.search);
            const route = routing.detectRoute(localizedRoute, searchParams);
            //console.log("URL changed to:", currentURL);

            // Stop route-specific timers and observers before starting the next route.
            routeController.stopActiveRoute();

            // Remove the old button and filters to avoid stale data
            const oldButton = document.querySelector('#download-area-stats-button');
            const oldFilters = document.querySelector('#advanced-filters-dropdown');
            if (oldButton) {
                oldButton.remove();
                const oldHr = document.querySelector('#stats-button-separator');
                if (oldHr) oldHr.remove();
            }
            if (oldFilters) oldFilters.remove();

            // Check if the current page is a model page
            if (route.type === PAGE_TYPES.MODEL) {
                //console.log("Model page detected. Injecting features...");

                routeController.startPolling(route.type, () => {
                    injectTotalDownloads(); // Update total downloads
                    injectButtonInDownloadArea(); // Inject statistics button
                    injectAdvancedCommentFilters(); // Inject advanced comment filters
                    injectCreatorRecognitionBanner();
                    injectQuickReplies();
                    //bomProgress();
                }, 500); // Check every 500ms
                routeController.registerCleanup(disconnectModelObservers);
            } else if (route.type === PAGE_TYPES.REDEEM_HISTORY) {
                //console.log("Gift card redemption page detected. Managing gift card blur...");

                routeController.startPolling(route.type, () => {
                    injectGiftCardBlur(); // Inject gift card blur feature
                }, 500); // Check every 500ms
            } else if (route.type === PAGE_TYPES.ANALYTICS_MODEL) {
                //console.log("Analytics page detected. Inserting go to model link...");
                routeController.runOnce(route.type, injectGoToModelPage); // Call the function directly
            } else if (route.type === PAGE_TYPES.POINTS) {
                //console.log("points page detected. executing giftcard progress...");
                routeController.runOnce(route.type, giftCardProgress); // Call the function directly
            } else if (route.type === PAGE_TYPES.NOTIFICATION_COMMENTS) {
                routeController.startPolling(route.type, injectQuickReplies, 500);
                routeController.registerCleanup(disconnectModelObservers);
            } else if (route.type === PAGE_TYPES.USER_UPLOAD) { 
            //console.log("UserPage detected");
            routeController.startPolling(route.type, () => {
                injectTotalDownloadsUserpage();
            }, 500); // Check every 500ms
            }
             else {
                        //console.log("Unsupported page type. Skipping injections.");
                        routeController.runOnce(route.type);
            }
        }
    }

// Start observing URL changes
const observer = new MutationObserver(handleURLChange);
observer.observe(document.body, { childList: true, subtree: true });
startPreferenceColonFix();

// Initial run
handleURLChange();

})();
