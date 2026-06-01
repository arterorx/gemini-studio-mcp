import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { maybeTranslate } from '../../src/tools/translate.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(autoTranslate = true): Promise<{ deps: ToolDeps; dir: string; calls: string[] }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const calls: string[] = [];
  const client = {
    generateImage: async () => ({ data: Buffer.from('I'), mimeType: 'image/png' }),
    editImage: async () => ({ data: Buffer.from('E'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('V'), mimeType: 'video/mp4' }),
    translateToEnglish: async (text: string) => { calls.push(text); return 'TRANSLATED'; },
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'm', editModel: 'm', videoModel: 'm', autoTranslate, translateModel: 'gemini-2.5-flash' },
  };
  return { deps, dir, calls };
}

describe('maybeTranslate', () => {
  let dir: string;
  afterEach(async () => { if (dir) await fs.rm(dir, { recursive: true, force: true }); });

  it('translates Cyrillic text when auto is on', async () => {
    const { deps, dir: d, calls } = await makeDeps(true); dir = d;
    const r = await maybeTranslate('рыжий кот', deps);
    expect(r.translated).toBe(true);
    expect(r.text).toBe('TRANSLATED');
    expect(calls).toEqual(['рыжий кот']);
  });

  it('leaves English text untouched (no call)', async () => {
    const { deps, dir: d, calls } = await makeDeps(true); dir = d;
    const r = await maybeTranslate('a ginger cat', deps);
    expect(r.translated).toBe(false);
    expect(r.text).toBe('a ginger cat');
    expect(calls).toEqual([]);
  });

  it('respects override=false even for Cyrillic', async () => {
    const { deps, dir: d, calls } = await makeDeps(true); dir = d;
    const r = await maybeTranslate('кот', deps, false);
    expect(r.translated).toBe(false);
    expect(calls).toEqual([]);
  });

  it('translates on override=true even for English', async () => {
    const { deps, dir: d } = await makeDeps(true); dir = d;
    const r = await maybeTranslate('a cat', deps, true);
    expect(r.translated).toBe(true);
    expect(r.text).toBe('TRANSLATED');
  });

  it('does not translate when autoTranslate is off and no override', async () => {
    const { deps, dir: d, calls } = await makeDeps(false); dir = d;
    const r = await maybeTranslate('кот', deps);
    expect(r.translated).toBe(false);
    expect(calls).toEqual([]);
  });
});
