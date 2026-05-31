# Gemini Studio MCP — v2 (Layer 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add Layer 2 — style presets, a gallery, and cost awareness (estimate shown for images; Veo requires explicit confirmation) — on top of the working v1.

**Architecture:** New `PricingTable`/`estimateCost` (pure), `PresetStore` (JSON file, same pattern as `AssetStore`), and new tools (`save_preset`, `list_presets`, `gallery`, `show_asset`). Existing generation tools gain a cost line in their output; `generate_image` gains an optional `preset`; `generate_video` gains a `confirm` gate.

**Tech Stack:** unchanged — TypeScript (NodeNext, ESM), `@modelcontextprotocol/sdk`, `@google/genai`, `zod`, `vitest`.

**Working dir:** `/Users/artero/Downloads/gemini-studio-mcp`. v1 is complete & published (v0.1.0). Import local modules with `.js`. Tests: `npx vitest run`.

**Prices (approx, as of 2026-05; sources: ai.google.dev/gemini-api/docs/pricing, aifreeapi Veo guide):**
- `imagen-4.0-generate-001`: ~$0.04 / image
- `gemini-3-pro-image-preview`: ~$0.06 / image (edit/iterate)
- `veo-3.1-generate-preview`: ~$0.40 / second (default clip 8s ⇒ ~$3.20)

---

## File Structure (v2 additions)

```
src/cost/pricing.ts        — price table + estimateCost() (pure)
src/store/presetStore.ts   — save/get/list presets in presets.json
src/tools/presets.ts       — save_preset + list_presets (handlers + register)
src/tools/gallery.ts       — gallery (list) + show_asset (return image by id)
src/tools/deps.ts          — MODIFY: add `presets: PresetStore`
src/tools/result.ts        — (reused; no change required)
src/tools/generateImage.ts — MODIFY: optional `preset`, append cost line
src/tools/editImage.ts     — MODIFY: append cost line
src/tools/iterate.ts       — (delegates to editImage; no change)
src/tools/generateVideo.ts — MODIFY: `confirm` gate + cost line
src/server.ts              — MODIFY: build PresetStore, register new tools
```

**Shared types (keep consistent):**
```typescript
// src/cost/pricing.ts
export interface CostEstimate { usd: number; text: string }
// src/store/presetStore.ts
export interface Preset { name: string; style: string }
```

---

## Task 1: Pricing module

**Files:** Create `src/cost/pricing.ts`, Create `tests/cost/pricing.test.ts`.

- [ ] **Step 1: failing test** `tests/cost/pricing.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { estimateCost } from '../../src/cost/pricing.js';

describe('estimateCost', () => {
  it('prices a single image by model', () => {
    const e = estimateCost({ kind: 'image', model: 'imagen-4.0-generate-001' });
    expect(e.usd).toBeCloseTo(0.04, 5);
    expect(e.text).toContain('$0.04');
  });

  it('prices the edit model', () => {
    const e = estimateCost({ kind: 'image', model: 'gemini-3-pro-image-preview' });
    expect(e.usd).toBeCloseTo(0.06, 5);
  });

  it('prices video by seconds (default 8s)', () => {
    const e = estimateCost({ kind: 'video', model: 'veo-3.1-generate-preview' });
    expect(e.usd).toBeCloseTo(3.2, 5);
    expect(e.text).toContain('8');
  });

  it('honours an explicit seconds value', () => {
    const e = estimateCost({ kind: 'video', model: 'veo-3.1-generate-preview', seconds: 4 });
    expect(e.usd).toBeCloseTo(1.6, 5);
  });

  it('returns an unknown-cost estimate for unmapped models', () => {
    const e = estimateCost({ kind: 'image', model: 'mystery-model' });
    expect(e.usd).toBe(0);
    expect(e.text).toMatch(/неизвестн/i);
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/cost/pricing.test.ts` → FAIL.

