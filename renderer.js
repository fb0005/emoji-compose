/**
 * Render a composition JSON onto a canvas.
 *
 * Schema:
 * {
 *   subject: string,
 *   width: number,
 *   height: number,
 *   background: "transparent" | "#rrggbb",
 *   placement?: "ink-v1", // absent: original font-size/font-origin layout
 *   elements: [{
 *     emoji: string,
 *     name?: string,
 *     role?: string,
 *     x: number,        // 0–1, center
 *     y: number,        // 0–1, center
 *     scale: number,    // ink-v1: longest unrotated ink side / (0.1 * min(w,h))
 *     rotation: number, // degrees clockwise about (x,y)
 *     flipX?: boolean,  // mirror horizontally before rotating
 *     z: number         // draw order, low first
 *   }]
 * }
 *
 * opts:
 *   overlayImage, overlayOpacity — reference ghost under the parts
 *   selectedIndex — draw transform gizmos for that element
 *   exportMode — skip overlay + gizmos
 */
var emojiFontStack = "px Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif";
var _emojiSpriteCache = new Map();
var _emojiHitCanvas;

function cachedSprite(key, create) {
	var sprite = _emojiSpriteCache.get(key);
	if (sprite) {
		_emojiSpriteCache.delete(key);
	} else {
		sprite = create();
		if (_emojiSpriteCache.size >= 96) {
			_emojiSpriteCache.delete(_emojiSpriteCache.keys().next().value);
		}
	}
	_emojiSpriteCache.set(key, sprite);
	return sprite;
}

// Keep the original raster, its padding and baseline for unversioned documents.
function rasterizeEmoji(emoji, pixelSize) {
	return cachedSprite("legacy:" + pixelSize + ":" + emoji, function () {
		var pad = Math.ceil(pixelSize * 0.15),
				size = pixelSize + pad * 2,
				c = document.createElement("canvas"),
				ctx;
		c.width = c.height = size;
		ctx = c.getContext("2d");
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = pixelSize + emojiFontStack;
		ctx.fillText(emoji, size / 2, size / 2 + pixelSize * 0.04);
		return c;
	});
}

// Public calibration API: treat the returned native-color canvas as read-only.
// Trimming is done once per glyph, independent of composition size and zoom.
function inkSprite(emoji) {
	return cachedSprite("ink-v1:" + emoji, function () {
		var font = 256 + emojiFontStack,
				c = document.createElement("canvas"),
				ctx = c.getContext("2d", { willReadFrequently: true }),
				trimmed = document.createElement("canvas");
		ctx.font = font;
		var metrics = ctx.measureText(emoji),
				originX = Math.ceil(metrics.actualBoundingBoxLeft) + 32,
				baseline = Math.ceil(metrics.actualBoundingBoxAscent) + 32;
		c.width = Math.max(1, originX + Math.ceil(metrics.actualBoundingBoxRight) + 32);
		c.height = Math.max(1, baseline + Math.ceil(metrics.actualBoundingBoxDescent) + 32);
		ctx.font = font;
		ctx.fillText(emoji, originX, baseline);

		var w = c.width, h = c.height,
				pixels = ctx.getImageData(0, 0, w, h).data,
				left = w, top = h, right = -1, bottom = -1;
		for (var y = 0, i = 3; y < h; y++) {
			for (var x = 0; x < w; x++, i += 4) {
				if (!pixels[i]) continue;
				if (x < left) left = x;
				if (x > right) right = x;
				if (y < top) top = y;
				bottom = y;
			}
		}
		trimmed.width = Math.max(1, right - left + 1);
		trimmed.height = Math.max(1, bottom - top + 1);
		if (right >= left) {
			trimmed.getContext("2d").drawImage(c, left, top, trimmed.width, trimmed.height,
				0, 0, trimmed.width, trimmed.height);
		}
		return trimmed;
	});
}

function inkAspect(emoji) {
	var sprite = inkSprite(emoji);
	return sprite.width / sprite.height;
}

// All geometry below is in composition pixels, not normalized coordinates or CSS pixels.
function elementGeometry(composition, el) {
	var w = composition.width || 1024, h = composition.height || 1024,
			base = Math.min(w, h) * 0.1,
			ink = composition.placement === "ink-v1",
			sprite, factor = 1;
	if (ink) {
		sprite = (composition.spriteSet === "amphora-reference-v1" && referenceSprites.get(el.emoji)) || inkSprite(el.emoji);
		factor = base * Math.max(0, el.scale == null ? 1 : el.scale) / Math.max(sprite.width, sprite.height);
	} else {
		sprite = rasterizeEmoji(el.emoji, Math.max(8, Math.round(base * (el.scale || 1))));
	}
	return {
		x: (el.x == null ? 0.5 : el.x) * w, y: (el.y == null ? 0.5 : el.y) * h,
		width: sprite.width * factor, height: sprite.height * factor,
		angle: (el.rotation || 0) * Math.PI / 180, flipX: el.flipX === true,
		sprite: sprite, ink: ink
	};
}

