import { type ComponentType, type PropsWithChildren, type ReactNode } from "react";
import { componentBrowserContributions } from "../generated/component-contributions";
import { useAuth } from "../contexts/AuthContext";
import type { DispatchJob, JobTypeData } from "@shared/schema";
import { useFormContributions, type FormParticipant, type RegisterForm } from "./form-contributions";

export type DispatchFormParticipant = FormParticipant;
export type RegisterDispatchForm = RegisterForm;
export interface DispatchFormProps {
  recordId?: string;
  data?: unknown;
  jobTypeData?: JobTypeData;
  register: RegisterDispatchForm;
}
export interface DispatchUiContribution {
  component: string;
  jobForm?: ComponentType<DispatchFormProps>;
  jobSettings?: ComponentType<DispatchFormProps>;
  jobTypeForm?: ComponentType<DispatchFormProps>;
  jobDetail?: ComponentType<{ job: DispatchJob; jobTypeData?: JobTypeData }>;
  jobSummary?: ComponentType<{ job: DispatchJob; jobTypeData?: JobTypeData }>;
  workerStatus?: ComponentType<{ workerId: string }>;
  jobListColumn?: {
    id: string;
    title: string;
    provider: ComponentType<PropsWithChildren<{ jobIds: string[] }>>;
    cell: ComponentType<{ jobId: string }>;
    cardField?: ComponentType<{ jobId: string; recordId: string }>;
  };
}
export function useDispatchForm() {
  return useFormContributions();
}
export function useDispatchUi(): DispatchUiContribution[] {
  const { hasComponent } = useAuth();
  return componentBrowserContributions.flatMap(p => p.dispatchUi ?? []).filter(p => hasComponent(p.component));
}
export function DispatchFormExtensions({ slot, ...props }: DispatchFormProps & { slot: "jobForm" | "jobSettings" | "jobTypeForm" }) {
  return <>{useDispatchUi().map(contribution => {
    const View = contribution[slot];
    return View ? <View key={contribution.component} {...props} /> : null;
  })}</>;
}
export function DispatchJobDetailsExtensions({ slot = "jobDetail", ...props }: { job: DispatchJob; jobTypeData?: JobTypeData; slot?: "jobDetail" | "jobSummary" }) {
  return <>{useDispatchUi().map(contribution => {
    const View = contribution[slot];
    return View ? <View key={contribution.component} {...props} /> : null;
  })}</>;
}
export function WorkerDispatchExtensions(props: { workerId: string }) {
  return <>{useDispatchUi().map(contribution => {
    const View = contribution.workerStatus;
    return View ? <View key={contribution.component} {...props} /> : null;
  })}</>;
}
export function DispatchListProviders({ columns, jobIds, children }: PropsWithChildren<{ columns: NonNullable<DispatchUiContribution["jobListColumn"]>[]; jobIds: string[] }>) {
  return columns.reduceRight<ReactNode>((content, column) => {
    const Provider = column.provider;
    return <Provider key={column.id} jobIds={jobIds}>{content}</Provider>;
  }, children);
}
