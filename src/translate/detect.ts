// Returns true when the text contains Cyrillic characters and likely needs
// translation to English for better image-model adherence.
export function needsTranslation(text: string): boolean {
  return /[Ѐ-ӿ]/.test(text);
}
