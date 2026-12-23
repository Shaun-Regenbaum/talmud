import { describe, expect, it } from 'vitest';
import { notWarmedHere } from '../src/worker/index';

describe('notes production never writes in the background', () => {
  const production = {};
  const staging = { APP_ENV: 'staging' };

  it('skips staging-only notes on production, so a page can finish', () => {
    for (const id of [
      'questions',
      'questions.starter',
      'aggadata.suggested-questions',
      'pesukim.qa',
    ]) {
      expect(notWarmedHere(id, production)).toBe(true);
      expect(notWarmedHere(id, staging)).toBe(false);
    }
  });

  it('skips experimental notes everywhere', () => {
    expect(notWarmedHere('biyun', production)).toBe(true);
    expect(notWarmedHere('biyun', staging)).toBe(true);
  });

  it('writes every ordinary note everywhere', () => {
    for (const id of ['rabbi', 'argument', 'tidbit', 'rishonim.synthesis', 'rabbi.synthesis']) {
      expect(notWarmedHere(id, production)).toBe(false);
      expect(notWarmedHere(id, staging)).toBe(false);
    }
  });
});
