import { MONITOR_POLL_STATUSES, type MonitorPollStatus } from "./schema/monitor/schema";

/** The statuses are declared from best to worst. */
export const severity = (status: MonitorPollStatus): number => MONITOR_POLL_STATUSES.indexOf(status);

export const worstStatus = (first: MonitorPollStatus, ...rest: (MonitorPollStatus | undefined)[]): MonitorPollStatus =>
  rest.reduce<MonitorPollStatus>((worst, next) => (next && severity(next) > severity(worst) ? next : worst), first);
