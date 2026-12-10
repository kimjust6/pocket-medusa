const {
    MEDUSA_BACKEND_URL,
    MEDUSA_PUBLISHABLE_KEY,
    DEFAULT_REGION_CODE,
    FREE_SHIPPING_THRESHOLD,
    DEFAULT_REGION_STORE_POLICIES,
    STORE_PROMO_CODES,
} = require("./constants.js");
const { formatMoney, getPercentageDiff } = require("./format.js");
const { getHttpJson } = require("./http.js");
const { getConfigValue } = require("./pocket.js");
const {
    getPbApp,
    pbListRegions,
    pbListCollections,
    pbListCategories,
    pbListProducts,
    pbGetCart,
    pbSaveCart,
    pbDeleteCart,
    pbSaveOrder,
    pbGetOrder,
    pbListOrdersByEmail,
    pbGetCustomerByEmail,
    pbSaveCustomer,
    pbSaveToken,
    pbGetEmailByToken,
} = require("./pb_store.js");

const DEMO_IMAGES = [
    "https://medusa-public-images.s3.eu-west-1.amazonaws.com/tee-black-front.png",
    "https://medusa-public-images.s3.eu-west-1.amazonaws.com/tee-white-front.png",
    "https://medusa-public-images.s3.eu-west-1.amazonaws.com/sweatshirt-vintage-front.png",
    "https://medusa-public-images.s3.eu-west-1.amazonaws.com/sweatpants-gray-front.png",
    "https://medusa-public-images.s3.eu-west-1.amazonaws.com/shorts-vintage-front.png",
    "https://medusa-public-images.s3.eu-west-1.amazonaws.com/coffee-mug.png",
];

const DEMO_REGIONS = [
    {
        id: "reg_us",
        name: "United States",
        currency_code: "usd",
        rate: 1,
        countries: [
            { iso_2: "us", display_name: "United States" },
            { iso_2: "ca", display_name: "Canada" },
        ],
        metadata: { ...DEFAULT_REGION_STORE_POLICIES, shipping_rate: 10 },
    },
    {
        id: "reg_eu",
        name: "Europe",
        currency_code: "eur",
        rate: 0.92,
        countries: [
            { iso_2: "de", display_name: "Germany" },
            { iso_2: "fr", display_name: "France" },
            { iso_2: "gb", display_name: "United Kingdom" },
            { iso_2: "se", display_name: "Sweden" },
            { iso_2: "es", display_name: "Spain" },
            { iso_2: "it", display_name: "Italy" },
        ],
        metadata: { ...DEFAULT_REGION_STORE_POLICIES, shipping_rate: 9 },
    },
    {
        id: "reg_dk",
        name: "Denmark",
        currency_code: "dkk",
        rate: 6.85,
        countries: [{ iso_2: "dk", display_name: "Denmark" }],
        metadata: { ...DEFAULT_REGION_STORE_POLICIES, shipping_rate: 69 },
    },
];

const DEMO_CATEGORIES = [
    { id: "cat_apparel", name: "Apparel", handle: "apparel", description: "Everyday garments and layers." },
    { id: "cat_tops", name: "Tops", handle: "tops", description: "Tees, sweatshirts, hoodies, and overshirts.", parent_category_id: "cat_apparel" },
    { id: "cat_bottoms", name: "Bottoms", handle: "bottoms", description: "Sweatpants, joggers, and shorts.", parent_category_id: "cat_apparel" },
    { id: "cat_accessories", name: "Accessories", handle: "accessories", description: "Mugs, caps, totes, and daily carry." },
];

const DEMO_COLLECTIONS = [
    { id: "col_summer", title: "Summer Essentials", handle: "summer-essentials" },
    { id: "col_winter", title: "Winter Layers", handle: "winter-layers" },
    { id: "col_basics", title: "Everyday Basics", handle: "everyday-basics" },
    { id: "col_limited", title: "Limited Run", handle: "limited-run" },
];

