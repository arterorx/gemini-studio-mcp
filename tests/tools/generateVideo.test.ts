import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateVideoHandler } from '../../src/tools/generateVideo.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string; videoCalls: number }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const state = { videoCalls: 0 };
  const client = {
    generateImage: async () => ({ data: Buffer.from('IMG'), mimeType: 'image/png' }),
    editImage: async () => ({ data: Buffer.from('E'), mimeType: 'image/png' }),
    generateVideo: async () => { state.videoCalls += 1; return { data: Buffer.from('VIDEO'), mimeType: 'video/mp4' }; },
    translateToEnglish: async (text: string) => 'translated: ' + text,
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir, get videoCalls() { return state.videoCalls; } } as any;
}

describe('generateVideoHandler', () => {
  let dir: string; let deps: ToolDeps; let ctx: any;
  beforeEach(async () => { ctx = await makeDeps(); deps = ctx.deps; dir = ctx.dir; });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('without confirm: returns cost estimate and does NOT generate', async () => {
    const res = await generateVideoHandler({ prompt: 'a neon cat' }, deps);
    expect(res.isError).toBeFalsy();
    const text = (res.content[0] as any).text;
    expect(text).toContain('$3.20');
    expect(text).toMatch(/confirm/i);
    expect(ctx.videoCalls).toBe(0);
    expect(await deps.store.list()).toHaveLength(0);
  });

  it('with confirm: generates and stores a video asset', async () => {
    const res = await generateVideoHandler({ prompt: 'a neon cat', confirm: true }, deps);
    expect(res.isError).toBeFalsy();
    expect(ctx.videoCalls).toBe(1);
    const list = await deps.store.list();
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe('video');
    expect(list[0].file.endsWith('.mp4')).toBe(true);
    expect((res.content[0] as any).text).toContain(list[0].file);
  });

  it('with confirm: returns isError when client throws', async () => {
    deps.client.generateVideo = async () => { throw new Error('veo unavailable'); };
    const res = await generateVideoHandler({ prompt: 'x', confirm: true }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('veo unavailable');
  });

  it('translates a Cyrillic prompt when confirmed', async () => {
    const res = await generateVideoHandler({ prompt: 'кот машет лапой', confirm: true }, deps);
    expect(res.isError).toBeFalsy();
    const list = await deps.store.list();
    expect(list[0].prompt).toBe('translated: кот машет лапой');
  });
});
