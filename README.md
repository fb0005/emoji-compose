# Emoji Compose

Compose animals out of emojis — by **shape and color**, with scale, rotation, and layering.

Unlike [emoji-mosaic](https://github.com/fb0005/emoji-mosaic) (which stamps emojis as color dots), this project treats each emoji as a **part**: an amphora can be a body, feathers can be a wing, a top hat a punchline.

## Input

- **Animal name** — including precise species (`red fox`, `barn owl`, `capybara`)
- **Reference image** (optional) — subject on a plain / transparent background works best

## How it works

1. **Compose** — Gemini invents a layout from a name (+ optional guide image), returning grounded boxes
2. **Trace from image** — vision recovers each glyph’s box / rotation / flip / z, then a local pixel fit nudges the poses against the source
3. **Demo** — a calibrated amphora-bird reconstruction (no API key); each feather is still an editable layer
4. **Spatial editor** — drag / rotate / scale; reference overlay is opt-in
5. **Save PNG** — transparent export without overlay or gizmos

## Placement

Documents with `"placement": "ink-v1"` center each glyph on its visible ink. `scale: 1` makes the longest unrotated ink edge 10% of the shorter canvas side. Optional `flipX` mirrors before clockwise rotation. Older JSON without `placement` keeps the legacy font-cell layout.

## LLM note

A public static site needs a model API at runtime. Paste a **Google Gemini** key (stored in `localStorage` only). The app discovers a supported Flash/Pro model from your key’s listing.

## Dev

```sh
python3 -m http.server 8130
# offline checks
node --test tests/trace.test.cjs
# open tests/geometry.html, tests/trace-canvas.html, tests/refine.html in a browser
python3 tools/compare-reference.py path/to/export.png --min-iou 0.9
```

## License

MIT
