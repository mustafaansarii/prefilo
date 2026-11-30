import { isPlaceholderOption } from './placeholders';
import {
  checkboxGroupLabel, checkboxGroupMembers, checkboxGroupOptions, isGroupedCheckbox, readCheckboxGroup,
} from './checkbox-group';
import type { DetectedField, FieldKind } from '../types/form';

const FIELD_SELECTOR = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"]):not([type="file"])',
  'input[type="file"]',
  'select',
  'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="combobox"]',
  '[aria-haspopup="listbox"]',
].join(', ');

const NEGATIVE_FILE_WORDS = /cover\s*letter|transcript|portfolio|certificate|photo|image|head\s?shot/i;
const RESUME_WORDS = /resume|cv\b|curriculum\s*vitae/i;

/** Automation ids like `selectOneContainer` are technical, not human labels. */
const TECHNICAL_ATTRIBUTE = /(?:container|wrapper|component|input|button|dropdown|listbox|combobox|picker|formfield|selectone|multiselect|checkbox|radio|field-\d|automation|icims|rcf\d+)/i;
const UTILITY_HINT = /\butility\b|\bmenu button\b|\bglobal menu\b|\baccount menu\b/i;

/** Detect editable fields using labels, ARIA, placeholders, names, and nearby text. */
export function detectFields(root: ParentNode = document): DetectedField[] {
  const elements = collectElements(root);
  markResumeCandidates(elements);

  const visible = elements.filter((element) => isVisibleAndEditable(element));
  const seenRadioGroups = new Set<string>();
  const seenCheckboxes = new Set<HTMLElement>();

  return visible.flatMap((element, index) => {
    if (isRadio(element)) {
      const key = radioGroupKey(element);
      if (seenRadioGroups.has(key)) return [];
      seenRadioGroups.add(key);
    }
    const grouped = isGroupedCheckbox(element);
    if (grouped) {
      if (seenCheckboxes.has(element)) return [];
      for (const box of checkboxGroupMembers(element)) seenCheckboxes.add(box);
    }

    const id = (element.dataset.jaaFieldId ??= `jaa-field-${Date.now()}-${index}`);
    const kind: FieldKind = grouped ? 'checkboxgroup' : fieldKind(element);
    const label = isRadio(element)
      ? radioGroupLabel(element)
      : grouped ? (checkboxGroupLabel(element) || findLabel(element)) : findLabel(element);
    // A resolved label can still be a global utility menu; it is never a question.
    if (UTILITY_HINT.test(label)) return [];
    element.dataset.jaaLabel = label;
    element.dataset.jaaKind = kind;
    const input = element as HTMLInputElement;
    const select = element as HTMLSelectElement;
    return [{
      id,
      kind,
      label,
      name: element.getAttribute('name') ?? '',
      placeholder: element.getAttribute('placeholder') ?? '',
      context: findContext(element),
      required: isRequired(element),
      currentValue: readValue(element, kind),
      options: kind === 'select'
        ? [...select.options]
          .map((option) => ({ value: option.value, label: clean(option.text ?? option.textContent ?? '') }))
          .filter((option) => (option.value || option.label) && !isPlaceholderOption(option.label || option.value))
        : kind === 'radio'
          ? radioGroupOptions(element as HTMLInputElement)
          : kind === 'combobox'
            ? comboBoxOptions(element)
            : kind === 'checkboxgroup'
              ? checkboxGroupOptions(element as HTMLInputElement)
              : [],
      accept: kind === 'file' ? input.accept : '',
      element,
    }];
  });
}

/** Walk open shadow roots as well as the light DOM. Closed roots are inaccessible by design. */
function collectElements(root: ParentNode): HTMLElement[] {
  const found = [...root.querySelectorAll<HTMLElement>(FIELD_SELECTOR)];
  const hosts = [...root.querySelectorAll<HTMLElement>('*')].filter((element) => element.shadowRoot);
  for (const host of hosts) found.push(...collectElements(host.shadowRoot!));
  return [...new Set(found)];
}

