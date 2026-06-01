# Gemini Studio MCP — v3 (auto-translate prompts) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Automatically translate non-English (Cyrillic) prompts to English before sending to the image/video models, so Russian prompts produce results as good as English ones. On by default; overridable.

**Architecture:** A pure `needsTranslation()` detector (Cyrillic check), a `translateToEnglish()` capability on the Gemini client (cheap `gemini-2.5-flash` text call, exact translation only), and a `maybeTranslate()` tool-helper that decides per call. Generation tools translate the user's prompt/instruction first, then proceed unchanged. New optional Config fields + a per-call `translate` override.

**Tech Stack:** unchanged. Working dir `/Users/artero/Downloads/gemini-studio-mcp`. ESM, NodeNext, import local with `.js`, tests `npx vitest run`. v0.2.0 is current/published.

**Design choices (locked):** auto by default (translate when prompt contains Cyrillic); exact translation (no embellishment); can disable via `translate: false` per call or `GEMINI_AUTO_TRANSLATE=false`.

**To avoid breaking existing test literals:** new Config fields and the new client method are made OPTIONAL on their interfaces, with safe defaults in `maybeTranslate`. Mock clients that don't test translation need no change.

---

## File Structure (v3 additions/changes)

```
src/translate/detect.ts    — needsTranslation(text): boolean (Cyrillic)
src/gemini/types.ts        — MODIFY: optional translateToEnglish on GeminiClient
src/gemini/client.ts       — MODIFY: implement translateToEnglish (gemini-2.5-flash); GenAiLike += models.generateContent
src/config.ts              — MODIFY: optional autoTranslate + translateModel (+ env)
src/tools/translate.ts     — maybeTranslate(text, deps, override?) → { text, translated }
src/tools/generateImage.ts — MODIFY: translate param + maybeTranslate + note
src/tools/editImage.ts     — MODIFY: translate the instruction + note
src/tools/generateVideo.ts — MODIFY: translate the prompt + note
src/server.ts              — (no change; version bump in package.json)
```

**Shared shapes:**
```typescript
// src/tools/translate.ts
export interface TranslateResult { text: string; translated: boolean }
```

---

## Task 1: needsTranslation detector

**Files:** Create `src/translate/detect.ts`, Create `tests/translate/detect.test.ts`.

- [ ] **Step 1: failing test** `tests/translate/detect.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { needsTranslation } from '../../src/translate/detect.js';

describe('needsTranslation', () => {
  it('is true for Cyrillic text', () => {
    expect(needsTranslation('рыжий кот в скафандре')).toBe(true);
  });
  it('is false for pure English', () => {
    expect(needsTranslation('a ginger cat in a spacesuit')).toBe(false);
  });
  it('is true for mixed text containing Cyrillic', () => {
    expect(needsTranslation('cat кот')).toBe(true);
  });
  it('is false for empty string', () => {
    expect(needsTranslation('')).toBe(false);
  });
});
```

- [ ] **Step 2:** Run `npx vitest run tests/translate/detect.test.ts` → FAIL.

- [ ] **Step 3:** implement `src/translate/detect.ts`:
```typescript
// Returns true when the text contains Cyrillic characters and likely needs
// translation to English for better image-model adherence.
export function needsTranslation(text: string): boolean {
  return /[Ѐ-ӿ]/.test(text);
}
```

- [ ] **Step 4:** Run test → 4 PASS.

- [ ] **Step 5:** Commit: `git add src/translate/detect.ts tests/translate/detect.test.ts && git commit -m "feat: needsTranslation (Cyrillic detector)"`

---

## Task 2: translateToEnglish on the Gemini client

**Files:** Modify `src/gemini/types.ts`, Modify `src/gemini/client.ts`, Modify `tests/gemini/client.test.ts`.

- [ ] **Step 1:** Modify `src/gemini/types.ts` — add an OPTIONAL method to the interface. New full content:
```typescript
export interface MediaResult { data: Buffer; mimeType: string; }

export interface GeminiClient {
  generateImage(opts: { prompt: string; model: string }): Promise<MediaResult>;
  editImage(opts: { prompt: string; model: string; image: MediaResult }): Promise<MediaResult>;
  generateVideo(opts: { prompt: string; model: string }): Promise<MediaResult>;
  translateToEnglish?(text: string, model: string): Promise<string>;
}
```

