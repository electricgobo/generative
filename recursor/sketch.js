// ---- play with these, then save ----
// the mouse
const finest = 0.03;      // size of the pieces right under the pointer, as a share of the photo
const spread = 0.7;       // how fast pieces get bigger away from the pointer; lower = larger fine area
const reach = 0.14;       // how far from the pointer the photo opens at all, as a share of the photo
const tempo = 0.06;       // seconds between one split and the next, deeper one
const zoom = 3.5;         // how much pieces are magnified right under the pointer, 1 = not at all
const lens = 0.07;        // how far around the pointer they are magnified, as a share of the photo
const biggest = 0.35;     // no piece is magnified beyond this size, as a share of the photo
const zoomTime = 0.07;    // seconds the magnification takes to catch up; lower = snappier
const sway = 0.004;       // how far magnified pieces drift about, as a share of the photo, 0 = still
const swayTime = 4;       // seconds one drift back and forth takes, roughly
const tilt3d = 0.035;     // how much magnified pieces tilt as they drift, like loose cards, 0 = flat
const shadow = 0.3;       // how dark the shadow under magnified pieces is, 0 = none
const idle = 3;           // seconds without mouse movement until the slideshow carries on
// the slideshow
const blocks = 220;       // how many pieces the photo splits into by itself
const build = 7;          // seconds until it is fully split
const pause = 1.2;        // seconds the whole photo shows before the first split
const endless = true;     // true = merge back and go on to the next photo, false = stay split
const rest = 3;           // seconds a photo stays fully split
const mergeTime = 4;      // seconds until it is one piece again
const fadeTime = 0.8;     // seconds one photo takes to fade into the next
const apart = 0.05;       // how far two halves spring apart when they split
const damping = 18;       // how quickly they settle; lower = bounces longer
// both
const contrast = 2.6;     // how strongly detail decides the depth: 0 = ignore the photo, 4 = extreme
const variety = 0.12;     // how much chance mixes in: 0 = only the photo decides, 1 = mostly chance
const smallest = 0.007;   // the narrowest a piece can be, as a share of the photo
const stiffness = 520;    // higher = faster bounce
const gap = 2;            // space between pieces in pixels, 0 = touching
const share = 0.72;       // how much of the window the photo fills
const photoWidth = 1280;  // pixels to load; smaller appears faster, larger is sharper
// where photos come from: every photo is a random find for one of these words. Change them freely
const words = ["parking lot", "flea market", "supermarket", "garage", "motel", "garbage", "vending machine", "fast food",
	"construction site", "car wreck", "neon sign", "laundromat", "gas station", "shopping mall", "arcade", "junk"];
const search = "incategory:CC-Zero filemime:image/jpeg -incategory:Quality_images";  // CC0 only, without the prize-worthy ones
const paper = "#eceeea";
// ------------------------------------

let clock = 0;  // seconds, for the drift
let photo = new Image();
let whole = null;                      // the photo as one piece; every piece can open into two smaller ones
let pieces = [];                       // the pieces you see right now, biggest first
let planned = 0;                       // how many splits the slideshow makes
let due = 0;                           // how many of them should be open now
let pointer = { x: 0, y: 0, on: false, still: 0 };  // still = seconds since it last moved
let press = null;                      // where the button went down, to tell a click from a drag
let held = null;                       // the piece being dragged
let stage = "split";                   // split, rest, merge, whole, wait or mouse
let age = 0;                           // seconds since the stage began
let upcoming = null;                   // the next photo, loading ahead of time
let loading = false;
let oldView = null;                    // a picture of the previous photo while it fades out
let fadeAge = 0;

