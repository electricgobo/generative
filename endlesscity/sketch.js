// ---- play with these, then save ----
const detail = 120;       // a block opens into a new plan at this size in pixels, lower = busier
const quiet = 0.35;       // share of blocks that stay large and empty for longer
const dark = 0.5;         // share of cities that are mostly white on black, 0 to 1
const accent = 0.3;       // how often a plan gets a building in the marker colour, 0 to 1
const walks = 0.45;       // share of plans crossed by a winding path, 0 to 1
const flySpeed = 0.6;     // how fast the flight and the demo go
const autoFly = true;     // start flying as soon as the page opens
const demoAfter = 20;     // seconds without any input before the demo starts, 0 = never
const demoCity = 45;      // seconds the demo spends in each city
const dragFollow = 9;     // how closely the city follows a drag, lower = softer
const glideStop = 2.2;    // how soon it stops after letting go, lower = longer glide
const wheelZoom = 1.35;   // zoom per scroll or touchpad pinch, higher = faster
const wheelGlide = 5.5;   // how soon that zoom comes to rest, lower = longer glide
const pinchZoom = 2;      // zoom per pinch on a touchscreen, 1 = sticks to the fingers
const pinchFollow = 7;    // how closely the zoom follows a pinch, lower = softer
const pinchGlide = 1.8;   // how soon a flicked pinch stops zooming, lower = further
const outward = 40;       // how many plans lie around the first one when zooming out
// how often each kind of plan appears
const kinds = {
	towers: 2.4,   // cross-shaped towers on a wide grid (Le Corbusier)
	redents: 1.6,  // long buildings that step back and forth (Le Corbusier)
	slabs: 2,      // parallel housing slabs (Le Corbusier)
	civic: 2,      // a few large pieces placed freely (Le Corbusier)
	points: 2.4,   // small pavilions on a strict grid, crossed by galleries (Tschumi)
	oblique: 1.2,  // the plan sliced by diagonals (Tschumi)
	drum: 0.9,     // one large circle
};
const black = "#0b0b0b", white = "#ffffff";
// each city picks one marker pen
const markers = ["#ff2a1c", "#ff6a00", "#ffe500", "#00c853", "#00b8ff", "#1f3dff", "#ff2d95", "#8f2bff"];
// ------------------------------------

// Every block has its own coordinates: its centre is 0,0 and its area is 1.
// The camera always sits in the smallest block that fills the window, so the
// numbers never get too big or too small and the zoom has no end.
let citySeed, marker;
let camera;               // { path, x, y, k }: blocks we are inside, position, pixels per unit
let forced = new Map();   // seeds of blocks that must be a certain kind
const edge = 26;          // spare pixels around the window
let changed = true, flying = false, ctx;
let zoomRate = 11;        // how quickly the zoom still to come is used up
let zoomLeft = 0, zoomAt = { x: 0, y: 0 }, slide = { x: 0, y: 0, rate: dragFollow };   // slide: pixels still to move

// ---------- small helpers ----------

function randomFrom(seed) {
	let a = seed | 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function childSeed(seed, i) {
	let h = Math.imul(seed ^ (i + 1) * 0x9e3779b1, 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return (h ^ (h >>> 16)) | 0;
}

const between = (r, a, b) => a + r() * (b - a);
const whole = (r, a, b) => Math.floor(between(r, a, b + 1));
const ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const viewSize = () => Math.min(width, height);

// the part of a convex shape where x*nx + y*ny <= d
function cut(poly, nx, ny, d) {
	const out = [];
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length];
		const da = a[0] * nx + a[1] * ny - d, db = b[0] * nx + b[1] * ny - d;
		if (da <= 0) out.push(a);
		if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
			const t = da / (da - db);
			out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	return out;
}

function measure(poly) {
	let area = 0, cx = 0, cy = 0;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length];
		const c = a[0] * b[1] - b[0] * a[1];
		area += c / 2; cx += (a[0] + b[0]) * c; cy += (a[1] + b[1]) * c;
	}
	return { area, x: cx / (6 * area), y: cy / (6 * area) };
}

function longestSide(poly) {
	let best = 0, angle = 0;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length];
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
		if (l > best) { best = l; angle = Math.atan2(b[1] - a[1], b[0] - a[0]); }
	}
	return angle;
}

function extent(poly, angle) {
	const x = Math.cos(angle), y = Math.sin(angle);
	let lo = Infinity, hi = -Infinity;
	for (const p of poly) { const d = p[0] * x + p[1] * y; lo = Math.min(lo, d); hi = Math.max(hi, d); }
	return [lo, hi];
}

