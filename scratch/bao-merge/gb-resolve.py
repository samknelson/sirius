import sys,re; sys.path.insert(0,"..")
from rl import *
F="components/sitespecific.gbhet.legal/server/plugins/wizards/engine/types/gbhet_legal_workers.ts"
def h1(o,b,t):
    return o+("import { withChargeConfigCache } from '../../../../../../../server/middleware/request-context.js';\n"
              "import { withChargeBatchCollector } from '../../../../../../../server/plugins/ledger/charge/charge-batch.js';\n"
              "import type { ManagedProcessRun } from '../../../../../../../server/plugins/wizards/process-run';\n")
def h2(o,b,t):
    return o+("  // Per-run caches for option lists that were previously fetched per row.\n"
              "  employmentStatusOptions?: Array<{ id: string; name: string; code: string; employed: boolean }>;\n"
              "  workStatusOptions?: Array<{ id: string; name: string }>;\n"
              "}\n\nfunction freshRunContext(employerId: string): RunContext {\n"
              "  return { employerId, mappings: null, unmappedValues: new Set(), unmappedOnlyRows: new Set() };\n")
def h3(o,b,t):
    return ("    if (!wizard) throw new Error('Wizard not found');\n"
            "    if (this.legalWorkflow) {\n"
            "      await assertGbhetBenefitConfiguration(storage, this.getFields(), (wizard.data ?? {}) as Record<string, any>);\n"
            "    }\n"
            "    const ctx: RunContext = freshRunContext(wizard.entityId || '');\n")
def h4(o,b,t):
    return "      }\n    }\n  }\n"
def h5(o,b,t):
    legal=o.replace("    if (!wizard) throw new Error('Wizard not found');\n","",1)
    legal=legal.replace("    const ctx: RunContext = { employerId: wizard?.entityId || '', mappings: null, unmappedValues: new Set(), unmappedOnlyRows: new Set() };\n",
                        "    const ctx: RunContext = freshRunContext(wizard.entityId || '');\n",1)
    assert "freshRunContext" in legal
    old="        return await super.processFeedData(wizardId, batchSize, progress => {"
    assert legal.count(old)==1
    legal=legal.replace(old,"        return await withChargeConfigCache(() => super.processFeedData(wizardId, batchSize, progress => {")
    old2="          return onProgress?.(progress);\n        });\n"
    assert legal.count(old2)==1
    legal=legal.replace(old2,"          return onProgress?.(progress);\n        }, processRun));\n")
    return ("    if (!wizard) throw new Error('Wizard not found');\n"
            "    if (!this.legalWorkflow) {\n"
            "      const ctx: RunContext = freshRunContext(wizard.entityId || '');\n"
            "      // withChargeConfigCache: memoises getEnabledConfigsForPlugin for the run\n"
            "      // (configs are invariant) — turns N×2 DB searches into 2.\n"
            "      // withChargeBatchCollector: defers ledger entry INSERTs into a single bulk\n"
            "      // INSERT after the loop, replacing N per-row writes.\n"
            "      return runContextStorage.run(ctx, () =>\n"
            "        withChargeConfigCache(() =>\n"
            "          processRun\n"
            "            ? super.processFeedData(wizardId, batchSize, onProgress, processRun)\n"
            "            : withChargeBatchCollector(() => super.processFeedData(wizardId, batchSize, onProgress))\n"
            "        )\n"
            "      );\n"
            "    }\n"+legal)
def h6(o,b,t):
    i=t.index("    this.classifyUnmappedRow(rowIndex, errors);")
    return t[i:]
apply(F,[h1,h2,h3,h4,h5,h6,O])
s=open(F).read()
# remove BAO's SSN-existence prefetch hook (main has no update-mode SSN existence check)
i=s.index("  protected async prepareValidationRows(")
j=s.index("  async processFeedData(",i)
s=s[:i]+s[j:]
# remove BAO's ssn warnings tail in finalizeValidationResults
tail=("\n    // Bad-format SSN errors were demoted to warnings in validateRow (removed\n"
      "    // from the row's blocking errors), so those rows already count as valid.\n"
      "    // Surface the collected warnings on the results for the UI.\n"
      "    if (ctx.ssnWarnings.length > 0) results.ssnWarnings = ctx.ssnWarnings;\n")
assert s.count(tail)==1; s=s.replace(tail,"")
# switch
anchor="export abstract class GbhetLegalWorkersWizard extends FeedWizard {\n  entityType = 'employer';\n"
assert s.count(anchor)==1
s=s.replace(anchor,anchor+(
"  /**\n"
"   * The GBHET Legal workflow around the shared upload: the benefit-column\n"
"   * mapping requirement (validate and process), the approved Legal estimate\n"
"   * before processing, and the Legal population/completion totals after it.\n"
"   * Subclasses that reuse this engine for a different upload (BAO monthly\n"
"   * hours) turn it off and get the plain feed run.\n"
"   */\n"
"  protected readonly legalWorkflow: boolean = true;\n"))
open(F,"w").write(s)
