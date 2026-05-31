import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { iterateHandler } from '../../src/tools/iterate.js';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const client = {
    generateImage: async () => ({ data: Buffer.from('IMG'), mimeType: 'image/png' }),
    editImage: async () => ({ data: Buffer.from('ITER'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('V'), mimeType: 'video/mp4' }),
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir };
}

describe('iterateHandler', () => {
  let dir: string; let deps: ToolDeps;
  beforeEach(async () => { ({ deps, dir } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('iterates on the last image when no id given', async () => {
    await generateImageHandler({ prompt: 'a cat' }, deps);
    const parentId = deps.session.getLastImageId()!;
    const res = await iterateHandler({ change: 'тот же кот, другой ракурс' }, deps);
    expect(res.isError).toBeFalsy();
    const child = (await deps.store.list()).find((m) => m.parentId === parentId)!;
    expect(child).toBeTruthy();
    expect(child.prompt).toBe('тот же кот, другой ракурс');
  });

  it('errors clearly when there is nothing to iterate on', async () => {
    const res = await iterateHandler({ change: 'теплее' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toMatch(/нет.*изображени/i);
  });
});
