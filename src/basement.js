import * as THREE from 'three';
import {
  BACK_ROW,
  BASEMENT_Y,
  JUNCTION,
  ROWS,
  SEATS,
  seatXs,
  LOCKED_DOORS,
  GALLERY_END,
} from '../shared/basement.js';
import { SHIRT_COLORS } from '../shared/avatar.js';
import { POSTERS, posterImage } from './gallery.js';

const pi = Math.PI;

// A single grouted surface per floor section, including the landing and dais.
// The borders are drawn into the tiles so there's no overlay to flicker.
export function tileFloor(parent, w, d, x, y, z, border = false) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * 80);
  canvas.height = Math.round(d * 80);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#6e665c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cols = Math.max(1, Math.round(w / 0.57)),
    rows = Math.max(1, Math.round(d / 0.57));
  const u = canvas.width / cols,
    v = canvas.height / rows;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const edge = border && (i === 0 || i === cols - 1);
      ctx.fillStyle = edge
        ? '#637875'
        : ['#c2b6a4', '#cdbfac', '#c6bcab', '#c1b7a9'][(i * 17 + j * 3 + i * j) % 4];
      ctx.fillRect(i * u + 0.55, j * v + 0.55, u - 1.1, v - 1.1);
      ctx.strokeStyle = '#fff8da65';
      ctx.strokeRect(i * u + 1, j * v + 1, u - 2, v - 2);
      if (edge) {
        ctx.fillStyle = '#b89b63';
        ctx.beginPath();
        const a = (i + 0.5) * u,
          b = (j + 0.5) * v;
        ctx.moveTo(a - 6, b);
        ctx.lineTo(a, b - 6);
        ctx.lineTo(a + 6, b);
        ctx.lineTo(a, b + 6);
        ctx.fill();
      }
    }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ map, roughness: 0.47 }),
  );
  floor.position.set(x, y, z);
  floor.rotation.x = -pi / 2;
  floor.receiveShadow = true;
  parent.add(floor);
}

