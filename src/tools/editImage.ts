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
