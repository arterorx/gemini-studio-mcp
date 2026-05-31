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
  return { content: [{ type: 'text', text: summary }] };
}

export function errorResult(err: unknown): CallToolResult {
  const message = err instanceof Error ? err.message : String(err);
  return { content: [{ type: 'text', text: `Ошибка генерации: ${message}` }], isError: true };
}
