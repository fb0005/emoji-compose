// Convert Gemini's post-rotation bounding boxes into the renderer's ink-v1 units.
function compositionFrame(sourceWidth, sourceHeight) {
	if (![sourceWidth, sourceHeight].every(n => Number.isSafeInteger(n) && n > 0)) {
		throw new Error("The reference image has no valid decoded dimensions.");
	}
	const factor = 1024 / Math.max(sourceWidth, sourceHeight);
	return {
		width: Math.max(1, Math.round(sourceWidth * factor)),
		height: Math.max(1, Math.round(sourceHeight * factor))
	};
}

// Row endpoints suffice for the extrema under any rotation/reflection. Cache by
// the renderer's sprite, so repeated feathers don't re-read a canvas per box.
const traceOutlines = new WeakMap();
function rotatedInkBounds(emoji, angle, flipped) {
	const cos = Math.cos(angle), sin = Math.sin(angle), absC = Math.abs(cos), absS = Math.abs(sin);
	const aspect = inkAspect(emoji);
	if (!Number.isFinite(aspect) || aspect <= 0) throw new Error("Could not measure the ink for " + emoji + ".");
	const w = Math.min(1, aspect), h = Math.min(1, 1 / aspect);
	if (typeof inkSprite !== "function" || Math.min(absC, absS) < 1e-10) {
		return { u: absC * w + absS * h, v: absS * w + absC * h, dx: 0, dy: 0 };
	}
	const sprite = inkSprite(emoji);
	let outline = traceOutlines.get(sprite);
	if (!outline) {
		const { width, height } = sprite;
		const pixels = sprite.getContext("2d").getImageData(0, 0, width, height).data;
		outline = [];
		for (let y = 0; y < height; y++) {
			let left = 0, right = width - 1;
			const alpha = 4 * y * width + 3;
			while (left <= right && !pixels[alpha + 4 * left]) left++;
			if (left > right) continue;
			while (!pixels[alpha + 4 * right]) right--;
			outline.push([left + 0.5 - width / 2, y + 0.5 - height / 2],
				[right + 0.5 - width / 2, y + 0.5 - height / 2]);
		}
		if (!outline.length) throw new Error("No visible ink for " + emoji + ".");
		traceOutlines.set(sprite, outline);
	}
	let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
	for (const [x0, y] of outline) {
		const x = flipped ? -x0 : x0, rx = x * cos - y * sin, ry = x * sin + y * cos;
		xmin = Math.min(xmin, rx); xmax = Math.max(xmax, rx);
		ymin = Math.min(ymin, ry); ymax = Math.max(ymax, ry);
	}
	const longest = Math.max(sprite.width, sprite.height), pixel = absC + absS;
	return { u: (xmax - xmin + pixel) / longest, v: (ymax - ymin + pixel) / longest,
		dx: (xmax + xmin) / (2 * longest), dy: (ymax + ymin) / (2 * longest) };
}

