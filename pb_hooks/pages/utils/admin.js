const {
    DEFAULT_REGION_STORE_POLICIES,
    STORE_PROMO_CODES,
} = require("./constants.js");
const {
    getPbApp,
    pbListRegions,
    pbSaveRegion,
    pbDeleteRegion,
    pbListCollections,
    pbSaveCollection,
    pbDeleteCollection,
    pbListCategories,
    pbSaveCategory,
    pbDeleteCategory,
    pbListAllProducts,
    pbGetProductById,
    pbSaveProduct,
    pbSaveProductVariants,
    pbDeleteProduct,
    pbListAllOrders,
    pbGetOrder,
    pbSaveOrder,
    pbGetNextOrderDisplayId,
    pbListAllCustomers,
    pbGetCustomerByEmail,
    pbSaveCustomer,
    pbDeleteCustomer,
    pbListPromotions,
    pbSavePromotion,
    pbDeletePromotion,
    pbGetStoreSettings,
    pbSaveStoreSettings,
    pbListSalesChannels,
    pbSaveSalesChannel,
    pbDeleteSalesChannel,
    pbListApiKeys,
    pbSaveApiKey,
    pbDeleteApiKey,
    pbListTaxRegions,
    pbSaveTaxRegion,
    pbDeleteTaxRegion,
    pbListStockLocations,
    pbSaveStockLocation,
    pbDeleteStockLocation,
    pbListInventoryItems,
    pbSaveInventoryItem,
    pbDeleteInventoryItem,
    pbListReservations,
    pbSaveReservation,
    pbDeleteReservation,
    pbListShippingProfiles,
    pbSaveShippingProfile,
    pbDeleteShippingProfile,
    pbListShippingOptions,
    pbSaveShippingOption,
    pbDeleteShippingOption,
    pbListCustomerGroups,
    pbSaveCustomerGroup,
    pbDeleteCustomerGroup,
    pbListPriceLists,
    pbSavePriceList,
    pbDeletePriceList,
    pbListProductTypes,
    pbSaveProductType,
    pbDeleteProductType,
    pbListTags,
    pbSaveTag,
    pbDeleteTag,
    pbListDraftOrders,
    pbSaveDraftOrder,
    pbDeleteDraftOrder,
    pbListReturns,
    pbSaveReturn,
    pbDeleteReturn,
    pbListReturnReasons,
    pbSaveReturnReason,
    pbDeleteReturnReason,
    pbListRefundReasons,
    pbSaveRefundReason,
    pbDeleteRefundReason,
    pbListCampaigns,
    pbSaveCampaign,
    pbDeleteCampaign,
    pbVerifySuperuser,
    pbListSuperusers,
    pbCreateSuperuser,
    pbDeleteSuperuser,
    pbUpdateSuperuserPassword,
    pbRecordAuditLog,
    pbListAuditLogs,
} = require("./pb_store.js");
const { getEnv } = require("./constants.js");
const {
    listRegions,
    listCollections,
    listCategories,
} = require("./medusa.js");

const ADMIN_COOKIE_NAME = "pm_admin_token";
const DEFAULT_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7;

function getAdminSecret(deps = {}) {
    const envSecret = deps.env?.ADMIN_SESSION_SECRET || getEnv("ADMIN_SESSION_SECRET", "");
    if (envSecret) return String(envSecret);
    const jwtSecret = deps.env?.JWT_SECRET || getEnv("JWT_SECRET", "");
    if (jwtSecret) return String(jwtSecret);

    // Share across all PocketBase Goja VM isolates via $app.store() (and persist in store_settings when available)
    const app = getPbApp(deps);
    try {
        if (app && typeof app.store === "function") {
            const appStore = app.store();
            const existing = appStore.get("__pm_admin_session_secret");
            if (existing) return String(existing);

            const settings = pbGetStoreSettings(app) || {};
            let persisted = settings.admin_session_secret ? String(settings.admin_session_secret) : "";
            if (!persisted) {
                let rand = "";
                try {
                    if (typeof $security !== "undefined" && typeof $security.randomString === "function") {
                        rand = $security.randomString(32);
                    } else {
                        rand = require("crypto").randomBytes(16).toString("hex");
                    }
                } catch (_) {
                    rand = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
                }
                persisted = `pm_admin_${rand}`;
                try {
                    pbSaveStoreSettings(app, { ...settings, admin_session_secret: persisted });
                } catch (_) {}
            }
            appStore.set("__pm_admin_session_secret", persisted);
            return persisted;
        }
    } catch (_) {}

    if (!globalThis.__PM_ADMIN_DEV_SECRET__) {
        let rand = "";
        try {
            if (typeof $security !== "undefined" && typeof $security.randomString === "function") {
                rand = $security.randomString(24);
            } else {
                rand = require("crypto").randomBytes(12).toString("hex");
            }
        } catch (_) {
            rand = Math.random().toString(36).slice(2);
        }
        globalThis.__PM_ADMIN_DEV_SECRET__ = `pm_admin_${Date.now()}_${rand}`;
    }
    return globalThis.__PM_ADMIN_DEV_SECRET__;
}

function toBase64Url(str) {
    if (typeof Buffer !== "undefined") {
        return Buffer.from(String(str), "utf8")
            .toString("base64")
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/g, "");
    }
    const bytes = new TextEncoder().encode(String(str));
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(b64) {
    const raw = String(b64 || "").replace(/-/g, "+").replace(/_/g, "/");
    const norm = raw + "=".repeat((4 - (raw.length % 4)) % 4);
    if (typeof Buffer !== "undefined") {
        return Buffer.from(norm, "base64").toString("utf8");
    }
    const bin = atob(norm);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
}

function signHmac(data, secret) {
    if (typeof $security !== "undefined" && typeof $security.hs256 === "function") {
        return $security.hs256(String(data), String(secret));
    }
    try {
        const nodeCrypto = require("crypto");
        return nodeCrypto.createHmac("sha256", String(secret)).update(String(data)).digest("hex");
    } catch (_) {
        return `${secret}:${data}`;
    }
}

function constantTimeEq(a, b) {
    const sa = String(a || "");
    const sb = String(b || "");
    const len = Math.max(sa.length, sb.length);
    let diff = sa.length ^ sb.length;
    for (let i = 0; i < len; i++) {
        diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);
    }
    return diff === 0;
}

