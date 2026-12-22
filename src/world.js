import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { canWalk, chairPosition, roomAt, roomCenter, roomSign } from '../shared/layout.js';
import { ATRIUM_TREES, TREE_SEAT_COUNT, atriumSeatPosition } from '../shared/atrium.js';
import { POSTERS, POSTER_SIZE } from '../shared/posters.js';
import { makePosterTexture } from './poster-texture.js';

const mat = (color, options = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...options });
const palette = {
  plaster: mat('#e7e4d9'),
  stone: mat('#d3cbb8'),
  floor: mat('#ddd7c8', { roughness: 0.48 }),
  wood: mat('#b28d61'),
  darkWood: mat('#756048'),
  green: mat('#415c4b'),
  brass: mat('#bbaa72', { metalness: 0.65, roughness: 0.32 }),
  black: mat('#26372f'),
  rug: mat('#a2a88a'),
  glass: mat('#d1e6e4', { transparent: true, opacity: 0.16, metalness: 0.15 }),
};

function box(parent, w, h, d, x, y, z, material, shadow = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function cylinder(parent, top, bottom, height, x, y, z, material, segments = 24) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function makeTextTexture(text, subtext, width, height, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * height) / width);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = options.background || '#334e40';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = options.color || '#f5efdd';
  const logo = options.logo;
  const textX = logo ? options.textX || 640 : 512;
  const textWidth = logo ? options.textWidth || 640 : 920;
  let size = options.fontSize || 72;
  ctx.font = `500 ${size}px Georgia`;
  while (ctx.measureText(text).width > textWidth && size > 25) {
    size -= 2;
    ctx.font = `500 ${size}px Georgia`;
  }
  ctx.fillText(text, textX, canvas.height * (subtext ? 0.42 : 0.5));
  if (subtext) {
    ctx.font = '500 25px sans-serif';
    ctx.fillStyle = options.subColor || '#d0d4ba';
    ctx.fillText(subtext.toUpperCase(), textX, canvas.height * 0.73);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (logo) {
    // The logo loads asynchronously; paint it onto the panel once it arrives.
    const image = new Image();
    image.onload = () => {
      const logoSize = canvas.height * 0.82;
      ctx.drawImage(image, 50, (canvas.height - logoSize) / 2, logoSize, logoSize);
      texture.needsUpdate = true;
    };
    image.src = logo;
  }
  return texture;
}
function textPanel(parent, text, subtext, width, height, x, y, z, rotation = 0, options = {}) {
  const texture = makeTextTexture(text, subtext, width, height, options);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotation;
  parent.add(mesh);
  return mesh;
}

function plant(parent, x, z, scale = 1, variant = 0) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  parent.add(group);
  cylinder(group, 0.72, 0.58, 0.68, 0, 0.34, 0, palette.stone);
  cylinder(group, 0.65, 0.65, 0.05, 0, 0.69, 0, mat('#655d43'));
  cylinder(group, 0.065, 0.12, 2.6, 0, 1.9, 0, palette.darkWood, 9);
  const greens = ['#516b41', '#6f8450', '#83905e', '#435f3e'];
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4 + variant,
      radius = 0.35 + (i % 4) * 0.18;
    const leaf = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.55 + (i % 3) * 0.09, 1),
      mat(greens[i % 4]),
    );
    leaf.position.set(Math.cos(a) * radius, 2.3 + (i % 5) * 0.28, Math.sin(a) * radius);
    leaf.scale.set(1, 0.85, 1);
    leaf.castShadow = true;
    group.add(leaf);
  }
  return group;
}

