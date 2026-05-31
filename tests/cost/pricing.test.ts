import { describe, it, expect } from 'vitest';
import { estimateCost } from '../../src/cost/pricing.js';

describe('estimateCost', () => {
  it('prices a single image by model', () => {
    const e = estimateCost({ kind: 'image', model: 'imagen-4.0-generate-001' });
    expect(e.usd).toBeCloseTo(0.04, 5);
    expect(e.text).toContain('$0.04');
  });

  it('prices the edit model', () => {
    const e = estimateCost({ kind: 'image', model: 'gemini-3-pro-image-preview' });
    expect(e.usd).toBeCloseTo(0.06, 5);
  });

  it('prices video by seconds (default 8s)', () => {
    const e = estimateCost({ kind: 'video', model: 'veo-3.1-generate-preview' });
    expect(e.usd).toBeCloseTo(3.2, 5);
    expect(e.text).toContain('8');
  });

  it('honours an explicit seconds value', () => {
    const e = estimateCost({ kind: 'video', model: 'veo-3.1-generate-preview', seconds: 4 });
    expect(e.usd).toBeCloseTo(1.6, 5);
  });

  it('returns an unknown-cost estimate for unmapped models', () => {
    const e = estimateCost({ kind: 'image', model: 'mystery-model' });
    expect(e.usd).toBe(0);
    expect(e.text).toMatch(/неизвестн/i);
  });
});
