import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { savePresetHandler, listPresetsHandler } from '../../src/tools/presets.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const client = {
    generateImage: async () => ({ data: Buffer.from('I'), mimeType: 'image/png' }),
    editImage: async () => ({ data: Buffer.from('E'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('V'), mimeType: 'video/mp4' }),
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir };
}

describe('preset tools', () => {
  let dir: string; let deps: ToolDeps;
  beforeEach(async () => { ({ deps, dir } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('saves a preset and lists it', async () => {
    const saved = await savePresetHandler({ name: 'brand', style: 'soft pastel' }, deps);
    expect(saved.isError).toBeFalsy();
    const listed = await listPresetsHandler({}, deps);
    expect((listed.content[0] as any).text).toContain('brand');
    expect((listed.content[0] as any).text).toContain('soft pastel');
  });

  it('reports when there are no presets', async () => {
    const listed = await listPresetsHandler({}, deps);
    expect((listed.content[0] as any).text).toMatch(/нет|пуст/i);
  });
});
