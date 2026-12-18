import "./_group.css";
import { useState } from "react";
import { ArrowRightLeft, CheckCircle2, GitMerge, UserCheck, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { CASE_DETAIL } from "./_data";

export function CaseCurrent() {
  const [ssnRow, setSsnRow] = useState(CASE_DETAIL.reportedSsns[0].id);
  const [ssnChoice, setSsnChoice] = useState<"keep_actual" | "use_reported">("keep_actual");
  const [ssnNote, setSsnNote] = useState("");
  const d = CASE_DETAIL;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card px-6 py-4 flex items-center gap-3">
        <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
          <UserCheck className="h-4 w-4 text-primary-foreground" />
        </div>
        <h1 className="text-xl font-semibold">Worker Identity Review</h1>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <a href="#list" onClick={(e) => e.preventDefault()} className="text-sm text-primary hover:underline">
          ← Back to the list
        </a>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>{d.scenarioLabel}</CardTitle>
              <Badge variant="destructive">Employer is waiting</Badge>
              <Badge variant="secondary">Open</Badge>
            </div>
            <CardDescription>
              {d.reason} {d.employerName} · {d.uploadMonthLabel} upload · row {(d.rowIndex ?? 0) + 1} · open {d.daysOpen} days ·{" "}
              <a href="#upload" onClick={(e) => e.preventDefault()} className="text-primary hover:underline">
                open the upload
              </a>
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-1">
              <div className="text-xs font-medium uppercase text-muted-foreground">Uploaded</div>
              <div className="space-y-0.5 text-sm">
                <div className="font-medium">{d.uploaded.name}</div>
                <div className="text-xs text-muted-foreground">
                  SSN ending {d.uploaded.ssnLast4} · DOB {d.uploaded.dateOfBirth}
                </div>
              </div>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-medium uppercase text-muted-foreground">Went to</div>
              <div className="space-y-0.5 text-sm">
                <a href="#worker" onClick={(e) => e.preventDefault()} className="font-medium text-primary hover:underline">
                  {d.worker?.name}
                </a>
                <div className="text-xs text-muted-foreground">
                  Sirius ID {d.worker?.siriusId} · SSN ending {d.worker?.ssnLast4} · DOB {d.worker?.birthDate}
                </div>
              </div>
            </div>
            {d.employerAcknowledgment && (
              <div className="space-y-1 sm:col-span-2">
                <div className="text-xs font-medium uppercase text-muted-foreground">Employer acknowledgment</div>
                <p className="text-sm">
                  Confirmed by {d.employerAcknowledgment.userName} ({d.employerAcknowledgment.userEmail}) · {d.employerAcknowledgment.acknowledgedAt}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Decide</CardTitle>
            <CardDescription>
              Confirm keeps what the upload did. Not the same person moves this row's hours to a new worker and records the two as different people.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button>
              <CheckCircle2 className="mr-1 h-4 w-4" /> Confirm
            </Button>
            <Button variant="outline">
              <XCircle className="mr-1 h-4 w-4" /> Not the same person
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Confirm correct SSN</CardTitle>
            <CardDescription>
              Pick which SSN is right. The other is kept on the worker as an incorrectly reported SSN.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <Label>Reported SSN</Label>
              <RadioGroup value={ssnRow} onValueChange={setSsnRow}>
                {d.reportedSsns.map((r) => (
                  <div key={r.id} className="flex items-center gap-2">
                    <RadioGroupItem value={r.id} id={`cur-ssn-${r.id}`} />
                    <Label htmlFor={`cur-ssn-${r.id}`} className="font-normal">
                      Ending {r.last4}{r.matchesUpload ? " (this upload)" : ""}
                    </Label>
                  </div>
                ))}
              </RadioGroup>
            </div>
            <div className="space-y-1">
              <Label>Which is correct?</Label>
              <RadioGroup value={ssnChoice} onValueChange={(v) => setSsnChoice(v as typeof ssnChoice)}>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="keep_actual" id="cur-keep" />
                  <Label htmlFor="cur-keep" className="font-normal">
                    The SSN on file is right (ending {d.worker?.ssnLast4})
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <RadioGroupItem value="use_reported" id="cur-use" />
                  <Label htmlFor="cur-use" className="font-normal">
                    The reported SSN
                  </Label>
                </div>
              </RadioGroup>
            </div>
            {ssnChoice === "use_reported" && (
              <div className="space-y-1">
                <Label htmlFor="cur-doc">SSN document (optional)</Label>
                <Input id="cur-doc" type="file" className="max-w-sm" />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="cur-note">Note (optional)</Label>
              <Textarea id="cur-note" value={ssnNote} onChange={(e) => setSsnNote(e.target.value)} />
            </div>
            <Button>Confirm correct SSN</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Other matching workers</CardTitle>
            <CardDescription>Workers that match the uploaded row now, strongest first.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {d.candidates.map((c) => (
              <div key={c.id} className="flex flex-wrap items-start justify-between gap-3 rounded-md border p-3">
                <div className="space-y-1">
                  <div className="font-medium text-sm text-primary">{c.name}</div>
                  <div className="text-xs text-muted-foreground">
                    Sirius ID {c.siriusId} · SSN ending {c.ssnLast4} · DOB {c.birthDate}
                  </div>
                  <ul className="list-disc pl-4 text-xs text-muted-foreground">
                    {c.reasons.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline">
                    <ArrowRightLeft className="mr-1 h-4 w-4" /> Move these hours to this worker
                  </Button>
                  <Button size="sm" variant="outline">
                    <GitMerge className="mr-1 h-4 w-4" /> Merge workers
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
