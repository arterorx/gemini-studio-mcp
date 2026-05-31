import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AssetManifest } from './types.js';

export class AssetStore {
  constructor(private readonly rootDir: string) {}

  private manifestPath(id: string): string { return path.join(this.rootDir, `${id}.json`); }
  private indexPath(): string { return path.join(this.rootDir, 'index.json'); }
  private mediaPath(file: string): string { return path.join(this.rootDir, path.basename(file)); }

  private queue: Promise<void> = Promise.resolve();

  save(manifest: AssetManifest, data: Buffer): Promise<void> {
    const run = this.queue.then(() => this.doSave(manifest, data));
    // keep the chain alive even if a save rejects, so later saves still run
    this.queue = run.catch(() => {});
    return run;
  }

  private async doSave(manifest: AssetManifest, data: Buffer): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    await fs.writeFile(this.mediaPath(manifest.file), data);
    await fs.writeFile(this.manifestPath(manifest.id), JSON.stringify(manifest, null, 2));
    const index = await this.list();
    const next = [...index.filter((m) => m.id !== manifest.id), manifest];
    await fs.writeFile(this.indexPath(), JSON.stringify(next, null, 2));
  }

  async get(id: string): Promise<AssetManifest | null> {
    try {
      return JSON.parse(await fs.readFile(this.manifestPath(id), 'utf8')) as AssetManifest;
    } catch { return null; }
  }

  async readBytes(id: string): Promise<Buffer | null> {
    const m = await this.get(id);
    if (!m) return null;
    try { return await fs.readFile(this.mediaPath(m.file)); }
    catch { return null; }
  }

  async list(): Promise<AssetManifest[]> {
    try {
      return JSON.parse(await fs.readFile(this.indexPath(), 'utf8')) as AssetManifest[];
    } catch { return []; }
  }
}
