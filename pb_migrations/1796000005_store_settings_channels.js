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

  const settingsCol = ensureCol("store_settings", [
    { name: "setting_id", type: "text", required: true },
    { name: "name", type: "text", required: true },
    { name: "default_currency_code", type: "text", required: true },
    { name: "supported_currencies", type: "json" },
    { name: "default_sales_channel_id", type: "text" },
    { name: "default_region_id", type: "text" },
    { name: "default_location_id", type: "text" },
    { name: "metadata", type: "json" },
  ], ["CREATE UNIQUE INDEX idx_store_settings_id ON store_settings (setting_id)"]);

  if (app.findRecordsByFilter("store_settings", "id != ''", "", 1, 0).length === 0) {
    const rec = new Record(settingsCol);
    rec.set("setting_id", "store_default");
    rec.set("name", "Pocket Store");
    rec.set("default_currency_code", "usd");
    rec.set("supported_currencies", ["usd", "eur", "dkk"]);
    rec.set("default_sales_channel_id", "sc_default");
    rec.set("default_region_id", "reg_us");
    rec.set("default_location_id", "loc_eu");
    rec.set("metadata", {});
    app.save(rec);
  }

  const scCol = ensureCol("store_sales_channels", [
    { name: "channel_id", type: "text", required: true },
    { name: "name", type: "text", required: true },
    { name: "description", type: "text" },
    { name: "is_disabled", type: "bool" },
  ], ["CREATE UNIQUE INDEX idx_store_sc_id ON store_sales_channels (channel_id)"]);

  if (app.findRecordsByFilter("store_sales_channels", "id != ''", "", 1, 0).length === 0) {
    const rec = new Record(scCol);
    rec.set("channel_id", "sc_default");
    rec.set("name", "Default Sales Channel");
    rec.set("description", "Primary storefront sales channel");
    rec.set("is_disabled", false);
    app.save(rec);
  }

  const keysCol = ensureCol("store_api_keys", [
    { name: "key_id", type: "text", required: true },
    { name: "title", type: "text", required: true },
    { name: "type", type: "text", required: true },
    { name: "token", type: "text", required: true },
    { name: "redacted", type: "text" },
    { name: "sales_channel_ids", type: "json" },
    { name: "revoked_at", type: "text" },
  ], ["CREATE UNIQUE INDEX idx_store_apikey_id ON store_api_keys (key_id)"]);

  if (app.findRecordsByFilter("store_api_keys", "id != ''", "", 1, 0).length === 0) {
    const rec = new Record(keysCol);
    rec.set("key_id", "apk_default");
    rec.set("title", "Default Publishable Key");
    rec.set("type", "publishable");
    rec.set("token", "pk_pocket_default_01");
    rec.set("redacted", "pk_pock***_01");
    rec.set("sales_channel_ids", ["sc_default"]);
    rec.set("revoked_at", "");
    app.save(rec);
  }

  const taxCol = ensureCol("store_tax_regions", [
    { name: "tax_region_id", type: "text", required: true },
    { name: "country_code", type: "text", required: true },
    { name: "name", type: "text" },
    { name: "rate", type: "number", required: true },
    { name: "provider_id", type: "text" },
    { name: "is_tax_inclusive", type: "bool" },
    { name: "overrides", type: "json" },
  ], ["CREATE UNIQUE INDEX idx_store_tax_country ON store_tax_regions (country_code)"]);

  if (app.findRecordsByFilter("store_tax_regions", "id != ''", "", 1, 0).length === 0) {
    const seeds = [
      { tax_region_id: "txr_us", country_code: "us", name: "United States", rate: 8, is_tax_inclusive: false },
      { tax_region_id: "txr_gb", country_code: "gb", name: "United Kingdom", rate: 20, is_tax_inclusive: true },
      { tax_region_id: "txr_de", country_code: "de", name: "Germany", rate: 19, is_tax_inclusive: true },
      { tax_region_id: "txr_dk", country_code: "dk", name: "Denmark", rate: 25, is_tax_inclusive: true },
      { tax_region_id: "txr_se", country_code: "se", name: "Sweden", rate: 25, is_tax_inclusive: true },
      { tax_region_id: "txr_fr", country_code: "fr", name: "France", rate: 20, is_tax_inclusive: true },
      { tax_region_id: "txr_es", country_code: "es", name: "Spain", rate: 21, is_tax_inclusive: true },
      { tax_region_id: "txr_it", country_code: "it", name: "Italy", rate: 22, is_tax_inclusive: true },
    ];
    seeds.forEach((s) => {
      const rec = new Record(taxCol);
      rec.set("tax_region_id", s.tax_region_id);
      rec.set("country_code", s.country_code);
      rec.set("name", s.name);
      rec.set("rate", s.rate);
      rec.set("provider_id", "tp_system");
      rec.set("is_tax_inclusive", s.is_tax_inclusive);
      rec.set("overrides", []);
      app.save(rec);
    });
  }
}, (app) => {
  ["store_tax_regions", "store_api_keys", "store_sales_channels", "store_settings"].forEach((name) => {
    try {
      const col = app.findCollectionByNameOrId(name);
      if (col) app.delete(col);
    } catch (_) {}
  });
});
