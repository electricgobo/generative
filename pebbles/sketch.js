// ---- play with these, then save ----
const rings = 46;         // how many lines in the first blob, smaller ones get fewer
const fewest = 3;         // a click draws at least this many blobs...
const most = 14;          // ...and at most this many
const smallest = 0.08;    // the smallest blob, as a share of the biggest
const gap = 0.05;         // space between blobs, 0 = touching
const grow = 1.4;         // seconds a new drawing takes to open up
const wobble = 0.05;      // how uneven they are, 0 = perfect circles
const calm = 0.12;        // how fast they breathe
const reach = 0.38;       // how far the pointer reaches, as a share of the drawing
const swell = 1.7;        // how much lines spread there, best below 2.2 or they cross
const paper = "#eceeea";
const ink = "#1c211e";
const accent = "#e5391f"; // one ring in the whole drawing gets this colour
// ------------------------------------

let blobs, seed, born;
let first = true;         // the opening drawing is a single blob
let pointer = { x: 0, y: 0, strength: 0 };

function setup() {
	createCanvas(windowWidth, windowHeight);
	noiseDetail(2, 0.35);  // soft curves, no jitter
	newDrawing();
	setTimeout(() => document.getElementById("hint").classList.add("gone"), 7000);
}

function newDrawing() {
	seed = Math.floor(Math.random() * 1e6);
	born = millis();
	compose();
}

// decides where the blobs sit; the same seed and window shape give the same drawing
function compose() {
	randomSeed(seed);
	noiseSeed(seed);
	const size = min(width, height) * 0.42;
	blobs = [{ x: 0, y: 0, r: 1 }];
	if (!first) addNeighbours(floor(random(fewest, most + 1)));

	// turn the group whichever way fills the window best, with a margin
	let view = { fit: 0 };
	for (let turn = 0; turn < PI; turn += PI / 24) {
		const xs = blobs.map(b => b.x * cos(turn) - b.y * sin(turn));
		const ys = blobs.map(b => b.x * sin(turn) + b.y * cos(turn));
		const left = min(xs.map((x, n) => x - blobs[n].r)), right = max(xs.map((x, n) => x + blobs[n].r));
		const top = min(ys.map((y, n) => y - blobs[n].r)), bottom = max(ys.map((y, n) => y + blobs[n].r));
		const fit = min(width * 0.84 / (right - left), height * 0.84 / (bottom - top));
		if (fit > view.fit) view = { fit, xs, ys, x: (left + right) / 2, y: (top + bottom) / 2 };
	}
	blobs.forEach((b, n) => {
		b.x = (view.xs[n] - view.x) * view.fit;
		b.y = (view.ys[n] - view.y) * view.fit;
		b.r *= view.fit;
		b.rings = max(4, round(rings * b.r / size));  // same line spacing everywhere
		b.shape = n * 7.3;                            // each blob gets its own outline
		b.accent = 0;
	});
	const chosen = random(blobs.filter(b => b.rings >= 8));  // not lost in a tiny one
	chosen.accent = max(1, floor(random(chosen.rings * 0.25, chosen.rings * 0.9)));
}

// each new blob settles into a corner between two that are already there
function addNeighbours(count) {
	const wide = sqrt(width / height);
	// every drawing has its own mix of sizes and its own spot to gather around
	const mix = random(0.6, 3.5);
	const turn = random(TWO_PI), away = random(0.3, 1.5);
	const spot = { x: cos(turn) * away * wide, y: sin(turn) * away / wide };
	const sizes = [];
	for (let n = 1; n < count; n++) sizes.push(lerp(smallest, 0.85, pow(random(), mix)));
	sizes.sort((a, b) => b - a);
	for (const r of sizes) {
		const places = [];
		if (blobs.length === 1) {
			const d = 1 + r + gap;
			places.push({ x: cos(turn) * d, y: sin(turn) * d, r });
		}
		for (const a of blobs) for (const b of blobs) {
			if (a !== b) places.push(corner(a, b, r));
		}
		let best = null, bestScore = Infinity;
		for (const p of places) {
			if (!p || blobs.some(b => dist(p.x, p.y, b.x, b.y) < b.r + r + gap * 0.99)) continue;
			const score = dist(spot.x / wide, spot.y * wide, p.x / wide, p.y * wide);
			if (score < bestScore) { best = p; bestScore = score; }
		}
		if (best) blobs.push(best);
	}
}

// where a blob of size r touches both a and b, or nothing if they are too far apart
function corner(a, b, r) {
	const da = a.r + r + gap, db = b.r + r + gap, d = dist(a.x, a.y, b.x, b.y);
	if (d > da + db) return null;
	const along = (da * da - db * db + d * d) / (2 * d);
	const side = sqrt(max(0, da * da - along * along));
	const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
	return { x: a.x + ux * along - uy * side, y: a.y + uy * along + ux * side, r };
}

function draw() {
	background(paper);
	translate(width / 2, height / 2);

	const size = min(width, height) * 0.42;
	const time = millis() / 1000 * calm;

	// the pointer's push eases in, so nothing jumps
	const moved = mouseX !== 0 || mouseY !== 0;
	pointer.x = lerp(pointer.x, mouseX - width / 2, 0.12);
	pointer.y = lerp(pointer.y, mouseY - height / 2, 0.12);
	pointer.strength = lerp(pointer.strength, moved ? 1 : 0, 0.05);

	const age = (millis() - born) / 1000 / grow;
	blobs.forEach((blob, n) => {
		// blobs open one after the other, fast at first and then settling
		const open = first ? 1 : 1 - pow(1 - constrain(age * 1.6 - 0.6 * n / blobs.length, 0, 1), 4);
		if (open === 0) return;
		for (let i = blob.rings; i >= 1; i--) {
			const red = i === blob.accent;
			// the outer line is filled with paper, so blobs that meet never tangle
			if (i === blob.rings) fill(paper); else noFill();
			stroke(red ? accent : ink);
			strokeWeight(red ? 2.5 : 1);
			ring(blob, blob.r * open * i / blob.rings, i, size, time);
		}
	});
}

function ring(blob, radius, i, size, time) {
	const steps = ceil(constrain(360 * blob.r / size, 90, 360));
	beginShape();
	for (let s = 0; s < steps; s++) {
		const angle = TWO_PI * s / steps;
		const cx = cos(angle), cy = sin(angle);
		// noise is read along a circle, so the end of the line meets its start
		const uneven = noise(cx * 0.9 + 10 + blob.shape, cy * 0.9 + 10, i * 0.045 + time) - 0.5;
		const r = radius * (1 + uneven * wobble * 8);
		let x = blob.x + cx * r, y = blob.y + cy * r;

		// lines spread apart around the pointer, like under a lens
		const dx = x - pointer.x, dy = y - pointer.y;
		const push = swell * exp(-(dx * dx + dy * dy) / sq(size * reach)) * pointer.strength;
		x += dx * push;
		y += dy * push;
		vertex(x, y);
	}
	endShape(CLOSE);
}

function mousePressed() {
	first = false;
	newDrawing();
}

function keyPressed() {
	if (key === "s") saveCanvas("pebbles-" + seed, "png");
}

function windowResized() {
	resizeCanvas(windowWidth, windowHeight);
	compose();
}
