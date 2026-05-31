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

Результаты сохраняются в папку `.gemini-studio/` (рядом — `manifest.json` и общий `index.json`).
По умолчанию это `.gemini-studio` в рабочей директории процесса. При запуске через `npx` из Claude
эта директория может оказаться неочевидной — поэтому рекомендуется задать абсолютный путь через
переменную `GEMINI_STUDIO_DIR` (см. таблицу ниже).

## Переменные окружения

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `GEMINI_API_KEY` | ключ Gemini (обязательно) | — |
| `GEMINI_STUDIO_DIR` | папка вывода | `./.gemini-studio` |
| `GEMINI_IMAGE_MODEL` | модель генерации | `imagen-4.0-generate-001` |
| `GEMINI_EDIT_MODEL` | модель правки | `gemini-3-pro-image-preview` |
| `GEMINI_VIDEO_MODEL` | модель видео | `veo-3.1-generate-preview` |

## Статус проверки на живом API

- ✅ **`generate_image` (Imagen 4)** — проверено на реальном ключе, работает.
- ✅ **`edit_image` / `iterate`** — проверено на реальном ключе: правка картинки словами с
  сохранением консистентности персонажа работает. Путь идёт через `interactions.create`
  (Gemini 3 Pro Image); SDK помечает этот surface как экспериментальный
  (`Interactions usage is experimental and may change`) — следить за изменениями API.
- ⏳ **`generate_video` (Veo)** — ещё НЕ проверено на живом ключе. Код читает
  `response.generatedVideos[0].video.videoBytes`. Длинные видео могут возвращаться как `uri`
  (ссылка) вместо inline-байтов — тогда понадобится скачивание через `ai.files.download`.
  `generate_video` в v1 **блокирующий** (ждёт завершения рендера); возобновляемый async — Слой 3.
