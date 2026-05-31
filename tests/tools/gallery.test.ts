import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { galleryHandler, showAssetHandler } from '../../src/tools/gallery.js';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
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
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir };
}

describe('gallery tools', () => {
  let dir: string; let deps: ToolDeps;
  beforeEach(async () => { ({ deps, dir } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('lists stored assets with id and prompt', async () => {
    await generateImageHandler({ prompt: 'a cat' }, deps);
    const res = await galleryHandler({}, deps);
    const text = (res.content[0] as any).text;
    expect(text).toContain('a cat');
    expect(text).toContain('image');
  });

  it('says empty when nothing generated', async () => {
    const res = await galleryHandler({}, deps);
    expect((res.content[0] as any).text).toMatch(/пуст|нет/i);
  });

  it('show_asset returns the image content for a stored id', async () => {
    await generateImageHandler({ prompt: 'a cat' }, deps);
    const id = deps.session.getLastImageId()!;
    const res = await showAssetHandler({ id }, deps);
    expect(res.content.find((c: any) => c.type === 'image')).toBeTruthy();
  });

  it('show_asset errors for unknown id', async () => {
    const res = await showAssetHandler({ id: 'nope' }, deps);
    expect(res.isError).toBe(true);
  });

  it('show_asset returns text (no image block) for a video asset', async () => {
    await deps.store.save(
      { id: 'vid1', parentId: null, kind: 'video', prompt: 'a clip', model: 'veo-3.1-generate-preview', file: 'vid1.mp4', mimeType: 'video/mp4', createdAt: '2026-05-31T00:00:00.000Z' },
      Buffer.from('VIDEOBYTES'),
    );
    const res = await showAssetHandler({ id: 'vid1' }, deps);
    expect(res.isError).toBeFalsy();
    expect(res.content.find((c: any) => c.type === 'image')).toBeUndefined();
    expect((res.content[0] as any).text).toContain('vid1.mp4');
  });
});
