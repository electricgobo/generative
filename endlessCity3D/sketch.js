// ---- play with these, then save ----
const phone = matchMedia("(pointer: coarse)").matches;
const detail = phone ? 130 : 110;  // a roof or square grows a new city at this size in pixels, lower = busier
const quiet = 0.3;        // share of roofs and squares that stay empty for longer
const dark = 0.5;         // share of cities that stand on black ground, 0 to 1
const accent = 0.3;       // how often a plan gets a building in the marker colour, 0 to 1
const walks = 0.3;        // share of plans crossed by a winding line that floats above the roofs, 0 to 1
const lineAbove = 0.03;   // how far the winding lines float above the tallest roof of their plan
const tall = 1.6;         // height of all buildings, 0 = flat plan
const layers = 0.55;      // most distance between one level of the city and the next, higher = further apart
const look = "plan";      // "plan" = axonometry: the exact plan, turned, with heights drawn straight up, "isometric" or "perspective"
const slantBy = 0.7;      // plan: how long heights are drawn, 0 = like the flat version
const parallax = 1.3;     // plan: how much faster high roofs move than the ground when the view moves, 0 = all together
const turnTime = 130;     // plan: seconds for one full turn of the city while flying, lower = faster, 0 = no turning
const turnLinger = 0.2;   // plan: how much the turning slows down at the corner views, 0 = perfectly even, 0.75 = almost rests there
const leanMost = 0;       // plan: how far verticals may lean sideways while the view moves, 0 = always upright like a true axonometry, 0.3 = livelier
const quarterTurn = 16;   // isometric: seconds between quarter turns while flying, 0 = never turn
const slantLeast = 0.3;   // plan: the lowest the city sinks while breathing, 0 = down to the flat plan
const breathTime = 28;    // plan: seconds from lowest to full height and back while flying, 0 = always full height
const shading = true;     // walls in four flat tones, depending on which way they face
const shadowLength = 0.45; // flat shadows on ground, roofs and walls, measured against the height of the building, 0 = none
const sunFrom = 192;      // where the light comes from in the plan, in degrees. Near 192 the shadows fall to the side, near 148 they look like reflections
const shadowTint = 0.8;   // how dark shadows are on white and on the marker colour, 1 = invisible, 0 = black
const shadowOnBlack = 0;  // grey of the shadows on black, 0 = true black
const lineShadows = true; // the winding lines cast shadows too
const outlines = true;    // thin lines along the edges of buildings
const sway = 17;          // perspective: how far the camera leans to and fro while flying, in degrees
const swayTime = 14;      // perspective: seconds for one sway
const lens = 62;          // perspective: viewing angle in degrees, higher = deeper
const windows = true;     // rows of windows on the walls
const flySpeed = 0.6;     // how fast the flight goes down, the same as in the flat endlesscity
const growSpan = 2.4;     // a new city is complete once it is this many times larger than when it started, lower = faster
const growWave = 0.8;     // how far buildings follow each other from the middle outwards, 0 = all at once, below 1
const growSpring = 1.6;   // how far buildings shoot past their height before they settle, 0 = not at all
const steerSoft = 2.5;    // how quickly the flight changes direction, lower = softer
const climbSoft = 2.2;    // how quickly the camera follows the roofs up and down, lower = softer
const turnSpeed = 2;      // perspective: how fast the flight circles, degrees per second
const autoFly = true;     // start flying as soon as the page opens
const demoAfter = 20;     // seconds without any input before the demo starts, 0 = never
const demoCity = 45;      // seconds the demo spends in each city
const dragFollow = 9;     // how closely the city follows a drag, lower = softer
const glideStop = 2.2;    // how soon it stops after letting go, lower = longer glide
const wheelZoom = 1.35;   // zoom per scroll or touchpad pinch, higher = faster
const pinchZoom = 1.6;    // zoom per pinch on a touchscreen
const outward = 40;       // how many plans lie around the first one when zooming out
// how often each kind of plan appears
const kinds = {
	towers: 2.6,   // cross-shaped towers on a wide grid (Le Corbusier)
	redents: 1.6,  // long buildings that step back and forth (Le Corbusier)
	slabs: 2,      // parallel housing slabs (Le Corbusier)
	civic: 2.2,    // a few large pieces placed freely (Le Corbusier)
	points: 1.8,   // small pavilions on a strict grid, crossed by galleries (Tschumi)
	oblique: 1,    // the plan sliced by diagonals (Tschumi)
	drum: 0.9,     // one large cylinder
};
// lowest and highest building per plan (1 = as tall as the plan is wide), and how much they differ, 0 to 1
const heights = {
	towers: [0.07, 0.48, 0.9], redents: [0.06, 0.24, 1], slabs: [0.05, 0.32, 0.9], civic: [0.03, 0.4, 1],
	points: [0.03, 0.22, 0.9], oblique: [0.03, 0.28, 1], drum: [0.05, 0.36, 0.9], frame: [0.02, 0.13, 0.9], bays: [0.02, 0.13, 0.9],
};
const black = "#262626", white = "#ffffff";   // black is a dark grey, so that shadows on it can be darker
// each city picks one marker pen
const markers = ["#ff2a1c", "#ff6a00", "#ffe500", "#00c853", "#00b8ff", "#1f3dff", "#ff2d95", "#8f2bff"];
// ------------------------------------

