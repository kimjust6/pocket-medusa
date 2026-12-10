/**
 * PocketBase repository layer for the e-commerce store.
 * Uses PocketBase `$app` collections (`store_regions`, `store_categories`,
 * `store_collections`, `store_products`, `store_carts`, `store_orders`,
 * `store_customers`, `store_customer_tokens`) with dependency injection support.
 */

function getPbApp(deps = {}) {
    const app = deps.app || (typeof $app !== "undefined" ? $app : null);
    if (!app || typeof app.findRecordsByFilter !== "function" || typeof app.findCollectionByNameOrId !== "function") {
        return null;
    }
    return app;
}

function readStr(rec, field, fallback = "") {
    if (!rec) return fallback;
    if (typeof rec.getString === "function") return rec.getString(field) || fallback;
    if (typeof rec.get === "function") return String(rec.get(field) ?? fallback);
    return String(rec[field] ?? fallback);
}

function readNum(rec, field, fallback = 0) {
    if (!rec) return fallback;
    if (typeof rec.getFloat === "function") return Number(rec.getFloat(field) ?? fallback);
    if (typeof rec.get === "function") return Number(rec.get(field) ?? fallback);
    return Number(rec[field] ?? fallback);
}

function readJson(rec, field, fallback = null) {
    if (!rec) return fallback;
    let raw = null;
    if (typeof rec.get === "function") raw = rec.get(field);
    else raw = rec[field];
    if (raw == null || raw === "") return fallback;
    if (typeof raw === "object") return raw;
    try {
        return JSON.parse(String(raw));
    } catch (_) {
        return fallback;
    }
}

