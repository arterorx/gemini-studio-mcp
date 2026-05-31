import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface Preset {
  name: string;
  style: string;
}

export class PresetStore {
  private queue: Promise<void> = Promise.resolve();
  constructor(private readonly rootDir: string) {}

  private file(): string { return path.join(this.rootDir, 'presets.json'); }

  async list(): Promise<Preset[]> {
    try {
      return JSON.parse(await fs.readFile(this.file(), 'utf8')) as Preset[];
    } catch { return []; }
  }

  async get(name: string): Promise<Preset | null> {
    const found = (await this.list()).find((p) => p.name === name);
    return found ?? null;
  }

  save(preset: Preset): Promise<void> {
    const run = this.queue.then(() => this.doSave(preset));
    this.queue = run.catch(() => {});
    return run;
  }

  private async doSave(preset: Preset): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    const list = await this.list();
    const next = [...list.filter((p) => p.name !== preset.name), preset];
    await fs.writeFile(this.file(), JSON.stringify(next, null, 2));
  }
}
