/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  let campCol = null;
  try { campCol = app.findCollectionByNameOrId("store_campaigns"); } catch (_) {}
  if (!campCol) {
    campCol = new Collection({
      name: "store_campaigns",
      type: "base",
      fields: [
        { name: "campaign_id", type: "text", required: true },
        { name: "name", type: "text", required: true },
        { name: "campaign_identifier", type: "text", required: true },
        { name: "description", type: "text" },
        { name: "starts_at", type: "text" },
        { name: "ends_at", type: "text" },
        { name: "budget_type", type: "text" },
        { name: "budget_limit", type: "number" },
        { name: "budget_used", type: "number" },
        { name: "currency_code", type: "text" },
      ],
      indexes: ["CREATE UNIQUE INDEX idx_store_camp_id ON store_campaigns (campaign_id)"],
    });
    app.save(campCol);
  }

  const addFieldsIfMissing = (colName, newFields) => {
    try {
      const col = app.findCollectionByNameOrId(colName);
      if (!col) return;
      let changed = false;
      newFields.forEach((f) => {
        if (!col.fields.getByName(f.name)) {
          col.fields.add(new Field(f));
          changed = true;
        }
      });
      if (changed) app.save(col);
    } catch (_) {}
  };

  addFieldsIfMissing("store_promotions", [
    { name: "is_automatic", type: "bool" },
    { name: "campaign_id", type: "text" },
    { name: "starts_at", type: "text" },
    { name: "ends_at", type: "text" },
    { name: "usage_limit", type: "number" },
    { name: "used_count", type: "number" },
    { name: "min_subtotal", type: "number" },
    { name: "target_rules", type: "json" },
    { name: "is_tax_inclusive", type: "bool" },
  ]);

  addFieldsIfMissing("store_products", [
    { name: "gallery", type: "file", maxSelect: 12, maxSize: 5242880 },
    { name: "sales_channel_ids", type: "json" },
    { name: "discountable", type: "bool" },
    { name: "metadata", type: "json" },
  ]);

  addFieldsIfMissing("store_categories", [
    { name: "rank", type: "number" },
    { name: "is_active", type: "bool" },
    { name: "is_internal", type: "bool" },
  ]);

  addFieldsIfMissing("store_customers", [
    { name: "group_ids", type: "json" },
    { name: "metadata", type: "json" },
  ]);
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("store_campaigns");
    if (col) app.delete(col);
  } catch (_) {}
});