// ---------- making the city ----------

// Every block is a piece of ground. When it opens, buildings in the opposite
// colour rise on it, and the ground left between them is cut into blocks again.
function makeBlock(poly, seed, colour, solid) {
	const r = randomFrom(seed);
	const angle = longestSide(poly);
	const [a, b] = extent(poly, angle), [c, d] = extent(poly, angle + Math.PI / 2);
	const long = b - a, wide = d - c;
	const slim = Math.min(long, wide) / Math.max(long, wide);
	let kind = forced.get(seed);
	if (!kind) {
		let pick = r() * Object.values(kinds).reduce((s, v) => s + v, 0);
		for (const name in kinds) { kind = name; pick -= kinds[name]; if (pick < 0) break; }
		if (solid && r() < 0.5) kind = "frame";
		if (slim < 0.4) kind = solid ? "bays" : "split";
	}
	return {
		poly, seed, kind, angle, slim, colour, solid, kids: null, lines: [],
		boxy: 1 / (long * wide),   // 1 = a perfect rectangle
		calm: !forced.has(seed) && r() < quiet,
	};
}

const inside = (poly, x, y) => poly.every((a, i) => {
	const b = poly[(i + 1) % poly.length];
	return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > -1e-6;
});

// Each plan places its buildings with put(left, top, right, bottom, role, group) on a
// sheet of L by W. Later ones lie on top. Parts of one building share a group.
const plans = {
	towers(r, L, W, put, road) {
		const n = whole(r, 2, 4), p = L / n, m = Math.max(1, Math.round(W / p)), q = W / m;
		const s = Math.min(p, q) * between(r, 0.27, 0.36), t = s * between(r, 0.25, 0.4);
		const special = r() < accent ? whole(r, 0, n * m - 1) : -1;
		for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
			const x = (i + 0.5) * p, y = (j + 0.5) * q, id = i * m + j, role = id === special ? "mark" : "build";
			put(x - s, y - t, x + s, y + t, role, id);
			put(x - t, y - s, x + t, y + s, role, id);
		}
		for (let i = 1; i < n; i++) road([[i * p, 0], [i * p, W]]);
		for (let j = 1; j < m; j++) road([[0, j * q], [L, j * q]]);
	},
	redents(r, L, W, put, road) {
		const rows = whole(r, 1, 2), steps = whole(r, 3, 6), h = W / rows, x0 = L * 0.07, w = (L - 2 * x0) / steps;
		const t = Math.min(w, h) * between(r, 0.16, 0.24), special = r() < accent ? whole(r, 0, rows - 1) : -1;
		for (let k = 0; k < rows; k++) {
			const top = h * (k + 0.2), low = h * (k + 0.8) - t, role = k === special ? "mark" : "build";
			for (let i = 0; i < steps; i++) {
				const y = (i + k) % 2 ? low : top, x = x0 + i * w;
				put(x, y, x + w + (i < steps - 1 ? t : 0), y + t, role, k);
				if (i) put(x, top, x + t, low + t, role, k);
			}
			if (k) road([[0, h * k], [L, h * k]]);
		}
	},
	slabs(r, L, W, put) {
		const upright = r() < 0.6, A = upright ? L : W, B = upright ? W : L;
		const n = whole(r, 3, 7), p = A / n, t = p * between(r, 0.2, 0.45), special = r() < accent ? whole(r, 0, n - 1) : -1;
		const long = B * between(r, 0.45, 0.72), shift = r() < 0.5 ? B * 0.1 : 0, turned = r() < 0.4;
		for (let i = 0; i < n; i++) {
			const a = (i + 0.5) * p - t / 2, b = (B - long) / 2 + (i % 2 ? shift : -shift), role = i === special ? "mark" : "build";
			if (upright) put(a, b, a + t, b + long, role); else put(b, a, b + long, a + t, role);
		}
		if (turned) {   // one low block lies across the others
			const b = B * 0.9, a = p * whole(r, 0, 1) + p * 0.3;
			if (upright) put(a, b - t / 2, A - p * 0.3, b + t / 2, "build"); else put(b - t / 2, a, b + t / 2, A - p * 0.3, "build");
		}
	},
	civic(r, L, W, put) {
		const flip = r() < 0.5, turn = r() < 0.5;
		const add = (a, b, c, d, role, g) => {
			if (flip) [a, c] = [1 - c, 1 - a];
			if (turn) [b, d] = [1 - d, 1 - b];
			put(a * L, b * W, c * L, d * W, role, g);
		};
		const x = between(r, 0.42, 0.58), y = between(r, 0.42, 0.58), t = between(r, 0.05, 0.08);
		add(0.08, 0.1, x + 0.1, 0.1 + t * 2.2, "build");                       // the long slab
		add(0.12, y, x - 0.06, 0.88, "build", "yard");                       // a building around a yard
		add(0.12 + t, y + t, x - 0.06 - t, 0.88 - t, "ground", "yard");
		add(x + 0.08, y - 0.06, 0.9, y + 0.2, r() < accent * 1.5 ? "mark" : "build");   // the assembly
		const n = whole(r, 2, 5), w = (0.9 - x - 0.08) / n;
		for (let i = 0; i < n; i++) add(x + 0.08 + i * w, 0.78, x + 0.08 + (i + 0.5) * w, 0.88, "build");
		if (r() < 0.6) add(0.8, 0.1, 0.9, 0.1 + 0.1 * L / W, "build");
	},
	points(r, L, W, put, road) {
		const n = whole(r, 3, 6), p = L / n, m = Math.max(2, Math.round(W / p)), q = W / m, s = Math.min(p, q) * between(r, 0.09, 0.15);
		if (r() < 0.6) {   // one large surface under the grid
			const i = whole(r, 0, n - 2), j = whole(r, 0, m - 2);
			put((i + 0.5) * p, (j + 0.5) * q, (i + 1.5) * p, (j + 1.5) * q, "build");
		}
		const gx = (whole(r, 0, n - 1) + 0.5) * p + s * 1.7, gy = (whole(r, 0, m - 1) + 0.5) * q + s * 1.7;
		if (r() < 0.8) put(0, gy, L, gy + s * 0.7, "build", "g1", true);
		if (r() < 0.6) put(gx, 0, gx + s * 0.7, W, "build", "g2", true);
		for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
			const x = (i + 0.5) * p, y = (j + 0.5) * q;
			put(x - s, y - s, x + s, y + s, "mark");
		}
		for (let i = 0; i < n; i++) road([[(i + 0.5) * p, 0], [(i + 0.5) * p, W]]);
		for (let j = 0; j < m; j++) road([[0, (j + 0.5) * q], [L, (j + 0.5) * q]]);
	},
	// inside a compact building: a structural frame with some rooms filled in
	frame(r, L, W, put) {
		const n = whole(r, 2, 4), m = Math.max(2, Math.round(n * W / L)), e = 0.1, t = 0.022;
		const w = (L - 2 * e - t) / n, h = (W - 2 * e - t) / m;
		for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
			const v = r(), x = e + i * w, y = e + j * h;
			if (v < 0.3) put(x, y, x + w + t, y + h + t, v < accent * 0.15 ? "mark" : "build");
		}
		for (let i = 0; i <= n; i++) put(e + i * w, e, e + i * w + t, W - e, "build", "f");
		for (let j = 0; j <= m; j++) put(e, e + j * h, L - e, e + j * h + t, "build", "f");
	},
	// inside a slab: flats on both sides of a corridor
	bays(r, L, W, put) {
		const n = Math.max(3, Math.round(L / W * between(r, 1.2, 2.6))), w = L / n, gap = w * between(r, 0.12, 0.4);
		const c = W * between(r, 0.35, 0.65), t = W * 0.05, e = W * 0.12, every = whole(r, 3, 6);
		for (let i = 0; i < n; i++) {
			const x = i * w + gap / 2, role = i % every === 1 && accent > 0.05 ? "mark" : "build";
			put(x, e, x + w - gap, c - t, i % (every * 2) === 1 ? role : "build");
			put(x, c + t, x + w - gap, W - e, "build");
		}
	},
};

