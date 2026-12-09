var GEMINI_MODELS = [
	"gemini-2.0-flash",
	"gemini-2.0-flash-lite",
	"gemini-1.5-flash"
];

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

function schemaHint(width, height) {
	return [
		"Return ONLY valid JSON matching this schema:",
		"{",
		'  "subject": string,',
		'  "width": ' + width + ",",
		'  "height": ' + height + ",",
		'  "background": "transparent",',
		'  "notes": string,',
		'  "elements": [',
		'    { "emoji": string, "name": string, "role": string, "x": number, "y": number, "scale": number, "rotation": number, "z": number }',
		"  ]",
		"}",
		"",
		"Coordinate system:",
		"- x,y are the CENTER of each emoji, normalized 0–1 (0,0 = top-left of the image frame).",
		"- rotation is degrees clockwise from the emoji's natural upright orientation.",
		"- scale: 1 ≈ 10% of the shorter canvas side; body often 3–4; wing feathers 1.2–1.6; accents 0.6–1.0.",
		"- z: draw order, lower first (behind).",
		"- ONLY use emojis from the catalog (copy the character exactly)."
	].join("\n");
}

function buildComposePrompt(animalName, hasImage) {
	var lines = [
		"You are an emoji composition artist making dense, readable animal illusions.",
		"CRITICAL STYLE RULES:",
		"- Use 30–60 layered elements. Sparse stick-figure layouts are WRONG.",
		"- Cast parts by SHAPE/COLOR: a vessel can be a torso, feathers a wing, circles eyes, etc.",
		"- Prefer NOT using the literal whole-animal emoji as the body (heads/faces as local detail are ok).",
		"- Wings, tails, manes, fur clumps MUST be FANS of many repeated emojis with graduated rotation.",
		"- Overlap heavily. Build PERSPECTIVE with rear layers behind the body.",
		"- Transparent background only.",
		""
	];

	if (hasImage) {
		lines.push(
			"A reference IMAGE is attached. GROUND the composition to it:",
			"- Match the subject's silhouette, pose, and part placement in the image.",
			"- Read where the head / body / limbs sit in the frame; put emoji centers there.",
			"- Estimate each part's rotation from the image (do not invent a generic radial fan).",
			"- Set width/height to preserve the image aspect ratio (longest side 1024).",
			""
		);
	} else {
		lines.push(
			"Reference vibe: amphora as bird body + dense feather fans + character head accents.",
			""
		);
	}

	lines.push(
		"Animal to compose: " + animalName,
		"",
		schemaHint(1024, 1024),
		"",
		"Catalog:",
		catalogTextForPrompt()
	);
	return lines.join("\n");
}

function buildTracePrompt() {
	return [
		"You are a vision grounding tool for emoji compositions.",
		"The attached image is ALREADY an emoji collage. Your job is to RECOVER the layout — not invent a new one.",
		"",
		"For EVERY visible emoji glyph you can identify:",
		"1. Name which catalog emoji it is (best match).",
		"2. Measure its center as normalized x,y in 0–1 over the full image frame.",
		"3. Estimate rotation in degrees (clockwise from upright).",
		"4. Estimate scale relative to the frame (body ~3–4, feathers ~1.2–1.6).",
		"5. Assign z from back to front.",
		"",
		"Be exhaustive on repeated parts (each feather is its own element).",
		"Do not add emojis that are not visible. Do not drop visible ones.",
		"Set width/height to the image aspect with longest side 1024.",
		"",
		schemaHint(1024, 1024),
		"",
		"Catalog:",
		catalogTextForPrompt()
	].join("\n");
}

function extractJson(text) {
	var trimmed = (text || "").trim(),
			fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i),
			start,
			end,
			slice;

	if (fence) {
		trimmed = fence[1].trim();
	}
	start = trimmed.indexOf("{");
	end = trimmed.lastIndexOf("}");
	if (start === -1 || end === -1 || end <= start) {
		throw new Error("The model did not return JSON.");
	}
	slice = trimmed.slice(start, end + 1);
	return JSON.parse(slice);
}

function fileToGenerativePart(file) {
	return new Promise(function (resolve, reject) {
		var reader = new FileReader();
		reader.onload = function () {
			var result = reader.result || "",
					comma = result.indexOf(","),
					base64 = comma >= 0 ? result.slice(comma + 1) : result;
			resolve({
				inline_data: {
					mime_type: file.type || "image/png",
					data: base64
				}
			});
		};
		reader.onerror = reject;
		reader.readAsDataURL(file);
	});
}

function urlToGenerativePart(url) {
	return fetch(url)
		.then(function (r) {
			if (!r.ok) throw new Error("Could not fetch " + url);
			return r.blob();
		})
		.then(function (blob) {
			return fileToGenerativePart(
				new File([blob], "reference.png", { type: blob.type || "image/png" })
			);
		});
}

async function geminiJson(apiKey, parts, temperature) {
	var body = {
				contents: [{ role: "user", parts: parts }],
				generationConfig: {
					temperature: temperature == null ? 0.4 : temperature,
					responseMimeType: "application/json"
				}
			},
			lastError = null,
			i,
			model,
			url,
			response,
			data,
			text;

	for (i = 0; i < GEMINI_MODELS.length; i++) {
		model = GEMINI_MODELS[i];
		url =
			"https://generativelanguage.googleapis.com/v1beta/models/" +
			model +
			":generateContent?key=" +
			encodeURIComponent(apiKey);

		try {
			response = await fetch(url, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body)
			});
			data = await response.json();
			if (!response.ok) {
				lastError = new Error(
					(data.error && data.error.message) ||
						"Gemini error (" + response.status + ") on " + model
				);
				continue;
			}
			text =
				data.candidates &&
				data.candidates[0] &&
				data.candidates[0].content &&
				data.candidates[0].content.parts &&
				data.candidates[0].content.parts
					.map(function (p) {
						return p.text || "";
					})
					.join("");
			if (!text) {
				lastError = new Error("Empty response from " + model);
				continue;
			}
			return extractJson(text);
		} catch (err) {
			lastError = err;
		}
	}

	throw lastError || new Error("All Gemini models failed.");
}

async function callGemini(apiKey, animalName, imageFile) {
	var parts = [{ text: buildComposePrompt(animalName, !!imageFile) }];
	if (imageFile) {
		parts.push({
			text: "Reference image — ground part placement, pose, and proportions to this frame:"
		});
		parts.push(await fileToGenerativePart(imageFile));
	}
	return geminiJson(apiKey, parts, imageFile ? 0.5 : 0.9);
}

/**
 * Recover a composition JSON by reading an existing emoji-collage image
 * (vision grounding), instead of inventing a layout from a name alone.
 */
async function traceCompositionFromImage(apiKey, imageFileOrUrl) {
	var parts = [{ text: buildTracePrompt() }],
			imagePart;

	parts.push({
		text: "Trace this emoji composition image into grounded element coordinates:"
	});

	if (typeof imageFileOrUrl === "string") {
		imagePart = await urlToGenerativePart(imageFileOrUrl);
	} else {
		imagePart = await fileToGenerativePart(imageFileOrUrl);
	}
	parts.push(imagePart);

	return geminiJson(apiKey, parts, 0.2);
}