- [ ] **Step 3:** implement `src/cost/pricing.ts`:
```typescript
export interface CostEstimate {
  usd: number;
  text: string;
}

// Приблизительные тарифы, на 2026-05. Источники: ai.google.dev/gemini-api/docs/pricing.
const IMAGE_USD: Record<string, number> = {
  'imagen-4.0-generate-001': 0.04,
  'gemini-3-pro-image-preview': 0.06,
};
const VIDEO_USD_PER_SEC: Record<string, number> = {
  'veo-3.1-generate-preview': 0.4,
};
const DEFAULT_VIDEO_SECONDS = 8;

function fmt(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

export function estimateCost(opts: {
  kind: 'image' | 'video';
  model: string;
  count?: number;
  seconds?: number;
}): CostEstimate {
  if (opts.kind === 'image') {
    const per = IMAGE_USD[opts.model];
    const count = opts.count ?? 1;
    if (per === undefined) {
      return { usd: 0, text: `стоимость неизвестна для модели ${opts.model}` };
    }
    const usd = per * count;
    return { usd, text: `~${fmt(usd)} (${count} × ${fmt(per)})` };
  }
  const perSec = VIDEO_USD_PER_SEC[opts.model];
  const seconds = opts.seconds ?? DEFAULT_VIDEO_SECONDS;
  if (perSec === undefined) {
    return { usd: 0, text: `стоимость неизвестна для модели ${opts.model}` };
  }
  const usd = perSec * seconds;
  return { usd, text: `~${fmt(usd)} (${seconds}s × ${fmt(perSec)}/s)` };
}
```

- [ ] **Step 4:** Run `npx vitest run tests/cost/pricing.test.ts` → 5 PASS.

- [ ] **Step 5:** Commit: `git add src/cost/pricing.ts tests/cost/pricing.test.ts && git commit -m "feat: cost estimation table (image per-unit, video per-second)"`

---

## Task 2: PresetStore

**Files:** Create `src/store/presetStore.ts`, Create `tests/store/presetStore.test.ts`.

- [ ] **Step 1: failing test** `tests/store/presetStore.test.ts`:
```typescript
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
```

- [ ] **Step 2:** Run `npx vitest run tests/store/presetStore.test.ts` → FAIL.

- [ ] **Step 3:** implement `src/store/presetStore.ts`:
```typescript
import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface Preset {
  name: string;
  style: string;
}

export class PresetStore {
  private queue: Promise<void> = Promise.resolve();
  constructor(private readonly rootDir: string) {}

  private file(): string { return path.join(this.rootDir, 'presets.json'); }

  async list(): Promise<Preset[]> {
    try {
      return JSON.parse(await fs.readFile(this.file(), 'utf8')) as Preset[];
    } catch { return []; }
  }

  async get(name: string): Promise<Preset | null> {
    const found = (await this.list()).find((p) => p.name === name);
    return found ?? null;
  }

  save(preset: Preset): Promise<void> {
    const run = this.queue.then(() => this.doSave(preset));
    this.queue = run.catch(() => {});
    return run;
  }

  private async doSave(preset: Preset): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    const list = await this.list();
    const next = [...list.filter((p) => p.name !== preset.name), preset];
    await fs.writeFile(this.file(), JSON.stringify(next, null, 2));
  }
}
```

- [ ] **Step 4:** Run test → 3 PASS.

- [ ] **Step 5:** Commit: `git add src/store/presetStore.ts tests/store/presetStore.test.ts && git commit -m "feat: preset store (named style presets, upsert)"`

---

## Task 3: ToolDeps + preset tools

**Files:** Modify `src/tools/deps.ts`, Create `src/tools/presets.ts`, Create `tests/tools/presets.test.ts`.

- [ ] **Step 1:** Modify `src/tools/deps.ts` — add the preset store. New full content:
```typescript
import type { GeminiClient } from '../gemini/types.js';
import type { AssetStore } from '../store/assetStore.js';
import type { PresetStore } from '../store/presetStore.js';
import type { Session } from '../session/session.js';
import type { Config } from '../config.js';

export interface ToolDeps {
  client: GeminiClient;
  store: AssetStore;
  presets: PresetStore;
  session: Session;
  config: Config;
}
```

- [ ] **Step 2: failing test** `tests/tools/presets.test.ts`:
```typescript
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
```

- [ ] **Step 3:** Run `npx vitest run tests/tools/presets.test.ts` → FAIL.

