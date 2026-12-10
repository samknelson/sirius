/** Installed owners may add computed counts without changing host ownership. */
export interface ComponentEmployerCounts {}
export interface EmployerCountsResponse extends ComponentEmployerCounts {
  workerCounts: Record<string, number>;
}
