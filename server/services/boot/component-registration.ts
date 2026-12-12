/**
 * Shared component startup registration and closure sequence used by both
 * `server/app-init.ts` and standalone CLI scripts (such as S1 migration
 * loaders) that execute storage paths invoking alter hooks or component gates.
 *
 * Keeps core hook declarations, `componentStartups[i].register()`, catalog /
 * entity-metadata component gates, snapshot registration closure, and
 * `alterHooks.close()` in one place without starting HTTP, cron, websockets,
 * or queues.
 */
import { componentStartups } from "../../generated/component-startups";
// Core hook declarations must precede closure even when no optional component
// imports them. Route modules invoking these hooks load later in boot (or not
// at all in standalone scripts).
import "@shared/tab-visibility";
import "../../modules/employers/count-extensions";
import "../../services/steward-contacts";
import "../../modules/workers/export-extensions";
import "../../services/worker-comms-extensions";
import "../../modules/employer-compliance";
import "../../auth/sign-in-events";
import "../../auth/saml-observation";
import "../../services/request-effective-date";
import "../../help/system";
import "../../services/entity-notes/extensions";
import "../../plugins/wizards/enrollment/worker-refusal";
import "../../plugins/wizards/employer-onboarding-extensions";
import "../../storage/ledger/payment-extensions";
import "../../services/record-go";
import "../../services/participant-worker-facts";
import "../../plugins/dashboard/plugins/my-shops";
import "../../modules/access-policies";
import "../../modules/system/log-extensions";
import "../../services/comm-compose-scope";
import "../../services/contact-link-contributions";
import "../../storage/ledger-entity-names";

import { alterHooks } from "@shared/alter";
import { registerAlterCatalog } from "@shared/alter/catalog";
import { setCatalogComponentSource } from "@shared/catalog";
import { getComponentById } from "@shared/components";
import { isComponentEnabled } from "../../modules/components";
import { closeSnapshotEntityRegistration } from "../../modules/snapshots";
import { closeSnapshotCaptureRegistration } from "../snapshots/capture";
import { getComponentCacheRevision, isComponentEnabledSync } from "../component/cache";
import { setMetadataComponentGate } from "../../storage/entity-metadata-component-gate";
import { registerBtuPoliticalCommsCompliance } from "../../storage/sitespecific/btu/political/comms-compliance";

/** Run every component startup's `register()` and core alter-hook registrations. */
export async function registerComponentStartups(): Promise<void> {
  for (const contribution of componentStartups) await contribution.register?.();
  registerBtuPoliticalCommsCompliance();
}

/** Wire catalog and entity-metadata component gates to the live component cache. */
export function wireComponentGates(): void {
  setCatalogComponentSource({
    isEnabled: isComponentEnabledSync,
    getRevision: getComponentCacheRevision,
  });
  setMetadataComponentGate(isComponentEnabledSync);
}

/** Close snapshot and alter-hook registration and publish the alter catalog. */
export function closeComponentRegistrations(): void {
  closeSnapshotCaptureRegistration();
  closeSnapshotEntityRegistration();
  alterHooks.close({
    isKnown: id => getComponentById(id) !== undefined,
    isEnabled: isComponentEnabled,
    isEnabledSync: isComponentEnabledSync,
  });
  registerAlterCatalog();
}
