// \0rolldown/runtime.js
var e = Object.create, t = Object.defineProperty, n = Object.getOwnPropertyDescriptor, r = Object.getOwnPropertyNames, i = Object.getPrototypeOf, a = Object.prototype.hasOwnProperty, o = (e, t) => () => (t || (e((t = { exports: {} }).exports, t, t.exports), e = null), t.exports), s = (e, i, o, s) => {
	if (i && typeof i == "object" || typeof i == "function") for (let c of r(i)) !a.call(e, c) && c !== o && (s = n(i, c), t(e, c, {
		get: s && s.get && !s.configurable ? s.get : () => i[c],
		enumerable: !s || s.enumerable
	}));
	return e;
}, c = (n, r, o) => (o = n == null ? {} : e(i(n)), s(r || !n || !n.__esModule || !a.call(n, "default") ? t(o, "default", {
	value: n,
	enumerable: !0
}) : o, n));
// src/canvas/bitmapCache.ts
function l() {
	let e = /* @__PURE__ */ new Map();
	return {
		get(t) {
			let n = e.get(t);
			return n || (n = createImageBitmap(new Blob([t])), e.set(t, n), n.catch(() => {
				e.get(t) === n && e.delete(t);
			})), n;
		},
		retain(t) {
			let n = new Set(t);
			for (let [t, r] of e) n.has(t) || (e.delete(t), r.then((e) => e.close(), () => {}));
		}
	};
}
// src/layout.ts
var u = {
	w: 576,
	h: 360
}, d = 4.56, f = d / 72, p = d, m = f, h = 0, g = 24.12, _ = {
	left: 28.68,
	right: d + u.w - g,
	top: 28.68,
	bottom: d + u.h - g,
	center: d + u.w / 2
}, v = {
	w: u.w + 2 * p,
	h: u.h + 2 * p
};
function y(e, t) {
	let n = Math.max(v.w / e, v.h / t), r = e * n, i = t * n;
	return {
		x: (v.w - r) / 2,
		y: (v.h - i) / 2,
		w: r,
		h: i
	};
}
Math.round(v.w * (600 / 72));
var b = {
	x: p,
	y: p,
	w: u.w,
	h: u.h
};
(u.w + 2 * d) / 2, v.h / 72, v.w / 72;
var x = 6.19, S = Math.PI * 2.6;
b.w / 72 / S, b.h / 72 / x, b.x / v.w, b.y / v.h, b.w / v.w, b.h / v.h;
var C = "#F3CD80", w = "#009CD7", T = "#FFFFFF", ee = {
	white: D(T),
	maskBlue: D(w)
};
function E(e) {
	let t = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(e.trim());
	if (!t) return;
	let n = t[1].toLowerCase();
	return `#${n.length === 3 ? [...n].map((e) => e + e).join("") : n}`;
}
function D(e) {
	if (e === "none") return ee.white;
	let t = parseInt(e.slice(1), 16);
	return {
		r: (t >> 16 & 255) / 255,
		g: (t >> 8 & 255) / 255,
		b: (t & 255) / 255
	};
}
var te = String.raw`\s*(\d{1,3}(?:\.\d+)?)\s*`, ne = RegExp(`^cmyk\\(${te},${te},${te},${te}\\)$`, "i");
function re(e) {
	let t = ne.exec(e.trim());
	if (!t) return E(e);
	let n = t.slice(1).map(Number);
	return n.every((e) => e <= 100) ? `cmyk(${n.join(",")})` : void 0;
}
function O(e) {
	let t = ne.exec(e);
	if (!t) return { rgb: D(e) };
	let [n, r, i, a] = t.slice(1).map(Number), o = 1 - a / 100;
	return {
		rgb: {
			r: (1 - n / 100) * o,
			g: (1 - r / 100) * o,
			b: (1 - i / 100) * o
		},
		cmyk: [
			n,
			r,
			i,
			a
		]
	};
}
function ie(e) {
	if (!e.startsWith("cmyk")) return e === "none" ? T : e;
	let { r: t, g: n, b: r } = O(e).rgb;
	return `#${[
		t,
		n,
		r
	].map((e) => Math.round(e * 255).toString(16).padStart(2, "0")).join("")}`;
}
var ae = 1.05, k = .35;
function oe(e, t, n = 0) {
	return e + n * Math.max(0, t.length - 1);
}
function se(e, t, n = 0) {
	return e.map((e) => oe(t(e), e.text, n) + n);
}
function ce(e, t, n = 0) {
	return se(e, t, n).reduce((e, t) => e + t, 0) - n;
}
_.left;
var A = .12, j = 0;
function le() {
	Math.round(v.w / 72 * j), Math.round(v.h / 72 * j);
}
function ue(e) {
	j = e, le();
}
ue(600);
function de(e) {
	m = e, p = e * 72, h = p - d, v.w = u.w + 2 * p, v.h = u.h + 2 * p, b.x = p, b.y = p, b.x / v.w, b.y / v.h, b.w / v.w, b.h / v.h, le();
}
var fe = () => ({
	bleedIn: m,
	dpi: j
});
function pe(e, t) {
	let n = fe();
	de(e.bleedIn), ue(e.dpi);
	try {
		return t();
	} finally {
		de(n.bleedIn), ue(n.dpi);
	}
}
// src/description.ts
var me = {
	fill: C,
	layer: "metallic"
};
function he(e) {
	let t = e.text, n = !!e.bold, r = e.layer === "white", i = [], a = !1, o = !1, s = "", c = () => {
		s &&= (i.push({
			...e,
			text: s,
			bold: n || a,
			layer: o || r ? "white" : e.layer
		}), "");
	};
	for (let e = 0; e < t.length;) {
		let n = t.startsWith("**", e) ? "**" : t[e] === "_" ? "_" : null;
		n && ((n === "**" ? a : o) || t.indexOf(n, e + n.length) !== -1) ? (c(), n === "**" ? a = !a : o = !o, e += n.length) : (s += t[e], e += 1);
	}
	return c(), i.length ? i : [{
		...e,
		text: ""
	}];
}
function ge(e) {
	return e.replace(/[\t\n\v\f\r\u0085\u2028\u2029]/g, " ").replace(/[\0-\x1f\x7f-\x9f\u200b\ufeff]/g, "").normalize("NFC");
}
function _e(e) {
	let t = [""];
	for (let n of he({
		...me,
		text: e
	})) n.text.split(" ").forEach((e, r) => {
		r && t.push(""), t[t.length - 1] += ve(e, {
			bold: n.bold,
			white: n.layer === "white"
		});
	});
	return t;
}
function ve(e, t) {
	if (!e) return "";
	let n = t.bold ? "**" : "", r = t.white ? "_" : "";
	return `${n}${r}${e}${r}${n}`;
}
var ye = (e) => e.strokeLayer ?? "white", be = .4, xe = /* @__PURE__ */ new Map();
function Se(e, t = 0) {
	let n = e / 2, r = Math.max(be, t), i = `${e}|${r}`, a = xe.get(i);
	if (!a) {
		let e = Math.min(64, Math.max(8, Math.ceil(2 * Math.PI * n / r)));
		a = Array.from({ length: e }, (t, r) => {
			let i = r * 2 * Math.PI / e;
			return {
				dx: n * Math.cos(i),
				dy: n * Math.sin(i)
			};
		}), xe.set(i, a);
	}
	return a;
}
// src/plan.ts
var Ce = (e, t) => t ? e.x : e.x - e.w / 2;
function we(e) {
	if (!e.stroke || e.stroke === "none") return null;
	let t = e.strokeWidth ?? 15;
	return t <= 0 ? null : {
		fill: e.stroke,
		layer: ye(e),
		w: t * A
	};
}
function Te(e, t, n, r, i) {
	let a = he({
		...t,
		text: n
	}), o = (e) => e.bold ? i.boldFace ?? i.base : i.base, s = t.letterSpacing ?? 0, c = se(a, (e) => r(e.text, i.size, o(e)), s), l = we(t), u = i.yStart;
	return a.map((t, n) => {
		let r = {
			kind: "text",
			id: e,
			text: t.text,
			x: i.x,
			y: u,
			w: c[n] - s,
			size: i.size,
			face: o(t),
			tracking: s,
			fill: t.fill,
			layer: t.layer,
			stroke: l,
			rotated: !0
		};
		return u -= c[n], r;
	});
}
function Ee(e, t, n, r, i) {
	let a = _e(n);
	if (a.length < 2) return Te(e, t, n, r, i);
	let o = (e) => e.bold ? i.boldFace ?? i.base : i.base, s = a.map((e) => ce(he({
		...t,
		text: e
	}), (e) => r(e.text, i.size, o(e)), t.letterSpacing ?? 0)), c = s.reduce((e, t) => e + t, 0), l = (i.maxLen - c) / (a.length - 1), u = i.yStart;
	return a.flatMap((n, a) => {
		let o = Te(e, t, n, r, {
			...i,
			yStart: u
		});
		return u -= s[a] + l, o;
	});
}
// src/fontCatalog.ts
var De = {
	poppins: {
		label: "Poppins",
		ps: {
			regular: "Poppins-Regular",
			semibold: "Poppins-SemiBold",
			bold: "Poppins-Bold"
		},
		files: {
			regular: "Poppins-Regular.ttf",
			semibold: "Poppins-SemiBold.ttf",
			bold: "Poppins-Bold.ttf"
		}
	},
	"barlow-condensed": {
		label: "Barlow Condensed",
		ps: {
			regular: "BarlowCondensed-Regular",
			semibold: "BarlowCondensed-SemiBold",
			bold: "BarlowCondensed-Bold"
		},
		files: {
			regular: "BarlowCondensed-Regular.ttf",
			semibold: "BarlowCondensed-SemiBold.ttf",
			bold: "BarlowCondensed-Bold.ttf"
		}
	}
}, Oe = {
	regular: 400,
	semibold: 600,
	bold: 700
}, ke = (e) => "LabelFont-" + e.replace(/[^\w-]/g, "-"), Ae = (e) => e.startsWith("imported:");
function je(e, t) {
	return [e, ...[...new Set(t.flatMap((t) => t.fontFamily && t.fontFamily !== e ? [t.fontFamily] : []))].sort()];
}
// src/model/merge.ts
var Me = (e) => typeof e == "object" && !!e && !Array.isArray(e);
function Ne(e, t) {
	if (!Me(e) || !Me(t)) return t ?? e;
	let n = { ...e };
	for (let [r, i] of Object.entries(t)) i !== void 0 && (n[r] = Me(i) && Me(e[r]) ? Ne(e[r], i) : structuredClone(i));
	return n;
}
// src/render/i18n-stub.ts
function M(e, t) {
	return e.replace(/\{\{\s*(\w+)\s*\}\}/g, (e, n) => t && n in t ? String(t[n]) : e);
}
// src/model/layers.ts
var Pe = {
	background: "texture",
	mask: "mask"
};
function N(e) {
	return e && e !== "none" ? e : void 0;
}
function Fe(e) {
	return N(e.guideX) ?? e.anchor;
}
function Ie(e) {
	return N(e.guideY) ?? e.vAnchor ?? "top";
}
function Le(e) {
	if (e.binding) return e.binding;
	let t = e.y;
	return t && typeof t == "object" && typeof t.below == "string" ? {
		to: t.below,
		side: "bottom",
		gap: t.gap
	} : void 0;
}
function Re(e) {
	return e.style?.uppercase ?? e.uppercase ?? !1;
}
function P(e) {
	throw Error(M("Invalid master file: {{message}}", { message: e }));
}
var ze = /* @__PURE__ */ new Set([
	"text",
	"image",
	"barcode",
	"qr"
]), Be = /* @__PURE__ */ new Set([
	"upc-a",
	"ean-13",
	"code-128"
]), Ve = /* @__PURE__ */ new Set([
	"left",
	"center",
	"right"
]), He = /* @__PURE__ */ new Set(["white", "metallic"]);
function Ue(e, t) {
	for (let n of ["fill", "stroke"]) {
		let r = e[n];
		if (r == null) {
			if (n === "fill" && t) return M("is missing fill");
			continue;
		}
		if (r === "none") continue;
		let i = typeof r == "string" ? re(r) : void 0;
		if (!i) return M("has {{key}} {{value}}, which is not a hex or CMYK colour", {
			key: n,
			value: JSON.stringify(r)
		});
		/^#[0-9a-f]{6}$/i.test(r) || (e[n] = i);
	}
	for (let n of ["layer", "strokeLayer"]) {
		let r = e[n];
		if (r == null) {
			if (n === "layer" && t) return M("is missing layer");
		} else if (!He.has(r)) return M("has {{key}} {{value}}, which is not white or metallic", {
			key: n,
			value: JSON.stringify(r)
		});
	}
}
function We(e) {
	if (e.style != null) {
		if (typeof e.style != "object" || Array.isArray(e.style)) return M("has a style that is not an object");
		let t = Ue(e.style, !1);
		if (t) return M("style {{problem}}", { problem: t });
	}
	return e.lines == null ? void 0 : Ge(e.lines);
}
function Ge(e) {
	if (!Array.isArray(e)) return M("has lines that are not a list");
	for (let [t, n] of e.entries()) {
		if (!n || typeof n != "object" || typeof n.text != "string") return M("has line {{line}} whose text is not a string", { line: t + 1 });
		let e = Ue(n, !0);
		if (e) return M("has line {{line}} that {{problem}}", {
			line: t + 1,
			problem: e
		});
	}
}
var Ke = (e, t, n) => M("{{context}} layer \"{{id}}\" {{detail}}", {
	context: e,
	id: t,
	detail: n
});
function qe(e, t, n) {
	e && typeof e == "object" || P(M("{{context}} layer is not an object", { context: t })), e.id && typeof e.id == "string" || P(M("{{context}} layer missing id", { context: t }));
	let r = (n) => Ke(t, e.id, n);
	e.name && typeof e.name == "string" || P(r(M("missing name"))), ze.has(e.kind) || P(r(M("has unknown kind \"{{kind}}\"", { kind: e.kind }))), typeof e.enabled != "boolean" && P(r(M("missing enabled"))), typeof e.x != "number" && P(r(M("missing x"))), Ve.has(e.anchor) || P(r(M("has unknown anchor \"{{anchor}}\"", { anchor: e.anchor })));
	let i = e.y, a = !!i && typeof i == "object" && typeof i.below == "string" && typeof i.gap == "number";
	if (typeof i != "number" && !a && P(r(M("has invalid y"))), e.guideX !== void 0 && ![
		"none",
		"left",
		"center",
		"right"
	].includes(e.guideX) && P(r(M("has invalid guideX"))), e.guideY !== void 0 && ![
		"none",
		"top",
		"middle",
		"bottom"
	].includes(e.guideY) && P(r(M("has invalid guideY"))), N(e.guideY) && typeof i != "number" && P(r(M("cannot bind to both a guide and a layer"))), e.binding != null) {
		let t = e.binding;
		t && typeof t == "object" && typeof t.to == "string" && t.to && [
			"top",
			"left",
			"right",
			"bottom"
		].includes(t.side) && Number.isFinite(t.gap) || P(r(M("has invalid binding"))), typeof i != "number" && P(r(M("has two layer bindings"))), N(t.side === "left" || t.side === "right" ? e.guideX : e.guideY) && P(r(M("cannot bind to both a guide and a layer on the same axis")));
	}
	e.rotation !== void 0 && e.rotation !== 0 && e.rotation !== 90 && P(r(M("has invalid rotation")));
	let o = (t, n) => Ke(t, e.id, n);
	if (e.kind === "text") {
		e.fontFamily !== void 0 && !Object.hasOwn(De, e.fontFamily) && !n?.has(e.fontFamily) && P(o("text", M("has unknown font family \"{{family}}\"", { family: e.fontFamily }))), Array.isArray(e.lines) || P(o("text", M("missing lines")));
		let t = Ge(e.lines);
		t && P(r(t)), typeof e.size != "number" && P(o("text", M("missing size"))), [
			"left",
			"center",
			"right",
			"justify"
		].includes(e.align) || P(o("text", M("has invalid align"))), e.symbology !== void 0 && !Be.has(e.symbology) && P(o("text", M("has unknown symbology \"{{symbology}}\"", { symbology: e.symbology })));
	} else e.kind === "image" ? (typeof e.asset != "string" && P(o("image", M("missing asset"))), typeof e.w != "number" && P(o("image", M("missing w")))) : e.kind === "barcode" ? (Be.has(e.symbology) || P(o("barcode", M("has unknown symbology \"{{symbology}}\"", { symbology: e.symbology }))), typeof e.value != "string" && P(o("barcode", M("missing value"))), (typeof e.h != "number" || typeof e.moduleW != "number") && P(o("barcode", M("missing h/moduleW"))), e.solidBackground !== void 0 && typeof e.solidBackground != "boolean" && P(o("barcode", M("has invalid solidBackground")))) : (typeof e.value != "string" && P(o("qr", M("missing value"))), typeof e.size != "number" && P(o("qr", M("missing size"))));
	if (e.choices !== void 0) {
		Array.isArray(e.choices) || P(r(M("has invalid choices")));
		for (let t of e.choices) t && typeof t == "object" && typeof t.value == "string" && t.value.trim() || P(r(M("has a choice with no value"))), t.title !== void 0 && typeof t.title != "string" && P(r(M("has a choice with an invalid title")));
		e.choices.length === 0 && delete e.choices;
	}
	e.title !== void 0 && typeof e.title != "string" && P(r(M("has an invalid title"))), e.style && typeof e.style == "object" || P(r(M("missing style")));
	let s = Ue(e.style, !0);
	s && P(r(M("style {{problem}}", { problem: s })));
}
function Je(e, t, n = P) {
	let r = new Map(e.map((e) => [e.id, e]));
	for (let i of e) {
		let e = /* @__PURE__ */ new Set([i.id]), a = i, o = Le(a);
		for (; o;) {
			let s = r.get(o.to);
			s || n(Ke(t, a.id, M("is bound to missing layer \"{{target}}\"", { target: o.to }))), i.enabled && !s.enabled && n(Ke(t, i.id, M("is bound to disabled layer \"{{target}}\"", { target: s.id }))), e.has(s.id) && n(Ke(t, i.id, M("has a cyclic binding"))), e.add(s.id), a = s, o = Le(a);
		}
	}
}
function Ye(e, t) {
	let n = e.scale;
	delete e.scale;
	let r = typeof t?.scale == "number" ? t.scale : 1, i = r;
	n !== void 0 && (i = typeof n == "number" ? n : 1);
	let a = i !== r;
	typeof e.w == "number" ? e.w *= i : a && typeof t?.w == "number" && (e.w = t.w * i), typeof e.h == "number" ? e.h *= i : a && e.h === void 0 && typeof t?.h == "number" && (e.h = t.h * i);
}
function Xe(e, t) {
	let n = e;
	n && typeof n == "object" || P(M("not an object")), n.formatVersion !== 3 && P(M("unsupported formatVersion (expected 3)")), n.id && typeof n.id == "string" || P(M("missing id")), n.name && typeof n.name == "string" || P(M("missing name"));
	let r = n.physical;
	(!r || [
		r.labelWidthIn,
		r.labelHeightIn,
		r.bleedIn,
		r.canDiameterIn
	].some((e) => typeof e != "number")) && P(M("missing or incomplete physical dimensions")), n.guides && typeof n.guides == "object" || P(M("missing guides")), Array.isArray(n.layers) || P(M("missing layers")), Array.isArray(n.variants) || P(M("missing variants"));
	let i = /* @__PURE__ */ new Set();
	for (let e of n.layers) qe(e, "master", t), i.has(e.id) && P(M("duplicate layer id \"{{id}}\"", { id: e.id })), i.add(e.id);
	Je(n.layers, "master");
	let a = /* @__PURE__ */ new Set();
	for (let e of n.variants) {
		e.id && typeof e.id == "string" || P(M("variant without id")), e.name && typeof e.name == "string" || P(M("variant \"{{id}}\" missing name", { id: e.id })), a.has(e.id) && P(M("duplicate variant id \"{{id}}\"", { id: e.id })), a.add(e.id), e.layers && typeof e.layers == "object" || P(M("variant \"{{id}}\" missing layers", { id: e.id }));
		let r = n.layers.map((e) => structuredClone(e));
		for (let [n, i] of Object.entries(e.layers)) {
			(!i || typeof i != "object" || Array.isArray(i)) && P(M("variant \"{{variant}}\" has invalid layer patch \"{{id}}\"", {
				variant: e.id,
				id: n
			}));
			let a = We(i);
			a && P(M("variant \"{{variant}}\" layer \"{{id}}\" {{problem}}", {
				variant: e.id,
				id: n,
				problem: a
			}));
			let o = r.findIndex((e) => e.id === n), s = o >= 0 ? Ne(r[o], i) : {
				...i,
				id: n
			};
			s.id !== n && P(M("variant \"{{variant}}\" cannot change layer id \"{{id}}\"", {
				variant: e.id,
				id: n
			})), qe(s, M("variant \"{{id}}\"", { id: e.id }), t), o >= 0 ? r[o] = s : r.push(s);
		}
		Je(r, M("variant \"{{id}}\"", { id: e.id }));
	}
	for (let e of n.variants) for (let [t, r] of Object.entries(e.layers)) {
		let e = n.layers.find((e) => e.id === t);
		(e ?? r).kind === "image" && Ye(r, e);
	}
	for (let e of n.layers) e.kind === "image" && Ye(e);
	return n;
}
// src/model/position.ts
function Ze(e) {
	return e === "left" || e === "top" ? 0 : e === "center" || e === "middle" ? .5 : 1;
}
// src/model/place.ts
function Qe(e, t, n = _) {
	let r = new Map(e.map((e) => [e.id, e])), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Set(), o = (e) => {
		let s = i.get(e.id);
		if (s) return s;
		if (a.has(e.id)) throw Error(`Layer "${e.id}" has a cyclic binding`);
		a.add(e.id);
		let { w: c, h: l } = t(e), u = N(e.guideX), d = e.x + (u ? n[u] ?? _[u] : 0) - Ze(Fe(e)) * c, f = 0;
		if (typeof e.y == "number") {
			let t = N(e.guideY), r = t === "middle" ? (n.top + n.bottom) / 2 : t ? n[t] : 0;
			f = e.y + r - Ze(Ie(e)) * l;
		}
		let p = Le(e);
		if (p) {
			let t = r.get(p.to);
			if (!t) throw Error(`Layer "${e.id}" is bound to missing layer "${p.to}"`);
			let n = o(t);
			switch (p.side) {
				case "top":
					f = n.y - p.gap - l;
					break;
				case "bottom":
					f = n.y + n.h + p.gap;
					break;
				case "left":
					d = n.x - p.gap - c;
					break;
				case "right": d = n.x + n.w + p.gap;
			}
		}
		let m = {
			x: d,
			y: f,
			w: c,
			h: l
		};
		return i.set(e.id, m), a.delete(e.id), m;
	};
	for (let t of e) o(t);
	return i;
}
// node_modules/svgpath/lib/path_parse.js
var $e = /* @__PURE__ */ o(((e, t) => {
	var n = {
		a: 7,
		c: 6,
		h: 1,
		l: 2,
		m: 2,
		r: 4,
		q: 4,
		s: 4,
		t: 2,
		v: 1,
		z: 0
	}, r = [
		5760,
		6158,
		8192,
		8193,
		8194,
		8195,
		8196,
		8197,
		8198,
		8199,
		8200,
		8201,
		8202,
		8239,
		8287,
		12288,
		65279
	];
	function i(e) {
		return e === 10 || e === 13 || e === 8232 || e === 8233 || e === 32 || e === 9 || e === 11 || e === 12 || e === 160 || e >= 5760 && r.indexOf(e) >= 0;
	}
	function a(e) {
		switch (e | 32) {
			case 109:
			case 122:
			case 108:
			case 104:
			case 118:
			case 99:
			case 115:
			case 113:
			case 116:
			case 97:
			case 114: return !0;
		}
		return !1;
	}
	function o(e) {
		return (e | 32) == 97;
	}
	function s(e) {
		return e >= 48 && e <= 57;
	}
	function c(e) {
		return e >= 48 && e <= 57 || e === 43 || e === 45 || e === 46;
	}
	function l(e) {
		this.index = 0, this.path = e, this.max = e.length, this.result = [], this.param = 0, this.err = "", this.segmentStart = 0, this.data = [];
	}
	function u(e) {
		for (; e.index < e.max && i(e.path.charCodeAt(e.index));) e.index++;
	}
	function d(e) {
		var t = e.path.charCodeAt(e.index);
		t === 48 ? (e.param = 0, e.index++) : t === 49 ? (e.param = 1, e.index++) : e.err = "SvgPath: arc flag can be 0 or 1 only (at pos " + e.index + ")";
	}
	function f(e) {
		var t = e.index, n = t, r = e.max, i = !1, a = !1, o = !1, c = !1, l;
		if (n >= r) e.err = "SvgPath: missed param (at pos " + n + ")";
		else if (l = e.path.charCodeAt(n), (l === 43 || l === 45) && (n++, l = n < r ? e.path.charCodeAt(n) : 0), !s(l) && l !== 46) e.err = "SvgPath: param should start with 0..9 or `.` (at pos " + n + ")";
		else {
			if (l !== 46) {
				if (i = l === 48, n++, a = !0, l = n < r ? e.path.charCodeAt(n) : 0, i && n < r && l && s(l)) {
					e.err = "SvgPath: numbers started with `0` such as `09` are illegal (at pos " + t + ")";
					return;
				}
				for (; n < r && s(e.path.charCodeAt(n));) n++, a = !0;
				l = n < r ? e.path.charCodeAt(n) : 0;
			}
			if (l === 46) {
				for (c = !0, n++; s(e.path.charCodeAt(n));) n++, o = !0;
				l = n < r ? e.path.charCodeAt(n) : 0;
			}
			if (l === 101 || l === 69) {
				if (c && !a && !o) {
					e.err = "SvgPath: invalid float exponent (at pos " + n + ")";
					return;
				}
				if (n++, l = n < r ? e.path.charCodeAt(n) : 0, (l === 43 || l === 45) && n++, n < r && s(e.path.charCodeAt(n))) for (; n < r && s(e.path.charCodeAt(n));) n++;
				else {
					e.err = "SvgPath: invalid float exponent (at pos " + n + ")";
					return;
				}
			}
			e.index = n, e.param = parseFloat(e.path.slice(t, n)) + 0;
		}
	}
	function p(e) {
		var t = e.path[e.segmentStart], r = t.toLowerCase(), i = e.data;
		if (r === "m" && i.length > 2 && (e.result.push([
			t,
			i[0],
			i[1]
		]), i = i.slice(2), r = "l", t = t === "m" ? "l" : "L"), r === "r") e.result.push([t].concat(i));
		else for (; i.length >= n[r] && (e.result.push([t].concat(i.splice(0, n[r]))), n[r]););
	}
	function m(e) {
		var t = e.max, r, i, s, l, m;
		if (e.segmentStart = e.index, r = e.path.charCodeAt(e.index), i = o(r), !a(r)) e.err = "SvgPath: bad command " + e.path[e.index] + " (at pos " + e.index + ")";
		else if (l = n[e.path[e.index].toLowerCase()], e.index++, u(e), e.data = [], !l) p(e);
		else {
			for (s = !1;;) {
				for (m = l; m > 0; m--) {
					if (i && (m === 3 || m === 4) ? d(e) : f(e), e.err.length) {
						p(e);
						return;
					}
					e.data.push(e.param), u(e), s = !1, e.index < t && e.path.charCodeAt(e.index) === 44 && (e.index++, u(e), s = !0);
				}
				if (!s && (e.index >= e.max || !c(e.path.charCodeAt(e.index)))) break;
			}
			p(e);
		}
	}
	t.exports = function(e) {
		var t = new l(e), n = t.max;
		for (u(t); t.index < n && !t.err.length;) m(t);
		return t.result.length && ("mM".indexOf(t.result[0][0]) < 0 ? (t.err = "SvgPath: string should start with `M` or `m`", t.result = []) : t.result[0][0] = "M"), {
			err: t.err,
			segments: t.result
		};
	};
})), et = /* @__PURE__ */ o(((e, t) => {
	function n(e, t) {
		return [
			e[0] * t[0] + e[2] * t[1],
			e[1] * t[0] + e[3] * t[1],
			e[0] * t[2] + e[2] * t[3],
			e[1] * t[2] + e[3] * t[3],
			e[0] * t[4] + e[2] * t[5] + e[4],
			e[1] * t[4] + e[3] * t[5] + e[5]
		];
	}
	function r() {
		if (!(this instanceof r)) return new r();
		this.queue = [], this.cache = null;
	}
	r.prototype.matrix = function(e) {
		return e[0] === 1 && e[1] === 0 && e[2] === 0 && e[3] === 1 && e[4] === 0 && e[5] === 0 || (this.cache = null, this.queue.push(e)), this;
	}, r.prototype.translate = function(e, t) {
		return (e !== 0 || t !== 0) && (this.cache = null, this.queue.push([
			1,
			0,
			0,
			1,
			e,
			t
		])), this;
	}, r.prototype.scale = function(e, t) {
		return (e !== 1 || t !== 1) && (this.cache = null, this.queue.push([
			e,
			0,
			0,
			t,
			0,
			0
		])), this;
	}, r.prototype.rotate = function(e, t, n) {
		var r, i, a;
		return e !== 0 && (this.translate(t, n), r = e * Math.PI / 180, i = Math.cos(r), a = Math.sin(r), this.queue.push([
			i,
			a,
			-a,
			i,
			0,
			0
		]), this.cache = null, this.translate(-t, -n)), this;
	}, r.prototype.skewX = function(e) {
		return e !== 0 && (this.cache = null, this.queue.push([
			1,
			0,
			Math.tan(e * Math.PI / 180),
			1,
			0,
			0
		])), this;
	}, r.prototype.skewY = function(e) {
		return e !== 0 && (this.cache = null, this.queue.push([
			1,
			Math.tan(e * Math.PI / 180),
			0,
			1,
			0,
			0
		])), this;
	}, r.prototype.toArray = function() {
		if (this.cache) return this.cache;
		if (!this.queue.length) return this.cache = [
			1,
			0,
			0,
			1,
			0,
			0
		], this.cache;
		if (this.cache = this.queue[0], this.queue.length === 1) return this.cache;
		for (var e = 1; e < this.queue.length; e++) this.cache = n(this.cache, this.queue[e]);
		return this.cache;
	}, r.prototype.calc = function(e, t, n) {
		var r;
		return this.queue.length ? (this.cache ||= this.toArray(), r = this.cache, [e * r[0] + t * r[2] + (n ? 0 : r[4]), e * r[1] + t * r[3] + (n ? 0 : r[5])]) : [e, t];
	}, t.exports = r;
})), tt = /* @__PURE__ */ o(((e, t) => {
	var n = et(), r = {
		matrix: !0,
		scale: !0,
		rotate: !0,
		translate: !0,
		skewX: !0,
		skewY: !0
	}, i = /\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\(\s*(.+?)\s*\)[\s,]*/, a = /[\s,]+/;
	t.exports = function(e) {
		var t = new n(), o, s;
		return e.split(i).forEach(function(e) {
			if (e.length) {
				if (r[e] !== void 0) o = e;
				else switch (s = e.split(a).map(function(e) {
					return +e || 0;
				}), o) {
					case "matrix":
						s.length === 6 && t.matrix(s);
						return;
					case "scale":
						s.length === 1 ? t.scale(s[0], s[0]) : s.length === 2 && t.scale(s[0], s[1]);
						return;
					case "rotate":
						s.length === 1 ? t.rotate(s[0], 0, 0) : s.length === 3 && t.rotate(s[0], s[1], s[2]);
						return;
					case "translate":
						s.length === 1 ? t.translate(s[0], 0) : s.length === 2 && t.translate(s[0], s[1]);
						return;
					case "skewX":
						s.length === 1 && t.skewX(s[0]);
						return;
					case "skewY":
						s.length === 1 && t.skewY(s[0]);
						return;
				}
			}
		}), t;
	};
})), nt = /* @__PURE__ */ o(((e, t) => {
	var n = Math.PI * 2, r = Math.sin(Math.PI / 2e6) ** 2;
	function i(e, t, n, r) {
		var i = e * r - t * n < 0 ? -1 : 1, a = e * n + t * r;
		return a > 1 && (a = 1), a < -1 && (a = -1), i * Math.acos(a);
	}
	function a(e, t, r, a, o, s, c, l, u, d) {
		var f = d * (e - r) / 2 + u * (t - a) / 2, p = -u * (e - r) / 2 + d * (t - a) / 2, m = c * c, h = l * l, g = f * f, _ = p * p, v = m * h - m * _ - h * g;
		v < 0 && (v = 0), v /= m * _ + h * g, v = Math.sqrt(v) * (o === s ? -1 : 1);
		var y = v * c / l * p, b = v * -l / c * f, x = d * y - u * b + (e + r) / 2, S = u * y + d * b + (t + a) / 2, C = (f - y) / c, w = (p - b) / l, T = (-f - y) / c, ee = (-p - b) / l, E = i(1, 0, C, w), D = i(C, w, T, ee);
		return s === 0 && D > 0 && (D -= n), s === 1 && D < 0 && (D += n), [
			x,
			S,
			E,
			D
		];
	}
	function o(e, t) {
		var n = 4 / 3 * Math.tan(t / 4), r = Math.cos(e), i = Math.sin(e), a = Math.cos(e + t), o = Math.sin(e + t);
		return [
			r,
			i,
			r - i * n,
			i + r * n,
			a + o * n,
			o - a * n,
			a,
			o
		];
	}
	t.exports = function(e, t, i, s, c, l, u, d, f) {
		var p = Math.sin(f * n / 360), m = Math.cos(f * n / 360), h = m * (e - i) / 2 + p * (t - s) / 2, g = -p * (e - i) / 2 + m * (t - s) / 2;
		if (h === 0 && g === 0 || u === 0 || d === 0) return [];
		u = Math.abs(u), d = Math.abs(d);
		var _ = h * h / (u * u) + g * g / (d * d);
		if (_ > 1 && (u *= Math.sqrt(_), d *= Math.sqrt(_)), !c && _ < r) return [];
		var v = a(e, t, i, s, c, l, u, d, p, m), y = [], b = v[2], x = v[3], S = Math.max(Math.ceil(Math.abs(x) / (n / 4)), 1);
		x /= S;
		for (var C = 0; C < S; C++) y.push(o(b, x)), b += x;
		var w = y[y.length - 1];
		return y.map(function(e) {
			for (var t = 0; t < e.length; t += 2) {
				var n = e[t + 0], r = e[t + 1];
				n *= u, r *= d;
				var a = m * n - p * r, o = p * n + m * r;
				e[t + 0] = a + v[0], e[t + 1] = o + v[1];
			}
			return e === w && (e[6] = i, e[7] = s), e;
		});
	};
})), rt = /* @__PURE__ */ o(((e, t) => {
	var n = 1e-10, r = Math.PI / 180;
	function i(e, t, n) {
		if (!(this instanceof i)) return new i(e, t, n);
		this.rx = e, this.ry = t, this.ax = n;
	}
	i.prototype.transform = function(e) {
		var t = Math.cos(this.ax * r), i = Math.sin(this.ax * r), a = [
			this.rx * (e[0] * t + e[2] * i),
			this.rx * (e[1] * t + e[3] * i),
			this.ry * (-e[0] * i + e[2] * t),
			this.ry * (-e[1] * i + e[3] * t)
		], o = a[0] * a[0] + a[2] * a[2], s = a[1] * a[1] + a[3] * a[3], c = ((a[0] - a[3]) * (a[0] - a[3]) + (a[2] + a[1]) * (a[2] + a[1])) * ((a[0] + a[3]) * (a[0] + a[3]) + (a[2] - a[1]) * (a[2] - a[1])), l = (o + s) / 2;
		if (c < n * l) return this.rx = this.ry = Math.sqrt(l), this.ax = 0, this;
		var u = a[0] * a[1] + a[2] * a[3];
		c = Math.sqrt(c);
		var d = l + c / 2, f = l - c / 2;
		return this.ax = Math.abs(u) < n && Math.abs(d - s) < n ? 90 : Math.atan(Math.abs(u) > Math.abs(d - s) ? (d - o) / u : u / (d - s)) * 180 / Math.PI, this.ax >= 0 ? (this.rx = Math.sqrt(d), this.ry = Math.sqrt(f)) : (this.ax += 90, this.rx = Math.sqrt(f), this.ry = Math.sqrt(d)), this;
	}, i.prototype.isDegenerate = function() {
		return this.rx < n * this.ry || this.ry < n * this.rx;
	}, t.exports = i;
})), it = /* @__PURE__ */ o(((e, t) => {
	var n = $e(), r = tt(), i = et(), a = nt(), o = rt();
	function s(e) {
		if (!(this instanceof s)) return new s(e);
		var t = n(e);
		this.segments = t.segments, this.err = t.err, this.__stack = [];
	}
	s.from = function(e) {
		if (typeof e == "string") return new s(e);
		if (e instanceof s) {
			var t = new s("");
			return t.err = e.err, t.segments = e.segments.map(function(e) {
				return e.slice();
			}), t.__stack = e.__stack.map(function(e) {
				return i().matrix(e.toArray());
			}), t;
		}
		throw Error("SvgPath.from: invalid param type " + e);
	}, s.prototype.__matrix = function(e) {
		var t = this, n;
		e.queue.length && this.iterate(function(r, i, a, s) {
			var c, l, u, d;
			switch (r[0]) {
				case "v":
					c = e.calc(0, r[1], !0), l = c[0] === 0 ? ["v", c[1]] : [
						"l",
						c[0],
						c[1]
					];
					break;
				case "V":
					c = e.calc(a, r[1], !1), l = c[0] === e.calc(a, s, !1)[0] ? ["V", c[1]] : [
						"L",
						c[0],
						c[1]
					];
					break;
				case "h":
					c = e.calc(r[1], 0, !0), l = c[1] === 0 ? ["h", c[0]] : [
						"l",
						c[0],
						c[1]
					];
					break;
				case "H":
					c = e.calc(r[1], s, !1), l = c[1] === e.calc(a, s, !1)[1] ? ["H", c[0]] : [
						"L",
						c[0],
						c[1]
					];
					break;
				case "a":
				case "A":
					var f = e.toArray(), p = o(r[1], r[2], r[3]).transform(f);
					if (f[0] * f[3] - f[1] * f[2] < 0 && (r[5] = +!r[5]), c = e.calc(r[6], r[7], r[0] === "a"), r[0] === "A" && r[6] === a && r[7] === s || r[0] === "a" && r[6] === 0 && r[7] === 0) {
						l = [
							r[0] === "a" ? "l" : "L",
							c[0],
							c[1]
						];
						break;
					}
					l = p.isDegenerate() ? [
						r[0] === "a" ? "l" : "L",
						c[0],
						c[1]
					] : [
						r[0],
						p.rx,
						p.ry,
						p.ax,
						r[4],
						r[5],
						c[0],
						c[1]
					];
					break;
				case "m":
					d = i > 0, c = e.calc(r[1], r[2], d), l = [
						"m",
						c[0],
						c[1]
					];
					break;
				default: for (u = r[0], l = [u], d = u.toLowerCase() === u, n = 1; n < r.length; n += 2) c = e.calc(r[n], r[n + 1], d), l.push(c[0], c[1]);
			}
			t.segments[i] = l;
		}, !0);
	}, s.prototype.__evaluateStack = function() {
		var e, t;
		if (this.__stack.length) {
			if (this.__stack.length === 1) this.__matrix(this.__stack[0]), this.__stack = [];
			else {
				for (e = i(), t = this.__stack.length; --t >= 0;) e.matrix(this.__stack[t].toArray());
				this.__matrix(e), this.__stack = [];
			}
		}
	}, s.prototype.toString = function() {
		var e = "", t = "", n = !1;
		this.__evaluateStack();
		for (var r = 0, i = this.segments.length; r < i; r++) {
			var a = this.segments[r], o = a[0];
			o !== t || o === "m" || o === "M" ? (o === "m" && t === "z" && (e += " "), e += o, n = !1) : n = !0;
			for (var s = 1; s < a.length; s++) {
				var c = a[s];
				s === 1 ? n && c >= 0 && (e += " ") : c >= 0 && (e += " "), e += c;
			}
			t = o;
		}
		return e;
	}, s.prototype.translate = function(e, t) {
		return this.__stack.push(i().translate(e, t || 0)), this;
	}, s.prototype.scale = function(e, t) {
		return this.__stack.push(i().scale(e, !t && t !== 0 ? e : t)), this;
	}, s.prototype.rotate = function(e, t, n) {
		return this.__stack.push(i().rotate(e, t || 0, n || 0)), this;
	}, s.prototype.skewX = function(e) {
		return this.__stack.push(i().skewX(e)), this;
	}, s.prototype.skewY = function(e) {
		return this.__stack.push(i().skewY(e)), this;
	}, s.prototype.matrix = function(e) {
		return this.__stack.push(i().matrix(e)), this;
	}, s.prototype.transform = function(e) {
		return e.trim() && this.__stack.push(r(e)), this;
	}, s.prototype.round = function(e) {
		var t = 0, n = 0, r = 0, i = 0, a;
		return e ||= 0, this.__evaluateStack(), this.segments.forEach(function(o) {
			var s = o[0].toLowerCase() === o[0];
			switch (o[0]) {
				case "H":
				case "h":
					s && (o[1] += r), r = o[1] - o[1].toFixed(e), o[1] = +o[1].toFixed(e);
					return;
				case "V":
				case "v":
					s && (o[1] += i), i = o[1] - o[1].toFixed(e), o[1] = +o[1].toFixed(e);
					return;
				case "Z":
				case "z":
					r = t, i = n;
					return;
				case "M":
				case "m":
					s && (o[1] += r, o[2] += i), r = o[1] - o[1].toFixed(e), i = o[2] - o[2].toFixed(e), t = r, n = i, o[1] = +o[1].toFixed(e), o[2] = +o[2].toFixed(e);
					return;
				case "A":
				case "a":
					s && (o[6] += r, o[7] += i), r = o[6] - o[6].toFixed(e), i = o[7] - o[7].toFixed(e), o[1] = +o[1].toFixed(e), o[2] = +o[2].toFixed(e), o[3] = +o[3].toFixed(e + 2), o[6] = +o[6].toFixed(e), o[7] = +o[7].toFixed(e);
					return;
				default:
					if (a = o.length, s) for (var c = 1; c < a; c++) o[c] += c % 2 ? r : i;
					r = o[a - 2] - o[a - 2].toFixed(e), i = o[a - 1] - o[a - 1].toFixed(e), o.forEach(function(t, n) {
						n && (o[n] = +o[n].toFixed(e));
					});
					return;
			}
		}), this;
	}, s.prototype.iterate = function(e, t) {
		var n = this.segments, r = {}, i = !1, a = 0, o = 0, s = 0, c = 0, l, u, d;
		if (t || this.__evaluateStack(), n.forEach(function(t, n) {
			var l = e(t, n, a, o);
			Array.isArray(l) && (r[n] = l, i = !0);
			var u = t[0] === t[0].toLowerCase();
			switch (t[0]) {
				case "m":
				case "M":
					a = t[1] + (u ? a : 0), o = t[2] + (u ? o : 0), s = a, c = o;
					return;
				case "h":
				case "H":
					a = t[1] + (u ? a : 0);
					return;
				case "v":
				case "V":
					o = t[1] + (u ? o : 0);
					return;
				case "z":
				case "Z":
					a = s, o = c;
					return;
				default: a = t[t.length - 2] + (u ? a : 0), o = t[t.length - 1] + (u ? o : 0);
			}
		}), !i) return this;
		for (d = [], l = 0; l < n.length; l++) if (r[l] !== void 0) for (u = 0; u < r[l].length; u++) d.push(r[l][u]);
		else d.push(n[l]);
		return this.segments = d, this;
	}, s.prototype.abs = function() {
		return this.iterate(function(e, t, n, r) {
			var i = e[0], a = i.toUpperCase(), o;
			if (i !== a) switch (e[0] = a, i) {
				case "v":
					e[1] += r;
					return;
				case "a":
					e[6] += n, e[7] += r;
					return;
				default: for (o = 1; o < e.length; o++) e[o] += o % 2 ? n : r;
			}
		}, !0), this;
	}, s.prototype.rel = function() {
		return this.iterate(function(e, t, n, r) {
			var i = e[0], a = i.toLowerCase(), o;
			if (i !== a && (t !== 0 || i !== "M")) switch (e[0] = a, i) {
				case "V":
					e[1] -= r;
					return;
				case "A":
					e[6] -= n, e[7] -= r;
					return;
				default: for (o = 1; o < e.length; o++) e[o] -= o % 2 ? n : r;
			}
		}, !0), this;
	}, s.prototype.unarc = function() {
		var e = this.segments;
		return this.iterate(function(t, n, r, i) {
			var o, s, c, l = [], u = t[0], d;
			return u !== "A" && u !== "a" ? null : (u === "a" ? (s = r + t[6], c = i + t[7]) : (s = t[6], c = t[7]), o = a(r, i, s, c, t[4], t[5], t[1], t[2], t[3]), o.length === 0 ? [[
				t[0] === "a" ? "l" : "L",
				t[6],
				t[7]
			]] : (o.forEach(function(e) {
				l.push([
					"C",
					e[2],
					e[3],
					e[4],
					e[5],
					e[6],
					e[7]
				]);
			}), n + 1 < e.length && (d = e[n + 1], d[0] === "S" ? e[n + 1] = [
				"C",
				s,
				c,
				d[1],
				d[2],
				d[3],
				d[4]
			] : d[0] === "s" && (e[n + 1] = [
				"c",
				0,
				0,
				d[1],
				d[2],
				d[3],
				d[4]
			])), l));
		}), this;
	}, s.prototype.unshort = function() {
		var e = this.segments, t, n, r, i, a;
		return this.iterate(function(o, s, c, l) {
			var u = o[0], d = u.toUpperCase(), f;
			s && (d === "T" ? (f = u === "t", r = e[s - 1], r[0] === "Q" ? (t = r[1] - c, n = r[2] - l) : r[0] === "q" ? (t = r[1] - r[3], n = r[2] - r[4]) : (t = 0, n = 0), i = -t, a = -n, f || (i += c, a += l), e[s] = [
				f ? "q" : "Q",
				i,
				a,
				o[1],
				o[2]
			]) : d === "S" && (f = u === "s", r = e[s - 1], r[0] === "C" ? (t = r[3] - c, n = r[4] - l) : r[0] === "c" ? (t = r[3] - r[5], n = r[4] - r[6]) : (t = 0, n = 0), i = -t, a = -n, f || (i += c, a += l), e[s] = [
				f ? "c" : "C",
				i,
				a,
				o[1],
				o[2],
				o[3],
				o[4]
			]));
		}), this;
	}, t.exports = s;
})), at = /* @__PURE__ */ c((/* @__PURE__ */ o(((e, t) => {
	t.exports = it();
})))(), 1);
function ot(e, t, n, r) {
	let i = e.has(t) ? e.get(t) : r();
	return e.delete(t), e.set(t, i), e.size > n && e.delete(e.keys().next().value), i;
}
// src/logo.ts
function st(e, t, n) {
	return ot(ot(ut, e, ct, () => /* @__PURE__ */ new Map()), `${t}|${n ?? ""}`, lt, () => ht(e, t, n));
}
var ct = 32, lt = 4, ut = /* @__PURE__ */ new Map();
function dt(e) {
	let { w: t, h: n } = st(e, 1, 1);
	return t / n;
}
function ft(e) {
	let t = [], n = (e, t) => e + 2 / 3 * (t - e);
	return e.iterate((e, t, r, i) => {
		if (e[0] !== "Q") return;
		let [, a, o, s, c] = e;
		return [[
			"C",
			n(r, a),
			n(i, o),
			n(s, a),
			n(c, o),
			s,
			c
		]];
	}), e.round(4).iterate((e, n, r, i) => {
		e[0] === "H" ? t.push(`L ${e[1]} ${i}`) : e[0] === "V" ? t.push(`L ${r} ${e[1]}`) : t.push(e.join(" "));
	}), t.join(" ");
}
function pt(e) {
	return e.replace(/<!--[\s\S]*?-->|<(defs|clipPath|mask|symbol|pattern)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1\s*>)/g, "");
}
function F(e, t) {
	return e.match(RegExp(`\\s${t}\\s*=\\s*(["'])(.*?)\\1`, "s"))?.[2] ?? "";
}
function mt(e, t) {
	let n = (e) => +F(t, e) || 0;
	switch (e) {
		case "path": {
			let e = F(t, "d");
			if (!e) throw Error(M("Logo path is missing d attribute"));
			return e;
		}
		case "rect": {
			let e = n("x"), r = n("y"), i = n("width"), a = n("height");
			if (!(i > 0 && a > 0)) return "";
			let o = F(t, "rx"), s = F(t, "ry"), c = Math.min(+(o || s) || 0, i / 2), l = Math.min(+(s || o) || 0, a / 2);
			if (!(c > 0 && l > 0)) return `M ${e} ${r} H ${e + i} V ${r + a} H ${e} Z`;
			let u = `A ${c} ${l} 0 0 1`;
			return `M ${e + c} ${r} H ${e + i - c} ${u} ${e + i} ${r + l} V ${r + a - l} ${u} ${e + i - c} ${r + a} H ${e + c} ${u} ${e} ${r + a - l} V ${r + l} ${u} ${e + c} ${r} Z`;
		}
		case "circle":
		case "ellipse": {
			let t = n("cx"), r = n("cy"), i = n(e === "circle" ? "r" : "rx"), a = e === "circle" ? i : n("ry");
			if (!(i > 0 && a > 0)) return "";
			let o = `A ${i} ${a} 0 1 0`;
			return `M ${t - i} ${r} ${o} ${t + i} ${r} ${o} ${t - i} ${r} Z`;
		}
		case "polygon":
		case "polyline": {
			let n = F(t, "points").trim();
			return n ? `M ${n}${e === "polygon" ? " Z" : ""}` : "";
		}
		case "line": return `M ${n("x1")} ${n("y1")} L ${n("x2")} ${n("y2")}`;
		default: throw Error(M("This SVG uses <{{name}}>, which we can't place. Convert it to plain paths (outline text, expand/unlink clones, remove embedded images), then export it again.", { name: e }));
	}
}
function ht(e, t, n) {
	let r = [], i = [];
	for (let t of pt(e).matchAll(/<\/g>|<(g|path|rect|circle|ellipse|polygon|polyline|line|use|text|image)\b[^>]*>/g)) {
		let [e, n] = t;
		if (!n) r.pop();
		else if (n === "g") e.endsWith("/>") || r.push(F(e, "transform"));
		else {
			let t = mt(n, e);
			if (!t) continue;
			let a = [...r, F(e, "transform")].join(" ").trim();
			i.push((0, at.default)(t).transform(a).abs().unshort().unarc());
		}
	}
	if (i.length === 0) throw Error(M("Could not parse logo SVG paths"));
	if (n === void 0) {
		let n = F(e.match(/<svg\b[^>]*>/)?.[0] ?? "", "viewBox").trim().split(/[\s,]+/), r = +n[2], a = +n[3];
		if (!(r > 0 && a > 0)) throw Error(M("Could not parse logo SVG viewBox"));
		let o = t / r;
		return {
			paths: i.map((e) => ft(e.scale(o))),
			w: r * o,
			h: a * o
		};
	}
	let a = 1e400, o = 1e400, s = -1e400, c = -1e400;
	for (let e of i) e.iterate((e) => {
		let [t, ...n] = e;
		if (t === "H") a = Math.min(a, n[0]), s = Math.max(s, n[0]);
		else if (t === "V") o = Math.min(o, n[0]), c = Math.max(c, n[0]);
		else for (let e = 0; e + 1 < n.length; e += 2) {
			let t = n[e], r = n[e + 1];
			a = Math.min(a, t), s = Math.max(s, t), o = Math.min(o, r), c = Math.max(c, r);
		}
	});
	let l = s - a, u = c - o;
	if (!(l > 0 && u > 0)) throw Error(M("Logo SVG has no drawable extent"));
	let d = Math.min(t / l, n / u);
	return {
		paths: i.map((e) => ft(e.translate(-a, -o).scale(d))),
		w: l * d,
		h: u * d
	};
}
// node_modules/qrcode-generator/dist/qrcode.mjs
var I = function(e, t) {
	let n = e, r = gt[t], i = null, a = 0, o = null, s = [], c = {}, l = function(e, t) {
		a = n * 4 + 17, i = function(e) {
			let t = Array(e);
			for (let n = 0; n < e; n += 1) {
				t[n] = Array(e);
				for (let r = 0; r < e; r += 1) t[n][r] = null;
			}
			return t;
		}(a), u(0, 0), u(a - 7, 0), u(0, a - 7), p(), f(), h(e, t), n >= 7 && m(e), o ??= v(n, r, s), g(o, t);
	}, u = function(e, t) {
		for (let n = -1; n <= 7; n += 1) if (!(e + n <= -1 || a <= e + n)) for (let r = -1; r <= 7; r += 1) t + r <= -1 || a <= t + r || (0 <= n && n <= 6 && (r == 0 || r == 6) || 0 <= r && r <= 6 && (n == 0 || n == 6) || 2 <= n && n <= 4 && 2 <= r && r <= 4 ? i[e + n][t + r] = !0 : i[e + n][t + r] = !1);
	}, d = function() {
		let e = 0, t = 0;
		for (let n = 0; n < 8; n += 1) {
			l(!0, n);
			let r = z.getLostPoint(c);
			(n == 0 || e > r) && (e = r, t = n);
		}
		return t;
	}, f = function() {
		for (let e = 8; e < a - 8; e += 1) i[e][6] ?? (i[e][6] = e % 2 == 0);
		for (let e = 8; e < a - 8; e += 1) i[6][e] ?? (i[6][e] = e % 2 == 0);
	}, p = function() {
		let e = z.getPatternPosition(n);
		for (let t = 0; t < e.length; t += 1) for (let n = 0; n < e.length; n += 1) {
			let r = e[t], a = e[n];
			if (i[r][a] == null) for (let e = -2; e <= 2; e += 1) for (let t = -2; t <= 2; t += 1) e == -2 || e == 2 || t == -2 || t == 2 || e == 0 && t == 0 ? i[r + e][a + t] = !0 : i[r + e][a + t] = !1;
		}
	}, m = function(e) {
		let t = z.getBCHTypeNumber(n);
		for (let n = 0; n < 18; n += 1) {
			let r = !e && (t >> n & 1) == 1;
			i[Math.floor(n / 3)][n % 3 + a - 8 - 3] = r;
		}
		for (let n = 0; n < 18; n += 1) {
			let r = !e && (t >> n & 1) == 1;
			i[n % 3 + a - 8 - 3][Math.floor(n / 3)] = r;
		}
	}, h = function(e, t) {
		let n = r << 3 | t, o = z.getBCHTypeInfo(n);
		for (let t = 0; t < 15; t += 1) {
			let n = !e && (o >> t & 1) == 1;
			t < 6 ? i[t][8] = n : t < 8 ? i[t + 1][8] = n : i[a - 15 + t][8] = n;
		}
		for (let t = 0; t < 15; t += 1) {
			let n = !e && (o >> t & 1) == 1;
			t < 8 ? i[8][a - t - 1] = n : t < 9 ? i[8][15 - t - 1 + 1] = n : i[8][15 - t - 1] = n;
		}
		i[a - 8][8] = !e;
	}, g = function(e, t) {
		let n = -1, r = a - 1, o = 7, s = 0, c = z.getMaskFunction(t);
		for (let t = a - 1; t > 0; t -= 2) for (t == 6 && --t;;) {
			for (let n = 0; n < 2; n += 1) if (i[r][t - n] == null) {
				let a = !1;
				s < e.length && (a = (e[s] >>> o & 1) == 1), c(r, t - n) && (a = !a), i[r][t - n] = a, --o, o == -1 && (s += 1, o = 7);
			}
			if (r += n, r < 0 || a <= r) {
				r -= n, n = -n;
				break;
			}
		}
	}, _ = function(e, t) {
		let n = 0, r = 0, i = 0, a = Array(t.length), o = Array(t.length);
		for (let s = 0; s < t.length; s += 1) {
			let c = t[s].dataCount, l = t[s].totalCount - c;
			r = Math.max(r, c), i = Math.max(i, l), a[s] = Array(c);
			for (let t = 0; t < a[s].length; t += 1) a[s][t] = 255 & e.getBuffer()[t + n];
			n += c;
			let u = z.getErrorCorrectPolynomial(l), d = _t(a[s], u.getLength() - 1).mod(u);
			o[s] = Array(u.getLength() - 1);
			for (let e = 0; e < o[s].length; e += 1) {
				let t = e + d.getLength() - o[s].length;
				o[s][e] = t >= 0 ? d.getAt(t) : 0;
			}
		}
		let s = 0;
		for (let e = 0; e < t.length; e += 1) s += t[e].totalCount;
		let c = Array(s), l = 0;
		for (let e = 0; e < r; e += 1) for (let n = 0; n < t.length; n += 1) e < a[n].length && (c[l] = a[n][e], l += 1);
		for (let e = 0; e < i; e += 1) for (let n = 0; n < t.length; n += 1) e < o[n].length && (c[l] = o[n][e], l += 1);
		return c;
	}, v = function(e, t, n) {
		let r = vt.getRSBlocks(e, t), i = yt();
		for (let t = 0; t < n.length; t += 1) {
			let r = n[t];
			i.put(r.getMode(), 4), i.put(r.getLength(), z.getLengthInBits(r.getMode(), e)), r.write(i);
		}
		let a = 0;
		for (let e = 0; e < r.length; e += 1) a += r[e].dataCount;
		if (i.getLengthInBits() > a * 8) throw "code length overflow. (" + i.getLengthInBits() + ">" + a * 8 + ")";
		for (i.getLengthInBits() + 4 <= a * 8 && i.put(0, 4); i.getLengthInBits() % 8 != 0;) i.putBit(!1);
		for (; !(i.getLengthInBits() >= a * 8 || (i.put(236, 8), i.getLengthInBits() >= a * 8));) i.put(17, 8);
		return _(i, r);
	};
	c.addData = function(e, t) {
		t ||= "Byte";
		let n = null;
		switch (t) {
			case "Numeric":
				n = bt(e);
				break;
			case "Alphanumeric":
				n = xt(e);
				break;
			case "Byte":
				n = St(e);
				break;
			case "Kanji":
				n = Ct(e);
				break;
			default: throw "mode:" + t;
		}
		s.push(n), o = null;
	}, c.isDark = function(e, t) {
		if (e < 0 || a <= e || t < 0 || a <= t) throw e + "," + t;
		return i[e][t];
	}, c.getModuleCount = function() {
		return a;
	}, c.make = function() {
		if (n < 1) {
			let e = 1;
			for (; e < 40; e++) {
				let t = vt.getRSBlocks(e, r), n = yt();
				for (let t = 0; t < s.length; t++) {
					let r = s[t];
					n.put(r.getMode(), 4), n.put(r.getLength(), z.getLengthInBits(r.getMode(), e)), r.write(n);
				}
				let i = 0;
				for (let e = 0; e < t.length; e++) i += t[e].dataCount;
				if (n.getLengthInBits() <= i * 8) break;
			}
			n = e;
		}
		l(!1, d());
	}, c.createTableTag = function(e, t) {
		e ||= 2, t = t === void 0 ? e * 4 : t;
		let n = "";
		n += "<table style=\"", n += " border-width: 0px; border-style: none;", n += " border-collapse: collapse;", n += " padding: 0px; margin: " + t + "px;", n += "\">", n += "<tbody>";
		for (let t = 0; t < c.getModuleCount(); t += 1) {
			n += "<tr>";
			for (let r = 0; r < c.getModuleCount(); r += 1) n += "<td style=\"", n += " border-width: 0px; border-style: none;", n += " border-collapse: collapse;", n += " padding: 0px; margin: 0px;", n += " width: " + e + "px;", n += " height: " + e + "px;", n += " background-color: ", n += c.isDark(t, r) ? "#000000" : "#ffffff", n += ";", n += "\"/>";
			n += "</tr>";
		}
		return n += "</tbody>", n += "</table>";
	}, c.createSvgTag = function(e, t, n, r) {
		let i = {};
		typeof arguments[0] == "object" && (i = arguments[0], e = i.cellSize, t = i.margin, n = i.alt, r = i.title), e ||= 2, t = t === void 0 ? e * 4 : t, n = typeof n == "string" ? { text: n } : n || {}, n.text = n.text || null, n.id = n.text ? n.id || "qrcode-description" : null, r = typeof r == "string" ? { text: r } : r || {}, r.text = r.text || null, r.id = r.text ? r.id || "qrcode-title" : null;
		let a = c.getModuleCount() * e + t * 2, o, s, l, u, d = "", f;
		for (f = "l" + e + ",0 0," + e + " -" + e + ",0 0,-" + e + "z ", d += "<svg version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\"", d += i.scalable ? "" : " width=\"" + a + "px\" height=\"" + a + "px\"", d += " viewBox=\"0 0 " + a + " " + a + "\" ", d += " preserveAspectRatio=\"xMinYMin meet\"", d += r.text || n.text ? " role=\"img\" aria-labelledby=\"" + y([r.id, n.id].join(" ").trim()) + "\"" : "", d += ">", d += r.text ? "<title id=\"" + y(r.id) + "\">" + y(r.text) + "</title>" : "", d += n.text ? "<description id=\"" + y(n.id) + "\">" + y(n.text) + "</description>" : "", d += "<rect width=\"100%\" height=\"100%\" fill=\"white\" cx=\"0\" cy=\"0\"/>", d += "<path d=\"", l = 0; l < c.getModuleCount(); l += 1) for (u = l * e + t, o = 0; o < c.getModuleCount(); o += 1) c.isDark(l, o) && (s = o * e + t, d += "M" + s + "," + u + f);
		return d += "\" stroke=\"transparent\" fill=\"black\"/>", d += "</svg>";
	}, c.createDataURL = function(e, t) {
		e ||= 2, t = t === void 0 ? e * 4 : t;
		let n = c.getModuleCount() * e + t * 2, r = t, i = n - t;
		return Ot(n, n, function(t, n) {
			if (r <= t && t < i && r <= n && n < i) {
				let i = Math.floor((t - r) / e), a = Math.floor((n - r) / e);
				return +!c.isDark(a, i);
			}
			return 1;
		});
	}, c.createImgTag = function(e, t, n) {
		e ||= 2, t = t === void 0 ? e * 4 : t;
		let r = c.getModuleCount() * e + t * 2, i = "";
		return i += "<img", i += " src=\"", i += c.createDataURL(e, t), i += "\"", i += " width=\"", i += r, i += "\"", i += " height=\"", i += r, i += "\"", n && (i += " alt=\"", i += y(n), i += "\""), i += "/>";
	};
	let y = function(e) {
		let t = "";
		for (let n = 0; n < e.length; n += 1) {
			let r = e.charAt(n);
			switch (r) {
				case "<":
					t += "&lt;";
					break;
				case ">":
					t += "&gt;";
					break;
				case "&":
					t += "&amp;";
					break;
				case "\"":
					t += "&quot;";
					break;
				default: t += r;
			}
		}
		return t;
	}, b = function(e) {
		e = e === void 0 ? 2 : e;
		let t = +c.getModuleCount() + e * 2, n = e, r = t - e, i, a, o, s, l, u = {
			"██": "█",
			"█ ": "▀",
			" █": "▄",
			"  ": " "
		}, d = {
			"██": "▀",
			"█ ": "▀",
			" █": " ",
			"  ": " "
		}, f = "";
		for (i = 0; i < t; i += 2) {
			for (o = Math.floor((i - n) / 1), s = Math.floor((i + 1 - n) / 1), a = 0; a < t; a += 1) l = "█", n <= a && a < r && n <= i && i < r && c.isDark(o, Math.floor((a - n) / 1)) && (l = " "), n <= a && a < r && n <= i + 1 && i + 1 < r && c.isDark(s, Math.floor((a - n) / 1)) ? l += " " : l += "█", f += e < 1 && i + 1 >= r ? d[l] : u[l];
			f += "\n";
		}
		return t % 2 && e > 0 ? f.substring(0, f.length - t - 1) + Array(t + 1).join("▀") : f.substring(0, f.length - 1);
	};
	return c.createASCII = function(e, t) {
		if (e ||= 1, e < 2) return b(t);
		--e, t = t === void 0 ? e * 2 : t;
		let n = c.getModuleCount() * e + t * 2, r = t, i = n - t, a, o, s, l, u = Array(e + 1).join("██"), d = Array(e + 1).join("  "), f = "", p = "";
		for (a = 0; a < n; a += 1) {
			for (s = Math.floor((a - r) / e), p = "", o = 0; o < n; o += 1) l = 1, r <= o && o < i && r <= a && a < i && c.isDark(s, Math.floor((o - r) / e)) && (l = 0), p += l ? u : d;
			for (s = 0; s < e; s += 1) f += p + "\n";
		}
		return f.substring(0, f.length - 1);
	}, c.renderTo2dContext = function(e, t) {
		t ||= 2;
		let n = c.getModuleCount();
		for (let r = 0; r < n; r++) for (let i = 0; i < n; i++) e.fillStyle = c.isDark(r, i) ? "black" : "white", e.fillRect(i * t, r * t, t, t);
	}, c;
};
I.stringToBytes = function(e) {
	let t = [];
	for (let n = 0; n < e.length; n += 1) {
		let r = e.charCodeAt(n);
		t.push(r & 255);
	}
	return t;
}, I.createStringToBytes = function(e, t) {
	let n = function() {
		let n = Et(e), r = function() {
			let e = n.read();
			if (e == -1) throw "eof";
			return e;
		}, i = 0, a = {};
		for (;;) {
			let e = n.read();
			if (e == -1) break;
			let t = r(), o = r(), s = r(), c = String.fromCharCode(e << 8 | t);
			a[c] = o << 8 | s, i += 1;
		}
		if (i != t) throw i + " != " + t;
		return a;
	}();
	return function(e) {
		let t = [];
		for (let r = 0; r < e.length; r += 1) {
			let i = e.charCodeAt(r);
			if (i < 128) t.push(i);
			else {
				let i = n[e.charAt(r)];
				typeof i == "number" ? (i & 255) == i ? t.push(i) : (t.push(i >>> 8), t.push(i & 255)) : t.push(63);
			}
		}
		return t;
	};
};
var L = {
	MODE_NUMBER: 1,
	MODE_ALPHA_NUM: 2,
	MODE_8BIT_BYTE: 4,
	MODE_KANJI: 8
}, gt = {
	L: 1,
	M: 0,
	Q: 3,
	H: 2
}, R = {
	PATTERN000: 0,
	PATTERN001: 1,
	PATTERN010: 2,
	PATTERN011: 3,
	PATTERN100: 4,
	PATTERN101: 5,
	PATTERN110: 6,
	PATTERN111: 7
}, z = function() {
	let e = [
		[],
		[6, 18],
		[6, 22],
		[6, 26],
		[6, 30],
		[6, 34],
		[
			6,
			22,
			38
		],
		[
			6,
			24,
			42
		],
		[
			6,
			26,
			46
		],
		[
			6,
			28,
			50
		],
		[
			6,
			30,
			54
		],
		[
			6,
			32,
			58
		],
		[
			6,
			34,
			62
		],
		[
			6,
			26,
			46,
			66
		],
		[
			6,
			26,
			48,
			70
		],
		[
			6,
			26,
			50,
			74
		],
		[
			6,
			30,
			54,
			78
		],
		[
			6,
			30,
			56,
			82
		],
		[
			6,
			30,
			58,
			86
		],
		[
			6,
			34,
			62,
			90
		],
		[
			6,
			28,
			50,
			72,
			94
		],
		[
			6,
			26,
			50,
			74,
			98
		],
		[
			6,
			30,
			54,
			78,
			102
		],
		[
			6,
			28,
			54,
			80,
			106
		],
		[
			6,
			32,
			58,
			84,
			110
		],
		[
			6,
			30,
			58,
			86,
			114
		],
		[
			6,
			34,
			62,
			90,
			118
		],
		[
			6,
			26,
			50,
			74,
			98,
			122
		],
		[
			6,
			30,
			54,
			78,
			102,
			126
		],
		[
			6,
			26,
			52,
			78,
			104,
			130
		],
		[
			6,
			30,
			56,
			82,
			108,
			134
		],
		[
			6,
			34,
			60,
			86,
			112,
			138
		],
		[
			6,
			30,
			58,
			86,
			114,
			142
		],
		[
			6,
			34,
			62,
			90,
			118,
			146
		],
		[
			6,
			30,
			54,
			78,
			102,
			126,
			150
		],
		[
			6,
			24,
			50,
			76,
			102,
			128,
			154
		],
		[
			6,
			28,
			54,
			80,
			106,
			132,
			158
		],
		[
			6,
			32,
			58,
			84,
			110,
			136,
			162
		],
		[
			6,
			26,
			54,
			82,
			110,
			138,
			166
		],
		[
			6,
			30,
			58,
			86,
			114,
			142,
			170
		]
	], t = 1335, n = 7973, r = {}, i = function(e) {
		let t = 0;
		for (; e != 0;) t += 1, e >>>= 1;
		return t;
	};
	return r.getBCHTypeInfo = function(e) {
		let n = e << 10;
		for (; i(n) - i(t) >= 0;) n ^= t << i(n) - i(t);
		return (e << 10 | n) ^ 21522;
	}, r.getBCHTypeNumber = function(e) {
		let t = e << 12;
		for (; i(t) - i(n) >= 0;) t ^= n << i(t) - i(n);
		return e << 12 | t;
	}, r.getPatternPosition = function(t) {
		return e[t - 1];
	}, r.getMaskFunction = function(e) {
		switch (e) {
			case R.PATTERN000: return function(e, t) {
				return (e + t) % 2 == 0;
			};
			case R.PATTERN001: return function(e, t) {
				return e % 2 == 0;
			};
			case R.PATTERN010: return function(e, t) {
				return t % 3 == 0;
			};
			case R.PATTERN011: return function(e, t) {
				return (e + t) % 3 == 0;
			};
			case R.PATTERN100: return function(e, t) {
				return (Math.floor(e / 2) + Math.floor(t / 3)) % 2 == 0;
			};
			case R.PATTERN101: return function(e, t) {
				return e * t % 2 + e * t % 3 == 0;
			};
			case R.PATTERN110: return function(e, t) {
				return (e * t % 2 + e * t % 3) % 2 == 0;
			};
			case R.PATTERN111: return function(e, t) {
				return (e * t % 3 + (e + t) % 2) % 2 == 0;
			};
			default: throw "bad maskPattern:" + e;
		}
	}, r.getErrorCorrectPolynomial = function(e) {
		let t = _t([1], 0);
		for (let n = 0; n < e; n += 1) t = t.multiply(_t([1, B.gexp(n)], 0));
		return t;
	}, r.getLengthInBits = function(e, t) {
		if (1 <= t && t < 10) switch (e) {
			case L.MODE_NUMBER: return 10;
			case L.MODE_ALPHA_NUM: return 9;
			case L.MODE_8BIT_BYTE:
			case L.MODE_KANJI: return 8;
			default: throw "mode:" + e;
		}
		else if (t < 27) switch (e) {
			case L.MODE_NUMBER: return 12;
			case L.MODE_ALPHA_NUM: return 11;
			case L.MODE_8BIT_BYTE: return 16;
			case L.MODE_KANJI: return 10;
			default: throw "mode:" + e;
		}
		else if (t < 41) switch (e) {
			case L.MODE_NUMBER: return 14;
			case L.MODE_ALPHA_NUM: return 13;
			case L.MODE_8BIT_BYTE: return 16;
			case L.MODE_KANJI: return 12;
			default: throw "mode:" + e;
		}
		else throw "type:" + t;
	}, r.getLostPoint = function(e) {
		let t = e.getModuleCount(), n = 0;
		for (let r = 0; r < t; r += 1) for (let i = 0; i < t; i += 1) {
			let a = 0, o = e.isDark(r, i);
			for (let n = -1; n <= 1; n += 1) if (!(r + n < 0 || t <= r + n)) for (let s = -1; s <= 1; s += 1) i + s < 0 || t <= i + s || (n != 0 || s != 0) && o == e.isDark(r + n, i + s) && (a += 1);
			a > 5 && (n += 3 + a - 5);
		}
		for (let r = 0; r < t - 1; r += 1) for (let i = 0; i < t - 1; i += 1) {
			let t = 0;
			e.isDark(r, i) && (t += 1), e.isDark(r + 1, i) && (t += 1), e.isDark(r, i + 1) && (t += 1), e.isDark(r + 1, i + 1) && (t += 1), (t == 0 || t == 4) && (n += 3);
		}
		for (let r = 0; r < t; r += 1) for (let i = 0; i < t - 6; i += 1) e.isDark(r, i) && !e.isDark(r, i + 1) && e.isDark(r, i + 2) && e.isDark(r, i + 3) && e.isDark(r, i + 4) && !e.isDark(r, i + 5) && e.isDark(r, i + 6) && (n += 40);
		for (let r = 0; r < t; r += 1) for (let i = 0; i < t - 6; i += 1) e.isDark(i, r) && !e.isDark(i + 1, r) && e.isDark(i + 2, r) && e.isDark(i + 3, r) && e.isDark(i + 4, r) && !e.isDark(i + 5, r) && e.isDark(i + 6, r) && (n += 40);
		let r = 0;
		for (let n = 0; n < t; n += 1) for (let i = 0; i < t; i += 1) e.isDark(i, n) && (r += 1);
		let i = Math.abs(100 * r / t / t - 50) / 5;
		return n += i * 10;
	}, r;
}(), B = function() {
	let e = Array(256), t = Array(256);
	for (let t = 0; t < 8; t += 1) e[t] = 1 << t;
	for (let t = 8; t < 256; t += 1) e[t] = e[t - 4] ^ e[t - 5] ^ e[t - 6] ^ e[t - 8];
	for (let n = 0; n < 255; n += 1) t[e[n]] = n;
	let n = {};
	return n.glog = function(e) {
		if (e < 1) throw "glog(" + e + ")";
		return t[e];
	}, n.gexp = function(t) {
		for (; t < 0;) t += 255;
		for (; t >= 256;) t -= 255;
		return e[t];
	}, n;
}(), _t = function(e, t) {
	if (e.length === void 0) throw e.length + "/" + t;
	let n = function() {
		let n = 0;
		for (; n < e.length && e[n] == 0;) n += 1;
		let r = Array(e.length - n + t);
		for (let t = 0; t < e.length - n; t += 1) r[t] = e[t + n];
		return r;
	}(), r = {};
	return r.getAt = function(e) {
		return n[e];
	}, r.getLength = function() {
		return n.length;
	}, r.multiply = function(e) {
		let t = Array(r.getLength() + e.getLength() - 1);
		for (let n = 0; n < r.getLength(); n += 1) for (let i = 0; i < e.getLength(); i += 1) t[n + i] ^= B.gexp(B.glog(r.getAt(n)) + B.glog(e.getAt(i)));
		return _t(t, 0);
	}, r.mod = function(e) {
		if (r.getLength() - e.getLength() < 0) return r;
		let t = B.glog(r.getAt(0)) - B.glog(e.getAt(0)), n = Array(r.getLength());
		for (let e = 0; e < r.getLength(); e += 1) n[e] = r.getAt(e);
		for (let r = 0; r < e.getLength(); r += 1) n[r] ^= B.gexp(B.glog(e.getAt(r)) + t);
		return _t(n, 0).mod(e);
	}, r;
}, vt = function() {
	let e = [
		[
			1,
			26,
			19
		],
		[
			1,
			26,
			16
		],
		[
			1,
			26,
			13
		],
		[
			1,
			26,
			9
		],
		[
			1,
			44,
			34
		],
		[
			1,
			44,
			28
		],
		[
			1,
			44,
			22
		],
		[
			1,
			44,
			16
		],
		[
			1,
			70,
			55
		],
		[
			1,
			70,
			44
		],
		[
			2,
			35,
			17
		],
		[
			2,
			35,
			13
		],
		[
			1,
			100,
			80
		],
		[
			2,
			50,
			32
		],
		[
			2,
			50,
			24
		],
		[
			4,
			25,
			9
		],
		[
			1,
			134,
			108
		],
		[
			2,
			67,
			43
		],
		[
			2,
			33,
			15,
			2,
			34,
			16
		],
		[
			2,
			33,
			11,
			2,
			34,
			12
		],
		[
			2,
			86,
			68
		],
		[
			4,
			43,
			27
		],
		[
			4,
			43,
			19
		],
		[
			4,
			43,
			15
		],
		[
			2,
			98,
			78
		],
		[
			4,
			49,
			31
		],
		[
			2,
			32,
			14,
			4,
			33,
			15
		],
		[
			4,
			39,
			13,
			1,
			40,
			14
		],
		[
			2,
			121,
			97
		],
		[
			2,
			60,
			38,
			2,
			61,
			39
		],
		[
			4,
			40,
			18,
			2,
			41,
			19
		],
		[
			4,
			40,
			14,
			2,
			41,
			15
		],
		[
			2,
			146,
			116
		],
		[
			3,
			58,
			36,
			2,
			59,
			37
		],
		[
			4,
			36,
			16,
			4,
			37,
			17
		],
		[
			4,
			36,
			12,
			4,
			37,
			13
		],
		[
			2,
			86,
			68,
			2,
			87,
			69
		],
		[
			4,
			69,
			43,
			1,
			70,
			44
		],
		[
			6,
			43,
			19,
			2,
			44,
			20
		],
		[
			6,
			43,
			15,
			2,
			44,
			16
		],
		[
			4,
			101,
			81
		],
		[
			1,
			80,
			50,
			4,
			81,
			51
		],
		[
			4,
			50,
			22,
			4,
			51,
			23
		],
		[
			3,
			36,
			12,
			8,
			37,
			13
		],
		[
			2,
			116,
			92,
			2,
			117,
			93
		],
		[
			6,
			58,
			36,
			2,
			59,
			37
		],
		[
			4,
			46,
			20,
			6,
			47,
			21
		],
		[
			7,
			42,
			14,
			4,
			43,
			15
		],
		[
			4,
			133,
			107
		],
		[
			8,
			59,
			37,
			1,
			60,
			38
		],
		[
			8,
			44,
			20,
			4,
			45,
			21
		],
		[
			12,
			33,
			11,
			4,
			34,
			12
		],
		[
			3,
			145,
			115,
			1,
			146,
			116
		],
		[
			4,
			64,
			40,
			5,
			65,
			41
		],
		[
			11,
			36,
			16,
			5,
			37,
			17
		],
		[
			11,
			36,
			12,
			5,
			37,
			13
		],
		[
			5,
			109,
			87,
			1,
			110,
			88
		],
		[
			5,
			65,
			41,
			5,
			66,
			42
		],
		[
			5,
			54,
			24,
			7,
			55,
			25
		],
		[
			11,
			36,
			12,
			7,
			37,
			13
		],
		[
			5,
			122,
			98,
			1,
			123,
			99
		],
		[
			7,
			73,
			45,
			3,
			74,
			46
		],
		[
			15,
			43,
			19,
			2,
			44,
			20
		],
		[
			3,
			45,
			15,
			13,
			46,
			16
		],
		[
			1,
			135,
			107,
			5,
			136,
			108
		],
		[
			10,
			74,
			46,
			1,
			75,
			47
		],
		[
			1,
			50,
			22,
			15,
			51,
			23
		],
		[
			2,
			42,
			14,
			17,
			43,
			15
		],
		[
			5,
			150,
			120,
			1,
			151,
			121
		],
		[
			9,
			69,
			43,
			4,
			70,
			44
		],
		[
			17,
			50,
			22,
			1,
			51,
			23
		],
		[
			2,
			42,
			14,
			19,
			43,
			15
		],
		[
			3,
			141,
			113,
			4,
			142,
			114
		],
		[
			3,
			70,
			44,
			11,
			71,
			45
		],
		[
			17,
			47,
			21,
			4,
			48,
			22
		],
		[
			9,
			39,
			13,
			16,
			40,
			14
		],
		[
			3,
			135,
			107,
			5,
			136,
			108
		],
		[
			3,
			67,
			41,
			13,
			68,
			42
		],
		[
			15,
			54,
			24,
			5,
			55,
			25
		],
		[
			15,
			43,
			15,
			10,
			44,
			16
		],
		[
			4,
			144,
			116,
			4,
			145,
			117
		],
		[
			17,
			68,
			42
		],
		[
			17,
			50,
			22,
			6,
			51,
			23
		],
		[
			19,
			46,
			16,
			6,
			47,
			17
		],
		[
			2,
			139,
			111,
			7,
			140,
			112
		],
		[
			17,
			74,
			46
		],
		[
			7,
			54,
			24,
			16,
			55,
			25
		],
		[
			34,
			37,
			13
		],
		[
			4,
			151,
			121,
			5,
			152,
			122
		],
		[
			4,
			75,
			47,
			14,
			76,
			48
		],
		[
			11,
			54,
			24,
			14,
			55,
			25
		],
		[
			16,
			45,
			15,
			14,
			46,
			16
		],
		[
			6,
			147,
			117,
			4,
			148,
			118
		],
		[
			6,
			73,
			45,
			14,
			74,
			46
		],
		[
			11,
			54,
			24,
			16,
			55,
			25
		],
		[
			30,
			46,
			16,
			2,
			47,
			17
		],
		[
			8,
			132,
			106,
			4,
			133,
			107
		],
		[
			8,
			75,
			47,
			13,
			76,
			48
		],
		[
			7,
			54,
			24,
			22,
			55,
			25
		],
		[
			22,
			45,
			15,
			13,
			46,
			16
		],
		[
			10,
			142,
			114,
			2,
			143,
			115
		],
		[
			19,
			74,
			46,
			4,
			75,
			47
		],
		[
			28,
			50,
			22,
			6,
			51,
			23
		],
		[
			33,
			46,
			16,
			4,
			47,
			17
		],
		[
			8,
			152,
			122,
			4,
			153,
			123
		],
		[
			22,
			73,
			45,
			3,
			74,
			46
		],
		[
			8,
			53,
			23,
			26,
			54,
			24
		],
		[
			12,
			45,
			15,
			28,
			46,
			16
		],
		[
			3,
			147,
			117,
			10,
			148,
			118
		],
		[
			3,
			73,
			45,
			23,
			74,
			46
		],
		[
			4,
			54,
			24,
			31,
			55,
			25
		],
		[
			11,
			45,
			15,
			31,
			46,
			16
		],
		[
			7,
			146,
			116,
			7,
			147,
			117
		],
		[
			21,
			73,
			45,
			7,
			74,
			46
		],
		[
			1,
			53,
			23,
			37,
			54,
			24
		],
		[
			19,
			45,
			15,
			26,
			46,
			16
		],
		[
			5,
			145,
			115,
			10,
			146,
			116
		],
		[
			19,
			75,
			47,
			10,
			76,
			48
		],
		[
			15,
			54,
			24,
			25,
			55,
			25
		],
		[
			23,
			45,
			15,
			25,
			46,
			16
		],
		[
			13,
			145,
			115,
			3,
			146,
			116
		],
		[
			2,
			74,
			46,
			29,
			75,
			47
		],
		[
			42,
			54,
			24,
			1,
			55,
			25
		],
		[
			23,
			45,
			15,
			28,
			46,
			16
		],
		[
			17,
			145,
			115
		],
		[
			10,
			74,
			46,
			23,
			75,
			47
		],
		[
			10,
			54,
			24,
			35,
			55,
			25
		],
		[
			19,
			45,
			15,
			35,
			46,
			16
		],
		[
			17,
			145,
			115,
			1,
			146,
			116
		],
		[
			14,
			74,
			46,
			21,
			75,
			47
		],
		[
			29,
			54,
			24,
			19,
			55,
			25
		],
		[
			11,
			45,
			15,
			46,
			46,
			16
		],
		[
			13,
			145,
			115,
			6,
			146,
			116
		],
		[
			14,
			74,
			46,
			23,
			75,
			47
		],
		[
			44,
			54,
			24,
			7,
			55,
			25
		],
		[
			59,
			46,
			16,
			1,
			47,
			17
		],
		[
			12,
			151,
			121,
			7,
			152,
			122
		],
		[
			12,
			75,
			47,
			26,
			76,
			48
		],
		[
			39,
			54,
			24,
			14,
			55,
			25
		],
		[
			22,
			45,
			15,
			41,
			46,
			16
		],
		[
			6,
			151,
			121,
			14,
			152,
			122
		],
		[
			6,
			75,
			47,
			34,
			76,
			48
		],
		[
			46,
			54,
			24,
			10,
			55,
			25
		],
		[
			2,
			45,
			15,
			64,
			46,
			16
		],
		[
			17,
			152,
			122,
			4,
			153,
			123
		],
		[
			29,
			74,
			46,
			14,
			75,
			47
		],
		[
			49,
			54,
			24,
			10,
			55,
			25
		],
		[
			24,
			45,
			15,
			46,
			46,
			16
		],
		[
			4,
			152,
			122,
			18,
			153,
			123
		],
		[
			13,
			74,
			46,
			32,
			75,
			47
		],
		[
			48,
			54,
			24,
			14,
			55,
			25
		],
		[
			42,
			45,
			15,
			32,
			46,
			16
		],
		[
			20,
			147,
			117,
			4,
			148,
			118
		],
		[
			40,
			75,
			47,
			7,
			76,
			48
		],
		[
			43,
			54,
			24,
			22,
			55,
			25
		],
		[
			10,
			45,
			15,
			67,
			46,
			16
		],
		[
			19,
			148,
			118,
			6,
			149,
			119
		],
		[
			18,
			75,
			47,
			31,
			76,
			48
		],
		[
			34,
			54,
			24,
			34,
			55,
			25
		],
		[
			20,
			45,
			15,
			61,
			46,
			16
		]
	], t = function(e, t) {
		let n = {};
		return n.totalCount = e, n.dataCount = t, n;
	}, n = {}, r = function(t, n) {
		switch (n) {
			case gt.L: return e[(t - 1) * 4 + 0];
			case gt.M: return e[(t - 1) * 4 + 1];
			case gt.Q: return e[(t - 1) * 4 + 2];
			case gt.H: return e[(t - 1) * 4 + 3];
			default: return;
		}
	};
	return n.getRSBlocks = function(e, n) {
		let i = r(e, n);
		if (i === void 0) throw "bad rs block @ typeNumber:" + e + "/errorCorrectionLevel:" + n;
		let a = i.length / 3, o = [];
		for (let e = 0; e < a; e += 1) {
			let n = i[e * 3 + 0], r = i[e * 3 + 1], a = i[e * 3 + 2];
			for (let e = 0; e < n; e += 1) o.push(t(r, a));
		}
		return o;
	}, n;
}(), yt = function() {
	let e = [], t = 0, n = {};
	return n.getBuffer = function() {
		return e;
	}, n.getAt = function(t) {
		let n = Math.floor(t / 8);
		return (e[n] >>> 7 - t % 8 & 1) == 1;
	}, n.put = function(e, t) {
		for (let r = 0; r < t; r += 1) n.putBit((e >>> t - r - 1 & 1) == 1);
	}, n.getLengthInBits = function() {
		return t;
	}, n.putBit = function(n) {
		let r = Math.floor(t / 8);
		e.length <= r && e.push(0), n && (e[r] |= 128 >>> t % 8), t += 1;
	}, n;
}, bt = function(e) {
	let t = L.MODE_NUMBER, n = e, r = {};
	r.getMode = function() {
		return t;
	}, r.getLength = function(e) {
		return n.length;
	}, r.write = function(e) {
		let t = n, r = 0;
		for (; r + 2 < t.length;) e.put(i(t.substring(r, r + 3)), 10), r += 3;
		r < t.length && (t.length - r == 1 ? e.put(i(t.substring(r, r + 1)), 4) : t.length - r == 2 && e.put(i(t.substring(r, r + 2)), 7));
	};
	let i = function(e) {
		let t = 0;
		for (let n = 0; n < e.length; n += 1) t = t * 10 + a(e.charAt(n));
		return t;
	}, a = function(e) {
		if ("0" <= e && e <= "9") return e.charCodeAt(0) - 48;
		throw "illegal char :" + e;
	};
	return r;
}, xt = function(e) {
	let t = L.MODE_ALPHA_NUM, n = e, r = {};
	r.getMode = function() {
		return t;
	}, r.getLength = function(e) {
		return n.length;
	}, r.write = function(e) {
		let t = n, r = 0;
		for (; r + 1 < t.length;) e.put(i(t.charAt(r)) * 45 + i(t.charAt(r + 1)), 11), r += 2;
		r < t.length && e.put(i(t.charAt(r)), 6);
	};
	let i = function(e) {
		if ("0" <= e && e <= "9") return e.charCodeAt(0) - 48;
		if ("A" <= e && e <= "Z") return e.charCodeAt(0) - 65 + 10;
		switch (e) {
			case " ": return 36;
			case "$": return 37;
			case "%": return 38;
			case "*": return 39;
			case "+": return 40;
			case "-": return 41;
			case ".": return 42;
			case "/": return 43;
			case ":": return 44;
			default: throw "illegal char :" + e;
		}
	};
	return r;
}, St = function(e) {
	let t = L.MODE_8BIT_BYTE, n = I.stringToBytes(e), r = {};
	return r.getMode = function() {
		return t;
	}, r.getLength = function(e) {
		return n.length;
	}, r.write = function(e) {
		for (let t = 0; t < n.length; t += 1) e.put(n[t], 8);
	}, r;
}, Ct = function(e) {
	let t = L.MODE_KANJI, n = I.stringToBytes;
	(function(e, t) {
		let r = n(e);
		if (r.length != 2 || (r[0] << 8 | r[1]) != t) throw "sjis not supported.";
	})("友", 38726);
	let r = n(e), i = {};
	return i.getMode = function() {
		return t;
	}, i.getLength = function(e) {
		return ~~(r.length / 2);
	}, i.write = function(e) {
		let t = r, n = 0;
		for (; n + 1 < t.length;) {
			let r = (255 & t[n]) << 8 | 255 & t[n + 1];
			if (33088 <= r && r <= 40956) r -= 33088;
			else if (57408 <= r && r <= 60351) r -= 49472;
			else throw "illegal char at " + (n + 1) + "/" + r;
			r = (r >>> 8 & 255) * 192 + (r & 255), e.put(r, 13), n += 2;
		}
		if (n < t.length) throw "illegal char at " + (n + 1);
	}, i;
}, wt = function() {
	let e = [], t = {};
	return t.writeByte = function(t) {
		e.push(t & 255);
	}, t.writeShort = function(e) {
		t.writeByte(e), t.writeByte(e >>> 8);
	}, t.writeBytes = function(e, n, r) {
		n ||= 0, r ||= e.length;
		for (let i = 0; i < r; i += 1) t.writeByte(e[i + n]);
	}, t.writeString = function(e) {
		for (let n = 0; n < e.length; n += 1) t.writeByte(e.charCodeAt(n));
	}, t.toByteArray = function() {
		return e;
	}, t.toString = function() {
		let t = "";
		t += "[";
		for (let n = 0; n < e.length; n += 1) n > 0 && (t += ","), t += e[n];
		return t += "]";
	}, t;
}, Tt = function() {
	let e = 0, t = 0, n = 0, r = "", i = {}, a = function(e) {
		r += String.fromCharCode(o(e & 63));
	}, o = function(e) {
		if (e < 0) throw "n:" + e;
		if (e < 26) return 65 + e;
		if (e < 52) return 97 + (e - 26);
		if (e < 62) return 48 + (e - 52);
		if (e == 62) return 43;
		if (e == 63) return 47;
		throw "n:" + e;
	};
	return i.writeByte = function(r) {
		for (e = e << 8 | r & 255, t += 8, n += 1; t >= 6;) a(e >>> t - 6), t -= 6;
	}, i.flush = function() {
		if (t > 0 && (a(e << 6 - t), e = 0, t = 0), n % 3 != 0) {
			let e = 3 - n % 3;
			for (let t = 0; t < e; t += 1) r += "=";
		}
	}, i.toString = function() {
		return r;
	}, i;
}, Et = function(e) {
	let t = e, n = 0, r = 0, i = 0, a = {};
	a.read = function() {
		for (; i < 8;) {
			if (n >= t.length) {
				if (i == 0) return -1;
				throw "unexpected end of file./" + i;
			}
			let e = t.charAt(n);
			if (n += 1, e == "=") return i = 0, -1;
			e.match(/^\s$/) || (r = r << 6 | o(e.charCodeAt(0)), i += 6);
		}
		let e = r >>> i - 8 & 255;
		return i -= 8, e;
	};
	let o = function(e) {
		if (65 <= e && e <= 90) return e - 65;
		if (97 <= e && e <= 122) return e - 97 + 26;
		if (48 <= e && e <= 57) return e - 48 + 52;
		if (e == 43) return 62;
		if (e == 47) return 63;
		throw "c:" + e;
	};
	return a;
}, Dt = function(e, t) {
	let n = e, r = t, i = Array(e * t), a = {};
	a.setPixel = function(e, t, r) {
		i[t * n + e] = r;
	}, a.write = function(e) {
		e.writeString("GIF87a"), e.writeShort(n), e.writeShort(r), e.writeByte(128), e.writeByte(0), e.writeByte(0), e.writeByte(0), e.writeByte(0), e.writeByte(0), e.writeByte(255), e.writeByte(255), e.writeByte(255), e.writeString(","), e.writeShort(0), e.writeShort(0), e.writeShort(n), e.writeShort(r), e.writeByte(0);
		let t = s(2);
		e.writeByte(2);
		let i = 0;
		for (; t.length - i > 255;) e.writeByte(255), e.writeBytes(t, i, 255), i += 255;
		e.writeByte(t.length - i), e.writeBytes(t, i, t.length - i), e.writeByte(0), e.writeString(";");
	};
	let o = function(e) {
		let t = e, n = 0, r = 0, i = {};
		return i.write = function(e, i) {
			if (e >>> i) throw "length over";
			for (; n + i >= 8;) t.writeByte(255 & (e << n | r)), i -= 8 - n, e >>>= 8 - n, r = 0, n = 0;
			r = e << n | r, n += i;
		}, i.flush = function() {
			n > 0 && t.writeByte(r);
		}, i;
	}, s = function(e) {
		let t = 1 << e, n = (1 << e) + 1, r = e + 1, a = c();
		for (let e = 0; e < t; e += 1) a.add(String.fromCharCode(e));
		a.add(String.fromCharCode(t)), a.add(String.fromCharCode(n));
		let s = wt(), l = o(s);
		l.write(t, r);
		let u = 0, d = String.fromCharCode(i[u]);
		for (u += 1; u < i.length;) {
			let e = String.fromCharCode(i[u]);
			u += 1, a.contains(d + e) ? d += e : (l.write(a.indexOf(d), r), a.size() < 4095 && (a.size() == 1 << r && (r += 1), a.add(d + e)), d = e);
		}
		return l.write(a.indexOf(d), r), l.write(n, r), l.flush(), s.toByteArray();
	}, c = function() {
		let e = {}, t = 0, n = {};
		return n.add = function(r) {
			if (n.contains(r)) throw "dup key:" + r;
			e[r] = t, t += 1;
		}, n.size = function() {
			return t;
		}, n.indexOf = function(t) {
			return e[t];
		}, n.contains = function(t) {
			return e[t] !== void 0;
		}, n;
	};
	return a;
}, Ot = function(e, t, n) {
	let r = Dt(e, t);
	for (let i = 0; i < t; i += 1) for (let t = 0; t < e; t += 1) r.setPixel(t, i, n(t, i));
	let i = wt();
	r.write(i);
	let a = Tt(), o = i.toByteArray();
	for (let e = 0; e < o.length; e += 1) a.writeByte(o[e]);
	return a.flush(), "data:image/gif;base64," + a;
};
I.stringToBytes;
// src/qr.ts
function kt(e) {
	return e.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
var At = 8, jt = /* @__PURE__ */ new Map();
function Mt(e, t) {
	let n = t?.style ?? "dots", r = t?.ecLevel ?? "L", i = t?.rotation ?? 0;
	return e ? ot(jt, `${e}|${n}|${r}|${i}`, At, () => {
		let t = It(e, n, r);
		return i === 90 ? Nt(t) : t;
	}) : {
		count: 0,
		dots: [],
		finders: [],
		moduleSize: 0,
		style: n
	};
}
function Nt(e) {
	let t = e.moduleSize;
	return {
		...e,
		dots: e.dots.map((e) => ({
			cx: e.cy,
			cy: 1 - e.cx
		})),
		finders: e.finders.map((e) => ({
			cx: e.cy,
			cy: 1 - e.cx
		})),
		squares: e.squares?.map((e) => ({
			x: e.y,
			y: 1 - e.x - t
		}))
	};
}
var Pt = new TextEncoder();
function Ft(e) {
	return String.fromCharCode(...Pt.encode(e));
}
function It(e, t, n) {
	let r = I(0, n), i = Ft(e);
	r.addData(i);
	try {
		r.make();
	} catch (e) {
		throw Error(`QR value is too long to encode (${i.length} bytes at error correction ${n}). Shorten it or lower the error correction level.`, { cause: e });
	}
	let a = r.getModuleCount(), o = 1 / a, s = (e, t) => e < 7 && t < 7 || e < 7 && t >= a - 7 || e >= a - 7 && t < 7;
	if (t !== "dots") {
		let e = [];
		for (let t = 0; t < a; t++) for (let n = 0; n < a; n++) r.isDark(t, n) && e.push({
			x: n * o,
			y: t * o
		});
		return {
			count: a,
			dots: [],
			finders: [],
			squares: e,
			moduleSize: o,
			style: t
		};
	}
	let c = [];
	for (let e = 0; e < a; e++) for (let t = 0; t < a; t++) r.isDark(e, t) && !s(e, t) && c.push({
		cx: (t + .5) * o,
		cy: (e + .5) * o
	});
	let l = 3.5 * o;
	return {
		count: a,
		dots: c,
		finders: [
			{
				cx: l,
				cy: l
			},
			{
				cx: 1 - l,
				cy: l
			},
			{
				cx: l,
				cy: 1 - l
			}
		],
		moduleSize: o,
		style: t
	};
}
function Lt(e, t, n, r = !1) {
	let i = +!r;
	return `M ${e - n} ${t} a ${n} ${n} 0 1 ${i} ${2 * n} 0 a ${n} ${n} 0 1 ${i} ${-2 * n} 0 Z`;
}
function Rt(e, t, n, r, i) {
	let a = e - r, o = t - r, s = n + 2 * r;
	if (i <= 0) return `M ${a} ${o} h ${s} v ${s} h ${-s} Z`;
	let c = Math.min(i, s / 2);
	return `M ${a + c} ${o} h ${s - 2 * c} a ${c} ${c} 0 0 1 ${c} ${c} v ${s - 2 * c} a ${c} ${c} 0 0 1 ${-c} ${c} h ${-(s - 2 * c)} a ${c} ${c} 0 0 1 ${-c} ${-c} v ${-(s - 2 * c)} a ${c} ${c} 0 0 1 ${c} ${-c} Z`;
}
function zt(e, t, n = 0) {
	let r = [], i = e.moduleSize * t;
	if (e.squares) {
		let a = e.style === "rounded" ? .25 * i : 0;
		for (let o of e.squares) r.push(Rt(o.x * t, o.y * t, i, n, a));
		return r.join(" ");
	}
	for (let a of e.dots) r.push(Lt(a.cx * t, a.cy * t, i * .5 * .92 + n));
	for (let a of e.finders) r.push(Lt(a.cx * t, a.cy * t, 3.5 * i * .95 + n)), r.push(Lt(a.cx * t, a.cy * t, 2.3 * i - n, !0)), r.push(Lt(a.cx * t, a.cy * t, 1.4 * i + n));
	return r.join(" ");
}
var Bt = /* @__PURE__ */ new WeakMap();
function Vt(e, t, n = 0) {
	let r = Bt.get(e);
	return r || Bt.set(e, r = /* @__PURE__ */ new Map()), ot(r, `${t}|${n}`, 2, () => [zt(e, t, n)]);
}
// src/upc.ts
var Ht = [
	"0001101",
	"0011001",
	"0010011",
	"0111101",
	"0100011",
	"0110001",
	"0101111",
	"0111011",
	"0110111",
	"0001011"
];
function Ut(e) {
	let t = 0, n = 0;
	for (let r = 0; r < 11; r++) {
		let i = e.charCodeAt(r) - 48;
		r % 2 == 0 ? t += i : n += i;
	}
	return (10 - (t * 3 + n) % 10) % 10;
}
var Wt = (e) => e.replace(/[\s-]/g, "");
function Gt(e) {
	let t = Wt(e);
	if (!/^\d{12}$/.test(t)) return {
		ok: !1,
		error: M("{{value}} is not a valid UPC-A code (12 digits).", { value: `"${e}"` })
	};
	let n = Ut(t.slice(0, 11));
	return n === +t[11] ? { ok: !0 } : {
		ok: !1,
		error: M("UPC-A check digit does not match: check digit should be {{check}}.", { check: n })
	};
}
function Kt(e) {
	let t = "101";
	for (let n = 0; n < 6; n++) t += Ht[e.charCodeAt(n) - 48];
	t += "01010";
	for (let n = 6; n < 12; n++) t += [...Ht[e.charCodeAt(n) - 48]].map((e) => e === "0" ? "1" : "0").join("");
	return t += "101", {
		modules: t,
		guards: [
			[0, 10],
			[45, 50],
			[85, 95]
		]
	};
}
var qt = [
	"LLLLLL",
	"LLGLGG",
	"LLGGLG",
	"LLGGGL",
	"LGLLGG",
	"LGGLLG",
	"LGGGLL",
	"LGLGLG",
	"LGLGGL",
	"LGGLGL"
], Jt = (e) => [...e].map((e) => e === "0" ? "1" : "0").join(""), Yt = (e) => Jt([...e].reverse().join(""));
function Xt(e) {
	let t = 0;
	for (let n = 0; n < 12; n++) t += (e.charCodeAt(n) - 48) * (n % 2 == 0 ? 1 : 3);
	return (10 - t % 10) % 10;
}
function Zt(e) {
	return /^\d{13}$/.test(e) ? Xt(e.slice(0, 12)) === +e[12] ? { ok: !0 } : {
		ok: !1,
		error: M("EAN-13 check digit does not match.")
	} : {
		ok: !1,
		error: M("{{value}} is not a valid EAN-13 code (13 digits).", { value: `"${e}"` })
	};
}
function Qt(e) {
	let t = qt[e.charCodeAt(0) - 48], n = "101";
	for (let r = 1; r <= 6; r++) {
		let i = Ht[e.charCodeAt(r) - 48];
		n += t[r - 1] === "L" ? i : Yt(i);
	}
	n += "01010";
	for (let t = 7; t < 13; t++) n += Jt(Ht[e.charCodeAt(t) - 48]);
	return n += "101", {
		modules: n,
		guards: [
			[0, 10],
			[45, 50],
			[85, 95]
		]
	};
}
// src/code128.ts
var $t = /* @__PURE__ */ "212222.222122.222221.121223.121322.131222.122213.122312.132212.221213.221312.231212.112232.122132.122231.113222.123122.123221.223211.221132.221231.213212.223112.312131.311222.321122.321221.312212.322112.322211.212123.212321.232121.111323.131123.131321.112313.132113.132311.211313.231113.231311.112133.112331.132131.113123.113321.133121.313121.211331.231131.213113.213311.213131.311123.311321.331121.312113.312311.332111.314111.221411.431111.111224.111422.121124.121421.141122.141221.112214.112412.122114.122411.142112.142211.241211.221114.413111.241112.134111.111242.121142.121241.114212.124112.124211.411212.421112.421211.212141.214121.412121.111143.111341.131141.114113.114311.411113.411311.113141.114131.311141.411131.211412.211214.211232.233111".split("."), en = "2331112", tn = 104, nn = 105, rn = (e) => [...e].map((e, t) => (t % 2 == 0 ? "1" : "0").repeat(+e)).join("");
function an(e) {
	return e.length === 0 ? {
		ok: !1,
		error: M("Code 128 value is empty.")
	} : /^[\x20-\x7e]+$/.test(e) ? { ok: !0 } : {
		ok: !1,
		error: M("Code 128 supports printable ASCII only.")
	};
}
function on(e) {
	let t = /^(\d\d)+$/.test(e), n = [t ? nn : tn];
	if (t) for (let t = 0; t < e.length; t += 2) n.push(+e.slice(t, t + 2));
	else for (let t of e) n.push(t.charCodeAt(0) - 32);
	let r = n[0];
	for (let e = 1; e < n.length; e++) r += e * n[e];
	return n.push(r % 103), {
		modules: n.map((e) => rn($t[e])).join("") + rn(en),
		guards: []
	};
}
// src/barcode.ts
function sn(e, t) {
	switch (e) {
		case "upc-a": return Kt(t);
		case "ean-13": return Qt(t);
		case "code-128": return on(t);
	}
}
var cn = 10 / 15, ln = 4 / 15, un = 8, dn = 10;
function fn(e) {
	return e === "code-128" ? dn : un;
}
function pn(e, t) {
	switch (e) {
		case "upc-a": return Gt(t);
		case "ean-13": return Zt(t);
		case "code-128": return an(t);
	}
}
function mn(e, t, n, r, i) {
	let a = (e, t, n) => ({
		text: e,
		x: 0,
		center: t + n * i(e) / 2
	});
	return e === "code-128" ? [a(t, n / 2, 0)] : e === "ean-13" ? [
		a(t.slice(0, 1), -r, 1),
		a(t.slice(1, 7), 27.5, 0),
		a(t.slice(7, 13), 67.5, 0)
	] : [
		a(t.slice(0, 1), -r, 1),
		a(t.slice(1, 6), 27.5, 0),
		a(t.slice(6, 11), 67.5, 0),
		a(t.slice(11, 12), n + r, -1)
	];
}
// src/planLayers.ts
var hn = (e, t) => t === "art" ? e.role === "background" : e.role === "mask", gn = {
	base: "regular",
	bold: "semibold"
}, _n = (e) => e.faces ?? gn, V = ae, vn = k, yn = (e) => e.kind === "text" && !!e.placeholder && e.lines.every((e) => !ge(e.text).trim());
function bn(e) {
	let t = e.style, n = e.lines;
	return yn(e) && (n = [{
		...n[0] ?? {
			fill: t.fill,
			layer: t.layer
		},
		text: e.placeholder
	}]), e.suffix && (n = n.length ? [{
		...n[0],
		text: n[0].text + e.suffix
	}, ...n.slice(1)] : [{
		fill: t.fill,
		layer: t.layer,
		text: e.suffix
	}]), n.map((n) => ({
		...n,
		fill: t.fill,
		layer: n.layer === "white" ? "white" : t.layer,
		text: ge(Re(e) ? n.text.toUpperCase() : n.text),
		bold: !!n.bold || !!n.header,
		stroke: t.stroke,
		strokeLayer: t.strokeLayer,
		strokeWidth: t.strokeWidth,
		letterSpacing: t.letterSpacing
	}));
}
function xn(e, t, n) {
	return n === void 0 ? e.map((e) => ({
		...e,
		paragraphEnd: !0
	})) : e.flatMap((e) => {
		if (t(e) <= n) return [{
			...e,
			paragraphEnd: !0
		}];
		let r = [], i = "";
		for (let a of _e(e.text)) {
			let o = i ? `${i} ${a}` : a;
			i && t({
				...e,
				text: o
			}) > n ? (r.push({
				...e,
				text: i
			}), i = a) : i = o;
		}
		return i && r.push({
			...e,
			text: i,
			paragraphEnd: !0
		}), r;
	});
}
function Sn(e, t, n, r, i, a, o) {
	let s = he(t), c = t.letterSpacing ?? 0, l = se(s, (e) => n(e.text, o, r(e)), c), u = we(t), d = i;
	return s.map((t, n) => {
		let i = {
			kind: "text",
			id: e,
			text: t.text,
			x: d,
			y: a,
			w: l[n] - c,
			size: o,
			face: r(t),
			tracking: c,
			fill: t.fill,
			layer: t.layer,
			stroke: u,
			rotated: !1
		};
		return d += l[n], i;
	});
}
function Cn(e, t) {
	let n = (n, r, i) => t(n, r, i, e.fontFamily), r = e.id, i = _n(e), a = (e) => e.bold ? i.bold : i.base, o = e.style.letterSpacing ?? 0, s = (t) => t.header ? e.size * (e.headerScale ?? 1) : e.size, c = (e) => ce(he(e), (t) => n(t.text, s(e), a(t)), o), l = xn(bn(e), c, e.width), u = l.map(c), d = l.length, f = (e.leading ?? 1.2) * e.size, p = d ? s(l[0]) : e.size, m = d ? s(l[d - 1]) : e.size, h = e.width ?? (d ? Math.max(...u) : 0), g = d ? V * p + (d - 1) * f + vn * m : 0, _ = e.rotation === 90;
	return {
		size: _ ? {
			w: g,
			h
		} : {
			w: h,
			h: g
		},
		emit(t) {
			let o = [];
			return l.forEach((l, d) => {
				let m = s(l), g = u[d], v = e.align === "justify" && !l.paragraphEnd && l.text.includes(" ");
				if (_) {
					let a = t.x + V * p + d * f, s = t.y + t.h, c = {
						x: a,
						size: m,
						base: i.base,
						boldFace: i.bold
					};
					if (v) o.push(...Ee(r, l, l.text, n, {
						...c,
						yStart: s,
						maxLen: h
					}));
					else {
						let i = e.align === "center" ? s - (h - g) / 2 : e.align === "right" ? t.y + g : s;
						o.push(...Te(r, l, l.text, n, {
							...c,
							yStart: i
						}));
					}
					return;
				}
				let y = t.y + V * p + d * f;
				if (v) {
					let e = _e(l.text), i = e.map((e) => c({
						...l,
						text: e
					})), s = (t.w - i.reduce((e, t) => e + t, 0)) / (e.length - 1), u = t.x;
					e.forEach((e, t) => {
						o.push(...Sn(r, {
							...l,
							text: e
						}, n, a, u, y, m)), u += i[t] + s;
					});
					return;
				}
				let b = e.align === "center" ? t.x + (t.w - g) / 2 : e.align === "right" ? t.x + t.w - g : t.x;
				o.push(...Sn(r, l, n, a, b, y, m));
			}), e.fontFamily ? o.map((t) => ({
				...t,
				fontFamily: e.fontFamily
			})) : o;
		}
	};
}
function wn(e, t) {
	let n = e.id;
	if (!e.asset) return null;
	if (e.role === "background" || e.role === "mask") {
		let r = t.custom?.[e.asset];
		if (!r) return null;
		let i = e.role, a = y(r.aspect, 1);
		return {
			size: {
				w: a.w,
				h: a.h
			},
			emit: () => [{
				kind: "page",
				id: n,
				role: i,
				asset: e.asset,
				...y(r.aspect, 1)
			}]
		};
	}
	let r = t.custom?.[e.asset];
	if (!r) return null;
	let i = e.w, a = e.h ?? e.w / r.aspect, o = (t, n) => t.x + Ze(e.anchor) * (t.w - n), s = {
		w: i,
		h: a
	};
	if (r.art?.kind === "svg") {
		let t = st(r.art.svg, i, a);
		return {
			size: s,
			emit: (r) => [{
				kind: "paths",
				id: n,
				paths: t.paths,
				x: o(r, t.w),
				y: r.y,
				fill: e.style.fill,
				layer: e.style.layer,
				stroke: we(e.style)
			}]
		};
	}
	let c = Math.min(i / r.aspect, a), l = r.aspect * c, u = c, d = e.tintRaster ? { tint: e.style.fill } : {};
	return {
		size: s,
		emit: (t) => [{
			kind: "image",
			id: n,
			asset: e.asset,
			x: o(t, l),
			y: t.y,
			w: l,
			h: u,
			...d
		}]
	};
}
function Tn(e, t) {
	if (!pn(e.symbology, e.value).ok) return null;
	let n = e.symbology === "upc-a" ? {
		...e,
		value: Wt(e.value)
	} : e, r = n.id, { modules: i, guards: a } = sn(n.symbology, n.value), o = (e) => a.some(([t, n]) => e >= t && e < n), s = n.moduleW, c = fn(n.symbology), l = n.showDigits ?? !0, u = n.h * cn, d = n.h * ln, f = n.h + (l ? d + u : 0), p = l ? n.h + u / 2 + d : n.h, m = (i.length + 2 * c) * s, h = n.rotation === 90, g = (e) => t(e, u, "regular"), _ = n.style, v = _.stroke && _.stroke !== "none" ? (_.strokeWidth ?? 15) * A : 0, y = [];
	for (let e = 0; e < i.length;) {
		if (i[e] !== "1") {
			e++;
			continue;
		}
		let t = e;
		for (; t < i.length && i[t] === "1" && o(t) === o(e);) t++;
		y.push([e, t]), e = t;
	}
	let b = l ? mn(n.symbology, n.value, i.length, c, (e) => g(e) / s) : [], x = (e, t, n) => ({
		kind: "barcode",
		id: r,
		geo: e,
		S: v,
		rotated: h,
		fill: _.fill,
		stroke: _.stroke ?? "none",
		fillLayer: _.layer,
		strokeLayer: ye(_),
		textSize: u,
		digits: t,
		footprint: n
	}), S = (e) => {
		if (v === 0 || !n.solidBackground) return [e];
		let t = h ? 0 : c * s, i = h ? c * s : 0, a = [...e.footprint, ...e.geo.bars.map((e) => ({
			x: e.x - t,
			yTop: e.yTop - i,
			w: e.w + 2 * t,
			h: e.h + 2 * i
		}))], o = Math.min(...a.map((e) => e.x)), l = Math.min(...a.map((e) => e.yTop)), u = Math.max(...a.map((e) => e.x + e.w)), d = Math.max(...a.map((e) => e.yTop + e.h)), f = e.stroke, p = e.strokeLayer;
		return [{
			kind: "paths",
			id: r,
			x: o,
			y: l,
			paths: [`M0 0L${u - o} 0L${u - o} ${d - l}L0 ${d - l}Z`],
			fill: f,
			layer: p,
			stroke: {
				fill: f,
				layer: p,
				w: v
			}
		}, e];
	};
	return h ? {
		size: {
			w: f,
			h: m
		},
		emit(e) {
			let t = e.y + m - c * s, r = y.map(([r, i]) => ({
				x: e.x,
				yTop: t - i * s,
				w: o(r) ? p : n.h,
				h: (i - r) * s
			})), i = e.x + f, a = {
				mod: s,
				bottom: t,
				bars: r,
				digits: b.map((e) => ({
					...e,
					x: i
				}))
			}, l = a.digits.map((e) => {
				let n = g(e.text);
				return {
					text: e.text,
					x: e.x,
					y: t - e.center * s + n / 2,
					w: n
				};
			}), d = a.digits.map((e) => {
				let n = g(e.text);
				return {
					x: e.x - V * u,
					yTop: t - e.center * s - n / 2,
					w: (V + vn) * u,
					h: n
				};
			});
			return S(x(a, l, [...r, ...d]));
		}
	} : {
		size: {
			w: m,
			h: f
		},
		emit(e) {
			let t = e.x + c * s, r = y.map(([r, i]) => ({
				x: t + r * s,
				yTop: e.y,
				w: (i - r) * s,
				h: o(r) ? p : n.h
			})), i = {
				mod: s,
				bottom: e.y + n.h,
				bars: r,
				digits: b.map((e) => ({
					...e,
					x: t + e.center * s
				}))
			}, a = i.digits.map((t) => ({
				text: t.text,
				x: t.x,
				y: e.y + n.h + d + u,
				w: g(t.text)
			})), l = a.map((e) => ({
				x: Ce(e, !1),
				yTop: e.y - V * u,
				w: e.w,
				h: (V + vn) * u
			}));
			return S(x(i, a, [...r, ...l]));
		}
	};
}
function En(e) {
	let t = e.id, n = Mt(e.value, {
		style: e.qrStyle,
		ecLevel: e.ecLevel,
		rotation: e.rotation
	});
	if (n.count === 0) return null;
	let r = e.style;
	return {
		size: {
			w: e.size,
			h: e.size
		},
		emit(i) {
			let a = {
				x: i.x,
				y: i.y
			}, o = [];
			return r.stroke && r.stroke !== "none" && o.push({
				kind: "paths",
				id: t,
				...a,
				stroke: null,
				paths: Vt(n, e.size, (r.strokeWidth ?? 15) * A),
				fill: r.stroke,
				layer: ye(r)
			}), o.push({
				kind: "paths",
				id: t,
				...a,
				stroke: null,
				paths: Vt(n, e.size),
				fill: r.fill,
				layer: r.layer
			}), o;
		}
	};
}
function Dn(e, t, n) {
	switch (e.kind) {
		case "text": return Cn(e, t);
		case "image": return wn(e, n);
		case "barcode": return Tn(e, t);
		case "qr": return En(e);
	}
}
var On;
function kn(e, t, n) {
	if (On?.layers === e && On.m === t && On.assets === n) return On;
	let r = new Map(e.map((e) => [e.id, Dn(e, t, n)]));
	return On = {
		layers: e,
		m: t,
		assets: n,
		prepared: r,
		boxes: Qe(e, (e) => r.get(e.id)?.size ?? {
			w: 0,
			h: 0
		}, n.guides)
	};
}
function An(e, t, n, r = {}) {
	let { prepared: i, boxes: a } = kn(e, t, n), o = [];
	for (let t of e) {
		if (r.skip?.has(t.id) || r.output && yn(t)) continue;
		let e = i.get(t.id);
		e && o.push(...e.emit(a.get(t.id)));
	}
	return {
		items: o,
		boxes: a
	};
}
function jn(e, t, n, r = {}) {
	return An(e, t, n, r).items;
}
// src/canvas/draw.ts
var Mn = typeof document > "u" || "letterSpacing" in (document.createElement("canvas").getContext("2d") ?? {}), Nn = /* @__PURE__ */ new WeakMap(), Pn = (e) => {
	let t = Nn.get(e);
	return t || Nn.set(e, t = e.map((e) => new Path2D(e))), t;
}, Fn = /* @__PURE__ */ new WeakMap();
function In(e, t, n, r) {
	let i = `${t.x},${t.y},${t.w},${t.h},${n},${r}`, a = Fn.get(e);
	if (!a || a.key !== i) {
		let o = a?.canvas ?? document.createElement("canvas");
		o.width = n, o.height = r;
		let s = o.getContext("2d"), c = n / v.w;
		s.setTransform(c, 0, 0, c, 0, 0), s.drawImage(e, t.x, t.y, t.w, t.h), Fn.set(e, a = {
			key: i,
			canvas: o
		});
	}
	return a.canvas;
}
var Ln = (e) => e === "metallic" ? T : w, H = (e, t, n) => e === "art" ? ie(t) : Ln(n), Rn = {
	art: /* @__PURE__ */ new WeakMap(),
	mask: /* @__PURE__ */ new WeakMap()
};
function zn(e, t, n) {
	let r = Rn[n], i = r.get(e);
	if (i?.fill === t) return i.canvas;
	let a = i?.canvas ?? document.createElement("canvas");
	a.width = e.width, a.height = e.height;
	let o = a.getContext("2d");
	return o.drawImage(e, 0, 0), o.globalCompositeOperation = "source-in", o.fillStyle = ie(t), o.fillRect(0, 0, a.width, a.height), r.set(e, {
		fill: t,
		canvas: a
	}), a;
}
function Bn(e, t, n, r, i) {
	let a = e, o = a.canvas.width / v.w;
	a.setTransform(o, 0, 0, o, 0, 0), a.lineJoin = "round", a.lineCap = "round", a.textAlign = "left", a.textBaseline = "alphabetic", a.fontKerning = "none", a.fillStyle = T, a.fillRect(0, 0, v.w, v.h);
	let s = (e) => n.images?.[e] ?? null, c = t.some((e) => e.kind === "page" && e.role === "mask" && s(e.asset));
	r === "mask" && !c && (a.fillStyle = w, a.fillRect(0, 0, v.w, v.h)), a.translate(h, h);
	let l = (e) => Se(e, 1 / o);
	for (let e of t) if (e.kind === "text") Vn(a, e, r, i, l);
	else if (e.kind === "paths") {
		a.save(), a.translate(e.x, e.y);
		let t = Pn(e.paths);
		if (e.stroke) {
			a.strokeStyle = H(r, e.stroke.fill, e.stroke.layer), a.lineWidth = 2 * e.stroke.w;
			for (let e of t) a.stroke(e);
		}
		a.fillStyle = H(r, e.fill, e.layer);
		for (let e of t) a.fill(e);
		a.restore();
	} else if (e.kind === "page") {
		let t = hn(e, r) ? s(e.asset) : null;
		if (!t) continue;
		a.save(), typeof document > "u" ? (a.translate(-h, -h), a.drawImage(t, e.x, e.y, e.w, e.h)) : (a.setTransform(1, 0, 0, 1, 0, 0), a.drawImage(In(t, e, a.canvas.width, a.canvas.height), 0, 0)), a.restore();
	} else if (e.kind === "image") {
		let t = e.asset ? s(e.asset) : null;
		if (!t) continue;
		let n = r === "art" ? e.tint : w;
		a.drawImage(n ? zn(t, n, r) : t, e.x, e.y, e.w, e.h);
	} else Hn(a, e, r, i, l);
}
function Vn(e, t, n, r, i) {
	e.font = `${Oe[t.face]} ${t.size}px ${t.fontFamily ? ke(t.fontFamily) : r}`, e.letterSpacing = `${t.tracking}px`;
	let a = 0, o = !Mn && t.tracking ? [...t.text].map((n) => {
		let r = {
			ch: n,
			x: a
		};
		return a += e.measureText(n).width + t.tracking, r;
	}) : null, s = (n, r = 0, i = 0) => {
		if (!o) return e[n](t.text, r, i);
		for (let t of o) e[n](t.ch, r + t.x, i);
	};
	if (e.save(), e.translate(t.x, t.y), t.rotated && e.rotate(-Math.PI / 2), t.stroke) {
		e.fillStyle = e.strokeStyle = H(n, t.stroke.fill, t.stroke.layer);
		for (let { dx: e, dy: n } of i(t.stroke.w)) s("fillText", e, n);
		e.lineWidth = 2 * t.stroke.w, s("strokeText");
	}
	e.fillStyle = H(n, t.fill, t.layer), s("fillText"), e.restore(), e.letterSpacing = "0px";
}
function Hn(e, t, n, r, i) {
	let a = (n, r, i = []) => {
		if (e.save(), e.translate(Ce(n, t.rotated), n.y), t.rotated && e.rotate(-Math.PI / 2), r === "fill") e.fillText(n.text, 0, 0);
		else {
			for (let { dx: t, dy: r } of i) e.fillText(n.text, t, r);
			e.strokeText(n.text, 0, 0);
		}
		e.restore();
	};
	e.font = `${Oe.regular} ${t.textSize}px ${r}`, e.letterSpacing = "0px";
	let o = t.geo.bars, s = H(n, t.stroke, t.strokeLayer), c = H(n, t.fill, t.fillLayer);
	if (t.S > 0 && t.stroke !== "none") {
		e.fillStyle = e.strokeStyle = s, e.lineWidth = 2 * t.S;
		for (let t of o) e.strokeRect(t.x, t.yTop, t.w, t.h);
		let n = i(t.S);
		for (let e of t.digits) a(e, "stroke", n);
	}
	e.fillStyle = c;
	for (let t of o) e.fillRect(t.x, t.yTop, t.w, t.h);
	for (let e of t.digits) a(e, "fill");
}
// src/model/convert.ts
function Un(e) {
	let t = e.physical.bleedIn * 72, n = e.physical.labelWidthIn * 72, r = e.physical.labelHeightIn * 72, i = e.guides;
	return {
		left: t + (i.left ?? 0),
		right: n - t - (i.right ?? 0),
		center: n / 2,
		top: t + (i.top ?? 0),
		bottom: r - t - (i.bottom ?? 0)
	};
}
// node_modules/fflate/esm/browser.js
var U = Uint8Array, W = Uint16Array, Wn = Int32Array, Gn = new U([
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	0,
	1,
	1,
	1,
	1,
	2,
	2,
	2,
	2,
	3,
	3,
	3,
	3,
	4,
	4,
	4,
	4,
	5,
	5,
	5,
	5,
	0,
	0,
	0,
	0
]), Kn = new U([
	0,
	0,
	0,
	0,
	1,
	1,
	2,
	2,
	3,
	3,
	4,
	4,
	5,
	5,
	6,
	6,
	7,
	7,
	8,
	8,
	9,
	9,
	10,
	10,
	11,
	11,
	12,
	12,
	13,
	13,
	0,
	0
]), qn = new U([
	16,
	17,
	18,
	0,
	8,
	7,
	9,
	6,
	10,
	5,
	11,
	4,
	12,
	3,
	13,
	2,
	14,
	1,
	15
]), Jn = function(e, t) {
	for (var n = new W(31), r = 0; r < 31; ++r) n[r] = t += 1 << e[r - 1];
	for (var i = new Wn(n[30]), r = 1; r < 30; ++r) for (var a = n[r]; a < n[r + 1]; ++a) i[a] = a - n[r] << 5 | r;
	return {
		b: n,
		r: i
	};
}, Yn = Jn(Gn, 2), Xn = Yn.b, Zn = Yn.r;
Xn[28] = 258, Zn[258] = 28;
var Qn = Jn(Kn, 0), $n = Qn.b;
Qn.r;
for (var er = new W(32768), G = 0; G < 32768; ++G) {
	var K = (G & 43690) >> 1 | (G & 21845) << 1;
	K = (K & 52428) >> 2 | (K & 13107) << 2, K = (K & 61680) >> 4 | (K & 3855) << 4, er[G] = ((K & 65280) >> 8 | (K & 255) << 8) >> 1;
}
for (var tr = (function(e, t, n) {
	for (var r = e.length, i = 0, a = new W(t); i < r; ++i) e[i] && ++a[e[i] - 1];
	var o = new W(t);
	for (i = 1; i < t; ++i) o[i] = o[i - 1] + a[i - 1] << 1;
	var s;
	if (n) {
		s = new W(1 << t);
		var c = 15 - t;
		for (i = 0; i < r; ++i) if (e[i]) for (var l = i << 4 | e[i], u = t - e[i], d = o[e[i] - 1]++ << u, f = d | (1 << u) - 1; d <= f; ++d) s[er[d] >> c] = l;
	} else for (s = new W(r), i = 0; i < r; ++i) e[i] && (s[i] = er[o[e[i] - 1]++] >> 15 - e[i]);
	return s;
}), nr = new U(288), G = 0; G < 144; ++G) nr[G] = 8;
for (var G = 144; G < 256; ++G) nr[G] = 9;
for (var G = 256; G < 280; ++G) nr[G] = 7;
for (var G = 280; G < 288; ++G) nr[G] = 8;
for (var rr = new U(32), G = 0; G < 32; ++G) rr[G] = 5;
var ir = /*#__PURE__*/ tr(nr, 9, 1), ar = /*#__PURE__*/ tr(rr, 5, 1), or = function(e) {
	for (var t = e[0], n = 1; n < e.length; ++n) e[n] > t && (t = e[n]);
	return t;
}, q = function(e, t, n) {
	var r = t / 8 | 0;
	return (e[r] | e[r + 1] << 8) >> (t & 7) & n;
}, sr = function(e, t) {
	var n = t / 8 | 0;
	return (e[n] | e[n + 1] << 8 | e[n + 2] << 16) >> (t & 7);
}, cr = function(e) {
	return (e + 7) / 8 | 0;
}, lr = function(e, t, n) {
	return (t == null || t < 0) && (t = 0), (n == null || n > e.length) && (n = e.length), new U(e.subarray(t, n));
}, ur = [
	"unexpected EOF",
	"invalid block type",
	"invalid length/literal",
	"invalid distance",
	"stream finished",
	"no stream handler",
	,
	"no callback",
	"invalid UTF-8 data",
	"invalid extra field",
	"date not in range 1980-2099",
	"filename too long",
	"stream finishing",
	"invalid zip data",
	"comment too long"
], J = function(e, t, n) {
	var r = Error(t || ur[e]);
	if (r.code = e, Error.captureStackTrace && Error.captureStackTrace(r, J), !n) throw r;
	return r;
}, dr = function(e, t, n, r) {
	var i = e.length, a = r ? r.length : 0, o = i * 8, s = !n, c = t.i, l = s || c != 2, u = t.f || 0, d = t.p || 0, f = t.b || 0, p = t.l, m = t.d, h = t.m, g = t.n;
	if (!i || u && !p) return s ? new U(0) : n.subarray(0, t.b || 0);
	s && (n = new U(i * 3));
	var _ = function(e) {
		var t = n.length;
		if (e > t) {
			var r = new U(Math.max(t * 2, e));
			r.set(n), n = r;
		}
	};
	do {
		if (!p) {
			u = q(e, d, 1);
			var v = q(e, d + 1, 3);
			if (d += 3, !v) {
				var y = cr(d) + 4, b = e[y - 4] | e[y - 3] << 8, x = y + b;
				if (x > i) {
					c && J(0);
					break;
				}
				l && _(f + b), n.set(e.subarray(y, Math.min(x, y + n.length - f)), f), t.b = f += b, t.p = d = x * 8, t.f = u;
				continue;
			}
			if (v == 1) p = ir, m = ar, h = 9, g = 5;
			else if (v == 2) {
				var S = q(e, d, 31) + 257, C = q(e, d + 10, 15) + 4, w = S + q(e, d + 5, 31) + 1;
				d += 14;
				for (var T = new U(w), ee = new U(19), E = 0; E < C; ++E) ee[qn[E]] = q(e, d + E * 3, 7);
				d += C * 3;
				for (var D = or(ee), te = (1 << D) - 1, ne = tr(ee, D, 1), E = 0; E < w;) {
					var re = ne[q(e, d, te)];
					d += re & 15;
					var y = re >> 4;
					if (y < 16) T[E++] = y;
					else {
						var O = 0, ie = 0;
						for (y == 16 ? (ie = 3 + q(e, d, 3), d += 2, O = T[E - 1]) : y == 17 ? (ie = 3 + q(e, d, 7), d += 3) : y == 18 && (ie = 11 + q(e, d, 127), d += 7); ie--;) T[E++] = O;
					}
				}
				var ae = T.subarray(0, S), k = T.subarray(S);
				h = or(ae), g = or(k), p = tr(ae, h, 1), m = tr(k, g, 1);
			} else J(1);
			if (d > o) {
				c && J(0);
				break;
			}
		}
		l && _(f + 131072);
		for (var oe = (1 << h) - 1, se = (1 << g) - 1, ce = d;; ce = d) {
			var O = p[sr(e, d) & oe], A = O >> 4;
			if (d += O & 15, d > o) {
				c && J(0);
				break;
			}
			if (O || J(2), A < 256) n[f++] = A;
			else if (A == 256) {
				ce = d, p = null;
				break;
			} else {
				var j = A - 254;
				if (A > 264) {
					var E = A - 257, le = Gn[E];
					j = q(e, d, (1 << le) - 1) + Xn[E], d += le;
				}
				var ue = m[sr(e, d) & se], de = ue >> 4;
				ue || J(3), d += ue & 15;
				var k = $n[de];
				if (de > 3) {
					var le = Kn[de];
					k += sr(e, d) & (1 << le) - 1, d += le;
				}
				if (d > o) {
					c && J(0);
					break;
				}
				l && _(f + 131072);
				var fe = f + j;
				if (f < k) {
					var pe = a - k, me = Math.min(k, fe);
					for (pe + f < 0 && J(3); f < me; ++f) n[f] = r[pe + f];
				}
				for (; f < fe; ++f) n[f] = n[f - k];
			}
		}
		t.l = p, t.p = ce, t.b = f, t.f = u, p && (u = 1, t.m = h, t.d = m, t.n = g);
	} while (!u && (l || f < n.length));
	return f != n.length && s ? lr(n, 0, f) : n.subarray(0, f);
}, fr = /*#__PURE__*/ new U(0), pr = function(e, t) {
	return e[t] | e[t + 1] << 8;
}, Y = function(e, t) {
	return (e[t] | e[t + 1] << 8 | e[t + 2] << 16 | e[t + 3] << 24) >>> 0;
}, mr = function(e, t) {
	return Y(e, t) + Y(e, t + 4) * 4294967296;
}, hr = /* @__PURE__ */ function() {
	function e(e, t) {
		typeof e == "function" && (t = e, e = {}), this.ondata = t;
		var n = e && e.dictionary && e.dictionary.subarray(-32768);
		this.s = {
			i: 0,
			b: n ? n.length : 0
		}, this.o = new U(32768), this.p = new U(0), n && this.o.set(n);
	}
	return e.prototype.e = function(e) {
		if (this.ondata || J(5), this.d && J(4), !this.p.length) this.p = e;
		else if (e.length) {
			var t = new U(this.p.length + e.length);
			t.set(this.p), t.set(e, this.p.length), this.p = t;
		}
	}, e.prototype.c = function(e) {
		this.s.i = +(this.d = e || !1);
		var t = this.s.b, n = dr(this.p, this.s, this.o);
		if (this.ondata(lr(n, t, this.s.b), this.d), this.o = new U(n.buffer, n.byteOffset), this.s.b > 262144) {
			var r = this.o.subarray(this.s.b - 32768, this.s.b);
			this.o.length > 0xfffff && (this.o = new U(524288)), this.o.set(r), this.s.b = 32768;
		}
		this.p = lr(this.p, this.s.p / 8 | 0), this.s.p &= 7;
	}, e.prototype.push = function(e, t) {
		this.e(e), this.c(t);
	}, e;
}(), gr = typeof TextDecoder < "u" && /*#__PURE__*/ new TextDecoder();
try {
	gr.decode(fr, { stream: !0 });
} catch {}
var _r = function(e) {
	for (var t = "", n = 0;;) {
		var r = e[n++], i = (r > 127) + (r > 223) + (r > 239);
		if (n + i > e.length) return {
			s: t,
			r: lr(e, n - 1)
		};
		i ? i == 3 ? (r = ((r & 15) << 18 | (e[n++] & 63) << 12 | (e[n++] & 63) << 6 | e[n++] & 63) - 65536, t += String.fromCharCode(55296 | r >> 10, 56320 | r & 1023)) : i & 1 ? t += String.fromCharCode((r & 31) << 6 | e[n++] & 63) : t += String.fromCharCode((r & 15) << 12 | (e[n++] & 63) << 6 | e[n++] & 63) : t += String.fromCharCode(r);
	}
};
function X(e, t) {
	if (t) {
		for (var n = "", r = 0; r < e.length; r += 16384) n += String.fromCharCode.apply(null, e.subarray(r, r + 16384));
		return n;
	}
	if (gr) return gr.decode(e);
	var i = _r(e), a = i.s, n = i.r;
	return n.length && J(8), a;
}
var vr = function(e, t, n) {
	return t ? X(e) : n ? n(e) : X(e, !0);
}, yr = function(e) {
	return new Date((e >> 25) + 1980, (e >> 21 & 15) - 1, e >> 16 & 31, e >> 11 & 31, e >> 5 & 63, (e & 31) << 1);
}, br = function(e, t, n, r, i, a) {
	var o = r == 0xffffffff, s = i == 0xffffffff, c = a == 0xffffffff, l = t + n;
	if (o + s + c) {
		for (; t + 4 < l; t += 4 + pr(e, t + 2)) if (pr(e, t) == 1) return [
			o ? mr(e, t + 4 + 8 * s) : r,
			s ? mr(e, t + 4) : i,
			c ? mr(e, t + 4 + 8 * (s + o)) : a,
			1
		];
	}
	return [
		r,
		i,
		a,
		0
	];
}, xr = /* @__PURE__ */ function() {
	function e() {}
	return e.prototype.push = function(e, t) {
		this.ondata(null, e, t);
	}, e.compression = 0, e;
}(), Sr = /* @__PURE__ */ function() {
	function e() {
		var e = this;
		this.i = new hr(function(t, n) {
			e.ondata(null, t, n);
		});
	}
	return e.prototype.push = function(e, t) {
		try {
			this.i.push(e, t);
		} catch (e) {
			this.ondata(e, null, null);
		}
	}, e.compression = 8, e;
}(), Cr = /* @__PURE__ */ function() {
	function e(e) {
		this.onfile = e, this.k = [[]], this.o = { 0: xr }, this.c = 0, this.p = fr;
	}
	return e.prototype.push = function(e, t) {
		var n = this;
		for (this.onfile || J(5), this.p || J(4);;) if (this.c > 0) {
			var r = Math.min(this.c, e.length), i = e.subarray(0, r);
			if (this.c -= r, this.d ? this.d.push(i, !this.c) : this.k[0].push(i), e = e.subarray(r), !e.length) break;
		} else {
			var a = 0, o = 0, s = void 0, c = void 0;
			this.p.length ? e.length ? (c = new U(this.p.length + e.length), c.set(this.p), c.set(e, this.p.length)) : c = this.p : c = e;
			for (var l = c.length, u = this.c, d = u && this.d, f = function() {
				var e = Y(c, o);
				if (e == 67324752) {
					a = 1, s = o, p.d = null, p.c = 0;
					var t = pr(c, o + 6), r = pr(c, o + 8), i = t & 2048, d = t & 8, f = pr(c, o + 26), m = pr(c, o + 28);
					if (l > o + 30 + f + m) {
						var h = [];
						p.k[1] = p.k[0], p.k[0] = h, a = 2;
						var g = yr(Y(c, o + 10)), _ = Y(c, o + 18), v = Y(c, o + 22), y = vr(c.subarray(o + 30, o += 30 + f), i, p.filenameDecoder), b = br(c, o, m, _, v, 0), x = b[0], S = b[1], C = b[3];
						d && (x = -1 - C), o += m, p.c = x;
						var w, T = {
							name: y,
							compression: r,
							mtime: g,
							start: function() {
								if (T.ondata || J(5), !x) T.ondata(null, fr, !0);
								else {
									var e = n.o[r];
									e || T.ondata(J(14, "unknown compression type " + r, 1), null, null), w = x < 0 ? new e(y) : new e(y, x, S), w.ondata = function(e, t, n) {
										T.ondata(e, t, n);
									};
									for (var t = 0, i = h; t < i.length; t++) {
										var a = i[t];
										w.push(a, !1);
									}
									n.k[0] == h && n.c ? n.d = w : w.push(fr, !0);
								}
							},
							terminate: function() {
								w && w.terminate && w.terminate();
							}
						};
						x >= 0 && (T.size = x, T.originalSize = S), p.onfile(T);
					}
					return "break";
				}
				if (u) {
					if (e == 0x8074b50) return s = o += 12 + (u == -2 && 8), a = 3, p.c = 0, "break";
					if (e == 33639248) return s = o, a = 3, p.c = 0, "break";
				}
			}, p = this; o < l - 4 && f() !== "break"; ++o);
			if (this.p = fr, u < 0) {
				var m = a ? c.subarray(0, s - 12 - (u == -2 && 8) - (Y(c, s - 16) == 0x8074b50 && 4)) : c.subarray(0, o);
				d ? d.push(m, !!a) : this.k[+(a == 2)].push(m);
			}
			if (e = c.subarray(o), a < 2) {
				this.p = e;
				break;
			}
		}
		t && (this.c && J(13), this.p = null);
	}, e.prototype.register = function(e) {
		this.o[e.compression] = e;
	}, e;
}(), Z = { ok: !0 }, Q = (e) => ({
	ok: !1,
	error: e
});
function wr(e, t) {
	switch (e.kind) {
		case "text": return typeof t == "string" ? Z : Q(M("Expected text."));
		case "number": {
			if (typeof t == "boolean") return Q(M("Expected a number."));
			let n = String(t).trim();
			if (!n) return Z;
			let r = Number(n);
			return (typeof t == "string" ? !/^-?\d+(\.\d+)?$/.test(n) : !Number.isFinite(r)) ? Q(M("Expected a number.")) : e.min !== void 0 && r < e.min ? Q(M("Must be at least {{min}}.", { min: e.min })) : e.max !== void 0 && r > e.max ? Q(M("Must be at most {{max}}.", { max: e.max })) : Z;
		}
		case "image": return typeof t == "string" ? Z : Q(M("Expected an image."));
		case "code": {
			if (typeof t != "string") return Q(M("Expected a code value."));
			let n = (e.symbology === "ean-13" ? Zt : e.symbology === "code-128" ? an : Gt)(t);
			return n.ok ? Z : Q(n.error);
		}
		case "select": return e.options?.includes(String(t)) ? Z : Q(M("Must be one of: {{options}}.", { options: e.options?.join(", ") ?? "" }));
		case "toggle": return typeof t == "boolean" ? Z : Q(M("Expected on/off."));
		default: return Q(M("Unknown field kind {{kind}}.", { kind: e.kind }));
	}
}
function Tr(e, t) {
	return e.input ? wr({
		id: e.id,
		label: e.name,
		kind: e.input,
		path: "",
		min: e.min,
		max: e.max,
		symbology: e.symbology
	}, t) : Z;
}
// src/model/format.ts
var Er = {
	slug: kt,
	upper: (e) => e.toUpperCase(),
	lower: (e) => e.toLowerCase(),
	trim: (e) => e.trim()
}, Dr = /\{([a-zA-Z][\w-]*)(?:\|([a-z]+))?\}/g;
function Or(e) {
	return [...e.matchAll(Dr)].map((e) => e[1]);
}
function kr(e, t) {
	let n = [];
	return {
		text: e.replace(Dr, (e, r, i) => {
			let a = t[r];
			return a === void 0 ? (n.push(r), e) : i && Er[i] ? Er[i](a) : a;
		}),
		missing: n
	};
}
// src/model/resolveLayers.ts
var Ar = (e, t) => e.kind === "text" && typeof t == "string" ? [{
	text: t,
	fill: e.style.fill,
	layer: e.style.layer
}] : t;
function jr(e, t) {
	if (e.kind === "text") {
		let n = Ar(e, t);
		return Array.isArray(n) ? {
			...e,
			lines: n.map((e) => typeof e?.text == "string" ? {
				...e,
				text: ge(e.text)
			} : e)
		} : void 0;
	}
	if (typeof t == "string") return e.kind === "image" ? {
		...e,
		asset: t
	} : {
		...e,
		value: t
	};
}
function Mr(e, t) {
	let n = jr(e, t);
	if (!n) return { error: e.kind === "text" ? "Expected text." : e.kind === "image" ? "Expected an image." : "Expected a code value." };
	if (n.kind === "text" && n.enabled !== !1) {
		let e = Tr(n, Nr(n.lines));
		if (!e.ok) return { error: e.error };
	}
	if (n.kind === "barcode" && n.enabled !== !1 && n.value.trim() && !Or(n.value).length) {
		let e = pn(n.symbology, n.value);
		if (!e.ok) return { error: e.error };
	}
	return { layer: n };
}
var Nr = (e) => e.map((e) => he(e).map((e) => e.text).join("")).join(" ");
function Pr(e) {
	let t = Nr(e.lines).trim() || e.placeholder || "";
	return Re(e) ? t.toUpperCase() : t;
}
function Fr(e, t) {
	let n = Ne(e, t);
	return Ir(n, t), n;
}
function Ir(e, t) {
	for (let [n, r] of Object.entries(t)) r === null ? delete e[n] : r && typeof r == "object" && !Array.isArray(r) && e[n] && typeof e[n] == "object" && !Array.isArray(e[n]) && Ir(e[n], r);
}
function Lr(e, t, n, r, i = {}) {
	let a = [], o = {}, s = e.layers.map((e) => structuredClone(e)), c = (e, t, n) => {
		let r = s.findIndex((t) => t.id === e);
		r >= 0 ? s[r] = Fr(s[r], t) : t.kind ? s.push(Fr({}, t)) : a.push(`${n} overrides unknown layer "${e}"; skipped.`);
	};
	for (let n of t) {
		let t = e.variants.find((e) => e.id === n);
		if (!t) a.push(`Unknown variant "${n}"; skipped.`);
		else for (let [e, r] of Object.entries(t.layers)) c(e, r, `Variant "${n}"`);
	}
	for (let [e, t] of Object.entries(r ?? {})) c(e, t, "Label");
	for (let [e, t] of Object.entries(n)) {
		let n = s.findIndex((t) => t.id === e);
		if (n < 0) continue;
		let r = Mr(s[n], t);
		"error" in r ? o[e] = r.error : s[n] = r.layer;
	}
	let l = {};
	for (let e of s) e.kind === "text" && (l[e.id] = Pr(e));
	s = s.map((e) => {
		if (e.kind !== "barcode" && e.kind !== "qr" || !Or(e.value).length) return e;
		let { text: t, missing: n } = kr(e.value, l);
		return n.length && a.push(`Layer "${e.id}" value refers to missing layers: ${n.join(", ")}.`), {
			...e,
			value: t,
			format: e.value
		};
	});
	for (let e of s) {
		if (e.kind !== "barcode" || e.enabled === !1 || !e.value.trim() || o[e.id]) continue;
		let t = pn(e.symbology, e.value);
		t.ok || (o[e.id] = t.error);
	}
	return {
		layers: i.keepDisabled ? s : s.filter((e) => e.enabled !== !1),
		warnings: a,
		errors: o
	};
}
function Rr(e, t) {
	let n = Object.entries(e.overrides ?? {}).filter(([, e]) => "scale" in e);
	if (!n.length) return e;
	let { layers: r } = Lr(t, e.enabledVariants, e.values, void 0, { keepDisabled: !0 }), i = structuredClone(e.overrides);
	for (let [e] of n) {
		let t = i[e], n = r.find((t) => t.id === e);
		(n ?? t).kind === "image" && Ye(t, n);
	}
	return {
		...e,
		overrides: i
	};
}
// src/model/labelfile.ts
function zr(e) {
	if (!e || typeof e != "object") return;
	let t = e;
	return {
		values: t.values && typeof t.values == "object" ? t.values : {},
		variants: Array.isArray(t.variants) ? t.variants : []
	};
}
function Br(e) {
	if (!e || typeof e != "object") throw Error(M("Not a label file."));
	let t = e;
	if (t.formatVersion !== 2) return { legacy: e };
	if (typeof t.masterId != "string" || !t.masterId) throw Error(M("Label file is missing its masterId."));
	return {
		formatVersion: 2,
		masterId: t.masterId,
		masterHint: typeof t.masterHint == "string" ? t.masterHint : void 0,
		enabledVariants: Array.isArray(t.enabledVariants) ? t.enabledVariants : [],
		values: t.values && typeof t.values == "object" ? t.values : {},
		overrides: t.overrides && typeof t.overrides == "object" ? t.overrides : void 0,
		dormant: zr(t.dormant)
	};
}
// src/labelfile.ts
var Vr = {
	texture: "texture",
	mask: "mask",
	collabLeft: "collab-left",
	collabCenter: "collab-center"
}, Hr = "fonts", Ur = "imported:", Wr = [
	"regular",
	"semibold",
	"bold"
], Gr = (e) => e === ".DS_Store" || e.startsWith("._") || /^(?:thumbs\.db|desktop\.ini)$/i.test(e), Kr = (e) => /^(?:(?:texture|mask|collab-left|collab-center)\/[^/]+|custom\/[^/]+\/[^/]+|fonts\/[^/]+\/(?:family\.txt|(?:regular|semibold|bold)\/[^/]+))$/.test(e) && e.split("/").every((e) => e !== "." && e !== ".." && !Gr(e)), qr = 0x8000000, Jr = 268435456, Yr = (e, t, n) => Error(M("Archive is malformed: {{directory}} holds two images ({{first}} and {{second}}), but each image slot holds exactly one. Remove one and re-zip.", {
	directory: `"${e}"`,
	first: `"${t}"`,
	second: `"${n}"`
})), Xr = (e) => Error(M("Archive is malformed: {{directory}} must hold family.txt and one font file in each of regular/, semibold/ and bold/.", { directory: `"${e}"` })), Zr = (e) => Error(M("Archive is too large: {{name}} exceeds the 128 MiB file or 256 MiB total limit.", { name: `"${e}"` }));
function Qr(e) {
	let t = {}, n = 0, r = new Cr((e) => {
		if (!/^(?:master|label|config)\.json$/.test(e.name) && !Kr(e.name)) return;
		let r = [], i = 0;
		if (e.ondata = (a, o, s) => {
			if (a) throw a;
			if (i += o.length, n += o.length, i > qr || n > Jr || e.originalSize !== void 0 && i > e.originalSize) throw Zr(e.name);
			r.push(o), s && (t[e.name] = r.length === 1 ? r[0] : $r(r, i));
		}, (e.originalSize ?? 0) > qr) throw Zr(e.name);
		e.start();
	});
	r.register(Sr);
	for (let t = 0; t < e.length; t += 65536) r.push(e.subarray(t, t + 65536), t + 65536 >= e.length);
	return t;
}
function $r(e, t) {
	let n = new Uint8Array(t), r = 0;
	for (let t of e) n.set(t, r), r += t.length;
	return n;
}
function ei(e) {
	let t = {}, n = {}, r = /* @__PURE__ */ new Map(), i = new Map(Object.entries(Vr).map(([e, t]) => [t, e])), a = /* @__PURE__ */ new Map();
	for (let o of Object.keys(e).filter(Kr)) {
		let s = o.lastIndexOf("/"), c = o.slice(0, s), l = o.slice(s + 1), u = a.get(c);
		if (u !== void 0) throw Yr(`${c}/`, u, l);
		a.set(c, l);
		let d = {
			name: l,
			bytes: e[o]
		};
		if (c.startsWith(`${Hr}/`)) {
			let [, e, t] = c.split("/"), n = r.get(e) ?? { faces: {} };
			r.set(e, n), t ? n.faces[t] = d : n.family = X(d.bytes);
			continue;
		}
		let f = i.get(c);
		f ? t[f] = d : n[c.slice(7)] = d;
	}
	if (Object.keys(n).length && (t.customImages = n), r.size) {
		let e = {};
		for (let [t, { family: n, faces: i }] of r) {
			if (!/^[0-9a-f]{32}$/.test(t) || !n || !Wr.every((e) => i[e])) throw Xr(`${Hr}/${t}/`);
			e[`${Ur}${t}`] = {
				family: n,
				faces: i
			};
		}
		t.fonts = e;
	}
	return t;
}
function ti(e) {
	let t = e[0] === 239 && e[1] === 187 && e[2] === 191 ? 3 : 0;
	for (; e[t] === 32 || e[t] === 9 || e[t] === 10 || e[t] === 13;) t++;
	return e[t] === 123 ? X(e.subarray(t)) : void 0;
}
// src/model/files.ts
var ni = 3;
function ri(e, t) {
	if (typeof e == "number" && e > ni) throw Error(M("This {{kind}} was made by a newer version of Captiva (format {{version}}). Update Captiva to open it.", {
		kind: t,
		version: e
	}));
}
function ii(e, t) {
	let n = e?.formatVersion;
	if (n === 1) throw Error(M("This master is from Label Lab 0.1.36 or earlier. Open it in Label Lab 0.1.116 and save it to update it."));
	return ri(n, "master"), Xe(e, t);
}
function ai(e) {
	let t = ti(e);
	if (t !== void 0) return {
		master: ii(JSON.parse(t)),
		assets: {}
	};
	let n = Qr(e), r = n["master.json"];
	if (!r) throw Error(M("Not a .master file: missing master.json"));
	let i = ei(n);
	return {
		master: ii(JSON.parse(X(r)), new Set(Object.keys(i.fonts ?? {}))),
		assets: i
	};
}
function $(e) {
	throw Error(M("Invalid label file: {{message}}", { message: e }));
}
var oi = (e) => !!e && typeof e == "object" && !Array.isArray(e), si = (e) => Array.isArray(e) ? e.filter((e) => typeof e == "string") : [];
function ci(e) {
	if (typeof e != "string") return Array.isArray(e) ? Ge(e) : M("is not text or a string");
}
function li(e) {
	if (!oi(e)) return {};
	for (let [t, n] of Object.entries(e)) {
		let e = ci(n);
		e && $(M("value for \"{{id}}\" {{problem}}", {
			id: t,
			problem: e
		}));
	}
	return e;
}
var ui = [
	"x",
	"size",
	"leading",
	"headerScale",
	"width",
	"min",
	"max",
	"w",
	"h",
	"scale",
	"moduleW"
];
function di(e) {
	if (e != null) {
		oi(e) || $(M("overrides is not an object"));
		for (let [t, n] of Object.entries(e)) {
			oi(n) || $(M("override \"{{id}}\" is not an object", { id: t }));
			let e = n.fontFamily;
			if (e != null && (typeof e != "string" || !(Object.hasOwn(De, e) || Ae(e)))) throw Error(M("Unknown label font family: {{family}}", { family: e }));
			let r = We(n);
			if (r && $(M("override \"{{id}}\" {{problem}}", {
				id: t,
				problem: r
			})), n.kind !== void 0) {
				n.id !== t && $(M("added layer \"{{id}}\" has a mismatched id", { id: t }));
				try {
					qe(Fr({}, {
						...n,
						fontFamily: void 0
					}), "label override");
				} catch (e) {
					let t = M("Invalid master file: {{message}}", { message: "" }), n = e.message;
					$(n.startsWith(t) ? n.slice(t.length) : n);
				}
				continue;
			}
			for (let e of ui) n[e] != null && !Number.isFinite(n[e]) && $(M("override \"{{id}}\" has invalid {{key}}", {
				id: t,
				key: e
			}));
			let i = n.y;
			i != null && !Number.isFinite(i) && !(oi(i) && typeof i.below == "string" && Number.isFinite(i.gap)) && $(M("override \"{{id}}\" has invalid y", { id: t }));
		}
		return e;
	}
}
function fi(e) {
	if (!e || typeof e != "object") return;
	let t = e;
	return {
		values: oi(t.values) ? Object.fromEntries(Object.entries(t.values).filter(([, e]) => !ci(e))) : {},
		variants: si(t.variants),
		...Array.isArray(t.variantOrder) && t.variantOrder.every((e) => typeof e == "string") ? { variantOrder: t.variantOrder } : {}
	};
}
function pi(e) {
	if (!e || typeof e != "object") throw Error(M("Not a label file."));
	let t = e;
	if (t.formatVersion === 2) return { v2: Br(e) };
	if (t.formatVersion === void 0 || t.formatVersion === 1) return { legacy: e };
	if (ri(t.formatVersion, "label"), t.formatVersion !== 3) throw Error(M("Unsupported label formatVersion: {{version}}", { version: JSON.stringify(t.formatVersion) }));
	if (typeof t.masterId != "string" || !t.masterId) throw Error(M("Label file is missing its masterId."));
	let n = fi(t.dormant), r = di(t.overrides);
	return {
		formatVersion: 3,
		masterId: t.masterId,
		...typeof t.masterHint == "string" ? { masterHint: t.masterHint } : {},
		enabledVariants: si(t.enabledVariants),
		values: li(t.values),
		...r ? { overrides: r } : {},
		...n ? { dormant: n } : {}
	};
}
function mi(e) {
	let t = Qr(e), n = t["config.json"], r = t["label.json"];
	if (!n && !r) throw Error(M("Not a .label file: missing label.json/config.json"));
	let i = ei(t);
	if (!r) return {
		legacy: X(n),
		assets: i
	};
	let a = X(r), o = pi(JSON.parse(a));
	return "v2" in o ? {
		v2: o.v2,
		assets: i
	} : "legacy" in o ? {
		legacy: a,
		assets: i
	} : {
		label: o,
		assets: i
	};
}
// src/model/rebindLayers.ts
function hi(e) {
	return e.filter((t, n) => e.indexOf(t) === n);
}
function gi(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e.layers) t.set(n.id, n.kind);
	for (let n of e.variants) for (let [r, i] of Object.entries(n.layers)) t.has(r) || t.set(r, i.kind ?? e.layers.find((e) => e.id === r)?.kind);
	return t;
}
var _i = (e, t) => typeof t == "string" || e === "text" && Array.isArray(t);
function vi(e, t, n) {
	let r = {
		...e.dormant?.values,
		...e.values
	}, i = e.dormant?.variantOrder, a = i ? [...e.enabledVariants] : hi([...e.dormant?.variants ?? [], ...e.enabledVariants]);
	if (i) for (let t of hi([...i, ...e.dormant?.variants ?? []])) {
		if (!e.dormant?.variants.includes(t) || a.includes(t)) continue;
		let n = i.slice(i.indexOf(t) + 1).map((e) => a.indexOf(e)).filter((e) => e >= 0);
		a.splice(n.length && i.includes(t) ? Math.min(...n) : a.length, 0, t);
	}
	let o = gi(n);
	for (let [t, n] of Object.entries(e.overrides ?? {})) n.kind && !o.has(t) && o.set(t, n.kind);
	let s = Object.entries(r).map(([e, t]) => [
		e,
		t,
		o.has(e) && _i(o.get(e), t)
	]), c = Object.fromEntries(s.filter(([, , e]) => e).map(([e, t]) => [e, t])), l = Object.fromEntries(s.filter(([, , e]) => !e).map(([e, t]) => [e, t])), u = new Set(n.variants.map((e) => e.id)), d = a.filter((e) => u.has(e)), f = a.filter((e) => !u.has(e)), p = {
		values: Object.keys(l),
		variants: f
	}, { dormant: m, masterHint: h, ...g } = e, _ = p.values.length > 0 || f.length > 0 ? { dormant: {
		values: l,
		variants: f,
		...f.length ? { variantOrder: a } : {}
	} } : {};
	return {
		label: {
			...g,
			masterId: n.id,
			enabledVariants: d,
			values: c,
			..._
		},
		dropped: p
	};
}
// src/render/plates.ts
var yi = 300 / 72;
function bi(e) {
	let t = mi(e);
	return (t.label ?? t.v2)?.masterId;
}
async function xi(e) {
	let t = mi(e.label);
	if (!t.label || t.assets.collabLeft || t.assets.collabCenter) throw Error("Open and save this label in Label Lab first");
	let { master: n, assets: r } = ai(e.master), i = t.assets.texture ?? r.texture, a = t.assets.mask ?? r.mask, o = {
		...r.customImages,
		...t.assets.customImages
	}, s = {
		...r.fonts,
		...t.assets.fonts
	}, c = Si(vi(Rr(t.label, n), void 0, n).label, n, !!i, !!a), u = Lr(n, c.enabledVariants, c.values, c.overrides), d = Object.entries(u.errors);
	if (d.length) throw Error(d.map(([e, t]) => `${e}: ${t}`).join("\n"));
	let f = n.fontFamily ?? "poppins", p = je(f, u.layers), m = (t) => {
		if (Ae(t)) {
			let e = s[t];
			if (e) return {
				regular: e.faces.regular.bytes,
				semibold: e.faces.semibold.bytes,
				bold: e.faces.bold.bytes
			};
		} else if (e.fonts[t]) return e.fonts[t];
		throw Error(`font family ${t} is not in the label, the master or the fonts given`);
	}, h = {
		...o,
		[Pe.background]: i,
		[Pe.mask]: a
	}, g = new Set(u.layers.flatMap((e) => e.kind === "image" && e.asset ? [e.asset] : []));
	for (let e of g) if (!h[e]) throw Error(`missing image asset "${e}"`);
	let _ = {}, y = {}, b = l(), x = [];
	try {
		let t = await Promise.allSettled([...p.map(async (e) => x.push(...await Ci(e, m(e)))), ...[...g].map(async (e) => {
			let t = h[e];
			if (/\.svg$/i.test(t.name)) {
				let n = new TextDecoder().decode(t.bytes);
				_[e] = {
					aspect: dt(n),
					art: {
						kind: "svg",
						svg: n
					}
				};
				return;
			}
			let n = y[e] = await b.get(t.bytes);
			_[e] = { aspect: n.width / n.height };
		})]);
		for (let e of t) if (e.status === "rejected") throw e.reason;
		let r = wi(f), i = { images: y };
		return pe({
			bleedIn: n.physical.bleedIn,
			dpi: fe().dpi
		}, () => {
			let t = jn(u.layers, r, {
				guides: Un(n),
				custom: _
			}, { output: !0 }), a = Math.min(yi, Math.sqrt(e.maxArea / (v.w * v.h))), o = (e) => {
				let n = new OffscreenCanvas(Math.floor(v.w * a), Math.floor(v.h * a));
				return Bn(n.getContext("2d"), t, i, e, ke(f)), n;
			};
			return {
				art: o("art"),
				mask: o("mask")
			};
		});
	} finally {
		for (let e of x) document.fonts.delete(e);
		b.retain([]);
	}
}
function Si(e, t, n, r) {
	let i = { ...e.overrides };
	for (let [e, a] of [["background", n], ["mask", r]]) {
		let n = t.layers.find((t) => t.kind === "image" && t.role === e)?.id;
		n && (i[n] = {
			...i[n],
			asset: a ? Pe[e] : ""
		});
	}
	return {
		...e,
		overrides: i
	};
}
async function Ci(e, t) {
	let n = ke(e), r = await Promise.all([
		"regular",
		"semibold",
		"bold"
	].map((e) => new FontFace(n, t[e], { weight: String(Oe[e]) }).load()));
	for (let e of r) document.fonts.add(e);
	return r;
}
function wi(e) {
	let t = new OffscreenCanvas(1, 1).getContext("2d");
	return t.fontKerning = "none", (n, r, i, a = e) => (t.font = `${Oe[i]} ${r}px ${ke(a)}`, t.measureText(n).width);
}
export { bi as labelMasterId, xi as renderLabelPlates, ai as unpackMaster };
