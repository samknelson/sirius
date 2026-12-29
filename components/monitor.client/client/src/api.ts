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

export const SITES = "/api/monitor/sites";
