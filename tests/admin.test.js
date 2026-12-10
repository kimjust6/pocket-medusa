const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const admin = require("../pb_hooks/pages/utils/admin.js");
const medusa = require("../pb_hooks/pages/utils/medusa.js");

function createMockPbApp() {
    const db = {
        _superusers: [
            {
                id: "su_1",
                email: "admin@pocketstore.example",
                password: "supersecret",
                validatePassword(pw) {
                    return pw === this.password;
                },
            },
        ],
        store_regions: [
            {
                region_id: "reg_us",
                name: "United States",
                currency_code: "usd",
                rate: 1,
                countries: [{ iso_2: "us", display_name: "United States" }],
                metadata: { return_window_days: 30, free_returns: false, shipping_rate: 10 },
            },
        ],
        store_audit_logs: [],
        store_collections: [
            { collection_id: "col_basics", title: "Everyday Basics", handle: "everyday-basics" },
        ],
        store_categories: [
            { category_id: "cat_tops", name: "Tops", handle: "tops", description: "Tops", parent_category_id: "" },
        ],
        store_products: [
            {
                product_id: "prod_1",
                handle: "classic-tee",
                title: "Classic Tee",
                subtitle: "Organic cotton",
                description: "Everyday tee",
                thumbnail: "/tee.png",
                images: [{ id: "img_1", url: "/tee.png" }],
                collection_id: "col_basics",
                collection: { id: "col_basics", title: "Everyday Basics", handle: "everyday-basics" },
                categories: [{ id: "cat_tops", name: "Tops", handle: "tops" }],
                tags: [{ id: "tag_1", value: "organic" }],
                options: [],
                variants: [
                    {
                        id: "var_1",
                        product_id: "prod_1",
                        title: "M / Black",
                        sku: "TEE-M-BLK",
                        inventory_quantity: 2,
                        manage_inventory: true,
                        allow_backorder: false,
                        base_price_usd: 40,
                        base_original_usd: 40,
                    },
                ],
                is_published: true,
            },
        ],
        store_carts: [],
        store_orders: [
            {
                order_id: "ord_1001",
                display_id: 1001,
                email: "buyer@example.com",
                status: "pending",
                currency_code: "usd",
                total: 90,
                payload: {
                    id: "ord_1001",
                    display_id: 1001,
                    email: "buyer@example.com",
                    status: "pending",
                    payment_status: "awaiting",
                    fulfillment_status: "not_fulfilled",
                    currency_code: "usd",
                    subtotal: 80,
                    shipping_total: 10,
                    discount_total: 0,
                    total: 90,
                    items: [{ id: "li_1", title: "Classic Tee", variant_title: "M / Black", quantity: 2, total: 80 }],
                    created_at: new Date().toISOString(),
                },
            },
        ],
        store_customers: [
            {
                customer_id: "cus_1",
                email: "buyer@example.com",
                password: "hash",
                first_name: "Ada",
                last_name: "Lovelace",
                phone: "555-0100",
                addresses: [],
                verified: true,
            },
        ],
        store_customer_tokens: [],
        store_promotions: [
            { promo_id: "promo_welcome10", code: "WELCOME10", type: "percentage", value: 10, label: "10% off", active: true },
        ],
        store_settings: [],
        store_sales_channels: [],
        store_api_keys: [],
        store_tax_regions: [],
        store_stock_locations: [],
        store_inventory_items: [],
        store_reservations: [],
        store_shipping_profiles: [],
        store_shipping_options: [],
        store_customer_groups: [],
        store_price_lists: [],
        store_product_types: [],
        store_tags: [],
        store_draft_orders: [],
        store_returns: [],
        store_return_reasons: [],
        store_refund_reasons: [],
        store_campaigns: [],
    };

    return {
        db,
        findCollectionByNameOrId: (name) => (db[name] ? { name } : null),
        findAuthRecordByEmail: (col, email) => {
            const rows = db[col] || [];
            return rows.find((r) => String(r.email).toLowerCase() === String(email).toLowerCase()) || null;
        },
        findRecordsByFilter: (name, filter) => {
            const rows = db[name] || [];
            if (filter === "is_published = true") {
                return rows.filter((r) => r.is_published !== false);
            }
            const eqMatch = filter && filter.match(/^(\w+)\s*=\s*'([^']*)'$/);
            if (eqMatch) {
                const [, field, val] = eqMatch;
                return rows.filter((r) => String(r[field]) === val);
            }
            return rows;
        },
        save: (rec) => {
            const colName = rec._col?.name || rec._colName;
            if (colName && db[colName] && !db[colName].includes(rec)) {
                db[colName].push(rec);
            }
        },
        delete: (rec) => {
            Object.values(db).forEach((arr) => {
                const idx = arr.indexOf(rec);
                if (idx !== -1) arr.splice(idx, 1);
            });
        },
    };
}

