import type { UpdateInfo } from '../types/profile';

export const RELEASES_API = 'https://api.github.com/repos/mustafaansarii/prefilo/releases/latest';
export const RELEASES_PAGE = 'https://github.com/mustafaansarii/prefilo/releases/latest';

const CACHE_MS = 12 * 60 * 60 * 1000;

function parts(version: string): number[] {
  return version.trim().replace(/^v/i, '').split(/[.+-]/).slice(0, 3).map((part) => Number.parseInt(part, 10) || 0);
}

/** Positive when `a` is newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const left = parts(a);
  const right = parts(b);
  for (let index = 0; index < 3; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff) return diff;
  }
  return 0;
}

export function isNewer(info: UpdateInfo | null, current: string): boolean {
  return Boolean(info?.latest) && compareVersions(info!.latest, current) > 0;
}

export function isFresh(info: UpdateInfo | null, now = Date.now()): boolean {
  if (!info) return false;
  const age = now - Date.parse(info.checkedAt);
  return Number.isFinite(age) && age >= 0 && age < CACHE_MS;
}

/**
 * Ask GitHub for the latest release. This is the only request the extension
 * makes to a fixed host, so it runs only after the user opts in. Nothing about
 * the user is sent: it is a plain GET of a public URL.
 */
export async function fetchLatestRelease(): Promise<UpdateInfo> {
  const response = await fetch(RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`GitHub returned ${response.status}.`);
  const release = await response.json() as { tag_name?: unknown; html_url?: unknown };
  const latest = typeof release.tag_name === 'string' ? release.tag_name.replace(/^v/i, '') : '';
  if (!/^\d+(?:\.\d+){0,2}/.test(latest)) throw new Error('GitHub did not return a release version.');
  const url = typeof release.html_url === 'string' && release.html_url.startsWith('https://github.com/')
    ? release.html_url
    : RELEASES_PAGE;
  return { checkedAt: new Date().toISOString(), latest, url };
}
