import type { Profile } from './config';
import type { AuditNotice, AuditScope, AuditSummary, Finding, MessageRef, PropertyRef } from './findings';
import type { Inventory, InventorySummary } from './inventory/schema';
import type { RuleId } from './rules';

// Typed protocol between the UI iframe and the plugin sandbox.
// UI → sandbox: requests with an id; sandbox → UI: one response per request,
// plus free-standing events (progress, streamed findings, selection changes).

export type Locale = 'es' | 'en';

export interface Prefs {
  locale: Locale | null;
}

export interface EnvInfo {
  editorType: string;
  mode: string;
  /** Dev Mode: no document changes allowed. */
  readOnly: boolean;
  fileName: string;
  currentPageName: string;
  selectionCount: number;
  local: {
    variableCollections: number;
    variables: number;
    styles: number;
  };
}

export interface LibraryInfo {
  libraryName: string;
  collections: { key: string; name: string }[];
}

export interface RegistryStats {
  collections: number;
  variables: { total: number; hidden: number };
  styles: { total: number; unpublished: number; changed: number };
  components: { sets: number; variants: number; standalone: number; unpublished: number; changed: number };
  /** Components detected as logos (by name). */
  logos: number;
}

export interface RegistryScanResult {
  draft: Inventory;
  /** Present when a catalog entry with the same signature exists: this scan is a new revision of it. */
  previousRevision?: number;
  stats: RegistryStats;
  warnings: MessageRef[];
}

/** 'this-file': the audited file is the design system file itself. */
export type LibraryStatus = 'enabled' | 'not-enabled' | 'this-file' | 'unknown';

export interface MultiModeCollection {
  key: string;
  name: string;
  modes: { id: string; name: string }[];
  defaultModeId: string;
}

export interface ActiveSystem {
  summary: InventorySummary;
  /** Collections with several modes (brands, themes, breakpoints) and the mode chosen as reference for each. */
  multiModeCollections: MultiModeCollection[];
  referenceModes: Record<string, string>;
  /** 'document': copy saved in this file. 'session': only for this run (read-only file or Dev Mode). */
  storedIn: 'document' | 'session';
  libraryStatus: LibraryStatus;
  /** Newer revision of the same system available in the personal catalog. */
  newerRevisionInCatalog?: number;
}

/** Rule settings in effect: the active system's profile and this file's adjustments. */
export interface ProfileState {
  system: Profile | null;
  document: Profile | null;
}

/** Bind a suggested variable (or text style) to the property a finding points at. */
export interface FixRequest {
  findingId: string;
  nodeId: string;
  property: PropertyRef;
  target: { kind: 'variable' | 'style'; key: string };
}

export interface FixResult {
  applied: string[];
  failed: { findingId: string; code: string }[];
}

export interface Requests {
  'env/get': { req: void; res: EnvInfo };
  'prefs/get': { req: void; res: Prefs };
  'prefs/set': { req: Partial<Prefs>; res: Prefs };
  'registry/scan': { req: void; res: RegistryScanResult };
  'catalog/list': { req: void; res: InventorySummary[] };
  'catalog/get': { req: { id: string }; res: Inventory };
  'catalog/save': { req: { inventory: Inventory }; res: InventorySummary };
  'catalog/delete': { req: { id: string }; res: void };
  'library/list': { req: void; res: LibraryInfo[] };
  'library/import': { req: { libraryName: string; collectionKeys: string[] }; res: Inventory };
  'system/get-active': { req: void; res: ActiveSystem | null };
  'system/set-active': { req: { id: string | null }; res: ActiveSystem | null };
  'system/set-reference-mode': { req: { collectionKey: string; modeId: string | null }; res: ActiveSystem | null };
  'profile/get': { req: void; res: ProfileState };
  /** Replaces this file's profile (null clears it). */
  'profile/set': { req: { profile: Profile | null }; res: ProfileState };
  'audit/start': { req: { scope: AuditScope }; res: AuditSummary };
  'audit/cancel': { req: void; res: void };
  'node/focus': { req: { nodeId: string }; res: { found: boolean } };
  'fix/apply': { req: { items: FixRequest[] }; res: FixResult };
  'detached/replace': { req: { nodeId: string }; res: { instanceId: string; texts: number } };
  /** `annotation` is the (translated) markdown shown on the layer; the sandbox produces no text. */
  'detached/request': { req: { nodeId: string; note: string; annotation: string }; res: { annotated: boolean; findings: Finding[] } };
  /** Both return the layer's detached findings re-checked, to update the list in place. */
  'detached/cancel-request': { req: { nodeId: string }; res: { findings: Finding[] } };
  /** Restores override groups to the component's values; returns the layer's findings re-checked (all rules). */
  'override/reset': { req: { nodeId: string; groups: string[] }; res: { findings: Finding[] } };
  /** Replaces a logo copy (or a non-system logo) with an instance of a system logo. */
  'brand/replace': { req: { nodeId: string; componentKey: string }; res: { instanceId: string } };
  'ignore/set': { req: { items: { nodeId: string; ruleId: RuleId }[]; ignored: boolean }; res: { count: number } };
}

export type RequestType = keyof Requests;
export type RequestPayload<T extends RequestType> = Requests[T]['req'];
export type RequestResult<T extends RequestType> = Requests[T]['res'];

export type RequestMessage = {
  [T in RequestType]: { kind: 'request'; id: number; type: T; payload: RequestPayload<T> };
}[RequestType];

export interface ErrorRef {
  code: string;
  message: string;
}

export type ResponseMessage =
  | { kind: 'response'; id: number; ok: true; result: unknown }
  | { kind: 'response'; id: number; ok: false; error: ErrorRef };

export type ProgressTask = 'registry' | 'library-import' | 'audit';

export type SandboxEvent =
  | { kind: 'event'; type: 'progress'; task: ProgressTask; done: number; total: number; detail?: string }
  | { kind: 'event'; type: 'audit/findings'; findings: Finding[] }
  | { kind: 'event'; type: 'audit/notices'; notices: AuditNotice[] }
  | { kind: 'event'; type: 'selection'; count: number; pageName: string };

export type SandboxEventType = SandboxEvent['type'];
/** An event without its `kind` tag, as passed to emit(). */
export type SandboxEventBody = SandboxEvent extends infer E ? (E extends SandboxEvent ? Omit<E, 'kind'> : never) : never;
export type SandboxEventOf<T extends SandboxEventType> = Extract<SandboxEvent, { type: T }>;

export type UiToSandbox = RequestMessage;
export type SandboxToUi = ResponseMessage | SandboxEvent;