describe("Medusa Admin Portal & Backend Migration", () => {
    it("authenticates PocketBase superusers and verifies signed admin session tokens", () => {
        const app = createMockPbApp();
        const env = { ADMIN_SESSION_SECRET: "test-secret-key" };

        const { admin: su, token } = admin.authenticateAdmin("admin@pocketstore.example", "supersecret", { app, env });
        assert.equal(su.email, "admin@pocketstore.example");
        assert.equal(su.role, "superuser");

        const verified = admin.verifyAdminSessionToken(token, { env });
        assert.equal(verified.email, "admin@pocketstore.example");

        assert.equal(admin.verifyAdminSessionToken(`${token}tampered`, { env }), null);
        assert.throws(() => admin.authenticateAdmin("admin@pocketstore.example", "wrong", { app, env }), /Invalid admin/);
    });

    it("supports ADMIN_EMAIL / ADMIN_PASSWORD env fallback and requireAdmin guard", () => {
        const env = {
            ADMIN_SESSION_SECRET: "env-secret",
            ADMIN_EMAIL: "portal@pocketstore.example",
            ADMIN_PASSWORD: "portal-password",
        };
        const { token } = admin.authenticateAdmin("portal@pocketstore.example", "portal-password", { env });
        const fakeApi = {
            request: {
                cookies: () => ({ [admin.ADMIN_COOKIE_NAME]: { value: token } }),
            },
        };
        const session = admin.requireAdmin(fakeApi, { env });
        assert.equal(session.email, "portal@pocketstore.example");

        assert.throws(() => admin.requireAdmin({ request: { cookies: () => ({}) } }, { env }), /Admin authentication required/);
    });

    it("computes overview metrics and low stock alerts", () => {
        const app = createMockPbApp();
        const ov = admin.getAdminOverview({ app });
        assert.equal(ov.metrics.total_revenue, 90);
        assert.equal(ov.metrics.order_count, 1);
        assert.equal(ov.metrics.pending_orders, 1);
        assert.equal(ov.metrics.product_count, 1);
        assert.equal(ov.metrics.customer_count, 1);
        assert.equal(ov.low_stock_variants.length, 1);
        assert.equal(ov.low_stock_variants[0].sku, "TEE-M-BLK");
    });

    it("transitions order payment and fulfillment statuses", () => {
        const app = createMockPbApp();
        let order = admin.updateAdminOrder("ord_1001", { action: "capture_payment" }, { app });
        assert.equal(order.payment_status, "captured");

        order = admin.updateAdminOrder("ord_1001", { action: "ship", tracking_number: "TRACK-123" }, { app });
        assert.equal(order.fulfillment_status, "shipped");
        assert.equal(order.metadata.tracking_number, "TRACK-123");

        order = admin.updateAdminOrder("ord_1001", { action: "deliver" }, { app });
        assert.equal(order.fulfillment_status, "delivered");
        assert.equal(order.status, "completed");
    });

    it("manages products, collections, categories, and regions CRUD", () => {
        const app = createMockPbApp();

        const createdCol = admin.saveAdminCollection({ title: "Autumn Drop" }, { app });
        assert.equal(createdCol.handle, "autumn-drop");

        const createdCat = admin.saveAdminCategory({ name: "Outerwear", description: "Jackets & coats" }, { app });
        assert.equal(createdCat.handle, "outerwear");

        const createdProd = admin.saveAdminProduct({
            title: "Field Jacket",
            collection_id: createdCol.id,
            category_ids: [createdCat.id],
            tags_csv: "new-arrival, outerwear",
            variants: [{ title: "L / Olive", sku: "JKT-L-OLV", base_price_usd: 150, inventory_quantity: 8 }],
        }, { app });
        assert.equal(createdProd.handle, "field-jacket");
        assert.equal(admin.listAdminProducts({}, { app }).length, 2);

        admin.deleteAdminProduct(createdProd.id, { app });
        assert.equal(admin.listAdminProducts({}, { app }).length, 1);

        const reg = admin.saveAdminRegion({
            name: "Canada",
            currency_code: "cad",
            rate: 1.35,
            countries_csv: "ca",
            metadata: { shipping_rate: 12, free_returns: true, return_window_days: 45 },
        }, { app });
        assert.equal(reg.currency_code, "cad");
        assert.equal(reg.metadata.free_returns, true);
    });

    it("manages promotions in PocketBase and applies them in storefront cart", () => {
        const app = createMockPbApp();
        const promo = admin.saveAdminPromotion({
            code: "PORTAL25",
            type: "percentage",
            value: 25,
            label: "25% off",
            active: true,
        }, { app });
        assert.equal(promo.code, "PORTAL25");

        const cart = medusa.getOrCreateCart(null, "reg_us", { app });
        medusa.addLineItem(cart.id, "var_1", 2, "reg_us", { app });
        const discounted = medusa.applyPromoCode(cart.id, "PORTAL25", { app });
        assert.equal(discounted.subtotal, 80);
        assert.equal(discounted.discount_total, 20);

        // Pausing the promo blocks applying it
        admin.saveAdminPromotion({ ...promo, active: false }, { app });
        const cart2 = medusa.getOrCreateCart(null, "reg_us", { app });
        assert.throws(() => medusa.applyPromoCode(cart2.id, "PORTAL25", { app }), /Invalid promotion code/);
    });

    it("supports partial fulfillments, partial refunds, returns/claims, and draft order conversion", () => {
        const app = createMockPbApp();

        let order = admin.updateAdminOrder("ord_1001", {
            action: "fulfill_items",
            items: [{ line_item_id: "li_1", quantity: 1 }],
            tracking_number: "PART-001",
        }, { app });
        assert.equal(order.fulfillment_status, "partially_fulfilled");
        assert.equal(order.fulfillments.length, 1);

        const fulId = order.fulfillments[0].id;
        order = admin.updateAdminOrder("ord_1001", { action: "ship_fulfillment", fulfillment_id: fulId, tracking_number: "PART-002" }, { app });
        assert.equal(order.fulfillment_status, "shipped");

        order = admin.updateAdminOrder("ord_1001", { action: "refund", amount: 15, note: "Partial goodwill" }, { app });
        assert.equal(order.payment_status, "partially_refunded");
        assert.equal(order.metadata.refunded_amount, 15);

        const ret = admin.createAdminReturn({ order_id: "ord_1001", type: "return", refund_amount: 20, note: "Wrong size" }, { app });
        assert.equal(ret.status, "requested");
        const received = admin.receiveAdminReturn(ret.id, { restock: true }, { app });
        assert.equal(received.status, "received");

        const detailed = admin.getAdminOrder("ord_1001", { app });
        assert.equal(detailed.returns.length, 1);
        assert.ok(detailed.events.length >= 3);

        const draft = admin.saveAdminDraftOrder({
            email: "vip@pocketstore.example",
            items: [{ title: "Custom Tee", quantity: 2, unit_price: 30 }],
        }, { app });
        assert.equal(draft.total, 60);
        const converted = admin.convertAdminDraftOrder(draft.id, { app });
        assert.equal(converted.draft.status, "completed");
        assert.equal(converted.order.total, 60);
    });

    it("manages price lists, inventory, reservations, customer groups, campaigns, and store settings", () => {
        const app = createMockPbApp();

        const pl = admin.saveAdminPriceList({ title: "Summer Sale", type: "sale", status: "active", prices: [{ variant_id: "var_1", currency_code: "usd", amount: 30 }] }, { app });
        assert.equal(pl.status, "active");
        assert.equal(admin.listAdminPriceLists({ app }).length, 1);

        const loc = admin.saveAdminStockLocation({ name: "US East Hub", address: { city: "New York", country_code: "us" } }, { app });
        const inv = admin.saveAdminInventoryItem({ sku: "TEE-BLK-M", title: "Black Tee M", location_id: loc.id, stocked_quantity: 50, reserved_quantity: 5 }, { app });
        const res = admin.saveAdminReservation({ inventory_item_id: inv.id, location_id: loc.id, quantity: 2 }, { app });
        assert.equal(admin.listAdminReservations({ app }).length, 1);
        admin.deleteAdminReservation(res.id, { app });
        assert.equal(admin.listAdminReservations({ app }).length, 0);

        const cust = admin.saveAdminCustomer({ email: "newcust@pocketstore.example", first_name: "Ada", last_name: "Lovelace" }, { app });
        const grp = admin.saveAdminCustomerGroup({ name: "VIP", customer_ids: [cust.id] }, { app });
        assert.equal(admin.listAdminCustomerGroups({ app }).length, 1);
        assert.equal(grp.customer_ids[0], cust.id);

        const camp = admin.saveAdminCampaign({ name: "Holiday 2026", budget_type: "usage", budget_limit: 500 }, { app });
        assert.equal(admin.listAdminCampaigns({ app }).length, 1);
        assert.equal(camp.budget_limit, 500);

        admin.saveAdminStoreSettings({ name: "Pocket Medusa Flagship", default_currency_code: "eur" }, { app });
        assert.equal(admin.getAdminStoreSettings({ app }).name, "Pocket Medusa Flagship");

        admin.saveAdminTaxRegion({ country_code: "dk", name: "Denmark", rate: 25, is_tax_inclusive: true }, { app });
        const dkCart = medusa.getOrCreateCart(null, "reg_us", { app });
        medusa.addLineItem(dkCart.id, "var_1", 1, "reg_us", { app });
        const dkUpdated = medusa.updateCartAddresses(dkCart.id, { shipping_address: { country_code: "dk" } }, { app });
        // Active price list ($30 for var_1) applies to dkCart: 30 * 25% = 7.5
        assert.equal(dkUpdated.tax_total, 7.5);

        const sc = admin.saveAdminSalesChannel({ name: "B2B Portal" }, { app });
        assert.equal(admin.listAdminSalesChannels({ app }).length, 1);
        const key = admin.saveAdminApiKey({ title: "Mobile App", type: "publishable", sales_channel_ids: [sc.id] }, { app });
        assert.ok(key.token.startsWith("pk_"));

        const so = admin.saveAdminShippingOption({ name: "Overnight", amount: 35 }, { app });
        assert.equal(admin.listAdminShippingOptions({ app }).length, 1);
        assert.equal(so.amount, 35);

        const rr = admin.saveAdminReturnReason({ label: "Wrong Color" }, { app });
        assert.equal(admin.listAdminReturnReasons({ app }).length, 1);
        assert.equal(rr.value, "wrong_color");

        // Typo-tolerant search
        const searchRes = medusa.listProducts({ q: "teee" }, { app });
        assert.ok(searchRes.products.length >= 1);
    });

    it("creates store_reservations on checkout and restocks inventory on return receive", () => {
        const app = createMockPbApp();
        const inv = admin.saveAdminInventoryItem({
            id: "inv_var_1",
            sku: "TEE-BLK-M",
            product_id: "prod_1",
            variant_id: "var_1",
            location_id: "loc_eu",
            stocked_quantity: 10,
            reserved_quantity: 0,
            manage_inventory: true,
            allow_backorder: false,
        }, { app });
        assert.equal(inv.stocked_quantity, 10);

        const cart = medusa.getOrCreateCart(null, "reg_us", { app });
        medusa.addLineItem(cart.id, "var_1", 2, "reg_us", { app });
        medusa.updateCartAddresses(cart.id, {
            email: "buyer@pocketstore.example",
            shipping_address: { first_name: "B", last_name: "U", address_1: "10 Main", city: "NYC", postal_code: "10001", country_code: "us" },
        }, { app });

        const order = medusa.completeCart(cart.id, null, { app });
        assert.equal(order.status, "completed");

        const reservations = admin.listAdminReservations({ app });
        assert.equal(reservations.length, 1);
        assert.equal(reservations[0].order_id, order.id);
        assert.equal(reservations[0].quantity, 2);

        const invAfterOrder = admin.listAdminInventoryItems({ app }).find((i) => i.id === "inv_var_1");
        assert.equal(invAfterOrder.reserved_quantity, 2);
        const prodAfterOrder = admin.listAdminProducts("", { app }).find((p) => p.id === "prod_1");
        assert.equal(prodAfterOrder.variants[0].inventory_quantity, 0);

        const ret = admin.createAdminReturn({
            order_id: order.id,
            type: "return",
            items: [{ product_id: "prod_1", variant_id: "var_1", quantity: 2 }],
            refund_amount: 40,
            restock: true,
        }, { app });
        admin.receiveAdminReturn(ret.id, { restock: true }, { app });

        const invAfterRestock = admin.listAdminInventoryItems({ app }).find((i) => i.id === "inv_var_1");
        assert.equal(invAfterRestock.stocked_quantity, 12);
        const prodAfterRestock = admin.listAdminProducts("", { app }).find((p) => p.id === "prod_1");
        assert.equal(prodAfterRestock.variants[0].inventory_quantity, 2);

        // Calling receiveAdminReturn again does not double-restock
        admin.receiveAdminReturn(ret.id, { restock: true }, { app });
        const invAfterSecondCall = admin.listAdminInventoryItems({ app }).find((i) => i.id === "inv_var_1");
        assert.equal(invAfterSecondCall.stocked_quantity, 12);
    });

    it("enforces promotion schedule/usage limits, converts min_subtotal by region, and persists customer groups", () => {
        const app = createMockPbApp();

        // Expired and future promos should be rejected
        admin.saveAdminPromotion({
            code: "EXPIRED10",
            type: "percentage",
            value: 10,
            active: true,
            ends_at: "2020-01-01T00:00:00Z",
        }, { app });
        admin.saveAdminPromotion({
            code: "FUTURE10",
            type: "percentage",
            value: 10,
            active: true,
            starts_at: "2099-01-01T00:00:00Z",
        }, { app });

        // Usage-limited promo (limit 1) with min_subtotal $50 USD
        admin.saveAdminPromotion({
            code: "ONCE50",
            type: "percentage",
            value: 10,
            active: true,
            usage_limit: 1,
            used_count: 0,
            min_subtotal: 50,
        }, { app });

        // Add regional EUR region (rate 0.92)
        admin.saveAdminRegion({
            id: "reg_eu",
            name: "Europe",
            currency_code: "eur",
            rate: 0.92,
            countries_csv: "de,fr",
        }, { app });

        const cart = medusa.getOrCreateCart(null, "reg_eu", { app });
        medusa.addLineItem(cart.id, "var_1", 1, "reg_eu", { app }); // 40 USD * 0.92 = 36.80 EUR (< 50 * 0.92 = 46.00 EUR)
        assert.throws(() => medusa.applyPromoCode(cart.id, "EXPIRED10", { app }), /Invalid promotion code/);
        assert.throws(() => medusa.applyPromoCode(cart.id, "FUTURE10", { app }), /Invalid promotion code/);

        let promoCart = medusa.applyPromoCode(cart.id, "ONCE50", { app });
        assert.equal(promoCart.discount_total, 0); // Below 46.00 EUR min_subtotal

        promoCart = medusa.addLineItem(cart.id, "var_1", 1, "reg_eu", { app }); // 73.60 EUR >= 46.00 EUR
        assert.ok(promoCart.discount_total > 0);

        medusa.updateCartAddresses(cart.id, {
            email: "vip@pocketstore.example",
            shipping_address: { first_name: "V", last_name: "P", address_1: "1 Rue", city: "Paris", postal_code: "75001", country_code: "fr" },
        }, { app });
        medusa.completeCart(cart.id, null, { app });

        // Usage count incremented -> second use should be rejected
        const cart2 = medusa.getOrCreateCart(null, "reg_us", { app });
        assert.throws(() => medusa.applyPromoCode(cart2.id, "ONCE50", { app }), /Invalid promotion code/);

        // Customer group_ids and metadata persist via pbSaveCustomer
        admin.saveAdminCustomer({
            email: "vip@pocketstore.example",
            first_name: "VIP",
            group_ids: ["cg_vip"],
            metadata: { tier: "gold" },
        }, { app });
        const listed = admin.listAdminCustomers({ q: "vip@pocketstore.example" }, { app });
        assert.equal(listed.length, 1);
        assert.deepEqual(listed[0].group_ids, ["cg_vip"]);
        assert.deepEqual(listed[0].metadata, { tier: "gold" });
    });

    it("records audit logs on order updates and manages admin users", () => {
        const app = createMockPbApp();
        const firstVariantId = medusa.listProducts({}, { app }).products[0].variants[0].id;
        const cart = medusa.getOrCreateCart(null, "reg_us", { app });
        medusa.addLineItem(cart.id, firstVariantId, 1, "reg_us", { app });
        medusa.updateCartAddresses(cart.id, {
            email: "audit@pocketstore.example",
            shipping_address: { first_name: "A", last_name: "B", address_1: "1 St", city: "NY", postal_code: "10001", country_code: "us" },
        }, { app });
        const order = medusa.completeCart(cart.id, null, { app });

        const updated = admin.updateAdminOrder(order.id, {
            action: "update_addresses",
            email: "updated@pocketstore.example",
            shipping_address: { first_name: "New", last_name: "Name", address_1: "2 Ave", city: "LA", postal_code: "90001", country_code: "us" },
        }, { app });
        assert.equal(updated.email, "updated@pocketstore.example");

        const logs = admin.listAdminAuditLogs({ app });
        assert.ok(logs.some((l) => l.resource_id === order.id && l.action === "order.update_addresses"));

        const createdUser = admin.createAdminUser({ email: "staff@pocketstore.example", password: "password123" }, { app });
        assert.equal(createdUser.email, "staff@pocketstore.example");
        const users = admin.listAdminUsers({ app });
        assert.ok(users.some((u) => u.email === "staff@pocketstore.example"));
    });
});
