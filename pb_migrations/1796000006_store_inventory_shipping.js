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

  const locCol = ensureCol("store_stock_locations", [
    { name: "location_id", type: "text", required: true },
    { name: "name", type: "text", required: true },
    { name: "address", type: "json" },
    { name: "fulfillment_providers", type: "json" },
    { name: "sales_channel_ids", type: "json" },
    { name: "metadata", type: "json" },
  ], ["CREATE UNIQUE INDEX idx_store_loc_id ON store_stock_locations (location_id)"]);

  if (app.findRecordsByFilter("store_stock_locations", "id != ''", "", 1, 0).length === 0) {
    const rec = new Record(locCol);
    rec.set("location_id", "loc_eu");
    rec.set("name", "European Warehouse");
    rec.set("address", { address_1: "2850 Copenhagen Blvd", city: "Copenhagen", country_code: "dk", postal_code: "2100" });
    rec.set("fulfillment_providers", ["manual_manual"]);
    rec.set("sales_channel_ids", ["sc_default"]);
    rec.set("metadata", {});
    app.save(rec);
  }

  ensureCol("store_inventory_items", [
    { name: "inventory_item_id", type: "text", required: true },
    { name: "sku", type: "text", required: true },
    { name: "title", type: "text" },
    { name: "product_id", type: "text" },
    { name: "variant_id", type: "text" },
    { name: "location_id", type: "text" },
    { name: "stocked_quantity", type: "number" },
    { name: "reserved_quantity", type: "number" },
    { name: "incoming_quantity", type: "number" },
    { name: "manage_inventory", type: "bool" },
    { name: "allow_backorder", type: "bool" },
  ], ["CREATE UNIQUE INDEX idx_store_inv_id ON store_inventory_items (inventory_item_id)"]);

  ensureCol("store_reservations", [
    { name: "reservation_id", type: "text", required: true },
    { name: "inventory_item_id", type: "text", required: true },
    { name: "location_id", type: "text", required: true },
    { name: "line_item_id", type: "text" },
    { name: "order_id", type: "text" },
    { name: "quantity", type: "number", required: true },
    { name: "description", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_store_res_id ON store_reservations (reservation_id)"]);

  const profCol = ensureCol("store_shipping_profiles", [
    { name: "profile_id", type: "text", required: true },
    { name: "name", type: "text", required: true },
    { name: "type", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_store_sp_id ON store_shipping_profiles (profile_id)"]);

  if (app.findRecordsByFilter("store_shipping_profiles", "id != ''", "", 1, 0).length === 0) {
    const rec = new Record(profCol);
    rec.set("profile_id", "sp_default");
    rec.set("name", "Default Shipping Profile");
    rec.set("type", "default");
    app.save(rec);
  }

  const optCol = ensureCol("store_shipping_options", [
    { name: "option_id", type: "text", required: true },
    { name: "name", type: "text", required: true },
    { name: "location_id", type: "text" },
    { name: "profile_id", type: "text" },
    { name: "price_type", type: "text" },
    { name: "amount", type: "number" },
    { name: "min_subtotal", type: "number" },
    { name: "provider_id", type: "text" },
    { name: "service_zone_countries", type: "json" },
    { name: "enabled", type: "bool" },
  ], ["CREATE UNIQUE INDEX idx_store_so_id ON store_shipping_options (option_id)"]);

  if (app.findRecordsByFilter("store_shipping_options", "id != ''", "", 1, 0).length === 0) {
    [
      { option_id: "so_standard", name: "Standard Shipping", location_id: "loc_eu", profile_id: "sp_default", price_type: "flat", amount: 10, min_subtotal: 100, provider_id: "manual_manual", service_zone_countries: ["us", "gb", "de", "dk", "se", "fr", "es", "it"], enabled: true },
      { option_id: "so_express", name: "Express Shipping", location_id: "loc_eu", profile_id: "sp_default", price_type: "flat", amount: 25, min_subtotal: 0, provider_id: "manual_manual", service_zone_countries: ["us", "gb", "de", "dk", "se", "fr", "es", "it"], enabled: true },
    ].forEach((s) => {
      const rec = new Record(optCol);
      Object.keys(s).forEach((k) => rec.set(k, s[k]));
      app.save(rec);
    });
  }
}, (app) => {
  ["store_shipping_options", "store_shipping_profiles", "store_reservations", "store_inventory_items", "store_stock_locations"].forEach((name) => {
    try {
      const col = app.findCollectionByNameOrId(name);
      if (col) app.delete(col);
    } catch (_) {}
  });
});