function slugify(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function createAdminSessionToken(adminUser, deps = {}) {
    const ttl = Number(deps.ttlSeconds || DEFAULT_TOKEN_TTL_SECONDS);
    const payload = {
        id: adminUser.id || "admin_1",
        email: String(adminUser.email || "").trim().toLowerCase(),
        role: adminUser.role || "superuser",
        exp: Math.floor(Date.now() / 1000) + ttl,
    };
    const encoded = toBase64Url(JSON.stringify(payload));
    const sig = signHmac(encoded, getAdminSecret(deps));
    return `${encoded}.${sig}`;
}

function verifyAdminSessionToken(token, deps = {}) {
    if (!token || typeof token !== "string") return null;
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = signHmac(encoded, getAdminSecret(deps));
    if (!constantTimeEq(sig, expectedSig)) return null;
    try {
        const payload = JSON.parse(fromBase64Url(encoded));
        if (!payload || !payload.email) return null;
        if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
        return payload;
    } catch (_) {
        return null;
    }
}

function authenticateAdmin(email, password, deps = {}) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanPass = String(password || "");
    if (!cleanEmail || !cleanPass) {
        throw new Error("Email and password are required");
    }

    const app = getPbApp(deps);
    if (app) {
        const superuser = pbVerifySuperuser(app, cleanEmail, cleanPass);
        if (superuser) {
            return {
                admin: superuser,
                token: createAdminSessionToken(superuser, deps),
            };
        }
    }

    const envEmail = String(deps.env?.ADMIN_EMAIL || getEnv("ADMIN_EMAIL", "")).trim().toLowerCase();
    const envPassword = String(deps.env?.ADMIN_PASSWORD || getEnv("ADMIN_PASSWORD", ""));
    if (envEmail && envPassword && cleanEmail === envEmail && constantTimeEq(cleanPass, envPassword)) {
        const admin = { id: "env_admin", email: envEmail, role: "admin" };
        return {
            admin,
            token: createAdminSessionToken(admin, deps),
        };
    }

    throw new Error("Invalid admin email or password");
}

function getAdminTokenFromRequest(api) {
    try {
        const cookies = api?.request?.cookies?.();
        if (cookies && cookies[ADMIN_COOKIE_NAME]) {
            return cookies[ADMIN_COOKIE_NAME].value || cookies[ADMIN_COOKIE_NAME];
        }
    } catch (_) {}
    try {
        const auth = api?.request?.header?.get?.("Authorization") || "";
        if (auth.toLowerCase().startsWith("bearer ")) {
            return auth.slice(7).trim();
        }
    } catch (_) {}
    return "";
}

function getAdminSession(api, deps = {}) {
    const token = getAdminTokenFromRequest(api);
    return verifyAdminSessionToken(token, deps);
}

function requireAdmin(api, deps = {}) {
    const admin = getAdminSession(api, deps);
    if (!admin) {
        const err = new Error("Admin authentication required");
        err.status = 401;
        throw err;
    }
    return admin;
}

function getAdminOverview(deps = {}) {
    const app = getPbApp(deps);
    const orders = app ? pbListAllOrders(app) : [];
    const products = app ? pbListAllProducts(app) : [];
    const customers = app ? pbListAllCustomers(app) : [];
    const regions = listRegions(deps);

    let totalRevenue = 0;
    let pendingOrders = 0;
    let fulfilledOrders = 0;
    let canceledOrders = 0;

    orders.forEach((o) => {
        if (o.status !== "canceled") {
            totalRevenue += Number(o.total || 0);
        }
        if (o.status === "canceled") canceledOrders++;
        else if (o.fulfillment_status === "fulfilled" || o.fulfillment_status === "shipped" || o.fulfillment_status === "delivered") {
            fulfilledOrders++;
        } else {
            pendingOrders++;
        }
    });

    const lowStockVariants = [];
    let publishedProducts = 0;
    products.forEach((p) => {
        if (p.is_published !== false) publishedProducts++;
        (p.variants || []).forEach((v) => {
            if (v.manage_inventory && Number(v.inventory_quantity ?? 0) <= 3) {
                lowStockVariants.push({
                    product_id: p.id,
                    product_title: p.title,
                    variant_id: v.id,
                    variant_title: v.title,
                    sku: v.sku || "",
                    inventory_quantity: Number(v.inventory_quantity ?? 0),
                });
            }
        });
    });

    return {
        metrics: {
            total_revenue: Math.round(totalRevenue * 100) / 100,
            order_count: orders.length,
            pending_orders: pendingOrders,
            fulfilled_orders: fulfilledOrders,
            canceled_orders: canceledOrders,
            product_count: products.length,
            published_products: publishedProducts,
            customer_count: customers.length,
            region_count: regions.length,
        },
        recent_orders: orders.slice(0, 8),
        low_stock_variants: lowStockVariants.slice(0, 12),
    };
}

function listAdminOrders(filters = {}, deps = {}) {
    const app = getPbApp(deps);
    let orders = app ? pbListAllOrders(app) : [];
    const q = String(filters.q || "").trim().toLowerCase();
    const status = String(filters.status || "").trim().toLowerCase();

    if (status && status !== "all") {
        orders = orders.filter((o) =>
            String(o.status || "").toLowerCase() === status ||
            String(o.fulfillment_status || "").toLowerCase() === status ||
            String(o.payment_status || "").toLowerCase() === status
        );
    }
    if (q) {
        orders = orders.filter((o) =>
            String(o.display_id || "").toLowerCase().includes(q) ||
            String(o.id || "").toLowerCase().includes(q) ||
            String(o.email || "").toLowerCase().includes(q)
        );
    }
    return orders;
}

function appendOrderEvent(order, type, title, details = {}) {
    order.events = Array.isArray(order.events) ? order.events : [];
    order.events.unshift({
        id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type,
        title,
        details,
        created_at: new Date().toISOString(),
    });
}

function getAdminOrder(orderId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const order = pbGetOrder(app, orderId);
    if (!order) throw new Error("Order not found");
    const returns = pbListReturns(app).filter((r) => r.order_id === order.id);
    return { ...order, returns };
}

