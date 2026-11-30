import { describe, expect, it } from 'vitest';
import { buildAiFacts, customInstructionBlock, decisionRules } from '../services/ai-context';
import { seedProfile } from '../data/seed-profile';
import type { AnswerRecord, ApplicationRecord, Settings } from '../types/profile';

const settings: Settings = {
  key: 'main', selectedResumeId: null, aiEnabled: true, aiProvider: 'openai-compatible',
  aiEndpoint: 'https://api.groq.com/openai/v1/chat/completions', aiModel: 'openai/gpt-oss-20b',
  aiApiKey: 'gsk_test', aiParseCv: true, aiInstructions: 'Prefer recent backend work.',
  autoFill: true, aiProviderId: 'custom', aiSavedKeys: {}, aiSavedModels: {}, aiCustomEndpoint: '', autoFillBlockedSites: [], checkForUpdates: false, updateInfo: null,
  manualSubmissionOnly: true,
};

const answer: AnswerRecord = {
  id: 'a1', question: 'why join', label: 'Why join?', answer: 'Client integrations at scale.',
  kind: 'textarea', source: 'manual', uses: 7, createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-02-01T00:00:00.000Z',
};

const application: ApplicationRecord = {
  id: 'app1', company: 'OldCo', position: 'Backend Engineer', jobUrl: 'https://example.com/job/1',
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', submittedAt: null,
  resumeId: null, status: 'ready-to-submit', notes: 'Reviewed', coverLetter: '', jobDescription: 'Distributed order systems',
  fields: [{
    label: 'Relevant experience', question: 'relevant experience',
    answer: 'Built enterprise APIs.', kind: 'textarea', source: 'ai',
  }],
  context: {
    pageTitle: 'Backend Engineer', jobTitle: 'Backend Engineer', company: 'OldCo',
    jobDescription: 'Distributed order systems', url: 'https://example.com/job/1',
    filledAt: '2026-01-02T00:00:00.000Z',
    counts: { filled: 1, missing: 0, uncertain: 0, skipped: 0 }, checksSummary: 'Manual review', frames: 2,
  },
};

describe('full AI context', () => {
  it('includes the complete profile, every answer, every application and the job', () => {
    const facts = buildAiFacts({
      profile: seedProfile(), answers: [answer], applications: [application],
      job: { title: 'Platform Engineer', company: 'NewCo', description: 'LLM platform integrations' },
      resumeText: 'FULL CV TEXT', settings,
    });
    expect(facts).toContain('FULL PROFILE JSON');
    expect(facts).toContain(seedProfile().contact.email);
    expect(facts).toContain('ALL REMEMBERED ANSWERS');
    expect(facts).toContain('Client integrations at scale.');
    expect(facts).toContain('ALL APPLICATION HISTORY');
    expect(facts).toContain('Built enterprise APIs.');
    expect(facts).toContain('LLM platform integrations');
    expect(facts).toContain('FULL CV TEXT');
  });

  it('omits CV text unless the separate opt-in supplied it', () => {
    const facts = buildAiFacts({
      profile: seedProfile(), answers: [], applications: [], settings: { ...settings, aiParseCv: false },
    });
    expect(facts).not.toContain('CV TEXT');
  });

  it('fits a hard budget and ranks memory instead of exceeding the provider limit', () => {
    const manyAnswers = Array.from({ length: 40 }, (_, index) => ({
      ...answer,
      id: `a${index}`,
      answer: 'Backend integration experience. '.repeat(30),
    }));
    const facts = buildAiFacts({
      profile: seedProfile(),
      answers: manyAnswers,
      applications: [application],
      job: { title: 'Platform Engineer', company: 'NewCo', description: 'LLM platform integrations' },
      resumeText: 'CV facts. '.repeat(2000),
      settings,
      focus: 'LLM platform integrations backend',
    }, 2_000);

    expect(facts.length).toBeLessThanOrEqual(2_000);
    expect(facts).toContain('FULL PROFILE JSON');
    expect(facts).toContain('omitted');
    expect(facts).toContain('truncated');
  });

  it('passes user instructions but keeps safety rules separate and dominant', () => {
    expect(customInstructionBlock(settings)).toContain('Prefer recent backend work.');
    expect(customInstructionBlock(settings)).toContain('HARD RULES above');
    expect(decisionRules()).toContain('Never answer or propose edits for');
  });
});
