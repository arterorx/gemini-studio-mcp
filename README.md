# Gemini Studio MCP

MCP-сервер для генерации и **итеративной** доработки изображений и видео через Gemini API
(Imagen 4, Gemini 3 Pro Image, Veo). В отличие от тонких обёрток — помнит контекст генерации
и хранит lineage правок.

## Установка

Добавь в конфигурацию MCP (Claude Code / Claude Desktop):

```json
{
  "mcpServers": {
    "gemini-studio": {
      "command": "npx",
      "args": ["-y", "gemini-studio-mcp"],
      "env": { "GEMINI_API_KEY": "ВАШ_КЛЮЧ" }
    }
  }
}
```

Ключ берётся на https://aistudio.google.com/apikey

## Инструменты

- `generate_image` — текст → картинка (Imagen 4).
- `edit_image` — правка сохранённой картинки по id.
- `iterate` — доработать последнюю картинку словами («теплее», «другой ракурс»).
- `generate_video` — текст → видео (Veo).

Результаты сохраняются в `.gemini-studio/` (рядом — `manifest.json` и общий `index.json`).

## Переменные окружения

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `GEMINI_API_KEY` | ключ Gemini (обязательно) | — |
| `GEMINI_STUDIO_DIR` | папка вывода | `./.gemini-studio` |
| `GEMINI_IMAGE_MODEL` | модель генерации | `imagen-4.0-generate-001` |
| `GEMINI_EDIT_MODEL` | модель правки | `gemini-3-pro-image-preview` |
| `GEMINI_VIDEO_MODEL` | модель видео | `veo-3.1-generate-preview` |
