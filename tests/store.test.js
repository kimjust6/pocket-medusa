const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const medusa = require("../pb_hooks/pages/utils/medusa.js");
const store = require("../pb_hooks/pages/utils/store.js");
const storePolicies = require("../pb_hooks/pages/utils/store-policies.js");
const structuredData = require("../pb_hooks/pages/utils/product-structured-data.js");
const ucp = require("../pb_hooks/pages/utils/ucp.js");
const { formatMoney, getPercentageDiff } = require("../pb_hooks/pages/utils/format.js");
require("../pb_public/js/api.js");

describe("e-commerce store & medusa helpers", () => {
    it("formats currency and computes percentage discount", () => {
        assert.equal(formatMoney(38, "usd"), "$38.00");
        assert.equal(getPercentageDiff(50, 40), 20);
        assert.equal(getPercentageDiff(50, 50), 0);
    });

    it("lists, filters, sorts, and paginates products with facets", () => {
        const all = medusa.listProducts({ limit: 5, page: 1 });
        assert.equal(all.products.length, 5);
        assert.ok(all.count >= 12);
        assert.ok(all.totalPages >= 3);
        assert.ok(all.facets.categories.length > 0);
        assert.ok(all.facets.collections.length > 0);

        const saleOnly = medusa.listProducts({ on_sale: true });
        assert.ok(saleOnly.products.length > 0);
        assert.ok(saleOnly.products.every((p) => p.is_on_sale));

        const sortedAsc = medusa.listProducts({ sort: "price_asc", limit: 12 });
        for (let i = 1; i < sortedAsc.products.length; i++) {
            assert.ok(
                sortedAsc.products[i].cheapest_price.calculated_amount >=
                    sortedAsc.products[i - 1].cheapest_price.calculated_amount
            );
        }

        const search = medusa.listProducts({ q: "mug" });
        assert.equal(search.products.length, 1);
        assert.equal(search.products[0].handle, "ceramic-studio-mug");
    });

    it("resolves product by handle with related products and regional pricing", () => {
        const usd = medusa.getProductByHandle("classic-black-tee", { region_id: "reg_us" });
        const eur = medusa.getProductByHandle("classic-black-tee", { region_id: "reg_eu" });
        assert.ok(usd);
        assert.equal(usd.product.cheapest_price.currency_code, "usd");
        assert.equal(eur.product.cheapest_price.currency_code, "eur");
        assert.ok(usd.relatedProducts.length > 0);
    });

    it("manages cart line items, promo codes, and free shipping calculation", () => {
        const cart = medusa.getOrCreateCart(null, "reg_us");
        const prod = medusa.getProductByHandle("classic-black-tee", { region_id: "reg_us" }).product;
        const variantId = prod.variants[0].id;

        const updated = medusa.addLineItem(cart.id, variantId, 2);
        assert.equal(updated.item_count, 2);
        assert.equal(updated.subtotal, 76);

        const promoCart = medusa.applyPromoCode(cart.id, "WELCOME10");
        assert.equal(promoCart.discount_total, 7.6);
        assert.throws(() => medusa.applyPromoCode(cart.id, "INVALID99"), /Invalid promotion code/);

        const removedPromo = medusa.removePromoCode(cart.id, "WELCOME10");
        assert.equal(removedPromo.discount_total, 0);

        const qtyUpdated = medusa.updateLineItem(cart.id, updated.items[0].id, 3);
        assert.equal(qtyUpdated.item_count, 3);
        assert.equal(qtyUpdated.free_shipping_remaining, 0);
    });

    it("completes multi-step checkout and supports order transfer", () => {
        const cart = medusa.getOrCreateCart(null, "reg_us");
        const prod = medusa.getProductByHandle("ceramic-studio-mug", { region_id: "reg_us" }).product;
        medusa.addLineItem(cart.id, prod.variants[0].id, 1);

        medusa.updateCartAddresses(cart.id, {
            email: "buyer@example.com",
            shipping_address: {
                first_name: "Alex",
                last_name: "Doe",
                address_1: "100 Main St",
                city: "Toronto",
                postal_code: "M5V 1A1",
                country_code: "ca",
            },
        });
        const shippingOpts = medusa.listShippingOptions(cart.id);
        assert.equal(shippingOpts.length, 2);
        medusa.addShippingMethod(cart.id, "so_standard");
        medusa.createPaymentSession(cart.id, "pp_system_default");

        const order = medusa.completeCart(cart.id);
        assert.ok(order.id.startsWith("order_"));
        assert.equal(order.status, "completed");
        assert.equal(order.items.length, 1);

        const accepted = medusa.acceptOrderTransfer(order.id, order.transfer_token, "newowner@example.com");
        assert.equal(accepted.transfer_status, "accepted");
        assert.equal(accepted.email, "newowner@example.com");

        const reqTransfer = medusa.requestOrderTransfer(order.id, "third@example.com");
        assert.equal(reqTransfer.order.transfer_status, "pending");
        assert.ok(reqTransfer.transfer_url.includes(order.transfer_token));
    });

    it("supports customer registration, login, addresses (add/update/delete), and order history", () => {
        const { token, customer } = medusa.registerCustomer({
            email: `user_${Date.now()}@example.com`,
            password: "secret",
            first_name: "Sam",
            last_name: "Lee",
        });
        assert.ok(token);
        assert.equal(customer.first_name, "Sam");

        const withAddr = medusa.addCustomerAddress(token, {
            address_1: "50 Queen St",
            city: "Toronto",
            postal_code: "M5H 2N2",
            country_code: "ca",
        });
        assert.equal(withAddr.addresses.length, 1);

        const updatedAddr = medusa.updateCustomerAddress(token, withAddr.addresses[0].id, {
            city: "Vancouver",
        });
        assert.equal(updatedAddr.addresses[0].city, "Vancouver");

        const afterDel = medusa.deleteCustomerAddress(token, withAddr.addresses[0].id);
        assert.equal(afterDel.addresses.length, 0);
    });

    it("parses /buy items, formats product markdown, llms.txt, and UCP manifest", () => {
        const parsed = medusa.parseBuyItemsParam("var_1_1:2,var_2_1:1");
        assert.deepEqual(parsed, [
            { variant_id: "var_1_1", quantity: 2 },
            { variant_id: "var_2_1", quantity: 1 },
        ]);

        const prod = medusa.getProductByHandle("classic-black-tee", { region_id: "reg_us" }).product;
        const md = medusa.formatProductMarkdown(prod, "https://store.example");
        assert.ok(md.includes("# Classic Black Tee"));
        assert.ok(md.includes("## Variants"));

        const llms = medusa.buildLlmsTxt("https://store.example");
        assert.ok(llms.includes("# Pocket Store"));
        assert.ok(llms.includes("/ucp/v1/catalog/search"));

        const ucpManifest = medusa.buildUcpManifest("https://store.example");
        assert.equal(ucpManifest.ucp.version, "2026-08-25");
        assert.ok(Array.isArray(ucpManifest.ucp.services["dev.ucp.shopping"]));
        assert.equal(ucpManifest.ucp.services["dev.ucp.shopping"].find((s) => s.transport === "mcp").endpoint, "https://store.example/ucp/mcp");
        assert.equal(ucpManifest.ucp.services["dev.ucp.shopping"].find((s) => s.transport === "rest").endpoint, "https://store.example/ucp/v1");
        assert.ok(ucpManifest.ucp.capabilities["dev.ucp.shopping.permalink"]);

        const b64Decoded = medusa.parseBuyItemsParam("~dmFyXzFfMQ:2");
        assert.deepEqual(b64Decoded, [{ variant_id: "var_1_1", quantity: 2 }]);
    });

    it("computes flattened option_values and catalog priceRange facet", () => {
        const optionVals = medusa.toOptionValues([
            { title: "Size", values: [{ value: "S" }, { value: "M" }] },
            { title: "Color", values: [{ value: "Black" }] },
        ]);
        assert.deepEqual(optionVals, ["Size:S", "Size:M", "Color:Black"]);

        const catalog = medusa.listProducts({ limit: 12 });
        assert.ok(catalog.facets.priceRange);
        assert.ok(catalog.facets.priceRange.min > 0);
        assert.ok(catalog.facets.priceRange.max >= catalog.facets.priceRange.min);
    });

    it("builds store SSR view models and JSON-LD layout context", () => {
        const data = { metadata: [] };
        const home = store.prepareStoreHomeViewData({}, data);
        assert.equal(home.type, "home");
        assert.ok(home.featuredProducts.length > 0);

        const prodView = store.prepareProductViewData({}, data, "classic-black-tee");
        assert.equal(prodView.type, "product");
        const layoutCtx = store.buildStoreLayoutContext(data);
        const prodLd = layoutCtx.jsonLd["@graph"].find((g) => g["@type"] === "ProductGroup" || g["@type"] === "Product");
        assert.ok(prodLd);
        assert.equal(prodLd["@type"], "ProductGroup");
        assert.ok(prodLd.hasVariant.length > 1);
        assert.ok(prodLd.hasVariant[0].offers.shippingDetails);
        assert.ok(prodLd.hasVariant[0].offers.hasMerchantReturnPolicy);
        assert.ok(!structuredData.toJsonLd({ x: "</script>" }).includes("</script>"));
    });

    it("provides frontend StoreApi client", async () => {
        const client = globalThis.StoreApi.createStoreClient({ type: "home" }, async (url) => ({
            ok: true,
            status: 200,
            json: async () => ({ url, products: [] }),
        }));
        const consumed = client.consumeInitial("home");
        assert.equal(consumed.type, "home");
        assert.equal(client.consumeInitial("home"), null);

        const res = await client.fetchProducts({ q: "tee", on_sale: true });
        assert.ok(res.url.includes("q=tee"));
        assert.ok(res.url.includes("on_sale=true"));
    });

    it("persists and queries carts, orders, and customers via PocketBase $app backend", () => {
        const db = {
            store_regions: [
                { region_id: "reg_us", name: "United States", currency_code: "usd", rate: 1, countries: [{ iso_2: "us" }], metadata: {} },
            ],
            store_collections: [{ collection_id: "col_1", title: "Pocket Collection", handle: "pocket-collection" }],
            store_categories: [{ category_id: "cat_1", name: "Apparel", handle: "apparel", description: "Apparel" }],
            store_products: [
                {
                    product_id: "prod_pb_1",
                    handle: "pb-hoodie",
                    title: "PocketBase Hoodie",
                    subtitle: "SQLite backed",
                    description: "Persisted in PocketBase",
                    thumbnail: "/hoodie.png",
                    images: [],
                    collection_id: "col_1",
                    collection: { id: "col_1", title: "Pocket Collection", handle: "pocket-collection" },
                    categories: [{ id: "cat_1", name: "Apparel", handle: "apparel" }],
                    tags: [],
                    options: [{ id: "opt_1", title: "Size", values: [{ value: "L" }] }],
                    variants: [{ id: "var_pb_1", title: "L", sku: "PB-L", base_price_usd: 90, base_original_usd: 90, inventory_quantity: 5 }],
                    is_published: true,
                },
            ],
            store_carts: [],
            store_orders: [],
            store_customers: [],
            store_customer_tokens: [],
        };

        const mockApp = {
            findCollectionByNameOrId: (name) => (db[name] ? { name } : null),
            findRecordsByFilter: (name, filter) => {
                const rows = db[name] || [];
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

        const deps = { app: mockApp };
        const productsRes = medusa.listProducts({}, deps);
        assert.equal(productsRes.products.length, 1);
        assert.equal(productsRes.products[0].handle, "pb-hoodie");

        const { token, customer } = medusa.registerCustomer(
            { email: "pb@example.com", password: "secret", first_name: "PB", last_name: "User" },
            deps
        );
        assert.equal(db.store_customers.length, 1);
        assert.equal(db.store_customer_tokens.length, 1);
        assert.equal(medusa.getCustomer(token, deps).email, customer.email);

        const cart = medusa.addLineItem("cart_pb_1", "var_pb_1", 2, "reg_us", deps);
        assert.equal(cart.subtotal, 180);
        assert.equal(db.store_carts.length, 1);
    });

    it("supports store policies, locales, payment providers, and option_values filtering", () => {
        const regions = medusa.listRegions();
        const policies = storePolicies.getRegionPolicies(regions[0]);
        assert.ok(policies);
        assert.equal(policies.returnWindowDays, 30);
        assert.equal(storePolicies.formatDayRange({ min: 2, max: 3 }), "2-3");
        assert.ok(storePolicies.buildRegionsReturnPolicies(regions).length > 0);

        assert.ok(medusa.listLocales().length >= 3);
        assert.ok(medusa.listPaymentProviders("reg_us").some((p) => p.id === "pp_system_default"));

        const filtered = medusa.listProducts({ option_values: "Size:S,Color:Black" });
        assert.ok(filtered.products.length > 0);
        assert.ok(filtered.products.every((p) => p.option_values.includes("Size:S") && p.option_values.includes("Color:Black")));
    });

    it("handles UCP v1 operations and MCP JSON-RPC requests", () => {
        const initRes = ucp.handleMcpRequest({ jsonrpc: "2.0", id: 1, method: "initialize" }, "https://store.example");
        assert.equal(initRes.result.serverInfo.version, ucp.UCP_VERSION);

        const listRes = ucp.handleMcpRequest({ jsonrpc: "2.0", id: 2, method: "tools/list" }, "https://store.example");
        assert.equal(listRes.result.tools.length, 12);

        const searchRes = ucp.handleMcpRequest(
            { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "search_catalog", arguments: { query: "tee" } } },
            "https://store.example"
        );
        assert.ok(searchRes.result.structuredContent.items.length > 0);

        const createdCart = ucp.ucpCreateCart({ line_items: [{ item: { id: "var_1_1" }, quantity: 2 }] }, "https://store.example");
        assert.equal(createdCart.line_items[0].quantity, 2);

        const canceled = ucp.ucpCancelCart(createdCart.id);
        assert.equal(canceled.status, "canceled");
    });

    it("supports email verification, strict order transfer token checks, and quantity caps", () => {
        const reg = medusa.registerCustomer({
            email: `verify_${Date.now()}@example.com`,
            password: "secret",
            first_name: "Ver",
            last_name: "User",
            require_verification: true,
        });
        assert.equal(reg.verification_required, true);
        assert.ok(reg.verification_token);
        assert.throws(() => medusa.loginCustomer({ email: reg.customer.email, password: "secret" }), /verification required/i);

        const confirmed = medusa.confirmEmailVerification(reg.verification_token);
        assert.ok(confirmed.token);
        assert.equal(confirmed.customer.verified, true);
        medusa.logoutCustomer(confirmed.token);

        const cart = medusa.getOrCreateCart(null, "reg_us");
        assert.throws(() => medusa.addLineItem(cart.id, "var_1_1", 101), /Insufficient inventory|Maximum quantity/);
        medusa.addLineItem(cart.id, "var_1_1", 1);
        medusa.updateCartAddresses(cart.id, {
            email: "owner@example.com",
            shipping_address: { first_name: "A", last_name: "B", address_1: "1 St", city: "NY", postal_code: "10001", country_code: "us" },
        });
        const order = medusa.completeCart(cart.id);
        assert.throws(() => medusa.acceptOrderTransfer(order.id, "", "hacker@example.com"), /Invalid order transfer token/);
        const accepted = medusa.acceptOrderTransfer(order.id, order.transfer_token, "new@example.com");
        assert.equal(accepted.transfer_status, "accepted");
        assert.throws(() => medusa.declineOrderTransfer(order.id, order.transfer_token), /already been accepted/);
    });

    it("applies active price lists, dynamic shipping options, and upfront stock checks", () => {
        const priceLists = [
            {
                id: "pl_vip_sale",
                type: "sale",
                status: "active",
                starts_at: "2020-01-01T00:00:00.000Z",
                ends_at: "2099-12-31T00:00:00.000Z",
                customer_group_ids: ["cg_vip"],
                prices: [{ variant_id: "var_1_1", currency_code: "usd", amount: 12 }],
            },
            {
                id: "pl_expired",
                type: "sale",
                status: "active",
                ends_at: "2020-01-01T00:00:00.000Z",
                customer_group_ids: [],
                prices: [{ variant_id: "var_1_1", currency_code: "usd", amount: 5 }],
            },
        ];

        const guestList = medusa.listProducts({ region_id: "reg_us" }, { priceLists });
        const guestProd = guestList.products.find((p) => p.variants.some((v) => v.id === "var_1_1"));
        const guestVar = guestProd.variants.find((v) => v.id === "var_1_1");
        assert.notEqual(guestVar.calculated_price.calculated_amount, 12);

        const vipList = medusa.listProducts({ region_id: "reg_us", customer_group_ids: ["cg_vip"] }, { priceLists });
        const vipProd = vipList.products.find((p) => p.variants.some((v) => v.id === "var_1_1"));
        const vipVar = vipProd.variants.find((v) => v.id === "var_1_1");
        assert.equal(vipVar.calculated_price.calculated_amount, 12);
        assert.equal(vipVar.is_on_sale, true);
        assert.ok(vipVar.original_price > 12);

        const cart = medusa.getOrCreateCart(null, "reg_us", { priceLists, customer_group_ids: ["cg_vip"] });
        const updatedCart = medusa.addLineItem(cart.id, "var_1_1", 2, "reg_us", { priceLists, customer_group_ids: ["cg_vip"] });
        assert.equal(updatedCart.items[0].unit_price, 12);
        assert.equal(updatedCart.subtotal, 24);

        const shippingOptions = [
            { id: "so_us_only", name: "US Ground", amount: 7, min_subtotal: 50, service_zone_countries: ["us"], enabled: true },
            { id: "so_eu_only", name: "EU Courier", amount: 15, min_subtotal: 0, service_zone_countries: ["de"], enabled: true },
            { id: "so_disabled", name: "Disabled", amount: 1, min_subtotal: 0, service_zone_countries: [], enabled: false },
        ];
        medusa.updateCartAddresses(cart.id, {
            email: "vip@example.com",
            shipping_address: { first_name: "V", last_name: "P", address_1: "1 Main", city: "NY", postal_code: "10001", country_code: "us" },
        }, { priceLists, customer_group_ids: ["cg_vip"] });
        const usOpts = medusa.listShippingOptions(cart.id, { shippingOptions, priceLists, customer_group_ids: ["cg_vip"] });
        assert.equal(usOpts.length, 1);
        assert.equal(usOpts[0].id, "so_us_only");
        assert.equal(usOpts[0].amount, 7);

        // Stock validation prevents overselling when inventory_items has less stock than requested
        assert.throws(() => {
            medusa.completeCart(cart.id, null, {
                shippingOptions,
                inventoryItems: [{ id: "inv_1", variant_id: "var_1_1", stocked_quantity: 1, reserved_quantity: 0, manage_inventory: true, allow_backorder: false }],
            });
        }, /Insufficient stock/);
    });

    it("creates Stripe/Adyen payment sessions, enforces idempotency, and processes signed webhooks", () => {
        const nodeCrypto = require("crypto");
        const prevStripeSecret = process.env.STRIPE_SECRET_KEY;
        const prevStripeWh = process.env.STRIPE_WEBHOOK_SECRET;
        const prevAdyenKey = process.env.ADYEN_API_KEY;
        const prevAdyenMerchant = process.env.ADYEN_MERCHANT_ACCOUNT;
        const prevAdyenClient = process.env.ADYEN_CLIENT_KEY;

        try {
            process.env.STRIPE_SECRET_KEY = "sk_test_mock";
            process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_mock";
            process.env.ADYEN_API_KEY = "adyen_api_mock";
            process.env.ADYEN_MERCHANT_ACCOUNT = "PocketStoreECOM";
            process.env.ADYEN_CLIENT_KEY = "test_client_key";

            const providers = medusa.listPaymentProviders("reg_us");
            assert.ok(providers.some((p) => p.id === "pp_adyen_adyen"));

            const cart = medusa.getOrCreateCart(null, "reg_us");
            medusa.addLineItem(cart.id, "var_1_1", 1, "reg_us");
            medusa.updateCartAddresses(cart.id, {
                email: "pay@example.com",
                shipping_address: { first_name: "Pay", last_name: "Test", address_1: "100 Main St", city: "Austin", postal_code: "78701", country_code: "us" },
            });
            medusa.addShippingMethod(cart.id, "so_standard");

            // 1. Stripe PaymentIntent creation
            const httpCalls = [];
            const stripeCart = medusa.createPaymentSession(cart.id, "pp_stripe_stripe", {}, {
                httpSend: (req) => {
                    httpCalls.push(req);
                    return {
                        statusCode: 200,
                        json: { id: "pi_test_123", client_secret: "pi_test_123_secret_abc", status: "requires_payment_method" },
                    };
                },
            });
            assert.equal(httpCalls.length, 1);
            assert.ok(httpCalls[0].url.includes("/v1/payment_intents"));
            const stripeSess = stripeCart.payment_collection.payment_sessions[0];
            assert.equal(stripeSess.data.payment_intent_id, "pi_test_123");
            assert.equal(stripeSess.data.client_secret, "pi_test_123_secret_abc");

            // 2. Incomplete Stripe PaymentIntent should be rejected on completeCart
            assert.throws(() => {
                medusa.completeCart(cart.id, null, {
                    httpSend: () => ({ statusCode: 200, json: { id: "pi_test_123", status: "requires_payment_method" } }),
                });
            }, /not completed/);

            // 3. Adyen session creation
            const adyenCart = medusa.createPaymentSession(cart.id, "pp_adyen_adyen", {}, {
                httpSend: (req) => {
                    assert.ok(req.url.includes("/v71/sessions"));
                    return { statusCode: 200, json: { id: "CS_ADYEN_123", sessionData: "adyen_data_xyz" } };
                },
            });
            assert.equal(adyenCart.payment_collection.payment_sessions[0].data.session_id, "CS_ADYEN_123");

            // 4. Stripe webhook signature verification + idempotent order completion
            const eventPayload = JSON.stringify({
                id: "evt_stripe_1",
                type: "payment_intent.succeeded",
                data: {
                    object: {
                        id: "pi_test_123",
                        receipt_email: "pay@example.com",
                        metadata: { cart_id: cart.id },
                    },
                },
            });
            const invalidWh = medusa.handleStripeWebhook(eventPayload, "t=123,v1=bad");
            assert.equal(invalidWh.status, 400);

            const ts = Math.floor(Date.now() / 1000);
            const sig = nodeCrypto.createHmac("sha256", "whsec_test_mock").update(`${ts}.${eventPayload}`).digest("hex");
            const okWh = medusa.handleStripeWebhook(eventPayload, `t=${ts},v1=${sig}`);
            assert.equal(okWh.status, 200);
            assert.equal(okWh.body.received, true);
            assert.ok(okWh.body.order_id);

            // Duplicate Stripe webhook returns duplicate: true without creating a second order
            const dupWh = medusa.handleStripeWebhook(eventPayload, `t=${ts},v1=${sig}`);
            assert.equal(dupWh.status, 200);
            assert.equal(dupWh.body.duplicate, true);

            // Idempotent completeCart with same paymentIntentId returns the existing order
            const sameOrder = medusa.completeCart(cart.id, null, {
                paymentIntentId: "pi_test_123",
                idempotencyKey: "pi_test_123",
            });
            assert.equal(sameOrder.id, okWh.body.order_id);

            // 5. Adyen webhook handling
            const cart2 = medusa.getOrCreateCart(null, "reg_us");
            medusa.addLineItem(cart2.id, "var_1_1", 1, "reg_us");
            medusa.updateCartAddresses(cart2.id, {
                email: "adyen@example.com",
                shipping_address: { first_name: "Adyen", last_name: "User", address_1: "200 Oak St", city: "NY", postal_code: "10001", country_code: "us" },
            });
            const adyenWh = medusa.handleAdyenWebhook({
                notificationItems: [
                    {
                        NotificationRequestItem: {
                            eventCode: "AUTHORISATION",
                            success: "true",
                            pspReference: "PSP_ADYEN_999",
                            merchantReference: cart2.id,
                            additionalData: { shopperEmail: "adyen@example.com" },
                        },
                    },
                ],
            });
            assert.equal(adyenWh.status, 200);
            assert.equal(adyenWh.body.notificationResponse, "[accepted]");
            assert.equal(adyenWh.body.order_ids.length, 1);
        } finally {
            if (prevStripeSecret === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = prevStripeSecret;
            if (prevStripeWh === undefined) delete process.env.STRIPE_WEBHOOK_SECRET; else process.env.STRIPE_WEBHOOK_SECRET = prevStripeWh;
            if (prevAdyenKey === undefined) delete process.env.ADYEN_API_KEY; else process.env.ADYEN_API_KEY = prevAdyenKey;
            if (prevAdyenMerchant === undefined) delete process.env.ADYEN_MERCHANT_ACCOUNT; else process.env.ADYEN_MERCHANT_ACCOUNT = prevAdyenMerchant;
            if (prevAdyenClient === undefined) delete process.env.ADYEN_CLIENT_KEY; else process.env.ADYEN_CLIENT_KEY = prevAdyenClient;
        }
    });

    it("supports forgot password and reset password flow", () => {
        const email = `reset_${Date.now()}@pocketstore.example`;
        medusa.registerCustomer({ email, password: "oldpassword1", first_name: "Reset" });
        const req = medusa.requestCustomerPasswordReset(email);
        assert.equal(req.ok, true);
        assert.ok(req.reset_token);

        const res = medusa.resetCustomerPassword(req.reset_token, "newpassword2");
        assert.equal(res.ok, true);
        assert.equal(res.email, email);

        assert.throws(() => medusa.loginCustomer({ email, password: "oldpassword1" }), /Invalid email or password/);
        const login = medusa.loginCustomer({ email, password: "newpassword2" });
        assert.equal(login.customer.email, email);
    });
});
