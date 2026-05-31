export interface CostEstimate {
  usd: number;
  text: string;
}

// Приблизительные тарифы, на 2026-05. Источники: ai.google.dev/gemini-api/docs/pricing.
const IMAGE_USD: Record<string, number> = {
  'imagen-4.0-generate-001': 0.04,
  'gemini-3-pro-image-preview': 0.06,
};
const VIDEO_USD_PER_SEC: Record<string, number> = {
  'veo-3.1-generate-preview': 0.4,
};
const DEFAULT_VIDEO_SECONDS = 8;

function fmt(usd: number): string {
  return `$${usd.toFixed(2)}`;
}

export function estimateCost(opts: {
  kind: 'image' | 'video';
  model: string;
  count?: number;
  seconds?: number;
}): CostEstimate {
  if (opts.kind === 'image') {
    const per = IMAGE_USD[opts.model];
    const count = opts.count ?? 1;
    if (per === undefined) {
      return { usd: 0, text: `стоимость неизвестна для модели ${opts.model}` };
    }
    const usd = per * count;
    return { usd, text: `~${fmt(usd)} (${count} × ${fmt(per)})` };
  }
  const perSec = VIDEO_USD_PER_SEC[opts.model];
  const seconds = opts.seconds ?? DEFAULT_VIDEO_SECONDS;
  if (perSec === undefined) {
    return { usd: 0, text: `стоимость неизвестна для модели ${opts.model}` };
  }
  const usd = perSec * seconds;
  return { usd, text: `~${fmt(usd)} (${seconds}s × ${fmt(perSec)}/s)` };
}
