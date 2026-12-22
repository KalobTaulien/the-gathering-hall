import * as THREE from 'three';

// Procedural grain images for the hall's floors and walls. The geometry is modelled in Blender
// (blender/make_architecture.py); these canvases supply the fine detail that would be wasteful to
// model: the mottling of stone, the grain of oak boards and the faint unevenness of plaster.

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth value noise on a lattice that repeats every `period` cells, so a texture can tile.
function noiseField(seed, period) {
  const rand = random(seed);
  const lattice = Float32Array.from({ length: period * period }, () => rand());
  const at = (ix, iy) =>
    lattice[(((iy % period) + period) % period) * period + (((ix % period) + period) % period)];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const ix = Math.floor(x),
      iy = Math.floor(y);
    const fx = smooth(x - ix),
      fy = smooth(y - iy);
    const top = at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx;
    const bottom = at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

function paint(size, shade, { seed = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const rand = random(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = Math.max(0, Math.min(255, shade(x / size, y / size, rand)));
      const i = (y * size + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, ctx };
}

function toTexture(canvas, { repeat = false, color = true } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

// Limestone: soft clouds of tone, fine pitting and a few hairline veins. Each floor tile samples
// its own window of this image, so no two tiles look the same.
export function makeStoneTexture(size = 1024) {
  const cloud = noiseField(11, 8);
  const fine = noiseField(12, 64);
  const { canvas, ctx } = paint(
    size,
    (u, v, rand) => {
      const tone = cloud(u * 8, v * 8) * 0.65 + cloud(u * 24, v * 24) * 0.35;
      const grain = fine(u * 64, v * 64);
      const speck = rand() > 0.992 ? -22 : 0;
      return 226 + tone * 22 + grain * 7 + speck;
    },
    { seed: 3 },
  );
  const rand = random(7);
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    let x = rand() * size,
      y = rand() * size,
      angle = rand() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 14; step++) {
      angle += (rand() - 0.5) * 0.9;
      x += Math.cos(angle) * 26;
      y += Math.sin(angle) * 26;
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `rgba(120, 108, 86, ${0.05 + rand() * 0.07})`;
    ctx.lineWidth = 0.8 + rand() * 1.6;
    ctx.stroke();
  }
  return toTexture(canvas);
}

// Oak: long streaks of grain that run along the board, a slow change of tone across it and the
// odd knot. The image runs along u, so boards laid along x pick up the grain lengthways.
export function makeWoodTexture(size = 1024) {
  const long = noiseField(21, 4);
  const streak = noiseField(22, 64);
  const { canvas, ctx } = paint(
    size,
    (u, v) => {
      const band = long(u * 2, v * 4);
      const grain = streak(u * 3, v * 64) * 0.7 + streak(u * 9 + 7, v * 128) * 0.3;
      return 220 + band * 20 + grain * 24 - 8;
    },
    { seed: 5 },
  );
  const rand = random(9);
  for (let i = 0; i < 18; i++) {
    const x = rand() * size,
      y = rand() * size,
      r = 5 + rand() * 9;
    for (let ring = 3; ring > 0; ring--) {
      ctx.beginPath();
      ctx.ellipse(x, y, r * ring * 1.9, r * ring * 0.5, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(80, 55, 30, ${0.08 + 0.05 * (3 - ring)})`;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  return toTexture(canvas);
}

// Plaster: very faint cloudiness and trowel marks. Tiles seamlessly, and doubles as a bump map.
export function makePlasterTexture(size = 512) {
  const cloud = noiseField(31, 4);
  const fine = noiseField(32, 32);
  const { canvas } = paint(
    size,
    (u, v) => 236 + cloud(u * 4, v * 4) * 14 + fine(u * 32, v * 32) * 5,
    { seed: 6 },
  );
  return {
    map: toTexture(canvas, { repeat: true }),
    bump: toTexture(canvas, { repeat: true, color: false }),
  };
}

// A BoxGeometry has the same 0..1 UVs on every face. Rescale them so one repeat of the texture
// covers `tileSize` metres, whatever the box's size, and the plaster does not stretch.
export function scaleBoxUVs(geometry, width, height, depth, tileSize) {
  const uv = geometry.attributes.uv;
  // Face order in BoxGeometry: +x, -x, +y, -y, +z, -z (four vertices each).
  const spans = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ];
  spans.forEach(([u, v], face) => {
    for (let i = 0; i < 4; i++) {
      const index = face * 4 + i;
      uv.setXY(index, (uv.getX(index) * u) / tileSize, (uv.getY(index) * v) / tileSize);
    }
  });
  uv.needsUpdate = true;
}
