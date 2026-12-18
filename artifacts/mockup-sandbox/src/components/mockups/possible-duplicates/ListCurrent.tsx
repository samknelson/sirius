import "./_group.css";
import { useState } from "react";
import { GitMerge, Trash2, Users, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LEVEL_LABELS, PAIRS_DATA, S1_LEFTOVERS, type DupLevel, type PairWorker } from "./_data";

const LEVEL_BADGE: Record<DupLevel, "destructive" | "default" | "secondary"> = {
  same_worker: "destructive",
  strong: "default",
  medium: "secondary",
};

function WorkerCell({ w }: { w: PairWorker }) {
  const hours = w.hoursRows
    ? `${w.hoursRows} ${w.hoursRows === 1 ? "record" : "records"} (${w.firstHoursMonth === w.lastHoursMonth ? w.firstHoursMonth : `${w.firstHoursMonth} to ${w.lastHoursMonth}`})`
    : "0 records";
  const benefits = w.benefitRows
    ? `${w.benefitRows} ${w.benefitRows === 1 ? "record" : "records"} (latest ${w.lastBenefitMonth})`
    : "0 records";
  return (
    <div className="space-y-0.5 text-sm">
      <a href="#worker" onClick={(e) => e.preventDefault()} className="font-medium text-primary hover:underline">
        {w.name}
      </a>
      <div className="text-xs text-muted-foreground">
        Sirius ID {w.siriusId ?? "none"} · SSN {w.ssnLast4 ? `ends ${w.ssnLast4}` : "none"} · DOB {w.birthDate ?? "—"}
      </div>
      <div className="text-xs text-muted-foreground">
        Hours: {hours} · Benefits: {benefits}
      </div>
    </div>
  );
}

export function ListCurrent() {
  const [level, setLevel] = useState<DupLevel | null>(null);
  const rows = level ? PAIRS_DATA.filter((p) => p.level === level) : PAIRS_DATA;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card px-6 py-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-md bg-primary flex items-center justify-center">
            <Users className="h-4 w-4 text-primary-foreground" />
          </div>
          <h1 className="text-xl font-semibold">Possible Duplicate Workers</h1>
        </div>
        <Button size="sm">
          <GitMerge className="mr-1 h-4 w-4" /> Merge duplicate workers
        </Button>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Possible duplicate pairs</CardTitle>
            <CardDescription>
              Found by the nightly scan. Last completed scan: Dec 17, 2026 3:15 AM.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant={level === null ? "default" : "outline"} onClick={() => setLevel(null)}>
                All open ({PAIRS_DATA.length})
              </Button>
              {(["same_worker", "strong", "medium"] as const).map((l) => (
                <Button key={l} size="sm" variant={level === l ? "default" : "outline"} onClick={() => setLevel(l)}>
                  {LEVEL_LABELS[l]} ({PAIRS_DATA.filter((p) => p.level === l).length})
                </Button>
              ))}
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Level</TableHead>
                  <TableHead>Worker 1</TableHead>
                  <TableHead>Worker 2</TableHead>
                  <TableHead>Why they match</TableHead>
                  <TableHead className="w-32">First seen</TableHead>
                  <TableHead className="w-48 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="align-top">
                      <Badge variant={LEVEL_BADGE[row.level]}>{LEVEL_LABELS[row.level]}</Badge>
                      {row.noLongerMatches && (
                        <div className="mt-1 text-xs text-muted-foreground">Not found by the last scan</div>
                      )}
                    </TableCell>
                    <TableCell className="align-top"><WorkerCell w={row.workerA} /></TableCell>
                    <TableCell className="align-top"><WorkerCell w={row.workerB} /></TableCell>
                    <TableCell className="align-top">
                      <ul className="list-disc space-y-0.5 pl-4 text-sm">
                        {row.reasons.map((r, i) => <li key={i}>{r}</li>)}
                      </ul>
                    </TableCell>
                    <TableCell className="align-top text-sm">{row.firstSeen}</TableCell>
                    <TableCell className="align-top">
                      <div className="flex justify-end gap-2">
                        <Button size="sm">
                          <GitMerge className="mr-1 h-4 w-4" /> Merge
                        </Button>
                        <Button size="sm" variant="outline">
                          <XCircle className="mr-1 h-4 w-4" /> Not a duplicate
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Empty leftover from S1</CardTitle>
            <CardDescription>
              Workers whose S1 record was deleted and that have no hours, benefit elections or ledger accounts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Worker</TableHead>
                  <TableHead>Sirius ID</TableHead>
                  <TableHead>DOB</TableHead>
                  <TableHead>S1 record</TableHead>
                  <TableHead>Deletion recorded</TableHead>
                  <TableHead className="w-28 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {S1_LEFTOVERS.map((w) => (
                  <TableRow key={w.workerId}>
                    <TableCell className="font-medium text-primary">{w.name}</TableCell>
                    <TableCell>{w.siriusId}</TableCell>
                    <TableCell>{w.birthDate}</TableCell>
                    <TableCell>{w.s1Ids.join(", ")}</TableCell>
                    <TableCell>{w.s1DeletedAt ?? "Missing from S1 staging"}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="destructive">
                        <Trash2 className="mr-1 h-4 w-4" /> Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
