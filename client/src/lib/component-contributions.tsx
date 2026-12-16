import { Suspense, useCallback, type ComponentType, type ReactNode } from "react";
import type { NavItem, NavSection } from "../config/navigation-registry";
import { componentBrowserContributions } from "../generated/component-contributions";
import { useAuth } from "../contexts/AuthContext";
import type { DispatchUiContribution } from "./dispatch-contributions";
import type { DashboardPluginProps } from "../plugins/dashboard/registry";
import type { WcVendorAddProps, PaymentGatewayPayProps } from "../plugins/wc-vendors/registry";
import type { WizardHeaderProps, WizardStepComponentProps } from "../components/wizards/framework/types";
import type { WizardLaunchComponentProps } from "../plugins/wizards/registry";

export interface ComponentSlotContribution {
  slot: string;
  component: string;
  section: ComponentType<any>;
  /**
   * Optional placement weight within the named slot. Lower numbers render first
   * (and wrap outermost in `ComponentWrappers`). Omitted or non-finite values
   * sort after explicitly ordered contributions, preserving discovery order on ties.
   */
  order?: number;
}

/** Named slot contributions used as providers; missing contributions preserve the host children. */
export function ComponentWrappers({ name, props, children, loadingFallback }: {
  name: string; props: Record<string, unknown>; children: ReactNode;
  /** Mutation-flow overrides must not briefly expose the host's alternate form. */
  loadingFallback?: ReactNode;
}) {
  const sections = useComponentSlots(name);
  return sections.reduceRight<ReactNode>((content, slot, i) => {
    const Provider = slot.section;
    return <Suspense key={`${slot.component}:${i}`} fallback={loadingFallback === undefined ? content : loadingFallback}><Provider {...props}>{content}</Provider></Suspense>;
  }, children);
}

export interface WizardRecordViewContext {
  id: string;
  type: string;
  data?: unknown;
}

interface WizardRecordView {
  component: string;
  redirect?: (wizard: WizardRecordViewContext) => string | undefined;
  deleteRefusal?: (wizard: WizardRecordViewContext) => string | null;
  /** Per-type form locking and error presentation; absent owners add no policy. */
  formReadOnly?: (data: WizardStepComponentProps["data"]) => boolean;
  runErrorMessage?: (error: Error) => string | undefined;
}

export interface ComponentBrowserContributions {
  /** Pure extensions to the existing worker query preparation, not data fetchers. */
  workerFilters?: {
    component: string;
    normalize(input: object, context: {
      extendedFilters: boolean; operation: "query" | "export" | "compliance";
      drafts: Readonly<Record<string, unknown>>;
    }): Record<string, unknown>;
    matches?(record: object, filters: object): boolean;
  }[];
  pluginViews?: {
    wizardRecords?: Record<string, WizardRecordView>;
    oneoffDashboards?: Record<string, ComponentType<{ configId: string }>>;
    dashboard?: Record<string, ComponentType<DashboardPluginProps>>;
    wizardSteps?: Record<string, ComponentType<WizardStepComponentProps>>;
    wizardLaunches?: Record<string, ComponentType<WizardLaunchComponentProps>>;
    /** Keyed `<wizardType>:Header`; shown above the active step of that wizard type. */
    wizardHeaders?: Record<string, ComponentType<WizardHeaderProps>>;
    wcVendorAdd?: Record<string, ComponentType<WcVendorAddProps>>;
    wcVendorPay?: Record<string, ComponentType<PaymentGatewayPayProps>>;
  };
  dispatchUi?: DispatchUiContribution[];
  /** Headless observers owned by removable components (e.g. identity cleanup). */
  lifecycle?: ComponentType[];
  routes?: { path: string; page: ComponentType<any>; layout?: "bare" }[];
  configSections?: NavSection[];
  navigation?: { section: string; before?: string; item: NavItem }[];
  /** Singular record URLs belonging to a contributed configuration list. */
  navigationAliases?: { prefix: string; ownerPath: string }[];
  /**
   * Sections a component places in a named slot of another component's page,
   * so a parent page never imports its dependents. Rendered only while
   * `component` is enabled; lazy-load the section. Set `order` to control
   * placement independently of component discovery order.
   */
  slots?: ComponentSlotContribution[];
  /** Snapshot renderers keyed by the persisted entity type. */
  snapshotRenderers?: { entityType: string; renderer: ComponentType<any> }[];
}

export function useWorkerFilterNormalizer() {
  const { hasComponent } = useAuth();
  return useCallback((input: object, extendedFilters = true, operation: "query" | "export" | "compliance" = "query", drafts: Readonly<Record<string, unknown>> = {}): Record<string, unknown> =>
    componentBrowserContributions.flatMap(c => c.workerFilters ?? [])
      .filter(extension => hasComponent(extension.component))
      .reduce((filters, extension) => ({ ...filters, ...extension.normalize(input, { extendedFilters, operation, drafts }) }), {}), [hasComponent]);
}

export function useWorkerFilterMatcher() {
  const { hasComponent } = useAuth();
  return useCallback((record: object, filters: object): boolean =>
    componentBrowserContributions.flatMap(c => c.workerFilters ?? [])
      .filter(extension => hasComponent(extension.component))
      .every(extension => !extension.matches || extension.matches(record, filters)), [hasComponent]);
}

/** Active contributions only; no retained client policy after its owner is disabled. */
export function useWizardRecordView(wizard: WizardRecordViewContext | undefined): WizardRecordView | undefined {
  const { hasComponent } = useAuth();
  const views = wizard ? componentBrowserContributions.flatMap(contribution => {
    const view = contribution.pluginViews?.wizardRecords?.[wizard.type];
    return view && hasComponent(view.component) ? [view] : [];
  }) : [];
  if (views.length > 1) throw new Error(`Duplicate wizard record views for ${wizard?.type}`);
  return views[0];
}

function slotWeight(order: number | undefined): number {
  return typeof order === "number" && Number.isFinite(order) ? order : Number.POSITIVE_INFINITY;
}

/** Filters enabled contributions for a named slot and sorts them deterministically by ascending `order`. */
export function resolveSlotContributions(
  contributions: readonly ComponentBrowserContributions[],
  name: string,
  hasComponent: (component: string) => boolean,
): ComponentSlotContribution[] {
  return contributions
    .flatMap(p => p.slots ?? [])
    .filter(s => s.slot === name && hasComponent(s.component))
    .map((slot, index) => ({ slot, index }))
    .sort((a, b) => {
      const aWeight = slotWeight(a.slot.order);
      const bWeight = slotWeight(b.slot.order);
      if (aWeight !== bWeight) return aWeight < bWeight ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ slot }) => slot);
}

function useComponentSlots(name: string) {
  const { hasComponent } = useAuth();
  return resolveSlotContributions(componentBrowserContributions, name, hasComponent);
}

/** Availability follows installed contributions, never just a retained switch. */
export function useComponentSlotAvailable(name: string): boolean {
  return useComponentSlots(name).length > 0;
}

/** Renders every enabled component's section for a named page slot, sorted by ascending `order`. */
export function ComponentSlot<Props extends object>({ name, props }: { name: string; props: Props }) {
  const sections = useComponentSlots(name);
  return <Suspense fallback={null}>{sections.map(({ component, section: Section }, i) => <Section key={`${component}:${i}`} {...props} />)}</Suspense>;
}
