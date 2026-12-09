// The vision model proposes the parts. Fit their poses against the actual pixels,
// using the same trimmed sprites and draw order as the exported composition.
async function alignTraceToPixels(composition, image, isCurrent = () => true) {
	if (composition.placement !== "ink-v1" || !composition.elements.length) return composition;
	const factor = 192 / Math.max(composition.width, composition.height);
	const w = Math.max(1, Math.round(composition.width * factor));
	const h = Math.max(1, Math.round(composition.height * factor));
	function surface() {
		const c = document.createElement("canvas");
		c.width = w; c.height = h;
		return c.getContext("2d", { willReadFrequently: true });
	}
	const target = surface(), back = surface(), front = surface(), trial = surface();
	// Match a flat source backdrop during scoring only; never export it.
	target.fillStyle = "white";
	target.fillRect(0, 0, w, h);
	target.drawImage(image, 0, 0, w, h);
	const pixels = target.getImageData(0, 0, w, h).data;
	const corners = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4];
	const matte = [0, 1, 2].map(c => {
		const v = corners.map(p => pixels[p + c]).sort((a, b) => a - b);
		return Math.round((v[1] + v[2]) / 2);
	});
	const result = { ...composition, elements: composition.elements.map(el => ({ ...el })) };
	const small = { ...result, width: w, height: h };
	const ordered = elementPaintOrder(small).map(i => small.elements[i]);
	const initial = ordered.map(el => ({ ...el }));
	const paint = (ctx, el) => paintElement(ctx, elementGeometry(small, el));
	let lastYield = performance.now();
	for (const step of [1, 0.4]) {
		for (let k = 0; k < ordered.length; ++k) {
			if (performance.now() - lastYield > 18) {
				await new Promise(resolve => setTimeout(resolve, 0));
				lastYield = performance.now();
			}
			if (!isCurrent()) return composition;
			const el = ordered[k], seed = initial[k], g = elementGeometry(small, el);
			// Don't chase a tiny detail that isn't resolved at this resolution.
			if (Math.max(g.width, g.height) < 3) continue;
			const extent = Math.hypot(g.width, g.height) / 2;
			const dx = Math.max(1, Math.min(7, extent * .18)) * step;
			const radius = Math.ceil(extent * 1.35 + dx * 3 + 2);
			const x0 = Math.max(0, Math.floor(g.x - radius)), y0 = Math.max(0, Math.floor(g.y - radius));
			const rw = Math.min(w, Math.ceil(g.x + radius)) - x0, rh = Math.min(h, Math.ceil(g.y + radius)) - y0;
			if (rw <= 0 || rh <= 0) continue;
			back.fillStyle = `rgb(${matte.join(",")})`;
			back.fillRect(0, 0, w, h);
			front.clearRect(0, 0, w, h);
			for (let j = 0; j < ordered.length; j++) {
				if (j !== k) paint(j < k ? back : front, ordered[j]);
			}
			function loss(p) {
				trial.drawImage(back.canvas, x0, y0, rw, rh, x0, y0, rw, rh);
				paint(trial, p);
				trial.drawImage(front.canvas, x0, y0, rw, rh, x0, y0, rw, rh);
				const actual = trial.getImageData(x0, y0, rw, rh).data;
				let error = 0, a = 0;
				for (let y = y0; y < y0 + rh; y++) {
					for (let x = x0, b = 4 * (y * w + x0); x < x0 + rw; x++, a += 4, b += 4) {
						error += Math.abs(actual[a] - pixels[b]) + Math.abs(actual[a + 1] - pixels[b + 1]) +
							Math.abs(actual[a + 2] - pixels[b + 2]);
					}
				}
				return error;
			}
			let best = loss(el);
			// A bounded local correction, not an unconstrained hunt for similar colors.
			// Never move an instance into a neighbouring anatomical region or erase it.
			function tryVariants(variants) {
				let winner = null;
				for (const v of variants) {
					const p = { ...el, ...v };
					if (p.x < 0 || p.y < 0 || p.x > 1 || p.y > 1 ||
						Math.abs(p.x - seed.x) * w > radius * .35 ||
						Math.abs(p.y - seed.y) * h > radius * .35 ||
						p.scale < seed.scale * .75 || p.scale > seed.scale * 1.3) continue;
					const score = loss(p);
					if (score + 1 < best) { best = score; winner = p; }
				}
				if (winner) Object.assign(el, winner);
			}
			for (let iteration = 0; iteration < 2; iteration++) {
				const positions = [];
				for (const ax of [-1, 0, 1]) for (const ay of [-1, 0, 1]) {
					if (ax || ay) positions.push({ x: el.x + ax * dx / w, y: el.y + ay * dx / h });
				}
				tryVariants(positions);
				tryVariants([-1, 1].map(s => ({ rotation: el.rotation + s * 10 * step })));
				tryVariants([-1, 1].map(s => ({ scale: el.scale * Math.exp(s * .10 * step) })));
			}
		}
	}
	return result;
}
