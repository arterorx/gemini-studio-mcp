export type AssetKind = 'image' | 'video';

export interface AssetManifest {
  id: string;
  parentId: string | null;
  kind: AssetKind;
  prompt: string;
  model: string;
  file: string;        // filename relative to rootDir, e.g. "aaaaaaaa.png"
  mimeType: string;
  createdAt: string;
}
