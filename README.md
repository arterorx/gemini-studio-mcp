<div align="center">

# 🎨 Gemini Studio MCP

**Generate _and iteratively refine_ images & video — right inside Claude, Cursor, or any MCP client.**

Powered by Google's Gemini API (Imagen 4 · Gemini 3 Pro Image · Veo 3.1).

[![npm version](https://img.shields.io/npm/v/gemini-studio-mcp.svg)](https://www.npmjs.com/package/gemini-studio-mcp)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![node](https://img.shields.io/badge/node-%E2%89%A520-brightgreen.svg)](https://nodejs.org)
[![MCP](https://img.shields.io/badge/Model%20Context%20Protocol-server-purple.svg)](https://modelcontextprotocol.io)

</div>

---

## Why this one?

Most Gemini image MCPs are thin wrappers: _call → file → done_. The moment you want to **change** something, you start over from a blank prompt.

**Gemini Studio MCP keeps the thread.** It remembers what you just made and lets you refine it in plain words — _"make the suit gold, swap the sky for a nebula"_ — while keeping the same subject. Every result is saved with its full lineage (prompt, model, parent), so your work is reproducible.

> Tell it _what to change_, not how. The character stays; only what you asked changes.

### Generate → Iterate (same cat, one sentence later)

| `generate_image` | `iterate` → "gold suit, purple nebula sky" |
|:---:|:---:|
| ![generate](./assets/showcase-generate.png) | ![iterate](./assets/showcase-iterate.jpg) |

*Both produced through this server, end-to-end. Notice the cat, pose and Martian ground are preserved — only the requested changes applied.*

---

## Features

- 🖼️ **Text → image** via Imagen 4
- 🔁 **Conversational iteration** — refine the last (or any) image by describing the change; the subject stays consistent
- ✏️ **Targeted edits** of any stored image by id
- 🎬 **Text → video** via Veo (auto-downloads the rendered clip)
- 🧬 **Lineage & reproducibility** — every asset saved with `{ prompt, model, parentId, ... }` next to the file
- 🪄 **Zero-friction setup** — one line in your MCP config; a friendly hint instead of a stack trace if the key is missing

## Installation

Add to your MCP client config (Claude Code, Claude Desktop, Cursor, …):

```json
{
  "mcpServers": {
    "gemini-studio": {
      "command": "npx",
      "args": ["-y", "gemini-studio-mcp"],
      "env": { "GEMINI_API_KEY": "YOUR_KEY" }
    }
  }
}
```

Get a key at **https://aistudio.google.com/apikey** — then restart your client.

## Tools

| Tool | What it does |
|---|---|
| `generate_image` | Text → image (Imagen 4). |
| `edit_image` | Edit a stored image by `id` with a text instruction. |
| `iterate` | Refine the **last** (or a given) image in words — _"warmer", "different angle", "same character"_. |
| `generate_video` | Text → video (Veo). v1 waits for the render to finish. |
| `save_preset` / `list_presets` | Save and reuse named style presets. |
| `gallery` / `show_asset` | Browse past generations by metadata and re-open any by id. |

### Example conversation

> **You:** generate an image: a ginger cat in an astronaut suit on Mars, Earth in the sky
> **→** `generate_image` returns the image and saves it.
>
> **You:** make the suit gold and the sky a purple nebula
> **→** `iterate` returns the same cat, restyled — saved with `parentId` pointing at the original.

## Configuration

| Variable | Purpose | Default |
|---|---|---|
| `GEMINI_API_KEY` | Gemini API key (**required**) | — |
| `GEMINI_STUDIO_DIR` | Output folder for assets | `./.gemini-studio` |
| `GEMINI_IMAGE_MODEL` | Image generation model | `imagen-4.0-generate-001` |
| `GEMINI_EDIT_MODEL` | Edit / iterate model | `gemini-3-pro-image-preview` |
| `GEMINI_VIDEO_MODEL` | Video model | `veo-3.1-generate-preview` |
| `GEMINI_AUTO_TRANSLATE` | Auto-translate non-English prompts | `true` |
| `GEMINI_TRANSLATE_MODEL` | Model used for translation | `gemini-2.5-flash` |

**Cost awareness:** image tools report an estimated price; `generate_video` is paid and returns an estimate first — pass `confirm: true` to actually render.

> **Tip:** when launched via `npx` from a desktop client, the process working directory may be non-obvious — set `GEMINI_STUDIO_DIR` to an absolute path so you can always find your output.

> **Multilingual:** non-English prompts are auto-translated to English before generation (Imagen follows English best). Disable per call with `translate: false`, or globally with `GEMINI_AUTO_TRANSLATE=false`.

## How it works

```
your client ──stdio──> gemini-studio-mcp ──> @google/genai ──> Gemini API
                              │
                              ├─ AssetStore   (media file + <id>.json manifest + index.json)
                              └─ Session      (remembers the last image, so `iterate` just works)
```

Each generation writes the media file plus a manifest:

```json
{ "id": "3968fcb4", "parentId": null, "kind": "image",
  "prompt": "a ginger cat ...", "model": "imagen-4.0-generate-001",
  "file": "3968fcb4.png", "mimeType": "image/png", "createdAt": "..." }
```

`parentId` links an edit/iteration back to its source — that chain is what powers consistent, reproducible refinement.

## Verified

Tested against the live Gemini API: ✅ `generate_image` (Imagen 4) · ✅ `edit_image` / `iterate` (Gemini 3 Pro Image) · ✅ `generate_video` (Veo, auto-downloaded MP4).

## Roadmap

- **v0.1 — core:** generate · edit · iterate · video, with asset lineage.
- **v0.2 — studio:** style presets, gallery & `show_asset`, cost estimates (with a `confirm` gate on paid video).
- **v0.3 — multilingual (current):** non-English prompts auto-translated to English for better adherence.
- **Next:** non-blocking / resumable video jobs with progress.

## Development

```bash
npm install
npm run build      # tsc → dist/
npm test           # vitest (unit tests, no API calls)
```

## Contributing

Issues and PRs welcome. Please keep changes focused and covered by tests.

## License

[MIT](./LICENSE) © Armen ([@arterorx](https://github.com/arterorx))