function updateAdminOrder(orderId, payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const order = pbGetOrder(app, orderId);
    if (!order) throw new Error("Order not found");

    const action = String(payload.action || "").trim();
    const now = new Date().toISOString();
    order.metadata = order.metadata || {};
    order.fulfillments = Array.isArray(order.fulfillments) ? order.fulfillments : [];
    order.payments = Array.isArray(order.payments) ? order.payments : [];

    if (action === "capture_payment") {
        const capAmount = payload.amount !== undefined ? Number(payload.amount) : Number(order.total || 0);
        order.metadata.captured_amount = Number((Number(order.metadata.captured_amount || 0) + capAmount).toFixed(2));
        order.payment_status = order.metadata.captured_amount >= Number(order.total || 0) ? "captured" : "partially_captured";
        order.metadata.captured_at = now;
        order.payments.push({ id: `pay_${Date.now()}`, type: "capture", amount: capAmount, created_at: now });
        appendOrderEvent(order, "payment.captured", `Captured ${capAmount}`, { amount: capAmount });
    } else if (action === "fulfill") {
        order.fulfillment_status = "fulfilled";
        order.metadata.fulfilled_at = now;
        appendOrderEvent(order, "fulfillment.created", "Order marked fulfilled");
    } else if (action === "fulfill_items") {
        const reqItems = Array.isArray(payload.items) ? payload.items : [];
        const fId = `ful_${Date.now()}`;
        const fRecord = {
            id: fId,
            status: "fulfilled",
            location_id: payload.location_id || "loc_eu",
            carrier: payload.carrier || "Manual",
            tracking_number: String(payload.tracking_number || "").trim(),
            tracking_url: String(payload.tracking_url || "").trim(),
            items: reqItems,
            created_at: now,
        };
        order.fulfillments.push(fRecord);
        const totalOrdered = (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
        const totalFulfilled = order.fulfillments
            .filter((f) => f.status !== "canceled")
            .reduce((s, f) => s + (f.items || []).reduce((ss, fi) => ss + Number(fi.quantity || 0), 0), 0);
        order.fulfillment_status = totalFulfilled >= totalOrdered && totalOrdered > 0 ? "fulfilled" : "partially_fulfilled";
        if (fRecord.tracking_number) order.metadata.tracking_number = fRecord.tracking_number;
        order.metadata.fulfilled_at = now;
        appendOrderEvent(order, "fulfillment.created", `Fulfillment ${fId} created`, fRecord);
    } else if (action === "ship_fulfillment" || action === "deliver_fulfillment" || action === "cancel_fulfillment") {
        const fId = String(payload.fulfillment_id || "");
        const target = order.fulfillments.find((f) => f.id === fId);
        if (!target) throw new Error("Fulfillment not found");
        if (action === "ship_fulfillment") {
            target.status = "shipped";
            target.shipped_at = now;
            if (payload.tracking_number) target.tracking_number = String(payload.tracking_number).trim();
            if (payload.tracking_url) target.tracking_url = String(payload.tracking_url).trim();
            order.fulfillment_status = "shipped";
            appendOrderEvent(order, "fulfillment.shipped", `Fulfillment ${fId} shipped`, { tracking_number: target.tracking_number });
        } else if (action === "deliver_fulfillment") {
            target.status = "delivered";
            target.delivered_at = now;
            order.fulfillment_status = "delivered";
            order.status = "completed";
            appendOrderEvent(order, "fulfillment.delivered", `Fulfillment ${fId} delivered`);
        } else {
            target.status = "canceled";
            target.canceled_at = now;
            order.fulfillment_status = "not_fulfilled";
            appendOrderEvent(order, "fulfillment.canceled", `Fulfillment ${fId} canceled`);
        }
    } else if (action === "ship") {
        order.fulfillment_status = "shipped";
        order.metadata.shipped_at = now;
        if (payload.tracking_number) order.metadata.tracking_number = String(payload.tracking_number).trim();
        appendOrderEvent(order, "fulfillment.shipped", "Order shipped", { tracking_number: order.metadata.tracking_number });
    } else if (action === "deliver") {
        order.fulfillment_status = "delivered";
        order.status = "completed";
        order.metadata.delivered_at = now;
        appendOrderEvent(order, "fulfillment.delivered", "Order delivered");
    } else if (action === "cancel") {
        order.status = "canceled";
        order.fulfillment_status = "canceled";
        order.metadata.canceled_at = now;
        appendOrderEvent(order, "order.canceled", "Order canceled");
    } else if (action === "refund") {
        const refAmount = payload.amount !== undefined ? Number(payload.amount) : Number(order.total || 0);
        order.metadata.refunded_amount = Number((Number(order.metadata.refunded_amount || 0) + refAmount).toFixed(2));
        order.payment_status = order.metadata.refunded_amount >= Number(order.total || 0) ? "refunded" : "partially_refunded";
        order.metadata.refunded_at = now;
        order.payments.push({
            id: `ref_${Date.now()}`,
            type: "refund",
            amount: refAmount,
            reason_id: payload.reason_id || null,
            note: payload.note || "",
            created_at: now,
        });
        appendOrderEvent(order, "payment.refunded", `Refunded ${refAmount}`, { amount: refAmount, note: payload.note || "" });
    } else if (action === "update_addresses") {
        if (payload.email) order.email = String(payload.email).trim().toLowerCase();
        if (payload.shipping_address) order.shipping_address = payload.shipping_address;
        if (payload.billing_address) order.billing_address = payload.billing_address;
        appendOrderEvent(order, "order.updated", "Updated customer contact/addresses");
    } else {
        if (payload.status) order.status = String(payload.status);
        if (payload.payment_status) order.payment_status = String(payload.payment_status);
        if (payload.fulfillment_status) order.fulfillment_status = String(payload.fulfillment_status);
        if (payload.tracking_number !== undefined) order.metadata.tracking_number = String(payload.tracking_number || "");
        if (payload.admin_notes !== undefined) order.metadata.admin_notes = String(payload.admin_notes || "");
        if (payload.metadata && typeof payload.metadata === "object") {
            order.metadata = { ...order.metadata, ...payload.metadata };
        }
    }

    order.updated_at = now;
    pbSaveOrder(app, order);
    pbRecordAuditLog(app, {
        actor: payload.actor || "admin",
        action: `order.${action}`,
        resource_type: "order",
        resource_id: order.id,
        summary: `Order #${order.display_id || order.id} (${action})`,
    });
    return order;
}

function listAdminProducts(filters = {}, deps = {}) {
    const app = getPbApp(deps);
    let products = app ? pbListAllProducts(app) : [];
    const q = String(filters.q || "").trim().toLowerCase();
    if (q) {
        products = products.filter((p) =>
            String(p.title || "").toLowerCase().includes(q) ||
            String(p.handle || "").toLowerCase().includes(q) ||
            String(p.subtitle || "").toLowerCase().includes(q)
        );
    }
    return products;
}

function saveAdminProduct(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");

    const title = String(payload.title || "").trim();
    if (!title) throw new Error("Product title is required");

    const existing = payload.id ? pbGetProductById(app, payload.id) : null;
    const productId = existing ? existing.id : (payload.id || `prod_${Date.now()}`);
    const handle = slugify(payload.handle || title) || `product-${Date.now()}`;

    const collections = pbListCollections(app) || listCollections(deps);
    const categories = pbListCategories(app) || listCategories(deps);

    const colId = String(payload.collection_id || "").trim();
    const matchedCol = colId ? collections.find((c) => c.id === colId) : null;

    const categoryIds = Array.isArray(payload.category_ids)
        ? payload.category_ids
        : Array.isArray(payload.categories)
            ? payload.categories.map((c) => (typeof c === "string" ? c : c.id))
            : [];
    const matchedCategories = categoryIds
        .map((cid) => categories.find((c) => c.id === cid))
        .filter(Boolean)
        .map((c) => ({ id: c.id, name: c.name, handle: c.handle }));

    const rawTags = Array.isArray(payload.tags)
        ? payload.tags
        : String(payload.tags_csv || "").split(",").map((t) => t.trim()).filter(Boolean);
    const normalizedTags = rawTags.map((t, idx) =>
        typeof t === "string"
            ? { id: `tag_${productId}_${idx}`, value: t }
            : { id: t.id || `tag_${productId}_${idx}`, value: String(t.value || "").trim() }
    ).filter((t) => t.value);

    const rawImages = Array.isArray(payload.images) ? payload.images : [];
    const thumbnail = String(payload.thumbnail || rawImages[0]?.url || existing?.thumbnail || "").trim();
    const images = rawImages.length > 0
        ? rawImages.map((img, i) => (typeof img === "string" ? { id: `img_${productId}_${i}`, url: img } : img))
        : (thumbnail ? [{ id: `img_${productId}_0`, url: thumbnail }] : []);

    const rawVariants = Array.isArray(payload.variants) && payload.variants.length > 0
        ? payload.variants
        : (existing?.variants?.length ? existing.variants : [{
            id: `var_${productId}_1`,
            title: "Default",
            sku: `SKU-${productId.toUpperCase()}`,
            inventory_quantity: 10,
            manage_inventory: true,
            allow_backorder: false,
            base_price_usd: Number(payload.base_price_usd || 25),
            base_original_usd: Number(payload.base_original_usd || payload.base_price_usd || 25),
            options: [],
        }]);

    const variants = rawVariants.map((v, i) => ({
        id: v.id || `var_${productId}_${i + 1}`,
        product_id: productId,
        title: String(v.title || `Variant ${i + 1}`).trim(),
        sku: String(v.sku || "").trim(),
        inventory_quantity: Number(v.inventory_quantity ?? 0),
        manage_inventory: v.manage_inventory !== undefined ? Boolean(v.manage_inventory) : true,
        allow_backorder: Boolean(v.allow_backorder),
        options: Array.isArray(v.options) ? v.options : [],
        base_price_usd: Number(v.base_price_usd ?? 0),
        base_original_usd: Number(v.base_original_usd ?? v.base_price_usd ?? 0),
    }));

    const options = Array.isArray(payload.options)
        ? payload.options
        : (existing?.options || []);

    const product = {
        id: productId,
        handle,
        title,
        subtitle: String(payload.subtitle || "").trim(),
        description: String(payload.description || "").trim(),
        thumbnail,
        images,
        collection_id: matchedCol ? matchedCol.id : "",
        collection: matchedCol ? { id: matchedCol.id, title: matchedCol.title, handle: matchedCol.handle } : null,
        categories: matchedCategories,
        tags: normalizedTags,
        options,
        variants,
        material: String(payload.material || "").trim(),
        origin_country: String(payload.origin_country || "").trim(),
        weight: Number(payload.weight || 0),
        is_published: payload.is_published !== undefined ? Boolean(payload.is_published) : true,
    };

    if (!pbSaveProduct(app, product)) {
        throw new Error("Failed to save product");
    }
    return pbGetProductById(app, productId) || product;
}

function deleteAdminProduct(productId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteProduct(app, productId)) {
        throw new Error("Product not found");
    }
    return { deleted: true, id: productId };
}

