import { describe, it, expect } from 'vitest';
import { loadConfig, MissingApiKeyError } from '../src/config.js';

describe('loadConfig', () => {
  it('throws MissingApiKeyError with helpful message when key absent', () => {
    expect(() => loadConfig({})).toThrow(MissingApiKeyError);
    try {
      loadConfig({});
    } catch (e) {
      expect((e as Error).message).toContain('aistudio.google.com');
    }
  });

  it('returns config with defaults when key present', () => {
    const cfg = loadConfig({ GEMINI_API_KEY: 'k', PWD: '/tmp/x' });
    expect(cfg.apiKey).toBe('k');
    expect(cfg.defaultImageModel).toBe('imagen-4.0-generate-001');
    expect(cfg.editModel).toBe('gemini-3-pro-image-preview');
    expect(cfg.videoModel).toBe('veo-3.1-generate-preview');
    expect(cfg.workingDir.endsWith('.gemini-studio')).toBe(true);
    expect(cfg.autoTranslate).toBe(true);
    expect(cfg.translateModel).toBe('gemini-2.5-flash');
  });

  it('disables auto-translate when env says false', () => {
    const cfg = loadConfig({ GEMINI_API_KEY: 'k', GEMINI_AUTO_TRANSLATE: 'false' });
    expect(cfg.autoTranslate).toBe(false);
  });

  it('honours overrides from env', () => {
    const cfg = loadConfig({ GEMINI_API_KEY: 'k', GEMINI_IMAGE_MODEL: 'imagen-x', GEMINI_STUDIO_DIR: '/data/out' });
    expect(cfg.defaultImageModel).toBe('imagen-x');
    expect(cfg.workingDir).toBe('/data/out');
  });
});
