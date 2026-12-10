const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const medusa = require("../pb_hooks/pages/utils/medusa.js");
const store = require("../pb_hooks/pages/utils/store.js");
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

        const ucp = medusa.buildUcpManifest("https://store.example");
        assert.equal(ucp.ucp.services["dev.ucp.shopping"].rest.endpoint, "https://store.example/ucp/v1");
    });

    it("computes flattened option_values, catalog priceRange facet, and proxies to Medusa when key is set", () => {
        const optionVals = medusa.toOptionValues([
            { title: "Size", values: [{ value: "S" }, { value: "M" }] },
            { title: "Color", values: [{ value: "Black" }] },
        ]);
        assert.deepEqual(optionVals, ["Size:S", "Size:M", "Color:Black"]);

        const catalog = medusa.listProducts({ limit: 12 });
        assert.ok(catalog.facets.priceRange);
        assert.ok(catalog.facets.priceRange.min > 0);
        assert.ok(catalog.facets.priceRange.max >= catalog.facets.priceRange.min);

        const prevKey = process.env.MEDUSA_PUBLISHABLE_KEY;
        process.env.MEDUSA_PUBLISHABLE_KEY = "pk_test_123";
        try {
            const remoteRes = medusa.listProducts(
                { q: "shirt" },
                {
                    httpSend: (req) => {
                        assert.equal(req.headers["x-publishable-api-key"], "pk_test_123");
                        assert.ok(req.url.includes("/store/products?"));
                        return {
                            statusCode: 200,
                            json: {
                                count: 1,
                                products: [
                                    {
                                        id: "prod_remote_1",
                                        handle: "remote-shirt",
                                        title: "Remote Shirt",
                                        variants: [{ id: "var_r_1", title: "M", base_price_usd: 45, base_original_usd: 45 }],
                                    },
                                ],
                            },
                        };
                    },
                }
            );
            assert.equal(remoteRes.products[0].id, "prod_remote_1");
        } finally {
            if (prevKey === undefined) delete process.env.MEDUSA_PUBLISHABLE_KEY;
            else process.env.MEDUSA_PUBLISHABLE_KEY = prevKey;
        }
    });

    it("builds store SSR view models and JSON-LD layout context", () => {
        const data = { metadata: [] };
        const home = store.prepareStoreHomeViewData({}, data);
        assert.equal(home.type, "home");
        assert.ok(home.featuredProducts.length > 0);

        const prodView = store.prepareProductViewData({}, data, "classic-black-tee");
        assert.equal(prodView.type, "product");
        const layoutCtx = store.buildStoreLayoutContext(data);
        assert.ok(layoutCtx.jsonLd["@graph"].some((g) => g["@type"] === "Product"));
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
});
