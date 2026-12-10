/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  let col = null;
  try { col = app.findCollectionByNameOrId("store_audit_logs"); } catch (_) {}
  if (!col) {
    col = new Collection({
      name: "store_audit_logs",
      type: "base",
      fields: [
        { name: "actor", type: "text" },
        { name: "action", type: "text", required: true },
        { name: "resource_type", type: "text", required: true },
        { name: "resource_id", type: "text" },
        { name: "summary", type: "text" },
        { name: "metadata", type: "json" },
      ],
      indexes: [
        "CREATE INDEX idx_store_audit_resource ON store_audit_logs (resource_type, resource_id)",
      ],
    });
    app.save(col);
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("store_audit_logs");
    if (col) app.delete(col);
  } catch (_) {}
});