// As in the flat endlesscity, every block has its own coordinates: its centre is 0,0 and
// its area is 1. The camera is stored relative to the smallest block that holds everything
// in sight, so the numbers stay small and the way down has no end.
let citySeed, marker, skyColour;
let camera;               // { path, x, y, z, k }: blocks we are inside, point we look at, pixels per unit there; z is in camera distances
let yaw = 0, lean = 0;    // which way is up on screen, and how far the camera leans from straight down
const forced = new Map(); // seeds of blocks that must be a certain kind
const sight = 6;          // how far the view can reach, in camera distances
const plan = look === "plan", isometric = look !== "perspective";   // the plan and isometric views have no perspective
const slant = { x: 0, y: slantBy };   // plan: where a height of 1 ends up on screen
const minLean = isometric ? 0.05 : -0.75, maxLean = isometric ? 1.2 : 0.75;
const isoLean = Math.acos(1 / Math.sqrt(3));   // all three directions of a cube look equally long
let breath = 0;           // seconds of breathing so far, 0 = lowest
const lowest = Math.max(0.002, Math.min(slantLeast, slantBy));
let home = 0, sinceTurn = 0;   // the isometric direction the flight returns to
let width = innerWidth, height = innerHeight;
let changed = true, flying = false;
let climb = 0;            // how fast the camera is rising, in camera distances per second
let zoomRate = 6, zoomLeft = 0, zoomAt = { x: 0, y: 0 };
const slide = { x: 0, y: 0, rate: dragFollow }, swing = { yaw: 0, lean: 0 };   // movement still to come
const main = document.querySelector("main"), canvas = document.querySelector("canvas");

const focal = () => Math.max(height, width * 0.62) / 2 / Math.tan(lens * Math.PI / 360);   // in pixels
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const packed = {};
const pack = hex => packed[hex] ??= (() => { const [r, g, b] = rgb(hex).map(v => Math.round(v * 255)); return (r | g << 8 | b << 16) >>> 0; })();

// The light always comes from the same side of the plan. Each colour has four flat wall tones,
// from the lit side to the far side.
let light = [-1, 0];
const tones = { [black]: [84, 64, 26, 14], [white]: [0.96, 0.9, 0.81, 0.71], marker: [0.93, 0.84, 0.74, 0.63] };
const toned = {};
function tone(hex, step) {
	if (!shading) return pack(hex);
	return toned[hex + step] ??= (() => {
		const v = rgb(hex).map(c => {
			return hex === black ? tones[black][step] : c * 255 * (tones[hex] ?? tones.marker)[step];
		}).map(Math.round);
		return (v[0] | v[1] << 8 | v[2] << 16) >>> 0;
	})();
}
// nx, ny point out of the wall
function wallStep(nx, ny) {
	const d = (nx * light[0] + ny * light[1]) / (Math.hypot(nx, ny) || 1);
	return d > 0.7 ? 0 : d > 0 ? 1 : d > -0.7 ? 2 : 3;
}

function newCity(seed) {
	citySeed = seed ?? Math.floor(Math.random() * 1e6);
	const r = randomFrom(citySeed);
	marker = markers[Math.floor(r() * markers.length)];
	const ground = skyColour = r() < dark ? black : white;
	document.body.classList.toggle("dark", ground === black);
	forced.clear(); aims.clear();
	drift.x = drift.y = push.x = push.y = 0;

	let b = makeBlock([[-0.6, -0.4167], [0.6, -0.4167], [0.6, 0.4167], [-0.6, 0.4167]], citySeed, ground, false);
	const path = [b];
	const worth = q => q.s * q.slim * q.boxy ** 3;
	for (let i = 0; i < outward || (i < outward + 30 && (b.colour !== ground || b.slim < 0.5 || b.boxy < 0.95)); i++) {
		let kids = open(b).slice().sort((p, q) => worth(q) - worth(p));
		if (i >= outward - 1 && kids.some(q => q.colour === ground)) kids = kids.filter(q => q.colour === ground);
		b = kids[Math.floor(r() * Math.min(3, kids.length))];
		path.push(b);
	}
	// the first view is always a strong one
	const kind = ["towers", "civic", "towers", "redents", "slabs"][Math.floor(r() * 5)];
	forced.set(b.seed, kind);
	b.kind = kind; b.calm = false; b.kids = null; b.lines = [];
	const sun = b.angle + sunFrom * Math.PI / 180;
	light = [Math.cos(sun), Math.sin(sun)];   // fixed to the city, so shadows stay put on the ground while it turns
	yaw = home = b.angle + (isometric ? Math.PI / 4 : 0); slant.x = 0; lean = isometric && !plan ? isoLean : 0; sinceTurn = 0;
	climb = 0;
	camera = { path, x: 0, y: 0, z: 0, k: viewSize() * 1.05 };
	zoomLeft = slide.x = slide.y = swing.yaw = swing.lean = 0;
	settleCamera();
	changed = true;
}

// ---------- camera ----------

// does everything in sight lie on this block?
function holdsView(poly, x, y, radius) {
	for (let i = 0; i < poly.length; i++) {
		const a = poly[i], b = poly[(i + 1) % poly.length], ex = b[0] - a[0], ey = b[1] - a[1];
		if ((ex * (y - a[1]) - ey * (x - a[0])) / Math.hypot(ex, ey) < radius) return false;
	}
	return true;
}