const DEMO_PRODUCT_SPECS = [
    { handle: "classic-black-tee", title: "Classic Black Tee", subtitle: "Heavyweight 240gsm organic cotton", category: "cat_tops", collection: "col_basics", priceUsd: 38, originalUsd: 38, img: 0, tags: ["organic", "bestseller"], sizes: ["S", "M", "L", "XL"], colors: ["Black", "Charcoal"] },
    { handle: "essential-white-tee", title: "Essential White Tee", subtitle: "Soft combed ring-spun cotton", category: "cat_tops", collection: "col_summer", priceUsd: 34, originalUsd: 42, img: 1, tags: ["sale", "organic"], sizes: ["S", "M", "L", "XL"], colors: ["White", "Ivory"] },
    { handle: "vintage-crew-sweatshirt", title: "Vintage Crew Sweatshirt", subtitle: "Brushed loopback French terry", category: "cat_tops", collection: "col_winter", priceUsd: 88, originalUsd: 88, img: 2, tags: ["bestseller", "unisex"], sizes: ["S", "M", "L", "XL"], colors: ["Heather", "Black"] },
    { handle: "relaxed-fleece-sweatpants", title: "Relaxed Fleece Sweatpants", subtitle: "Tapered cuff with elastic drawcord", category: "cat_bottoms", collection: "col_basics", priceUsd: 78, originalUsd: 95, img: 3, tags: ["sale", "unisex"], sizes: ["S", "M", "L"], colors: ["Gray", "Black"] },
    { handle: "vintage-athletic-shorts", title: "Vintage Athletic Shorts", subtitle: "Breathable mid-thigh cut", category: "cat_bottoms", collection: "col_summer", priceUsd: 54, originalUsd: 54, img: 4, tags: ["new-arrival"], sizes: ["S", "M", "L", "XL"], colors: ["Navy", "Olive"] },
    { handle: "ceramic-studio-mug", title: "Ceramic Studio Mug", subtitle: "Matte stoneware 350ml", category: "cat_accessories", collection: "col_limited", priceUsd: 24, originalUsd: 24, img: 5, tags: ["bestseller", "limited"], sizes: ["One Size"], colors: ["Matte White", "Slate"] },
    { handle: "oversized-box-tee", title: "Oversized Box Tee", subtitle: "Dropped shoulder relaxed fit", category: "cat_tops", collection: "col_summer", priceUsd: 44, originalUsd: 52, img: 0, tags: ["sale", "new-arrival"], sizes: ["S", "M", "L", "XL"], colors: ["Black", "Olive"] },
    { handle: "merino-everyday-hoodie", title: "Merino Everyday Hoodie", subtitle: "Thermoregulating merino blend", category: "cat_tops", collection: "col_winter", priceUsd: 135, originalUsd: 135, img: 2, tags: ["organic", "bestseller"], sizes: ["S", "M", "L", "XL"], colors: ["Charcoal", "Navy"] },
    { handle: "heavy-twill-overshirt", title: "Heavy Twill Overshirt", subtitle: "Structured outer layer with chest pockets", category: "cat_tops", collection: "col_winter", priceUsd: 118, originalUsd: 140, img: 2, tags: ["sale", "limited"], sizes: ["M", "L", "XL"], colors: ["Olive", "Black"] },
    { handle: "lightweight-linen-shorts", title: "Lightweight Linen Shorts", subtitle: "Airy summer weave", category: "cat_bottoms", collection: "col_summer", priceUsd: 64, originalUsd: 64, img: 4, tags: ["new-arrival", "organic"], sizes: ["S", "M", "L"], colors: ["Sand", "Navy"] },
    { handle: "tapered-lounge-joggers", title: "Tapered Lounge Joggers", subtitle: "Soft brushed interior", category: "cat_bottoms", collection: "col_basics", priceUsd: 82, originalUsd: 82, img: 3, tags: ["unisex"], sizes: ["S", "M", "L", "XL"], colors: ["Gray", "Black"] },
    { handle: "heritage-logo-tee", title: "Heritage Logo Tee", subtitle: "Garment-dyed cotton jersey", category: "cat_tops", collection: "col_limited", priceUsd: 46, originalUsd: 55, img: 1, tags: ["sale", "limited"], sizes: ["S", "M", "L"], colors: ["White", "Black"] },
];

function roundPrice(val, currencyCode) {
    if (String(currencyCode).toLowerCase() === "dkk") return Math.round(val);
    return Math.round(val * 100) / 100;
}

function buildDemoProducts() {
    return DEMO_PRODUCT_SPECS.map((spec, idx) => {
        const productId = `prod_${idx + 1}`;
        const category = DEMO_CATEGORIES.find((c) => c.id === spec.category);
        const collection = DEMO_COLLECTIONS.find((c) => c.id === spec.collection);
        const options = [
            { id: `opt_${idx}_size`, title: "Size", values: spec.sizes.map((v) => ({ value: v })) },
            { id: `opt_${idx}_color`, title: "Color", values: spec.colors.map((v) => ({ value: v })) },
        ];
        const variants = [];
        let vIdx = 1;
        spec.sizes.forEach((size) => {
            spec.colors.forEach((color) => {
                variants.push({
                    id: `var_${idx + 1}_${vIdx++}`,
                    product_id: productId,
                    title: `${size} / ${color}`,
                    sku: `PS-${idx + 1}-${size.replace(/\s+/g, "").toUpperCase()}-${color.slice(0, 3).toUpperCase()}`,
                    inventory_quantity: 12,
                    manage_inventory: true,
                    allow_backorder: false,
                    options: [
                        { option_id: `opt_${idx}_size`, option: { title: "Size" }, value: size },
                        { option_id: `opt_${idx}_color`, option: { title: "Color" }, value: color },
                    ],
                    base_price_usd: spec.priceUsd,
                    base_original_usd: spec.originalUsd,
                });
            });
        });

        const imgUrl = DEMO_IMAGES[spec.img % DEMO_IMAGES.length];
        const altImgUrl = DEMO_IMAGES[(spec.img + 1) % DEMO_IMAGES.length];
        return {
            id: productId,
            handle: spec.handle,
            title: spec.title,
            subtitle: spec.subtitle,
            description: `${spec.subtitle}. Crafted for everyday durability, comfort, and timeless minimal styling.`,
            thumbnail: imgUrl,
            images: [
                { id: `img_${idx}_1`, url: imgUrl },
                { id: `img_${idx}_2`, url: altImgUrl },
            ],
            collection_id: collection ? collection.id : null,
            collection: collection || null,
            categories: category ? [category] : [],
            tags: spec.tags.map((t, ti) => ({ id: `tag_${idx}_${ti}`, value: t })),
            options,
            variants,
            material: spec.handle.includes("mug") ? "100% Stoneware" : "100% Organic Cotton",
            origin_country: "Portugal",
            weight: spec.handle.includes("mug") ? 420 : 280,
            created_at: new Date(Date.UTC(2026, 0, 30 - idx)).toISOString(),
        };
    });
}

