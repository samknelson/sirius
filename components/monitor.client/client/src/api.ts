export interface Site {
  id: string;
  name: string;
  siriusId: string | null;
  enabled: boolean;
}

export interface SiteConnection {
  id: string;
  configId: string;
  name: string;
  enabled: boolean;
  connectionEnabled: boolean;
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
  data?: unknown;
}

export interface Incident {
  id: string;
  configId: string | null;
  connection: string | null;
  startPollId: string | null;
  endPollId: string | null;
  startDate: string;
  endDate: string | null;
  status: Poll["status"];
  message: string | null;
  active: boolean;
}

export const SITES = "/api/monitor/sites";
