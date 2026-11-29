import { isQuestionLike, isSensitiveQuestion } from './answer-history';
import { applyValueEdits, autofillPage, clearHighlights } from './autofill';
import { detectFields, readValue } from './form-detector';
import { showFillToast, type FillToastSummary } from './toast';
import type { ApplyFieldsRequest, FieldKind, FillRequest } from '../types/form';

type RuntimeState = typeof globalThis & { __jaaAutofillReady?: boolean };

/** Runtime calls can throw synchronously once an extension reload invalidates the context. */
function safeRespond(sendResponse: (value: unknown) => void, value: unknown): void {
  try {
    sendResponse(value);
  } catch {
    // Page is still open from an older extension instance; nothing to reply to.
  }
}

function safeRuntimeSend(message: unknown): Promise<unknown> {
  try {
    return Promise.resolve(browser.runtime.sendMessage(message));
  } catch {
    return Promise.resolve(undefined);
  }
}

/**
 * Shared message handler for both the always-on content script and the popup's
 * fallback injection. The flag prevents two listeners in the same isolated world.
 */
export function installAutofillMessaging(): void {
  const state = globalThis as RuntimeState;
  if (state.__jaaAutofillReady) return;
  state.__jaaAutofillReady = true;

  // Install this before any runtime API call: addListener itself throws once invalidated.
  installInvalidationGuard();

  // Callback response keeps async messaging compatible with all MV3 Chrome versions.
  try {
    browser.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
      void handleMessage(message).then(
        (value) => safeRespond(sendResponse, value),
        (error: unknown) => safeRespond(sendResponse, {
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return true;
    });
  } catch {
    // The extension was reloaded while this content script was still alive.
  }

  installManualAnswerCapture();
}

/** Silence only the stale-context error Chrome throws after an extension reload. */
function installInvalidationGuard(): void {
  const isInvalidation = (value: unknown): boolean =>
    value instanceof Error && /extension context invalidated/i.test(value.message);

  window.addEventListener('error', (event) => {
    if (isInvalidation(event.error)) event.preventDefault();
  });
  window.addEventListener('unhandledrejection', (event) => {
    if (isInvalidation(event.reason)) event.preventDefault();
  });
}

async function handleMessage(message: unknown) {
  if (!message || typeof message !== 'object' || !('type' in message)) return undefined;
  const type = String((message as { type: unknown }).type);

  if (type === 'JAA_FILL') {
    const request = message as FillRequest;
    return autofillPage(request.profile, request.includeResume, { onlyEmpty: request.onlyEmpty });
  }
  if (type === 'JAA_APPLY_FIELDS') {
    const request = message as ApplyFieldsRequest;
    return { results: await applyValueEdits(request.edits ?? []) };
  }
  if (type === 'JAA_TOAST') {
    const summary = (message as { summary?: FillToastSummary }).summary;
    if (summary) showFillToast(summary);
    return true;
  }
  if (type === 'JAA_CLEAR') {
    clearHighlights();
    return true;
  }
  return undefined;
}

const editTimers = new WeakMap<HTMLElement, number>();

/** Tag a field the moment it receives focus so answers typed before any Fill are also remembered. */
function tagFocusedField(event: FocusEvent): void {
  const element = event.target;
  if (!(element instanceof HTMLElement) || element.dataset.jaaFieldId) return;
  const root = element.getRootNode();
  if (!(root instanceof Document || root instanceof ShadowRoot)) return;
  const field = detectFields(root).find((candidate) => candidate.element === element);
  if (!field) return;
  element.dataset.jaaFieldId = field.id;
  element.dataset.jaaLabel = field.label;
  element.dataset.jaaKind = field.kind;
}

/** Remember answers the user types or changes so later forms can reuse them. */
function installManualAnswerCapture(): void {
  document.addEventListener('focusin', tagFocusedField, true);
  const capture = (event: Event) => {
    const element = event.target;
    if (!(element instanceof HTMLElement) || !element.dataset.jaaFieldId) return;
    const label = element.dataset.jaaLabel ?? '';
    const kind = (element.dataset.jaaKind ?? 'text') as FieldKind;
    if (!isQuestionLike(label, kind) || isSensitiveQuestion(label)) return;
    if (Date.now() - Number(element.dataset.jaaAutoFilledAt ?? 0) < 1500) return;
    const answer = readValue(element, kind);
    if (!answer || answer.length > 1000) return;

    const previous = editTimers.get(element);
    if (previous) window.clearTimeout(previous);
    editTimers.set(element, window.setTimeout(() => {
      void safeRuntimeSend({
        type: 'JAA_REMEMBER_ANSWER',
        input: { label, answer, kind, source: 'manual' },
      });
    }, 800));
  };
  document.addEventListener('input', capture, true);
  document.addEventListener('change', capture, true);
}
