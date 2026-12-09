// Run with: node --test tests/trace.test.cjs (no dependencies, API key or network).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const context = (globals = {}) => {
	const ctx = vm.createContext({ ...globals });
	for (const f of ["catalog.js", "trace-geometry.js", "llm.js"]) vm.runInContext(read(f), ctx, { filename: f });
	return ctx;
};
const part = { emoji: "🪶", box_2d: [100, 300, 500, 400], rotation: 90, z: -2, flipX: true };
const result = { subject: "test", elements: [part], width: 7, height: 7 };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test("non-square frame, y/x order, rotated 2:1 ink, flip and z", () => {
	const ctx = context({ inkAspect: () => 2 });
	const portrait = ctx.compositionFrame(545, 712);
	assert.deepEqual([portrait.width, portrait.height], [784, 1024]);
	const frame = ctx.compositionFrame(1600, 800);
	const comp = ctx.groundedComposition(result, frame, true);
	assert.deepEqual([comp.width, comp.height, comp.placement], [1024, 512, "ink-v1"]);
	const el = comp.elements[0];
	assert.deepEqual([el.x, el.y, el.rotation, el.z, el.flipX], [0.35, 0.3, 90, -2, true]);
	close(el.scale, 4);
});

test("oblique square and upright tall glyphs fit both axes; occlusion tolerates a shortened axis", () => {
	const ctx = context({ inkAspect: () => 1 });
	const fit = (box_2d, rotation, occluded) => ctx.groundedComposition(
		{ elements: [{ ...part, box_2d, rotation, occluded }] }, { width: 1000, height: 1000 }, false).elements[0];
	close(fit([100, 100, 300, 300], -45, false).scale, Math.SQRT2);
	ctx.inkAspect = () => 0.5;
	close(fit([100, 100, 300, 200], 0, false).scale, 2);
	close(fit([100, 100, 220, 200], 0, true).scale, 2);
});

test("reject malformed and empty model output atomically, distinguish listed/unlisted trace glyphs", () => {
	const ctx = context({ inkAspect: () => 1 }), frame = ctx.compositionFrame(300, 600);
	const fit = (rows, trace = true) => ctx.groundedComposition({ elements: rows }, frame, trace);
	assert.throws(() => fit([]), /no glyph detections/);
	for (const patch of [
		{ box_2d: [10, 1, 0, 100] }, { box_2d: [0, 0, 0.8, 1] }, { box_2d: [0, 0, 20, 1001] },
		{ box_2d: undefined }, { rotation: null }, { z: "3" }, { flipX: "false" }, { emoji: "🐦🐦" }, { emoji: "word" }
	]) assert.throws(() => fit([part, { ...part, ...patch }]), /Glyph 2:/);
	assert.equal(fit([{ ...part, emoji: "👁" }]).elements[0].emoji, "👁️");
	assert.equal(fit([{ ...part, emoji: "🦩" }]).elements[0].emoji, "🦩");
	assert.throws(() => fit([{ ...part, emoji: "🦩" }], false), /catalog/);
	assert.throws(() => ctx.compositionFrame(0, 1), /dimensions/);
});

const listed = name => ({ name: "models/" + name, supportedGenerationMethods: ["generateContent"] });
const success = data => ({ ok: true, json: async () => data });
const reply = value => success({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(value) }] } }] });
function mockRuntime(handle) {
	const calls = [], revoked = [];
	const ctx = context({
		inkAspect: () => 2,
		alignTraceToPixels: async composition => composition, // real pixels: trace-canvas.html
		fetch: async (url, opts) => { calls.push({ url, opts }); return handle(url, opts); },
		Image: class {
			set src(url) { this.naturalWidth = 1600; this.naturalHeight = 800; this.onload(); }
		},
		URL: { createObjectURL: () => "blob:mock", revokeObjectURL: url => revoked.push(url) },
		document: { createElement: () => ({ getContext: () => ({ drawImage() {} }), toDataURL: () => "data:image/png;base64,ZmFrZQ==" }) }
	});
	return { ctx, calls, revoked };
}

