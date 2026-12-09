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
 * opts:
 *   overlayImage, overlayOpacity — reference ghost under the parts
 *   selectedIndex — draw transform gizmos for that element
 *   exportMode — skip overlay + gizmos
 */
var _emojiSpriteCache = Object.create(null);

function rasterizeEmoji(emoji, pixelSize) {
	var key = emoji + "@" + pixelSize,
			cached = _emojiSpriteCache[key],
			pad,
			size,
			c,
			ctx;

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

function drawOverlayContain(ctx, img, width, height, opacity) {
	var iw = img.naturalWidth || img.width,
			ih = img.naturalHeight || img.height,
			scale,
			dw,
			dh,
			dx,
			dy;

	if (!iw || !ih) return;
	scale = Math.min(width / iw, height / ih);
	dw = iw * scale;
	dh = ih * scale;
	dx = (width - dw) / 2;
	dy = (height - dh) / 2;
	ctx.save();
	ctx.globalAlpha = opacity;
	ctx.drawImage(img, dx, dy, dw, dh);
	ctx.restore();
}

function drawSelectionGizmo(ctx, el, width, height, baseSize) {
	var px = (el.x || 0.5) * width,
			py = (el.y || 0.5) * height,
			fontSize = Math.max(8, Math.round(baseSize * (el.scale || 1))),
			radius = (fontSize + fontSize * 0.3) / 2 + 10,
			handleY;

	ctx.save();
	ctx.strokeStyle = "rgba(42, 111, 94, 0.95)";
	ctx.fillStyle = "rgba(42, 111, 94, 0.95)";
	ctx.lineWidth = 2;
	ctx.setLineDash([6, 4]);
	ctx.beginPath();
	ctx.arc(px, py, radius, 0, Math.PI * 2);
	ctx.stroke();
	ctx.setLineDash([]);

	handleY = py - radius - 18;
	ctx.beginPath();
	ctx.moveTo(px, py - radius);
	ctx.lineTo(px, handleY);
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(px, handleY, 8, 0, Math.PI * 2);
	ctx.fill();

	ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
	ctx.fillStyle = "rgba(28, 25, 22, 0.85)";
	ctx.textAlign = "left";
	ctx.textBaseline = "top";
	ctx.fillText(
		(el.emoji || "") +
			"  x:" +
			(el.x || 0).toFixed(2) +
			" y:" +
			(el.y || 0).toFixed(2) +
			" r:" +
			Math.round(el.rotation || 0) +
			"° s:" +
			(el.scale || 1).toFixed(2),
		px + radius + 10,
		py - 8
	);
	ctx.restore();
}

function renderComposition(canvas, composition, opts) {
	var options = opts || {},
			width = composition.width || 1024,
			height = composition.height || 1024,
			ctx = canvas.getContext("2d"),
			elements = (composition.elements || []).slice(),
			shortest,
			baseSize,
			i,
			el,
			fontSize,
			sprite,
			drawSize,
			exportMode = !!options.exportMode;

	canvas.width = width;
	canvas.height = height;
	ctx.clearRect(0, 0, width, height);

	if (composition.background && composition.background !== "transparent") {
		ctx.fillStyle = composition.background;
		ctx.fillRect(0, 0, width, height);
	}

	if (
		!exportMode &&
		options.overlayImage &&
		(options.overlayOpacity == null ? 0.35 : options.overlayOpacity) > 0
	) {
		drawOverlayContain(
			ctx,
			options.overlayImage,
			width,
			height,
			options.overlayOpacity == null ? 0.35 : options.overlayOpacity
		);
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

	if (
		!exportMode &&
		options.selectedIndex != null &&
		options.selectedIndex >= 0 &&
		composition.elements[options.selectedIndex]
	) {
		drawSelectionGizmo(
			ctx,
			composition.elements[options.selectedIndex],
			width,
			height,
			baseSize
		);
	}
}

function compositionToPNGBlob(canvas, composition, done) {
	var exportCanvas = document.createElement("canvas");
	renderComposition(exportCanvas, composition, { exportMode: true });
	exportCanvas.toBlob(function (blob) {
		done(blob);
	}, "image/png");
}