// Models are built in Blender (see blender/) and exported to public/models. The chair is modelled in Blender (blender/make_chair.py) and exported to public/models/chair.glb.
// Its cushions use a neutral "Fabric" material that is tinted per meeting room.
const modelCache = new Map();
function loadModel(url) {
  if (!modelCache.has(url))
    modelCache.set(
      url,
      new GLTFLoader().loadAsync(url).then((gltf) => gltf.scene),
    );
  return modelCache.get(url);
}
const loadChairModel = () => loadModel('/models/chair.glb');
// Adds a copy of a Blender model to `parent`. Glass and lamp materials are finished here because
// glTF cannot carry everything we want (soft glass, a warm glow that ignores the lighting).
// `faces` maps a material name to a canvas texture: the model's text panels (signs, plaques) are
// drawn by the hall, so the same model can carry a different name each time.
function addModel(parent, url, { x = 0, y = 0, z = 0, rotationY = 0, faces = {} } = {}) {
  loadModel(url)
    .then((model) => {
      const visual = model.clone(true);
      visual.position.set(x, y, z);
      visual.rotation.y = rotationY;
      visual.traverse((object) => {
        if (!object.isMesh) return;
        if (faces[object.material.name]) {
          const texture = faces[object.material.name];
          texture.flipY = false; // glTF UVs start at the top-left of the image
          object.material = new THREE.MeshBasicMaterial({ map: texture });
          object.castShadow = false;
          return;
        }
        object.castShadow = object.material.name !== 'Glass';
        object.receiveShadow = true;
        if (object.material.name === 'Glass') {
          object.material.transparent = true;
          object.material.depthWrite = false;
        }
        if (object.material.name === 'Lamp') {
          object.material.emissive.set('#ffdd8e');
          object.material.emissiveIntensity = 0.9;
        }
      });
      parent.add(visual);
    })
    .catch((error) => console.error(`Could not load ${url}`, error));
}
const chairMaterials = new Map();
function chairMaterial(source, tint) {
  const key = `${source.name}:${source.name === 'Fabric' ? tint : ''}`;
  if (!chairMaterials.has(key)) {
    const material = source.clone();
    if (source.name === 'Fabric') material.color.set(tint);
    chairMaterials.set(key, material);
  }
  return chairMaterials.get(key);
}

