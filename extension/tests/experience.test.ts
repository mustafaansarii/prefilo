import { describe, expect, it } from 'vitest';
import { experienceSlots, matchField } from '../services/field-matcher';
import { seedProfile } from '../data/seed-profile';
import type { DetectedField, FieldKind } from '../types/form';
import type { Profile } from '../types/profile';

function field(id: string, label: string, kind: FieldKind = 'text'): DetectedField {
  return {
    id, kind, label, name: '', placeholder: '', context: '', required: false,
    currentValue: '', options: [], accept: '', element: {} as HTMLElement,
  };
}

function profileWithRoles(): Profile {
  const base = seedProfile();
  return {
    ...base,
    experience: [
      { id: 'a', title: 'Software Engineer', company: 'NOMNI', location: '', startDate: '', endDate: '', current: true, description: 'Built order integration.' },
      { id: 'b', title: 'Software Engineer Intern', company: 'SilicaSecure', location: '', startDate: '', endDate: '', current: false, description: 'Owned API security work.' },
      { id: 'c', title: 'Developer Intern', company: 'INCREFF', location: '', startDate: '', endDate: '', current: false, description: 'Built fulfilment features.' },
    ],
  } as Profile;
}

describe('repeated work experience blocks', () => {
  const page = [
    field('t1', 'Job Title'), field('c1', 'Company'), field('d1', 'Role Description', 'textarea'),
    field('t2', 'Job Title'), field('c2', 'Company'), field('d2', 'Role Description', 'textarea'),
    field('t3', 'Job Title'), field('c3', 'Company'), field('d3', 'Role Description', 'textarea'),
  ];

  it('numbers each repeated question in page order', () => {
    const slots = experienceSlots(page);
    expect(slots.get('t2')).toEqual({ index: 1, total: 3 });
    expect(slots.get('c3')).toEqual({ index: 2, total: 3 });
    expect(slots.get('d1')).toEqual({ index: 0, total: 3 });
  });

  it('leaves a question that appears once out of the numbering', () => {
    expect(experienceSlots([field('t', 'Job Title'), field('name', 'Full name')]).get('t')).toEqual({ index: 0, total: 1 });
  });

  it('fills each block from its own profile entry', () => {
    const profile = profileWithRoles();
    const slots = experienceSlots(page);
    expect(matchField(page[0]!, profile, false, slots.get('t1')).value).toBe('Software Engineer');
    expect(matchField(page[1]!, profile, false, slots.get('c1')).value).toBe('NOMNI');
    expect(matchField(page[3]!, profile, false, slots.get('t2')).value).toBe('Software Engineer Intern');
    expect(matchField(page[4]!, profile, false, slots.get('c2')).value).toBe('SilicaSecure');
    expect(matchField(page[8]!, profile, false, slots.get('d3')).value).toBe('Built fulfilment features.');
  });

  it('marks a block with no matching profile entry for review instead of repeating another job', () => {
    const profile = profileWithRoles();
    const fourBlocks = [...page, field('t4', 'Job Title')];
    const slots = experienceSlots(fourBlocks);
    const match = matchField(fourBlocks[9]!, profile, false, slots.get('t4'));
    expect(match.status).toBe('missing');
    expect(match.value).toBeNull();
  });

  it('keeps the single-role behaviour when the question is asked once', () => {
    const profile = profileWithRoles();
    const match = matchField(field('solo', 'Current company'), profile, false, { index: 0, total: 1 });
    expect(match.value).toBe('NOMNI');
  });
});
