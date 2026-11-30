import { mergeFrameReports, type FrameResult } from './frame-merge';
import { isNeverAi } from './sensitive';
import { loadPolicy, siteAllowed } from './policy';
import type { FillToastSummary } from './toast';
import type {
  ApplyFieldsResponse, FieldEdit, FillReport, FillResultField,
} from '../types/form';
import type { Profile } from '../types/profile';

interface FrameInfo { frameId: number; url: string; documentId?: string }

/** Discover same-tab frames; fall back to the main frame if navigation metadata is unavailable. */
async function targetFrames(tabId: number, tabUrl: string): Promise<FrameInfo[]> {
  try {
    const all = await browser.webNavigation.getAllFrames({ tabId });
    const frames = (all ?? [])
      .filter((frame) => frame.frameId === 0 || /^(https?:|about:(blank|srcdoc)$)/.test(frame.url))
      .map((frame) => ({ frameId: frame.frameId, url: frame.url, documentId: frame.documentId }));
    if (frames.length) return frames.sort((a, b) => a.frameId - b.frameId);
  } catch {
    // Older browsers or restricted frames: main frame only.
  }
  return [{ frameId: 0, url: tabUrl }];
}

async function askFrame<T>(tabId: number, frame: FrameInfo, request: object): Promise<{ frameId: number; response?: T | null; error?: string }> {
  // documentId is stable across SPA navigations; frameId is the fallback for older Chrome.
  const options = frame.documentId ? { documentId: frame.documentId } : { frameId: frame.frameId };
  try {
    const response = await browser.tabs.sendMessage<typeof request, T | undefined>(tabId, request, options);
    return { frameId: frame.frameId, response };
  } catch {
    // The frame may have been added after the content script ran; inject the fallback once.
    try {
      await browser.scripting.executeScript({
        target: { tabId, frameIds: [frame.frameId] },
        files: ['/autofill.js'],
        injectImmediately: true,
      });
      const response = await browser.tabs.sendMessage<typeof request, T | undefined>(tabId, request, options);
      return { frameId: frame.frameId, response };
    } catch (error) {
      return { frameId: frame.frameId, error: error instanceof Error ? error.message : String(error) };
    }
  }
}

export interface RunOptions {
  /** Auto-fill leaves fields that already contain a real value untouched. */
  onlyEmpty?: boolean;
  /** Auto-fill shows its toast only when at least one field was detected. */
  showToast?: boolean;
}

/** Fill every frame in a specific tab and return one merged report with unique field IDs. */
export async function runOnTab(
  tabId: number,
  tabUrl: string,
  profile: Profile,
  includeResume: boolean,
  options: RunOptions = {},
): Promise<FillReport> {
  if (!/^https?:\/\//.test(tabUrl)) {
    throw new Error('Open a normal http(s) job application page first.');
  }
  if (!siteAllowed(tabUrl, await loadPolicy())) {
    throw new Error('Your organization does not allow filling forms on this site.');
  }
  const frames = await targetFrames(tabId, tabUrl);
  const results: FrameResult[] = [];

  for (const frame of frames) {
    const request = {
      type: 'JAA_FILL',
      profile,
      includeResume,
      onlyEmpty: options.onlyEmpty,
      frameId: frame.frameId,
      frameUrl: frame.url,
      tabId,
    };
    results.push(await askFrame(tabId, frame, request));
  }

  const merged = mergeFrameReports(results, tabUrl);
  merged.tabId = tabId;
  if (results.some((result) => result.error) && !merged.fields.length) {
    throw new Error('The page did not respond. Refresh it and try again.');
  }
  if (options.showToast !== false) await showFillToastOnTab(tabId, merged);
  return merged;
}

/** Fill every frame in the active tab; used by the popup and the shortcut. */
export async function runOnActiveTab(profile: Profile, includeResume: boolean): Promise<FillReport> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:\/\//.test(tab.url ?? '')) {
    throw new Error('Open a normal http(s) job application page first.');
  }
  return runOnTab(tab.id, tab.url ?? '', profile, includeResume);
}

/** One aggregated toast in the top frame, whichever path started the fill. */
export async function showFillToastOnTab(tabId: number, report: FillReport): Promise<void> {
  const summary: FillToastSummary = {
    filled: report.counts.filled,
    missing: report.counts.missing,
    uncertain: report.counts.uncertain,
    skipped: report.counts.skipped,
    total: report.fields.length,
  };
  try {
    await browser.tabs.sendMessage(tabId, { type: 'JAA_TOAST', summary }, { frameId: 0 });
  } catch {
    // The toast is best-effort; the popup still shows the full report.
  }
}

/**
 * Write assistant-proposed changes to exactly the fields in the current report.
 * A tab/URL mismatch and any reserved field silently drops the edit — the user
 * stays in control and nothing is ever submitted.
 */
export async function applyEditsOnActiveTab(report: FillReport, edits: FieldEdit[]): Promise<FillResultField[]> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || tab.id !== report.tabId || tab.url !== report.url) {
    throw new Error('The job tab changed. Fill this form again before applying suggestions.');
  }

  const groups = new Map<number, Array<{ id: string; value: string; frameUrl: string }>>();
  for (const edit of edits.slice(0, 12)) {
    const field = report.fields.find((candidate) => candidate.id === edit.id);
    if (!field || field.status === 'skipped' || field.kind === 'file') continue;
    if (isNeverAi(`${field.label} ${field.reason}`)) continue;
    const value = typeof edit.value === 'string' ? edit.value.trim().slice(0, 5000) : '';
    if (!value) continue;

    const frameId = field.frameId ?? 0;
    const prefix = frameId === 0 ? '' : `frame${frameId}:`;
    const localId = prefix && field.id.startsWith(prefix) ? field.id.slice(prefix.length) : field.id;
    const group = groups.get(frameId) ?? [];
    group.push({ id: localId, value, frameUrl: field.frameUrl ?? tab.url ?? '' });
    groups.set(frameId, group);
  }
  if (!groups.size) return [];

  const frames = await targetFrames(tab.id, tab.url ?? '');
  const applied: FillResultField[] = [];
  for (const [frameId, items] of groups) {
    const frame = frames.find((candidate) => candidate.frameId === frameId)
      ?? { frameId, url: items[0]?.frameUrl ?? tab.url ?? '' };
    const response = await askFrame<ApplyFieldsResponse>(tab.id, frame, {
      type: 'JAA_APPLY_FIELDS',
      edits: items.map(({ id, value }) => ({ id, value })),
      frameId,
      frameUrl: frame.url,
      tabId: tab.id,
    });
    const prefix = frameId === 0 ? '' : `frame${frameId}:`;
    applied.push(...(response.response?.results ?? []).map((result) => ({
      ...result,
      id: `${prefix}${result.id}`,
      frameId,
      frameUrl: frame.url,
    })));
  }
  return applied;
}

export async function clearPageHighlights(): Promise<void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) await browser.tabs.sendMessage(tab.id, { type: 'JAA_CLEAR' }).catch(() => undefined);
}
