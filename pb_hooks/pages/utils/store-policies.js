function toNumber(value) {
    const number = typeof value === "string" && value.trim() === "" ? NaN : Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
}

/**
 * Reads the store policy keys set on a region's metadata.
 * Returns null when any value is missing or invalid.
 */
function getRegionPolicies(region) {
    const metadata = region?.metadata || {};
    const values = {
        returnWindowDays: toNumber(metadata.return_window_days),
        shippingRate: toNumber(metadata.shipping_rate),
        handlingMin: toNumber(metadata.handling_days_min),
        handlingMax: toNumber(metadata.handling_days_max),
        transitMin: toNumber(metadata.transit_days_min),
        transitMax: toNumber(metadata.transit_days_max),
    };
    if (Object.values(values).some((value) => value === null)) {
        return null;
    }

    return {
        returnWindowDays: values.returnWindowDays,
        freeReturns: metadata.free_returns === true || metadata.free_returns === "true",
        shippingRate: values.shippingRate,
        handlingDays: { min: values.handlingMin, max: values.handlingMax },
        transitDays: { min: values.transitMin, max: values.transitMax },
    };
}

function businessDays(range) {
    return {
        "@type": "QuantitativeValue",
        minValue: range.min,
        maxValue: range.max,
        unitCode: "DAY",
    };
}

function buildShippingDetails(policies, countryCode, currencyCode) {
    return {
        "@type": "OfferShippingDetails",
        shippingRate: {
            "@type": "MonetaryAmount",
            value: policies.shippingRate,
            currency: String(currencyCode || "usd").toUpperCase(),
        },
        shippingDestination: {
            "@type": "DefinedRegion",
            addressCountry: String(countryCode || "us").toUpperCase(),
        },
        deliveryTime: {
            "@type": "ShippingDeliveryTime",
            handlingTime: businessDays(policies.handlingDays),
            transitTime: businessDays(policies.transitDays),
        },
    };
}

function buildReturnPolicy(policies, countryCode) {
    return {
        "@type": "MerchantReturnPolicy",
        applicableCountry: String(countryCode || "us").toUpperCase(),
        returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: policies.returnWindowDays,
        returnMethod: "https://schema.org/ReturnByMail",
        returnFees: policies.freeReturns
            ? "https://schema.org/FreeReturn"
            : "https://schema.org/ReturnFeesCustomerResponsibility",
    };
}

function buildRegionsReturnPolicies(regions) {
    return (regions || []).flatMap((region) => {
        const policies = getRegionPolicies(region);
        if (!policies) return [];
        return (region.countries || [])
            .filter((country) => country.iso_2)
            .map((country) => buildReturnPolicy(policies, country.iso_2));
    });
}

function formatDayRange(range) {
    return range.min === range.max ? `${range.min}` : `${range.min}-${range.max}`;
}

module.exports = {
    getRegionPolicies,
    buildShippingDetails,
    buildReturnPolicy,
    buildRegionsReturnPolicies,
    formatDayRange,
};
