export interface Site {
  id: string;
  name: string;
  siriusId: string | null;
  enabled: boolean;
}

/** A row of the site list, which also carries the site's open incidents. */
export interface SiteListItem extends Site {
  /** Newest start first; `startedAt` is an ISO instant. */
  openIncidents: { status: Poll["status"]; startedAt: string; startPoll: PollRef | null }[];
}

export interface SiteConnection {
  id: string;
  configId: string;
  name: string;
  enabled: boolean;
  connectionEnabled: boolean;
  /** Null: polled on every scheduled run. */
  minutesBetweenPolls: number | null;
}

export interface Poll {
  id: string;
  configId: string;
  connection?: string;
  timestamp: string;
  duration: number | null;
  status: "pending" | "ok" | "notice" | "warning" | "error";
  message: string | null;
  metric: string | null;
  /** Only when one poll is read, and only for admins. */
  data?: unknown;
}

/** Identifies a poll an incident refers to; the details are read when opened. */
export type PollRef = Pick<Poll, "id" | "status">;

export const INCIDENT_STATUSES = ["warning", "error"] as const;

export interface Incident {
  id: string;
  configId: string | null;
  connection: string | null;
  startPollId: string | null;
  endPollId: string | null;
  startPoll: PollRef | null;
  endPoll: PollRef | null;
  startDate: string;
  endDate: string | null;
  status: (typeof INCIDENT_STATUSES)[number];
  message: string | null;
  active: boolean;
}

export const MEDIA = { sms: "SMS", email: "Email", inapp: "In-app" } as const;
export type Medium = keyof typeof MEDIA;
export const THRESHOLDS = INCIDENT_STATUSES;
export const FREQUENCIES = ["daily", "weekly", "monthly", "never"] as const;

export interface Subscription {
  id: string;
  contactId: string;
  contactName: string;
  contactEmail: string | null;
  media: Medium[];
  threshold: (typeof THRESHOLDS)[number];
  heartbeatFrequency: (typeof FREQUENCIES)[number];
  enabled: boolean;
}

export interface ContactChoice {
  id: string;
  name: string;
  email: string | null;
}

export const SITES = "/api/monitor/sites";