function getDemoState() {
    if (!globalThis.__POCKET_MEDUSA_DEMO_STORE__) {
        globalThis.__POCKET_MEDUSA_DEMO_STORE__ = {
            products: buildDemoProducts(),
            regions: DEMO_REGIONS,
            categories: DEMO_CATEGORIES,
            collections: DEMO_COLLECTIONS,
            carts: {},
            orders: {},
            customers: {
                "demo@pocketstore.example": {
                    id: "cus_demo_1",
                    email: "demo@pocketstore.example",
                    password: "password123",
                    first_name: "Justin",
                    last_name: "Kim",
                    phone: "+1 416 555 0199",
                    addresses: [
                        {
                            id: "addr_demo_1",
                            first_name: "Justin",
                            last_name: "Kim",
                            address_1: "123 King St W",
                            address_2: "Suite 400",
                            city: "Toronto",
                            province: "ON",
                            postal_code: "M5H 1A1",
                            country_code: "ca",
                            phone: "+1 416 555 0199",
                            is_default_shipping: true,
                        },
                    ],
                },
            },
            tokens: {},
            orderCounter: 1000,
        };
    }
    return globalThis.__POCKET_MEDUSA_DEMO_STORE__;
}

function resolveRegionSync(regionOrCountry) {
    const state = getDemoState();
    const key = String(regionOrCountry || DEFAULT_REGION_CODE || "us").toLowerCase();
    return (
        state.regions.find((r) => r.id.toLowerCase() === key) ||
        state.regions.find((r) => r.countries.some((c) => c.iso_2 === key)) ||
        state.regions[0]
    );
}

function priceProductForRegion(product, region) {
    const rate = region?.rate || 1;
    const currency = region?.currency_code || "usd";
    const variants = (product.variants || []).map((v) => {
        const current = roundPrice((v.base_price_usd || 0) * rate, currency);
        const original = roundPrice((v.base_original_usd || v.base_price_usd || 0) * rate, currency);
        return {
            ...v,
            calculated_price: {
                calculated_amount: current,
                original_amount: original,
                currency_code: currency,
                is_sale: original > current,
                percentage_diff: getPercentageDiff(original, current),
            },
        };
    });
    const cheapest = variants.reduce((min, v) => {
        const amt = v.calculated_price.calculated_amount;
        return min === null || amt < min.calculated_amount ? v.calculated_price : min;
    }, null);

    return {
        ...product,
        variants,
        cheapest_price: cheapest,
        formatted_price: cheapest ? formatMoney(cheapest.calculated_amount, currency) : "",
        formatted_original_price:
            cheapest && cheapest.original_amount > cheapest.calculated_amount
                ? formatMoney(cheapest.original_amount, currency)
                : null,
        is_on_sale: Boolean(cheapest && cheapest.is_sale),
        percentage_diff: cheapest ? cheapest.percentage_diff : 0,
    };
}

function recalculateCart(cart) {
    const region = resolveRegionSync(cart.region_id);
    const currency = region.currency_code;
    const state = getDemoState();

    let subtotal = 0;
    cart.items = (cart.items || []).map((item) => {
        const prod = state.products.find((p) => p.id === item.product_id);
        const variant = prod?.variants?.find((v) => v.id === item.variant_id);
        const unitPrice = variant
            ? roundPrice((variant.base_price_usd || 0) * region.rate, currency)
            : Number(item.unit_price || 0);
        const total = roundPrice(unitPrice * item.quantity, currency);
        subtotal += total;
        return {
            ...item,
            unit_price: unitPrice,
            total,
            formatted_unit_price: formatMoney(unitPrice, currency),
            formatted_total: formatMoney(total, currency),
        };
    });

    subtotal = roundPrice(subtotal, currency);
    let discountTotal = 0;
    let freeShippingPromo = false;
    (cart.promotions || []).forEach((promo) => {
        if (promo.type === "percentage") {
            discountTotal += roundPrice((subtotal * promo.value) / 100, currency);
        } else if (promo.type === "free_shipping") {
            freeShippingPromo = true;
        }
    });
    discountTotal = Math.min(subtotal, roundPrice(discountTotal, currency));

    const freeThreshold = roundPrice(FREE_SHIPPING_THRESHOLD * region.rate, currency);
    let shippingTotal = 0;
    if (cart.shipping_methods && cart.shipping_methods.length > 0) {
        const selected = cart.shipping_methods[0];
        if (freeShippingPromo || (selected.id === "so_standard" && subtotal - discountTotal >= freeThreshold)) {
            shippingTotal = 0;
        } else {
            shippingTotal = roundPrice(selected.base_amount_usd * region.rate, currency);
        }
    }

    const taxable = Math.max(0, subtotal - discountTotal);
    const taxTotal = roundPrice(taxable * 0.08, currency);
    const total = roundPrice(taxable + shippingTotal + taxTotal, currency);

    cart.region_id = region.id;
    cart.currency_code = currency;
    cart.subtotal = subtotal;
    cart.discount_total = discountTotal;
    cart.shipping_total = shippingTotal;
    cart.tax_total = taxTotal;
    cart.total = total;
    cart.item_count = cart.items.reduce((acc, i) => acc + i.quantity, 0);
    cart.free_shipping_threshold = freeThreshold;
    cart.free_shipping_remaining = Math.max(0, roundPrice(freeThreshold - (subtotal - discountTotal), currency));
    cart.formatted_subtotal = formatMoney(subtotal, currency);
    cart.formatted_discount_total = formatMoney(discountTotal, currency);
    cart.formatted_shipping_total = formatMoney(shippingTotal, currency);
    cart.formatted_tax_total = formatMoney(taxTotal, currency);
    cart.formatted_total = formatMoney(total, currency);
    return cart;
}

