const {
    getEnv,
    DEFAULT_REGION_CODE,
    DEFAULT_LOCALE,
    FREE_SHIPPING_THRESHOLD,
    MAX_LINE_ITEM_QUANTITY,
    DEFAULT_REGION_STORE_POLICIES,
    STORE_LOCALES,
    PAYMENT_INFO_MAP,
    STORE_PROMO_CODES,
} = require("./constants.js");
const { formatMoney, getPercentageDiff, getBaseUrl } = require("./format.js");
const { getHttpJson, constantTimeEqual } = require("./http.js");
const { getRegionPolicies, formatDayRange } = require("./store-policies.js");
const {
    getPbApp,
    pbListRegions,
    pbListCollections,
    pbListCategories,
    pbListProducts,
    pbGetProductById,
    pbGetCart,
    pbSaveCart,
    pbDeleteCart,
    pbSaveOrder,
    pbGetOrder,
    pbGetOrderByPaymentIntentId,
    pbGetOrderByIdempotencyKey,
    pbHasWebhookEvent,
    pbRecordWebhookEvent,
    pbListOrdersByEmail,
    pbGetCustomerByEmail,
    pbGetCustomerById,
    pbGetCustomerByVerificationToken,
    pbGetCustomerByResetToken,
    pbSaveCustomer,
    pbSaveToken,
    pbGetEmailByToken,
    pbDeleteToken,
    pbSaveProductVariants,
    pbGetNextOrderDisplayId,
    pbListPromotions,
    pbSavePromotion,
    pbListTaxRegions,
    pbListPriceLists,
    pbListShippingOptions,
    pbListInventoryItems,
    pbSaveInventoryItem,
    pbSaveReservation,
} = require("./pb_store.js");

function sha256Hex(input) {
    const text = String(input || "");
    if (typeof $security !== "undefined" && typeof $security.sha256 === "function") {
        return $security.sha256(text);
    }
    try {
        const nodeCrypto = require("crypto");
        return nodeCrypto.createHash("sha256").update(text).digest("hex");
    } catch (_) {
        return text;
    }
}

function secureRandomToken(prefix = "", length = 16) {
    let raw = "";
    try {
        if (typeof $security !== "undefined" && typeof $security.randomString === "function") {
            raw = $security.randomString(length);
        } else {
            const nodeCrypto = require("crypto");
            raw = nodeCrypto.randomBytes(Math.ceil(length / 2)).toString("hex").slice(0, length);
        }
    } catch (_) {
        raw = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    }
    return `${prefix}${raw}`;
}

function sendTransactionalEmail({ to, subject, html, text }, deps = {}) {
    const app = getPbApp(deps);
    const recipient = String(to || "").trim();
    if (!app || !recipient || typeof app.newMailClient !== "function" || typeof MailerMessage === "undefined") {
        return false;
    }
    try {
        const settings = typeof app.settings === "function" ? app.settings() : null;
        if (settings?.smtp?.enabled === false) return false;
        const fromAddress = settings?.meta?.senderAddress || getEnv("SMTP_FROM", "noreply@pocketstore.local");
        const fromName = settings?.meta?.senderName || getEnv("SITE_NAME", "Pocket Store");
        const message = new MailerMessage({
            from: { address: fromAddress, name: fromName },
            to: [{ address: recipient }],
            subject: String(subject || "Notification"),
            html: String(html || text || ""),
            text: String(text || ""),
        });
        app.newMailClient().send(message);
        return true;
    } catch (_) {
        return false;
    }
}

function hashPassword(password) {
    const raw = String(password || "");
    if (!raw) return "";
    if (raw.startsWith("sha256$")) return raw;
    const salt = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    return `sha256$${salt}$${sha256Hex(`${salt}:${raw}`)}`;
}

function verifyPassword(stored, candidate) {
    const s = String(stored || "");
    const c = String(candidate || "");
    if (!s || !c) return false;
    if (s.startsWith("sha256$")) {
        const parts = s.split("$");
        if (parts.length !== 3) return false;
        const [, salt, digest] = parts;
        return sha256Hex(`${salt}:${c}`) === digest;
    }
    return s === c;
}

function isVariantInStock(variant) {
    if (!variant) return false;
    return !variant.manage_inventory || Boolean(variant.allow_backorder) || Number(variant.inventory_quantity ?? 0) > 0;
}

function isSimpleProduct(product) {
    const variants = product?.variants || [];
    if (variants.length <= 1) return true;
    const options = product?.options || [];
    if (options.length === 0) return true;
    return options.every((o) => (o.values || []).length <= 1);
}

function isEmpty(val) {
    if (val === null || val === undefined) return true;
    if (typeof val === "string") return val.trim().length === 0;
    if (Array.isArray(val)) return val.length === 0;
    if (typeof val === "object") return Object.keys(val).length === 0;
    return false;
}

function compareAddresses(a, b) {
    if (!a || !b) return false;
    const keys = ["first_name", "last_name", "company", "address_1", "address_2", "city", "province", "postal_code", "country_code", "phone"];
    return keys.every((k) => String(a[k] || "").trim().toLowerCase() === String(b[k] || "").trim().toLowerCase());
}

function getPaymentInfo(providerId) {
    return PAYMENT_INFO_MAP[providerId] || { id: providerId, title: providerId || "Payment", isManual: false };
}

function getPaymentErrorMessage(error) {
    if (!error) return "An unknown payment error occurred.";
    if (typeof error === "string") return error;
    if (error.message) return String(error.message);
    return "Your payment could not be processed. Please try again.";
}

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

function resolveRegionSync(regionOrCountry, deps = {}) {
    const regions = listRegions(deps);
    const key = String(regionOrCountry || DEFAULT_REGION_CODE || "us").toLowerCase();
    return (
        regions.find((r) => r.id.toLowerCase() === key) ||
        regions.find((r) => (r.countries || []).some((c) => String(c.iso_2 || "").toLowerCase() === key)) ||
        regions[0]
    );
}

function getPricesForVariant(variant) {
    if (!variant?.calculated_price) return null;
    const calc = variant.calculated_price;
    const currency = calc.currency_code || "usd";
    return {
        calculated_price_number: calc.calculated_amount,
        calculated_price: formatMoney(calc.calculated_amount, currency),
        original_price_number: calc.original_amount,
        original_price: formatMoney(calc.original_amount, currency),
        currency_code: currency,
        price_type: calc.is_sale ? "sale" : "default",
        percentage_diff: calc.percentage_diff || 0,
    };
}

function getProductPrice({ product, variantId }) {
    if (!product || !product.id) {
        throw new Error("No product provided");
    }
    const cheapestVariant = (product.variants || [])
        .filter((v) => v?.calculated_price?.calculated_amount != null)
        .sort((a, b) => a.calculated_price.calculated_amount - b.calculated_price.calculated_amount)[0];
    const variant = variantId
        ? (product.variants || []).find((v) => v.id === variantId || v.sku === variantId)
        : null;
    return {
        product,
        cheapestPrice: cheapestVariant ? getPricesForVariant(cheapestVariant) : null,
        variantPrice: variant ? getPricesForVariant(variant) : null,
    };
}

function getActivePriceLists(customerGroupIds = [], deps = {}) {
    const app = getPbApp(deps);
    const lists = Array.isArray(deps.priceLists)
        ? deps.priceLists
        : (app ? pbListPriceLists(app) : []);
    if (!Array.isArray(lists) || lists.length === 0) return [];
    const nowMs = deps.now ? new Date(deps.now).getTime() : Date.now();
    const groupSet = new Set((Array.isArray(customerGroupIds) ? customerGroupIds : []).filter(Boolean));
    return lists.filter((pl) => {
        if (!pl || pl.status !== "active") return false;
        if (pl.starts_at) {
            const startMs = new Date(pl.starts_at).getTime();
            if (!Number.isNaN(startMs) && startMs > nowMs) return false;
        }
        if (pl.ends_at) {
            const endMs = new Date(pl.ends_at).getTime();
            if (!Number.isNaN(endMs) && endMs < nowMs) return false;
        }
        const plGroups = Array.isArray(pl.customer_group_ids) ? pl.customer_group_ids.filter(Boolean) : [];
        if (plGroups.length > 0 && !plGroups.some((gid) => groupSet.has(gid))) {
            return false;
        }
        return true;
    });
}

function resolveVariantPricing(variant, region, activePriceLists = []) {
    const rate = region?.rate || 1;
    const currency = region?.currency_code || "usd";
    const currencyLower = String(currency).toLowerCase();
    const baseAmount = roundPrice((variant.base_price_usd || 0) * rate, currency);
    const baseOriginal = roundPrice((variant.base_original_usd || variant.base_price_usd || 0) * rate, currency);
    let current = baseAmount;
    let original = baseOriginal;

    if (Array.isArray(activePriceLists) && activePriceLists.length > 0) {
        let overrideAmount = null;
        let lowestSaleAmount = null;
        for (let i = 0; i < activePriceLists.length; i++) {
            const pl = activePriceLists[i];
            const prices = Array.isArray(pl.prices) ? pl.prices : [];
            for (let j = 0; j < prices.length; j++) {
                const entry = prices[j];
                if (!entry || entry.variant_id !== variant.id) continue;
                if (entry.currency_code && String(entry.currency_code).toLowerCase() !== currencyLower) continue;
                const amt = roundPrice(Number(entry.amount || 0), currency);
                if (Number.isNaN(amt) || amt < 0) continue;
                if (pl.type === "override") {
                    if (overrideAmount === null || amt < overrideAmount) overrideAmount = amt;
                } else {
                    if (lowestSaleAmount === null || amt < lowestSaleAmount) lowestSaleAmount = amt;
                }
            }
        }
        if (overrideAmount !== null) {
            current = overrideAmount;
            original = Math.max(baseOriginal, overrideAmount);
        }
        if (lowestSaleAmount !== null && lowestSaleAmount < current) {
            original = Math.max(original, current);
            current = lowestSaleAmount;
        }
    }

    return {
        calculated_amount: current,
        original_amount: original,
        currency_code: currency,
        is_sale: original > current,
        percentage_diff: getPercentageDiff(original, current),
    };
}