function listAdminCollections(deps = {}) {
    const app = getPbApp(deps);
    return (app && pbListCollections(app)) || listCollections(deps);
}

function saveAdminCollection(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const title = String(payload.title || "").trim();
    if (!title) throw new Error("Collection title is required");
    const col = {
        id: payload.id || `col_${Date.now()}`,
        title,
        handle: slugify(payload.handle || title),
    };
    if (!pbSaveCollection(app, col)) throw new Error("Failed to save collection");
    return col;
}

function deleteAdminCollection(collectionId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteCollection(app, collectionId)) throw new Error("Collection not found");
    return { deleted: true, id: collectionId };
}

function listAdminCategories(deps = {}) {
    const app = getPbApp(deps);
    return (app && pbListCategories(app)) || listCategories(deps);
}

function saveAdminCategory(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const name = String(payload.name || "").trim();
    if (!name) throw new Error("Category name is required");
    const cat = {
        id: payload.id || `cat_${Date.now()}`,
        name,
        handle: slugify(payload.handle || name),
        description: String(payload.description || "").trim(),
        parent_category_id: String(payload.parent_category_id || "").trim(),
    };
    if (!pbSaveCategory(app, cat)) throw new Error("Failed to save category");
    return cat;
}

function deleteAdminCategory(categoryId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteCategory(app, categoryId)) throw new Error("Category not found");
    return { deleted: true, id: categoryId };
}

function listAdminCustomers(filters = {}, deps = {}) {
    const app = getPbApp(deps);
    const customers = app ? pbListAllCustomers(app) : [];
    const orders = app ? pbListAllOrders(app) : [];
    const q = String(filters.q || "").trim().toLowerCase();

    const ordersByEmail = {};
    orders.forEach((o) => {
        const em = String(o.email || "").trim().toLowerCase();
        if (!em) return;
        if (!ordersByEmail[em]) ordersByEmail[em] = [];
        ordersByEmail[em].push(o);
    });

    let enriched = customers.map((c) => {
        const custOrders = ordersByEmail[String(c.email || "").toLowerCase()] || [];
        const totalSpent = custOrders.reduce((sum, o) => sum + (o.status !== "canceled" ? Number(o.total || 0) : 0), 0);
        return {
            ...c,
            order_count: custOrders.length,
            total_spent: Math.round(totalSpent * 100) / 100,
            orders: custOrders.slice(0, 10),
        };
    });

    if (q) {
        enriched = enriched.filter((c) =>
            String(c.email || "").toLowerCase().includes(q) ||
            String(c.first_name || "").toLowerCase().includes(q) ||
            String(c.last_name || "").toLowerCase().includes(q)
        );
    }
    return enriched;
}

function listAdminPromotions(deps = {}) {
    const app = getPbApp(deps);
    const dbPromos = app ? pbListPromotions(app) : null;
    if (Array.isArray(dbPromos)) return dbPromos;
    return Object.values(STORE_PROMO_CODES).map((p) => ({
        id: `promo_${p.code.toLowerCase()}`,
        ...p,
        active: true,
    }));
}

function saveAdminPromotion(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const code = String(payload.code || "").trim().toUpperCase();
    if (!code) throw new Error("Promotion code is required");
    const allowedTypes = ["percentage", "fixed", "free_shipping", "buy_get"];
    const type = allowedTypes.includes(payload.type) ? payload.type : "percentage";
    const value = Number(payload.value ?? (type === "free_shipping" ? 100 : 10));
    const promo = {
        id: payload.id || `promo_${code.toLowerCase()}`,
        code,
        type,
        value,
        label: String(payload.label || (type === "free_shipping" ? "Free Shipping" : type === "fixed" ? `$${value} off` : `${value}% off`)).trim(),
        active: payload.active !== undefined ? Boolean(payload.active) : true,
        is_automatic: Boolean(payload.is_automatic),
        campaign_id: payload.campaign_id || null,
        starts_at: payload.starts_at || null,
        ends_at: payload.ends_at || null,
        usage_limit: Number(payload.usage_limit || 0),
        used_count: Number(payload.used_count || 0),
        min_subtotal: Number(payload.min_subtotal || 0),
        target_rules: payload.target_rules || {},
        is_tax_inclusive: Boolean(payload.is_tax_inclusive),
    };
    if (!pbSavePromotion(app, promo)) throw new Error("Failed to save promotion");
    return promo;
}

function deleteAdminPromotion(promoId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeletePromotion(app, promoId)) throw new Error("Promotion not found");
    return { deleted: true, id: promoId };
}

function listAdminRegions(deps = {}) {
    const app = getPbApp(deps);
    return (app && pbListRegions(app)) || listRegions(deps);
}

