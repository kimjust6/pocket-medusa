/**
 * Read an environment variable safely in both PocketBase Goja ($os.getenv) and Node.js (process.env).
 * @param {string} key
 * @param {string} [fallback=""]
 * @returns {string}
 */
function getEnv(key, fallback = "") {
    if (!key) return fallback;
    try {
        if (typeof $os !== "undefined" && typeof $os.getenv === "function") {
            const val = $os.getenv(key);
            if (val !== undefined && val !== null && String(val).trim() !== "") {
                return String(val).trim();
            }
        }
    } catch (_) {}
    try {
        if (typeof process !== "undefined" && process?.env?.[key] !== undefined) {
            const val = process.env[key];
            if (val !== undefined && val !== null && String(val).trim() !== "") {
                return String(val).trim();
            }
        }
    } catch (_) {}
    return fallback;
}

const SITE_NAME = getEnv("SITE_NAME", "Pocket Store");
const SITE_DESCRIPTION = "Modern essentials, apparel, and everyday gear powered by PocketPages, Vue.js, and Medusa.";
const DEFAULT_BASE_URL = "http://localhost:8090";

const SITE_NAVIGATION = [
    { title: "Store", url: "/store" },
    { title: "Collections", url: "/collections/summer-essentials" },
    { title: "Search", url: "/search" },
    { title: "Account", url: "/account" },
];

const DEFAULT_REGION_CODE = getEnv("DEFAULT_REGION", "us");
const DEFAULT_LOCALE = getEnv("DEFAULT_LOCALE", "en-US");
const FREE_SHIPPING_THRESHOLD = Number(getEnv("FREE_SHIPPING_THRESHOLD", "100")) || 100;
const MAX_LINE_ITEM_QUANTITY = 100;

const DEFAULT_REGION_STORE_POLICIES = {
    return_window_days: 30,
    free_returns: false,
    shipping_rate: 10,
    handling_days_min: 0,
    handling_days_max: 1,
    transit_days_min: 2,
    transit_days_max: 3,
};

const STORE_LOCALES = [
    { code: "en-US", name: "English (US)" },
    { code: "fr-FR", name: "Français" },
    { code: "de-DE", name: "Deutsch" },
    { code: "da-DK", name: "Dansk" },
    { code: "es-ES", name: "Español" },
];

const PAYMENT_INFO_MAP = {
    pp_stripe_stripe: { id: "pp_stripe_stripe", title: "Credit Card (Stripe)", isStripe: true },
    "pp_stripe-ideal_stripe": { id: "pp_stripe-ideal_stripe", title: "iDEAL", isStripe: true },
    pp_adyen_adyen: { id: "pp_adyen_adyen", title: "Adyen", isAdyen: true },
    pp_paypal_paypal: { id: "pp_paypal_paypal", title: "PayPal", isPaypal: true },
    pp_system_default: { id: "pp_system_default", title: "Manual / Test Payment", isManual: true },
};

const STORE_PROMO_CODES = {
    WELCOME10: { code: "WELCOME10", type: "percentage", value: 10, label: "10% off" },
    SAVE20: { code: "SAVE20", type: "percentage", value: 20, label: "20% off" },
    FREESHIP: { code: "FREESHIP", type: "free_shipping", value: 100, label: "Free Shipping" },
};

const IMAGE_SIZES = {
    hero: "(max-width: 1024px) 100vw, 50vw",
    grid: "(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 350px",
    detail: "(max-width: 1024px) 100vw, 896px",
};

const HERO_CARDS = [
    {
        href: "/store",
        cardClass: "card text-primary",
        prefixText: null,
        iconName: "bag",
        description: "Browse our full catalog with live filtering, variants, and multi-currency pricing.",
    },
    {
        href: "/collections/summer-essentials",
        cardClass: "card text-secondary",
        prefixText: null,
        iconName: "tag",
        description: "Explore curated seasonal collections, limited runs, and everyday essentials.",
    },
];

const STATIC_PAGES = {
    faq: {
        path: "/faq",
        name: "faq",
        heading: "Frequently Asked Questions",
        sections: [
            {
                title: "How fast is shipping?",
                body: "Orders are processed within 0-1 business days and typically arrive in 2-3 business days. Free shipping is available on orders over $100 (or use promo code FREESHIP).",
            },
            {
                title: "What is your return policy?",
                body: "We offer a 30-day return window on all unworn, unwashed items with original tags attached.",
            },
            {
                title: "Which promo codes are available?",
                body: "Try WELCOME10 for 10% off, SAVE20 for 20% off, or FREESHIP for complimentary shipping.",
            },
        ],
    },
    shipping: {
        path: "/shipping",
        name: "shipping",
        heading: "Shipping & Delivery",
        sections: [
            {
                title: "Processing & Handling",
                body: "All orders are packed and dispatched within 0 to 1 business days from our fulfillment center.",
            },
            {
                title: "Transit Times & Rates",
                body: "Standard shipping is a flat $10 rate (2-3 business days) and Express shipping is $20 (1-2 business days). Orders over $100 qualify for free standard shipping.",
            },
            {
                title: "International Regions",
                body: "Switch your region in the footer or navbar to view local currency pricing (USD, EUR, DKK) and regional shipping options.",
            },
        ],
    },
    returns: {
        path: "/returns",
        name: "returns",
        heading: "Returns & Exchanges",
        sections: [
            {
                title: "30-Day Return Window",
                body: "You may return any item within 30 days of delivery for a full refund or exchange, provided it is in original, unworn condition.",
            },
            {
                title: "Free Returns",
                body: "Return shipping is complimentary on eligible orders. Sign in to your account order history to initiate a return or order transfer.",
            },
        ],
    },
    contact: {
        path: "/contact",
        name: "contact",
        heading: "Contact Us",
        sections: [
            {
                title: "Customer Support",
                body: "Need help with sizing, an existing order, or an order transfer? Reach out to support@pocketstore.example and we will respond within 1 business day.",
            },
            {
                title: "Order Inquiries",
                body: "Please include your Order ID (e.g. #1001) when contacting us about shipping updates or returns.",
            },
        ],
    },
    privacy: {
        path: "/privacy",
        name: "privacy",
        heading: "Privacy Policy",
        sections: [
            {
                title: "Cookies & Local Storage",
                body: 'Functional cookies store your theme preference ("dark" or "nord"), active cart ID, selected region, and customer session.',
            },
            {
                title: "Payment & Account Security",
                body: "We never store raw payment card numbers on our servers. Customer passwords and tokens are handled securely.",
            },
        ],
    },
    terms: {
        path: "/terms",
        name: "terms",
        heading: "Terms of Service",
        sections: [
            {
                title: "Orders & Pricing",
                body: "All prices are displayed in your selected region currency. We reserve the right to limit quantities or cancel orders in case of pricing errors.",
            },
            {
                title: "Acceptable Use",
                body: "You may browse, purchase, and share product links. Automated scraping that degrades site availability is not permitted.",
            },
        ],
    },
};

module.exports = {
    getEnv,
    SITE_NAME,
    SITE_DESCRIPTION,
    DEFAULT_BASE_URL,
    SITE_NAVIGATION,
    IMAGE_SIZES,
    HERO_CARDS,
    STATIC_PAGES,
    DEFAULT_REGION_CODE,
    DEFAULT_LOCALE,
    FREE_SHIPPING_THRESHOLD,
    MAX_LINE_ITEM_QUANTITY,
    DEFAULT_REGION_STORE_POLICIES,
    STORE_LOCALES,
    PAYMENT_INFO_MAP,
    STORE_PROMO_CODES,
};
