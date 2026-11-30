import { isNeverFill } from './sensitive';

/**
 * "Select all that apply" questions are rendered as several checkboxes that
 * share a name or a fieldset. Treating each box as its own yes/no question
 * loses the question text and lets AI tick contradictory boxes, so the
 * detector folds them into one logical `checkboxgroup` field.
 */

/** Separator used inside a checkbox-group value. Never appears in option labels. */
export const GROUP_SEPARATOR = '||';

const GROUP_SCOPE = 'fieldset, [role="group"], [role="listbox"][aria-multiselectable="true"], .checkbox-group, .form-group, .field';

function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function isCheckbox(element: Element | null | undefined): element is HTMLInputElement {
  return typeof HTMLInputElement !== 'undefined' && element instanceof HTMLInputElement && element.type === 'checkbox';
}

function scopeOf(element: HTMLInputElement): ParentNode | null {
  return element.closest(GROUP_SCOPE);
}

/**
 * All checkboxes that belong to the same question as `element`. A shared
 * name is the strongest signal; otherwise a fieldset/role=group that holds
 * several checkboxes counts. Returns just `[element]` for a lone checkbox.
 */
export function checkboxGroupMembers(element: HTMLInputElement): HTMLInputElement[] {
  const scope = scopeOf(element);
  const root = (scope ?? element.closest('form') ?? element.getRootNode()) as ParentNode;
  const all = [...root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    .filter((box) => !box.disabled);
  const name = element.name ? element.name.replace(/\[\]$/, '') : '';
  if (name) {
    const named = all.filter((box) => box.name.replace(/\[\]$/, '') === name);
    if (named.length >= 2) return named.includes(element) ? named : [element, ...named];
  }
  if (scope && scope instanceof Element && scope.matches('fieldset, [role="group"], [role="listbox"], .checkbox-group')) {
    const scoped = [...scope.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].filter((box) => !box.disabled);
    if (scoped.length >= 2) return scoped.includes(element) ? scoped : [element, ...scoped];
  }
  return [element];
}

export function isGroupedCheckbox(element: HTMLElement): element is HTMLInputElement {
  return isCheckbox(element) && checkboxGroupMembers(element).length >= 2;
}

export function checkboxOptionLabel(box: HTMLInputElement): string {
  const root = box.getRootNode() as ParentNode & { getElementById?: (id: string) => Element | null };
  const labels = [...(box.labels ?? [])].map((label) => clean(label.textContent));
  const wrapping = clean(box.closest('label')?.textContent);
  const aria = clean(box.getAttribute('aria-label'));
  const labelledBy = (box.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/).filter(Boolean)
    .map((id) => clean(root.getElementById?.(id)?.textContent ?? box.ownerDocument?.getElementById(id)?.textContent))
    .join(' ');
  return [labels.join(' '), wrapping, aria, labelledBy].find(Boolean) ?? '';
}

/** Value used to identify one box: its own value unless it is the generic "on". */
export function checkboxOptionValue(box: HTMLInputElement): string {
  const value = box.getAttribute('value');
  if (value && value !== 'on') return value;
  return checkboxOptionLabel(box) || box.id || 'on';
}

export function checkboxGroupOptions(element: HTMLInputElement): Array<{ value: string; label: string }> {
  const seen = new Set<string>();
  return checkboxGroupMembers(element)
    .map((box) => ({ value: checkboxOptionValue(box), label: checkboxOptionLabel(box) || checkboxOptionValue(box) }))
    .filter((option) => {
      if (seen.has(option.value)) return false;
      seen.add(option.value);
      return true;
    });
}

/** The question text for the whole group (legend, group label or name). */
export function checkboxGroupLabel(element: HTMLInputElement): string {
  const fieldset = element.closest('fieldset');
  const legend = clean(fieldset?.querySelector('legend')?.textContent);
  if (legend) return legend;
  const group = element.closest<HTMLElement>('[role="group"], [role="listbox"], .checkbox-group, .form-group, .field');
  if (group) {
    const labelledBy = group.getAttribute('aria-labelledby');
    if (labelledBy) {
      const owner = group.ownerDocument;
      const text = labelledBy.split(/\s+/).map((id) => clean(owner?.getElementById(id)?.textContent)).join(' ').trim();
      if (text) return text;
    }
    const aria = clean(group.getAttribute('aria-label'));
    if (aria) return aria;
    const clone = group.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('label, input').forEach((child) => child.remove());
    const text = clean(clone.textContent);
    if (text && text.length < 200) return text;
  }
  return element.name ? clean(element.name.replace(/\[\]$/, '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')) : '';
}

export function parseGroupValue(value: string | boolean): string[] {
  if (typeof value === 'boolean') return [];
  return value.split(GROUP_SEPARATOR).map((part) => part.trim()).filter(Boolean);
}

export function formatGroupValue(values: string[]): string {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].join(GROUP_SEPARATOR);
}

export function readCheckboxGroup(element: HTMLInputElement): string {
  return formatGroupValue(checkboxGroupMembers(element).filter((box) => box.checked).map(checkboxOptionValue));
}

/**
 * Tick exactly the requested boxes. Consent/terms-style options are never
 * ticked even if requested, and boxes the user already ticked stay ticked.
 * Returns the values that were actually checked.
 */
export function applyCheckboxGroup(element: HTMLInputElement, wanted: string[]): string[] {
  const wantedSet = new Set(wanted);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set;
  const applied: string[] = [];
  for (const box of checkboxGroupMembers(element)) {
    const value = checkboxOptionValue(box);
    if (!wantedSet.has(value)) continue;
    if (isNeverFill(checkboxOptionLabel(box))) continue;
    if (!box.checked) {
      // A real click keeps React/Vue state in sync; the setter is the fallback.
      box.click();
      if (!box.checked) {
        if (setter) setter.call(box, true);
        else box.checked = true;
        box.dispatchEvent(new Event('input', { bubbles: true }));
        box.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    if (box.checked) applied.push(value);
  }
  return applied;
}
