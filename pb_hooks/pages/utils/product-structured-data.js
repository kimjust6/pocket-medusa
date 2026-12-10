const { SITE_NAME } = require("./constants.js");
const {
    getRegionPolicies,
    buildShippingDetails,
    buildReturnPolicy,
} = require("./store-policies.js");

const SCHEMA_IN_STOCK = "https://schema.org/InStock";
const SCHEMA_OUT_OF_STOCK = "https://schema.org/OutOfStock";

function isVariantInStock(variant) {
    if (!variant) return false;
    return !variant.manage_inventory || Boolean(variant.allow_backorder) || Number(variant.inventory_quantity ?? 0) > 0;
}

function getPricedVariants(product) {
    return (product?.variants || []).filter((v) => v.calculated_price?.calculated_amount != null);
}

function buildProductStructuredData({ product, region, countryCode, productUrl, storeName = SITE_NAME }) {
    const currency = String(region?.currency_code || "usd").toUpperCase();
    const country = String(countryCode || region?.countries?.[0]?.iso_2 || "us").toLowerCase();
    const images = (product.images || []).map((img) => img.url).filter(Boolean);
    if (!images.length && product.thumbnail) {
        images.push(product.thumbnail);
    }
    const description = product.description || product.title;
    const brand = { "@type": "Brand", name: storeName };
    const policies = getRegionPolicies(region);
    const optionTitles = new Map((product.options || []).map((opt) => [opt.id, opt.title]));

    const buildOffer = (variant, url) => {
        const offer = {
            "@type": "Offer",
            url,
            sku: variant.sku || undefined,
            price: Number(variant.calculated_price.calculated_amount).toFixed(2),
            priceCurrency: currency,
            availability: isVariantInStock(variant) ? SCHEMA_IN_STOCK : SCHEMA_OUT_OF_STOCK,
            itemCondition: "https://schema.org/NewCondition",
        };
        if (policies) {
            offer.shippingDetails = buildShippingDetails(policies, country, currency);
            offer.hasMerchantReturnPolicy = buildReturnPolicy(policies, country);
        }
        return offer;
    };

    const variants = getPricedVariants(product);

    if (variants.length <= 1) {
        return {
            "@context": "https://schema.org",
            "@type": "Product",
            name: product.title,
            description,
            image: images,
            brand,
            sku: variants[0]?.sku || undefined,
            url: productUrl,
            offers: variants[0] ? buildOffer(variants[0], productUrl) : undefined,
        };
    }

    return {
        "@context": "https://schema.org",
        "@type": "ProductGroup",
        name: product.title,
        description,
        image: images,
        brand,
        url: productUrl,
        productGroupID: product.id,
        variesBy: (product.options || []).map((opt) => opt.title),
        hasVariant: variants.map((variant) => {
            const variantUrl = `${productUrl}?v_id=${variant.id}`;
            return {
                "@type": "Product",
                name: `${product.title} - ${variant.title}`,
                sku: variant.sku || undefined,
                image: variant.images?.[0]?.url || images[0],
                additionalProperty: (variant.options || []).map((val) => ({
                    "@type": "PropertyValue",
                    name: optionTitles.get(val.option_id || "") || val.option?.title,
                    value: val.value,
                })),
                offers: buildOffer(variant, variantUrl),
            };
        }),
    };
}

function toJsonLd(data) {
    return JSON.stringify(data).replace(/</g, "\\u003c");
}

module.exports = {
    isVariantInStock,
    getPricedVariants,
    buildProductStructuredData,
    toJsonLd,
};
