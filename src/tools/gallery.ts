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
    { title: 'Show asset', description: 'Показать сохранённый ассет (изображение или видео) по его id.', inputSchema: showAssetInput },
    (input) => showAssetHandler(input, deps) as any,
  );
}
