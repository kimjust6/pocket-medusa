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
        const cartSyncing = ref(false);
        const toast = ref(null);
        let toastTimer = null;
        let lastConfirmedCart = cart.value;
        let mutationSeq = 0;
        let activeMutations = 0;
        let cartQueue = Promise.resolve();

        function showToast(message, type = 'success') {
            toast.value = { message, type };
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                toast.value = null;
            }, 3200);
        }

        function formatOptimisticMoney(amount, currencyCode) {
            const code = String(currencyCode || 'usd').toUpperCase();
            return `${code} ${Number(amount || 0).toFixed(2)}`;
        }

        function recomputeOptimisticCart(nextCart) {
            const currency = nextCart.currency_code || 'usd';
            let subtotal = 0;
            let itemCount = 0;
            const items = (nextCart.items || []).map((item) => {
                const qty = Math.max(0, Number(item.quantity || 0));
                const unitPrice = Number(item.unit_price || 0);
                const lineTotal = Math.round(unitPrice * qty * 100) / 100;
                subtotal += lineTotal;
                itemCount += qty;
                return {
                    ...item,
                    quantity: qty,
                    total: lineTotal,
                    formatted_total: formatOptimisticMoney(lineTotal, currency),
                };
            });
            subtotal = Math.round(subtotal * 100) / 100;
            const discountTotal = Math.min(subtotal, Number(nextCart.discount_total || 0));
            const threshold = Number(nextCart.free_shipping_threshold || 100);
            const freeRemaining = Math.max(0, Math.round((threshold - (subtotal - discountTotal)) * 100) / 100);
            const taxable = Math.max(0, subtotal - discountTotal);
            const shippingTotal = Number(nextCart.shipping_total || 0);
            const taxTotal = Number(nextCart.tax_total || 0);
            const total = Math.round((taxable + shippingTotal + taxTotal) * 100) / 100;
            return {
                ...nextCart,
                items,
                item_count: itemCount,
                subtotal,
                discount_total: discountTotal,
                free_shipping_remaining: freeRemaining,
                total,
                formatted_subtotal: formatOptimisticMoney(subtotal, currency),
                formatted_total: formatOptimisticMoney(total, currency),
            };
        }

        function enqueueCartMutation(optimisticMutator, requestFn) {
            const mySeq = ++mutationSeq;
            activeMutations += 1;
            cartSyncing.value = true;

            if (typeof optimisticMutator === 'function') {
                const draft = {
                    ...cart.value,
                    items: (cart.value?.items || []).map((i) => ({ ...i })),
                };
                const mutated = optimisticMutator(draft);
                if (mutated) {
                    cart.value = recomputeOptimisticCart(mutated);
                }
            }

            const run = cartQueue.then(async () => {
                try {
                    const res = await requestFn();
                    if (res?.cart) {
                        lastConfirmedCart = res.cart;
                        if (mySeq === mutationSeq) {
                            cart.value = res.cart;
                        }
                    }
                    return res;
                } catch (err) {
                    const fallback = err?.data?.cart || lastConfirmedCart;
                    if (fallback) {
                        lastConfirmedCart = fallback;
                        if (mySeq === mutationSeq) {
                            cart.value = fallback;
                        }
                    }
                    showToast(err?.message || 'Unable to update cart', 'error');
                    throw err;
                } finally {
                    activeMutations = Math.max(0, activeMutations - 1);
                    cartSyncing.value = activeMutations > 0;
                }
            });

            cartQueue = run.catch(() => {});
            return run;
        }

        function syncFromPayload(payload) {
            if (!payload) return;
            if (payload.cart) {
                lastConfirmedCart = payload.cart;
                if (activeMutations === 0) {
                    cart.value = payload.cart;
                }
            }
            if (payload.region) region.value = payload.region;
            if (payload.regions) regions.value = payload.regions;
            if (payload.locale) locale.value = payload.locale;
            if (payload.locales) locales.value = payload.locales;
            if (payload.customer !== undefined) customer.value = payload.customer;
        }

        async function addToCart(variantId, quantity = 1) {
            const res = await enqueueCartMutation(null, () =>
                storeClient.cartAction('add', { variant_id: variantId, quantity })
            );
            cartDrawerOpen.value = true;
            showToast('Added to cart');
            return res;
        }

        async function updateCartItem(lineItemId, quantity) {
            const qty = parseInt(quantity, 10);
            return enqueueCartMutation(
                (draft) => {
                    if (Number.isNaN(qty) || qty <= 0) {
                        draft.items = draft.items.filter((i) => i.id !== lineItemId);
                    } else {
                        const target = draft.items.find((i) => i.id === lineItemId);
                        if (target) target.quantity = qty;
                    }
                    return draft;
                },
                () => storeClient.cartAction('update', { line_item_id: lineItemId, quantity: qty })
            );
        }

        async function removeCartItem(lineItemId) {
            return enqueueCartMutation(
                (draft) => {
                    draft.items = draft.items.filter((i) => i.id !== lineItemId);
                    return draft;
                },
                () => storeClient.cartAction('remove', { line_item_id: lineItemId })
            );
        }

        async function applyPromo(code) {
            const res = await enqueueCartMutation(null, () =>
                storeClient.cartAction('apply_promo', { code })
            );
            showToast(`Promo code ${code.toUpperCase()} applied`);
            return res;
        }

        async function removePromo(code) {
            return enqueueCartMutation(
                (draft) => {
                    const clean = String(code || '').trim().toUpperCase();
                    draft.promotions = (draft.promotions || []).filter((p) => p.code !== clean);
                    return draft;
                },
                () => storeClient.cartAction('remove_promo', { code })
            );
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

        const STORE_I18N = {
            'en-US': {
                store: 'Store',
                collections: 'Collections',
                search: 'Search',
                account: 'Account',
                cart: 'Cart',
                checkout: 'Checkout',
                add_to_cart: 'Add to Cart',
                out_of_stock: 'Out of Stock',
                subtotal: 'Subtotal',
                shipping: 'Shipping',
                tax: 'Tax',
                total: 'Total',
                sign_in: 'Sign In',
                register: 'Register',
            },
            'fr-FR': {
                store: 'Boutique',
                collections: 'Collections',
                search: 'Rechercher',
                account: 'Compte',
                cart: 'Panier',
                checkout: 'Paiement',
                add_to_cart: 'Ajouter au panier',
                out_of_stock: 'Rupture de stock',
                subtotal: 'Sous-total',
                shipping: 'Livraison',
                tax: 'Taxes',
                total: 'Total',
                sign_in: 'Connexion',
                register: 'Créer un compte',
            },
            'de-DE': {
                store: 'Shop',
                collections: 'Kollektionen',
                search: 'Suche',
                account: 'Konto',
                cart: 'Warenkorb',
                checkout: 'Kasse',
                add_to_cart: 'In den Warenkorb',
                out_of_stock: 'Ausverkauft',
                subtotal: 'Zwischensumme',
                shipping: 'Versand',
                tax: 'Steuer',
                total: 'Gesamt',
                sign_in: 'Anmelden',
                register: 'Registrieren',
            },
            'da-DK': {
                store: 'Butik',
                collections: 'Kollektioner',
                search: 'Søg',
                account: 'Konto',
                cart: 'Kurv',
                checkout: 'Kasse',
                add_to_cart: 'Læg i kurv',
                out_of_stock: 'Udsolgt',
                subtotal: 'Subtotal',
                shipping: 'Fragt',
                tax: 'Moms',
                total: 'I alt',
                sign_in: 'Log ind',
                register: 'Opret konto',
            },
            'es-ES': {
                store: 'Tienda',
                collections: 'Colecciones',
                search: 'Buscar',
                account: 'Cuenta',
                cart: 'Carrito',
                checkout: 'Finalizar compra',
                add_to_cart: 'Añadir al carrito',
                out_of_stock: 'Agotado',
                subtotal: 'Subtotal',
                shipping: 'Envío',
                tax: 'Impuestos',
                total: 'Total',
                sign_in: 'Iniciar sesión',
                register: 'Registrarse',
            },
        };

        function t(key, fallback) {
            const dict = STORE_I18N[locale.value] || STORE_I18N['en-US'];
            return dict[key] || STORE_I18N['en-US'][key] || fallback || key;
        }

        return {
            cart,
            region,
            regions,
            locale,
            locales,
            t,
            customer,
            cartDrawerOpen,
            cartSyncing,
            hasPendingCartMutations: () => activeMutations > 0,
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