function byId(root: ParentNode, id: string): HTMLElement | null {
  const scope = root as ParentNode & { getElementById?: (value: string) => Element | null };
  const owner = root instanceof Document || root instanceof ShadowRoot ? root : root.ownerDocument;
  return (scope.getElementById?.(id) ?? owner?.getElementById(id) ?? null) as HTMLElement | null;
}

function textOf(element: Element | null | undefined): string {
  if (!element) return '';
  return clean(element.textContent ?? '');
}

/** A <label> that wraps its control: the question is the text outside the control, not its options. */
function labelOwnText(label: HTMLLabelElement): string {
  if (!label.querySelector('select, textarea, [role="option"]')) return textOf(label);
  const clone = label.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('select, textarea, [role="option"]').forEach((child) => child.remove());
  return clean(clone.textContent ?? '');
}

function isRadio(element: HTMLElement): element is HTMLInputElement {
  return element instanceof HTMLInputElement && element.type === 'radio';
}

/** Scope a radio group to its form/fieldset/container, never the whole document. */
function radioScope(element: HTMLInputElement): ParentNode {
  return element.closest('fieldset, [role="radiogroup"], form, .form-group, .field')
    ?? (element.getRootNode() as ParentNode);
}

const radioScopeKeys = new WeakMap<object, string>();
let radioScopeCount = 0;

function radioGroupKey(element: HTMLInputElement): string {
  // Distinct containers can share a name and have no id/class; give each a stable identity.
  const scope = radioScope(element);
  let scopeKey = radioScopeKeys.get(scope);
  if (!scopeKey) {
    radioScopeCount += 1;
    scopeKey = `${scope instanceof Element ? scope.tagName.toLowerCase() : 'root'}-${radioScopeCount}`;
    radioScopeKeys.set(scope, scopeKey);
  }
  return `${scopeKey}:${element.name || element.id || 'anonymous'}`;
}

function sameGroupRadios(element: HTMLInputElement): HTMLInputElement[] {
  if (!element.name) return [element];
  const radios = [...radioScope(element).querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    .filter((radio) => radio.name === element.name);
  return radios.includes(element) ? radios : [element, ...radios];
}

function radioGroupOptions(element: HTMLInputElement): Array<{ value: string; label: string }> {
  return sameGroupRadios(element).map((radio) => ({
    value: radio.value,
    label: radioOptionLabel(radio) || radio.value,
  }));
}

function radioOptionLabel(radio: HTMLInputElement): string {
  const root = radio.getRootNode() as ParentNode;
  const labels = [...(radio.labels ?? [])].map((label) => textOf(label));
  const explicit = radio.getAttribute('aria-labelledby');
  const aria = explicit?.split(/\s+/).map((id) => textOf(byId(root, id))).filter(Boolean).join(' ');
  return clean([...labels, aria, textOf(radio.closest('label'))].filter(Boolean).join(' '));
}

function radioGroupLabel(element: HTMLInputElement): string {
  const legend = textOf(element.closest('fieldset')?.querySelector('legend'));
  if (legend) return legend;

  const group = element.closest('[role="radiogroup"], [role="group"], .form-group, .field');
  if (group) {
    const clone = group.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input, button, [contenteditable]').forEach((child) => child.remove());
    const text = clean(clone.textContent ?? '');
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const optionWords = sameGroupRadios(element)
      .map((radio) => radioOptionLabel(radio).toLowerCase())
      .filter((label) => label && words.includes(label));
    const onlyOptions = optionWords.length > 0 && optionWords.length === words.length;
    if (text && text.length < 160 && !onlyOptions) return text;
  }
  const nameLabel = element.name ? humanize(element.name) : '';
  if (nameLabel && !/^(yes|no|option|choice)$/i.test(nameLabel.trim())) return clean(nameLabel);
  return findLabel(element);
}

/** Mark the most likely resume/CV file input without touching other uploads. */
export function markResumeCandidates(elements: HTMLElement[]): void {
  const files = elements.filter((element): element is HTMLInputElement => element instanceof HTMLInputElement && element.type === 'file');
  if (!files.length) return;

  const scored = files.map((input) => ({ input, score: resumeScore(input) }));
  for (const { input, score } of scored) {
    if (score >= 3) input.dataset.jaaResumeCandidate = 'true';
    else delete input.dataset.jaaResumeCandidate;
  }
  if (scored.some((entry) => entry.input.dataset.jaaResumeCandidate === 'true')) return;

  const best = [...scored].filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score)[0];
  if (best && (scored.length === 1 || best.score >= 1)) best.input.dataset.jaaResumeCandidate = 'true';
}