// turns the placed buildings and the ground between them into separate blocks
function layOut(b, r) {
	const c = Math.cos(b.angle), s = Math.sin(b.angle);
	const [u0, u1] = extent(b.poly, b.angle), [v0, v1] = extent(b.poly, b.angle + Math.PI / 2);
	const L = u1 - u0, W = v1 - v0;
	const world = (u, v) => [(u + u0) * c - (v + v0) * s, (u + u0) * s + (v + v0) * c];
	const parts = [], placed = [];
	const road = (points, wide = 0.004, most = 1.2, over = false) => b.lines.push({ points: points.map(p => world(...p)), wide, most, over });

	if (b.kind === "split") {   // plain ground, only divided into squarer pieces
		const n = Math.max(2, Math.round(L / W));
		for (let i = 0; i < n; i++) parts.push({ poly: cut(cut(b.poly, c, s, u0 + L * (i + 1) / n), -c, -s, -(u0 + L * i / n)), role: "ground" });
		return parts;
	}
	if (b.kind === "oblique") {
		const a = b.angle + (r() < 0.5 ? 1 : -1) * between(r, 0.45, 1.1), nx = Math.cos(a), ny = Math.sin(a);
		const d = between(r, -0.2, 0.05), t = between(r, 0.05, 0.3);
		const rest = cut(b.poly, -nx, -ny, -d - t), wedge = r() < 0.6 ? "build" : "ground";
		parts.push({ poly: cut(b.poly, nx, ny, d), role: wedge });
		parts.push({ poly: cut(cut(b.poly, -nx, -ny, -d), nx, ny, d + t), role: wedge === "build" ? "ground" : r() < accent ? "mark" : "build" });
		const f = between(r, -0.15, 0.15);
		parts.push({ poly: cut(rest, -ny, nx, f), role: "ground" }, { poly: cut(rest, ny, -nx, -f), role: r() < 0.5 ? "build" : "ground" });
		return parts;
	}
	if (b.kind === "drum") {
		const R = Math.min(L, W) * between(r, 0.28, 0.42), m = world(L / 2, W / 2), turns = 64;
		let rest = b.poly;
		for (let step = 16; step >= 1; step /= 2) for (let i = 0; i < turns; i += step) {   // trim the corners, coarse to fine
			if (step < 16 && i % (step * 2) === 0) continue;
			const a = b.angle + i / turns * Math.PI * 2, nx = Math.cos(a), ny = Math.sin(a), d = m[0] * nx + m[1] * ny + R;
			parts.push({ poly: cut(rest, -nx, -ny, -d), role: "ground" });
			rest = cut(rest, nx, ny, d);
		}
		if (r() < 0.45) {   // split in two halves
			const a = b.angle + whole(r, 0, 3) * Math.PI / 4, nx = Math.cos(a), ny = Math.sin(a), d = m[0] * nx + m[1] * ny;
			parts.push({ poly: cut(rest, nx, ny, d), role: "build" }, { poly: cut(rest, -nx, -ny, -d), role: r() < accent * 1.5 ? "mark" : "ground" });
		} else parts.push({ poly: rest, role: r() < accent * 0.6 ? "mark" : "build" });
		return parts;
	}

	plans[b.kind](r, L, W, (x0, y0, x1, y1, role, group = placed.length, clipped = false) => {
		x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(L, x1); y1 = Math.min(W, y1);
		const whole = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].every(p => inside(b.poly, ...world(...p)));
		if (x1 - x0 > 1e-6 && y1 - y0 > 1e-6 && (clipped || whole)) placed.push({ x0, y0, x1, y1, role, group });
	}, road);
	// a grid through all the building edges, whose cells are then joined into large rectangles
	const lines = (list, end) => [0, ...list, end].sort((p, q) => p - q).filter((v, i, all) => !i || v - all[i - 1] > 1e-6);
	const xs = lines(placed.flatMap(p => [p.x0, p.x1]), L), ys = lines(placed.flatMap(p => [p.y0, p.y1]), W);
	const nx = xs.length - 1, ny = ys.length - 1, cells = [];
	for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
		const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
		const top = placed.findLast(p => x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1);
		cells.push(top && top.role !== "ground" ? top : null);
	}
	const same = (p, q) => p !== undefined && (p === q || (p && q && p.group === q.group && p.role === q.role));
	const middles = new Map();
	for (const p of placed) {
		const m = middles.get(p.group) ?? [Infinity, Infinity, -Infinity, -Infinity];
		middles.set(p.group, [Math.min(m[0], p.x0), Math.min(m[1], p.y0), Math.max(m[2], p.x1), Math.max(m[3], p.y1)]);
	}
	for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
		const what = cells[j * nx + i];
		if (what === undefined) continue;
		let i2 = i + 1, j2 = j + 1;
		while (i2 < nx && same(cells[j * nx + i2], what)) i2++;
		const rowFits = row => { for (let n = i; n < i2; n++) if (!same(cells[row * nx + n], what)) return false; return true; };
		while (j2 < ny && rowFits(j2)) j2++;
		for (let y = j; y < j2; y++) for (let x = i; x < i2; x++) cells[y * nx + x] = undefined;
		let poly = cut(cut(b.poly, c, s, xs[i2] + u0), -c, -s, -xs[i] - u0);
		poly = cut(cut(poly, -s, c, ys[j2] + v0), s, -c, -ys[j] - v0);
		const m = what && middles.get(what.group);
		parts.push({ poly, role: what ? what.role : "ground", from: m && world((m[0] + m[2]) / 2, (m[1] + m[3]) / 2) });
	}
	if (b.kind !== "frame" && b.kind !== "bays" && r() < walks) {
		const points = [], waves = between(r, 0.7, 1.8), start = r() * 6, bend = W * between(r, 0.12, 0.3), tilt = between(r, -0.5, 0.5) * W;
		for (let i = 0; i <= 80; i++) {
			const t = i / 80;
			points.push([t * L, W / 2 + (t - 0.5) * tilt + Math.sin(t * waves * Math.PI * 2 + start) * bend]);
		}
		road(points, between(r, 0.008, 0.02), 9, true);
	}
	return parts;
}