function getMedusaConfig() {
    const backendUrl = String(getConfigValue("MEDUSA_BACKEND_URL") || MEDUSA_BACKEND_URL || "").replace(/\/+$/, "");
    const publishableKey = String(getConfigValue("MEDUSA_PUBLISHABLE_KEY") || MEDUSA_PUBLISHABLE_KEY || "").trim();
    return {
        backendUrl,
        publishableKey,
        enabled: Boolean(backendUrl && publishableKey),
    };
}

function medusaFetch(path, options = {}, deps = {}) {
    const cfg = getMedusaConfig();
    if (!cfg.enabled) return null;

    const httpSend = deps.httpSend || (typeof $http !== "undefined" && $http.send ? $http.send.bind($http) : null);
    if (!httpSend) return null;

    const headers = {
        "Content-Type": "application/json",
        "x-publishable-api-key": cfg.publishableKey,
        ...(options.headers || {}),
    };

    try {
        const res = httpSend({
            url: `${cfg.backendUrl}${path}`,
            method: options.method || "GET",
            headers,
            body: options.body ? JSON.stringify(options.body) : undefined,
            timeout: 8,
        });
        if (res && res.statusCode >= 200 && res.statusCode < 300) {
            return getHttpJson(res) || {};
        }
    } catch (_) {}
    return null;
}

function getCatalogBackend(deps = {}) {
    const app = getPbApp(deps);
    const fallback = getDemoState();
    if (!app) return fallback;
    return {
        products: pbListProducts(app) || fallback.products,
        regions: pbListRegions(app) || fallback.regions,
        categories: pbListCategories(app) || fallback.categories,
        collections: pbListCollections(app) || fallback.collections,
    };
}

function listRegions(deps = {}) {
    const app = getPbApp(deps);
    if (app) {
        const pb = pbListRegions(app);
        if (pb && pb.length > 0) return pb;
    }
    const remote = medusaFetch("/store/regions", {}, deps);
    if (remote && Array.isArray(remote.regions) && remote.regions.length > 0) {
        return remote.regions;
    }
    return getDemoState().regions;
}

function listCollections(deps = {}) {
    const app = getPbApp(deps);
    if (app) {
        const pb = pbListCollections(app);
        if (pb && pb.length > 0) return pb;
    }
    const remote = medusaFetch("/store/collections", {}, deps);
    if (remote && Array.isArray(remote.collections) && remote.collections.length > 0) {
        return remote.collections;
    }
    return getDemoState().collections;
}

function listCategories(deps = {}) {
    const app = getPbApp(deps);
    if (app) {
        const pb = pbListCategories(app);
        if (pb && pb.length > 0) return pb;
    }
    const remote = medusaFetch("/store/product-categories", {}, deps);
    if (remote && Array.isArray(remote.product_categories) && remote.product_categories.length > 0) {
        return remote.product_categories;
    }
    return getDemoState().categories;
}

function toOptionValues(options) {
    const flattened = (options || []).flatMap((option) => {
        const title = option && option.title ? String(option.title).trim() : "";
        if (!title) return [];
        return (option.values || [])
            .map((v) => (v && v.value ? String(v.value).trim() : ""))
            .filter(Boolean)
            .map((value) => `${title}:${value}`);
    });
    return Array.from(new Set(flattened));
}

function persistOrderToPocketBase(order) {
    if (typeof $app === "undefined" || !$app || typeof $app.findCollectionByNameOrId !== "function") return;
    try {
        const col = $app.findCollectionByNameOrId("store_orders");
        if (!col) return;
        const rec = new Record(col);
        rec.set("order_id", order.id);
        rec.set("display_id", order.display_id);
        rec.set("email", order.email);
        rec.set("status", order.status);
        rec.set("currency_code", order.currency_code);
        rec.set("total", order.total);
        rec.set("payload", JSON.stringify(order));
        $app.save(rec);
    } catch (_) {}
}