function saveAdminRegion(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const name = String(payload.name || "").trim();
    const currencyCode = String(payload.currency_code || "").trim().toLowerCase();
    if (!name || !currencyCode) throw new Error("Region name and currency code are required");

    const countries = Array.isArray(payload.countries)
        ? payload.countries
        : String(payload.countries_csv || "")
            .split(",")
            .map((c) => c.trim().toLowerCase())
            .filter(Boolean)
            .map((iso_2) => ({ iso_2, display_name: iso_2.toUpperCase() }));

    const meta = payload.metadata || {};
    const region = {
        id: payload.id || `reg_${slugify(name)}`,
        name,
        currency_code: currencyCode,
        rate: Number(payload.rate || 1),
        countries,
        metadata: {
            return_window_days: Number(meta.return_window_days ?? DEFAULT_REGION_STORE_POLICIES.return_window_days),
            free_returns: Boolean(meta.free_returns ?? DEFAULT_REGION_STORE_POLICIES.free_returns),
            shipping_rate: Number(meta.shipping_rate ?? DEFAULT_REGION_STORE_POLICIES.shipping_rate),
            handling_days_min: Number(meta.handling_days_min ?? DEFAULT_REGION_STORE_POLICIES.handling_days_min),
            handling_days_max: Number(meta.handling_days_max ?? DEFAULT_REGION_STORE_POLICIES.handling_days_max),
            transit_days_min: Number(meta.transit_days_min ?? DEFAULT_REGION_STORE_POLICIES.transit_days_min),
            transit_days_max: Number(meta.transit_days_max ?? DEFAULT_REGION_STORE_POLICIES.transit_days_max),
        },
    };
    if (!pbSaveRegion(app, region)) throw new Error("Failed to save region");
    return region;
}

function deleteAdminRegion(regionId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteRegion(app, regionId)) throw new Error("Region not found");
    return { deleted: true, id: regionId };
}

// --- Draft Orders ---
function listAdminDraftOrders(deps = {}) {
    const app = getPbApp(deps);
    return app ? pbListDraftOrders(app) : [];
}

function saveAdminDraftOrder(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const items = Array.isArray(payload.items) ? payload.items : [];
    const computedTotal = items.reduce((s, it) => s + Number(it.unit_price || 0) * Number(it.quantity || 1), 0)
        + (Array.isArray(payload.shipping_methods) ? payload.shipping_methods.reduce((s, m) => s + Number(m.amount || 0), 0) : 0);
    const existing = payload.id ? pbListDraftOrders(app).find((d) => d.id === payload.id) : null;
    const draft = {
        id: payload.id || `draft_${Date.now()}`,
        display_id: existing ? existing.display_id : Number(payload.display_id || Math.floor(1000 + Math.random() * 9000)),
        status: payload.status || (existing ? existing.status : "open"),
        email: String(payload.email || "").trim().toLowerCase(),
        customer_id: payload.customer_id || null,
        region_id: payload.region_id || "reg_us",
        currency_code: String(payload.currency_code || "usd").toLowerCase(),
        items,
        shipping_address: payload.shipping_address || null,
        billing_address: payload.billing_address || null,
        shipping_methods: Array.isArray(payload.shipping_methods) ? payload.shipping_methods : [],
        promo_codes: Array.isArray(payload.promo_codes) ? payload.promo_codes : [],
        total: payload.total !== undefined ? Number(payload.total) : Number(computedTotal.toFixed(2)),
        order_id: payload.order_id || (existing ? existing.order_id : null),
        metadata: payload.metadata || {},
    };
    if (!pbSaveDraftOrder(app, draft)) throw new Error("Failed to save draft order");
    return draft;
}

function convertAdminDraftOrder(draftId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const draft = pbListDraftOrders(app).find((d) => d.id === draftId);
    if (!draft) throw new Error("Draft order not found");
    if (draft.status === "completed" && draft.order_id) {
        return { draft, order: pbGetOrder(app, draft.order_id) };
    }
    const now = new Date().toISOString();
    const displayId = typeof pbGetNextOrderDisplayId === "function" ? pbGetNextOrderDisplayId(app) : draft.display_id;
    const order = {
        id: `ord_${Date.now()}`,
        display_id: displayId,
        status: "pending",
        payment_status: "captured",
        fulfillment_status: "not_fulfilled",
        email: draft.email || "draft@pocketstore.example",
        customer_id: draft.customer_id || null,
        region_id: draft.region_id || "reg_us",
        currency_code: draft.currency_code || "usd",
        items: draft.items || [],
        shipping_address: draft.shipping_address || null,
        billing_address: draft.billing_address || draft.shipping_address || null,
        shipping_methods: draft.shipping_methods || [],
        subtotal: draft.total,
        shipping_total: 0,
        tax_total: 0,
        discount_total: 0,
        total: draft.total,
        metadata: { ...(draft.metadata || {}), from_draft_order_id: draft.id },
        events: [{ id: `evt_${Date.now()}`, type: "order.placed", title: `Converted from Draft Order #${draft.display_id}`, created_at: now }],
        created_at: now,
        updated_at: now,
    };
    pbSaveOrder(app, order);
    draft.status = "completed";
    draft.order_id = order.id;
    pbSaveDraftOrder(app, draft);
    return { draft, order };
}

function deleteAdminDraftOrder(draftId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteDraftOrder(app, draftId)) throw new Error("Draft order not found");
    return { deleted: true, id: draftId };
}

// --- Returns, Exchanges & Claims ---
function listAdminReturns(orderId = "", deps = {}) {
    const app = getPbApp(deps);
    const rows = app ? pbListReturns(app) : [];
    return orderId ? rows.filter((r) => r.order_id === orderId) : rows;
}

function createAdminReturn(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const order = pbGetOrder(app, payload.order_id);
    if (!order) throw new Error("Order not found");
    const ret = {
        id: payload.id || `ret_${Date.now()}`,
        order_id: order.id,
        type: ["return", "exchange", "claim"].includes(payload.type) ? payload.type : "return",
        status: "requested",
        items: Array.isArray(payload.items) ? payload.items : [],
        replacement_items: Array.isArray(payload.replacement_items) ? payload.replacement_items : [],
        refund_amount: Number(payload.refund_amount || 0),
        reason_id: payload.reason_id || null,
        note: String(payload.note || ""),
        restock: payload.restock !== undefined ? Boolean(payload.restock) : true,
        received_at: null,
    };
    if (!pbSaveReturn(app, ret)) throw new Error("Failed to create return");
    appendOrderEvent(order, `${ret.type}.requested`, `${ret.type.toUpperCase()} ${ret.id} requested`, { refund_amount: ret.refund_amount });
    pbSaveOrder(app, order);
    return ret;
}

