# Emoji Compose

Compose animals out of emojis — by **shape and color**, with scale, rotation, and layering.

Unlike [emoji-mosaic](https://github.com/fb0005/emoji-mosaic) (which stamps emojis as color dots), this project treats each emoji as a **part**: an amphora can be a body, feathers can be a wing, a top hat a punchline.

## Input

- **Animal name** (required) — including precise species (`red fox`, `barn owl`, `capybara`)
- **Reference image** (optional) — subject on a plain / transparent background works best

## How it works

1. A vision-capable LLM reads the name (+ optional image) and returns a JSON composition
2. The **spatial editor** places parts by eye: drag, rotate handle, scroll-to-scale, over a semi-transparent reference overlay
3. Export as a transparent PNG (overlay/gizmos excluded)

## LLM note

Cursor (this chat / Agent) is great for designing prompts and generating example compositions while we build.  
A **public web app** still needs a model API at runtime — v1 uses **Google Gemini** with an API key you paste locally (stored in `localStorage`, never committed).

## Dev

Open `index.html` via any static server (GitHub Pages, or `python3 -m http.server`).

```sh
python3 -m http.server 8130
```

## License

MIT
