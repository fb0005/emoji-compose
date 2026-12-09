/**
 * Spatial editor: select / drag / rotate / scale parts over an optional
 * reference overlay so composition can be tuned by eye instead of blind JSON.
 */
function CompositionEditor(canvas, options) {
	this.canvas = canvas;
	this.composition = null;
	this.selected = -1;
	this.overlayImage = null;
	this.overlayOpacity = 0.35;
	this.enabled = true;
	this.onChange = (options && options.onChange) || function () {};
	this.onSelect = (options && options.onSelect) || function () {};

	this._drag = null; // { mode: 'move'|'rotate', ox, oy, startX, startY, startRot }
	this._bound = {
		down: this._onPointerDown.bind(this),
		move: this._onPointerMove.bind(this),
		up: this._onPointerUp.bind(this),
		wheel: this._onWheel.bind(this),
		key: this._onKey.bind(this)
	};

	canvas.style.touchAction = "none";
	canvas.addEventListener("pointerdown", this._bound.down);
	window.addEventListener("pointermove", this._bound.move);
	window.addEventListener("pointerup", this._bound.up);
	canvas.addEventListener("wheel", this._bound.wheel, { passive: false });
	window.addEventListener("keydown", this._bound.key);
}

CompositionEditor.prototype.setComposition = function (composition) {
	this.composition = composition;
	if (!composition || !composition.elements) {
		this.selected = -1;
	} else if (this.selected >= composition.elements.length) {
		this.selected = composition.elements.length - 1;
	}
	this.redraw();
};

CompositionEditor.prototype.setOverlayImage = function (img) {
	this.overlayImage = img || null;
	this.redraw();
};

CompositionEditor.prototype.setOverlayOpacity = function (value) {
	this.overlayOpacity = Math.max(0, Math.min(1, Number(value) || 0));
	this.redraw();
};

CompositionEditor.prototype.select = function (index) {
	this.selected = index;
	this.redraw();
	this.onSelect(this.selectedElement());
};

CompositionEditor.prototype.selectedElement = function () {
	if (!this.composition || this.selected < 0) return null;
	return this.composition.elements[this.selected] || null;
};

CompositionEditor.prototype.redraw = function () {
	if (!this.composition) return;
	renderComposition(this.canvas, this.composition, {
		overlayImage: this.overlayImage,
		overlayOpacity: this.overlayOpacity,
		selectedIndex: this.enabled ? this.selected : -1
	});
};

CompositionEditor.prototype._baseSize = function () {
	var w = this.composition.width || 1024,
			h = this.composition.height || 1024;
	return Math.min(w, h) * 0.1;
};

CompositionEditor.prototype._elementRadiusNorm = function (el) {
	var w = this.composition.width || 1024,
			h = this.composition.height || 1024,
			px = this._baseSize() * (el.scale || 1),
			pad = px * 0.15,
			half = (px + pad * 2) / 2;
	return half / Math.min(w, h);
};

CompositionEditor.prototype._clientToNorm = function (clientX, clientY) {
	var canvas = this.canvas,
			rect = canvas.getBoundingClientRect(),
			cw = canvas.width,
			ch = canvas.height,
			scale = Math.min(rect.width / cw, rect.height / ch),
			dispW = cw * scale,
			dispH = ch * scale,
			ox = rect.left + (rect.width - dispW) / 2,
			oy = rect.top + (rect.height - dispH) / 2,
			x = (clientX - ox) / dispW,
			y = (clientY - oy) / dispH;
	return {
		x: x,
		y: y,
		inside: x >= 0 && x <= 1 && y >= 0 && y <= 1
	};
};

CompositionEditor.prototype._hitTest = function (nx, ny) {
	var elements = (this.composition && this.composition.elements) || [],
			indexed = elements.map(function (el, i) {
				return { el: el, i: i };
			}),
			k,
			item,
			el,
			dx,
			dy,
			r;

	indexed.sort(function (a, b) {
		return (b.el.z || 0) - (a.el.z || 0);
	});

	for (k = 0; k < indexed.length; k++) {
		item = indexed[k];
		el = item.el;
		dx = nx - (el.x || 0.5);
		dy = ny - (el.y || 0.5);
		r = this._elementRadiusNorm(el) * 0.85;
		if (dx * dx + dy * dy <= r * r) return item.i;
	}
	return -1;
};

CompositionEditor.prototype._rotateHandle = function (el) {
	var r = this._elementRadiusNorm(el) + 0.035;
	return { x: el.x, y: el.y - r };
};

CompositionEditor.prototype._onPointerDown = function (ev) {
	if (!this.enabled || !this.composition) return;
	var p = this._clientToNorm(ev.clientX, ev.clientY),
			el,
			handle,
			dx,
			dy,
			hit;

	if (!p.inside) return;
	ev.preventDefault();
	this.canvas.setPointerCapture(ev.pointerId);

	el = this.selectedElement();
	if (el) {
		handle = this._rotateHandle(el);
		dx = p.x - handle.x;
		dy = p.y - handle.y;
		if (dx * dx + dy * dy < 0.018 * 0.018) {
			this._drag = {
				mode: "rotate",
				cx: el.x,
				cy: el.y,
				startAngle: (Math.atan2(p.y - el.y, p.x - el.x) * 180) / Math.PI,
				startRot: el.rotation || 0
			};
			return;
		}
	}

	hit = this._hitTest(p.x, p.y);
	this.select(hit);
	el = this.selectedElement();
	if (!el) {
		this._drag = null;
		return;
	}

	this._drag = {
		mode: "move",
		ox: p.x - (el.x || 0.5),
		oy: p.y - (el.y || 0.5)
	};
};

