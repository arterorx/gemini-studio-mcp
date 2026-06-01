import path from 'node:path';

export interface Config {
  apiKey: string;
  workingDir: string;
  defaultImageModel: string;
  editModel: string;
  videoModel: string;
  autoTranslate?: boolean;
  translateModel?: string;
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
