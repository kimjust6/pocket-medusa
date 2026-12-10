const {
    SITE_NAME,
    SITE_DESCRIPTION,
    SITE_NAVIGATION,
    SITE_SOCIALS,
    IMAGE_SIZES,
    DEFAULT_REGION_CODE,
} = require("./constants.js");
const { getBaseUrl, getProductUrl } = require("./format.js");
const {
    listRegions,
    resolveRegionSync,
    listCollections,
    listCategories,
    listProducts,
    getProductByHandle,
    getOrCreateCart,
    getCustomer,
} = require("./medusa.js");
const { setOrUpdateMeta, setMetaFields, applySectionMeta } = require("./seo.js");

function getCookieValue(api, name, fallback = "") {
    try {
        const cookiesMap = typeof api?.request?.cookies === "function" ? api.request.cookies() : null;
        if (cookiesMap && cookiesMap[name]) {
            return String(cookiesMap[name].value || cookiesMap[name] || fallback);
        }
    } catch (_) {}
    return fallback;
}

function setCookieHeader(api, name, value, maxAge = 60 * 60 * 24 * 30) {
    try {
        if (api?.response?.header) {
            const cookieStr = `${name}=${encodeURIComponent(String(value || ""))}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
            api.response.header("Set-Cookie", cookieStr);
        }
    } catch (_) {}
}

function getStoreSession(api) {
    const cartId = getCookieValue(api, "cart_id", "");
    const regionCode = getCookieValue(api, "region_code", DEFAULT_REGION_CODE);
    const customerToken = getCookieValue(api, "customer_token", "");
    const region = resolveRegionSync(regionCode);
    const cart = cartId ? getOrCreateCart(cartId, region.id) : getOrCreateCart(null, region.id);
    const customer = customerToken ? getCustomer(customerToken) : null;
    return { cartId: cart.id, region, cart, customer, customerToken };
}

function prepareStoreHomeViewData(api, data) {
    const session = getStoreSession(api);
    const collections = listCollections();
    const categories = listCategories();
    const featured = listProducts({ limit: 8, region_id: session.region.id });
    const saleProducts = listProducts({ on_sale: true, limit: 4, region_id: session.region.id });

    if (data?.metadata) {
        applySectionMeta(data.metadata, {
            title: `${SITE_NAME} | Modern Essentials`,
            ogTitle: SITE_NAME,
            description: SITE_DESCRIPTION,
            url: `${getBaseUrl()}/`,
            siteName: SITE_NAME,
        });
    }

    const payload = {
        type: "home",
        region: session.region,
        regions: listRegions(),
        collections,
        categories,
        featuredProducts: featured.products,
        saleProducts: saleProducts.products,
        cart: session.cart,
        customer: session.customer,
    };
    if (data) data.initialRouteData = payload;
    return payload;
}

function prepareCatalogViewData(api, data, opts = {}) {
    const session = getStoreSession(api);
    const q = String(api?.request?.url?.query?.q || opts.q || "").trim();
    const sort = String(api?.request?.url?.query?.sort || opts.sort || "created_at").trim();
    const page = parseInt(api?.request?.url?.query?.page || opts.page || "1", 10) || 1;
    const category = String(opts.category || api?.request?.url?.query?.category || "").trim();
    const collection = String(opts.collection || api?.request?.url?.query?.collection || "").trim();
    const on_sale = api?.request?.url?.query?.on_sale === "true" || opts.on_sale === true;
    const option = String(api?.request?.url?.query?.option || opts.option || "").trim();

    const catalog = listProducts({
        q,
        sort,
        page,
        limit: 12,
        category,
        collection,
        on_sale,
        option,
        region_id: session.region.id,
    });

    const titlePrefix = opts.heading || (collection ? `Collection: ${collection}` : category ? `Category: ${category}` : q ? `Search: ${q}` : "Store");
    if (data?.metadata) {
        applySectionMeta(data.metadata, {
            title: `${titlePrefix} | ${SITE_NAME}`,
            ogTitle: titlePrefix,
            description: SITE_DESCRIPTION,
            url: `${getBaseUrl()}${opts.path || "/store"}`,
            siteName: SITE_NAME,
        });
    }

    const payload = {
        type: opts.type || "store",
        heading: titlePrefix,
        q,
        sort,
        category,
        collection,
        on_sale,
        option,
        ...catalog,
        regions: listRegions(),
        cart: session.cart,
        customer: session.customer,
    };
    if (data) data.initialRouteData = payload;
    return payload;
}

function prepareProductViewData(api, data, handle) {
    const session = getStoreSession(api);
    const resolved = getProductByHandle(handle, { region_id: session.region.id });
    if (!resolved) {
        if (data) {
            data.status = 404;
            data.initialRouteData = { type: "notfound", path: `/products/${handle}` };
        }
        return null;
    }

    const { product, relatedProducts } = resolved;
    const baseUrl = getBaseUrl();
    const canonical = `${baseUrl}${getProductUrl(product.handle)}`;

    if (data?.metadata) {
        setOrUpdateMeta(data.metadata, "title", `${product.title} | ${SITE_NAME}`);
        setMetaFields(data.metadata, ["og:title", "twitter:title"], product.title);
        setMetaFields(data.metadata, ["description", "og:description", "twitter:description"], product.description);
        setMetaFields(data.metadata, ["url", "og:url", "twitter:url"], canonical);
        if (product.thumbnail) {
            setMetaFields(data.metadata, ["og:image", "twitter:image"], product.thumbnail);
        }
        setOrUpdateMeta(data.metadata, "og:type", "product");
    }

    const payload = {
        type: "product",
        product,
        relatedProducts,
        region: session.region,
        regions: listRegions(),
        cart: session.cart,
        customer: session.customer,
    };
    if (data) data.initialRouteData = payload;
    return payload;
}

function buildStoreLayoutContext(data) {
    const baseUrl = getBaseUrl();
    const initial = data?.initialRouteData || {};
    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Store",
                "@id": `${baseUrl}/#store`,
                name: SITE_NAME,
                url: `${baseUrl}/`,
                description: SITE_DESCRIPTION,
            },
        ],
    };

    if (initial.type === "product" && initial.product) {
        const p = initial.product;
        jsonLd["@graph"].push({
            "@type": "Product",
            name: p.title,
            description: p.description,
            image: p.thumbnail,
            sku: p.variants?.[0]?.sku || p.id,
            offers: {
                "@type": "Offer",
                priceCurrency: (p.cheapest_price?.currency_code || "usd").toUpperCase(),
                price: p.cheapest_price?.calculated_amount || 0,
                availability: "https://schema.org/InStock",
                url: `${baseUrl}${getProductUrl(p.handle)}`,
            },
        });
    }

    const appConfig = {
        siteName: data?.siteName || SITE_NAME,
        siteDescription: data?.siteDescription || SITE_DESCRIPTION,
        currentYear: new Date().getFullYear(),
        navigation: data?.navigation || SITE_NAVIGATION,
        socials: data?.socials || SITE_SOCIALS,
        imageSizes: IMAGE_SIZES,
        regions: initial.regions || listRegions(),
        categories: listCategories(),
        collections: listCollections(),
    };

    return { jsonLd, appConfig };
}

module.exports = {
    getCookieValue,
    setCookieHeader,
    getStoreSession,
    prepareStoreHomeViewData,
    prepareCatalogViewData,
    prepareProductViewData,
    buildStoreLayoutContext,
};
