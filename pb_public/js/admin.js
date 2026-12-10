(function () {
    const { createApp, ref, reactive, computed, onMounted } = Vue;

    async function adminApi(path, options = {}) {
        const res = await fetch(path, {
            method: options.method || 'GET',
            headers: {
                'Content-Type': 'application/json',
                ...(options.headers || {}),
            },
            credentials: 'same-origin',
            body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const err = new Error(data.error || `Request failed (${res.status})`);
            err.status = res.status;
            throw err;
        }
        return data;
    }

    function fmtCurrency(amount, currency = 'usd') {
        const code = String(currency || 'usd').toUpperCase();
        try {
            return new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(Number(amount || 0));
        } catch (_) {
            return `${code} ${Number(amount || 0).toFixed(2)}`;
        }
    }

    function fmtDate(val) {
        if (!val) return '-';
        try {
            return new Date(val).toLocaleString();
        } catch (_) {
            return String(val);
        }
    }

    const AdminApp = {
        setup() {
            const rootEl = document.getElementById('medusa-admin-app');
            const siteName = rootEl?.dataset?.siteName || 'Pocket Store';

            const loading = ref(true);
            const authenticated = ref(false);
            const adminUser = ref(null);
            const loginForm = reactive({ email: '', password: '', error: '', submitting: false });

            const activeTab = ref('overview');
            const detailOrderId = ref('');
            const detailProductId = ref('');
            const toast = reactive({ message: '', type: 'success' });
            const busy = ref(false);

            const overview = ref({ metrics: {}, recent_orders: [], low_stock_variants: [] });
            const orders = ref([]);
            const orderSearch = ref('');
            const orderStatus = ref('all');
            const selectedOrder = ref(null);
            const trackingInput = ref('');
            const refundForm = reactive({ amount: '', reason_id: '', note: '' });
            const returnForm = reactive({ type: 'return', refund_amount: 0, reason_id: '', note: '', restock: true, items: [] });

            const draftOrders = ref([]);
            const editingDraftOrder = ref(null);
            const returnsList = ref([]);

            const products = ref([]);
            const productSearch = ref('');
            const editingProduct = ref(null);
            const optionGen = reactive({ names: 'Size,Color', values: 'S,M,L|Black,White' });

            const collections = ref([]);
            const editingCollection = ref(null);

            const categories = ref([]);
            const editingCategory = ref(null);

            const priceLists = ref([]);
            const editingPriceList = ref(null);

            const inventoryItems = ref([]);
            const reservations = ref([]);
            const stockLocations = ref([]);
            const editingInventory = ref(null);
            const editingReservation = ref(null);
            const editingLocation = ref(null);

            const customers = ref([]);
            const customerSearch = ref('');
            const selectedCustomer = ref(null);
            const editingCustomer = ref(null);
            const customerGroups = ref([]);
            const editingGroup = ref(null);

            const promotions = ref([]);
            const editingPromotion = ref(null);
            const campaigns = ref([]);
            const editingCampaign = ref(null);

            const regions = ref([]);
            const editingRegion = ref(null);

            const settingsData = ref({
                store: {},
                sales_channels: [],
                api_keys: [],
                tax_regions: [],
                shipping_profiles: [],
                shipping_options: [],
                return_reasons: [],
                refund_reasons: [],
                product_types: [],
                tags: [],
            });
            const settingsSubTab = ref('store');
            const editingTaxRegion = ref(null);
            const editingSalesChannel = ref(null);
            const editingShippingOption = ref(null);
            const editingApiKey = ref(null);
            const editingReason = ref(null);
            const editingTaxonomy = ref(null);
            const editingOrderAddress = ref(null);
            const adminUsers = ref([]);
            const newAdminUser = reactive({ email: '', password: '' });
            const auditLogs = ref([]);
            const profilePassword = reactive({ current_password: '', new_password: '', confirm_password: '' });

            const navGroups = [
                {
                    title: 'Commerce',
                    items: [
                        { id: 'overview', label: 'Overview', icon: '📊' },
                        { id: 'orders', label: 'Orders', icon: '📦' },
                        { id: 'draft-orders', label: 'Draft Orders', icon: '📝' },
                        { id: 'returns', label: 'Returns & Claims', icon: '↩️' },
                    ],
                },
                {
                    title: 'Catalog & Pricing',
                    items: [
                        { id: 'products', label: 'Products', icon: '🛍️' },
                        { id: 'collections', label: 'Collections', icon: '🗂️' },
                        { id: 'categories', label: 'Categories', icon: '🏷️' },
                        { id: 'price-lists', label: 'Price Lists', icon: '💲' },
                    ],
                },
                {
                    title: 'Inventory',
                    items: [
                        { id: 'inventory', label: 'Inventory Items', icon: '📋' },
                        { id: 'reservations', label: 'Reservations', icon: '🔒' },
                        { id: 'locations', label: 'Stock Locations', icon: '🏭' },
                    ],
                },
                {
                    title: 'Customers & Marketing',
                    items: [
                        { id: 'customers', label: 'Customers', icon: '👥' },
                        { id: 'customer-groups', label: 'Customer Groups', icon: '🧩' },
                        { id: 'promotions', label: 'Promotions', icon: '🎟️' },
                        { id: 'campaigns', label: 'Campaigns', icon: '📣' },
                    ],
                },
                {
                    title: 'Settings',
                    items: [
                        { id: 'regions', label: 'Regions & Policies', icon: '🌍' },
                        { id: 'settings', label: 'Store Settings', icon: '⚙️' },
                        { id: 'settings-users', label: 'Users', icon: '🛡️' },
                        { id: 'settings-workflows', label: 'Audit & Workflows', icon: '📜' },
                        { id: 'settings-profile', label: 'Profile', icon: '👤' },
                    ],
                },
            ];

            function showToast(message, type = 'success') {
                toast.message = message;
                toast.type = type;
                setTimeout(() => {
                    if (toast.message === message) toast.message = '';
                }, 3500);
            }

            function toggleTheme() {
                const html = document.documentElement;
                const current = html.getAttribute('data-theme') === 'nord' ? 'nord' : 'dark';
                const next = current === 'dark' ? 'nord' : 'dark';
                html.setAttribute('data-theme', next);
                html.classList.toggle('dark', next === 'dark');
                try {
                    localStorage.setItem('theme', next);
                    document.cookie = 'theme=' + next + '; path=/; max-age=31536000; SameSite=Lax';
                } catch (_) {}
            }

            function syncUrl(tab, subId = '') {
                try {
                    let path = '/admin';
                    if (tab === 'order-detail' && subId) path = '/admin/orders/' + subId;
                    else if (tab === 'product-detail' && subId) path = '/admin/products/' + subId;
                    else if (tab === 'settings-users') path = '/admin/settings/users';
                    else if (tab === 'settings-workflows') path = '/admin/settings/workflows';
                    else if (tab === 'settings-profile') path = '/admin/settings/profile';
                    else if (tab && tab !== 'overview') path = '/admin/' + tab;
                    if (window.location.pathname !== path) {
                        window.history.pushState({ tab, subId }, '', path);
                    }
                } catch (_) {}
            }

            function parsePath() {
                const p = String(window.location.pathname || '/admin').replace(/^\/admin\/?/, '');
                if (!p) return { tab: 'overview', subId: '' };
                const parts = p.split('/').filter(Boolean);
                if (parts[0] === 'orders' && parts[1]) return { tab: 'order-detail', subId: parts[1] };
                if (parts[0] === 'products' && parts[1]) return { tab: 'product-detail', subId: parts[1] };
                if (parts[0] === 'settings' && parts[1] === 'users') return { tab: 'settings-users', subId: '' };
                if (parts[0] === 'settings' && parts[1] === 'workflows') return { tab: 'settings-workflows', subId: '' };
                if (parts[0] === 'settings' && parts[1] === 'profile') return { tab: 'settings-profile', subId: '' };
                return { tab: parts[0] || 'overview', subId: parts[1] || '' };
            }

            async function checkAuth() {
                loading.value = true;
                try {
                    const res = await adminApi('/api/admin/auth');
                    authenticated.value = Boolean(res.authenticated);
                    adminUser.value = res.admin || null;
                    if (authenticated.value) {
                        const parsed = parsePath();
                        activeTab.value = parsed.tab;
                        if (parsed.tab === 'order-detail') detailOrderId.value = parsed.subId;
                        if (parsed.tab === 'product-detail') detailProductId.value = parsed.subId;
                        await loadTabData(activeTab.value);
                    }
                } catch (_) {
                    authenticated.value = false;
                } finally {
                    loading.value = false;
                }
            }

            async function handleLogin() {
                loginForm.error = '';
                loginForm.submitting = true;
                try {
                    const res = await adminApi('/api/admin/auth', {
                        method: 'POST',
                        body: { action: 'login', email: loginForm.email, password: loginForm.password },
                    });
                    authenticated.value = Boolean(res.authenticated);
                    adminUser.value = res.admin || null;
                    loginForm.password = '';
                    await loadTabData(activeTab.value);
                    showToast('Signed in to Medusa Admin Portal');
                } catch (err) {
                    loginForm.error = err.message || 'Sign in failed';
                } finally {
                    loginForm.submitting = false;
                }
            }

            async function handleLogout() {
                await adminApi('/api/admin/auth', { method: 'DELETE' }).catch(() => {});
                authenticated.value = false;
                adminUser.value = null;
            }

            async function switchTab(tab, subId = '') {
                activeTab.value = tab;
                if (tab === 'order-detail') detailOrderId.value = subId;
                if (tab === 'product-detail') detailProductId.value = subId;
                syncUrl(tab, subId);
                await loadTabData(tab);
            }

            async function loadTabData(tab) {
                busy.value = true;
                try {
                    if (tab === 'overview') {
                        overview.value = await adminApi('/api/admin/overview');
                    } else if (tab === 'orders') {
                        const qs = new URLSearchParams({ q: orderSearch.value, status: orderStatus.value });
                        const res = await adminApi('/api/admin/orders?' + qs.toString());
                        orders.value = res.orders || [];
                    } else if (tab === 'order-detail' && detailOrderId.value) {
                        const [ordRes, setRes] = await Promise.all([
                            adminApi('/api/admin/orders?id=' + encodeURIComponent(detailOrderId.value)),
                            adminApi('/api/admin/settings'),
                        ]);
                        selectedOrder.value = ordRes.order;
                        trackingInput.value = ordRes.order?.metadata?.tracking_number || '';
                        refundForm.amount = String(ordRes.order?.total || 0);
                        settingsData.value = setRes;
                    } else if (tab === 'draft-orders') {
                        const [dRes, pRes, rRes] = await Promise.all([
                            adminApi('/api/admin/draft-orders'),
                            adminApi('/api/admin/products'),
                            adminApi('/api/admin/regions'),
                        ]);
                        draftOrders.value = dRes.draft_orders || [];
                        products.value = pRes.products || [];
                        regions.value = rRes.regions || [];
                    } else if (tab === 'returns') {
                        const res = await adminApi('/api/admin/returns');
                        returnsList.value = res.returns || [];
                    } else if (tab === 'products') {
                        const qs = new URLSearchParams({ q: productSearch.value });
                        const [prodRes, colRes, catRes] = await Promise.all([
                            adminApi('/api/admin/products?' + qs.toString()),
                            adminApi('/api/admin/collections'),
                            adminApi('/api/admin/categories'),
                        ]);
                        products.value = prodRes.products || [];
                        collections.value = colRes.collections || [];
                        categories.value = catRes.categories || [];
                    } else if (tab === 'product-detail') {
                        const [prodRes, colRes, catRes, setRes] = await Promise.all([
                            adminApi('/api/admin/products'),
                            adminApi('/api/admin/collections'),
                            adminApi('/api/admin/categories'),
                            adminApi('/api/admin/settings'),
                        ]);
                        products.value = prodRes.products || [];
                        collections.value = colRes.collections || [];
                        categories.value = catRes.categories || [];
                        settingsData.value = setRes;
                        const found = products.value.find((p) => p.id === detailProductId.value);
                        if (found) openProductEditor(found, true);
                    } else if (tab === 'collections') {
                        const res = await adminApi('/api/admin/collections');
                        collections.value = res.collections || [];
                    } else if (tab === 'categories') {
                        const res = await adminApi('/api/admin/categories');
                        categories.value = res.categories || [];
                    } else if (tab === 'price-lists') {
                        const [plRes, cgRes, pRes] = await Promise.all([
                            adminApi('/api/admin/price-lists'),
                            adminApi('/api/admin/customer-groups'),
                            adminApi('/api/admin/products'),
                        ]);
                        priceLists.value = plRes.price_lists || [];
                        customerGroups.value = cgRes.customer_groups || [];
                        products.value = pRes.products || [];
                    } else if (tab === 'inventory' || tab === 'reservations' || tab === 'locations') {
                        const res = await adminApi('/api/admin/inventory');
                        inventoryItems.value = res.inventory_items || [];
                        reservations.value = res.reservations || [];
                        stockLocations.value = res.stock_locations || [];
                    } else if (tab === 'customers') {
                        const qs = new URLSearchParams({ q: customerSearch.value });
                        const [cRes, gRes] = await Promise.all([
                            adminApi('/api/admin/customers?' + qs.toString()),
                            adminApi('/api/admin/customer-groups'),
                        ]);
                        customers.value = cRes.customers || [];
                        customerGroups.value = gRes.customer_groups || [];
                    } else if (tab === 'customer-groups') {
                        const [gRes, cRes] = await Promise.all([
                            adminApi('/api/admin/customer-groups'),
                            adminApi('/api/admin/customers'),
                        ]);
                        customerGroups.value = gRes.customer_groups || [];
                        customers.value = cRes.customers || [];
                    } else if (tab === 'promotions') {
                        const [pRes, cRes] = await Promise.all([
                            adminApi('/api/admin/promotions'),
                            adminApi('/api/admin/campaigns'),
                        ]);
                        promotions.value = pRes.promotions || [];
                        campaigns.value = cRes.campaigns || [];
                    } else if (tab === 'campaigns') {
                        const res = await adminApi('/api/admin/campaigns');
                        campaigns.value = res.campaigns || [];
                    } else if (tab === 'regions') {
                        const res = await adminApi('/api/admin/regions');
                        regions.value = res.regions || [];
                    } else if (tab === 'settings') {
                        settingsData.value = await adminApi('/api/admin/settings');
                    } else if (tab === 'settings-users') {
                        const res = await adminApi('/api/admin/users');
                        adminUsers.value = res.users || [];
                    } else if (tab === 'settings-workflows') {
                        const res = await adminApi('/api/admin/audit-logs');
                        auditLogs.value = res.audit_logs || [];
                    }
                } catch (err) {
                    showToast(err.message || 'Failed to load data', 'error');
                } finally {
                    busy.value = false;
                }
            }

            // --- Order Detail & Actions ---
            function openOrderDetail(order) {
                switchTab('order-detail', order.id);
            }

            function openOrderAddressModal() {
                if (!selectedOrder.value) return;
                const sa = selectedOrder.value.shipping_address || {};
                editingOrderAddress.value = {
                    email: selectedOrder.value.email || '',
                    first_name: sa.first_name || '',
                    last_name: sa.last_name || '',
                    address_1: sa.address_1 || '',
                    city: sa.city || '',
                    postal_code: sa.postal_code || '',
                    country_code: sa.country_code || 'us',
                };
            }

            async function saveOrderAddress() {
                if (!editingOrderAddress.value) return;
                await runOrderAction('update_addresses', {
                    email: editingOrderAddress.value.email,
                    shipping_address: {
                        first_name: editingOrderAddress.value.first_name,
                        last_name: editingOrderAddress.value.last_name,
                        address_1: editingOrderAddress.value.address_1,
                        city: editingOrderAddress.value.city,
                        postal_code: editingOrderAddress.value.postal_code,
                        country_code: editingOrderAddress.value.country_code,
                    },
                });
                editingOrderAddress.value = null;
            }

            async function createNewAdminUser() {
                if (!newAdminUser.email || !newAdminUser.password) return;
                busy.value = true;
                try {
                    await adminApi('/api/admin/users', { method: 'POST', body: { email: newAdminUser.email, password: newAdminUser.password } });
                    newAdminUser.email = '';
                    newAdminUser.password = '';
                    await loadTabData('settings-users');
                    showToast('Admin user created');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            async function removeAdminUser(u) {
                if (!confirm('Delete admin user "' + u.email + '"?')) return;
                busy.value = true;
                try {
                    await adminApi('/api/admin/users?id=' + encodeURIComponent(u.id), { method: 'DELETE' });
                    await loadTabData('settings-users');
                    showToast('Admin user deleted');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            async function submitProfilePasswordChange() {
                if (!profilePassword.current_password || !profilePassword.new_password) return;
                if (profilePassword.new_password !== profilePassword.confirm_password) {
                    showToast('New passwords do not match', 'error');
                    return;
                }
                busy.value = true;
                try {
                    await adminApi('/api/admin/users', {
                        method: 'POST',
                        body: {
                            action: 'change_password',
                            current_password: profilePassword.current_password,
                            new_password: profilePassword.new_password,
                        },
                    });
                    profilePassword.current_password = '';
                    profilePassword.new_password = '';
                    profilePassword.confirm_password = '';
                    showToast('Password updated');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            async function runOrderAction(action, extra = {}) {
                if (!selectedOrder.value) return;
                busy.value = true;
                try {
                    const res = await adminApi('/api/admin/orders', {
                        method: 'POST',
                        body: {
                            id: selectedOrder.value.id,
                            action,
                            tracking_number: trackingInput.value,
                            ...extra,
                        },
                    });
                    selectedOrder.value = { ...res.order, returns: selectedOrder.value.returns || [] };
                    showToast('Order updated (' + action + ')');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            async function fulfillAllItems() {
                if (!selectedOrder.value) return;
                const items = (selectedOrder.value.items || []).map((it) => ({
                    line_item_id: it.id || it.variant_id,
                    title: it.title,
                    quantity: Number(it.quantity || 1),
                }));
                await runOrderAction('fulfill_items', { items, tracking_number: trackingInput.value });
            }

            async function submitPartialRefund() {
                await runOrderAction('refund', {
                    amount: Number(refundForm.amount || 0),
                    reason_id: refundForm.reason_id || null,
                    note: refundForm.note || '',
                });
                refundForm.note = '';
            }

            async function submitOrderReturn() {
                if (!selectedOrder.value) return;
                busy.value = true;
                try {
                    const items = (selectedOrder.value.items || []).slice(0, 1).map((it) => ({
                        line_item_id: it.id || it.variant_id,
                        title: it.title,
                        quantity: 1,
                    }));
                    const res = await adminApi('/api/admin/returns', {
                        method: 'POST',
                        body: {
                            order_id: selectedOrder.value.id,
                            type: returnForm.type,
                            refund_amount: Number(returnForm.refund_amount || 0),
                            reason_id: returnForm.reason_id || null,
                            note: returnForm.note,
                            restock: returnForm.restock,
                            items,
                        },
                    });
                    selectedOrder.value.returns = [res.return_item, ...(selectedOrder.value.returns || [])];
                    returnForm.note = '';
                    showToast('Created ' + returnForm.type);
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            async function handleReturnAction(ret, action) {
                busy.value = true;
                try {
                    const res = await adminApi('/api/admin/returns', {
                        method: 'POST',
                        body: { id: ret.id, action },
                    });
                    Object.assign(ret, res.return_item);
                    showToast('Return ' + action + 'd');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            // --- Draft Orders ---
            function openDraftOrderModal(d = null) {
                editingDraftOrder.value = d
                    ? JSON.parse(JSON.stringify(d))
                    : {
                        id: '',
                        email: '',
                        region_id: regions.value[0]?.id || 'reg_us',
                        currency_code: regions.value[0]?.currency_code || 'usd',
                        items: [{ title: 'Custom Item', quantity: 1, unit_price: 25 }],
                    };
            }
            async function saveDraftOrder() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/draft-orders', { method: 'POST', body: editingDraftOrder.value });
                    editingDraftOrder.value = null;
                    await loadTabData('draft-orders');
                    showToast('Draft order saved');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }
            async function convertDraftOrder(d) {
                busy.value = true;
                try {
                    const res = await adminApi('/api/admin/draft-orders', { method: 'POST', body: { action: 'convert', id: d.id } });
                    showToast('Converted to Order #' + res.order.display_id);
                    await loadTabData('draft-orders');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }
            async function deleteDraftOrder(d) {
                if (!confirm('Delete draft order #' + d.display_id + '?')) return;
                await adminApi('/api/admin/draft-orders?id=' + encodeURIComponent(d.id), { method: 'DELETE' });
                await loadTabData('draft-orders');
                showToast('Draft order deleted');
            }

            // --- Products ---
            function openProductEditor(p = null, asPage = false) {
                const draft = p
                    ? {
                        ...p,
                        tags_csv: Array.isArray(p.tags) ? p.tags.map((t) => t.value || t).join(', ') : '',
                        category_ids: Array.isArray(p.categories) ? p.categories.map((c) => c.id) : [],
                        variants: (p.variants || []).map((v) => ({ ...v })),
                    }
                    : {
                        id: '',
                        title: '',
                        handle: '',
                        subtitle: '',
                        description: '',
                        thumbnail: '',
                        images: [],
                        collection_id: '',
                        tags_csv: '',
                        category_ids: [],
                        material: '',
                        origin_country: 'PT',
                        weight: 0,
                        is_published: true,
                        variants: [{ id: '', title: 'Default', sku: '', base_price_usd: 25, inventory_quantity: 10 }],
                    };
                editingProduct.value = draft;
                if (asPage && p?.id) {
                    activeTab.value = 'product-detail';
                    detailProductId.value = p.id;
                    syncUrl('product-detail', p.id);
                }
            }

            function generateVariantsFromOptions() {
                if (!editingProduct.value) return;
                const groups = String(optionGen.values || '')
                    .split('|')
                    .map((g) => g.split(',').map((s) => s.trim()).filter(Boolean))
                    .filter((g) => g.length > 0);
                if (!groups.length) return;
                const combos = groups.reduce((acc, g) => acc.flatMap((a) => g.map((v) => [...a, v])), [[]]);
                const baseSku = (editingProduct.value.handle || 'SKU').toUpperCase().slice(0, 6);
                editingProduct.value.variants = combos.map((c, idx) => ({
                    id: '',
                    title: c.join(' / '),
                    sku: baseSku + '-' + (idx + 1),
                    base_price_usd: editingProduct.value.variants[0]?.base_price_usd || 25,
                    inventory_quantity: 10,
                }));
                showToast('Generated ' + combos.length + ' variants');
            }

            const newImageUrl = ref('');
            const uploadingMedia = ref(false);

            async function uploadProductImages(evtOrFiles) {
                if (!editingProduct.value) return;
                const files = evtOrFiles?.target?.files || evtOrFiles?.dataTransfer?.files || evtOrFiles;
                if (!files || !files.length) return;
                if (!editingProduct.value.id) {
                    if (!editingProduct.value.title) {
                        showToast('Enter a product title and save before uploading images', 'error');
                        return;
                    }
                    await saveProduct();
                    if (!editingProduct.value?.id) return;
                }
                uploadingMedia.value = true;
                try {
                    const fd = new FormData();
                    fd.append('product_id', editingProduct.value.id);
                    for (let i = 0; i < files.length; i++) {
                        fd.append('file', files[i]);
                    }
                    const res = await fetch('/api/admin/uploads?product_id=' + encodeURIComponent(editingProduct.value.id), {
                        method: 'POST',
                        credentials: 'same-origin',
                        body: fd,
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new Error(data.error || 'Upload failed');
                    editingProduct.value.images = Array.isArray(data.images) ? data.images : editingProduct.value.images || [];
                    if (!editingProduct.value.thumbnail && data.thumbnail) {
                        editingProduct.value.thumbnail = data.thumbnail;
                    }
                    showToast('Uploaded ' + (data.urls?.length || 1) + ' image(s)');
                } catch (err) {
                    showToast(err.message || 'Upload failed', 'error');
                } finally {
                    uploadingMedia.value = false;
                    if (evtOrFiles?.target) evtOrFiles.target.value = '';
                }
            }

            function addProductImageUrl() {
                if (!editingProduct.value) return;
                const url = String(newImageUrl.value || '').trim();
                if (!url) return;
                if (!Array.isArray(editingProduct.value.images)) editingProduct.value.images = [];
                editingProduct.value.images.push({ id: 'img_' + Date.now(), url });
                if (!editingProduct.value.thumbnail) editingProduct.value.thumbnail = url;
                newImageUrl.value = '';
            }

            function setProductThumbnail(url) {
                if (!editingProduct.value || !url) return;
                editingProduct.value.thumbnail = url;
            }

            function moveProductImage(idx, dir) {
                const imgs = editingProduct.value?.images;
                if (!Array.isArray(imgs)) return;
                const target = idx + dir;
                if (target < 0 || target >= imgs.length) return;
                const item = imgs.splice(idx, 1)[0];
                imgs.splice(target, 0, item);
            }

            function removeProductImage(idx) {
                const imgs = editingProduct.value?.images;
                if (!Array.isArray(imgs)) return;
                const removed = imgs.splice(idx, 1)[0];
                const removedUrl = typeof removed === 'string' ? removed : removed?.url;
                if (editingProduct.value.thumbnail === removedUrl) {
                    const first = imgs[0];
                    editingProduct.value.thumbnail = (typeof first === 'string' ? first : first?.url) || '';
                }
            }

            async function saveProduct() {
                if (!editingProduct.value) return;
                busy.value = true;
                try {
                    const res = await adminApi('/api/admin/products', { method: 'POST', body: editingProduct.value });
                    if (activeTab.value === 'product-detail') {
                        openProductEditor(res.product, true);
                    } else {
                        editingProduct.value = null;
                        await loadTabData('products');
                    }
                    showToast('Product saved');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            async function deleteProduct(p) {
                if (!confirm('Delete "' + p.title + '"?')) return;
                busy.value = true;
                try {
                    await adminApi('/api/admin/products?id=' + encodeURIComponent(p.id), { method: 'DELETE' });
                    await loadTabData('products');
                    showToast('Product deleted');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }

            // --- Collections & Categories ---
            function openCollectionModal(c = null) {
                editingCollection.value = c ? { ...c } : { id: '', title: '', handle: '' };
            }
            async function saveCollection() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/collections', { method: 'POST', body: editingCollection.value });
                    editingCollection.value = null;
                    await loadTabData('collections');
                    showToast('Collection saved');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }
            async function deleteCollection(c) {
                if (!confirm('Delete collection "' + c.title + '"?')) return;
                await adminApi('/api/admin/collections?id=' + encodeURIComponent(c.id), { method: 'DELETE' });
                await loadTabData('collections');
                showToast('Collection deleted');
            }

            function openCategoryModal(c = null) {
                editingCategory.value = c ? { ...c } : { id: '', name: '', handle: '', description: '', parent_category_id: '' };
            }
            async function saveCategory() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/categories', { method: 'POST', body: editingCategory.value });
                    editingCategory.value = null;
                    await loadTabData('categories');
                    showToast('Category saved');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }
            async function deleteCategory(c) {
                if (!confirm('Delete category "' + c.name + '"?')) return;
                await adminApi('/api/admin/categories?id=' + encodeURIComponent(c.id), { method: 'DELETE' });
                await loadTabData('categories');
                showToast('Category deleted');
            }

            // --- Price Lists ---
            const allProductVariants = computed(() => {
                const list = [];
                (products.value || []).forEach((p) => {
                    (p.variants || []).forEach((v) => {
                        list.push({
                            id: v.id,
                            label: (p.title || p.id) + ' — ' + (v.title || v.sku || v.id),
                            base_price_usd: v.base_price_usd,
                        });
                    });
                });
                return list;
            });

            function openPriceListModal(pl = null) {
                const base = pl
                    ? JSON.parse(JSON.stringify(pl))
                    : { id: '', title: '', description: '', type: 'sale', status: 'draft', starts_at: '', ends_at: '', customer_group_ids: [], prices: [] };
                if (!Array.isArray(base.customer_group_ids)) base.customer_group_ids = [];
                if (!Array.isArray(base.prices)) base.prices = [];
                editingPriceList.value = base;
            }

            function addPriceListRow() {
                if (!editingPriceList.value) return;
                if (!Array.isArray(editingPriceList.value.prices)) editingPriceList.value.prices = [];
                const firstVar = allProductVariants.value[0];
                editingPriceList.value.prices.push({
                    variant_id: firstVar?.id || '',
                    currency_code: 'usd',
                    amount: firstVar?.base_price_usd ? Number((firstVar.base_price_usd * 0.85).toFixed(2)) : 19.99,
                });
            }

            function removePriceListRow(idx) {
                if (!editingPriceList.value || !Array.isArray(editingPriceList.value.prices)) return;
                editingPriceList.value.prices.splice(idx, 1);
            }

            function togglePriceListGroup(groupId) {
                if (!editingPriceList.value) return;
                if (!Array.isArray(editingPriceList.value.customer_group_ids)) {
                    editingPriceList.value.customer_group_ids = [];
                }
                const idx = editingPriceList.value.customer_group_ids.indexOf(groupId);
                if (idx >= 0) editingPriceList.value.customer_group_ids.splice(idx, 1);
                else editingPriceList.value.customer_group_ids.push(groupId);
            }
            async function savePriceList() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/price-lists', { method: 'POST', body: editingPriceList.value });
                    editingPriceList.value = null;
                    await loadTabData('price-lists');
                    showToast('Price list saved');
                } catch (err) {
                    showToast(err.message, 'error');
                } finally {
                    busy.value = false;
                }
            }
            async function deletePriceList(pl) {
                if (!confirm('Delete price list "' + pl.title + '"?')) return;
                await adminApi('/api/admin/price-lists?id=' + encodeURIComponent(pl.id), { method: 'DELETE' });
                await loadTabData('price-lists');
                showToast('Price list deleted');
            }

            // --- Inventory, Reservations & Stock Locations ---
            function openInventoryModal(item = null) {
                editingInventory.value = item ? { ...item } : { id: '', sku: '', title: '', location_id: 'loc_eu', stocked_quantity: 10, reserved_quantity: 0, incoming_quantity: 0, manage_inventory: true, allow_backorder: false };
            }
            async function saveInventoryItem() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/inventory', { method: 'POST', body: { resource: 'inventory_item', ...editingInventory.value } });
                    editingInventory.value = null;
                    await loadTabData('inventory');
                    showToast('Inventory item saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteInventoryItem(item) {
                if (!confirm('Delete SKU "' + item.sku + '"?')) return;
                await adminApi('/api/admin/inventory?resource=inventory_item&id=' + encodeURIComponent(item.id), { method: 'DELETE' });
                await loadTabData('inventory');
            }

            function openReservationModal(r = null) {
                editingReservation.value = r ? { ...r } : { id: '', inventory_item_id: inventoryItems.value[0]?.id || '', location_id: 'loc_eu', order_id: '', quantity: 1, description: '' };
            }
            async function saveReservation() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/inventory', { method: 'POST', body: { resource: 'reservation', ...editingReservation.value } });
                    editingReservation.value = null;
                    await loadTabData('reservations');
                    showToast('Reservation saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteReservation(r) {
                await adminApi('/api/admin/inventory?resource=reservation&id=' + encodeURIComponent(r.id), { method: 'DELETE' });
                await loadTabData('reservations');
            }

            function openLocationModal(loc = null) {
                editingLocation.value = loc
                    ? JSON.parse(JSON.stringify(loc))
                    : { id: '', name: '', address: { address_1: '', city: '', country_code: 'dk', postal_code: '' }, fulfillment_providers: ['manual_manual'] };
            }
            async function saveLocation() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/inventory', { method: 'POST', body: { resource: 'location', ...editingLocation.value } });
                    editingLocation.value = null;
                    await loadTabData('locations');
                    showToast('Stock location saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteLocation(loc) {
                if (!confirm('Delete location "' + loc.name + '"?')) return;
                await adminApi('/api/admin/inventory?resource=location&id=' + encodeURIComponent(loc.id), { method: 'DELETE' });
                await loadTabData('locations');
            }

            // --- Customers & Groups ---
            function openCustomerModal(c = null) {
                editingCustomer.value = c ? JSON.parse(JSON.stringify(c)) : { id: '', email: '', first_name: '', last_name: '', phone: '', verified: true, group_ids: [] };
            }
            async function saveCustomer() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/customers', { method: 'POST', body: editingCustomer.value });
                    editingCustomer.value = null;
                    await loadTabData('customers');
                    showToast('Customer saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteCustomer(c) {
                if (!confirm('Delete customer "' + c.email + '"?')) return;
                await adminApi('/api/admin/customers?id=' + encodeURIComponent(c.id), { method: 'DELETE' });
                await loadTabData('customers');
            }

            function openGroupModal(g = null) {
                editingGroup.value = g ? JSON.parse(JSON.stringify(g)) : { id: '', name: '', customer_ids: [] };
            }
            async function saveGroup() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/customer-groups', { method: 'POST', body: editingGroup.value });
                    editingGroup.value = null;
                    await loadTabData('customer-groups');
                    showToast('Customer group saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteGroup(g) {
                if (!confirm('Delete group "' + g.name + '"?')) return;
                await adminApi('/api/admin/customer-groups?id=' + encodeURIComponent(g.id), { method: 'DELETE' });
                await loadTabData('customer-groups');
            }

            // --- Promotions & Campaigns ---
            function openPromotionModal(p = null) {
                editingPromotion.value = p
                    ? { ...p }
                    : { id: '', code: '', type: 'percentage', value: 15, label: '', active: true, is_automatic: false, campaign_id: '', min_subtotal: 0, usage_limit: 0 };
            }
            async function savePromotion() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/promotions', { method: 'POST', body: editingPromotion.value });
                    editingPromotion.value = null;
                    await loadTabData('promotions');
                    showToast('Promotion saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function togglePromotion(p) {
                await adminApi('/api/admin/promotions', { method: 'POST', body: { ...p, active: !p.active } });
                await loadTabData('promotions');
            }
            async function deletePromotion(p) {
                if (!confirm('Delete promo "' + p.code + '"?')) return;
                await adminApi('/api/admin/promotions?id=' + encodeURIComponent(p.id), { method: 'DELETE' });
                await loadTabData('promotions');
            }

            function openCampaignModal(c = null) {
                editingCampaign.value = c ? { ...c } : { id: '', name: '', campaign_identifier: '', description: '', starts_at: '', ends_at: '', budget_type: 'usage', budget_limit: 100, currency_code: 'usd' };
            }
            async function saveCampaign() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/campaigns', { method: 'POST', body: editingCampaign.value });
                    editingCampaign.value = null;
                    await loadTabData('campaigns');
                    showToast('Campaign saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteCampaign(c) {
                if (!confirm('Delete campaign "' + c.name + '"?')) return;
                await adminApi('/api/admin/campaigns?id=' + encodeURIComponent(c.id), { method: 'DELETE' });
                await loadTabData('campaigns');
            }

            // --- Regions & Settings ---
            function openRegionModal(r = null) {
                const meta = r?.metadata || {};
                editingRegion.value = {
                    id: r?.id || '',
                    name: r?.name || '',
                    currency_code: r?.currency_code || 'usd',
                    rate: r?.rate || 1,
                    countries_csv: (r?.countries || []).map((c) => c.iso_2).join(', '),
                    metadata: {
                        return_window_days: meta.return_window_days ?? 30,
                        free_returns: Boolean(meta.free_returns),
                        shipping_rate: meta.shipping_rate ?? 10,
                        handling_days_min: meta.handling_days_min ?? 0,
                        handling_days_max: meta.handling_days_max ?? 1,
                        transit_days_min: meta.transit_days_min ?? 2,
                        transit_days_max: meta.transit_days_max ?? 3,
                    },
                };
            }
            async function saveRegion() {
                busy.value = true;
                try {
                    await adminApi('/api/admin/regions', { method: 'POST', body: editingRegion.value });
                    editingRegion.value = null;
                    await loadTabData('regions');
                    showToast('Region saved');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteRegion(r) {
                if (!confirm('Delete region "' + r.name + '"?')) return;
                await adminApi('/api/admin/regions?id=' + encodeURIComponent(r.id), { method: 'DELETE' });
                await loadTabData('regions');
            }

            async function saveSettingsResource(resource, payload) {
                busy.value = true;
                try {
                    await adminApi('/api/admin/settings', { method: 'POST', body: { resource, ...payload } });
                    await loadTabData('settings');
                    showToast('Settings updated');
                } catch (err) { showToast(err.message, 'error'); } finally { busy.value = false; }
            }
            async function deleteSettingsResource(resource, id) {
                await adminApi('/api/admin/settings?resource=' + encodeURIComponent(resource) + '&id=' + encodeURIComponent(id), { method: 'DELETE' });
                await loadTabData('settings');
                showToast('Removed');
            }

            function productMinPrice(p) {
                const prices = (p.variants || []).map((v) => Number(v.base_price_usd || 0)).filter((n) => n > 0);
                return prices.length ? Math.min(...prices) : 0;
            }
            function productStockTotal(p) {
                return (p.variants || []).reduce((sum, v) => sum + Number(v.inventory_quantity || 0), 0);
            }

            onMounted(() => {
                window.addEventListener('popstate', () => {
                    if (authenticated.value) {
                        const parsed = parsePath();
                        activeTab.value = parsed.tab;
                        detailOrderId.value = parsed.tab === 'order-detail' ? parsed.subId : '';
                        detailProductId.value = parsed.tab === 'product-detail' ? parsed.subId : '';
                        loadTabData(activeTab.value);
                    }
                });
                checkAuth();
            });

            return {
                siteName, loading, authenticated, adminUser, loginForm, activeTab, toast, busy, navGroups,
                overview, orders, orderSearch, orderStatus, selectedOrder, trackingInput, refundForm, returnForm,
                draftOrders, editingDraftOrder, returnsList,
                products, productSearch, editingProduct, optionGen, newImageUrl, uploadingMedia,
                collections, editingCollection, categories, editingCategory,
                priceLists, editingPriceList, allProductVariants,
                inventoryItems, reservations, stockLocations, editingInventory, editingReservation, editingLocation,
                customers, customerSearch, selectedCustomer, editingCustomer, customerGroups, editingGroup,
                promotions, editingPromotion, campaigns, editingCampaign,
                regions, editingRegion,
                settingsData, settingsSubTab, editingTaxRegion, editingSalesChannel, editingShippingOption, editingApiKey, editingReason, editingTaxonomy,
                editingOrderAddress, adminUsers, newAdminUser, auditLogs, profilePassword,
                fmtCurrency, fmtDate, toggleTheme, handleLogin, handleLogout, switchTab, loadTabData,
                openOrderDetail, openOrderAddressModal, saveOrderAddress, runOrderAction, fulfillAllItems, submitPartialRefund, submitOrderReturn, handleReturnAction,
                createNewAdminUser, removeAdminUser, submitProfilePasswordChange,
                openDraftOrderModal, saveDraftOrder, convertDraftOrder, deleteDraftOrder,
                openProductEditor, generateVariantsFromOptions, uploadProductImages, addProductImageUrl, setProductThumbnail, moveProductImage, removeProductImage, saveProduct, deleteProduct,
                openCollectionModal, saveCollection, deleteCollection,
                openCategoryModal, saveCategory, deleteCategory,
                openPriceListModal, addPriceListRow, removePriceListRow, togglePriceListGroup, savePriceList, deletePriceList,
                openInventoryModal, saveInventoryItem, deleteInventoryItem,
                openReservationModal, saveReservation, deleteReservation,
                openLocationModal, saveLocation, deleteLocation,
                openCustomerModal, saveCustomer, deleteCustomer,
                openGroupModal, saveGroup, deleteGroup,
                openPromotionModal, savePromotion, togglePromotion, deletePromotion,
                openCampaignModal, saveCampaign, deleteCampaign,
                openRegionModal, saveRegion, deleteRegion,
                saveSettingsResource, deleteSettingsResource,
                productMinPrice, productStockTotal,
            };
        },
        template: `
        <div class="min-h-screen bg-base-100 text-base-content">
            <div v-if="toast.message" class="toast toast-top toast-end z-50">
                <div :class="['alert shadow-lg', toast.type === 'error' ? 'alert-error' : 'alert-success']">
                    <span>{{ toast.message }}</span>
                </div>
            </div>

            <div v-if="loading" class="min-h-screen flex items-center justify-center">
                <span class="loading loading-spinner loading-lg text-primary"></span>
            </div>

            <div v-else-if="!authenticated" class="min-h-screen flex items-center justify-center p-4">
                <div class="card w-full max-w-md bg-base-200 shadow-xl border border-base-content/10">
                    <div class="card-body gap-4">
                        <div class="flex items-center justify-between">
                            <div>
                                <div class="text-xs uppercase tracking-widest opacity-60">Medusa Admin Portal</div>
                                <h1 class="text-2xl font-bold">{{ siteName }}</h1>
                            </div>
                            <button type="button" class="btn btn-ghost btn-sm" @click="toggleTheme">Theme</button>
                        </div>
                        <p class="text-sm opacity-75">Sign in with your PocketBase superuser credentials.</p>
                        <div v-if="loginForm.error" class="alert alert-error text-sm py-2">
                            <span>{{ loginForm.error }}</span>
                        </div>
                        <form @submit.prevent="handleLogin" class="flex flex-col gap-3">
                            <label class="form-control w-full">
                                <span class="label-text text-xs mb-1">Admin Email</span>
                                <input v-model="loginForm.email" type="email" required placeholder="admin@pocketstore.example" class="input input-bordered w-full" />
                            </label>
                            <label class="form-control w-full">
                                <span class="label-text text-xs mb-1">Password</span>
                                <input v-model="loginForm.password" type="password" required placeholder="••••••••" class="input input-bordered w-full" />
                            </label>
                            <button type="submit" class="btn btn-primary w-full mt-2" :disabled="loginForm.submitting">
                                <span v-if="loginForm.submitting" class="loading loading-spinner loading-xs"></span>
                                Sign in to Portal
                            </button>
                        </form>
                        <div class="divider my-1"></div>
                        <div class="flex justify-between text-xs opacity-70">
                            <a href="/" class="link link-hover">← Back to Storefront</a>
                            <a href="/_/" target="_blank" class="link link-hover">PocketBase DB ↗</a>
                        </div>
                    </div>
                </div>
            </div>

            <div v-else class="flex min-h-screen flex-col lg:flex-row">
                <aside class="w-full lg:w-64 bg-base-200 border-b lg:border-b-0 lg:border-r border-base-content/10 flex flex-col">
                    <div class="p-4 border-b border-base-content/10 flex items-center justify-between">
                        <div>
                            <div class="text-xs uppercase tracking-widest opacity-60">Medusa Portal</div>
                            <div class="font-bold text-lg">{{ siteName }}</div>
                        </div>
                        <button type="button" class="btn btn-ghost btn-xs" @click="toggleTheme">Theme</button>
                    </div>
                    <div class="p-3 flex-1 overflow-y-auto flex flex-col gap-3">
                        <div v-for="grp in navGroups" :key="grp.title">
                            <div class="text-[10px] uppercase tracking-wider opacity-50 px-3 mb-1">{{ grp.title }}</div>
                            <ul class="menu menu-sm p-0 gap-0.5">
                                <li v-for="item in grp.items" :key="item.id">
                                    <button type="button"
                                        :class="['flex items-center gap-2', (activeTab === item.id || (item.id === 'orders' && activeTab === 'order-detail') || (item.id === 'products' && activeTab === 'product-detail')) ? 'active font-semibold' : '']"
                                        @click="switchTab(item.id)">
                                        <span>{{ item.icon }}</span>
                                        <span>{{ item.label }}</span>
                                    </button>
                                </li>
                            </ul>
                        </div>
                    </div>
                    <div class="p-4 border-t border-base-content/10 flex flex-col gap-2 text-xs">
                        <div class="opacity-70 truncate">{{ adminUser?.email }}</div>
                        <div class="flex gap-2">
                            <a href="/" target="_blank" class="btn btn-outline btn-xs flex-1">Storefront ↗</a>
                            <a href="/_/" target="_blank" class="btn btn-outline btn-xs flex-1">PB Admin ↗</a>
                        </div>
                        <button type="button" class="btn btn-ghost btn-xs text-error" @click="handleLogout">Sign out</button>
                    </div>
                </aside>

                <main class="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto">
                    <div v-if="busy" class="mb-4 flex items-center gap-2 text-xs opacity-60">
                        <span class="loading loading-spinner loading-xs"></span>
                        <span>Syncing...</span>
                    </div>

                    <!-- OVERVIEW -->
                    <section v-if="activeTab === 'overview'" class="flex flex-col gap-6">
                        <h1 class="text-2xl font-bold">Store Overview</h1>
                        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div class="stat bg-base-200 rounded-box border border-base-content/10">
                                <div class="stat-title">Total Revenue</div>
                                <div class="stat-value text-primary">{{ fmtCurrency(overview.metrics.total_revenue) }}</div>
                                <div class="stat-desc">{{ overview.metrics.order_count || 0 }} total orders</div>
                            </div>
                            <div class="stat bg-base-200 rounded-box border border-base-content/10">
                                <div class="stat-title">Pending Fulfillment</div>
                                <div class="stat-value text-secondary">{{ overview.metrics.pending_orders || 0 }}</div>
                                <div class="stat-desc">{{ overview.metrics.fulfilled_orders || 0 }} fulfilled</div>
                            </div>
                            <div class="stat bg-base-200 rounded-box border border-base-content/10">
                                <div class="stat-title">Catalog</div>
                                <div class="stat-value">{{ overview.metrics.product_count || 0 }}</div>
                                <div class="stat-desc">{{ overview.metrics.published_products || 0 }} published</div>
                            </div>
                            <div class="stat bg-base-200 rounded-box border border-base-content/10">
                                <div class="stat-title">Customers</div>
                                <div class="stat-value">{{ overview.metrics.customer_count || 0 }}</div>
                                <div class="stat-desc">{{ overview.metrics.region_count || 0 }} active regions</div>
                            </div>
                        </div>
                        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                            <div class="card bg-base-200 border border-base-content/10">
                                <div class="card-body">
                                    <div class="flex items-center justify-between">
                                        <h2 class="card-title text-base">Recent Orders</h2>
                                        <button type="button" class="btn btn-ghost btn-xs" @click="switchTab('orders')">View all</button>
                                    </div>
                                    <div v-if="!overview.recent_orders?.length" class="text-sm opacity-60 py-4">No orders placed yet.</div>
                                    <div v-else class="overflow-x-auto">
                                        <table class="table table-sm">
                                            <thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th></tr></thead>
                                            <tbody>
                                                <tr v-for="o in overview.recent_orders" :key="o.id" class="hover cursor-pointer" @click="openOrderDetail(o)">
                                                    <td class="font-mono">#{{ o.display_id }}</td>
                                                    <td class="truncate max-w-[160px]">{{ o.email }}</td>
                                                    <td><span class="badge badge-sm">{{ o.fulfillment_status || o.status }}</span></td>
                                                    <td>{{ fmtCurrency(o.total, o.currency_code) }}</td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                            <div class="card bg-base-200 border border-base-content/10">
                                <div class="card-body">
                                    <div class="flex items-center justify-between">
                                        <h2 class="card-title text-base">Low Stock Alerts</h2>
                                        <button type="button" class="btn btn-ghost btn-xs" @click="switchTab('inventory')">Manage inventory</button>
                                    </div>
                                    <div v-if="!overview.low_stock_variants?.length" class="text-sm opacity-60 py-4">All variants are well stocked.</div>
                                    <div v-else class="overflow-x-auto">
                                        <table class="table table-sm">
                                            <thead><tr><th>Product</th><th>Variant</th><th>Qty</th></tr></thead>
                                            <tbody>
                                                <tr v-for="v in overview.low_stock_variants" :key="v.variant_id">
                                                    <td>{{ v.product_title }}</td>
                                                    <td class="text-xs opacity-75">{{ v.variant_title }}</td>
                                                    <td><span class="badge badge-warning badge-sm">{{ v.inventory_quantity }}</span></td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- ORDERS LIST -->
                    <section v-if="activeTab === 'orders'" class="flex flex-col gap-4">
                        <div class="flex flex-wrap items-center justify-between gap-3">
                            <h1 class="text-2xl font-bold">Orders</h1>
                            <div class="flex flex-wrap gap-2">
                                <input v-model="orderSearch" @keyup.enter="loadTabData('orders')" type="search" placeholder="Search #id or email..." class="input input-bordered input-sm" />
                                <select v-model="orderStatus" @change="loadTabData('orders')" class="select select-bordered select-sm">
                                    <option value="all">All statuses</option>
                                    <option value="pending">Pending</option>
                                    <option value="not_fulfilled">Not Fulfilled</option>
                                    <option value="partially_fulfilled">Partially Fulfilled</option>
                                    <option value="fulfilled">Fulfilled</option>
                                    <option value="shipped">Shipped</option>
                                    <option value="delivered">Delivered</option>
                                    <option value="canceled">Canceled</option>
                                </select>
                                <button type="button" class="btn btn-sm" @click="loadTabData('orders')">Filter</button>
                            </div>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Payment</th><th>Fulfillment</th><th>Total</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!orders.length"><td colspan="7" class="text-center py-8 opacity-60">No matching orders found.</td></tr>
                                    <tr v-for="o in orders" :key="o.id" class="hover cursor-pointer" @click="openOrderDetail(o)">
                                        <td class="font-mono font-semibold">#{{ o.display_id }}</td>
                                        <td class="text-xs opacity-75">{{ fmtDate(o.created_at) }}</td>
                                        <td>{{ o.email }}</td>
                                        <td><span class="badge badge-sm badge-outline">{{ o.payment_status }}</span></td>
                                        <td><span class="badge badge-sm">{{ o.fulfillment_status }}</span></td>
                                        <td class="font-medium">{{ fmtCurrency(o.total, o.currency_code) }}</td>
                                        <td><button type="button" class="btn btn-xs btn-primary" @click.stop="openOrderDetail(o)">Open</button></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- DEDICATED ORDER DETAIL PAGE -->
                    <section v-if="activeTab === 'order-detail' && selectedOrder" class="flex flex-col gap-6">
                        <div class="flex flex-wrap items-center justify-between gap-3">
                            <div class="flex items-center gap-3">
                                <button type="button" class="btn btn-sm btn-ghost" @click="switchTab('orders')">← Orders</button>
                                <h1 class="text-2xl font-bold font-mono">Order #{{ selectedOrder.display_id }}</h1>
                                <span class="badge badge-outline">{{ selectedOrder.status }}</span>
                                <span class="badge badge-primary">{{ selectedOrder.payment_status }}</span>
                                <span class="badge badge-secondary">{{ selectedOrder.fulfillment_status }}</span>
                            </div>
                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="runOrderAction('cancel')">Cancel Order</button>
                        </div>

                        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            <div class="lg:col-span-2 flex flex-col gap-6">
                                <!-- Summary & Line Items -->
                                <div class="card bg-base-200 border border-base-content/10">
                                    <div class="card-body">
                                        <h2 class="card-title text-base">Summary</h2>
                                        <div v-for="item in selectedOrder.items" :key="item.id || item.variant_id" class="flex justify-between items-center py-2 border-b border-base-content/10 text-sm">
                                            <div>
                                                <div class="font-medium">{{ item.title }}</div>
                                                <div class="text-xs opacity-60">{{ item.variant_title }} × {{ item.quantity }}</div>
                                            </div>
                                            <div class="font-mono">{{ fmtCurrency(item.total ?? (item.unit_price * item.quantity), selectedOrder.currency_code) }}</div>
                                        </div>
                                        <div class="text-sm flex flex-col gap-1 pt-2">
                                            <div class="flex justify-between"><span>Subtotal</span><span>{{ fmtCurrency(selectedOrder.subtotal, selectedOrder.currency_code) }}</span></div>
                                            <div class="flex justify-between"><span>Shipping</span><span>{{ fmtCurrency(selectedOrder.shipping_total, selectedOrder.currency_code) }}</span></div>
                                            <div class="flex justify-between"><span>Tax</span><span>{{ fmtCurrency(selectedOrder.tax_total, selectedOrder.currency_code) }}</span></div>
                                            <div class="flex justify-between font-bold text-base pt-1 border-t border-base-content/10"><span>Total</span><span>{{ fmtCurrency(selectedOrder.total, selectedOrder.currency_code) }}</span></div>
                                        </div>
                                    </div>
                                </div>

                                <!-- Fulfillments -->
                                <div class="card bg-base-200 border border-base-content/10">
                                    <div class="card-body gap-3">
                                        <div class="flex items-center justify-between">
                                            <h2 class="card-title text-base">Fulfillments & Shipments</h2>
                                            <div class="flex gap-2">
                                                <button type="button" class="btn btn-xs btn-primary" @click="fulfillAllItems">Fulfill Items</button>
                                                <button type="button" class="btn btn-xs btn-secondary" @click="runOrderAction('ship')">Mark Shipped</button>
                                                <button type="button" class="btn btn-xs btn-success" @click="runOrderAction('deliver')">Mark Delivered</button>
                                            </div>
                                        </div>
                                        <input v-model="trackingInput" type="text" placeholder="Tracking number..." class="input input-bordered input-sm" />
                                        <div v-if="selectedOrder.fulfillments?.length" class="flex flex-col gap-2">
                                            <div v-for="f in selectedOrder.fulfillments" :key="f.id" class="p-3 bg-base-100 rounded border border-base-content/10 flex flex-wrap justify-between items-center gap-2 text-xs">
                                                <div>
                                                    <div class="font-mono font-semibold">{{ f.id }} · <span class="badge badge-xs">{{ f.status }}</span></div>
                                                    <div class="opacity-70">Tracking: {{ f.tracking_number || 'None' }}</div>
                                                </div>
                                                <div class="flex gap-1">
                                                    <button type="button" class="btn btn-xs" @click="runOrderAction('ship_fulfillment', { fulfillment_id: f.id, tracking_number: trackingInput })">Ship</button>
                                                    <button type="button" class="btn btn-xs btn-success" @click="runOrderAction('deliver_fulfillment', { fulfillment_id: f.id })">Deliver</button>
                                                    <button type="button" class="btn btn-xs btn-error btn-outline" @click="runOrderAction('cancel_fulfillment', { fulfillment_id: f.id })">Cancel</button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <!-- Payments & Refunds -->
                                <div class="card bg-base-200 border border-base-content/10">
                                    <div class="card-body gap-3">
                                        <div class="flex items-center justify-between">
                                            <h2 class="card-title text-base">Payments & Refunds</h2>
                                            <button type="button" class="btn btn-xs btn-primary" @click="runOrderAction('capture_payment')">Capture Full Payment</button>
                                        </div>
                                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                            <input v-model="refundForm.amount" type="number" step="0.01" placeholder="Refund amount" class="input input-bordered input-sm" />
                                            <select v-model="refundForm.reason_id" class="select select-bordered select-sm">
                                                <option value="">Refund reason...</option>
                                                <option v-for="rr in settingsData.refund_reasons" :key="rr.id" :value="rr.id">{{ rr.label }}</option>
                                            </select>
                                            <button type="button" class="btn btn-sm btn-warning" @click="submitPartialRefund">Issue Refund</button>
                                        </div>
                                        <input v-model="refundForm.note" type="text" placeholder="Refund note (optional)" class="input input-bordered input-xs" />
                                    </div>
                                </div>

                                <!-- Returns, Exchanges & Claims -->
                                <div class="card bg-base-200 border border-base-content/10">
                                    <div class="card-body gap-3">
                                        <h2 class="card-title text-base">Returns, Exchanges & Claims</h2>
                                        <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                            <select v-model="returnForm.type" class="select select-bordered select-sm">
                                                <option value="return">Return</option>
                                                <option value="exchange">Exchange</option>
                                                <option value="claim">Claim</option>
                                            </select>
                                            <select v-model="returnForm.reason_id" class="select select-bordered select-sm">
                                                <option value="">Return reason...</option>
                                                <option v-for="rr in settingsData.return_reasons" :key="rr.id" :value="rr.id">{{ rr.label }}</option>
                                            </select>
                                            <input v-model.number="returnForm.refund_amount" type="number" step="0.01" placeholder="Refund $" class="input input-bordered input-sm" />
                                            <button type="button" class="btn btn-sm btn-primary" @click="submitOrderReturn">Create {{ returnForm.type }}</button>
                                        </div>
                                        <div v-if="selectedOrder.returns?.length" class="flex flex-col gap-2">
                                            <div v-for="r in selectedOrder.returns" :key="r.id" class="p-2.5 bg-base-100 rounded flex justify-between items-center text-xs">
                                                <div>
                                                    <span class="font-mono font-bold">{{ r.id }}</span> ({{ r.type }}) · <span class="badge badge-xs">{{ r.status }}</span> · Refund {{ fmtCurrency(r.refund_amount, selectedOrder.currency_code) }}
                                                </div>
                                                <div class="flex gap-1" v-if="r.status === 'requested'">
                                                    <button type="button" class="btn btn-xs btn-success" @click="handleReturnAction(r, 'receive')">Mark Received</button>
                                                    <button type="button" class="btn btn-xs btn-error btn-outline" @click="handleReturnAction(r, 'cancel')">Cancel</button>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Right Sidebar: Customer & Timeline -->
                            <div class="flex flex-col gap-6">
                                <div class="card bg-base-200 border border-base-content/10">
                                    <div class="card-body text-sm gap-2">
                                        <div class="flex items-center justify-between">
                                            <h2 class="card-title text-base">Customer</h2>
                                            <button type="button" class="btn btn-xs btn-ghost" @click="openOrderAddressModal">Edit</button>
                                        </div>
                                        <div><span class="opacity-60">Email:</span> {{ selectedOrder.email }}</div>
                                        <div v-if="selectedOrder.shipping_address">
                                            <div class="opacity-60 text-xs mt-2">Shipping Address</div>
                                            <div>{{ selectedOrder.shipping_address.first_name }} {{ selectedOrder.shipping_address.last_name }}</div>
                                            <div>{{ selectedOrder.shipping_address.address_1 }}</div>
                                            <div>{{ selectedOrder.shipping_address.city }}, {{ selectedOrder.shipping_address.postal_code }}</div>
                                        </div>
                                    </div>
                                </div>
                                <div class="card bg-base-200 border border-base-content/10">
                                    <div class="card-body text-xs gap-2">
                                        <h2 class="card-title text-base">Activity Timeline</h2>
                                        <div v-if="!selectedOrder.events?.length" class="opacity-60">Order created {{ fmtDate(selectedOrder.created_at) }}</div>
                                        <div v-for="ev in selectedOrder.events" :key="ev.id" class="border-l-2 border-primary pl-2.5 py-1">
                                            <div class="font-semibold">{{ ev.title }}</div>
                                            <div class="opacity-60">{{ fmtDate(ev.created_at) }}</div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- DRAFT ORDERS -->
                    <section v-if="activeTab === 'draft-orders'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Draft Orders</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openDraftOrderModal()">+ Create Draft Order</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Draft</th><th>Email</th><th>Status</th><th>Total</th><th>Order</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!draftOrders.length"><td colspan="6" class="text-center py-8 opacity-60">No draft orders yet.</td></tr>
                                    <tr v-for="d in draftOrders" :key="d.id" class="hover">
                                        <td class="font-mono font-semibold">#{{ d.display_id }}</td>
                                        <td>{{ d.email || '-' }}</td>
                                        <td><span :class="['badge badge-sm', d.status === 'completed' ? 'badge-success' : 'badge-warning']">{{ d.status }}</span></td>
                                        <td>{{ fmtCurrency(d.total, d.currency_code) }}</td>
                                        <td class="font-mono text-xs">{{ d.order_id || '-' }}</td>
                                        <td class="flex gap-1">
                                            <button v-if="d.status !== 'completed'" type="button" class="btn btn-xs btn-primary" @click="convertDraftOrder(d)">Convert to Order</button>
                                            <button type="button" class="btn btn-xs" @click="openDraftOrderModal(d)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteDraftOrder(d)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- RETURNS & CLAIMS -->
                    <section v-if="activeTab === 'returns'" class="flex flex-col gap-4">
                        <h1 class="text-2xl font-bold">Returns, Exchanges & Claims</h1>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>ID</th><th>Order</th><th>Type</th><th>Status</th><th>Refund</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!returnsList.length"><td colspan="6" class="text-center py-8 opacity-60">No returns or claims recorded.</td></tr>
                                    <tr v-for="r in returnsList" :key="r.id" class="hover">
                                        <td class="font-mono text-xs">{{ r.id }}</td>
                                        <td class="font-mono text-xs">{{ r.order_id }}</td>
                                        <td><span class="badge badge-sm badge-outline">{{ r.type }}</span></td>
                                        <td><span class="badge badge-sm">{{ r.status }}</span></td>
                                        <td>{{ fmtCurrency(r.refund_amount) }}</td>
                                        <td class="flex gap-1">
                                            <button v-if="r.status === 'requested'" type="button" class="btn btn-xs btn-success" @click="handleReturnAction(r, 'receive')">Receive</button>
                                            <button v-if="r.status === 'requested'" type="button" class="btn btn-xs btn-error btn-outline" @click="handleReturnAction(r, 'cancel')">Cancel</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- PRODUCTS LIST -->
                    <section v-if="activeTab === 'products'" class="flex flex-col gap-4">
                        <div class="flex flex-wrap items-center justify-between gap-3">
                            <h1 class="text-2xl font-bold">Products</h1>
                            <div class="flex gap-2">
                                <input v-model="productSearch" @keyup.enter="loadTabData('products')" type="search" placeholder="Search products..." class="input input-bordered input-sm" />
                                <button type="button" class="btn btn-sm" @click="loadTabData('products')">Search</button>
                                <button type="button" class="btn btn-sm btn-primary" @click="openProductEditor()">+ New Product</button>
                            </div>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Product</th><th>Collection</th><th>Price</th><th>Stock</th><th>Status</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!products.length"><td colspan="6" class="text-center py-8 opacity-60">No products found.</td></tr>
                                    <tr v-for="p in products" :key="p.id" class="hover">
                                        <td>
                                            <div class="flex items-center gap-3">
                                                <img v-if="p.thumbnail" :src="p.thumbnail" :alt="p.title" class="w-10 h-10 rounded object-cover bg-base-300" />
                                                <div>
                                                    <div class="font-semibold">{{ p.title }}</div>
                                                    <div class="text-xs opacity-60">/{{ p.handle }}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td class="text-sm">{{ p.collection?.title || '-' }}</td>
                                        <td>{{ fmtCurrency(productMinPrice(p)) }}</td>
                                        <td>{{ productStockTotal(p) }} ({{ p.variants?.length || 0 }} var)</td>
                                        <td><span :class="['badge badge-sm', p.is_published !== false ? 'badge-success' : 'badge-ghost']">{{ p.is_published !== false ? 'Published' : 'Draft' }}</span></td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs btn-primary" @click="openProductEditor(p, true)">Detail</button>
                                            <button type="button" class="btn btn-xs" @click="openProductEditor(p, false)">Quick Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteProduct(p)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- PRODUCT DETAIL PAGE -->
                    <section v-if="activeTab === 'product-detail' && editingProduct" class="flex flex-col gap-6">
                        <div class="flex items-center justify-between">
                            <div class="flex items-center gap-3">
                                <button type="button" class="btn btn-sm btn-ghost" @click="editingProduct = null; switchTab('products')">← Products</button>
                                <h1 class="text-2xl font-bold">{{ editingProduct.title }}</h1>
                            </div>
                            <button type="button" class="btn btn-sm btn-primary" @click="saveProduct">Save Changes</button>
                        </div>
                        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            <div class="lg:col-span-2 flex flex-col gap-4">
                                <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                                    <h2 class="card-title text-base">General</h2>
                                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <input v-model="editingProduct.title" type="text" placeholder="Title" class="input input-bordered input-sm" />
                                        <input v-model="editingProduct.handle" type="text" placeholder="Handle" class="input input-bordered input-sm" />
                                    </div>
                                    <input v-model="editingProduct.subtitle" type="text" placeholder="Subtitle" class="input input-bordered input-sm" />
                                    <textarea v-model="editingProduct.description" rows="3" placeholder="Description" class="textarea textarea-bordered textarea-sm"></textarea>
                                    <input v-model="editingProduct.thumbnail" type="text" placeholder="Thumbnail URL" class="input input-bordered input-sm" />
                                </div></div>

                                <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                                    <div class="flex items-center justify-between">
                                        <h2 class="card-title text-base">Media & Gallery</h2>
                                        <span v-if="uploadingMedia" class="loading loading-spinner loading-xs"></span>
                                    </div>
                                    <div
                                        class="border-2 border-dashed border-base-content/20 rounded-lg p-4 text-center hover:border-primary/60 transition-colors"
                                        @dragover.prevent
                                        @drop.prevent="uploadProductImages($event)"
                                    >
                                        <p class="text-xs opacity-70 mb-2">Drag and drop product images here, or pick files</p>
                                        <input type="file" multiple accept="image/*" class="file-input file-input-bordered file-input-xs w-full max-w-xs" @change="uploadProductImages($event)" />
                                    </div>
                                    <div class="flex gap-2">
                                        <input v-model="newImageUrl" type="text" placeholder="Or paste image URL (https://...)" class="input input-bordered input-xs flex-1" @keyup.enter="addProductImageUrl" />
                                        <button type="button" class="btn btn-xs btn-outline" @click="addProductImageUrl">+ Add URL</button>
                                    </div>
                                    <div v-if="(editingProduct.images || []).length > 0" class="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-1">
                                        <div v-for="(img, idx) in editingProduct.images" :key="idx" class="border border-base-content/15 rounded-lg p-2 bg-base-100 flex flex-col gap-2">
                                            <img :src="typeof img === 'string' ? img : img.url" alt="Product media" class="w-full h-24 object-cover rounded bg-base-300" />
                                            <div class="flex items-center justify-between gap-1">
                                                <button
                                                    type="button"
                                                    :class="['btn btn-xs flex-1', editingProduct.thumbnail === (typeof img === 'string' ? img : img.url) ? 'btn-primary' : 'btn-ghost']"
                                                    @click="setProductThumbnail(typeof img === 'string' ? img : img.url)"
                                                >
                                                    {{ editingProduct.thumbnail === (typeof img === 'string' ? img : img.url) ? 'Thumb' : 'Set Thumb' }}
                                                </button>
                                                <button type="button" class="btn btn-xs btn-ghost px-1" :disabled="idx === 0" @click="moveProductImage(idx, -1)">←</button>
                                                <button type="button" class="btn btn-xs btn-ghost px-1" :disabled="idx === editingProduct.images.length - 1" @click="moveProductImage(idx, 1)">→</button>
                                                <button type="button" class="btn btn-xs btn-ghost text-error px-1" @click="removeProductImage(idx)">✕</button>
                                            </div>
                                        </div>
                                    </div>
                                </div></div>

                                <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                                    <div class="flex items-center justify-between">
                                        <h2 class="card-title text-base">Options & Variants</h2>
                                        <button type="button" class="btn btn-xs btn-outline" @click="editingProduct.variants.push({ id: '', title: 'New Variant', sku: '', base_price_usd: 25, inventory_quantity: 10 })">+ Add Variant</button>
                                    </div>
                                    <div class="flex flex-wrap gap-2 items-center bg-base-100 p-2 rounded">
                                        <span class="text-xs opacity-70">Matrix Generator:</span>
                                        <input v-model="optionGen.values" type="text" placeholder="S,M,L|Black,White" class="input input-bordered input-xs flex-1" />
                                        <button type="button" class="btn btn-xs btn-secondary" @click="generateVariantsFromOptions">Generate Variants</button>
                                    </div>
                                    <div v-for="(v, idx) in editingProduct.variants" :key="idx" class="grid grid-cols-2 sm:grid-cols-5 gap-2 items-center">
                                        <input v-model="v.title" type="text" placeholder="Title" class="input input-bordered input-xs col-span-2 sm:col-span-2" />
                                        <input v-model="v.sku" type="text" placeholder="SKU" class="input input-bordered input-xs" />
                                        <input v-model.number="v.base_price_usd" type="number" step="0.01" placeholder="USD" class="input input-bordered input-xs" />
                                        <div class="flex gap-1">
                                            <input v-model.number="v.inventory_quantity" type="number" placeholder="Qty" class="input input-bordered input-xs w-16" />
                                            <button type="button" class="btn btn-xs btn-ghost text-error" @click="editingProduct.variants.splice(idx, 1)">✕</button>
                                        </div>
                                    </div>
                                </div></div>
                            </div>
                            <div class="flex flex-col gap-4">
                                <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                                    <h2 class="card-title text-base">Organization</h2>
                                    <label class="label cursor-pointer justify-start gap-2">
                                        <input v-model="editingProduct.is_published" type="checkbox" class="checkbox checkbox-sm checkbox-primary" />
                                        <span class="label-text text-sm">Published</span>
                                    </label>
                                    <select v-model="editingProduct.collection_id" class="select select-bordered select-sm">
                                        <option value="">No collection</option>
                                        <option v-for="col in collections" :key="col.id" :value="col.id">{{ col.title }}</option>
                                    </select>
                                    <input v-model="editingProduct.tags_csv" type="text" placeholder="Tags (comma separated)" class="input input-bordered input-sm" />
                                    <input v-model="editingProduct.material" type="text" placeholder="Material" class="input input-bordered input-sm" />
                                    <input v-model="editingProduct.origin_country" type="text" placeholder="Origin Country (e.g. PT)" class="input input-bordered input-sm" />
                                </div></div>
                            </div>
                        </div>
                    </section>

                    <!-- COLLECTIONS -->
                    <section v-if="activeTab === 'collections'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Collections</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openCollectionModal()">+ New Collection</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Title</th><th>Handle</th><th>ID</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="c in collections" :key="c.id" class="hover">
                                        <td class="font-semibold">{{ c.title }}</td>
                                        <td class="font-mono text-xs">{{ c.handle }}</td>
                                        <td class="font-mono text-xs opacity-60">{{ c.id }}</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openCollectionModal(c)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteCollection(c)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- CATEGORIES -->
                    <section v-if="activeTab === 'categories'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Categories</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openCategoryModal()">+ New Category</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Name</th><th>Handle</th><th>Parent</th><th>Description</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="c in categories" :key="c.id" class="hover">
                                        <td class="font-semibold">{{ c.name }}</td>
                                        <td class="font-mono text-xs">{{ c.handle }}</td>
                                        <td class="font-mono text-xs opacity-60">{{ c.parent_category_id || '-' }}</td>
                                        <td class="text-xs opacity-75">{{ c.description }}</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openCategoryModal(c)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteCategory(c)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- PRICE LISTS -->
                    <section v-if="activeTab === 'price-lists'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Price Lists</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openPriceListModal()">+ New Price List</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Title</th><th>Type</th><th>Status</th><th>Overrides</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!priceLists.length"><td colspan="5" class="text-center py-8 opacity-60">No price lists created.</td></tr>
                                    <tr v-for="pl in priceLists" :key="pl.id" class="hover">
                                        <td class="font-semibold">{{ pl.title }}</td>
                                        <td><span class="badge badge-sm badge-outline">{{ pl.type }}</span></td>
                                        <td><span :class="['badge badge-sm', pl.status === 'active' ? 'badge-success' : 'badge-ghost']">{{ pl.status }}</span></td>
                                        <td>{{ pl.prices?.length || 0 }} prices</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openPriceListModal(pl)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deletePriceList(pl)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- INVENTORY ITEMS -->
                    <section v-if="activeTab === 'inventory'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Inventory Items</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openInventoryModal()">+ New Inventory Item</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>SKU</th><th>Title</th><th>Location</th><th>Stocked</th><th>Reserved</th><th>Available</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!inventoryItems.length"><td colspan="7" class="text-center py-8 opacity-60">No inventory items yet.</td></tr>
                                    <tr v-for="item in inventoryItems" :key="item.id" class="hover">
                                        <td class="font-mono font-semibold">{{ item.sku }}</td>
                                        <td>{{ item.title }}</td>
                                        <td class="text-xs">{{ item.location_id }}</td>
                                        <td>{{ item.stocked_quantity }}</td>
                                        <td>{{ item.reserved_quantity }}</td>
                                        <td class="font-bold">{{ Math.max(0, (item.stocked_quantity || 0) - (item.reserved_quantity || 0)) }}</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openInventoryModal(item)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteInventoryItem(item)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- RESERVATIONS -->
                    <section v-if="activeTab === 'reservations'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Stock Reservations</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openReservationModal()">+ New Reservation</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>ID</th><th>Inventory Item</th><th>Location</th><th>Order</th><th>Qty</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!reservations.length"><td colspan="6" class="text-center py-8 opacity-60">No active reservations.</td></tr>
                                    <tr v-for="r in reservations" :key="r.id" class="hover">
                                        <td class="font-mono text-xs">{{ r.id }}</td>
                                        <td class="font-mono text-xs">{{ r.inventory_item_id }}</td>
                                        <td class="text-xs">{{ r.location_id }}</td>
                                        <td class="font-mono text-xs">{{ r.order_id || '-' }}</td>
                                        <td class="font-bold">{{ r.quantity }}</td>
                                        <td><button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteReservation(r)">Release</button></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- STOCK LOCATIONS -->
                    <section v-if="activeTab === 'locations'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Stock Locations</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openLocationModal()">+ New Location</button>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div v-for="loc in stockLocations" :key="loc.id" class="card bg-base-200 border border-base-content/10">
                                <div class="card-body">
                                    <div class="flex justify-between items-start">
                                        <div>
                                            <h2 class="card-title text-base">{{ loc.name }}</h2>
                                            <div class="text-xs opacity-70">{{ loc.address?.address_1 }} · {{ loc.address?.city }} {{ loc.address?.country_code?.toUpperCase() }}</div>
                                        </div>
                                        <div class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openLocationModal(loc)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteLocation(loc)">Delete</button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- CUSTOMERS -->
                    <section v-if="activeTab === 'customers'" class="flex flex-col gap-4">
                        <div class="flex flex-wrap items-center justify-between gap-3">
                            <h1 class="text-2xl font-bold">Customers</h1>
                            <div class="flex gap-2">
                                <input v-model="customerSearch" @keyup.enter="loadTabData('customers')" type="search" placeholder="Search email or name..." class="input input-bordered input-sm" />
                                <button type="button" class="btn btn-sm" @click="loadTabData('customers')">Search</button>
                                <button type="button" class="btn btn-sm btn-primary" @click="openCustomerModal()">+ New Customer</button>
                            </div>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Name</th><th>Email</th><th>Verified</th><th>Orders</th><th>Spent</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!customers.length"><td colspan="6" class="text-center py-8 opacity-60">No customers found.</td></tr>
                                    <tr v-for="c in customers" :key="c.id" class="hover">
                                        <td class="font-semibold">{{ c.first_name }} {{ c.last_name }}</td>
                                        <td>{{ c.email }}</td>
                                        <td><span :class="['badge badge-sm', c.verified ? 'badge-success' : 'badge-warning']">{{ c.verified ? 'Verified' : 'Pending' }}</span></td>
                                        <td>{{ c.order_count }}</td>
                                        <td>{{ fmtCurrency(c.total_spent) }}</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="selectedCustomer = c">Details</button>
                                            <button type="button" class="btn btn-xs" @click="openCustomerModal(c)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteCustomer(c)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- CUSTOMER GROUPS -->
                    <section v-if="activeTab === 'customer-groups'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Customer Groups</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openGroupModal()">+ New Group</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Name</th><th>ID</th><th>Members</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="g in customerGroups" :key="g.id" class="hover">
                                        <td class="font-semibold">{{ g.name }}</td>
                                        <td class="font-mono text-xs opacity-60">{{ g.id }}</td>
                                        <td>{{ g.customer_ids?.length || 0 }} customers</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openGroupModal(g)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteGroup(g)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- PROMOTIONS -->
                    <section v-if="activeTab === 'promotions'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Promotions</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openPromotionModal()">+ New Promotion</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Method</th><th>Status</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="p in promotions" :key="p.id" class="hover">
                                        <td class="font-mono font-bold">{{ p.code }}</td>
                                        <td>{{ p.type }}</td>
                                        <td>{{ p.type === 'percentage' ? p.value + '%' : p.type === 'fixed' ? fmtCurrency(p.value) : 'Free shipping' }}</td>
                                        <td><span class="badge badge-xs badge-outline">{{ p.is_automatic ? 'Automatic' : 'Code' }}</span></td>
                                        <td><button type="button" @click="togglePromotion(p)" :class="['badge badge-sm cursor-pointer', p.active ? 'badge-success' : 'badge-ghost']">{{ p.active ? 'Active' : 'Paused' }}</button></td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openPromotionModal(p)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deletePromotion(p)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- CAMPAIGNS -->
                    <section v-if="activeTab === 'campaigns'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Campaigns</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openCampaignModal()">+ New Campaign</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table">
                                <thead><tr><th>Name</th><th>Identifier</th><th>Budget</th><th>Used</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!campaigns.length"><td colspan="5" class="text-center py-8 opacity-60">No campaigns created.</td></tr>
                                    <tr v-for="c in campaigns" :key="c.id" class="hover">
                                        <td class="font-semibold">{{ c.name }}</td>
                                        <td class="font-mono text-xs">{{ c.campaign_identifier }}</td>
                                        <td>{{ c.budget_limit }} ({{ c.budget_type }})</td>
                                        <td>{{ c.budget_used || 0 }}</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openCampaignModal(c)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteCampaign(c)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- REGIONS -->
                    <section v-if="activeTab === 'regions'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Regions & Store Policies</h1>
                            <button type="button" class="btn btn-sm btn-primary" @click="openRegionModal()">+ New Region</button>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                            <div v-for="r in regions" :key="r.id" class="card bg-base-200 border border-base-content/10">
                                <div class="card-body gap-2">
                                    <div class="flex items-start justify-between">
                                        <div>
                                            <h2 class="card-title text-base">{{ r.name }}</h2>
                                            <div class="text-xs font-mono opacity-70">{{ r.currency_code?.toUpperCase() }} · rate {{ r.rate }}</div>
                                        </div>
                                        <div class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="openRegionModal(r)">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteRegion(r)">Delete</button>
                                        </div>
                                    </div>
                                    <div class="text-xs opacity-75">Countries: {{ (r.countries || []).map((c) => c.iso_2.toUpperCase()).join(', ') || 'None' }}</div>
                                    <div class="divider my-0.5"></div>
                                    <div class="text-xs flex flex-col gap-1">
                                        <div>Shipping: {{ fmtCurrency(r.metadata?.shipping_rate ?? 10, r.currency_code) }}</div>
                                        <div>Returns: {{ r.metadata?.return_window_days ?? 30 }} days ({{ r.metadata?.free_returns ? 'Free' : 'Paid' }})</div>
                                        <div>Delivery: {{ r.metadata?.handling_days_min ?? 0 }}-{{ r.metadata?.handling_days_max ?? 1 }}d handling + {{ r.metadata?.transit_days_min ?? 2 }}-{{ r.metadata?.transit_days_max ?? 3 }}d transit</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <!-- STORE SETTINGS -->
                    <section v-if="activeTab === 'settings'" class="flex flex-col gap-4">
                        <h1 class="text-2xl font-bold">Store Settings</h1>
                        <div class="tabs tabs-boxed bg-base-200 p-1 flex-wrap">
                            <button v-for="st in ['store','tax_regions','sales_channels','shipping','reasons','api_keys','taxonomy']" :key="st"
                                type="button" :class="['tab tab-sm', settingsSubTab === st ? 'tab-active' : '']"
                                @click="settingsSubTab = st">{{ st.replace('_', ' ').toUpperCase() }}</button>
                        </div>

                        <div v-if="settingsSubTab === 'store'" class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3 max-w-xl">
                            <h2 class="card-title text-base">General Store</h2>
                            <input v-model="settingsData.store.name" type="text" placeholder="Store Name" class="input input-bordered input-sm" />
                            <input v-model="settingsData.store.default_currency_code" type="text" placeholder="Default Currency (e.g. usd)" class="input input-bordered input-sm" />
                            <button type="button" class="btn btn-sm btn-primary w-fit" @click="saveSettingsResource('store', settingsData.store)">Save Store Settings</button>
                        </div></div>

                        <div v-if="settingsSubTab === 'tax_regions'" class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                            <div class="flex justify-between items-center">
                                <h2 class="card-title text-base">Tax Regions</h2>
                                <button type="button" class="btn btn-xs btn-primary" @click="editingTaxRegion = { id: '', country_code: '', name: '', rate: 20, is_tax_inclusive: true }">+ Add Tax Region</button>
                            </div>
                            <table class="table table-sm">
                                <thead><tr><th>Country</th><th>Name</th><th>Rate %</th><th>Tax Inclusive</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="tr in settingsData.tax_regions" :key="tr.id">
                                        <td class="font-mono uppercase">{{ tr.country_code }}</td>
                                        <td>{{ tr.name }}</td>
                                        <td>{{ tr.rate }}%</td>
                                        <td>{{ tr.is_tax_inclusive ? 'Yes' : 'No' }}</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="editingTaxRegion = { ...tr }">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('tax_region', tr.id)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div></div>

                        <div v-if="settingsSubTab === 'sales_channels'" class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                            <div class="flex justify-between items-center">
                                <h2 class="card-title text-base">Sales Channels</h2>
                                <button type="button" class="btn btn-xs btn-primary" @click="editingSalesChannel = { id: '', name: '', description: '', is_disabled: false }">+ Add Channel</button>
                            </div>
                            <table class="table table-sm">
                                <thead><tr><th>Name</th><th>ID</th><th>Status</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="sc in settingsData.sales_channels" :key="sc.id">
                                        <td class="font-semibold">{{ sc.name }}</td>
                                        <td class="font-mono text-xs">{{ sc.id }}</td>
                                        <td><span :class="['badge badge-xs', sc.is_disabled ? 'badge-ghost' : 'badge-success']">{{ sc.is_disabled ? 'Disabled' : 'Active' }}</span></td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="editingSalesChannel = { ...sc }">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('sales_channel', sc.id)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div></div>

                        <div v-if="settingsSubTab === 'shipping'" class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                            <div class="flex justify-between items-center">
                                <h2 class="card-title text-base">Shipping Options</h2>
                                <button type="button" class="btn btn-xs btn-primary" @click="editingShippingOption = { id: '', name: '', amount: 10, min_subtotal: 0, enabled: true }">+ Add Shipping Option</button>
                            </div>
                            <table class="table table-sm">
                                <thead><tr><th>Name</th><th>Amount</th><th>Free Threshold</th><th>Status</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="so in settingsData.shipping_options" :key="so.id">
                                        <td class="font-semibold">{{ so.name }}</td>
                                        <td>{{ fmtCurrency(so.amount) }}</td>
                                        <td>{{ so.min_subtotal ? fmtCurrency(so.min_subtotal) : '-' }}</td>
                                        <td>{{ so.enabled ? 'Enabled' : 'Disabled' }}</td>
                                        <td class="flex gap-1">
                                            <button type="button" class="btn btn-xs" @click="editingShippingOption = { ...so }">Edit</button>
                                            <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('shipping_option', so.id)">Delete</button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div></div>

                        <div v-if="settingsSubTab === 'reasons'" class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-2">
                                <div class="flex justify-between items-center">
                                    <h2 class="card-title text-base">Return Reasons</h2>
                                    <button type="button" class="btn btn-xs btn-primary" @click="editingReason = { resource: 'return_reason', id: '', label: '', description: '' }">+ Add</button>
                                </div>
                                <div v-for="rr in settingsData.return_reasons" :key="rr.id" class="flex justify-between items-center text-sm py-1 border-b border-base-content/10">
                                    <span>{{ rr.label }}</span>
                                    <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('return_reason', rr.id)">Delete</button>
                                </div>
                            </div></div>
                            <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-2">
                                <div class="flex justify-between items-center">
                                    <h2 class="card-title text-base">Refund Reasons</h2>
                                    <button type="button" class="btn btn-xs btn-primary" @click="editingReason = { resource: 'refund_reason', id: '', label: '', description: '' }">+ Add</button>
                                </div>
                                <div v-for="rr in settingsData.refund_reasons" :key="rr.id" class="flex justify-between items-center text-sm py-1 border-b border-base-content/10">
                                    <span>{{ rr.label }}</span>
                                    <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('refund_reason', rr.id)">Delete</button>
                                </div>
                            </div></div>
                        </div>

                        <div v-if="settingsSubTab === 'api_keys'" class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                            <div class="flex justify-between items-center">
                                <h2 class="card-title text-base">Publishable & Secret API Keys</h2>
                                <button type="button" class="btn btn-xs btn-primary" @click="editingApiKey = { id: '', title: '', type: 'publishable' }">+ Create Key</button>
                            </div>
                            <table class="table table-sm">
                                <thead><tr><th>Title</th><th>Type</th><th>Token</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-for="k in settingsData.api_keys" :key="k.id">
                                        <td class="font-semibold">{{ k.title }}</td>
                                        <td><span class="badge badge-xs badge-outline">{{ k.type }}</span></td>
                                        <td class="font-mono text-xs">{{ k.redacted || k.token }}</td>
                                        <td><button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('api_key', k.id)">Delete</button></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div></div>

                        <div v-if="settingsSubTab === 'taxonomy'" class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-2">
                                <div class="flex justify-between items-center">
                                    <h2 class="card-title text-base">Product Types</h2>
                                    <button type="button" class="btn btn-xs btn-primary" @click="editingTaxonomy = { resource: 'product_type', id: '', value: '' }">+ Add</button>
                                </div>
                                <div v-for="pt in settingsData.product_types" :key="pt.id" class="flex justify-between items-center text-sm py-1 border-b border-base-content/10">
                                    <span>{{ pt.value }}</span>
                                    <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('product_type', pt.id)">Delete</button>
                                </div>
                            </div></div>
                            <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-2">
                                <div class="flex justify-between items-center">
                                    <h2 class="card-title text-base">Tags</h2>
                                    <button type="button" class="btn btn-xs btn-primary" @click="editingTaxonomy = { resource: 'tag', id: '', value: '' }">+ Add</button>
                                </div>
                                <div v-for="t in settingsData.tags" :key="t.id" class="flex justify-between items-center text-sm py-1 border-b border-base-content/10">
                                    <span>{{ t.value }}</span>
                                    <button type="button" class="btn btn-xs btn-error btn-outline" @click="deleteSettingsResource('tag', t.id)">Delete</button>
                                </div>
                            </div></div>
                        </div>
                    </section>
                </main>
            </div>

                    <!-- SETTINGS: USERS -->
                    <section v-if="activeTab === 'settings-users'" class="flex flex-col gap-4">
                        <h1 class="text-2xl font-bold">Admin Users</h1>
                        <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                            <h2 class="card-title text-base">Add Superuser</h2>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input v-model="newAdminUser.email" type="email" placeholder="admin@example.com" class="input input-bordered input-sm" />
                                <input v-model="newAdminUser.password" type="password" placeholder="Password (min 8 chars)" class="input input-bordered input-sm" />
                                <button type="button" class="btn btn-sm btn-primary" @click="createNewAdminUser">Create Admin User</button>
                            </div>
                        </div></div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table table-sm">
                                <thead><tr><th>Email</th><th>ID</th><th>Created</th><th></th></tr></thead>
                                <tbody>
                                    <tr v-if="!adminUsers.length"><td colspan="4" class="text-center py-6 opacity-60">No superusers found (using ENV fallback).</td></tr>
                                    <tr v-for="u in adminUsers" :key="u.id" class="hover">
                                        <td class="font-semibold">{{ u.email }}</td>
                                        <td class="font-mono text-xs opacity-60">{{ u.id }}</td>
                                        <td class="text-xs opacity-70">{{ fmtDate(u.created) }}</td>
                                        <td><button type="button" class="btn btn-xs btn-error btn-outline" :disabled="adminUser?.email === u.email" @click="removeAdminUser(u)">Delete</button></td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- SETTINGS: WORKFLOWS / AUDIT LOGS -->
                    <section v-if="activeTab === 'settings-workflows'" class="flex flex-col gap-4">
                        <div class="flex items-center justify-between">
                            <h1 class="text-2xl font-bold">Audit Logs & Workflow Events</h1>
                            <button type="button" class="btn btn-sm btn-outline" @click="loadTabData('settings-workflows')">Refresh</button>
                        </div>
                        <div class="card bg-base-200 border border-base-content/10 overflow-x-auto">
                            <table class="table table-sm">
                                <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th><th>Summary</th></tr></thead>
                                <tbody>
                                    <tr v-if="!auditLogs.length"><td colspan="5" class="text-center py-6 opacity-60">No audit events recorded yet.</td></tr>
                                    <tr v-for="ev in auditLogs" :key="ev.id" class="hover">
                                        <td class="text-xs opacity-70">{{ fmtDate(ev.created) }}</td>
                                        <td class="text-xs font-mono">{{ ev.actor }}</td>
                                        <td><span class="badge badge-xs badge-outline font-mono">{{ ev.action }}</span></td>
                                        <td class="text-xs font-mono">{{ ev.resource_type }} {{ ev.resource_id }}</td>
                                        <td class="text-sm">{{ ev.summary }}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </section>

                    <!-- SETTINGS: PROFILE -->
                    <section v-if="activeTab === 'settings-profile'" class="flex flex-col gap-4 max-w-xl">
                        <h1 class="text-2xl font-bold">Profile & Preferences</h1>
                        <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                            <h2 class="card-title text-base">Account</h2>
                            <div class="text-sm"><span class="opacity-60">Signed in as:</span> <span class="font-mono font-semibold">{{ adminUser?.email }}</span></div>
                            <div class="flex items-center gap-3 mt-1">
                                <span class="text-sm opacity-70">Theme:</span>
                                <button type="button" class="btn btn-sm btn-outline" @click="toggleTheme">Toggle Dark / Nord Theme</button>
                            </div>
                        </div></div>
                        <div class="card bg-base-200 border border-base-content/10"><div class="card-body gap-3">
                            <h2 class="card-title text-base">Change Password</h2>
                            <input v-model="profilePassword.current_password" type="password" placeholder="Current Password" class="input input-bordered input-sm" />
                            <input v-model="profilePassword.new_password" type="password" placeholder="New Password (min 8 chars)" class="input input-bordered input-sm" />
                            <input v-model="profilePassword.confirm_password" type="password" placeholder="Confirm New Password" class="input input-bordered input-sm" />
                            <button type="button" class="btn btn-sm btn-primary w-fit" @click="submitProfilePasswordChange">Update Password</button>
                        </div></div>
                    </section>

            <!-- MODALS -->
                    <div v-if="editingOrderAddress" class="modal modal-open">
                        <div class="modal-box flex flex-col gap-3">
                            <h3 class="font-bold text-lg">Edit Order Contact & Shipping Address</h3>
                            <input v-model="editingOrderAddress.email" type="email" placeholder="Customer Email" class="input input-bordered input-sm" />
                            <div class="grid grid-cols-2 gap-2">
                                <input v-model="editingOrderAddress.first_name" type="text" placeholder="First Name" class="input input-bordered input-sm" />
                                <input v-model="editingOrderAddress.last_name" type="text" placeholder="Last Name" class="input input-bordered input-sm" />
                            </div>
                            <input v-model="editingOrderAddress.address_1" type="text" placeholder="Street Address" class="input input-bordered input-sm" />
                            <div class="grid grid-cols-3 gap-2">
                                <input v-model="editingOrderAddress.city" type="text" placeholder="City" class="input input-bordered input-sm" />
                                <input v-model="editingOrderAddress.postal_code" type="text" placeholder="Postal Code" class="input input-bordered input-sm" />
                                <input v-model="editingOrderAddress.country_code" type="text" placeholder="Country (us)" class="input input-bordered input-sm" />
                            </div>
                            <div class="modal-action">
                                <button type="button" class="btn btn-sm" @click="editingOrderAddress = null">Cancel</button>
                                <button type="button" class="btn btn-sm btn-primary" @click="saveOrderAddress">Save Address</button>
                            </div>
                        </div>
                    </div>
            <div v-if="editingDraftOrder" class="modal modal-open">
                <div class="modal-box max-w-lg flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingDraftOrder.id ? 'Edit Draft Order' : 'New Draft Order' }}</h3>
                    <input v-model="editingDraftOrder.email" type="email" placeholder="Customer Email" class="input input-bordered input-sm" />
                    <select v-model="editingDraftOrder.region_id" class="select select-bordered select-sm">
                        <option v-for="r in regions" :key="r.id" :value="r.id">{{ r.name }} ({{ r.currency_code?.toUpperCase() }})</option>
                    </select>
                    <div class="text-xs font-semibold">Line Items</div>
                    <div v-for="(it, idx) in editingDraftOrder.items" :key="idx" class="grid grid-cols-4 gap-2">
                        <input v-model="it.title" type="text" placeholder="Item title" class="input input-bordered input-xs col-span-2" />
                        <input v-model.number="it.quantity" type="number" placeholder="Qty" class="input input-bordered input-xs" />
                        <input v-model.number="it.unit_price" type="number" step="0.01" placeholder="Price" class="input input-bordered input-xs" />
                    </div>
                    <button type="button" class="btn btn-xs btn-outline w-fit" @click="editingDraftOrder.items.push({ title: 'Item', quantity: 1, unit_price: 20 })">+ Add Item</button>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingDraftOrder = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveDraftOrder">Save Draft</button>
                    </div>
                </div>
            </div>

            <div v-if="editingProduct && activeTab !== 'product-detail'" class="modal modal-open">
                <div class="modal-box max-w-2xl flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingProduct.id ? 'Edit Product' : 'New Product' }}</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input v-model="editingProduct.title" type="text" placeholder="Title" class="input input-bordered input-sm" />
                        <input v-model="editingProduct.handle" type="text" placeholder="Handle" class="input input-bordered input-sm" />
                    </div>
                    <input v-model="editingProduct.thumbnail" type="text" placeholder="Thumbnail URL" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingProduct = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveProduct">Save Product</button>
                    </div>
                </div>
            </div>

            <div v-if="editingCollection" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingCollection.id ? 'Edit Collection' : 'New Collection' }}</h3>
                    <input v-model="editingCollection.title" type="text" placeholder="Title" class="input input-bordered input-sm" />
                    <input v-model="editingCollection.handle" type="text" placeholder="Handle" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingCollection = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveCollection">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingCategory" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingCategory.id ? 'Edit Category' : 'New Category' }}</h3>
                    <input v-model="editingCategory.name" type="text" placeholder="Name" class="input input-bordered input-sm" />
                    <input v-model="editingCategory.handle" type="text" placeholder="Handle" class="input input-bordered input-sm" />
                    <input v-model="editingCategory.parent_category_id" type="text" placeholder="Parent Category ID (optional)" class="input input-bordered input-sm" />
                    <textarea v-model="editingCategory.description" rows="2" placeholder="Description" class="textarea textarea-bordered textarea-sm"></textarea>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingCategory = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveCategory">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingPriceList" class="modal modal-open">
                <div class="modal-box max-w-3xl flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingPriceList.id ? 'Edit Price List' : 'New Price List' }}</h3>
                    <input v-model="editingPriceList.title" type="text" placeholder="Title" class="input input-bordered input-sm" />
                    <div class="grid grid-cols-2 gap-2">
                        <select v-model="editingPriceList.type" class="select select-bordered select-sm"><option value="sale">Sale</option><option value="override">Override</option></select>
                        <select v-model="editingPriceList.status" class="select select-bordered select-sm"><option value="draft">Draft</option><option value="active">Active</option></select>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label class="form-control">
                            <span class="label-text text-xs opacity-70 mb-1">Starts At (optional)</span>
                            <input v-model="editingPriceList.starts_at" type="datetime-local" class="input input-bordered input-sm" />
                        </label>
                        <label class="form-control">
                            <span class="label-text text-xs opacity-70 mb-1">Ends At (optional)</span>
                            <input v-model="editingPriceList.ends_at" type="datetime-local" class="input input-bordered input-sm" />
                        </label>
                    </div>
                    <textarea v-model="editingPriceList.description" rows="2" placeholder="Description" class="textarea textarea-bordered textarea-sm"></textarea>
                    <div v-if="customerGroups.length > 0" class="flex flex-col gap-1">
                        <span class="text-xs font-semibold opacity-70">Customer Groups (leave empty for all customers)</span>
                        <div class="flex flex-wrap gap-2">
                            <label v-for="cg in customerGroups" :key="cg.id" class="label cursor-pointer gap-1.5 bg-base-200 px-2 py-1 rounded">
                                <input type="checkbox" class="checkbox checkbox-xs checkbox-primary" :checked="(editingPriceList.customer_group_ids || []).includes(cg.id)" @change="togglePriceListGroup(cg.id)" />
                                <span class="label-text text-xs">{{ cg.name }}</span>
                            </label>
                        </div>
                    </div>
                    <div class="flex flex-col gap-2">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-semibold opacity-70">Variant Prices ({{ (editingPriceList.prices || []).length }})</span>
                            <button type="button" class="btn btn-xs btn-outline" @click="addPriceListRow">+ Add Price Row</button>
                        </div>
                        <div v-if="(editingPriceList.prices || []).length === 0" class="text-xs opacity-60 italic">No price rows added yet.</div>
                        <div v-for="(row, rIdx) in (editingPriceList.prices || [])" :key="rIdx" class="grid grid-cols-12 gap-2 items-center">
                            <select v-model="row.variant_id" class="select select-bordered select-xs col-span-6">
                                <option value="">Select variant...</option>
                                <option v-for="v in allProductVariants" :key="v.id" :value="v.id">{{ v.label }}</option>
                            </select>
                            <select v-model="row.currency_code" class="select select-bordered select-xs col-span-2">
                                <option value="usd">USD</option>
                                <option value="eur">EUR</option>
                                <option value="gbp">GBP</option>
                                <option value="dkk">DKK</option>
                            </select>
                            <input v-model.number="row.amount" type="number" step="0.01" min="0" placeholder="Amount" class="input input-bordered input-xs col-span-3" />
                            <button type="button" class="btn btn-xs btn-ghost text-error col-span-1" @click="removePriceListRow(rIdx)">✕</button>
                        </div>
                    </div>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingPriceList = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="savePriceList">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingInventory" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Inventory Item</h3>
                    <input v-model="editingInventory.sku" type="text" placeholder="SKU" class="input input-bordered input-sm" />
                    <input v-model="editingInventory.title" type="text" placeholder="Title" class="input input-bordered input-sm" />
                    <div class="grid grid-cols-2 gap-2">
                        <input v-model.number="editingInventory.stocked_quantity" type="number" placeholder="Stocked Qty" class="input input-bordered input-sm" />
                        <input v-model.number="editingInventory.reserved_quantity" type="number" placeholder="Reserved Qty" class="input input-bordered input-sm" />
                    </div>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingInventory = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveInventoryItem">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingReservation" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">New Stock Reservation</h3>
                    <input v-model="editingReservation.inventory_item_id" type="text" placeholder="Inventory Item ID" class="input input-bordered input-sm" />
                    <input v-model="editingReservation.order_id" type="text" placeholder="Order ID (optional)" class="input input-bordered input-sm" />
                    <input v-model.number="editingReservation.quantity" type="number" placeholder="Quantity" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingReservation = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveReservation">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingLocation" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Stock Location</h3>
                    <input v-model="editingLocation.name" type="text" placeholder="Location Name" class="input input-bordered input-sm" />
                    <input v-model="editingLocation.address.address_1" type="text" placeholder="Address" class="input input-bordered input-sm" />
                    <div class="grid grid-cols-2 gap-2">
                        <input v-model="editingLocation.address.city" type="text" placeholder="City" class="input input-bordered input-sm" />
                        <input v-model="editingLocation.address.country_code" type="text" placeholder="Country (e.g. dk)" class="input input-bordered input-sm" />
                    </div>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingLocation = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveLocation">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="selectedCustomer" class="modal modal-open">
                <div class="modal-box max-w-lg flex flex-col gap-3">
                    <div class="flex justify-between items-center">
                        <h3 class="font-bold text-lg">{{ selectedCustomer.first_name }} {{ selectedCustomer.last_name }}</h3>
                        <button type="button" class="btn btn-sm btn-ghost" @click="selectedCustomer = null">✕</button>
                    </div>
                    <div class="text-sm">{{ selectedCustomer.email }} · {{ selectedCustomer.phone || 'No phone' }}</div>
                    <div class="text-xs font-semibold mt-2">Saved Addresses ({{ selectedCustomer.addresses?.length || 0 }})</div>
                    <div v-for="a in selectedCustomer.addresses" :key="a.id" class="p-2 bg-base-200 rounded text-xs">
                        {{ a.address_1 }}, {{ a.city }}, {{ a.postal_code }} ({{ a.country_code?.toUpperCase() }})
                    </div>
                    <div class="text-xs font-semibold mt-2">Recent Orders ({{ selectedCustomer.orders?.length || 0 }})</div>
                    <div v-for="o in selectedCustomer.orders" :key="o.id" class="flex justify-between text-xs p-2 bg-base-200 rounded">
                        <span class="font-mono">#{{ o.display_id }}</span>
                        <span>{{ o.status }}</span>
                        <span>{{ fmtCurrency(o.total, o.currency_code) }}</span>
                    </div>
                </div>
            </div>

            <div v-if="editingCustomer" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingCustomer.id ? 'Edit Customer' : 'New Customer' }}</h3>
                    <input v-model="editingCustomer.email" type="email" placeholder="Email" class="input input-bordered input-sm" />
                    <div class="grid grid-cols-2 gap-2">
                        <input v-model="editingCustomer.first_name" type="text" placeholder="First Name" class="input input-bordered input-sm" />
                        <input v-model="editingCustomer.last_name" type="text" placeholder="Last Name" class="input input-bordered input-sm" />
                    </div>
                    <input v-model="editingCustomer.phone" type="text" placeholder="Phone" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingCustomer = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveCustomer">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingGroup" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Customer Group</h3>
                    <input v-model="editingGroup.name" type="text" placeholder="Group Name" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingGroup = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveGroup">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingPromotion" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingPromotion.id ? 'Edit Promotion' : 'New Promotion' }}</h3>
                    <input v-model="editingPromotion.code" type="text" placeholder="CODE" class="input input-bordered input-sm font-mono uppercase" />
                    <div class="grid grid-cols-2 gap-2">
                        <select v-model="editingPromotion.type" class="select select-bordered select-sm">
                            <option value="percentage">Percentage</option>
                            <option value="fixed">Fixed Amount</option>
                            <option value="free_shipping">Free Shipping</option>
                            <option value="buy_get">Buy X Get Y</option>
                        </select>
                        <input v-model.number="editingPromotion.value" type="number" placeholder="Value" class="input input-bordered input-sm" />
                    </div>
                    <input v-model="editingPromotion.label" type="text" placeholder="Display label" class="input input-bordered input-sm" />
                    <div class="grid grid-cols-2 gap-2">
                        <input v-model.number="editingPromotion.min_subtotal" type="number" placeholder="Min Subtotal" class="input input-bordered input-sm" />
                        <input v-model.number="editingPromotion.usage_limit" type="number" placeholder="Usage Limit (0=∞)" class="input input-bordered input-sm" />
                    </div>
                    <label class="label cursor-pointer justify-start gap-2">
                        <input v-model="editingPromotion.is_automatic" type="checkbox" class="checkbox checkbox-sm" />
                        <span class="label-text text-sm">Automatic promotion</span>
                    </label>
                    <label class="label cursor-pointer justify-start gap-2">
                        <input v-model="editingPromotion.active" type="checkbox" class="checkbox checkbox-sm checkbox-primary" />
                        <span class="label-text text-sm">Active</span>
                    </label>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingPromotion = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="savePromotion">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingCampaign" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Campaign</h3>
                    <input v-model="editingCampaign.name" type="text" placeholder="Campaign Name" class="input input-bordered input-sm" />
                    <input v-model="editingCampaign.campaign_identifier" type="text" placeholder="Identifier (e.g. summer-2026)" class="input input-bordered input-sm" />
                    <div class="grid grid-cols-2 gap-2">
                        <select v-model="editingCampaign.budget_type" class="select select-bordered select-sm"><option value="usage">Usage</option><option value="spend">Spend</option></select>
                        <input v-model.number="editingCampaign.budget_limit" type="number" placeholder="Budget Limit" class="input input-bordered input-sm" />
                    </div>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingCampaign = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveCampaign">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingRegion" class="modal modal-open">
                <div class="modal-box max-w-lg flex flex-col gap-3">
                    <h3 class="font-bold text-lg">{{ editingRegion.id ? 'Edit Region' : 'New Region' }}</h3>
                    <div class="grid grid-cols-3 gap-2">
                        <input v-model="editingRegion.name" type="text" placeholder="Name" class="input input-bordered input-sm col-span-2" />
                        <input v-model="editingRegion.currency_code" type="text" placeholder="USD" class="input input-bordered input-sm uppercase" />
                    </div>
                    <div class="grid grid-cols-2 gap-2">
                        <input v-model.number="editingRegion.rate" type="number" step="0.01" placeholder="Rate" class="input input-bordered input-sm" />
                        <input v-model="editingRegion.countries_csv" type="text" placeholder="us, ca, gb" class="input input-bordered input-sm" />
                    </div>
                    <div class="grid grid-cols-3 gap-2">
                        <input v-model.number="editingRegion.metadata.shipping_rate" type="number" step="0.01" placeholder="Shipping" class="input input-bordered input-xs" />
                        <input v-model.number="editingRegion.metadata.return_window_days" type="number" placeholder="Return Days" class="input input-bordered input-xs" />
                        <label class="label cursor-pointer justify-start gap-2"><input v-model="editingRegion.metadata.free_returns" type="checkbox" class="checkbox checkbox-xs" /><span class="label-text text-xs">Free returns</span></label>
                    </div>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingRegion = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveRegion">Save Region</button>
                    </div>
                </div>
            </div>

            <div v-if="editingTaxRegion" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Tax Region</h3>
                    <input v-model="editingTaxRegion.country_code" type="text" placeholder="Country Code (e.g. dk)" class="input input-bordered input-sm" />
                    <input v-model="editingTaxRegion.name" type="text" placeholder="Country Name" class="input input-bordered input-sm" />
                    <input v-model.number="editingTaxRegion.rate" type="number" step="0.1" placeholder="Tax Rate %" class="input input-bordered input-sm" />
                    <label class="label cursor-pointer justify-start gap-2"><input v-model="editingTaxRegion.is_tax_inclusive" type="checkbox" class="checkbox checkbox-sm" /><span class="label-text text-sm">Tax Inclusive</span></label>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingTaxRegion = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveSettingsResource('tax_region', editingTaxRegion); editingTaxRegion = null">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingSalesChannel" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Sales Channel</h3>
                    <input v-model="editingSalesChannel.name" type="text" placeholder="Channel Name" class="input input-bordered input-sm" />
                    <input v-model="editingSalesChannel.description" type="text" placeholder="Description" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingSalesChannel = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveSettingsResource('sales_channel', editingSalesChannel); editingSalesChannel = null">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingShippingOption" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Shipping Option</h3>
                    <input v-model="editingShippingOption.name" type="text" placeholder="Option Name" class="input input-bordered input-sm" />
                    <div class="grid grid-cols-2 gap-2">
                        <input v-model.number="editingShippingOption.amount" type="number" step="0.01" placeholder="Rate" class="input input-bordered input-sm" />
                        <input v-model.number="editingShippingOption.min_subtotal" type="number" step="0.01" placeholder="Free Threshold" class="input input-bordered input-sm" />
                    </div>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingShippingOption = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveSettingsResource('shipping_option', editingShippingOption); editingShippingOption = null">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingApiKey" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Create API Key</h3>
                    <input v-model="editingApiKey.title" type="text" placeholder="Key Title" class="input input-bordered input-sm" />
                    <select v-model="editingApiKey.type" class="select select-bordered select-sm">
                        <option value="publishable">Publishable</option>
                        <option value="secret">Secret</option>
                    </select>
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingApiKey = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveSettingsResource('api_key', editingApiKey); editingApiKey = null">Create</button>
                    </div>
                </div>
            </div>

            <div v-if="editingReason" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Add Reason</h3>
                    <input v-model="editingReason.label" type="text" placeholder="Label" class="input input-bordered input-sm" />
                    <input v-model="editingReason.description" type="text" placeholder="Description" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingReason = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveSettingsResource(editingReason.resource, editingReason); editingReason = null">Save</button>
                    </div>
                </div>
            </div>

            <div v-if="editingTaxonomy" class="modal modal-open">
                <div class="modal-box flex flex-col gap-3">
                    <h3 class="font-bold text-lg">Add {{ editingTaxonomy.resource === 'tag' ? 'Tag' : 'Product Type' }}</h3>
                    <input v-model="editingTaxonomy.value" type="text" placeholder="Value" class="input input-bordered input-sm" />
                    <div class="modal-action">
                        <button type="button" class="btn btn-sm" @click="editingTaxonomy = null">Cancel</button>
                        <button type="button" class="btn btn-sm btn-primary" @click="saveSettingsResource(editingTaxonomy.resource, editingTaxonomy); editingTaxonomy = null">Save</button>
                    </div>
                </div>
            </div>
        </div>
        `,
    };

    if (typeof document !== 'undefined') {
        const mountEl = document.getElementById('medusa-admin-app');
        if (mountEl) {
            createApp(AdminApp).mount(mountEl);
        }
    }
})();