- [ ] **Step 4:** implement `src/tools/presets.ts`:
```typescript
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { errorResult, type CallToolResult } from './result.js';

export const savePresetInput = {
  name: z.string().describe('Имя пресета'),
  style: z.string().describe('Описание стиля, которое подмешивается в промпт'),
};

export async function savePresetHandler(
  input: { name: string; style: string },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    await deps.presets.save({ name: input.name, style: input.style });
    return { content: [{ type: 'text', text: `Пресет "${input.name}" сохранён.` }] };
  } catch (err) {
    return errorResult(err);
  }
}

export async function listPresetsHandler(_input: Record<string, never>, deps: ToolDeps): Promise<CallToolResult> {
  const presets = await deps.presets.list();
  if (presets.length === 0) {
    return { content: [{ type: 'text', text: 'Пресетов пока нет. Создай через save_preset.' }] };
  }
  const lines = presets.map((p) => `• ${p.name}: ${p.style}`).join('\n');
  return { content: [{ type: 'text', text: lines }] };
}

export function registerPresetTools(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'save_preset',
    { title: 'Save style preset', description: 'Сохранить именованный пресет стиля для повторного использования в генерации.', inputSchema: savePresetInput },
    (input) => savePresetHandler(input, deps) as any,
  );
  server.registerTool(
    'list_presets',
    { title: 'List style presets', description: 'Показать сохранённые пресеты стиля.', inputSchema: {} },
    () => listPresetsHandler({}, deps) as any,
  );
}
```

- [ ] **Step 5:** Run `npx vitest run tests/tools/presets.test.ts` → 2 PASS. Then `npx vitest run` (full). NOTE: existing tool tests construct `ToolDeps` literals without `presets` and will now FAIL to type-check at build, but vitest runs TS without type-checking, so they still pass at runtime. They WILL be updated in Task 5/6 where touched. Do not edit other test files in this task.

- [ ] **Step 6:** Commit: `git add src/tools/deps.ts src/tools/presets.ts tests/tools/presets.test.ts && git commit -m "feat: save_preset / list_presets tools; ToolDeps gains preset store"`

---

## Task 4: Gallery + show_asset tools

**Files:** Create `src/tools/gallery.ts`, Create `tests/tools/gallery.test.ts`.

- [ ] **Step 1: failing test** `tests/tools/gallery.test.ts`:
```typescript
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
});
```

- [ ] **Step 2:** Run `npx vitest run tests/tools/gallery.test.ts` → FAIL.

- [ ] **Step 3:** implement `src/tools/gallery.ts`:
```typescript
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';

export const galleryInput = {
  limit: z.number().int().positive().optional().describe('Сколько последних показать (по умолчанию 20)'),
};

export async function galleryHandler(
  input: { limit?: number },
  deps: ToolDeps,
): Promise<CallToolResult> {
  const all = await deps.store.list();
  if (all.length === 0) {
    return { content: [{ type: 'text', text: 'Галерея пуста — ещё ничего не сгенерировано.' }] };
  }
  const sorted = [...all].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const limit = input.limit ?? 20;
  const lines = sorted.slice(0, limit).map((m) => {
    const parent = m.parentId ? ` ← ${m.parentId}` : '';
    return `• ${m.id} [${m.kind}] "${m.prompt}" (${m.model})${parent} — ${m.createdAt}`;
  });
  return { content: [{ type: 'text', text: lines.join('\n') }] };
}

export const showAssetInput = {
  id: z.string().describe('id ассета из галереи'),
};

export async function showAssetHandler(
  input: { id: string },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    const manifest = await deps.store.get(input.id);
    const bytes = await deps.store.readBytes(input.id);
    if (!manifest || !bytes) throw new Error(`Ассет с id="${input.id}" не найден.`);
    return imageResult({ data: bytes, mimeType: manifest.mimeType }, `${manifest.id} [${manifest.kind}] "${manifest.prompt}" — файл: ${manifest.file}`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerGalleryTools(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'gallery',
    { title: 'Gallery', description: 'Показать список прошлых генераций с метаданными (id, промпт, модель, родитель, дата).', inputSchema: galleryInput },
    (input) => galleryHandler(input, deps) as any,
  );
  server.registerTool(
    'show_asset',
    { title: 'Show asset', description: 'Показать сохранённую картинку по её id (из галереи).', inputSchema: showAssetInput },
    (input) => showAssetHandler(input, deps) as any,
  );
}
```

- [ ] **Step 4:** Run targeted test → 4 PASS; then full suite.

- [ ] **Step 5:** Commit: `git add src/tools/gallery.ts tests/tools/gallery.test.ts && git commit -m "feat: gallery + show_asset tools"`

---

## Task 5: Cost line + preset in generate_image; cost line in edit_image

**Files:** Modify `src/tools/generateImage.ts`, Modify `src/tools/editImage.ts`, Modify `tests/tools/generateImage.test.ts`, Modify `tests/tools/editImage.test.ts`.

