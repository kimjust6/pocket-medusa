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
    if (typeof rec.getString === "function") {
        const str = rec.getString(field);
        if (!str) return fallback;
        try {
            return JSON.parse(str);
        } catch (_) {
            return fallback;
        }
    }
    const raw = typeof rec.get === "function" ? rec.get(field) : rec[field];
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
        const safe = String(value || "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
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
        is_published: typeof r.get === "function" ? Boolean(r.get("is_published")) : (r.is_published !== undefined ? Boolean(r.is_published) : true),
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

function pbListAllProducts(app) {
    try {
        const rows = app.findRecordsByFilter("store_products", "id != ''", "-created", 500, 0);
        return (rows || []).map(mapProductRecord);
    } catch (_) {
        return [];
    }
}

function pbGetProductById(app, productId) {
    const rec = findOneByField(app, "store_products", "product_id", productId);
    return rec ? mapProductRecord(rec) : null;
}

function pbSaveProduct(app, product) {
    try {
        let rec = findOneByField(app, "store_products", "product_id", product.id);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_products");
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("product_id", product.id);
        }
        rec.set("handle", product.handle);
        rec.set("title", product.title);
        rec.set("subtitle", product.subtitle || "");
        rec.set("description", product.description || "");
        rec.set("thumbnail", product.thumbnail || "");
        rec.set("images", JSON.stringify(product.images || []));
        rec.set("collection_id", product.collection_id || "");
        rec.set("collection", JSON.stringify(product.collection || null));
        rec.set("categories", JSON.stringify(product.categories || []));
        rec.set("tags", JSON.stringify(product.tags || []));
        rec.set("options", JSON.stringify(product.options || []));
        rec.set("variants", JSON.stringify(product.variants || []));
        rec.set("material", product.material || "");
        rec.set("origin_country", product.origin_country || "");
        rec.set("weight", Number(product.weight || 0));
        rec.set("is_published", product.is_published !== undefined ? Boolean(product.is_published) : true);
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbDeleteProduct(app, productId) {
    try {
        const rec = findOneByField(app, "store_products", "product_id", productId);
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

function pbSaveCollection(app, collection) {
    try {
        let rec = findOneByField(app, "store_collections", "collection_id", collection.id);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_collections");
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("collection_id", collection.id);
        }
        rec.set("title", collection.title);
        rec.set("handle", collection.handle);
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbDeleteCollection(app, collectionId) {
    try {
        const rec = findOneByField(app, "store_collections", "collection_id", collectionId);
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

function pbSaveCategory(app, category) {
    try {
        let rec = findOneByField(app, "store_categories", "category_id", category.id);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_categories");
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("category_id", category.id);
        }
        rec.set("name", category.name);
        rec.set("handle", category.handle);
        rec.set("description", category.description || "");
        rec.set("parent_category_id", category.parent_category_id || "");
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbDeleteCategory(app, categoryId) {
    try {
        const rec = findOneByField(app, "store_categories", "category_id", categoryId);
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

function pbSaveRegion(app, region) {
    try {
        let rec = findOneByField(app, "store_regions", "region_id", region.id);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_regions");
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("region_id", region.id);
        }
        rec.set("name", region.name);
        rec.set("currency_code", String(region.currency_code || "usd").toLowerCase());
        rec.set("rate", Number(region.rate || 1));
        rec.set("countries", JSON.stringify(region.countries || []));
        rec.set("metadata", JSON.stringify(region.metadata || {}));
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbDeleteRegion(app, regionId) {
    try {
        const rec = findOneByField(app, "store_regions", "region_id", regionId);
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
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
        if (order.idempotency_key !== undefined) rec.set("idempotency_key", order.idempotency_key || "");
        if (order.payment_intent_id !== undefined) rec.set("payment_intent_id", order.payment_intent_id || "");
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

function pbGetOrderByPaymentIntentId(app, paymentIntentId) {
    const key = String(paymentIntentId || "").trim();
    if (!key) return null;
    const rec = findOneByField(app, "store_orders", "payment_intent_id", key);
    if (!rec) return null;
    return readJson(rec, "payload", null);
}

function pbGetOrderByIdempotencyKey(app, idempotencyKey) {
    const key = String(idempotencyKey || "").trim();
    if (!key) return null;
    const rec = findOneByField(app, "store_orders", "idempotency_key", key);
    if (!rec) return null;
    return readJson(rec, "payload", null);
}

function pbHasWebhookEvent(app, eventId) {
    const id = String(eventId || "").trim();
    if (!id) return false;
    return !!findOneByField(app, "store_webhook_events", "event_id", id);
}

function pbRecordWebhookEvent(app, evt = {}) {
    try {
        const eventId = String(evt.event_id || "").trim();
        if (!eventId) return false;
        if (pbHasWebhookEvent(app, eventId)) return true;
        const col = app.findCollectionByNameOrId("store_webhook_events");
        if (!col) return false;
        const rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
        rec.set("event_id", eventId);
        rec.set("provider", String(evt.provider || "unknown"));
        rec.set("type", String(evt.type || ""));
        rec.set("payload", JSON.stringify(evt.payload || {}));
        rec.set("processed_at", evt.processed_at || new Date().toISOString());
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbListOrdersByEmail(app, email) {
    try {
        const safe = String(email || "").trim().toLowerCase().replace(/\\/g, "\\\\").replace(/'/g, "\\'");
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
        group_ids: readJson(rec, "group_ids", []),
        verified: rawVerified === undefined ? true : Boolean(rawVerified),
        verification_token: readStr(rec, "verification_token") || "",
        verification_expires_at: readStr(rec, "verification_expires_at") || "",
        reset_token: readStr(rec, "reset_token") || "",
        reset_expires_at: readStr(rec, "reset_expires_at") || "",
    };
}

function pbGetCustomerById(app, customerId) {
    if (!customerId) return null;
    const rec = findOneByField(app, "store_customers", "customer_id", String(customerId).trim());
    if (!rec) return null;
    return pbGetCustomerByEmail(app, readStr(rec, "email"));
}

function pbGetCustomerByVerificationToken(app, token) {
    if (!token) return null;
    const rec = findOneByField(app, "store_customers", "verification_token", token);
    if (!rec) return null;
    return pbGetCustomerByEmail(app, readStr(rec, "email"));
}

function pbGetCustomerByResetToken(app, token) {
    if (!token) return null;
    const rec = findOneByField(app, "store_customers", "reset_token", token);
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
        rec.set("group_ids", JSON.stringify(customer.group_ids || []));
        rec.set("metadata", JSON.stringify(customer.metadata || {}));
        rec.set("verified", customer.verified !== undefined ? Boolean(customer.verified) : true);
        rec.set("verification_token", customer.verification_token || "");
        rec.set("verification_expires_at", customer.verification_expires_at || "");
        rec.set("reset_token", customer.reset_token || "");
        rec.set("reset_expires_at", customer.reset_expires_at || "");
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

function pbListAllOrders(app) {
    try {
        const rows = app.findRecordsByFilter("store_orders", "id != ''", "-display_id", 500, 0);
        return (rows || []).map((r) => readJson(r, "payload", null)).filter(Boolean);
    } catch (_) {
        return [];
    }
}

function pbListAllCustomers(app) {
    try {
        const rows = app.findRecordsByFilter("store_customers", "id != ''", "-created", 500, 0);
        return (rows || []).map((rec) => {
            const rawVerified = typeof rec.get === "function" ? rec.get("verified") : rec.verified;
            return {
                id: readStr(rec, "customer_id"),
                email: readStr(rec, "email"),
                first_name: readStr(rec, "first_name"),
                last_name: readStr(rec, "last_name"),
                phone: readStr(rec, "phone"),
                addresses: readJson(rec, "addresses", []),
                group_ids: readJson(rec, "group_ids", []),
                metadata: readJson(rec, "metadata", {}),
                verified: rawVerified === undefined ? true : Boolean(rawVerified),
                created_at: readStr(rec, "created") || new Date().toISOString(),
            };
        });
    } catch (_) {
        return [];
    }
}

function pbListPromotions(app) {
    try {
        const rows = app.findRecordsByFilter("store_promotions", "id != ''", "-created", 200, 0);
        if (!rows || rows.length === 0) return null;
        return rows.map((r) => {
            const rawActive = typeof r.get === "function" ? r.get("active") : r.active;
            const rawAuto = typeof r.get === "function" ? r.get("is_automatic") : r.is_automatic;
            const rawTaxInc = typeof r.get === "function" ? r.get("is_tax_inclusive") : r.is_tax_inclusive;
            return {
                id: readStr(r, "promo_id"),
                code: readStr(r, "code").toUpperCase(),
                type: readStr(r, "type", "percentage"),
                value: readNum(r, "value", 0),
                label: readStr(r, "label"),
                active: rawActive === undefined ? true : Boolean(rawActive),
                is_automatic: Boolean(rawAuto),
                campaign_id: readStr(r, "campaign_id") || null,
                starts_at: readStr(r, "starts_at") || null,
                ends_at: readStr(r, "ends_at") || null,
                usage_limit: readNum(r, "usage_limit", 0),
                used_count: readNum(r, "used_count", 0),
                min_subtotal: readNum(r, "min_subtotal", 0),
                target_rules: readJson(r, "target_rules", {}),
                is_tax_inclusive: Boolean(rawTaxInc),
            };
        });
    } catch (_) {
        return null;
    }
}

function pbSavePromotion(app, promo) {
    try {
        const code = String(promo.code || "").trim().toUpperCase();
        if (!code) return false;
        let rec = findOneByField(app, "store_promotions", "promo_id", promo.id) || findOneByField(app, "store_promotions", "code", code);
        if (!rec) {
            const col = app.findCollectionByNameOrId("store_promotions");
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set("promo_id", promo.id || `promo_${Date.now()}`);
        }
        rec.set("code", code);
        rec.set("type", promo.type || "percentage");
        rec.set("value", Number(promo.value || 0));
        rec.set("label", promo.label || (promo.type === "free_shipping" ? "Free Shipping" : `${Number(promo.value || 0)}% off`));
        rec.set("active", promo.active !== undefined ? Boolean(promo.active) : true);
        rec.set("is_automatic", Boolean(promo.is_automatic));
        rec.set("campaign_id", promo.campaign_id || "");
        rec.set("starts_at", promo.starts_at || "");
        rec.set("ends_at", promo.ends_at || "");
        rec.set("usage_limit", Number(promo.usage_limit || 0));
        rec.set("used_count", Number(promo.used_count || 0));
        rec.set("min_subtotal", Number(promo.min_subtotal || 0));
        rec.set("target_rules", promo.target_rules || {});
        rec.set("is_tax_inclusive", Boolean(promo.is_tax_inclusive));
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbDeletePromotion(app, promoId) {
    try {
        const rec = findOneByField(app, "store_promotions", "promo_id", promoId) || findOneByField(app, "store_promotions", "code", String(promoId || "").toUpperCase());
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

function pbListAll(app, colName, mapper, limit = 200) {
    try {
        const rows = app.findRecordsByFilter(colName, "id != ''", "", limit, 0);
        if (!rows) return [];
        return rows.map(mapper);
    } catch (_) {
        return [];
    }
}

function pbUpsert(app, colName, idField, idValue, fields) {
    try {
        let rec = idValue ? findOneByField(app, colName, idField, idValue) : null;
        if (!rec) {
            const col = app.findCollectionByNameOrId(colName);
            if (!col) return false;
            rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
            rec.set(idField, idValue);
        }
        Object.keys(fields).forEach((k) => {
            if (fields[k] !== undefined) rec.set(k, fields[k]);
        });
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbDeleteByField(app, colName, idField, idValue) {
    try {
        const rec = findOneByField(app, colName, idField, idValue);
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

function pbDeleteCustomer(app, customerId) {
    return pbDeleteByField(app, "store_customers", "customer_id", customerId);
}

function pbGetStoreSettings(app) {
    const rows = pbListAll(app, "store_settings", (r) => ({
        id: readStr(r, "setting_id", "store_default"),
        name: readStr(r, "name", "Pocket Store"),
        default_currency_code: readStr(r, "default_currency_code", "usd"),
        supported_currencies: readJson(r, "supported_currencies", ["usd", "eur", "dkk"]),
        default_sales_channel_id: readStr(r, "default_sales_channel_id", "sc_default"),
        default_region_id: readStr(r, "default_region_id", "reg_us"),
        default_location_id: readStr(r, "default_location_id", "loc_eu"),
        metadata: readJson(r, "metadata", {}),
    }), 10);
    return rows[0] || null;
}

function pbSaveStoreSettings(app, s) {
    return pbUpsert(app, "store_settings", "setting_id", s.id || "store_default", {
        name: s.name || "Pocket Store",
        default_currency_code: String(s.default_currency_code || "usd").toLowerCase(),
        supported_currencies: Array.isArray(s.supported_currencies) ? s.supported_currencies : ["usd", "eur"],
        default_sales_channel_id: s.default_sales_channel_id || "sc_default",
        default_region_id: s.default_region_id || "reg_us",
        default_location_id: s.default_location_id || "loc_eu",
        metadata: s.metadata || {},
    });
}

function pbListSalesChannels(app) {
    return pbListAll(app, "store_sales_channels", (r) => ({
        id: readStr(r, "channel_id"),
        name: readStr(r, "name"),
        description: readStr(r, "description"),
        is_disabled: Boolean(typeof r.get === "function" ? r.get("is_disabled") : r.is_disabled),
    }));
}
function pbSaveSalesChannel(app, ch) {
    return pbUpsert(app, "store_sales_channels", "channel_id", ch.id || `sc_${Date.now()}`, {
        name: ch.name || "Sales Channel",
        description: ch.description || "",
        is_disabled: Boolean(ch.is_disabled),
    });
}
function pbDeleteSalesChannel(app, id) { return pbDeleteByField(app, "store_sales_channels", "channel_id", id); }

function pbListApiKeys(app) {
    return pbListAll(app, "store_api_keys", (r) => ({
        id: readStr(r, "key_id"),
        title: readStr(r, "title"),
        type: readStr(r, "type", "publishable"),
        token: readStr(r, "token"),
        redacted: readStr(r, "redacted"),
        sales_channel_ids: readJson(r, "sales_channel_ids", []),
        revoked_at: readStr(r, "revoked_at") || null,
    }));
}
function pbSaveApiKey(app, k) {
    const token = k.token || `${k.type === "secret" ? "sk_" : "pk_"}pocket_${Math.random().toString(36).slice(2, 12)}`;
    const redacted = k.redacted || `${token.slice(0, 6)}***${token.slice(-3)}`;
    return pbUpsert(app, "store_api_keys", "key_id", k.id || `apk_${Date.now()}`, {
        title: k.title || "API Key",
        type: k.type || "publishable",
        token,
        redacted,
        sales_channel_ids: Array.isArray(k.sales_channel_ids) ? k.sales_channel_ids : [],
        revoked_at: k.revoked_at || "",
    });
}
function pbDeleteApiKey(app, id) { return pbDeleteByField(app, "store_api_keys", "key_id", id); }

function pbListTaxRegions(app) {
    return pbListAll(app, "store_tax_regions", (r) => ({
        id: readStr(r, "tax_region_id"),
        country_code: readStr(r, "country_code").toLowerCase(),
        name: readStr(r, "name"),
        rate: readNum(r, "rate", 0),
        provider_id: readStr(r, "provider_id", "tp_system"),
        is_tax_inclusive: Boolean(typeof r.get === "function" ? r.get("is_tax_inclusive") : r.is_tax_inclusive),
        overrides: readJson(r, "overrides", []),
    }));
}
function pbSaveTaxRegion(app, tr) {
    return pbUpsert(app, "store_tax_regions", "tax_region_id", tr.id || `txr_${Date.now()}`, {
        country_code: String(tr.country_code || "").trim().toLowerCase(),
        name: tr.name || String(tr.country_code || "").toUpperCase(),
        rate: Number(tr.rate || 0),
        provider_id: tr.provider_id || "tp_system",
        is_tax_inclusive: Boolean(tr.is_tax_inclusive),
        overrides: Array.isArray(tr.overrides) ? tr.overrides : [],
    });
}
function pbDeleteTaxRegion(app, id) { return pbDeleteByField(app, "store_tax_regions", "tax_region_id", id); }

function pbListStockLocations(app) {
    return pbListAll(app, "store_stock_locations", (r) => ({
        id: readStr(r, "location_id"),
        name: readStr(r, "name"),
        address: readJson(r, "address", {}),
        fulfillment_providers: readJson(r, "fulfillment_providers", ["manual_manual"]),
        sales_channel_ids: readJson(r, "sales_channel_ids", []),
        metadata: readJson(r, "metadata", {}),
    }));
}
function pbSaveStockLocation(app, loc) {
    return pbUpsert(app, "store_stock_locations", "location_id", loc.id || `loc_${Date.now()}`, {
        name: loc.name || "Warehouse",
        address: loc.address || {},
        fulfillment_providers: Array.isArray(loc.fulfillment_providers) ? loc.fulfillment_providers : ["manual_manual"],
        sales_channel_ids: Array.isArray(loc.sales_channel_ids) ? loc.sales_channel_ids : [],
        metadata: loc.metadata || {},
    });
}
function pbDeleteStockLocation(app, id) { return pbDeleteByField(app, "store_stock_locations", "location_id", id); }

function pbListInventoryItems(app) {
    return pbListAll(app, "store_inventory_items", (r) => ({
        id: readStr(r, "inventory_item_id"),
        sku: readStr(r, "sku"),
        title: readStr(r, "title"),
        product_id: readStr(r, "product_id"),
        variant_id: readStr(r, "variant_id"),
        location_id: readStr(r, "location_id", "loc_eu"),
        stocked_quantity: readNum(r, "stocked_quantity", 0),
        reserved_quantity: readNum(r, "reserved_quantity", 0),
        incoming_quantity: readNum(r, "incoming_quantity", 0),
        manage_inventory: typeof r.get === "function" ? r.get("manage_inventory") !== false : r.manage_inventory !== false,
        allow_backorder: Boolean(typeof r.get === "function" ? r.get("allow_backorder") : r.allow_backorder),
    }), 500);
}
function pbSaveInventoryItem(app, item) {
    return pbUpsert(app, "store_inventory_items", "inventory_item_id", item.id || `inv_${Date.now()}`, {
        sku: item.sku || "",
        title: item.title || "",
        product_id: item.product_id || "",
        variant_id: item.variant_id || "",
        location_id: item.location_id || "loc_eu",
        stocked_quantity: Number(item.stocked_quantity || 0),
        reserved_quantity: Number(item.reserved_quantity || 0),
        incoming_quantity: Number(item.incoming_quantity || 0),
        manage_inventory: item.manage_inventory !== false,
        allow_backorder: Boolean(item.allow_backorder),
    });
}
function pbDeleteInventoryItem(app, id) { return pbDeleteByField(app, "store_inventory_items", "inventory_item_id", id); }

function pbListReservations(app) {
    return pbListAll(app, "store_reservations", (r) => ({
        id: readStr(r, "reservation_id"),
        inventory_item_id: readStr(r, "inventory_item_id"),
        location_id: readStr(r, "location_id"),
        line_item_id: readStr(r, "line_item_id"),
        order_id: readStr(r, "order_id"),
        quantity: readNum(r, "quantity", 0),
        description: readStr(r, "description"),
    }), 300);
}
function pbSaveReservation(app, res) {
    return pbUpsert(app, "store_reservations", "reservation_id", res.id || `res_${Date.now()}`, {
        inventory_item_id: res.inventory_item_id || "",
        location_id: res.location_id || "loc_eu",
        line_item_id: res.line_item_id || "",
        order_id: res.order_id || "",
        quantity: Number(res.quantity || 0),
        description: res.description || "",
    });
}
function pbDeleteReservation(app, id) { return pbDeleteByField(app, "store_reservations", "reservation_id", id); }

function pbListShippingProfiles(app) {
    return pbListAll(app, "store_shipping_profiles", (r) => ({
        id: readStr(r, "profile_id"),
        name: readStr(r, "name"),
        type: readStr(r, "type", "default"),
    }));
}
function pbSaveShippingProfile(app, sp) {
    return pbUpsert(app, "store_shipping_profiles", "profile_id", sp.id || `sp_${Date.now()}`, {
        name: sp.name || "Shipping Profile",
        type: sp.type || "custom",
    });
}
function pbDeleteShippingProfile(app, id) { return pbDeleteByField(app, "store_shipping_profiles", "profile_id", id); }

function pbListShippingOptions(app) {
    return pbListAll(app, "store_shipping_options", (r) => ({
        id: readStr(r, "option_id"),
        name: readStr(r, "name"),
        location_id: readStr(r, "location_id", "loc_eu"),
        profile_id: readStr(r, "profile_id", "sp_default"),
        price_type: readStr(r, "price_type", "flat"),
        amount: readNum(r, "amount", 0),
        min_subtotal: readNum(r, "min_subtotal", 0),
        provider_id: readStr(r, "provider_id", "manual_manual"),
        service_zone_countries: readJson(r, "service_zone_countries", []),
        enabled: typeof r.get === "function" ? r.get("enabled") !== false : r.enabled !== false,
    }));
}
function pbSaveShippingOption(app, so) {
    return pbUpsert(app, "store_shipping_options", "option_id", so.id || `so_${Date.now()}`, {
        name: so.name || "Shipping",
        location_id: so.location_id || "loc_eu",
        profile_id: so.profile_id || "sp_default",
        price_type: so.price_type || "flat",
        amount: Number(so.amount || 0),
        min_subtotal: Number(so.min_subtotal || 0),
        provider_id: so.provider_id || "manual_manual",
        service_zone_countries: Array.isArray(so.service_zone_countries) ? so.service_zone_countries : [],
        enabled: so.enabled !== false,
    });
}
function pbDeleteShippingOption(app, id) { return pbDeleteByField(app, "store_shipping_options", "option_id", id); }

function pbListCustomerGroups(app) {
    return pbListAll(app, "store_customer_groups", (r) => ({
        id: readStr(r, "group_id"),
        name: readStr(r, "name"),
        customer_ids: readJson(r, "customer_ids", []),
        metadata: readJson(r, "metadata", {}),
    }));
}
function pbSaveCustomerGroup(app, cg) {
    return pbUpsert(app, "store_customer_groups", "group_id", cg.id || `cg_${Date.now()}`, {
        name: cg.name || "Group",
        customer_ids: Array.isArray(cg.customer_ids) ? cg.customer_ids : [],
        metadata: cg.metadata || {},
    });
}
function pbDeleteCustomerGroup(app, id) { return pbDeleteByField(app, "store_customer_groups", "group_id", id); }

function pbListPriceLists(app) {
    return pbListAll(app, "store_price_lists", (r) => ({
        id: readStr(r, "price_list_id"),
        title: readStr(r, "title"),
        description: readStr(r, "description"),
        type: readStr(r, "type", "sale"),
        status: readStr(r, "status", "draft"),
        starts_at: readStr(r, "starts_at") || null,
        ends_at: readStr(r, "ends_at") || null,
        customer_group_ids: readJson(r, "customer_group_ids", []),
        prices: readJson(r, "prices", []),
    }));
}
function pbSavePriceList(app, pl) {
    return pbUpsert(app, "store_price_lists", "price_list_id", pl.id || `pl_${Date.now()}`, {
        title: pl.title || "Price List",
        description: pl.description || "",
        type: pl.type || "sale",
        status: pl.status || "draft",
        starts_at: pl.starts_at || "",
        ends_at: pl.ends_at || "",
        customer_group_ids: Array.isArray(pl.customer_group_ids) ? pl.customer_group_ids : [],
        prices: Array.isArray(pl.prices) ? pl.prices : [],
    });
}
function pbDeletePriceList(app, id) { return pbDeleteByField(app, "store_price_lists", "price_list_id", id); }

function pbListProductTypes(app) {
    return pbListAll(app, "store_product_types", (r) => ({ id: readStr(r, "type_id"), value: readStr(r, "value") }));
}
function pbSaveProductType(app, pt) {
    return pbUpsert(app, "store_product_types", "type_id", pt.id || `pt_${Date.now()}`, { value: pt.value || "" });
}
function pbDeleteProductType(app, id) { return pbDeleteByField(app, "store_product_types", "type_id", id); }

function pbListTags(app) {
    return pbListAll(app, "store_tags", (r) => ({ id: readStr(r, "tag_id"), value: readStr(r, "value") }));
}
function pbSaveTag(app, t) {
    return pbUpsert(app, "store_tags", "tag_id", t.id || `tag_${Date.now()}`, { value: t.value || "" });
}
function pbDeleteTag(app, id) { return pbDeleteByField(app, "store_tags", "tag_id", id); }

function pbListDraftOrders(app) {
    return pbListAll(app, "store_draft_orders", (r) => ({
        id: readStr(r, "draft_order_id"),
        display_id: readNum(r, "display_id", 1),
        status: readStr(r, "status", "open"),
        email: readStr(r, "email"),
        customer_id: readStr(r, "customer_id") || null,
        region_id: readStr(r, "region_id", "reg_us"),
        currency_code: readStr(r, "currency_code", "usd"),
        items: readJson(r, "items", []),
        shipping_address: readJson(r, "shipping_address", null),
        billing_address: readJson(r, "billing_address", null),
        shipping_methods: readJson(r, "shipping_methods", []),
        promo_codes: readJson(r, "promo_codes", []),
        total: readNum(r, "total", 0),
        order_id: readStr(r, "order_id") || null,
        metadata: readJson(r, "metadata", {}),
    }));
}
function pbSaveDraftOrder(app, d) {
    return pbUpsert(app, "store_draft_orders", "draft_order_id", d.id || `draft_${Date.now()}`, {
        display_id: Number(d.display_id || 1001),
        status: d.status || "open",
        email: d.email || "",
        customer_id: d.customer_id || "",
        region_id: d.region_id || "reg_us",
        currency_code: d.currency_code || "usd",
        items: Array.isArray(d.items) ? d.items : [],
        shipping_address: d.shipping_address || null,
        billing_address: d.billing_address || null,
        shipping_methods: Array.isArray(d.shipping_methods) ? d.shipping_methods : [],
        promo_codes: Array.isArray(d.promo_codes) ? d.promo_codes : [],
        total: Number(d.total || 0),
        order_id: d.order_id || "",
        metadata: d.metadata || {},
    });
}
function pbDeleteDraftOrder(app, id) { return pbDeleteByField(app, "store_draft_orders", "draft_order_id", id); }

function pbListReturns(app) {
    return pbListAll(app, "store_returns", (r) => ({
        id: readStr(r, "return_id"),
        order_id: readStr(r, "order_id"),
        type: readStr(r, "type", "return"),
        status: readStr(r, "status", "requested"),
        items: readJson(r, "items", []),
        replacement_items: readJson(r, "replacement_items", []),
        refund_amount: readNum(r, "refund_amount", 0),
        reason_id: readStr(r, "reason_id") || null,
        note: readStr(r, "note"),
        restock: Boolean(typeof r.get === "function" ? r.get("restock") : r.restock),
        received_at: readStr(r, "received_at") || null,
    }));
}
function pbSaveReturn(app, ret) {
    return pbUpsert(app, "store_returns", "return_id", ret.id || `ret_${Date.now()}`, {
        order_id: ret.order_id || "",
        type: ret.type || "return",
        status: ret.status || "requested",
        items: Array.isArray(ret.items) ? ret.items : [],
        replacement_items: Array.isArray(ret.replacement_items) ? ret.replacement_items : [],
        refund_amount: Number(ret.refund_amount || 0),
        reason_id: ret.reason_id || "",
        note: ret.note || "",
        restock: Boolean(ret.restock),
        received_at: ret.received_at || "",
    });
}
function pbDeleteReturn(app, id) { return pbDeleteByField(app, "store_returns", "return_id", id); }

function pbListReturnReasons(app) {
    return pbListAll(app, "store_return_reasons", (r) => ({
        id: readStr(r, "reason_id"),
        value: readStr(r, "value"),
        label: readStr(r, "label"),
        description: readStr(r, "description"),
    }));
}
function pbSaveReturnReason(app, rr) {
    return pbUpsert(app, "store_return_reasons", "reason_id", rr.id || `rr_${Date.now()}`, {
        value: rr.value || String(rr.label || "").toLowerCase().replace(/[^a-z0-9]+/g, "_"),
        label: rr.label || "",
        description: rr.description || "",
    });
}
function pbDeleteReturnReason(app, id) { return pbDeleteByField(app, "store_return_reasons", "reason_id", id); }

function pbListRefundReasons(app) {
    return pbListAll(app, "store_refund_reasons", (r) => ({
        id: readStr(r, "reason_id"),
        label: readStr(r, "label"),
        description: readStr(r, "description"),
    }));
}
function pbSaveRefundReason(app, refr) {
    return pbUpsert(app, "store_refund_reasons", "reason_id", refr.id || `refr_${Date.now()}`, {
        label: refr.label || "",
        description: refr.description || "",
    });
}
function pbDeleteRefundReason(app, id) { return pbDeleteByField(app, "store_refund_reasons", "reason_id", id); }

function pbListCampaigns(app) {
    return pbListAll(app, "store_campaigns", (r) => ({
        id: readStr(r, "campaign_id"),
        name: readStr(r, "name"),
        campaign_identifier: readStr(r, "campaign_identifier"),
        description: readStr(r, "description"),
        starts_at: readStr(r, "starts_at") || null,
        ends_at: readStr(r, "ends_at") || null,
        budget_type: readStr(r, "budget_type", "usage"),
        budget_limit: readNum(r, "budget_limit", 0),
        budget_used: readNum(r, "budget_used", 0),
        currency_code: readStr(r, "currency_code", "usd"),
    }));
}
function pbSaveCampaign(app, c) {
    return pbUpsert(app, "store_campaigns", "campaign_id", c.id || `camp_${Date.now()}`, {
        name: c.name || "Campaign",
        campaign_identifier: c.campaign_identifier || `camp-${Date.now()}`,
        description: c.description || "",
        starts_at: c.starts_at || "",
        ends_at: c.ends_at || "",
        budget_type: c.budget_type || "usage",
        budget_limit: Number(c.budget_limit || 0),
        budget_used: Number(c.budget_used || 0),
        currency_code: c.currency_code || "usd",
    });
}
function pbDeleteCampaign(app, id) { return pbDeleteByField(app, "store_campaigns", "campaign_id", id); }

function pbVerifySuperuser(app, email, password) {
    if (!app || typeof app.findAuthRecordByEmail !== "function") return null;
    try {
        const record = app.findAuthRecordByEmail("_superusers", String(email || "").trim().toLowerCase());
        if (record && typeof record.validatePassword === "function" && record.validatePassword(String(password || ""))) {
            return {
                id: typeof record.get === "function" ? record.get("id") : record.id,
                email: typeof record.get === "function" ? record.get("email") : record.email,
                role: "superuser",
            };
        }
    } catch (_) {}
    return null;
}

function pbListSuperusers(app) {
    try {
        const rows = app.findRecordsByFilter("_superusers", "id != ''", "-created", 100, 0);
        return (rows || []).map((r) => ({
            id: typeof r.get === "function" ? r.get("id") : r.id,
            email: typeof r.get === "function" ? r.get("email") : r.email,
            created: typeof r.get === "function" ? r.get("created") : (r.created || ""),
        }));
    } catch (_) {
        return [];
    }
}

function pbCreateSuperuser(app, email, password) {
    const col = app.findCollectionByNameOrId("_superusers");
    if (!col) throw new Error("_superusers collection not found");
    const rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
    rec.set("email", String(email || "").trim().toLowerCase());
    if (typeof rec.setPassword === "function") rec.setPassword(String(password || ""));
    else rec.set("password", String(password || ""));
    app.save(rec);
    return {
        id: typeof rec.get === "function" ? rec.get("id") : rec.id,
        email: typeof rec.get === "function" ? rec.get("email") : rec.email,
        created: typeof rec.get === "function" ? rec.get("created") : "",
    };
}

function pbDeleteSuperuser(app, id) {
    try {
        const rec = app.findRecordById("_superusers", String(id || ""));
        if (rec && typeof app.delete === "function") {
            app.delete(rec);
            return true;
        }
    } catch (_) {}
    return false;
}

function pbUpdateSuperuserPassword(app, email, newPassword) {
    const rec = app.findAuthRecordByEmail("_superusers", String(email || "").trim().toLowerCase());
    if (!rec) throw new Error("Admin user not found");
    if (typeof rec.setPassword === "function") rec.setPassword(String(newPassword || ""));
    else rec.set("password", String(newPassword || ""));
    app.save(rec);
    return true;
}

function pbRecordAuditLog(app, entry = {}) {
    if (!app) return false;
    try {
        const col = app.findCollectionByNameOrId("store_audit_logs");
        if (!col) return false;
        const rec = typeof Record !== "undefined" ? new Record(col) : { _col: col, set(k, v) { this[k] = v; } };
        rec.set("actor", String(entry.actor || "admin"));
        rec.set("action", String(entry.action || "unknown"));
        rec.set("resource_type", String(entry.resource_type || "system"));
        rec.set("resource_id", String(entry.resource_id || ""));
        rec.set("summary", String(entry.summary || ""));
        rec.set("metadata", JSON.stringify(entry.metadata || {}));
        app.save(rec);
        return true;
    } catch (_) {
        return false;
    }
}

function pbListAuditLogs(app, limit = 100) {
    try {
        const rows = app.findRecordsByFilter("store_audit_logs", "id != ''", "-created", Number(limit) || 100, 0);
        return (rows || []).map((r) => ({
            id: typeof r.get === "function" ? r.get("id") : r.id,
            actor: readStr(r, "actor"),
            action: readStr(r, "action"),
            resource_type: readStr(r, "resource_type"),
            resource_id: readStr(r, "resource_id"),
            summary: readStr(r, "summary"),
            metadata: readJson(r, "metadata", {}),
            created: readStr(r, "created") || "",
        }));
    } catch (_) {
        return [];
    }
}

module.exports = {
    getPbApp,
    pbListRegions,
    pbListCollections,
    pbListCategories,
    pbListProducts,
    pbListAllProducts,
    pbGetProductById,
    pbSaveProduct,
    pbDeleteProduct,
    pbSaveCollection,
    pbDeleteCollection,
    pbSaveCategory,
    pbDeleteCategory,
    pbSaveRegion,
    pbDeleteRegion,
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
    pbListAllOrders,
    pbListAllCustomers,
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
    pbDeletePromotion,
    pbDeleteCustomer,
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
};
