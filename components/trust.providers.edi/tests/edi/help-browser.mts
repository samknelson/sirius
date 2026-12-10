// Existing EDI browser mode, relocated from the shared help check.
// Run from the repository root: node --import tsx components/trust.providers.edi/tests/edi/help-browser.mts
import assert from "node:assert/strict";
import { alterHooks } from "../../../../shared/alter";
import { systemHelpEntriesHook } from "../../../../server/help/system";
import { verifyHelpBrowser } from "../../../../tests/help/browser.mts";
import { ediWizardTerminationHelp } from "../../server/help/system/edi-termination-guidance";

alterHooks.registerSync(systemHelpEntriesHook, {
  id: "edi.browser-help", component: "trust.providers.edi", priority: 10,
  metadata: {}, description: "Supply the existing EDI help browser fixture",
  alter: entries => [...entries, ediWizardTerminationHelp],
});
alterHooks.close({ isKnown: () => true, isEnabled: () => true, isEnabledSync: () => true });
await verifyHelpBrowser({
  cases: [["/wizards/fixture", "system:edi-wizard-terminations"]],
  minimumHeadings: 3,
  nearMisses: ["/wizards", "/wizards-other/fixture", "/Wizards/fixture", "/trust/providers"],
  assertDetails(text) {
    assert.match(text, /Registered membership carrier serializers support generation/);
    assert.match(text, /does not establish carrier\s+acceptance/);
    assert.match(text, /Coverage sources/);
    assert.doesNotMatch(text, /turn both flags off|contract.*blocker/i);
  },
});