function listProducts(query = {}, deps = {}) {
    const region = resolveRegionSync(query.region_id || query.country_code);
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(48, Math.max(1, parseInt(query.limit, 10) || 12));

    const remoteParams = new URLSearchParams();
    remoteParams.set("limit", String(limit));
    remoteParams.set("offset", String((page - 1) * limit));
    if (query.q) remoteParams.set("q", String(query.q));
    if (region?.id) remoteParams.set("region_id", region.id);
    const remote = medusaFetch(`/store/products?${remoteParams.toString()}`, {}, deps);
    if (remote && Array.isArray(remote.products) && remote.products.length > 0) {
        const count = Number(remote.count || remote.products.length);
        return {
            products: remote.products.map((p) => priceProductForRegion(p, region)),
            count,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(count / limit)),
            region,
            facets: { categories: listCategories(deps), collections: listCollections(deps), options: [], priceRange: { min: 0, max: 200 } },
        };
    }

    const q = String(query.q || "").trim().toLowerCase();
    const categoryHandle = String(query.category || query.category_id || "").trim().toLowerCase();
    const collectionHandle = String(query.collection || query.collection_id || "").trim().toLowerCase();
    const tag = String(query.tag || "").trim().toLowerCase();
    const onSale = query.on_sale === true || query.on_sale === "true" || query.on_sale === "1";
    const sort = String(query.sort || "created_at").trim();
    const minPrice = query.min_price != null && query.min_price !== "" ? Number(query.min_price) : null;
    const maxPrice = query.max_price != null && query.max_price !== "" ? Number(query.max_price) : null;
    const optionFilter = query.option ? String(query.option).trim().toLowerCase() : "";

    const state = getCatalogBackend(deps);
    let priced = state.products.map((p) => priceProductForRegion(p, region));

    // Build facets from full catalog before narrowing
    const optionFacets = {};
    let minCatalogPrice = Infinity;
    let maxCatalogPrice = 0;
    priced.forEach((p) => {
        const amt = p.cheapest_price?.calculated_amount;
        if (typeof amt === "number") {
            if (amt < minCatalogPrice) minCatalogPrice = amt;
            if (amt > maxCatalogPrice) maxCatalogPrice = amt;
        }
        (p.options || []).forEach((opt) => {
            if (!optionFacets[opt.title]) optionFacets[opt.title] = new Set();
            (opt.values || []).forEach((v) => optionFacets[opt.title].add(v.value));
        });
    });
    const facets = {
        categories: state.categories,
        collections: state.collections,
        options: Object.entries(optionFacets).map(([title, vals]) => ({
            title,
            values: Array.from(vals),
        })),
        priceRange: {
            min: minCatalogPrice === Infinity ? 0 : minCatalogPrice,
            max: maxCatalogPrice,
        },
    };

    if (q) {
        priced = priced.filter((p) => {
            const hay = [
                p.title,
                p.subtitle,
                p.description,
                p.collection?.title,
                ...(p.categories || []).map((c) => c.name),
                ...(p.tags || []).map((t) => t.value),
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();
            return hay.includes(q);
        });
    }

    if (categoryHandle) {
        priced = priced.filter((p) =>
            (p.categories || []).some(
                (c) => c.handle.toLowerCase() === categoryHandle || c.id.toLowerCase() === categoryHandle
            )
        );
    }

    if (collectionHandle) {
        priced = priced.filter(
            (p) =>
                p.collection &&
                (p.collection.handle.toLowerCase() === collectionHandle ||
                    p.collection.id.toLowerCase() === collectionHandle)
        );
    }

    if (tag) {
        priced = priced.filter((p) => (p.tags || []).some((t) => t.value.toLowerCase() === tag));
    }

    if (onSale) {
        priced = priced.filter((p) => p.is_on_sale);
    }

    if (optionFilter) {
        priced = priced.filter((p) =>
            (p.options || []).some((opt) =>
                (opt.values || []).some((v) => v.value.toLowerCase() === optionFilter)
            )
        );
    }

    if (minPrice !== null && !Number.isNaN(minPrice)) {
        priced = priced.filter((p) => (p.cheapest_price?.calculated_amount ?? 0) >= minPrice);
    }

    if (maxPrice !== null && !Number.isNaN(maxPrice)) {
        priced = priced.filter((p) => (p.cheapest_price?.calculated_amount ?? 0) <= maxPrice);
    }

    if (sort === "price_asc") {
        priced.sort((a, b) => (a.cheapest_price?.calculated_amount ?? 0) - (b.cheapest_price?.calculated_amount ?? 0));
    } else if (sort === "price_desc") {
        priced.sort((a, b) => (b.cheapest_price?.calculated_amount ?? 0) - (a.cheapest_price?.calculated_amount ?? 0));
    } else {
        priced.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    const count = priced.length;
    const totalPages = Math.max(1, Math.ceil(count / limit));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * limit;
    const products = priced.slice(start, start + limit);

    return {
        products,
        count,
        page: safePage,
        limit,
        totalPages,
        region,
        facets,
    };
}

function getProductByHandle(handle, query = {}, deps = {}) {
    const region = resolveRegionSync(query.region_id || query.country_code);
    const remote = medusaFetch(`/store/products?handle=${encodeURIComponent(handle)}`, {}, deps);
    if (remote && Array.isArray(remote.products) && remote.products.length > 0) {
        const product = priceProductForRegion(remote.products[0], region);
        return { product, relatedProducts: [], region };
    }
    const state = getCatalogBackend(deps);
    const raw = state.products.find((p) => p.handle === handle || p.id === handle);
    if (!raw) return null;
    const product = priceProductForRegion(raw, region);
    const related = state.products
        .filter((p) => p.id !== raw.id && (p.collection_id === raw.collection_id || p.categories?.[0]?.id === raw.categories?.[0]?.id))
        .slice(0, 4)
        .map((p) => priceProductForRegion(p, region));
    return { product, relatedProducts: related, region };
}

function saveCartState(cart, deps = {}) {
    const recalculated = recalculateCart(cart);
    const app = getPbApp(deps);
    if (app) pbSaveCart(app, recalculated);
    else getDemoState().carts[recalculated.id] = recalculated;
    return recalculated;
}

function getOrCreateCart(cartId, regionOrCountry, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    let existing = app && cartId ? pbGetCart(app, cartId) : null;
    if (!existing && cartId && state.carts[cartId]) {
        existing = state.carts[cartId];
    }
    if (existing) {
        if (regionOrCountry) {
            const nextRegion = resolveRegionSync(regionOrCountry);
            if (nextRegion && nextRegion.id !== existing.region_id) {
                existing.region_id = nextRegion.id;
            }
        }
        return saveCartState(existing, deps);
    }
    const region = resolveRegionSync(regionOrCountry);
    const id = cartId || `cart_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const cart = {
        id,
        region_id: region.id,
        currency_code: region.currency_code,
        email: "",
        items: [],
        promotions: [],
        shipping_address: null,
        billing_address: null,
        shipping_methods: [],
        payment_collection: null,
        created_at: new Date().toISOString(),
    };
    return saveCartState(cart, deps);
}

function addLineItem(cartId, variantId, quantity = 1, regionOrCountry, deps = {}) {
    const cart = getOrCreateCart(cartId, regionOrCountry, deps);
    const state = getCatalogBackend(deps);
    const qty = Math.max(1, parseInt(quantity, 10) || 1);

    let foundProduct = null;
    let foundVariant = null;
    for (const p of state.products) {
        const v = (p.variants || []).find((vr) => vr.id === variantId);
        if (v) {
            foundProduct = p;
            foundVariant = v;
            break;
        }
    }
    if (!foundProduct || !foundVariant) {
        throw new Error("Variant not found");
    }

    const existingItem = cart.items.find((i) => i.variant_id === variantId);
    if (existingItem) {
        existingItem.quantity += qty;
    } else {
        cart.items.push({
            id: `li_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            product_id: foundProduct.id,
            product_handle: foundProduct.handle,
            product_title: foundProduct.title,
            thumbnail: foundProduct.thumbnail,
            variant_id: foundVariant.id,
            variant_title: foundVariant.title,
            quantity: qty,
            unit_price: foundVariant.base_price_usd,
        });
    }
    return saveCartState(cart, deps);
}