function chair(parent, meeting, index) {
  const position = chairPosition(meeting, index),
    group = new THREE.Group();
  group.position.set(position.x, 0, position.z);
  group.rotation.y = position.angle;
  loadChairModel()
    .then((model) => {
      const visual = model.clone(true);
      visual.traverse((object) => {
        if (!object.isMesh) return;
        object.castShadow = true;
        object.receiveShadow = true;
        object.material = chairMaterial(object.material, meeting.color);
      });
      group.add(visual);
    })
    .catch((error) => console.error('Could not load the chair model', error));
  // An invisible box keeps the chair easy to aim at and click.
  const target = box(
    group,
    0.8,
    1.3,
    0.8,
    0,
    0.65,
    0,
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  target.userData = { type: 'chair', meeting, index };
  parent.add(group);
  return target;
}

export class HallWorld {
  constructor(container, meetings, callbacks) {
    this.container = container;
    this.meetings = meetings;
    this.callbacks = callbacks;
    this.active = false;
    this.locked = false;
    this.keys = new Set();
    this.jumpHeight = 0;
    this.jumpVelocity = 0;
    this.jumpRequested = false;
    this.openDoors = new Set();
    this.doors = [];
    this.targets = [];
    this.avatars = new Map();
    this.seated = null;
    this.atriumSeat = null;
    this.room = null;
    this.inputPaused = false;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#e7e8db');
    this.scene.fog = new THREE.Fog('#e7e8db', 38, 85);
    this.camera = new THREE.PerspectiveCamera(64, 1, 0.08, 100);
    this.camera.rotation.order = 'YXZ';
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.domElement.setAttribute(
      'aria-label',
      'Interactive 3D meeting hall. Use WASD to walk, mouse to look, and E to interact.',
    );
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.lastSend = 0;
    this.lastHint = '';
    this.yaw = 0;
    this.pitch = 0;
    this.touchMove = { x: 0, y: 0 };
    this.build();
    this.bind();
    this.resize();
    this.animate();
  }

  build() {
    const scene = this.scene;
    scene.add(new THREE.HemisphereLight('#fff7df', '#89927e', 2.7));
    const sun = new THREE.DirectionalLight('#fff0ca', 3.6);
    sun.position.set(-10, 22, 8);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
      left: -24,
      right: 24,
      top: 25,
      bottom: -25,
      near: 0.5,
      far: 65,
    });
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.001;
    sun.shadow.normalBias = 0.04;
    scene.add(sun);
    scene.add(sun.target);
    box(scene, 35, 0.2, 44, 0, -0.13, 1, palette.floor);
    const grout = mat('#c9c3b4');
    for (let z = -20; z < 23; z += 2) box(scene, 12, 0.008, 0.018, 0, -0.023, z, grout);
    for (let x = -6; x <= 6; x += 2) box(scene, 0.018, 0.008, 42, x, -0.023, 1, grout);
    for (const x of [-5.4, 5.4]) box(scene, 0.045, 0.01, 42, x, -0.015, 1, palette.brass);
    // A high atrium with open skylights and repeated timber rafters.
    for (const x of [-5.9, 5.9]) {
      box(scene, 0.3, 0.4, 43, x, 5.5, 1, palette.wood, true);
      for (const z of [-19, -6, 6, 19]) {
        box(scene, 0.52, 5.5, 0.55, x, 2.75, z, palette.plaster, true);
        box(scene, 0.7, 0.14, 0.74, x, 0.07, z, palette.stone);
      }
    }
    for (let z = -20; z <= 22; z += 3) {
      box(scene, 12, 0.25, 0.2, 0, 5.7, z, palette.wood, true);
      box(scene, 12, 0.08, 2.8, 0, 5.95, z + 1.5, palette.glass);
    }
    for (const x of [-3.5, 0, 3.5]) box(scene, 0.09, 0.12, 43, x, 5.82, 1, palette.darkWood);
    box(scene, 12, 6, 0.3, 0, 3, -20.2, palette.plaster);
    textPanel(
      scene,
      'We\u2019re Here and We\u2019re Free\u2122',
      'A little hope goes a long way',
      9,
      3,
      0,
      3.5,
      -20,
      0,
      {
        background: '#e7e4d9',
        color: '#3f5546',
        subColor: '#747b67',
        fontSize: 72,
        logo: '/ca-logo.png',
      },
    );
    // The welcome desk and the two potted trees beside it are one Blender model
    // (blender/make_reception.py); the hall paints the plaque on the desk front.
    addModel(scene, '/models/reception.glb', {
      z: -18,
      faces: {
        WelcomeFace: makeTextTexture('WELCOME', 'You belong here', 2, 0.65, {
          background: '#b28d61',
          fontSize: 78,
        }),
      },
    });
    for (const tree of ATRIUM_TREES) {
      // The planter, tree and circular bench are one Blender model (blender/make_atrium_tree.py).
      const treeIndex = ATRIUM_TREES.indexOf(tree);
      loadModel('/models/atrium-tree.glb')
        .then((model) => {
          const visual = model.clone(true);
          visual.position.set(tree.x, 0, tree.z);
          // Turn each crown differently so the two trees are not identical twins.
          const crown = visual.getObjectByName('Tree');
          if (crown) crown.rotation.y = treeIndex * 2.4;
          visual.traverse((object) => {
            if (!object.isMesh) return;
            object.castShadow = true;
            object.receiveShadow = true;
          });
          scene.add(visual);
        })
        .catch((error) => console.error('Could not load the atrium tree model', error));
      // Four reservable places around each bench; the visible bench comes from the model.
      for (let index = 0; index < TREE_SEAT_COUNT; index++) {
        const position = atriumSeatPosition(tree.id, index);
        const target = box(
          scene,
          1.05,
          0.75,
          0.8,
          position.x,
          0.7,
          position.z,
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        target.rotation.y = position.yaw;
        target.userData = { type: 'tree-seat', treeId: tree.id, index };
        this.targets.push(target);
      }
      textPanel(
        scene,
        'Sit. Read. Breathe.',
        'BIG BOOK READING SPOT',
        1.5,
        0.38,
        tree.x,
        0.96,
        tree.z + 1.36,
        0,
        { background: '#415c4b', fontSize: 85 },
      );
    }
    // Warm suspended lights make the scale of the hall legible.
    for (const z of [14, 0, -14])
      for (const x of [-3.8, 3.8]) {
        cylinder(scene, 0.015, 0.015, 1.1, x, 5, z, palette.black, 8);
        cylinder(scene, 0.36, 0.62, 0.24, x, 4.38, z, palette.brass);
        cylinder(
          scene,
          0.52,
          0.52,
          0.025,
          x,
          4.24,
          z,
          mat('#fff4cf', { emissive: '#fff0b8', emissiveIntensity: 1 }),
        );
      }
    for (const meeting of this.meetings) this.buildRoom(meeting);
    // Fill the atrium walls between the room entrances.
    for (const s of [-1, 1]) {
      const sorted = this.meetings
        .filter((m) => roomSign(m) === s)
        .sort((a, b) => a.position - b.position);
      let edge = -20;
      for (const m of sorted) {
        if (m.position - 5 > edge)
          box(
            scene,
            0.35,
            5.4,
            m.position - 5 - edge,
            s * 6,
            2.7,
            (edge + m.position - 5) / 2,
            palette.plaster,
          );
        edge = m.position + 5;
      }
      if (edge < 22) box(scene, 0.35, 5.4, 22 - edge, s * 6, 2.7, (22 + edge) / 2, palette.plaster);
    }
  }

  buildRoom(meeting) {
    const scene = this.scene,
      s = roomSign(meeting),
      z = meeting.position,
      center = roomCenter(meeting);
    const accent = mat(meeting.color);
    box(scene, 10.8, 0.05, 9.8, s * 11.4, 0, z, mat('#c3b49b'));
    for (let i = -5; i <= 5; i++)
      box(scene, 0.018, 0.006, 9.8, s * 11.4 + i, 0.03, z, mat('#afa18a'));
    for (const dz of [-5.1, 5.1])
      box(scene, 11.1, 5.4, 0.3, s * 11.45, 2.7, z + dz, palette.plaster);
    box(scene, 0.3, 5.4, 10.4, s * 17, 2.7, z, palette.plaster);
    box(scene, 11.1, 0.15, 10.4, s * 11.45, 5.4, z, mat('#e5dfcf'));
    // The split front wall creates a real, collision-tested doorway.
    for (const dz of [-3.1, 3.1])
      box(scene, 0.38, 5.4, 4.05, s * 6, 2.7, z + dz, palette.plaster, true);
    box(scene, 0.38, 2.35, 2.15, s * 6, 4.225, z, palette.plaster);
    // Frame, casings and sill are one Blender model (blender/make_door.py).
    addModel(scene, '/models/door-frame.glb', { x: s * 6, z });
    const hinge = new THREE.Group();
    hinge.position.set(s * 6, 0, z - 1.03);
    scene.add(hinge);
    // The visible leaf (panels, glazing, brass) is a Blender model; this invisible box keeps the
    // door easy to aim at and click.
    const door = box(
      hinge,
      0.13,
      2.94,
      2.05,
      0,
      1.47,
      1.025,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    addModel(hinge, '/models/door.glb');
    door.userData = { type: 'door', meeting };
    this.targets.push(door);
    this.doors.push({ meeting, hinge, angle: 0 });
    const rot = s < 0 ? Math.PI / 2 : -Math.PI / 2;
    // The name sign and the room-number plaque are Blender models (blender/make_signs.py) with a
    // face that the hall paints the text onto. They project from the wall, facing the atrium.
    const wallX = s * 5.81;
    addModel(scene, '/models/door-sign.glb', {
      x: wallX,
      y: 3.9,
      z,
      rotationY: s < 0 ? Math.PI : 0,
      faces: {
        SignFace: makeTextTexture(
          meeting.name,
          `${meeting.format}  ·  ${meeting.capacity} seats`,
          4.7,
          0.96,
        ),
      },
    });
    addModel(scene, '/models/room-plaque.glb', {
      x: wallX,
      y: 2,
      z: z + 2,
      rotationY: s < 0 ? Math.PI : 0,
      faces: {
        SignFace: makeTextTexture(
          `${String(this.meetings.indexOf(meeting) + 1).padStart(2, '0')}`,
          'MEETING ROOM',
          1.1,
          0.66,
          { background: '#e7e4d9', color: '#51644d', subColor: '#7c816d', fontSize: 175 },
        ),
      },
    });
    // A brass wall sconce beside the door, projecting from the atrium wall.
    addModel(scene, '/models/wall-sconce.glb', {
      x: s * 5.81,
      y: 2.72,
      z: z - 2,
      rotationY: s < 0 ? Math.PI : 0,
    });
    // A round woven rug and a low central table anchor each meeting circle.
    cylinder(scene, 4.05, 4.05, 0.025, center.x, 0.04, z, mat('#d7d0b8'), 64);
    const rugRing = new THREE.Mesh(new THREE.TorusGeometry(3.85, 0.022, 6, 64), accent);
    rugRing.rotation.x = Math.PI / 2;
    rugRing.position.set(center.x, 0.057, z);
    scene.add(rugRing);
    cylinder(scene, 0.8, 0.8, 0.08, center.x, 0.48, z, palette.wood, 32);
    cylinder(scene, 0.34, 0.43, 0.45, center.x, 0.23, z, palette.darkWood);
    cylinder(scene, 0.13, 0.1, 0.27, center.x, 0.65, z, palette.stone);
    const sprig = new THREE.Mesh(new THREE.IcosahedronGeometry(0.21, 1), accent);
    sprig.position.set(center.x, 0.94, z);
    scene.add(sprig);
    for (let i = 0; i < meeting.capacity; i++) this.targets.push(chair(scene, meeting, i));
    plant(scene, s * 15.6, z - 3.8, 0.8, 2);
    // Two long wall posters, side by side on the wall to the right of the entrance, that can be
    // read up close. Someone facing that wall sees the Steps on the left, the Traditions on the right.
    const posterWallZ = z + 4.95;
    POSTERS.forEach((poster, index) => {
      const x = center.x + (index === 0 ? 1.55 : -1.55);
      addModel(scene, '/models/poster.glb', {
        x,
        y: 2.75,
        z: posterWallZ,
        rotationY: Math.PI,
        faces: { PosterFace: makePosterTexture(poster, POSTERS) },
      });
      const target = box(
        scene,
        POSTER_SIZE.width,
        POSTER_SIZE.height,
        0.3,
        x,
        2.75,
        posterWallZ - 0.15,
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      target.userData = { type: 'poster', meeting, posterId: poster.id };
      this.targets.push(target);
    });
    box(scene, 0.17, 0.55, 9.9, s * 16.8, 0.3, z, palette.wood);
    if (meeting.zoomId) {
      box(scene, 0.17, 2.3, 4.4, s * 16.7, 2.6, z, palette.black);
      const screen = textPanel(
        scene,
        'Join the conversation',
        meeting.demo ? 'EXAMPLE ZOOM ROOM · CLICK TO SET UP' : 'CLICK TO JOIN ZOOM',
        4.2,
        2.1,
        s * 16.59,
        2.6,
        z,
        rot,
        { background: '#253e38', fontSize: 65 },
      );
      screen.userData = { type: 'screen', meeting };
      this.targets.push(screen);
    } else {
      textPanel(
        scene,
        'You are not alone.',
        'Experience. Strength. Hope.',
        4.5,
        1.9,
        s * 16.8,
        2.7,
        z,
        rot,
        { background: meeting.color, fontSize: 85 },
      );
    }
    const light = new THREE.PointLight('#fff0cf', 18, 14, 2);
    light.position.set(center.x, 4, z);
    scene.add(light);
    cylinder(scene, 0.62, 0.85, 0.35, center.x, 4.7, z, palette.stone, 32);
  }

  bind() {
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(this.container);
    this.onLock = () => {
      this.locked = document.pointerLockElement === this.renderer.domElement;
      this.keys.clear();
      this.callbacks.onLock?.(this.locked);
    };
    document.addEventListener('pointerlockchange', this.onLock);
    this.onMove = (e) => {
      if (this.locked && !this.inputPaused) {
        this.yaw -= e.movementX * 0.002;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.002, -1.25, 1.25);
      }
    };
    document.addEventListener('mousemove', this.onMove);
    this.onKeyDown = (e) => {
      if (!this.active || this.inputPaused || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))
        return;
      if (
        [
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'Space',
        ].includes(e.code)
      )
        e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat && e.code === 'Space') this.jumpRequested = true;
      if (!e.repeat && e.code === 'KeyE') this.interact();
      if (!e.repeat && e.code === 'KeyM') this.callbacks.onMute?.();
      if (!e.repeat && e.code === 'KeyF') this.callbacks.onDirectory?.();
      if (
        !e.repeat &&
        this.seated !== null &&
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown'].includes(e.code)
      )
        this.callbacks.onStand?.();
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.onClick = () => {
      if (this.active && !this.inputPaused) {
        if (this.locked) this.interact();
        else this.lock();
      }
    };
    this.renderer.domElement.addEventListener('click', this.onClick);
    this.onTouchStart = (e) => {
      if (this.active && !this.inputPaused)
        this.lookTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    this.onTouchMove = (e) => {
      if (!this.lookTouch || this.inputPaused) return;
      e.preventDefault();
      this.yaw -= (e.touches[0].clientX - this.lookTouch.x) * 0.005;
      this.pitch = THREE.MathUtils.clamp(
        this.pitch - (e.touches[0].clientY - this.lookTouch.y) * 0.005,
        -1.25,
        1.25,
      );
      this.lookTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    this.onTouchEnd = () => {
      this.lookTouch = null;
    };
    this.renderer.domElement.addEventListener('touchstart', this.onTouchStart, { passive: true });
    this.renderer.domElement.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.renderer.domElement.addEventListener('touchend', this.onTouchEnd);
  }

  lock() {
    this.renderer.domElement
      .requestPointerLock?.()
      ?.catch?.(() =>
        this.callbacks.onNotice?.('Use the arrow keys to look, or drag on a touch screen.'),
      );
  }
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
  pause(paused) {
    this.inputPaused = paused;
    if (paused) {
      this.keys.clear();
      this.unlock();
    }
  }
  enter() {
    this.active = true;
    this.camera.position.set(0, 1.68, 19);
    this.yaw = 0;
    this.pitch = 0;
  }
  navigate(meeting, inside = false) {
    this.stand();
    if (inside) this.openDoors.add(meeting.id);
    const s = roomSign(meeting);
    this.camera.position.set(s * (inside ? 7.2 : 3.7), 1.68, meeting.position);
    this.yaw = (-s * Math.PI) / 2;
    this.pitch = 0;
    if (!inside) {
      this.room = null;
      this.callbacks.onRoom?.(null);
    }
  }
  lobby() {
    this.stand();
    this.camera.position.set(0, 1.68, 19);
    this.yaw = 0;
    this.pitch = 0;
    this.room = null;
    this.callbacks.onRoom?.(null);
  }
  sit(meeting, index) {
    this.atriumSeat = null;
    this.seated = index;
    const chair = chairPosition(meeting, index),
      center = roomCenter(meeting);
    this.camera.position.set(chair.x, 1.2, chair.z);
    this.yaw = Math.atan2(chair.x - center.x, chair.z - center.z);
    this.pitch = 0.05;
  }
  sitAtTree(treeId, index) {
    const position = atriumSeatPosition(treeId, index);
    if (!position) return;
    this.stand();
    this.atriumSeat = { treeId, index };
    this.seated = `tree:${treeId}:${index}`;
    this.camera.position.set(position.x, 1.16, position.z);
    this.yaw = position.yaw;
    this.pitch = 0;
    this.keys.clear();
    this.touchMove = { x: 0, y: 0 };
    this.currentTarget = null;
    this.unlock();
  }
  stand() {
    if (this.atriumSeat) {
      const position = atriumSeatPosition(this.atriumSeat.treeId, this.atriumSeat.index, true);
      this.camera.position.x = position.x;
      this.camera.position.z = position.z;
    } else if (this.seated !== null) {
      const meeting = this.meetings.find((m) => m.id === this.room);
      if (meeting) {
        const center = roomCenter(meeting),
          delta = new THREE.Vector3(
            this.camera.position.x - center.x,
            0,
            this.camera.position.z - center.z,
          ).normalize();
        this.camera.position.x -= delta.x * 0.8;
        this.camera.position.z -= delta.z * 0.8;
      }
    }
    this.seated = null;
    this.atriumSeat = null;
    this.camera.position.y = 1.68;
  }
  interact() {
    const target = this.currentTarget;
    if (!target) return;
    if (target.type === 'door') {
      if (
        this.openDoors.has(target.meeting.id) &&
        Math.abs(Math.abs(this.camera.position.x) - 6) < 0.65 &&
        Math.abs(this.camera.position.z - target.meeting.position) < 1.3
      )
        return;
      if (this.openDoors.has(target.meeting.id)) this.openDoors.delete(target.meeting.id);
      else this.openDoors.add(target.meeting.id);
    }
    if (target.type === 'chair') this.callbacks.onSeat?.(target.meeting, target.index);
    if (target.type === 'screen') this.callbacks.onScreen?.(target.meeting);
    if (target.type === 'poster') this.callbacks.onPoster?.(target.meeting, target.posterId);
    if (target.type === 'tree-seat' && !this.room)
      this.callbacks.onTreeSeat?.(target.treeId, target.index);
    if (target.type === 'reading') this.callbacks.onRead?.();
  }
  setMembers(guests, selfId) {
    const ids = new Set(guests.filter((g) => g.id !== selfId).map((g) => g.id));
    for (const [id, avatar] of this.avatars)
      if (!ids.has(id)) {
        this.scene.remove(avatar);
        this.disposeObject(avatar);
        this.avatars.delete(id);
      }
    for (const guest of guests) {
      if (guest.id === selfId) continue;
      let avatar = this.avatars.get(guest.id);
      if (!avatar) {
        avatar = new THREE.Group();
        const color = ['#72856b', '#9e8054', '#788c99', '#a9785e'][guest.name.length % 4];
        cylinder(avatar, 0.21, 0.28, 0.72, 0, 0.98, 0, mat(color), 16);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), mat('#d2ba94'));
        head.position.y = 1.58;
        avatar.add(head);
        for (const x of [-0.13, 0.13])
          cylinder(avatar, 0.09, 0.08, 0.62, x, 0.32, 0, palette.black, 10);
        const label = textPanel(avatar, guest.name, '', 1.4, 0.37, 0, 2.08, 0, 0, {
          fontSize: 140,
        });
        avatar.userData.label = label;
        this.scene.add(avatar);
        this.avatars.set(guest.id, avatar);
      }
      avatar.userData.roomId = guest.roomId;
      avatar.userData.seated = guest.seat !== null || Boolean(guest.atriumSeat);
      this.moveMember(guest.id, guest.position);
    }
  }
  moveMember(id, position) {
    const avatar = this.avatars.get(id);
    if (avatar && position)
      avatar.userData.target = new THREE.Vector3(
        position.x,
        avatar.userData.seated ? -0.35 : 0,
        position.z,
      );
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
  animate = () => {
    this.frame = requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.05),
      time = this.clock.elapsedTime;
    if (!this.active) {
      this.camera.position.set(3.7 + Math.sin(time * 0.06) * 0.25, 2.7, 21);
      this.camera.lookAt(-1.8, 2.15, -8);
    } else {
      if (!this.inputPaused) {
        if (this.keys.has('ArrowLeft')) this.yaw += dt * 1.5;
        if (this.keys.has('ArrowRight')) this.yaw -= dt * 1.5;
        if (this.seated !== null) {
          this.jumpHeight = 0;
          this.jumpVelocity = 0;
          this.jumpRequested = false;
        }
        if (this.seated === null) {
          let forward =
            Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) -
            Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) -
            this.touchMove.y;
          let right =
            Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA')) + this.touchMove.x;
          const length = Math.hypot(forward, right);
          if (length > 1) {
            forward /= length;
            right /= length;
          }
          const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
          const speed = (sprinting ? 4.8 : 3.1) * dt;
          const dx = (-Math.sin(this.yaw) * forward + Math.cos(this.yaw) * right) * speed;
          const dz = (-Math.cos(this.yaw) * forward - Math.sin(this.yaw) * right) * speed;
          const p = this.camera.position;
          if (canWalk(this.meetings, this.openDoors, p.x + dx, p.z)) p.x += dx;
          if (canWalk(this.meetings, this.openDoors, p.x, p.z + dz)) p.z += dz;
          // A wee hop: only from the ground, with simple gravity.
          if (this.jumpRequested && this.jumpHeight === 0) this.jumpVelocity = 2.6;
          this.jumpRequested = false;
          if (this.jumpVelocity !== 0 || this.jumpHeight > 0) {
            this.jumpVelocity -= 12 * dt;
            this.jumpHeight = Math.max(0, this.jumpHeight + this.jumpVelocity * dt);
            if (this.jumpHeight === 0) this.jumpVelocity = 0;
          }
          const bob =
            length > 0 && this.jumpHeight === 0 ? Math.sin(time * (sprinting ? 12 : 9)) * 0.018 : 0;
          p.y = 1.68 + this.jumpHeight + bob;
        }
      }
      this.yaw = THREE.MathUtils.euclideanModulo(this.yaw + Math.PI, Math.PI * 2) - Math.PI;
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      const p = this.camera.position,
        room = roomAt(this.meetings, p.x, p.z)?.id || null;
      if (room !== this.room) {
        this.room = room;
        this.callbacks.onRoom?.(room);
      }
      if (time - this.lastSend > 0.1) {
        this.callbacks.onPosition?.({ x: p.x, z: p.z, yaw: this.yaw });
        this.lastSend = time;
      }
      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      const hit = this.raycaster
        .intersectObjects(this.targets)
        .find(
          (hit) => hit.distance < (['screen', 'poster'].includes(hit.object.userData.type) ? 7 : 3),
        );
      this.currentTarget = hit?.object.userData || null;
      if (
        ['chair', 'poster'].includes(this.currentTarget?.type) &&
        this.currentTarget.meeting.id !== room
      )
        this.currentTarget = null;
      if (!this.currentTarget && this.seated === null) {
        const nearby = this.meetings.find(
          (m) => Math.hypot(p.x - roomSign(m) * 6, p.z - m.position) < 2.6,
        );
        if (nearby) this.currentTarget = { type: 'door', meeting: nearby };
        if (!nearby && !room) {
          const spots = ATRIUM_TREES.flatMap((tree) =>
            Array.from({ length: TREE_SEAT_COUNT }, (_, index) => ({
              treeId: tree.id,
              index,
              position: atriumSeatPosition(tree.id, index),
            })),
          );
          const closest = spots.sort(
            (a, b) =>
              Math.hypot(p.x - a.position.x, p.z - a.position.z) -
              Math.hypot(p.x - b.position.x, p.z - b.position.z),
          )[0];
          if (closest && Math.hypot(p.x - closest.position.x, p.z - closest.position.z) < 2)
            this.currentTarget = {
              type: 'tree-seat',
              treeId: closest.treeId,
              index: closest.index,
            };
        }
      }
      if (room && this.currentTarget?.type === 'tree-seat') this.currentTarget = null;
      if (this.atriumSeat) this.currentTarget = { type: 'reading' };
      const target = this.currentTarget;
      const hint =
        target?.type === 'door'
          ? `${this.openDoors.has(target.meeting.id) ? 'Close' : 'Open'} ${target.meeting.name}`
          : target?.type === 'chair'
            ? 'Take a seat'
            : target?.type === 'poster'
              ? `Read ${POSTERS.find((poster) => poster.id === target.posterId)?.short}`
              : target?.type === 'screen'
                ? 'Open Zoom meeting'
                : target?.type === 'tree-seat'
                  ? 'Sit under the tree'
                  : target?.type === 'reading'
                    ? 'Sit & read the Big Book'
                    : '';
      if (hint !== this.lastHint) {
        this.lastHint = hint;
        this.callbacks.onHint?.(hint);
      }
    }
    for (const door of this.doors) {
      const goal = this.openDoors.has(door.meeting.id)
        ? roomSign(door.meeting) * Math.PI * 0.48
        : 0;
      door.hinge.rotation.y = THREE.MathUtils.damp(door.hinge.rotation.y, goal, 8, dt);
    }
    for (const avatar of this.avatars.values()) {
      avatar.visible = !this.active || avatar.userData.roomId === this.room;
      if (avatar.userData.target)
        avatar.position.lerp(avatar.userData.target, Math.min(1, dt * 12));
      avatar.userData.label.quaternion.copy(this.camera.quaternion);
    }
    this.renderer.render(this.scene, this.camera);
  };
  disposeObject(object) {
    object.traverse((child) => {
      child.geometry?.dispose();
      if (child.material && !Object.values(palette).includes(child.material)) {
        child.material.map?.dispose();
        child.material.dispose();
      }
    });
  }
  dispose() {
    cancelAnimationFrame(this.frame);
    this.unlock();
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('mousemove', this.onMove);
    this.disposeObject(this.scene);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
