import { Suspense, type ComponentType, type ReactNode } from "react";

/** Named slot contributions used as providers; missing contributions preserve the host children. */
export function ComponentWrappers({ name, props, children }: {
  name: string; props: Record<string, unknown>; children: ReactNode;
}) {
  const { hasComponent } = useAuth();
  return componentBrowserContributions.flatMap(c => c.slots ?? [])
    .filter(slot => slot.slot === name && hasComponent(slot.component))
    .reduceRight<ReactNode>((content, slot) => {
      const Provider = slot.section;
      return <Suspense key={slot.component} fallback={content}><Provider {...props}>{content}</Provider></Suspense>;
    }, children);
}
import type { NavItem, NavSection } from "../config/navigation-registry";
import { componentBrowserContributions } from "../generated/component-contributions";
import { useAuth } from "../contexts/AuthContext";
import type { DispatchUiContribution } from "./dispatch-contributions";
import type { DashboardPluginProps } from "../plugins/dashboard/registry";
import type { WizardHeaderProps, WizardStepComponentProps } from "../components/wizards/framework/types";
import type { WizardLaunchComponentProps } from "../plugins/wizards/registry";

export interface WizardRecordViewContext {
  id: string;
  type: string;
  data?: unknown;
}

interface WizardRecordView {
  component: string;
  redirect?: (wizard: WizardRecordViewContext) => string | undefined;
  deleteRefusal?: (wizard: WizardRecordViewContext) => string | null;
}

export interface ComponentBrowserContributions {
  pluginViews?: {
    wizardRecords?: Record<string, WizardRecordView>;
    oneoffDashboards?: Record<string, ComponentType<{ configId: string }>>;
    dashboard?: Record<string, ComponentType<DashboardPluginProps>>;
    wizardSteps?: Record<string, ComponentType<WizardStepComponentProps>>;
    wizardLaunches?: Record<string, ComponentType<WizardLaunchComponentProps>>;
    /** Keyed `<wizardType>:Header`; shown above the active step of that wizard type. */
    wizardHeaders?: Record<string, ComponentType<WizardHeaderProps>>;
  };
  dispatchUi?: DispatchUiContribution[];
  /** Headless observers owned by removable components (e.g. identity cleanup). */
  lifecycle?: ComponentType[];
  routes?: { path: string; page: ComponentType<any>; layout?: "bare" }[];
  configSections?: NavSection[];
  navigation?: { section: string; before?: string; item: NavItem }[];
  /**
   * Sections a component places in a named slot of another component's page,
   * so a parent page never imports its dependents. Rendered only while
   * `component` is enabled; lazy-load the section.
   */
  slots?: { slot: string; component: string; section: ComponentType<any> }[];
  /** Snapshot renderers keyed by the persisted entity type. */
  snapshotRenderers?: { entityType: string; renderer: ComponentType<any> }[];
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

/** Renders every enabled component's section for a named page slot, in contribution order. */
export function ComponentSlot<Props extends object>({ name, props }: { name: string; props: Props }) {
  const { hasComponent } = useAuth();
  const sections = componentBrowserContributions
    .flatMap(p => p.slots ?? [])
    .filter(s => s.slot === name && hasComponent(s.component));
  return <Suspense fallback={null}>{sections.map(({ section: Section }, i) => <Section key={i} {...props} />)}</Suspense>;
}
