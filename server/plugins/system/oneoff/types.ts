import type { PluginConfig } from "@shared/schema";
import type { BasePluginMetadata } from "../../_core";
import type { db } from "../../../storage/db";
import type { RequestHandler } from "express";

export interface OneoffPreflightResult {
  message: string;
  rowCount?: number;
  estimatedDurationMs?: number;
}

export interface OneoffProgress {
  phase: string;
  completed: number;
  total: number;
  rowCount: number;
  checkpoint?: unknown;
}

export interface OneoffContext {
  config: PluginConfig;
  action: string;
  input: unknown;
  // Owner-approved direct reads/writes are intentional for oneoffs, not
  // storage-encapsulation debt. Supplied only for the action's explicit opt-in.
  db?: typeof db;
}

export interface OneoffExecutionContext extends OneoffContext {
  signal: AbortSignal;
  reportProgress(progress: OneoffProgress): Promise<void>;
}

export interface OneoffAction {
  id: "run-once" | "run-batch" | "cleanup" | string;
  label: string;
  description?: string;
  destructive?: boolean;
  background?: boolean;
  preflightDatabaseAccess?: "read-write";
  executeDatabaseAccess?: "read-write";
  preflight(ctx: OneoffContext): Promise<OneoffPreflightResult>;
  execute(ctx: OneoffExecutionContext): Promise<unknown>;
}

export interface OneoffPlugin {
  metadata: BasePluginMetadata;
  actions: OneoffAction[];
  /** Read-only view, separate from action inputs and execution/preflight. */
  dashboard?: boolean;
  /** The host registers only GETs and supplies authentication/config/plugin gates. */
  registerReadRoutes?(get: (path: string, handler: RequestHandler) => void): void;
  status(ctx: {
    config: PluginConfig;
    db: typeof db;
  }): Promise<{ rowCount: number; tableExists: boolean }>;
}