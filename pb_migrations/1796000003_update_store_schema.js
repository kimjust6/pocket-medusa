/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  function ensureFields(collectionName, newFields) {
    let col = null;
    try {
      col = app.findCollectionByNameOrId(collectionName);
    } catch (_) {}
    if (!col) return;
    let changed = false;
    newFields.forEach((f) => {
      if (!col.fields.getByName(f.name)) {
        col.fields.add(new Field(f));
        changed = true;
      }
    });
    if (changed) app.save(col);
  }

  ensureFields("store_carts", [
    { name: "customer_id", type: "text" },
    { name: "locale", type: "text" },
    { name: "metadata", type: "json" },
    { name: "completed_at", type: "text" },
  ]);

  ensureFields("store_products", [
    { name: "type", type: "json" },
    { name: "dimensions", type: "json" },
  ]);

  ensureFields("store_customers", [
    { name: "verification_token", type: "text" },
    { name: "verification_expires_at", type: "text" },
  ]);
}, (app) => {
  // No destructive down migration needed for additive columns
});
