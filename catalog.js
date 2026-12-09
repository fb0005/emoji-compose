/**
 * Curated emoji catalog for animal composition.
 * The LLM is instructed to prefer these entries (unicode + name) so it does
 * not invent glyphs. Keywords help matching shape / material / color roles.
 */
var EMOJI_CATALOG = [
	// Bodies / vessels / bulky shapes
	{ e: "🏺", name: "amphora", keywords: ["body", "vase", "pottery", "bulbous", "torso"] },
	{ e: "🥚", name: "egg", keywords: ["body", "oval", "smooth", "white"] },
	{ e: "🥔", name: "potato", keywords: ["body", "brown", "blob", "round"] },
	{ e: "🪨", name: "rock", keywords: ["body", "gray", "heavy", "solid"] },
	{ e: "🫘", name: "beans", keywords: ["body", "small", "oval"] },
	{ e: "🧅", name: "onion", keywords: ["body", "layered", "round"] },
	{ e: "🌰", name: "chestnut", keywords: ["body", "brown", "round"] },
	{ e: "🧸", name: "teddy bear", keywords: ["body", "soft", "brown", "toy"] },
	{ e: "🥋", name: "martial arts uniform", keywords: ["body", "fabric"] },

	// Animal wholes (use sparingly — prefer parts)
	{ e: "🐦", name: "bird", keywords: ["bird", "whole"] },
	{ e: "🐧", name: "penguin", keywords: ["bird", "head", "beak", "black white"] },
	{ e: "🦉", name: "owl", keywords: ["bird", "owl", "head", "eyes"] },
	{ e: "🦅", name: "eagle", keywords: ["bird", "raptor", "beak"] },
	{ e: "🦆", name: "duck", keywords: ["bird", "waterfowl"] },
	{ e: "🦢", name: "swan", keywords: ["bird", "long neck", "white"] },
	{ e: "🦜", name: "parrot", keywords: ["bird", "colorful", "beak"] },
	{ e: "🐥", name: "chick", keywords: ["bird", "yellow", "small"] },
	{ e: "🐣", name: "hatching chick", keywords: ["bird", "egg"] },
	{ e: "🦊", name: "fox", keywords: ["fox", "orange", "face"] },
	{ e: "🐺", name: "wolf", keywords: ["wolf", "face", "gray"] },
	{ e: "🐱", name: "cat face", keywords: ["cat", "face"] },
	{ e: "🐈", name: "cat", keywords: ["cat", "whole"] },
	{ e: "🐈‍⬛", name: "black cat", keywords: ["cat", "black"] },
	{ e: "🐶", name: "dog face", keywords: ["dog", "face"] },
	{ e: "🐕", name: "dog", keywords: ["dog", "whole"] },
	{ e: "🐩", name: "poodle", keywords: ["dog", "fluffy"] },
	{ e: "🐰", name: "rabbit face", keywords: ["rabbit", "face"] },
	{ e: "🐇", name: "rabbit", keywords: ["rabbit", "whole"] },
	{ e: "🐻", name: "bear", keywords: ["bear", "face", "brown"] },
	{ e: "🐼", name: "panda", keywords: ["bear", "black white"] },
	{ e: "🐨", name: "koala", keywords: ["koala", "gray", "face"] },
	{ e: "🐯", name: "tiger face", keywords: ["tiger", "face", "stripes"] },
	{ e: "🦁", name: "lion", keywords: ["lion", "mane", "face"] },
	{ e: "🐮", name: "cow face", keywords: ["cow", "face"] },
	{ e: "🐷", name: "pig face", keywords: ["pig", "face", "pink"] },
	{ e: "🐸", name: "frog", keywords: ["frog", "green", "face"] },
	{ e: "🐵", name: "monkey face", keywords: ["monkey", "face"] },
	{ e: "🦄", name: "unicorn", keywords: ["horse", "fantasy"] },
	{ e: "🐴", name: "horse face", keywords: ["horse", "face"] },
	{ e: "🦌", name: "deer", keywords: ["deer", "antlers"] },
	{ e: "🦏", name: "rhino", keywords: ["rhino", "gray", "horn"] },
	{ e: "🐘", name: "elephant", keywords: ["elephant", "gray", "trunk"] },
	{ e: "🦒", name: "giraffe", keywords: ["giraffe", "long neck", "spots"] },
	{ e: "🦓", name: "zebra", keywords: ["zebra", "stripes"] },
	{ e: "🦔", name: "hedgehog", keywords: ["spiky", "small", "brown"] },
	{ e: "🦇", name: "bat", keywords: ["wings", "black"] },
	{ e: "🐿️", name: "chipmunk", keywords: ["squirrel", "small"] },

	// Parts / materials
	{ e: "🪶", name: "feather", keywords: ["wing", "tail", "plumage", "soft", "repeat"] },
	{ e: "🍃", name: "leaf fluttering", keywords: ["leaf", "green", "light"] },
	{ e: "🍂", name: "fallen leaf", keywords: ["leaf", "brown", "autumn"] },
	{ e: "🍁", name: "maple leaf", keywords: ["leaf", "red"] },
	{ e: "🌿", name: "herb", keywords: ["plant", "green"] },
	{ e: "👀", name: "eyes", keywords: ["eyes", "pair"] },
	{ e: "👁️", name: "eye", keywords: ["eye", "single"] },
	{ e: "👂", name: "ear", keywords: ["ear", "cheek", "curved", "gold"] },
	{ e: "👅", name: "tongue", keywords: ["mouth", "pink"] },
	{ e: "👄", name: "mouth", keywords: ["lips", "mouth"] },
	{ e: "🦷", name: "tooth", keywords: ["tooth", "white", "fang"] },
	{ e: "🦴", name: "bone", keywords: ["bone", "leg", "structure"] },
	{ e: "🦵", name: "leg", keywords: ["leg", "limb"] },
	{ e: "🦶", name: "foot", keywords: ["foot", "paw"] },
	{ e: "🐾", name: "paw prints", keywords: ["paw", "tracks"] },
	{ e: "🤚", name: "raised back of hand", keywords: ["paw", "hand"] },
	{ e: "✋", name: "hand", keywords: ["paw", "hand"] },
	{ e: "🤲", name: "palms up together", keywords: ["paws"] },

	// Beaks / noses / horns
	{ e: "🍌", name: "banana", keywords: ["beak", "yellow", "curve"] },
	{ e: "🥕", name: "carrot", keywords: ["beak", "nose", "orange", "pointy"] },
	{ e: "🔶", name: "orange diamond", keywords: ["beak", "nose", "orange"] },
	{ e: "🔸", name: "small orange diamond", keywords: ["beak", "nose"] },
	{ e: "🔺", name: "red triangle", keywords: ["beak", "pointy"] },
	{ e: "🔻", name: "red triangle down", keywords: ["beak"] },
	{ e: "🟡", name: "yellow circle", keywords: ["spot", "eye"] },
	{ e: "🟠", name: "orange circle", keywords: ["spot", "nose"] },
	{ e: "🟤", name: "brown circle", keywords: ["spot", "body"] },
	{ e: "⚫", name: "black circle", keywords: ["eye", "nose", "pupil"] },
	{ e: "⚪", name: "white circle", keywords: ["eye", "highlight"] },
	{ e: "🔴", name: "red circle", keywords: ["spot", "nose"] },

	// Texture / fluff / covering
	{ e: "☁️", name: "cloud", keywords: ["fluff", "wool", "white", "soft"] },
	{ e: "🤍", name: "white heart", keywords: ["soft", "white"] },
	{ e: "🤎", name: "brown heart", keywords: ["soft", "brown"] },
	{ e: "🖤", name: "black heart", keywords: ["soft", "black"] },
	{ e: "🧶", name: "yarn", keywords: ["wool", "fluff", "curl"] },
	{ e: "🧵", name: "thread", keywords: ["whisker", "thin"] },
	{ e: "🫧", name: "bubbles", keywords: ["light", "soft"] },

	// Accessories / character
	{ e: "🎩", name: "top hat", keywords: ["hat", "accessory", "formal"] },
	{ e: "👑", name: "crown", keywords: ["hat", "royal"] },
	{ e: "🧢", name: "billed cap", keywords: ["hat"] },
	{ e: "👒", name: "woman’s hat", keywords: ["hat"] },
	{ e: "👓", name: "glasses", keywords: ["accessory", "eyes"] },
	{ e: "🕶️", name: "sunglasses", keywords: ["accessory"] },
	{ e: "🚬", name: "cigarette", keywords: ["prop", "smoke"] },
	{ e: "🎀", name: "ribbon", keywords: ["accessory", "bow"] },
	{ e: "🧣", name: "scarf", keywords: ["accessory", "neck"] },

	// Masks / faces for heads
	{ e: "🎭", name: "performing arts", keywords: ["mask", "face"] },
	{ e: "👹", name: "ogre", keywords: ["face", "mask"] },
	{ e: "👺", name: "goblin", keywords: ["face", "mask", "nose"] },
	{ e: "🤡", name: "clown", keywords: ["face"] },
	{ e: "🎃", name: "jack-o-lantern", keywords: ["face", "orange", "round"] },

	// Misc useful shapes
	{ e: "🌙", name: "crescent moon", keywords: ["curve", "horn", "smile"] },
	{ e: "⭐", name: "star", keywords: ["accent"] },
	{ e: "✨", name: "sparkles", keywords: ["accent"] },
	{ e: "💫", name: "dizzy", keywords: ["accent"] },
	{ e: "🔥", name: "fire", keywords: ["accent", "energy"] },
	{ e: "💧", name: "droplet", keywords: ["accent", "tear"] },
	{ e: "🩸", name: "drop of blood", keywords: ["accent", "red"] }
];

function catalogTextForPrompt() {
	return EMOJI_CATALOG.map(function (item) {
		return item.e + " " + item.name + " [" + item.keywords.join(", ") + "]";
	}).join("\n");
}
