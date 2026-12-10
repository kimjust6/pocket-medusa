const {
    SITE_NAME,
    SITE_DESCRIPTION,
    SITE_NAVIGATION,
} = require("./utils/constants.js");
const { getBaseUrl } = require("./utils/format.js");

/** @type {import('pocketpages').MiddlewareLoaderFunc} */
module.exports = function (api) {
    let cookieValue = "dark";
    try {
        const cookiesMap = api.request.cookies();
        if (cookiesMap && cookiesMap.theme) {
            cookieValue = cookiesMap.theme.value || cookiesMap.theme;
        }
    } catch (_) {}

    let pathname = "/";
    try {
        if (api.request?.url?.pathname) {
            pathname = api.request.url.pathname;
        }
    } catch (_) {}

    try {
        if (api.response?.header) {
            api.response.header("Link", '</.well-known/ucp>; rel="ucp"');
            api.response.header("Cache-Control", "no-cache, private, must-revalidate");
            api.response.header("Vary", "Cookie");
            api.response.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
            api.response.header(
                "Content-Security-Policy",
                [
                    "default-src 'self'",
                    "script-src 'self' 'unsafe-inline' https://js.stripe.com https://checkoutshopper-test.adyen.com https://checkoutshopper-live.adyen.com",
                    "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://checkoutshopper-test.adyen.com https://checkoutshopper-live.adyen.com",
                    "frame-ancestors 'self'",
                    "img-src 'self' data: blob: https://medusa-public-images.s3.eu-west-1.amazonaws.com https://*.stripe.com https://checkoutshopper-test.adyen.com https://checkoutshopper-live.adyen.com",
                    "connect-src 'self' https://api.stripe.com https://checkoutshopper-test.adyen.com https://checkoutshopper-live.adyen.com",
                    "style-src 'self' 'unsafe-inline' https://checkoutshopper-test.adyen.com https://checkoutshopper-live.adyen.com",
                    "font-src 'self' data:",
                    "worker-src 'self' blob:",
                ].join("; ")
            );
        }
    } catch (_) {}

    const baseUrl = getBaseUrl();
    const pageUrl = pathname === "/" ? `${baseUrl}/` : `${baseUrl}${pathname}`;
    const defaultOgImage = `${baseUrl}/og-image.png`;

    return {
        currentPath: pathname,
        baseUrl,
        siteName: SITE_NAME,
        siteDescription: SITE_DESCRIPTION,
        metadata: [
            { name: "title", content: SITE_NAME },
            { name: "description", content: SITE_DESCRIPTION },
            { name: "url", content: pageUrl },
            { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" },
            { name: "og:title", content: SITE_NAME },
            { name: "og:type", content: "website" },
            { name: "og:url", content: pageUrl },
            { name: "og:image", content: defaultOgImage },
            { name: "og:description", content: SITE_DESCRIPTION },
            { name: "og:site_name", content: SITE_NAME },
            { name: "twitter:card", content: "summary_large_image" },
            { name: "twitter:title", content: SITE_NAME },
            { name: "twitter:description", content: SITE_DESCRIPTION },
            { name: "twitter:image", content: defaultOgImage },
            { name: "twitter:url", content: pageUrl },
        ],
        theme: cookieValue,
        navigation: SITE_NAVIGATION,
    };
};
