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
    // cast: handler returns our CallToolResult; SDK expects its own index-signature variant (runtime-compatible).
    (input) => generateVideoHandler(input, deps) as any,
  );
}