function receiveAdminReturn(returnId, payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const ret = pbListReturns(app).find((r) => r.id === returnId);
    if (!ret) throw new Error("Return not found");
    const wasReceived = ret.status === "received";
    ret.status = "received";
    ret.received_at = new Date().toISOString();
    if (payload.restock !== undefined) ret.restock = Boolean(payload.restock);
    pbSaveReturn(app, ret);

    const order = pbGetOrder(app, ret.order_id);
    if (!wasReceived && ret.restock) {
        const orderItems = Array.isArray(order?.items) ? order.items : [];
        const itemsToRestock = (Array.isArray(ret.items) && ret.items.length > 0) ? ret.items : orderItems;
        const inventoryItems = pbListInventoryItems(app);
        for (let i = 0; i < itemsToRestock.length; i++) {
            const rawItem = itemsToRestock[i] || {};
            const qty = Number(rawItem.quantity || 0);
            if (qty <= 0) continue;
            const matchedOrderItem = rawItem.line_item_id
                ? orderItems.find((oi) => oi.id === rawItem.line_item_id)
                : null;
            const productId = rawItem.product_id || matchedOrderItem?.product_id || "";
            const variantId = rawItem.variant_id || matchedOrderItem?.variant_id || "";
            let sku = rawItem.sku || matchedOrderItem?.sku || "";

            if (productId && variantId) {
                const prod = pbGetProductById(app, productId);
                const variant = prod?.variants?.find((v) => v.id === variantId);
                if (variant) {
                    if (!sku && variant.sku) sku = variant.sku;
                    if (variant.manage_inventory !== false) {
                        variant.inventory_quantity = Number(variant.inventory_quantity || 0) + qty;
                        pbSaveProductVariants(app, prod.id, prod.variants);
                    }
                }
            }

            const invItem = inventoryItems.find((inv) =>
                (variantId && inv.variant_id === variantId) || (sku && inv.sku === sku)
            );
            if (invItem) {
                invItem.stocked_quantity = Number(invItem.stocked_quantity || 0) + qty;
                pbSaveInventoryItem(app, invItem);
            }
        }
    }

    if (order) {
        appendOrderEvent(order, `${ret.type}.received`, `${ret.type.toUpperCase()} ${ret.id} received`, {
            restock: !wasReceived && Boolean(ret.restock),
        });
        pbSaveOrder(app, order);
    }
    return ret;
}

function cancelAdminReturn(returnId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const ret = pbListReturns(app).find((r) => r.id === returnId);
    if (!ret) throw new Error("Return not found");
    ret.status = "canceled";
    pbSaveReturn(app, ret);
    return ret;
}

// --- Customers & Customer Groups ---
function saveAdminCustomer(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const email = String(payload.email || "").trim().toLowerCase();
    if (!email) throw new Error("Customer email is required");
    const existing = pbGetCustomerByEmail(app, email);
    const customer = {
        id: (existing && existing.id) || payload.id || `cus_${Date.now()}`,
        email,
        password: (existing && existing.password) || payload.password || "temp_pass_123",
        first_name: String(payload.first_name ?? (existing?.first_name || "")).trim(),
        last_name: String(payload.last_name ?? (existing?.last_name || "")).trim(),
        phone: String(payload.phone ?? (existing?.phone || "")).trim(),
        addresses: Array.isArray(payload.addresses) ? payload.addresses : (existing?.addresses || []),
        group_ids: Array.isArray(payload.group_ids) ? payload.group_ids : (existing?.group_ids || []),
        metadata: payload.metadata || existing?.metadata || {},
        verified: payload.verified !== undefined ? Boolean(payload.verified) : (existing ? existing.verified : true),
    };
    if (!pbSaveCustomer(app, customer)) throw new Error("Failed to save customer");
    return customer;
}

function deleteAdminCustomer(customerId, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteCustomer(app, customerId)) throw new Error("Customer not found");
    return { deleted: true, id: customerId };
}

function listAdminCustomerGroups(deps = {}) {
    const app = getPbApp(deps);
    return app ? pbListCustomerGroups(app) : [];
}
function saveAdminCustomerGroup(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const name = String(payload.name || "").trim();
    if (!name) throw new Error("Group name is required");
    const group = {
        id: payload.id || `cg_${slugify(name)}_${Date.now().toString(36).slice(-4)}`,
        name,
        customer_ids: Array.isArray(payload.customer_ids) ? payload.customer_ids : [],
        metadata: payload.metadata || {},
    };
    if (!pbSaveCustomerGroup(app, group)) throw new Error("Failed to save customer group");
    return group;
}
function deleteAdminCustomerGroup(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteCustomerGroup(app, id)) throw new Error("Customer group not found");
    return { deleted: true, id };
}

// --- Price Lists, Product Types & Tags ---
function listAdminPriceLists(deps = {}) { const app = getPbApp(deps); return app ? pbListPriceLists(app) : []; }
function saveAdminPriceList(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const title = String(payload.title || "").trim();
    if (!title) throw new Error("Price list title is required");
    const pl = {
        id: payload.id || `pl_${Date.now()}`,
        title,
        description: String(payload.description || ""),
        type: payload.type === "override" ? "override" : "sale",
        status: payload.status === "active" ? "active" : "draft",
        starts_at: payload.starts_at || null,
        ends_at: payload.ends_at || null,
        customer_group_ids: Array.isArray(payload.customer_group_ids) ? payload.customer_group_ids : [],
        prices: Array.isArray(payload.prices) ? payload.prices : [],
    };
    if (!pbSavePriceList(app, pl)) throw new Error("Failed to save price list");
    return pl;
}
function deleteAdminPriceList(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeletePriceList(app, id)) throw new Error("Price list not found");
    return { deleted: true, id };
}

function listAdminProductTypes(deps = {}) { const app = getPbApp(deps); return app ? pbListProductTypes(app) : []; }
function saveAdminProductType(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const value = String(payload.value || "").trim();
    if (!value) throw new Error("Product type value is required");
    const pt = { id: payload.id || `pt_${slugify(value)}`, value };
    if (!pbSaveProductType(app, pt)) throw new Error("Failed to save product type");
    return pt;
}
function deleteAdminProductType(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteProductType(app, id)) throw new Error("Product type not found");
    return { deleted: true, id };
}

function listAdminTags(deps = {}) { const app = getPbApp(deps); return app ? pbListTags(app) : []; }
function saveAdminTag(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const value = String(payload.value || "").trim();
    if (!value) throw new Error("Tag value is required");
    const t = { id: payload.id || `tag_${slugify(value)}`, value };
    if (!pbSaveTag(app, t)) throw new Error("Failed to save tag");
    return t;
}
function deleteAdminTag(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteTag(app, id)) throw new Error("Tag not found");
    return { deleted: true, id };
}

// --- Inventory, Reservations, Locations & Shipping ---
function listAdminInventoryItems(deps = {}) { const app = getPbApp(deps); return app ? pbListInventoryItems(app) : []; }
function saveAdminInventoryItem(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const sku = String(payload.sku || "").trim();
    if (!sku) throw new Error("SKU is required");
    const item = {
        id: payload.id || `inv_${Date.now()}`,
        sku,
        title: String(payload.title || sku),
        product_id: payload.product_id || "",
        variant_id: payload.variant_id || "",
        location_id: payload.location_id || "loc_eu",
        stocked_quantity: Number(payload.stocked_quantity || 0),
        reserved_quantity: Number(payload.reserved_quantity || 0),
        incoming_quantity: Number(payload.incoming_quantity || 0),
        manage_inventory: payload.manage_inventory !== false,
        allow_backorder: Boolean(payload.allow_backorder),
    };
    if (!pbSaveInventoryItem(app, item)) throw new Error("Failed to save inventory item");
    return item;
}
function deleteAdminInventoryItem(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteInventoryItem(app, id)) throw new Error("Inventory item not found");
    return { deleted: true, id };
}

