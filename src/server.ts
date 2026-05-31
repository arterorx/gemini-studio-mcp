import { GoogleGenAI } from '@google/genai';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadConfig } from './config.js';
import { RealGeminiClient } from './gemini/client.js';
import { AssetStore } from './store/assetStore.js';
import { PresetStore } from './store/presetStore.js';
import { Session } from './session/session.js';
import type { ToolDeps } from './tools/deps.js';
import { registerGenerateImage } from './tools/generateImage.js';
import { registerEditImage } from './tools/editImage.js';
import { registerIterate } from './tools/iterate.js';
import { registerGenerateVideo } from './tools/generateVideo.js';
import { registerPresetTools } from './tools/presets.js';
import { registerGalleryTools } from './tools/gallery.js';

export async function startServer(): Promise<void> {
  const config = loadConfig();
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  const deps: ToolDeps = {
    client: new RealGeminiClient(ai as any),
    store: new AssetStore(config.workingDir),
    presets: new PresetStore(config.workingDir),
    session: new Session(),
    config,
  };

  const server = new McpServer({ name: 'gemini-studio-mcp', version: '0.2.0' });
  registerGenerateImage(server, deps);
  registerEditImage(server, deps);
  registerIterate(server, deps);
  registerGenerateVideo(server, deps);
  registerPresetTools(server, deps);
  registerGalleryTools(server, deps);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
