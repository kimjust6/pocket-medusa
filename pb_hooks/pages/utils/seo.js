const { SITE_NAME } = require("./constants.js");
const { getBaseUrl } = require("./format.js");

const STATIC_PAGE_METADATA = {
    faq: (baseUrl) => ({
        title: `Frequently Asked Questions (FAQ) | ${SITE_NAME}`,
        ogTitle: `Frequently Asked Questions | ${SITE_NAME}`,
        description: `Frequently asked questions about shipping, returns, and orders at ${SITE_NAME}.`,
        url: `${baseUrl}/faq`,
        siteName: SITE_NAME,
    }),
    privacy: (baseUrl) => ({
        title: `Privacy Policy | ${SITE_NAME}`,
        ogTitle: `Privacy Policy | ${SITE_NAME}`,
        description: `Privacy Policy and data protection details for ${SITE_NAME}.`,
        url: `${baseUrl}/privacy`,
        siteName: SITE_NAME,
    }),
    terms: (baseUrl) => ({
        title: `Terms of Service | ${SITE_NAME}`,
        ogTitle: `Terms of Service | ${SITE_NAME}`,
        description: `Terms of Service and conditions of use for ${SITE_NAME}.`,
        url: `${baseUrl}/terms`,
        siteName: SITE_NAME,
    }),
    shipping: (baseUrl) => ({
        title: `Shipping & Delivery | ${SITE_NAME}`,
        ogTitle: `Shipping & Delivery | ${SITE_NAME}`,
        description: `Shipping rates, handling times, and delivery windows for ${SITE_NAME}.`,
        url: `${baseUrl}/shipping`,
        siteName: SITE_NAME,
    }),
    returns: (baseUrl) => ({
        title: `Returns & Exchanges | ${SITE_NAME}`,
        ogTitle: `Returns & Exchanges | ${SITE_NAME}`,
        description: `30-day return window and exchange policy for ${SITE_NAME}.`,
        url: `${baseUrl}/returns`,
        siteName: SITE_NAME,
    }),
    contact: (baseUrl) => ({
        title: `Contact Us | ${SITE_NAME}`,
        ogTitle: `Contact Us | ${SITE_NAME}`,
        description: `Customer support and order assistance for ${SITE_NAME}.`,
        url: `${baseUrl}/contact`,
        siteName: SITE_NAME,
    }),
};

function setOrUpdateMeta(metadata, name, content) {
    if (!metadata || !Array.isArray(metadata) || content === undefined || content === null) return;
    const existing = metadata.find((m) => m.name === name);
    if (existing) {
        existing.content = String(content);
    } else {
        metadata.push({ name, content: String(content) });
    }
}

function setMetaFields(metadata, names, content) {
    (names || []).forEach((name) => setOrUpdateMeta(metadata, name, content));
}

function applySectionMeta(metadata, { title, ogTitle, description, url, siteName }) {
    const ogImg = `${getBaseUrl()}/og-image.png`;
    setOrUpdateMeta(metadata, "title", title);
    setMetaFields(metadata, ["og:title", "twitter:title"], ogTitle);
    setMetaFields(metadata, ["description", "og:description", "twitter:description"], description);
    setMetaFields(metadata, ["url", "og:url", "twitter:url"], url);
    setMetaFields(metadata, ["og:image", "twitter:image"], ogImg);
    setOrUpdateMeta(metadata, "og:site_name", siteName);
    setOrUpdateMeta(metadata, "og:type", "website");
}

function applyStaticPageMetadata(metadata, pageType) {
    if (!metadata || !Array.isArray(metadata)) return;
    if (pageType === "notfound") {
        setMetaFields(metadata, ["title", "og:title", "twitter:title"], `404 - Page Not Found | ${SITE_NAME}`);
        setOrUpdateMeta(metadata, "robots", "noindex, nofollow");
        return;
    }

    const factory = STATIC_PAGE_METADATA[pageType];
    if (factory) {
        applySectionMeta(metadata, factory(getBaseUrl()));
    }
}

module.exports = {
    setOrUpdateMeta,
    setMetaFields,
    applySectionMeta,
    applyStaticPageMetadata,
};
