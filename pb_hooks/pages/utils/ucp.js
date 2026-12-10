const { MAX_LINE_ITEM_QUANTITY } = require("./constants.js");
const { getRegionPolicies } = require("./store-policies.js");
const {
    resolveRegionSync,
    listProducts,
    getProductByHandle,
    isVariantInStock,
    getOrCreateCart,
    addLineItem,
    updateLineItem,
    removeLineItem,
    updateCartAddresses,
    addShippingMethod,
    createPaymentSession,
    completeCart,
} = require("./medusa.js");

const UCP_VERSION = "2026-08-25";
const ZERO_DECIMAL_CURRENCIES = new Set(["jpy", "krw", "vnd", "bif", "clp", "djf", "gnf", "isk", "kmf", "mga", "pyg", "rwf", "ugx", "vuv", "xaf", "xof", "xpf"]);

function toMinorUnits(amount, currencyCode = "usd") {
    const num = Number(amount || 0);
    const code = String(currencyCode || "usd").toLowerCase();
    return ZERO_DECIMAL_CURRENCIES.has(code) ? Math.round(num) : Math.round(num * 100);
}

function toMoney(amount, currencyCode = "usd") {
    return {
        amount: toMinorUnits(amount, currencyCode),
        currency: String(currencyCode || "usd").toUpperCase(),
    };
}

function ucpEnvelope(capabilities = ["dev.ucp.shopping.catalog.search"], status = "ok", extra = {}) {
    const capObj = {};
    (capabilities || []).forEach((name) => {
        capObj[name] = [{ version: UCP_VERSION }];
    });
    return {
        version: UCP_VERSION,
        status,
        capabilities: capObj,
        ...extra,
    };
}

function ucpResult(body, capabilities = [], status = "ok") {
    return {
        ucp: ucpEnvelope(capabilities, status),
        ...body,
    };
}

function ucpError(code, message, details = null) {
    return {
        ucp: ucpEnvelope([], "error"),
        error: {
            code: String(code || "invalid_request"),
            message: String(message || "Request failed"),
            ...(details ? { details } : {}),
        },
        messages: [{ type: "error", code: String(code || "invalid_request"), content: String(message || "Request failed") }],
    };
}

function getIdempotencyCache() {
    if (!globalThis.__POCKET_UCP_IDEMPOTENCY__) {
        globalThis.__POCKET_UCP_IDEMPOTENCY__ = new Map();
    }
    return globalThis.__POCKET_UCP_IDEMPOTENCY__;
}

function withIdempotency(key, fn) {
    const clean = String(key || "").trim();
    if (!clean) return fn();
    const cache = getIdempotencyCache();
    if (cache.has(clean)) {
        return cache.get(clean);
    }
    const result = fn();
    cache.set(clean, result);
    if (cache.size > 500) {
        const firstKey = cache.keys().next().value;
        cache.delete(firstKey);
    }
    return result;
}

function parseLineItems(rawItems) {
    if (!Array.isArray(rawItems)) return [];
    if (rawItems.length > 50) {
        throw new Error("Maximum 50 line items allowed per request");
    }
    return rawItems.map((entry) => {
        const variantId = String(entry?.item?.id || entry?.variant_id || entry?.id || "").trim();
        const quantity = parseInt(entry?.quantity, 10);
        if (!variantId) throw new Error("Line item id is required");
        if (Number.isNaN(quantity) || quantity < 1 || quantity > MAX_LINE_ITEM_QUANTITY) {
            throw new Error(`Quantity must be between 1 and ${MAX_LINE_ITEM_QUANTITY}`);
        }
        return { variant_id: variantId, quantity };
    });
}

function toUcpProduct(product, baseUrl = "") {
    const currency = product.cheapest_price?.currency_code || "usd";
    return {
        id: product.id,
        handle: product.handle,
        title: product.title,
        subtitle: product.subtitle || "",
        description: product.description || "",
        url: baseUrl ? `${baseUrl}/products/${product.handle}` : `/products/${product.handle}`,
        images: (product.images || []).map((img) => ({ url: img.url })),
        variants: (product.variants || []).map((v) => ({
            id: v.id,
            title: v.title,
            sku: v.sku,
            available: isVariantInStock(v),
            price: toMoney(v.calculated_price?.calculated_amount || 0, v.calculated_price?.currency_code || currency),
        })),
    };
}

