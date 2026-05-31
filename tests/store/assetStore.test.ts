import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AssetStore } from '../../src/store/assetStore.js';
import type { AssetManifest } from '../../src/store/types.js';

function manifest(overrides: Partial<AssetManifest> = {}): AssetManifest {
  return {
    id: 'aaaaaaaa', parentId: null, kind: 'image', prompt: 'cat',
    model: 'imagen-4.0-generate-001', file: 'aaaaaaaa.png',
    mimeType: 'image/png', createdAt: '2026-05-31T00:00:00.000Z', ...overrides,
  };
}

describe('AssetStore', () => {
  let dir: string;
  let store: AssetStore;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
    store = new AssetStore(dir);
  });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('saves media file and manifest, retrievable by id', async () => {
    const m = manifest();
    await store.save(m, Buffer.from('PNGDATA'));
    expect(await fs.readFile(path.join(dir, 'aaaaaaaa.png'), 'utf8')).toBe('PNGDATA');
    expect(await store.get('aaaaaaaa')).toEqual(m);
  });

  it('returns null for unknown id', async () => {
    expect(await store.get('missing')).toBeNull();
  });

  it('lists saved manifests and dedupes by id', async () => {
    await store.save(manifest({ id: 'a', file: 'a.png' }), Buffer.from('1'));
    await store.save(manifest({ id: 'b', file: 'b.png' }), Buffer.from('2'));
    await store.save(manifest({ id: 'a', file: 'a.png', prompt: 'updated' }), Buffer.from('1b'));
    const list = await store.list();
    expect(list.map((m) => m.id).sort()).toEqual(['a', 'b']);
    expect(list.find((m) => m.id === 'a')!.prompt).toBe('updated');
  });

  it('reads raw bytes of a stored asset', async () => {
    await store.save(manifest(), Buffer.from('PNGDATA'));
    const bytes = await store.readBytes('aaaaaaaa');
    expect(bytes?.toString()).toBe('PNGDATA');
  });

  it('keeps all entries in index under concurrent saves', async () => {
    await Promise.all([
      store.save(manifest({ id: 'c1', file: 'c1.png' }), Buffer.from('1')),
      store.save(manifest({ id: 'c2', file: 'c2.png' }), Buffer.from('2')),
      store.save(manifest({ id: 'c3', file: 'c3.png' }), Buffer.from('3')),
    ]);
    const list = await store.list();
    expect(list.map((m) => m.id).sort()).toEqual(['c1', 'c2', 'c3']);
  });
});
