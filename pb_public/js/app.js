(function () {
    'use strict';

    function initApp() {
        if (
            typeof Vue === 'undefined' ||
            typeof VueRouter === 'undefined' ||
            !window.StoreComponents ||
            !window.StoreApi ||
            !window.StoreComposables
        ) {
            return;
        }

        const mountEl = document.getElementById('app');
        const initialScriptEl = document.getElementById('initial-route-data');
        if (!mountEl || !initialScriptEl) return;

        const { readJsonScript, createStoreClient } = window.StoreApi;
        const { useRouteLoader, useDebouncedSearch, createStoreState } = window.StoreComposables;
        const {
            AppIcon,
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
        } = window.StoreComponents;

        const initialPayload = readJsonScript('initial-route-data', {});
        const appConfig = readJsonScript('app-config-data', {
            siteName: 'Pocket Store',
            siteDescription: 'Modern essentials powered by PocketPages, Vue.js, and Medusa.',
            currentYear: new Date().getFullYear(),
            navigation: [],
            regions: [],
            categories: [],
            collections: [],
        });

        const storeClient = createStoreClient(initialPayload);
        const storeState = createStoreState(storeClient, initialPayload);

        const { createApp, ref, computed, watch, onMounted, inject } = Vue;
        const { createRouter, createWebHistory, useRoute, useRouter } = VueRouter;

        const HomeView = {
            name: 'HomeView',
            components: { AppIcon, ProductCard },
            setup() {
                const { loading, runLoad } = useRouteLoader();
                const featuredProducts = ref([]);
                const saleProducts = ref([]);
                const collections = ref(appConfig.collections || []);
                const collectionRails = ref([]);

                async function loadHome() {
                    await runLoad({
                        tryHydrate: () => {
                            const init = storeClient.consumeInitial('home');
                            if (!init) return null;
                            storeState.syncFromPayload(init);
                            featuredProducts.value = init.featuredProducts || [];
                            saleProducts.value = init.saleProducts || [];
                            collections.value = init.collections || collections.value;
                            return init;
                        },
                        fetchRemote: async () => {
                            const [feat, sale] = await Promise.all([
                                storeClient.fetchProducts({ limit: 8, region_id: storeState.region.value?.id }),
                                storeClient.fetchProducts({ on_sale: true, limit: 4, region_id: storeState.region.value?.id }),
                            ]);
                            featuredProducts.value = feat.products || [];
                            saleProducts.value = sale.products || [];
                            return feat;
                        },
                    });
                    // Load per-collection product rails
                    const cols = (collections.value || []).slice(0, 3);
                    if (cols.length) {
                        const rails = await Promise.all(
                            cols.map(async (col) => {
                                const res = await storeClient.fetchProducts({
                                    collection: col.handle,
                                    limit: 4,
                                    region_id: storeState.region.value?.id,
                                }).catch(() => ({ products: [] }));
                                return { collection: col, products: res.products || [] };
                            })
                        );
                        collectionRails.value = rails.filter((r) => r.products.length > 0);
                    }
                }

                onMounted(loadHome);
                watch(() => storeState.region.value?.id, () => loadHome());

                return { store: storeState, loading, featuredProducts, saleProducts, collections, collectionRails, appConfig };
            },
            template: `
                <div class="not-prose">
                    <div class="hero bg-base-100 bg-cover bg-center -mt-16">
                        <div class="hero-content pt-24 lg:pt-32 pb-12 text-center text-base-content">
                            <div class="max-w-4xl bg-base-100/60 backdrop-blur-lg p-6 md:p-10 rounded-2xl border border-base-content/10">
                                <h1 class="text-4xl md:text-5xl font-bold text-accent mb-4">{{ appConfig.siteName }}</h1>
                                <p class="text-base md:text-lg opacity-80 max-w-2xl mx-auto mb-6">{{ appConfig.siteDescription }}</p>
                                <div class="flex flex-wrap justify-center gap-3">
                                    <router-link to="/store" class="btn btn-primary no-underline gap-2">
                                        <AppIcon name="bag" icon-class="w-4 h-4" />
                                        {{ store.t('shop_all', 'Shop All Products') }}
                                    </router-link>
                                    <router-link to="/collections/summer-essentials" class="btn btn-outline no-underline gap-2">
                                        {{ store.t('explore_collections', 'Explore Collections') }}
                                        <AppIcon name="arrow-right" icon-class="w-4 h-4" />
                                    </router-link>
                                </div>
                            </div>
                        </div>
                    </div>

                    <section class="max-w-7xl mx-auto px-4 md:px-8 py-8">
                        <div class="flex items-center justify-between mb-6">
                            <h2 class="text-2xl font-bold">Shop by Collection</h2>
                            <router-link to="/store" class="link link-accent text-sm no-underline">View catalog &rarr;</router-link>
                        </div>
                        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <router-link
                                v-for="col in collections"
                                :key="col.id"
                                :to="'/collections/' + col.handle"
                                class="glass-card p-5 rounded-xl border border-base-content/10 hover:border-accent/50 transition-all no-underline group"
                            >
                                <div class="text-xs uppercase tracking-wider opacity-60 mb-1">Collection</div>
                                <div class="font-bold text-lg text-base-content group-hover:text-accent transition-colors">{{ col.title }}</div>
                            </router-link>
                        </div>
                    </section>

                    <section class="max-w-7xl mx-auto px-4 md:px-8 py-8">
                        <div class="flex items-center justify-between mb-6">
                            <h2 class="text-2xl font-bold">{{ store.t('featured_products', 'Featured Products') }}</h2>
                            <router-link to="/store" class="link link-accent text-sm no-underline">{{ store.t('view_all', 'See all') }} &rarr;</router-link>
                        </div>
                        <div v-if="loading && !featuredProducts.length" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                            <div v-for="n in 4" :key="n" class="skeleton h-80 rounded-2xl"></div>
                        </div>
                        <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                            <ProductCard v-for="p in featuredProducts" :key="p.id" :product="p" />
                        </div>
                    </section>

                    <section v-if="saleProducts.length" class="max-w-7xl mx-auto px-4 md:px-8 py-8">
                        <div class="flex items-center justify-between mb-6">
                            <h2 class="text-2xl font-bold text-secondary">On Sale Now</h2>
                            <router-link to="/store?on_sale=true" class="link link-secondary text-sm no-underline">Shop all deals &rarr;</router-link>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                            <ProductCard v-for="p in saleProducts" :key="p.id" :product="p" />
                        </div>
                    </section>

                    <section v-for="rail in collectionRails" :key="rail.collection.id" class="max-w-7xl mx-auto px-4 md:px-8 py-8">
                        <div class="flex items-center justify-between mb-6">
                            <h2 class="text-2xl font-bold">{{ rail.collection.title }}</h2>
                            <router-link :to="'/collections/' + rail.collection.handle" class="link link-accent text-sm no-underline">View all &rarr;</router-link>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                            <ProductCard v-for="p in rail.products" :key="p.id" :product="p" />
                        </div>
                    </section>
                </div>
            `,
        };

        const CatalogView = {
            name: 'CatalogView',
            components: { AppIcon, ProductCard, PaginationNav },
            props: {
                mode: { type: String, default: 'store' },
            },
            setup(props) {
                const route = useRoute();
                const router = useRouter();
                const { loading, runLoad } = useRouteLoader();

                const products = ref([]);
                const facets = ref({ categories: [], collections: [], labels: [], options: [] });
                const page = ref(1);
                const totalPages = ref(1);
                const count = ref(0);

                const searchQuery = ref(String(route.query.q || ''));
                const sortBy = ref(String(route.query.sort || 'created_at'));
                const selectedCategory = ref(String(route.params.handle && props.mode === 'category' ? route.params.handle : route.query.category || ''));
                const selectedCollection = ref(String(route.params.handle && props.mode === 'collection' ? route.params.handle : route.query.collection || ''));
                const selectedOption = ref(String(route.query.option || ''));
                const selectedTag = ref(String(route.query.tag || ''));
                const onSaleOnly = ref(route.query.on_sale === 'true');
                const minPrice = ref(String(route.query.min_price || ''));
                const maxPrice = ref(String(route.query.max_price || ''));

                const currentCategoryObj = computed(() =>
                    selectedCategory.value
                        ? (facets.value.categories || []).find((c) => c.handle === selectedCategory.value || c.id === selectedCategory.value) || null
                        : null
                );

                const activeChips = computed(() => {
                    const chips = [];
                    if (searchQuery.value) chips.push({ key: 'q', label: `Search: ${searchQuery.value}` });
                    if (onSaleOnly.value) chips.push({ key: 'on_sale', label: 'On Sale' });
                    if (props.mode !== 'category' && selectedCategory.value) chips.push({ key: 'category', label: `Category: ${selectedCategory.value}` });
                    if (props.mode !== 'collection' && selectedCollection.value) chips.push({ key: 'collection', label: `Collection: ${selectedCollection.value}` });
                    if (selectedOption.value) chips.push({ key: 'option', label: `Option: ${selectedOption.value}` });
                    if (selectedTag.value) chips.push({ key: 'tag', label: `Label: ${selectedTag.value}` });
                    if (minPrice.value || maxPrice.value) chips.push({ key: 'price', label: `Price: ${minPrice.value || '0'}–${maxPrice.value || '∞'}` });
                    return chips;
                });

                function removeChip(key) {
                    if (key === 'q') searchQuery.value = '';
                    else if (key === 'on_sale') onSaleOnly.value = false;
                    else if (key === 'category') selectedCategory.value = '';
                    else if (key === 'collection') selectedCollection.value = '';
                    else if (key === 'option') selectedOption.value = '';
                    else if (key === 'tag') selectedTag.value = '';
                    else if (key === 'price') { minPrice.value = ''; maxPrice.value = ''; }
                    loadCatalog(1, true);
                }

                function syncUrlParams(targetPage) {
                    const nextQuery = {};
                    if (searchQuery.value) nextQuery.q = searchQuery.value;
                    if (sortBy.value && sortBy.value !== 'created_at') nextQuery.sort = sortBy.value;
                    if (props.mode !== 'category' && selectedCategory.value) nextQuery.category = selectedCategory.value;
                    if (props.mode !== 'collection' && selectedCollection.value) nextQuery.collection = selectedCollection.value;
                    if (selectedOption.value) nextQuery.option = selectedOption.value;
                    if (selectedTag.value) nextQuery.tag = selectedTag.value;
                    if (onSaleOnly.value) nextQuery.on_sale = 'true';
                    if (minPrice.value) nextQuery.min_price = minPrice.value;
                    if (maxPrice.value) nextQuery.max_price = maxPrice.value;
                    if (targetPage > 1) nextQuery.page = String(targetPage);
                    router.replace({ query: nextQuery }).catch(() => {});
                }

                const heading = computed(() => {
                    if (props.mode === 'collection' && selectedCollection.value) {
                        return selectedCollection.value.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
                    }
                    if (props.mode === 'category' && selectedCategory.value) {
                        return selectedCategory.value.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
                    }
                    if (props.mode === 'search') return searchQuery.value ? `Search: "${searchQuery.value}"` : 'Search Products';
                    return 'All Products';
                });

                async function loadCatalog(targetPage = 1, syncUrl = false) {
                    if (syncUrl) syncUrlParams(targetPage);
                    const expectedType = props.mode;
                    await runLoad({
                        tryHydrate: () => {
                            const init = storeClient.consumeInitial(expectedType);
                            if (!init) return null;
                            storeState.syncFromPayload(init);
                            products.value = init.products || [];
                            facets.value = init.facets || facets.value;
                            page.value = init.page || 1;
                            totalPages.value = init.totalPages || 1;
                            count.value = init.count || 0;
                            return init;
                        },
                        fetchRemote: async () => {
                            const res = await storeClient.fetchProducts({
                                q: searchQuery.value,
                                sort: sortBy.value,
                                category: selectedCategory.value,
                                collection: selectedCollection.value,
                                option: selectedOption.value,
                                tag: selectedTag.value,
                                on_sale: onSaleOnly.value ? 'true' : '',
                                min_price: minPrice.value,
                                max_price: maxPrice.value,
                                page: targetPage,
                                limit: 12,
                                region_id: storeState.region.value?.id,
                            });
                            products.value = res.products || [];
                            facets.value = res.facets || facets.value;
                            page.value = res.page || 1;
                            totalPages.value = res.totalPages || 1;
                            count.value = res.count || 0;
                            return res;
                        },
                    });
                }

                const { schedule: scheduleSearch } = useDebouncedSearch(() => loadCatalog(1, true), 350);

                function clearFilters() {
                    searchQuery.value = '';
                    selectedCategory.value = props.mode === 'category' ? route.params.handle : '';
                    selectedCollection.value = props.mode === 'collection' ? route.params.handle : '';
                    selectedOption.value = '';
                    selectedTag.value = '';
                    onSaleOnly.value = false;
                    minPrice.value = '';
                    maxPrice.value = '';
                    sortBy.value = 'created_at';
                    loadCatalog(1, true);
                }

                watch(
                    () => [route.fullPath, props.mode, storeState.region.value?.id],
                    () => {
                        searchQuery.value = String(route.query.q || '');
                        sortBy.value = String(route.query.sort || 'created_at');
                        selectedCategory.value = props.mode === 'category' ? String(route.params.handle || '') : String(route.query.category || '');
                        selectedCollection.value = props.mode === 'collection' ? String(route.params.handle || '') : String(route.query.collection || '');
                        selectedOption.value = String(route.query.option || '');
                        selectedTag.value = String(route.query.tag || '');
                        onSaleOnly.value = route.query.on_sale === 'true';
                        minPrice.value = String(route.query.min_price || '');
                        maxPrice.value = String(route.query.max_price || '');
                        loadCatalog(parseInt(route.query.page, 10) || 1);
                    },
                    { immediate: true }
                );

                return {
                    store: storeState,
                    loading,
                    products,
                    facets,
                    page,
                    totalPages,
                    count,
                    searchQuery,
                    sortBy,
                    selectedCategory,
                    selectedCollection,
                    selectedOption,
                    selectedTag,
                    onSaleOnly,
                    minPrice,
                    maxPrice,
                    currentCategoryObj,
                    activeChips,
                    removeChip,
                    heading,
                    loadCatalog,
                    scheduleSearch,
                    clearFilters,
                };
            },
            template: `
                <section class="max-w-7xl mx-auto px-4 md:px-8 py-8 not-prose">
                    <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                        <div>
                            <h1 class="text-3xl font-bold text-base-content">{{ heading }}</h1>
                            <p v-if="currentCategoryObj && currentCategoryObj.description" class="text-sm opacity-75 mt-1">{{ currentCategoryObj.description }}</p>
                            <p class="text-sm opacity-70">{{ count }} products available</p>
                        </div>
                        <div class="flex flex-wrap items-center gap-3">
                            <div class="join">
                                <input
                                    v-model="searchQuery"
                                    type="search"
                                    placeholder="Search products..."
                                    class="input input-bordered input-sm join-item bg-base-100/70 w-48 sm:w-64"
                                    @input="scheduleSearch(searchQuery)"
                                />
                                <button type="button" class="btn btn-sm btn-primary join-item" @click="loadCatalog(1)">
                                    <AppIcon name="search" icon-class="w-4 h-4" />
                                </button>
                            </div>
                            <select v-model="sortBy" class="select select-bordered select-sm bg-base-100/70" @change="loadCatalog(1)">
                                <option value="created_at">Sort: Newest</option>
                                <option value="price_asc">Price: Low to High</option>
                                <option value="price_desc">Price: High to Low</option>
                            </select>
                        </div>
                    </div>

                    <div class="grid grid-cols-1 lg:grid-cols-4 gap-8">
                        <aside class="space-y-6">
                            <div class="glass-card p-4 rounded-xl border border-base-content/10 space-y-4">
                                <div class="flex items-center justify-between">
                                    <h2 class="font-bold text-sm uppercase tracking-wider inline-flex items-center gap-1.5">
                                        <AppIcon name="filter" icon-class="w-4 h-4 text-accent" />
                                        Filters
                                    </h2>
                                    <button type="button" class="btn btn-ghost btn-xs" @click="clearFilters">Reset</button>
                                </div>

                                <label class="label cursor-pointer justify-start gap-3 p-0">
                                    <input type="checkbox" v-model="onSaleOnly" class="checkbox checkbox-sm checkbox-secondary" @change="loadCatalog(1)" />
                                    <span class="label-text font-medium">On Sale Only</span>
                                </label>

                                <div>
                                    <div class="text-xs font-semibold uppercase opacity-60 mb-2">Categories</div>
                                    <div class="flex flex-wrap gap-1.5">
                                        <button
                                            v-for="cat in facets.categories"
                                            :key="cat.id"
                                            type="button"
                                            class="badge badge-sm cursor-pointer py-2.5"
                                            :class="selectedCategory === cat.handle ? 'badge-primary' : 'badge-outline'"
                                            @click="selectedCategory = (selectedCategory === cat.handle ? '' : cat.handle); loadCatalog(1)"
                                        >{{ cat.name }}</button>
                                    </div>
                                </div>

                                <div>
                                    <div class="text-xs font-semibold uppercase opacity-60 mb-2">Collections</div>
                                    <div class="flex flex-wrap gap-1.5">
                                        <button
                                            v-for="col in facets.collections"
                                            :key="col.id"
                                            type="button"
                                            class="badge badge-sm cursor-pointer py-2.5"
                                            :class="selectedCollection === col.handle ? 'badge-secondary' : 'badge-outline'"
                                            @click="selectedCollection = (selectedCollection === col.handle ? '' : col.handle); loadCatalog(1)"
                                        >{{ col.title }}</button>
                                    </div>
                                </div>

                                <div v-for="opt in facets.options" :key="opt.title">
                                    <div class="text-xs font-semibold uppercase opacity-60 mb-2">{{ opt.title }}</div>
                                    <div class="flex flex-wrap gap-1.5">
                                        <button
                                            v-for="val in opt.values"
                                            :key="val"
                                            type="button"
                                            class="badge badge-sm cursor-pointer py-2.5"
                                            :class="selectedOption === val.toLowerCase() ? 'badge-accent' : 'badge-outline'"
                                            @click="selectedOption = (selectedOption === val.toLowerCase() ? '' : val.toLowerCase()); loadCatalog(1)"
                                        >{{ val }}</button>
                                    </div>
                                </div>

                                <div v-if="facets.labels && facets.labels.length">
                                    <div class="text-xs font-semibold uppercase opacity-60 mb-2">Labels</div>
                                    <div class="flex flex-wrap gap-1.5">
                                        <button
                                            v-for="lbl in facets.labels"
                                            :key="lbl"
                                            type="button"
                                            class="badge badge-sm cursor-pointer py-2.5"
                                            :class="selectedTag === lbl ? 'badge-secondary' : 'badge-outline'"
                                            @click="selectedTag = (selectedTag === lbl ? '' : lbl); loadCatalog(1, true)"
                                        >{{ lbl }}</button>
                                    </div>
                                </div>

                                <div>
                                    <div class="text-xs font-semibold uppercase opacity-60 mb-2">Price Range</div>
                                    <div class="flex items-center gap-2">
                                        <input v-model="minPrice" type="number" min="0" placeholder="Min" class="input input-bordered input-xs w-20 bg-base-100/70" />
                                        <span class="opacity-50">-</span>
                                        <input v-model="maxPrice" type="number" min="0" placeholder="Max" class="input input-bordered input-xs w-20 bg-base-100/70" />
                                        <button type="button" class="btn btn-xs btn-outline" @click="loadCatalog(1)">Go</button>
                                    </div>
                                </div>
                            </div>
                        </aside>

                        <div class="lg:col-span-3">
                            <div v-if="activeChips.length" class="flex flex-wrap items-center gap-2 mb-4">
                                <span class="text-xs opacity-60">Applied filters:</span>
                                <button
                                    v-for="chip in activeChips"
                                    :key="chip.key"
                                    type="button"
                                    class="badge badge-sm badge-accent gap-1.5 cursor-pointer py-2.5"
                                    @click="removeChip(chip.key)"
                                >
                                    <span>{{ chip.label }}</span>
                                    <span>&times;</span>
                                </button>
                            </div>
                            <div v-if="loading && !products.length" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                <div v-for="n in 6" :key="n" class="skeleton h-80 rounded-2xl"></div>
                            </div>
                            <div v-else-if="!products.length" class="glass-card p-12 text-center rounded-2xl border border-base-content/10">
                                <p class="text-lg font-medium mb-2">No products match your filters</p>
                                <button type="button" class="btn btn-primary btn-sm mt-2" @click="clearFilters">Clear Filters</button>
                            </div>
                            <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                <ProductCard v-for="p in products" :key="p.id" :product="p" />
                            </div>

                            <PaginationNav :page="page" :totalPages="totalPages" @change="loadCatalog" />
                        </div>
                    </div>
                </section>
            `,
        };

        const ProductDetailView = {
            name: 'ProductDetailView',
            components: { AppIcon, ProductCard },
            setup() {
                const route = useRoute();
                const router = useRouter();
                const { loading, fetchError, runLoad } = useRouteLoader();
                const product = ref(null);
                const relatedProducts = ref([]);
                const activeImage = ref('');
                const selectedOptions = ref({});
                const quantity = ref(1);
                const adding = ref(false);
                const actionsRef = ref(null);
                const showStickyBar = ref(false);

                const selectedVariant = computed(() => {
                    if (!product.value?.variants?.length) return null;
                    return (
                        product.value.variants.find((v) =>
                            (v.options || []).every((o) => selectedOptions.value[o.option?.title || o.option_id] === o.value)
                        ) || product.value.variants[0]
                    );
                });

                const galleryImages = computed(() => {
                    const allImgs = product.value?.images || [];
                    const vImgs = selectedVariant.value?.images || [];
                    if (vImgs.length > 0) return vImgs;
                    return allImgs;
                });

                const inStock = computed(() => {
                    if (!selectedVariant.value) return false;
                    if (selectedVariant.value.manage_inventory === false || selectedVariant.value.allow_backorder) return true;
                    return Number(selectedVariant.value.inventory_quantity || 0) > 0;
                });

                function initDefaults(prod) {
                    activeImage.value = prod?.thumbnail || prod?.images?.[0]?.url || '';
                    const vId = String(route.query.v_id || '').trim();
                    const matchedVariant = vId ? (prod?.variants || []).find((v) => v.id === vId) : null;
                    const opts = {};
                    if (matchedVariant) {
                        (matchedVariant.options || []).forEach((vo) => {
                            const title = vo.option?.title || (prod?.options || []).find((o) => o.id === vo.option_id)?.title;
                            if (title) opts[title] = vo.value;
                        });
                    }
                    (prod?.options || []).forEach((o) => {
                        if (!opts[o.title] && o.values?.length) opts[o.title] = o.values[0].value;
                    });
                    selectedOptions.value = opts;
                    quantity.value = 1;
                }

                watch(selectedVariant, (v) => {
                    if (!v) return;
                    if (v.images?.length) activeImage.value = v.images[0].url;
                    if (route.query.v_id !== v.id) {
                        router.replace({ query: { ...route.query, v_id: v.id } }).catch(() => {});
                    }
                });

                onMounted(() => {
                    if (typeof IntersectionObserver !== 'undefined' && actionsRef.value) {
                        const obs = new IntersectionObserver(
                            (entries) => {
                                showStickyBar.value = !entries[0]?.isIntersecting;
                            },
                            { threshold: 0.1 }
                        );
                        obs.observe(actionsRef.value);
                    }
                });

                async function loadProduct() {
                    const handle = route.params.handle;
                    await runLoad({
                        tryHydrate: () => {
                            const init = storeClient.consumeInitial('product');
                            if (!init || init.product?.handle !== handle) return null;
                            storeState.syncFromPayload(init);
                            product.value = init.product;
                            relatedProducts.value = init.relatedProducts || [];
                            initDefaults(init.product);
                            return init;
                        },
                        fetchRemote: async () => {
                            const res = await storeClient.fetchProduct(handle);
                            product.value = res.product;
                            relatedProducts.value = res.relatedProducts || [];
                            initDefaults(res.product);
                            return res;
                        },
                    });
                }

                async function handleAddToCart() {
                    if (!selectedVariant.value) return;
                    adding.value = true;
                    try {
                        await storeState.addToCart(selectedVariant.value.id, quantity.value);
                    } catch (_) {
                    } finally {
                        adding.value = false;
                    }
                }

                watch(() => [route.params.handle, storeState.region.value?.id], loadProduct, { immediate: true });

                return {
                    store: storeState,
                    loading,
                    fetchError,
                    product,
                    relatedProducts,
                    activeImage,
                    galleryImages,
                    selectedOptions,
                    selectedVariant,
                    inStock,
                    quantity,
                    adding,
                    actionsRef,
                    showStickyBar,
                    handleAddToCart,
                };
            },
            template: `
                <section class="max-w-7xl mx-auto px-4 md:px-8 py-10 not-prose">
                    <div v-if="loading && !product" class="grid grid-cols-1 md:grid-cols-2 gap-10">
                        <div class="skeleton aspect-square rounded-2xl"></div>
                        <div class="space-y-4">
                            <div class="skeleton h-10 w-2/3"></div>
                            <div class="skeleton h-6 w-1/3"></div>
                            <div class="skeleton h-32 w-full"></div>
                        </div>
                    </div>

                    <div v-else-if="fetchError || !product" class="text-center py-16">
                        <h1 class="text-3xl font-bold mb-3">Product Not Found</h1>
                        <router-link to="/store" class="btn btn-primary btn-sm no-underline">Back to Store</router-link>
                    </div>

                    <div v-else>
                        <div class="text-sm breadcrumbs mb-6 opacity-75">
                            <ul>
                                <li><router-link to="/">Home</router-link></li>
                                <li><router-link to="/store">Store</router-link></li>
                                <li v-if="product.collection">
                                    <router-link :to="'/collections/' + product.collection.handle">{{ product.collection.title }}</router-link>
                                </li>
                                <li>{{ product.title }}</li>
                            </ul>
                        </div>

                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-10">
                            <div class="space-y-4">
                                <div class="glass-card rounded-2xl overflow-hidden border border-base-content/10 aspect-square bg-base-200/40">
                                    <img :src="activeImage || product.thumbnail" :alt="product.title" class="w-full h-full object-cover" />
                                </div>
                                <div v-if="galleryImages.length > 1" class="flex gap-3">
                                    <button
                                        v-for="img in galleryImages"
                                        :key="img.id || img.url"
                                        type="button"
                                        class="w-20 h-20 rounded-xl overflow-hidden border-2 transition-all"
                                        :class="activeImage === img.url ? 'border-accent' : 'border-transparent opacity-70 hover:opacity-100'"
                                        @click="activeImage = img.url"
                                    >
                                        <img :src="img.url" :alt="product.title" class="w-full h-full object-cover" />
                                    </button>
                                </div>
                            </div>

                            <div class="space-y-6">
                                <div>
                                    <div v-if="product.collection" class="text-xs uppercase tracking-widest text-accent font-semibold mb-1">
                                        {{ product.collection.title }}
                                    </div>
                                    <h1 class="text-3xl md:text-4xl font-bold text-base-content">{{ product.title }}</h1>
                                    <p class="text-base opacity-75 mt-1">{{ product.subtitle }}</p>
                                </div>

                                <div class="flex items-baseline gap-3">
                                    <span class="text-3xl font-bold text-accent">{{ selectedVariant?.formatted_price || product.formatted_price }}</span>
                                    <span v-if="selectedVariant ? selectedVariant.formatted_original_price : product.formatted_original_price" class="text-lg line-through opacity-50">{{ selectedVariant ? selectedVariant.formatted_original_price : product.formatted_original_price }}</span>
                                    <span v-if="(selectedVariant ? selectedVariant.is_on_sale : product.is_on_sale) && (selectedVariant ? selectedVariant.calculated_price?.percentage_diff : product.percentage_diff) > 0" class="badge badge-secondary">-{{ selectedVariant ? selectedVariant.calculated_price?.percentage_diff : product.percentage_diff }}%</span>
                                </div>

                                <p class="text-sm leading-relaxed opacity-85">{{ product.description }}</p>

                                <div v-for="opt in product.options" :key="opt.id" class="space-y-2">
                                    <div class="text-xs font-semibold uppercase tracking-wider opacity-75">
                                        {{ opt.title }}: <span class="text-base-content">{{ selectedOptions[opt.title] }}</span>
                                    </div>
                                    <div class="flex flex-wrap gap-2">
                                        <button
                                            v-for="val in opt.values"
                                            :key="val.value"
                                            type="button"
                                            class="btn btn-sm"
                                            :class="selectedOptions[opt.title] === val.value ? 'btn-primary' : 'btn-outline'"
                                            @click="selectedOptions[opt.title] = val.value"
                                        >{{ val.value }}</button>
                                    </div>
                                </div>

                                <div ref="actionsRef" class="flex items-center gap-4 pt-2">
                                    <div class="join border border-base-content/20 rounded-xl">
                                        <button type="button" class="btn btn-md btn-ghost join-item" @click="quantity = Math.max(1, quantity - 1)">-</button>
                                        <span class="px-4 flex items-center font-semibold">{{ quantity }}</span>
                                        <button type="button" class="btn btn-md btn-ghost join-item" @click="quantity += 1">+</button>
                                    </div>
                                    <button
                                        type="button"
                                        class="btn btn-primary btn-md flex-1 gap-2"
                                        :disabled="adding || !selectedVariant || !inStock"
                                        @click="handleAddToCart"
                                    >
                                        <span v-if="adding" class="loading loading-spinner loading-sm"></span>
                                        <AppIcon v-else name="cart" icon-class="w-5 h-5" />
                                        <span>{{ inStock ? store.t('add_to_cart', 'Add to Cart') : store.t('out_of_stock', 'Out of Stock') }}</span>
                                    </button>
                                </div>

                                <div class="text-xs opacity-60">
                                    <a :href="'/products/' + product.handle + '/markdown'" target="_blank" class="link link-hover">View Markdown Spec</a>
                                </div>

                                <div class="join join-vertical w-full border border-base-content/10 rounded-xl">
                                    <div class="collapse collapse-arrow join-item border-b border-base-content/10">
                                        <input type="checkbox" checked />
                                        <div class="collapse-title font-semibold text-sm">Product Information</div>
                                        <div class="collapse-content text-xs space-y-1 opacity-80">
                                            <div><strong>Material:</strong> {{ product.material || '-' }}</div>
                                            <div><strong>Origin:</strong> {{ product.origin_country || '-' }}</div>
                                            <div><strong>Weight:</strong> {{ product.weight ? product.weight + 'g' : '-' }}</div>
                                            <div v-if="product.type && product.type.value"><strong>Type:</strong> {{ product.type.value }}</div>
                                            <div v-if="product.dimensions && (product.dimensions.length || product.dimensions.width || product.dimensions.height)">
                                                <strong>Dimensions:</strong> {{ product.dimensions.length || 0 }}L &times; {{ product.dimensions.width || 0 }}W &times; {{ product.dimensions.height || 0 }}H
                                            </div>
                                            <div v-if="selectedVariant"><strong>SKU:</strong> {{ selectedVariant.sku }}</div>
                                        </div>
                                    </div>
                                    <div class="collapse collapse-arrow join-item">
                                        <input type="checkbox" />
                                        <div class="collapse-title font-semibold text-sm">Shipping &amp; Returns</div>
                                        <div class="collapse-content text-xs space-y-1 opacity-80">
                                            <p>Fast 2-3 business day shipping. Free standard shipping on orders over $100.</p>
                                            <p>30-day complimentary returns on all unworn items.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div v-if="relatedProducts.length" class="mt-16">
                            <h2 class="text-2xl font-bold mb-6">You Might Also Like</h2>
                            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                                <ProductCard v-for="rp in relatedProducts" :key="rp.id" :product="rp" />
                            </div>
                        </div>

                        <div v-show="showStickyBar" class="lg:hidden fixed bottom-0 left-0 right-0 z-30 glass-surface border-t border-base-content/10 p-3 flex items-center justify-between gap-3">
                            <div class="min-w-0">
                                <div class="font-bold text-sm truncate">{{ product.title }}</div>
                                <div class="text-xs text-accent font-semibold">{{ product.formatted_price }}</div>
                            </div>
                            <button
                                type="button"
                                class="btn btn-primary btn-sm shrink-0"
                                :disabled="adding || !selectedVariant || !inStock"
                                @click="handleAddToCart"
                            >
                                {{ inStock ? 'Add to Cart' : 'Out of Stock' }}
                            </button>
                        </div>
                    </div>
                </section>
            `,
        };

        const CartView = {
            name: 'CartView',
            components: { AppIcon, FreeShippingNudge, PromoCodeForm, CartTotals },
            setup() {
                const itemError = ref('');
                onMounted(async () => {
                    const init = storeClient.consumeInitial('cart');
                    if (init) storeState.syncFromPayload(init);
                    else {
                        const res = await storeClient.fetchCart();
                        if (res?.cart && !storeState.hasPendingCartMutations()) {
                            storeState.syncFromPayload({ cart: res.cart });
                        }
                    }
                });
                async function updateQty(lineItemId, qty) {
                    itemError.value = '';
                    try {
                        await storeState.updateCartItem(lineItemId, qty);
                    } catch (err) {
                        itemError.value = err?.message || 'Unable to update item quantity';
                    }
                }
                async function removeItem(lineItemId) {
                    itemError.value = '';
                    try {
                        await storeState.removeCartItem(lineItemId);
                    } catch (err) {
                        itemError.value = err?.message || 'Unable to remove item';
                    }
                }
                return { store: storeState, itemError, updateQty, removeItem };
            },
            template: `
                <section class="max-w-6xl mx-auto px-4 md:px-8 py-10 not-prose">
                    <h1 class="text-3xl font-bold mb-6">Shopping Cart</h1>

                    <div v-if="!store.customer.value" class="glass-card p-4 rounded-xl border border-base-content/10 mb-6 flex flex-wrap items-center justify-between gap-3">
                        <div class="text-sm">
                            <span class="font-semibold">Already have an account?</span>
                            <span class="opacity-75 ml-1">Sign in for faster checkout and order tracking.</span>
                        </div>
                        <router-link to="/account" class="btn btn-sm btn-outline no-underline">{{ store.t('sign_in', 'Sign In') }}</router-link>
                    </div>
                    <div v-if="itemError" class="alert alert-error text-sm mb-4">{{ itemError }}</div>

                    <div v-if="!store.cart.value.items || !store.cart.value.items.length" class="glass-card p-12 rounded-2xl text-center border border-base-content/10">
                        <AppIcon name="cart" icon-class="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p class="text-lg mb-4 opacity-75">{{ store.t('empty_cart', 'Your cart is currently empty.') }}</p>
                        <router-link to="/store" class="btn btn-primary no-underline">{{ store.t('browse_store', 'Continue Shopping') }}</router-link>
                    </div>

                    <div v-else class="grid grid-cols-1 lg:grid-cols-3 gap-8">
                        <div class="lg:col-span-2 space-y-4">
                            <FreeShippingNudge :cart="store.cart.value" />
                            <div
                                v-for="item in store.cart.value.items"
                                :key="item.id"
                                class="glass-card p-4 rounded-2xl border border-base-content/10 flex gap-4 items-center"
                            >
                                <img :src="item.thumbnail" :alt="item.product_title" class="w-20 h-20 rounded-xl object-cover bg-base-200 shrink-0" />
                                <div class="flex-1 min-w-0">
                                    <router-link :to="'/products/' + item.product_handle" class="font-bold text-base hover:text-accent no-underline block truncate">
                                        {{ item.product_title }}
                                    </router-link>
                                    <div class="text-xs opacity-65 mb-2">{{ item.variant_title }} &middot; {{ item.formatted_unit_price }} each</div>
                                    <div class="flex items-center gap-3">
                                        <div class="join border border-base-content/20 rounded-lg">
                                            <button type="button" class="btn btn-xs btn-ghost join-item" @click="updateQty(item.id, item.quantity - 1)">-</button>
                                            <span class="px-3 text-xs flex items-center">{{ item.quantity }}</span>
                                            <button type="button" class="btn btn-xs btn-ghost join-item" @click="updateQty(item.id, item.quantity + 1)">+</button>
                                        </div>
                                        <button type="button" class="btn btn-ghost btn-xs text-error gap-1" @click="removeItem(item.id)">
                                            <AppIcon name="trash" icon-class="w-3.5 h-3.5" />
                                            Remove
                                        </button>
                                    </div>
                                </div>
                                <div class="font-bold text-base text-accent">{{ item.formatted_total }}</div>
                            </div>
                        </div>

                        <div class="glass-card p-6 rounded-2xl border border-base-content/10 h-fit space-y-5">
                            <h2 class="text-lg font-bold">Order Summary</h2>
                            <PromoCodeForm :cart="store.cart.value" />
                            <CartTotals :cart="store.cart.value" />
                            <router-link to="/checkout" class="btn btn-primary w-full no-underline">{{ store.t('proceed_to_checkout', 'Proceed to Checkout') }}</router-link>
                        </div>
                    </div>
                </section>
            `,
        };

        const CheckoutView = {
            name: 'CheckoutView',
            components: { AppIcon, CartTotals, PromoCodeForm },
            setup() {
                const route = useRoute();
                const router = useRouter();
                const STEP_NAMES = ['address', 'delivery', 'payment', 'review'];
                function stepFromQuery() {
                    const s = String(route.query.step || '').toLowerCase();
                    const idx = STEP_NAMES.indexOf(s);
                    return idx >= 0 ? idx + 1 : 1;
                }
                const step = ref(stepFromQuery());
                function setStep(n) {
                    step.value = n;
                    router.replace({ query: { ...route.query, step: STEP_NAMES[n - 1] || 'address' } }).catch(() => {});
                }
                const shippingOptions = ref([]);
                const paymentProviders = ref([
                    { id: 'pp_system_default', title: 'Manual / Test Payment' },
                    { id: 'pp_stripe_stripe', title: 'Credit Card (Stripe Test Mode)' },
                ]);
                const selectedShipping = ref('so_standard');
                const selectedPayment = ref('pp_system_default');
                const sameAsBilling = ref(true);
                const acceptedTerms = ref(true);
                const submitting = ref(false);
                const error = ref(route.query.error ? String(route.query.error) : '');
                const stripeReady = ref(false);
                const adyenReady = ref(false);
                let stripeInstance = null;
                let stripeElements = null;
                let adyenDropinInstance = null;

                function loadExternalScript(id, src) {
                    if (typeof document === 'undefined') return Promise.reject(new Error('No document'));
                    const existing = document.getElementById(id);
                    if (existing && existing.dataset.loaded === '1') return Promise.resolve();
                    if (existing) {
                        return new Promise((resolve, reject) => {
                            existing.addEventListener('load', resolve, { once: true });
                            existing.addEventListener('error', () => reject(new Error('Failed to load ' + src)), { once: true });
                        });
                    }
                    return new Promise((resolve, reject) => {
                        const s = document.createElement('script');
                        s.id = id;
                        s.src = src;
                        s.async = true;
                        s.onload = () => { s.dataset.loaded = '1'; resolve(); };
                        s.onerror = () => reject(new Error('Failed to load ' + src));
                        document.head.appendChild(s);
                    });
                }

                function loadExternalCss(id, href) {
                    if (typeof document === 'undefined' || document.getElementById(id)) return;
                    const l = document.createElement('link');
                    l.id = id;
                    l.rel = 'stylesheet';
                    l.href = href;
                    document.head.appendChild(l);
                }

                const activePaymentSession = computed(() => {
                    return storeState.cart.value?.payment_collection?.payment_sessions?.[0] || null;
                });

                const isLiveStripe = computed(() => {
                    return (
                        selectedPayment.value === 'pp_stripe_stripe' &&
                        Boolean(appConfig.stripePublishableKey) &&
                        Boolean(activePaymentSession.value?.data?.client_secret) &&
                        Number(storeState.cart.value?.total || 0) > 0
                    );
                });

                const isLiveAdyen = computed(() => {
                    return (
                        selectedPayment.value === 'pp_adyen_adyen' &&
                        Boolean(appConfig.adyenClientKey) &&
                        Boolean(activePaymentSession.value?.data?.session_id) &&
                        Boolean(activePaymentSession.value?.data?.session_data) &&
                        Number(storeState.cart.value?.total || 0) > 0
                    );
                });

                async function mountStripeElement() {
                    if (!isLiveStripe.value) return;
                    try {
                        await loadExternalScript('stripe-js-sdk', 'https://js.stripe.com/v3/');
                        await nextTick();
                        const mountEl = document.getElementById('stripe-payment-element');
                        if (!mountEl || typeof window.Stripe !== 'function') return;
                        mountEl.innerHTML = '';
                        stripeInstance = window.Stripe(appConfig.stripePublishableKey);
                        stripeElements = stripeInstance.elements({
                            clientSecret: activePaymentSession.value.data.client_secret,
                        });
                        const paymentEl = stripeElements.create('payment');
                        paymentEl.mount('#stripe-payment-element');
                        stripeReady.value = true;
                    } catch (err) {
                        error.value = err?.message || 'Could not load Stripe payment form';
                    }
                }

                async function mountAdyenDropin() {
                    if (!isLiveAdyen.value) return;
                    try {
                        const env = String(appConfig.adyenEnvironment || 'test').toLowerCase() === 'live' ? 'live' : 'test';
                        const base = env === 'live'
                            ? 'https://checkoutshopper-live.adyen.com/checkoutshopper/sdk/5.65.0'
                            : 'https://checkoutshopper-test.adyen.com/checkoutshopper/sdk/5.65.0';
                        loadExternalCss('adyen-sdk-css', `${base}/adyen.css`);
                        await loadExternalScript('adyen-sdk-js', `${base}/adyen.js`);
                        await nextTick();
                        const mountEl = document.getElementById('adyen-dropin-container');
                        if (!mountEl || typeof window.AdyenCheckout !== 'function') return;
                        mountEl.innerHTML = '';
                        const checkout = await window.AdyenCheckout({
                            environment: env,
                            clientKey: appConfig.adyenClientKey,
                            session: {
                                id: activePaymentSession.value.data.session_id,
                                sessionData: activePaymentSession.value.data.session_data,
                            },
                            onPaymentCompleted: async (result) => {
                                const code = String(result?.resultCode || '');
                                if (code === 'Authorised' || code === 'Received' || code === 'Pending') {
                                    submitting.value = true;
                                    try {
                                        const piId = activePaymentSession.value.data.session_id;
                                        const res = await storeClient.checkoutAction('complete', {
                                            idempotency_key: piId,
                                            payment_intent_id: piId,
                                        });
                                        if (res.cart) storeState.syncFromPayload({ cart: res.cart });
                                        if (res.order) {
                                            storeState.showToast('Order placed!');
                                            router.push(`/order/${res.order.id}/confirmed`);
                                        }
                                    } catch (e) {
                                        error.value = e?.message || 'Failed to finalize order';
                                    } finally {
                                        submitting.value = false;
                                    }
                                } else {
                                    error.value = 'Payment was not authorized (' + code + ')';
                                }
                            },
                            onError: (err) => {
                                error.value = err?.message || 'Adyen payment error';
                            },
                        });
                        adyenDropinInstance = checkout.create('dropin').mount('#adyen-dropin-container');
                        adyenReady.value = true;
                    } catch (err) {
                        error.value = err?.message || 'Could not load Adyen payment form';
                    }
                }

                watch(
                    () => [
                        step.value,
                        activePaymentSession.value?.id,
                        activePaymentSession.value?.provider_id,
                        activePaymentSession.value?.data?.client_secret,
                        activePaymentSession.value?.data?.session_id,
                    ],
                    () => {
                        if (step.value === 4) {
                            if (isLiveStripe.value) mountStripeElement();
                            if (isLiveAdyen.value) mountAdyenDropin();
                        }
                    },
                    { immediate: true }
                );

                const regionCountries = computed(() => {
                    const c = storeState.region.value?.countries;
                    if (Array.isArray(c) && c.length) return c;
                    return [
                        { iso_2: 'us', display_name: 'United States' },
                        { iso_2: 'ca', display_name: 'Canada' },
                    ];
                });

                const form = ref({
                    email: storeState.customer.value?.email || '',
                    first_name: storeState.customer.value?.first_name || '',
                    last_name: storeState.customer.value?.last_name || '',
                    company: '',
                    address_1: '',
                    address_2: '',
                    city: '',
                    province: '',
                    postal_code: '',
                    country_code: storeState.region.value?.countries?.[0]?.iso_2 || 'us',
                    phone: storeState.customer.value?.phone || '',
                });

                const billingForm = ref({
                    first_name: '',
                    last_name: '',
                    company: '',
                    address_1: '',
                    address_2: '',
                    city: '',
                    province: '',
                    postal_code: '',
                    country_code: storeState.region.value?.countries?.[0]?.iso_2 || 'us',
                });

                function fillSavedAddress(addr) {
                    form.value.first_name = addr.first_name || form.value.first_name;
                    form.value.last_name = addr.last_name || form.value.last_name;
                    form.value.company = addr.company || '';
                    form.value.address_1 = addr.address_1 || '';
                    form.value.address_2 = addr.address_2 || '';
                    form.value.city = addr.city || '';
                    form.value.province = addr.province || '';
                    form.value.postal_code = addr.postal_code || '';
                    form.value.country_code = addr.country_code || form.value.country_code;
                    form.value.phone = addr.phone || form.value.phone;
                }

                onMounted(async () => {
                    const init = storeClient.consumeInitial('checkout');
                    if (init) {
                        storeState.syncFromPayload(init);
                        shippingOptions.value = init.shippingOptions || [];
                        if (init.paymentProviders?.length) paymentProviders.value = init.paymentProviders;
                    } else {
                        const res = await storeClient.fetchCheckout();
                        storeState.syncFromPayload(res);
                        shippingOptions.value = res.shippingOptions || [];
                        if (res.paymentProviders?.length) paymentProviders.value = res.paymentProviders;
                    }
                    if (storeState.customer.value?.addresses?.length && !form.value.address_1) {
                        fillSavedAddress(storeState.customer.value.addresses[0]);
                    }
                });

                async function saveAddresses() {
                    error.value = '';
                    submitting.value = true;
                    try {
                        const res = await storeClient.checkoutAction('addresses', {
                            email: form.value.email,
                            shipping_address: { ...form.value },
                            billing_address: sameAsBilling.value ? { ...form.value } : { ...billingForm.value },
                        });
                        if (res.cart) storeState.syncFromPayload({ cart: res.cart });
                        if (res.shippingOptions) shippingOptions.value = res.shippingOptions;
                        setStep(2);
                    } catch (err) {
                        error.value = err?.message || 'Could not save address';
                    } finally {
                        submitting.value = false;
                    }
                }

                async function saveShipping() {
                    error.value = '';
                    submitting.value = true;
                    try {
                        const res = await storeClient.checkoutAction('shipping_method', { option_id: selectedShipping.value });
                        if (res.cart) storeState.syncFromPayload({ cart: res.cart });
                        setStep(3);
                    } catch (err) {
                        error.value = err?.message || 'Could not save shipping method';
                    } finally {
                        submitting.value = false;
                    }
                }

                async function savePayment() {
                    error.value = '';
                    submitting.value = true;
                    try {
                        const res = await storeClient.checkoutAction('payment_session', { provider_id: selectedPayment.value });
                        if (res.cart) storeState.syncFromPayload({ cart: res.cart });
                        setStep(4);
                    } catch (err) {
                        error.value = err?.message || 'Could not initialize payment';
                    } finally {
                        submitting.value = false;
                    }
                }

                async function placeOrder() {
                    error.value = '';
                    submitting.value = true;
                    try {
                        if (!storeState.cart.value?.payment_collection) {
                            await storeClient.checkoutAction('payment_session', { provider_id: selectedPayment.value });
                        }
                        let idempotencyKey = '';
                        let paymentIntentId = '';

                        if (isLiveStripe.value && stripeInstance && stripeElements) {
                            const returnUrl = window.location.origin + '/api/payment-return?cart_id=' + encodeURIComponent(storeState.cart.value.id);
                            const stripeRes = await stripeInstance.confirmPayment({
                                elements: stripeElements,
                                confirmParams: { return_url: returnUrl },
                                redirect: 'if_required',
                            });
                            if (stripeRes.error) {
                                error.value = stripeRes.error.message || 'Stripe payment failed';
                                return;
                            }
                            if (stripeRes.paymentIntent) {
                                paymentIntentId = stripeRes.paymentIntent.id;
                                idempotencyKey = stripeRes.paymentIntent.id;
                            }
                        } else if (isLiveAdyen.value && adyenDropinInstance) {
                            adyenDropinInstance.submit();
                            return;
                        } else {
                            idempotencyKey = storeState.cart.value?.id ? `idem_${storeState.cart.value.id}` : '';
                        }

                        const res = await storeClient.checkoutAction('complete', {
                            idempotency_key: idempotencyKey,
                            payment_intent_id: paymentIntentId,
                        });
                        if (res.cart) storeState.syncFromPayload({ cart: res.cart });
                        if (res.order) {
                            storeState.showToast('Order placed!');
                            router.push(`/order/${res.order.id}/confirmed`);
                        }
                    } catch (err) {
                        error.value = err?.message || 'Failed to place order';
                    } finally {
                        submitting.value = false;
                    }
                }

                return {
                    store: storeState,
                    step,
                    setStep,
                    form,
                    billingForm,
                    sameAsBilling,
                    acceptedTerms,
                    regionCountries,
                    shippingOptions,
                    paymentProviders,
                    selectedShipping,
                    selectedPayment,
                    isLiveStripe,
                    isLiveAdyen,
                    stripeReady,
                    adyenReady,
                    submitting,
                    error,
                    fillSavedAddress,
                    saveAddresses,
                    saveShipping,
                    savePayment,
                    placeOrder,
                };
            },
            template: `
                <section class="max-w-6xl mx-auto px-4 md:px-8 py-10 not-prose">
                    <h1 class="text-3xl font-bold mb-6">Checkout</h1>
                    <div v-if="error" class="alert alert-error mb-6 text-sm">{{ error }}</div>

                    <div v-if="!store.cart.value.items || !store.cart.value.items.length" class="glass-card p-10 rounded-2xl text-center">
                        <p class="mb-4">Your cart is empty.</p>
                        <router-link to="/store" class="btn btn-primary no-underline">Browse Store</router-link>
                    </div>

                    <div v-else class="grid grid-cols-1 lg:grid-cols-3 gap-8">
                        <div class="lg:col-span-2 space-y-6">
                            <ul class="steps w-full text-xs">
                                <li class="step" :class="{ 'step-primary': step >= 1 }">Address</li>
                                <li class="step" :class="{ 'step-primary': step >= 2 }">Delivery</li>
                                <li class="step" :class="{ 'step-primary': step >= 3 }">Payment</li>
                                <li class="step" :class="{ 'step-primary': step >= 4 }">Review</li>
                            </ul>

                            <div class="glass-card p-6 rounded-2xl border border-base-content/10">
                                <div class="flex items-center justify-between mb-4">
                                    <h2 class="text-lg font-bold inline-flex items-center gap-2">
                                        <AppIcon name="map-pin" icon-class="w-5 h-5 text-accent" />
                                        1. Shipping Address
                                    </h2>
                                    <button v-if="step > 1" type="button" class="btn btn-xs btn-ghost" @click="setStep(1)">Edit</button>
                                </div>

                                <div v-if="step === 1">
                                    <div v-if="store.customer.value && store.customer.value.addresses && store.customer.value.addresses.length" class="mb-4">
                                        <div class="text-xs opacity-70 mb-1.5">Saved addresses:</div>
                                        <div class="flex flex-wrap gap-2">
                                            <button
                                                v-for="addr in store.customer.value.addresses"
                                                :key="addr.id"
                                                type="button"
                                                class="btn btn-xs btn-outline"
                                                @click="fillSavedAddress(addr)"
                                            >{{ addr.address_1 }}, {{ addr.city }}</button>
                                        </div>
                                    </div>

                                    <form @submit.prevent="saveAddresses" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <input v-model="form.email" type="email" required placeholder="Email address" class="input input-bordered input-sm sm:col-span-2" />
                                        <input v-model="form.first_name" type="text" required placeholder="First name" class="input input-bordered input-sm" />
                                        <input v-model="form.last_name" type="text" required placeholder="Last name" class="input input-bordered input-sm" />
                                        <input v-model="form.company" type="text" placeholder="Company (optional)" class="input input-bordered input-sm sm:col-span-2" />
                                        <input v-model="form.address_1" type="text" required placeholder="Street address" class="input input-bordered input-sm sm:col-span-2" />
                                        <input v-model="form.address_2" type="text" placeholder="Apartment, suite, etc. (optional)" class="input input-bordered input-sm sm:col-span-2" />
                                        <input v-model="form.city" type="text" required placeholder="City" class="input input-bordered input-sm" />
                                        <input v-model="form.province" type="text" placeholder="State / Province" class="input input-bordered input-sm" />
                                        <input v-model="form.postal_code" type="text" required placeholder="Postal code" class="input input-bordered input-sm" />
                                        <select v-model="form.country_code" class="select select-bordered select-sm">
                                            <option v-for="c in regionCountries" :key="c.iso_2" :value="c.iso_2">{{ c.display_name || c.iso_2.toUpperCase() }}</option>
                                        </select>
                                        <input v-model="form.phone" type="text" placeholder="Phone (optional)" class="input input-bordered input-sm sm:col-span-2" />
                                        <label class="label cursor-pointer justify-start gap-2 sm:col-span-2 p-0 pt-1">
                                            <input type="checkbox" v-model="sameAsBilling" class="checkbox checkbox-xs checkbox-primary" />
                                            <span class="label-text text-xs">Billing address same as shipping address</span>
                                        </label>
                                        <div v-if="!sameAsBilling" class="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-base-content/10">
                                            <div class="sm:col-span-2 text-xs font-semibold uppercase opacity-70">Billing Address</div>
                                            <input v-model="billingForm.first_name" type="text" required placeholder="First name" class="input input-bordered input-sm" />
                                            <input v-model="billingForm.last_name" type="text" required placeholder="Last name" class="input input-bordered input-sm" />
                                            <input v-model="billingForm.company" type="text" placeholder="Company (optional)" class="input input-bordered input-sm sm:col-span-2" />
                                            <input v-model="billingForm.address_1" type="text" required placeholder="Street address" class="input input-bordered input-sm sm:col-span-2" />
                                            <input v-model="billingForm.address_2" type="text" placeholder="Apartment, suite, etc." class="input input-bordered input-sm sm:col-span-2" />
                                            <input v-model="billingForm.city" type="text" required placeholder="City" class="input input-bordered input-sm" />
                                            <input v-model="billingForm.province" type="text" placeholder="State / Province" class="input input-bordered input-sm" />
                                            <input v-model="billingForm.postal_code" type="text" required placeholder="Postal code" class="input input-bordered input-sm" />
                                            <select v-model="billingForm.country_code" class="select select-bordered select-sm">
                                                <option v-for="c in regionCountries" :key="c.iso_2" :value="c.iso_2">{{ c.display_name || c.iso_2.toUpperCase() }}</option>
                                            </select>
                                        </div>
                                        <button type="submit" class="btn btn-primary btn-sm sm:col-span-2 mt-2" :disabled="submitting">Continue to Delivery</button>
                                    </form>
                                </div>
                                <div v-else class="text-sm opacity-80">
                                    {{ form.first_name }} {{ form.last_name }} &middot; {{ form.address_1 }}, {{ form.city }} {{ form.postal_code }} ({{ form.email }})
                                </div>
                            </div>

                            <div class="glass-card p-6 rounded-2xl border border-base-content/10">
                                <div class="flex items-center justify-between mb-4">
                                    <h2 class="text-lg font-bold inline-flex items-center gap-2">
                                        <AppIcon name="truck" icon-class="w-5 h-5 text-accent" />
                                        2. Delivery Method
                                    </h2>
                                    <button v-if="step > 2" type="button" class="btn btn-xs btn-ghost" @click="setStep(2)">Edit</button>
                                </div>
                                <div v-if="step === 2" class="space-y-3">
                                    <label
                                        v-for="opt in shippingOptions"
                                        :key="opt.id"
                                        class="flex items-center justify-between p-3 rounded-xl border border-base-content/15 cursor-pointer hover:border-accent"
                                    >
                                        <div class="flex items-center gap-3">
                                            <input type="radio" name="shipping" :value="opt.id" v-model="selectedShipping" class="radio radio-primary radio-sm" />
                                            <span class="text-sm font-medium">{{ opt.name }}</span>
                                        </div>
                                        <span class="font-semibold text-sm">{{ opt.formatted_amount }}</span>
                                    </label>
                                    <button type="button" class="btn btn-primary btn-sm w-full" :disabled="submitting" @click="saveShipping">Continue to Payment</button>
                                </div>
                            </div>

                            <div class="glass-card p-6 rounded-2xl border border-base-content/10">
                                <div class="flex items-center justify-between mb-4">
                                    <h2 class="text-lg font-bold inline-flex items-center gap-2">
                                        <AppIcon name="credit-card" icon-class="w-5 h-5 text-accent" />
                                        3. Payment
                                    </h2>
                                    <button v-if="step > 3" type="button" class="btn btn-xs btn-ghost" @click="setStep(3)">Edit</button>
                                </div>
                                <div v-if="step === 3" class="space-y-4">
                                    <div v-if="(store.cart.value.total || 0) === 0" class="alert alert-info text-xs">
                                        No payment required (order total is zero).
                                    </div>
                                    <template v-else>
                                        <label
                                            v-for="prov in paymentProviders"
                                            :key="prov.id"
                                            class="flex items-center gap-3 p-3 rounded-xl border border-base-content/15 cursor-pointer"
                                        >
                                            <input type="radio" name="payment" :value="prov.id" v-model="selectedPayment" class="radio radio-primary radio-sm" />
                                            <span class="text-sm font-medium">{{ prov.title || (prov.id === 'pp_stripe_stripe' ? 'Credit Card (Stripe Test Mode)' : 'Manual / Test Payment') }}</span>
                                        </label>
                                    </template>
                                    <button type="button" class="btn btn-primary btn-sm w-full" :disabled="submitting" @click="savePayment">Continue to Review</button>
                                </div>
                            </div>

                            <div class="glass-card p-6 rounded-2xl border border-base-content/10">
                                <h2 class="text-lg font-bold inline-flex items-center gap-2 mb-4">
                                    <AppIcon name="check" icon-class="w-5 h-5 text-accent" />
                                    4. Review &amp; Place Order
                                </h2>
                                <div v-if="step === 4" class="space-y-4">
                                    <div v-if="isLiveStripe" id="stripe-payment-element" class="p-3 rounded-xl border border-base-content/15 bg-base-100"></div>
                                    <div v-if="isLiveAdyen" id="adyen-dropin-container" class="p-3 rounded-xl border border-base-content/15 bg-base-100"></div>
                                    <p class="text-xs opacity-75">
                                        By clicking Place Order, you agree to our <router-link to="/terms" class="link">Terms of Service</router-link> and <router-link to="/privacy" class="link">Privacy Policy</router-link>.
                                    </p>
                                    <label class="label cursor-pointer justify-start gap-2 p-0">
                                        <input type="checkbox" v-model="acceptedTerms" class="checkbox checkbox-xs checkbox-primary" />
                                        <span class="label-text text-xs">I confirm my order details are correct</span>
                                    </label>
                                    <button v-if="!isLiveAdyen" type="button" class="btn btn-primary w-full" :disabled="submitting || !acceptedTerms" @click="placeOrder">
                                        <span v-if="submitting" class="loading loading-spinner loading-sm"></span>
                                        <span v-else>{{ store.t('place_order', 'Place Order') }} ({{ store.cart.value.formatted_total }})</span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        <div class="glass-card p-6 rounded-2xl border border-base-content/10 h-fit space-y-4">
                            <h2 class="text-lg font-bold">In Your Cart</h2>
                            <div v-for="item in store.cart.value.items" :key="item.id" class="flex justify-between text-xs">
                                <span>{{ item.quantity }}x {{ item.product_title }} ({{ item.variant_title }})</span>
                                <span class="font-semibold">{{ item.formatted_total }}</span>
                            </div>
                            <PromoCodeForm :cart="store.cart.value" />
                            <CartTotals :cart="store.cart.value" />
                        </div>
                    </div>
                </section>
            `,
        };

        const OrderConfirmedView = {
            name: 'OrderConfirmedView',
            components: { AppIcon },
            setup() {
                const route = useRoute();
                const order = ref(null);
                const loading = ref(true);
                const transferEmail = ref('');
                const transferLink = ref('');
                const transferError = ref('');

                onMounted(async () => {
                    const init = storeClient.consumeInitial('order-confirmed');
                    if (init && init.order) {
                        order.value = init.order;
                        loading.value = false;
                        return;
                    }
                    try {
                        const res = await storeClient.fetchOrder(route.params.id);
                        order.value = res.order;
                    } finally {
                        loading.value = false;
                    }
                });

                async function requestTransfer() {
                    transferError.value = '';
                    try {
                        const res = await storeClient.orderAction(order.value.id, 'request_transfer', {
                            email: transferEmail.value,
                        });
                        order.value = res.order;
                        transferLink.value = res.transfer_url;
                        storeState.showToast('Transfer link created');
                    } catch (err) {
                        transferError.value = err?.message || 'Transfer request failed';
                    }
                }

                return { order, loading, transferEmail, transferLink, transferError, requestTransfer };
            },
            template: `
                <section class="max-w-4xl mx-auto px-4 md:px-8 py-10 not-prose">
                    <div v-if="loading" class="skeleton h-64 rounded-2xl"></div>
                    <div v-else-if="!order" class="glass-card p-10 rounded-2xl text-center">
                        <h1 class="text-2xl font-bold mb-2">Order Not Found</h1>
                        <router-link to="/store" class="btn btn-primary btn-sm no-underline">Back to Store</router-link>
                    </div>
                    <div v-else class="glass-card p-6 md:p-8 rounded-2xl border border-base-content/10 space-y-6">
                        <div class="flex items-center gap-3 text-success">
                            <AppIcon name="check" icon-class="w-7 h-7" />
                            <div>
                                <div class="text-xs uppercase tracking-wider opacity-75">Thank you for your order!</div>
                                <h1 class="text-2xl md:text-3xl font-bold text-base-content">Order #{{ order.display_id }} Confirmed</h1>
                            </div>
                        </div>
                        <p class="text-sm opacity-80">Confirmation sent to <strong>{{ order.email }}</strong>.</p>
                        <div class="divide-y divide-base-content/10 border-y border-base-content/10">
                            <div v-for="item in order.items" :key="item.id" class="py-3 flex justify-between text-sm">
                                <span>{{ item.quantity }}x {{ item.product_title }} ({{ item.variant_title }})</span>
                                <span class="font-semibold">{{ item.formatted_total }}</span>
                            </div>
                        </div>
                        <div class="flex justify-between text-base font-bold">
                            <span>Total Paid</span>
                            <span class="text-accent">{{ order.formatted_total }}</span>
                        </div>

                        <div class="p-4 rounded-xl bg-base-200/50 border border-base-content/10 space-y-2">
                            <div class="text-xs font-semibold uppercase opacity-75">Transfer Order Ownership</div>
                            <form @submit.prevent="requestTransfer" class="join w-full max-w-md">
                                <input v-model="transferEmail" type="email" required placeholder="Recipient email" class="input input-bordered input-sm join-item flex-1" />
                                <button type="submit" class="btn btn-sm btn-outline join-item">Request Transfer</button>
                            </form>
                            <p v-if="transferError" class="text-xs text-error">{{ transferError }}</p>
                            <p v-if="transferLink" class="text-xs">
                                Transfer link: <router-link :to="transferLink" class="link link-accent">{{ transferLink }}</router-link>
                            </p>
                        </div>

                        <div class="flex flex-wrap gap-3">
                            <router-link to="/store" class="btn btn-primary btn-sm no-underline">Continue Shopping</router-link>
                            <router-link :to="'/order/' + order.id + '/transfer/' + order.transfer_token" class="btn btn-outline btn-sm no-underline">Manage Transfer</router-link>
                        </div>
                    </div>
                </section>
            `,
        };

        const OrderTransferView = {
            name: 'OrderTransferView',
            setup() {
                const route = useRoute();
                const order = ref(null);
                const statusMsg = ref('');
                const errorMsg = ref('');
                const pending = ref(false);

                onMounted(async () => {
                    const init = storeClient.consumeInitial('order-transfer');
                    if (init) {
                        if (init.order) order.value = init.order;
                        if (init.error) errorMsg.value = init.error;
                        else if (init.action === 'accept') statusMsg.value = 'Order transfer accepted!';
                        else if (init.action === 'decline') statusMsg.value = 'Order transfer declined.';
                    } else {
                        const res = await storeClient.fetchOrder(route.params.id).catch(() => null);
                        if (res?.order) order.value = res.order;
                        else errorMsg.value = 'Order not found';
                    }
                });

                async function respond(action) {
                    errorMsg.value = '';
                    pending.value = true;
                    try {
                        const res = await storeClient.orderAction(route.params.id, action, {
                            token: route.params.token,
                            email: storeState.customer.value?.email,
                        });
                        order.value = res.order;
                        statusMsg.value = action === 'accept_transfer' ? 'Order transfer accepted!' : 'Order transfer declined.';
                    } catch (err) {
                        errorMsg.value = err?.message || 'Unable to process order transfer';
                    } finally {
                        pending.value = false;
                    }
                }

                return { order, statusMsg, errorMsg, pending, respond };
            },
            template: `
                <section class="max-w-2xl mx-auto px-4 py-12 not-prose">
                    <div class="glass-card p-8 rounded-2xl border border-base-content/10 space-y-4">
                        <h1 class="text-2xl font-bold">Order Transfer</h1>
                        <p v-if="order" class="text-sm opacity-80">Order #{{ order.display_id }} &middot; Status: {{ order.transfer_status }}</p>
                        <div v-if="errorMsg" class="alert alert-error text-sm">{{ errorMsg }}</div>
                        <div v-if="statusMsg" class="alert alert-info text-sm">{{ statusMsg }}</div>
                        <div v-if="order && order.transfer_status !== 'accepted' && order.transfer_status !== 'declined'" class="flex gap-3">
                            <button type="button" class="btn btn-primary btn-sm" :disabled="pending" @click="respond('accept_transfer')">Accept Transfer</button>
                            <button type="button" class="btn btn-outline btn-sm" :disabled="pending" @click="respond('decline_transfer')">Decline</button>
                        </div>
                    </div>
                </section>
            `,
        };

        const AccountView = {
            name: 'AccountView',
            components: { AppIcon },
            props: {
                initialTab: { type: String, default: 'profile' },
            },
            setup(props) {
                const route = useRoute();
                const authMode = ref('login');
                const tab = ref(props.initialTab || 'overview');
                const orders = ref([]);
                const error = ref('');
                const verificationBanner = ref('');
                const editingAddrId = ref('');
                const transferOrderId = ref('');
                const transferEmail = ref('');
                const transferResult = ref('');
                const loginForm = ref({ email: 'demo@pocketstore.example', password: 'password123', first_name: '', last_name: '' });
                const profileForm = ref({ first_name: '', last_name: '', phone: '', old_password: '', password: '' });
                const addrForm = ref({
                    first_name: '',
                    last_name: '',
                    company: '',
                    address_1: '',
                    address_2: '',
                    city: '',
                    province: '',
                    postal_code: '',
                    country_code: 'us',
                    phone: '',
                    is_default_shipping: false,
                    is_default_billing: false,
                });

                function resetAddrForm() {
                    addrForm.value = {
                        first_name: '',
                        last_name: '',
                        company: '',
                        address_1: '',
                        address_2: '',
                        city: '',
                        province: '',
                        postal_code: '',
                        country_code: 'us',
                        phone: '',
                        is_default_shipping: false,
                        is_default_billing: false,
                    };
                }

                function syncProfileForm() {
                    if (!storeState.customer.value) return;
                    profileForm.value.first_name = storeState.customer.value.first_name || '';
                    profileForm.value.last_name = storeState.customer.value.last_name || '';
                    profileForm.value.phone = storeState.customer.value.phone || '';
                    profileForm.value.old_password = '';
                    profileForm.value.password = '';
                }

                onMounted(async () => {
                    const init = storeClient.consumeInitial('account');
                    if (init) {
                        storeState.syncFromPayload(init);
                        orders.value = init.orders || [];
                    } else {
                        const res = await storeClient.fetchAccount();
                        storeState.syncFromPayload(res);
                        orders.value = res.orders || [];
                    }
                    syncProfileForm();
                });

                watch(() => route.path, (p) => {
                    if (p.includes('/addresses')) tab.value = 'addresses';
                    else if (p.includes('/orders')) tab.value = 'orders';
                    else if (p.includes('/profile')) tab.value = 'profile';
                    else tab.value = 'overview';
                });

                async function submitAuth() {
                    error.value = '';
                    verificationBanner.value = '';
                    try {
                        const res = await storeClient.accountAction(authMode.value, loginForm.value);
                        if (res.verification_required) {
                            verificationBanner.value = 'Please verify your email address before signing in.';
                            return;
                        }
                        storeState.syncFromPayload(res);
                        orders.value = res.orders || [];
                        syncProfileForm();
                        storeState.showToast(authMode.value === 'login' ? 'Signed in' : 'Account created');
                    } catch (err) {
                        if (err?.data?.code === 'verification_required') {
                            verificationBanner.value = err.message;
                        } else {
                            error.value = err?.message || 'Authentication failed';
                        }
                    }
                }

                async function saveProfile() {
                    error.value = '';
                    try {
                        const payload = { ...profileForm.value };
                        if (!payload.password) delete payload.old_password;
                        const res = await storeClient.accountAction('update_profile', payload);
                        storeState.syncFromPayload(res);
                        syncProfileForm();
                        storeState.showToast('Profile updated');
                    } catch (err) {
                        error.value = err?.message || 'Failed to update profile';
                    }
                }

                async function logout() {
                    const res = await storeClient.accountAction('logout', {});
                    storeState.syncFromPayload(res);
                    orders.value = [];
                }

                function startEditAddress(addr) {
                    editingAddrId.value = addr.id;
                    addrForm.value = {
                        first_name: addr.first_name || '',
                        last_name: addr.last_name || '',
                        company: addr.company || '',
                        address_1: addr.address_1 || '',
                        address_2: addr.address_2 || '',
                        city: addr.city || '',
                        province: addr.province || '',
                        postal_code: addr.postal_code || '',
                        country_code: addr.country_code || 'us',
                        phone: addr.phone || '',
                        is_default_shipping: Boolean(addr.is_default_shipping),
                        is_default_billing: Boolean(addr.is_default_billing),
                    };
                }

                async function saveAddress() {
                    error.value = '';
                    try {
                        if (editingAddrId.value) {
                            const res = await storeClient.accountAction('update_address', {
                                address_id: editingAddrId.value,
                                ...addrForm.value,
                            });
                            storeState.syncFromPayload(res);
                            editingAddrId.value = '';
                            storeState.showToast('Address updated');
                        } else {
                            const res = await storeClient.accountAction('add_address', addrForm.value);
                            storeState.syncFromPayload(res);
                            storeState.showToast('Address added');
                        }
                        resetAddrForm();
                    } catch (err) {
                        error.value = err?.message || 'Failed to save address';
                    }
                }

                async function deleteAddress(id) {
                    error.value = '';
                    try {
                        const res = await storeClient.accountAction('delete_address', { address_id: id });
                        storeState.syncFromPayload(res);
                    } catch (err) {
                        error.value = err?.message || 'Failed to delete address';
                    }
                }

                async function submitTransferRequest() {
                    error.value = '';
                    transferResult.value = '';
                    try {
                        const res = await storeClient.orderAction(transferOrderId.value.trim(), 'request_transfer', {
                            email: transferEmail.value.trim(),
                        });
                        transferResult.value = res.transfer_url || 'Transfer requested';
                        storeState.showToast('Order transfer requested');
                    } catch (err) {
                        error.value = err?.message || 'Failed to request order transfer';
                    }
                }

                return {
                    store: storeState,
                    authMode,
                    tab,
                    orders,
                    error,
                    verificationBanner,
                    editingAddrId,
                    transferOrderId,
                    transferEmail,
                    transferResult,
                    loginForm,
                    profileForm,
                    addrForm,
                    resetAddrForm,
                    submitAuth,
                    saveProfile,
                    logout,
                    startEditAddress,
                    saveAddress,
                    deleteAddress,
                    submitTransferRequest,
                };
            },
            template: `
                <section class="max-w-5xl mx-auto px-4 md:px-8 py-10 not-prose">
                    <div v-if="!store.customer.value" class="max-w-md mx-auto glass-card p-6 md:p-8 rounded-2xl border border-base-content/10 space-y-4">
                        <div class="tabs tabs-boxed">
                            <a class="tab" :class="{ 'tab-active': authMode === 'login' }" @click="authMode = 'login'">Sign In</a>
                            <a class="tab" :class="{ 'tab-active': authMode === 'register' }" @click="authMode = 'register'">Register</a>
                        </div>
                        <div v-if="verificationBanner" class="alert alert-info text-xs">{{ verificationBanner }}</div>
                        <div v-if="error" class="alert alert-error text-xs">{{ error }}</div>
                        <form @submit.prevent="submitAuth" class="space-y-3">
                            <div v-if="authMode === 'register'" class="grid grid-cols-2 gap-2">
                                <input v-model="loginForm.first_name" type="text" required placeholder="First name" class="input input-bordered input-sm" />
                                <input v-model="loginForm.last_name" type="text" required placeholder="Last name" class="input input-bordered input-sm" />
                            </div>
                            <input v-model="loginForm.email" type="email" required placeholder="Email" class="input input-bordered input-sm w-full" />
                            <input v-model="loginForm.password" type="password" required placeholder="Password" class="input input-bordered input-sm w-full" />
                            <button type="submit" class="btn btn-primary btn-sm w-full">{{ authMode === 'login' ? 'Sign In' : 'Create Account' }}</button>
                        </form>
                        <p class="text-xs opacity-65">Demo account prefilled: demo@pocketstore.example / password123</p>
                        <div v-if="authMode === 'login'" class="text-right">
                            <router-link to="/account/forgot-password" class="link link-hover text-xs opacity-75">Forgot password?</router-link>
                        </div>
                    </div>

                    <div v-else class="space-y-6">
                        <div class="flex flex-wrap items-center justify-between gap-4">
                            <div>
                                <h1 class="text-3xl font-bold">Welcome, {{ store.customer.value.first_name || store.customer.value.email }}</h1>
                                <p class="text-sm opacity-70">{{ store.customer.value.email }}</p>
                            </div>
                            <button type="button" class="btn btn-outline btn-sm gap-1.5" @click="logout">
                                <AppIcon name="log-out" icon-class="w-4 h-4" />
                                Sign Out
                            </button>
                        </div>

                        <div v-if="error" class="alert alert-error text-xs">{{ error }}</div>

                        <div class="tabs tabs-boxed w-fit">
                            <a class="tab" :class="{ 'tab-active': tab === 'overview' }" @click="tab = 'overview'">Overview</a>
                            <a class="tab" :class="{ 'tab-active': tab === 'profile' }" @click="tab = 'profile'">Profile</a>
                            <a class="tab" :class="{ 'tab-active': tab === 'addresses' }" @click="tab = 'addresses'">Addresses</a>
                            <a class="tab" :class="{ 'tab-active': tab === 'orders' }" @click="tab = 'orders'">Orders ({{ orders.length }})</a>
                        </div>

                        <div v-if="tab === 'overview'" class="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div class="glass-card p-6 rounded-2xl border border-base-content/10 space-y-2">
                                <h2 class="font-bold text-base">Account Overview</h2>
                                <p class="text-sm opacity-80">{{ store.customer.value.first_name }} {{ store.customer.value.last_name }}</p>
                                <p class="text-xs opacity-65">{{ store.customer.value.email }} &middot; {{ (store.customer.value.addresses || []).length }} saved addresses</p>
                            </div>
                            <form @submit.prevent="submitTransferRequest" class="glass-card p-6 rounded-2xl border border-base-content/10 space-y-3">
                                <h2 class="font-bold text-base">Request Order Transfer</h2>
                                <input v-model="transferOrderId" type="text" required placeholder="Order ID (e.g. order_1001)" class="input input-bordered input-sm w-full" />
                                <input v-model="transferEmail" type="email" required placeholder="Recipient email" class="input input-bordered input-sm w-full" />
                                <button type="submit" class="btn btn-outline btn-sm">Request Transfer</button>
                                <p v-if="transferResult" class="text-xs text-success break-all">Transfer URL: {{ transferResult }}</p>
                            </form>
                        </div>

                        <div v-if="tab === 'profile'" class="glass-card p-6 rounded-2xl border border-base-content/10 max-w-lg space-y-4">
                            <h2 class="font-bold text-base">Edit Profile</h2>
                            <form @submit.prevent="saveProfile" class="space-y-3">
                                <div class="grid grid-cols-2 gap-2">
                                    <input v-model="profileForm.first_name" type="text" placeholder="First name" class="input input-bordered input-sm" />
                                    <input v-model="profileForm.last_name" type="text" placeholder="Last name" class="input input-bordered input-sm" />
                                </div>
                                <input v-model="profileForm.phone" type="text" placeholder="Phone" class="input input-bordered input-sm w-full" />
                                <input v-model="profileForm.old_password" type="password" placeholder="Current password (if changing)" class="input input-bordered input-sm w-full" />
                                <input v-model="profileForm.password" type="password" placeholder="New password (optional)" class="input input-bordered input-sm w-full" />
                                <button type="submit" class="btn btn-primary btn-sm">Save Profile</button>
                            </form>
                        </div>

                        <div v-if="tab === 'addresses'" class="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div class="space-y-3">
                                <div v-for="addr in (store.customer.value.addresses || [])" :key="addr.id" class="glass-card p-4 rounded-xl border border-base-content/10 flex justify-between items-start text-sm">
                                    <div>
                                        <div class="font-semibold">{{ addr.first_name }} {{ addr.last_name }} <span v-if="addr.company" class="opacity-65">({{ addr.company }})</span></div>
                                        <div>{{ addr.address_1 }} <span v-if="addr.address_2">{{ addr.address_2 }}</span></div>
                                        <div class="opacity-70">{{ addr.city }}, {{ addr.province }} {{ addr.postal_code }} ({{ addr.country_code.toUpperCase() }})</div>
                                        <div class="flex gap-1 mt-1">
                                            <span v-if="addr.is_default_shipping" class="badge badge-xs badge-primary">Default Shipping</span>
                                            <span v-if="addr.is_default_billing" class="badge badge-xs badge-secondary">Default Billing</span>
                                        </div>
                                    </div>
                                    <div class="flex gap-1">
                                        <button type="button" class="btn btn-ghost btn-xs" @click="startEditAddress(addr)">Edit</button>
                                        <button type="button" class="btn btn-ghost btn-xs text-error" @click="deleteAddress(addr.id)">Delete</button>
                                    </div>
                                </div>
                            </div>
                            <form @submit.prevent="saveAddress" class="glass-card p-5 rounded-xl border border-base-content/10 space-y-3 h-fit">
                                <div class="flex items-center justify-between">
                                    <h3 class="font-bold text-sm">{{ editingAddrId ? 'Edit Address' : 'Add New Address' }}</h3>
                                    <button v-if="editingAddrId" type="button" class="btn btn-ghost btn-xs" @click="editingAddrId = ''; resetAddrForm()">Cancel</button>
                                </div>
                                <div class="grid grid-cols-2 gap-2">
                                    <input v-model="addrForm.first_name" type="text" placeholder="First name" class="input input-bordered input-sm" />
                                    <input v-model="addrForm.last_name" type="text" placeholder="Last name" class="input input-bordered input-sm" />
                                </div>
                                <input v-model="addrForm.company" type="text" placeholder="Company (optional)" class="input input-bordered input-sm w-full" />
                                <input v-model="addrForm.address_1" type="text" required placeholder="Street address" class="input input-bordered input-sm w-full" />
                                <input v-model="addrForm.address_2" type="text" placeholder="Apt / Suite (optional)" class="input input-bordered input-sm w-full" />
                                <div class="grid grid-cols-2 gap-2">
                                    <input v-model="addrForm.city" type="text" required placeholder="City" class="input input-bordered input-sm" />
                                    <input v-model="addrForm.province" type="text" placeholder="State / Province" class="input input-bordered input-sm" />
                                </div>
                                <div class="grid grid-cols-2 gap-2">
                                    <input v-model="addrForm.postal_code" type="text" required placeholder="Postal code" class="input input-bordered input-sm" />
                                    <input v-model="addrForm.country_code" type="text" required placeholder="Country (us, ca, dk)" class="input input-bordered input-sm" />
                                </div>
                                <div class="flex gap-4 text-xs">
                                    <label class="label cursor-pointer gap-1.5 p-0">
                                        <input type="checkbox" v-model="addrForm.is_default_shipping" class="checkbox checkbox-xs" />
                                        <span>Default shipping</span>
                                    </label>
                                    <label class="label cursor-pointer gap-1.5 p-0">
                                        <input type="checkbox" v-model="addrForm.is_default_billing" class="checkbox checkbox-xs" />
                                        <span>Default billing</span>
                                    </label>
                                </div>
                                <button type="submit" class="btn btn-primary btn-sm w-full">{{ editingAddrId ? 'Update Address' : 'Save Address' }}</button>
                            </form>
                        </div>

                        <div v-if="tab === 'orders'" class="space-y-3">
                            <div v-if="!orders.length" class="glass-card p-8 rounded-xl text-center opacity-70">No orders yet.</div>
                            <div v-for="ord in orders" :key="ord.id" class="glass-card p-4 rounded-xl border border-base-content/10 flex justify-between items-center text-sm">
                                <div>
                                    <div class="font-bold">Order #{{ ord.display_id }}</div>
                                    <div class="text-xs opacity-65">{{ ord.items.length }} items &middot; {{ ord.status }}</div>
                                </div>
                                <div class="flex items-center gap-4">
                                    <span class="font-bold text-accent">{{ ord.formatted_total }}</span>
                                    <router-link :to="'/account/orders/details/' + ord.id" class="btn btn-xs btn-outline no-underline">View Details</router-link>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            `,
        };

        const AccountOrderDetailView = {
            name: 'AccountOrderDetailView',
            components: { AppIcon },
            setup() {
                const route = useRoute();
                const order = ref(null);
                const loading = ref(true);

                onMounted(async () => {
                    const init = storeClient.consumeInitial('account-order-detail');
                    if (init && init.order) {
                        order.value = init.order;
                        loading.value = false;
                        return;
                    }
                    try {
                        const res = await storeClient.fetchOrder(route.params.id);
                        order.value = res.order;
                    } finally {
                        loading.value = false;
                    }
                });

                return { order, loading };
            },
            template: `
                <section class="max-w-4xl mx-auto px-4 md:px-8 py-10 not-prose">
                    <div class="mb-4">
                        <router-link to="/account/orders" class="btn btn-ghost btn-xs gap-1 no-underline">
                            <AppIcon name="back" icon-class="w-4 h-4" />
                            Back to Orders
                        </router-link>
                    </div>
                    <div v-if="loading" class="skeleton h-64 rounded-2xl"></div>
                    <div v-else-if="!order" class="glass-card p-10 rounded-2xl text-center">
                        <h1 class="text-2xl font-bold mb-2">Order Not Found</h1>
                    </div>
                    <div v-else class="glass-card p-6 md:p-8 rounded-2xl border border-base-content/10 space-y-6">
                        <div class="flex flex-wrap justify-between items-start gap-4">
                            <div>
                                <h1 class="text-2xl font-bold">Order #{{ order.display_id }}</h1>
                                <p class="text-xs opacity-65">{{ order.email }} &middot; {{ order.created_at }}</p>
                            </div>
                            <div class="flex gap-2">
                                <span class="badge badge-outline badge-sm">{{ order.fulfillment_status }}</span>
                                <span class="badge badge-success badge-sm">{{ order.payment_status }}</span>
                            </div>
                        </div>

                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-base-200/40 p-4 rounded-xl">
                            <div v-if="order.shipping_address">
                                <div class="font-bold uppercase opacity-65 mb-1">Shipping Address</div>
                                <div>{{ order.shipping_address.first_name }} {{ order.shipping_address.last_name }}</div>
                                <div>{{ order.shipping_address.address_1 }}</div>
                                <div>{{ order.shipping_address.city }}, {{ order.shipping_address.postal_code }}</div>
                            </div>
                            <div v-if="order.billing_address">
                                <div class="font-bold uppercase opacity-65 mb-1">Billing Address</div>
                                <div>{{ order.billing_address.first_name }} {{ order.billing_address.last_name }}</div>
                                <div>{{ order.billing_address.address_1 }}</div>
                                <div>{{ order.billing_address.city }}, {{ order.billing_address.postal_code }}</div>
                            </div>
                        </div>

                        <div class="divide-y divide-base-content/10 border-y border-base-content/10">
                            <div v-for="item in order.items" :key="item.id" class="py-3 flex justify-between text-sm">
                                <span>{{ item.quantity }}x {{ item.product_title }} ({{ item.variant_title }})</span>
                                <span class="font-semibold">{{ item.formatted_total }}</span>
                            </div>
                        </div>

                        <div class="space-y-1 text-sm max-w-xs ml-auto">
                            <div class="flex justify-between opacity-75"><span>Subtotal</span><span>{{ order.formatted_subtotal }}</span></div>
                            <div v-if="order.discount_total > 0" class="flex justify-between text-success"><span>Discount</span><span>-{{ order.formatted_discount_total }}</span></div>
                            <div class="flex justify-between opacity-75"><span>Shipping</span><span>{{ order.formatted_shipping_total }}</span></div>
                            <div class="flex justify-between opacity-75"><span>Tax</span><span>{{ order.formatted_tax_total }}</span></div>
                            <div class="flex justify-between font-bold text-base pt-2 border-t border-base-content/10"><span>Total</span><span class="text-accent">{{ order.formatted_total }}</span></div>
                        </div>
                    </div>
                </section>
            `,
        };

        const VerifyAccountView = {
            name: 'VerifyAccountView',
            components: { AppIcon },
            setup() {
                const route = useRoute();
                const status = ref('verifying');
                const errorMsg = ref('');

                onMounted(async () => {
                    const init = storeClient.consumeInitial('verify-account');
                    const token = String(route.query.token || init?.token || '').trim();
                    if (!token) {
                        status.value = 'error';
                        errorMsg.value = 'Missing verification token.';
                        return;
                    }
                    try {
                        const res = await storeClient.accountAction('confirm_verification', { token });
                        storeState.syncFromPayload(res);
                        status.value = 'success';
                    } catch (err) {
                        status.value = 'error';
                        errorMsg.value = err?.message || 'Verification failed or link has expired.';
                    }
                });

                return { status, errorMsg };
            },
            template: `
                <section class="max-w-xl mx-auto px-4 py-12 not-prose">
                    <div class="glass-card p-8 rounded-2xl border border-base-content/10 text-center space-y-4">
                        <template v-if="status === 'verifying'">
                            <span class="loading loading-spinner loading-lg text-accent mx-auto"></span>
                            <h1 class="text-2xl font-bold">Verifying Account...</h1>
                            <p class="text-sm opacity-75">Please wait while we confirm your email address.</p>
                        </template>
                        <template v-else-if="status === 'error'">
                            <h1 class="text-2xl font-bold text-error">Verification Failed</h1>
                            <p class="text-sm opacity-75">{{ errorMsg }}</p>
                            <router-link to="/account" class="btn btn-outline btn-sm no-underline">Back to Account</router-link>
                        </template>
                        <template v-else>
                            <AppIcon name="check" icon-class="w-10 h-10 text-success mx-auto" />
                            <h1 class="text-2xl font-bold">Account Verified</h1>
                            <p class="text-sm opacity-75">Your email address has been verified. You can now manage your orders.</p>
                            <router-link to="/account" class="btn btn-primary btn-sm no-underline">Go to Account</router-link>
                        </template>
                    </div>
                </section>
            `,
        };

        const ForgotPasswordView = {
            name: 'ForgotPasswordView',
            setup() {
                const email = ref('');
                const sent = ref(false);
                const resetUrl = ref('');
                const errorMsg = ref('');
                const submitting = ref(false);

                async function submit() {
                    errorMsg.value = '';
                    submitting.value = true;
                    try {
                        const res = await storeClient.accountAction('forgot_password', { email: email.value });
                        sent.value = true;
                        resetUrl.value = res.reset_url || '';
                    } catch (err) {
                        errorMsg.value = err?.message || 'Failed to request password reset';
                    } finally {
                        submitting.value = false;
                    }
                }
                return { email, sent, resetUrl, errorMsg, submitting, submit };
            },
            template: `
                <section class="max-w-md mx-auto px-4 py-12 not-prose">
                    <div class="glass-card p-6 md:p-8 rounded-2xl border border-base-content/10 space-y-4">
                        <h1 class="text-2xl font-bold">Forgot Password</h1>
                        <p class="text-sm opacity-75">Enter your email address and we will send you a link to reset your password.</p>
                        <div v-if="errorMsg" class="alert alert-error text-xs">{{ errorMsg }}</div>
                        <div v-if="sent" class="alert alert-success text-xs flex flex-col items-start gap-1">
                            <span>If an account exists for that email, a reset link has been generated.</span>
                            <router-link v-if="resetUrl" :to="resetUrl" class="link font-mono underline">Reset Password Now</router-link>
                        </div>
                        <form v-else @submit.prevent="submit" class="space-y-3">
                            <input v-model="email" type="email" required placeholder="you@example.com" class="input input-bordered input-sm w-full" />
                            <button type="submit" class="btn btn-primary btn-sm w-full" :disabled="submitting">Send Reset Link</button>
                        </form>
                        <div class="text-center">
                            <router-link to="/account" class="link link-hover text-xs opacity-75">Back to Sign In</router-link>
                        </div>
                    </div>
                </section>
            `,
        };

        const ResetPasswordView = {
            name: 'ResetPasswordView',
            setup() {
                const route = useRoute();
                const token = ref(String(route.query.token || '').trim());
                const password = ref('');
                const confirmPassword = ref('');
                const done = ref(false);
                const errorMsg = ref('');
                const submitting = ref(false);

                async function submit() {
                    errorMsg.value = '';
                    if (password.value.length < 6) {
                        errorMsg.value = 'Password must be at least 6 characters.';
                        return;
                    }
                    if (password.value !== confirmPassword.value) {
                        errorMsg.value = 'Passwords do not match.';
                        return;
                    }
                    submitting.value = true;
                    try {
                        await storeClient.accountAction('reset_password', { token: token.value, password: password.value });
                        done.value = true;
                    } catch (err) {
                        errorMsg.value = err?.message || 'Reset failed or token expired.';
                    } finally {
                        submitting.value = false;
                    }
                }
                return { token, password, confirmPassword, done, errorMsg, submitting, submit };
            },
            template: `
                <section class="max-w-md mx-auto px-4 py-12 not-prose">
                    <div class="glass-card p-6 md:p-8 rounded-2xl border border-base-content/10 space-y-4">
                        <h1 class="text-2xl font-bold">Reset Password</h1>
                        <div v-if="errorMsg" class="alert alert-error text-xs">{{ errorMsg }}</div>
                        <div v-if="done" class="space-y-3">
                            <div class="alert alert-success text-xs">Your password has been updated.</div>
                            <router-link to="/account" class="btn btn-primary btn-sm w-full no-underline">Sign In</router-link>
                        </div>
                        <form v-else @submit.prevent="submit" class="space-y-3">
                            <input v-model="token" type="text" required placeholder="Reset Token" class="input input-bordered input-sm w-full font-mono" />
                            <input v-model="password" type="password" required placeholder="New Password (min 6 chars)" class="input input-bordered input-sm w-full" />
                            <input v-model="confirmPassword" type="password" required placeholder="Confirm New Password" class="input input-bordered input-sm w-full" />
                            <button type="submit" class="btn btn-primary btn-sm w-full" :disabled="submitting">Update Password</button>
                        </form>
                    </div>
                </section>
            `,
        };

        const routes = [
            { path: '/', name: 'home', component: HomeView },
            { path: '/store', name: 'store', component: CatalogView, props: { mode: 'store' } },
            { path: '/search', name: 'search', component: CatalogView, props: { mode: 'search' } },
            { path: '/collections/:handle', name: 'collection', component: CatalogView, props: { mode: 'collection' } },
            { path: '/categories/:handle', name: 'category', component: CatalogView, props: { mode: 'category' } },
            { path: '/products/:handle', name: 'product', component: ProductDetailView },
            { path: '/cart', name: 'cart', component: CartView },
            { path: '/checkout', name: 'checkout', component: CheckoutView },
            { path: '/order/:id/confirmed', name: 'order-confirmed', component: OrderConfirmedView },
            { path: '/order/:id/transfer/:token', name: 'order-transfer', component: OrderTransferView },
            { path: '/order/:id/transfer/:token/accept', name: 'order-transfer-accept', component: OrderTransferView },
            { path: '/order/:id/transfer/:token/decline', name: 'order-transfer-decline', component: OrderTransferView },
            { path: '/account', name: 'account', component: AccountView, props: { initialTab: 'overview' } },
            { path: '/account/profile', name: 'account-profile', component: AccountView, props: { initialTab: 'profile' } },
            { path: '/account/addresses', name: 'account-addresses', component: AccountView, props: { initialTab: 'addresses' } },
            { path: '/account/orders', name: 'account-orders', component: AccountView, props: { initialTab: 'orders' } },
            { path: '/account/orders/details/:id', name: 'account-order-detail', component: AccountOrderDetailView },
            { path: '/account/forgot-password', name: 'account-forgot-password', component: ForgotPasswordView },
            { path: '/account/reset-password', name: 'account-reset-password', component: ResetPasswordView },
            { path: '/verify-account', name: 'verify-account', component: VerifyAccountView },
            { path: '/shipping', name: 'shipping', component: StaticPageView, props: { pageKey: 'shipping' } },
            { path: '/returns', name: 'returns', component: StaticPageView, props: { pageKey: 'returns' } },
            { path: '/contact', name: 'contact', component: StaticPageView, props: { pageKey: 'contact' } },
            { path: '/faq', name: 'faq', component: StaticPageView, props: { pageKey: 'faq' } },
            { path: '/privacy', name: 'privacy', component: StaticPageView, props: { pageKey: 'privacy' } },
            { path: '/terms', name: 'terms', component: StaticPageView, props: { pageKey: 'terms' } },
            { path: '/:pathMatch(.*)*', name: 'notfound', component: NotFoundView },
        ];

        const router = createRouter({
            history: createWebHistory(),
            routes,
            scrollBehavior(_to, _from, savedPosition) {
                return savedPosition || { top: 0 };
            },
        });

        const RootApp = {
            name: 'RootApp',
            components: { SiteNavbar, SiteSidebar, SiteFooter, CartDrawer, ToastBanner, CartMismatchBanner, FreeShippingPopup },
            template: `
                <div class="flex min-h-screen flex-col">
                    <div class="drawer flex-1">
                        <input id="my-drawer-3" type="checkbox" class="drawer-toggle" aria-label="Toggle navigation drawer" />
                        <div class="drawer-content flex min-h-full flex-col">
                            <SiteNavbar />
                            <main id="main-content" tabindex="-1" class="prose max-w-none flex-1 pt-16">
                                <CartMismatchBanner />
                                <router-view />
                            </main>
                        </div>
                        <SiteSidebar />
                    </div>
                    <SiteFooter />
                    <CartDrawer />
                    <FreeShippingPopup />
                    <ToastBanner />
                </div>
            `,
        };

        const app = createApp(RootApp);
        app.provide('appConfig', appConfig);
        app.provide('storeState', storeState);
        app.provide('storeClient', storeClient);
        app.use(router);
        app.mount(mountEl);
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initApp);
        } else {
            initApp();
        }
    }
})();