function updateLineItem(cartId, lineItemId, quantity, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const qty = parseInt(quantity, 10);
    if (Number.isNaN(qty) || qty <= 0) {
        cart.items = cart.items.filter((i) => i.id !== lineItemId);
    } else {
        const item = cart.items.find((i) => i.id === lineItemId);
        if (item) item.quantity = qty;
    }
    return saveCartState(cart, deps);
}

function removeLineItem(cartId, lineItemId, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    cart.items = cart.items.filter((i) => i.id !== lineItemId);
    return saveCartState(cart, deps);
}

function applyPromoCode(cartId, code, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const clean = String(code || "").trim().toUpperCase();
    const promo = STORE_PROMO_CODES[clean];
    if (!promo) {
        throw new Error("Invalid promotion code");
    }
    if (!cart.promotions.some((p) => p.code === promo.code)) {
        cart.promotions.push(promo);
    }
    return saveCartState(cart, deps);
}

function removePromoCode(cartId, code, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const clean = String(code || "").trim().toUpperCase();
    cart.promotions = cart.promotions.filter((p) => p.code !== clean);
    return saveCartState(cart, deps);
}

function updateCartAddresses(cartId, payload = {}, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    if (payload.email !== undefined) cart.email = String(payload.email || "").trim();
    if (payload.shipping_address) cart.shipping_address = { ...payload.shipping_address };
    if (payload.billing_address) cart.billing_address = { ...payload.billing_address };
    return saveCartState(cart, deps);
}

function listShippingOptions(cartId) {
    const cart = getOrCreateCart(cartId);
    const region = resolveRegionSync(cart.region_id);
    const stdAmount = roundPrice(10 * region.rate, region.currency_code);
    const expAmount = roundPrice(20 * region.rate, region.currency_code);
    return [
        {
            id: "so_standard",
            name: "Standard Shipping (2-3 business days)",
            base_amount_usd: 10,
            amount: cart.free_shipping_remaining === 0 ? 0 : stdAmount,
            formatted_amount: cart.free_shipping_remaining === 0 ? "Free" : formatMoney(stdAmount, region.currency_code),
        },
        {
            id: "so_express",
            name: "Express Shipping (1-2 business days)",
            base_amount_usd: 20,
            amount: expAmount,
            formatted_amount: formatMoney(expAmount, region.currency_code),
        },
    ];
}

function addShippingMethod(cartId, optionId) {
    const cart = getOrCreateCart(cartId);
    const options = listShippingOptions(cartId);
    const chosen = options.find((o) => o.id === optionId);
    if (!chosen) throw new Error("Shipping option not found");
    cart.shipping_methods = [chosen];
    return recalculateCart(cart);
}

function createPaymentSession(cartId, providerId = "pp_system_default") {
    const cart = getOrCreateCart(cartId);
    cart.payment_collection = {
        id: `paycol_${Date.now().toString(36)}`,
        payment_sessions: [
            {
                id: `payses_${Date.now().toString(36)}`,
                provider_id: providerId,
                status: "authorized",
                amount: cart.total,
            },
        ],
    };
    return recalculateCart(cart);
}

function completeCart(cartId, customerEmail = null) {
    const state = getDemoState();
    const cart = getOrCreateCart(cartId);
    if (!cart.items || cart.items.length === 0) {
        throw new Error("Cannot place order with an empty cart");
    }
    if (!cart.shipping_address || !cart.shipping_address.address_1) {
        throw new Error("Shipping address is required");
    }
    if (!cart.shipping_methods || cart.shipping_methods.length === 0) {
        addShippingMethod(cart.id, "so_standard");
    }
    if (!cart.payment_collection) {
        createPaymentSession(cart.id, "pp_system_default");
    }

    recalculateCart(cart);
    state.orderCounter += 1;
    const orderId = `order_${state.orderCounter}`;
    const order = {
        id: orderId,
        display_id: state.orderCounter,
        status: "completed",
        fulfillment_status: "not_fulfilled",
        payment_status: "captured",
        email: cart.email || customerEmail || "guest@pocketstore.example",
        currency_code: cart.currency_code,
        items: cart.items.map((i) => ({ ...i })),
        shipping_address: { ...cart.shipping_address },
        billing_address: cart.billing_address ? { ...cart.billing_address } : { ...cart.shipping_address },
        shipping_methods: cart.shipping_methods.map((m) => ({ ...m })),
        promotions: cart.promotions.map((p) => ({ ...p })),
        subtotal: cart.subtotal,
        discount_total: cart.discount_total,
        shipping_total: cart.shipping_total,
        tax_total: cart.tax_total,
        total: cart.total,
        formatted_subtotal: cart.formatted_subtotal,
        formatted_discount_total: cart.formatted_discount_total,
        formatted_shipping_total: cart.formatted_shipping_total,
        formatted_tax_total: cart.formatted_tax_total,
        formatted_total: cart.formatted_total,
        created_at: new Date().toISOString(),
        transfer_token: `tr_${Math.random().toString(36).slice(2, 10)}`,
        transfer_status: "none",
    };

    state.orders[orderId] = order;
    const app = getPbApp();
    if (app) {
        pbSaveOrder(app, order);
        pbDeleteCart(app, cart.id);
    } else {
        persistOrderToPocketBase(order);
    }
    delete state.carts[cart.id];
    return order;
}

