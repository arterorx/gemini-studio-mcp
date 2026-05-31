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
    // cast: handler returns our CallToolResult; SDK expects its own index-signature variant (runtime-compatible).
    (input) => iterateHandler(input, deps) as any,
  );
}
