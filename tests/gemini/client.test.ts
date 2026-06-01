import { describe, it, expect } from 'vitest';
import { RealGeminiClient } from '../../src/gemini/client.js';

describe('RealGeminiClient.generateImage', () => {
  it('returns decoded bytes from generateImages', async () => {
    const fakeAi = {
      models: {
        generateImages: async () => ({
          generatedImages: [{ image: { imageBytes: Buffer.from('IMG').toString('base64'), mimeType: 'image/png' } }],
        }),
      },
    };
    const c = new RealGeminiClient(fakeAi as any);
    const r = await c.generateImage({ prompt: 'cat', model: 'imagen-4.0-generate-001' });
    expect(r.data.toString()).toBe('IMG');
    expect(r.mimeType).toBe('image/png');
  });

  it('throws a helpful error when no image returned', async () => {
    const fakeAi = { models: { generateImages: async () => ({ generatedImages: [] }) } };
    const c = new RealGeminiClient(fakeAi as any);
    await expect(c.generateImage({ prompt: 'x', model: 'm' })).rejects.toThrow(/не вернул изображение/);
  });
});

describe('RealGeminiClient.editImage', () => {
  it('sends text + image parts and decodes image output', async () => {
    let captured: any;
    const fakeAi = {
      interactions: {
        create: async (opts: any) => {
          captured = opts;
          return { outputs: [{ type: 'image', data: Buffer.from('EDITED').toString('base64'), mime_type: 'image/png' }] };
        },
      },
    };
    const c = new RealGeminiClient(fakeAi as any);
    const r = await c.editImage({
      prompt: 'make it warmer', model: 'gemini-3-pro-image-preview',
      image: { data: Buffer.from('SRC'), mimeType: 'image/png' },
    });
    expect(r.data.toString()).toBe('EDITED');
    expect(captured.input[0]).toEqual({ type: 'text', text: 'make it warmer' });
    expect(captured.input[1].type).toBe('image');
    expect(captured.response_modalities).toEqual(['image']);
  });
});

describe('RealGeminiClient.generateVideo', () => {
  it('polls until done and downloads bytes', async () => {
    let calls = 0;
    const fakeAi = {
      models: { generateVideos: async () => ({ done: false, name: 'op1' }) },
      operations: {
        getVideosOperation: async () => {
          calls += 1;
          return calls >= 2
            ? { done: true, response: { generatedVideos: [{ video: { videoBytes: Buffer.from('VID').toString('base64'), mimeType: 'video/mp4' } }] } }
            : { done: false };
        },
      },
    };
    const c = new RealGeminiClient(fakeAi as any, { pollMs: 0 });
    const r = await c.generateVideo({ prompt: 'a cat', model: 'veo-3.1-generate-preview' });
    expect(r.data.toString()).toBe('VID');
    expect(r.mimeType).toBe('video/mp4');
  });

  it('downloads via uri when Veo returns a link instead of inline bytes', async () => {
    const nodeFs = await import('node:fs');
    let downloadedFrom: any;
    const fakeAi = {
      models: {
        generateVideos: async () => ({
          done: true,
          response: { generatedVideos: [{ video: { uri: 'https://example/veo/clip', mimeType: 'video/mp4' } }] },
        }),
      },
      operations: { getVideosOperation: async () => ({ done: true }) },
      files: {
        download: async ({ file, downloadPath }: any) => {
          downloadedFrom = file;
          await nodeFs.promises.writeFile(downloadPath, Buffer.from('DOWNLOADED-VID'));
        },
      },
    };
    const c = new RealGeminiClient(fakeAi as any, { pollMs: 0 });
    const r = await c.generateVideo({ prompt: 'a cat', model: 'veo-3.1-generate-preview' });
    expect(r.data.toString()).toBe('DOWNLOADED-VID');
    expect(r.mimeType).toBe('video/mp4');
    expect(downloadedFrom.uri).toBe('https://example/veo/clip');
  });
});

describe('RealGeminiClient.translateToEnglish', () => {
  it('sends text to generateContent and returns trimmed text', async () => {
    let captured: any;
    const fakeAi = {
      models: {
        generateContent: async (opts: any) => { captured = opts; return { text: '  a ginger cat  ' }; },
      },
    };
    const { RealGeminiClient } = await import('../../src/gemini/client.js');
    const c = new RealGeminiClient(fakeAi as any);
    const out = await c.translateToEnglish('рыжий кот', 'gemini-2.5-flash');
    expect(out).toBe('a ginger cat');
    expect(captured.model).toBe('gemini-2.5-flash');
    expect(String(captured.contents)).toContain('рыжий кот');
  });

  it('falls back to the original text when the model returns empty', async () => {
    const fakeAi = { models: { generateContent: async () => ({ text: '' }) } };
    const { RealGeminiClient } = await import('../../src/gemini/client.js');
    const c = new RealGeminiClient(fakeAi as any);
    const out = await c.translateToEnglish('кот', 'gemini-2.5-flash');
    expect(out).toBe('кот');
  });
});
