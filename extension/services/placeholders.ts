/**
 * Placeholder options are prompts, not answers. Portals decorate them in many
 * ways: "Select…", "— Make a Selection —", "-- Choose --", "(Select One)".
 */
const PLACEHOLDER = /^(?:select(?: one)?(?: required)?|choose(?: one)?|please (?:select|choose)(?: one)?|make a selection|no selection|not selected|none|n\/?a|any|-+)$/i;

export function isPlaceholderOption(value: string): boolean {
  const text = value
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—•*:()[\]{}….]+|[\s\-–—•*:()[\]{}….]+$/g, '')
    .trim();
  return !text || PLACEHOLDER.test(text);
}
