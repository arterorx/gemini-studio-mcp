import { describe, it, expect } from 'vitest';
import { extFromMime } from '../../src/util/mime.js';

describe('extFromMime', () => {
  it('maps known mime types', () => {
    expect(extFromMime('image/png')).toBe('png');
    expect(extFromMime('image/jpeg')).toBe('jpg');
    expect(extFromMime('image/webp')).toBe('webp');
    expect(extFromMime('video/mp4')).toBe('mp4');
  });
  it('falls back to bin for unknown types', () => {
    expect(extFromMime('application/octet-stream')).toBe('bin');
  });
});
