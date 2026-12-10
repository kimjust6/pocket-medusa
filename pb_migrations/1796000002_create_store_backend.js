/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  function ensureCollection(def) {
    let existing = null;
    try {
      existing = app.findCollectionByNameOrId(def.name);
    } catch (_) {}
    if (existing) return existing;
    const col = new Collection(def);
    app.save(col);
    return col;
  }

  const regionsCol = ensureCollection({
    name: "store_regions",
    type: "base",
    fields: [
      { name: "region_id", type: "text", required: true },
      { name: "name", type: "text", required: true },
      { name: "currency_code", type: "text", required: true },
      { name: "rate", type: "number", required: true },
      { name: "countries", type: "json" },
      { name: "metadata", type: "json" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_store_regions_id ON store_regions (region_id)"],
  });

  const categoriesCol = ensureCollection({
    name: "store_categories",
    type: "base",
    fields: [
      { name: "category_id", type: "text", required: true },
      { name: "name", type: "text", required: true },
      { name: "handle", type: "text", required: true },
      { name: "description", type: "text" },
      { name: "parent_category_id", type: "text" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_store_categories_handle ON store_categories (handle)"],
  });

  const collectionsCol = ensureCollection({
    name: "store_collections",
    type: "base",
    fields: [
      { name: "collection_id", type: "text", required: true },
      { name: "title", type: "text", required: true },
      { name: "handle", type: "text", required: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_store_collections_handle ON store_collections (handle)"],
  });

  const productsCol = ensureCollection({
    name: "store_products",
    type: "base",
    fields: [
      { name: "product_id", type: "text", required: true },
      { name: "handle", type: "text", required: true },
      { name: "title", type: "text", required: true },
      { name: "subtitle", type: "text" },
      { name: "description", type: "text" },
      { name: "thumbnail", type: "text" },
      { name: "images", type: "json" },
      { name: "collection_id", type: "text" },
      { name: "collection", type: "json" },
      { name: "categories", type: "json" },
      { name: "tags", type: "json" },
      { name: "options", type: "json" },
      { name: "variants", type: "json" },
      { name: "material", type: "text" },
      { name: "origin_country", type: "text" },
      { name: "weight", type: "number" },
      { name: "is_published", type: "bool" },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_store_products_handle ON store_products (handle)",
      "CREATE INDEX idx_store_products_collection ON store_products (collection_id)",
    ],
  });

  ensureCollection({
    name: "store_carts",
    type: "base",
    fields: [
      { name: "cart_id", type: "text", required: true },
      { name: "region_id", type: "text", required: true },
      { name: "currency_code", type: "text", required: true },
      { name: "email", type: "text" },
      { name: "items", type: "json" },
      { name: "promotions", type: "json" },
      { name: "shipping_address", type: "json" },
      { name: "billing_address", type: "json" },
      { name: "shipping_methods", type: "json" },
      { name: "payment_collection", type: "json" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_store_carts_id ON store_carts (cart_id)"],
  });

  const customersCol = ensureCollection({
    name: "store_customers",
    type: "base",
    fields: [
      { name: "customer_id", type: "text", required: true },
      { name: "email", type: "email", required: true },
      { name: "password", type: "text", required: true },
      { name: "first_name", type: "text" },
      { name: "last_name", type: "text" },
      { name: "phone", type: "text" },
      { name: "addresses", type: "json" },
      { name: "verified", type: "bool" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_store_customers_email ON store_customers (email)"],
  });

  ensureCollection({
    name: "store_customer_tokens",
    type: "base",
    fields: [
      { name: "token", type: "text", required: true },
      { name: "customer_id", type: "text", required: true },
      { name: "email", type: "email", required: true },
      { name: "expires_at", type: "text" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_store_tokens_token ON store_customer_tokens (token)"],
  });

  // Seed initial data if collections are empty
  const policies = {
    return_window_days: 30,
    free_returns: true,
    shipping_rate: 10,
    handling_days_min: 0,
    handling_days_max: 1,
    transit_days_min: 2,
    transit_days_max: 3,
  };

  if (app.findRecordsByFilter("store_regions", "id != ''", "", 1, 0).length === 0) {
    [
      { region_id: "reg_us", name: "United States", currency_code: "usd", rate: 1, countries: [{ iso_2: "us", display_name: "United States" }, { iso_2: "ca", display_name: "Canada" }], metadata: { ...policies, shipping_rate: 10 } },
      { region_id: "reg_eu", name: "Europe", currency_code: "eur", rate: 0.92, countries: [{ iso_2: "de", display_name: "Germany" }, { iso_2: "fr", display_name: "France" }, { iso_2: "gb", display_name: "United Kingdom" }, { iso_2: "se", display_name: "Sweden" }, { iso_2: "es", display_name: "Spain" }, { iso_2: "it", display_name: "Italy" }], metadata: { ...policies, shipping_rate: 9 } },
      { region_id: "reg_dk", name: "Denmark", currency_code: "dkk", rate: 6.85, countries: [{ iso_2: "dk", display_name: "Denmark" }], metadata: { ...policies, shipping_rate: 69 } },
    ].forEach((r) => {
      const rec = new Record(regionsCol);
      Object.entries(r).forEach(([k, v]) => rec.set(k, typeof v === "object" ? JSON.stringify(v) : v));
      app.save(rec);
    });
  }

  const categories = [
    { category_id: "cat_apparel", name: "Apparel", handle: "apparel", description: "Everyday garments and layers.", parent_category_id: "" },
    { category_id: "cat_tops", name: "Tops", handle: "tops", description: "Tees, sweatshirts, hoodies, and overshirts.", parent_category_id: "cat_apparel" },
    { category_id: "cat_bottoms", name: "Bottoms", handle: "bottoms", description: "Sweatpants, joggers, and shorts.", parent_category_id: "cat_apparel" },
    { category_id: "cat_accessories", name: "Accessories", handle: "accessories", description: "Mugs, caps, totes, and daily carry.", parent_category_id: "" },
  ];
  if (app.findRecordsByFilter("store_categories", "id != ''", "", 1, 0).length === 0) {
    categories.forEach((c) => {
      const rec = new Record(categoriesCol);
      Object.entries(c).forEach(([k, v]) => rec.set(k, v));
      app.save(rec);
    });
  }

  const collections = [
    { collection_id: "col_summer", title: "Summer Essentials", handle: "summer-essentials" },
    { collection_id: "col_winter", title: "Winter Layers", handle: "winter-layers" },
    { collection_id: "col_basics", title: "Everyday Basics", handle: "everyday-basics" },
    { collection_id: "col_limited", title: "Limited Run", handle: "limited-run" },
  ];
  if (app.findRecordsByFilter("store_collections", "id != ''", "", 1, 0).length === 0) {
    collections.forEach((c) => {
      const rec = new Record(collectionsCol);
      Object.entries(c).forEach(([k, v]) => rec.set(k, v));
      app.save(rec);
    });
  }

  if (app.findRecordsByFilter("store_products", "id != ''", "", 1, 0).length === 0) {
    const imgs = [
      "https://medusa-public-images.s3.eu-west-1.amazonaws.com/tee-black-front.png",
      "https://medusa-public-images.s3.eu-west-1.amazonaws.com/tee-white-front.png",
      "https://medusa-public-images.s3.eu-west-1.amazonaws.com/sweatshirt-vintage-front.png",
      "https://medusa-public-images.s3.eu-west-1.amazonaws.com/sweatpants-gray-front.png",
      "https://medusa-public-images.s3.eu-west-1.amazonaws.com/shorts-vintage-front.png",
      "https://medusa-public-images.s3.eu-west-1.amazonaws.com/coffee-mug.png",
    ];
    const specs = [
      { handle: "classic-black-tee", title: "Classic Black Tee", subtitle: "Heavyweight 240gsm organic cotton", category: "cat_tops", collection: "col_basics", priceUsd: 38, originalUsd: 38, img: 0, tags: ["organic", "bestseller"], sizes: ["S", "M", "L", "XL"], colors: ["Black", "Charcoal"] },
      { handle: "essential-white-tee", title: "Essential White Tee", subtitle: "Soft combed ring-spun cotton", category: "cat_tops", collection: "col_summer", priceUsd: 34, originalUsd: 42, img: 1, tags: ["sale", "organic"], sizes: ["S", "M", "L", "XL"], colors: ["White", "Ivory"] },
      { handle: "vintage-crew-sweatshirt", title: "Vintage Crew Sweatshirt", subtitle: "Brushed loopback French terry", category: "cat_tops", collection: "col_winter", priceUsd: 88, originalUsd: 88, img: 2, tags: ["bestseller", "unisex"], sizes: ["S", "M", "L", "XL"], colors: ["Heather", "Black"] },
      { handle: "relaxed-fleece-sweatpants", title: "Relaxed Fleece Sweatpants", subtitle: "Tapered cuff with elastic drawcord", category: "cat_bottoms", collection: "col_basics", priceUsd: 78, originalUsd: 95, img: 3, tags: ["sale", "unisex"], sizes: ["S", "M", "L"], colors: ["Gray", "Black"] },
      { handle: "vintage-athletic-shorts", title: "Vintage Athletic Shorts", subtitle: "Breathable mid-thigh cut", category: "cat_bottoms", collection: "col_summer", priceUsd: 54, originalUsd: 54, img: 4, tags: ["new-arrival"], sizes: ["S", "M", "L", "XL"], colors: ["Navy", "Olive"] },
      { handle: "ceramic-studio-mug", title: "Ceramic Studio Mug", subtitle: "Matte stoneware 350ml", category: "cat_accessories", collection: "col_limited", priceUsd: 24, originalUsd: 24, img: 5, tags: ["bestseller", "limited"], sizes: ["One Size"], colors: ["Matte White", "Slate"] },
      { handle: "oversized-box-tee", title: "Oversized Box Tee", subtitle: "Dropped shoulder relaxed fit", category: "cat_tops", collection: "col_summer", priceUsd: 44, originalUsd: 52, img: 0, tags: ["sale", "new-arrival"], sizes: ["S", "M", "L", "XL"], colors: ["Black", "Olive"] },
      { handle: "merino-everyday-hoodie", title: "Merino Everyday Hoodie", subtitle: "Thermoregulating merino blend", category: "cat_tops", collection: "col_winter", priceUsd: 135, originalUsd: 135, img: 2, tags: ["organic", "bestseller"], sizes: ["S", "M", "L", "XL"], colors: ["Charcoal", "Navy"] },
      { handle: "heavy-twill-overshirt", title: "Heavy Twill Overshirt", subtitle: "Structured outer layer with chest pockets", category: "cat_tops", collection: "col_winter", priceUsd: 118, originalUsd: 140, img: 2, tags: ["sale", "limited"], sizes: ["M", "L", "XL"], colors: ["Olive", "Black"] },
      { handle: "lightweight-linen-shorts", title: "Lightweight Linen Shorts", subtitle: "Airy summer weave", category: "cat_bottoms", collection: "col_summer", priceUsd: 64, originalUsd: 64, img: 4, tags: ["new-arrival", "organic"], sizes: ["S", "M", "L"], colors: ["Sand", "Navy"] },
      { handle: "tapered-lounge-joggers", title: "Tapered Lounge Joggers", subtitle: "Soft brushed interior", category: "cat_bottoms", collection: "col_basics", priceUsd: 82, originalUsd: 82, img: 3, tags: ["unisex"], sizes: ["S", "M", "L", "XL"], colors: ["Gray", "Black"] },
      { handle: "heritage-logo-tee", title: "Heritage Logo Tee", subtitle: "Garment-dyed cotton jersey", category: "cat_tops", collection: "col_limited", priceUsd: 46, originalUsd: 55, img: 1, tags: ["sale", "limited"], sizes: ["S", "M", "L"], colors: ["White", "Black"] },
    ];
    specs.forEach((spec, idx) => {
      const productId = `prod_${idx + 1}`;
      const cat = categories.find((c) => c.category_id === spec.category);
      const col = collections.find((c) => c.collection_id === spec.collection);
      const options = [
        { id: `opt_${idx}_size`, title: "Size", values: spec.sizes.map((v) => ({ value: v })) },
        { id: `opt_${idx}_color`, title: "Color", values: spec.colors.map((v) => ({ value: v })) },
      ];
      const variants = [];
      let vIdx = 1;
      spec.sizes.forEach((size) => {
        spec.colors.forEach((color) => {
          variants.push({
            id: `var_${idx + 1}_${vIdx++}`,
            product_id: productId,
            title: `${size} / ${color}`,
            sku: `PS-${idx + 1}-${size.replace(/\s+/g, "").toUpperCase()}-${color.slice(0, 3).toUpperCase()}`,
            inventory_quantity: 12,
            manage_inventory: true,
            allow_backorder: false,
            options: [
              { option_id: `opt_${idx}_size`, option: { title: "Size" }, value: size },
              { option_id: `opt_${idx}_color`, option: { title: "Color" }, value: color },
            ],
            base_price_usd: spec.priceUsd,
            base_original_usd: spec.originalUsd,
          });
        });
      });
      const rec = new Record(productsCol);
      rec.set("product_id", productId);
      rec.set("handle", spec.handle);
      rec.set("title", spec.title);
      rec.set("subtitle", spec.subtitle);
      rec.set("description", `${spec.subtitle}. Crafted for everyday durability, comfort, and timeless minimal styling.`);
      rec.set("thumbnail", imgs[spec.img % imgs.length]);
      rec.set("images", JSON.stringify([{ id: `img_${idx}_1`, url: imgs[spec.img % imgs.length] }, { id: `img_${idx}_2`, url: imgs[(spec.img + 1) % imgs.length] }]));
      rec.set("collection_id", col ? col.collection_id : "");
      rec.set("collection", JSON.stringify(col ? { id: col.collection_id, title: col.title, handle: col.handle } : null));
      rec.set("categories", JSON.stringify(cat ? [{ id: cat.category_id, name: cat.name, handle: cat.handle }] : []));
      rec.set("tags", JSON.stringify(spec.tags.map((t, ti) => ({ id: `tag_${idx}_${ti}`, value: t }))));
      rec.set("options", JSON.stringify(options));
      rec.set("variants", JSON.stringify(variants));
      rec.set("material", spec.handle.includes("mug") ? "100% Stoneware" : "100% Organic Cotton");
      rec.set("origin_country", "Portugal");
      rec.set("weight", spec.handle.includes("mug") ? 420 : 280);
      rec.set("is_published", true);
      app.save(rec);
    });
  }

  if (app.findRecordsByFilter("store_customers", "id != ''", "", 1, 0).length === 0) {
    const rec = new Record(customersCol);
    rec.set("customer_id", "cus_demo_1");
    rec.set("email", "demo@pocketstore.example");
    rec.set("password", "password123");
    rec.set("first_name", "Justin");
    rec.set("last_name", "Kim");
    rec.set("phone", "+1 416 555 0199");
    rec.set("verified", true);
    rec.set("addresses", JSON.stringify([{
      id: "addr_demo_1",
      first_name: "Justin",
      last_name: "Kim",
      address_1: "123 King St W",
      address_2: "Suite 400",
      city: "Toronto",
      province: "ON",
      postal_code: "M5H 1A1",
      country_code: "ca",
      phone: "+1 416 555 0199",
      is_default_shipping: true,
    }]));
    app.save(rec);
  }
}, (app) => {
  ["store_customer_tokens", "store_customers", "store_carts", "store_products", "store_collections", "store_categories", "store_regions"].forEach((name) => {
    let col = null;
    try {
      col = app.findCollectionByNameOrId(name);
    } catch (_) {}
    if (col) app.delete(col);
  });
});