function open(b) {
	if (b.kids) return b.kids;
	const r = randomFrom(childSeed(b.seed, 7777));
	b.lines = [];
	const parts = layOut(b, r);
	const build = b.colour === white ? black : b.colour === black ? white : r() < 0.6 ? black : white;
	const mark = b.colour === marker ? (build === black ? white : black) : marker;
	b.ink = build; b.mark = mark;
	b.kids = [];
	parts.forEach(({ poly, role, from }, i) => {
		if (poly.length < 3) return;
		const m = measure(poly);
		if (!(m.area > 1e-5)) return;
		const s = Math.sqrt(m.area), solid = role !== "ground";
		const kid = makeBlock(poly.map(p => [(p[0] - m.x) / s, (p[1] - m.y) / s]), childSeed(b.seed, i), solid ? (role === "mark" ? mark : build) : b.colour, solid);
		kid.x = m.x; kid.y = m.y; kid.s = s; kid.from = from || [m.x, m.y];
		b.kids.push(kid);
	});
	return b.kids;
}

function newCity(seed) {
	citySeed = seed ?? Math.floor(Math.random() * 1e6);
	const r = randomFrom(citySeed);
	marker = markers[Math.floor(r() * markers.length)];
	const ground = r() < dark ? black : white;   // the main ground of this city
	document.body.classList.toggle("dark", ground === black);
	forced.clear(); aims.clear();
	drift.x = drift.y = push.x = push.y = 0;

	let b = makeBlock([[-0.6, -0.4167], [0.6, -0.4167], [0.6, 0.4167], [-0.6, 0.4167]], citySeed, ground, false);
	const path = [b];
	const worth = q => q.s * q.slim * q.boxy ** 3;
	for (let i = 0; i < outward || (i < outward + 30 && (b.colour !== ground || b.slim < 0.5 || b.boxy < 0.95)); i++) {
		// step into one of the bigger, compact blocks, and end on the main ground
		let kids = open(b).slice().sort((p, q) => worth(q) - worth(p));
		if (i >= outward - 1 && kids.some(q => q.colour === ground)) kids = kids.filter(q => q.colour === ground);
		b = kids[Math.floor(r() * Math.min(3, kids.length))];
		path.push(b);
	}
	// the first view is always a strong one
	const kind = ["points", "towers", "civic", "redents"][Math.floor(r() * 4)];
	forced.set(b.seed, kind);
	b.kind = kind; b.calm = false; b.kids = null; b.lines = [];
	camera = { path, x: 0, y: 0, k: viewSize() * 1.15 };
	zoomLeft = 0; slide.x = slide.y = 0;
	settleCamera();
	changed = true;
}

