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

export const SITES = "/api/monitor/sites";