// How far a building of this height lifts its roof above the ground it stands on, in camera
// distances. size is the size of its plan. Every level is pressed separately: small cities keep
// their full height even on the tallest roof, and giants beside the camera never hide the view.
// Within one plan all heights shrink by the same share, so low stays low and tall stays tall.
function stack(b, high, size) {
	const most = (isometric ? layers : 0.3) / (1 + size / 6), tallest = (heights[b.kind]?.[1] ?? 1) * tall * size;
	return tallest > 0 ? high / tallest * most * Math.tanh(tallest / most) : 0;
}

function settleCamera() {
	const c = camera, far = sight * focal();
	while (c.path.length > 1 && !holdsView(c.path.at(-1).poly, c.x, c.y, far / c.k)) {
		const b = c.path.pop();
		c.x = b.x + c.x * b.s; c.y = b.y + c.y * b.s; c.k /= b.s; c.z += stack(c.path.at(-1), b.z * c.k / focal(), c.k / focal());
	}
	for (;;) {
		const kids = open(c.path.at(-1));
		const kid = kids.find(q => holdsView(q.poly, (c.x - q.x) / q.s, (c.y - q.y) / q.s, far / c.k / q.s));
		if (!kid) break;
		for (const q of kids) if (q !== kid) q.kids = null;   // free the neighbours left behind
		c.z -= stack(c.path.at(-1), kid.z * c.k / focal(), c.k / focal());
		c.path.push(kid);
		c.x = (c.x - kid.x) / kid.s; c.y = (c.y - kid.y) / kid.s; c.k *= kid.s;
	}
	if (c.path.length === 1) {   // the outermost edge
		c.k = Math.max(c.k, viewSize() * 0.8);
		c.x = constrain(c.x, -0.5, 0.5); c.y = constrain(c.y, -0.5, 0.5);
	}
}

// how high the roof or street under the point we look at lies
function surface(b, x, y, k) {
	const grown = openness(b, k);
	if (grown === 0) return 0;
	for (const q of open(b)) {
		const u = (x - q.x) / q.s, v = (y - q.y) / q.s;
		if (Math.hypot(u, v) > q.reach || !inside(q.poly, u, v)) continue;
		// small buildings don't lift the camera, large ones do as they fill the view
		const p = turnOf(q, grown);
		return stack(b, q.z * k / focal() * shootUp(p), k / focal()) * ease(0.25, 1, q.s * k / viewSize()) + surface(q, u, v, k * q.s) * spreadOut(p);
	}
	return 0;
}

// Moving the view shifts every level by a different amount: the higher, the faster. All lines
// stay parallel, so each level keeps its exact plan. side and ahead are in camera distances.
function shiftLevels(side, ahead) {
	if (!plan) return;
	// the lean slows down before it reaches its limits, so it never stops with a jolt
	const dx = -side * parallax, dy = -ahead * parallax, room = (dy > 0 ? 1.1 - slant.y : slant.y - lowest) / 0.3;
	slant.x += dx * (dx * slant.x > 0 ? Math.max(0, 1 - Math.abs(slant.x) / leanMost) : 1);
	slant.y += dy * constrain(room, 0, 1);
	limitSlant();
}
function limitSlant() {
	// heights always point up the screen: the view can't tip over the top
	slant.x = constrain(slant.x, -leanMost, leanMost);
	slant.y = constrain(slant.y, lowest, 1.1);
}

const lookRight = () => [Math.cos(yaw), Math.sin(yaw)], lookAhead = () => [-Math.sin(yaw), Math.cos(yaw)];

function zoomBy(factor, sx, sy) {
	const c = camera, f = focal();
	// the spot on the ground under the pointer stays where it is
	const px = (sx - width / 2) / f, py = (height / 2 - sy) / f;
	const down = isometric ? 1 : Math.max(0.2, Math.cos(lean) - py * Math.sin(lean)), reach = isometric ? 1 : Math.cos(lean) / down;
	const side = px * reach, ahead = isometric ? py / Math.max(0.3, Math.cos(lean)) : (Math.sin(lean) + py * Math.cos(lean)) * reach - Math.sin(lean);
	const [rx, ry] = lookRight(), [ax, ay] = lookAhead(), step = f / c.k * (1 - 1 / factor);
	c.x += (rx * side + ax * ahead) * step;
	c.y += (ry * side + ay * ahead) * step;
	shiftLevels(side * (1 - 1 / factor), ahead * (1 - 1 / factor));
	c.k *= factor;
	settleCamera();
	changed = true;
}

function moveBy(dx, dy) {
	const [rx, ry] = lookRight(), [ax, ay] = lookAhead(), side = -dx / camera.k, ahead = dy / camera.k / Math.max(0.3, Math.cos(lean));
	camera.x += rx * side + ax * ahead; camera.y += ry * side + ay * ahead;
	shiftLevels(side * camera.k / focal(), ahead * camera.k / focal());
	settleCamera();
	changed = true;
}

// While flying, drift towards the middle of the block ahead. The drift has momentum,
// and a block once chosen stays the target, so the path has no corners.
const drift = { x: 0, y: 0 }, push = { x: 0, y: 0 };   // pixels per second; push leads, drift follows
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
	const pull = (flySpeed + 0.6) / (1 + Math.hypot(x, y) * k / (v * 0.45)), follow = 1 - Math.exp(-dt * steerSoft);
	push.x += (-x * k * pull - push.x) * follow;
	push.y += (-y * k * pull - push.y) * follow;
	drift.x += (push.x - drift.x) * follow;
	drift.y += (push.y - drift.y) * follow;
	camera.x += drift.x * dt / camera.k;
	camera.y += drift.y * dt / camera.k;
	const [rx, ry] = lookRight(), [ax, ay] = lookAhead(), part = dt / focal();
	shiftLevels((drift.x * rx + drift.y * ry) * part, (drift.x * ax + drift.y * ay) * part);
}

