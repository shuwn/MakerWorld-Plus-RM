(function (global) {
    const pointMilestones = [
        { range: [1, 50], pointsPerDownload: 15, downloadsPerPoint: 10 },
        { range: [51, 500], pointsPerDownload: 12, downloadsPerPoint: 25 },
        { range: [501, 1000], pointsPerDownload: 20, downloadsPerPoint: 50 },
        { range: [1001, Infinity], pointsPerDownload: 30, downloadsPerPoint: 100 }
    ];

    const currencyData = {
        US: { symbol: "$", valuePerPoint: 40 / 490, giftcardPrice: 490 },
        EU: { symbol: "€", valuePerPoint: 40 / 524, giftcardPrice: 524 },
        UK: { symbol: "£", valuePerPoint: 35 / 535, giftcardPrice: 535 },
        CA: { symbol: "CA$", valuePerPoint: 55 / 504, giftcardPrice: 504 },
        AU: { symbol: "A$", valuePerPoint: 65 / 511, giftcardPrice: 511 },
        JP: { symbol: "¥", valuePerPoint: 5300 / 502, giftcardPrice: 502 },
        KR: { symbol: "₩", valuePerPoint: 58000 / 490, giftcardPrice: 490 }
    };

    function parseAbbreviatedNumber(text) {
        if (!text) return 0;

        const normalized = String(text).trim().toLowerCase().replace(/,/g, "");
        const value = parseFloat(normalized);
        if (!Number.isFinite(value)) return 0;

        if (normalized.endsWith("k")) return value * 1000;
        if (normalized.endsWith("m")) return value * 1000000;
        if (normalized.endsWith("b")) return value * 1000000000;

        return value;
    }

    function isAbbreviated(text) {
        return /[kmb]$/i.test(String(text || "").trim());
    }

    function calculateTotalDownloads(downloadsText, makesText) {
        const downloads = parseAbbreviatedNumber(downloadsText);
        const makes = parseAbbreviatedNumber(makesText);

        return {
            downloads,
            makes,
            isApproximate: isAbbreviated(downloadsText) || isAbbreviated(makesText),
            totalDownloads: downloads + makes * 2
        };
    }

    function calculateDownloadPoints(totalDownloads) {
        const numericDownloads = parseAbbreviatedNumber(totalDownloads);
        let downloadPoints = 0;

        for (const milestone of pointMilestones) {
            const [min, max] = milestone.range;
            if (numericDownloads >= min) {
                const applicableDownloads = Math.min(numericDownloads, max) - min + 1;
                downloadPoints += applicableDownloads * (milestone.pointsPerDownload / milestone.downloadsPerPoint);
            }
        }

        return downloadPoints;
    }

    function calculateTotalPoints(totalDownloads, totalBoosts = 0, isExclusive = false) {
        const boostPoints = parseAbbreviatedNumber(totalBoosts) * 12;
        const multiplier = isExclusive ? 1.25 : 1;
        return (calculateDownloadPoints(totalDownloads) + boostPoints) * multiplier;
    }

    function getNextRewardProgress(totalDownloads, isExclusive = false) {
        const numericDownloads = parseAbbreviatedNumber(totalDownloads);
        const nextMilestone = pointMilestones.find((milestone) => numericDownloads < milestone.range[1]);
        if (!nextMilestone) return null;

        const { range, downloadsPerPoint, pointsPerDownload } = nextMilestone;
        const adjustedPointsPerDownload = isExclusive ? pointsPerDownload * 1.25 : pointsPerDownload;
        const downloadsInCurrentMilestone = numericDownloads - range[0] + 1;
        const isAtPointThreshold = downloadsInCurrentMilestone % downloadsPerPoint === 0;
        const downloadsNeeded = isAtPointThreshold
            ? downloadsPerPoint
            : downloadsPerPoint - (downloadsInCurrentMilestone % downloadsPerPoint || downloadsPerPoint);
        const progressPercentage = isAtPointThreshold
            ? 0
            : ((downloadsPerPoint - downloadsNeeded) / downloadsPerPoint) * 100;

        return {
            adjustedPointsPerDownload,
            downloadsNeeded,
            progressPercentage
        };
    }

    function calculatePointValue(totalPoints, currency) {
        const data = currencyData[currency] || currencyData.US;
        return (parseAbbreviatedNumber(totalPoints) * data.valuePerPoint).toFixed(2);
    }

    function calculateGiftCardQuantity(totalPoints, currency) {
        const data = currencyData[currency] || currencyData.US;
        return (parseAbbreviatedNumber(totalPoints) / data.giftcardPrice).toFixed(2);
    }

    function calculateGiftCardProgress(userPoints, requiredPoints) {
        const numericUserPoints = parseAbbreviatedNumber(userPoints);
        const numericRequiredPoints = parseAbbreviatedNumber(requiredPoints);
        if (numericRequiredPoints <= 0) return null;

        if (numericUserPoints >= numericRequiredPoints) {
            const nextGiftCardThreshold = Math.ceil(numericUserPoints / numericRequiredPoints) * numericRequiredPoints;
            return {
                pointsLeft: nextGiftCardThreshold - numericUserPoints,
                progressPercentage: ((numericUserPoints % numericRequiredPoints) / numericRequiredPoints) * 100
            };
        }

        return {
            pointsLeft: numericRequiredPoints - numericUserPoints,
            progressPercentage: Math.min((numericUserPoints / numericRequiredPoints) * 100, 100)
        };
    }

    global.MakerWorldPlusCalculations = {
        calculateDownloadPoints,
        calculateGiftCardProgress,
        calculateGiftCardQuantity,
        calculatePointValue,
        calculateTotalDownloads,
        calculateTotalPoints,
        currencyData,
        getNextRewardProgress,
        isAbbreviated,
        parseAbbreviatedNumber,
        pointMilestones
    };
})(globalThis);
