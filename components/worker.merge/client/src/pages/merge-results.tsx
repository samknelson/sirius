import type { WizardStepComponentProps } from "@/components/wizards/framework/types";
import { format } from "@/lib/date-format";
import { Link } from "wouter";
import { CheckCircle2 } from "lucide-react";
import type { Draft } from "../../../shared/draft";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PersonalText } from "@/privacy/MaskMode";
import {
  BalancesTable,
  DropsList,
  MessageList,
  MovesTable,
  Section,
} from "../components/workers/merge/merge-sections";
export function MergeResultsStep({ data }: WizardStepComponentProps) {
  const result = (data as Draft).receipt;
  if (!result) return <Alert>Receipt unavailable.</Alert>;
  return (
    <div className="space-y-4">
      <Alert data-testid="alert-merge-done">
        <CheckCircle2 className="h-4 w-4" />
        <AlertTitle>
          Merged <PersonalText kind="name">{result.removedName}</PersonalText> into{" "}
          <PersonalText kind="name">{result.keptName}</PersonalText>
        </AlertTitle>
        <AlertDescription>
          <Link href={`/workers/${result.keepId}`} className="underline">
            Open <PersonalText kind="name">{result.keptName}</PersonalText>
          </Link>
        </AlertDescription>
      </Alert>
      <Section title="Facts" testId="section-facts">
        <dl className="grid sm:grid-cols-[12rem_1fr] break-words gap-y-1 text-sm">
          <dt className="text-muted-foreground">Removed worker</dt>
          <dd>
            <PersonalText kind="name">{result.removedName}</PersonalText> (Sirius ID{" "}
            {result.removedSiriusId ? (
              <PersonalText kind="identifier">{result.removedSiriusId}</PersonalText>
            ) : (
              "none"
            )}
            )
          </dd>
          <dt className="text-muted-foreground">Merged by</dt>
          <dd>{result.mergedBy}</dd>
          <dt className="text-muted-foreground">When</dt>
          <dd>{format(new Date(result.mergedAt), "PPp")}</dd>
          <dt className="text-muted-foreground">Reason</dt>
          <dd>{result.note}</dd>
          <dt className="text-muted-foreground">Contact record</dt>
          <dd>{result.contactDeleted ? "Removed" : "Kept (still in use)"}</dd>
          <dt className="text-muted-foreground">S1 mappings updated</dt>
          <dd>{result.idMapRows}</dd>
        </dl>
      </Section>
      <Section title="Completed decisions" testId="decisions">
        {result.decisions.map((d, i) => (
          <p key={i}>
            <PersonalText kind="identifier">{d}</PersonalText>
          </p>
        ))}
        {result.corrections.map((c) => (
          <p key={c.source}>
            Adjustment {c.entryId}: {c.amount} {c.currency} · {c.statement} · source {c.source}
          </p>
        ))}
      </Section>
      <BalancesTable
        title={`Charges check: ${result.ledger.unchanged ? "no ledger changes" : "approved adjustments"} (${result.ledger.ledgerRowsBefore} entries before, ${result.ledger.ledgerRowsAfter} after)`}
        balances={result.ledger.balancesAfter}
        compareTo={result.ledger.balancesBefore}
        testId="section-ledger"
      />
      <MovesTable moves={result.moves} keptName={result.keptName} testId="section-result-moves" />
      <DropsList drops={result.drops} testId="section-result-drops" />
      <MessageList
        title="Unchanged history"
        items={result.notices.filter((n) => ["history-stays", "shared-contact"].includes(n.code))}
        testId="history"
      />
      <MessageList
        title="Other changes"
        items={result.notices.filter((n) => !["history-stays", "shared-contact"].includes(n.code))}
        testId="changes"
      />
      <MessageList title="Informational warnings" items={result.warnings} tone="warning" testId="warnings" />
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="sm">
            Technical log
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="text-xs bg-muted p-3 rounded-md overflow-auto">{result.log.join("\n")}</pre>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
