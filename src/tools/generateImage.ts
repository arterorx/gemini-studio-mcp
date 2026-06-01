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