function getOrder(orderId, deps = {}) {
    const app = getPbApp(deps);
    if (app) {
        const pb = pbGetOrder(app, orderId);
        if (pb) return pb;
    }
    return getDemoState().orders[orderId] || null;
}

function acceptOrderTransfer(orderId, token, newEmail, deps = {}) {
    const order = getOrder(orderId, deps);
    if (!order || (token && order.transfer_token !== token)) {
        throw new Error("Invalid order transfer token");
    }
    if (newEmail) order.email = newEmail;
    order.transfer_status = "accepted";
    const app = getPbApp(deps);
    if (app) pbSaveOrder(app, order);
    return order;
}

function declineOrderTransfer(orderId, token, deps = {}) {
    const order = getOrder(orderId, deps);
    if (!order || (token && order.transfer_token !== token)) {
        throw new Error("Invalid order transfer token");
    }
    order.transfer_status = "declined";
    const app = getPbApp(deps);
    if (app) pbSaveOrder(app, order);
    return order;
}

function registerCustomer({ email, password, first_name, last_name, phone }, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !password) throw new Error("Email and password are required");
    const existing = app ? pbGetCustomerByEmail(app, cleanEmail) : state.customers[cleanEmail];
    if (existing) throw new Error("Account already exists");
    const customer = {
        id: `cus_${Date.now().toString(36)}`,
        email: cleanEmail,
        password: String(password),
        first_name: String(first_name || "").trim(),
        last_name: String(last_name || "").trim(),
        phone: String(phone || "").trim(),
        addresses: [],
    };
    const token = `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    if (app) {
        pbSaveCustomer(app, customer);
        pbSaveToken(app, token, customer.id, cleanEmail);
    } else {
        state.customers[cleanEmail] = customer;
        state.tokens[token] = cleanEmail;
    }
    return { token, customer: sanitizeCustomer(customer) };
}

function loginCustomer({ email, password }, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    const cleanEmail = String(email || "").trim().toLowerCase();
    const customer = (app && pbGetCustomerByEmail(app, cleanEmail)) || state.customers[cleanEmail];
    if (!customer || customer.password !== String(password || "")) {
        throw new Error("Invalid email or password");
    }
    const token = `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    if (app) pbSaveToken(app, token, customer.id, cleanEmail);
    else state.tokens[token] = cleanEmail;
    return { token, customer: sanitizeCustomer(customer) };
}

function sanitizeCustomer(customer) {
    if (!customer) return null;
    const { password, ...safe } = customer;
    return { ...safe, addresses: (safe.addresses || []).map((a) => ({ ...a })) };
}

function getCustomerByToken(token, deps = {}) {
    if (!token) return null;
    const app = getPbApp(deps);
    if (app) {
        const email = pbGetEmailByToken(app, token);
        if (email) return pbGetCustomerByEmail(app, email);
    }
    const state = getDemoState();
    const email = state.tokens[token];
    if (!email || !state.customers[email]) return null;
    return state.customers[email];
}

function getCustomer(token, deps = {}) {
    return sanitizeCustomer(getCustomerByToken(token, deps));
}

function saveCustomerRecord(customer, deps = {}) {
    const app = getPbApp(deps);
    if (app) pbSaveCustomer(app, customer);
    return sanitizeCustomer(customer);
}

function updateCustomer(token, data = {}, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) throw new Error("Unauthorized");
    if (data.first_name !== undefined) customer.first_name = String(data.first_name).trim();
    if (data.last_name !== undefined) customer.last_name = String(data.last_name).trim();
    if (data.phone !== undefined) customer.phone = String(data.phone).trim();
    if (data.password) customer.password = String(data.password);
    return saveCustomerRecord(customer, deps);
}

function addCustomerAddress(token, address, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) throw new Error("Unauthorized");
    const newAddr = {
        id: `addr_${Date.now().toString(36)}`,
        first_name: address.first_name || customer.first_name,
        last_name: address.last_name || customer.last_name,
        address_1: address.address_1 || "",
        address_2: address.address_2 || "",
        city: address.city || "",
        province: address.province || "",
        postal_code: address.postal_code || "",
        country_code: (address.country_code || "us").toLowerCase(),
        phone: address.phone || customer.phone || "",
    };
    customer.addresses.push(newAddr);
    return saveCustomerRecord(customer, deps);
}

function updateCustomerAddress(token, addressId, address = {}, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) throw new Error("Unauthorized");
    const existing = customer.addresses.find((a) => a.id === addressId);
    if (!existing) throw new Error("Address not found");
    Object.assign(existing, {
        first_name: address.first_name !== undefined ? address.first_name : existing.first_name,
        last_name: address.last_name !== undefined ? address.last_name : existing.last_name,
        address_1: address.address_1 !== undefined ? address.address_1 : existing.address_1,
        address_2: address.address_2 !== undefined ? address.address_2 : existing.address_2,
        city: address.city !== undefined ? address.city : existing.city,
        province: address.province !== undefined ? address.province : existing.province,
        postal_code: address.postal_code !== undefined ? address.postal_code : existing.postal_code,
        country_code: address.country_code !== undefined ? String(address.country_code).toLowerCase() : existing.country_code,
        phone: address.phone !== undefined ? address.phone : existing.phone,
    });
    return saveCustomerRecord(customer, deps);
}

