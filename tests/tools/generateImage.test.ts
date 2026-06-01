import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string; calls: { prompt: string; model: string }[] }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const calls: { prompt: string; model: string }[] = [];
  const client = {
    generateImage: async (a: { prompt: string; model: string }) => { calls.push(a); return { data: Buffer.from('IMG'), mimeType: 'image/png' }; },
    editImage: async () => ({ data: Buffer.from('E'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('V'), mimeType: 'video/mp4' }),
    translateToEnglish: async (text: string) => 'translated: ' + text,
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir, calls };
}

describe('generateImageHandler', () => {
  let dir: string; let deps: ToolDeps; let calls: { prompt: string; model: string }[];
  beforeEach(async () => { ({ deps, dir, calls } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('generates, stores asset, sets session, returns image content with cost line', async () => {
    const res = await generateImageHandler({ prompt: 'a red cat' }, deps);
    expect(res.isError).toBeFalsy();
    expect(res.content.find((c: any) => c.type === 'image')).toBeTruthy();
    const text = (res.content.find((c: any) => c.type === 'text') as any).text;
    expect(text).toContain('$0.04');
    const list = await deps.store.list();
    expect(list[0].prompt).toBe('a red cat');
    expect(deps.session.getLastImageId()).toBe(list[0].id);
  });

  it('applies a saved preset by appending its style to the prompt', async () => {
    await deps.presets.save({ name: 'brand', style: 'soft pastel, minimal' });
    await generateImageHandler({ prompt: 'a logo', preset: 'brand' }, deps);
    expect(calls[0].prompt).toBe('a logo, soft pastel, minimal');
  });

  it('errors when preset not found', async () => {
    const res = await generateImageHandler({ prompt: 'x', preset: 'missing' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('missing');
  });

  it('returns isError result when client throws', async () => {
    deps.client.generateImage = async () => { throw new Error('quota exceeded'); };
    const res = await generateImageHandler({ prompt: 'x' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('quota exceeded');
  });

  it('translates a Cyrillic prompt before generating and notes it', async () => {
    const res = await generateImageHandler({ prompt: 'рыжий кот' }, deps);
    expect(res.isError).toBeFalsy();
    expect(calls[0].prompt).toBe('translated: рыжий кот');
    const text = (res.content.find((c: any) => c.type === 'text') as any).text;
    expect(text).toContain('переведён');
  });

  it('does not translate an English prompt', async () => {
    await generateImageHandler({ prompt: 'a red cat' }, deps);
    expect(calls[calls.length - 1].prompt).toBe('a red cat');
  });
});
