// Persisted event names and bucket identities survive the plugin cutover.
export const QUICKSEARCH_FLOOD_EVENT = "quicksearch";
export const LOCAL_LOGIN_FLOOD_EVENT = "local-login";
export const LOCAL_PASSWORD_CHANGE_FLOOD_EVENT = "local-password-change";
export const NOTIFICATION_FLOOD_EVENTS = {
  email: "notification-email",
  inapp: "notification-inapp",
  sms: "notification-sms",
  postal: "notification-postal",
} as const;
export const POSTAL_PDF_PREVIEW_FLOOD_EVENT = "postal-pdf-preview";
export const WMB_IMMEDIATE_SCAN_FLOOD_EVENT = "wmb-immediate-scan";
export const WMB_IMMEDIATE_SCAN_WORKER_FLOOD_EVENT = "wmb-immediate-scan-worker";
export const CHECKOUT_FLOOD_EVENT = "ledger-checkout";
