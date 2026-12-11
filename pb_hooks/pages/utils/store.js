const {
    getEnv,
    SITE_NAME,
    SITE_DESCRIPTION,
    SITE_NAVIGATION,
    IMAGE_SIZES,
    DEFAULT_REGION_CODE,
    DEFAULT_LOCALE,
} = require("./constants.js");
const { getBaseUrl, getProductUrl } = require("./format.js");
const { getRegionPolicies } = require("./store-policies.js");
const { buildProductStructuredData, toJsonLd, isVariantInStock } = require("./product-structured-data.js");
const {
    listRegions,
    listLocales,
    listPaymentProviders,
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

function setCookieHeader(api, name, value, maxAge = 60 * 60 * 24 * 30, opts = {}) {
    try {
        if (api?.response?.header) {
            const parts = [
                `${name}=${encodeURIComponent(String(value || ""))}`,
                "Path=/",
                `Max-Age=${maxAge}`,
                "SameSite=Lax",
            ];
            if (opts.httpOnly) parts.push("HttpOnly");
            const baseUrl = getBaseUrl();
            if (opts.secure || baseUrl.startsWith("https://")) parts.push("Secure");
            api.response.header("Set-Cookie", parts.join("; "));
        }
    } catch (_) {}
}

function getStoreSession(api, opts = {}) {
    const cartId = getCookieValue(api, "cart_id", "");
    const regionCode = getCookieValue(api, "region_code", DEFAULT_REGION_CODE);
    const locale = getCookieValue(api, "locale", "") || getCookieValue(api, "_medusa_locale", DEFAULT_LOCALE);
    const customerToken = getCookieValue(api, "customer_token", "");
    const region = resolveRegionSync(regionCode);
    const cart = cartId
        ? getOrCreateCart(cartId, region.id)
        : getOrCreateCart(null, region.id, { persist: opts.persistCart === true });
    const customer = customerToken ? getCustomer(customerToken) : null;
    return { cartId: cart.id, region, locale, cart, customer, customerToken };
}

function prepareStoreHomeViewData(api, data) {
    const session = getStoreSession(api);
    const collections = listCollections();
    const categories = listCategories();
    const customerGroupIds = session.customer?.group_ids || [];
    const featured = listProducts({ limit: 8, region_id: session.region.id, customer_group_ids: customerGroupIds });
    const saleProducts = listProducts({ on_sale: true, limit: 4, region_id: session.region.id, customer_group_ids: customerGroupIds });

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
        locale: session.locale,
        locales: listLocales(),
        policies: getRegionPolicies(session.region),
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
    const rawCategory = String(opts.category || api?.request?.url?.query?.category || "").trim();
    const categorySegments = rawCategory ? rawCategory.split("/").filter(Boolean) : [];
    const category = categorySegments.length > 0 ? categorySegments[categorySegments.length - 1] : "";
    const collection = String(opts.collection || api?.request?.url?.query?.collection || "").trim();
    const on_sale = api?.request?.url?.query?.on_sale === "true" || opts.on_sale === true;
    const option = String(api?.request?.url?.query?.option || opts.option || "").trim();
    const option_values = String(api?.request?.url?.query?.option_values || api?.request?.url?.query?.optionValueIds || opts.option_values || "").trim();
    const tag = String(api?.request?.url?.query?.tag || opts.tag || "").trim();
    const min_price = String(api?.request?.url?.query?.min_price ?? opts.min_price ?? "").trim();
    const max_price = String(api?.request?.url?.query?.max_price ?? opts.max_price ?? "").trim();

    const allCategories = listCategories();
    const currentCategory = category
        ? allCategories.find((c) => c.handle === category || c.id === category) || null
        : null;
    const categoryBreadcrumbs = [];
    if (currentCategory) {
        let cur = currentCategory;
        while (cur) {
            categoryBreadcrumbs.unshift(cur);
            cur = cur.parent_category_id
                ? allCategories.find((c) => c.id === cur.parent_category_id) || null
                : null;
        }
    }
    const childCategories = currentCategory
        ? allCategories.filter((c) => c.parent_category_id === currentCategory.id)
        : [];

    const catalog = listProducts({
        q,
        sort,
        page,
        limit: 12,
        category,
        collection,
        on_sale,
        option,
        option_values,
        tag,
        min_price,
        max_price,
        region_id: session.region.id,
        customer_group_ids: session.customer?.group_ids || [],
    });

    const titlePrefix = opts.heading || (collection ? `Collection: ${collection}` : currentCategory ? currentCategory.name : category ? `Category: ${category}` : q ? `Search: ${q}` : "Store");
    if (data?.metadata) {
        applySectionMeta(data.metadata, {
            title: `${titlePrefix} | ${SITE_NAME}`,
            ogTitle: titlePrefix,
            description: currentCategory?.description || SITE_DESCRIPTION,
            url: `${getBaseUrl()}${opts.path || "/store"}`,
            siteName: SITE_NAME,
        });
        if (opts.type === "search") {
            setOrUpdateMeta(data.metadata, "robots", "noindex, follow");
        }
    }

    const payload = {
        type: opts.type || "store",
        heading: titlePrefix,
        q,
        sort,
        category,
        currentCategory,
        categoryBreadcrumbs,
        childCategories,
        collection,
        on_sale,
        option,
        option_values,
        tag,
        min_price,
        max_price,
        ...catalog,
        region: session.region,
        locale: session.locale,
        locales: listLocales(),
        policies: getRegionPolicies(session.region),
        regions: listRegions(),
        cart: session.cart,
        customer: session.customer,
    };
    if (data) data.initialRouteData = payload;
    return payload;
}

function prepareProductViewData(api, data, handle) {
    const session = getStoreSession(api);
    const resolved = getProductByHandle(handle, {
        region_id: session.region.id,
        customer_group_ids: session.customer?.group_ids || [],
    });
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
        if (product.cheapest_price?.calculated_amount != null) {
            setOrUpdateMeta(data.metadata, "og:price:amount", Number(product.cheapest_price.calculated_amount).toFixed(2));
            setOrUpdateMeta(data.metadata, "og:price:currency", String(session.region.currency_code || "usd").toUpperCase());
        }
        const anyInStock = (product.variants || []).some((v) => isVariantInStock(v));
        setOrUpdateMeta(data.metadata, "product:availability", anyInStock ? "in stock" : "out of stock");
    }

    const payload = {
        type: "product",
        product,
        relatedProducts,
        region: session.region,
        regions: listRegions(),
        locale: session.locale,
        locales: listLocales(),
        policies: getRegionPolicies(session.region),
        markdownUrl: `${canonical}/markdown`,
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
        const region = initial.region || resolveRegionSync(DEFAULT_REGION_CODE);
        const countryCode = region?.countries?.[0]?.iso_2 || DEFAULT_REGION_CODE;
        const productUrl = `${baseUrl}${getProductUrl(p.handle)}`;
        const productLd = buildProductStructuredData({
            product: p,
            region,
            countryCode,
            productUrl,
            storeName: data?.siteName || SITE_NAME,
        });
        delete productLd["@context"];
        jsonLd["@graph"].push(productLd);
    }

    const appConfig = {
        siteName: data?.siteName || SITE_NAME,
        siteDescription: data?.siteDescription || SITE_DESCRIPTION,
        currentYear: new Date().getFullYear(),
        navigation: data?.navigation || SITE_NAVIGATION,
        imageSizes: IMAGE_SIZES,
        regions: initial.regions || listRegions(),
        locales: initial.locales || listLocales(),
        paymentProviders: listPaymentProviders(initial.region?.id),
        stripePublishableKey: getEnv("STRIPE_PUBLISHABLE_KEY"),
        adyenClientKey: getEnv("ADYEN_CLIENT_KEY") || getEnv("NEXT_PUBLIC_ADYEN_CLIENT_KEY"),
        adyenEnvironment: getEnv("ADYEN_ENVIRONMENT", "test"),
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
    toJsonLd,
};