function priceProductForRegion(product, region, opts = {}) {
    const currency = region?.currency_code || "usd";
    const activePriceLists = Array.isArray(opts.priceLists) ? opts.priceLists : [];
    const variants = (product.variants || []).map((v) => {
        const calc = resolveVariantPricing(v, region, activePriceLists);
        return {
            ...v,
            original_price: calc.original_amount,
            is_on_sale: calc.is_sale,
            formatted_price: formatMoney(calc.calculated_amount, currency),
            formatted_original_price: calc.is_sale ? formatMoney(calc.original_amount, currency) : null,
            calculated_price: calc,
        };
    });
    const cheapest = variants.reduce((min, v) => {
        const amt = v.calculated_price.calculated_amount;
        return min === null || amt < min.calculated_amount ? v.calculated_price : min;
    }, null);

    return {
        ...product,
        option_values: toOptionValues(product.options),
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

function recalculateCart(cart, deps = {}) {
    const region = resolveRegionSync(cart.region_id, deps);
    const currency = region.currency_code;
    const app = getPbApp(deps);
    const items = cart.items || [];

    let fallbackProducts = null;
    const productById = {};
    if (items.length > 0) {
        if (app) {
            for (let i = 0; i < items.length; i++) {
                const pid = items[i].product_id;
                if (pid && !Object.prototype.hasOwnProperty.call(productById, pid)) {
                    const pbProd = pbGetProductById(app, pid);
                    if (pbProd) {
                        productById[pid] = pbProd;
                    } else {
                        if (!fallbackProducts) fallbackProducts = getDemoState().products || [];
                        productById[pid] = fallbackProducts.find((p) => p.id === pid) || null;
                    }
                }
            }
        } else {
            const state = getCatalogBackend(deps);
            (state.products || []).forEach((p) => {
                productById[p.id] = p;
            });
        }
    }

    let customerGroupIds = Array.isArray(deps.customer_group_ids) ? deps.customer_group_ids : [];
    if (customerGroupIds.length === 0 && cart.customer_id && app) {
        const cust = pbGetCustomerById(app, cart.customer_id);
        if (cust && Array.isArray(cust.group_ids)) customerGroupIds = cust.group_ids;
    }
    const activePriceLists = getActivePriceLists(customerGroupIds, deps);

    let subtotal = 0;
    cart.items = items.map((item) => {
        const prod = productById[item.product_id] || null;
        const variant = prod?.variants?.find((v) => v.id === item.variant_id);
        const unitPrice = variant
            ? resolveVariantPricing(variant, region, activePriceLists).calculated_amount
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
        const minSub = promo.min_subtotal ? roundPrice(Number(promo.min_subtotal) * region.rate, currency) : 0;
        if (minSub > 0 && subtotal < minSub) return;
        if (promo.type === "percentage") {
            discountTotal += roundPrice((subtotal * promo.value) / 100, currency);
        } else if (promo.type === "fixed") {
            discountTotal += roundPrice(Number(promo.value || 0) * region.rate, currency);
        } else if (promo.type === "buy_get" && cart.items.length > 0) {
            const cheapest = Math.min(...cart.items.map((i) => Number(i.unit_price || 0)));
            discountTotal += roundPrice(cheapest, currency);
        } else if (promo.type === "free_shipping") {
            freeShippingPromo = true;
        }
    });
    discountTotal = Math.min(subtotal, roundPrice(discountTotal, currency));

    const freeThreshold = roundPrice(FREE_SHIPPING_THRESHOLD * region.rate, currency);
    let shippingTotal = 0;
    if (cart.shipping_methods && cart.shipping_methods.length > 0) {
        const selected = cart.shipping_methods[0];
        const minSubUsd = Number(selected.min_subtotal || 0);
        const selectedThreshold = minSubUsd > 0
            ? roundPrice(minSubUsd * region.rate, currency)
            : (selected.id === "so_standard" ? freeThreshold : 0);
        if (freeShippingPromo || (selectedThreshold > 0 && subtotal - discountTotal >= selectedThreshold)) {
            shippingTotal = 0;
        } else {
            const baseAmt = selected.base_amount_usd ?? selected.amount ?? 0;
            shippingTotal = roundPrice(baseAmt * region.rate, currency);
        }
    }

    let taxRate = 0.08;
    if (app) {
        const taxRegions = pbListTaxRegions(app);
        if (Array.isArray(taxRegions) && taxRegions.length > 0) {
            const cc = String(
                cart.shipping_address?.country_code ||
                region.countries?.[0]?.iso_2 ||
                ""
            ).toLowerCase();
            const match = taxRegions.find((tr) => tr.country_code === cc);
            if (match) taxRate = Number(match.rate || 0) / 100;
        }
    }

    const taxable = Math.max(0, subtotal - discountTotal);
    const taxTotal = roundPrice(taxable * taxRate, currency);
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
    return getDemoState().regions;
}

function listCollections(deps = {}) {
    const app = getPbApp(deps);
    if (app) {
        const pb = pbListCollections(app);
        if (pb && pb.length > 0) return pb;
    }
    return getDemoState().collections;
}

function listCategories(deps = {}) {
    const app = getPbApp(deps);
    if (app) {
        const pb = pbListCategories(app);
        if (pb && pb.length > 0) return pb;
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
    const region = resolveRegionSync(query.region_id || query.country_code, deps);
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(48, Math.max(1, parseInt(query.limit, 10) || 12));

    const q = String(query.q || "").trim().toLowerCase();
    const categoryHandle = String(query.category || query.category_id || "").trim().toLowerCase();
    const collectionHandle = String(query.collection || query.collection_id || "").trim().toLowerCase();
    const tag = String(query.tag || "").trim().toLowerCase();
    const onSale = query.on_sale === true || query.on_sale === "true" || query.on_sale === "1";
    const sort = String(query.sort || "created_at").trim();
    const minPrice = query.min_price != null && query.min_price !== "" ? Number(query.min_price) : null;
    const maxPrice = query.max_price != null && query.max_price !== "" ? Number(query.max_price) : null;
    const optionFilter = query.option ? String(query.option).trim().toLowerCase() : "";
    const optionValuesRaw = query.option_values || query.optionValueIds || [];
    const optionValueFilters = (Array.isArray(optionValuesRaw)
        ? optionValuesRaw
        : String(optionValuesRaw || "").split(",")
    )
        .map((s) => String(s || "").trim().toLowerCase())
        .filter(Boolean);

    const state = getCatalogBackend(deps);
    const customerGroupIds = Array.isArray(query.customer_group_ids)
        ? query.customer_group_ids
        : (Array.isArray(deps.customer_group_ids) ? deps.customer_group_ids : []);
    const activePriceLists = getActivePriceLists(customerGroupIds, deps);
    let priced = state.products.map((p) => priceProductForRegion(p, region, { priceLists: activePriceLists }));

    // Build facets from full catalog before narrowing
    const optionFacets = {};
    const labelSet = new Set();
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
        (p.tags || []).forEach((t) => {
            if (t?.value) labelSet.add(t.value);
        });
    });
    const facets = {
        categories: state.categories,
        collections: state.collections,
        labels: Array.from(labelSet),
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
        const editDistOne = (a, b) => {
            if (Math.abs(a.length - b.length) > 1) return false;
            let i = 0; let j = 0; let diffs = 0;
            while (i < a.length && j < b.length) {
                if (a[i] === b[j]) { i++; j++; }
                else {
                    if (++diffs > 1) return false;
                    if (a.length > b.length) i++;
                    else if (b.length > a.length) j++;
                    else { i++; j++; }
                }
            }
            return diffs + (a.length - i) + (b.length - j) <= 1;
        };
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
            if (hay.includes(q)) return true;
            if (q.length >= 4) {
                const words = hay.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
                return words.some((w) => editDistOne(w, q));
            }
            return false;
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

    if (optionValueFilters.length > 0) {
        priced = priced.filter((p) => {
            const pVals = (p.option_values || []).map((ov) => ov.toLowerCase());
            return optionValueFilters.every((reqOv) => pVals.includes(reqOv));
        });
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
    const region = resolveRegionSync(query.region_id || query.country_code, deps);
    const state = getCatalogBackend(deps);
    const raw = state.products.find((p) => p.handle === handle || p.id === handle);
    if (!raw) return null;
    const customerGroupIds = Array.isArray(query.customer_group_ids)
        ? query.customer_group_ids
        : (Array.isArray(deps.customer_group_ids) ? deps.customer_group_ids : []);
    const activePriceLists = getActivePriceLists(customerGroupIds, deps);
    const product = priceProductForRegion(raw, region, { priceLists: activePriceLists });
    const related = state.products
        .filter((p) => p.id !== raw.id && (p.collection_id === raw.collection_id || p.categories?.[0]?.id === raw.categories?.[0]?.id))
        .slice(0, 4)
        .map((p) => priceProductForRegion(p, region, { priceLists: activePriceLists }));
    return { product, relatedProducts: related, region };
}

function findMissingVariantIds(items = [], deps = {}) {
    const state = getCatalogBackend(deps);
    const known = new Set();
    (state.products || []).forEach((p) => {
        (p.variants || []).forEach((v) => known.add(v.id));
    });
    return (items || [])
        .map((i) => i.variant_id)
        .filter((id) => id && !known.has(id));
}

function saveCartState(cart, deps = {}) {
    const recalculated = recalculateCart(cart, deps);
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
    if (existing && !existing.completed_at) {
        let regionChanged = false;
        if (regionOrCountry) {
            const nextRegion = resolveRegionSync(regionOrCountry, deps);
            if (nextRegion && nextRegion.id !== existing.region_id) {
                existing.region_id = nextRegion.id;
                regionChanged = true;
            }
        }
        if (regionChanged || deps.forceSave) {
            return saveCartState(existing, deps);
        }
        return recalculateCart(existing, deps);
    }
    const region = resolveRegionSync(regionOrCountry, deps);
    const id = (!existing && cartId) ? cartId : `cart_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const cart = {
        id,
        region_id: region.id,
        currency_code: region.currency_code,
        email: "",
        customer_id: null,
        locale: DEFAULT_LOCALE,
        items: [],
        promotions: [],
        shipping_address: null,
        billing_address: null,
        shipping_methods: [],
        payment_collection: null,
        metadata: {},
        completed_at: null,
        created_at: new Date().toISOString(),
    };
    if (!cartId && deps.persist === false) {
        return recalculateCart(cart, deps);
    }
    return saveCartState(cart, deps);
}

function addLineItem(cartId, variantId, quantity = 1, regionOrCountry, deps = {}) {
    const cart = getOrCreateCart(cartId, regionOrCountry, deps);
    const app = getPbApp(deps);
    const products = app ? (pbListProducts(app) || getDemoState().products) : getCatalogBackend(deps).products;
    const qty = Math.min(MAX_LINE_ITEM_QUANTITY, Math.max(1, parseInt(quantity, 10) || 1));

    let foundProduct = null;
    let foundVariant = null;
    for (const p of products) {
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
    if (!isVariantInStock(foundVariant)) {
        throw new Error("Variant is out of stock");
    }

    const existingItem = cart.items.find((i) => i.variant_id === variantId);
    const nextQty = (existingItem ? existingItem.quantity : 0) + qty;
    if (nextQty > MAX_LINE_ITEM_QUANTITY) {
        throw new Error(`Maximum quantity per item is ${MAX_LINE_ITEM_QUANTITY}`);
    }
    if (
        foundVariant.manage_inventory &&
        !foundVariant.allow_backorder &&
        nextQty > Number(foundVariant.inventory_quantity ?? 0)
    ) {
        throw new Error("Insufficient inventory for requested quantity");
    }

    if (existingItem) {
        existingItem.quantity = nextQty;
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
        if (qty > MAX_LINE_ITEM_QUANTITY) {
            throw new Error(`Maximum quantity per item is ${MAX_LINE_ITEM_QUANTITY}`);
        }
        const item = cart.items.find((i) => i.id === lineItemId);
        if (item) {
            const app = getPbApp(deps);
            const prod = app
                ? (pbGetProductById(app, item.product_id) || getDemoState().products.find((p) => p.id === item.product_id))
                : getCatalogBackend(deps).products.find((p) => p.id === item.product_id);
            const variant = prod?.variants?.find((v) => v.id === item.variant_id);
            if (
                variant &&
                variant.manage_inventory &&
                !variant.allow_backorder &&
                qty > Number(variant.inventory_quantity ?? 0)
            ) {
                throw new Error("Insufficient inventory for requested quantity");
            }
            item.quantity = qty;
        }
    }
    return saveCartState(cart, deps);
}

function removeLineItem(cartId, lineItemId, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    cart.items = cart.items.filter((i) => i.id !== lineItemId);
    return saveCartState(cart, deps);
}

function findActivePromo(code, deps = {}) {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) return null;
    const app = getPbApp(deps);
    if (app) {
        const dbPromos = pbListPromotions(app);
        if (Array.isArray(dbPromos)) {
            const nowMs = deps.now ? new Date(deps.now).getTime() : Date.now();
            const match = dbPromos.find((p) => {
                if (p.code !== clean || !p.active) return false;
                if (p.starts_at) {
                    const startMs = new Date(p.starts_at).getTime();
                    if (!Number.isNaN(startMs) && startMs > nowMs) return false;
                }
                if (p.ends_at) {
                    const endMs = new Date(p.ends_at).getTime();
                    if (!Number.isNaN(endMs) && endMs < nowMs) return false;
                }
                if (Number(p.usage_limit || 0) > 0 && Number(p.used_count || 0) >= Number(p.usage_limit)) {
                    return false;
                }
                return true;
            });
            return match || null;
        }
    }
    return STORE_PROMO_CODES[clean] || null;
}

function applyPromoCode(cartId, code, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const promo = findActivePromo(code, deps);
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

function applyPromotions(cartId, codes = [], deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const nextPromos = [];
    (codes || []).forEach((code) => {
        const promo = findActivePromo(code, deps);
        if (promo && !nextPromos.some((p) => p.code === promo.code)) {
            nextPromos.push(promo);
        }
    });
    cart.promotions = nextPromos;
    return saveCartState(cart, deps);
}

function updateCartLocale(cartId, locale, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    cart.locale = String(locale || DEFAULT_LOCALE).trim() || DEFAULT_LOCALE;
    return saveCartState(cart, deps);
}

function transferCart(cartId, token, deps = {}) {
    if (!cartId || !token) return null;
    const customer = getCustomerByToken(token, deps);
    if (!customer) return null;
    const cart = getOrCreateCart(cartId, null, deps);
    cart.customer_id = customer.id;
    if (!cart.email) cart.email = customer.email;
    return saveCartState(cart, deps);
}

function updateCartAddresses(cartId, payload = {}, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    if (payload.email !== undefined) cart.email = String(payload.email || "").trim();
    if (payload.shipping_address) cart.shipping_address = { ...payload.shipping_address };
    if (payload.billing_address) cart.billing_address = { ...payload.billing_address };
    return saveCartState(cart, deps);
}

function listLocales() {
    return STORE_LOCALES.map((l) => ({ ...l }));
}

const ZERO_DECIMAL_CURRENCIES = {
    bif: true, clp: true, djf: true, gnf: true, jpy: true, kmf: true,
    krw: true, mga: true, pyg: true, rwf: true, ugx: true, vnd: true,
    vuv: true, xaf: true, xof: true, xpf: true,
};

function toMinorUnits(amount, currencyCode = "usd") {
    const code = String(currencyCode || "usd").toLowerCase();
    const num = Number(amount || 0);
    return ZERO_DECIMAL_CURRENCIES[code] ? Math.round(num) : Math.round(num * 100);
}

function encodeFormUrlEncoded(params = {}) {
    return Object.keys(params)
        .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== "")
        .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k]))}`)
        .join("&");
}

function sendHttpRequest(req, deps = {}) {
    if (typeof deps.httpSend === "function") {
        return deps.httpSend(req);
    }
    if (typeof $http !== "undefined" && typeof $http.send === "function") {
        return $http.send(req);
    }
    throw new Error("HTTP client ($http.send) is not available in this runtime");
}

function signHmacSha256(data, secret) {
    if (typeof $security !== "undefined" && typeof $security.hs256 === "function") {
        return $security.hs256(String(data), String(secret));
    }
    try {
        const nodeCrypto = require("crypto");
        return nodeCrypto.createHmac("sha256", String(secret)).update(String(data)).digest("hex");
    } catch (_) {
        return "";
    }
}

function getAdyenCheckoutBaseUrl() {
    const env = getEnv("ADYEN_ENVIRONMENT", "test").toLowerCase();
    const prefix = getEnv("ADYEN_LIVE_PREFIX", "");
    if (env === "live" && prefix) {
        return `https://${prefix}-checkout-live.adyenpayments.com/checkout/v71`;
    }
    return "https://checkout-test.adyen.com/v71";
}

function listPaymentProviders(regionId) {
    const stripeKey = getEnv("STRIPE_PUBLISHABLE_KEY");
    const stripeSecret = getEnv("STRIPE_SECRET_KEY");
    const adyenClientKey = getEnv("ADYEN_CLIENT_KEY") || getEnv("NEXT_PUBLIC_ADYEN_CLIENT_KEY");
    const adyenApiKey = getEnv("ADYEN_API_KEY");
    const providers = [
        { id: "pp_system_default", is_enabled: true, title: "Manual / Test Payment", mode: "test" },
        {
            id: "pp_stripe_stripe",
            is_enabled: true,
            title: stripeKey && stripeSecret ? "Credit Card (Stripe)" : "Credit Card (Stripe Test Mode)",
            mode: stripeKey && stripeSecret ? "live" : "test",
        },
    ];
    if (adyenClientKey || adyenApiKey) {
        providers.push({
            id: "pp_adyen_adyen",
            is_enabled: true,
            title: adyenClientKey && adyenApiKey ? "Adyen" : "Adyen (Test Mode)",
            mode: adyenClientKey && adyenApiKey ? "live" : "test",
        });
    }
    return providers;
}

function listShippingOptions(cartOrId, deps = {}) {
    const cart = typeof cartOrId === "object" && cartOrId !== null
        ? cartOrId
        : getOrCreateCart(cartOrId, null, deps);
    const region = resolveRegionSync(cart.region_id, deps);
    const app = getPbApp(deps);
    const netSubtotal = Math.max(0, Number(cart.subtotal || 0) - Number(cart.discount_total || 0));
    const hasFreePromo = (cart.promotions || []).some((p) => p.type === "free_shipping");

    const rawOptions = Array.isArray(deps.shippingOptions)
        ? deps.shippingOptions
        : (app ? pbListShippingOptions(app) : null);

    if (Array.isArray(rawOptions) && rawOptions.length > 0) {
        const cc = String(cart.shipping_address?.country_code || "").trim().toLowerCase();
        const filtered = rawOptions.filter((opt) => {
            if (!opt || opt.enabled === false) return false;
            const zones = Array.isArray(opt.service_zone_countries)
                ? opt.service_zone_countries.map((c) => String(c || "").trim().toLowerCase()).filter(Boolean)
                : [];
            if (cc && zones.length > 0 && !zones.includes(cc)) return false;
            return true;
        });

        if (filtered.length > 0) {
            return filtered.map((opt) => {
                const baseAmountUsd = Number(opt.amount || 0);
                const converted = roundPrice(baseAmountUsd * region.rate, region.currency_code);
                const minSubUsd = Number(opt.min_subtotal || 0);
                const threshold = minSubUsd > 0 ? roundPrice(minSubUsd * region.rate, region.currency_code) : 0;
                const isFree = hasFreePromo || (threshold > 0 && netSubtotal >= threshold);
                const amount = isFree ? 0 : converted;
                return {
                    id: opt.id,
                    name: opt.name,
                    base_amount_usd: baseAmountUsd,
                    min_subtotal: minSubUsd,
                    price_type: opt.price_type || "flat",
                    provider_id: opt.provider_id || "manual_manual",
                    location_id: opt.location_id || "loc_eu",
                    service_zone_countries: opt.service_zone_countries || [],
                    service_zone: { fulfillment_set: { type: "shipping" } },
                    price_rules: threshold > 0
                        ? [{ attribute: "item_total", operator: "gte", value: String(threshold) }]
                        : [],
                    amount,
                    formatted_amount: amount === 0 ? "Free" : formatMoney(amount, region.currency_code),
                };
            });
        }
    }

    const stdAmount = roundPrice(10 * region.rate, region.currency_code);
    const expAmount = roundPrice(20 * region.rate, region.currency_code);
    const freeThreshold = cart.free_shipping_threshold ?? roundPrice(FREE_SHIPPING_THRESHOLD * region.rate, region.currency_code);
    const stdFree = hasFreePromo || cart.free_shipping_remaining === 0;
    return [
        {
            id: "so_standard",
            name: "Standard Shipping (2-3 business days)",
            base_amount_usd: 10,
            min_subtotal: FREE_SHIPPING_THRESHOLD,
            price_type: "flat",
            service_zone: { fulfillment_set: { type: "shipping" } },
            price_rules: [
                { attribute: "item_total", operator: "gte", value: String(freeThreshold) },
            ],
            amount: stdFree ? 0 : stdAmount,
            formatted_amount: stdFree ? "Free" : formatMoney(stdAmount, region.currency_code),
        },
        {
            id: "so_express",
            name: "Express Shipping (1-2 business days)",
            base_amount_usd: 20,
            min_subtotal: 0,
            price_type: "flat",
            service_zone: { fulfillment_set: { type: "shipping" } },
            price_rules: [],
            amount: hasFreePromo ? 0 : expAmount,
            formatted_amount: hasFreePromo ? "Free" : formatMoney(expAmount, region.currency_code),
        },
    ];
}

function calculatePriceForShippingOption(optionId, cartId, data = {}, deps = {}) {
    const options = listShippingOptions(cartId, deps);
    const found = options.find((o) => o.id === optionId);
    if (!found) throw new Error("Shipping option not found");
    return found;
}

function addShippingMethod(cartId, optionId, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const options = listShippingOptions(cartId, deps);
    const chosen = options.find((o) => o.id === optionId);
    if (!chosen) throw new Error("Shipping option not found");
    cart.shipping_methods = [chosen];
    return saveCartState(cart, deps);
}

function createPaymentSession(cartId, providerId = "pp_system_default", data = {}, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const existingSessions = cart.payment_collection?.payment_sessions || [];
    const existingForProvider = existingSessions.find((s) => s.provider_id === providerId);
    const sessionData = { ...(data || {}) };
    let sessionStatus = "authorized";

    if (providerId === "pp_stripe_stripe") {
        const stripeSecretKey = getEnv("STRIPE_SECRET_KEY");
        if (stripeSecretKey && Number(cart.total || 0) > 0) {
            const amountMinor = toMinorUnits(cart.total, cart.currency_code);
            const currency = String(cart.currency_code || "usd").toLowerCase();
            const existingPiId = sessionData.payment_intent_id || existingForProvider?.data?.payment_intent_id;
            const url = existingPiId
                ? `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(existingPiId)}`
                : "https://api.stripe.com/v1/payment_intents";
            const formParams = existingPiId
                ? { amount: amountMinor, currency }
                : {
                      amount: amountMinor,
                      currency,
                      "automatic_payment_methods[enabled]": "true",
                      "metadata[cart_id]": cart.id,
                      receipt_email: cart.email || "",
                  };
            const res = sendHttpRequest(
                {
                    url,
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${stripeSecretKey}`,
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    body: encodeFormUrlEncoded(formParams),
                    timeout: 15,
                },
                deps
            );
            const json = getHttpJson(res);
            if (!res || Number(res.statusCode || 0) >= 400 || !json?.id) {
                throw new Error(json?.error?.message || "Failed to initialize Stripe PaymentIntent");
            }
            sessionData.payment_intent_id = json.id;
            sessionData.client_secret = json.client_secret;
            sessionData.stripe_status = json.status;
            sessionData.mode = "live";
            sessionStatus = json.status === "succeeded" || json.status === "requires_capture" ? "authorized" : "pending";
        } else {
            sessionData.mode = "test";
        }
    } else if (providerId === "pp_adyen_adyen") {
        const adyenApiKey = getEnv("ADYEN_API_KEY");
        const adyenMerchantAccount = getEnv("ADYEN_MERCHANT_ACCOUNT");
        if (adyenApiKey && adyenMerchantAccount && Number(cart.total || 0) > 0) {
            const amountMinor = toMinorUnits(cart.total, cart.currency_code);
            const currency = String(cart.currency_code || "usd").toUpperCase();
            const returnUrl =
                sessionData.return_url ||
                `${getBaseUrl()}/api/payment-return?cart_id=${encodeURIComponent(cart.id)}`;
            const payload = {
                merchantAccount: adyenMerchantAccount,
                amount: { value: amountMinor, currency },
                reference: cart.id,
                returnUrl,
                countryCode: String(cart.shipping_address?.country_code || "US").toUpperCase(),
                metadata: { cart_id: cart.id },
            };
            if (cart.email) payload.shopperEmail = cart.email;
            const res = sendHttpRequest(
                {
                    url: `${getAdyenCheckoutBaseUrl()}/sessions`,
                    method: "POST",
                    headers: {
                        "X-API-Key": adyenApiKey,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify(payload),
                    timeout: 15,
                },
                deps
            );
            const json = getHttpJson(res);
            if (!res || Number(res.statusCode || 0) >= 400 || !json?.id) {
                throw new Error(json?.message || "Failed to initialize Adyen session");
            }
            sessionData.session_id = json.id;
            sessionData.session_data = json.sessionData;
            sessionData.payment_intent_id = json.id;
            sessionData.mode = "live";
            sessionStatus = "pending";
        } else {
            sessionData.mode = "test";
        }
    }

    const session = {
        id: existingForProvider?.id || `payses_${Date.now().toString(36)}`,
        provider_id: providerId,
        status: sessionStatus,
        amount: cart.total,
        data: sessionData,
    };
    const otherSessions = existingSessions.filter((s) => s.provider_id !== providerId);
    cart.payment_collection = {
        id: cart.payment_collection?.id || `paycol_${Date.now().toString(36)}`,
        payment_sessions: [session, ...otherSessions],
    };
    return saveCartState(cart, deps);
}

function verifyPaymentSession(cart, deps = {}) {
    if (!cart || Number(cart.total || 0) <= 0 || deps.skipPaymentVerification) {
        return { verified: true, payment_intent_id: deps.paymentIntentId || "" };
    }
    const paySession = cart.payment_collection?.payment_sessions?.[0];
    if (!paySession) {
        return { verified: true, payment_intent_id: deps.paymentIntentId || "" };
    }
    const providerId = paySession.provider_id;
    const piId = deps.paymentIntentId || paySession.data?.payment_intent_id || "";

    if (providerId === "pp_stripe_stripe") {
        const stripeSecretKey = getEnv("STRIPE_SECRET_KEY");
        if (stripeSecretKey) {
            if (!piId) {
                throw new Error("Stripe PaymentIntent is missing for this checkout session");
            }
            const res = sendHttpRequest(
                {
                    url: `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(piId)}`,
                    method: "GET",
                    headers: { Authorization: `Bearer ${stripeSecretKey}` },
                    timeout: 15,
                },
                deps
            );
            const json = getHttpJson(res);
            if (!res || Number(res.statusCode || 0) >= 400 || !json?.id) {
                throw new Error(json?.error?.message || "Could not verify Stripe PaymentIntent");
            }
            if (json.status !== "succeeded" && json.status !== "requires_capture") {
                throw new Error(`Stripe payment not completed (status: ${json.status})`);
            }
            paySession.status = "authorized";
            paySession.data = { ...(paySession.data || {}), stripe_status: json.status, payment_intent_id: json.id };
            saveCartState(cart, deps);
            return { verified: true, payment_intent_id: json.id };
        }
    } else if (providerId === "pp_adyen_adyen") {
        const adyenApiKey = getEnv("ADYEN_API_KEY");
        const adyenMerchantAccount = getEnv("ADYEN_MERCHANT_ACCOUNT");
        if (adyenApiKey && adyenMerchantAccount) {
            const redirectResult = deps.redirectResult || paySession.data?.redirectResult;
            if (redirectResult) {
                const res = sendHttpRequest(
                    {
                        url: `${getAdyenCheckoutBaseUrl()}/payments/details`,
                        method: "POST",
                        headers: {
                            "X-API-Key": adyenApiKey,
                            "Content-Type": "application/json",
                        },
                        body: JSON.stringify({ details: { redirectResult } }),
                        timeout: 15,
                    },
                    deps
                );
                const json = getHttpJson(res);
                const code = String(json?.resultCode || "");
                if (!res || Number(res.statusCode || 0) >= 400 || !["Authorised", "Pending", "Received"].includes(code)) {
                    throw new Error(json?.refusalReason || json?.message || `Adyen payment not authorized (${code || "unknown"})`);
                }
                const ref = json.pspReference || piId;
                paySession.status = "authorized";
                paySession.data = { ...(paySession.data || {}), resultCode: code, pspReference: ref, payment_intent_id: ref };
                saveCartState(cart, deps);
                return { verified: true, payment_intent_id: ref };
            }
            if (paySession.status !== "authorized") {
                throw new Error("Adyen payment session has not been authorized");
            }
        }
    }
    return { verified: true, payment_intent_id: piId };
}

function updatePaymentSession(cartId, sessionId, data = {}, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    const sessions = cart.payment_collection?.payment_sessions || [];
    const target = sessions.find((s) => s.id === sessionId) || sessions[0];
    if (!target) throw new Error("Payment session not found");
    target.data = { ...(target.data || {}), ...(data || {}) };
    if (data?.status) target.status = data.status;
    return saveCartState(cart, deps);
}

function completeCart(cartId, customerEmail = null, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    const idempotencyKey = String(deps.idempotencyKey || "").trim();
    const incomingPiId = String(deps.paymentIntentId || "").trim();

    // Idempotent lookup before reading/mutating cart
    if (idempotencyKey) {
        const existingByKey = app
            ? pbGetOrderByIdempotencyKey(app, idempotencyKey)
            : Object.values(state.orders).find((o) => o.idempotency_key === idempotencyKey) || null;
        if (existingByKey) return existingByKey;
    }
    if (incomingPiId) {
        const existingByPi = app
            ? pbGetOrderByPaymentIntentId(app, incomingPiId)
            : Object.values(state.orders).find((o) => o.payment_intent_id === incomingPiId) || null;
        if (existingByPi) return existingByPi;
    }

    const cart = getOrCreateCart(cartId, null, deps);
    if (!cart.items || cart.items.length === 0) {
        throw new Error("Cannot place order with an empty cart");
    }
    if (!cart.shipping_address || !cart.shipping_address.address_1) {
        throw new Error("Shipping address is required");
    }
    if (!cart.shipping_methods || cart.shipping_methods.length === 0) {
        const availableOptions = listShippingOptions(cart, deps);
        const defaultOpt = availableOptions.find((o) => o.id === "so_standard") || availableOptions[0];
        if (!defaultOpt) throw new Error("No shipping options available for this address");
        addShippingMethod(cart.id, defaultOpt.id, deps);
    }
    if (!cart.payment_collection) {
        createPaymentSession(cart.id, "pp_system_default", {}, deps);
    }

    const refreshed = getOrCreateCart(cart.id, null, deps);
    const payVerification = verifyPaymentSession(refreshed, deps);
    const resolvedPiId = incomingPiId || payVerification.payment_intent_id || refreshed.payment_collection?.payment_sessions?.[0]?.data?.payment_intent_id || "";

    if (resolvedPiId) {
        const existingByPi = app
            ? pbGetOrderByPaymentIntentId(app, resolvedPiId)
            : Object.values(state.orders).find((o) => o.payment_intent_id === resolvedPiId) || null;
        if (existingByPi) return existingByPi;
    }

    // 1. Validate available stock upfront before creating order or mutating inventory
    const catalog = getCatalogBackend(deps);
    const inventoryItems = Array.isArray(deps.inventoryItems)
        ? deps.inventoryItems
        : (app ? pbListInventoryItems(app) : []);
    const matchedItems = [];
    for (let i = 0; i < (refreshed.items || []).length; i++) {
        const item = refreshed.items[i];
        const qty = Number(item.quantity || 0);
        const prod = catalog.products.find((p) => p.id === item.product_id);
        const variant = prod?.variants?.find((v) => v.id === item.variant_id);
        const invItem = inventoryItems.find((inv) =>
            (variant?.id && inv.variant_id === variant.id) || (variant?.sku && inv.sku === variant.sku)
        ) || null;
        if (variant && variant.manage_inventory && !variant.allow_backorder) {
            const available = invItem && invItem.manage_inventory && !invItem.allow_backorder
                ? Math.max(0, Number(invItem.stocked_quantity || 0) - Number(invItem.reserved_quantity || 0))
                : Number(variant.inventory_quantity || 0);
            if (available < qty) {
                throw new Error(`Insufficient stock for ${item.product_title || item.title || variant.title || variant.sku || variant.id} (available: ${Math.max(0, available)}, requested: ${qty})`);
            }
        }
        matchedItems.push({ item, prod, variant, invItem, qty });
    }

    const displayId = app ? pbGetNextOrderDisplayId(app, state.orderCounter) : ++state.orderCounter;
    state.orderCounter = Math.max(state.orderCounter, displayId);
    const orderId = `order_${displayId}`;

    const order = {
        id: orderId,
        display_id: displayId,
        status: "completed",
        fulfillment_status: "not_fulfilled",
        payment_status: "captured",
        email: refreshed.email || customerEmail || "guest@pocketstore.example",
        customer_id: refreshed.customer_id || null,
        currency_code: refreshed.currency_code,
        items: refreshed.items.map((i) => ({ ...i })),
        shipping_address: { ...refreshed.shipping_address },
        billing_address: refreshed.billing_address ? { ...refreshed.billing_address } : { ...refreshed.shipping_address },
        shipping_methods: refreshed.shipping_methods.map((m) => ({ ...m })),
        promotions: refreshed.promotions.map((p) => ({ ...p })),
        payment_collection: refreshed.payment_collection,
        subtotal: refreshed.subtotal,
        discount_total: refreshed.discount_total,
        shipping_total: refreshed.shipping_total,
        tax_total: refreshed.tax_total,
        total: refreshed.total,
        formatted_subtotal: refreshed.formatted_subtotal,
        formatted_discount_total: refreshed.formatted_discount_total,
        formatted_shipping_total: refreshed.formatted_shipping_total,
        formatted_tax_total: refreshed.formatted_tax_total,
        formatted_total: refreshed.formatted_total,
        created_at: new Date().toISOString(),
        idempotency_key: idempotencyKey || "",
        payment_intent_id: resolvedPiId || "",
        transfer_token: secureRandomToken("tr_", 16),
        transfer_status: "none",
    };

    const commitCompletion = (txApp) => {
        for (let i = 0; i < matchedItems.length; i++) {
            const { item, prod, variant, invItem, qty } = matchedItems[i];
            if (variant && variant.manage_inventory && !variant.allow_backorder) {
                variant.inventory_quantity = Math.max(0, Number(variant.inventory_quantity || 0) - qty);
                if (txApp && prod) pbSaveProductVariants(txApp, prod.id, prod.variants);
            }
            if (invItem && (!variant || variant.manage_inventory)) {
                invItem.reserved_quantity = Number(invItem.reserved_quantity || 0) + qty;
                if (txApp) {
                    pbSaveInventoryItem(txApp, invItem);
                    pbSaveReservation(txApp, {
                        id: `res_${orderId}_${item.id || variant?.id || i}`,
                        inventory_item_id: invItem.id,
                        location_id: invItem.location_id || "loc_eu",
                        line_item_id: item.id || "",
                        order_id: orderId,
                        quantity: qty,
                        description: `Order #${displayId} (${item.product_title || item.title || variant?.title || variant?.sku || ""})`,
                    });
                }
            }
        }
        if (txApp) {
            pbSaveOrder(txApp, order);
            pbDeleteCart(txApp, refreshed.id);
            if (Array.isArray(refreshed.promotions) && refreshed.promotions.length > 0) {
                const dbPromos = pbListPromotions(txApp) || [];
                refreshed.promotions.forEach((applied) => {
                    const dbPromo = dbPromos.find((p) => p.code === applied.code || (applied.id && p.id === applied.id));
                    if (dbPromo) {
                        dbPromo.used_count = Number(dbPromo.used_count || 0) + 1;
                        pbSavePromotion(txApp, dbPromo);
                    }
                });
            }
        }
    };

    if (app && typeof app.runInTransaction === "function") {
        app.runInTransaction((txApp) => commitCompletion(txApp));
    } else {
        commitCompletion(app);
    }

    state.orders[orderId] = order;
    if (!app) {
        persistOrderToPocketBase(order);
    }
    delete state.carts[refreshed.id];
    if (order.email && !order.email.endsWith("@pocketstore.example")) {
        const orderUrl = `${getBaseUrl()}/order/${order.id}/confirmed`;
        sendTransactionalEmail({
            to: order.email,
            subject: `Order #${order.display_id} confirmed`,
            html: `<p>Thank you for your order #${order.display_id} (${order.formatted_total}). <a href="${orderUrl}">View Order</a></p>`,
            text: `Thank you for your order #${order.display_id} (${order.formatted_total}): ${orderUrl}`,
        }, deps);
    }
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
    if (!order || !token || order.transfer_token !== token) {
        throw new Error("Invalid order transfer token");
    }
    if (order.transfer_status === "accepted" || order.transfer_status === "declined") {
        throw new Error(`Order transfer has already been ${order.transfer_status}`);
    }
    const targetEmail = order.transfer_requested_email || newEmail;
    if (targetEmail) order.email = String(targetEmail).trim().toLowerCase();
    order.transfer_status = "accepted";
    const app = getPbApp(deps);
    if (app) pbSaveOrder(app, order);
    return order;
}

