import { formatEmployerLabel, sortEmployerOptions } from "@/lib/employer-options";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePageTitle } from "@/contexts/PageTitleContext";
import { Loader2, Save, Settings } from "lucide-react";
import { Variable } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getApiErrorMessage } from "@/lib/queryClient";
import { Role } from "@/lib/entity-types";
import { DEFAULT_EDLS_SETTINGS, parseEdlsSettings, type EdlsSettings } from "../../../../../shared/settings";

const VARIABLE_NAME = "edls_settings";

interface Employer {
  id: string;
  name: string;
}

interface WorkerIdTypeOption {
  id: string;
  name: string;
}

interface NoteTypeOption {
  id: string;
  name: string;
  data: { contextIds?: string[] } | null;
}

const DEFAULT_SETTINGS = DEFAULT_EDLS_SETTINGS;

export default function EdlsSettingsPage() {
  usePageTitle("EDLS Settings");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [settings, setSettings] = useState<EdlsSettings>(DEFAULT_SETTINGS);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const { data: roles = [], isLoading: rolesLoading } = useQuery<Role[]>({
    queryKey: ["/api/admin/roles"],
  });

  const { data: employers = [], isLoading: employersLoading } = useQuery<Employer[]>({
    queryKey: ["/api/employers"],
  });

  const { data: workerIdTypes = [], isLoading: workerIdTypesLoading } = useQuery<WorkerIdTypeOption[]>({
    queryKey: ["/api/options/worker-id-type"],
  });

  const noteTypesQuery = useQuery<NoteTypeOption[]>({ queryKey: ["/api/options/note-type"] });
  const notesContextsQuery = useQuery<{ contexts: { id: string; enabled: boolean }[] }>({
    queryKey: ["/api/entity-notes/contexts"],
    staleTime: 0,
  });
  const noteTypes = (noteTypesQuery.data ?? []).filter(type => type.data?.contextIds?.includes("edls_sheet"));
  const notesEnabled = notesContextsQuery.data?.contexts.some(context => context.id === "edls_sheet" && context.enabled);
  const selectedNoteTypeUnavailable = !!settings.unlock_reason_note_type
    && !noteTypes.some(type => type.id === settings.unlock_reason_note_type);

  const { data: settingsVariable, isLoading: variableLoading, isError: variableError } = useQuery<Variable | null>({
    queryKey: ["/api/variables/by-name", VARIABLE_NAME],
    queryFn: async () => {
      const response = await fetch(`/api/variables/by-name/${VARIABLE_NAME}`);
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new Error("Failed to fetch EDLS settings variable");
      }
      return response.json();
    },
  });

  useEffect(() => {
    try {
      setSettings(parseEdlsSettings(settingsVariable?.value));
      setSettingsError(null);
    } catch (error) {
      setSettingsError(error instanceof Error ? error.message : "Invalid EDLS settings.");
    }
  }, [settingsVariable]);

  const saveMutation = useMutation({
    mutationFn: async (newSettings: EdlsSettings) => {
      const previous = typeof settingsVariable?.value === "string" ? JSON.parse(settingsVariable.value) : settingsVariable?.value;
      const jsonValue = JSON.stringify({ ...previous, ...newSettings });
      if (settingsVariable) {
        return apiRequest("PUT", `/api/variables/${settingsVariable.id}`, {
          value: jsonValue,
        });
      } else {
        return apiRequest("POST", "/api/variables", {
          name: VARIABLE_NAME,
          value: jsonValue,
        });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/variables/by-name", VARIABLE_NAME] });
      queryClient.invalidateQueries({ predicate: ({ queryKey }) =>
        queryKey[0] === "/api/edls/sheets" && queryKey[2] === "unlock-reason" });
      toast({
        title: "Success",
        description: "EDLS settings have been saved.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: getApiErrorMessage(error, "Failed to save EDLS settings."),
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    saveMutation.mutate(settings);
  };

  const getCurrentSettings = (): EdlsSettings => {
    try {
      return parseEdlsSettings(settingsVariable?.value);
    } catch {
      return DEFAULT_SETTINGS;
    }
  };

  const hasChanges = JSON.stringify(settings) !== JSON.stringify(getCurrentSettings());

  const isLoading = rolesLoading || employersLoading || workerIdTypesLoading || variableLoading || noteTypesQuery.isLoading || notesContextsQuery.isLoading;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const selectedRole = roles.find(r => r.id === settings.supervisor_role);
  const noteConfigurationInvalid = !!settings.unlock_reason_note_type && (!notesEnabled || selectedNoteTypeUnavailable);
  const loadFailed = variableError || noteTypesQuery.isError || notesContextsQuery.isError;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground" data-testid="heading-edls-settings">
          EDLS Settings
        </h1>
        <p className="text-muted-foreground mt-2">
          Configure settings for the Employer Day Labor Scheduler
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Supervisor Role Configuration
          </CardTitle>
          <CardDescription>
            Select the role that will be used for EDLS supervisors
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {(loadFailed || settingsError) && <p role="alert" className="text-sm text-destructive">
            {settingsError || "Unable to load EDLS settings or note configuration. Reload before saving."}
          </p>}
          <div className="space-y-2">
            <Label htmlFor="supervisor-role">Supervisor Role</Label>
            <Select
              value={settings.supervisor_role || ""}
              onValueChange={(value) => setSettings({ ...settings, supervisor_role: value || null })}
            >
              <SelectTrigger id="supervisor-role" data-testid="select-supervisor-role">
                <SelectValue placeholder="Select a role..." />
              </SelectTrigger>
              <SelectContent>
                {roles.map((role) => (
                  <SelectItem key={role.id} value={role.id} data-testid={`option-role-${role.id}`}>
                    {role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedRole?.description && (
              <p className="text-sm text-muted-foreground mt-1">
                {selectedRole.description}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="employer">Employer</Label>
            <Select
              value={settings.employer || ""}
              onValueChange={(value) => setSettings({ ...settings, employer: value || null })}
            >
              <SelectTrigger id="employer" data-testid="select-employer">
                <SelectValue placeholder="Select an employer..." />
              </SelectTrigger>
              <SelectContent>
                {sortEmployerOptions(employers).map((employer) => (
                  <SelectItem key={employer.id} value={employer.id} data-testid={`option-employer-${employer.id}`}>
                    {formatEmployerLabel(employer)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="worker-id-type">Worker ID Type</Label>
            <Select
              value={settings.worker_id_type || ""}
              onValueChange={(value) => setSettings({ ...settings, worker_id_type: value || null })}
            >
              <SelectTrigger id="worker-id-type" data-testid="select-worker-id-type">
                <SelectValue placeholder="Select a worker ID type..." />
              </SelectTrigger>
              <SelectContent>
                {workerIdTypes.map((type) => (
                  <SelectItem key={type.id} value={type.id} data-testid={`option-worker-id-type-${type.id}`}>
                    {type.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="unlock-reason-note-type">Unlock reason note type</Label>
            <Select
              value={settings.unlock_reason_note_type || "__none__"}
              onValueChange={value => setSettings({ ...settings, unlock_reason_note_type: value === "__none__" ? null : value })}
            >
              <SelectTrigger id="unlock-reason-note-type" data-testid="select-unlock-reason-note-type">
                <SelectValue placeholder="No reason required" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">No reason required</SelectItem>
                {selectedNoteTypeUnavailable && <SelectItem value={settings.unlock_reason_note_type!} disabled>
                  Unavailable note type ({settings.unlock_reason_note_type})
                </SelectItem>}
                {noteTypes.map(type => <SelectItem key={type.id} value={type.id}>{type.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="text-sm text-muted-foreground">
              When selected, a reason is required when changing a Scheduled sheet to another status.
              The reason is saved as a note of this type. Enable EDLS Sheets under Config → Entity Notes first.
            </p>
            {noteConfigurationInvalid && <p role="alert" className="text-sm text-destructive">
              {selectedNoteTypeUnavailable
                ? "The saved note type is missing or does not apply to EDLS Sheets. Choose another type or clear the setting."
                : "Notes are not enabled for EDLS Sheets. Enable that notes area, or clear this setting."}
            </p>}
          </div>

          <div className="flex justify-end">
            <Button
              onClick={handleSave}
              disabled={!hasChanges || saveMutation.isPending || loadFailed || !!settingsError || noteConfigurationInvalid}
              data-testid="button-save-edls-settings"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Save Settings
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
