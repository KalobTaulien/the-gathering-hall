import { BASEMENT_DOOR } from '../shared/basement.js';
import { tileFloor } from './basement.js';
import * as THREE from 'three';
import {
  DEPARTMENTS,
  SHOP_BENCH,
  STAIR_DOOR,
  SHOP_DOOR,
  SHOP_ENTRY,
  SHOP_END,
  UPPER_FLOOR,
} from '../shared/shop.js';

const pi = Math.PI;
const cream = '#fff0cb';
const pine = '#173e39';
const brass = '#deb675';
const KEEPER = { x: 0.48, z: 52.65 };

function painted(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return new THREE.MeshBasicMaterial({ map: texture });
}

// A framed landscape behind the counter, with the shop name in gold leaf.
function landscape() {
  return painted(1536, 576, (ctx, w, h) => {
    ctx.fillStyle = pine;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#edbb71';
    ctx.beginPath();
    ctx.arc(w / 2, 184, 94, 0, 2 * pi);
    ctx.fill();
    ctx.strokeStyle = brass;
    ctx.lineWidth = 2;
    for (let i = 0; i <= 30; i++) {
      const angle = (pi * i) / 30;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(angle) * 107, 184 - Math.sin(angle) * 107);
      ctx.lineTo(w / 2 + Math.cos(angle) * 150, 184 - Math.sin(angle) * 150);
      ctx.stroke();
    }
    for (const [i, color] of ['#78937b', '#47766b', '#25574f', '#163932'].entries()) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) {
        const t = x / 130 + i * 2;
        ctx.lineTo(
          x,
          142 +
            41 * i +
            Math.sin(t) * 39 +
            Math.sin(t * 3) * 15 +
            Math.cos(t * 5) * 6 +
            Math.sin((x / w) * pi) * 47,
        );
      }
      ctx.lineTo(w, h);
      ctx.fill();
    }
    ctx.fillStyle = '#163932';
    for (let i = 0; i < 49; i++) {
      const x = i * 32;
      const size = 40 + Math.abs(x - w / 2) * 0.16 + Math.sin(x) * 30;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(x, 300 - size + k * size * 0.21);
        ctx.lineTo(x - size * 0.21, 300 - size * 0.45 + k * size * 0.21);
        ctx.lineTo(x + size * 0.21, 300 - size * 0.45 + k * size * 0.21);
        ctx.fill();
      }
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = cream;
    ctx.font = '174px Georgia, serif';
    ctx.fillText('C.A. Shop', w / 2, 420);
    ctx.fillStyle = brass;
    ctx.font = '500 29px sans-serif';
    ctx.fillText('T H E    G A T H E R I N G    H A L L', w / 2, 502);
    ctx.strokeStyle = brass;
    ctx.strokeRect(16, 16, w - 32, h - 32);
  });
}

function floorBoards(wood) {
  return painted(1536, 1536, (ctx, w, h) => {
    ctx.fillStyle = '#66452d';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) {
      for (let j = -1; j < 4; j++) {
        const x = i * 64,
          y = j * 384 + ((i * 137) % 384);
        ctx.fillStyle = ['#be926e', '#c59e78', '#bb916a', '#b88861', '#c59870'][
          (i * 13 + j * 7 + 20) % 5
        ];
        ctx.fillRect(x, y, 63, 382);
        ctx.save();
        ctx.translate(x, y + 382);
        ctx.rotate(-pi / 2);
        ctx.globalCompositeOperation = 'multiply';
        ctx.drawImage(wood.image, 0, 0, 382, 63);
        ctx.restore();
      }
    }
  });
}

