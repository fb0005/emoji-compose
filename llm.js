const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/";

function getStoredApiKey() {
	try {
		return localStorage.getItem("emoji-compose-gemini-key") || "";
	} catch (e) {
		return "";
	}
}

function setStoredApiKey(key) {
	try {
		localStorage.setItem("emoji-compose-gemini-key", key || "");
	} catch (e) {}
}

const DETECTION_SCHEMA = {
	type: "OBJECT", required: ["subject", "elements"], properties: {
		subject: { type: "STRING" },
		elements: { type: "ARRAY", items: {
			type: "OBJECT", required: ["emoji", "box_2d", "rotation", "flipX", "z"], properties: {
				emoji: { type: "STRING" }, role: { type: "STRING" },
				box_2d: { type: "ARRAY", minItems: 4, maxItems: 4, items: { type: "INTEGER" } },
				rotation: { type: "NUMBER" }, flipX: { type: "BOOLEAN" },
				z: { type: "INTEGER" }, occluded: { type: "BOOLEAN" }
			}
		} }
	}
};

function placementPrompt(trace, animalName, image) {
	const task = trace
		? "Recover individual emoji glyphs in this existing collage. Do not redesign it. " +
		  "Count repeated instances separately; do not merge them into one wing or invent hidden extras. " +
		  "Prefer exact Unicode matches, including recognizable emoji outside the catalog. " +
		  "If there are no identifiable glyphs, return an empty elements list."
		: "Build " + animalName + " out of catalog emojis cast by shape and color, not a single whole-animal stamp. " +
		  (image ? "Ground each proposed glyph to the attached pose. Match its silhouette, orientation, proportions, " +
		    "asymmetry and negative space; do not impose an arbitrary count or a generic fan."
		    : [
			"Invent a clear SIDE or three-quarter VIEW of one animal filling the center of a square frame.",
			"Use roughly 25–55 parts. Body/torso is the largest mass; head, limbs and tail are smaller and ATTACHED.",
			"Every part must OVERLAP its parent: head overlaps torso, each leg overlaps the hip/belly, paws overlap legs, " +
				"ears/eyes/nose sit ON the head. No floating islands, no detached limbs, no gaps between head and body.",
			"Form ONE continuous silhouette a stranger can recognize at a glance. Prefer dense overlapping masses over sparse props.",
			"Scale hierarchy: torso ~25–40% of the frame; head ~12–20%; limbs thinner; facial features tiny.",
			"Center the whole animal. Leave modest margin (~8–15% of the frame) on every side.",
			"No decorative sparkles, stars, hearts-as-props, scenery or floating accents unless they are real anatomy of " + animalName + ".",
			"Assign role for each part (torso, head, snout, eye, ear, leg, paw, tail, …)."
		].join(" "));
	return [
		task,
		image ? "Decoded source: " + image.width + " × " + image.height + " px (width × height), full uncropped frame."
			: "Frame: 1024 × 1024 px.",
		"For each individual glyph return box_2d = [ymin,xmin,ymax,xmax] as integers 0–1000, relative to the entire frame.",
		"Normalize Y by frame height and X by width. Origin is top left. Do not normalize to the animal's bounds.",
		"Box the tight axis-aligned ink extent AFTER rotation, not the unrotated square font cell. " +
			"For overlaps infer the full glyph box (within the frame) from the exposed shape and neighboring repeats; mark occluded.",
		"flipX mirrors the upright glyph horizontally BEFORE rotation. rotation is degrees CLOCKWISE from that natural glyph, " +
			"not the absolute direction of a feather shaft, beak, etc. z is an integer: lower behind, higher in front.",
		"Return only the structured detections. No centers, font scales or canvas dimensions.",
		"Catalog:", catalogTextForPrompt()
	].join("\n");
}

async function prepareReference(source, signal) {
	let blob = source;
	if (typeof source === "string") {
		const response = await fetch(source, { signal });
		if (!response.ok) throw new Error("Could not load the reference image (HTTP " + response.status + ").");
		blob = await response.blob();
	}
	const url = URL.createObjectURL(blob);
	try {
		const image = await new Promise((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve(img);
			img.onerror = () => reject(new Error("Could not decode the reference image. Try PNG or JPEG."));
			img.src = url;
		});
		const width = image.naturalWidth, height = image.naturalHeight, frame = compositionFrame(width, height);
		// Encode the browser-decoded orientation, not raw EXIF-dependent bytes. Use the
		// whole frame, without padding/cropping; keep small sources at their native detail.
		const bitmap = document.createElement("canvas"), ratio = Math.min(1, 1536 / Math.max(width, height));
		bitmap.width = Math.max(1, Math.round(width * ratio));
		bitmap.height = Math.max(1, Math.round(height * ratio));
		bitmap.getContext("2d").drawImage(image, 0, 0, bitmap.width, bitmap.height);
		const uri = bitmap.toDataURL("image/png"), prefix = "data:image/png;base64,";
		if (!uri.startsWith(prefix) || uri.length <= prefix.length) throw new Error("Could not encode the reference image.");
		return { width, height, frame, bitmap, part: { inlineData: { mimeType: "image/png", data: uri.slice(prefix.length) } } };
	} finally {
		URL.revokeObjectURL(url);
	}
}