function toUcpLineItems(cart) {
    const currency = cart?.currency_code || "usd";
    return (cart?.items || []).map((item) => ({
        id: item.id,
        item: {
            id: item.variant_id,
            title: `${item.product_title}${item.variant_title ? ` - ${item.variant_title}` : ""}`,
            price: toMinorUnits(item.unit_price, currency),
            image_url: item.thumbnail || "",
        },
        quantity: item.quantity,
        totals: [
            { type: "subtotal", amount: toMinorUnits(item.total, currency) },
            { type: "total", amount: toMinorUnits(item.total, currency) },
        ],
    }));
}

function toUcpTotals(cart) {
    const currency = cart?.currency_code || "usd";
    return [
        { type: "subtotal", amount: toMinorUnits(cart.subtotal, currency) },
        ...(cart.discount_total > 0 ? [{ type: "discount", amount: toMinorUnits(cart.discount_total, currency) }] : []),
        ...(cart.shipping_total > 0 ? [{ type: "shipping", amount: toMinorUnits(cart.shipping_total, currency) }] : []),
        { type: "tax", amount: toMinorUnits(cart.tax_total, currency) },
        { type: "total", amount: toMinorUnits(cart.total, currency) },
    ];
}

function syncCartLineItems(cart, parsedItems, deps = {}) {
    // Clear existing items and add parsed ones
    const currentItems = [...(cart.items || [])];
    currentItems.forEach((item) => removeLineItem(cart.id, item.id, deps));
    let updated = getOrCreateCart(cart.id, cart.region_id, deps);
    parsedItems.forEach((li) => {
        updated = addLineItem(updated.id, li.variant_id, li.quantity, updated.region_id, deps);
    });
    return updated;
}

function ucpCatalogSearch(input = {}, baseUrl = "", deps = {}) {
    const query = String(input.query || input.q || "").trim();
    const country = input.context?.address_country || input.country_code || "us";
    const limit = Math.min(48, Math.max(1, parseInt(input.pagination?.limit || input.limit || 12, 10) || 12));
    const cursorPage = Math.max(1, parseInt(input.pagination?.cursor || input.page || 1, 10) || 1);
    const res = listProducts({ q: query, country_code: country, limit, page: cursorPage }, deps);
    return ucpResult(
        {
            items: res.products.map((p) => toUcpProduct(p, baseUrl)),
            pagination: {
                total: res.count,
                page: res.page,
                limit: res.limit,
                next_cursor: res.page < res.totalPages ? String(res.page + 1) : null,
            },
        },
        ["dev.ucp.shopping.catalog.search"]
    );
}

function ucpCatalogLookup(input = {}, baseUrl = "", deps = {}) {
    const ids = Array.isArray(input.ids) ? input.ids : input.id ? [input.id] : [];
    const country = input.context?.address_country || input.country_code || "us";
    const res = listProducts({ country_code: country, limit: 48, page: 1 }, deps);
    const items = [];
    const messages = [];

    ids.forEach((rawId) => {
        const id = String(rawId || "").trim();
        if (!id) return;
        const found = res.products.find(
            (p) => p.id === id || p.handle === id || (p.variants || []).some((v) => v.id === id)
        );
        if (found) {
            if (!items.some((i) => i.id === found.id)) {
                items.push(toUcpProduct(found, baseUrl));
            }
        } else {
            messages.push({ type: "info", code: "not_found", content: `Item not found: ${id}` });
        }
    });

    return ucpResult({ items, ...(messages.length ? { messages } : {}) }, ["dev.ucp.shopping.catalog.lookup"]);
}

function ucpGetProduct(handleOrId, countryCode = "us", baseUrl = "", deps = {}) {
    const found = getProductByHandle(handleOrId, { country_code: countryCode }, deps);
    if (!found) return null;
    return ucpResult({ product: toUcpProduct(found.product, baseUrl) }, ["dev.ucp.shopping.catalog.lookup"]);
}

