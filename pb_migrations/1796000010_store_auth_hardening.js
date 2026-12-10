/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  try {
    const col = app.findCollectionByNameOrId("store_customers");
    if (!col) return;
    let changed = false;
    const newFields = [
      { name: "reset_token", type: "text" },
      { name: "reset_expires_at", type: "text" },
    ];
    newFields.forEach((f) => {
      if (!col.fields.getByName(f.name)) {
        col.fields.add(new Field(f));
        changed = true;
      }
    });
    const existingIdx = Array.isArray(col.indexes) ? col.indexes : [];
    const idxSql = "CREATE INDEX idx_store_customers_reset_token ON store_customers (reset_token)";
    if (!existingIdx.some((s) => String(s).includes("idx_store_customers_reset_token"))) {
      col.indexes.push(idxSql);
      changed = true;
    }
    if (changed) app.save(col);
  } catch (_) {}
}, (app) => {
  // No destructive rollback needed for additive auth fields
});