// 0 = one bare surface, 1 = fully grown into its own small city, evenly with the zoom
function openness(b, k) {
	const size = k * Math.min(1, 0.35 + b.slim);
	const from = b.calm ? Math.max(detail, Math.min(detail * 4, viewSize() * 0.4)) : detail;
	return constrain(Math.log(size / from) / Math.log(growSpan), 0, 1);
}
// Buildings start one after the other, fast at first and then settling: the plan spreads out
// quickly and the walls shoot up a little too far and spring back.
const shootUp = p => p >= 1 ? 1 : 1 + (growSpring + 1) * (p - 1) ** 3 + growSpring * (p - 1) ** 2;
const spreadOut = p => 1 - (1 - Math.min(1, p * 1.5)) ** 3;
const turnOf = (q, p) => constrain((p - q.late * growWave) / (1 - growWave), 0, 1);   // how far this building is

// ---------- building the scene ----------

// Lengths in the scene are measured in camera distances, and the point we look at is 0,0,0.
const floatsPerFace = 14;
let faces = new Float32Array(floatsPerFace * 20000), bits = new Uint32Array(faces.buffer), count = 0;
let see;   // the camera for this frame

function face(ax, ay, bx, by, cx, cy, dx, dy, low, high, across, up, colour, ink, style, seed) {
	if ((count + 1) * floatsPerFace > faces.length) {
		const more = new Float32Array(faces.length * 2);
		more.set(faces); faces = more; bits = new Uint32Array(more.buffer);
	}
	const i = count++ * floatsPerFace;
	faces[i] = ax; faces[i + 1] = ay; faces[i + 2] = bx; faces[i + 3] = by;
	faces[i + 4] = cx; faces[i + 5] = cy; faces[i + 6] = dx; faces[i + 7] = dy;
	faces[i + 8] = low; faces[i + 9] = high;
	bits[i + 10] = colour; bits[i + 11] = ink;
	faces[i + 12] = style < 0 ? style : style + Math.min(0.999, seed);
	faces[i + 13] = across * 4096 + up;
}

function flat(p, z, colour) {
	for (let i = 1; i < p.length - 1; i += 2) {
		const a = p[0], b = p[i], c = p[i + 1], d = p[Math.min(i + 2, p.length - 1)];
		face(a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1], z, z, 0, 0, colour, 0, -1, 0);
	}
}

function trimmed(p) {
	const m = sight * 1.4;
	return cut(cut(cut(cut(p, -1, 0, m), 1, 0, m), 0, -1, m), 0, 1, m);
}

// one building: its walls and its roof. s is its size, z0 and z1 its foot and its roof, high its height before stacking
function raise(q, x, y, s, z0, z1, high, ink, unit, unitWide) {
	const huge = q.reach * s > sight * 1.4, grow = s * 1.0015;   // a hair wider, so parts of a building join without a seam
	let p = q.poly.map(v => [x + v[0] * grow, y + v[1] * grow]);
	if (huge) p = trimmed(p);
	if (p.length < 3) return;
	const colour = pack(q.colour);
	const kind = [0, 0, 1, 1, 2, 2, 3][q.facade % 7], seed = (q.facade >>> 8) % 997 / 997;
	const clear = 1 - ease(3, 9, s);   // windows leave before they get gigantic
	const alpha = Math.round(255 * clear) << 24;
	const floor = q.storey * unit, floors = Math.max(1, Math.round(high / floor));
	for (let i = 0; i < p.length; i++) {
		const a = p[i], b = p[(i + 1) % p.length], nx = b[1] - a[1], ny = a[0] - b[0];
		if (isometric ? nx * see.ahead[0] + ny * see.ahead[1] >= 0 : nx * (see.eye[0] - a[0]) + ny * (see.eye[1] - a[1]) <= 0) {
			if (nx * light[0] + ny * light[1] <= 0) continue;   // neither the camera nor the sun sees this wall
		}
		const step = wallStep(nx, ny);
		const wide = Math.max(1, Math.round(Math.hypot(nx, ny) / (q.storey * unitWide) / 1.15));
		face(a[0], a[1], b[0], b[1], b[0], b[1], a[0], a[1], z0, z1, Math.min(wide, 2000), Math.min(floors, 2000), tone(q.colour, step), (alpha | tone(ink, step)) >>> 0, windows && clear > 0 ? kind : 0, seed);
	}
	flat(p, z1, colour);
}

function visible(x, y, z, r) {
	const e = see, dx = x - e.eye[0], dy = y - e.eye[1], dz = z - e.eye[2];
	r += layers * 1.6;   // tall buildings reach in from outside
	const depth = dx * e.ahead[0] + dy * e.ahead[1] + dz * e.ahead[2];
	if (!isometric && (depth < -r || dx * dx + dy * dy > (sight + r) ** 2)) return false;
	const side = Math.abs(dx * e.right[0] + dy * e.right[1] + dz * e.right[2]), up = Math.abs(dx * e.up[0] + dy * e.up[1] + dz * e.up[2]);
	if (isometric) return side < e.wide + r && up < e.high + r;
	return side - depth * e.wide < r * Math.hypot(1, e.wide) && up - depth * e.high < r * Math.hypot(1, e.high);
}

