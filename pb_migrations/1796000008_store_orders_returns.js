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

  ensureCol("store_draft_orders", [
    { name: "draft_order_id", type: "text", required: true },
    { name: "display_id", type: "number", required: true },
    { name: "status", type: "text", required: true },
    { name: "email", type: "text" },
    { name: "customer_id", type: "text" },
    { name: "region_id", type: "text" },
    { name: "currency_code", type: "text" },
    { name: "items", type: "json" },
    { name: "shipping_address", type: "json" },
    { name: "billing_address", type: "json" },
    { name: "shipping_methods", type: "json" },
    { name: "promo_codes", type: "json" },
    { name: "total", type: "number" },
    { name: "order_id", type: "text" },
    { name: "metadata", type: "json" },
  ], ["CREATE UNIQUE INDEX idx_store_draft_id ON store_draft_orders (draft_order_id)"]);

  ensureCol("store_returns", [
    { name: "return_id", type: "text", required: true },
    { name: "order_id", type: "text", required: true },
    { name: "type", type: "text", required: true },
    { name: "status", type: "text", required: true },
    { name: "items", type: "json" },
    { name: "replacement_items", type: "json" },
    { name: "refund_amount", type: "number" },
    { name: "reason_id", type: "text" },
    { name: "note", type: "text" },
    { name: "restock", type: "bool" },
    { name: "received_at", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_store_ret_id ON store_returns (return_id)"]);

  const rrCol = ensureCol("store_return_reasons", [
    { name: "reason_id", type: "text", required: true },
    { name: "value", type: "text", required: true },
    { name: "label", type: "text", required: true },
    { name: "description", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_store_rr_id ON store_return_reasons (reason_id)"]);

  if (app.findRecordsByFilter("store_return_reasons", "id != ''", "", 1, 0).length === 0) {
    [
      { reason_id: "rr_size", value: "wrong_size", label: "Wrong Size", description: "Item did not fit as expected" },
      { reason_id: "rr_damaged", value: "damaged", label: "Damaged", description: "Item arrived damaged" },
      { reason_id: "rr_mind", value: "changed_mind", label: "Changed Mind", description: "No longer needed" },
      { reason_id: "rr_defective", value: "defective", label: "Defective", description: "Manufacturing defect" },
    ].forEach((s) => {
      const rec = new Record(rrCol);
      Object.keys(s).forEach((k) => rec.set(k, s[k]));
      app.save(rec);
    });
  }

  const refCol = ensureCol("store_refund_reasons", [
    { name: "reason_id", type: "text", required: true },
    { name: "label", type: "text", required: true },
    { name: "description", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_store_refr_id ON store_refund_reasons (reason_id)"]);

  if (app.findRecordsByFilter("store_refund_reasons", "id != ''", "", 1, 0).length === 0) {
    [
      { reason_id: "refr_customer", label: "Customer Request", description: "Refunded per customer request" },
      { reason_id: "refr_damaged", label: "Damaged Item", description: "Item arrived damaged" },
      { reason_id: "refr_delay", label: "Shipping Delay", description: "Compensated for late delivery" },
      { reason_id: "refr_other", label: "Other", description: "Other reason" },
    ].forEach((s) => {
      const rec = new Record(refCol);
      Object.keys(s).forEach((k) => rec.set(k, s[k]));
      app.save(rec);
    });
  }
}, (app) => {
  ["store_refund_reasons", "store_return_reasons", "store_returns", "store_draft_orders"].forEach((name) => {
    try {
      const col = app.findCollectionByNameOrId(name);
      if (col) app.delete(col);
    } catch (_) {}
  });
});