function setup() {
	const canvas = createCanvas(windowWidth, windowHeight).elt;
	newPhoto();
	canvas.addEventListener("pointerdown", e => {
		pointer = { x: e.clientX, y: e.clientY, on: true, still: 0 };
		press = { x: e.clientX, y: e.clientY };
		if (e.pointerType !== "touch") held = pieceAt(e.clientX, e.clientY);  // a finger only splits, it doesn't drag
		canvas.setPointerCapture(e.pointerId);
		loop();
	});
	canvas.addEventListener("pointermove", e => {
		if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) press = null;  // moved, so not a click
		if (pointer.on && photo.naturalWidth) {
			const f = frame(), dx = (e.clientX - pointer.x) / f.long, dy = (e.clientY - pointer.y) / f.long;
			if (held && !press) {
				held.restX += dx; held.restY += dy;
				held.dx += dx; held.dy += dy;
			}
		}
		pointer = { x: e.clientX, y: e.clientY, on: true, still: 0 };
		loop();
	});
	for (const end of ["pointerup", "pointercancel"]) canvas.addEventListener(end, e => {
		if (end === "pointerup" && press) newPhoto();
		press = held = null;
		if (e.pointerType === "touch") pointer.on = false;  // a lifted finger is gone, a mouse still hovers
		loop();
	});
	canvas.addEventListener("pointerleave", () => { pointer.on = false; loop(); });
	setTimeout(() => document.getElementById("hint").classList.add("gone"), 7000);
}

// shows the next photo and starts loading the one after it
async function newPhoto() {
	if (loading) return;
	loading = true;
	const next = await (upcoming || findPhoto());
	loading = false;
	show(next);
	upcoming = endless ? findPhoto() : null;
}

// asks Wikimedia Commons for random CC0 photos and loads the first usable one
async function findPhoto() {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			const found = await askCommons();
			const info = Object.values(found.query.pages).map(p => ({ title: p.title, ...p.imageinfo[0] }))
				.find(i => i.extmetadata.LicenseShortName?.value === "CC0" && i.mime === "image/jpeg"
					&& i.width >= 1000 && i.width * i.height < 25e6 && i.height < i.width * 1.6);  // skips tiny, huge and very tall ones
			const img = await loadPhoto(info.thumburl);
			const artist = new DOMParser().parseFromString(info.extmetadata.Artist?.value || "", "text/html").body.textContent.trim();
			return { img, title: info.title.replace(/^File:|\.\w+$/g, ""), artist, link: info.descriptionurl };
		} catch (e) {
			await new Promise(done => setTimeout(done, 800));  // Commons is sometimes busy
		}
	}
	// offline or Commons is down: use the photo stored in image.js
	return {
		img: await loadPhoto(photoData), title: "Val Thorens and Vallon du Lou from Pointe de la Masse", artist: "DimiTalen",
		link: "https://commons.wikimedia.org/wiki/File:Val_Thorens_and_Vallon_du_Lou_from_Pointe_de_la_Masse.jpg"
	};
}

function show({ img, title, artist, link }) {
	if (photo.naturalWidth) {
		const view = drawingContext.canvas;
		oldView = document.createElement("canvas");
		oldView.width = view.width; oldView.height = view.height;
		oldView.getContext("2d").drawImage(view, 0, 0);
		fadeAge = 0;
	}
	photo = img;
	pointer.still = idle;  // shows the new photo whole until the mouse moves again
	cut();
	const credit = document.getElementById("credit");
	credit.textContent = [title, artist, "CC0"].filter(Boolean).join(" · ");
	credit.href = link;
	loop();
}

function loadPhoto(url) {
	return new Promise((done, fail) => {
		const img = new Image();
		img.crossOrigin = "anonymous";  // needed so S can still save the canvas
		img.onload = () => done(img);
		img.onerror = fail;
		setTimeout(fail, 15000);
		img.src = url;
	});
}

