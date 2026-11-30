/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { fillToastChips, fillToastText } from '../services/toast';

const sources = {
  ...import.meta.glob('../services/tab-bridge.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../services/autofill-runtime.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

describe('fill toast', () => {
  it('summarizes filled, review and manual counts', () => {
    expect(fillToastText({ filled: 5, missing: 1, uncertain: 2, skipped: 3, total: 11 }))
      .toEqual({ title: 'Filled 5 fields', detail: '3 need review · 3 kept manual.' });
  });

  it('uses singular wording for one field', () => {
    expect(fillToastText({ filled: 1, missing: 0, uncertain: 1, skipped: 0, total: 2 }))
      .toEqual({ title: 'Filled 1 field', detail: '1 needs review.' });
  });

  it('reports a clean match', () => {
    expect(fillToastText({ filled: 4, missing: 0, uncertain: 0, skipped: 0, total: 4 }))
      .toEqual({ title: 'Filled 4 fields', detail: 'Everything matched your profile.' });
  });

  it('explains when nothing was filled', () => {
    expect(fillToastText({ filled: 0, missing: 2, uncertain: 1, skipped: 0, total: 3 }))
      .toEqual({ title: 'Nothing filled automatically', detail: '3 fields need review.' });
  });

  it('handles a page without fields', () => {
    expect(fillToastText({ filled: 0, missing: 0, uncertain: 0, skipped: 0, total: 0 }))
      .toEqual({ title: 'No form fields detected', detail: 'Open the job application form and try again.' });
  });

  it('shows counts as chips and leaves out zeros', () => {
    expect(fillToastChips({ filled: 5, missing: 1, uncertain: 2, skipped: 3, total: 11 })).toEqual([
      { tone: 'ok', label: '5 filled' }, { tone: 'warn', label: '3 to review' }, { tone: 'muted', label: '3 left for you' },
    ]);
    expect(fillToastChips({ filled: 4, missing: 0, uncertain: 0, skipped: 0, total: 4 })).toEqual([{ tone: 'ok', label: '4 filled' }]);
    expect(fillToastChips({ filled: 0, missing: 0, uncertain: 0, skipped: 0, total: 0 })).toEqual([]);
  });

  it('is wired through the content script and tab bridge', () => {
    const bridge = sources['../services/tab-bridge.ts'] ?? '';
    const runtime = sources['../services/autofill-runtime.ts'] ?? '';
    expect(bridge).toContain("type: 'JAA_TOAST'");
    expect(bridge).toContain('frameId: 0');
    expect(runtime).toContain("type === 'JAA_TOAST'");
    expect(runtime).toContain('showFillToast(summary)');
  });
});