function declineOrderTransfer(orderId, token, deps = {}) {
    const order = getOrder(orderId, deps);
    if (!order || !token || order.transfer_token !== token) {
        throw new Error("Invalid order transfer token");
    }
    if (order.transfer_status === "accepted" || order.transfer_status === "declined") {
        throw new Error(`Order transfer has already been ${order.transfer_status}`);
    }
    order.transfer_status = "declined";
    const app = getPbApp(deps);
    if (app) pbSaveOrder(app, order);
    return order;
}

function registerCustomer({ email, password, first_name, last_name, phone, require_verification = false }, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !password) throw new Error("Email and password are required");
    const existing = app ? pbGetCustomerByEmail(app, cleanEmail) : state.customers[cleanEmail];
    if (existing) throw new Error("Account already exists");
    const verificationToken = require_verification
        ? secureRandomToken("ver_", 20)
        : "";
    const customer = {
        id: `cus_${Date.now().toString(36)}`,
        email: cleanEmail,
        password: hashPassword(password),
        first_name: String(first_name || "").trim(),
        last_name: String(last_name || "").trim(),
        phone: String(phone || "").trim(),
        addresses: [],
        verified: !require_verification,
        verification_token: verificationToken,
        verification_expires_at: require_verification ? new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString() : "",
    };
    const token = require_verification
        ? null
        : secureRandomToken("tok_", 20);
    if (app) {
        pbSaveCustomer(app, customer);
        if (token) pbSaveToken(app, token, customer.id, cleanEmail);
    } else {
        state.customers[cleanEmail] = customer;
        if (token) state.tokens[token] = cleanEmail;
    }
    if (require_verification && verificationToken) {
        const verifyUrl = `${getBaseUrl()}/verify-account?token=${encodeURIComponent(verificationToken)}`;
        sendTransactionalEmail({
            to: cleanEmail,
            subject: "Verify your account",
            html: `<p>Welcome! Please verify your email address by clicking <a href="${verifyUrl}">Verify Account</a>.</p>`,
            text: `Welcome! Verify your account: ${verifyUrl}`,
        }, deps);
    }
    return {
        token,
        customer: sanitizeCustomer(customer),
        verification_required: Boolean(require_verification),
        verification_token: verificationToken || undefined,
    };
}

