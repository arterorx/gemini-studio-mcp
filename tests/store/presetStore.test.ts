import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PresetStore } from '../../src/store/presetStore.js';

describe('PresetStore', () => {
  let dir: string; let store: PresetStore;
  beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-p-')); store = new PresetStore(dir); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('starts empty', async () => {
    expect(await store.list()).toEqual([]);
    expect(await store.get('x')).toBeNull();
  });

  it('saves and retrieves a preset', async () => {
    await store.save({ name: 'brand', style: 'soft pastel, minimal' });
    expect(await store.get('brand')).toEqual({ name: 'brand', style: 'soft pastel, minimal' });
    expect(await store.list()).toHaveLength(1);
  });

  it('upserts by name (last write wins)', async () => {
    await store.save({ name: 'brand', style: 'v1' });
    await store.save({ name: 'brand', style: 'v2' });
    const list = await store.list();
    expect(list).toHaveLength(1);
    expect(list[0].style).toBe('v2');
  });
});
