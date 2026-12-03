import { describe, expect, it } from "vitest";

import { isLobMailingConfirmedEvent } from "../../server/services/comm/callback-handlers/lob";

describe("Lob mailing confirmation", () => {
  it.each([
    "letter.mailed",
    "letter.in_transit",
    "letter.in_local_area",
    "letter.processed_for_delivery",
    "letter.delivered",
    "letter.re-routed",
    "letter.certified.mailed",
    "letter.certified.pickup_available",
  ])("accepts mailed-or-later event %s", (event) => {
    expect(isLobMailingConfirmedEvent(event)).toBe(true);
  });

  it.each([
    "letter.created",
    "letter.rendered",
    "letter.rendered_pdf",
    "letter.deleted",
    "letter.returned_to_sender",
    "letter.certified.returned_to_sender",
    "letter.certified.issue",
  ])("does not accept non-mailing event %s", (event) => {
    expect(isLobMailingConfirmedEvent(event)).toBe(false);
  });
});
