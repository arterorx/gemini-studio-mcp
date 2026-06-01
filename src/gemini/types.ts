export interface MediaResult { data: Buffer; mimeType: string; }

export interface GeminiClient {
  generateImage(opts: { prompt: string; model: string }): Promise<MediaResult>;
  editImage(opts: { prompt: string; model: string; image: MediaResult }): Promise<MediaResult>;
  generateVideo(opts: { prompt: string; model: string }): Promise<MediaResult>;
  translateToEnglish?(text: string, model: string): Promise<string>;
}