function groundedComposition(result, frame, allowUnlisted) {
	if (!result || !Array.isArray(result.elements) || !result.elements.length) {
		throw new Error("Gemini returned no glyph detections. No composition was loaded.");
	}
	const canonical = s => s.replace(/[\ufe0e\ufe0f]/g, "");
	const catalog = new Map(EMOJI_CATALOG.map(item => [canonical(item.e), item]));
	const segmenter = typeof Intl.Segmenter === "function" && new Intl.Segmenter();
	const { width, height } = frame;
	const elements = result.elements.map((part, index) => {
		const fail = msg => { throw new Error("Glyph " + (index + 1) + ": " + msg); };
		if (!part || typeof part.emoji !== "string") fail("missing emoji.");
		const raw = part.emoji.trim(), item = catalog.get(canonical(raw));
		// In Trace, don't replace a recognizable but unlisted emoji with an unrelated prop.
		if (!item && !(allowUnlisted && segmenter && [...segmenter.segment(raw)].length === 1 &&
			/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(raw))) {
			fail("expected one " + (allowUnlisted ? "" : "catalog ") + "emoji.");
		}
		const box = part.box_2d;
		if (!Array.isArray(box) || box.length !== 4 ||
			!box.every(n => Number.isInteger(n) && n >= 0 && n <= 1000) ||
			box[0] >= box[2] || box[1] >= box[3]) {
			fail("expected box_2d [ymin,xmin,ymax,xmax], increasing integers in 0–1000.");
		}
		if (!Number.isFinite(part.rotation)) fail("missing clockwise rotation in degrees.");
		if (!Number.isSafeInteger(part.z)) fail("expected an integer z (back to front).");
		for (const key of ["flipX", "occluded"]) {
			if (part[key] !== undefined && typeof part[key] !== "boolean") fail(key + " must be boolean.");
		}

		const emoji = item ? item.e : raw, rotation = part.rotation % 360, flipX = part.flipX === true;
		const { u, v, dx, dy } = rotatedInkBounds(emoji, rotation * Math.PI / 180, flipX);
		const boxW = (box[3] - box[1]) * width / 1000, boxH = (box[2] - box[0]) * height / 1000;
		// Least-squares fit to BOTH dimensions. For a partially obscured glyph one
		// extent may be short; trust the less shortened axis unless it is very thin/noisy.
		let longEdge = (u * boxW + v * boxH) / (u * u + v * v);
		if (part.occluded) {
			if (u >= v * 0.35) longEdge = Math.max(longEdge, boxW / u);
			if (v >= u * 0.35) longEdge = Math.max(longEdge, boxH / v);
		}
		return {
			emoji, name: item ? item.name : emoji,
			role: typeof part.role === "string" ? part.role : "",
			// A rotated asymmetric silhouette's bounding-box center is not its rotation pivot.
			x: (box[1] + box[3]) / 2000 - dx * longEdge / width,
			y: (box[0] + box[2]) / 2000 - dy * longEdge / height,
			scale: longEdge / (0.1 * Math.min(width, height)), rotation, z: part.z, flipX
		};
	});
	return {
		subject: typeof result.subject === "string" && result.subject.trim() || "Composition",
		width, height, placement: "ink-v1", background: "transparent", elements
	};
}

function elementInkBox(el, width, height) {
	const long = el.scale * 0.1 * Math.min(width, height);
	const { u, v, dx, dy } = rotatedInkBounds(el.emoji, (el.rotation || 0) * Math.PI / 180, el.flipX === true);
	const cx = el.x * width + dx * long, cy = el.y * height + dy * long;
	return {
		xmin: cx - u * long / 2, xmax: cx + u * long / 2,
		ymin: cy - v * long / 2, ymax: cy + v * long / 2,
		cx, cy, area: Math.max(1, u * long) * Math.max(1, v * long)
	};
}

function boxesTouch(a, b, gap) {
	return a.xmin <= b.xmax + gap && a.xmax + gap >= b.xmin && a.ymin <= b.ymax + gap && a.ymax + gap >= b.ymin;
}

function clusterComponents(boxes, gap) {
	const parent = Array.from({ length: boxes.length }, (_, i) => i);
	const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
	for (let i = 0; i < boxes.length; i++) {
		for (let j = i + 1; j < boxes.length; j++) {
			if (!boxesTouch(boxes[i], boxes[j], gap)) continue;
			const a = find(i), b = find(j);
			if (a !== b) parent[a] = b;
		}
	}
	const groups = new Map();
	for (let i = 0; i < boxes.length; i++) {
		const root = find(i);
		if (!groups.has(root)) groups.set(root, []);
		groups.get(root).push(i);
	}
	return [...groups.values()];
}

function clusterBounds(boxes, idxs) {
	return idxs.reduce((acc, i) => ({
		xmin: Math.min(acc.xmin, boxes[i].xmin), xmax: Math.max(acc.xmax, boxes[i].xmax),
		ymin: Math.min(acc.ymin, boxes[i].ymin), ymax: Math.max(acc.ymax, boxes[i].ymax)
	}), { xmin: Infinity, xmax: -Infinity, ymin: Infinity, ymax: -Infinity });
}

