import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { editImageHandler } from '../../src/tools/editImage.js';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const client = {
    generateImage: async () => ({ data: Buffer.from('IMG'), mimeType: 'image/png' }),
    editImage: async () => ({ data: Buffer.from('EDITED'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('V'), mimeType: 'video/mp4' }),
    translateToEnglish: async (text: string) => 'translated: ' + text,
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir };
}

describe('editImageHandler', () => {
  let dir: string; let deps: ToolDeps;
  beforeEach(async () => { ({ deps, dir } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('edits an existing asset, records lineage, shows cost', async () => {
    await generateImageHandler({ prompt: 'a cat' }, deps);
    const parentId = deps.session.getLastImageId()!;
    const res = await editImageHandler({ id: parentId, prompt: 'make it warmer' }, deps);
    expect(res.isError).toBeFalsy();
    const child = (await deps.store.list()).find((m) => m.id !== parentId)!;
    expect(child.parentId).toBe(parentId);
    expect(deps.session.getLastImageId()).toBe(child.id);
    const text = (res.content.find((c: any) => c.type === 'text') as any).text;
    expect(text).toContain('$0.06');
  });

  it('returns isError when source asset is missing', async () => {
    const res = await editImageHandler({ id: 'nope', prompt: 'x' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('nope');
  });

  it('translates a Cyrillic edit instruction', async () => {
    await generateImageHandler({ prompt: 'a cat' }, deps);
    const parentId = deps.session.getLastImageId()!;
    const res = await editImageHandler({ id: parentId, prompt: 'сделай теплее' }, deps);
    const child = (await deps.store.list()).find((m) => m.id !== parentId)!;
    expect(child.prompt).toBe('translated: сделай теплее');
    expect((res.content.find((c: any) => c.type === 'text') as any).text).toContain('переведена');
  });
});
