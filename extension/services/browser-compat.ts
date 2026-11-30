/**
 * Firefox (since Nov 2025) shows data-collection consent from the manifest's
 * `data_collection_permissions`. AI is optional here, so the data types it
 * transmits are declared *optional* and requested when the user enables AI.
 * Chromium browsers have no such API; the call is a no-op there.
 */
export const AI_DATA_TYPES = ['personallyIdentifyingInfo', 'websiteContent'] as const;

type DataPermissions = { data_collection?: string[] };

export async function requestAiDataConsent(): Promise<boolean> {
  try {
    const permissions = (globalThis as { browser?: typeof browser }).browser?.permissions;
    if (!permissions) return true;
    const all = await (permissions.getAll() as Promise<DataPermissions>);
    // Feature-detect: only Firefox returns a data_collection list.
    if (!all || !('data_collection' in all)) return true;
    if (AI_DATA_TYPES.every((type) => all.data_collection?.includes(type))) return true;
    return await (permissions.request as (value: DataPermissions) => Promise<boolean>)({
      data_collection: [...AI_DATA_TYPES],
    });
  } catch {
    // Older Firefox without the API: the AMO listing and README disclose AI transmission.
    return true;
  }
}