function listAdminReservations(deps = {}) { const app = getPbApp(deps); return app ? pbListReservations(app) : []; }
function saveAdminReservation(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const res = {
        id: payload.id || `res_${Date.now()}`,
        inventory_item_id: String(payload.inventory_item_id || ""),
        location_id: String(payload.location_id || "loc_eu"),
        line_item_id: String(payload.line_item_id || ""),
        order_id: String(payload.order_id || ""),
        quantity: Number(payload.quantity || 1),
        description: String(payload.description || ""),
    };
    if (!pbSaveReservation(app, res)) throw new Error("Failed to save reservation");
    return res;
}
function deleteAdminReservation(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteReservation(app, id)) throw new Error("Reservation not found");
    return { deleted: true, id };
}

function listAdminStockLocations(deps = {}) { const app = getPbApp(deps); return app ? pbListStockLocations(app) : []; }
function saveAdminStockLocation(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const name = String(payload.name || "").trim();
    if (!name) throw new Error("Location name is required");
    const loc = {
        id: payload.id || `loc_${slugify(name)}`,
        name,
        address: payload.address || {},
        fulfillment_providers: Array.isArray(payload.fulfillment_providers) ? payload.fulfillment_providers : ["manual_manual"],
        sales_channel_ids: Array.isArray(payload.sales_channel_ids) ? payload.sales_channel_ids : ["sc_default"],
        metadata: payload.metadata || {},
    };
    if (!pbSaveStockLocation(app, loc)) throw new Error("Failed to save stock location");
    return loc;
}
function deleteAdminStockLocation(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteStockLocation(app, id)) throw new Error("Stock location not found");
    return { deleted: true, id };
}

function listAdminShippingProfiles(deps = {}) { const app = getPbApp(deps); return app ? pbListShippingProfiles(app) : []; }
function saveAdminShippingProfile(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const sp = { id: payload.id || `sp_${slugify(payload.name || "custom")}`, name: String(payload.name || "Custom Profile"), type: payload.type || "custom" };
    if (!pbSaveShippingProfile(app, sp)) throw new Error("Failed to save shipping profile");
    return sp;
}
function deleteAdminShippingProfile(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteShippingProfile(app, id)) throw new Error("Shipping profile not found");
    return { deleted: true, id };
}

function listAdminShippingOptions(deps = {}) { const app = getPbApp(deps); return app ? pbListShippingOptions(app) : []; }
function saveAdminShippingOption(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const name = String(payload.name || "").trim();
    if (!name) throw new Error("Shipping option name is required");
    const so = {
        id: payload.id || `so_${slugify(name)}_${Date.now().toString(36).slice(-3)}`,
        name,
        location_id: payload.location_id || "loc_eu",
        profile_id: payload.profile_id || "sp_default",
        price_type: payload.price_type || "flat",
        amount: Number(payload.amount || 0),
        min_subtotal: Number(payload.min_subtotal || 0),
        provider_id: payload.provider_id || "manual_manual",
        service_zone_countries: Array.isArray(payload.service_zone_countries) ? payload.service_zone_countries : [],
        enabled: payload.enabled !== false,
    };
    if (!pbSaveShippingOption(app, so)) throw new Error("Failed to save shipping option");
    return so;
}
function deleteAdminShippingOption(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteShippingOption(app, id)) throw new Error("Shipping option not found");
    return { deleted: true, id };
}

// --- Campaigns ---
function listAdminCampaigns(deps = {}) { const app = getPbApp(deps); return app ? pbListCampaigns(app) : []; }
function saveAdminCampaign(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const name = String(payload.name || "").trim();
    if (!name) throw new Error("Campaign name is required");
    const camp = {
        id: payload.id || `camp_${Date.now()}`,
        name,
        campaign_identifier: String(payload.campaign_identifier || slugify(name)),
        description: String(payload.description || ""),
        starts_at: payload.starts_at || null,
        ends_at: payload.ends_at || null,
        budget_type: payload.budget_type === "spend" ? "spend" : "usage",
        budget_limit: Number(payload.budget_limit || 0),
        budget_used: Number(payload.budget_used || 0),
        currency_code: String(payload.currency_code || "usd").toLowerCase(),
    };
    if (!pbSaveCampaign(app, camp)) throw new Error("Failed to save campaign");
    return camp;
}
function deleteAdminCampaign(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteCampaign(app, id)) throw new Error("Campaign not found");
    return { deleted: true, id };
}

// --- Store Settings, Sales Channels, API Keys, Tax Regions, Reasons ---
function getAdminStoreSettings(deps = {}) {
    const app = getPbApp(deps);
    return (app && pbGetStoreSettings(app)) || {
        id: "store_default",
        name: "Pocket Store",
        default_currency_code: "usd",
        supported_currencies: ["usd", "eur", "dkk"],
        default_sales_channel_id: "sc_default",
        default_region_id: "reg_us",
        default_location_id: "loc_eu",
        metadata: {},
    };
}
function saveAdminStoreSettings(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const settings = { ...getAdminStoreSettings(deps), ...payload, id: "store_default" };
    if (!pbSaveStoreSettings(app, settings)) throw new Error("Failed to save store settings");
    return settings;
}

function listAdminSalesChannels(deps = {}) { const app = getPbApp(deps); return app ? pbListSalesChannels(app) : []; }
function saveAdminSalesChannel(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const name = String(payload.name || "").trim();
    if (!name) throw new Error("Channel name is required");
    const ch = { id: payload.id || `sc_${slugify(name)}`, name, description: String(payload.description || ""), is_disabled: Boolean(payload.is_disabled) };
    if (!pbSaveSalesChannel(app, ch)) throw new Error("Failed to save sales channel");
    return ch;
}
function deleteAdminSalesChannel(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteSalesChannel(app, id)) throw new Error("Sales channel not found");
    return { deleted: true, id };
}

function listAdminApiKeys(deps = {}) { const app = getPbApp(deps); return app ? pbListApiKeys(app) : []; }
function saveAdminApiKey(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const title = String(payload.title || "").trim();
    if (!title) throw new Error("API key title is required");
    const type = payload.type === "secret" ? "secret" : "publishable";
    const token = payload.token || `${type === "secret" ? "sk_" : "pk_"}pocket_${Date.now().toString(36)}`;
    const k = {
        id: payload.id || `apk_${Date.now()}`,
        title,
        type,
        token,
        redacted: `${token.slice(0, 7)}***${token.slice(-4)}`,
        sales_channel_ids: Array.isArray(payload.sales_channel_ids) ? payload.sales_channel_ids : ["sc_default"],
        revoked_at: payload.revoked_at || null,
    };
    if (!pbSaveApiKey(app, k)) throw new Error("Failed to save API key");
    return k;
}
function deleteAdminApiKey(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteApiKey(app, id)) throw new Error("API key not found");
    return { deleted: true, id };
}

function listAdminTaxRegions(deps = {}) { const app = getPbApp(deps); return app ? pbListTaxRegions(app) : []; }
function saveAdminTaxRegion(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const cc = String(payload.country_code || "").trim().toLowerCase();
    if (!cc) throw new Error("Country code is required");
    const tr = {
        id: payload.id || `txr_${cc}`,
        country_code: cc,
        name: String(payload.name || cc.toUpperCase()),
        rate: Number(payload.rate || 0),
        provider_id: payload.provider_id || "tp_system",
        is_tax_inclusive: Boolean(payload.is_tax_inclusive),
        overrides: Array.isArray(payload.overrides) ? payload.overrides : [],
    };
    if (!pbSaveTaxRegion(app, tr)) throw new Error("Failed to save tax region");
    return tr;
}
function deleteAdminTaxRegion(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteTaxRegion(app, id)) throw new Error("Tax region not found");
    return { deleted: true, id };
}