// a script tag instead of fetch, so it also works when the page is double-clicked
function askCommons() {
	return new Promise((done, fail) => {
		const name = "commons" + Date.now();
		const tag = document.createElement("script");
		const end = act => value => { clearTimeout(timer); tag.remove(); window[name] = () => {}; act(value); };
		const timer = setTimeout(end(fail), 8000);
		window[name] = end(done);
		tag.onerror = end(fail);
		tag.src = "https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({
			action: "query", format: "json", callback: name, generator: "search", gsrsearch: search + " " + random(words),
			gsrnamespace: 6, gsrsort: "random", gsrlimit: 10,
			prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: photoWidth, _: Date.now()
		});
		document.head.append(tag);
	});
}

// starts the photo as one piece and plans the slideshow's splits: always the piece with the strongest urge next.
// Detail makes the urge stronger; a little luck makes every cut different
function cut() {
	held = null;
	if (!photo.detail) photo.detail = measureDetail(photo);
	whole = makePiece(0, 0, 1, 1);
	const parts = [whole];
	for (planned = 0; planned < blocks - 1; planned++) {
		const p = parts.filter(divide).sort((a, b) => b.urge - a.urge)[0];
		if (!p) break;
		p.order = planned;
		parts.splice(parts.indexOf(p), 1, ...p.halves);
	}
	pieces = [whole];
	stage = "split";
	due = age = 0;
}

// place and size are shares of the photo
function makePiece(x, y, w, h, luck = 0) {
	const W = photo.naturalWidth, H = photo.naturalHeight, d = photo.detail;
	const left = Math.round(x * d.w), top = Math.round(y * d.h);
	const sum = d.sum(left, top, Math.round((x + w) * d.w) - left, Math.round((y + h) * d.h) - top);  // how much detail is in it
	return {
		x, y, w, h, luck,
		urge: sum / (w * h) ** 0.25 * Math.exp(luck),            // how much it wants to split
		grain: constrain((sum / (w * h) / d.total) ** -0.4, 0.4, 5),  // the same under the mouse: busy spots go finer, calm ones stay big
		wide: w * W >= h * H,
		size: Math.max(w * W, h * H) / Math.max(W, H),
		weight: 0.8 + 1.5 * Math.sqrt(w * h),  // big pieces swing slower
		order: Infinity, open: false, halves: null, since: 0,
		dx: 0, dy: 0, vx: 0, vy: 0, restX: 0, restY: 0, scale: 1, phase: random(TWO_PI), pace: random(0.7, 1.3)
	};
}

// works out a piece's two halves, cut exactly through the middle of its longer side, so all cuts share one grid;
// returns false if it is too small
function divide(p) {
	if (p.halves) return true;
	if (p.size < smallest * 2) return false;
	const w = p.w / 2, h = p.h / 2;
	const tilt = random(0.4, 1) * random([-1, 1]) * variety;  // one half gets more luck, the other less
	const one = p.luck + tilt, two = p.luck - tilt;
	p.halves = p.wide
		? [makePiece(p.x, p.y, w, p.h, one), makePiece(p.x + w, p.y, w, p.h, two)]
		: [makePiece(p.x, p.y, p.w, h, one), makePiece(p.x, p.y + h, p.w, h, two)];
	return true;
}

// moves the photo through its life: split up, rest, merge again, make way for the next one.
// The mouse interrupts that. Returns false when there is nothing left to wait for
function live(seconds, f) {
	const next = name => { stage = name; age = 0; };
	age += seconds;
	pointer.still += seconds;
	if (stage !== "mouse" && stage !== "wait" && mouseBusy(f)) next("mouse");
	if (stage === "mouse") {
		due = 0;
		if (!mouseBusy(f)) next("split");
	} else if (stage === "split") {
		const progress = constrain((age - pause) / build, 0, 1);  // few splits at first, then faster and faster
		due = age < pause ? 0 : progress === 1 ? planned : Math.floor((planned + 1) ** progress);
		if (progress === 1) next("rest");
	} else if (stage === "rest") {
		if (!endless) return false;
		if (age >= rest) { straighten(); next("merge"); }
	} else if (stage === "merge") {
		const progress = Math.min(1, age / mergeTime);            // the same backwards
		due = progress === 1 ? 0 : Math.floor((planned + 1) ** (1 - progress));
		if (progress === 1 && !whole.open) next("whole");
	} else if (stage === "whole") {
		if (age >= pause) { next("wait"); newPhoto(); }
	} else return false;                                          // waiting for a slow photo, show() wakes it up
	return true;
}