async function geminiRequest(path, apiKey, signal, body) {
	const response = await fetch(GEMINI_BASE + path, {
		signal, method: body ? "POST" : "GET",
		headers: { "x-goog-api-key": apiKey, ...(body ? { "Content-Type": "application/json" } : {}) },
		body: body ? JSON.stringify(body) : undefined
	});
	if (!response.ok) {
		const details = await response.json().catch(() => ({}));
		const err = new Error("Gemini HTTP " + response.status + ": " + (details.error?.message || response.statusText));
		err.status = response.status;
		throw err;
	}
	return response.json();
}

async function discoverGeminiModels(apiKey, signal) {
	const models = [];
	let pageToken;
	do {
		const page = await geminiRequest("models?pageSize=1000" +
			(pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : ""), apiKey, signal);
		for (const model of page.models || []) {
			// Accept general-purpose multimodal Gemini models, not audio/image output,
			// embedding, research or other specialized endpoints sharing generateContent.
			const match = /^models\/gemini-(\d+(?:\.\d+)?)-(flash-lite|flash|pro)(?:-(preview(?:-[\d-]+)?|\d{3}|latest))?$/.exec(model.name);
			if (match && model.supportedGenerationMethods?.includes("generateContent")) {
				models.push({ name: model.name, version: Number(match[1]), preview: Number(!!match[3]?.startsWith("preview")),
					tier: ["flash", "pro", "flash-lite"].indexOf(match[2]) });
			}
		}
		pageToken = page.nextPageToken;
	} while (pageToken);
	models.sort((a, b) => a.preview - b.preview || a.tier - b.tier || b.version - a.version || a.name.localeCompare(b.name));
	if (!models.length) throw new Error("The key lists no supported Gemini Flash or Pro generation model.");
	return models.map(m => m.name);
}

async function geminiJson(apiKey, parts, temperature, signal) {
	const body = { contents: [{ role: "user", parts }],
		generationConfig: { temperature, responseMimeType: "application/json", responseSchema: DETECTION_SCHEMA } };
	const models = await discoverGeminiModels(apiKey, signal);
	for (const model of models) {
		let data;
		try {
			data = await geminiRequest(model + ":generateContent", apiKey, signal, body);
		} catch (err) {
			// A listed alias can disappear or not support this input. Don't retry a
			// billable generation for quota, auth, network, blocked or malformed output.
			if (model !== models[models.length - 1] && (err.status === 404 || err.status === 410 ||
				(err.status === 400 && /not supported|unsupported|does not support/i.test(err.message)))) continue;
			throw err;
		}
		const candidate = data.candidates?.[0];
		const reason = data.promptFeedback?.blockReason || candidate?.finishReason;
		if (reason && reason !== "STOP") throw new Error("Gemini did not finish the layout (" + reason + ").");
		const text = candidate?.content?.parts?.filter(p => !p.thought).map(p => p.text || "").join("");
		if (!text?.trim()) throw new Error("Gemini returned no layout.");
		try { return JSON.parse(text); }
		catch { throw new Error("Gemini returned invalid layout JSON."); }
	}
}

async function generateComposition(apiKey, trace, animalName, source, signal) {
	const image = source ? await prepareReference(source, signal) : null;
	const parts = image ? [image.part] : [];
	parts.push({ text: placementPrompt(trace, animalName, image) });
	const result = await geminiJson(apiKey, parts, trace ? 0.1 : image ? 0.4 : 0.35, signal);
	let composition = groundedComposition(result, image ? image.frame : compositionFrame(1024, 1024), trace);
	if (trace) return alignTraceToPixels(composition, image.bitmap, () => !signal?.aborted);
	// Name-only (and guided) layouts often leave floating islands; stitch them into one silhouette.
	if (!image) composition = cohereInventedLayout(composition);
	return composition;
}

function callGemini(apiKey, animalName, imageFile, signal) {
	return generateComposition(apiKey, false, animalName, imageFile, signal);
}

function traceCompositionFromImage(apiKey, source, signal) {
	if (!source) throw new Error("Choose a reference image to trace.");
	return generateComposition(apiKey, true, "", source, signal);
}