function formatUcpCart(cart, baseUrl = "") {
    return ucpResult(
        {
            id: cart.id,
            currency: String(cart.currency_code || "usd").toUpperCase(),
            line_items: toUcpLineItems(cart),
            totals: toUcpTotals(cart),
            continue_url: baseUrl ? `${baseUrl}/cart/resume/${cart.id}` : `/cart/resume/${cart.id}`,
        },
        ["dev.ucp.shopping.cart"]
    );
}

function ucpCreateCart(input = {}, baseUrl = "", deps = {}) {
    const country = input.context?.address_country || input.country_code || "us";
    const parsed = parseLineItems(input.line_items || []);
    let cart = getOrCreateCart(null, country, deps);
    if (parsed.length > 0) {
        cart = syncCartLineItems(cart, parsed, deps);
    }
    return formatUcpCart(cart, baseUrl);
}

function ucpGetCart(cartId, baseUrl = "", deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    if (cart.metadata?.ucp_canceled) {
        return { error: ucpError("cart_canceled", "Cart has been canceled"), status: 410 };
    }
    return { result: formatUcpCart(cart, baseUrl), status: 200 };
}

function ucpUpdateCart(cartId, input = {}, baseUrl = "", deps = {}) {
    let cart = getOrCreateCart(cartId, null, deps);
    if (cart.metadata?.ucp_canceled) {
        return { error: ucpError("cart_canceled", "Cart has been canceled"), status: 410 };
    }
    if (Array.isArray(input.line_items)) {
        const parsed = parseLineItems(input.line_items);
        cart = syncCartLineItems(cart, parsed, deps);
    }
    return { result: formatUcpCart(cart, baseUrl), status: 200 };
}

function ucpCancelCart(cartId, deps = {}) {
    const cart = getOrCreateCart(cartId, null, deps);
    cart.items = [];
    cart.metadata = { ...(cart.metadata || {}), ucp_canceled: true };
    const { pbSaveCart, getPbApp } = require("./pb_store.js");
    const app = getPbApp(deps);
    if (app) pbSaveCart(app, cart);
    return ucpResult({ id: cart.id, status: "canceled" }, ["dev.ucp.shopping.cart"]);
}

function formatCheckoutSession(cart, baseUrl = "", order = null) {
    const region = resolveRegionSync(cart.region_id);
    const policies = getRegionPolicies(region);
    const messages = [];
    let status = "ready_for_complete";

    if (order) {
        status = "completed";
    } else if (cart.metadata?.ucp_canceled) {
        status = "canceled";
    } else {
        if (!cart.items || cart.items.length === 0) {
            status = "incomplete";
            messages.push({ type: "error", code: "missing", path: "$.line_items", content: "At least one line item is required" });
        }
        if (!cart.shipping_address || !cart.shipping_address.address_1) {
            status = "incomplete";
            messages.push({ type: "error", code: "missing", path: "$.fulfillment", content: "Shipping address is required" });
        }
        if (!cart.payment_collection) {
            if (status === "ready_for_complete") status = "requires_escalation";
            messages.push({ type: "info", code: "payment_required", severity: "requires_buyer_input", content: "Buyer payment authorization required" });
        }
    }

    const links = [];
    if (baseUrl) {
        links.push({ type: "shipping_policy", url: `${baseUrl}/shipping` });
        links.push({ type: "return_policy", url: `${baseUrl}/returns` });
        links.push({ type: "privacy_policy", url: `${baseUrl}/privacy` });
        links.push({ type: "terms_of_service", url: `${baseUrl}/terms` });
    }

    return ucpResult(
        {
            id: cart.id,
            status,
            currency: String(cart.currency_code || "usd").toUpperCase(),
            line_items: toUcpLineItems(cart),
            totals: toUcpTotals(cart),
            buyer: cart.email ? { email: cart.email } : undefined,
            fulfillment: {
                methods: [
                    {
                        type: "shipping",
                        selected_option_id: cart.shipping_methods?.[0]?.id || "so_standard",
                        destinations: cart.shipping_address ? [cart.shipping_address] : [],
                    },
                ],
            },
            policies: policies || undefined,
            links,
            continue_url: baseUrl ? `${baseUrl}/cart/resume/${cart.id}` : `/cart/resume/${cart.id}`,
            ...(messages.length ? { messages } : {}),
            ...(order
                ? {
                      order: {
                          id: order.id,
                          permalink_url: baseUrl ? `${baseUrl}/order/${order.id}/confirmed` : `/order/${order.id}/confirmed`,
                      },
                  }
                : {}),
        },
        ["dev.ucp.shopping.checkout"],
        status
    );
}

