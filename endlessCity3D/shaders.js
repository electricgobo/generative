// Everything on screen is a four-cornered face in one flat colour: walls, roofs, roads and
// ribbons. Shadows are flat too: a spot either sees the sun or it doesn't.
const wgsl = /* wgsl */`
struct View { eye: vec4f, right: vec4f, up: vec4f, ahead: vec4f, marker: vec4f,
	fall: vec4f,     // how far a height of 1 throws its shadow (xy), size of the shadow map on the ground (zw)
	light: vec4f,    // towards the sun (xy), pixels of the shadow map, do lines cast shadows
	tint: vec4f,     // shadow on light colours, shadow on black, shadows on or off
	axes: vec4f,     // screen right and screen up on the ground
};   // right.w and up.w hold the lens, ahead.w = 1 for isometric, marker.w = outline width
@group(0) @binding(0) var<uniform> view: View;
@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var shadowSampler: sampler_comparison;

struct Face {
	@location(0) ab: vec4f, @location(1) cd: vec4f,
	@location(2) z: vec2f,          // bottom, top
	@location(3) colour: vec4f, @location(4) ink: vec4f,
	@location(5) style: vec2f,      // kind of facade plus a seed (-1 = plain), windows across * 4096 + up. -3 = winding line
};
struct Out {
	@builtin(position) position: vec4f,
	@location(0) uv: vec2f,
	@location(1) @interpolate(flat) colour: vec4f, @location(2) @interpolate(flat) ink: vec4f,
	@location(3) @interpolate(flat) windows: vec2f, @location(4) @interpolate(flat) style: f32,
	@location(5) at: vec3f, @location(6) @interpolate(flat) normal: vec2f,
};

@vertex fn faceVertex(f: Face, @builtin(vertex_index) n: u32) -> Out {
	var steps = array(0u, 1u, 2u, 0u, 2u, 3u);
	let i = steps[n];
	var p = array(f.ab.xy, f.ab.zw, f.cd.xy, f.cd.zw);
	let r = vec3f(p[i], select(f.z.x, f.z.y, i > 1u)) - view.eye.xyz;
	let depth = dot(r, view.ahead.xyz);
	let close = 0.03; let distant = 60.0;
	var o: Out;
	o.position = vec4f(dot(r, view.right.xyz) * view.right.w, dot(r, view.up.xyz) * view.up.w, distant / (distant - close) * (depth - close), depth);
	if (view.ahead.w > 0.5) { o.position = vec4f(o.position.xy, (depth + 13.0) / 28.0, 1); }   // no perspective
	o.uv = vec2f(f32(i == 1u || i == 2u), f32(i > 1u));
	o.at = r + view.eye.xyz;
	let along = f.ab.zw - f.ab.xy;
	o.normal = vec2f(along.y, -along.x) / max(length(along), 1e-9);
	o.colour = f.colour; o.ink = f.ink; o.style = f.style.x;
	o.windows = vec2f(floor(f.style.y / 4096.0), f.style.y % 4096.0);
	return o;
}

// Looking down along the sunbeams, everything on one beam falls on the same spot of the map,
// and the map keeps the highest point there. Whatever lies lower is in shadow.
fn onMap(p: vec3f) -> vec3f {
	let q = p.xy - view.fall.xy * p.z;
	return vec3f(dot(q, view.axes.xy) * view.fall.z, dot(q, view.axes.zw) * view.fall.w, 0.5 - p.z / 8.0);
}
@vertex fn shadowVertex(f: Face, @builtin(vertex_index) n: u32) -> @builtin(position) vec4f {
	var steps = array(0u, 1u, 2u, 0u, 2u, 3u);
	let i = steps[n];
	var p = array(f.ab.xy, f.ab.zw, f.cd.xy, f.cd.zw);
	if (f.style.x < -2.5 && view.light.w < 0.5) { return vec4f(0, 0, 2, 1); }
	return vec4f(onMap(vec3f(p[i], select(f.z.x, f.z.y, i > 1u))), 1);
}
// 1 = in the sun, 0 = in shadow
fn sunlit(at: vec3f, normal: vec2f, style: f32) -> f32 {
	if (view.tint.z < 0.5 || style < -2.5) { return 1.0; }
	var p = at + vec3f(0, 0, 0.0004);
	if (style >= 0.0) {
		let facing = dot(normal, view.light.xy);
		if (facing <= 0.001) { return 1.0; }                 // walls on the far side have their own dark tone
		p += vec3f(normal * 0.0025, 0.0015);
	}
	let m = onMap(p);
	if (max(abs(m.x), abs(m.y)) > 0.995) { return 1.0; }
	var sum = 0.0;
	for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
		sum += textureSampleCompareLevel(shadowMap, shadowSampler, vec2f(m.x, -m.y) * 0.5 + 0.5 + vec2f(f32(x), f32(y)) / view.light.z, m.z);
	} }
	return sum / 9.0;
}
fn shade(c: vec3f, sun: f32, wall: bool) -> vec3f {
	let isBlack = max(c.r, max(c.g, c.b)) < 0.36;
	var dim = c * view.tint.x;
	if (isBlack) { dim = select(vec3f(view.tint.y), c * 0.25, wall); }
	return mix(dim, c, sun);
}

fn hash(p: vec2f, s: f32) -> f32 {
	var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973) + s);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
// how much of this pixel lies within half a width w around the middle of a cell
fn band(c: f32, w: f32, px: f32) -> f32 { return clamp((w - abs(c - 0.5)) / max(px, 1e-5) + 0.5, 0.0, 1.0); }

@fragment fn faceColour(o: Out) -> @location(0) vec4f {
	let cell = o.uv * o.windows;
	let px = fwidth(cell);
	let fine = fwidth(o.uv);
	let wall = o.style >= 0.0;
	let sun = sunlit(o.at, o.normal, o.style);
	let ink = shade(o.ink.rgb, sun, wall);
	var base = shade(o.colour.rgb, sun, wall);
	if (o.style >= 0.0 && view.marker.w > 0.0) {
		// a hairline along the roof and the corners, gone before walls get too small for it
		let e = vec2f(min(o.uv.x, 1.0 - o.uv.x), 1.0 - o.uv.y) / max(fine, vec2f(1e-6));
		let line = clamp(view.marker.w * vec2f(0.5, 1.0) + 0.5 - e, vec2f(0), vec2f(1)) * (1.0 - smoothstep(vec2f(0.03), vec2f(0.08), fine));
		base = mix(base, ink, max(line.x, line.y));
	}
	if (o.style < 1.0) { return vec4f(base, 1); }
	var size = vec2f(0.24, 0.27);                          // punched windows
	if (o.style >= 3.0) { size = vec2f(0.2, 2.0); }        // tall fins
	else if (o.style >= 2.0) { size = vec2f(2.0, 0.2); }   // long bands
	let c = fract(cell);
	// windows too small to draw cleanly leave the wall plain, never grey
	let cover = band(c.x, size.x, px.x) * band(c.y, size.y, px.y) * o.ink.a * (1.0 - smoothstep(0.15, 0.4, max(px.x, px.y)));
	let lit = f32(o.style < 2.0 && hash(floor(cell), fract(o.style)) < 0.035);
	return vec4f(mix(base, mix(ink, view.marker.rgb, lit), cover), 1);
}
`;