// true while the mouse is moving on or near the photo, or dragging
function mouseBusy(f) {
	return !!held || (pointer.on && pointer.still < idle && farFrom(whole, f) < reach / 4);
}

// how far the pointer is from a piece's own place, as a share of the photo
function farFrom(p, f) {
	const b = place(p, f), x = pointer.x - f.x, y = pointer.y - f.y;
	return Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) / f.long;
}

// should this piece be split right now?
function wantsOpen(p, f) {
	if (stage !== "mouse") return p.order < due;
	const far = farFrom(p, f), limit = (finest + far * spread) * p.grain;
	return far < reach && p.size > (p.open ? limit * 0.8 : limit);  // open pieces hold on a little, so nothing flickers
}

// opens and closes pieces, one level at a time
function rearrange(seconds, f) {
	if (held) return;  // nothing changes under your hand
	let changed = false;
	const visit = p => {
		if (!p.open) {
			p.since += seconds;
			if (p.since >= tempo && wantsOpen(p, f) && divide(p)) { openUp(p); changed = true; }
			return;
		}
		const [a, b] = p.halves;
		const joinable = !a.open && !b.open && Math.min(a.since, b.since) >= tempo && !moved(a) && !moved(b);
		if (joinable && !wantsOpen(p, f)) { closeUp(p); changed = true; }
		else { visit(a); visit(b); }
	};
	visit(whole);
	if (changed) collect();
}

// a piece that was dragged away stays until it is sent home
function moved(p) {
	return p.restX !== 0 || p.restY !== 0;
}

function openUp(p) {
	p.open = true;
	p.halves.forEach((half, n) => {
		for (const k of ["dx", "dy", "vx", "vy", "restX", "restY", "scale"]) half[k] = p[k];  // starts with the same movement
		half.since = 0;
		half.open = false;
		kick(half, p.wide, n ? 1 : -1);
	});
}

function closeUp(p) {
	const [a, b] = p.halves;
	p.open = false;
	p.since = 0;
	for (const k of ["dx", "dy", "vx", "vy", "scale"]) p[k] = (a[k] + b[k]) / 2;
	p.restX = p.restY = 0;
	kick(p, p.wide, random([-0.5, 0.5]));  // a small jolt as they join
}

// pushes a piece along the direction it was split in
function kick(p, wide, amount) {
	if (stage === "mouse") return;  // only the slideshow bounces
	const long = Math.max(photo.naturalWidth, photo.naturalHeight);
	const size = wide ? p.w * photo.naturalWidth / long : p.h * photo.naturalHeight / long;
	const speed = amount * apart * (size + 0.02) * Math.sqrt(stiffness / p.weight);
	if (wide) p.vx += speed; else p.vy += speed;
}

// lists the pieces you can see
function collect() {
	pieces = [];
	const visit = p => { if (p.open) p.halves.forEach(visit); else pieces.push(p); };
	visit(whole);
	pieces.sort((a, b) => b.w * b.h - a.w * a.h);
}