- [ ] **Step 1:** Replace `tests/tools/generateImage.test.ts` ENTIRELY with (adds `presets` to deps, asserts cost line + preset behavior):
```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
import { PresetStore } from '../../src/store/presetStore.js';
import { Session } from '../../src/session/session.js';
import type { ToolDeps } from '../../src/tools/deps.js';

async function makeDeps(): Promise<{ deps: ToolDeps; dir: string; calls: { prompt: string; model: string }[] }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gsm-'));
  const calls: { prompt: string; model: string }[] = [];
  const client = {
    generateImage: async (a: { prompt: string; model: string }) => { calls.push(a); return { data: Buffer.from('IMG'), mimeType: 'image/png' }; },
    editImage: async () => ({ data: Buffer.from('E'), mimeType: 'image/png' }),
    generateVideo: async () => ({ data: Buffer.from('V'), mimeType: 'video/mp4' }),
  };
  const deps: ToolDeps = {
    client, store: new AssetStore(dir), presets: new PresetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir, calls };
}

describe('generateImageHandler', () => {
  let dir: string; let deps: ToolDeps; let calls: { prompt: string; model: string }[];
  beforeEach(async () => { ({ deps, dir, calls } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('generates, stores asset, sets session, returns image content with cost line', async () => {
    const res = await generateImageHandler({ prompt: 'a red cat' }, deps);
    expect(res.isError).toBeFalsy();
    expect(res.content.find((c: any) => c.type === 'image')).toBeTruthy();
    const text = (res.content.find((c: any) => c.type === 'text') as any).text;
    expect(text).toContain('$0.04');
    const list = await deps.store.list();
    expect(list[0].prompt).toBe('a red cat');
    expect(deps.session.getLastImageId()).toBe(list[0].id);
  });

  it('applies a saved preset by appending its style to the prompt', async () => {
    await deps.presets.save({ name: 'brand', style: 'soft pastel, minimal' });
    await generateImageHandler({ prompt: 'a logo', preset: 'brand' }, deps);
    expect(calls[0].prompt).toBe('a logo, soft pastel, minimal');
  });

  it('errors when preset not found', async () => {
    const res = await generateImageHandler({ prompt: 'x', preset: 'missing' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('missing');
  });

  it('returns isError result when client throws', async () => {
    deps.client.generateImage = async () => { throw new Error('quota exceeded'); };
    const res = await generateImageHandler({ prompt: 'x' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('quota exceeded');
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/tools/generateImage.test.ts` → FAIL (preset param + cost not implemented).

- [ ] **Step 3:** Replace `src/tools/generateImage.ts` ENTIRELY:
```typescript
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import { estimateCost } from '../cost/pricing.js';
import type { AssetManifest } from '../store/types.js';

export const generateImageInput = {
  prompt: z.string().describe('Что нарисовать'),
  model: z.string().optional().describe('Переопределить модель (по умолчанию Imagen 4)'),
  preset: z.string().optional().describe('Имя сохранённого пресета стиля (его стиль добавится к промпту)'),
};

export async function generateImageHandler(
  input: { prompt: string; model?: string; preset?: string },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    let prompt = input.prompt;
    if (input.preset) {
      const preset = await deps.presets.get(input.preset);
      if (!preset) throw new Error(`Пресет "${input.preset}" не найден.`);
      prompt = `${prompt}, ${preset.style}`;
    }
    const model = input.model ?? deps.config.defaultImageModel;
    const media = await deps.client.generateImage({ prompt, model });
    const id = randomUUID().slice(0, 8);
    const manifest: AssetManifest = {
      id, parentId: null, kind: 'image', prompt, model,
      file: `${id}.${extFromMime(media.mimeType)}`, mimeType: media.mimeType,
      createdAt: new Date().toISOString(),
    };
    await deps.store.save(manifest, media.data);
    deps.session.setLastImageId(id);
    const cost = estimateCost({ kind: 'image', model });
    return imageResult(media, `Готово. id=${id}, файл: ${manifest.file} (в ${deps.config.workingDir}). Стоимость: ${cost.text}.`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerGenerateImage(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'generate_image',
    { title: 'Generate image', description: 'Сгенерировать изображение по тексту через Gemini (Imagen 4). Можно указать preset стиля.', inputSchema: generateImageInput },
    (input) => generateImageHandler(input, deps) as any,
  );
}
```

- [ ] **Step 4:** Run `npx vitest run tests/tools/generateImage.test.ts` → 4 PASS.

- [ ] **Step 5:** Replace `tests/tools/editImage.test.ts` ENTIRELY (adds `presets` to deps + cost-line assertion):
```typescript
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
});
```

