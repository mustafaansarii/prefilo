/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';

const sources = {
  ...import.meta.glob('../entrypoints/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../entrypoints/popup/*.tsx', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../services/*.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const source = (path: string): string => {
  const value = sources[`../${path}`];
  expect(value, `missing source ${path}`).toBeTruthy();
  return value ?? '';
};

describe('manual-only guarantee', () => {
  it('does not fill on page load', () => {
    const content = source('entrypoints/content.ts');
    expect(content).not.toMatch(/autofillPage\(/);
    expect(content).not.toMatch(/fillOnLoad|JAA_GET_AUTOFILL_CONFIG|autoFillEnabled/);
    expect(content).toMatch(/allFrames: true/);
    expect(content).toMatch(/matchAboutBlank: true/);

    const runtime = source('services/autofill-runtime.ts');
    expect(runtime.match(/autofillPage\(/g) ?? []).toHaveLength(1);
    expect(runtime).toMatch(/type === 'JAA_FILL'/);
    expect(runtime).not.toMatch(/JAA_GET_AUTOFILL_CONFIG/);
  });

  it('never contains a submit click path', () => {
    for (const file of [
      'entrypoints/content.ts', 'entrypoints/background.ts', 'services/autofill.ts',
      'services/autofill-runtime.ts', 'services/tab-bridge.ts', 'entrypoints/popup/main.tsx',
    ]) {
      expect(source(file), file).not.toMatch(/click\(\)\s*;?\s*\/\/\s*submit|submit\w*\.click\(/i);
    }
  });
});
