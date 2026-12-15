import { useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PersonalText } from "@/privacy/PersonalDisplay";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { DependentGenderFields } from "./DependentGenderFields";
import { useAuth } from "@/contexts/AuthContext";
import { isWorkerElectionRelationshipAvailable } from "@shared/utils/enrollment-relationship-choices";
import {
  ADULT_RELATIONSHIP_GUIDANCE,
  classifyEnrollmentRelationship,
  evaluateEnrollmentDependentAge,
} from "@shared/utils/enrollment-dependent-age";
import {
  Users,
  Search,
  Trash2,
  FileUp,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import type { WizardStepComponentProps } from "@/components/wizards/framework/types";

interface DependentEntry {
  relationId: string;
  workerId: string;
  name: string;
  ssnLast4: string;
  birthDate: string;
  relationTypeId: string;
  matchedExisting: boolean;
  genderCalc?: string | null;
  documentFileId: string;
  documentFileName: string | null;
}

interface LookupResult {
  status: "matched" | "dob_mismatch" | "no_match" | "requires_staff";
  workerId?: string;
  name?: string;
  gender?: string | null;
  genderNota?: string | null;
  genderCalc?: string | null;
  message: string;
}

interface RelationTypeOption {
  id: string;
  name: string;
  data?: unknown;
}

interface GenderOption {
  id: string;
  nota: boolean;
}

interface DualCoverageConflict {
  field: string;
  workerId: string;
  relationshipId: string | null;
  message: string;
}

/**
 * Step 3 (optional, repeatable): add dependents. Flow per dependent:
 * SSN + DoB lookup → (if new) name entry → relationship type →
 * supporting document upload → Add. Records are created immediately.
 */
export function DependentsStep({
  wizardId,
  step,
  data,
  activityLocked = false,
  onActivityChange,
}: WizardStepComponentProps & {
  activityLocked?: boolean;
  onActivityChange?: (busy: boolean) => void;
}) {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const isStaff = hasPermission("staff");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingActivity = useRef(0);
  const beginActivity = () => {
    pendingActivity.current += 1;
    onActivityChange?.(true);
  };
  const endActivity = () => {
    pendingActivity.current = Math.max(0, pendingActivity.current - 1);
    onActivityChange?.(pendingActivity.current > 0);
  };

  const dependents: DependentEntry[] = Array.isArray(data?.dependents)
    ? (data.dependents as DependentEntry[])
    : [];
  const lookup = (data?.dependentLookup as LookupResult | null) ?? null;
  const pendingDocument =
    (data?.pendingDocument as { fileId: string; fileName: string } | null) ??
    null;

  const [ssn, setSsn] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [given, setGiven] = useState("");
  const [family, setFamily] = useState("");
  const [relationTypeId, setRelationTypeId] = useState("");
  const [gender, setGender] = useState("");
  const [genderNota, setGenderNota] = useState("");
  const [checkedIdentity, setCheckedIdentity] = useState<{ ssn: string; birthDate: string } | null>(null);

  const { data: genderOptions = [] } = useQuery<GenderOption[]>({
    queryKey: ["/api/options/gender"],
  });
  const genderNotaRequired = genderOptions.some(
    (option) => option.id === gender && option.nota,
  );

  const { data: configuredRelationTypes } = useQuery<RelationTypeOption[]>({
    queryKey: ["/api/options/worker-relation-type"],
  });
  const relationTypes = configuredRelationTypes?.filter(
    option => isStaff || isWorkerElectionRelationshipAvailable(option),
  );

  // Live dual-coverage preview: the server re-runs the same check the final
  // post enforces, so a conflicting dependent is flagged here — before the
  // user fills in the rest of the wizard.
  const stepDataKey = `/api/wizards/${wizardId}/dispatch/${step.id}/data`;
  const { data: stepData } = useQuery<{
    applicationToday?: string;
    dualCoverageConflicts?: DualCoverageConflict[];
  }>({
    queryKey: [stepDataKey],
    // Refresh across application midnight, independent of the viewer's zone.
    refetchInterval: 30_000,
  });
  const selectedRelationship = relationTypes?.find(option => option.id === relationTypeId);
  const age = stepData?.applicationToday
    ? evaluateEnrollmentDependentAge(birthDate, selectedRelationship?.name, stepData.applicationToday)
    : null;
  const identityChecked = checkedIdentity?.ssn === ssn && checkedIdentity?.birthDate === birthDate;
  const relationshipError = relationTypeId && relationTypes && !selectedRelationship
    ? "Choose an available relationship type. If the correct type is missing, ask staff for help." : null;
  const conflicts: DualCoverageConflict[] =
    stepData?.dualCoverageConflicts ??
    ((data?.dualCoverageConflicts as DualCoverageConflict[] | undefined) ?? []);

  const submitUrl = `/api/wizards/${wizardId}/dispatch/${step.id}/submit`;
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: [`/api/wizards/${wizardId}`] });
    queryClient.invalidateQueries({ queryKey: [stepDataKey] });
  };
  const onError = (error: Error) =>
    toast({ title: "Error", description: error.message, variant: "destructive" });

  const lookupMutation = useMutation({
    mutationFn: async (identity: { ssn: string; birthDate: string }) =>
      apiRequest("POST", submitUrl, {
        input: { action: "lookup", ...identity },
      }),
    onMutate: () => {
      beginActivity();
      setCheckedIdentity(null);
      setGender("");
      setGenderNota("");
    },
    onSuccess: (_response, identity) => {
      setCheckedIdentity(identity);
      invalidate();
    },
    onError,
    onSettled: endActivity,
  });

  const uploadMutation = useMutation({
    onMutate: beginActivity,
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(
        `/api/wizards/${wizardId}/dispatch/${step.id}/upload`,
        { method: "POST", body: formData, credentials: "include" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Upload failed");
      }
      return res.json();
    },
    onSuccess: invalidate,
    onError,
    onSettled: endActivity,
  });

  const addMutation = useMutation({
    onMutate: beginActivity,
    mutationFn: async () =>
      apiRequest("POST", submitUrl, {
        input: {
          action: "add",
          ssn,
          birthDate,
          given,
          family,
          relationTypeId,
          ...(gender ? { gender, genderNota } : {}),
          documentFileId: pendingDocument?.fileId,
        },
      }),
    onSuccess: () => {
      invalidate();
      setSsn("");
      setBirthDate("");
      setGiven("");
      setFamily("");
      setRelationTypeId("");
      setGender("");
      setGenderNota("");
      setCheckedIdentity(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast({ title: "Dependent added" });
    },
    onError,
    onSettled: endActivity,
  });

  const removeMutation = useMutation({
    onMutate: beginActivity,
    mutationFn: async (relationId: string) =>
      apiRequest("POST", submitUrl, {
        input: { action: "remove", relationId },
      }),
    onSuccess: invalidate,
    onError,
    onSettled: endActivity,
  });

  const needsName = lookup?.status === "no_match";
  const canAdd =
    !!lookup &&
    (lookup.status === "matched" || lookup.status === "no_match") &&
    identityChecked &&
    !lookupMutation.isPending &&
    !!age && !age.error && !relationshipError &&
    !!selectedRelationship &&
    !!relationTypeId &&
    !!pendingDocument &&
    (!genderNotaRequired || !!genderNota.trim()) &&
    (!needsName || (given.trim() && family.trim()));

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-primary/10 rounded-lg flex items-center justify-center">
            <Users className="text-primary" size={20} />
          </div>
          <div>
            <CardTitle>Dependents</CardTitle>
            <CardDescription>
              Optionally add dependents (spouse, children). Each dependent is
              matched by SSN and date of birth and requires a supporting
              document. Gender is optional; choosing “Specify Gender” requires
              a description.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {conflicts.length > 0 && (
          <Alert variant="destructive" data-testid="alert-dual-coverage">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              <p className="font-medium">
                Coverage conflict — this enrollment cannot be posted until it
                is resolved:
              </p>
              <ul className="mt-1 list-disc pl-4 space-y-1">
                {conflicts.map((c, i) => (
                  <li key={i} data-testid={`text-dual-coverage-conflict-${i}`}>
                    {c.message}
                  </li>
                ))}
              </ul>
              <p className="mt-1">
                Remove the affected dependent to continue, or resolve the
                other election first.
              </p>
            </AlertDescription>
          </Alert>
        )}
        {dependents.length > 0 && (
          <div className="space-y-2">
            {dependents.map((dep) => (
              <div
                key={dep.relationId}
                className="flex items-center gap-3 rounded-lg border p-3"
                data-testid={`row-dependent-${dep.relationId}`}
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2 font-medium">
                    {dep.name}
                    {dep.matchedExisting && (
                      <Badge variant="secondary">Existing worker</Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    SSN <PersonalText kind="ssn">{`***-**-${dep.ssnLast4}`}</PersonalText> · DoB {dep.birthDate} · Gender{" "}
                    {dep.genderCalc || "Not specified"}
                    {dep.documentFileName ? ` · ${dep.documentFileName}` : ""}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeMutation.mutate(dep.relationId)}
                   disabled={activityLocked || removeMutation.isPending}
                  data-testid={`button-remove-dependent-${dep.relationId}`}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-lg border p-4 space-y-4">
          <h4 className="font-medium">Add a dependent</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="dep-ssn">SSN</Label>
              <Input
                id="dep-ssn"
                value={ssn}
                disabled={activityLocked}
                onChange={(e) => setSsn(e.target.value)}
                placeholder="123-45-6789"
                data-testid="input-dependent-ssn"
              />
            </div>
            <div>
              <Label htmlFor="dep-dob">Date of birth</Label>
              <Input
                id="dep-dob"
                type="date"
                max={stepData?.applicationToday}
                value={birthDate}
                disabled={activityLocked}
                onChange={(e) => setBirthDate(e.target.value)}
                data-testid="input-dependent-dob"
              />
            </div>
          </div>
          <Button
            variant="outline"
            onClick={() => lookupMutation.mutate({ ssn, birthDate })}
            disabled={activityLocked || !ssn || !birthDate || !age || (!!age.error && !age.adultOnly) || lookupMutation.isPending}
            data-testid="button-lookup-dependent"
          >
            <Search size={16} className="mr-2" />
            {lookupMutation.isPending ? "Checking…" : "Check for existing record"}
          </Button>
          {((birthDate && age?.error) || relationshipError) && (
            <Alert variant="destructive" data-testid="alert-dependent-age-error">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>{relationshipError || age?.error}</AlertDescription>
            </Alert>
          )}
          {age?.warning && (
            <Alert className="border-primary" data-testid="alert-dependent-age-warning">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription><strong>Upcoming 26th birthday.</strong> {age.warning}</AlertDescription>
            </Alert>
          )}
          {lookup && !identityChecked && !lookupMutation.isPending && (
            <p data-testid="text-dependent-recheck" className="text-sm text-muted-foreground">
              Check for existing record again to verify this SSN and date of birth before adding.
            </p>
          )}

          {lookup && (
            <Alert
              variant={lookup.status === "dob_mismatch" || lookup.status === "requires_staff" ? "destructive" : "default"}
              data-testid="alert-dependent-lookup"
            >
              {lookup.status === "dob_mismatch" || lookup.status === "requires_staff" ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <AlertDescription>{lookup.message}</AlertDescription>
            </Alert>
          )}

          {lookup && (lookup.status === "matched" || lookup.status === "no_match") && (
            <div className="space-y-4">
              {needsName && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="dep-given">First name</Label>
                    <Input
                      id="dep-given"
                      value={given}
                      disabled={activityLocked}
                      onChange={(e) => setGiven(e.target.value)}
                      data-testid="input-dependent-given"
                    />
                  </div>
                  <div>
                    <Label htmlFor="dep-family">Last name</Label>
                    <Input
                      id="dep-family"
                      value={family}
                      disabled={activityLocked}
                      onChange={(e) => setFamily(e.target.value)}
                      data-testid="input-dependent-family"
                    />
                  </div>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>Relationship</Label>
                    <Select value={relationTypeId} onValueChange={setRelationTypeId} disabled={activityLocked}>
                    <SelectTrigger data-testid="select-relation-type" aria-invalid={!!age?.error || !!relationshipError}>
                      <SelectValue placeholder="Select relationship…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(relationTypes ?? []).map((rt) => (
                        <SelectItem key={rt.id} value={rt.id}
                          disabled={age?.adultOnly && classifyEnrollmentRelationship(rt.name) !== "adult"}>
                          {rt.name}{age?.adultOnly && classifyEnrollmentRelationship(rt.name) !== "adult" ? " — unavailable at age 26+" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {age?.adultOnly && (
                    <p className="text-sm text-muted-foreground" data-testid="text-adult-relationships">
                      At age 26 or older, only adult relationships are available. {ADULT_RELATIONSHIP_GUIDANCE}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="dep-doc">Supporting document</Label>
                  <Input
                    id="dep-doc"
                    type="file"
                    ref={fileInputRef}
                    disabled={activityLocked}
                    accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) uploadMutation.mutate(file);
                    }}
                    data-testid="input-dependent-document"
                  />
                  {uploadMutation.isPending && (
                    <p className="text-xs text-muted-foreground mt-1">Uploading…</p>
                  )}
                  {pendingDocument && (
                    <p
                      className="text-xs text-muted-foreground mt-1 flex items-center gap-1"
                      data-testid="text-pending-document"
                    >
                      <FileUp size={12} /> {pendingDocument.fileName}
                    </p>
                  )}
                </div>
              </div>
              <DependentGenderFields
                idPrefix="add-dependent"
                gender={gender}
                genderNota={genderNota}
                disabled={activityLocked}
                currentDesignation={lookup.genderCalc}
                showUnspecifiedCurrent={lookup.status === "matched"}
                onGenderChange={setGender}
                onGenderNotaChange={setGenderNota}
              />
              <Button
                onClick={() => addMutation.mutate()}
                disabled={activityLocked || !canAdd || addMutation.isPending}
                data-testid="button-add-dependent"
              >
                {addMutation.isPending ? "Adding…" : "Add Dependent"}
              </Button>
              {!pendingDocument && (
                <p className="text-xs text-muted-foreground">
                  A supporting document (e.g. marriage or birth certificate) is
                  required before the dependent can be added.
                </p>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