function listAdminReturnReasons(deps = {}) { const app = getPbApp(deps); return app ? pbListReturnReasons(app) : []; }
function saveAdminReturnReason(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const label = String(payload.label || "").trim();
    if (!label) throw new Error("Label is required");
    const rr = { id: payload.id || `rr_${slugify(label)}`, value: payload.value || slugify(label).replace(/-/g, "_"), label, description: String(payload.description || "") };
    if (!pbSaveReturnReason(app, rr)) throw new Error("Failed to save return reason");
    return rr;
}
function deleteAdminReturnReason(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteReturnReason(app, id)) throw new Error("Return reason not found");
    return { deleted: true, id };
}

function listAdminRefundReasons(deps = {}) { const app = getPbApp(deps); return app ? pbListRefundReasons(app) : []; }
function saveAdminRefundReason(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const label = String(payload.label || "").trim();
    if (!label) throw new Error("Label is required");
    const refr = { id: payload.id || `refr_${slugify(label)}`, label, description: String(payload.description || "") };
    if (!pbSaveRefundReason(app, refr)) throw new Error("Failed to save refund reason");
    return refr;
}
function deleteAdminRefundReason(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteRefundReason(app, id)) throw new Error("Refund reason not found");
    return { deleted: true, id };
}

function listAdminUsers(deps = {}) {
    const app = getPbApp(deps);
    if (!app) return [];
    return pbListSuperusers(app);
}

function createAdminUser(payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const email = String(payload.email || "").trim().toLowerCase();
    const password = String(payload.password || "");
    if (!email || !email.includes("@")) throw new Error("Valid email is required");
    if (password.length < 8) throw new Error("Password must be at least 8 characters");
    const user = pbCreateSuperuser(app, email, password);
    pbRecordAuditLog(app, {
        actor: payload.actor || "admin",
        action: "admin_user.created",
        resource_type: "admin_user",
        resource_id: user.id || email,
        summary: `Created admin user ${email}`,
    });
    return user;
}

function deleteAdminUser(id, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    if (!pbDeleteSuperuser(app, id)) throw new Error("Admin user not found");
    pbRecordAuditLog(app, {
        actor: "admin",
        action: "admin_user.deleted",
        resource_type: "admin_user",
        resource_id: String(id),
        summary: `Deleted admin user ${id}`,
    });
    return { deleted: true, id };
}

function changeAdminPassword(adminSession, payload = {}, deps = {}) {
    const app = getPbApp(deps);
    if (!app) throw new Error("PocketBase app is unavailable");
    const email = String(adminSession?.email || "").trim().toLowerCase();
    if (!email) throw new Error("Admin email is required");
    const currentPassword = String(payload.current_password || "");
    const newPassword = String(payload.new_password || "");
    if (newPassword.length < 8) throw new Error("New password must be at least 8 characters");
    const verified = pbVerifySuperuser(app, email, currentPassword);
    if (!verified) throw new Error("Current password is incorrect");
    pbUpdateSuperuserPassword(app, email, newPassword);
    pbRecordAuditLog(app, {
        actor: email,
        action: "admin_user.password_changed",
        resource_type: "admin_user",
        resource_id: email,
        summary: `Password changed for ${email}`,
    });
    return { ok: true };
}

function listAdminAuditLogs(deps = {}) {
    const app = getPbApp(deps);
    if (!app) return [];
    const logs = pbListAuditLogs(app, 100);
    if (logs.length > 0) return logs;
    // Synthesize recent order/return activity if no explicit audit logs exist yet
    const orders = pbListAllOrders(app).slice(0, 20);
    const derived = [];
    orders.forEach((o) => {
        (o.events || []).forEach((ev) => {
            derived.push({
                id: ev.id,
                actor: "system",
                action: ev.type || "order.event",
                resource_type: "order",
                resource_id: o.id,
                summary: `Order #${o.display_id || o.id}: ${ev.title || ev.type}`,
                created: ev.created_at || o.updated_at || o.created_at,
            });
        });
    });
    return derived.sort((a, b) => String(b.created || "").localeCompare(String(a.created || ""))).slice(0, 50);
}

module.exports = {
    ADMIN_COOKIE_NAME,
    createAdminSessionToken,
    verifyAdminSessionToken,
    authenticateAdmin,
    getAdminSession,
    requireAdmin,
    getAdminOverview,
    listAdminOrders,
    getAdminOrder,
    updateAdminOrder,
    listAdminDraftOrders,
    saveAdminDraftOrder,
    convertAdminDraftOrder,
    deleteAdminDraftOrder,
    listAdminReturns,
    createAdminReturn,
    receiveAdminReturn,
    cancelAdminReturn,
    listAdminProducts,
    saveAdminProduct,
    deleteAdminProduct,
    listAdminCollections,
    saveAdminCollection,
    deleteAdminCollection,
    listAdminCategories,
    saveAdminCategory,
    deleteAdminCategory,
    listAdminPriceLists,
    saveAdminPriceList,
    deleteAdminPriceList,
    listAdminProductTypes,
    saveAdminProductType,
    deleteAdminProductType,
    listAdminTags,
    saveAdminTag,
    deleteAdminTag,
    listAdminInventoryItems,
    saveAdminInventoryItem,
    deleteAdminInventoryItem,
    listAdminReservations,
    saveAdminReservation,
    deleteAdminReservation,
    listAdminStockLocations,
    saveAdminStockLocation,
    deleteAdminStockLocation,
    listAdminShippingProfiles,
    saveAdminShippingProfile,
    deleteAdminShippingProfile,
    listAdminShippingOptions,
    saveAdminShippingOption,
    deleteAdminShippingOption,
    listAdminCustomers,
    saveAdminCustomer,
    deleteAdminCustomer,
    listAdminCustomerGroups,
    saveAdminCustomerGroup,
    deleteAdminCustomerGroup,
    listAdminPromotions,
    saveAdminPromotion,
    deleteAdminPromotion,
    listAdminCampaigns,
    saveAdminCampaign,
    deleteAdminCampaign,
    listAdminRegions,
    saveAdminRegion,
    deleteAdminRegion,
    getAdminStoreSettings,
    saveAdminStoreSettings,
    listAdminSalesChannels,
    saveAdminSalesChannel,
    deleteAdminSalesChannel,
    listAdminApiKeys,
    saveAdminApiKey,
    deleteAdminApiKey,
    listAdminTaxRegions,
    saveAdminTaxRegion,
    deleteAdminTaxRegion,
    listAdminReturnReasons,
    saveAdminReturnReason,
    deleteAdminReturnReason,
    listAdminRefundReasons,
    saveAdminRefundReason,
    deleteAdminRefundReason,
    listAdminUsers,
    createAdminUser,
    deleteAdminUser,
    changeAdminPassword,
    listAdminAuditLogs,
};