- [ ] **Step 2: failing test** — append to `tests/gemini/client.test.ts` (inside the file, add a new describe block):
```typescript
import { describe as describe2 } from 'vitest';
describe('RealGeminiClient.translateToEnglish', () => {
  it('sends text to generateContent and returns trimmed text', async () => {
    let captured: any;
    const fakeAi = {
      models: {
        generateContent: async (opts: any) => { captured = opts; return { text: '  a ginger cat  ' }; },
      },
    };
    const { RealGeminiClient } = await import('../../src/gemini/client.js');
    const c = new RealGeminiClient(fakeAi as any);
    const out = await c.translateToEnglish('рыжий кот', 'gemini-2.5-flash');
    expect(out).toBe('a ginger cat');
    expect(captured.model).toBe('gemini-2.5-flash');
    expect(String(captured.contents)).toContain('рыжий кот');
  });

  it('falls back to the original text when the model returns empty', async () => {
    const fakeAi = { models: { generateContent: async () => ({ text: '' }) } };
    const { RealGeminiClient } = await import('../../src/gemini/client.js');
    const c = new RealGeminiClient(fakeAi as any);
    const out = await c.translateToEnglish('кот', 'gemini-2.5-flash');
    expect(out).toBe('кот');
  });
});
```
(Note: the existing top `import { describe, it, expect } from 'vitest';` already covers `describe`/`it`/`expect`; the extra `describe2` import line above is unnecessary — DO NOT add it. Just add the two `describe('RealGeminiClient.translateToEnglish', ...)` blocks using the existing `describe`.)

- [ ] **Step 3:** Run `npx vitest run tests/gemini/client.test.ts` → FAIL (translateToEnglish undefined).

- [ ] **Step 4:** Modify `src/gemini/client.ts`:
  (a) extend `GenAiLike.models` to include `generateContent`:
```typescript
interface GenAiLike {
  models: {
    generateImages(args: any): Promise<any>;
    generateVideos(args: any): Promise<any>;
    generateContent(args: any): Promise<any>;
  };
  interactions: { create(args: any): Promise<any> };
  operations: { getVideosOperation(args: any): Promise<any> };
  files: { download(args: any): Promise<void> };
}
```
  (b) add the method to the class (place after `generateImage`):
```typescript
  async translateToEnglish(text: string, model: string): Promise<string> {
    const res = await this.ai.models.generateContent({
      model,
      contents:
        'Translate the following image prompt to natural English. ' +
        'Output ONLY the translation — no quotes, no notes, no preamble:\n\n' + text,
    });
    const out = (res?.text ?? '').trim();
    return out || text;
  }
```

- [ ] **Step 5:** Run `npx vitest run tests/gemini/client.test.ts` → all PASS (original 4 + 2 new). Then full suite.

- [ ] **Step 6:** Commit: `git add src/gemini/types.ts src/gemini/client.ts tests/gemini/client.test.ts && git commit -m "feat: translateToEnglish via gemini text model"`

---

## Task 3: config flags + maybeTranslate helper

**Files:** Modify `src/config.ts`, Modify `tests/config.test.ts`, Create `src/tools/translate.ts`, Create `tests/tools/translate.test.ts`.

- [ ] **Step 1:** Modify `src/config.ts` — add two OPTIONAL fields and read env. New full content:
```typescript
import path from 'node:path';

export interface Config {
  apiKey: string;
  workingDir: string;
  defaultImageModel: string;
  editModel: string;
  videoModel: string;
  autoTranslate: boolean;
  translateModel: string;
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
    autoTranslate: env.GEMINI_AUTO_TRANSLATE !== 'false',
    translateModel: env.GEMINI_TRANSLATE_MODEL ?? 'gemini-2.5-flash',
  };
}
```

- [ ] **Step 2:** Add assertions to `tests/config.test.ts` — inside the existing "returns config with defaults" test add:
```typescript
    expect(cfg.autoTranslate).toBe(true);
    expect(cfg.translateModel).toBe('gemini-2.5-flash');
```
And add a new test in the same describe:
```typescript
  it('disables auto-translate when env says false', () => {
    const cfg = loadConfig({ GEMINI_API_KEY: 'k', GEMINI_AUTO_TRANSLATE: 'false' });
    expect(cfg.autoTranslate).toBe(false);
  });
```
NOTE: existing test literals elsewhere build `Config` objects WITHOUT `autoTranslate`/`translateModel`. Because `maybeTranslate` reads them defensively (`?? true` / `?? '...'`) those literals stay valid at runtime; but they will now FAIL tsc since the fields are required. To keep `tsc` clean, mark these two fields OPTIONAL in the interface instead: change the interface lines to `autoTranslate?: boolean;` and `translateModel?: string;` (keep `loadConfig` returning them). Use the OPTIONAL form. Re-paste of the interface fields:
```typescript
  autoTranslate?: boolean;
  translateModel?: string;
```

