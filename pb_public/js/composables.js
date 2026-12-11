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
                search_products: 'Search products...',
                account: 'Account',
                cart: 'Cart',
                view_cart: 'View Cart',
                empty_cart: 'Your cart is empty.',
                browse_store: 'Browse Store',
                checkout: 'Checkout',
                proceed_to_checkout: 'Proceed to Checkout',
                place_order: 'Place Order',
                add_to_cart: 'Add to Cart',
                quick_add: '+ Add',
                adding: 'Adding...',
                out_of_stock: 'Out of Stock',
                subtotal: 'Subtotal',
                discount: 'Discount',
                shipping: 'Shipping',
                tax: 'Estimated Tax',
                total: 'Total',
                free: 'Free',
                sign_in: 'Sign In',
                register: 'Register',
                shop_all: 'Shop All Products',
                explore_collections: 'Explore Collections',
                featured_products: 'Featured Products',
                on_sale: 'On Sale',
                view_all: 'View all',
                shipping_info: 'Shipping',
                returns: 'Returns',
                faq: 'FAQ',
                contact: 'Contact',
                privacy: 'Privacy',
                terms: 'Terms',
            },
            'fr-FR': {
                store: 'Boutique',
                collections: 'Collections',
                search: 'Rechercher',
                search_products: 'Rechercher des produits...',
                account: 'Compte',
                cart: 'Panier',
                view_cart: 'Voir le panier',
                empty_cart: 'Votre panier est vide.',
                browse_store: 'Parcourir la boutique',
                checkout: 'Paiement',
                proceed_to_checkout: 'Passer à la caisse',
                place_order: 'Commander',
                add_to_cart: 'Ajouter au panier',
                quick_add: '+ Ajouter',
                adding: 'Ajout...',
                out_of_stock: 'Rupture de stock',
                subtotal: 'Sous-total',
                discount: 'Remise',
                shipping: 'Livraison',
                tax: 'Taxes',
                total: 'Total',
                free: 'Gratuit',
                sign_in: 'Connexion',
                register: 'Créer un compte',
                shop_all: 'Tous les produits',
                explore_collections: 'Explorer les collections',
                featured_products: 'Produits en vedette',
                on_sale: 'Promotions',
                view_all: 'Tout voir',
                shipping_info: 'Livraison',
                returns: 'Retours',
                faq: 'FAQ',
                contact: 'Contact',
                privacy: 'Confidentialité',
                terms: 'Conditions',
            },
            'de-DE': {
                store: 'Shop',
                collections: 'Kollektionen',
                search: 'Suche',
                search_products: 'Produkte suchen...',
                account: 'Konto',
                cart: 'Warenkorb',
                view_cart: 'Warenkorb ansehen',
                empty_cart: 'Ihr Warenkorb ist leer.',
                browse_store: 'Shop durchsuchen',
                checkout: 'Kasse',
                proceed_to_checkout: 'Zur Kasse',
                place_order: 'Bestellung aufgeben',
                add_to_cart: 'In den Warenkorb',
                quick_add: '+ Hinzufügen',
                adding: 'Wird hinzugefügt...',
                out_of_stock: 'Ausverkauft',
                subtotal: 'Zwischensumme',
                discount: 'Rabatt',
                shipping: 'Versand',
                tax: 'Steuer',
                total: 'Gesamt',
                free: 'Kostenlos',
                sign_in: 'Anmelden',
                register: 'Registrieren',
                shop_all: 'Alle Produkte',
                explore_collections: 'Kollektionen entdecken',
                featured_products: 'Empfohlene Produkte',
                on_sale: 'Im Angebot',
                view_all: 'Alle ansehen',
                shipping_info: 'Versand',
                returns: 'Rückgabe',
                faq: 'FAQ',
                contact: 'Kontakt',
                privacy: 'Datenschutz',
                terms: 'AGB',
            },
            'da-DK': {
                store: 'Butik',
                collections: 'Kollektioner',
                search: 'Søg',
                search_products: 'Søg produkter...',
                account: 'Konto',
                cart: 'Kurv',
                view_cart: 'Se kurv',
                empty_cart: 'Din kurv er tom.',
                browse_store: 'Se butik',
                checkout: 'Kasse',
                proceed_to_checkout: 'Gå til kassen',
                place_order: 'Afgiv ordre',
                add_to_cart: 'Læg i kurv',
                quick_add: '+ Tilføj',
                adding: 'Tilføjer...',
                out_of_stock: 'Udsolgt',
                subtotal: 'Subtotal',
                discount: 'Rabat',
                shipping: 'Fragt',
                tax: 'Moms',
                total: 'I alt',
                free: 'Gratis',
                sign_in: 'Log ind',
                register: 'Opret konto',
                shop_all: 'Se alle produkter',
                explore_collections: 'Udforsk kollektioner',
                featured_products: 'Udvalgte produkter',
                on_sale: 'På tilbud',
                view_all: 'Se alle',
                shipping_info: 'Fragt',
                returns: 'Returnering',
                faq: 'FAQ',
                contact: 'Kontakt',
                privacy: 'Privatliv',
                terms: 'Vilkår',
            },
            'es-ES': {
                store: 'Tienda',
                collections: 'Colecciones',
                search: 'Buscar',
                search_products: 'Buscar productos...',
                account: 'Cuenta',
                cart: 'Carrito',
                view_cart: 'Ver carrito',
                empty_cart: 'Tu carrito está vacío.',
                browse_store: 'Explorar tienda',
                checkout: 'Finalizar compra',
                proceed_to_checkout: 'Ir a pagar',
                place_order: 'Realizar pedido',
                add_to_cart: 'Añadir al carrito',
                quick_add: '+ Añadir',
                adding: 'Añadiendo...',
                out_of_stock: 'Agotado',
                subtotal: 'Subtotal',
                discount: 'Descuento',
                shipping: 'Envío',
                tax: 'Impuestos',
                total: 'Total',
                free: 'Gratis',
                sign_in: 'Iniciar sesión',
                register: 'Registrarse',
                shop_all: 'Ver todos los productos',
                explore_collections: 'Explorar colecciones',
                featured_products: 'Productos destacados',
                on_sale: 'En oferta',
                view_all: 'Ver todo',
                shipping_info: 'Envío',
                returns: 'Devoluciones',
                faq: 'FAQ',
                contact: 'Contacto',
                privacy: 'Privacidad',
                terms: 'Términos',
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
