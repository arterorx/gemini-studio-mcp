import { describe, it, expect } from 'vitest';
import { needsTranslation } from '../../src/translate/detect.js';

describe('needsTranslation', () => {
  it('is true for Cyrillic text', () => {
    expect(needsTranslation('рыжий кот в скафандре')).toBe(true);
  });
  it('is false for pure English', () => {
    expect(needsTranslation('a ginger cat in a spacesuit')).toBe(false);
  });
  it('is true for mixed text containing Cyrillic', () => {
    expect(needsTranslation('cat кот')).toBe(true);
  });
  it('is false for empty string', () => {
    expect(needsTranslation('')).toBe(false);
  });
});