function ucpCreateCheckout(input = {}, baseUrl = "", deps = {}) {
    const country = input.context?.address_country || input.fulfillment?.methods?.[0]?.destinations?.[0]?.country || "us";
    let cart = input.cart_id ? getOrCreateCart(input.cart_id, country, deps) : getOrCreateCart(null, country, deps);
    if (Array.isArray(input.line_items) && input.line_items.length > 0) {
        cart = syncCartLineItems(cart, parseLineItems(input.line_items), deps);
    }
    const dest = input.fulfillment?.methods?.[0]?.destinations?.[0] || input.shipping_address;
    if (input.buyer?.email || dest) {
        cart = updateCartAddresses(cart.id, { email: input.buyer?.email, shipping_address: dest }, deps);
    }
    return formatCheckoutSession(cart, baseUrl);
}

function ucpGetCheckout(id, baseUrl = "", deps = {}) {
    const cart = getOrCreateCart(id, null, deps);
    return formatCheckoutSession(cart, baseUrl);
}

function ucpUpdateCheckout(id, input = {}, baseUrl = "", deps = {}) {
    let cart = getOrCreateCart(id, null, deps);
    if (Array.isArray(input.line_items)) {
        cart = syncCartLineItems(cart, parseLineItems(input.line_items), deps);
    }
    const dest = input.fulfillment?.methods?.[0]?.destinations?.[0] || input.shipping_address;
    if (input.buyer?.email || dest) {
        cart = updateCartAddresses(cart.id, { email: input.buyer?.email, shipping_address: dest }, deps);
    }
    const optionId = input.fulfillment?.methods?.[0]?.selected_option_id;
    if (optionId) {
        cart = addShippingMethod(cart.id, optionId, deps);
    }
    if (input.payment_handler || input.payment_instrument) {
        cart = createPaymentSession(cart.id, input.payment_handler || "pp_system_default", input.payment_instrument || {}, deps);
    }
    return formatCheckoutSession(cart, baseUrl);
}

function ucpCompleteCheckout(id, input = {}, baseUrl = "", deps = {}) {
    let cart = getOrCreateCart(id, null, deps);
    if (!cart.payment_collection) {
        cart = createPaymentSession(cart.id, input.payment_handler || "pp_system_default", {}, deps);
    }
    const order = completeCart(cart.id, input.buyer?.email || cart.email || null, deps);
    return formatCheckoutSession(cart, baseUrl, order);
}

function ucpCancelCheckout(id, baseUrl = "", deps = {}) {
    const cart = getOrCreateCart(id, null, deps);
    if (cart.completed_at) {
        return { error: ucpError("already_completed", "Checkout session is already completed"), status: 409 };
    }
    cart.metadata = { ...(cart.metadata || {}), ucp_canceled: true };
    const { pbSaveCart, getPbApp } = require("./pb_store.js");
    const app = getPbApp(deps);
    if (app) pbSaveCart(app, cart);
    return { result: formatCheckoutSession(cart, baseUrl), status: 200 };
}

