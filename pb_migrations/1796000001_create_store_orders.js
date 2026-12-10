/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  let existing = null;
  try {
    existing = app.findCollectionByNameOrId("store_orders");
  } catch (_) {}
  if (existing) return;

  const collection = new Collection({
    name: "store_orders",
    type: "base",
    fields: [
      { name: "order_id", type: "text", required: true },
      { name: "display_id", type: "number", required: true },
      { name: "email", type: "email", required: true },
      { name: "status", type: "text", required: true },
      { name: "currency_code", type: "text", required: true },
      { name: "total", type: "number" },
      { name: "payload", type: "json" },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_store_orders_order_id ON store_orders (order_id)",
      "CREATE INDEX idx_store_orders_email ON store_orders (email)",
    ],
  });

  return app.save(collection);
}, (app) => {
  let collection = null;
  try {
    collection = app.findCollectionByNameOrId("store_orders");
  } catch (_) {}
  if (collection) {
    return app.delete(collection);
  }
});
