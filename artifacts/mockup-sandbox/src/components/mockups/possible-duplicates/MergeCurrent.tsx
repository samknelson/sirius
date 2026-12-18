import "./_group.css";
import { useState } from "react";
import { ArrowLeftRight, GitMerge, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MERGE_PREVIEW_MOCK, type PairWorker } from "./_data";

function CurrentWorkerCard({
  worker,
  role,
  onSwap,
}: {
  worker: PairWorker;
  role: string;
  onSwap?: () => void;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="text-xs uppercase text-muted-foreground">{role}</div>
        <CardTitle className="text-lg">{worker.name}</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
          <dt className="text-muted-foreground">Sirius ID</dt><dd>{worker.siriusId ?? "None"}</dd>
          <dt className="text-muted-foreground">Birth date</dt><dd>{worker.birthDate ?? "Not recorded"}</dd>
          <dt className="text-muted-foreground">Email</dt><dd>{worker.email ?? "None"}</dd>
          <dt className="text-muted-foreground">SSN</dt><dd>On file (same on both)</dd>
          <dt className="text-muted-foreground">Hours history</dt>
          <dd>{worker.hoursRows} records, {worker.firstHoursMonth} to {worker.lastHoursMonth}, {worker.employerCount} employers</dd>
          <dt className="text-muted-foreground">Benefit history</dt>
          <dd>{worker.benefitRows} records{worker.lastBenefitMonth ? `, latest ${worker.lastBenefitMonth}` : ""}</dd>
          <dt className="text-muted-foreground">Elections</dt><dd>{worker.electionCount}</dd>
          <dt className="text-muted-foreground">Logins</dt><dd>{worker.loginCount}</dd>
        </dl>
        {onSwap && (
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={onSwap}>
              <ArrowLeftRight className="h-4 w-4 mr-1" /> Keep this one instead
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function MergeCurrent() {
  const [swapped, setSwapped] = useState(false);
  const keep = swapped ? MERGE_PREVIEW_MOCK.remove : MERGE_PREVIEW_MOCK.keep;
  const remove = swapped ? MERGE_PREVIEW_MOCK.keep : MERGE_PREVIEW_MOCK.remove;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card px-6 py-4 flex items-center gap-3">
        <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
          <GitMerge className="h-4 w-4 text-primary-foreground" />
        </div>
        <h1 className="text-xl font-semibold">Merge duplicate workers</h1>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <ol className="flex flex-wrap gap-2 text-sm">
          <li className="px-3 py-1 rounded-full border bg-primary text-primary-foreground">1. Pick workers</li>
          <li className="px-3 py-1 rounded-full border text-muted-foreground">2. Preview</li>
          <li className="px-3 py-1 rounded-full border text-muted-foreground">3. Confirm</li>
          <li className="px-3 py-1 rounded-full border text-muted-foreground">4. Results</li>
        </ol>

        <div className="grid md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <Label>First worker</Label>
            <div className="flex gap-2">
              <Input placeholder="Name, Sirius ID or full SSN" />
              <Button variant="outline"><Search className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Second worker</Label>
            <div className="flex gap-2">
              <Input placeholder="Name, Sirius ID or full SSN" />
              <Button variant="outline"><Search className="h-4 w-4" /></Button>
            </div>
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <CurrentWorkerCard worker={keep} role="Keep this record" />
          <CurrentWorkerCard
            worker={remove}
            role="Duplicate — will be removed"
            onSwap={() => setSwapped((s) => !s)}
          />
        </div>

        <div className="flex justify-end">
          <Button>Preview merge</Button>
        </div>
      </main>
    </div>
  );
}