const MCP_TOOLS = [
    { name: "search_catalog", description: "Search products in the store catalog", inputSchema: { type: "object", properties: { query: { type: "string" }, pagination: { type: "object" }, context: { type: "object" } } } },
    { name: "lookup_catalog", description: "Look up products or variants by IDs or handles", inputSchema: { type: "object", properties: { ids: { type: "array", items: { type: "string" } }, context: { type: "object" } }, required: ["ids"] } },
    { name: "get_product", description: "Get full product details by handle or ID", inputSchema: { type: "object", properties: { handle: { type: "string" }, country_code: { type: "string" } }, required: ["handle"] } },
    { name: "create_cart", description: "Create a shopping cart with line items", inputSchema: { type: "object", properties: { line_items: { type: "array" }, context: { type: "object" } } } },
    { name: "get_cart", description: "Retrieve a shopping cart by ID", inputSchema: { type: "object", properties: { cart_id: { type: "string" } }, required: ["cart_id"] } },
    { name: "update_cart", description: "Replace line items in a shopping cart", inputSchema: { type: "object", properties: { cart_id: { type: "string" }, line_items: { type: "array" } }, required: ["cart_id", "line_items"] } },
    { name: "cancel_cart", description: "Cancel an active shopping cart", inputSchema: { type: "object", properties: { cart_id: { type: "string" } }, required: ["cart_id"] } },
    { name: "create_checkout", description: "Create a UCP checkout session", inputSchema: { type: "object", properties: { cart_id: { type: "string" }, line_items: { type: "array" }, buyer: { type: "object" } } } },
    { name: "get_checkout", description: "Get a UCP checkout session by ID", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
    { name: "update_checkout", description: "Update a UCP checkout session", inputSchema: { type: "object", properties: { id: { type: "string" }, line_items: { type: "array" }, buyer: { type: "object" }, fulfillment: { type: "object" } }, required: ["id"] } },
    { name: "complete_checkout", description: "Complete a UCP checkout session and place order", inputSchema: { type: "object", properties: { id: { type: "string" }, buyer: { type: "object" } }, required: ["id"] } },
    { name: "cancel_checkout", description: "Cancel a UCP checkout session", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
];

function handleMcpRequest(rpc = {}, baseUrl = "", deps = {}) {
    const id = rpc?.id ?? null;
    const method = String(rpc?.method || "").trim();
    const params = rpc?.params || {};

    if (method === "initialize") {
        return {
            jsonrpc: "2.0",
            id,
            result: {
                protocolVersion: "2025-03-26",
                capabilities: { tools: { listChanged: false } },
                serverInfo: { name: "pocket-store-ucp", version: UCP_VERSION },
            },
        };
    }

    if (method === "ping") {
        return { jsonrpc: "2.0", id, result: {} };
    }

    if (method === "tools/list") {
        return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
    }

    if (method === "tools/call") {
        const toolName = String(params?.name || "").trim();
        const args = params?.arguments || {};
        try {
            let payload = null;
            if (toolName === "search_catalog") payload = ucpCatalogSearch(args, baseUrl, deps);
            else if (toolName === "lookup_catalog") payload = ucpCatalogLookup(args, baseUrl, deps);
            else if (toolName === "get_product") payload = ucpGetProduct(args.handle || args.id, args.country_code, baseUrl, deps);
            else if (toolName === "create_cart") payload = ucpCreateCart(args, baseUrl, deps);
            else if (toolName === "get_cart") payload = ucpGetCart(args.cart_id, baseUrl, deps).result;
            else if (toolName === "update_cart") payload = ucpUpdateCart(args.cart_id, args, baseUrl, deps).result;
            else if (toolName === "cancel_cart") payload = ucpCancelCart(args.cart_id, deps);
            else if (toolName === "create_checkout") payload = ucpCreateCheckout(args, baseUrl, deps);
            else if (toolName === "get_checkout") payload = ucpGetCheckout(args.id, baseUrl, deps);
            else if (toolName === "update_checkout") payload = ucpUpdateCheckout(args.id, args, baseUrl, deps);
            else if (toolName === "complete_checkout") payload = ucpCompleteCheckout(args.id, args, baseUrl, deps);
            else if (toolName === "cancel_checkout") payload = ucpCancelCheckout(args.id, baseUrl, deps).result;
            else {
                return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
            }
            return {
                jsonrpc: "2.0",
                id,
                result: { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload },
            };
        } catch (err) {
            return {
                jsonrpc: "2.0",
                id,
                result: { isError: true, content: [{ type: "text", text: err?.message || "Tool execution failed" }] },
            };
        }
    }

    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
}

module.exports = {
    UCP_VERSION,
    MCP_TOOLS,
    toMinorUnits,
    toMoney,
    ucpResult,
    ucpError,
    withIdempotency,
    parseLineItems,
    toUcpProduct,
    toUcpLineItems,
    toUcpTotals,
    ucpCatalogSearch,
    ucpCatalogLookup,
    ucpGetProduct,
    ucpCreateCart,
    ucpGetCart,
    ucpUpdateCart,
    ucpCancelCart,
    ucpCreateCheckout,
    ucpGetCheckout,
    ucpUpdateCheckout,
    ucpCompleteCheckout,
    ucpCancelCheckout,
    handleMcpRequest,
};
