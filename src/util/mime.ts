export function extFromMime(mimeType: string): string {
  const map: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp',
    'video/mp4': 'mp4',
  };
  return map[mimeType] ?? 'bin';
}