function loginCustomer({ email, password }, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    const cleanEmail = String(email || "").trim().toLowerCase();
    const customer = (app && pbGetCustomerByEmail(app, cleanEmail)) || state.customers[cleanEmail];
    if (!customer || !verifyPassword(customer.password, password)) {
        throw new Error("Invalid email or password");
    }
    if (customer.verified === false) {
        const err = new Error("Email verification required before signing in");
        err.code = "verification_required";
        throw err;
    }
    const token = secureRandomToken("tok_", 20);
    if (app) pbSaveToken(app, token, customer.id, cleanEmail);
    else state.tokens[token] = cleanEmail;
    return { token, customer: sanitizeCustomer(customer) };
}

function logoutCustomer(token, deps = {}) {
    if (!token) return true;
    const app = getPbApp(deps);
    if (app) pbDeleteToken(app, token);
    const state = getDemoState();
    delete state.tokens[token];
    return true;
}

function requestVerificationEmail(email, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    const cleanEmail = String(email || "").trim().toLowerCase();
    const customer = (app && pbGetCustomerByEmail(app, cleanEmail)) || state.customers[cleanEmail];
    if (!customer) throw new Error("Account not found");
    const verificationToken = secureRandomToken("ver_", 20);
    customer.verification_token = verificationToken;
    customer.verification_expires_at = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
    if (app) pbSaveCustomer(app, customer);
    const verifyUrl = `/verify-account?token=${encodeURIComponent(verificationToken)}`;
    sendTransactionalEmail({
        to: cleanEmail,
        subject: "Verify your email address",
        html: `<p>Click <a href="${getBaseUrl()}${verifyUrl}">here</a> to verify your account.</p>`,
        text: `Verify your account: ${getBaseUrl()}${verifyUrl}`,
    }, deps);
    return {
        verification_token: verificationToken,
        verify_url: verifyUrl,
    };
}