- [ ] **Step 6:** Replace `src/tools/editImage.ts` ENTIRELY:
```typescript
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import { estimateCost } from '../cost/pricing.js';
import type { AssetManifest } from '../store/types.js';

export const editImageInput = {
  id: z.string().describe('id ранее сгенерированного изображения'),
  prompt: z.string().describe('Что изменить'),
  model: z.string().optional(),
};

export async function editImageHandler(
  input: { id: string; prompt: string; model?: string },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    const source = await deps.store.get(input.id);
    const bytes = await deps.store.readBytes(input.id);
    if (!source || !bytes) throw new Error(`Изображение с id="${input.id}" не найдено.`);
    const model = input.model ?? deps.config.editModel;
    const media = await deps.client.editImage({
      prompt: input.prompt, model, image: { data: bytes, mimeType: source.mimeType },
    });
    const id = randomUUID().slice(0, 8);
    const manifest: AssetManifest = {
      id, parentId: source.id, kind: 'image', prompt: input.prompt, model,
      file: `${id}.${extFromMime(media.mimeType)}`, mimeType: media.mimeType,
      createdAt: new Date().toISOString(),
    };
    await deps.store.save(manifest, media.data);
    deps.session.setLastImageId(id);
    const cost = estimateCost({ kind: 'image', model });
    return imageResult(media, `Готово. id=${id} (правка ${source.id}), файл: ${manifest.file}. Стоимость: ${cost.text}.`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerEditImage(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'edit_image',
    { title: 'Edit image', description: 'Отредактировать сохранённое изображение по его id и текстовой инструкции.', inputSchema: editImageInput },
    (input) => editImageHandler(input, deps) as any,
  );
}
```