/** Score a file input using only its own label/ARIA/wrapper, not shared section text. */
export function resumeScore(input: HTMLInputElement): number {
  const root = input.getRootNode() as ParentNode;
  let score = 0;
  const explicit = [
    textOf(input.closest('label')),
    input.getAttribute('aria-label') ?? '',
    input.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => textOf(byId(root, id))).join(' ') ?? '',
    input.getAttribute('name') ?? '',
    input.getAttribute('id') ?? '',
  ].filter(Boolean).join(' ');
  const wrapper = textOf(input.closest('.form-group, .field, [role="group"], li'));
  const nearby = `${explicit} ${wrapper}`;
  const accept = (input.accept ?? input.getAttribute('accept') ?? '').toLowerCase();

  if (RESUME_WORDS.test(explicit)) score += 5;
  else if (RESUME_WORDS.test(wrapper)) score += 3;
  if (/\b(resume|cv)\b/i.test(accept)) score += 3;
  if (/\.pdf|\.doc/.test(accept)) score += 1;
  if (/upload|dropzone|drop zone|choose file/i.test(nearby)) score += 1;
  if (NEGATIVE_FILE_WORDS.test(nearby)) score -= 6;
  if (input.webkitdirectory) score = -10;
  return score;
}

function isVisibleAndEditable(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled') || element.hasAttribute('readonly')) return false;
  if (element.getAttribute('aria-hidden') === 'true') return false;
  // Header/navigation widgets are menus, never job-application questions.
  if (element.closest('header, nav, [role="banner"], [role="navigation"]')) return false;
  if (isUtilityControl(element)) return false;
  if (element instanceof HTMLInputElement && ['hidden', 'submit', 'button', 'reset', 'image'].includes(element.type)) return false;
  if (element instanceof HTMLInputElement && element.type === 'file') {
    // Hidden file inputs behind styled dropzones must stay available.
    return element.dataset.jaaResumeCandidate === 'true';
  }
  if (!element.getClientRects().length) return false;
  const style = getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
}

/** True when a file field is a plausible resume/CV upload target. */
export function isResumeLikeField(field: DetectedField): boolean {
  if (field.kind !== 'file') return false;
  const element = field.element as HTMLInputElement | null;
  if (typeof HTMLInputElement !== 'undefined' && element instanceof HTMLInputElement) {
    return element.dataset.jaaResumeCandidate === 'true';
  }
  const text = [field.label, field.name, field.placeholder, field.context, field.accept].join(' ');
  return RESUME_WORDS.test(text) && !NEGATIVE_FILE_WORDS.test(text);
}

function fieldKind(element: HTMLElement): FieldKind {
  if (element instanceof HTMLTextAreaElement) return 'textarea';
  if (element instanceof HTMLSelectElement) return 'select';
  if (element instanceof HTMLInputElement) {
    const role = element.getAttribute('role');
    if (role === 'combobox' || element.getAttribute('aria-haspopup') === 'listbox') return 'combobox';
    const types: FieldKind[] = ['text', 'email', 'tel', 'url', 'number', 'date', 'radio', 'checkbox', 'file'];
    return types.includes(element.type as FieldKind) ? element.type as FieldKind : 'text';
  }
  if (element.getAttribute('role') === 'combobox' || element.getAttribute('aria-haspopup') === 'listbox') return 'combobox';
  if (element.isContentEditable) return 'contenteditable';
  return 'text';
}

const OPTION_SELECTOR = '[role="option"], option, [data-automation-id*="option"], mat-option, [role="menuitem"]';
const LISTBOX_SELECTOR = '[role="listbox"], datalist, select';