// finds edges and texture in a small copy of the photo; sum(x, y, w, h) adds up the detail in an area
function measureDetail(img) {
	const s = 400 / Math.max(img.naturalWidth, img.naturalHeight);
	const w = Math.max(2, Math.round(img.naturalWidth * s)), h = Math.max(2, Math.round(img.naturalHeight * s));
	const small = document.createElement("canvas");
	small.width = w; small.height = h;
	const pen = small.getContext("2d");
	pen.imageSmoothingQuality = "high";
	pen.drawImage(img, 0, 0, w, h);
	const data = pen.getImageData(0, 0, w, h).data, edges = new Float64Array(w * h);
	let mean = 0;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const here = (y * w + x) * 4, right = (y * w + Math.min(x + 1, w - 1)) * 4, below = (Math.min(y + 1, h - 1) * w + x) * 4;
		let change = 0;
		for (let c = 0; c < 3; c++) change += Math.abs(data[here + c] - data[right + c]) + Math.abs(data[here + c] - data[below + c]);
		mean += (edges[y * w + x] = change) / (w * h);
	}
	// running totals, so any area can be added up at once
	const totals = new Float64Array((w + 1) * (h + 1));
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const amount = (0.03 + edges[y * w + x] / (mean || 1)) ** contrast;
		totals[(y + 1) * (w + 1) + x + 1] = amount + totals[y * (w + 1) + x + 1] + totals[(y + 1) * (w + 1) + x] - totals[y * (w + 1) + x];
	}
	const t = (x, y) => totals[y * (w + 1) + x];
	return { w, h, total: t(w, h), sum: (x, y, sw, sh) => t(x + sw, y + sh) - t(x, y + sh) - t(x + sw, y) + t(x, y) };
}

// where the photo sits in the window; long = its longer side, space = the gap, thinner on small screens
function frame() {
	const s = Math.min(width * share / photo.naturalWidth, height * share / photo.naturalHeight);
	const w = photo.naturalWidth * s, h = photo.naturalHeight * s;
	return { w, h, s, long: Math.max(w, h), space: Math.min(gap, Math.max(w, h) * 0.003), x: (width - w) / 2, y: (height - h) / 2 };
}

// a piece's own place inside the photo in pixels, before it moves
function place(p, f) {
	return { x: p.x * f.w + f.space / 2, y: p.y * f.h + f.space / 2, w: Math.max(1, p.w * f.w - f.space), h: Math.max(1, p.h * f.h - f.space) };
}

// where a piece is drawn right now, in window pixels: its place, its movement, and the magnification around the pointer
function drawnAt(p, f) {
	const b = place(p, f), x = f.x + b.x + p.dx * f.long, y = f.y + b.y + p.dy * f.long;
	const drift = p === held ? 0 : sway * f.long * (p.scale - 1) / Math.max(zoom - 1, 0.01);
	const turn = clock / swayTime * TWO_PI * p.pace + p.phase;  // every piece drifts at its own pace
	return { x: pointer.x + (x - pointer.x) * p.scale + Math.sin(turn) * drift, y: pointer.y + (y - pointer.y) * p.scale + Math.cos(turn * 0.8) * drift, w: b.w * p.scale, h: b.h * p.scale, turn };
}

// how much a piece should be magnified: most under the pointer, fading out around it
function magnified(p, f) {
	if (stage !== "mouse" || !pointer.on) return 1;
	const b = place(p, f), x = pointer.x - f.x - p.dx * f.long, y = pointer.y - f.y - p.dy * f.long;
	const far = Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) / f.long;
	const most = constrain(biggest / p.size, 1, zoom);
	return 1 + (most - 1) * Math.exp(-((far / lens) ** 2));
}

// small pieces lie on top of big ones, magnified ones above those, the dragged one on top of all
function stacked() {
	const list = pieces.some(p => p.scale > 1) ? [...pieces].sort((a, b) => a.scale - b.scale) : pieces;
	return held ? [...list.filter(p => p !== held), held] : list;
}

function pieceAt(px, py) {
	if (!photo.naturalWidth) return null;
	const f = frame(), edge = f.space / 2;
	return [...stacked()].reverse().find(p => {
		const b = drawnAt(p, f);
		return px >= b.x - edge && py >= b.y - edge && px <= b.x + b.w + edge && py <= b.y + b.h + edge;
	}) || pieces.find(p => farFrom(p, f) < 0.002) || null;  // in a gap: the piece that belongs there
}

