import type { ToolDeps } from './deps.js';
import { needsTranslation } from '../translate/detect.js';

export interface TranslateResult { text: string; translated: boolean }

export async function maybeTranslate(
  text: string,
  deps: ToolDeps,
  override?: boolean,
): Promise<TranslateResult> {
  const auto = deps.config.autoTranslate ?? true;
  const should = override === true || (override !== false && auto && needsTranslation(text));
  if (!should || !deps.client.translateToEnglish) {
    return { text, translated: false };
  }
  const model = deps.config.translateModel ?? 'gemini-2.5-flash';
  const translated = await deps.client.translateToEnglish(text, model);
  return { text: translated, translated: translated !== text };
}
