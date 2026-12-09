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

	this._drag = null;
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
	window.addEventListener("pointercancel", this._bound.up);
	canvas.addEventListener("lostpointercapture", this._bound.up);
	canvas.addEventListener("wheel", this._bound.wheel, { passive: false });
	window.addEventListener("keydown", this._bound.key);
}

CompositionEditor.prototype.setComposition = function (composition) {
	this._drag = null;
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

// The stage is object-fit: contain; its CSS rect may include letterboxing.
CompositionEditor.prototype._clientToPixel = function (clientX, clientY) {
	var canvas = this.canvas,
			rect = canvas.getBoundingClientRect(),
			cw = canvas.width,
			ch = canvas.height,
			scale = Math.min(rect.width / cw, rect.height / ch),
			dispW = cw * scale,
			dispH = ch * scale,
			ox = rect.left + (rect.width - dispW) / 2,
			oy = rect.top + (rect.height - dispH) / 2,
			x = (clientX - ox) / scale,
			y = (clientY - oy) / scale;
	return {
		x: x,
		y: y,
		inside: x >= 0 && x < cw && y >= 0 && y < ch
	};
};

CompositionEditor.prototype._hitTest = function (x, y) {
	var comp = this.composition, order = elementPaintOrder(comp);
	for (var k = order.length - 1; k >= 0; k--) {
		var index = order[k];
		if (elementContainsPixel(elementGeometry(comp, comp.elements[index]), x, y)) return index;
	}
	return -1;
};

CompositionEditor.prototype._onPointerDown = function (ev) {
	if (!this.enabled || !this.composition || this._drag || ev.button !== 0) return;
	var p = this._clientToPixel(ev.clientX, ev.clientY), el = this.selectedElement(), g, box;
	if (!p.inside) return;
	ev.preventDefault();
	if (el && el.emoji) {
		g = elementGeometry(this.composition, el);
		box = selectionGeometry(g);
		if (Math.hypot(p.x - box.handleX, p.y - box.handleY) <= box.handleRadius) {
			this._drag = {
				mode: "rotate", el: el, pointerId: ev.pointerId, cx: g.x, cy: g.y,
				lastAngle: Math.atan2(p.y - g.y, p.x - g.x), rotation: el.rotation || 0
			};
		}
	}

	if (!this._drag) {
		this.select(this._hitTest(p.x, p.y));
		el = this.selectedElement();
		if (!el) return;
		g = elementGeometry(this.composition, el);
		this._drag = {
			mode: "move", el: el, pointerId: ev.pointerId, ox: p.x - g.x, oy: p.y - g.y
		};
	}
	this.canvas.setPointerCapture(ev.pointerId);
};

CompositionEditor.prototype._onPointerMove = function (ev) {
	var d = this._drag, el = this.selectedElement(), p, angle, delta;
	if (!d || d.pointerId !== ev.pointerId || el !== d.el) return;
	p = this._clientToPixel(ev.clientX, ev.clientY);
	if (d.mode === "move") {
		el.x = Math.max(0, Math.min(1, (p.x - d.ox) / this.canvas.width));
		el.y = Math.max(0, Math.min(1, (p.y - d.oy) / this.canvas.height));
	} else if (d.mode === "rotate") {
		if (p.x === d.cx && p.y === d.cy) return;
		angle = Math.atan2(p.y - d.cy, p.x - d.cx);
		delta = angle - d.lastAngle;
		// Track the small signed step across the +/-180° seam, including full turns.
		d.rotation += Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI;
		d.lastAngle = angle;
		el.rotation = Math.round(d.rotation);
	}
	this.redraw();
	this.onChange(this.composition, true);
};

CompositionEditor.prototype._onPointerUp = function (ev) {
	if (!this._drag || this._drag.pointerId !== ev.pointerId) return;
	this._drag = null;
	this.onChange(this.composition, false);
	this.onSelect(this.selectedElement());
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
			Math.round(((el.scale == null ? 1 : el.scale) * (ev.deltaY > 0 ? 0.94 : 1.06)) * 100) / 100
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
		el.x = Math.max(0, (el.x == null ? 0.5 : el.x) - step);
	} else if (ev.key === "ArrowRight") {
		el.x = Math.min(1, (el.x == null ? 0.5 : el.x) + step);
	} else if (ev.key === "ArrowUp") {
		el.y = Math.max(0, (el.y == null ? 0.5 : el.y) - step);
	} else if (ev.key === "ArrowDown") {
		el.y = Math.min(1, (el.y == null ? 0.5 : el.y) + step);
	} else if (ev.key === "]" && ev.altKey) {
		el.z = (el.z || 0) + 1;
	} else if (ev.key === "[" && ev.altKey) {
		el.z = (el.z || 0) - 1;
	} else if (ev.key === "[") {
		el.rotation = Math.round((el.rotation || 0) - (ev.shiftKey ? 15 : 5));
	} else if (ev.key === "]") {
		el.rotation = Math.round((el.rotation || 0) + (ev.shiftKey ? 15 : 5));
	} else if (ev.key === "-" || ev.key === "_") {
		el.scale = Math.max(0.15, Math.round(((el.scale == null ? 1 : el.scale) * 0.92) * 100) / 100);
	} else if (ev.key === "=" || ev.key === "+") {
		el.scale = Math.round(((el.scale == null ? 1 : el.scale) * 1.08) * 100) / 100;
	} else if (ev.key === "Delete" || ev.key === "Backspace") {
		this.composition.elements.splice(this.selected, 1);
		this.selected = Math.min(this.selected, this.composition.elements.length - 1);
	} else if (ev.key === "d" && (ev.metaKey || ev.ctrlKey)) {
		ev.preventDefault();
		this.duplicateSelected();
		return;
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
	copy.x = Math.min(1, (copy.x == null ? 0.5 : copy.x) + 0.03);
	copy.y = Math.min(1, (copy.y == null ? 0.5 : copy.y) + 0.03);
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
