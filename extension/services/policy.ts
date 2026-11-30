import type { Settings } from '../types/profile';

/**
 * Enterprise policy delivered through the browser's managed storage
 * (Chrome/Edge: ExtensionSettings / 3rdparty policy; schema in
 * public/managed_schema.json). Policy only ever *restricts* behaviour: it can
 * switch features off or narrow where they run, never weaken a safety rule.
 */
export interface ManagedPolicy {
  /** Force AI off for every user. */
  disableAi?: boolean;
  /** Hostnames allowed as AI endpoints, e.g. ["api.groq.com", "llm.corp.example"]. */
  allowedAiHosts?: string[];
  /** Force a specific endpoint/model (e.g. an internal gateway). */
  forcedAiEndpoint?: string;
  forcedAiModel?: string;
  /** Turn automatic filling off; manual fill still works unless the site is blocked. */
  disableAutoFill?: boolean;
  /** Never send CV text to AI, even when the user opts in. */
  disableAiCvParsing?: boolean;
  /** Host patterns where the extension must never fill ("*.bank.com", "intranet.corp"). */
  blockedSites?: string[];
  /** If non-empty, filling is only allowed on these host patterns. */
  allowedSites?: string[];
}

const LIST_KEYS = ['allowedAiHosts', 'blockedSites', 'allowedSites'] as const;

/** Defensive parse: managed storage is admin-supplied JSON of unknown shape. */
export function normalizePolicy(raw: unknown): ManagedPolicy {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;
  const policy: ManagedPolicy = {};
  for (const key of ['disableAi', 'disableAutoFill', 'disableAiCvParsing'] as const) {
    if (typeof input[key] === 'boolean') policy[key] = input[key] as boolean;
  }
  for (const key of ['forcedAiEndpoint', 'forcedAiModel'] as const) {
    if (typeof input[key] === 'string' && (input[key] as string).trim()) policy[key] = (input[key] as string).trim();
  }
  for (const key of LIST_KEYS) {
    const value = input[key];
    if (Array.isArray(value)) {
      policy[key] = value.filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim().toLowerCase()).filter(Boolean);
    }
  }
  return policy;
}

/** "*.example.com" matches example.com and any subdomain; "example.com" matches exactly. */
export function hostMatches(host: string, pattern: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  const p = pattern.toLowerCase().trim();
  if (!p) return false;
  if (p === '*') return true;
  if (p.startsWith('*.')) {
    const base = p.slice(2);
    return h === base || h.endsWith(`.${base}`);
  }
  return h === p;
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

/** Is filling (manual or automatic) permitted on this URL? */
export function siteAllowed(url: string, policy: ManagedPolicy): boolean {
  const host = hostOf(url);
  if (!host) return false;
  if (policy.blockedSites?.some((pattern) => hostMatches(host, pattern))) return false;
  if (policy.allowedSites?.length) return policy.allowedSites.some((pattern) => hostMatches(host, pattern));
  return true;
}

/** Apply policy on top of the user's settings. The result is what code must use. */
export function applyPolicy(settings: Settings, policy: ManagedPolicy): Settings {
  const next: Settings = { ...settings };
  if (policy.forcedAiEndpoint) next.aiEndpoint = policy.forcedAiEndpoint;
  if (policy.forcedAiModel) next.aiModel = policy.forcedAiModel;
  if (policy.disableAutoFill) next.autoFill = false;
  if (policy.disableAiCvParsing) next.aiParseCv = false;
  if (policy.disableAi) next.aiEnabled = false;
  if (next.aiEnabled && policy.allowedAiHosts?.length) {
    const host = hostOf(next.aiEndpoint);
    if (!host || !policy.allowedAiHosts.some((pattern) => hostMatches(host, pattern))) next.aiEnabled = false;
  }
  return next;
}

/** Human-readable list of active restrictions for the dashboard. */
export function describePolicy(policy: ManagedPolicy): string[] {
  const lines: string[] = [];
  if (policy.disableAi) lines.push('AI features are disabled by your organization.');
  if (policy.allowedAiHosts?.length) lines.push(`AI may only use: ${policy.allowedAiHosts.join(', ')}.`);
  if (policy.forcedAiEndpoint) lines.push(`AI endpoint is set by your organization: ${policy.forcedAiEndpoint}.`);
  if (policy.disableAutoFill) lines.push('Automatic filling is disabled by your organization.');
  if (policy.disableAiCvParsing) lines.push('Sending CV text to AI is disabled by your organization.');
  if (policy.blockedSites?.length) lines.push(`Filling is blocked on: ${policy.blockedSites.join(', ')}.`);
  if (policy.allowedSites?.length) lines.push(`Filling is only allowed on: ${policy.allowedSites.join(', ')}.`);
  return lines;
}

/** Read managed storage. Absent outside managed browsers — that is the normal case. */
export async function loadPolicy(): Promise<ManagedPolicy> {
  try {
    const managed = (globalThis as { browser?: typeof browser }).browser?.storage?.managed;
    if (!managed) return {};
    return normalizePolicy(await managed.get(null));
  } catch {
    return {};
  }
}
