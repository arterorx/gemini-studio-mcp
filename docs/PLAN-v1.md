# Gemini Studio MCP — v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Опубликовать TypeScript MCP-сервер, который генерирует и **итеративно дорабатывает** изображения (и генерирует видео) через Gemini API, с памятью контекста и lineage генераций.

**Architecture:** stdio MCP-сервер на `@modelcontextprotocol/sdk`. Тонкая обёртка `GeminiClient` над `@google/genai` (мокается в тестах). Инструменты — чистые хендлеры + регистрация. Состояние: `AssetStore` (файлы + `manifest.json` + `index.json`) и in-memory `Session` (последняя генерация для `iterate`).

**Tech Stack:** Node ≥20 (ESM), TypeScript (NodeNext), `@modelcontextprotocol/sdk`, `@google/genai`, `zod`, `vitest`.

**Scope (v1 = Слой 0 + Слой 1):** инструменты `generate_image`, `edit_image`, `iterate`, `generate_video`; zero-friction обработка ключа; хранилище ассетов с lineage. **Вне объёма v1** (отдельные планы): пресеты, галерея-инструмент, показ стоимости, `check_video`/возобновление (Слои 2-3). `generate_video` в v1 — блокирующий поллинг до готовности.

---

## File Structure

```
package.json              — ESM, bin, scripts, deps
tsconfig.json             — NodeNext, strict
vitest.config.ts          — node-окружение
src/
  index.ts                — bin-entry (shebang), грузит конфиг, стартует сервер
  server.ts               — собирает McpServer, регистрирует инструменты, stdio
  config.ts               — loadConfig(): ключ, рабочая папка, модели по умолчанию
  util/mime.ts            — extFromMime()
  gemini/
    types.ts              — GeminiClient интерфейс + результаты
    client.ts             — RealGeminiClient над @google/genai
  store/
    types.ts              — AssetManifest, AssetKind
    assetStore.ts         — save/get/list (+ index.json, lineage через parentId)
  session/
    session.ts            — Session: последняя картинка
  tools/
    deps.ts               — ToolDeps (client, store, session, config)
    result.ts             — helpers для CallToolResult (imageResult/errorResult)
    generateImage.ts      — handler + register
    editImage.ts          — handler + register
    iterate.ts            — handler + register
    generateVideo.ts      — handler + register
tests/
  config.test.ts
  store/assetStore.test.ts
  session/session.test.ts
  gemini/client.test.ts
  tools/generateImage.test.ts
  tools/editImage.test.ts
  tools/iterate.test.ts
  tools/generateVideo.test.ts
README.md
```

**Interface contracts (используются во всех задачах — держать согласованными):**

