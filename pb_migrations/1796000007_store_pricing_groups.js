/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const ensureCol = (name, fields, indexes = []) => {
    let col = null;
    try { col = app.findCollectionByNameOrId(name); } catch (_) {}
    if (!col) {
      col = new Collection({ name, type: "base", fields, indexes });
      app.save(col);
    }
    return col;
  };

  const cgCol = ensureCol("store_customer_groups", [
    { name: "group_id", type: "text", required: true },
    { name: "name", type: "text", required: true },
    { name: "customer_ids", type: "json" },
    { name: "metadata", type: "json" },
  ], ["CREATE UNIQUE INDEX idx_store_cg_id ON store_customer_groups (group_id)"]);

  if (app.findRecordsByFilter("store_customer_groups", "id != ''", "", 1, 0).length === 0) {
    [
      { group_id: "cg_vip", name: "VIP Customers", customer_ids: [], metadata: {} },
      { group_id: "cg_wholesale", name: "Wholesale", customer_ids: [], metadata: {} },
    ].forEach((s) => {
      const rec = new Record(cgCol);
      Object.keys(s).forEach((k) => rec.set(k, s[k]));
      app.save(rec);
    });
  }

  ensureCol("store_price_lists", [
    { name: "price_list_id", type: "text", required: true },
    { name: "title", type: "text", required: true },
    { name: "description", type: "text" },
    { name: "type", type: "text", required: true },
    { name: "status", type: "text", required: true },
    { name: "starts_at", type: "text" },
    { name: "ends_at", type: "text" },
    { name: "customer_group_ids", type: "json" },
    { name: "prices", type: "json" },
  ], ["CREATE UNIQUE INDEX idx_store_pl_id ON store_price_lists (price_list_id)"]);

  const ptCol = ensureCol("store_product_types", [
    { name: "type_id", type: "text", required: true },
    { name: "value", type: "text", required: true },
  ], ["CREATE UNIQUE INDEX idx_store_pt_id ON store_product_types (type_id)"]);

  if (app.findRecordsByFilter("store_product_types", "id != ''", "", 1, 0).length === 0) {
    [
      { type_id: "pt_apparel", value: "Apparel" },
      { type_id: "pt_accessories", value: "Accessories" },
    ].forEach((s) => {
      const rec = new Record(ptCol);
      rec.set("type_id", s.type_id);
      rec.set("value", s.value);
      app.save(rec);
    });
  }

  const tagCol = ensureCol("store_tags", [
    { name: "tag_id", type: "text", required: true },
    { name: "value", type: "text", required: true },
  ], ["CREATE UNIQUE INDEX idx_store_tag_id ON store_tags (tag_id)"]);

  if (app.findRecordsByFilter("store_tags", "id != ''", "", 1, 0).length === 0) {
    [
      { tag_id: "tag_featured", value: "featured" },
      { tag_id: "tag_new", value: "new-arrival" },
      { tag_id: "tag_bestseller", value: "bestseller" },
    ].forEach((s) => {
      const rec = new Record(tagCol);
      rec.set("tag_id", s.tag_id);
      rec.set("value", s.value);
      app.save(rec);
    });
  }
}, (app) => {
  ["store_tags", "store_product_types", "store_price_lists", "store_customer_groups"].forEach((name) => {
    try {
      const col = app.findCollectionByNameOrId(name);
      if (col) app.delete(col);
    } catch (_) {}
  });
});
