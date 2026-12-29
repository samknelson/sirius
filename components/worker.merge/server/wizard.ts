import { openPair } from "./storage/pair";
import { mergeDraftMutation } from "./storage/draft-policy";
import { z } from "zod";
import type { Request } from "express";
import { registerWizardPlugin } from "../../../server/plugins/wizards/registry";
import type { WizardStepContext } from "../../../server/plugins/wizards/types";
import { forbidden, refused, WizardStepRefusal } from "../../../server/plugins/wizards/step-refusal";
import { getEffectiveUser } from "../../../server/modules/masquerade";
import { storage } from "../../../server/storage";
import { mergeSteps, type Draft, type SectionId } from "../shared/draft";
import { WorkerMergeError, projectMerge, runWorkerMerge } from "./storage/merge";

const type = "worker_merge";
const pairSchema = z
  .object({ keepId: z.string().uuid(), removeId: z.string().uuid() })
  .strict()
  .refine((pair) => pair.keepId !== pair.removeId);
const inputSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    keepId: z.string().min(1).optional(),
    removeId: z.string().min(1).optional(),
    choice: z
      .object({ id: z.string().max(500), option: z.string().max(500), value: z.string().max(40).optional() })
      .optional(),
    fingerprint: z.string().length(64).optional(),
    note: z.string().trim().min(1).max(2000).optional(),
    reset: z.boolean().optional(),
  })
  .strict();
