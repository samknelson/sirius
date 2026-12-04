import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// server/flood/constants.ts
var QUICKSEARCH_FLOOD_EVENT, LOCAL_LOGIN_FLOOD_EVENT, LOCAL_PASSWORD_CHANGE_FLOOD_EVENT, EDLS_SCHEDULE_ANSWER_FLOOD_EVENT, T631_ARRIVAL_WORKER_FLOOD_EVENT, T631_ARRIVAL_IP_FLOOD_EVENT, NOTIFICATION_FLOOD_EVENTS;
var init_constants = __esm({
  "server/flood/constants.ts"() {
    "use strict";
    QUICKSEARCH_FLOOD_EVENT = "quicksearch";
    LOCAL_LOGIN_FLOOD_EVENT = "local-login";
    LOCAL_PASSWORD_CHANGE_FLOOD_EVENT = "local-password-change";
    EDLS_SCHEDULE_ANSWER_FLOOD_EVENT = "edls-schedule-answer";
    T631_ARRIVAL_WORKER_FLOOD_EVENT = "t631-arrival-worker";
    T631_ARRIVAL_IP_FLOOD_EVENT = "t631-arrival-ip";
    NOTIFICATION_FLOOD_EVENTS = {
      email: "notification-email",
      inapp: "notification-inapp",
      sms: "notification-sms",
      postal: "notification-postal"
    };
  }
});

export {
  QUICKSEARCH_FLOOD_EVENT,
  LOCAL_LOGIN_FLOOD_EVENT,
  LOCAL_PASSWORD_CHANGE_FLOOD_EVENT,
  EDLS_SCHEDULE_ANSWER_FLOOD_EVENT,
  T631_ARRIVAL_WORKER_FLOOD_EVENT,
  T631_ARRIVAL_IP_FLOOD_EVENT,
  NOTIFICATION_FLOOD_EVENTS,
  init_constants
};
