import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const client = {
    generateImage: async () => ({ data: Buffer.from('IMG'), mimeType: 'image/png' }),
    editImage: async () => ({ data: Buffer.from('E'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('V'), mimeType: 'video/mp4' }),
  };
  const deps: ToolDeps = {
    client,
    store: new AssetStore(dir),
    session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir };
}

describe('generateImageHandler', () => {
  let dir: string; let deps: ToolDeps;
  beforeEach(async () => { ({ deps, dir } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('generates, stores asset, sets session, returns image content', async () => {
    const res = await generateImageHandler({ prompt: 'a red cat' }, deps);
    expect(res.isError).toBeFalsy();
    const imageItem = res.content.find((c: any) => c.type === 'image');
    expect(imageItem).toBeTruthy();
    const list = await deps.store.list();
    expect(list).toHaveLength(1);
    expect(list[0].prompt).toBe('a red cat');
    expect(list[0].parentId).toBeNull();
    expect(deps.session.getLastImageId()).toBe(list[0].id);
  });

  it('returns isError result when client throws', async () => {
    deps.client.generateImage = async () => { throw new Error('quota exceeded'); };
    const res = await generateImageHandler({ prompt: 'x' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('quota exceeded');
  });
});
