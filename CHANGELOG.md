# Changelog

All notable changes to this project are documented here.
This project adheres to [Semantic Versioning](https://semver.org/).

## [0.3.0] - 2026-05-31

### Added
- Auto-translation: non-English (Cyrillic) prompts are translated to English before generation for better image-model adherence. On by default; `translate: false` per call or `GEMINI_AUTO_TRANSLATE=false` to disable.

## [0.2.0] - 2026-05-31

### Added
- Style presets: `save_preset` / `list_presets`; `generate_image` accepts a `preset`.
- Gallery: `gallery` (list past generations) and `show_asset` (re-open by id).
- Cost awareness: image tools show an estimated price; `generate_video` returns an estimate and requires `confirm: true` to render.

## [0.1.0] - 2026-05-31

### Added
- Initial release (v1).
- `generate_image` — text → image via Imagen 4.
- `edit_image` — edit a stored image by id with a text instruction.
- `iterate` — refine the last (or a given) image in plain words, preserving the subject.
- `generate_video` — text → video via Veo (downloads the rendered clip).
- Asset store: media files + per-asset manifests + `index.json`, with `parentId` lineage.
- In-memory session tracking the last image for one-step iteration.
- Zero-friction startup with a friendly message when `GEMINI_API_KEY` is missing.

### Verified
- All four tools tested against the live Gemini API.
