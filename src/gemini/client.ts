import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { GeminiClient, MediaResult } from './types.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Минимальная структурная типизация используемых вызовов @google/genai.
interface GenAiLike {
  models: {
    generateImages(args: any): Promise<any>;
    generateVideos(args: any): Promise<any>;
    generateContent(args: any): Promise<any>;
  };
  interactions: { create(args: any): Promise<any> };
  operations: { getVideosOperation(args: any): Promise<any> };
  files: { download(args: any): Promise<void> };
}

export class RealGeminiClient implements GeminiClient {
  constructor(private readonly ai: GenAiLike, private readonly opts: { pollMs?: number } = {}) {}

  async generateImage({ prompt, model }: { prompt: string; model: string }): Promise<MediaResult> {
    const res = await this.ai.models.generateImages({ model, prompt, config: { numberOfImages: 1 } });
    const img = res?.generatedImages?.[0]?.image;
    if (!img?.imageBytes) {
      throw new Error('Gemini не вернул изображение (возможно, блокировка по политике контента).');
    }
    return { data: Buffer.from(img.imageBytes, 'base64'), mimeType: img.mimeType ?? 'image/png' };
  }

  async translateToEnglish(text: string, model: string): Promise<string> {
    const res = await this.ai.models.generateContent({
      model,
      contents:
        'Translate the following image prompt to natural English. ' +
        'Output ONLY the translation — no quotes, no notes, no preamble:\n\n' + text,
    });
    const out = (res?.text ?? '').trim();
    return out || text;
  }

  async editImage({ prompt, model, image }: { prompt: string; model: string; image: MediaResult }): Promise<MediaResult> {
    const res = await this.ai.interactions.create({
      model,
      input: [
        { type: 'text', text: prompt },
        { type: 'image', data: image.data.toString('base64'), mime_type: image.mimeType },
      ],
      response_modalities: ['image'],
    });
    const out = (res?.outputs ?? []).find((o: any) => o.type === 'image');
    if (!out?.data) {
      throw new Error('Gemini не вернул отредактированное изображение (возможно, блокировка по политике контента).');
    }
    return { data: Buffer.from(out.data, 'base64'), mimeType: out.mime_type ?? 'image/png' };
  }

  async generateVideo({ prompt, model }: { prompt: string; model: string }): Promise<MediaResult> {
    let op = await this.ai.models.generateVideos({ model, source: { prompt }, config: { numberOfVideos: 1 } });
    while (!op?.done) {
      await sleep(this.opts.pollMs ?? 10000);
      op = await this.ai.operations.getVideosOperation({ operation: op });
    }
    const video = op?.response?.generatedVideos?.[0]?.video;
    if (!video) {
      throw new Error('Gemini не вернул видео (возможно, блокировка по политике контента).');
    }
    const mimeType = video.mimeType ?? 'video/mp4';
    // Veo обычно возвращает не inline-байты, а ссылку (uri); скачиваем во временный файл.
    if (video.videoBytes) {
      return { data: Buffer.from(video.videoBytes, 'base64'), mimeType };
    }
    if (video.uri) {
      const tmp = path.join(os.tmpdir(), `veo-${randomUUID()}.mp4`);
      await this.ai.files.download({ file: video, downloadPath: tmp });
      const data = await fs.readFile(tmp);
      await fs.unlink(tmp).catch(() => {});
      return { data, mimeType };
    }
    throw new Error('Gemini вернул видео без байтов и без ссылки на скачивание.');
  }
}
