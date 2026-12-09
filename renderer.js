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
 */
function renderComposition(canvas, composition) {
	var width = composition.width || 1024,
			height = composition.height || 1024,
			ctx = canvas.getContext("2d"),
			elements = (composition.elements || []).slice(),
			shortest, baseSize, i, el, fontSize;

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
		fontSize = baseSize * (el.scale || 1);
		ctx.save();
		ctx.translate((el.x || 0.5) * width, (el.y || 0.5) * height);
		ctx.rotate(((el.rotation || 0) * Math.PI) / 180);
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = fontSize + "px Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif";
		ctx.fillText(el.emoji, 0, 0);
		ctx.restore();
	}
}

function compositionToPNGBlob(canvas, done) {
	canvas.toBlob(function (blob) {
		done(blob);
	}, "image/png");
}
