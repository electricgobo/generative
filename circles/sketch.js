// ---- play with these, then save ----
const rings = 46;         // how many lines
const wobble = 0.05;      // how uneven they are, 0 = perfect circles
const calm = 0.12;        // how fast they breathe
const reach = 0.38;       // how far the pointer reaches, as a share of the drawing
const swell = 1.7;        // how much lines spread there, best below 2.2 or they cross
const paper = "#eceeea";
const ink = "#1c211e";
const accent = "#e5391f"; // one ring gets this colour
// ------------------------------------

let accentRing, seed;
let pointer = { x: 0, y: 0, strength: 0 };

function setup() {
	createCanvas(windowWidth, windowHeight);
	noFill();
	noiseDetail(2, 0.35);  // soft curves, no jitter
	newDrawing();
	setTimeout(() => document.getElementById("hint").classList.add("gone"), 7000);
}

function newDrawing() {
	seed = floor(random(1e6));
	noiseSeed(seed);
	accentRing = floor(random(rings * 0.25, rings * 0.9));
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

	for (let i = 1; i <= rings; i++) {
		const radius = size * i / rings;
		stroke(i === accentRing ? accent : ink);
		strokeWeight(i === accentRing ? 2.5 : 1);
		ring(radius, i, size, time);
	}
}

function ring(radius, i, size, time) {
	const steps = 360;
	beginShape();
	for (let s = 0; s < steps; s++) {
		const angle = TWO_PI * s / steps;
		const cx = cos(angle), cy = sin(angle);
		// noise is read along a circle, so the end of the line meets its start
		const uneven = noise(cx * 0.9 + 10, cy * 0.9 + 10, i * 0.045 + time) - 0.5;
		const r = radius + uneven * size * wobble * 2 * (radius / size) * 4;
		let x = cx * r, y = cy * r;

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
	newDrawing();
}

function keyPressed() {
	if (key === "s") saveCanvas("circles-" + seed, "png");
}

function windowResized() {
	resizeCanvas(windowWidth, windowHeight);
}
