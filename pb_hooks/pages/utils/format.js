const { DEFAULT_BASE_URL } = require("./constants.js");

function getBaseUrl() {
    let raw = "";
    try {
        if (typeof process !== "undefined" && process?.env?.BASE_URL) {
            raw = process.env.BASE_URL;
        }
    } catch (_) {}
    if (!raw && typeof $app !== "undefined" && $app?.settings) {
        try {
            raw = $app.settings()?.meta?.appUrl || "";
        } catch (_) {}
    }
    const clean = String(raw || DEFAULT_BASE_URL).trim().replace(/\/+$/, "");
    return clean || DEFAULT_BASE_URL;
}

function getRequestOrigin(api) {
    try {
        const headers = typeof api?.request?.headers === "function" ? api.request.headers() : api?.request?.headers || {};
        const getH = (k) => {
            const found = Object.keys(headers).find((hk) => hk.toLowerCase() === k);
            const val = found ? headers[found] : "";
            return Array.isArray(val) ? val[0] : String(val || "");
        };
        const host = getH("x-forwarded-host").split(",")[0].trim() || getH("host").split(",")[0].trim();
        if (host) {
            const proto = getH("x-forwarded-proto").split(",")[0].trim() || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
            return `${proto}://${host}`;
        }
    } catch (_) {}
    return getBaseUrl();
}

function slugifyTitle(title) {
    return String(title || "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-");
}

function escapeXml(str) {
    return String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

function formatMoney(amount, currencyCode = "usd", locale = "en-US") {
    const num = Number(amount || 0);
    const code = String(currencyCode || "usd").toUpperCase();
    try {
        return new Intl.NumberFormat(locale, {
            style: "currency",
            currency: code,
            minimumFractionDigits: code === "JPY" ? 0 : 2,
            maximumFractionDigits: code === "JPY" ? 0 : 2,
        }).format(num);
    } catch (_) {
        return `${code} ${num.toFixed(2)}`;
    }
}

function getPercentageDiff(original, current) {
    if (!original || original <= 0 || current >= original) return 0;
    return Math.round(((original - current) / original) * 100);
}

function getProductUrl(handle) {
    return `/products/${encodeURIComponent(String(handle || "").trim())}`;
}

function getCollectionUrl(handle) {
    return `/collections/${encodeURIComponent(String(handle || "").trim())}`;
}

function getCategoryUrl(handle) {
    return `/categories/${String(handle || "").trim().replace(/^\/+/, "")}`;
}

module.exports = {
    getBaseUrl,
    getRequestOrigin,
    slugifyTitle,
    escapeXml,
    formatMoney,
    getPercentageDiff,
    getProductUrl,
    getCollectionUrl,
    getCategoryUrl,
};