// b lies at x,y,z with size s, all relative to the point we look at
// above is the highest point of the plan around it, so that long lines clear the neighbours too
function growBlock(b, x, y, z, s, above, onlyLines) {
	const near = isometric ? 1 : Math.max(0.35, Math.hypot(x - see.eye[0], y - see.eye[1], z - see.eye[2]) - b.reach * s);
	const grown = openness(b, s * see.f / near), t = shootUp(Math.min(1, grown / (1 - growWave)));   // t: the first building, the lines keep above it
	if (grown === 0 || (onlyLines && s < 0.35)) { b.kids = null; return; }   // forget what can't be seen, it grows back the same
	const kids = open(b);
	const top = z + (b.lines.length || !onlyLines ? roofTop(b, s, t) : 0);
	growLines(b, x, y, z, s, t, near, Math.max(top, above));
	for (const q of kids) {
		// buildings spread from their centres, so nothing pops
		const p = turnOf(q, grown), w = spreadOut(p), h = shootUp(p);
		if (p === 0) { q.kids = null; continue; }
		const qx = x + (q.from[0] + (q.x - q.from[0]) * w) * s, qy = y + (q.from[1] + (q.y - q.from[1]) * w) * s, qs = q.s * s * w;
		const high = q.z * s * h, roof = z + stack(b, high, s);
		if (onlyLines || !visible(qx, qy, roof, q.reach * qs)) {
			// its long lines may still reach into the picture
			if (visible(qx, qy, roof, q.reach * qs * 4)) growBlock(q, qx, qy, roof, qs, top, true); else q.kids = null;
			continue;
		}
		if (q.solid) raise(q, qx, qy, qs, z, roof, high, q.colour === black ? white : black, s * h, s * w);
		growBlock(q, qx, qy, roof, qs, top);
	}
}

// the part of a road inside its block
function clipLine(poly, a, b) {
	let from = 0, to = 1;
	for (let i = 0; i < poly.length; i++) {
		const p = poly[i], q = poly[(i + 1) % poly.length], side = v => (q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0]);
		const da = side(a), db = side(b);
		if (da < 0 && db < 0) return null;
		if (da < 0) from = Math.max(from, da / (da - db)); else if (db < 0) to = Math.min(to, da / (da - db));
	}
	const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
	return from < to ? [at(from), at(to)] : null;
}

// the highest point of a plan above its ground, with the small cities on its roofs
function roofTop(b, s, t) {
	let top = 0;
	for (const q of open(b)) {
		const size = q.s * s * t, city = (heights[q.kind]?.[1] ?? 0) * tall * size;
		top = Math.max(top, stack(b, q.z * s * t, s) + stack(q, city, size));
	}
	return top;
}

// roads lie on the ground, winding lines float above the roofs
function growLines(b, x, y, z, s, t, near, highest, onlyLong) {
	const show = Math.min(1, t) * (1 - ease(3, 9, s * see.f / viewSize()));   // they thin out once you are deep inside
	if (show === 0) return;
	const lift = Math.min(0.0006 * near, 0.004 * s * t);   // above the shadows, below the lowest roof
	for (const l of b.lines) {
		if (!l.over) {
			if (onlyLong) continue;
			const line = clipLine(b.poly, l.points[0], l.points[1]);
			if (!line) continue;
			const [p, q] = line, len = Math.hypot(q[0] - p[0], q[1] - p[1]), w = Math.min(l.wide * s, 0.0016 * near) * show / 2;
			const nx = -(q[1] - p[1]) / len * w, ny = (q[0] - p[0]) / len * w, ax = x + p[0] * s, ay = y + p[1] * s, bx = x + q[0] * s, by = y + q[1] * s, h = z + lift;
			face(ax - nx, ay - ny, bx - nx, by - ny, bx + nx, by + ny, ax + nx, ay + ny, h, h, 0, 0, pack(b.ink), 0, -1, 0);
			continue;
		}
		const n = l.points.length - 1, w = Math.min(l.wide * s, 0.011 * near) * show / 2, colour = pack(b.mark), crest = highest - z + lineAbove * Math.min(1, s) * t;
		const [e, g] = l.points, skip = Math.max(1, Math.floor(0.012 / (Math.hypot(g[0] - e[0], g[1] - e[1]) * s)));   // no more pieces than the eye can see
		let last = null;
		for (let i = 0; i <= n; i = i < n ? Math.min(n, i + skip) : n + 1) {
			const p = l.points[i], c = l.points[Math.max(0, i - 1)], d = l.points[Math.min(n, i + 1)], len = Math.hypot(d[0] - c[0], d[1] - c[1]);
			const nx = -(d[1] - c[1]) / len * w, ny = (d[0] - c[0]) / len * w, px = x + p[0] * s, py = y + p[1] * s;
			const now = [px - nx, py - ny, px + nx, py + ny, z + crest * (1 + 0.05 * Math.sin(i / n * 9)) + lift];
			if (last && visible(px, py, now[4], 0.1)) face(last[2], last[3], last[0], last[1], now[0], now[1], now[2], now[3], last[4], now[4], 0, 0, colour, 0, -3, 0);
			last = now;
		}
	}
}

