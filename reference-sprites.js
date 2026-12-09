// Eight reusable unrotated stencils, not a flattened picture of the bird.
// Only the measured demo opts into this palette. Other documents use the device font.
const referenceSprites = new Map();
let referenceLoad;
async function isDemoReference(file) {
	if (!file) return true;
	if (file.size !== 380608 || !globalThis.crypto?.subtle) return false;
	const bytes = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
	const digest = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
	return digest === "e69ddcf8b9a7f7469d4e046b3676ba8dcd19ededc857bb2a05f31716ec526cd0";
}

function loadReferenceSprites() {
	if (referenceLoad) return referenceLoad;
	const img = new Image();
	img.src = "examples/amphora-parts.png";
	referenceLoad = img.decode().then(() => {
		const cells = [
			["🏺",0,0,100,158], ["🐧",160,0,147,120], ["👁️",320,0,158,119], ["🎩",480,0,156,132],
			["🚬",0,160,156,156], ["🪶",160,160,152,149], ["🍂",320,160,153,147], ["👂",480,160,91,149]
		];
		for (const [e,x,y,w,h] of cells) {
			const sprite = document.createElement("canvas");
			sprite.width = w; sprite.height = h;
			sprite.getContext("2d").drawImage(img,x,y,w,h,0,0,w,h);
			referenceSprites.set(e, sprite);
		}
	}).catch(() => {
		referenceLoad = null;
		throw new Error("Could not load the demo's reference sprites. Reload the demo to retry.");
	});
	return referenceLoad;
}