// ---------- camera ----------

// does the window, plus a margin, lie completely inside this shape?
function fillsWindow(poly, x, y, k) {
	const w = width / 2 / k, h = height / 2 / k, m = edge / k;
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length];
		const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = (a[0] - b[0]) / l;
		if ((x - a[0]) * nx + (y - a[1]) * ny + Math.abs(nx) * w + Math.abs(ny) * h + m > 0) return false;
	}
	return true;
}

const linesGone = b => !b.lines.length || camera.k > viewSize() * 14;

function settleCamera() {
	const c = camera;
	while (c.path.length > 1 && !fillsWindow(c.path.at(-1).poly, c.x, c.y, c.k)) {
		const b = c.path.pop();
		c.x = b.x + c.x * b.s; c.y = b.y + c.y * b.s; c.k /= b.s;
	}
	for (;;) {
		const b = c.path.at(-1);
		if (openness(b, c.k) < 1) break;
		const kids = open(b);
		if (!linesGone(b)) break;
		const kid = kids.find(q => fillsWindow(q.poly, (c.x - q.x) / q.s, (c.y - q.y) / q.s, c.k * q.s));
		if (!kid) break;
		for (const q of kids) if (q !== kid) q.kids = null;   // free the neighbours left behind
		c.path.push(kid);
		c.x = (c.x - kid.x) / kid.s; c.y = (c.y - kid.y) / kid.s; c.k *= kid.s;
	}
	if (c.path.length === 1) {   // the outermost edge
		c.k = Math.max(c.k, viewSize() * 0.8);
		c.x = constrain(c.x, -0.5, 0.5); c.y = constrain(c.y, -0.5, 0.5);
	}
}