for (const mode of ["trace", "guided", "name only"]) test(`${mode} uses grounded structured output and a listed Gemini model`, async () => {
	const { ctx, calls, revoked } = mockRuntime((url, opts) => {
		if (!url.startsWith("https:")) return { ok: true, blob: async () => ({}) };
		assert.equal(opts.headers["x-goog-api-key"], "mock");
		assert.ok(!url.includes("mock"));
		if (url.includes("pageToken=next")) return success({ models: [listed("gemini-3.5-flash")] });
		if (opts.method === "GET") return success({ models: [listed("gemini-9.0-flash-image"), listed("gemini-2.5-pro")], nextPageToken: "next" });
		assert.match(url, /models\/gemini-3\.5-flash:generateContent$/);
		const body = JSON.parse(opts.body);
		assert.equal(body.generationConfig.responseSchema.properties.elements.items.properties.box_2d.minItems, 4);
		const parts = body.contents[0].parts;
		assert.match(parts.at(-1).text, /\[ymin,xmin,ymax,xmax\]/);
		if (mode === "name only") {
			assert.match(parts.at(-1).text, /OVERLAP|continuous silhouette/i);
			assert.equal(body.generationConfig.temperature, 0.35);
		} else {
			assert.match(parts.at(-1).text, /1600 × 800/);
			assert.equal(parts[0].inlineData.mimeType, "image/png");
		}
		return reply(result);
	});
	const comp = mode === "trace" ? await ctx.traceCompositionFromImage("mock", "examples/reference.png") :
		await ctx.callGemini("mock", "animal", mode === "guided" ? {} : null);
	assert.equal(comp.height, mode === "name only" ? 1024 : 512);
	assert.equal(comp.placement, "ink-v1");
	assert.equal(revoked.length, mode === "name only" ? 0 : 1);
	assert.equal(calls.filter(c => c.opts.method === "POST").length, 1);
});

test("cohereInventedLayout pulls floating clusters into one silhouette and drops tiny accents", () => {
	const ctx = context({ inkAspect: () => 1 });
	const body = (x, y, scale = 3) => ({ emoji: "☁️", name: "cloud", x, y, scale, rotation: 0, z: 0, flipX: false });
	const before = {
		width: 1000, height: 1000, placement: "ink-v1",
		elements: [
			body(0.5, 0.5, 4), body(0.55, 0.48, 3.5),
			body(0.15, 0.2, 2), // floating head
			{ ...body(0.9, 0.1, 0.6), emoji: "✨", name: "sparkles" } // tiny accent
		]
	};
	const after = ctx.cohereInventedLayout(before);
	assert.ok(after.elements.length >= 3);
	assert.ok(!after.elements.some(el => el.emoji === "✨"));
	const boxes = after.elements.map(el => ctx.elementInkBox(el, 1000, 1000));
	const gap = 20;
	const touches = (a, b) => a.xmin <= b.xmax + gap && a.xmax + gap >= b.xmin &&
		a.ymin <= b.ymax + gap && a.ymax + gap >= b.ymin;
	const n = boxes.length, parent = Array.from({ length: n }, (_, i) => i);
	const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
	for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (touches(boxes[i], boxes[j])) {
		const a = find(i), b = find(j); if (a !== b) parent[a] = b;
	}
	assert.equal(new Set(boxes.map((_, i) => find(i))).size, 1);
});

test("surface auth, quota, truncated, blocked, invalid JSON and empty detections without generation retries", async () => {
	const models = [listed("gemini-3.5-flash"), listed("gemini-2.5-flash")];
	for (const [response, error] of [
		[{ ok: false, status: 403, json: async () => ({ error: { message: "Denied" } }) }, /403: Denied/],
		[{ ok: false, status: 429, json: async () => ({}) }, /429/],
		[success({ candidates: [{ finishReason: "MAX_TOKENS" }] }), /MAX_TOKENS/],
		[success({ promptFeedback: { blockReason: "SAFETY" } }), /SAFETY/],
		[success({ candidates: [{ content: { parts: [{ text: "not JSON" }] } }] }), /invalid layout JSON/],
		[success({ candidates: [] }), /no layout/], [reply({ elements: [] }), /no glyph detections/]
	]) {
		const { ctx, calls } = mockRuntime((url, opts) => opts.method === "GET" ? success({ models }) : response);
		await assert.rejects(() => ctx.callGemini("mock", "cat"), error);
		assert.equal(calls.length, 2);
	}
	const { ctx, calls } = mockRuntime((url, opts) => opts.method === "GET" ? success({ models }) :
		url.includes("3.5") ? { ok: false, status: 404, json: async () => ({}) } : reply(result));
	assert.equal((await ctx.callGemini("mock", "cat")).subject, "test");
	assert.equal(calls.length, 3);
});