- [ ] **Step 3:** Run `npx vitest run tests/config.test.ts` → PASS (the new assertions pass because loadConfig sets them).

- [ ] **Step 4: failing test** `tests/tools/translate.test.ts`:
```typescript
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
```

- [ ] **Step 5:** Run `npx vitest run tests/tools/translate.test.ts` → FAIL.

- [ ] **Step 6:** implement `src/tools/translate.ts`:
```typescript
import type { ToolDeps } from './deps.js';
import { needsTranslation } from '../translate/detect.js';

export interface TranslateResult { text: string; translated: boolean }

export async function maybeTranslate(
  text: string,
  deps: ToolDeps,
  override?: boolean,
): Promise<TranslateResult> {
  const auto = deps.config.autoTranslate ?? true;
  const should = override === true || (override !== false && auto && needsTranslation(text));
  if (!should || !deps.client.translateToEnglish) {
    return { text, translated: false };
  }
  const model = deps.config.translateModel ?? 'gemini-2.5-flash';
  const translated = await deps.client.translateToEnglish(text, model);
  return { text: translated, translated: translated !== text };
}
```

- [ ] **Step 7:** Run `npx vitest run tests/tools/translate.test.ts` → 5 PASS. Then full suite. Then `npm run build` (must be clean — confirms the optional Config fields don't break other literals).

- [ ] **Step 8:** Commit: `git add src/config.ts tests/config.test.ts src/tools/translate.ts tests/tools/translate.test.ts && git commit -m "feat: config translate flags + maybeTranslate helper"`

---

## Task 4: integrate translation into generate_image

**Files:** Modify `src/tools/generateImage.ts`, Modify `tests/tools/generateImage.test.ts`.

- [ ] **Step 1:** Replace `src/tools/generateImage.ts` ENTIRELY:
```typescript
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import { estimateCost } from '../cost/pricing.js';
import { maybeTranslate } from './translate.js';
import type { AssetManifest } from '../store/types.js';

export const generateImageInput = {
  prompt: z.string().describe('Что нарисовать'),
  model: z.string().optional().describe('Переопределить модель (по умолчанию Imagen 4)'),
  preset: z.string().optional().describe('Имя сохранённого пресета стиля (его стиль добавится к промпту)'),
  translate: z.boolean().optional().describe('Перевести промпт на английский (по умолчанию авто при кириллице)'),
};

export async function generateImageHandler(
  input: { prompt: string; model?: string; preset?: string; translate?: boolean },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    const t = await maybeTranslate(input.prompt, deps, input.translate);
    let prompt = t.text;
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
    const note = t.translated ? ` Промпт переведён на английский: "${t.text}".` : '';
    return imageResult(media, `Готово. id=${id}, файл: ${manifest.file} (в ${deps.config.workingDir}). Стоимость: ${cost.text}.${note}`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerGenerateImage(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'generate_image',
    { title: 'Generate image', description: 'Сгенерировать изображение по тексту через Gemini (Imagen 4). Русские промпты автоматически переводятся на английский. Можно указать preset.', inputSchema: generateImageInput },
    (input) => generateImageHandler(input, deps) as any,
  );
}
```

- [ ] **Step 2:** In `tests/tools/generateImage.test.ts` — add `translateToEnglish` to the mock client and a translation test. Specifically, in `makeDeps`, add this line to the `client` object: `translateToEnglish: async (text: string) => 'translated: ' + text,`. Then add inside the describe block:
```typescript
  it('translates a Cyrillic prompt before generating and notes it', async () => {
    const res = await generateImageHandler({ prompt: 'рыжий кот' }, deps);
    expect(res.isError).toBeFalsy();
    expect(calls[0].prompt).toBe('translated: рыжий кот');
    const text = (res.content.find((c: any) => c.type === 'text') as any).text;
    expect(text).toContain('переведён');
  });

  it('does not translate an English prompt', async () => {
    await generateImageHandler({ prompt: 'a red cat' }, deps);
    expect(calls[calls.length - 1].prompt).toBe('a red cat');
  });
```

- [ ] **Step 3:** Run `npx vitest run tests/tools/generateImage.test.ts` → all PASS.

- [ ] **Step 4:** Run full suite + `npm run build` (clean).

- [ ] **Step 5:** Commit: `git add src/tools/generateImage.ts tests/tools/generateImage.test.ts && git commit -m "feat: auto-translate prompt in generate_image"`

---

## Task 5: integrate translation into edit_image and generate_video

**Files:** Modify `src/tools/editImage.ts`, Modify `src/tools/generateVideo.ts`, Modify `tests/tools/editImage.test.ts`, Modify `tests/tools/generateVideo.test.ts`.

- [ ] **Step 1:** Replace `src/tools/editImage.ts` ENTIRELY (adds translate of the instruction):
```typescript
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import { estimateCost } from '../cost/pricing.js';
import { maybeTranslate } from './translate.js';
import type { AssetManifest } from '../store/types.js';

export const editImageInput = {
  id: z.string().describe('id ранее сгенерированного изображения'),
  prompt: z.string().describe('Что изменить'),
  model: z.string().optional(),
  translate: z.boolean().optional().describe('Перевести инструкцию на английский (по умолчанию авто при кириллице)'),
};

export async function editImageHandler(
  input: { id: string; prompt: string; model?: string; translate?: boolean },
  deps: ToolDeps,
): Promise<CallToolResult> {
  try {
    const source = await deps.store.get(input.id);
    const bytes = await deps.store.readBytes(input.id);
    if (!source || !bytes) throw new Error(`Изображение с id="${input.id}" не найдено.`);
    const t = await maybeTranslate(input.prompt, deps, input.translate);
    const model = input.model ?? deps.config.editModel;
    const media = await deps.client.editImage({
      prompt: t.text, model, image: { data: bytes, mimeType: source.mimeType },
    });
    const id = randomUUID().slice(0, 8);
    const manifest: AssetManifest = {
      id, parentId: source.id, kind: 'image', prompt: t.text, model,
      file: `${id}.${extFromMime(media.mimeType)}`, mimeType: media.mimeType,
      createdAt: new Date().toISOString(),
    };
    await deps.store.save(manifest, media.data);
    deps.session.setLastImageId(id);
    const cost = estimateCost({ kind: 'image', model });
    const note = t.translated ? ` Инструкция переведена: "${t.text}".` : '';
    return imageResult(media, `Готово. id=${id} (правка ${source.id}), файл: ${manifest.file}. Стоимость: ${cost.text}.${note}`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerEditImage(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'edit_image',
    { title: 'Edit image', description: 'Отредактировать сохранённое изображение по его id и текстовой инструкции (русская инструкция переводится автоматически).', inputSchema: editImageInput },
    (input) => editImageHandler(input, deps) as any,
  );
}
```

- [ ] **Step 2:** In `tests/tools/editImage.test.ts` — add `translateToEnglish: async (text: string) => 'translated: ' + text,` to the mock `client`. The existing tests still pass (English prompts aren't translated; the lineage/cost assertions unchanged). Add one test:
```typescript
  it('translates a Cyrillic edit instruction', async () => {
    await generateImageHandler({ prompt: 'a cat' }, deps);
    const parentId = deps.session.getLastImageId()!;
    const res = await editImageHandler({ id: parentId, prompt: 'сделай теплее' }, deps);
    const child = (await deps.store.list()).find((m) => m.id !== parentId)!;
    expect(child.prompt).toBe('translated: сделай теплее');
    expect((res.content.find((c: any) => c.type === 'text') as any).text).toContain('переведена');
  });
```
(`generateImageHandler` is already imported in that test file.)

- [ ] **Step 3:** Replace `src/tools/generateVideo.ts` ENTIRELY (translate prompt, keep confirm gate):
```typescript
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolDeps } from './deps.js';
import { imageResult, errorResult, type CallToolResult } from './result.js';
import { extFromMime } from '../util/mime.js';
import { estimateCost } from '../cost/pricing.js';
import { maybeTranslate } from './translate.js';
import type { AssetManifest } from '../store/types.js';

export const generateVideoInput = {
  prompt: z.string().describe('Что снять'),
  model: z.string().optional(),
  confirm: z.boolean().optional().describe('Подтверждение генерации видео (платно). Без него вернётся только смета.'),
  translate: z.boolean().optional().describe('Перевести промпт на английский (по умолчанию авто при кириллице)'),
};

export async function generateVideoHandler(
  input: { prompt: string; model?: string; confirm?: boolean; translate?: boolean },
  deps: ToolDeps,
): Promise<CallToolResult> {
  const model = input.model ?? deps.config.videoModel;
  const cost = estimateCost({ kind: 'video', model });
  if (!input.confirm) {
    return { content: [{ type: 'text', text: `Видео через ${model} стоит ${cost.text}. Это платно. Чтобы сгенерировать, вызови ещё раз с confirm: true.` }] };
  }
  try {
    const t = await maybeTranslate(input.prompt, deps, input.translate);
    const media = await deps.client.generateVideo({ prompt: t.text, model });
    const id = randomUUID().slice(0, 8);
    const manifest: AssetManifest = {
      id, parentId: null, kind: 'video', prompt: t.text, model,
      file: `${id}.${extFromMime(media.mimeType)}`, mimeType: media.mimeType,
      createdAt: new Date().toISOString(),
    };
    await deps.store.save(manifest, media.data);
    const note = t.translated ? ` Промпт переведён: "${t.text}".` : '';
    return imageResult(media, `Видео готово. id=${id}, файл: ${manifest.file} (в ${deps.config.workingDir}). Стоимость: ${cost.text}.${note}`);
  } catch (err) {
    return errorResult(err);
  }
}

export function registerGenerateVideo(server: McpServer, deps: ToolDeps): void {
  server.registerTool(
    'generate_video',
    { title: 'Generate video', description: 'Сгенерировать видео по тексту через Gemini (Veo). Платно: без confirm:true вернёт смету. Русский промпт переводится автоматически.', inputSchema: generateVideoInput },
    (input) => generateVideoHandler(input, deps) as any,
  );
}
```

- [ ] **Step 4:** In `tests/tools/generateVideo.test.ts` — add `translateToEnglish: async (text: string) => 'translated: ' + text,` to the mock `client`. Existing tests unchanged (they use English prompts + the confirm gate). Add:
```typescript
  it('translates a Cyrillic prompt when confirmed', async () => {
    const res = await generateVideoHandler({ prompt: 'кот машет лапой', confirm: true }, deps);
    expect(res.isError).toBeFalsy();
    const list = await deps.store.list();
    expect(list[0].prompt).toBe('translated: кот машет лапой');
  });
```

- [ ] **Step 5:** Run `npx vitest run tests/tools/editImage.test.ts tests/tools/generateVideo.test.ts tests/tools/iterate.test.ts` → all PASS, then full suite, then `npm run build` (clean).

- [ ] **Step 6:** Commit: `git add -A && git commit -m "feat: auto-translate in edit_image and generate_video"`

---

## Task 6: version bump + docs + smoke

**Files:** Modify `package.json`, Modify `src/server.ts`, Modify `README.md`, Modify `CHANGELOG.md`.

- [ ] **Step 1:** Bump `package.json` version `0.2.0` → `0.3.0`. In `src/server.ts`, change the `McpServer` version string `'0.2.0'` → `'0.3.0'`.

- [ ] **Step 2:** Run `npm run build` (clean) and `npx vitest run` (ALL pass).

- [ ] **Step 3:** Smoke without key: `env -u GEMINI_API_KEY node dist/index.js` → friendly message + exit 1.

- [ ] **Step 4:** README — under the "Prompt tip" line, replace it with:
```
> **Multilingual:** non-English prompts are auto-translated to English before generation (Imagen follows English best). Disable per call with `translate: false`, or globally with `GEMINI_AUTO_TRANSLATE=false`.
```
Add two rows to the Configuration env table:
```
| `GEMINI_AUTO_TRANSLATE` | Auto-translate non-English prompts | `true` |
| `GEMINI_TRANSLATE_MODEL` | Model used for translation | `gemini-2.5-flash` |
```

- [ ] **Step 5:** CHANGELOG — prepend:
```
## [0.3.0] - 2026-05-31

### Added
- Auto-translation: non-English (Cyrillic) prompts are translated to English before generation for better image-model adherence. On by default; `translate: false` per call or `GEMINI_AUTO_TRANSLATE=false` to disable.
```

- [ ] **Step 6:** Commit: `git add -A && git commit -m "feat: bump 0.3.0 + document auto-translation"`

---

## Self-Review

**Spec coverage:** detector → T1; client translate → T2; config flags + helper → T3; generate_image → T4; edit_image + generate_video (iterate via editImage) → T5; version/docs → T6. Auto-by-default + exact translation + override → maybeTranslate (T3) and per-tool `translate` param.

**Placeholder scan:** none — concrete code throughout. (T2 Step 2 explicitly warns NOT to add the stray `describe2` import.)

**Type consistency:** `GeminiClient.translateToEnglish?` optional (T2) so existing mock clients still type-check; mock clients in translation tests add it. `Config.autoTranslate?`/`translateModel?` optional (T3) so existing Config literals still compile; `maybeTranslate` defaults defensively. `TranslateResult` shape consistent (T3 ↔ T4/T5). `needsTranslation` signature consistent (T1 ↔ T3).

**Note:** Republishing v0.3.0 to npm is a separate manual step (needs the npm token) after the plan.
