(function (global) {
    'use strict';

    function readJsonScript(elementId, fallbackValue) {
        const el = typeof document !== 'undefined' ? document.getElementById(elementId) : null;
        if (!el) return fallbackValue;
        try {
            return JSON.parse(el.textContent || 'null') ?? fallbackValue;
        } catch (err) {
            console.error('Failed to parse JSON script:', elementId, err);
            return fallbackValue;
        }
    }

    function createStoreClient(initialPayload, fetchImpl) {
        const doFetch = fetchImpl || (typeof fetch !== 'undefined' ? fetch.bind(global) : null);
        let unusedInitial = initialPayload || null;

        function consumeInitial(expectedType) {
            if (!unusedInitial) return null;
            if (expectedType && unusedInitial.type !== expectedType) return null;
            const out = unusedInitial;
            unusedInitial = null;
            return out;
        }

        async function requestJson(url, options = {}) {
            if (!doFetch) throw new Error('fetch is not available');
            const res = await doFetch(url, {
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                    ...(options.headers || {}),
                },
                ...options,
                body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                const err = new Error(data.error || `Request failed (${res.status})`);
                err.status = res.status;
                err.data = data;
                throw err;
            }
            return data;
        }

        function buildQuery(params = {}) {
            const qs = new URLSearchParams();
            Object.entries(params).forEach(([k, v]) => {
                if (v !== undefined && v !== null && v !== '' && v !== false) {
                    qs.set(k, String(v));
                }
            });
            const s = qs.toString();
            return s ? `?${s}` : '';
        }

        return {
            consumeInitial,
            fetchProducts: (params = {}) => requestJson(`/api/store/products${buildQuery(params)}`),
            fetchProduct: (handle) => requestJson(`/api/store/products/${encodeURIComponent(handle)}`),
            fetchRegions: () => requestJson('/api/store/regions'),
            setRegion: (countryOrRegionId) =>
                requestJson('/api/store/regions', { method: 'POST', body: { region_id: countryOrRegionId } }),
            fetchLocales: () => requestJson('/api/store/locales'),
            setLocale: (locale) =>
                requestJson('/api/store/locales', { method: 'POST', body: { locale } }),
            fetchPaymentProviders: (regionId) =>
                requestJson(`/api/store/payment-providers${buildQuery({ region_id: regionId })}`),
            fetchCart: () => requestJson('/api/store/cart'),
            cartAction: (action, payload = {}) =>
                requestJson('/api/store/cart', { method: 'POST', body: { action, ...payload } }),
            fetchCheckout: () => requestJson('/api/store/checkout'),
            checkoutAction: (action, payload = {}) =>
                requestJson('/api/store/checkout', { method: 'POST', body: { action, ...payload } }),
            fetchOrder: (id) => requestJson(`/api/store/orders/${encodeURIComponent(id)}`),
            orderAction: (id, action, payload = {}) =>
                requestJson(`/api/store/orders/${encodeURIComponent(id)}`, {
                    method: 'POST',
                    body: { action, ...payload },
                }),
            fetchAccount: () => requestJson('/api/store/account'),
            accountAction: (action, payload = {}) =>
                requestJson('/api/store/account', { method: 'POST', body: { action, ...payload } }),
        };
    }

    global.StoreApi = {
        readJsonScript,
        createStoreClient,
    };
})(typeof window !== 'undefined' ? window : globalThis);
