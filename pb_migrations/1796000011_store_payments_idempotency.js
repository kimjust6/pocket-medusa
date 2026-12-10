/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  try {
    const ordersCol = app.findCollectionByNameOrId("store_orders");
    if (ordersCol) {
      let changed = false;
      const newFields = [
        { name: "idempotency_key", type: "text" },
        { name: "payment_intent_id", type: "text" },
      ];
      newFields.forEach((f) => {
        if (!ordersCol.fields.getByName(f.name)) {
          ordersCol.fields.add(new Field(f));
          changed = true;
        }
      });
      const existingIdx = Array.isArray(ordersCol.indexes) ? ordersCol.indexes : [];
      const wantedIdx = [
        "CREATE INDEX idx_store_orders_idempotency_key ON store_orders (idempotency_key)",
        "CREATE INDEX idx_store_orders_payment_intent_id ON store_orders (payment_intent_id)",
      ];
      wantedIdx.forEach((idxSql) => {
        if (!existingIdx.some((s) => String(s).includes(idxSql.split(" ON ")[0].replace("CREATE INDEX ", "")))) {
          ordersCol.indexes.push(idxSql);
          changed = true;
        }
      });
      if (changed) app.save(ordersCol);
    }
  } catch (_) {}

  let webhookCol = null;
  try { webhookCol = app.findCollectionByNameOrId("store_webhook_events"); } catch (_) {}
  if (!webhookCol) {
    webhookCol = new Collection({
      name: "store_webhook_events",
      type: "base",
      fields: [
        { name: "event_id", type: "text", required: true },
        { name: "provider", type: "text", required: true },
        { name: "type", type: "text" },
        { name: "payload", type: "json" },
        { name: "processed_at", type: "text" },
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_store_webhook_events_event_id ON store_webhook_events (event_id)",
      ],
    });
    app.save(webhookCol);
  }
}, (app) => {
  try {
    const col = app.findCollectionByNameOrId("store_webhook_events");
    if (col) app.delete(col);
  } catch (_) {}
});
