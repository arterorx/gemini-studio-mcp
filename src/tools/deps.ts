import type { GeminiClient } from '../gemini/types.js';
import type { AssetStore } from '../store/assetStore.js';
import type { Session } from '../session/session.js';
import type { Config } from '../config.js';

export interface ToolDeps {
  client: GeminiClient;
  store: AssetStore;
  session: Session;
  config: Config;
}