function requestCustomerPasswordReset(email, deps = {}) {
    const state = getDemoState();
    const app = getPbApp(deps);
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) throw new Error("Valid email is required");
    const customer = (app && pbGetCustomerByEmail(app, cleanEmail)) || state.customers[cleanEmail];
    if (!customer) {
        return { ok: true };
    }
    const resetToken = secureRandomToken("rst_", 24);
    customer.reset_token = resetToken;
    customer.reset_expires_at = new Date(Date.now() + 1000 * 60 * 60).toISOString();
    if (app) pbSaveCustomer(app, customer);
    const resetUrl = `/account/reset-password?token=${encodeURIComponent(resetToken)}`;
    sendTransactionalEmail({
        to: cleanEmail,
        subject: "Reset your password",
        html: `<p>We received a password reset request. <a href="${getBaseUrl()}${resetUrl}">Reset Password</a></p>`,
        text: `Reset your password: ${getBaseUrl()}${resetUrl}`,
    }, deps);
    return { ok: true, reset_token: resetToken, reset_url: resetUrl };
}

function resetCustomerPassword(token, newPassword, deps = {}) {
    const cleanToken = String(token || "").trim();
    const pass = String(newPassword || "");
    if (!cleanToken) throw new Error("Reset token is required");
    if (pass.length < 6) throw new Error("Password must be at least 6 characters");
    const state = getDemoState();
    const app = getPbApp(deps);
    let customer = app ? pbGetCustomerByResetToken(app, cleanToken) : null;
    if (!customer) {
        customer = Object.values(state.customers).find((c) => c.reset_token === cleanToken) || null;
    }
    if (!customer) throw new Error("Invalid or expired reset token");
    if (customer.reset_expires_at) {
        const expMs = Date.parse(customer.reset_expires_at);
        if (!Number.isNaN(expMs) && expMs < Date.now()) {
            throw new Error("Reset token has expired");
        }
    }
    customer.password = hashPassword(pass);
    customer.reset_token = "";
    customer.reset_expires_at = "";
    if (app) pbSaveCustomer(app, customer);
    return { ok: true, email: customer.email };
}

