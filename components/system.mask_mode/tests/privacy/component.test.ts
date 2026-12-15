import { afterEach, expect, it } from "vitest";
import { componentRegistry } from "../../../../shared/components";
import { MASK_MODE_COMPONENT_ID, MASK_MODE_PERMISSION } from "../../shared/component";
import { startPrivacyFixture } from "./fixture";

let fixture: Awaited<ReturnType<typeof startPrivacyFixture>> | undefined;
afterEach(async () => { await fixture?.close(); fixture = undefined; });

it("registers the optional component default OFF with its own permission, confirmation prompt, and no tables", () => {
  const component = componentRegistry.find(c => c.id === MASK_MODE_COMPONENT_ID);
  expect(component).toMatchObject({
    enabledByDefault: false,
    permissions: [{ key: MASK_MODE_PERMISSION }],
  });
  expect(component?.disableConfirmation).toBeTruthy();
  expect(component?.managesSchema).toBeUndefined();
});

it("refuses Mask Mode endpoints when disabled without affecting normal work", async () => {
  fixture = await startPrivacyFixture();
  fixture.rows.get("presenter").maskMode.mode = "on";
  fixture.controls.enabled = false;
  const getRes = await fixture.request("/api/mask-mode/state");
  expect(getRes.status).toBe(403);
  expect(await getRes.json()).toMatchObject({ error: "component_disabled" });
  expect((await fixture.request("/api/domain")).status).toBe(200);
  const postRes = await fixture.request("/api/mask-mode/state", {
    method: "POST",
    body: JSON.stringify({ mode: "on", revision: 1 }),
  });
  expect(postRes.status).toBe(403);
  expect(await postRes.json()).toMatchObject({ error: "component_disabled" });
});

it("rejects anonymous (401) and unauthorized (403) requests on both GET and POST when enabled", async () => {
  fixture = await startPrivacyFixture();
  expect((await fixture.request("/api/mask-mode/state", {}, "anonymous")).status).toBe(401);
  expect((await fixture.request("/api/mask-mode/state", {
    method: "POST",
    body: JSON.stringify({ mode: "on", revision: 1 }),
  }, "anonymous")).status).toBe(401);

  expect((await fixture.request("/api/mask-mode/state", {}, "nonadmin")).status).toBe(403);
  expect((await fixture.request("/api/mask-mode/state", {
    method: "POST",
    body: JSON.stringify({ mode: "on", revision: 1 }),
  }, "nonadmin")).status).toBe(403);
});