/**
 * Find option nodes that actually belong to this combobox. Portals are found
 * through explicit ARIA relationships; otherwise we only trust a listbox in a
 * small local container. A bare "nearest listbox" walks into the form wrapper
 * and steals options from the previous question.
 */
export function comboBoxOptionNodes(element: HTMLElement): HTMLElement[] {
  const root = element.getRootNode() as ParentNode;
  const boxes = new Set<Element>();
  const addBox = (node: Element | null | undefined) => {
    if (!node) return;
    if (node.matches?.(LISTBOX_SELECTOR)) boxes.add(node);
    node.querySelectorAll?.(LISTBOX_SELECTOR).forEach((child) => boxes.add(child));
  };
  const refs = (value: string | null) => value?.split(/\s+/).filter(Boolean) ?? [];

  for (const id of [...refs(element.getAttribute('aria-controls')), ...refs(element.getAttribute('aria-owns'))]) {
    addBox(byId(root, id));
  }
  if (element instanceof HTMLInputElement && element.list) addBox(element.list);

  // A portal listbox usually points back at the input or its visible label.
  const ownIds = new Set([
    element.id,
    ...refs(element.getAttribute('aria-labelledby')),
  ].filter(Boolean));
  if (ownIds.size && root.querySelectorAll) {
    for (const box of root.querySelectorAll<HTMLElement>('[role="listbox"]')) {
      const backRefs = [
        ...refs(box.getAttribute('aria-labelledby')),
        ...refs(box.getAttribute('aria-controls')),
        ...refs(box.getAttribute('aria-owns')),
      ];
      if (backRefs.some((id) => ownIds.has(id))) boxes.add(box);
    }
  }

  // Only climb a few levels, and never accept a container with several
  // listboxes (that is the form wrapper, not this field).
  let container = element.parentElement;
  for (let depth = 0; container && depth < 5; depth += 1) {
    // A form wrapper holds many unrelated questions; it is never a safe scope.
    if (container.matches?.('form, body, main, section')) break;
    const local = [...container.querySelectorAll<Element>(LISTBOX_SELECTOR)];
    if (local.length === 1) {
      boxes.add(local[0]!);
      break;
    }
    if (local.length > 1) break;
    container = container.parentElement;
  }

  // Last resort for unlabelled portals: only while this combobox is expanded
  // and only one dropdown is visible. A closed/other field's listbox is never
  // safe to reuse.
  if (!boxes.size && element.getAttribute('aria-expanded') === 'true' && root.querySelectorAll) {
    const visible = [...root.querySelectorAll<HTMLElement>('[role="listbox"]')].filter(isVisibleBox);
    if (visible.length === 1) boxes.add(visible[0]!);
  }

  return [...new Set([...boxes].flatMap((box) => [...box.querySelectorAll<HTMLElement>(OPTION_SELECTOR)]))];
}

export function comboBoxOptions(element: HTMLElement): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  return comboBoxOptionNodes(element).map((option) => {
    const label = textOf(option);
    const value = option.localName === 'option'
      ? (option as HTMLOptionElement).value
      : option.getAttribute('data-value') || option.id || label;
    return { value, label };
  }).filter((option) => {
    if (!option.label || isPlaceholderChoice(option.label) || seen.has(option.label)) return false;
    seen.add(option.label);
    return true;
  });
}

