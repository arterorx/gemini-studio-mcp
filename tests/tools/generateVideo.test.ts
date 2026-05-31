import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateVideoHandler } from '../../src/tools/generateVideo.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const client = {
    generateImage: async () => ({ data: Buffer.from('IMG'), mimeType: 'image/png' }),
    editImage: async () => ({ data: Buffer.from('E'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('VIDEO'), mimeType: 'video/mp4' }),
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir };
}

describe('generateVideoHandler', () => {
  let dir: string; let deps: ToolDeps;
  beforeEach(async () => { ({ deps, dir } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('generates and stores a video asset, returns path text', async () => {
    const res = await generateVideoHandler({ prompt: 'a neon cat driving' }, deps);
    expect(res.isError).toBeFalsy();
    const list = await deps.store.list();
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe('video');
    expect(list[0].file.endsWith('.mp4')).toBe(true);
    expect((res.content[0] as any).text).toContain(list[0].file);
  });

  it('returns isError when client throws', async () => {
    deps.client.generateVideo = async () => { throw new Error('veo unavailable'); };
    const res = await generateVideoHandler({ prompt: 'x' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('veo unavailable');
  });
});
