/** Helpers for the local answer library. No network calls and no page access. */
import { isNeverFill } from './sensitive';

const QUESTION_HINT = /\?|describe|explain|tell us|why|how|would you|are you|can you|do you|have you|please|experience|preference|availability|notice|salary/i;

export function normalizeQuestion(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

export function isSensitiveQuestion(value: string): boolean {
  return isNeverFill(value);
}

export function isQuestionLike(label: string, kind: string): boolean {
  if (isSensitiveQuestion(label)) return false;
  if (kind === 'file') return false;
  if (kind === 'textarea' || kind === 'contenteditable') return true;
  return QUESTION_HINT.test(label);
}

const STOP_WORDS = new Set(['are', 'you', 'your', 'the', 'a', 'an', 'is', 'do', 'does', 'did', 'to', 'for', 'of', 'on', 'in', 'at', 'with', 'can', 'have', 'has', 'what', 'when', 'how', 'why', 'would', 'will', 'be']);

/** Rough token overlap score, enough to spot reworded versions of the same question. */
export function questionSimilarity(a: string, b: string): number {
  const tokens = (value: string) => new Set(
    normalizeQuestion(value)
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
      .map((token) => token.replace(/(?:ing|ed|s)$/, '')),
  );
  const left = tokens(a);
  const right = tokens(b);
  if (!left.size || !right.size) return 0;
  const shared = [...left].filter((token) => right.has(token)).length;
  return shared / Math.min(left.size, right.size);
}