function zoomBy(factor, sx, sy) {
	const c = camera, dx = sx - width / 2, dy = sy - height / 2;
	if (factor > 1 && c.k * factor > 1e12) return;
	c.x += dx / c.k * (1 - 1 / factor);
	c.y += dy / c.k * (1 - 1 / factor);
	c.k *= factor;
	settleCamera();
	changed = true;
}

function moveBy(dx, dy) {
	camera.x -= dx / camera.k; camera.y -= dy / camera.k;
	settleCamera();
	changed = true;
}

// while flying, drift towards the middle of the block ahead. The drift has momentum,
// and a block once chosen stays the target, so the path has no corners.
let drift = { x: 0, y: 0 }, push = { x: 0, y: 0 };   // pixels per second; push leads, drift follows
const aims = new Map();       // block we are in -> block we are heading for

function steer(dt) {
	const v = viewSize();
	let b = camera.path.at(-1), k = camera.k, x = camera.x, y = camera.y;
	while (openness(b, k) > 0) {
		const kids = open(b), far = q => Math.hypot(q.x - x, q.y - y);
		let next = kids.find(q => q.seed === aims.get(b.seed));
		if (!next || far(next) * k > v * 0.7 + next.s * k) {
			next = null;
			const compact = kids.filter(q => q.slim > 0.3);
			for (const q of compact.length ? compact : kids) if (!next || far(q) / q.s < far(next) / next.s) next = q;
		}
		if (!next || (k * next.s < v * 0.25 && k < v)) break;   // chosen while still small, so corrections stay gentle
		aims.set(b.seed, next.seed);
		x = (x - next.x) / next.s; y = (y - next.y) / next.s; k *= next.s; b = next;
	}
	if (aims.size > 300) aims.clear();
	const pull = (flySpeed + 0.6) / (1 + Math.hypot(x, y) * k / (v * 0.45)), follow = 1 - Math.exp(-dt * 5);
	push.x += (-x * k * pull - push.x) * follow;
	push.y += (-y * k * pull - push.y) * follow;
	drift.x += (push.x - drift.x) * follow;
	drift.y += (push.y - drift.y) * follow;
	camera.x += drift.x * dt / camera.k;
	camera.y += drift.y * dt / camera.k;
}

// ---------- drawing ----------

// 0 = one solid block, 1 = fully opened into its smaller blocks
function openness(b, k) {
	const size = k * Math.min(1, 0.35 + b.slim);
	const from = b.calm ? Math.max(detail, Math.min(detail * 4, viewSize() * 0.4)) : detail;
	return ease(from, from * 2, size);
}

// shape on screen; huge ones are trimmed to the window because canvas can't take huge numbers
function onScreen(poly, ox, oy, k) {
	let p = poly.map(v => [ox + v[0] * k, oy + v[1] * k]);
	if (k > 3000) {
		const m = 60;
		p = cut(cut(cut(cut(p, -1, 0, m), 1, 0, width + m), 0, -1, m), 0, 1, height + m);
	}
	return p;
}

function trace(p) {
	if (p.length < 3) return;
	ctx.moveTo(p[0][0], p[0][1]);
	for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
	ctx.closePath();
}