```typescript
// src/gemini/types.ts
export interface MediaResult { data: Buffer; mimeType: string; }
export interface GeminiClient {
  generateImage(opts: { prompt: string; model: string }): Promise<MediaResult>;
  editImage(opts: { prompt: string; model: string; image: MediaResult }): Promise<MediaResult>;
  generateVideo(opts: { prompt: string; model: string }): Promise<MediaResult>;
}

// src/store/types.ts
export type AssetKind = 'image' | 'video';
export interface AssetManifest {
  id: string;
  parentId: string | null;
  kind: AssetKind;
  prompt: string;
  model: string;
  file: string;        // имя файла относительно рабочей папки, напр. "a1b2c3d4.png"
  mimeType: string;
  createdAt: string;   // ISO
}
```

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "gemini-studio-mcp",
  "version": "0.1.0",
  "description": "MCP server for iterative image & video generation via the Gemini API",
  "type": "module",
  "bin": { "gemini-studio-mcp": "dist/index.js" },
  "files": ["dist"],
  "engines": { "node": ">=20" },
  "scripts": {
    "build": "tsc",
    "test": "vitest run",
    "test:watch": "vitest",
    "prepublishOnly": "npm run build"
  },
  "dependencies": {
    "@google/genai": "^1.0.0",
    "@modelcontextprotocol/sdk": "^1.0.0",
    "zod": "^3.23.0"
  },
  "devDependencies": {
    "typescript": "^5.5.0",
    "vitest": "^2.0.0",
    "@types/node": "^20.0.0"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "declaration": false,
    "sourceMap": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `vitest.config.ts`**

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
```

- [ ] **Step 4: Create `.gitignore`**

```
node_modules
dist
.gemini-studio
*.log
```

- [ ] **Step 5: Install dependencies**

Run: `npm install`
Expected: `node_modules` created, no errors. (Если точная версия `@google/genai` отличается — взять последнюю стабильную: `npm install @google/genai@latest`.)

- [ ] **Step 6: Commit**

```bash
git add package.json tsconfig.json vitest.config.ts .gitignore package-lock.json
git commit -m "chore: scaffold gemini-studio-mcp project"
```

---

## Task 2: Config module

**Files:**
- Create: `src/config.ts`
- Test: `tests/config.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/config.test.ts
import { describe, it, expect } from 'vitest';
import { loadConfig, MissingApiKeyError } from '../src/config.js';

describe('loadConfig', () => {
  it('throws MissingApiKeyError with helpful message when key absent', () => {
    expect(() => loadConfig({})).toThrow(MissingApiKeyError);
    try {
      loadConfig({});
    } catch (e) {
      expect((e as Error).message).toContain('aistudio.google.com');
    }
  });

  it('returns config with defaults when key present', () => {
    const cfg = loadConfig({ GEMINI_API_KEY: 'k', PWD: '/tmp/x' });
    expect(cfg.apiKey).toBe('k');
    expect(cfg.defaultImageModel).toBe('imagen-4.0-generate-001');
    expect(cfg.editModel).toBe('gemini-3-pro-image-preview');
    expect(cfg.videoModel).toBe('veo-3.1-generate-preview');
    expect(cfg.workingDir.endsWith('.gemini-studio')).toBe(true);
  });

  it('honours overrides from env', () => {
    const cfg = loadConfig({ GEMINI_API_KEY: 'k', GEMINI_IMAGE_MODEL: 'imagen-x', GEMINI_STUDIO_DIR: '/data/out' });
    expect(cfg.defaultImageModel).toBe('imagen-x');
    expect(cfg.workingDir).toBe('/data/out');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/config.test.ts`
Expected: FAIL — cannot find module `../src/config.js`.

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/config.ts
import path from 'node:path';

export interface Config {
  apiKey: string;
  workingDir: string;
  defaultImageModel: string;
  editModel: string;
  videoModel: string;
}

export class MissingApiKeyError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new MissingApiKeyError(
      'GEMINI_API_KEY не задан. Получи ключ на https://aistudio.google.com/apikey ' +
      'и добавь его в раздел env конфигурации этого MCP-сервера.'
    );
  }
  const baseDir = env.GEMINI_STUDIO_DIR ?? path.resolve(env.PWD ?? process.cwd(), '.gemini-studio');
  return {
    apiKey,
    workingDir: baseDir,
    defaultImageModel: env.GEMINI_IMAGE_MODEL ?? 'imagen-4.0-generate-001',
    editModel: env.GEMINI_EDIT_MODEL ?? 'gemini-3-pro-image-preview',
    videoModel: env.GEMINI_VIDEO_MODEL ?? 'veo-3.1-generate-preview',
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/config.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/config.ts tests/config.test.ts
git commit -m "feat: config loader with friendly missing-key error"
```

---

## Task 3: MIME helper + AssetStore

**Files:**
- Create: `src/util/mime.ts`, `src/store/types.ts`, `src/store/assetStore.ts`
- Test: `tests/store/assetStore.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/store/assetStore.test.ts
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/store/assetStore.test.ts`
Expected: FAIL — cannot find module `assetStore.js`.

- [ ] **Step 3: Write the implementations**

```typescript
// src/util/mime.ts
export function extFromMime(mimeType: string): string {
  const map: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp',
    'video/mp4': 'mp4',
  };
  return map[mimeType] ?? 'bin';
}
```

```typescript
// src/store/types.ts
export type AssetKind = 'image' | 'video';

export interface AssetManifest {
  id: string;
  parentId: string | null;
  kind: AssetKind;
  prompt: string;
  model: string;
  file: string;
  mimeType: string;
  createdAt: string;
}
```

```typescript
// src/store/assetStore.ts
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AssetManifest } from './types.js';

export class AssetStore {
  constructor(private readonly rootDir: string) {}

  private manifestPath(id: string): string { return path.join(this.rootDir, `${id}.json`); }
  private indexPath(): string { return path.join(this.rootDir, 'index.json'); }

  async save(manifest: AssetManifest, data: Buffer): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    await fs.writeFile(path.join(this.rootDir, manifest.file), data);
    await fs.writeFile(this.manifestPath(manifest.id), JSON.stringify(manifest, null, 2));
    const index = await this.list();
    const next = [...index.filter((m) => m.id !== manifest.id), manifest];
    await fs.writeFile(this.indexPath(), JSON.stringify(next, null, 2));
  }

  async get(id: string): Promise<AssetManifest | null> {
    try {
      return JSON.parse(await fs.readFile(this.manifestPath(id), 'utf8')) as AssetManifest;
    } catch { return null; }
  }

  async readBytes(id: string): Promise<Buffer | null> {
    const m = await this.get(id);
    if (!m) return null;
    try { return await fs.readFile(path.join(this.rootDir, m.file)); }
    catch { return null; }
  }

  async list(): Promise<AssetManifest[]> {
    try {
      return JSON.parse(await fs.readFile(this.indexPath(), 'utf8')) as AssetManifest[];
    } catch { return []; }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/store/assetStore.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/util/mime.ts src/store/types.ts src/store/assetStore.ts tests/store/assetStore.test.ts
git commit -m "feat: asset store with manifests, index and lineage field"
```

---

## Task 4: Session

**Files:**
- Create: `src/session/session.ts`
- Test: `tests/session/session.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/session/session.test.ts
import { describe, it, expect } from 'vitest';
import { Session } from '../../src/session/session.js';

describe('Session', () => {
  it('starts with no last image', () => {
    expect(new Session().getLastImageId()).toBeNull();
  });
  it('remembers the last image id', () => {
    const s = new Session();
    s.setLastImageId('xyz');
    expect(s.getLastImageId()).toBe('xyz');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/session/session.test.ts`
Expected: FAIL — cannot find module `session.js`.

- [ ] **Step 3: Write minimal implementation**

```typescript
// src/session/session.ts
export class Session {
  private lastImageId: string | null = null;
  setLastImageId(id: string): void { this.lastImageId = id; }
  getLastImageId(): string | null { return this.lastImageId; }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/session/session.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/session/session.ts tests/session/session.test.ts
git commit -m "feat: in-memory session tracking last image"
```

---

## Task 5: Gemini client wrapper

**Files:**
- Create: `src/gemini/types.ts`, `src/gemini/client.ts`
- Test: `tests/gemini/client.test.ts`

`RealGeminiClient` принимает уже сконструированный `ai`-объект (для тестируемости). Полл-логика видео живёт здесь, чтобы хендлеры остались простыми.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/gemini/client.test.ts
import { describe, it, expect } from 'vitest';
import { RealGeminiClient } from '../../src/gemini/client.js';

describe('RealGeminiClient.generateImage', () => {
  it('returns decoded bytes from generateImages', async () => {
    const fakeAi = {
      models: {
        generateImages: async () => ({
          generatedImages: [{ image: { imageBytes: Buffer.from('IMG').toString('base64'), mimeType: 'image/png' } }],
        }),
      },
    };
    const c = new RealGeminiClient(fakeAi as any);
    const r = await c.generateImage({ prompt: 'cat', model: 'imagen-4.0-generate-001' });
    expect(r.data.toString()).toBe('IMG');
    expect(r.mimeType).toBe('image/png');
  });

  it('throws a helpful error when no image returned', async () => {
    const fakeAi = { models: { generateImages: async () => ({ generatedImages: [] }) } };
    const c = new RealGeminiClient(fakeAi as any);
    await expect(c.generateImage({ prompt: 'x', model: 'm' })).rejects.toThrow(/не вернул изображение/);
  });
});

describe('RealGeminiClient.editImage', () => {
  it('sends text + image parts and decodes image output', async () => {
    let captured: any;
    const fakeAi = {
      interactions: {
        create: async (opts: any) => {
          captured = opts;
          return { outputs: [{ type: 'image', data: Buffer.from('EDITED').toString('base64'), mime_type: 'image/png' }] };
        },
      },
    };
    const c = new RealGeminiClient(fakeAi as any);
    const r = await c.editImage({
      prompt: 'make it warmer', model: 'gemini-3-pro-image-preview',
      image: { data: Buffer.from('SRC'), mimeType: 'image/png' },
    });
    expect(r.data.toString()).toBe('EDITED');
    expect(captured.input[0]).toEqual({ type: 'text', text: 'make it warmer' });
    expect(captured.input[1].type).toBe('image');
    expect(captured.response_modalities).toEqual(['image']);
  });
});

describe('RealGeminiClient.generateVideo', () => {
  it('polls until done and downloads bytes', async () => {
    let calls = 0;
    const fakeAi = {
      models: { generateVideos: async () => ({ done: false, name: 'op1' }) },
      operations: {
        getVideosOperation: async () => {
          calls += 1;
          return calls >= 2
            ? { done: true, response: { generatedVideos: [{ video: { videoBytes: Buffer.from('VID').toString('base64'), mimeType: 'video/mp4' } }] } }
            : { done: false };
        },
      },
    };
    const c = new RealGeminiClient(fakeAi as any, { pollMs: 0 });
    const r = await c.generateVideo({ prompt: 'a cat', model: 'veo-3.1-generate-preview' });
    expect(r.data.toString()).toBe('VID');
    expect(r.mimeType).toBe('video/mp4');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/gemini/client.test.ts`
Expected: FAIL — cannot find module `client.js`.

- [ ] **Step 3: Write the implementations**

```typescript
// src/gemini/types.ts
export interface MediaResult { data: Buffer; mimeType: string; }

export interface GeminiClient {
  generateImage(opts: { prompt: string; model: string }): Promise<MediaResult>;
  editImage(opts: { prompt: string; model: string; image: MediaResult }): Promise<MediaResult>;
  generateVideo(opts: { prompt: string; model: string }): Promise<MediaResult>;
}
```

```typescript
// src/gemini/client.ts
import type { GeminiClient, MediaResult } from './types.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Минимальная структурная типизация используемых вызовов @google/genai.
interface GenAiLike {
  models: {
    generateImages(args: any): Promise<any>;
    generateVideos(args: any): Promise<any>;
  };
  interactions: { create(args: any): Promise<any> };
  operations: { getVideosOperation(args: any): Promise<any> };
}

export class RealGeminiClient implements GeminiClient {
  constructor(private readonly ai: GenAiLike, private readonly opts: { pollMs?: number } = {}) {}

  async generateImage({ prompt, model }: { prompt: string; model: string }): Promise<MediaResult> {
    const res = await this.ai.models.generateImages({ model, prompt, config: { numberOfImages: 1 } });
    const img = res?.generatedImages?.[0]?.image;
    if (!img?.imageBytes) {
      throw new Error('Gemini не вернул изображение (возможно, блокировка по политике контента).');
    }
    return { data: Buffer.from(img.imageBytes, 'base64'), mimeType: img.mimeType ?? 'image/png' };
  }

  async editImage({ prompt, model, image }: { prompt: string; model: string; image: MediaResult }): Promise<MediaResult> {
    const res = await this.ai.interactions.create({
      model,
      input: [
        { type: 'text', text: prompt },
        { type: 'image', data: image.data.toString('base64'), mime_type: image.mimeType },
      ],
      response_modalities: ['image'],
    });
    const out = (res?.outputs ?? []).find((o: any) => o.type === 'image');
    if (!out?.data) {
      throw new Error('Gemini не вернул отредактированное изображение (возможно, блокировка по политике контента).');
    }
    return { data: Buffer.from(out.data, 'base64'), mimeType: out.mime_type ?? 'image/png' };
  }

  async generateVideo({ prompt, model }: { prompt: string; model: string }): Promise<MediaResult> {
    let op = await this.ai.models.generateVideos({ model, source: { prompt }, config: { numberOfVideos: 1 } });
    while (!op?.done) {
      await sleep(this.opts.pollMs ?? 10000);
      op = await this.ai.operations.getVideosOperation({ operation: op });
    }
    const video = op?.response?.generatedVideos?.[0]?.video;
    if (!video?.videoBytes) {
      throw new Error('Gemini не вернул видео (возможно, блокировка по политике контента).');
    }
    return { data: Buffer.from(video.videoBytes, 'base64'), mimeType: video.mimeType ?? 'video/mp4' };
  }
}
```

> **Note (verify at impl time):** поле байт видео в ответе Veo может называться `videoBytes` или прийти как `uri`, требующий `ai.files.download`. Уточнить по факту первого реального вызова; адаптировать `generateVideo` и его тест соответственно. Это единственное место с остаточной неопределённостью — изолировано в одном методе.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/gemini/client.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/gemini/types.ts src/gemini/client.ts tests/gemini/client.test.ts
git commit -m "feat: Gemini client wrapper (image/edit/video) with injectable ai"
```

---

## Task 6: Tool deps + result helpers + generate_image

**Files:**
- Create: `src/tools/deps.ts`, `src/tools/result.ts`, `src/tools/generateImage.ts`
- Test: `tests/tools/generateImage.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/tools/generateImage.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/tools/generateImage.test.ts`
Expected: FAIL — cannot find module `deps.js` / `generateImage.js`.

- [ ] **Step 3: Write the implementations**

```typescript
// src/tools/deps.ts
import type { GeminiClient } from '../gemini/types.js';
import type { AssetStore } from '../store/assetStore.js';
import type { Session } from '../session/session.js';
import type { Config } from '../config.js';

export interface ToolDeps {
  client: GeminiClient;
  store: AssetStore;
  session: Session;
  config: Config;
}
```

```typescript
// src/tools/result.ts
import type { MediaResult } from '../gemini/types.js';

export interface CallToolResult {
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mimeType: string }
  >;
  isError?: boolean;
}

export function imageResult(media: MediaResult, summary: string): CallToolResult {
  if (media.mimeType.startsWith('image/')) {
    return {
      content: [
        { type: 'text', text: summary },
        { type: 'image', data: media.data.toString('base64'), mimeType: media.mimeType },
      ],
    };
  }
  // не-картинки (видео) показываем только текстом — Claude-клиент откроет файл по пути
  return { content: [{ type: 'text', text: summary }] };
}

export function errorResult(err: unknown): CallToolResult {
  const message = err instanceof Error ? err.message : String(err);
  return { content: [{ type: 'text', text: `Ошибка генерации: ${message}` }], isError: true };
}
```

```typescript
// src/tools/generateImage.ts
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import type { AssetManifest } from '../store/types.js';

export const generateImageInput = {
  prompt: z.string().describe('Что нарисовать'),
  model: z.string().optional().describe('Переопределить модель (по умолчанию Imagen 4)'),
};

export async function generateImageHandler(
  input: { prompt: string; model?: string },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    const model = input.model ?? deps.config.defaultImageModel;
    const media = await deps.client.generateImage({ prompt: input.prompt, model });
    const id = randomUUID().slice(0, 8);
    const manifest: AssetManifest = {
      id, parentId: null, kind: 'image', prompt: input.prompt, model,
      file: `${id}.${extFromMime(media.mimeType)}`, mimeType: media.mimeType,
      createdAt: new Date().toISOString(),
    };
    await deps.store.save(manifest, media.data);
    deps.session.setLastImageId(id);
    return imageResult(media, `Готово. id=${id}, файл: ${manifest.file} (в ${deps.config.workingDir}).`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerGenerateImage(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'generate_image',
    { title: 'Generate image', description: 'Сгенерировать изображение по тексту через Gemini (Imagen 4).', inputSchema: generateImageInput },
    (input) => generateImageHandler(input, deps),
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/tools/generateImage.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/tools/deps.ts src/tools/result.ts src/tools/generateImage.ts tests/tools/generateImage.test.ts
git commit -m "feat: generate_image tool with asset persistence and session"
```

---

## Task 7: edit_image tool

**Files:**
- Create: `src/tools/editImage.ts`
- Test: `tests/tools/editImage.test.ts`

`edit_image` редактирует уже сохранённый ассет по его `id` (источник для правки берётся из стора).

- [ ] **Step 1: Write the failing test**

```typescript
// tests/tools/editImage.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { editImageHandler } from '../../src/tools/editImage.js';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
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
    client, store: new AssetStore(dir), session: new Session(),
    config: { apiKey: 'k', workingDir: dir, defaultImageModel: 'imagen-4.0-generate-001', editModel: 'gemini-3-pro-image-preview', videoModel: 'veo-3.1-generate-preview' },
  };
  return { deps, dir };
}

describe('editImageHandler', () => {
  let dir: string; let deps: ToolDeps;
  beforeEach(async () => { ({ deps, dir } = await makeDeps()); });
  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  it('edits an existing asset and records parentId lineage', async () => {
    await generateImageHandler({ prompt: 'a cat' }, deps);
    const parentId = deps.session.getLastImageId()!;
    const res = await editImageHandler({ id: parentId, prompt: 'make it warmer' }, deps);
    expect(res.isError).toBeFalsy();
    const list = await deps.store.list();
    const child = list.find((m) => m.id !== parentId)!;
    expect(child.parentId).toBe(parentId);
    expect(child.prompt).toBe('make it warmer');
    expect(deps.session.getLastImageId()).toBe(child.id);
  });

  it('returns isError when source asset is missing', async () => {
    const res = await editImageHandler({ id: 'nope', prompt: 'x' }, deps);
    expect(res.isError).toBe(true);
    expect((res.content[0] as any).text).toContain('nope');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/tools/editImage.test.ts`
Expected: FAIL — cannot find module `editImage.js`.

- [ ] **Step 3: Write the implementation**

```typescript
// src/tools/editImage.ts
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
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
    return imageResult(media, `Готово. id=${id} (правка ${source.id}), файл: ${manifest.file}.`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerEditImage(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'edit_image',
    { title: 'Edit image', description: 'Отредактировать сохранённое изображение по его id и текстовой инструкции.', inputSchema: editImageInput },
    (input) => editImageHandler(input, deps),
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/tools/editImage.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/tools/editImage.ts tests/tools/editImage.test.ts
git commit -m "feat: edit_image tool with parentId lineage"
```

---

## Task 8: iterate tool (киллер-фича)

**Files:**
- Create: `src/tools/iterate.ts`
- Test: `tests/tools/iterate.test.ts`

`iterate` = «доработай последнюю (или указанную) картинку словами». Без `id` берёт последнюю из сессии. Переиспользует логику правки через `editImageHandler`.

- [ ] **Step 1: Write the failing test**

```typescript
// tests/tools/iterate.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { iterateHandler } from '../../src/tools/iterate.js';
import { generateImageHandler } from '../../src/tools/generateImage.js';
import { AssetStore } from '../../src/store/assetStore.js';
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
    client, store: new AssetStore(dir), session: new Session(),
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/tools/iterate.test.ts`
Expected: FAIL — cannot find module `iterate.js`.

- [ ] **Step 3: Write the implementation**

```typescript
// src/tools/iterate.ts
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { errorResult, type CallToolResult } from './result.js';
import { editImageHandler } from './editImage.js';

export const iterateInput = {
  change: z.string().describe('Что изменить относительно текущего изображения'),
  id: z.string().optional().describe('id базового изображения (по умолчанию — последнее в сессии)'),
  model: z.string().optional(),
};

export async function iterateHandler(
  input: { change: string; id?: string; model?: string },
  deps: ToolDeps,
): Promise<CallToolResult> {
  const baseId = input.id ?? deps.session.getLastImageId();
  if (!baseId) {
    return errorResult(new Error('Нет изображения для итерации: сначала сгенерируй картинку или укажи id.'));
  }
  return editImageHandler({ id: baseId, prompt: input.change, model: input.model }, deps);
}

export function registerIterate(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'iterate',
    { title: 'Iterate on image', description: 'Доработать последнее (или указанное) изображение словами: «теплее», «тот же персонаж, другой ракурс» и т.п.', inputSchema: iterateInput },
    (input) => iterateHandler(input, deps),
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/tools/iterate.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/tools/iterate.ts tests/tools/iterate.test.ts
git commit -m "feat: iterate tool — conversational image refinement with lineage"
```

---

## Task 9: generate_video tool

**Files:**
- Create: `src/tools/generateVideo.ts`
- Test: `tests/tools/generateVideo.test.ts`

- [ ] **Step 1: Write the failing test**

```typescript
// tests/tools/generateVideo.test.ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/tools/generateVideo.test.ts`
Expected: FAIL — cannot find module `generateVideo.js`.

- [ ] **Step 3: Write the implementation**

```typescript
// src/tools/generateVideo.ts
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import type { AssetManifest } from '../store/types.js';

export const generateVideoInput = {
  prompt: z.string().describe('Что снять'),
  model: z.string().optional(),
};

export async function generateVideoHandler(
  input: { prompt: string; model?: string },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    const model = input.model ?? deps.config.videoModel;
    const media = await deps.client.generateVideo({ prompt: input.prompt, model });
    const id = randomUUID().slice(0, 8);
    const manifest: AssetManifest = {
      id, parentId: null, kind: 'video', prompt: input.prompt, model,
      file: `${id}.${extFromMime(media.mimeType)}`, mimeType: media.mimeType,
      createdAt: new Date().toISOString(),
    };
    await deps.store.save(manifest, media.data);
    return imageResult(media, `Видео готово. id=${id}, файл: ${manifest.file} (в ${deps.config.workingDir}).`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerGenerateVideo(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'generate_video',
    { title: 'Generate video', description: 'Сгенерировать видео по тексту через Gemini (Veo). v1 ждёт завершения рендера.', inputSchema: generateVideoInput },
    (input) => generateVideoHandler(input, deps),
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/tools/generateVideo.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/tools/generateVideo.ts tests/tools/generateVideo.test.ts
git commit -m "feat: generate_video tool (blocking poll) with asset persistence"
```

---

## Task 10: Server assembly + bin entry

**Files:**
- Create: `src/server.ts`, `src/index.ts`

Этот шаг — проводка; покрывается ручным smoke-тестом (полный stdio-инспектор-тест избыточен для v1).

- [ ] **Step 1: Write `src/server.ts`**

```typescript
// src/server.ts
import { GoogleGenAI } from '@google/genai';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { RealGeminiClient } from './gemini/client.js';
import { AssetStore } from './store/assetStore.js';
import { Session } from './session/session.js';
import type { ToolDeps } from './tools/deps.js';
import { registerGenerateImage } from './tools/generateImage.js';
import { registerEditImage } from './tools/editImage.js';
import { registerIterate } from './tools/iterate.js';
import { registerGenerateVideo } from './tools/generateVideo.js';

export async function startServer(): Promise<void> {
  const config = loadConfig();
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  const deps: ToolDeps = {
    client: new RealGeminiClient(ai as any),
    store: new AssetStore(config.workingDir),
    session: new Session(),
    config,
  };

  const server = new McpServer({ name: 'gemini-studio-mcp', version: '0.1.0' });
  registerGenerateImage(server, deps);
  registerEditImage(server, deps);
  registerIterate(server, deps);
  registerGenerateVideo(server, deps);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
```

- [ ] **Step 2: Write `src/index.ts` (bin entry)**

```typescript
#!/usr/bin/env node
// src/index.ts
import { startServer } from './server.js';
import { MissingApiKeyError } from './config.js';

startServer().catch((err) => {
  if (err instanceof MissingApiKeyError) {
    process.stderr.write(`\n${err.message}\n\n`);
  } else {
    process.stderr.write(`gemini-studio-mcp failed to start: ${err?.message ?? err}\n`);
  }
  process.exit(1);
});
```

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: компиляция без ошибок; создан `dist/index.js`.

- [ ] **Step 4: Verify the full test suite passes**

Run: `npm test`
Expected: все тесты из Задач 2-9 проходят (PASS).

- [ ] **Step 5: Smoke-test без ключа (zero-friction)**

Run: `node dist/index.js` (предварительно `unset GEMINI_API_KEY`)
Expected: процесс печатает дружелюбное сообщение с `https://aistudio.google.com/apikey` и завершается с кодом 1 (не стэктрейс).

- [ ] **Step 6: Smoke-test с MCP Inspector (опционально, если есть ключ)**

Run: `GEMINI_API_KEY=<твой_ключ> npx @modelcontextprotocol/inspector node dist/index.js`
Expected: инспектор показывает 4 инструмента (`generate_image`, `edit_image`, `iterate`, `generate_video`); вызов `generate_image` с `prompt` возвращает картинку и создаёт файл в `.gemini-studio/`.

- [ ] **Step 7: Commit**

```bash
git add src/server.ts src/index.ts
git commit -m "feat: wire MCP server, register tools, bin entry with friendly startup"
```

---

## Task 11: README + publish prep

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write `README.md`**

````markdown
# Gemini Studio MCP

MCP-сервер для генерации и **итеративной** доработки изображений и видео через Gemini API
(Imagen 4, Gemini 3 Pro Image, Veo). В отличие от тонких обёрток — помнит контекст генерации
и хранит lineage правок.

## Установка

Добавь в конфигурацию MCP (Claude Code / Claude Desktop):

```json
{
  "mcpServers": {
    "gemini-studio": {
      "command": "npx",
      "args": ["-y", "gemini-studio-mcp"],
      "env": { "GEMINI_API_KEY": "ВАШ_КЛЮЧ" }
    }
  }
}
```

Ключ берётся на https://aistudio.google.com/apikey

## Инструменты

- `generate_image` — текст → картинка (Imagen 4).
- `edit_image` — правка сохранённой картинки по id.
- `iterate` — доработать последнюю картинку словами («теплее», «другой ракурс»).
- `generate_video` — текст → видео (Veo).

Результаты сохраняются в `.gemini-studio/` (рядом — `manifest.json` и общий `index.json`).

## Переменные окружения

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `GEMINI_API_KEY` | ключ Gemini (обязательно) | — |
| `GEMINI_STUDIO_DIR` | папка вывода | `./.gemini-studio` |
| `GEMINI_IMAGE_MODEL` | модель генерации | `imagen-4.0-generate-001` |
| `GEMINI_EDIT_MODEL` | модель правки | `gemini-3-pro-image-preview` |
| `GEMINI_VIDEO_MODEL` | модель видео | `veo-3.1-generate-preview` |
````

- [ ] **Step 2: Commit**

```bash
git add README.md
git commit -m "docs: add README with install and tool reference"
```

- [ ] **Step 3 (опционально, при готовности к релизу): публикация**

Run: `npm publish --access public`
Expected: пакет опубликован. **Не делать без явного решения о финальном имени пакета.**

---

## Self-Review

**Spec coverage:**
- Слой 0 (каркас, клиент, zero-friction ключ) → Задачи 1, 5, 10 (smoke без ключа).
- Слой 1: `generate_image`→Задача 6; `edit_image`→Задача 7; `iterate`→Задача 8; `generate_video`→Задача 9.
- Хранение (manifest, index, parentId lineage) → Задача 3, проверяется в 6-9.
- Обработка ошибок (нет ключа, RAI, исключения клиента) → Задачи 2, 5, 6-9 (`errorResult`).
- Тестирование (юниты + мок-клиент; реальные вызовы вне CI) → во всех задачах; реальные — Задача 10 шаги 5-6.
- Слой 2-3 (пресеты, галерея-инструмент, стоимость, `check_video`) → **сознательно вне v1**, отдельные планы.

**Placeholder scan:** реального кода-плейсхолдера нет. Единственная отмеченная неопределённость — поле байт видео (`videoBytes` vs `uri`) в Задаче 5 — изолирована в одном методе с инструкцией проверить по факту.

**Type consistency:** `MediaResult`, `AssetManifest`, `ToolDeps`, `CallToolResult` определены в Задачах 5/3/6 и единообразно используются далее. Имена хендлеров (`generateImageHandler`, `editImageHandler`, `iterateHandler`, `generateVideoHandler`) и регистраторов согласованы между задачами и сборкой в Задаче 10. `Config`-поля (`defaultImageModel`/`editModel`/`videoModel`) совпадают в Задаче 2 и во всех тестах/хендлерах.
