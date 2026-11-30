import { describe, expect, it } from 'vitest';
import { isQuestionLike, normalizeQuestion, questionSimilarity } from '../services/answer-history';

describe('normalizeQuestion', () => {
  it('normalizes labels so the same question matches across forms', () => {
    expect(normalizeQuestion('Can you work from the Bengaluru office 3 days/week?')).toBe(
      'can you work from the bengaluru office 3 days week',
    );
    expect(normalizeQuestion('Why_do-you want to join?')).toBe('why do you want to join');
  });
});

describe('isQuestionLike', () => {
  it('detects ordinary application questions', () => {
    expect(isQuestionLike('Please describe your customer-facing experience', 'textarea')).toBe(true);
    expect(isQuestionLike('Are you comfortable traveling?', 'radio')).toBe(true);
  });

  it('never treats sensitive fields as rememberable', () => {
    expect(isQuestionLike('Password', 'text')).toBe(false);
    expect(isQuestionLike('Enter OTP', 'text')).toBe(false);
    expect(isQuestionLike('Attach resume', 'file')).toBe(false);
  });
});

describe('questionSimilarity', () => {
  it('spots lightly reworded questions', () => {
    expect(questionSimilarity(
      'Are you comfortable traveling onsite to meet customers?',
      'Are you willing to travel onsite to meet customers?',
    )).toBeGreaterThanOrEqual(0.8);
  });

  it('does not match unrelated questions', () => {
    expect(questionSimilarity('What is your expected salary?', 'What is your current city?')).toBeLessThan(0.5);
  });
});
