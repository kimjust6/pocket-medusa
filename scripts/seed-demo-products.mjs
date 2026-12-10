#!/usr/bin/env node
/**
 * Deterministic 50-product demo seeder for pocket-medusa (matches commerce-starter/seed-demo-products.ts).
 * Usage:
 *   node scripts/seed-demo-products.mjs [--url http://127.0.0.1:8090] [--email admin@example.com] [--password ...]
 */
import 'dotenv/config';

const PRODUCT_COUNT = 50;
const HANDLE_PREFIX = 'demo';

function makeRandom(seed) {
    let state = seed;
    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const ADJECTIVES = ['Vintage', 'Classic', 'Relaxed', 'Tailored', 'Oversized', 'Everyday', 'Heritage', 'Essential', 'Cropped', 'Lightweight'];
const MATERIALS = ['Cotton', 'Linen', 'Merino', 'Denim', 'Fleece', 'Twill'];
const TYPES = ['Tee', 'Hoodie', 'Sweatshirt', 'Shorts', 'Joggers', 'Overshirt', 'Cap', 'Socks', 'Tote', 'Beanie'];
const COLLECTIONS = ['Summer Essentials', 'Winter Layers', 'Everyday Basics', 'Limited Run'];
const TAGS = ['sale', 'new-arrival', 'organic', 'unisex', 'bestseller', 'last-chance'];
const EXTRA_OPTIONS = [
    { title: 'Material', values: ['Cotton', 'Linen', 'Merino', 'Fleece'] },
    { title: 'Fit', values: ['Regular', 'Slim', 'Relaxed'] },
    { title: 'Sleeve', values: ['Short', 'Long'] },
];
const IMAGES = [
    'https://medusa-public-images.s3.eu-west-1.amazonaws.com/tee-black-front.png',
    'https://medusa-public-images.s3.eu-west-1.amazonaws.com/tee-white-front.png',
    'https://medusa-public-images.s3.eu-west-1.amazonaws.com/sweatshirt-vintage-front.png',
    'https://medusa-public-images.s3.eu-west-1.amazonaws.com/sweatpants-gray-front.png',
    'https://medusa-public-images.s3.eu-west-1.amazonaws.com/shorts-vintage-front.png',
    'https://medusa-public-images.s3.eu-west-1.amazonaws.com/coffee-mug.png',
];

function parseArgs(argv) {
    const out = {};
    for (let i = 2; i < argv.length; i++) {
        if (argv[i].startsWith('--')) {
            const key = argv[i].slice(2);
            const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
            out[key] = val;
        }
    }
    return out;
}

function slugify(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function main() {
    const args = parseArgs(process.argv);
    const baseUrl = String(args.url || process.env.BASE_URL || 'http://127.0.0.1:8090').replace(/\/$/, '');
    const email = args.email || process.env.ADMIN_EMAIL || 'admin@pocketstore.example';
    const password = args.password || process.env.ADMIN_PASSWORD || 'admin12345';

    const loginRes = await fetch(`${baseUrl}/api/admin/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', email, password }),
    });
    const loginData = await loginRes.json().catch(() => ({}));
    if (!loginRes.ok || !loginData.authenticated) {
        throw new Error(`Admin login failed (${loginRes.status}): ${loginData.error || 'check ADMIN_EMAIL / ADMIN_PASSWORD'}`);
    }
    const setCookie = loginRes.headers.get('set-cookie') || '';
    const cookieHeader = setCookie.split(';')[0];

    const headers = { 'Content-Type': 'application/json', Cookie: cookieHeader };

    const existingColRes = await fetch(`${baseUrl}/api/admin/collections`, { headers });
    const existingColData = await existingColRes.json();
    const collectionsMap = new Map((existingColData.collections || []).map((c) => [c.handle, c]));

    for (const title of COLLECTIONS) {
        const handle = slugify(title);
        if (!collectionsMap.has(handle)) {
            const res = await fetch(`${baseUrl}/api/admin/collections`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ title, handle }),
            });
            const data = await res.json();
            if (data.collection) collectionsMap.set(handle, data.collection);
        }
    }

    const existingProdRes = await fetch(`${baseUrl}/api/admin/products`, { headers });
    const existingProdData = await existingProdRes.json();
    const existingHandles = new Set((existingProdData.products || []).map((p) => p.handle));

    const random = makeRandom(20260831);
    const pick = (items) => items[Math.floor(random() * items.length)];
    const pickSome = (items, max) => {
        const count = Math.floor(random() * (max + 1));
        return [...items].sort(() => random() - 0.5).slice(0, count);
    };

    let created = 0;
    let skipped = 0;

    for (let i = 1; i <= PRODUCT_COUNT; i++) {
        const adj = pick(ADJECTIVES);
        const mat = pick(MATERIALS);
        const type = pick(TYPES);
        const title = `${adj} ${mat} ${type} #${i}`;
        const handle = `${HANDLE_PREFIX}-${i}-${slugify(`${adj}-${mat}-${type}`)}`;
        const colTitle = pick(COLLECTIONS);
        const col = collectionsMap.get(slugify(colTitle));
        const tags = pickSome(TAGS, 3);
        const thumb = pick(IMAGES);
        const basePrice = Math.round((18 + random() * 95) * 100) / 100;
        const sizes = ['S', 'M', 'L'];
        const extra = pick(EXTRA_OPTIONS);
        const extraVal = pick(extra.values);

        if (existingHandles.has(handle)) {
            skipped++;
            continue;
        }

        const variants = sizes.map((sz, idx) => ({
            id: `var_${handle}_${idx + 1}`,
            title: `${sz} / ${extraVal}`,
            sku: `DEMO-${i}-${sz}`,
            base_price_usd: basePrice,
            inventory_quantity: 10 + Math.floor(random() * 40),
            manage_inventory: true,
            allow_backorder: false,
            options: [
                { option: 'Size', value: sz },
                { option: extra.title, value: extraVal },
            ],
        }));

        const payload = {
            id: `prod_${handle}`,
            title,
            handle,
            subtitle: `${adj} ${mat} everyday piece`,
            description: `Crafted from ${mat.toLowerCase()} for everyday wear. Part of the ${colTitle} series.`,
            thumbnail: thumb,
            images: [{ id: `img_${handle}_0`, url: thumb }],
            collection_id: col?.id || '',
            tags,
            material: mat,
            origin_country: 'PT',
            weight: 250,
            is_published: true,
            variants,
        };

        const res = await fetch(`${baseUrl}/api/admin/products`, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(`Failed to create ${handle}: ${err.error || res.status}`);
        }
        created++;
    }

    console.log(`Seed complete: ${created} created, ${skipped} skipped (total target ${PRODUCT_COUNT}).`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