- [ ] **Step 7:** Run `npx vitest run tests/tools/generateImage.test.ts tests/tools/editImage.test.ts tests/tools/iterate.test.ts` → all PASS (iterate delegates to editImage; its test already builds deps — but iterate.test.ts lacks `presets`; update it: add `import { PresetStore }` and `presets: new PresetStore(dir),` into that file's deps literal too). Then run full suite.

- [ ] **Step 8:** Commit: `git add -A && git commit -m "feat: cost line in image tools; preset support in generate_image"`

---

## Task 6: Veo confirm gate + cost

**Files:** Modify `src/tools/generateVideo.ts`, Modify `tests/tools/generateVideo.test.ts`.

- [ ] **Step 1:** Replace `tests/tools/generateVideo.test.ts` ENTIRELY:
```typescript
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
});
```

- [ ] **Step 2:** Run `npx vitest run tests/tools/generateVideo.test.ts` → FAIL.

- [ ] **Step 3:** Replace `src/tools/generateVideo.ts` ENTIRELY:
```typescript
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import { estimateCost } from '../cost/pricing.js';
import type { AssetManifest } from '../store/types.js';

export const generateVideoInput = {
  prompt: z.string().describe('Что снять'),
  model: z.string().optional(),
  confirm: z.boolean().optional().describe('Подтверждение генерации видео (платно). Без него вернётся только смета.'),
};

export async function generateVideoHandler(
  input: { prompt: string; model?: string; confirm?: boolean },
  deps: ToolDeps,
): Promise<CallToolResult> {
  const model = input.model ?? deps.config.videoModel;
  const cost = estimateCost({ kind: 'video', model });
  if (!input.confirm) {
    return { content: [{ type: 'text', text: `Видео через ${model} стоит примерно ${cost.text}. Это платно. Чтобы сгенерировать, вызови ещё раз с confirm: true.` }] };
  }
  try {
    const media = await deps.client.generateVideo({ prompt: input.prompt, model });
    const id = randomUUID().slice(0, 8);
    const manifest: AssetManifest = {
      id, parentId: null, kind: 'video', prompt: input.prompt, model,
      file: `${id}.${extFromMime(media.mimeType)}`, mimeType: media.mimeType,
      createdAt: new Date().toISOString(),
    };
    await deps.store.save(manifest, media.data);
    return imageResult(media, `Видео готово. id=${id}, файл: ${manifest.file} (в ${deps.config.workingDir}). Стоимость: ${cost.text}.`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerGenerateVideo(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'generate_video',
    { title: 'Generate video', description: 'Сгенерировать видео по тексту через Gemini (Veo). Платно: без confirm:true вернёт смету. v1 ждёт завершения рендера.', inputSchema: generateVideoInput },
    (input) => generateVideoHandler(input, deps) as any,
  );
}
```

- [ ] **Step 4:** Run `npx vitest run tests/tools/generateVideo.test.ts` → 3 PASS, then full suite.

- [ ] **Step 5:** Commit: `git add src/tools/generateVideo.ts tests/tools/generateVideo.test.ts && git commit -m "feat: generate_video cost gate (confirm) + cost line"`

---

## Task 7: Server wiring + build + smoke

**Files:** Modify `src/server.ts`.

- [ ] **Step 1:** Replace `src/server.ts` ENTIRELY:
```typescript
import { GoogleGenAI } from '@google/genai';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { RealGeminiClient } from './gemini/client.js';
import { AssetStore } from './store/assetStore.js';
import { PresetStore } from './store/presetStore.js';
import { Session } from './session/session.js';
import type { ToolDeps } from './tools/deps.js';
import { registerGenerateImage } from './tools/generateImage.js';
import { registerEditImage } from './tools/editImage.js';
import { registerIterate } from './tools/iterate.js';
import { registerGenerateVideo } from './tools/generateVideo.js';
import { registerPresetTools } from './tools/presets.js';
import { registerGalleryTools } from './tools/gallery.js';

export async function startServer(): Promise<void> {
  const config = loadConfig();
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  const deps: ToolDeps = {
    client: new RealGeminiClient(ai as any),
    store: new AssetStore(config.workingDir),
    presets: new PresetStore(config.workingDir),
    session: new Session(),
    config,
  };

  const server = new McpServer({ name: 'gemini-studio-mcp', version: '0.2.0' });
  registerGenerateImage(server, deps);
  registerEditImage(server, deps);
  registerIterate(server, deps);
  registerGenerateVideo(server, deps);
  registerPresetTools(server, deps);
  registerGalleryTools(server, deps);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
```

- [ ] **Step 2:** Bump version in `package.json` from `0.1.0` to `0.2.0`.

- [ ] **Step 3:** Run `npm run build` → clean. Then `npx vitest run` → ALL pass.

- [ ] **Step 4:** Smoke without key: `env -u GEMINI_API_KEY node dist/index.js` → friendly message + exit 1.

- [ ] **Step 5:** Commit: `git add -A && git commit -m "feat: wire preset + gallery tools, bump to 0.2.0"`

---

## Task 8: Docs

**Files:** Modify `README.md`, Modify `CHANGELOG.md`.

- [ ] **Step 1:** In `README.md`, add these rows to the Tools table (after `generate_video`):
```
| `save_preset` / `list_presets` | Save and reuse named style presets. |
| `gallery` / `show_asset` | Browse past generations by metadata and re-open any by id. |
```
And add to the Configuration/usage area a short note:
```
**Cost awareness:** image tools report an estimated price; `generate_video` is paid and returns an estimate first — pass `confirm: true` to actually render.
```

- [ ] **Step 2:** Prepend to `CHANGELOG.md` (under the title) a new section:
```
## [0.2.0] - 2026-05-31

### Added
- Style presets: `save_preset` / `list_presets`; `generate_image` accepts a `preset`.
- Gallery: `gallery` (list past generations) and `show_asset` (re-open by id).
- Cost awareness: image tools show an estimated price; `generate_video` returns an estimate and requires `confirm: true` to render.
```

- [ ] **Step 3:** Commit: `git add README.md CHANGELOG.md && git commit -m "docs: document presets, gallery, cost awareness (v0.2.0)"`

---

## Self-Review

**Spec coverage:** Presets → Tasks 2,3,5. Gallery + show_asset → Task 4. Cost estimate (images) → Tasks 1,5. Cost gate (Veo confirm) → Tasks 1,6. Wiring → Task 7. Docs → Task 8. `set_config` intentionally OUT of scope.

**Placeholder scan:** none — every step has concrete code/commands.

**Type consistency:** `ToolDeps` gains `presets: PresetStore` (Task 3) and ALL test deps literals are updated where touched (Tasks 3,4,5,6) — note in Task 5 Step 7 to also patch `iterate.test.ts`'s deps literal. `CostEstimate`/`estimateCost` signature consistent (Task 1 ↔ 5,6). `Preset` shape consistent (Tasks 2,3). New register fns (`registerPresetTools`, `registerGalleryTools`) match server wiring (Task 7).

**Note on publishing:** Republishing to npm (v0.2.0) is a SEPARATE manual step after the plan (needs the 2FA token again) — not part of this plan.
