import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { HelpCircle } from "lucide-react";
import {
  deriveHelpAudienceFromPermissions,
  type ResolvedPageHelp,
} from "@shared/help";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function SanitizedHelpHtml({ html, testId }: { html: string; testId: string }) {
  // Already sanitized server-side: `server/modules/helps.ts` runs
  // sanitizeHtml(details, "rich-document") on write, and the built-in entries
  // in `server/help/system/index.ts` go through the same policy on read.
  return (
    <div
      className="prose prose-sm dark:prose-invert max-w-none [&_a]:text-blue-600 dark:[&_a]:text-blue-400 [&_table]:border-collapse [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_td]:border [&_td]:px-2 [&_td]:py-1"
      dangerouslySetInnerHTML={{ __html: html }}
      data-testid={testId}
    />
  );
}

/**
 * Global per-page help display. Watches the current wouter route and effective
 * user context and renders at most one help summary banner and one Help dialog.
 * Compatible local organization procedures appear in a clearly labelled section
 * of that same dialog, never as a second banner.
 */
export function HelpDisplay() {
  const [location] = useLocation();
  const auth = useOptionalAuth();
  const [dialogOpen, setDialogOpen] = useState(false);

  const actorId = auth?.user?.id ?? null;
  const isMasquerading = auth?.masquerade?.isMasquerading ?? false;
  const audienceKey = auth ? deriveHelpAudienceFromPermissions(auth.permissions) : "general";
  const enabled = auth ? auth.authReady && auth.isAuthenticated : true;

  const { data: resolved } = useQuery<ResolvedPageHelp>({
    queryKey: [
      "/api/helps/lookup",
      { path: location, actorId, isMasquerading, audience: audienceKey },
    ],
    enabled,
    queryFn: async () => {
      const res = await fetch(`/api/helps/lookup?path=${encodeURIComponent(location)}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Failed to load help: ${res.status}`);
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const guide = resolved?.guide ?? null;
  const localSupplements = resolved?.localSupplements ?? [];
  const hasDialogContent = Boolean(guide?.details) || localSupplements.length > 0;

  // Reset dialog state on navigation, actor/masquerade changes, or resolved guide changes.
  useEffect(() => {
    setDialogOpen(false);
  }, [location, actorId, isMasquerading, audienceKey, guide?.id]);

  if (!guide) return null;

  return (
    <>
      <div
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4"
        data-testid="container-help-display"
      >
        <div
          className="flex items-start gap-2 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 px-3 py-2 text-sm text-blue-900 dark:text-blue-100"
          data-testid={`help-summary-${guide.id}`}
        >
          <HelpCircle className="h-4 w-4 mt-0.5 shrink-0 text-blue-600 dark:text-blue-400" />
          <span className="flex-1">
            {guide.summary}
            {hasDialogContent && (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 ml-2 text-blue-700 dark:text-blue-300 align-baseline"
                onClick={() => setDialogOpen(true)}
                data-testid={`button-help-more-${guide.id}`}
              >
                more
              </Button>
            )}
          </span>
        </div>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HelpCircle className="h-5 w-5" />
              Help
            </DialogTitle>
            <DialogDescription>{guide.summary}</DialogDescription>
          </DialogHeader>
          {guide.details && (
            <SanitizedHelpHtml html={guide.details} testId="text-help-details" />
          )}
          {localSupplements.length > 0 && (
            <div
              className="mt-4 pt-4 border-t border-border space-y-4"
              data-testid="section-local-help-supplements"
            >
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                Organization Procedures
              </h3>
              {localSupplements.map((local) => (
                <div
                  key={local.id}
                  className="space-y-2 rounded-md border border-border bg-muted/30 p-3"
                  data-testid={`local-help-supplement-${local.id}`}
                >
                  <p className="text-sm font-medium text-foreground">{local.summary}</p>
                  {local.details && (
                    <SanitizedHelpHtml
                      html={local.details}
                      testId={`text-local-help-details-${local.id}`}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