async function authorized(req: Request) {
  const { dbUser } = await getEffectiveUser(req.session, req.user);
  if (
    !dbUser ||
    !(await storage.users.userHasPermission(dbUser.id, "worker.merge")) ||
    !(await storage.users.userHasPermission(dbUser.id, "staff"))
  )
    return;
  return dbUser.id;
}
async function handle(ctx: WizardStepContext, step: string, read = false): Promise<Record<string, unknown>> {
  const draft = ctx.wizard.data as Draft;
  if (!draft.owner || ctx.wizard.type !== type || draft.owner !== (await authorized(ctx.req)))
    throw forbidden("Private merge draft.");
  if (ctx.wizard.status !== "draft") throw refused("Merge already submitted. Open its receipt.");
  try {
    if (read)
      return {
        ...(await projectMerge(draft.keepId, draft.removeId, {
          actor: draft.owner,
          choices: draft.choices,
          sourceHash: draft.sourceHash,
        })),
        revision: draft.revision,
      };
    const parsed = inputSchema.safeParse(ctx.input);
    if (!parsed.success) throw refused("Invalid merge input. Supply a valid revision and required fields.");
    const input = parsed.data;
    if (ctx.wizard.currentStep !== step || input.revision !== draft.revision)
      throw refused("Draft changed. Resume the latest revision.");
    const revision = draft.revision + 1;
    if (step === "confirm") {
      if (!input.note || !draft.approval || draft.approval !== input.fingerprint)
        throw refused("Review and approve this exact plan and enter a reason.");
      const receipt = await runWorkerMerge(draft.keepId, draft.removeId, {
        actorUserId: draft.owner,
        source: "s2-wizard",
        note: input.note,
        expectedFingerprint: draft.approval,
        proposal: { actor: draft.owner, choices: draft.choices, sourceHash: draft.sourceHash },
      });
      return { status: "completed", data: { receipt, revision } };
    }
    const keepId = step === "pick" ? input.keepId : draft.keepId,
      removeId = step === "pick" ? input.removeId : draft.removeId;
    if (!keepId || !removeId) throw refused("Select two workers.");
    const reset = input.reset || draft.keepId !== keepId || draft.removeId !== removeId;
    const choices = reset ? {} : { ...draft.choices };
    const choice = input.choice;
    if (choice && ["pick", "review"].includes(step)) throw refused("Use the matching decision step.");
    if (choice) {
      if (choice.option) choices[choice.id] = { option: choice.option, value: choice.value };
      else delete choices[choice.id];
    }
    const plan = await projectMerge(keepId, removeId, {
      actor: draft.owner,
      choices,
      sourceHash: reset ? undefined : draft.sourceHash,
    });
    if (plan.stale) throw refused("Sources changed. Refresh and reset the draft decisions.");
    if (
      choice &&
      choice.option &&
      (!plan.choices[choice.id] || !plan.decisions.some((d) => d.id === choice.id && d.section === step))
    )
      throw refused("Choice unavailable. Refresh the draft.");
    const approval =
      step === "review" && plan.canMerge && input.fingerprint === plan.fingerprint ? plan.fingerprint : null;
    if (step === "review" && !approval && !reset) throw refused("Plan changed or incomplete. Review again.");
    const sections = [...new Set(plan.decisions.map((d) => d.section))];
    return {
      data: {
        keepId,
        removeId,
        proposed: null,
        sections,
        revision,
        choices: plan.choices,
        sourceHash: plan.sourceHash,
        approval,
      },
    };
  } catch (error) {
    if (error instanceof WizardStepRefusal) throw error;
    if (error instanceof WorkerMergeError) throw refused(error.message);
    throw refused("Cannot apply this plan safely. Refresh the draft and review the source records.");
  }
}
export function registerMergeWizard() {
  registerWizardPlugin({
    id: type,
    name: "Merge duplicate workers",
    description: "Review duplicate records before a single commit.",
    hidden: true,
    requiredComponent: "worker.merge",
    requiredPolicy: "staff",
    listByPluginPolicy: true,
    allowedRecordUpdates: [],
    optimisticDataWrites: true,
    recordUpdateRefusal: "Use merge steps to change this draft.",
    allowsRecord: async (w, req) =>
      !!(w.data as Draft)?.owner && (w.data as Draft).owner === (await authorized(req)),
    mutationPolicy: {
      preserveDataOnNavigate: () => true,
      predicate: mergeDraftMutation,
      refusal: ({ action, wizard }) =>
        action.startsWith("attachment") ||
        action === "report-write" ||
        (wizard.status === "completed" && (action === "delete" || action === "dispatch"))
          ? "Protected merge record."
          : null,
    },
    create: async ({ req, storage, input }) => {
      const owner = await authorized(req);
      if (!owner) return { error: "Worker merge access required.", status: 403 };
      if (input.data?.proposed !== undefined) {
        const pair = pairSchema.safeParse(input.data.proposed);
        if (!pair.success) return { error: "Select two distinct workers.", status: 400 };
        return openPair(owner, pair.data, storage);
      }
      return {
        wizard: await storage.wizards.create({
          type,
          status: "draft",
          currentStep: "pick",
          data: { owner, revision: 0, choices: {} },
        }),
      };
    },
    allowStepReturn: true,
    getCurrentStep: (w) => ((w.data as Draft).receipt ? "results" : undefined),
    isReadOnly: (w) => !!(w.data as Draft).receipt,
    steps: Object.entries(mergeSteps).map(([id, name]) => ({
      id,
      name,
      kind: "custom",
      component:
        (
          {
            pick: "MergePickStep",
            review: "MergeReviewStep",
            confirm: "MergeConfirmStep",
            results: "MergeResultsStep",
          } as Record<string, string>
        )[id] ?? "MergeDecisionStep",
      submitOnNext: id === "pick" || id === "review",
      suppressIncompleteAlert: id === "confirm",
      isVisible: (w) => {
        const draft = w.data as Draft;
        if (id === "results") return !!draft.receipt;
        return (
          ["pick", "review", "confirm"].includes(id) ||
          !draft.sections ||
          draft.sections.includes(id as SectionId)
        );
      },
      serializeSubmit: true,
      getState: (w) => {
        const draft = w.data as Draft;
        if (w.status === "completed" && draft.receipt) return "completed";
        if (id === "confirm" || id === "results") return "pending";
        if (id === "review") return draft.approval ? "completed" : "pending";
        return draft.keepId && draft.removeId ? "completed" : "pending";
      },
      getData: id === "review" ? (ctx) => handle(ctx, id, true) : undefined,
      submit: id === "results" ? undefined : async (ctx) => handle(ctx, id),
    })),
  });
}
