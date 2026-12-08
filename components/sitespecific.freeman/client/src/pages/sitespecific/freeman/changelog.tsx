import { usePageTitle } from "@/contexts/PageTitleContext";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface ChangelogEntry {
  date: string;
  version: string;
  changes: string[];
}

// Newest-first list of Freeman deployment releases. Append new releases at
// the TOP of this array.
const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    date: "12/8/2026",
    version: "1.0.3",
    changes: [
      "Updated the EDLS sheets list to sort newest dates first, display worker totals at the bottom, and export matching sheets to CSV.",
    ],
  },
  {
    date: "12/1/2026",
    version: "1.0.2",
    changes: [
      "Require a reason / note before unlocking a sheet.",
      "Keep sheet search filters when returning or refreshing, add a Search button, and hide Edit for Scheduled sheets.",
      "Refactor to exclude unreferenced code from Docker build",
      "Fixed bug on the assign workers page: clicking three-dots also assigned worker.",
    ],
  },
  {
    date: "11/23/2026",
    version: "1.0.1",
    changes: [
      "Allow users to view comm delivery records",
      "Add summary views of notification status, acceptance status",
      "Fixed sheet copying to retain Job Group, Facility, Show Status, Notes, and crew data.",
    ],
  },
  {
    date: "11/19/2026",
    version: "1.0.0",
    changes: [
      "Fixed bug in sheet feed (ignoring status)",
      "Fixed bug in sheet create (empty task list)",
      "Minor UX enhancements (remove worker ID display, fix horizontal scroll on sheet list)",
    ],
  },
  {
    date: "7/17/2026",
    version: "1.0.0-a2",
    changes: ["Fixed display bug in rating labels on modal popup"],
  },
  {
    date: "7/16/2026",
    version: "1.0.0-a1",
    changes: [
      "Initial docker bundle and deployment",
      "Built changelog page",
    ],
  },
];

export default function FreemanChangelogPage() {
  usePageTitle("Freeman Deployment Changelog");

  return (
    <div
      className="container mx-auto py-6 px-4 space-y-4 max-w-3xl"
      data-testid="page-freeman-changelog"
    >
      <Card>
        <CardHeader>
          <CardTitle data-testid="text-page-title">
            Freeman Deployment Changelog
          </CardTitle>
          <CardDescription>
            A record of what changed in each Freeman deployment release,
            newest first.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {CHANGELOG_ENTRIES.map((entry) => (
            <div
              key={entry.version}
              className="border rounded-md p-4 space-y-2"
              data-testid={`entry-changelog-${entry.version}`}
            >
              <div className="flex items-center gap-3 flex-wrap">
                <Badge
                  variant="secondary"
                  data-testid={`text-version-${entry.version}`}
                >
                  v{entry.version}
                </Badge>
                <span
                  className="text-sm text-muted-foreground"
                  data-testid={`text-date-${entry.version}`}
                >
                  {entry.date}
                </span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-sm">
                {entry.changes.map((change, i) => (
                  <li
                    key={i}
                    data-testid={`text-change-${entry.version}-${i}`}
                  >
                    {change}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