test("decode failure revokes the source URL without contacting Gemini; unsupported listings never generate", async () => {
	const { ctx, calls, revoked } = mockRuntime(() => success({
		models: [listed("gemini-2.5-flash-image"), { name: "models/gemini-3.5-flash", supportedGenerationMethods: ["embedContent"] }]
	}));
	ctx.Image = class { set src(url) { this.onerror(); } };
	await assert.rejects(() => ctx.traceCompositionFromImage("mock", {}), /decode/);
	assert.equal(calls.length, 0);
	assert.equal(revoked.length, 1);
	await assert.rejects(() => ctx.callGemini("mock", "animal"), /no supported/);
	assert.equal(calls.length, 1);
});

test("UI: demo is unghosted, failed trace preserves export, old requests and overlays cannot overwrite new work", async () => {
	const nodes = {}, images = [], editors = [], downloads = [];
	function node(id) {
		return nodes[id] ??= { value: "", files: [], classList: { add() {}, remove() {} },
			addEventListener(event, fn) { this[event] = fn; } };
	}
	const demo = JSON.parse(read("examples/amphora-bird.json"));
	const ctx = context({
		AbortController, clearTimeout, setTimeout,
		loadReferenceSprites: async () => {},
		isDemoReference: async file => !file,
		document: { getElementById: node, createElement: () => ({ click() { downloads.push(this.download); } }) },
		URL: { createObjectURL: () => "blob:mock", revokeObjectURL() {} },
		compositionToPNGBlob: (canvas, comp, done) => done({}),
		fetch: async () => success(demo), Image: class { constructor() { images.push(this); } },
		CompositionEditor: class {
			constructor(canvas, options) { this.options = options; editors.push(this); }
			setComposition(comp) { this.comp = comp; }
			setOverlayImage(img) { this.overlay = img; }
			setOverlayOpacity() {} selectedElement() { return null; }
		}
	});
	vm.runInContext(read("index.html").match(/<script>([\s\S]*?)<\/script>/)[1], ctx);
	await new Promise(resolve => setImmediate(resolve));
	const ed = editors[0], saved = nodes.jsonOut.value;
	assert.equal(ed.comp, demo);
	assert.equal(ed.overlay, null);
	assert.equal(images.length, 0);
	await nodes.trace.click();
	assert.equal(ed.comp, demo); // no file and no API key: the verified demo
	nodes.image.files = [{}];
	nodes.apiKey.value = "mock";
	nodes.loadRef.click();
	images[0].onload();
	ctx.traceCompositionFromImage = async () => { throw new Error("no glyph detections"); };
	await nodes.trace.click();
	assert.match(nodes.status.textContent, /no glyph detections/);
	assert.equal(ed.comp, demo);
	assert.equal(ed.overlay, images[0]);
	assert.equal(nodes.jsonOut.value, saved);
	assert.equal(nodes.save.disabled, false);
	nodes.save.click();
	assert.equal(downloads.length, 1);
	let finish;
	ctx.traceCompositionFromImage = () => new Promise(resolve => { finish = resolve; });
	const stale = nodes.trace.click();
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(nodes.save.disabled, false);
	nodes.loadRef.click();
	await nodes.demo.click();
	images[1].onload();
	finish(result);
	await stale;
	assert.equal(ed.comp, demo);
	assert.equal(ed.overlay, null);
	assert.equal(nodes.jsonOut.value, saved);
	const newTrace = { ...demo, subject: "edited" };
	ctx.traceCompositionFromImage = async () => newTrace;
	await nodes.trace.click();
	assert.equal(ed.comp, newTrace);
	assert.equal(ed.overlay, null);
});
