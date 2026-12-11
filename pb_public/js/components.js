(function (global) {
    'use strict';

    if (typeof Vue === 'undefined') return;

    const { computed, inject, ref } = Vue;
    const ICON_DEFS = globalThis.__ICON_DEFS__ || {};

    const AppIcon = {
        name: 'AppIcon',
        props: {
            name: { type: String, required: true },
            iconClass: { type: String, default: '' },
            svgId: { type: String, default: '' },
        },
        setup(props) {
            const def = computed(() => ICON_DEFS[String(props.name || '').toLowerCase()] || null);
            const resolvedClass = computed(() => props.iconClass || (def.value && def.value.defaultClass) || 'w-4 h-4');
            return { def, resolvedClass };
        },
        template: `
            <svg
                v-if="def"
                :id="svgId || undefined"
                xmlns="http://www.w3.org/2000/svg"
                :width="def.width || undefined"
                :height="def.height || undefined"
                :viewBox="def.viewBox"
                :fill="def.fill || 'none'"
                :stroke="def.stroke || undefined"
                :stroke-width="def.strokeWidth || undefined"
                :stroke-linecap="def.strokeLinecap || undefined"
                :stroke-linejoin="def.strokeLinejoin || undefined"
                :class="resolvedClass"
                aria-hidden="true"
            >
                <component
                    v-for="(node, idx) in def.nodes"
                    :key="idx"
                    :is="node[0]"
                    v-bind="node[1]"
                />
            </svg>
        `,
    };

    const RegionSelector = {
        name: 'RegionSelector',
        components: { AppIcon },
        setup() {
            const store = inject('storeState');
            const changing = ref(false);
            async function onSelect(e) {
                const regionId = e.target.value;
                changing.value = true;
                try {
                    await store.switchRegion(regionId);
                } finally {
                    changing.value = false;
                }
            }
            return { store, changing, onSelect };
        },
        template: `
            <div class="inline-flex items-center gap-1.5">
                <AppIcon name="globe" icon-class="w-4 h-4 opacity-70" />
                <select
                    class="select select-xs select-bordered bg-base-100/70 text-xs"
                    :value="store.region.value && store.region.value.id"
                    :disabled="changing"
                    aria-label="Select region and currency"
                    @change="onSelect"
                >
                    <option v-for="r in store.regions.value" :key="r.id" :value="r.id">
                        {{ r.name }} ({{ String(r.currency_code || '').toUpperCase() }})
                    </option>
                </select>
            </div>
        `,
    };

    const LocaleSelector = {
        name: 'LocaleSelector',
        setup() {
            const store = inject('storeState');
            const changing = ref(false);
            async function onSelect(e) {
                const nextLocale = e.target.value;
                changing.value = true;
                try {
                    await store.switchLocale(nextLocale);
                } finally {
                    changing.value = false;
                }
            }
            return { store, changing, onSelect };
        },
        template: `
            <div v-if="store.locales.value && store.locales.value.length" class="inline-flex items-center gap-1">
                <select
                    class="select select-xs select-bordered bg-base-100/70 text-xs"
                    :value="store.locale.value"
                    :disabled="changing"
                    aria-label="Select language"
                    @change="onSelect"
                >
                    <option v-for="l in store.locales.value" :key="l.code" :value="l.code">
                        {{ l.name }}
                    </option>
                </select>
            </div>
        `,
    };

    const CartMismatchBanner = {
        name: 'CartMismatchBanner',
        setup() {
            const store = inject('storeState');
            const pending = ref(false);
            const show = computed(() =>
                Boolean(
                    store.customer.value &&
                    store.cart.value?.items?.length > 0 &&
                    !store.cart.value?.customer_id
                )
            );
            async function runTransfer() {
                pending.value = true;
                try {
                    await store.transferCart();
                } finally {
                    pending.value = false;
                }
            }
            return { show, pending, runTransfer };
        },
        template: `
            <div v-if="show" class="bg-warning/15 border-b border-warning/30 text-warning-content px-4 py-2 text-xs flex items-center justify-center gap-3">
                <span>Your active cart is not yet linked to your signed-in account.</span>
                <button type="button" class="btn btn-xs btn-warning" :disabled="pending" @click="runTransfer">
                    {{ pending ? 'Linking...' : 'Run transfer again' }}
                </button>
            </div>
        `,
    };

    const FreeShippingNudge = {
        name: 'FreeShippingNudge',
        components: { AppIcon },
        props: {
            cart: { type: Object, required: true },
        },
        setup(props) {
            const progress = computed(() => {
                const threshold = Number(props.cart?.free_shipping_threshold || 100);
                const sub = Math.max(0, Number(props.cart?.subtotal || 0) - Number(props.cart?.discount_total || 0));
                return Math.min(100, Math.round((sub / threshold) * 100));
            });
            const unlocked = computed(() => Number(props.cart?.free_shipping_remaining || 0) <= 0 && (props.cart?.item_count || 0) > 0);
            return { progress, unlocked };
        },
        template: `
            <div class="p-3 rounded-xl bg-base-200/60 border border-base-content/10 text-xs">
                <div class="flex items-center justify-between mb-1.5">
                    <span class="inline-flex items-center gap-1.5 font-medium">
                        <AppIcon name="truck" icon-class="w-4 h-4 text-accent" />
                        <span v-if="unlocked" class="text-success font-semibold">You unlocked Free Standard Shipping!</span>
                        <span v-else>Add {{ cart.free_shipping_remaining }} {{ String(cart.currency_code || 'usd').toUpperCase() }} more for Free Shipping</span>
                    </span>
                    <span class="opacity-70">{{ progress }}%</span>
                </div>
                <progress class="progress progress-accent w-full h-1.5" :value="progress" max="100"></progress>
            </div>
        `,
    };

    const FreeShippingPopup = {
        name: 'FreeShippingPopup',
        components: { FreeShippingNudge },
        setup() {
            const store = inject('storeState');
            const dismissed = ref(false);
            const show = computed(() => !dismissed.value && (store.cart.value?.item_count || 0) > 0);
            return { store, dismissed, show };
        },
        template: `
            <div v-if="show" class="fixed bottom-4 right-4 z-30 max-w-xs w-full shadow-xl rounded-xl bg-base-100 border border-base-content/15 p-3">
                <div class="flex justify-between items-center mb-1.5">
                    <span class="text-xs font-semibold uppercase tracking-wider opacity-70">Shipping Progress</span>
                    <button type="button" class="btn btn-ghost btn-xs btn-circle" aria-label="Dismiss" @click="dismissed = true">&times;</button>
                </div>
                <FreeShippingNudge :cart="store.cart.value" />
            </div>
        `,
    };

    const ProductCard = {
        name: 'ProductCard',
        components: { AppIcon },
        props: {
            product: { type: Object, required: true },
        },
        setup(props) {
            const store = inject('storeState');
            const adding = ref(false);
            async function quickAdd(e) {
                e.preventDefault();
                e.stopPropagation();
                const firstVariant = props.product?.variants?.[0];
                if (!firstVariant) return;
                adding.value = true;
                try {
                    await store.addToCart(firstVariant.id, 1);
                } catch (_) {
                } finally {
                    adding.value = false;
                }
            }
            return { store, adding, quickAdd };
        },
        template: `
            <div class="card glass-card border border-base-content/10 hover:border-accent/40 transition-all group overflow-hidden flex flex-col">
                <router-link :to="'/products/' + product.handle" class="no-underline flex-1 flex flex-col">
                    <figure class="relative aspect-square bg-base-200/50 overflow-hidden">
                        <img
                            :src="product.thumbnail"
                            :alt="product.title"
                            class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                        />
                        <span
                            v-if="product.is_on_sale && product.percentage_diff > 0"
                            class="badge badge-secondary badge-sm absolute top-3 left-3 font-semibold"
                        >
                            -{{ product.percentage_diff }}%
                        </span>
                    </figure>
                    <div class="card-body p-4 flex-1 flex flex-col justify-between">
                        <div>
                            <div class="text-xs uppercase tracking-wider opacity-60 mb-1" v-if="product.collection">
                                {{ product.collection.title }}
                            </div>
                            <h3 class="font-semibold text-base text-base-content line-clamp-1">{{ product.title }}</h3>
                            <p class="text-xs opacity-70 line-clamp-1 mt-0.5">{{ product.subtitle }}</p>
                        </div>
                        <div class="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-base-content/10">
                            <div class="flex items-baseline gap-2">
                                <span class="font-bold text-accent">{{ product.formatted_price }}</span>
                                <span v-if="product.formatted_original_price" class="text-xs line-through opacity-50">
                                    {{ product.formatted_original_price }}
                                </span>
                            </div>
                            <button
                                type="button"
                                class="btn btn-xs btn-outline btn-accent"
                                :disabled="adding"
                                @click="quickAdd"
                            >
                                <span v-if="adding" class="loading loading-spinner loading-xs"></span>
                                <span v-else>{{ store.t('quick_add', '+ Add') }}</span>
                            </button>
                        </div>
                    </div>
                </router-link>
            </div>
        `,
    };

    const PromoCodeForm = {
        name: 'PromoCodeForm',
        components: { AppIcon },
        props: {
            cart: { type: Object, required: true },
        },
        setup() {
            const store = inject('storeState');
            const code = ref('');
            const error = ref('');
            const loading = ref(false);

            async function submitPromo() {
                if (!code.value.trim()) return;
                error.value = '';
                loading.value = true;
                try {
                    await store.applyPromo(code.value.trim());
                    code.value = '';
                } catch (err) {
                    error.value = err?.message || 'Invalid code';
                } finally {
                    loading.value = false;
                }
            }

            async function removeCode(c) {
                await store.removePromo(c);
            }

            return { code, error, loading, submitPromo, removeCode };
        },
        template: `
            <div class="space-y-2">
                <form @submit.prevent="submitPromo" class="join w-full">
                    <input
                        v-model="code"
                        type="text"
                        placeholder="Promo code (e.g. WELCOME10)"
                        class="input input-bordered input-sm join-item flex-1 bg-base-100/70"
                    />
                    <button type="submit" class="btn btn-sm btn-primary join-item" :disabled="loading">
                        <span v-if="loading" class="loading loading-spinner loading-xs"></span>
                        <span v-else>Apply</span>
                    </button>
                </form>
                <p v-if="error" class="text-xs text-error">{{ error }}</p>
                <div v-if="cart.promotions && cart.promotions.length" class="flex flex-wrap gap-1.5 pt-1">
                    <span
                        v-for="promo in cart.promotions"
                        :key="promo.code"
                        class="badge badge-accent badge-outline gap-1.5 text-xs py-2.5"
                    >
                        <AppIcon name="tag" icon-class="w-3 h-3" />
                        {{ promo.code }} ({{ promo.label }})
                        <button type="button" class="hover:text-error ml-1" @click="removeCode(promo.code)" aria-label="Remove promo">&times;</button>
                    </span>
                </div>
            </div>
        `,
    };

    const CartTotals = {
        name: 'CartTotals',
        props: {
            cart: { type: Object, required: true },
        },
        setup() {
            const store = inject('storeState');
            return { store };
        },
        template: `
            <div class="space-y-2 text-sm">
                <div class="flex justify-between opacity-80">
                    <span>{{ store.t('subtotal', 'Subtotal') }}</span>
                    <span>{{ cart.formatted_subtotal || '$0.00' }}</span>
                </div>
                <div v-if="cart.discount_total > 0" class="flex justify-between text-success">
                    <span>{{ store.t('discount', 'Discount') }}</span>
                    <span>-{{ cart.formatted_discount_total }}</span>
                </div>
                <div class="flex justify-between opacity-80">
                    <span>{{ store.t('shipping', 'Shipping') }}</span>
                    <span>{{ cart.shipping_total > 0 ? cart.formatted_shipping_total : (cart.shipping_methods && cart.shipping_methods.length ? store.t('free', 'Free') : 'Calculated at checkout') }}</span>
                </div>
                <div class="flex justify-between opacity-80">
                    <span>{{ store.t('tax', 'Estimated Tax') }} (8%)</span>
                    <span>{{ cart.formatted_tax_total || '$0.00' }}</span>
                </div>
                <div class="divider my-1"></div>
                <div class="flex justify-between text-base font-bold text-base-content">
                    <span>{{ store.t('total', 'Total') }}</span>
                    <span class="text-accent">{{ cart.formatted_total || '$0.00' }}</span>
                </div>
            </div>
        `,
    };

    const CartDrawer = {
        name: 'CartDrawer',
        components: { AppIcon, FreeShippingNudge, CartTotals },
        setup() {
            const store = inject('storeState');
            function close() {
                store.cartDrawerOpen.value = false;
            }
            async function handleUpdateItem(lineItemId, qty) {
                try {
                    await store.updateCartItem(lineItemId, qty);
                } catch (_) {}
            }
            return { store, close, handleUpdateItem };
        },
        template: `
            <div v-if="store.cartDrawerOpen.value" class="fixed inset-0 z-50 flex justify-end">
                <div class="fixed inset-0 bg-black/50 backdrop-blur-xs" @click="close"></div>
                <aside class="relative w-full max-w-md bg-base-100 h-full shadow-2xl flex flex-col z-10 border-l border-base-content/10">
                    <div class="flex items-center justify-between p-4 border-b border-base-content/10">
                        <h2 class="text-lg font-bold inline-flex items-center gap-2">
                            <AppIcon name="bag" icon-class="w-5 h-5 text-accent" />
                            {{ store.t('cart', 'Cart') }} ({{ store.cart.value.item_count || 0 }})
                        </h2>
                        <button type="button" class="btn btn-sm btn-ghost btn-circle" @click="close" aria-label="Close cart">
                            <AppIcon name="close" icon-class="w-4 h-4" />
                        </button>
                    </div>

                    <div class="flex-1 overflow-y-auto p-4 space-y-4">
                        <FreeShippingNudge v-if="store.cart.value.items && store.cart.value.items.length" :cart="store.cart.value" />

                        <div v-if="!store.cart.value.items || !store.cart.value.items.length" class="text-center py-12 opacity-70">
                            <AppIcon name="cart" icon-class="w-12 h-12 mx-auto mb-3 opacity-40" />
                            <p class="mb-4">{{ store.t('empty_cart', 'Your cart is empty.') }}</p>
                            <router-link to="/store" class="btn btn-primary btn-sm no-underline" @click="close">{{ store.t('browse_store', 'Browse Store') }}</router-link>
                        </div>

                        <div v-for="item in store.cart.value.items" :key="item.id" class="flex gap-3 p-3 rounded-xl bg-base-200/40 border border-base-content/10">
                            <img :src="item.thumbnail" :alt="item.product_title" class="w-16 h-16 rounded-lg object-cover bg-base-200 shrink-0" />
                            <div class="flex-1 min-w-0">
                                <router-link :to="'/products/' + item.product_handle" class="font-semibold text-sm hover:text-accent no-underline block truncate" @click="close">
                                    {{ item.product_title }}
                                </router-link>
                                <p class="text-xs opacity-60">{{ item.variant_title }}</p>
                                <div class="flex items-center justify-between mt-2">
                                    <div class="join border border-base-content/20 rounded-lg">
                                        <button type="button" class="btn btn-xs btn-ghost join-item" @click="handleUpdateItem(item.id, item.quantity - 1)">-</button>
                                        <span class="px-2 text-xs flex items-center">{{ item.quantity }}</span>
                                        <button type="button" class="btn btn-xs btn-ghost join-item" @click="handleUpdateItem(item.id, item.quantity + 1)">+</button>
                                    </div>
                                    <span class="font-semibold text-sm">{{ item.formatted_total }}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div v-if="store.cart.value.items && store.cart.value.items.length" class="p-4 border-t border-base-content/10 space-y-4 bg-base-200/30">
                        <CartTotals :cart="store.cart.value" />
                        <div class="grid grid-cols-2 gap-2">
                            <router-link to="/cart" class="btn btn-outline btn-sm no-underline" @click="close">{{ store.t('view_cart', 'View Cart') }}</router-link>
                            <router-link to="/checkout" class="btn btn-primary btn-sm no-underline" @click="close">{{ store.t('checkout', 'Checkout') }}</router-link>
                        </div>
                    </div>
                </aside>
            </div>
        `,
    };

    const SiteNavbar = {
        name: 'SiteNavbar',
        components: { AppIcon, RegionSelector, LocaleSelector },
        setup() {
            const store = inject('storeState');
            const storeClient = inject('storeClient', null);
            const appConfig = inject('appConfig', {});
            const isDark = ref(typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') !== 'nord');
            const searchOpen = ref(false);
            const searchQuery = ref('');
            const searchHits = ref([]);
            const searching = ref(false);
            let searchTimer = null;

            function onSearchInput() {
                if (searchTimer) clearTimeout(searchTimer);
                const q = searchQuery.value.trim();
                if (!q) {
                    searchHits.value = [];
                    return;
                }
                searchTimer = setTimeout(async () => {
                    if (!storeClient) return;
                    searching.value = true;
                    try {
                        const res = await storeClient.fetchProducts({ q, limit: 6 });
                        searchHits.value = res.products || [];
                    } catch (_) {
                        searchHits.value = [];
                    } finally {
                        searching.value = false;
                    }
                }, 250);
            }

            function onToggleTheme() {
                if (typeof window !== 'undefined' && typeof window.toggleTheme === 'function') {
                    const next = window.toggleTheme();
                    isDark.value = next === 'dark';
                }
            }

            return { store, appConfig, isDark, onToggleTheme, searchOpen, searchQuery, searchHits, searching, onSearchInput };
        },
        template: `
            <nav class="navbar glass-surface w-full fixed top-0 left-0 right-0 z-40 navbar-persistent" aria-label="Main Navigation">
                <div class="flex-none lg:hidden">
                    <label for="my-drawer-3" aria-label="Open sidebar menu" class="btn btn-square btn-ghost">
                        <AppIcon name="menu" />
                    </label>
                </div>

                <div class="menu menu-horizontal mx-2 flex-1 px-2">
                    <router-link to="/" class="font-bold text-base hover:text-secondary transition-colors duration-200 no-underline text-accent inline-flex items-center gap-2">
                        <AppIcon name="bag" icon-class="w-5 h-5" />
                        <span>{{ appConfig.siteName || 'Pocket Store' }}</span>
                    </router-link>
                </div>

                <div class="hidden flex-none lg:flex items-center gap-6 px-2 text-sm">
                    <router-link
                        v-for="item in (appConfig.navigation || []).filter(i => i.url !== '/search' && i.url !== '/account')"
                        :key="item.url"
                        :to="item.url"
                        class="font-medium hover:text-secondary transition-colors duration-200 no-underline text-base-content"
                        active-class="text-accent"
                    >
                        {{ store.t(item.title.toLowerCase(), item.title) }}
                    </router-link>
                </div>

                <div class="flex-none flex items-center gap-2 ml-2">
                    <button
                        type="button"
                        class="btn btn-ghost btn-sm gap-1"
                        aria-label="Open Search"
                        @click="searchOpen = !searchOpen"
                    >
                        <AppIcon name="search" icon-class="w-4 h-4" />
                        <span class="hidden xl:inline">{{ store.t('search', 'Search') }}</span>
                    </button>

                    <div class="hidden md:flex items-center gap-1.5">
                        <RegionSelector />
                        <LocaleSelector />
                    </div>

                    <router-link to="/account" class="btn btn-ghost btn-sm hidden sm:inline-flex no-underline">
                        {{ store.t('account', 'Account') }}
                    </router-link>

                    <button
                        type="button"
                        class="btn btn-ghost btn-sm gap-1.5 relative"
                        aria-label="Open Cart"
                        @click="store.cartDrawerOpen.value = true"
                    >
                        <AppIcon name="cart" icon-class="w-5 h-5" />
                        <span class="hidden sm:inline">{{ store.t('cart', 'Cart') }}</span>
                        <span
                            v-if="store.cart.value && store.cart.value.item_count > 0"
                            class="badge badge-accent badge-xs font-bold"
                        >
                            {{ store.cart.value.item_count }}
                        </span>
                    </button>

                    <button
                        type="button"
                        class="flex items-center justify-center group cursor-pointer bg-transparent p-2 rounded-xl border border-transparent hover:border-accent/50 transition-all duration-200"
                        aria-label="Toggle theme"
                        @click="onToggleTheme"
                    >
                        <AppIcon v-if="isDark" name="sun" icon-class="h-5 w-5 fill-transparent stroke-accent group-hover:fill-accent transition-all duration-200" />
                        <AppIcon v-else name="moon" icon-class="h-5 w-5 fill-transparent stroke-accent group-hover:fill-accent transition-all duration-200" />
                    </button>
                </div>

                <div v-if="searchOpen" class="fixed inset-x-0 top-16 z-50 bg-base-100 border-b border-base-content/10 shadow-xl p-4">
                    <div class="max-w-3xl mx-auto space-y-3">
                        <div class="flex gap-2">
                            <input
                                v-model="searchQuery"
                                type="search"
                                placeholder="Search products..."
                                class="input input-bordered input-sm flex-1"
                                @input="onSearchInput"
                            />
                            <router-link :to="'/search?q=' + encodeURIComponent(searchQuery)" class="btn btn-sm btn-primary no-underline" @click="searchOpen = false">
                                View All
                            </router-link>
                            <button type="button" class="btn btn-sm btn-ghost" @click="searchOpen = false">&times;</button>
                        </div>
                        <div v-if="searching" class="text-xs opacity-60">Searching...</div>
                        <div v-else-if="searchHits.length" class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <router-link
                                v-for="hit in searchHits"
                                :key="hit.id"
                                :to="'/products/' + hit.handle"
                                class="flex items-center gap-3 p-2 rounded-lg hover:bg-base-200 no-underline text-base-content"
                                @click="searchOpen = false"
                            >
                                <img :src="hit.thumbnail" :alt="hit.title" class="w-10 h-10 rounded object-cover" />
                                <div class="min-w-0 flex-1">
                                    <div class="font-medium text-sm truncate">{{ hit.title }}</div>
                                    <div class="text-xs text-accent">{{ hit.formatted_price }}</div>
                                </div>
                            </router-link>
                        </div>
                    </div>
                </div>
            </nav>
        `,
    };

    const SiteSidebar = {
        name: 'SiteSidebar',
        components: { RegionSelector },
        setup() {
            const appConfig = inject('appConfig', {});
            const store = inject('storeState');
            function closeDrawer() {
                const d = document.getElementById('my-drawer-3');
                if (d) d.checked = false;
            }
            return { appConfig, store, closeDrawer };
        },
        template: `
            <div class="drawer-side z-50">
                <label for="my-drawer-3" aria-label="Close sidebar navigation" class="drawer-overlay"></label>
                <nav aria-label="Mobile Navigation" class="min-h-full w-80 bg-base-200/90 backdrop-blur-md p-4 flex flex-col justify-between">
                    <ul class="menu gap-1">
                        <li><router-link to="/" @click="closeDrawer">Home</router-link></li>
                        <li v-for="item in (appConfig.navigation || [])" :key="item.url">
                            <router-link :to="item.url" @click="closeDrawer">{{ store.t(item.title.toLowerCase(), item.title) }}</router-link>
                        </li>
                        <li><router-link to="/cart" @click="closeDrawer">{{ store.t('cart', 'Cart') }}</router-link></li>
                        <li><router-link to="/shipping" @click="closeDrawer">{{ store.t('shipping_info', 'Shipping') }}</router-link></li>
                        <li><router-link to="/returns" @click="closeDrawer">{{ store.t('returns', 'Returns') }}</router-link></li>
                        <li><router-link to="/faq" @click="closeDrawer">{{ store.t('faq', 'FAQ') }}</router-link></li>
                    </ul>
                    <div class="p-2 border-t border-base-content/10">
                        <RegionSelector />
                    </div>
                </nav>
            </div>
        `,
    };

    const SiteFooter = {
        name: 'SiteFooter',
        components: { RegionSelector, LocaleSelector },
        setup() {
            const appConfig = inject('appConfig', {});
            const store = inject('storeState');
            return { appConfig, store };
        },
        template: `
            <footer class="glass-surface border-t border-base-content/10 mt-12">
                <div class="py-10 border-base-300 text-center text-sm text-base-content flex flex-col items-center justify-center px-6 md:px-14 gap-4">
                    <nav aria-label="Store & Policy Links">
                        <ul class="text-base-content text-sm flex gap-6 flex-row flex-wrap justify-center items-center">
                            <li><router-link to="/store" class="font-medium hover:text-secondary transition-colors no-underline">{{ store.t('store', 'Store') }}</router-link></li>
                            <li v-for="col in (appConfig.collections || [])" :key="col.id">
                                <router-link :to="'/collections/' + col.handle" class="font-medium hover:text-secondary transition-colors no-underline">{{ col.title }}</router-link>
                            </li>
                            <li v-for="cat in (appConfig.categories || []).filter(c => !c.parent_category_id)" :key="cat.id">
                                <router-link :to="'/categories/' + cat.handle" class="font-medium hover:text-secondary transition-colors no-underline">{{ cat.name }}</router-link>
                            </li>
                            <li><router-link to="/shipping" class="font-medium hover:text-secondary transition-colors no-underline">{{ store.t('shipping_info', 'Shipping') }}</router-link></li>
                            <li><router-link to="/returns" class="font-medium hover:text-secondary transition-colors no-underline">{{ store.t('returns', 'Returns') }}</router-link></li>
                            <li><router-link to="/faq" class="font-medium hover:text-secondary transition-colors no-underline">{{ store.t('faq', 'FAQ') }}</router-link></li>
                            <li><router-link to="/contact" class="font-medium hover:text-secondary transition-colors no-underline">{{ store.t('contact', 'Contact') }}</router-link></li>
                            <li><router-link to="/privacy" class="font-medium hover:text-secondary transition-colors no-underline">{{ store.t('privacy', 'Privacy') }}</router-link></li>
                            <li><router-link to="/terms" class="font-medium hover:text-secondary transition-colors no-underline">{{ store.t('terms', 'Terms') }}</router-link></li>
                        </ul>
                    </nav>
                    <div class="flex flex-wrap items-center justify-center gap-3">
                        <RegionSelector />
                        <LocaleSelector />
                    </div>
                    <p class="opacity-60">&copy; {{ appConfig.currentYear || new Date().getFullYear() }} {{ appConfig.siteName || 'Pocket Store' }}. Powered by PocketPages, Vue.js &amp; Medusa.</p>
                </div>
            </footer>
        `,
    };

    const ToastBanner = {
        name: 'ToastBanner',
        setup() {
            const store = inject('storeState');
            return { store };
        },
        template: `
            <div v-if="store.toast.value" class="toast toast-bottom toast-end z-50">
                <div class="alert shadow-lg" :class="store.toast.value.type === 'error' ? 'alert-error' : 'alert-success'">
                    <span class="text-sm font-medium">{{ store.toast.value.message }}</span>
                </div>
            </div>
        `,
    };

    const PaginationNav = {
        name: 'PaginationNav',
        props: {
            page: { type: Number, required: true },
            totalPages: { type: Number, required: true },
        },
        emits: ['change'],
        template: `
            <div v-if="totalPages > 1" class="flex justify-center mt-8">
                <div class="join">
                    <button
                        type="button"
                        class="join-item btn btn-sm"
                        :disabled="page <= 1"
                        @click="$emit('change', page - 1)"
                    >&laquo; Prev</button>
                    <button
                        v-for="p in totalPages"
                        :key="p"
                        type="button"
                        class="join-item btn btn-sm"
                        :class="{ 'btn-active btn-primary': p === page }"
                        @click="$emit('change', p)"
                    >{{ p }}</button>
                    <button
                        type="button"
                        class="join-item btn btn-sm"
                        :disabled="page >= totalPages"
                        @click="$emit('change', page + 1)"
                    >Next &raquo;</button>
                </div>
            </div>
        `,
    };

    const StaticPageView = {
        name: 'StaticPageView',
        props: {
            pageKey: { type: String, required: true },
        },
        setup(props) {
            const store = inject('storeState');
            const policies = computed(() => store.region.value?.metadata || {});
            const currency = computed(() => String(store.region.value?.currency_code || 'usd').toUpperCase());
            const PAGES = computed(() => {
                const p = policies.value;
                const handling = `${p.handling_days_min ?? 0}-${p.handling_days_max ?? 1}`;
                const transit = `${p.transit_days_min ?? 2}-${p.transit_days_max ?? 3}`;
                const shipRate = `${p.shipping_rate ?? 10} ${currency.value}`;
                const retDays = p.return_window_days ?? 30;
                const freeRet = p.free_returns === true || p.free_returns === 'true';
                return {
                    shipping: {
                        heading: 'Shipping & Delivery',
                        sections: [
                            { title: 'Processing & Handling', body: `All orders are packed and dispatched within ${handling} business days from our fulfillment center.` },
                            { title: 'Transit Times & Rates', body: `Standard shipping is a flat ${shipRate} rate (${transit} business days). Orders over 100 ${currency.value} qualify for free standard shipping.` },
                            { title: 'International Regions', body: 'Switch your region in the navbar or footer to view local currency pricing (USD, EUR, DKK).' },
                        ],
                    },
                    returns: {
                        heading: 'Returns & Exchanges',
                        sections: [
                            { title: `${retDays}-Day Return Window`, body: `You may return any item within ${retDays} days of delivery for a full refund or exchange, provided it is in original, unworn condition.` },
                            { title: freeRet ? 'Free Returns' : 'Return Shipping', body: freeRet ? 'Return shipping is complimentary on eligible orders. Sign in to your account order history to initiate a return or order transfer.' : 'Return shipping is the customer’s responsibility unless the item arrived damaged or defective.' },
                        ],
                    },
                    contact: {
                        heading: 'Contact Us',
                        sections: [
                            { title: 'Customer Support', body: 'Need help with sizing, an existing order, or an order transfer? Reach out to support@pocketstore.example and we will respond within 1 business day.' },
                            { title: 'Order Inquiries', body: 'Please include your Order ID (e.g. #1001) when contacting us about shipping updates or returns.' },
                        ],
                    },
                    faq: {
                        heading: 'Frequently Asked Questions',
                        sections: [
                            { title: 'How fast is shipping?', body: `Orders are processed within ${handling} business days and typically arrive in ${transit} business days.` },
                            { title: 'What is your return policy?', body: `We offer a ${retDays}-day return window on all unworn, unwashed items with original tags attached.` },
                            { title: 'Which promo codes are available?', body: 'Try WELCOME10 for 10% off, SAVE20 for 20% off, or FREESHIP for complimentary shipping.' },
                        ],
                    },
                    privacy: {
                        heading: 'Privacy Policy',
                        sections: [
                            { title: 'Analytics & Telemetry', body: 'This site uses Google Analytics 4 with IP anonymization enabled and Google Signals disabled.' },
                            { title: 'Cookies & Local Storage', body: 'Functional cookies store your theme preference, active cart ID, selected region, and customer session.' },
                        ],
                    },
                    terms: {
                        heading: 'Terms of Service',
                        sections: [
                            { title: 'Orders & Pricing', body: 'All prices are displayed in your selected region currency.' },
                            { title: 'Acceptable Use', body: 'You may browse, purchase, and share product links.' },
                        ],
                    },
                };
            });
            const page = computed(() => PAGES.value[props.pageKey] || PAGES.value.faq);
            return { page };
        },
        template: `
            <section class="max-w-4xl mx-auto px-4 md:px-8 py-12 not-prose">
                <h1 class="text-3xl font-bold text-base-content mb-6">{{ page.heading }}</h1>
                <div class="space-y-6">
                    <div v-for="sec in page.sections" :key="sec.title" class="glass-card p-6 rounded-2xl border border-base-content/10">
                        <h2 class="text-xl font-semibold text-accent mb-2">{{ sec.title }}</h2>
                        <p class="text-base opacity-80 leading-relaxed">{{ sec.body }}</p>
                    </div>
                </div>
            </section>
        `,
    };

    const NotFoundView = {
        name: 'NotFoundView',
        template: `
            <section class="max-w-3xl mx-auto px-4 py-20 text-center not-prose">
                <h1 class="text-5xl font-bold text-accent mb-4">404</h1>
                <p class="text-lg opacity-75 mb-6">The page or product you are looking for could not be found.</p>
                <router-link to="/store" class="btn btn-primary no-underline">Back to Store</router-link>
            </section>
        `,
    };

    global.StoreComponents = {
        AppIcon,
        RegionSelector,
        LocaleSelector,
        CartMismatchBanner,
        FreeShippingPopup,
        FreeShippingNudge,
        ProductCard,
        PromoCodeForm,
        CartTotals,
        CartDrawer,
        SiteNavbar,
        SiteSidebar,
        SiteFooter,
        ToastBanner,
        PaginationNav,
        StaticPageView,
        NotFoundView,
    };
})(typeof window !== 'undefined' ? window : globalThis);
