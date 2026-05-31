export type AssetKind = 'image' | 'video';

export interface AssetManifest {
  id: string;
  parentId: string | null;
  kind: AssetKind;
  prompt: string;
  model: string;
  file: string;
  mimeType: string;
  createdAt: string;
}
