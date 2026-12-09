/**
 * Render a composition JSON onto a canvas.
 *
 * Schema:
 * {
 *   subject: string,
 *   width: number,
 *   height: number,
 *   background: "transparent" | "#rrggbb",
 *   elements: [{
 *     emoji: string,
 *     name?: string,
 *     role?: string,
 *     x: number,        // 0–1, center
 *     y: number,        // 0–1, center
 *     scale: number,    // 1 = ~10% of shortest canvas side
 *     rotation: number, // degrees
 *     z: number         // draw order, low first
 *   }]
 * }
 *
 * Emojis are first rasterized upright into ImageBitmaps / canvases, then
 * drawn with drawImage + rotate. That keeps perspective transforms reliable
 * across browsers that refuse to rotate color-emoji fillText glyphs.
 */
var _emojiSpriteCache = Object.create(null);

function rasterizeEmoji(emoji, pixelSize) {
	var key = emoji + "@" + pixelSize,
			cached = _emojiSpriteCache[key],
			pad, size, c, ctx;

	if (cached) return cached;

	pad = Math.ceil(pixelSize * 0.15);
	size = pixelSize + pad * 2;
	c = document.createElement("canvas");
	c.width = size;
	c.height = size;
	ctx = c.getContext("2d");
	ctx.clearRect(0, 0, size, size);
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font =
		pixelSize +
		"px Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif";
	ctx.fillText(emoji, size / 2, size / 2 + pixelSize * 0.04);
	_emojiSpriteCache[key] = c;
	return c;
}

function renderComposition(canvas, composition) {
	var width = composition.width || 1024,
			height = composition.height || 1024,
			ctx = canvas.getContext("2d"),
			elements = (composition.elements || []).slice(),
			shortest,
			baseSize,
			i,
			el,
			fontSize,
			sprite,
			drawSize;

	canvas.width = width;
	canvas.height = height;
	ctx.clearRect(0, 0, width, height);

	if (composition.background && composition.background !== "transparent") {
		ctx.fillStyle = composition.background;
		ctx.fillRect(0, 0, width, height);
	}

	elements.sort(function (a, b) {
		return (a.z || 0) - (b.z || 0);
	});

	shortest = Math.min(width, height);
	baseSize = shortest * 0.1;

	for (i = 0; i < elements.length; i++) {
		el = elements[i];
		if (!el || !el.emoji) continue;
		fontSize = Math.max(8, Math.round(baseSize * (el.scale || 1)));
		sprite = rasterizeEmoji(el.emoji, fontSize);
		drawSize = sprite.width;

		ctx.save();
		ctx.translate((el.x || 0.5) * width, (el.y || 0.5) * height);
		ctx.rotate(((el.rotation || 0) * Math.PI) / 180);
		ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
		ctx.restore();
	}
}

function compositionToPNGBlob(canvas, done) {
	canvas.toBlob(function (blob) {
		done(blob);
	}, "image/png");
}
