import { useSyncExternalStore } from 'react';
import type { AuditNotice, AuditScope, AuditSummary, Finding } from '../../shared/findings';
import type { Category, RuleId, Severity } from '../../shared/rules';
import type { InventorySummary, Layer } from '../../shared/inventory/schema';
import type { Profile } from '../../shared/config';
import type { ActiveSystem, EnvInfo, LibraryInfo, Locale, ProfileState, RegistryScanResult } from '../../shared/messages';

export type Tab = 'audit' | 'rules' | 'systems' | 'registry';

export interface Progress {
  done: number;
  total: number;
  detail?: string;
}

export interface AuditState {
  status: 'idle' | 'running' | 'done' | 'error';
  scope: AuditScope;
  findings: Finding[];
  notices: AuditNotice[];
  summary: AuditSummary | null;
  progress: Progress | null;
  /** Fixes applied since the last audit run. */
  fixed: number;
  applying: boolean;
  /** Show ignored warnings in the list. */
  showIgnored: boolean;
  /** List filters; they survive new runs. */
  severityFilter: Severity | 'all';
  categoryFilter: Category | null;
  /** Rule groups folded in the list. */
  collapsed: RuleId[];
  /** The rule settings changed after this run: results may not match them. */
  stale: boolean;
}

export interface RegistryState {
  status: 'idle' | 'scanning' | 'ready' | 'saving';
  progress: Progress | null;
  result: RegistryScanResult | null;
  name: string;
  versionLabel: string;
  includeUnpublished: boolean;
  layers: Record<string, Layer>;
  /** Logo families (component set key, or component key) the user marked as not logos. */
  logosExcluded: Record<string, boolean>;
  /** The system's rule settings, saved with the inventory. */
  profile: Profile | null;
  savedId: string | null;
}

export interface Toast {
  tone: 'info' | 'success' | 'danger';
  text: string;
}

export interface AppState {
  ready: boolean;
  locale: Locale;
  tab: Tab;
  env: EnvInfo | null;
  active: ActiveSystem | null;
  catalog: InventorySummary[];
  libraries: LibraryInfo[] | null;
  libraryImport: { libraryName: string; progress: Progress | null } | null;
  selection: { count: number; pageName: string };
  audit: AuditState;
  /** Rule settings of this file and its system; null until loaded. */
  profiles: ProfileState | null;
  registry: RegistryState;
  toast: Toast | null;
}

export const initialRegistry: RegistryState = {
  status: 'idle',
  progress: null,
  result: null,
  name: '',
  versionLabel: '',
  includeUnpublished: false,
  layers: {},
  logosExcluded: {},
  profile: null,
  savedId: null,
};

let state: AppState = {
  ready: false,
  locale: 'es',
  tab: 'audit',
  env: null,
  active: null,
  catalog: [],
  libraries: null,
  libraryImport: null,
  selection: { count: 0, pageName: '' },
  audit: {
    status: 'idle',
    scope: 'page',
    findings: [],
    notices: [],
    summary: null,
    progress: null,
    fixed: 0,
    applying: false,
    showIgnored: false,
    severityFilter: 'all',
    categoryFilter: null,
    collapsed: [],
    stale: false,
  },
  profiles: null,
  registry: initialRegistry,
  toast: null,
};

const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  listeners.forEach((listener) => listener());
}

export function updateAudit(patch: Partial<AuditState> | ((a: AuditState) => Partial<AuditState>)): void {
  setState((s) => ({ audit: { ...s.audit, ...(typeof patch === 'function' ? patch(s.audit) : patch) } }));
}

export function updateRegistry(patch: Partial<RegistryState> | ((r: RegistryState) => Partial<RegistryState>)): void {
  setState((s) => ({ registry: { ...s.registry, ...(typeof patch === 'function' ? patch(s.registry) : patch) } }));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Selectors must return stored references (not new objects) to avoid re-render loops. */
export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}