function deleteCustomerAddress(token, addressId, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) throw new Error("Unauthorized");
    customer.addresses = customer.addresses.filter((a) => a.id !== addressId);
    return saveCustomerRecord(customer, deps);
}

function requestOrderTransfer(orderId, targetEmail) {
    const order = getOrder(orderId);
    if (!order) throw new Error("Order not found");
    const email = String(targetEmail || "").trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("Valid target email is required");
    order.transfer_requested_email = email;
    order.transfer_status = "pending";
    return {
        order,
        transfer_url: `/order/${order.id}/transfer/${order.transfer_token}`,
    };
}

function parseBuyItemsParam(itemsParam) {
    const raw = decodeURIComponent(String(itemsParam || "").trim());
    if (!raw) return [];
    return raw
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
            const [variantId, qtyStr] = part.split(":");
            const quantity = Math.max(1, parseInt(qtyStr, 10) || 1);
            return { variant_id: String(variantId || "").trim(), quantity };
        })
        .filter((item) => item.variant_id);
}

function formatProductMarkdown(product, baseUrl = "") {
    if (!product) return "";
    const lines = [
        `# ${product.title}`,
        "",
        product.subtitle ? `> ${product.subtitle}` : "",
        "",
        `- **Price**: ${product.formatted_price}${product.formatted_original_price ? ` (was ${product.formatted_original_price})` : ""}`,
        product.collection ? `- **Collection**: ${product.collection.title}` : "",
        product.material ? `- **Material**: ${product.material}` : "",
        product.origin_country ? `- **Origin**: ${product.origin_country}` : "",
        baseUrl ? `- **URL**: ${baseUrl}/products/${product.handle}` : "",
        "",
        "## Description",
        product.description || "",
        "",
        "## Variants",
        ...(product.variants || []).map(
            (v) =>
                `- ${v.title} (\`id: ${v.id}\`, SKU: \`${v.sku}\`) — ${formatMoney(v.calculated_price?.calculated_amount || 0, v.calculated_price?.currency_code || "usd")} (${v.inventory_quantity > 0 ? "In stock" : "Out of stock"})`
        ),
    ];
    return lines.filter((l) => l !== null && l !== undefined).join("\n");
}

function buildLlmsTxt(baseUrl = "") {
    const state = getDemoState();
    const lines = [
        "# Pocket Store",
        "",
        "> Modern essentials, apparel, and everyday gear powered by PocketPages, Vue.js, and Medusa.",
        "",
        "## Storefront Endpoints",
        `- Store Catalog: ${baseUrl}/store`,
        `- Search: ${baseUrl}/search`,
        `- Cart: ${baseUrl}/cart`,
        `- Checkout: ${baseUrl}/checkout`,
        `- UCP Discovery: ${baseUrl}/.well-known/ucp`,
        `- UCP Catalog Search: ${baseUrl}/ucp/v1/catalog/search`,
        "",
        "## Collections",
        ...state.collections.map((c) => `- [${c.title}](${baseUrl}/collections/${c.handle})`),
        "",
        "## Products (Markdown Specs Available)",
        ...state.products.map((p) => `- [${p.title}](${baseUrl}/products/${p.handle}) ([markdown](${baseUrl}/products/${p.handle}/markdown))`),
    ];
    return lines.join("\n");
}

function buildUcpManifest(baseUrl = "") {
    return {
        ucp: {
            version: "2026-01-11",
            services: {
                "dev.ucp.shopping": {
                    version: "2026-01-11",
                    spec: "https://ucp.dev/specification/overview",
                    rest: {
                        schema: "https://ucp.dev/services/shopping/rest.openapi.json",
                        endpoint: `${baseUrl}/ucp/v1`,
                    },
                },
            },
            capabilities: [
                { name: "dev.ucp.shopping.catalog", version: "2026-01-11" },
                { name: "dev.ucp.shopping.cart", version: "2026-01-11" },
                { name: "dev.ucp.shopping.checkout", version: "2026-01-11" },
            ],
        },
    };
}

function listCustomerOrders(token, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) return [];
    const app = getPbApp(deps);
    if (app) {
        return pbListOrdersByEmail(app, customer.email);
    }
    const state = getDemoState();
    return Object.values(state.orders)
        .filter((o) => o.email.toLowerCase() === customer.email.toLowerCase())
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

module.exports = {
    getMedusaConfig,
    listRegions,
    resolveRegionSync,
    listCollections,
    listCategories,
    listProducts,
    getProductByHandle,
    getOrCreateCart,
    addLineItem,
    updateLineItem,
    removeLineItem,
    applyPromoCode,
    removePromoCode,
    updateCartAddresses,
    listShippingOptions,
    addShippingMethod,
    createPaymentSession,
    completeCart,
    getOrder,
    requestOrderTransfer,
    acceptOrderTransfer,
    declineOrderTransfer,
    registerCustomer,
    loginCustomer,
    getCustomer,
    updateCustomer,
    addCustomerAddress,
    updateCustomerAddress,
    deleteCustomerAddress,
    listCustomerOrders,
    parseBuyItemsParam,
    formatProductMarkdown,
    buildLlmsTxt,
    buildUcpManifest,
    toOptionValues,
    persistOrderToPocketBase,
};