function isVisibleBox(element: HTMLElement): boolean {
  if (!element.getClientRects().length) return false;
  const style = getComputedStyle(element);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

function isPlaceholderChoice(label: string): boolean {
  return isPlaceholderOption(label);
}

export function readValue(element: HTMLElement, kind: FieldKind): string {
  if (kind === 'checkboxgroup' && element instanceof HTMLInputElement) return readCheckboxGroup(element);
  if (isRadio(element)) {
    return sameGroupRadios(element).find((radio) => radio.checked)?.value ?? '';
  }
  if (kind === 'combobox') {
    const active = element.getAttribute('aria-activedescendant');
    if (active) {
      const option = byId(element.getRootNode() as ParentNode, active);
      if (option) return textOf(option);
    }
    if (element instanceof HTMLInputElement) return element.value;
    return textOf(element);
  }
  if (element instanceof HTMLInputElement) {
    return kind === 'checkbox' ? String(element.checked) : element.value;
  }
  if (element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) return element.value;
  return textOf(element);
}

function isRequired(element: HTMLElement): boolean {
  if (hasRequiredMarker(element)) return true;
  // One required radio makes the whole logical question required without recursing into itself.
  if (isRadio(element)) {
    return sameGroupRadios(element).some((radio) => radio !== element && hasRequiredMarker(radio));
  }
  return false;
}

function hasRequiredMarker(element: HTMLElement): boolean {
  if (element.hasAttribute('required') || element.getAttribute('aria-required') === 'true') return true;
  if (element.getAttribute('data-required') === 'true' || element.classList.contains('required')) return true;
  return Boolean(element.closest('[aria-required="true"], [data-required="true"], .required'));
}

function findLabel(element: HTMLElement): string {
  const candidates: string[] = [];
  const labelled = element as HTMLElement & { labels?: NodeListOf<HTMLLabelElement> };
  const labelText = [...(labelled.labels ?? [])].map((label) => labelOwnText(label)).filter(Boolean).join(' ');
  if (labelText) candidates.push(labelText);

  const root = element.getRootNode() as ParentNode;
  const ariaLabelledBy = element.getAttribute('aria-labelledby');
  if (ariaLabelledBy) {
    const text = ariaLabelledBy.split(/\s+/).map((id) => textOf(byId(root, id))).join(' ').trim();
    if (text) candidates.push(text);
  }

  // Workday renders the question in a formLabel node, not a native <label for>.
  const fieldLabel = workdayFieldLabel(element);
  if (fieldLabel) candidates.push(fieldLabel);

  // Generic wrappers often keep a sibling <label>/<legend> for this control.
  const sibling = nearbyFieldLabel(element);
  if (sibling) candidates.push(sibling);

  const ariaLabel = element.getAttribute('aria-label');
  if (ariaLabel && ariaLabel.length < 120) candidates.push(humanize(ariaLabel));

  for (const attribute of ['data-automation-id', 'data-fkit-id', 'data-testid', 'title', 'placeholder', 'name', 'id']) {
    const value = element.getAttribute(attribute);
    if (value && value.length < 120 && !TECHNICAL_ATTRIBUTE.test(value)) candidates.push(humanize(value));
  }

  const wrapper = element.closest('label, .form-group, .field, [role="group"], li, div');
  if (wrapper) {
    const clone = wrapper.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input, select, textarea, button, [contenteditable], [role="option"]').forEach((child) => child.remove());
    const text = clean(clone.textContent ?? '');
    if (text && text.length < 120) candidates.push(text);
  }

  const cleaned = [...new Set(candidates.map(cleanLabel).filter(Boolean))];
  // Prefer a real question over generated ids like "rcf3339 icims Dropdown".
  return cleaned.find((text) => !isTechnicalLabel(text)) ?? cleaned[0] ?? '';
}

/** Generated field ids, widget names and placeholder prompts are not questions. */
function isTechnicalLabel(text: string): boolean {
  return isPlaceholderOption(text)
    || /^rcf\d+\b/i.test(text)
    || /\bicims dropdown\b/i.test(text)
    || /^(?:dropdown|listbox|combobox|select|picker|input|field)$/i.test(text);
}

/** Workday-style fields: the question lives in [data-automation-id="formLabel"]. */
function workdayFieldLabel(element: HTMLElement): string {
  const field = element.closest<HTMLElement>('[data-automation-id*="formField"]');
  if (!field) return '';
  const label = field.querySelector<HTMLElement>(
    '[data-automation-id="formLabel"], [data-automation-id="formFieldLabel"], legend',
  );
  return textOf(label);
}

/** A label or legend inside the closest field wrapper, ignoring the control itself. */
function nearbyFieldLabel(element: HTMLElement): string {
  // Walk outward: iCIMS nests the control in an inner value div before the
  // wrapper that actually holds the question.
  const containers: HTMLElement[] = [];
  let node = element.parentElement;
  for (let depth = 0; node && depth < 8; depth += 1) {
    if (node.matches([
      '.form-group', '.field', '[role="group"]', 'fieldset', 'li', 'td', 'tr',
      '[data-automation-id*="formField"]',
      '[class*="InfoField" i]', '[class*="FormField" i]',
    ].join(', '))) {
      containers.push(node);
    }
    node = node.parentElement;
  }

  for (const container of containers) {
    const texts = [...container.querySelectorAll<HTMLElement>(
      'label, legend, th, dt, [data-automation-id="formLabel"], [class*="Label" i]',
    )]
      .filter((candidate) => !candidate.contains(element) && !element.contains(candidate))
      .filter((candidate) => !candidate.closest('select, option, datalist, [role="listbox"], [role="option"]'))
      .map((candidate) => textOf(candidate))
      .filter((text) => text && text.length < 160 && !isTechnicalLabel(text));
    const unique = [...new Set(texts)];
    if (unique.length === 1) return unique[0]!;
    if (unique.length > 1) {
      // Multiple questions in one row: only trust a label explicitly tied to this control.
      const own = [...container.querySelectorAll<HTMLLabelElement>('label[for]')]
        .find((label) => label.getAttribute('for') === element.id);
      if (own) return textOf(own);
    }
  }

  // iCIMS table layout: the question sits in the cell before the control.
  const cell = element.closest<HTMLElement>('td');
  const previous = cell?.previousElementSibling;
  if (previous) {
    const text = textOf(previous);
    if (text && text.length < 160 && !isTechnicalLabel(text)) return text;
  }
  return '';
}

/** Strip Workday's trailing "Required" marker without damaging real questions. */
function cleanLabel(value: string): string {
  const text = clean(value).replace(/\s*\*+\s*$/, '').trim();
  return /\?$/.test(text) ? text : text.replace(/\s+required\s*$/i, '').trim();
}

/** Workday's account/utility menu is a combobox but never a form question. */
function isUtilityControl(element: HTMLElement): boolean {
  const hints = [
    element.getAttribute('aria-label'),
    element.getAttribute('data-automation-id'),
    element.id,
    typeof element.className === 'string' ? element.className : '',
  ].filter(Boolean).join(' ');
  return UTILITY_HINT.test(hints);
}

function findContext(element: HTMLElement): string {
  const parts: string[] = [];
  const legend = textOf(element.closest('fieldset')?.querySelector('legend'));
  if (legend) parts.push(legend);

  // Workday keeps the question and section title in automation-id nodes.
  const workdayField = element.closest<HTMLElement>('[data-automation-id*="formField"]');
  const workdayLabel = textOf(workdayField?.querySelector(
    '[data-automation-id="formLabel"], [data-automation-id="formFieldLabel"]',
  ));
  if (workdayLabel) parts.push(workdayLabel);

  const nearby = nearbyFieldLabel(element);
  if (nearby) parts.push(nearby);

  const section = element.closest('section, form, [role="form"]');
  const heading = textOf(section?.querySelector('h1, h2, h3, h4, [role="heading"]'));
  if (heading) parts.push(heading);

  const workdaySection = element.closest<HTMLElement>('[data-automation-id*="section"]');
  const sectionTitle = textOf(workdaySection?.querySelector(
    '[data-automation-id*="sectionTitle"], h2, h3',
  ));
  if (sectionTitle) parts.push(sectionTitle);

  const parentText = textOf(element.parentElement?.parentElement);
  if (parentText && parentText.length < 100) parts.push(parentText);
  return [...new Set(parts)].join(' · ').slice(0, 200);
}

/** Short visible-text excerpt from the current page, used as AI context only. */
export function readPageText(maxChars = 4000): string {
  const body = document.body as HTMLElement | null;
  const text = body?.innerText || body?.textContent || '';
  return clean(text).slice(0, maxChars);
}

function humanize(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
}

function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').replace(/^\*\s*/, '').trim();
}
