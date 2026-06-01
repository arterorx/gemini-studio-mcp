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
