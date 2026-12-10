(function (global) {
    'use strict';

    if (typeof Vue === 'undefined') return;

    const { ref, onBeforeUnmount } = Vue;

    function useAbortableAsync() {
        let activeController = null;

        function abort() {
            if (activeController) {
                activeController.abort();
                activeController = null;
            }
        }

        function createSignal() {
            abort();
            activeController = new AbortController();
            return activeController;
        }

        function release(controller) {
            if (activeController === controller) {
                activeController = null;
            }
        }

        onBeforeUnmount(abort);

        return { abort, createSignal, release };
    }

    function useDebouncedSearch(onTrigger, delayMs = 350) {
        let timer = null;

        function cancel() {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
        }

        function schedule(value) {
            cancel();
            timer = setTimeout(() => {
                timer = null;
                onTrigger(value);
            }, delayMs);
        }

        onBeforeUnmount(cancel);

        return { schedule, cancel };
    }

    function useRouteLoader() {
        const loading = ref(false);
        const fetchError = ref(false);
        const { abort, createSignal, release } = useAbortableAsync();

        async function runLoad({ onBefore, tryHydrate, fetchRemote, onSuccess, onError }) {
            if (typeof onBefore === 'function') onBefore();
            abort();
            fetchError.value = false;

            const hydrated = typeof tryHydrate === 'function' ? tryHydrate() : null;
            if (hydrated) return hydrated;

            loading.value = true;
            const controller = createSignal();
            try {
                const result = await fetchRemote(controller.signal);
                if (controller.signal.aborted) return null;
                if (typeof onSuccess === 'function') onSuccess(result);
                return result;
            } catch (err) {
                if (err && err.name !== 'AbortError') {
                    console.error('Error loading route data:', err);
                    fetchError.value = true;
                    if (typeof onError === 'function') onError(err);
                }
                return null;
            } finally {
                loading.value = false;
                release(controller);
            }
        }

        return { loading, fetchError, abort, runLoad };
    }

    function createStoreState(storeClient, initialPayload = {}) {
        const cart = ref(initialPayload?.cart || { items: [], item_count: 0, promotions: [] });
        const region = ref(initialPayload?.region || { id: 'reg_us', name: 'United States', currency_code: 'usd' });
        const regions = ref(initialPayload?.regions || []);
        const locale = ref(initialPayload?.locale || 'en-US');
        const locales = ref(initialPayload?.locales || []);
        const customer = ref(initialPayload?.customer || null);
        const cartDrawerOpen = ref(false);
        const toast = ref(null);
        let toastTimer = null;

        function showToast(message, type = 'success') {
            toast.value = { message, type };
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                toast.value = null;
            }, 3200);
        }

        function syncFromPayload(payload) {
            if (!payload) return;
            if (payload.cart) cart.value = payload.cart;
            if (payload.region) region.value = payload.region;
            if (payload.regions) regions.value = payload.regions;
            if (payload.locale) locale.value = payload.locale;
            if (payload.locales) locales.value = payload.locales;
            if (payload.customer !== undefined) customer.value = payload.customer;
        }

        async function addToCart(variantId, quantity = 1) {
            const res = await storeClient.cartAction('add', { variant_id: variantId, quantity });
            if (res?.cart) cart.value = res.cart;
            cartDrawerOpen.value = true;
            showToast('Added to cart');
            return res;
        }

        async function updateCartItem(lineItemId, quantity) {
            const res = await storeClient.cartAction('update', { line_item_id: lineItemId, quantity });
            if (res?.cart) cart.value = res.cart;
            return res;
        }

        async function removeCartItem(lineItemId) {
            const res = await storeClient.cartAction('remove', { line_item_id: lineItemId });
            if (res?.cart) cart.value = res.cart;
            return res;
        }

        async function applyPromo(code) {
            const res = await storeClient.cartAction('apply_promo', { code });
            if (res?.cart) cart.value = res.cart;
            showToast(`Promo code ${code.toUpperCase()} applied`);
            return res;
        }

        async function removePromo(code) {
            const res = await storeClient.cartAction('remove_promo', { code });
            if (res?.cart) cart.value = res.cart;
            return res;
        }

        async function switchRegion(regionId) {
            const res = await storeClient.setRegion(regionId);
            syncFromPayload(res);
            showToast(`Switched currency to ${(res?.region?.currency_code || 'USD').toUpperCase()}`);
            return res;
        }

        async function switchLocale(nextLocale) {
            const res = await storeClient.setLocale(nextLocale);
            syncFromPayload(res);
            showToast(`Language set to ${nextLocale}`);
            return res;
        }

        async function transferCart() {
            const res = await storeClient.cartAction('transfer_cart');
            syncFromPayload(res);
            showToast('Cart linked to your account');
            return res;
        }

        return {
            cart,
            region,
            regions,
            locale,
            locales,
            customer,
            cartDrawerOpen,
            toast,
            showToast,
            syncFromPayload,
            addToCart,
            updateCartItem,
            removeCartItem,
            applyPromo,
            removePromo,
            switchRegion,
            switchLocale,
            transferCart,
        };
    }

    global.StoreComposables = {
        useAbortableAsync,
        useRouteLoader,
        useDebouncedSearch,
        createStoreState,
    };
})(typeof window !== 'undefined' ? window : globalThis);
