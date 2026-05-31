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
    // cast: handler returns our CallToolResult; SDK expects its own index-signature variant (runtime-compatible).
    (input) => generateImageHandler(input, deps) as any,
  );
}