function drawBlock(b, ox, oy, k, ground) {
	if (b.colour !== ground) {
		ctx.fillStyle = ctx.strokeStyle = b.colour;
		ctx.lineWidth = 0.6; ctx.lineJoin = "miter";   // a hair wider, so parts of a building join without a seam
		ctx.beginPath(); trace(onScreen(b.poly, ox, oy, k)); ctx.fill(); ctx.stroke();
	}
	const t = openness(b, k);
	if (t === 0) { b.kids = null; return; }   // forget what can't be seen, it grows back the same
	const kids = open(b);
	drawLines(b, ox, oy, k, t, false);
	for (const q of kids) {
		// buildings grow from their centres, so nothing pops
		const x = ox + (q.from[0] + (q.x - q.from[0]) * t) * k, y = oy + (q.from[1] + (q.y - q.from[1]) * t) * k, s = q.s * k * t;
		let lx = Infinity, hx = -Infinity, ly = Infinity, hy = -Infinity;
		for (const v of q.poly) { lx = Math.min(lx, v[0]); hx = Math.max(hx, v[0]); ly = Math.min(ly, v[1]); hy = Math.max(hy, v[1]); }
		if (x + hx * s < -edge || x + lx * s > width + edge || y + hy * s < -edge || y + ly * s > height + edge) { q.kids = null; continue; }
		drawBlock(q, x, y, s, b.colour);
	}
	drawLines(b, ox, oy, k, t, true);
}

// roads lie under the buildings, winding paths run over them
function drawLines(b, ox, oy, k, t, over) {
	const v = viewSize(), show = t * (1 - ease(v * 4, v * 14, k));   // they thin out once you are deep inside
	if (show === 0 || !b.lines.some(l => l.over === over)) return;
	ctx.save();
	ctx.beginPath(); trace(onScreen(b.poly, ox, oy, k)); ctx.clip();
	ctx.strokeStyle = over ? b.mark : b.ink; ctx.lineJoin = "round";
	for (const l of b.lines) {
		if (l.over !== over) continue;
		ctx.lineWidth = Math.min(l.wide * k, l.most) * show;
		ctx.beginPath();
		l.points.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](ox + p[0] * k, oy + p[1] * k));
		ctx.stroke();
	}
	ctx.restore();
}

function render() {
	const b = camera.path.at(-1), k = camera.k;
	ctx.fillStyle = b.colour;
	ctx.fillRect(0, 0, width, height);
	drawBlock(b, width / 2 - camera.x * k, height / 2 - camera.y * k, k, b.colour);
}

function setup() {
	pixelDensity(Math.min(window.devicePixelRatio || 1, 2));
	createCanvas(windowWidth, windowHeight);
	ctx = drawingContext;
	newCity();
	setTimeout(() => document.body.classList.add("used"), 8000);
	listen(document.querySelector("main"));   // not the canvas: p5 swaps that one out
	flying = autoFly && !calmViewer.matches;
}

function draw() {
	const dt = Math.min(deltaTime / 1000, 0.05);
	if (Math.abs(zoomLeft) > 0.0005) {
		const step = zoomLeft * (1 - Math.exp(-dt * zoomRate));
		zoomLeft -= step;
		zoomBy(Math.exp(step), zoomAt.x, zoomAt.y);
	}
	if (Math.hypot(slide.x, slide.y) > 0.1) {
		const part = 1 - Math.exp(-dt * slide.rate), dx = slide.x * part, dy = slide.y * part;
		slide.x -= dx; slide.y -= dy;
		moveBy(dx, dy);
	}
	runDemo();
	pace += ((flying ? 1 : 0) - pace) * (1 - Math.exp(-dt * 3));   // sets off and stops softly
	if (pace > 0.01 && !fingers.size) {
		steer(dt * pace);
		zoomBy(Math.exp(flySpeed * dt * pace), width / 2, height / 2);
	} else drift.x = drift.y = push.x = push.y = 0;
	if (changed) { changed = false; render(); }   // rests when nothing moves
}

// ---------- demo ----------

let demo = false, pace = 0, lastInput = performance.now(), nextCity = 0, fading = 0;
const calmViewer = matchMedia("(prefers-reduced-motion: reduce)");

// when nobody touches anything, fly by itself and move on to a new city now and then
function runDemo() {
	const now = performance.now();
	if (!demo) {
		if (!demoAfter || fingers.size || calmViewer.matches || now - lastInput < demoAfter * 1000) return;
		demo = flying = true;
		nextCity = now + demoCity * 1000;
		document.body.classList.add("demo");
	}
	if (now > nextCity && !fading) {
		document.body.classList.add("fade");
		fading = setTimeout(() => { newCity(); endFade(); nextCity = performance.now() + demoCity * 1000; }, 900);
	}
}

function endFade() {
	clearTimeout(fading);
	fading = 0;
	document.body.classList.remove("fade");
}