function confirmEmailVerification(verificationToken, deps = {}) {
    const cleanToken = String(verificationToken || "").trim();
    if (!cleanToken) throw new Error("Verification token is required");
    const state = getDemoState();
    const app = getPbApp(deps);
    let customer = app ? pbGetCustomerByVerificationToken(app, cleanToken) : null;
    if (!customer) {
        customer = Object.values(state.customers).find((c) => c.verification_token === cleanToken) || null;
    }
    if (!customer) throw new Error("Invalid or expired verification token");
    if (customer.verification_expires_at) {
        const expMs = Date.parse(customer.verification_expires_at);
        if (!Number.isNaN(expMs) && expMs < Date.now()) {
            throw new Error("Verification token has expired");
        }
    }
    customer.verified = true;
    customer.verification_token = "";
    customer.verification_expires_at = "";
    const sessionToken = secureRandomToken("tok_", 20);
    if (app) {
        pbSaveCustomer(app, customer);
        pbSaveToken(app, sessionToken, customer.id, customer.email);
    } else {
        state.tokens[sessionToken] = customer.email;
    }
    return { token: sessionToken, customer: sanitizeCustomer(customer) };
}

function sanitizeCustomer(customer) {
    if (!customer) return null;
    const { password, verification_token, verification_expires_at, ...safe } = customer;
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
    if (data.password) {
        if (data.old_password !== undefined && !verifyPassword(customer.password, data.old_password)) {
            throw new Error("Current password is incorrect");
        }
        customer.password = hashPassword(data.password);
    }
    return saveCustomerRecord(customer, deps);
}

