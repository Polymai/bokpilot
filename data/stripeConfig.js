// Polymai runtime Stripe config.
// Frontend-safe only: publishable key, Connect client ID, mode, redirect defaults, and function URL.
// Never add Stripe secret keys, webhook secrets, restricted keys, or backend credentials here.
(function () {
  const config = Object.freeze({
    mode: "test",
    publishableKey: "pk_test_51TS3spRndyGeYiPN1ggn5xv2S9j498dTFjPEpx3uBcxjB2HNidQMf2LJ0vcTzso4JzbVVfFwHQf8IYFTZ88Y4xNm00gTQrWc28",
    connectClientId: "ca_UVJpPMLXXKDt2D0AfRrNodn9Y73VWs4Q",
    stripeConnectClientId: "ca_UVJpPMLXXKDt2D0AfRrNodn9Y73VWs4Q",
    functionsBaseUrl: "https://pfnlebwkbhblytpvaokd.supabase.co/functions/v1",
    defaultSuccessUrl: "",
    defaultCancelUrl: "",
    defaultPriceIds: [],
    apiFunctionName: "app-725-bokpilot-api",
    checkoutFunctionName: "app-725-bokpilot-api",
    billingPortalFunctionName: "app-725-bokpilot-api",
    connectOnboardingFunctionName: "app-725-bokpilot-api",
    webhookFunctionName: "app-725-bokpilot-stripe-webhook",
    webhookRouterFunctionName: "polymai-stripe-webhook-router",
    dynamicPricing: true, fixedProductPriceAmount: 19900, fixedProductAmount: 19900,
    fixedPriceAmount: 19900, fixedProductUnitAmount: 19900, fixedProductPriceCents: 19900,
    fixedProductCurrency: "sek", fixedProductInterval: "month",
  });
  window.__POLYMAI_STRIPE_CONFIG__ = config;
})();
