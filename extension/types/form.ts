export type FieldKind =
  | 'text' | 'email' | 'tel' | 'url' | 'number' | 'date'
  | 'textarea' | 'select' | 'combobox' | 'radio' | 'checkbox' | 'checkboxgroup' | 'file' | 'contenteditable';

export interface DetectedField {
  id: string;
  kind: FieldKind;
  label: string;
  name: string;
  placeholder: string;
  context: string;
  required: boolean;
  currentValue: string;
  options: Array<{ value: string; label: string }>;
  accept: string;
  element: HTMLElement;
}

export type FieldStatus = 'filled' | 'skipped' | 'missing' | 'uncertain';

export interface JobContext {
  title: string;
  company: string;
  description: string;
}

export interface FillResultField {
  id: string;
  label: string;
  kind: FieldKind;
  status: FieldStatus;
  value: string;
  reason: string;
  source?: import('./profile').AnswerSource;
  /** Allowed values for select/radio/combobox fields, used for safe AI edits. */
  options?: Array<{ value: string; label: string }>;
  frameId?: number;
  frameUrl?: string;
}

export interface FormIssue {
  fieldId?: string;
  label: string;
  severity: 'blocking' | 'warning';
  message: string;
  frameId?: number;
}

export interface FormChecks {
  ready: boolean;
  issues: FormIssue[];
  summary: string;
}

export interface FillReport {
  url: string;
  title: string;
  at: string;
  job?: JobContext;
  fields: FillResultField[];
  counts: { filled: number; missing: number; uncertain: number; skipped: number };
  checks: FormChecks;
  /** Number of page frames that contributed fields; 1 means the main page only. */
  frames?: number;
  /** Tab the report belongs to; used to avoid showing another job's report. */
  tabId?: number;
}

export interface FillRequest {
  type: 'JAA_FILL';
  profile: import('./profile').Profile;
  includeResume: boolean;
  /** Auto-fill mode: leave fields that already contain a real value untouched. */
  onlyEmpty?: boolean;
}

export interface AiField {
  id: string;
  label: string;
  kind: FieldKind;
  context: string;
  /** Deterministic matcher's reason; often the real question behind a generic label. */
  hint?: string;
  options: Array<{ value: string; label: string }>;
}

export interface AiAnswersRequest {
  type: 'JAA_AI_ANSWERS';
  fields: AiField[];
  job?: JobContext;
  /** Short visible-text excerpt from the current page, for context only. */
  pageText?: string;
}

export interface AiAnswersResponse {
  answers: Record<string, string>;
  /** Field ids whose answer was estimated because the local data did not state it. */
  estimated?: string[];
  error?: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
}

export interface ChatRequest {
  type: 'JAA_CHAT';
  question: string;
  history: ChatMessage[];
  report?: FillReport;
}

/** A single explicit, field-level change proposed by the assistant. */
export interface FieldEdit {
  id: string;
  value: string;
}

export interface ApplyFieldsRequest {
  type: 'JAA_APPLY_FIELDS';
  edits: FieldEdit[];
  frameId?: number;
  frameUrl?: string;
  tabId?: number;
}

export interface ApplyFieldsResponse {
  results: FillResultField[];
}

export interface ChatResponse {
  answer: string;
  error?: string;
  /** True when the answer came from local rules instead of the AI endpoint. */
  local?: boolean;
  /** Proposed field changes; applied only after local safety validation. */
  edits?: FieldEdit[];
  /** Changes actually written to the page. */
  applied?: FieldEdit[];
  /** Refreshed report after any applied changes. */
  updatedReport?: FillReport;
}