function wake() {
	lastInput = performance.now();
	if (!demo) return;
	demo = false;
	endFade();
	document.body.classList.remove("demo");
}

for (const type of ["pointerdown", "pointerup", "wheel", "keydown"]) window.addEventListener(type, wake, { capture: true, passive: true });
// browsers also report a move when only the page under the pointer changed
window.addEventListener("pointermove", e => { if (e.movementX || e.movementY) wake(); }, { capture: true, passive: true });

// ---------- mouse, touch and keys ----------

const fingers = new Map();

let press = null;   // a press that may turn out to be a click
let pinchEnd = -1e9;   // when the last pinch was let go

function listen(area) {
	// a click stops the flight or starts it again, a drag only stops it
	area.addEventListener("pointermove", e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null; });
	area.addEventListener("pointercancel", () => { press = null; });
	area.addEventListener("pointerup", () => {
		if (press) flying = !press.wasFlying;
		press = null;
	});
	area.addEventListener("wheel", e => {
		e.preventDefault();
		flying = false;   // scrolling or dragging takes over from the flight
		zoomRate = wheelGlide;
		const lines = (e.deltaMode === 1 ? 16 : 1) * wheelZoom;
		zoomLeft = constrain(zoomLeft - e.deltaY * lines * (e.ctrlKey ? 0.012 : 0.0025), -4, 4);
		zoomAt = { x: e.clientX, y: e.clientY };
	}, { passive: false });
	area.addEventListener("pointerdown", e => {
		area.setPointerCapture(e.pointerId);
		document.body.classList.add("used");   // the phone hint has done its job
		const gliding = e.pointerType === "touch" && (Math.abs(zoomLeft) > 0.05 || Math.hypot(slide.x, slide.y) > 5);   // then a tap only catches it
		press = fingers.size || e.button || gliding ? null : { x: e.clientX, y: e.clientY, wasFlying: flying };
		flying = false;
		fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		slide.x = slide.y = 0; slide.rate = dragFollow; zoomLeft = 0;
	});
	area.addEventListener("pointermove", e => {
		const f = fingers.get(e.pointerId);
		if (!f) return;
		const before = [...fingers.values()].map(p => ({ ...p }));
		const dx = e.clientX - f.x, dy = e.clientY - f.y;
		f.x = e.clientX; f.y = e.clientY;
		if (fingers.size === 1) {
			if (performance.now() - pinchEnd < 250) return;   // two fingers never lift together: ignore the late one
			slide.x += dx; slide.y += dy;
		} else if (fingers.size === 2) {
			const now = [...fingers.values()];
			const gap = p => Math.max(10, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y));
			moveBy(dx / 2, dy / 2);
			zoomAt = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
			zoomRate = pinchFollow;   // the zoom trails the fingers a little, and that lead becomes the glide
			zoomLeft += Math.log(gap(now) / gap(before)) * pinchZoom;
		}
	});
	const lift = e => {
		const wasPinch = fingers.size === 2;
		if (!fingers.delete(e.pointerId)) return;
		if (wasPinch) {   // zoom on from here at the same speed, slowing down gently
			zoomLeft = constrain(zoomLeft * pinchFollow / pinchGlide, -4, 4);
			zoomRate = pinchGlide;
			pinchEnd = performance.now();
		}
		if (fingers.size) return;
		// slow down more gently from here on, starting at the same speed
		slide.x *= dragFollow / glideStop; slide.y *= dragFollow / glideStop;
		slide.rate = glideStop;
	};
	area.addEventListener("pointerup", lift);
	area.addEventListener("pointercancel", lift);
	area.addEventListener("dblclick", e => { zoomRate = 11; zoomLeft = 1.4; zoomAt = { x: e.clientX, y: e.clientY }; });
	document.getElementById("fresh").onclick = () => newCity();
}

window.addEventListener("keydown", e => {
	if (e.metaKey || e.ctrlKey || e.altKey) return;
	const key = e.key.toLowerCase();
	if (key === "s") { render(); saveCanvas("endlesscity-" + citySeed, "png"); }
	if (key === "h") document.getElementById("bar").classList.toggle("gone");
	if (key === "n") newCity();
	if (key === "f") flying = !flying;
	if (key === "+" || key === "=" || key === "-") {
		zoomRate = 11;
		zoomLeft = key === "-" ? -0.7 : 0.7;
		zoomAt = { x: width / 2, y: height / 2 };
	}
});

function windowResized() {
	resizeCanvas(windowWidth, windowHeight);
	settleCamera();
	changed = true;
}