function buildScene() {
	const f = focal(), sl = Math.sin(lean), cl = Math.cos(lean), [rx, ry] = lookRight(), [ax, ay] = lookAhead();
	see = {
		f, wide: width / 2 / f, high: height / 2 / f,
		eye: [-ax * sl, -ay * sl, cl], ahead: [ax * sl, ay * sl, -cl], up: [ax * cl, ay * cl, sl], right: [rx, ry, 0],
	};
	if (plan) {
		// screen position = place in the plan + height * slant. Looking along "ahead" makes that a straight view
		const long = Math.hypot(slant.x, slant.y, 1);
		see.right = [rx, ry, slant.x]; see.up = [ax, ay, slant.y];
		see.ahead = [rx * slant.x + ax * slant.y, ry * slant.x + ay * slant.y, -1].map(v => v / long);
		see.eye = see.ahead.map(v => -v);
	}
	count = 0;
	const b = camera.path.at(-1), s = camera.k / f, x = -camera.x * s, y = -camera.y * s, z = -camera.z;
	const ground = trimmed(b.poly.map(v => [x + v[0] * s, y + v[1] * s]));
	see.rise = plan && slantLeast <= 0 && slantBy ? Math.min(1, Math.hypot(slant.x, slant.y) / slantBy) : 1;   // no shadows on a flat plan
	flat(ground, z, pack(b.colour));
	// the plans around this one are out of sight, but their long lines still pass overhead until they have thinned out
	const outer = [];
	for (let i = camera.path.length - 1, c = b, cx = x, cy = y, cz = z, cs = s; i > 0 && outer.length < 6; i--) {
		const p = camera.path[i - 1], ps = cs / c.s;
		cx -= c.x * ps; cy -= c.y * ps; cz -= stack(p, c.z * ps, ps); cs = ps; c = p;
		outer.push({ p, x: cx, y: cy, z: cz, s: cs, top: cz + roofTop(p, cs, 1) });
	}
	const above = outer.length ? outer[0].top : -Infinity;
	outer.forEach((o, i) => growLines(o.p, o.x, o.y, o.z, o.s, 1, 1, Math.max(o.top, outer[i + 1]?.top ?? -Infinity), true));
	growBlock(b, x, y, z, s, above);
}

// ---------- drawing ----------

const shadowSize = phone ? 2048 : 4096;
let gpu, context, pipe, shadowPipe, shadowGroup, shadowView, uniforms, viewGroup, faceBuffer, smooth, depth;