function elementPaintOrder(composition) {
	var elements = composition.elements || [];
	return elements.map(function (_, i) { return i; })
		.filter(function (i) { return elements[i] && elements[i].emoji; })
		.sort(function (a, b) { return (elements[a].z || 0) - (elements[b].z || 0) || a - b; });
}

function paintElement(ctx, g) {
	ctx.save();
	ctx.translate(g.x, g.y);
	ctx.rotate(g.angle);
	if (g.flipX) ctx.scale(-1, 1);
	if (g.ink) ctx.imageSmoothingQuality = "high";
	ctx.drawImage(g.sprite, -g.width / 2, -g.height / 2, g.width, g.height);
	ctx.restore();
}

function elementContainsPixel(g, x, y) {
	// Reject outside the oriented box; allow an extra pixel for antialiased edges.
	var dx = x - g.x, dy = y - g.y, cos = Math.cos(g.angle), sin = Math.sin(g.angle);
	if (Math.abs(dx * cos + dy * sin) > g.width / 2 + 1 ||
			Math.abs(-dx * sin + dy * cos) > g.height / 2 + 1) return false;
	// Paint only the clicked pixel, with precisely the drawing transform and sampling
	// used for export. Transparent holes expose the element behind, even after a flip.
	if (!_emojiHitCanvas) {
		_emojiHitCanvas = document.createElement("canvas");
		_emojiHitCanvas.width = _emojiHitCanvas.height = 1;
	}
	var ctx = _emojiHitCanvas.getContext("2d", { willReadFrequently: true });
	ctx.clearRect(0, 0, 1, 1);
	ctx.save();
	ctx.translate(-Math.floor(x), -Math.floor(y));
	paintElement(ctx, g);
	ctx.restore();
	return ctx.getImageData(0, 0, 1, 1).data[3] !== 0;
}

function selectionGeometry(g) {
	var halfWidth = g.width / 2 + 6, halfHeight = g.height / 2 + 6, stem = 18,
			distance = halfHeight + stem;
	return {
		halfWidth: halfWidth, halfHeight: halfHeight, stem: stem, handleRadius: 8,
		handleX: g.x + Math.sin(g.angle) * distance,
		handleY: g.y - Math.cos(g.angle) * distance
	};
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

function drawSelectionGizmo(ctx, el, g) {
	var box = selectionGeometry(g);

	ctx.save();
	ctx.strokeStyle = "rgba(42, 111, 94, 0.95)";
	ctx.fillStyle = "rgba(42, 111, 94, 0.95)";
	ctx.lineWidth = 2;
	ctx.save();
	ctx.translate(g.x, g.y);
	ctx.rotate(g.angle);
	ctx.setLineDash([6, 4]);
	ctx.strokeRect(-box.halfWidth, -box.halfHeight, box.halfWidth * 2, box.halfHeight * 2);
	ctx.setLineDash([]);
	ctx.beginPath();
	ctx.moveTo(0, -box.halfHeight);
	ctx.lineTo(0, -box.halfHeight - box.stem);
	ctx.stroke();
	ctx.restore();
	ctx.beginPath();
	ctx.arc(box.handleX, box.handleY, box.handleRadius, 0, Math.PI * 2);
	ctx.fill();

	ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
	ctx.fillStyle = "rgba(28, 25, 22, 0.85)";
	ctx.textAlign = "left";
	ctx.textBaseline = "top";
	ctx.fillText(
		(el.emoji || "") +
			"  x:" +
			(el.x == null ? 0.5 : el.x).toFixed(2) +
			" y:" +
			(el.y == null ? 0.5 : el.y).toFixed(2) +
			" r:" +
			Math.round(el.rotation || 0) +
			"° s:" +
			(el.scale == null ? 1 : el.scale).toFixed(2),
		g.x + Math.abs(Math.cos(g.angle)) * box.halfWidth + Math.abs(Math.sin(g.angle)) * box.halfHeight + 10,
		g.y - 8
	);
	ctx.restore();
}

function renderComposition(canvas, composition, opts) {
	var options = opts || {},
			width = composition.width || 1024,
			height = composition.height || 1024,
			ctx = canvas.getContext("2d"),
			elements = composition.elements || [],
			order = elementPaintOrder(composition),
			i,
			el,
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

	for (i = 0; i < order.length; i++) {
		el = elements[order[i]];
		paintElement(ctx, elementGeometry(composition, el));
	}

	if (
		!exportMode &&
		options.selectedIndex != null &&
		options.selectedIndex >= 0 &&
		elements[options.selectedIndex] && elements[options.selectedIndex].emoji
	) {
		el = elements[options.selectedIndex];
		drawSelectionGizmo(ctx, el, elementGeometry(composition, el));
	}
}

function compositionToPNGBlob(canvas, composition, done) {
	var exportCanvas = document.createElement("canvas");
	renderComposition(exportCanvas, composition, { exportMode: true });
	exportCanvas.toBlob(function (blob) {
		done(blob);
	}, "image/png");
}
