import type { Settings } from '../types/profile';

/** Hostname the user-facing site switch works on; null for pages that cannot be filled. */
export function siteHost(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return null;
  }
}

/**
 * The user's own "never auto-fill here" list. It only stops automatic filling:
 * the popup button and Alt + F are explicit requests and still work.
 */
export function autoFillBlockedOn(url: string, settings: Pick<Settings, 'autoFillBlockedSites'>): boolean {
  const host = siteHost(url);
  if (!host) return false;
  return settings.autoFillBlockedSites.some((blocked) => blocked.toLowerCase() === host);
}

export function setSiteBlocked(sites: string[], host: string, blocked: boolean): string[] {
  const clean = host.trim().toLowerCase();
  const rest = sites.filter((site) => site.toLowerCase() !== clean);
  return blocked && clean ? [...rest, clean].sort() : rest;
}