async function startGpu() {
	const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
	if (!adapter) return false;
	gpu = await adapter.requestDevice();
	gpu.lost.then(info => { if (info.reason !== "destroyed") location.reload(); });
	context = canvas.getContext("webgpu");
	const format = navigator.gpu.getPreferredCanvasFormat();
	context.configure({ device: gpu, format, alphaMode: "opaque" });
	const module = gpu.createShaderModule({ code: wgsl });
	const { VERTEX, FRAGMENT } = GPUShaderStage;
	const viewLayout = gpu.createBindGroupLayout({ entries: [{ binding: 0, visibility: VERTEX | FRAGMENT, buffer: {} }] });
	const buffers = [{ arrayStride: floatsPerFace * 4, stepMode: "instance", attributes: [
		{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "float32x4" },
		{ shaderLocation: 2, offset: 32, format: "float32x2" },
		{ shaderLocation: 3, offset: 40, format: "unorm8x4" }, { shaderLocation: 4, offset: 44, format: "unorm8x4" },
		{ shaderLocation: 5, offset: 48, format: "float32x2" },
	] }];
	const shadowLayout = gpu.createBindGroupLayout({ entries: [
		{ binding: 0, visibility: FRAGMENT, texture: { sampleType: "depth" } },
		{ binding: 1, visibility: FRAGMENT, sampler: { type: "comparison" } },
	] });
	shadowPipe = gpu.createRenderPipeline({
		layout: gpu.createPipelineLayout({ bindGroupLayouts: [viewLayout] }),
		vertex: { module, entryPoint: "shadowVertex", buffers },
		depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
	});
	pipe = gpu.createRenderPipeline({
		layout: gpu.createPipelineLayout({ bindGroupLayouts: [viewLayout, shadowLayout] }),
		vertex: { module, entryPoint: "faceVertex", buffers },
		fragment: { module, entryPoint: "faceColour", targets: [{ format }] },
		depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
		multisample: { count: 4 },
	});
	uniforms = gpu.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
	viewGroup = gpu.createBindGroup({ layout: viewLayout, entries: [{ binding: 0, resource: { buffer: uniforms } }] });
	shadowView = gpu.createTexture({ size: [shadowSize, shadowSize], format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView();
	shadowGroup = gpu.createBindGroup({ layout: shadowLayout, entries: [
		{ binding: 0, resource: shadowView },
		{ binding: 1, resource: gpu.createSampler({ compare: "less-equal", magFilter: "linear", minFilter: "linear" }) },
	] });
	return true;
}

function resize() {
	width = Math.max(1, innerWidth); height = Math.max(1, innerHeight);
	const density = Math.min(devicePixelRatio || 1, 2), most = gpu.limits.maxTextureDimension2D;
	canvas.width = Math.min(most, Math.round(width * density)); canvas.height = Math.min(most, Math.round(height * density));
	smooth?.destroy(); depth?.destroy();
	const make = format => gpu.createTexture({ size: [canvas.width, canvas.height], format, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
	smooth = make(navigator.gpu.getPreferredCanvasFormat()); depth = make("depth32float");
	if (camera) settleCamera();
	changed = true;
}

function render() {
	buildScene();
	const bytes = count * floatsPerFace * 4;
	if (!faceBuffer || faceBuffer.size < bytes) {
		faceBuffer?.destroy();
		faceBuffer = gpu.createBuffer({ size: faces.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
	}
	gpu.queue.writeBuffer(faceBuffer, 0, faces.buffer, 0, bytes);
	// the part of the ground whose shadows can be seen, a height of 1 shifts by "long" away from the light
	const long = shadowLength * see.rise, flatten = plan ? 1 : Math.max(0.3, Math.cos(lean));
	const across = look === "perspective" ? 3 : see.wide + (Math.abs(slant.x) + long) * 0.9;
	const along = look === "perspective" ? 3 : see.high / flatten + ((plan ? slant.y : Math.tan(lean)) + long) * 0.9;
	gpu.queue.writeBuffer(uniforms, 0, new Float32Array([
		...see.eye, 0, ...see.right, 1 / see.wide, ...see.up, 1 / see.high, ...see.ahead, isometric ? 1 : 0, ...rgb(marker), outlines ? canvas.width / width : 0,
		light[0] * long, light[1] * long, 1 / across, 1 / along,
		...light, shadowSize, lineShadows ? 1 : 0,
		shadowTint, shadowOnBlack / 255, long > 0 ? 1 : 0, 0,
		...lookRight(), ...lookAhead(),
	]));
	const todo = gpu.createCommandEncoder();
	const cast = todo.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowView, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" } });
	cast.setPipeline(shadowPipe); cast.setBindGroup(0, viewGroup); cast.setVertexBuffer(0, faceBuffer);
	cast.draw(6, count);
	cast.end();
	const pass = todo.beginRenderPass({
		colorAttachments: [{ view: smooth.createView(), resolveTarget: context.getCurrentTexture().createView(), clearValue: [...rgb(skyColour), 1], loadOp: "clear", storeOp: "discard" }],
		depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
	});
	pass.setPipeline(pipe); pass.setBindGroup(0, viewGroup); pass.setBindGroup(1, shadowGroup); pass.setVertexBuffer(0, faceBuffer);
	pass.draw(6, count);
	pass.end();
	gpu.queue.submit([todo.finish()]);
}

let before = performance.now(), flownFor = 0, spin = 0;
let beat = 1 / 60;
function frame(now) {
	requestAnimationFrame(frame);
	beat += (Math.min((now - before) / 1000, 0.05) - beat) * 0.15;   // evens out late frames
	advance(beat);
	before = now;
	if (changed) { changed = false; render(); }   // rests when nothing moves
}

function advance(dt) {
	if (dt <= 0) return;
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
	if (Math.abs(swing.yaw) + Math.abs(swing.lean) > 0.0003) {
		const part = 1 - Math.exp(-dt * 8), a = swing.yaw * part, b = swing.lean * part;
		swing.yaw -= a; swing.lean -= b;
		yaw += a;
		if (plan) { slant.y += b; limitSlant(); } else lean = constrain(lean + b, minLean, maxLean);
		changed = true;
	}
	runDemo();
	pace += ((flying ? 1 : 0) - pace) * (1 - Math.exp(-dt * 3));   // sets off and stops softly
	if (pace > 0.01 && !fingers.size) {
		flownFor += dt * pace;
		steer(dt * pace);
		if (plan) {
			// the city turns around the vertical, a little slower at the corner views
			if (turnTime) yaw += 2 * Math.PI / turnTime / Math.sqrt(1 - turnLinger ** 2) * (1 - turnLinger * Math.cos(4 * (yaw - home))) * dt * pace;
			breath += dt * pace;
			// rests low for a moment, then rises
			const full = breathTime ? lowest + (slantBy - lowest) * ease(0.1, 0.75, 0.5 - 0.5 * Math.cos(breath * 2 * Math.PI / breathTime)) : slantBy;
			const follow = 1 - Math.exp(-dt * pace * 1.8);
			slant.x -= slant.x * follow; slant.y += (full - slant.y) * follow;
			changed = true;
		} else if (isometric) {
			// always back to the nearest isometric corner, and on to the next one now and then
			sinceTurn += dt * pace;
			const quarter = Math.PI / 2;
			if (quarterTurn && sinceTurn > quarterTurn) { sinceTurn = 0; home += quarter; }
			if (!quarterTurn || Math.abs(yaw - home) > quarter * 1.01) home = yaw + Math.atan2(Math.sin(4 * (home - yaw)), Math.cos(4 * (home - yaw))) / 4;
			spin += ((home - yaw) * 1.6 - spin) * (1 - Math.exp(-dt * 2.5));   // starts and lands softly
			yaw += spin * dt * pace;
			lean += (isoLean - lean) * (1 - Math.exp(-dt * 1.5 * pace));
		} else {
			yaw += turnSpeed * Math.PI / 180 * dt * pace;
			// the camera swings to and fro across the city: near things slide over far ones
			const wish = sway * Math.PI / 180 * Math.sin(flownFor * 2 * Math.PI / swayTime);
			lean += (wish - lean) * (1 - Math.exp(-dt * 1.5 * pace));
		}
		zoomBy(Math.exp(flySpeed * dt * pace), width / 2, height / 2);
	} else drift.x = drift.y = push.x = push.y = spin = 0;
	const rise = surface(camera.path.at(-1), camera.x, camera.y, camera.k) - camera.z;   // follow the roof below
	// like a soft spring: roof edges change the speed little by little, never at once
	climb += (rise * climbSoft - 2 * climb) * climbSoft * dt;
	if (Math.abs(rise) * focal() > 0.2 || Math.abs(climb) * focal() > 0.5) { camera.z += climb * dt; changed = true; } else climb = 0;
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

// ---------- mouse, touch and keys ----------

const fingers = new Map();
let press = null;       // a press that may turn out to be a click
let pinchEnd = -1e9;    // when the last pinch was let go
let looking = false;    // right button or Shift: look around instead of moving

function listen() {
	for (const type of ["pointerdown", "pointerup", "wheel", "keydown"]) addEventListener(type, wake, { capture: true, passive: true });
	// browsers also report a move when only the page under the pointer changed
	addEventListener("pointermove", e => { if (e.movementX || e.movementY) wake(); }, { capture: true, passive: true });
	main.addEventListener("contextmenu", e => e.preventDefault());
	main.addEventListener("wheel", e => {
		e.preventDefault();
		flying = false;   // scrolling or dragging takes over from the flight
		zoomRate = 5.5;
		const lines = (e.deltaMode === 1 ? 16 : 1) * wheelZoom;
		zoomLeft = constrain(zoomLeft - e.deltaY * lines * (e.ctrlKey ? 0.012 : 0.0025), -4, 4);
		zoomAt = { x: e.clientX, y: e.clientY };
	}, { passive: false });
	main.addEventListener("pointerdown", e => {
		main.setPointerCapture(e.pointerId);
		document.body.classList.add("used");   // the phone hint has done its job
		const gliding = e.pointerType === "touch" && (Math.abs(zoomLeft) > 0.05 || Math.hypot(slide.x, slide.y) > 5);   // then a tap only catches it
		looking = e.button === 2 || e.shiftKey;
		press = fingers.size || looking || e.button || gliding ? null : { x: e.clientX, y: e.clientY, wasFlying: flying };
		flying = false;
		fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		slide.x = slide.y = 0; slide.rate = dragFollow; zoomLeft = 0;
	});
	main.addEventListener("pointermove", e => {
		if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null;
		const f = fingers.get(e.pointerId);
		if (!f) return;
		const old = [...fingers.values()].map(p => ({ ...p })), dx = e.clientX - f.x, dy = e.clientY - f.y;
		f.x = e.clientX; f.y = e.clientY;
		if (fingers.size === 1) {
			if (performance.now() - pinchEnd < 250) return;   // two fingers never lift together: ignore the late one
			if (looking) { swing.yaw -= dx * 0.006; swing.lean -= dy * 0.005; } else { slide.x += dx; slide.y += dy; }
		} else if (fingers.size === 2) {
			const now = [...fingers.values()];
			const gap = p => Math.max(10, Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)), turn = p => Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
			let twist = turn(now) - turn(old);
			twist = Math.atan2(Math.sin(twist), Math.cos(twist));
			swing.yaw += twist;
			swing.lean -= dy / 2 * 0.005;   // both fingers up or down: lean
			moveBy(dx / 2, 0);
			zoomAt = { x: (now[0].x + now[1].x) / 2, y: (now[0].y + now[1].y) / 2 };
			zoomRate = 7;
			zoomLeft += Math.log(gap(now) / gap(old)) * pinchZoom;
		}
	});
	const lift = e => {
		const wasPinch = fingers.size === 2;
		if (!fingers.delete(e.pointerId)) return;
		if (wasPinch) {   // zoom on from here at the same speed, slowing down gently
			zoomLeft = constrain(zoomLeft * 7 / 1.8, -4, 4); zoomRate = 1.8;
			pinchEnd = performance.now();
		}
		if (fingers.size) return;
		slide.x *= dragFollow / glideStop; slide.y *= dragFollow / glideStop;
		slide.rate = glideStop;
	};
	main.addEventListener("pointerup", e => {
		if (press) flying = !press.wasFlying;   // a click stops the flight or starts it again
		press = null;
		lift(e);
	});
	main.addEventListener("pointercancel", e => { press = null; lift(e); });
	document.getElementById("fresh").onclick = () => newCity();
	addEventListener("resize", resize);
	addEventListener("keydown", e => {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		const key = e.key.toLowerCase();
		if (key === "s") save();
		if (key === "h") document.getElementById("bar").classList.toggle("gone");
		if (key === "n") newCity();
		if (key === "f") flying = !flying;
		if (key === "+" || key === "=" || key === "-") {
			zoomRate = 6; zoomLeft = key === "-" ? -0.7 : 0.7;
			zoomAt = { x: width / 2, y: height / 2 };
		}
		const arrow = { arrowleft: [-0.25, 0], arrowright: [0.25, 0], arrowup: [0, 0.12], arrowdown: [0, -0.12] }[key];
		if (arrow) { flying = false; swing.yaw += arrow[0]; swing.lean += arrow[1]; }
	});
}

function save() {
	render();
	canvas.toBlob(blob => {
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob); a.download = "endlessCity3D-" + citySeed + ".png"; a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 5000);
	});
}

startGpu().catch(e => { console.error(e); return false; }).then(ok => {
	if (!ok) { document.body.classList.add("still"); return; }
	resize();
	newCity();
	listen();
	setTimeout(() => document.body.classList.add("used"), 8000);
	flying = autoFly && !calmViewer.matches;
	if (flying && breathTime) { slant.y = lowest; }   // opens low, then rises
	requestAnimationFrame(frame);
});