// Drop tiny floating accents, pull remaining islands into one silhouette, then center+fit.
function cohereInventedLayout(composition) {
	let elements = (composition.elements || []).map(el => ({ ...el }));
	if (elements.length < 2) return { ...composition, elements };
	const { width, height } = composition;
	const gap = 0.02 * Math.min(width, height);
	let boxes = elements.map(el => elementInkBox(el, width, height));
	let groups = clusterComponents(boxes, gap);
	let main = groups[0], mainArea = -1;
	for (const idxs of groups) {
		const area = idxs.reduce((s, i) => s + boxes[i].area, 0);
		if (area > mainArea) { mainArea = area; main = idxs; }
	}
	const keep = new Set(main);
	for (const idxs of groups) {
		if (idxs === main) continue;
		const area = idxs.reduce((s, i) => s + boxes[i].area, 0);
		// Discard tiny detached accents (sparkles, stars) before stitching anatomy.
		if (idxs.length <= 2 && area < 0.08 * mainArea) continue;
		for (const i of idxs) keep.add(i);
	}
	elements = elements.filter((_, i) => keep.has(i));
	if (elements.length < 1) return { ...composition, elements: composition.elements.map(el => ({ ...el })) };
	boxes = elements.map(el => elementInkBox(el, width, height));
	groups = clusterComponents(boxes, gap);
	main = groups[0]; mainArea = -1;
	for (const idxs of groups) {
		const area = idxs.reduce((s, i) => s + boxes[i].area, 0);
		if (area > mainArea) { mainArea = area; main = idxs; }
	}

	if (groups.length > 1) {
		const mainBox = clusterBounds(boxes, main);
		const mainCx = (mainBox.xmin + mainBox.xmax) / 2, mainCy = (mainBox.ymin + mainBox.ymax) / 2;
		for (const idxs of groups) {
			if (idxs === main) continue;
			const cluster = clusterBounds(boxes, idxs);
			const cx = (cluster.xmin + cluster.xmax) / 2, cy = (cluster.ymin + cluster.ymax) / 2;
			let dx = mainCx - cx, dy = mainCy - cy;
			const dist = Math.hypot(dx, dy) || 1;
			dx /= dist; dy /= dist;
			const step = Math.max(2, 0.01 * Math.min(width, height));
			let moved = 0, maxMove = dist + Math.max(width, height);
			while (moved < maxMove) {
				const shifted = {
					xmin: cluster.xmin + dx * moved, xmax: cluster.xmax + dx * moved,
					ymin: cluster.ymin + dy * moved, ymax: cluster.ymax + dy * moved
				};
				if (boxesTouch(shifted, mainBox, gap * 0.5)) break;
				moved += step;
			}
			const tx = dx * moved / width, ty = dy * moved / height;
			for (const i of idxs) { elements[i].x += tx; elements[i].y += ty; }
		}
		boxes = elements.map(el => elementInkBox(el, width, height));
	}

	const union = boxes.reduce((acc, b) => ({
		xmin: Math.min(acc.xmin, b.xmin), xmax: Math.max(acc.xmax, b.xmax),
		ymin: Math.min(acc.ymin, b.ymin), ymax: Math.max(acc.ymax, b.ymax)
	}), { xmin: Infinity, xmax: -Infinity, ymin: Infinity, ymax: -Infinity });
	const uw = Math.max(1, union.xmax - union.xmin), uh = Math.max(1, union.ymax - union.ymin);
	const scale = Math.min(1.35, Math.max(0.85, 0.72 * Math.min(width, height) / Math.max(uw, uh)));
	const ucx = (union.xmin + union.xmax) / 2, ucy = (union.ymin + union.ymax) / 2;
	for (const el of elements) {
		el.x = 0.5 + (el.x * width - ucx) * scale / width;
		el.y = 0.5 + (el.y * height - ucy) * scale / height;
		el.scale *= scale;
	}
	return { ...composition, elements };
}