// moves every piece on its spring and eases its magnification; returns false once all of them are still
function bounce(seconds, f) {
	let moving = false;
	clock += seconds;
	const steps = Math.max(1, Math.round(seconds / 0.004)), dt = 0.004;
	const catchUp = 1 - Math.exp(-seconds / zoomTime);
	for (const p of pieces) {
		const goal = magnified(p, f);
		p.scale += (goal - p.scale) * catchUp;
		if (Math.abs(goal - p.scale) < 0.002) p.scale = goal;
		else moving = true;
		if (sway && p.scale > 1) moving = true;  // keeps drifting
		for (let i = 0; i < steps; i++) {
			p.vx += ((p.restX - p.dx) * stiffness - p.vx * damping) / p.weight * dt;
			p.vy += ((p.restY - p.dy) * stiffness - p.vy * damping) / p.weight * dt;
			p.dx += p.vx * dt;
			p.dy += p.vy * dt;
		}
		if (Math.hypot(p.vx, p.vy) > 0.002 || Math.hypot(p.restX - p.dx, p.restY - p.dy) > 0.0005) moving = true;
		else { p.dx = p.restX; p.dy = p.restY; p.vx = p.vy = 0; }
	}
	return moving;
}

function draw() {
	background(paper);
	if (!photo.naturalWidth) { noLoop(); return; }
	const f = frame(), seconds = Math.min(deltaTime, 50) / 1000;
	const busy = live(seconds, f);
	rearrange(seconds, f);
	const moving = bounce(seconds, f);
	if (!busy && !moving && !oldView) noLoop();  // rests until something changes
	noStroke();
	fill(paper);
	for (const p of stacked()) {
		const b = place(p, f), at = drawnAt(p, f);
		const lift = constrain((p.scale - 1) / Math.max(zoom - 1, 0.01), 0, 1), c = drawingContext;  // 0 = lies flat, 1 = closest to you
		c.save();
		if (lift > 0) {
			const lean = p === held ? 0 : tilt3d * lift, midX = at.x + at.w / 2, midY = at.y + at.h / 2;
			c.translate(midX, midY);
			c.transform(1 - lean * (1 + Math.sin(at.turn)) / 2, lean * Math.sin(at.turn * 0.9), lean * Math.cos(at.turn * 0.7), 1 - lean * (1 + Math.cos(at.turn)) / 2, 0, 0);
			c.translate(-midX, -midY);
			c.shadowColor = `rgba(20, 28, 24, ${shadow * lift})`;
			c.shadowBlur = 16 * lift * pixelDensity();
			c.shadowOffsetY = 6 * lift * pixelDensity();
		}
		if (p.dx || p.dy || lift > 0) c.fillRect(at.x - f.space, at.y - f.space, at.w + f.space * 2, at.h + f.space * 2);  // keeps the gap visible on top of other pieces
		c.shadowColor = "transparent";
		c.drawImage(photo, b.x / f.s, b.y / f.s, b.w / f.s, b.h / f.s, at.x, at.y, at.w, at.h);
		c.restore();
	}
	if (oldView) {
		fadeAge += seconds;
		drawingContext.globalAlpha = Math.max(0, 1 - fadeAge / fadeTime);
		drawingContext.drawImage(oldView, 0, 0, width, height);
		drawingContext.globalAlpha = 1;
		if (fadeAge >= fadeTime) oldView = null;
	}
}

// sends dragged pieces back home
function straighten() {
	for (const p of pieces) p.restX = p.restY = 0;
	loop();
}

function keyPressed() {
	const k = key.toLowerCase();
	if (k === "s") saveCanvas("recursor", "png");
	if (!photo.naturalWidth) return;
	if (k === "n") newPhoto();
	if (k === "c") { cut(); loop(); }
	if (k === "r") straighten();
}

function windowResized() {
	resizeCanvas(windowWidth, windowHeight);
	loop();
}