export function buildBasement({
  scene,
  box,
  mat,
  textPanel,
  addModel,
  addInstances,
  makeFigure,
  woodGrain,
}) {
  const root = new THREE.Group();
  root.position.set(JUNCTION.x, BASEMENT_Y, JUNCTION.z);
  root.rotation.y = pi / 2;
  scene.add(root);
  const targets = [];
  const oak = mat('#995e3f', { map: woodGrain }),
    rim = mat('#593728', { map: woodGrain }),
    green = mat('#224d4a'),
    blue = mat('#263f4d'),
    cream = mat('#dcccb2'),
    gold = mat('#dbad60', { metalness: 0.36 }),
    black = mat('#272621');
  const lamp = new THREE.MeshBasicMaterial({ color: '#fff1cb' });
  const hit = new THREE.MeshBasicMaterial({ visible: false });
  const group = (parent, x, y, z, yaw = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    parent.add(g);
    return g;
  };
  const plank = (...args) => box(root, ...args);
  function frame(parent, w, h, x, y, z, material) {
    box(parent, w + 0.13, h + 0.13, 0.068, x, y, z, rim);
    box(parent, w + 0.052, h + 0.052, 0.023, x, y, z + 0.04, gold);
    return box(parent, w, h, 0.017, x, y, z + 0.057, material);
  }
  function sign(parent, title, sub, w, h, x, y, z, color = '#183b39') {
    frame(parent, w, h, x, y, z, green);
    textPanel(parent, title, sub, w, h, x, y, z + 0.07, 0, {
      fontSize: Math.round((h / w) * (sub ? 395 : 600)),
      background: color,
      color: '#fff2d7',
      subColor: '#ffcf80',
      subFontSize: Math.round((h / w) * 155),
    });
  }
  function cylinder(parent, r, h, x, y, z, material) {
    const obj = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32), material);
    obj.position.set(x, y, z);
    parent.add(obj);
    return obj;
  }
  function fixture(x, z, height, drop) {
    cylinder(root, 0.13, 0.05, x, height - 0.03, z, black);
    cylinder(root, 0.016, drop, x, height - drop / 2 - 0.035, z, gold);
    const y = height - drop - 0.08;
    cylinder(root, 0.39, 0.18, x, y, z, green);
    cylinder(root, 0.398, 0.023, x, y - 0.083, z, gold);
    cylinder(root, 0.36, 0.052, x, y - 0.114, z, lamp);
  }
  function light(x, y, z, power, radius) {
    const l = new THREE.PointLight('#ffdda3', power, radius, 1.65);
    l.position.set(x, y, z);
    root.add(l);
  }

  // The landing is cut into the left gallery wall. The stairs supply the casing.
  tileFloor(root, 4.5, 29, 0, 0, 12.5, true);
  tileFloor(root, 0.15, 2.1, 2.325, 0, 0);
  plank(4.7, 0.16, 29.06, 0, 3.99, 12.5, cream);
  function wall(side, from, to) {
    const z = (from + to) / 2,
      d = to - from;
    plank(0.18, 3.94, d, side * 2.34, 1.97, z, cream);
    // Terminate each moulding at a distinct depth inside the end posts.
    plank(0.054, 0.87, d - 0.014, side * 2.23, 0.435, z, blue);
    plank(0.086, 0.052, d - 0.024, side * 2.209, 0.883, z, oak);
    plank(0.086, 0.115, d - 0.032, side * 2.209, 0.058, z, rim);
    plank(0.14, 0.15, d - 0.042, side * 2.19, 3.81, z, oak);
    for (let t = from + 0.5; t < to - 0.04; t += 1.1)
      plank(0.028, 0.76, 0.055, side * 2.195, 0.495, t, green);
  }
  wall(-1, -2, GALLERY_END);
  wall(1, -2, -1.511);
  wall(1, 1.511, GALLERY_END);
  for (const s of [-1, 1]) {
    plank(0.204, 3.9, 0.112, 2.185, 1.95, s * 1.51, rim);
    for (const z of [-1.957, GALLERY_END - 0.052])
      plank(0.195, 3.9, 0.109, s * 2.178, 1.95, z, rim);
  }
  // Wall directions are relative to a visitor looking along +Z.
  const wayfinder = group(root, -2.245, 0, 0, pi / 2);
  sign(wayfinder, 'Lower level', 'THE GATHERING HALL', 3.1, 0.77, 0, 2.36, 0);
  sign(wayfinder, '←   Gallery', 'ARCHIVES  ·  RESOURCES', 1.43, 0.51, -0.854, 1.51, 0, '#79452e');
  sign(wayfinder, 'Speaker meeting   →', 'PLEASE ENTER QUIETLY', 1.52, 0.51, 0.809, 1.51, 0);
  for (let i = 0; i < 7; i++) {
    const z = i * 4.17;
    fixture(0, z, 3.91, 0.36);
    plank(4.47, 0.145, 0.12, 0, 3.823, z + 0.9, oak);
    if (i % 2 === 0) light(0, 3.05, z, 6.6, 6.8);
  }
  plank(4.52, 3.97, 0.18, 0, 1.985, GALLERY_END + 0.09, cream);
  for (const door of LOCKED_DOORS) {
    const g = group(root, door.side * 2.25, 0, door.z, door.side ? (-door.side * pi) / 2 : pi);
    box(g, 2, 2.98, 0.15, 0, 1.49, 0.084, rim);
    box(g, 1.72, 2.77, 0.065, 0, 1.385, 0.164, green);
    for (const side of [-1, 1]) {
      box(g, 0.096, 2.85, 0.08, side * 0.91, 1.425, 0.19, oak);
      for (const [y, h] of [
        [0.54, 0.73],
        [1.89, 1.68],
      ]) {
        box(g, 0.703, h, 0.039, side * 0.389, y, 0.214, rim);
        box(g, 0.642, h - 0.061, 0.031, side * 0.389, y, 0.234, blue);
      }
    }
    box(g, 2.12, 0.12, 0.29, 0, 2.95, 0.148, oak);
    box(g, 2.16, 0.038, 0.306, 0, 3.024, 0.16, gold);
    box(g, 0.099, 0.26, 0.05, 0.778, 1.04, 0.243, gold);
    box(g, 0.051, 0.055, 0.14, 0.778, 1.09, 0.31, gold);
    box(g, 0.21, 0.042, 0.041, 0.709, 1.09, 0.37, gold);
    sign(g, door.name, 'LOCKED', 0.76, 0.43, 0, 1.72, 0.284, '#62392a');
    const target = box(g, 2, 3, 0.43, 0, 1.5, 0.22, hit);
    target.userData = { type: 'locked', hint: door.name + ' · Locked', reach: 3.5 };
    targets.push(target);
  }
  for (const poster of POSTERS) {
    const g = group(root, poster.side * 2.25, 0, poster.z, (-poster.side * pi) / 2);
    const map = new THREE.TextureLoader().load(posterImage(poster));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const face = frame(g, 1.36, 1.904, 0, 1.961, 0.032, new THREE.MeshBasicMaterial({ map }));
    box(g, 1.39, 0.071, 0.16, 0, 3.095, 0.104, gold);
    box(g, 1.28, 0.025, 0.08, 0, 3.051, 0.138, lamp);
    face.userData = { type: 'gallery-poster', poster, hint: 'Read ' + poster.title, reach: 4.8 };
    targets.push(face);
  }
  for (const side of [-1, 1])
    for (const z of [3, 9.67, 16.75, 23.86]) {
      addModel(root, '/models/wall-sconce.glb', {
        x: side * 2.245,
        y: 2.38,
        z,
        rotationY: side > 0 ? 0 : pi,
        shadow: false,
      });
    }

  // The meeting space widens beyond a trimmed, open entrance.
  tileFloor(root, 11.2, 13.5, 0, 0, -8.75, true);
  plank(11.48, 0.16, 13.5, 0, 4.68, -8.75, cream);
  plank(11.56, 4.62, 0.16, 0, 2.31, -15.58, blue);
  for (const s of [-1, 1]) {
    plank(3.72, 4.61, 0.2, s * 3.74, 2.305, -2.1, cream);
    plank(0.172, 4.61, 13.5, s * 5.686, 2.305, -8.75, cream);
    plank(0.097, 1.19, 13.31, s * 5.553, 0.595, -8.85, green);
    plank(0.135, 0.078, 13.328, s * 5.53, 1.2, -8.85, oak);
    plank(0.15, 0.115, 13.348, s * 5.536, 0.059, -8.85, rim);
    plank(0.168, 3.3, 0.35, s * 1.89, 1.65, -2.1, oak);
    for (let i = 0; i < 5; i++) {
      const z = -3.14 - i * 2.64;
      plank(0.185, 4.47, 0.204, s * 5.51, 2.235, z, oak);
      addModel(root, '/models/wall-sconce.glb', {
        x: s * 5.416,
        y: 2.45,
        z,
        rotationY: s > 0 ? 0 : pi,
        shadow: false,
      });
      if (i < 4) {
        const art = group(root, s * 5.55, 0, z - 1.32, (-s * pi) / 2);
        for (let n = 0; n < 9; n++)
          box(art, 0.163, 1.87, 0.082, (n - 4) * 0.21, 2.58, 0.027, n % 2 ? green : blue);
      }
    }
    for (let i = 0; i < 3; i++) fixture(s * 2.79, -4.36 - i * 3.55, 4.6, 0.87);
    for (let n = 0; n < 18; n++)
      plank(0.104, 4.48, 0.145, s * (2.48 + n * 0.175), 2.24, -15.411, oak);
  }
  plank(3.76, 1.36, 0.2, 0, 3.92, -2.1, cream);
  plank(4.08, 0.185, 0.37, 0, 3.29, -2.1, oak);
  sign(root, 'Speaker meeting', '', 2.74, 0.37, 0, 3.64, -1.968);
  const exit = group(root, 0, 0, -2.212, pi);
  sign(exit, 'Lower hall', '', 2.3, 0.42, 0, 3.64, 0);
  for (let i = 0; i < 5; i++) plank(11.19, 0.18, 0.176, 0, 4.508, -3.14 - i * 2.64, oak);
  for (const x of [-2.64, 2.64]) plank(0.09, 0.16, 13.3, x, 4.448, -8.85, rim);
  // A fluted walnut front wall with a framed, illuminated central panel.
  frame(root, 4.6, 4.23, 0, 2.24, -15.395, green);
  textPanel(root, 'Speaker Meeting', 'COCAINE  ANONYMOUS', 4.37, 1.04, 0, 3.265, -15.32, 0, {
    background: '#163c39',
    color: '#fff1ce',
    fontSize: 102,
    subColor: '#ffcd80',
    subFontSize: 32,
  });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++)
      plank(0.037, 3.68 - 0.26 * i, 0.057, s * (2.117 - 0.081 * i), 2.24, -15.3, gold);
    addModel(root, '/models/room-tree.glb', { x: s * 4.22, z: -13.81, shadow: false });
    light(s * 2.57, 3.04, -14.21, 9, 4.8);
  }
  light(0, 3.63, -11.79, 16, 5.8);
  light(0, 3.39, -5.7, 7.2, 6.2);
  plank(6.58, 0.313, 3.54, 0, 0.1565, -13.62, rim, true);
  plank(6.6, 0.04, 3.56, 0, 0.32, -13.62, gold);
  tileFloor(root, 6.59, 3.553, 0, 0.344, -13.62);
  const dais = group(root, 0, 0.344, -13.32);
  addModel(dais, '/models/lectern.glb');
  const logo = group(dais, 0, 0.601 - 0.185 * 3.55, 0.316);
  logo.scale.setScalar(0.185);
  addModel(logo, '/models/ca-logo.glb', { shadow: false });
  const speaker = makeFigure('#ae4e36');
  speaker.position.set(0, 0, -0.5);
  speaker.rotation.y = pi;
  dais.add(speaker);

  const chairs = [],
    listeners = [];
  for (const [row, z] of ROWS.entries())
    for (const [i, x] of seatXs[row].entries()) {
      const yaw = Math.atan2(x, 13.32 + z) * 0.66;
      chairs.push({ x, z, rotationY: yaw, color: '#597a73' });
      if (row === 0) {
        const seat = box(root, 0.83, 1.46, 0.86, x, 0.73, z, hit);
        seat.userData = {
          type: 'tree-seat',
          treeId: BACK_ROW,
          index: i,
          hint: 'Sit in back row',
          reach: 3.8,
        };
        targets.push(seat);
      } else {
        const n = row * SEATS.length + i;
        const guest = makeFigure(SHIRT_COLORS[(n * 5 + row) % SHIRT_COLORS.length], {
          Hair: ['#28211e', '#754733', '#b48a5e', '#534134', '#888180'][n % 5],
          Skin: ['#ba8867', '#9b6449', '#dfa881', '#794833', '#e7b99a'][(n + row) % 5],
        });
        guest.userData.setPose(true);
        guest.position.set(x, 0.025, z);
        guest.rotation.y = yaw;
        guest.scale.y = 0.954 + 0.022 * ((i * 3 + row) % 5);
        root.add(guest);
        listeners.push({ guest, yaw });
      }
    }
  addInstances(root, '/models/chair.glb', chairs, { castShadow: true });
  const gestures = {};
  function animate(t) {
    speaker.rotation.y = pi + 0.14 * Math.sin(0.76 * t);
    speaker.position.x = 0.045 * Math.sin(1.07 * t);
    for (const [i, side] of ['L', 'R'].entries()) {
      const arm = (gestures[side] ??= speaker.getObjectByName('Arm' + side));
      const elbow = (gestures['elbow' + side] ??= speaker.getObjectByName('Forearm' + side));
      if (!arm || !elbow) continue;
      const emphasis = (1 + Math.sin(t * 1.46 + i * pi)) * 0.5;
      arm.rotation.x = 0.17 + 0.22 * emphasis;
      arm.rotation.z = (i ? 1 : -1) * (0.15 + emphasis * 0.12);
      elbow.rotation.x = 1.45 + 0.73 * emphasis + 0.11 * Math.sin(t * 4.6);
    }
    listeners.forEach(({ guest, yaw }, i) => {
      guest.rotation.y = yaw + 0.047 * Math.sin(t * 0.59 + i * 4);
      guest.rotation.x = 0.014 * Math.sin(0.86 * t + i * 3);
    });
  }
  return { root, animate, targets };
}
