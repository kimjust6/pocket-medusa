/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  let existing = null;
  try {
    existing = app.findCollectionByNameOrId("store_promotions");
  } catch (_) {}

  let col = existing;
  if (!col) {
    col = new Collection({
      name: "store_promotions",
      type: "base",
      fields: [
        { name: "promo_id", type: "text", required: true },
        { name: "code", type: "text", required: true },
        { name: "type", type: "text", required: true },
        { name: "value", type: "number", required: true },
        { name: "label", type: "text" },
        { name: "active", type: "bool" },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_store_promotions_code ON store_promotions (code)",
      ],
    });
    app.save(col);
  }

  if (app.findRecordsByFilter("store_promotions", "id != ''", "", 1, 0).length === 0) {
    const seeds = [
      { promo_id: "promo_welcome10", code: "WELCOME10", type: "percentage", value: 10, label: "10% off", active: true },
      { promo_id: "promo_save20", code: "SAVE20", type: "percentage", value: 20, label: "20% off", active: true },
      { promo_id: "promo_freeship", code: "FREESHIP", type: "free_shipping", value: 100, label: "Free Shipping", active: true },
    ];
    seeds.forEach((s) => {
      const rec = new Record(col);
      rec.set("promo_id", s.promo_id);
      rec.set("code", s.code);
      rec.set("type", s.type);
      rec.set("value", s.value);
      rec.set("label", s.label);
      rec.set("active", s.active);
      app.save(rec);
    });
  }
}, (app) => {
  let col = null;
  try {
    col = app.findCollectionByNameOrId("store_promotions");
  } catch (_) {}
  if (col) app.delete(col);
});