CompositionEditor.prototype._onPointerMove = function (ev) {
	var p, el, angle, delta;
	if (!this._drag || !this.composition) return;
	p = this._clientToNorm(ev.clientX, ev.clientY);
	el = this.selectedElement();
	if (!el) return;

	if (this._drag.mode === "move") {
		el.x = Math.max(0, Math.min(1, p.x - this._drag.ox));
		el.y = Math.max(0, Math.min(1, p.y - this._drag.oy));
	} else if (this._drag.mode === "rotate") {
		angle = (Math.atan2(p.y - this._drag.cy, p.x - this._drag.cx) * 180) / Math.PI;
		delta = angle - this._drag.startAngle;
		el.rotation = Math.round(this._drag.startRot + delta);
	}
	this.redraw();
	this.onChange(this.composition, true);
};

CompositionEditor.prototype._onPointerUp = function () {
	if (!this._drag) return;
	this._drag = null;
	this.onChange(this.composition, false);
};

CompositionEditor.prototype._onWheel = function (ev) {
	var el;
	if (!this.enabled || !this.composition) return;
	el = this.selectedElement();
	if (!el) return;
	ev.preventDefault();
	if (ev.shiftKey) {
		el.rotation = Math.round((el.rotation || 0) + (ev.deltaY > 0 ? 5 : -5));
	} else {
		el.scale = Math.max(
			0.15,
			Math.round(((el.scale || 1) * (ev.deltaY > 0 ? 0.94 : 1.06)) * 100) / 100
		);
	}
	this.redraw();
	this.onChange(this.composition, false);
	this.onSelect(el);
};

CompositionEditor.prototype._onKey = function (ev) {
	var el, step, tag;
	if (!this.enabled || !this.composition) return;
	tag = (ev.target && ev.target.tagName) || "";
	if (tag === "INPUT" || tag === "TEXTAREA") return;
	el = this.selectedElement();
	if (!el) return;
	step = ev.shiftKey ? 0.02 : 0.005;

	if (ev.key === "ArrowLeft") {
		el.x = Math.max(0, (el.x || 0) - step);
	} else if (ev.key === "ArrowRight") {
		el.x = Math.min(1, (el.x || 0) + step);
	} else if (ev.key === "ArrowUp") {
		el.y = Math.max(0, (el.y || 0) - step);
	} else if (ev.key === "ArrowDown") {
		el.y = Math.min(1, (el.y || 0) + step);
	} else if (ev.key === "[") {
		el.rotation = Math.round((el.rotation || 0) - (ev.shiftKey ? 15 : 5));
	} else if (ev.key === "]") {
		el.rotation = Math.round((el.rotation || 0) + (ev.shiftKey ? 15 : 5));
	} else if (ev.key === "-" || ev.key === "_") {
		el.scale = Math.max(0.15, Math.round(((el.scale || 1) * 0.92) * 100) / 100);
	} else if (ev.key === "=" || ev.key === "+") {
		el.scale = Math.round(((el.scale || 1) * 1.08) * 100) / 100;
	} else if (ev.key === "Delete" || ev.key === "Backspace") {
		this.composition.elements.splice(this.selected, 1);
		this.selected = Math.min(this.selected, this.composition.elements.length - 1);
	} else if (ev.key === "d" && (ev.metaKey || ev.ctrlKey)) {
		ev.preventDefault();
		this.duplicateSelected();
		return;
	} else if (ev.key === "]" && ev.altKey) {
		el.z = (el.z || 0) + 1;
	} else if (ev.key === "[" && ev.altKey) {
		el.z = (el.z || 0) - 1;
	} else {
		return;
	}
	ev.preventDefault();
	this.redraw();
	this.onChange(this.composition, false);
	this.onSelect(this.selectedElement());
};

CompositionEditor.prototype.duplicateSelected = function () {
	var el = this.selectedElement(),
			copy;
	if (!el) return;
	copy = JSON.parse(JSON.stringify(el));
	copy.x = Math.min(1, (copy.x || 0.5) + 0.03);
	copy.y = Math.min(1, (copy.y || 0.5) + 0.03);
	copy.z = (copy.z || 0) + 1;
	this.composition.elements.push(copy);
	this.selected = this.composition.elements.length - 1;
	this.redraw();
	this.onChange(this.composition, false);
	this.onSelect(copy);
};

CompositionEditor.prototype.nudgeZ = function (delta) {
	var el = this.selectedElement();
	if (!el) return;
	el.z = (el.z || 0) + delta;
	this.redraw();
	this.onChange(this.composition, false);
	this.onSelect(el);
};

CompositionEditor.prototype.updateSelected = function (patch) {
	var el = this.selectedElement(),
			key;
	if (!el) return;
	for (key in patch) {
		if (Object.prototype.hasOwnProperty.call(patch, key)) {
			el[key] = patch[key];
		}
	}
	this.redraw();
	this.onChange(this.composition, false);
	this.onSelect(el);
};
