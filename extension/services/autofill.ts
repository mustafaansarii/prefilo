import { isQuestionLike, isSensitiveQuestion, normalizeQuestion, questionSimilarity } from './answer-history';
import { sourceFromReason } from './application-history';
import { chooseOption, coerceValue, experienceSlots, isPlaceholderOption, matchField, pickAiOption, type FieldMatch } from './field-matcher';
import { isNeverAi, isNeverFill } from './sensitive';
import { applyCheckboxGroup, formatGroupValue, GROUP_SEPARATOR, parseGroupValue } from './checkbox-group';
import { readJobContext } from './job-context';
import { showFillStarted } from './toast';
import { comboBoxOptionNodes, comboBoxOptions, detectFields, readPageText, readValue } from './form-detector';
import type {
  AiAnswersResponse, AiField, DetectedField, FieldEdit, FillReport, FillResultField, FormChecks, FormIssue, JobContext,
} from '../types/form';
import type { AnswerRecord, Profile } from '../types/profile';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const YES = new Set(['yes', 'y', 'true', 'agree', 'i agree', 'authorized', 'eligible']);
const NO = new Set(['no', 'n', 'false', 'not authorized', 'not eligible']);

export interface AutofillOptions {
  /** Auto-fill must not overwrite values the page or the user already entered. */
  onlyEmpty?: boolean;
}