function carpet() {
  return painted(384, 2048, (ctx, w, h) => {
    ctx.fillStyle = '#28544e';
    ctx.fillRect(0, 0, w, h);
    for (const [pad, stroke, color] of [
      [5, 4, '#c59954'],
      [16, 1, cream],
      [36, 2, '#c59954'],
      [44, 1, '#81a493'],
    ]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = stroke;
      ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    }
    for (let y = 26; y < h; y += 26)
      for (const x of [26, w - 26]) {
        ctx.fillStyle = brass;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(pi / 4);
        ctx.fillRect(-3, -3, 6, 6);
        ctx.restore();
      }
    ctx.strokeStyle = '#426a5e';
    for (let i = 0; i < 7; i++) {
      ctx.save();
      ctx.translate(w / 2, 166 + i * 286);
      for (let j = 0; j < 8; j++) {
        ctx.rotate(pi / 4);
        ctx.beginPath();
        ctx.ellipse(0, -52, 21, 53, 0, 0, pi * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  });
}

export function buildExtension({
  scene,
  addModel,
  makeFigure,
  box,
  mat,
  textPanel,
  woodGrain,
  palette,
}) {
  const stairs = new THREE.Group(),
    shop = new THREE.Group();
  shop.position.y = UPPER_FLOOR;
  scene.add(stairs, shop);
  const timber = mat('#865735', { map: woodGrain }),
    honey = mat('#cc975f', { map: woodGrain }),
    green = mat('#22534c'),
    trim = mat('#e4cda6'),
    glass = new THREE.MeshBasicMaterial({ color: '#e5f2ed' }),
    gold = palette.brass;
  const targets = [],
    doors = [];
  function panel(parent, material, w, h, x, y, z, rotation = 0) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotation;
    parent.add(mesh);
    return mesh;
  }
  function plaque(parent, title, x, y, z, w, h, rotation = pi, bg = pine, sub = '') {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotation;
    parent.add(group);
    box(group, w + 0.12, h + 0.12, 0.085, 0, 0, 0, timber);
    box(group, w + 0.046, h + 0.046, 0.018, 0, 0, 0.046, gold);
    textPanel(group, title, sub, w, h, 0, 0, 0.058, 0, {
      fontSize: Math.round((h / w) * (sub ? 420 : 590)),
      color: cream,
      background: bg,
      subColor: brass,
      subFontSize: Math.round((h / w) * 155),
    });
    return group;
  }
  function portal(id, x, y, z, label, back) {
    addModel(stairs, '/models/door-frame.glb', { x, y, z, rotationY: -pi / 2 });
    const hinge = new THREE.Group();
    hinge.position.set(x + 1.025, y, z);
    hinge.rotation.y = -pi / 2;
    stairs.add(hinge);
    addModel(hinge, '/models/door.glb', {
      tint: { DoorPaint: id === BASEMENT_DOOR ? '#244451' : '#1e5147' },
    });
    const target = box(
      stairs,
      2.08,
      3,
      0.16,
      x,
      y + 1.5,
      z,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    target.userData = { type: 'portal', id, label, back, z };
    targets.push(target);
    if (id) doors.push({ id, hinge });
    plaque(stairs, label, x, y + 3.45, z - 0.23, 2.27, 0.5);
    if (back) plaque(stairs, back, x, y + 3.45, z + 0.23, 2.27, 0.5, 0);
  }
  portal(STAIR_DOOR, 0, 0, 22.15, 'Shop stairs', 'Atrium');
  portal(SHOP_DOOR, 0, UPPER_FLOOR, SHOP_ENTRY, 'C.A. Shop', 'Stairs to atrium');
  portal(BASEMENT_DOOR, -3, -UPPER_FLOOR, SHOP_ENTRY, 'Lower level', 'Stairs to atrium');
  for (const side of [-1, 1]) {
    addModel(stairs, '/models/wall-sconce.glb', {
      x: side * 1.77,
      y: 2.05,
      z: 22,
      rotationY: -pi / 2,
    });
    plaque(
      stairs,
      side > 0 ? 'C.A. Shop' : 'Lower level',
      side * 2.25,
      1.51,
      21.91,
      1.56,
      0.41,
      pi,
      side > 0 ? pine : '#684436',
      side > 0 ? 'UP ONE FLOOR' : 'SPEAKER MEETING  ·  GALLERY',
    );
  }
  // A landing leads to two parallel runs. One turns the same model 180 degrees.
  // Its edge meets the top tread of the lower flight without overlapping it.
  box(stairs, 6, 0.18, 2.82, -1.5, -0.09, 23.586, honey);
  addModel(stairs, '/models/stair-flight.glb', { z: 25 });
  addModel(stairs, '/models/stair-flight.glb', { x: -3, y: -3.6, z: 31, rotationY: pi });
  for (const x of [0, -3]) {
    const base = x === 0 ? 3.6 : -3.6;
    // Like the parapet below, the landing ends inside the wall.
    if (x === 0) {
      box(stairs, 3, 0.18, 2.6, x, base - 0.09, 32.3, honey);
      box(stairs, 1.64, 0.018, 2.58, x, base + 0.009, 32.29, green);
    } else {
      tileFloor(stairs, 3, 2.6, x, base, 32.3);
    }
    for (const s of [-1, 1])
      box(stairs, 0.435, 4.68, 0.3, x + s * 1.2825, base + 2.34, SHOP_ENTRY, palette.plaster);
    box(stairs, 2.13, 1.68, 0.3, x, base + 3.84, SHOP_ENTRY, palette.plaster);
    box(stairs, 3, 7.2, 0.24, x, base - 3.69, SHOP_ENTRY, timber);
    const sign = plaque(
      stairs,
      x === 0 ? '↑   C.A. Shop' : '↓   Lower level',
      x,
      3.12,
      25,
      2.25,
      0.49,
      pi,
      x === 0 ? pine : '#684436',
    );
    for (const dx of [-0.91, 0.91]) box(sign, 0.022, 4.55, 0.022, dx, 2.57, 0, gold);
  }
  box(stairs, 6.3, 0.18, 11.6, -1.5, 7.9, 27.9, trim);
  box(stairs, 6.3, 2.1, 0.22, -1.5, 7, 22.21, palette.plaster);
  box(stairs, 3, 7.2, 0.24, -3, 4.38, SHOP_ENTRY, palette.plaster);
  // The parapet between the landings ends in the middle of the shop wall, out of sight.
  box(stairs, 0.14, 9, 2.6, -1.5, 0.6, 32.3, green);
  box(stairs, 0.19, 0.075, 2.62, -1.5, 5.12, 32.29, gold);
  // Stops at the underside of the landing, so its top edge does not flicker through the floor.
  box(stairs, 3, 3.42, 0.2, -3, -1.89, 24.88, timber);
  // Solid cheek between the stair runs below the upper flight.
  for (let i = 0; i < 20; i++) {
    const y = (i + 1) * 0.18;
    box(stairs, 0.16, y * 2 + 0.1, 0.3, -1.5, 0, 25.15 + i * 0.3, green);
  }
  for (const x of [-4.62, 1.62]) {
    box(stairs, 0.24, 12, 11.5, x, 2, 27.9, palette.plaster);
    for (let i = 0; i < 4; i++) {
      const y = (x > 0 ? 1 : -1) * i * 0.98;
      const z = 24 + i * 2.7;
      box(stairs, 0.25, 12, 0.12, x, 2, z, honey);
      addModel(stairs, '/models/wall-sconce.glb', {
        x: x > 0 ? 1.48 : -4.48,
        y: y + 2.05,
        z,
        rotationY: x > 0 ? 0 : pi,
      });
    }
  }
  // Only load and texture the fixtures once someone approaches the stairs.
  // Things to use in the shop besides its products. Looking anywhere at the seating nook offers the
  // nearest place on its bench.
  const unseen = new THREE.MeshBasicMaterial({ visible: false });
  const spots = SHOP_BENCH.seats.map((offset, index) => {
    const width = offset ? 1.4 : 0.72;
    const z = SHOP_BENCH.z + offset * 1.47;
    const target = box(shop, 1.1, 2.3, width, -5.75, 1.15, z, unseen);
    target.userData = { type: 'tree-seat', treeId: SHOP_BENCH.id, index };
    return target;
  });
  // The shopkeeper and the bell, which stand behind and on the counter.
  const clerk = box(shop, 1.1, 1.8, 0.44, KEEPER.x, 0.9, KEEPER.z, unseen);
  clerk.userData = { type: 'staff', pitch: 1.05, reach: 3.5 };
  const bell = box(shop, 0.27, 0.22, 0.27, -1.2, 1.23, 51.44, unseen);
  bell.userData = { type: 'bell', pitch: 1500 };
  spots.push(clerk, bell);
  return { shop, targets, spots, doors, furnishShop };
  function furnishShop() {
    // The walls on the shop side continue past the stair tower.
    for (const s of [-1, 1]) {
      box(shop, 5.3, 4.6, 0.26, s * 3.72, 2.3, SHOP_ENTRY, palette.plaster);
      box(shop, 0.24, 4.6, 20.25, s * 6.42, 2.3, 43.6, palette.plaster);
      box(shop, 0.12, 0.3, 20, s * 6.26, 0.15, 43.6, green);
    }
    box(shop, 12.8, 4.6, 0.2, 0, 2.3, SHOP_END + 0.1, green);
    box(shop, 12.8, 0.13, 20, 0, -0.067, 43.6, timber);
    const boards = floorBoards(woodGrain);
    boards.map.wrapS = boards.map.wrapT = THREE.RepeatWrapping;
    boards.map.repeat.set(3, 5);
    boards.map.needsUpdate = true;
    const floor = panel(shop, boards, 12.6, 20, 0, 0, 43.6);
    floor.rotation.x = -pi / 2;
    panel(shop, carpet(), 2.55, 15.65, 0, 0.012, 42.73).rotation.x = -pi / 2;
    const shadows = panel(
      shop,
      new THREE.ShadowMaterial({ opacity: 0.32 }),
      12.6,
      20,
      0,
      0.017,
      43.6,
    );
    shadows.rotation.x = -pi / 2;
    shadows.receiveShadow = true;
    // Luminous central roof, coffers, repeated globe lights and high frosted windows.
    box(shop, 12.85, 0.19, 20.3, 0, 4.64, 43.6, trim);
    box(shop, 3.24, 0.12, 19.7, 0, 4.51, 43.6, glass);
    for (const x of [-5.93, -1.72, 1.72, 5.93]) box(shop, 0.21, 0.33, 20, x, 4.4, 43.6, timber);
    for (let i = 0; i <= 8; i++) {
      const z = 33.84 + i * 2.44;
      box(shop, 12.6, 0.18, 0.135, 0, 4.36, z, honey);
      for (const s of [-1, 1]) {
        if (i % 2 === 1)
          addModel(shop, '/models/shop-pendant.glb', { x: s * 1.72, y: 4.27, z, shadow: false });
        if (i === 8) continue;
        box(shop, 0.18, 4.4, 0.18, s * 6.21, 2.2, z, timber);
        box(shop, 0.09, 1.27, 2.18, s * 6.2, 3.51, z + 1.22, honey);
        for (const dz of [0.54, 1.22, 1.9]) {
          box(shop, 0.105, 1.1, 0.61, s * 6.18, 3.51, z + dz, glass);
        }
        box(shop, 0.18, 0.06, 2.26, s * 6.14, 3.75, z + 1.22, honey);
        box(shop, 0.26, 0.1, 2.3, s * 6.14, 2.88, z + 1.22, trim);
      }
    }
    for (const x of [-0.55, 0.55]) box(shop, 0.065, 0.09, 20, x, 4.42, 43.6, honey);
    // A high-contrast framed mural and sconces anchor the checkout.
    box(shop, 5.76, 2.23, 0.15, 0, 2.91, 53.48, timber);
    box(shop, 5.61, 2.12, 0.07, 0, 2.91, 53.39, gold);
    panel(shop, landscape(), 5.54, 2.055, 0, 2.91, 53.345, pi);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 15; i++)
        box(shop, 0.115, 4.45, 0.14, s * (3.22 + i * 0.21), 2.22, 53.47, timber);
      addModel(shop, '/models/room-tree.glb', {
        x: s * 4.72,
        z: 52.35,
        tint: { Accent: '#c79753' },
      });
      addModel(shop, '/models/wall-sconce.glb', {
        x: s * 3,
        y: 2.42,
        z: 53.35,
        rotationY: -pi / 2,
      });
    }
    addModel(shop, '/models/shop-counter.glb', { z: 51.6, rotationY: pi });
    textPanel(shop, 'C.A. Shop', '', 1.9, 0.37, 0, 0.59, 50.98, pi, {
      fontSize: 128,
      background: pine,
      color: cream,
    });
    const keeper = makeFigure('#286155');
    keeper.position.set(KEEPER.x, 0, KEEPER.z);
    shop.add(keeper);
    // A seating nook and a tree finish the spare bay opposite Misc. The nook stands against the
    // wall, between two posts, and its slatted panel covers the post in the middle.
    addModel(shop, '/models/shop-nook.glb', { x: -6.3, z: SHOP_BENCH.z, rotationY: pi / 2 });
    addModel(shop, '/models/shop-tree.glb', { x: -2.78, z: 48.6 });
    for (const [i, d] of DEPARTMENTS.entries()) {
      const yaw = (-d.side * pi) / 2;
      const tint = { Accent: d.color };
      addModel(shop, '/models/shop-bay.glb', { x: d.side * 5.89, z: d.z, rotationY: yaw, tint });
      textPanel(shop, d.name, '', 4.18, 0.355, d.side * 5.505, 2.224, d.z, yaw, {
        background: d.color,
        fontSize: 61,
        color: cream,
      });
      addModel(shop, '/models/shop-island.glb', { x: d.side * 2.78, z: d.z, tint });
      for (const s of [-1, 1]) {
        textPanel(
          shop,
          d.name,
          '',
          0.91,
          0.47,
          d.side * 2.78,
          0.5,
          d.z + 1.096 * s,
          s < 0 ? pi : 0,
          {
            background: d.color,
            fontSize: 152,
            color: cream,
          },
        );
      }
      const sign = plaque(
        shop,
        d.name,
        d.side * 3.56,
        2.85,
        d.z - 1.43,
        2.55,
        0.68,
        pi + d.side * 0.38,
        d.color,
        'COLLECTION   /   0' + (i + 1),
      );
      for (const dx of [-1.04, 1.04]) box(sign, 0.022, 1.4, 0.022, dx, 1.02, 0, gold);
    }
  }
}
