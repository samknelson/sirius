import { useContext, useState } from "react";
import { useIsMutating, useMutation } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { NextSubmissionContext, useNavigationGuard, useNextSubmission } from "@/components/wizards/framework/NextSubmission";
import type { WizardHeaderProps, WizardStepComponentProps } from "@/components/wizards/framework/types";
import { apiRequest, queryClient, getApiErrorMessage } from "@/lib/queryClient";
import { mergeSteps, type Draft, type MergePlan } from "../../../shared/draft";
import { useMergePlan, useMergeSubmit, unresolved } from "./use-merge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { PersonalText } from "@/privacy/MaskMode";
import {
  BalancesTable,
  DropsList,
  MessageList,
  MovesTable,
  WorkerSummaryCard,
} from "../components/workers/merge/merge-sections";
import { DecisionCard } from "../components/workers/merge/merge-blockers";
export function MergeHeader({ wizardId, data, manifest }: WizardHeaderProps) {
  const plan = useMergePlan(wizardId, data);
  const nav = useContext(NextSubmissionContext);
  const [, go] = useLocation();
  const url = `/api/wizards/${wizardId}`;
  const saving = useIsMutating({ mutationKey: [url, "submit"] });
  const discard = useMutation({
    mutationFn: () => apiRequest("DELETE", url),
    onSuccess: () => {
      go("/workers/merge");
      queryClient.removeQueries({ queryKey: [url] });
    },
  });
  const p = plan.isSuccess ? plan.data : undefined;
  const count = p ? unresolved(p) : 0;
  if (data.receipt)
    return (
      <Link className="block mb-4 underline" href="/workers/merge">
        Back to merges
      </Link>
    );
  return (
    <fieldset disabled={!!saving || nav?.navigating || discard.isPending} className="space-y-3 mb-5 min-w-0">
      <div className="flex gap-2 flex-wrap items-center">
        <span className="text-sm mr-auto text-muted-foreground">
          Draft saved · Revision {data.revision} · No live changes
        </span>
        <Button variant="outline" size="sm" onClick={() => go("/workers/merge")}>
          Save & exit
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            if (window.confirm("Discard this draft and all its decisions?")) discard.mutate();
          }}
        >
          Discard draft
        </Button>
      </div>
      {discard.error && (
        <Alert variant="destructive">{getApiErrorMessage(discard.error, "Could not discard draft.")}</Alert>
      )}
      {plan.isLoading && <p role="status">Checking saved decisions…</p>}
      {plan.error && (
        <Alert variant="destructive">
          {getApiErrorMessage(plan.error, "Could not load the plan.")}{" "}
          <Button onClick={() => void plan.refetch()}>Retry</Button>
        </Alert>
      )}
      {p && (
        <div className="flex flex-wrap items-center gap-3">
          <strong>
            Keep <PersonalText kind="name">{p.keep.name}</PersonalText> · Duplicate{" "}
            <PersonalText kind="name">{p.remove.name}</PersonalText>
          </strong>
          <Badge variant={count ? "destructive" : "secondary"}>{count} unresolved</Badge>
          <Badge variant="outline">
            {p.corrections.length ? `${p.corrections.length} proposed corrections` : "Ledger unchanged"}
          </Badge>
        </div>
      )}
      {(p?.stale || (plan.isError && manifest.currentStep !== "pick")) && (
        <Alert variant="destructive">
          {p?.stale && "Source records changed. Saving the pair on Workers will reset all decisions. "}
          {manifest.currentStep !== "pick" && (
            <Button variant="outline" onClick={() => nav?.returnTo?.("pick")}>
              Return to Workers
            </Button>
          )}
        </Alert>
      )}
    </fieldset>
  );
}
function Projections({ p }: { p: MergePlan }) {
  return (
    <BalancesTable
      title="Projected balances"
      balances={p.projected}
      compareTo={p.balances}
      testId="section-balances"
    />
  );
}
function Corrections({ p }: { p: MergePlan }) {
  return (
    <>
      {p.corrections.map((c) => (
        <p className="text-sm break-words" key={c.source}>
          Proposed adjustment: {c.amount} {c.currency} · {c.statement} · source {c.source}
        </p>
      ))}
    </>
  );
}
export function MergeDecisionStep(props: WizardStepComponentProps) {
  const plan = useMergePlan(props.wizardId, props.data);
  const save = useMergeSubmit(props);
  const p = plan.isSuccess ? plan.data : undefined;
  const navigating = useNavigationGuard(save.isPending, !!p?.stale || plan.isError);
  if (!p) return null;
  const items = p.decisions.filter((d) => d.section === props.step.id);
  return (
    <fieldset className="space-y-4 min-w-0" disabled={save.isPending || navigating}>
      {save.error && (
        <Alert variant="destructive">{getApiErrorMessage(save.error, "Could not save decision.")}</Alert>
      )}
      <p className="text-sm text-muted-foreground">
        {items.length
          ? "Choose an outcome for each conflict. Changes are saved only in this draft."
          : "No decisions in this section. Select Next to continue."}
      </p>
      {items.map((item) => (
        <DecisionCard
          key={item.id}
          item={item}
          save={
            p.stale ? undefined : (option, value) => save.mutate({ choice: { id: item.id, option, value } })
          }
        />
      ))}
      {props.step.id === "finance" && (
        <>
          <Corrections p={p} />
          <Projections p={p} />
        </>
      )}
    </fieldset>
  );
}
export function MergeReviewStep(props: WizardStepComponentProps) {
  const plan = useMergePlan(props.wizardId, props.data);
  const save = useMergeSubmit(props);
  const nav = useContext(NextSubmissionContext);
  const p = plan.isSuccess ? plan.data : undefined;
  useNextSubmission({
    ready: !!p?.canMerge && !p.stale && !plan.isFetching,
    guidance: p
      ? `${unresolved(p)} unresolved. ${p.stale ? "Return to Workers." : "Resolve all conflicts and blocks before approval."}`
      : "Waiting for a current plan.",
    submit: () => save.mutateAsync({ fingerprint: p!.fingerprint }),
  });
  if (!p) return null;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Review the proposed outcome. Warnings do not prevent confirmation. Next approves this plan without
        merging.
      </p>
      {!p.stale && (
        <div className="flex flex-wrap gap-2">
          {[...new Set(p.decisions.filter((d) => !d.outcome).map((d) => d.section))].map((section) => (
            <Button
              disabled={nav?.navigating}
              key={section}
              variant="outline"
              onClick={() => nav?.returnTo?.(section)}
            >
              Go to {mergeSteps[section]}
            </Button>
          ))}
        </div>
      )}
      {p.decisions.map((item) => (
        <DecisionCard key={item.id} item={item} />
      ))}
      <div className="grid md:grid-cols-2 gap-3">
        <WorkerSummaryCard worker={p.keep} role="Kept" variant="keep" />
        <WorkerSummaryCard worker={p.remove} role="Duplicate" variant="remove" />
      </div>
      <MessageList title="Cannot merge safely" items={p.blocks} tone="danger" testId="section-blocks" />
      <MessageList
        title="Informational warnings"
        items={p.warnings}
        tone="warning"
        testId="section-warnings"
      />
      <MessageList title="Other outcomes" items={p.notices} testId="section-notices" />
      <MovesTable moves={p.moves} keptName={p.keep.name} testId="section-moves" />
      <DropsList drops={p.drops} testId="section-drops" />
      <Corrections p={p} />
      <Projections p={p} />
    </div>
  );
}
export function MergeConfirmStep(props: WizardStepComponentProps) {
  const [note, setNote] = useState("");
  const plan = useMergePlan(props.wizardId, props.data);
  const save = useMergeSubmit(props);
  const p = plan.isSuccess ? plan.data : undefined;
  const navigating = useNavigationGuard(save.isPending);
  if (!p) return null;
  const approved = p.canMerge && !p.stale && (props.data as Draft).approval === p.fingerprint;
  return (
    <fieldset disabled={save.isPending || navigating} className="min-w-0 space-y-4">
      <Card className="border-l-4 border-l-destructive">
        <CardContent className="pt-5 space-y-3">
          <strong>Confirm irreversible merge</strong>
          <p className="text-sm">
            The duplicate will be removed. Only the reviewed decisions and corrections below will be applied.
          </p>
          {p.decisions.map((d) => (
            <p className="text-sm" key={d.id}>
              {d.title}: <PersonalText kind="identifier">{d.outcome}</PersonalText>
            </p>
          ))}
          <Corrections p={p} />
          <Label htmlFor="merge-note">Reason (required)</Label>
          <Textarea
            id="merge-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={2000}
            data-testid="input-merge-reason"
          />
        </CardContent>
      </Card>
      {!approved && <Alert variant="destructive">Return to Review to approve a current plan.</Alert>}
      {save.error && (
        <Alert variant="destructive">
          {getApiErrorMessage(save.error, "Unable to confirm. Check the latest record before retrying.")}
        </Alert>
      )}
      <Button
        variant="destructive"
        data-testid="button-run-merge"
        disabled={!note.trim() || !approved || plan.isFetching || save.isPending || save.isSuccess}
        onClick={() => save.mutate({ fingerprint: p.fingerprint, note })}
      >
        Merge
      </Button>
    </fieldset>
  );
}