/** Fill matching fields, verify the page accepted each value, and report everything. */
export async function autofillPage(
  profile: Profile,
  includeResume: boolean,
  options: AutofillOptions = {},
): Promise<FillReport> {
  const allFields = detectFields();
  // In auto mode, decide up front which fields are already answered. This keeps
  // AI and matcher work away from values the user or the portal supplied.
  const skippedExisting = options.onlyEmpty ? allFields.filter(hasExistingValue) : [];
  const fields = options.onlyEmpty ? allFields.filter((field) => !hasExistingValue(field)) : allFields;
  const job = readJobContext();
  const pageText = readPageText();
  const results: FillResultField[] = skippedExisting.map((field) => {
    highlight(field, 'skipped');
    return toResult(
      field,
      'skipped',
      readValue(field.element, field.kind),
      'Already has a value — auto-fill left it untouched.',
    );
  });
  const [resume, useAi, answers] = await Promise.all([
    includeResume ? getResumeFile() : Promise.resolve(null),
    isAiEnabled(),
    getSavedAnswers(),
  ]);
  const pending: DetectedField[] = [];
  const hints = new Map<string, string>();
  // Numbered from the whole page, so a field skipped as already filled still counts.
  const slots = experienceSlots(allFields);
  // Dropdown options are only known once the list has opened; load them before matching.
  await primeComboBoxOptions(fields);

  // Acknowledge the fill once, when the top page gets its first value. The
  // background worker shows the result for all frames when everything is done.
  let announced = false;
  const announceStart = () => {
    if (announced || typeof window === 'undefined' || window.top !== window) return;
    if (!results.some((result) => result.status === 'filled')) return;
    announced = true;
    showFillStarted();
  };

  for (const field of fields) {
    const match = keepManualIfReserved(field, chooseMatch(field, matchField(field, profile, includeResume, slots.get(field.id)), answers));
    if (shouldAskAi(match, field, useAi)) {
      pending.push(field);
      hints.set(field.id, match.reason);
      continue;
    }
    await fillOne(field, match, resume, results, options.onlyEmpty);
    announceStart();
  }

  if (pending.length) {
    await primeComboBoxOptions(pending);
    const ai = await requestAiAnswers(profile, pending.map((field) => toAiField(field, hints.get(field.id))), job, pageText);
    for (const field of pending) {
      await fillOne(field, aiMatch(field, ai.answers[field.id] ?? '', ai.error, ai.estimated?.includes(field.id)), resume, results, options.onlyEmpty);
      announceStart();
    }
  }

  await watchForNewFields(fields, profile, includeResume, resume, useAi, answers, job, pageText, results, options.onlyEmpty);

  const order = new Map(allFields.map((field, index) => [field.id, index]));
  results.sort((a, b) => (order.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (order.get(b.id) ?? Number.MAX_SAFE_INTEGER));

  return {
    url: location.href,
    title: document.title,
    at: new Date().toISOString(),
    job,
    fields: results,
    counts: {
      filled: results.filter((result) => result.status === 'filled').length,
      missing: results.filter((result) => result.status === 'missing').length,
      uncertain: results.filter((result) => result.status === 'uncertain').length,
      skipped: results.filter((result) => result.status === 'skipped').length,
    },
    checks: buildFormChecks(fields, results),
  };
}

/**
 * Apply assistant-proposed edits one field at a time. The caller validates the
 * field IDs against an existing fill report; this second guard works from the
 * live DOM so a stale or injected edit can never reach a reserved field.
 */
export async function applyValueEdits(edits: FieldEdit[]): Promise<FillResultField[]> {
  const fields = detectFields();
  const results: FillResultField[] = [];
  for (const edit of edits.slice(0, 12)) {
    const field = fields.find((candidate) => candidate.id === edit.id);
    if (!field || !field.element.isConnected) continue;
    const label = field.label || field.name || field.placeholder;
    if (field.kind === 'file' || isNeverAi(`${label} ${field.context}`)) {
      results.push(toResult(field, 'skipped', '', 'This field is reserved for manual entry.'));
      continue;
    }
    const value = String(edit.value ?? '').slice(0, 5000);
    const match: FieldMatch = {
      value,
      status: 'filled',
      confidence: 1,
      reason: 'AI assistant applied your requested change — review before submitting.',
    };
    await fillOne(field, match, null, results);
  }
  return results;
}

async function fillOne(
  field: DetectedField,
  match: FieldMatch,
  resume: File | null,
  results: FillResultField[],
  onlyEmpty = false,
): Promise<void> {
  if (!field.element.isConnected) {
    results.push(toResult(field, 'uncertain', '', 'The page re-rendered this field before it could be filled — fill again.'));
    return;
  }
  if (match.status === 'skipped') {
    results.push(toResult(field, 'skipped', '', match.reason));
    highlight(field, 'skipped');
    return;
  }
  if (onlyEmpty && hasExistingValue(field)) {
    results.push(toResult(field, 'skipped', readValue(field.element, field.kind), 'Already has a value — auto-fill left it untouched.'));
    highlight(field, 'skipped');
    return;
  }
  if (match.status !== 'filled' || match.value === null) {
    results.push(toResult(field, match.status, '', match.reason));
    highlight(field, match.status);
    return;
  }

  let accepted = false;
  let reason = match.reason;
  if (match.value === '__RESUME__') {
    if (resume) {
      accepted = await setFile(field, resume);
      reason = accepted ? `Uploaded ${resume.name}.` : 'File input did not keep the resume — attach it manually.';
    } else {
      reason = 'No CV is stored yet — upload one in the Dashboard.';
    }
  } else {
    if (field.kind === 'select') refreshSelectOptions(field);
    const value = coerceValue(field, match.value);
    try {
      accepted = await setAndVerify(field, value);
      if (!accepted) reason = 'Field did not keep the value — check it manually.';
    } catch (error) {
      reason = `Could not fill this field: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  if (accepted) {
    // Portals often validate on blur, after setAndVerify has already passed.
    blurField(field);
    await wait(120);
    if (browserValidationMessage(field)) {
      accepted = false;
      reason = 'The page rejected this value after review — check it manually.';
    }
  }
  const result = toResult(field, accepted ? 'filled' : 'uncertain', accepted ? String(match.value) : '', reason);
  if (accepted) field.element.dataset.jaaAutoFilledAt = String(Date.now());
  results.push(result);
  highlight(field, result.status);
  // Estimated AI values are filled but outlined amber so they stand out.
  if (accepted && reason.startsWith(ESTIMATED_NOTE)) field.element.dataset.jaaReview = 'uncertain';
}

/** A real answer already on the page, not a prompt or an empty placeholder. */
export function hasExistingValue(field: DetectedField): boolean {
  if (field.kind === 'file') {
    // An empty resume input is exactly what auto-fill should populate. The
    // input's `value` is intentionally hidden, so inspect `files` instead.
    const input = field.element as HTMLInputElement;
    return Boolean(input.files?.length);
  }
  const value = readValue(field.element, field.kind).trim();
  if (!value) return false;
  if (field.kind === 'checkbox') return value === 'true';
  if (field.kind === 'checkboxgroup') return parseGroupValue(value).length > 0;
  if (field.kind === 'select' && field.element instanceof HTMLSelectElement) {
    const selected = Array.from(field.element.options).find((option) => option.selected);
    const label = selected?.text ?? selected?.textContent ?? '';
    return Boolean(value) && !isPlaceholderOption(label) && !isPlaceholderOption(value);
  }
  if (field.kind === 'combobox' || field.kind === 'radio') {
    return !isPlaceholderOption(value);
  }
  // Some forms ship prompt text as the value ("Enter your email"). Treat that
  // as empty, but keep values that look like real data.
  return !isPlaceholderOption(value)
    && !/^(?:enter|type|your|e\.g\.?|example|search|write)\b/i.test(value);
}

/** Re-read a native select right before filling; dependent options may have loaded. */
function refreshSelectOptions(field: DetectedField): void {
  if (!(field.element instanceof HTMLSelectElement)) return;
  field.options = [...field.element.options]
    .map((option) => ({ value: option.value, label: cleanText(option.text) }))
    .filter((option) => option.value || option.label);
}

/**
 * Country → State/Time Zone options often arrive after the parent select
 * changes. Give a dependent select a short chance to populate before deciding
 * the value is rejected.
 */
async function waitForSelectOptions(field: DetectedField, wanted: string): Promise<void> {
  if (!(field.element instanceof HTMLSelectElement)) return;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    refreshSelectOptions(field);
    if (field.options.some((option) => option.value === wanted) || chooseOption(field.options, wanted)) return;
    await wait(150);
  }
}

/** Trigger portal validation handlers that listen for blur/focusout. */
function blurField(field: DetectedField): void {
  const element = field.element;
  element.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
  element.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  element.blur?.();
}

function toResult(
  field: DetectedField,
  status: FillResultField['status'],
  value: string,
  reason: string,
): FillResultField {
  return {
    id: field.id,
    label: field.label || field.name || `${field.kind} field`,
    kind: field.kind,
    status,
    value,
    reason,
    source: sourceFromReason(reason),
    ...(field.options.length ? { options: field.options } : {}),
  };
}

function chooseMatch(field: DetectedField, match: FieldMatch, answers: AnswerRecord[]): FieldMatch {
  if (match.status === 'skipped') return match;
  const remembered = rememberedMatch(field, answers);
  // A confirmed local answer outranks a low-confidence guess, including the
  // generated client-experience answer the user may have edited before.
  if (remembered && (match.status !== 'filled' || match.confidence < 1)) return remembered;
  return match;
}

function rememberedMatch(field: DetectedField, answers: AnswerRecord[]): FieldMatch | null {
  if (field.kind === 'checkboxgroup') return null;
  const label = field.label || field.name || field.placeholder;
  if (!label || !isQuestionLike(label, field.kind) || isSensitiveQuestion(label)) return null;
  const normalized = normalizeQuestion(label);
  let best: AnswerRecord | null = null;
  let bestScore = 0;
  for (const item of answers) {
    const score = item.question === normalized ? 1 : questionSimilarity(normalized, item.question);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }
  if (!best || bestScore < 0.8) return null;

  let value: string | boolean = best.answer;
  if (field.kind === 'select' || field.kind === 'radio' || field.kind === 'combobox') {
    const option = chooseOption(field.options, best.answer);
    if (!option) return null;
    value = option.value;
  } else if (field.kind === 'checkbox') {
    const lower = best.answer.trim().toLowerCase();
    if (YES.has(lower)) value = true;
    else if (NO.has(lower)) value = false;
    else return null;
  } else {
    value = coerceValue(field, best.answer);
  }

  return {
    value,
    confidence: 0.9,
    status: 'filled',
    reason: `Reused your previous answer to a similar question (used ${best.uses}×).`,
  };
}

async function getSavedAnswers(): Promise<AnswerRecord[]> {
  try {
    const response = await browser.runtime.sendMessage({ type: 'JAA_GET_ANSWERS' }) as AnswerRecord[] | null;
    return response ?? [];
  } catch {
    return [];
  }
}

async function setAndVerify(field: DetectedField, value: string | boolean): Promise<boolean> {
  for (const candidate of valueCandidates(field, value)) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      clearInvalidState(field);
      if (field.kind === 'select') await waitForSelectOptions(field, String(candidate));
      if (field.kind === 'combobox') {
        // Custom dropdowns keep typed text even when no option was chosen, so a
        // typed value must not count as filled.
        const chosen = await applyCombobox(field, String(candidate));
        if (!chosen) {
          field.element.focus();
          continue;
        }
      } else {
        applyValue(field, candidate);
      }
      await wait(attempt === 0 ? 100 : 200);
      if (verify(field, candidate)) return true;
      field.element.focus();
    }
  }
  // Masked inputs (phone, date, salary) and some React widgets ignore a
  // programmatic value but accept real keystrokes. Type the first candidate
  // character by character as a last resort.
  if (typeable(field) && typeof value === 'string') {
    clearInvalidState(field);
    await typeLikeUser(field.element as HTMLInputElement | HTMLTextAreaElement, value);
    await wait(150);
    if (verify(field, value)) return true;
  }
  return false;
}

const TYPEABLE = new Set(['text', 'email', 'tel', 'url', 'number', 'date', 'textarea']);

function typeable(field: DetectedField): boolean {
  return TYPEABLE.has(field.kind)
    && (field.element instanceof HTMLInputElement || field.element instanceof HTMLTextAreaElement);
}

/** Clear the field, then send keydown/beforeinput/input/keyup per character. */
export async function typeLikeUser(element: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  element.focus();
  setter?.call(element, '');
  element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  // Long answers are typed in chunks so a 2,000-character essay stays fast.
  const step = text.length > 200 ? 40 : 1;
  for (let index = 0; index < text.length; index += step) {
    const chunk = text.slice(index, index + step);
    const key = chunk.length === 1 ? chunk : 'Unidentified';
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    element.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: chunk }));
    setter?.call(element, element.value + chunk);
    element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: chunk }));
    element.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    if (step === 1 && index % 8 === 7) await wait(5);
  }
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Remove stale validation left by an earlier rejected attempt before retrying. */
function clearInvalidState(field: DetectedField): void {
  field.element.removeAttribute('aria-invalid');
  const wrapper = field.element.closest<HTMLElement>('.form-group, .field, [role="group"], li');
  wrapper?.removeAttribute('aria-invalid');
}

function valueCandidates(field: DetectedField, value: string | boolean): Array<string | boolean> {
  if (typeof value === 'boolean' || ['checkbox', 'checkboxgroup', 'radio', 'select', 'combobox', 'file', 'number', 'date', 'url'].includes(field.kind)) return [value];
  const base = String(value).trim();
  if (dateLike(field)) {
    const candidates: string[] = [base];
    const ym = base.match(/^(\d{4})-(\d{1,2})$/);
    const year = base.match(/^(\d{4})$/);
    if (ym) {
      candidates.push(`${ym[1]}-${ym[2]!.padStart(2, '0')}-01`, `${ym[2]}/01/${ym[1]}`, `01/${ym[2]}/${ym[1]}`);
    }
    if (year) candidates.push(`${year[1]}-01-01`, `01/01/${year[1]}`);
    if (/^(?:present|current|now)$/i.test(base)) candidates.unshift('');
    return [...new Set(candidates)];
  }
  if (!phoneish(field)) return [base];
  const digits = base.replace(/\D/g, '');
  const local = digits.length > 10 && digits.startsWith('91') ? digits.slice(2) : digits;
  return [...new Set([base, digits, local, `+${digits}`])];
}

function dateLike(field: DetectedField): boolean {
  return /\b(from date|to date|end date|start date|date)\b/i.test(
    [field.label, field.name, field.placeholder].join(' '),
  );
}

/**
 * Workday-style widgets render their options only after a click. Open each
 * empty custom select once before asking AI, so the answer is chosen from the
 * real list instead of free text. This only runs on an explicit fill.
 */
async function primeComboBoxOptions(fields: DetectedField[]): Promise<void> {
  for (const field of fields) {
    if (field.kind !== 'combobox' || field.options.length || !field.element.isConnected) continue;
    const element = field.element;
    try {
      firePointer(element, 'mousedown');
      firePointer(element, 'mouseup');
      firePointer(element, 'click');
      const trigger = element.closest<HTMLElement>('[role="combobox"], [aria-haspopup="listbox"]')
        ?.querySelector<HTMLElement>('button, [aria-haspopup="listbox"]');
      if (trigger && trigger !== element) {
        firePointer(trigger, 'mousedown');
        firePointer(trigger, 'mouseup');
        firePointer(trigger, 'click');
      }
      await wait(160);
      const options = comboBoxOptions(element);
      if (options.length) field.options = options;
    } catch {
      // A stubborn widget must never block the rest of the form.
    } finally {
      closeCombobox(element);
      await wait(40);
    }
  }
}

/** Drive ARIA/custom selects with the pointer/keyboard sequence their widgets expect. */
/** Returns true only when a real option was chosen; typed text alone does not count. */
async function applyCombobox(field: DetectedField, value: string | boolean): Promise<boolean> {
  const element = field.element;
  // The matcher hands back an option's internal value (on Greenhouse an element ID
  // such as react-select-…-option-1). Type the visible label, never the ID.
  const wanted = field.options.find((option) => option.value === String(value))?.label ?? String(value);

  try {
    // Open the widget first: custom portals (SuccessFactors, Workday) render
    // their option list only after a real pointer/click sequence.
    firePointer(element, 'mousedown');
    firePointer(element, 'mouseup');
    firePointer(element, 'click');
    const trigger = element.closest<HTMLElement>('[role="combobox"], [aria-haspopup="listbox"]')
      ?.querySelector<HTMLElement>('button, [aria-haspopup="listbox"]');
    if (trigger && trigger !== element) {
      firePointer(trigger, 'mousedown');
      firePointer(trigger, 'mouseup');
      firePointer(trigger, 'click');
    }
    await wait(180);

    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(element, wanted);
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: wanted }));
      await wait(180);
    }

    // Re-read options after opening/typing, but only from this widget. Old code
    // grabbed the first listbox on the page and reused the previous question's
    // options (e.g. Gender getting Sexual-orientation choices).
    const fresh = comboBoxOptions(element);
    if (fresh.length) field.options = fresh;
    const picked = fresh.length ? (chooseOption(fresh, wanted) ?? pickAiOption(fresh, wanted)) : null;
    const wantedLabel = picked?.label ?? wanted;
    const target = picked ? findOption(element, wantedLabel, picked.value) : null;
    if (target) {
      firePointer(target, 'mousedown');
      firePointer(target, 'mouseup');
      firePointer(target, 'click');
      await wait(150);
      return true;
    }

    // Keyboard fallback for virtualised lists that render options after filtering.
    for (let index = 0; index < 8; index += 1) {
      element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      const active = element.getAttribute('aria-activedescendant');
      const current = active ? byId(element.getRootNode() as ParentNode, active) : null;
      if (current && cleanText(current.textContent) === wantedLabel) {
        element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await wait(120);
        return true;
      }
    }
    return false;
  } finally {
    // Always close the dropdown. A still-open portal is what leaked options
    // from one field into the next during the same fill run.
    closeCombobox(element);
  }
}

function closeCombobox(element: HTMLElement): void {
  const combobox = element.closest<HTMLElement>('[role="combobox"], [aria-haspopup="listbox"]') ?? element;
  combobox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  element.dispatchEvent(new FocusEvent('blur', { bubbles: true }));
}

function firePointer(element: HTMLElement, type: 'mousedown' | 'mouseup' | 'click'): void {
  element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
}

function findOption(element: HTMLElement, label: string, value: string): HTMLElement | null {
  const options = comboBoxOptionNodes(element).filter((option) => option.localName !== 'option');
  return options.find((option) => cleanText(option.textContent) === label)
    ?? options.find((option) => (option.getAttribute('data-value') ?? option.id) === value)
    ?? null;
}

function byId(root: ParentNode, id: string): HTMLElement | null {
  const scope = root as ParentNode & { getElementById?: (value: string) => Element | null };
  const owner = typeof Document !== 'undefined' && root instanceof Document ? root : root.ownerDocument;
  return (scope.getElementById?.(id) ?? owner?.getElementById(id) ?? null) as HTMLElement | null;
}

function cleanText(value: string | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function applyValue(field: DetectedField, value: string | boolean): void {
  const element = field.element;
  const fire = (type: string, target: HTMLElement = element) => target.dispatchEvent(new Event(type, { bubbles: true }));

  if (field.kind === 'checkbox') {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set;
    setter?.call(element, Boolean(value));
    fire('input');
    fire('change');
    return;
  }
  if (field.kind === 'radio') {
    applyRadio(field, value);
    return;
  }
  if (field.kind === 'checkboxgroup') {
    if (element instanceof HTMLInputElement) applyCheckboxGroup(element, parseGroupValue(value));
    return;
  }
  if (field.kind === 'select') {
    if (value === '') return;
    // Dependent selects (Country → State) can change options after detection,
    // and AI may answer with a label while the option value is a code.
    const option = chooseOption(field.options, String(value));
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
    setter?.call(element, option?.value ?? String(value));
    fire('input');
    fire('change');
    return;
  }
  if (field.kind === 'contenteditable') {
    const text = String(value);
    element.focus();
    const selection = element.ownerDocument.getSelection();
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    selection?.removeAllRanges();
    selection?.addRange(range);
    const inserted = element.ownerDocument.execCommand?.('insertText', false, text);
    if (!inserted) {
      element.textContent = text;
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    }
    fire('change');
    return;
  }

  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  setter?.call(element, String(value));
  element.dispatchEvent(new InputEvent('input', { bubbles: true, data: String(value) }));
  fire('change');
}

function applyRadio(field: DetectedField, value: string | boolean): void {
  if (!(field.element instanceof HTMLInputElement)) return;
  const radios = radioGroup(field.element);
  const wanted = typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
  const selectedOption = chooseOption(field.options, wanted);
  const wantedValue = selectedOption?.value ?? wanted;
  const target = radios.find((radio) => radio.value === wantedValue || radio.value.toLowerCase() === wantedValue.toLowerCase());
  if (!target) return;

  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set;
  for (const radio of radios) setter?.call(radio, radio === target);
  for (const radio of radios) {
    radio.dispatchEvent(new Event('input', { bubbles: true }));
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

function radioGroup(element: HTMLInputElement): HTMLInputElement[] {
  if (!element.name) return [element];
  const scope: ParentNode = element.closest('fieldset, [role="radiogroup"], form, .form-group, .field')
    ?? (element.getRootNode() as ParentNode);
  const radios = [...scope.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    .filter((radio) => radio.name === element.name);
  return radios.includes(element) ? radios : [element, ...radios];
}

function verify(field: DetectedField, value: string | boolean): boolean {
  // A widget can hold our typed text in the DOM but still reject it in its own
  // state. Never report that as a successful fill.
  if (browserValidationMessage(field)) return false;
  const actual = readValue(field.element, field.kind);
  if (field.kind === 'checkbox') return actual === String(Boolean(value));
  if (field.kind === 'checkboxgroup') {
    // Every requested, non-consent option must now be ticked.
    const ticked = new Set(parseGroupValue(actual));
    const labels = new Map(field.options.map((option) => [option.value, option.label]));
    const wanted = parseGroupValue(value).filter((item) => !isNeverFill(labels.get(item) ?? item));
    return wanted.length > 0 && wanted.every((item) => ticked.has(item));
  }
  if (field.kind === 'select' || field.kind === 'radio' || field.kind === 'combobox') {
    const option = field.options.find((item) => item.value === String(value));
    return equivalent(field, String(value), actual) || Boolean(option && equivalent(field, option.label, actual));
  }
  return equivalent(field, String(value), actual);
}

function equivalent(field: DetectedField, expected: string, actual: string): boolean {
  if (expected.trim() === actual.trim()) return true;
  if (!phoneish(field)) return false;
  const digits = (value: string) => value.replace(/\D/g, '');
  const local = (value: string) => (value.length > 10 && value.startsWith('91') ? value.slice(2) : value);
  const a = digits(expected);
  const b = digits(actual);
  return Boolean(a && b && (a === b || local(a) === local(b)));
}

function phoneish(field: DetectedField): boolean {
  return /\b(phone|mobile|telephone|contact number|cell number)\b/i.test([field.label, field.name, field.placeholder].join(' '));
}

async function setFile(field: DetectedField, file: File): Promise<boolean> {
  if (!(field.element instanceof HTMLInputElement) || field.element.type !== 'file') return false;
  const input = field.element;
  if (!acceptsFile(input.accept, file)) return false;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'files')?.set;
    if (setter) setter.call(input, transfer.files);
    else input.files = transfer.files;

    await wait(60 + attempt * 60);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    // Dropzone widgets often listen for drop instead of change.
    if (typeof DragEvent !== 'undefined') {
      input.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
    }
    await wait(120 + attempt * 80);

    if (input.files?.[0]?.name === file.name) return true;
  }
  return false;
}

function acceptsFile(accept: string, file: File): boolean {
  const patterns = accept.split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (!patterns.length || patterns.includes('*/*')) return true;
  return patterns.some((pattern) => {
    if (pattern.startsWith('.')) return file.name.toLowerCase().endsWith(pattern);
    if (pattern.endsWith('/*')) return file.type.startsWith(pattern.slice(0, -1));
    return pattern === file.type;
  });
}

async function getResumeFile(): Promise<File | null> {
  try {
    const response = await browser.runtime.sendMessage({ type: 'JAA_GET_RESUME' }) as {
      name: string; mimeType: string; bytes: number[];
    } | null;
    if (!response?.bytes?.length) return null;
    return new File([new Uint8Array(response.bytes)], response.name, { type: response.mimeType || 'application/pdf' });
  } catch {
    return null;
  }
}

async function isAiEnabled(): Promise<boolean> {
  try {
    const response = await browser.runtime.sendMessage({ type: 'JAA_AI_STATUS' }) as { enabled?: boolean } | null;
    return Boolean(response?.enabled);
  } catch {
    return false;
  }
}

/** Make deliberately skipped legal/identity questions explicit in the report. */
function keepManualIfReserved(field: DetectedField, match: FieldMatch): FieldMatch {
  if (match.status === 'skipped' || match.status === 'filled' || aiSafe(field, match.reason)) return match;
  return {
    value: null,
    confidence: 0,
    status: 'skipped',
    reason: 'Kept manual — legal, identity or protected-category questions are never filled by this extension.',
  };
}

function shouldAskAi(match: FieldMatch, field: DetectedField, useAi: boolean): boolean {
  // Both "uncertain" and "missing" are unanswered by the deterministic
  // matcher. Missing values must reach AI too, otherwise fields like salary
  // expectations or open yes/no questions never get a chance.
  return useAi && (match.status === 'uncertain' || match.status === 'missing') && aiSafe(field, match.reason);
}

function aiSafe(field: DetectedField, hint = ''): boolean {
  const text = [field.label, field.name, field.placeholder, field.context, hint].join(' ').toLowerCase();
  return !isNeverAi(text);
}

function toAiField(field: DetectedField, hint?: string): AiField {
  return {
    id: field.id,
    label: field.label || field.name || `${field.kind} field`,
    kind: field.kind,
    context: field.context,
    hint,
    options: field.options,
  };
}

async function requestAiAnswers(
  profile: Profile, fields: AiField[], job: JobContext, pageText?: string,
): Promise<AiAnswersResponse> {
  try {
    const response = await browser.runtime.sendMessage(
      { type: 'JAA_AI_ANSWERS', fields, job, pageText } satisfies import('../types/form').AiAnswersRequest,
    ) as AiAnswersResponse | null;
    if (!response) return { answers: {}, error: 'AI provider did not respond.' };
    const missed = fields.filter((field) => !response.answers[field.id]).length;
    const error = response.error ?? (missed
      ? `AI answered ${fields.length - missed} of ${fields.length} fields; the rest need review.`
      : undefined);
    return { ...response, error };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { answers: {}, error: `Could not reach the AI provider: ${message}.` };
  }
}

export const ESTIMATED_NOTE = 'AI estimated this — it is not in your profile. Double-check it.';

function aiMatch(field: DetectedField, answer: string, aiError?: string, estimated = false): FieldMatch {
  const match = decideAiMatch(field, answer, aiError);
  if (!estimated || match.status !== 'filled') return match;
  return { ...match, confidence: Math.min(match.confidence, 0.6), reason: `${ESTIMATED_NOTE} ${match.reason}` };
}

function decideAiMatch(field: DetectedField, answer: string, aiError?: string): FieldMatch {
  const detail = aiError ? ` ${aiError.replace(/\s+/g, ' ').slice(0, 180)}` : '';
  const value = answer.trim().replace(/^["']|["']$/g, '');
  const rejected = /^(?:not in profile|not specified|insufficient|unknown|i don't know|cannot determine|unable to determine|no answer)$/i.test(value);
  if (!value || rejected) {
    return { value: null, confidence: 0, status: 'uncertain', reason: `AI could not decide an answer — review manually.${detail}` };
  }
  if (field.kind === 'checkboxgroup') {
    const picked = splitMulti(value)
      .map((part) => chooseOption(field.options, part) ?? field.options.find((option) => option.value === part) ?? null)
      .filter((option): option is NonNullable<typeof option> => Boolean(option))
      .filter((option) => !isNeverFill(option.label));
    if (!picked.length) {
      return { value: null, confidence: 0, status: 'uncertain', reason: `AI did not pick any valid option — review manually.${detail}` };
    }
    return {
      value: formatGroupValue(picked.map((option) => option.value)),
      confidence: 0.8,
      status: 'filled',
      reason: `AI selected ${picked.map((option) => `"${option.label}"`).join(', ')} — review before submitting.`,
    };
  }
  if (field.kind === 'select' || field.kind === 'radio' || field.kind === 'combobox') {
    // Decide an actual option even when the profile does not state the answer.
    const option = pickAiOption(field.options, value);
    if (!option && field.kind === 'combobox') {
      // Custom widgets (e.g. Workday) hide their options until opened. Type
      // the AI's decision into the combobox instead of discarding it.
      return {
        value: coerceValue(field, value.slice(0, 500)),
        confidence: 0.6,
        status: 'filled',
        reason: `AI decided "${value}" — review before submitting (options were not exposed on the page).${detail}`,
      };
    }
    if (!option) {
      return { value: null, confidence: 0, status: 'uncertain', reason: `No usable option exists for this question — review manually.${detail}` };
    }
    return {
      value: option.value,
      confidence: 0.8,
      status: 'filled',
      reason: `AI chose "${option.label}" from the available options — review before submitting.`,
    };
  }
  if (field.kind === 'checkbox') {
    const lower = value.toLowerCase();
    if (YES.has(lower)) return { value: true, confidence: 0.8, status: 'filled', reason: 'AI decided yes — review before submitting.' };
    if (NO.has(lower)) return { value: false, confidence: 0.8, status: 'filled', reason: 'AI decided no — review before submitting.' };
    return { value: null, confidence: 0, status: 'uncertain', reason: `AI answer was not yes/no — review manually.${detail}` };
  }
  const limit = field.kind === 'textarea' || field.kind === 'contenteditable' ? 2000 : 500;
  return {
    value: coerceValue(field, value.slice(0, limit)),
    confidence: 0.8,
    status: 'filled',
    reason: 'AI drafted an answer from the current application context — review before submitting.',
  };
}

/** Split an AI multi-select answer: "a||b", JSON array text, or comma/semicolon/newline lists. */
export function splitMulti(value: string): string[] {
  const text = value.trim();
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (Array.isArray(parsed)) return parsed.map((item) => String(item).trim()).filter(Boolean);
    } catch {
      // fall through to delimiter splitting
    }
  }
  const separator = text.includes(GROUP_SEPARATOR) ? GROUP_SEPARATOR : /[;\n]|,(?![^()]*\))/;
  return text.split(separator).map((part) => part.trim()).filter(Boolean);
}

async function watchForNewFields(
  fields: DetectedField[],
  profile: Profile,
  includeResume: boolean,
  resume: File | null,
  useAi: boolean,
  answers: AnswerRecord[],
  job: JobContext,
  pageText: string,
  results: FillResultField[],
  onlyEmpty = false,
): Promise<void> {
  const seen = new Set(fields.map((field) => field.id));
  const startUrl = location.href;
  let changed = false;
  let userInteracted = false;
  const onUser = () => { userInteracted = true; };
  document.addEventListener('pointerdown', onUser, true);
  document.addEventListener('keydown', onUser, true);

  const observer = new MutationObserver(() => { changed = true; });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });

  const deadline = Date.now() + 4000;
  while (Date.now() < deadline && !userInteracted && location.href === startUrl
    && results.filter((result) => result.status === 'filled').length < 60) {
    await wait(300);
    if (!changed) continue;
    changed = false;
    const fresh = detectFields().filter((field) => !seen.has(field.id));
    for (const field of fresh) {
      seen.add(field.id);
      fields.push(field);
    }
    if (!fresh.length) continue;
    await primeComboBoxOptions(fresh);

    const pending: DetectedField[] = [];
    const freshHints = new Map<string, string>();
    for (const field of fresh) {
      const match = keepManualIfReserved(field, chooseMatch(field, matchField(field, profile, includeResume, experienceSlots(detectFields()).get(field.id)), answers));
      if (shouldAskAi(match, field, useAi)) {
        pending.push(field);
        freshHints.set(field.id, match.reason);
        continue;
      }
      if (match.status !== 'filled' || match.value === null || match.confidence < 0.8) continue;
      await fillOne(field, match, resume, results, onlyEmpty);
    }
    if (pending.length) {
      await primeComboBoxOptions(pending);
      const ai = await requestAiAnswers(profile, pending.map((field) => toAiField(field, freshHints.get(field.id))), job, pageText);
      for (const field of pending) {
        await fillOne(field, aiMatch(field, ai.answers[field.id] ?? '', ai.error, ai.estimated?.includes(field.id)), resume, results, onlyEmpty);
      }
    }
  }
  observer.disconnect();
  document.removeEventListener('pointerdown', onUser, true);
  document.removeEventListener('keydown', onUser, true);
}

/** Diagnose anything that would stop a manual submission, without clicking Submit. */
export function buildFormChecks(fields: DetectedField[], results: FillResultField[]): FormChecks {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const issues: FormIssue[] = [];

  for (const result of results) {
    const field = byId.get(result.id);
    if (result.status !== 'filled') {
      const existing = field ? readValue(field.element, field.kind).trim() : '';
      // "— Make a Selection —" / "Select One" are empty placeholders, not answers.
      if (existing && existing !== 'false' && !isPlaceholderOption(existing)) {
        issues.push({
          fieldId: result.id,
          label: result.label,
          severity: 'warning',
          message: `Already has a value (${existing.slice(0, 40)}) — confirm it is correct.`,
        });
      } else {
        issues.push({
          fieldId: result.id,
          label: result.label,
          severity: field?.required ? 'blocking' : 'warning',
          message: result.reason,
        });
      }
      continue;
    }
    const invalid = browserValidationMessage(field);
    if (invalid) {
      issues.push({
        fieldId: result.id,
        label: result.label,
        severity: 'blocking',
        message: `The browser rejected this value: ${invalid}`,
      });
    }
  }

  if (!fields.length) {
    return { ready: true, issues: [], summary: 'No form fields were detected on this page.' };
  }
  const blocking = issues.filter((issue) => issue.severity === 'blocking').length;
  return {
    ready: blocking === 0,
    issues: issues.slice(0, 20),
    summary: blocking
      ? `${blocking} required field${blocking === 1 ? '' : 's'} still need attention before you submit.`
      : issues.length
        ? 'No blocking native-browser issues found. Review the warnings, then submit manually.'
        : 'No blocking native-browser issues found. Review the page, then submit manually.',
  };
}

function browserValidationMessage(field: DetectedField | undefined): string {
  if (!field) return '';
  const element = field.element;
  if (element.getAttribute('aria-invalid') === 'true' || element.closest('[aria-invalid="true"]')) {
    return 'The page marked this field as invalid.';
  }
  if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLSelectElement) && !(element instanceof HTMLTextAreaElement)) return '';
  return element.checkValidity() ? '' : element.validationMessage || 'Invalid value.';
}

const REVIEW_CSS = [
  '[data-jaa-review="filled"]{outline:2px solid #16a34a !important;outline-offset:2px}',
  '[data-jaa-review="missing"]{outline:2px solid #dc2626 !important;outline-offset:2px}',
  '[data-jaa-review="uncertain"]{outline:2px solid #f59e0b !important;outline-offset:2px}',
].join('\n');

function highlight(field: DetectedField, status: FillResultField['status']): void {
  if (status === 'skipped') return;
  field.element.dataset.jaaReview = status;
  const root = field.element.getRootNode();
  if (root instanceof ShadowRoot) {
    if (!root.getElementById('jaa-review-styles')) {
      const style = field.element.ownerDocument.createElement('style');
      style.id = 'jaa-review-styles';
      style.textContent = REVIEW_CSS;
      root.append(style);
    }
    return;
  }
  if (!document.getElementById('jaa-review-styles')) {
    const style = Object.assign(document.createElement('style'), { id: 'jaa-review-styles' });
    style.textContent = REVIEW_CSS;
    document.head.append(style);
  }
}

export function clearHighlights(): void {
  const roots: ParentNode[] = [document];
  roots.push(...[...document.querySelectorAll('*')].map((element) => element.shadowRoot).filter((root): root is ShadowRoot => Boolean(root)));
  for (const root of roots) {
    root.querySelectorAll?.('[data-jaa-review]').forEach((element) => element.removeAttribute('data-jaa-review'));
    root.querySelector?.('#jaa-review-styles')?.remove();
  }
}