function addCustomerAddress(token, address, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) throw new Error("Unauthorized");
    if (address.is_default_shipping) {
        customer.addresses.forEach((a) => { a.is_default_shipping = false; });
    }
    if (address.is_default_billing) {
        customer.addresses.forEach((a) => { a.is_default_billing = false; });
    }
    const newAddr = {
        id: `addr_${Date.now().toString(36)}`,
        first_name: address.first_name || customer.first_name,
        last_name: address.last_name || customer.last_name,
        company: address.company || "",
        address_1: address.address_1 || "",
        address_2: address.address_2 || "",
        city: address.city || "",
        province: address.province || "",
        postal_code: address.postal_code || "",
        country_code: (address.country_code || "us").toLowerCase(),
        phone: address.phone || customer.phone || "",
        is_default_shipping: Boolean(address.is_default_shipping),
        is_default_billing: Boolean(address.is_default_billing),
    };
    customer.addresses.push(newAddr);
    return saveCustomerRecord(customer, deps);
}

function updateCustomerAddress(token, addressId, address = {}, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) throw new Error("Unauthorized");
    const existing = customer.addresses.find((a) => a.id === addressId);
    if (!existing) throw new Error("Address not found");
    if (address.is_default_shipping) {
        customer.addresses.forEach((a) => { a.is_default_shipping = false; });
    }
    if (address.is_default_billing) {
        customer.addresses.forEach((a) => { a.is_default_billing = false; });
    }
    Object.assign(existing, {
        first_name: address.first_name !== undefined ? address.first_name : existing.first_name,
        last_name: address.last_name !== undefined ? address.last_name : existing.last_name,
        company: address.company !== undefined ? address.company : (existing.company || ""),
        address_1: address.address_1 !== undefined ? address.address_1 : existing.address_1,
        address_2: address.address_2 !== undefined ? address.address_2 : existing.address_2,
        city: address.city !== undefined ? address.city : existing.city,
        province: address.province !== undefined ? address.province : existing.province,
        postal_code: address.postal_code !== undefined ? address.postal_code : existing.postal_code,
        country_code: address.country_code !== undefined ? String(address.country_code).toLowerCase() : existing.country_code,
        phone: address.phone !== undefined ? address.phone : existing.phone,
        is_default_shipping: address.is_default_shipping !== undefined ? Boolean(address.is_default_shipping) : Boolean(existing.is_default_shipping),
        is_default_billing: address.is_default_billing !== undefined ? Boolean(address.is_default_billing) : Boolean(existing.is_default_billing),
    });
    return saveCustomerRecord(customer, deps);
}

function deleteCustomerAddress(token, addressId, deps = {}) {
    const customer = getCustomerByToken(token, deps);
    if (!customer) throw new Error("Unauthorized");
    customer.addresses = customer.addresses.filter((a) => a.id !== addressId);
    return saveCustomerRecord(customer, deps);
}

function requestOrderTransfer(orderId, targetEmail, deps = {}) {
    const order = getOrder(orderId, deps);
    if (!order) throw new Error("Order not found");
    const email = String(targetEmail || "").trim().toLowerCase();
    if (!email || !email.includes("@")) throw new Error("Valid target email is required");
    order.transfer_requested_email = email;
    order.transfer_status = "pending";
    const app = getPbApp(deps);
    if (app) pbSaveOrder(app, order);
    const transferUrl = `/order/${order.id}/transfer/${order.transfer_token}`;
    sendTransactionalEmail({
        to: email,
        subject: `Order #${order.display_id || order.id} transfer request`,
        html: `<p>You have been invited to claim order #${order.display_id || order.id}. <a href="${getBaseUrl()}${transferUrl}">Review Transfer</a></p>`,
        text: `Review order transfer: ${getBaseUrl()}${transferUrl}`,
    }, deps);
    return {
        order,
        transfer_url: transferUrl,
    };
}

function decodeBuyItemId(rawId) {
    const id = String(rawId || "").trim();
    if (!id.startsWith("~")) return id;
    try {
        const b64 = id.slice(1).replace(/-/g, "+").replace(/_/g, "/");
        if (typeof Buffer !== "undefined") {
            return Buffer.from(b64, "base64").toString("utf8");
        }
        if (typeof atob === "function") {
            return atob(b64);
        }
    } catch (_) {}
    return id;
}

function parseBuyItemsParam(itemsParam) {
    const raw = decodeURIComponent(String(itemsParam || "").trim());
    if (!raw) return [];
    return raw
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
            const [rawId, qtyStr] = part.split(":");
            const quantity = Math.min(MAX_LINE_ITEM_QUANTITY, Math.max(1, parseInt(qtyStr, 10) || 1));
            return { variant_id: decodeBuyItemId(rawId), quantity };
        })
        .filter((item) => item.variant_id);
}

function formatProductMarkdown(product, baseUrl = "", region = null) {
    if (!product) return "";
    const resolvedRegion = region || resolveRegionSync("us");
    const policies = getRegionPolicies(resolvedRegion);
    const currency = resolvedRegion?.currency_code || "usd";
    const variants = product.variants || [];
    const anyInStock = variants.some((v) => isVariantInStock(v));
    const lines = [
        `# ${product.title}`,
        "",
        product.subtitle ? `> ${product.subtitle}` : "",
        "",
        `- **Price**: ${product.formatted_price}${product.formatted_original_price ? ` (was ${product.formatted_original_price})` : ""}`,
        `- **Availability**: ${anyInStock ? "In stock" : "Out of stock"}`,
        product.collection ? `- **Collection**: ${product.collection.title}` : "",
        product.material ? `- **Material**: ${product.material}` : "",
        product.origin_country ? `- **Origin**: ${product.origin_country}` : "",
        baseUrl ? `- **URL**: ${baseUrl}/products/${product.handle}` : "",
        "",
        "## Description",
        product.description || "",
        "",
        "## Variants",
        "| Options | SKU | Price | Availability | Variant ID |",
        "| --- | --- | --- | --- | --- |",
        ...variants.map((v) => {
            const price = formatMoney(v.calculated_price?.calculated_amount || 0, v.calculated_price?.currency_code || currency);
            const avail = isVariantInStock(v) ? "In stock" : "Out of stock";
            return `| ${v.title} | \`${v.sku}\` | ${price} | ${avail} | \`${v.id}\` |`;
        }),
        "",
        "## Buy",
        variants[0] && baseUrl
            ? `- Direct Checkout Link: ${baseUrl}/buy/${variants[0].id}:1`
            : "",
        baseUrl ? `- Add to Cart: \`POST ${baseUrl}/cart/add\` with \`variant_id\` and \`quantity\`` : "",
    ];
    if (policies) {
        lines.push(
            "",
            "## Policies",
            `- **Shipping**: ${formatMoney(policies.shippingRate, currency)} flat rate (handling ${formatDayRange(policies.handlingDays)} business days, transit ${formatDayRange(policies.transitDays)} business days)`,
            `- **Returns**: ${policies.returnWindowDays}-day return window (${policies.freeReturns ? "free returns" : "customer pays return shipping"})`,
            baseUrl ? `- [Shipping Policy](${baseUrl}/shipping) | [Returns Policy](${baseUrl}/returns)` : ""
        );
    }
    return lines.filter((l) => l !== null && l !== undefined && l !== "").join("\n");
}