function findOneByField(app, collection, field, value) {
    try {
        const safe = String(value || "").replace(/'/g, "\\'");
        const rows = app.findRecordsByFilter(collection, `${field} = '${safe}'`, "", 1, 0);
        return rows && rows.length > 0 ? rows[0] : null;
    } catch (_) {
        return null;
    }
}

function pbListRegions(app) {
    try {
        const rows = app.findRecordsByFilter("store_regions", "id != ''", "", 50, 0);
        if (!rows || rows.length === 0) return null;
        return rows.map((r) => ({
            id: readStr(r, "region_id"),
            name: readStr(r, "name"),
            currency_code: readStr(r, "currency_code", "usd"),
            rate: readNum(r, "rate", 1),
            countries: readJson(r, "countries", []),
            metadata: readJson(r, "metadata", {}),
        }));
    } catch (_) {
        return null;
    }
}

function pbListCollections(app) {
    try {
        const rows = app.findRecordsByFilter("store_collections", "id != ''", "", 100, 0);
        if (!rows || rows.length === 0) return null;
        return rows.map((r) => ({
            id: readStr(r, "collection_id"),
            title: readStr(r, "title"),
            handle: readStr(r, "handle"),
        }));
    } catch (_) {
        return null;
    }
}

function pbListCategories(app) {
    try {
        const rows = app.findRecordsByFilter("store_categories", "id != ''", "", 100, 0);
        if (!rows || rows.length === 0) return null;
        return rows.map((r) => ({
            id: readStr(r, "category_id"),
            name: readStr(r, "name"),
            handle: readStr(r, "handle"),
            description: readStr(r, "description"),
            parent_category_id: readStr(r, "parent_category_id") || null,
        }));
    } catch (_) {
        return null;
    }
}

function mapProductRecord(r) {
    return {
        id: readStr(r, "product_id"),
        handle: readStr(r, "handle"),
        title: readStr(r, "title"),
        subtitle: readStr(r, "subtitle"),
        description: readStr(r, "description"),
        thumbnail: readStr(r, "thumbnail"),
        images: readJson(r, "images", []),
        collection_id: readStr(r, "collection_id") || null,
        collection: readJson(r, "collection", null),
        categories: readJson(r, "categories", []),
        tags: readJson(r, "tags", []),
        options: readJson(r, "options", []),
        variants: readJson(r, "variants", []),
        material: readStr(r, "material"),
        origin_country: readStr(r, "origin_country"),
        weight: readNum(r, "weight", 0),
        type: readJson(r, "type", null),
        dimensions: readJson(r, "dimensions", null),
        created_at: readStr(r, "created") || new Date().toISOString(),
    };
}

function pbListProducts(app) {
    try {
        const rows = app.findRecordsByFilter("store_products", "is_published = true", "-created", 200, 0);
        if (!rows || rows.length === 0) return null;
        return rows.map(mapProductRecord);
    } catch (_) {
        return null;
    }
}

function pbGetCart(app, cartId) {
    if (!cartId) return null;
    const r = findOneByField(app, "store_carts", "cart_id", cartId);
    if (!r) return null;
    return {
        id: readStr(r, "cart_id"),
        region_id: readStr(r, "region_id", "reg_us"),
        currency_code: readStr(r, "currency_code", "usd"),
        email: readStr(r, "email"),
        customer_id: readStr(r, "customer_id") || null,
        locale: readStr(r, "locale") || null,
        items: readJson(r, "items", []),
        promotions: readJson(r, "promotions", []),
        shipping_address: readJson(r, "shipping_address", null),
        billing_address: readJson(r, "billing_address", null),
        shipping_methods: readJson(r, "shipping_methods", []),
        payment_collection: readJson(r, "payment_collection", null),
        metadata: readJson(r, "metadata", {}),
        completed_at: readStr(r, "completed_at") || null,
        created_at: readStr(r, "created") || new Date().toISOString(),
    };
}

function pbSaveCart(app, cart) {
    try {
        let rec = findOneByField(app, "store_carts", "cart_id", cart.id);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_carts");
            if (!col) return false;
            const RecordCtor = typeof Record !== "undefined" ? Record : Object;
            rec = typeof Record !== "undefined" ? new RecordCtor(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("cart_id", cart.id);
        }
        rec.set("region_id", cart.region_id);
        rec.set("currency_code", cart.currency_code);
        rec.set("email", cart.email || "");
        rec.set("customer_id", cart.customer_id || "");
        rec.set("locale", cart.locale || "");
        rec.set("items", JSON.stringify(cart.items || []));
        rec.set("promotions", JSON.stringify(cart.promotions || []));
        rec.set("shipping_address", JSON.stringify(cart.shipping_address || null));
        rec.set("billing_address", JSON.stringify(cart.billing_address || null));
        rec.set("shipping_methods", JSON.stringify(cart.shipping_methods || []));
        rec.set("payment_collection", JSON.stringify(cart.payment_collection || null));
        rec.set("metadata", JSON.stringify(cart.metadata || {}));
        rec.set("completed_at", cart.completed_at || "");
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbDeleteCart(app, cartId) {
    try {
        const rec = findOneByField(app, "store_carts", "cart_id", cartId);
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

function pbSaveOrder(app, order) {
    try {
        let rec = findOneByField(app, "store_orders", "order_id", order.id);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_orders");
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("order_id", order.id);
        }
        rec.set("display_id", order.display_id);
        rec.set("email", order.email);
        rec.set("status", order.status);
        rec.set("currency_code", order.currency_code);
        rec.set("total", order.total);
        rec.set("payload", JSON.stringify(order));
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbGetOrder(app, orderId) {
    const rec = findOneByField(app, "store_orders", "order_id", orderId);
    if (!rec) return null;
    return readJson(rec, "payload", null);
}

function pbListOrdersByEmail(app, email) {
    try {
        const safe = String(email || "").trim().toLowerCase().replace(/'/g, "\\'");
        const rows = app.findRecordsByFilter("store_orders", `email = '${safe}'`, "-created", 100, 0);
        return (rows || []).map((r) => readJson(r, "payload", null)).filter(Boolean);
    } catch (_) {
        return [];
    }
}

function pbSaveProductVariants(app, productId, variants) {
    try {
        const rec = findOneByField(app, "store_products", "product_id", productId);
        if (!rec) return false;
        rec.set("variants", JSON.stringify(variants || []));
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbGetNextOrderDisplayId(app, fallbackStart = 1000) {
    try {
        const rows = app.findRecordsByFilter("store_orders", "id != ''", "-display_id", 1, 0);
        if (rows && rows.length > 0) {
            const maxId = readNum(rows[0], "display_id", fallbackStart);
            return Math.max(fallbackStart, maxId) + 1;
        }
    } catch (_) {}
    return fallbackStart + 1;
}

function pbGetCustomerByEmail(app, email) {
    const rec = findOneByField(app, "store_customers", "email", String(email || "").trim().toLowerCase());
    if (!rec) return null;
    const rawVerified = typeof rec.get === "function" ? rec.get("verified") : rec.verified;
    return {
        id: readStr(rec, "customer_id"),
        email: readStr(rec, "email"),
        password: readStr(rec, "password"),
        first_name: readStr(rec, "first_name"),
        last_name: readStr(rec, "last_name"),
        phone: readStr(rec, "phone"),
        addresses: readJson(rec, "addresses", []),
        verified: rawVerified === undefined ? true : Boolean(rawVerified),
        verification_token: readStr(rec, "verification_token") || "",
        verification_expires_at: readStr(rec, "verification_expires_at") || "",
    };
}

function pbGetCustomerByVerificationToken(app, token) {
    if (!token) return null;
    const rec = findOneByField(app, "store_customers", "verification_token", token);
    if (!rec) return null;
    return pbGetCustomerByEmail(app, readStr(rec, "email"));
}

function pbSaveCustomer(app, customer) {
    try {
        let rec = findOneByField(app, "store_customers", "email", customer.email);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_customers");
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("customer_id", customer.id);
            rec.set("email", customer.email);
        }
        rec.set("password", customer.password);
        rec.set("first_name", customer.first_name || "");
        rec.set("last_name", customer.last_name || "");
        rec.set("phone", customer.phone || "");
        rec.set("addresses", JSON.stringify(customer.addresses || []));
        rec.set("verified", customer.verified !== undefined ? Boolean(customer.verified) : true);
        rec.set("verification_token", customer.verification_token || "");
        rec.set("verification_expires_at", customer.verification_expires_at || "");
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbSaveToken(app, token, customerId, email) {
    try {
        const col = app.findCollectionByNameOrId("store_customer_tokens");
        if (!col) return false;
        const rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
        rec.set("token", token);
        rec.set("customer_id", customerId);
        rec.set("email", email);
        rec.set("expires_at", new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString());
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbGetEmailByToken(app, token) {
    const rec = findOneByField(app, "store_customer_tokens", "token", token);
    if (!rec) return null;
    const expiresAt = readStr(rec, "expires_at");
    if (expiresAt) {
        const expMs = Date.parse(expiresAt);
        if (!Number.isNaN(expMs) && expMs < Date.now()) {
            try {
                if (typeof app.delete === "function") app.delete(rec);
            } catch (_) {}
            return null;
        }
    }
    return readStr(rec, "email") || null;
}

function pbDeleteToken(app, token) {
    try {
        const rec = findOneByField(app, "store_customer_tokens", "token", token);
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

module.exports = {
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
    pbGetCustomerByVerificationToken,
    pbSaveCustomer,
    pbSaveToken,
    pbGetEmailByToken,
    pbDeleteToken,
    pbSaveProductVariants,
    pbGetNextOrderDisplayId,
};
