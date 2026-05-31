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
