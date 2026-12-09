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

function buildComposePrompt(animalName) {
	return [
		"You are an emoji composition artist making dense, readable animal illusions.",
		"CRITICAL STYLE RULES:",
		"- Use 30–60 layered elements. Sparse stick-figure layouts are WRONG.",
		"- Cast parts by SHAPE/COLOR: a vessel can be a torso, feathers a wing, circles eyes, etc.",
		"- Prefer NOT using the literal whole-animal emoji as the body (heads/faces as local detail are ok).",
		"- Wings, tails, manes, fur clumps MUST be FANS of many repeated emojis with graduated rotation — like an open bird wing.",
		"- Overlap heavily. Elements should interpenetrate; leave almost no empty gaps between related parts.",
		"- Build PERSPECTIVE: rear layers (lower z) fan behind the body; front layers (higher z) sit on top.",
		"- One strong body emoji, then dense secondary material (8–15 feathers/leaves/etc per wing-like mass).",
		"- Add character accents (hat, prop, leaf) sparingly.",
		"- Transparent background only. No scenery, no ground plane, no sky.",
		"- x,y are normalized centers 0–1. rotation in degrees. scale: body ~3–4, major parts ~1.2–1.8, accents ~0.6–1.0.",
		"- ONLY use emojis from the catalog (copy the character exactly).",
		"",
		"Reference vibe: amphora as bird body + dense feather fans for wings/tail + penguin head + eye + top hat.",
		"",
		"Animal to compose: " + animalName,
		"",
		"Return ONLY valid JSON matching this schema:",
		'{',
		'  "subject": string,',
		'  "width": 1024,',
		'  "height": 1024,',
		'  "background": "transparent",',
		'  "notes": string,',
		'  "elements": [',
		'    { "emoji": string, "name": string, "role": string, "x": number, "y": number, "scale": number, "rotation": number, "z": number }',
		"  ]",
		"}",
		"",
		"Catalog:",
		catalogTextForPrompt()
	].join("\n");
}

function extractJson(text) {
	var trimmed = (text || "").trim(),
			fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i),
			start, end, slice;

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

async function callGemini(apiKey, animalName, imageFile) {
	var prompt = buildComposePrompt(animalName),
			parts = [{ text: prompt }],
			lastError = null,
			i, model, url, body, response, data, text;

	if (imageFile) {
		parts.push({
			text: "Optional reference image of the animal (use as proportion/pose guide, do not try to pixel-copy it):"
		});
		parts.push(await fileToGenerativePart(imageFile));
	}

	body = {
		contents: [{ role: "user", parts: parts }],
		generationConfig: {
			temperature: 0.9,
			responseMimeType: "application/json"
		}
	};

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
				data.candidates[0].content.parts.map(function (p) { return p.text || ""; }).join("");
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
