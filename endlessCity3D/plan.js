// The city plan, taken over from endlesscity: how blocks divide and where buildings stand.
// New here: every building also gets a height.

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
const constrain = (v, a, b) => Math.min(b, Math.max(a, v));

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
		poly, seed, kind, angle, slim, reach: Math.max(...poly.map(p => Math.hypot(p[0], p[1]))), colour, solid, kids: null, lines: [],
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
		parts.push({ poly, role: what ? what.role : "ground", group: what?.group, from: m && world((m[0] + m[2]) / 2, (m[1] + m[3]) / 2) });
	}
	if (b.kind !== "frame" && b.kind !== "bays" && r() < walks) {
		// one long, calm curve that runs on past both ends of the plan
		const points = [], waves = between(r, 0.3, 0.65), start = r() * 6, bend = W * between(r, 0.18, 0.4), tilt = between(r, -0.5, 0.5) * W, pieces = 400;
		for (let i = 0; i <= pieces; i++) {
			const t = i / pieces * 2.8 - 0.9;
			points.push([t * L, W / 2 + (t - 0.5) * tilt + (Math.sin(t * waves * Math.PI * 2 + start) + 0.3 * Math.sin(t * waves * Math.PI * 0.9 + start * 2)) * bend]);
		}
		road(points, between(r, 0.008, 0.02), 9, true);
	}
	return parts;
}

// how tall a building is, measured against the plan it stands in
function buildingHeight(b, group, role) {
	const [low, high, mixed] = heights[b.kind];
	let id = 0;
	for (const c of String(group)) id = id * 31 + c.charCodeAt(0) | 0;
	const shared = randomFrom(childSeed(b.seed, 4444))(), start = randomFrom(childSeed(b.seed, 4445))();
	const own = ((start + Math.abs(id) * 0.618034) % 1) ** 1.4;   // golden steps: neighbours always differ, and low is more common than tall
	let h = low + (high - low) * (shared * (1 - mixed) + own * mixed);
	if (b.kind === "points" && role === "build") h *= 0.45;   // surfaces and galleries stay under the pavilions
	return h * tall * Math.min(1, 0.45 + b.slim);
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
	const storey = between(randomFrom(childSeed(b.seed, 5555)), 0.017, 0.026);
	parts.forEach(({ poly, role, from, group }, i) => {
		if (poly.length < 3) return;
		const m = measure(poly);
		if (!(m.area > 1e-5)) return;
		const s = Math.sqrt(m.area), solid = role !== "ground";
		const kid = makeBlock(poly.map(p => [(p[0] - m.x) / s, (p[1] - m.y) / s]), childSeed(b.seed, i), solid ? (role === "mark" ? mark : build) : b.colour, solid);
		kid.x = m.x; kid.y = m.y; kid.s = s;
		kid.z = solid ? buildingHeight(b, group ?? i, role) : 0; kid.storey = storey;
		kid.facade = b.kind === "points" && role === "mark" ? 0 : childSeed(b.seed, 9000 + String(group ?? i).length + (Number(group) || 0)) >>> 0; kid.from = from || [m.x, m.y];
		// when it starts to grow: from the middle outwards, with a little chance. 0 = first, 1 = last
		const name = [...String(group ?? i)].reduce((n, c) => n * 31 + c.charCodeAt(0) | 0, 7);
		kid.late = Math.min(1, 0.7 * Math.hypot(...kid.from) / b.reach + 0.3 * randomFrom(childSeed(b.seed, 6000 + name))());
		b.kids.push(kid);
	});
	return b.kids;
}