function buildLlmsTxt(baseUrl = "") {
    const state = getCatalogBackend();
    const regions = state.regions || listRegions();
    const lines = [
        "# Pocket Store",
        "",
        "> Modern essentials, apparel, and everyday gear powered by PocketPages, Vue.js, and Medusa.",
        "",
        "## Regions & Currencies",
        ...regions.map((r) => `- ${r.name}: ${String(r.currency_code || "usd").toUpperCase()} (${(r.countries || []).map((c) => c.iso_2.toUpperCase()).join(", ")})`),
        "",
        "## Shop",
        `- Store Catalog: ${baseUrl}/store`,
        `- Search Template: ${baseUrl}/search?q={query}`,
        ...(state.categories || []).map((c) => `- Category [${c.name}](${baseUrl}/categories/${c.handle})`),
        "",
        "## Buying",
        `- Add to Cart: \`POST ${baseUrl}/cart/add\` (\`variant_id\`, \`quantity\`)`,
        `- Direct Checkout Permalink: \`${baseUrl}/buy/{variant_id}:{quantity}\``,
        `- Variant URL Param: \`${baseUrl}/products/{handle}?v_id={variant_id}\``,
        `- Markdown Product Specs: \`${baseUrl}/products/{handle}/markdown\` or \`Accept: text/markdown\``,
        "",
        "## UCP & Agent Endpoints",
        `- UCP Discovery: ${baseUrl}/.well-known/ucp`,
        `- UCP v1 REST: ${baseUrl}/ucp/v1`,
        `- UCP MCP (Streamable HTTP): ${baseUrl}/ucp/mcp`,
        `- UCP Catalog Search: ${baseUrl}/ucp/v1/catalog/search`,
        "",
        "## Policies & Sitemap",
        `- [Shipping](${baseUrl}/shipping) | [Returns](${baseUrl}/returns) | [Privacy](${baseUrl}/privacy) | [Terms](${baseUrl}/terms) | [Sitemap](${baseUrl}/sitemap.xml)`,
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
    const version = "2026-08-25";
    return {
        ucp: {
            version,
            services: {
                "dev.ucp.shopping": [
                    {
                        version,
                        spec: "https://ucp.dev/2026-08-25/specification/overview",
                        transport: "mcp",
                        endpoint: `${baseUrl}/ucp/mcp`,
                        schema: "https://ucp.dev/2026-08-25/services/shopping/mcp.openrpc.json",
                    },
                    {
                        version,
                        spec: "https://ucp.dev/2026-08-25/specification/overview",
                        transport: "rest",
                        endpoint: `${baseUrl}/ucp/v1`,
                        schema: "https://ucp.dev/2026-08-25/services/shopping/rest.openapi.json",
                    },
                ],
            },
            capabilities: {
                "dev.ucp.shopping.catalog.search": [{ version }],
                "dev.ucp.shopping.catalog.lookup": [{ version }],
                "dev.ucp.shopping.cart": [{ version }],
                "dev.ucp.shopping.checkout": [{ version }],
                "dev.ucp.shopping.permalink": [{ version, config: { endpoint: `${baseUrl}/buy` } }],
            },
            payment_handlers: {},
        },
    };
}

function listCustomerOrders(token, optsOrDeps = {}, maybeDeps = {}) {
    let opts = {};
    let deps = {};
    if (optsOrDeps && optsOrDeps.app) {
        deps = optsOrDeps;
    } else {
        opts = optsOrDeps || {};
        deps = maybeDeps || {};
    }
    const customer = getCustomerByToken(token, deps);
    if (!customer) return [];
    const app = getPbApp(deps);
    let orders = app
        ? pbListOrdersByEmail(app, customer.email)
        : Object.values(getDemoState().orders)
              .filter((o) => o.email.toLowerCase() === customer.email.toLowerCase())
              .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (opts.status) {
        orders = orders.filter((o) => o.status === opts.status);
    }
    const offset = Math.max(0, parseInt(opts.offset, 10) || 0);
    const limit = opts.limit ? Math.max(1, parseInt(opts.limit, 10)) : orders.length;
    return orders.slice(offset, offset + limit);
}

function verifyStripeSignature(rawBody, sigHeader, secret, toleranceSec = 300) {
    if (!secret || !sigHeader) return false;
    const parts = String(sigHeader)
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean);
    let timestamp = "";
    const v1Sigs = [];
    parts.forEach((p) => {
        const idx = p.indexOf("=");
        if (idx <= 0) return;
        const k = p.slice(0, idx).trim();
        const v = p.slice(idx + 1).trim();
        if (k === "t") timestamp = v;
        if (k === "v1") v1Sigs.push(v);
    });
    if (!timestamp || v1Sigs.length === 0) return false;
    if (toleranceSec > 0) {
        const tsNum = Number(timestamp);
        const nowSec = Math.floor(Date.now() / 1000);
        if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > toleranceSec) {
            return false;
        }
    }
    const expected = signHmacSha256(`${timestamp}.${rawBody}`, secret);
    if (!expected) return false;
    return v1Sigs.some((sig) => constantTimeEqual(sig, expected));
}

function handleStripeWebhook(rawBody, sigHeader, deps = {}) {
    const secret = deps.webhookSecret !== undefined ? deps.webhookSecret : getEnv("STRIPE_WEBHOOK_SECRET");
    if (!secret) {
        return { status: 400, body: { error: "Stripe webhook secret not configured" } };
    }
    if (!verifyStripeSignature(rawBody, sigHeader, secret, deps.toleranceSec ?? 300)) {
        return { status: 400, body: { error: "Invalid Stripe webhook signature" } };
    }
    let event = null;
    try {
        event = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    } catch (_) {
        return { status: 400, body: { error: "Invalid JSON payload" } };
    }
    if (!event?.id || !event?.type) {
        return { status: 400, body: { error: "Missing Stripe event id or type" } };
    }

    const app = getPbApp(deps);
    const state = getDemoState();
    state.webhookEvents = state.webhookEvents || {};
    const alreadyProcessed = app ? pbHasWebhookEvent(app, event.id) : !!state.webhookEvents[event.id];
    if (alreadyProcessed) {
        return { status: 200, body: { received: true, duplicate: true } };
    }

    let orderId = null;
    if (event.type === "payment_intent.succeeded") {
        const pi = event.data?.object || {};
        const piId = String(pi.id || "").trim();
        const cartId = String(pi.metadata?.cart_id || "").trim();
        if (piId) {
            const existingOrder = app
                ? pbGetOrderByPaymentIntentId(app, piId)
                : Object.values(state.orders).find((o) => o.payment_intent_id === piId) || null;
            if (existingOrder) {
                orderId = existingOrder.id;
            } else if (cartId) {
                try {
                    const order = completeCart(cartId, pi.receipt_email || null, {
                        ...deps,
                        paymentIntentId: piId,
                        idempotencyKey: piId,
                        skipPaymentVerification: true,
                    });
                    orderId = order?.id || null;
                } catch (err) {
                    return { status: 400, body: { error: err?.message || "Failed to complete cart from webhook" } };
                }
            }
        }
    }

    const evtRecord = {
        event_id: event.id,
        provider: "stripe",
        type: event.type,
        payload: event,
        processed_at: new Date().toISOString(),
    };
    if (app) pbRecordWebhookEvent(app, evtRecord);
    else state.webhookEvents[event.id] = evtRecord;

    return { status: 200, body: { received: true, order_id: orderId } };
}

function handleAdyenWebhook(rawBody, deps = {}) {
    let payload = null;
    try {
        payload = typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody;
    } catch (_) {
        return { status: 400, body: { error: "Invalid JSON payload" } };
    }
    const items = Array.isArray(payload?.notificationItems) ? payload.notificationItems : [];
    const app = getPbApp(deps);
    const state = getDemoState();
    state.webhookEvents = state.webhookEvents || {};
    const processedOrders = [];

    for (let i = 0; i < items.length; i++) {
        const item = items[i]?.NotificationRequestItem || items[i];
        if (!item || !item.pspReference) continue;
        const eventId = `adyen_${item.pspReference}_${item.eventCode || "UNKNOWN"}`;
        const already = app ? pbHasWebhookEvent(app, eventId) : !!state.webhookEvents[eventId];
        if (already) continue;

        if (item.eventCode === "AUTHORISATION" && String(item.success).toLowerCase() === "true") {
            const piId = String(item.pspReference).trim();
            const cartId = String(item.merchantReference || item.additionalData?.["metadata.cart_id"] || "").trim();
            const existingOrder = app
                ? pbGetOrderByPaymentIntentId(app, piId)
                : Object.values(state.orders).find((o) => o.payment_intent_id === piId) || null;
            if (existingOrder) {
                processedOrders.push(existingOrder.id);
            } else if (cartId) {
                try {
                    const order = completeCart(cartId, item.additionalData?.shopperEmail || null, {
                        ...deps,
                        paymentIntentId: piId,
                        idempotencyKey: piId,
                        skipPaymentVerification: true,
                    });
                    if (order?.id) processedOrders.push(order.id);
                } catch (_) {}
            }
        }

        const evtRecord = {
            event_id: eventId,
            provider: "adyen",
            type: item.eventCode || "UNKNOWN",
            payload: item,
            processed_at: new Date().toISOString(),
        };
        if (app) pbRecordWebhookEvent(app, evtRecord);
        else state.webhookEvents[eventId] = evtRecord;
    }

    return { status: 200, body: { notificationResponse: "[accepted]", order_ids: processedOrders } };
}

module.exports = {
    listRegions,
    resolveRegionSync,
    listLocales,
    listPaymentProviders,
    getPaymentInfo,
    getPaymentErrorMessage,
    listCollections,
    listCategories,
    listProducts,
    getProductByHandle,
    isVariantInStock,
    isSimpleProduct,
    isEmpty,
    compareAddresses,
    getPricesForVariant,
    getProductPrice,
    findMissingVariantIds,
    getOrCreateCart,
    addLineItem,
    updateLineItem,
    removeLineItem,
    applyPromoCode,
    removePromoCode,
    applyPromotions,
    updateCartLocale,
    transferCart,
    updateCartAddresses,
    listShippingOptions,
    calculatePriceForShippingOption,
    addShippingMethod,
    createPaymentSession,
    updatePaymentSession,
    verifyPaymentSession,
    verifyStripeSignature,
    handleStripeWebhook,
    handleAdyenWebhook,
    completeCart,
    getOrder,
    requestOrderTransfer,
    acceptOrderTransfer,
    declineOrderTransfer,
    registerCustomer,
    loginCustomer,
    logoutCustomer,
    requestVerificationEmail,
    confirmEmailVerification,
    requestCustomerPasswordReset,
    resetCustomerPassword,
    sendTransactionalEmail,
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
