import { BACK_ROW, BASEMENT_DOOR, basementPosition } from '../shared/basement.js';
import { buildBasement } from './basement.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GREETER, canWalk, chairPosition, roomAt, roomCenter, roomSign } from '../shared/layout.js';
import { SHIRT_COLORS } from '../shared/avatar.js';
import { ATRIUM_TREES, TREE_SEAT_COUNT, atriumSeatPosition } from '../shared/atrium.js';
import { POSTERS, POSTER_SIZE } from '../shared/posters.js';
import { APP_LINKS } from '../shared/app-links.js';
import { createGait } from './walk.js';
import { Sounds } from './sounds.js';
import { areaAt, floorHeight, SHOP_BENCH, SHOP_ENTRY, SHOP_DOOR } from '../shared/shop.js';
import { buildExtension } from './shop-space.js';
import { buildDisplays, Pickup } from './shop-items.js';
import { makePhoneScreen } from './phone-texture.js';
import { makePosterTexture } from './poster-texture.js';
import { makePlasterTexture, makeStoneTexture, makeWoodTexture, scaleBoxUVs } from './surfaces.js';

const mat = (color, options = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...options });
const plasterTextures = makePlasterTexture();
const PLASTER_TILE = 2.4; // metres of wall covered by one repeat of the plaster image
const palette = {
  plaster: mat('#e7e4d9', {
    map: plasterTextures.map,
    bumpMap: plasterTextures.bump,
    bumpScale: 0.6,
  }),
  stone: mat('#d3cbb8'),
  wood: mat('#b28d61'),
  darkWood: mat('#756048'),
  green: mat('#415c4b'),
  brass: mat('#bbaa72', { metalness: 0.65, roughness: 0.32 }),
  black: mat('#26372f'),
  rug: mat('#a2a88a'),
};

const stoneGrain = makeStoneTexture();
const woodGrain = makeWoodTexture();
const subfloor = mat('#6e5a43');

function box(parent, w, h, d, x, y, z, material, shadow = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  // Plaster boxes are walls and pillars: size the texture to the box so it does not stretch.
  if (material === palette.plaster) scaleBoxUVs(mesh.geometry, w, h, d, PLASTER_TILE);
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
  const textX = 512;
  const textWidth = 920;
  let size = options.fontSize || 72;
  ctx.font = `500 ${size}px Georgia`;
  while (ctx.measureText(text).width > textWidth && size > 25) {
    size -= 2;
    ctx.font = `500 ${size}px Georgia`;
  }
  ctx.fillText(text, textX, canvas.height * (subtext ? 0.42 : 0.5));
  if (subtext) {
    ctx.font = `500 ${options.subFontSize || 25}px sans-serif`;
    ctx.fillStyle = options.subColor || '#d0d4ba';
    ctx.fillText(subtext.toUpperCase(), textX, canvas.height * 0.73);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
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
// `shadow: false` stops the model casting shadows (for things the sun cannot reach anyway).
// `tint` maps a material name to a colour: those materials are copied and recoloured, so one model
// can take each meeting room's colour.
const tintedMaterials = new Map();
function tintedMaterial(source, color) {
  const key = `${source.name}:${color}`;
  if (!tintedMaterials.has(key)) {
    const material = source.clone();
    material.color.set(color);
    tintedMaterials.set(key, material);
  }
  return tintedMaterials.get(key);
}
function addModel(
  parent,
  url,
  { x = 0, y = 0, z = 0, rotationY = 0, faces = {}, tint = {}, grain = {}, shadow = true } = {},
) {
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
        if (tint[object.material.name])
          object.material = tintedMaterial(object.material, tint[object.material.name]);
        // `grain` gives every material whose name starts with a prefix a shared detail image.
        for (const [prefix, texture] of Object.entries(grain)) {
          if (object.material.name.startsWith(prefix) && object.material.map !== texture) {
            object.material.map = texture;
            object.material.needsUpdate = true;
          }
        }
        object.castShadow = shadow && object.material.name !== 'Glass';
        object.receiveShadow = true;
        if (object.material.name === 'Glass') {
          object.material.transparent = true;
          object.material.depthWrite = false;
        }
        // Leaves are cut out of flat cards. Smooth the cut edges, and keep their partial alpha out
        // of the canvas, where the page behind it would show through as a pale outline.
        if (object.material.name === 'Foliage') {
          object.material.alphaToCoverage = true;
          object.material.blending = THREE.CustomBlending;
          object.material.blendSrc = THREE.OneFactor;
          object.material.blendDst = THREE.ZeroFactor;
          object.material.blendSrcAlpha = THREE.ZeroFactor;
          object.material.blendDstAlpha = THREE.OneFactor;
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
// Draws many copies of a Blender model cheaply, one draw call per material. Each placement is
// {x, z, rotationY, scaleX, color}; the models used here (the wall trim bays) are one metre long
// and are stretched along x to fit. A model's "Accent" material is painted per placement with
// `color`.
function addInstances(parent, url, placements, { castShadow = false } = {}) {
  if (!placements.length) return;
  loadModel(url)
    .then((model) => {
      model.updateMatrixWorld(true);
      const quaternion = new THREE.Quaternion();
      const matrix = new THREE.Matrix4();
      const paintColor = new THREE.Color();
      model.traverse((object) => {
        if (!object.isMesh) return;
        const accent = ['Accent', 'Fabric'].includes(object.material.name);
        let material = object.material;
        if (accent) {
          // Instance colours multiply the material colour, so start from white.
          material = material.clone();
          material.color.set('#ffffff');
        }
        const instances = new THREE.InstancedMesh(object.geometry, material, placements.length);
        placements.forEach((place, index) => {
          quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), place.rotationY || 0);
          matrix.compose(
            new THREE.Vector3(place.x, 0, place.z),
            quaternion,
            new THREE.Vector3(place.scaleX || 1, 1, 1),
          );
          instances.setMatrixAt(index, matrix.multiply(object.matrixWorld));
          if (accent) instances.setColorAt(index, paintColor.set(place.color || '#a2a88a'));
        });
        instances.instanceMatrix.needsUpdate = true;
        if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
        instances.receiveShadow = true;
        instances.castShadow = castShadow;
        instances.frustumCulled = false;
        parent.add(instances);
      });
    })
    .catch((error) => console.error(`Could not load ${url}`, error));
}
// Lays trim bays along a straight stretch of wall: `from`..`to` along the wall, starting at the
// point (x, z) when `axis` is 'z' (the wall runs along z at x) or 'x' (it runs along x at z).
// `normal` is the direction the trim faces, into the room or hall.
function wallBays(list, { axis, at, from, to, normal, color }) {
  const length = to - from;
  if (length < 0.3) return;
  const count = Math.max(1, Math.round(length));
  const rotationY = Math.atan2(normal.x, normal.z);
  for (let i = 0; i < count; i++) {
    const along = from + ((i + 0.5) * length) / count;
    list.push({
      x: axis === 'z' ? at : along,
      z: axis === 'z' ? along : at,
      rotationY,
      scaleX: length / count,
      color,
    });
  }
}
// The phone (blender/make_phone.py) is dressed with a canvas screen: the idle screen while it sits
// in its dock, and the iOS / Android buttons once it has been picked up.
const PHONE_DOCK = { y: 0.0857, z: -0.0331, tilt: (22 * Math.PI) / 180 }; // centre of a docked phone
const PHONE_VIEW_DISTANCE = 0.55; // how far in front of the eyes the picked-up phone floats
const PHONE_VIEW_SCALE = 2.4; // enlarged so the screen is easy to read
let phoneScreens = null;
function getPhoneScreens() {
  if (!phoneScreens)
    phoneScreens = { idle: makePhoneScreen('idle'), open: makePhoneScreen('open') };
  return phoneScreens;
}
// Clones the phone model and puts `screen` (a canvas texture) on its ScreenFace. Returns the clone
// and the screen mesh.
async function createPhone(screen) {
  const model = (await loadModel('/models/phone.glb')).clone(true);
  let screenMesh = null;
  model.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    if (object.material.name === 'ScreenFace') {
      object.material = new THREE.MeshBasicMaterial({ map: screen });
      object.castShadow = false;
      screenMesh = object;
    }
  });
  return { model, screenMesh };
}
// The visitor figure (blender/make_avatar.py), in the given t-shirt colour. The model holds both a
// standing and a seated pose; `userData.setPose` picks one, and `userData.walk` swings the
// standing figure's limbs. Its geometry and materials are shared between every copy, so never
// dispose of them per person.
function makeFigure(shirt, tint = {}) {
  const figure = new THREE.Group();
  let seated = false,
    poses = null,
    joints = {};
  const gait = createGait();
  const showPose = () => {
    if (!poses) return;
    poses.Standing.visible = !seated;
    poses.Seated.visible = seated;
  };
  figure.userData.setPose = (value) => {
    seated = value;
    showPose();
  };
  // Call once a frame with the metres just covered (negative when stepping backwards).
  figure.userData.walk = (distance, dt) => {
    const { angles, drop } = gait(distance, dt);
    if (!poses) return;
    for (const [name, angle] of Object.entries(angles)) {
      joints[name] ??= poses.Standing.getObjectByName(name);
      if (joints[name]) joints[name].rotation.x = angle;
    }
    poses.Standing.position.y = -drop;
  };
  const trim = `#${new THREE.Color(shirt).multiplyScalar(0.7).getHexString()}`;
  loadModel('/models/avatar.glb')
    .then((model) => {
      const visual = model.clone(true);
      visual.traverse((object) => {
        if (!object.isMesh) return;
        const name = object.material.name;
        if (tint[name]) object.material = tintedMaterial(object.material, tint[name]);
        if (name === 'Shirt') object.material = tintedMaterial(object.material, shirt);
        if (name === 'ShirtTrim') object.material = tintedMaterial(object.material, trim);
        object.castShadow = true;
        object.receiveShadow = true;
      });
      poses = {
        Standing: visual.getObjectByName('Standing'),
        Seated: visual.getObjectByName('Seated'),
      };
      showPose();
      figure.add(visual);
    })
    .catch((error) => console.error('Could not load the avatar model', error));
  return figure;
}
// The seated pose is modelled for a seat between the chair cushion and the tree bench in height.
const SEATED_LIFT = { chair: 0.025, bench: -0.045, shop: 0.02 };
const benchLift = ({ treeId }) =>
  treeId === BACK_ROW
    ? SEATED_LIFT.chair
    : treeId === SHOP_BENCH.id
      ? SEATED_LIFT.shop
      : SEATED_LIFT.bench;

const WALK_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown'];
const STEP_LENGTH = 1.6; // metres: two steps a second at a walk, three at a run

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
    this.phoneView = null;
    this.avatars = new Map();
    this.seated = null;
    this.atriumSeat = null;
    this.room = null;
    this.inputPaused = false;
    this.sounds = new Sounds();
    this.stride = 0;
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
    const scene = (this.hall = new THREE.Group());
    this.scene.add(scene);
    this.sky = new THREE.HemisphereLight('#fff7df', '#89927e', 2.7);
    this.scene.add(this.sky);
    const sun = new THREE.DirectionalLight('#fff0ca', 3.6);
    this.sun = sun;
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
    this.scene.add(sun, sun.target);
    // The atrium's limestone tiles, brass inlay and tree rings are one Blender model
    // (blender/make_architecture.py). This slab under them shows through the grout lines.
    box(scene, 35, 0.2, 43.3, 0, -0.13, 0.65, mat('#aaa28e'));
    addModel(scene, '/models/atrium-floor.glb', { grain: { Tile: stoneGrain } });
    // A high pitched glass roof on king-post timber trusses (blender/make_roof.py): the ridge,
    // purlins, glazing and the gable over the back wall are one model, and one truss model is
    // repeated every 3 m.
    addModel(scene, '/models/atrium-roof.glb');
    addInstances(
      scene,
      '/models/atrium-truss.glb',
      Array.from({ length: 15 }, (_, k) => ({ x: 0, z: -20 + 3 * k })),
      { castShadow: true },
    );
    for (const x of [-5.9, 5.9]) {
      box(scene, 0.3, 0.4, 43, x, 5.5, 1, palette.wood, true);
      for (const z of [-19, -6, 6, 19]) {
        box(scene, 0.52, 5.5, 0.55, x, 2.75, z, palette.plaster, true);
        box(scene, 0.7, 0.14, 0.74, x, 0.07, z, palette.stone);
      }
    }
    // Leave a real opening in the entrance wall directly behind spawn.
    box(scene, 12.3, 6, 0.3, 0, 3, -20.2, palette.plaster);
    for (const side of [-1, 1]) box(scene, 5.08, 6, 0.3, side * 3.61, 3, 22.15, palette.plaster);
    box(scene, 2.14, 3, 0.3, 0, 4.5, 22.15, palette.plaster);
    this.extension = buildExtension({
      scene: this.scene,
      addModel,
      makeFigure,
      box,
      mat,
      textPanel,
      woodGrain,
      palette,
    });
    // A large C.A. logo in relief above the reception desk, traced from public/ca-logo.png
    // (blender/make_logo.py).
    addModel(scene, '/models/ca-logo.glb', { z: -20.05, shadow: false });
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
    // Someone behind the desk to welcome people in.
    const greeter = makeFigure(SHIRT_COLORS[4]);
    greeter.position.set(GREETER.x, 0, GREETER.z);
    greeter.rotation.y = Math.PI; // the figure faces -z; turn it toward the atrium
    scene.add(greeter);
    // Both answer to E or a click. Only the greeter offers a hint; the bell is there to be found.
    const unseen = new THREE.MeshBasicMaterial({ visible: false });
    const greeting = box(scene, 1.1, 1.8, 0.44, GREETER.x, 0.9, GREETER.z, unseen);
    greeting.userData = { type: 'staff', pitch: 0.85 };
    const bell = box(scene, 0.19, 0.17, 0.19, 0.9, 1.23, -17.85, unseen);
    bell.userData = { type: 'bell', pitch: 2100 };
    this.desk = [greeting, bell];
    this.targets.push(...this.desk);
    // The phone on the desk, facing visitors.
    this.addPhone({ x: 0.3, y: 1.18, z: -17.82, rotationY: 0 });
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
      // A little garden sign pushed into the planter's soil, facing the front of the hall.
      addModel(scene, '/models/reading-sign.glb', {
        x: tree.x,
        y: 0.6,
        z: tree.z + 0.95,
        faces: {
          SignFace: makeTextTexture('Sit. Read. Breathe.', 'BIG BOOK READING SPOT', 1.1, 0.36, {
            background: '#415c4b',
            fontSize: 85,
          }),
        },
      });
    }
    // Pendant lights (blender/make_lights.py) hang from the roof purlins on long cords; the
    // model's origin is where it is fixed, 6.41 m up (the purlins' underside, see make_roof.py).
    for (const z of [14, 0, -14])
      for (const x of [-3.8, 3.8]) addModel(scene, '/models/hall-pendant.glb', { x, y: 6.41, z });
    this.hallBays = [];
    this.roomBays = [];
    this.corniceBays = [];
    for (const meeting of this.meetings) this.buildRoom(meeting);
    // Fill the atrium walls between the room entrances.
    for (const s of [-1, 1]) {
      const sorted = this.meetings
        .filter((m) => roomSign(m) === s)
        .sort((a, b) => a.position - b.position);
      let edge = -20.3;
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
      if (edge < 22.2)
        box(scene, 0.35, 5.4, 22.2 - edge, s * 6, 2.7, (22.2 + edge) / 2, palette.plaster);
    }
    this.buildTrim();
  }

  // Panelled dado and crown moulding (blender/make_architecture.py), repeated along every wall.
  // Door casings are left clear, and each room's dado takes that meeting's colour.
  buildTrim() {
    const bays = this.hallBays;
    for (const s of [-1, 1]) {
      let start = -20;
      for (const m of this.meetings
        .filter((meeting) => roomSign(meeting) === s)
        .sort((a, b) => a.position - b.position)) {
        wallBays(bays, {
          axis: 'z',
          at: s * 5.81,
          from: start,
          to: m.position - 1.36,
          normal: { x: -s, z: 0 },
        });
        start = m.position + 1.36;
      }
      wallBays(bays, { axis: 'z', at: s * 5.81, from: start, to: 22, normal: { x: -s, z: 0 } });
    }
    wallBays(bays, { axis: 'x', at: -20.05, from: -5.81, to: 5.81, normal: { x: 0, z: 1 } });
    for (const [from, to] of [
      [-5.81, -1.36],
      [1.36, 5.81],
    ])
      wallBays(bays, { axis: 'x', at: 22, from, to, normal: { x: 0, z: -1 } });
    addInstances(this.hall, '/models/wall-hall.glb', bays);
    addInstances(this.hall, '/models/wall-room.glb', this.roomBays);
    addInstances(this.hall, '/models/wall-cornice.glb', this.corniceBays);
  }

  buildRoom(meeting) {
    const scene = this.hall,
      s = roomSign(meeting),
      z = meeting.position,
      center = roomCenter(meeting);
    // Oak boards in a walnut border are a Blender model; this slab shows through the board joints.
    box(scene, 10.8, 0.05, 9.8, s * 11.4, -0.025, z, subfloor);
    addModel(scene, '/models/room-floor.glb', { x: s * 11.4, z, grain: { Plank: woodGrain } });
    // The dado and crown moulding on the room's four walls (the far wall, with its ledge and
    // screen, only gets the crown).
    const near = s * 6.19,
      far = s * 16.85,
      across = [Math.min(near, far), Math.max(near, far)];
    const rail = { color: meeting.color };
    for (const [wallZ, nz] of [
      [z + 4.95, -1],
      [z - 4.95, 1],
    ])
      wallBays(this.roomBays, {
        axis: 'x',
        at: wallZ,
        from: across[0],
        to: across[1],
        normal: { x: 0, z: nz },
        ...rail,
      });
    wallBays(this.roomBays, {
      axis: 'z',
      at: near,
      from: z - 4.95,
      to: z - 1.36,
      normal: { x: s, z: 0 },
      ...rail,
    });
    wallBays(this.roomBays, {
      axis: 'z',
      at: near,
      from: z + 1.36,
      to: z + 4.95,
      normal: { x: s, z: 0 },
      ...rail,
    });
    wallBays(this.corniceBays, {
      axis: 'z',
      at: far,
      from: z - 4.95,
      to: z + 4.95,
      normal: { x: -s, z: 0 },
    });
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
    // The woven rug, the central table with its flowers, candle and books, and the potted tree in
    // the corner are Blender models (blender/make_room.py). Their "Accent" material takes this
    // meeting's colour.
    addModel(scene, '/models/room-rug.glb', {
      x: center.x,
      z,
      tint: { Accent: meeting.color },
    });
    addModel(scene, '/models/room-table.glb', {
      x: center.x,
      z,
      rotationY: s < 0 ? Math.PI : 0,
      tint: { Accent: meeting.color },
    });
    // A phone in a dock on the table, turned toward the door, that opens the app links.
    this.addPhone({
      x: center.x - s * 0.42,
      y: 0.5,
      z: z - 0.05,
      rotationY: (-s * Math.PI) / 2,
      meeting,
    });
    for (let i = 0; i < meeting.capacity; i++) this.targets.push(chair(scene, meeting, i));
    addModel(scene, '/models/room-tree.glb', {
      x: s * 15.6,
      z: z - 3.8,
      rotationY: s * 0.9,
      tint: { Accent: meeting.color },
    });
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
      // A large wall-mounted TV (blender/make_room.py) with a soundbar on the ledge below. The
      // hall paints the screen; an invisible box over it is the click target.
      addModel(scene, '/models/room-tv.glb', {
        x: s * 16.85,
        z,
        rotationY: rot,
        faces: {
          ScreenFace: makeTextTexture(
            'Join the conversation',
            meeting.demo ? 'EXAMPLE ZOOM ROOM · CLICK TO SET UP' : 'CLICK TO JOIN ZOOM',
            5.6,
            3.15,
            { background: '#253e38', fontSize: 72 },
          ),
        },
      });
      const screen = box(
        scene,
        0.2,
        3.15,
        5.6,
        s * 16.75,
        2.75,
        z,
        new THREE.MeshBasicMaterial({ visible: false }),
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
    // Coffered beams, a ceiling rose and a drum pendant over the table (blender/make_roof.py).
    addModel(scene, '/models/room-ceiling.glb', {
      x: center.x,
      z,
      rotationY: s < 0 ? Math.PI : 0,
      shadow: false, // the flat ceiling above already keeps the sun out
    });
  }

  // A phone in its dock on a table or desk. Looking at it and pressing E (or clicking) picks it up.
  addPhone({ x, y, z, rotationY, meeting }) {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotationY;
    this.hall.add(group);
    const spot = { group, phone: null };
    addModel(group, '/models/phone-stand.glb');
    createPhone(getPhoneScreens().idle.texture)
      .then(({ model }) => {
        model.position.set(0, PHONE_DOCK.y, PHONE_DOCK.z);
        model.rotation.x = -PHONE_DOCK.tilt;
        group.add(model);
        spot.phone = model;
      })
      .catch((error) => console.error('Could not load the phone model', error));
    // An invisible box over the dock keeps the phone easy to aim at and click.
    const target = box(
      group,
      0.16,
      0.18,
      0.16,
      0,
      0.09,
      -0.04,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    target.userData = { type: 'phone', meeting, spot };
    this.targets.push(target);
  }

  // Lifts the phone out of its dock and floats it up in front of the viewer, screen showing the
  // iOS and Android buttons. Clicking a button opens that store; clicking elsewhere, E or Esc puts
  // the phone back.
  async openPhone(spot) {
    if (this.phoneView || !spot.phone) return;
    const { model, screenMesh } = await createPhone(getPhoneScreens().open.texture);
    if (this.phoneView) return;
    const float = new THREE.Group();
    float.add(model);
    spot.phone.updateWorldMatrix(true, false);
    const startPos = new THREE.Vector3(),
      startQuat = new THREE.Quaternion(),
      startScale = new THREE.Vector3();
    spot.phone.matrixWorld.decompose(startPos, startQuat, startScale);
    float.position.copy(startPos);
    float.quaternion.copy(startQuat);
    this.scene.add(float);
    spot.phone.visible = false;
    this.phoneView = {
      spot,
      float,
      screen: screenMesh,
      startPos,
      startQuat,
      t: 0,
      dir: 1,
    };
    this.currentTarget = null;
    this.callbacks.onPhoneView?.(true);
  }
  closePhone() {
    const view = this.phoneView;
    if (!view || view.dir < 0) return;
    view.dir = -1;
    this.callbacks.onPhoneView?.(false);
  }
  updatePhone(dt, time) {
    const view = this.phoneView;
    if (!view) return;
    if (!this.active) this.closePhone();
    view.t = THREE.MathUtils.clamp(view.t + (view.dir * dt) / 0.8, 0, 1);
    if (view.dir < 0 && view.t === 0) {
      this.scene.remove(view.float);
      view.spot.phone.visible = true;
      this.phoneView = null;
      return;
    }
    const e = view.t < 0.5 ? 4 * view.t ** 3 : 1 - (-2 * view.t + 2) ** 3 / 2;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const goal = this.camera.position.clone().addScaledVector(forward, PHONE_VIEW_DISTANCE);
    goal.y += 0.03; // a touch above the eye line, clear of the links below
    view.float.position.lerpVectors(view.startPos, goal, e);
    view.float.position.y += Math.sin(Math.PI * e) * 0.12; // a little arc up out of the dock
    // Face the viewer, with a slow, gentle sway once it has arrived.
    const sway = e === 1 ? Math.sin(time * 1.4) * 0.025 : 0;
    const goalQuat = this.camera.quaternion
      .clone()
      .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(sway * 0.6, sway, 0)));
    view.float.quaternion.slerpQuaternions(view.startQuat, goalQuat, e);
    view.float.scale.setScalar(THREE.MathUtils.lerp(1, PHONE_VIEW_SCALE, e));
  }
  // A click while the phone is held: a button on the screen opens its store, anywhere else puts
  // the phone away.
  phoneClick(event) {
    const view = this.phoneView;
    if (!view || view.t < 0.9 || view.dir < 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(
      new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      ),
      this.camera,
    );
    const hit = this.raycaster.intersectObject(view.float, true)[0];
    if (!hit) return this.closePhone();
    if (hit.object !== view.screen || !hit.uv) return;
    // The screen's UVs run from the top-left of the canvas.
    const { buttons } = getPhoneScreens().open;
    const x = hit.uv.x * 512,
      y = hit.uv.y * Math.round((512 * 0.1491) / 0.0671);
    for (const [id, b] of Object.entries(buttons))
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)
        window.open(APP_LINKS[id], '_blank', 'noopener,noreferrer');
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
      if (this.pickup && ['Escape', 'KeyE'].includes(e.code)) return this.putDown();
      if (this.phoneView && ['Escape', 'KeyE'].includes(e.code)) return this.closePhone();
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
      // Footsteps come later, from the animation, when a browser may refuse to start audio.
      if (!e.repeat && WALK_KEYS.includes(e.code)) this.sounds.start();
      if (!e.repeat && e.code === 'KeyM') this.callbacks.onMute?.();
      if (!e.repeat && e.code === 'KeyF') this.callbacks.onDirectory?.();
      if (!e.repeat && this.seated !== null && WALK_KEYS.includes(e.code))
        this.callbacks.onStand?.();
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.onClick = (e) => {
      if (this.phoneView) return this.phoneClick(e);
      if (this.active && !this.inputPaused) {
        if (this.locked) this.interact();
        else {
          const rect = this.renderer.domElement.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            (2 * (e.clientX - rect.left)) / rect.width - 1,
            1 - (2 * (e.clientY - rect.top)) / rect.height,
          );
          const selected = this.extensionTarget(ndc) || this.deskTarget(ndc);
          if (selected) this.interact(selected);
          else this.lock();
        }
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
    this.clearPickup();
    this.active = true;
    this.sounds.load();
    this.camera.position.set(0, 1.68, 19);
    this.yaw = 0;
    this.pitch = 0;
  }
  navigate(meeting, inside = false) {
    this.clearPickup();
    this.stand();
    if (inside) {
      this.sounds.start();
      this.openDoors.add(meeting.id);
    }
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
    this.clearPickup();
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
    this.camera.position.set(
      position.x,
      1.205 + benchLift(this.atriumSeat) + floorHeight(position.x, position.z, position.basement),
      position.z,
    );
    this.yaw = position.yaw;
    this.pitch = treeId === BACK_ROW ? 0.055 : 0;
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
    const { x, z } = this.camera.position;
    this.camera.position.y = 1.68 + floorHeight(x, z, this.inBasement());
  }
  // Counts the visitor's steps since they were at x, z. Returns how far their view bobs: it is lowest
  // as a foot lands, which sounds on tile in the atrium and on wood on the stairs and in the shop.
  stepAlong(x, z) {
    const p = this.camera.position,
      walked = this.jumpHeight === 0 ? Math.hypot(p.x - x, p.z - z) : 0;
    if (!walked) {
      this.stride = 0.75; // the next foot is about to land
      return 0;
    }
    this.stride += walked / STEP_LENGTH;
    if (this.stride >= 1) {
      this.stride %= 1;
      if (!roomAt(this.meetings, p.x, p.z))
        this.sounds.step(
          this.inBasement() || ['atrium', 'lower'].includes(areaAt(p)) ? 'tile' : 'wood',
        );
    }
    return Math.cos(this.stride * Math.PI * 2) * -0.018;
  }
  // The handle sounds as a door starts to open, and the latch as it meets its frame.
  doorSound(door, open, gap) {
    if (open && !door.ajar) this.sounds.play('door-open');
    else if (!open && door.ajar && Math.abs(gap) < 0.07) this.sounds.play('door-close');
    else return;
    door.ajar = open;
  }
  inBasement() {
    const { x, y, z } = this.camera.position;
    return y < 0 && (z >= SHOP_ENTRY || x < -5);
  }
  goToBasementSpot(spot) {
    this.stand();
    this.keys.clear();
    this.touchMove = { x: 0, y: 0 };
    this.pitch = 0;
    const position =
      spot === 'speaker'
        ? basementPosition(0, -3.42)
        : spot === 'gallery'
          ? basementPosition(0, 1.8, Math.PI)
          : spot === 'stairs'
            ? basementPosition(0, 0, -Math.PI / 2)
            : basementPosition(0, spot.z, (-spot.side * Math.PI) / 2);
    this.camera.position.set(
      position.x,
      1.68 + floorHeight(position.x, position.z, true),
      position.z,
    );
    this.yaw = position.yaw;
    this.currentTarget = null;
  }
  goToShopSpot(spot) {
    this.stand();
    this.keys.clear();
    this.touchMove = { x: 0, y: 0 };
    this.pitch = 0;
    this.yaw = Math.PI;
    let x = 0,
      z = 17.25;
    if (spot === 'lower' || spot === 'upper') {
      z = 23.6;
      if (spot === 'lower') {
        x = -3;
        this.pitch = -0.13;
      }
    } else if (spot === 'counter') {
      z = 47.75;
      this.pitch = 0.04;
    } else if (spot === 'exit') {
      z = 36;
      this.yaw = 0;
    } else if (spot?.side) {
      x = 3.78 * spot.side;
      z = spot.z + spot.side * 0.2035;
      this.yaw = (-spot.side * Math.PI) / 2;
      this.pitch = -0.145;
    }
    this.camera.position.set(x, 1.68 + floorHeight(x, z), z);
    this.currentTarget = null;
  }
  extensionTarget(ndc) {
    const { z } = this.camera.position;
    if (z < 17) return null;
    this.raycaster.setFromCamera(ndc, this.camera);
    const portal = this.raycaster.intersectObjects(this.extension.targets, false)[0];
    if (portal && portal.distance < (z < 22 ? 5.2 : 3.65)) {
      const door = portal.object.userData;
      if (!this.openDoors.has(door.id) || Math.abs(z - door.z) > 0.63) return door;
    }
    if (this.inBasement() && this.basement) {
      if (this.atriumSeat) return null;
      const target = this.raycaster.intersectObjects(this.basement.targets, false)[0];
      if (!target || target.distance > target.object.userData.reach) return null;
      return target.object.userData;
    }
    if (z < SHOP_ENTRY || !this.products) return null;
    const hit = this.raycaster.intersectObjects(this.products, false)[0];
    if (hit?.distance < 2.55) return hit.object.userData;
    const spot =
      !this.atriumSeat && this.raycaster.intersectObjects(this.extension.spots, false)[0];
    if (spot && spot.distance < (spot.object.userData.reach ?? 2.55)) return spot.object.userData;
    return null;
  }
  deskTarget(ndc) {
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.desk, false)[0];
    return hit?.distance < 3 && !this.atriumSeat ? hit.object.userData : null;
  }
  putDown() {
    if (!this.pickup || this.pickup.returning) return;
    this.pickup.returning = true;
    this.callbacks.onPickup?.(null);
  }
  clearPickup() {
    if (!this.pickup) return;
    this.pickup.dispose();
    this.pickup = null;
    this.callbacks.onPickup?.(null);
  }
  interact(target = this.currentTarget) {
    if (!target) return;
    if (['portal', 'door', 'poster'].includes(target.type)) this.sounds.start();
    if (target.type === 'locked') return this.callbacks.onNotice?.('This door is locked.');
    if (target.type === 'gallery-poster') {
      this.sounds.play('page-turn');
      this.callbacks.onGalleryPoster?.(target.poster);
      return;
    }
    if (target.type === 'bell') return this.sounds.ding(target.pitch);
    if (target.type === 'staff') {
      if (!this.sounds.say('Hello there.', target.pitch))
        this.callbacks.onNotice?.('“Hello there.”');
      return;
    }
    if (target.type === 'portal') {
      if (this.openDoors.has(target.id)) {
        if (Math.abs(this.camera.position.z - target.z) > 0.63) this.openDoors.delete(target.id);
      } else this.openDoors.add(target.id);
      return;
    }
    if (target.type === 'product' && !this.pickup) {
      this.pickup = new Pickup(target, this.camera);
      this.touchMove = { x: 0, y: 0 };
      this.pause(true);
      this.callbacks.onPickup?.({ item: target.item, department: target.department });
      return;
    }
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
    if (target.type === 'phone') this.openPhone(target.spot);
    if (target.type === 'tree-seat' && !this.room)
      this.callbacks.onTreeSeat?.(target.treeId, target.index);
    if (target.type === 'reading') this.callbacks.onRead?.();
  }
  setMembers(guests, selfId) {
    const ids = new Set(guests.filter((g) => g.id !== selfId).map((g) => g.id));
    for (const [id, avatar] of this.avatars)
      if (!ids.has(id)) {
        this.scene.remove(avatar);
        // Only the name label is this person's own; the figure shares its model's resources.
        this.disposeObject(avatar.userData.label);
        this.avatars.delete(id);
      }
    for (const guest of guests) {
      if (guest.id === selfId) continue;
      let avatar = this.avatars.get(guest.id);
      if (!avatar) {
        avatar = new THREE.Group();
        avatar.userData.figure = makeFigure(guest.shirt);
        avatar.add(avatar.userData.figure);
        this.scene.add(avatar);
        this.avatars.set(guest.id, avatar);
      }
      const role = guest.moderator ? 'Moderator' : guest.chairperson ? 'Chairperson' : '';
      if (avatar.userData.role !== role) {
        const previous = avatar.userData.label;
        if (previous) {
          avatar.remove(previous);
          this.disposeObject(previous);
        }
        avatar.userData.role = role;
        avatar.userData.label = textPanel(
          avatar,
          guest.name,
          role,
          1.4,
          role ? 0.54 : 0.37,
          0,
          2.08,
          0,
          0,
          { fontSize: 140, subFontSize: 64, subColor: '#f7d697' },
        );
      }
      const seated = guest.seat !== null || Boolean(guest.atriumSeat);
      avatar.userData.roomId = guest.roomId;
      avatar.userData.lift = guest.atriumSeat
        ? benchLift(guest.atriumSeat)
        : seated
          ? SEATED_LIFT.chair
          : 0;
      avatar.userData.figure.userData.setPose(seated);
      // People sit close together on the shop's bench, so their names are smaller there.
      const onShopBench = [SHOP_BENCH.id, BACK_ROW].includes(guest.atriumSeat?.treeId);
      avatar.userData.label.scale.setScalar(onShopBench ? 0.5 : 1);
      avatar.userData.label.position.y = onShopBench ? 1.6 : seated ? 1.72 : 2.02;
      const placed = Boolean(avatar.userData.target);
      this.moveMember(guest.id, guest.position);
      // Someone who has just appeared stands where they are rather than gliding in.
      if (!placed && avatar.userData.target) {
        avatar.position.copy(avatar.userData.target);
        avatar.userData.figure.rotation.y = avatar.userData.yaw;
      }
    }
  }
  moveMember(id, position) {
    const avatar = this.avatars.get(id);
    if (avatar && position) {
      avatar.userData.target = new THREE.Vector3(
        position.x,
        floorHeight(position.x, position.z, position.basement) + avatar.userData.lift,
        position.z,
      );
      avatar.userData.yaw = position.yaw || 0;
    }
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
      if (!this.inputPaused && !this.pickup) {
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
          const p = this.camera.position,
            { x, z } = p;
          const lower = p.y < 0;
          if (canWalk(this.meetings, this.openDoors, p.x + dx, p.z, lower)) p.x += dx;
          if (canWalk(this.meetings, this.openDoors, p.x, p.z + dz, lower)) p.z += dz;
          // A wee hop: only from the ground, with simple gravity.
          if (this.jumpRequested && this.jumpHeight === 0) this.jumpVelocity = 2.6;
          this.jumpRequested = false;
          if (this.jumpVelocity !== 0 || this.jumpHeight > 0) {
            this.jumpVelocity -= 12 * dt;
            this.jumpHeight = Math.max(0, this.jumpHeight + this.jumpVelocity * dt);
            if (this.jumpHeight === 0) this.jumpVelocity = 0;
          }
          p.y =
            1.68 +
            floorHeight(p.x, p.z, this.inBasement()) +
            this.jumpHeight +
            this.stepAlong(x, z);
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
        this.callbacks.onPosition?.({ x: p.x, z: p.z, yaw: this.yaw, basement: this.inBasement() });
        this.lastSend = time;
      }
      this.camera.updateMatrixWorld();
      const aim = new THREE.Vector2(0, 0);
      this.raycaster.setFromCamera(aim, this.camera);
      const hit =
        p.z < 22 &&
        this.raycaster
          .intersectObjects(this.targets)
          .find(
            (hit) =>
              hit.distance < (['screen', 'poster'].includes(hit.object.userData.type) ? 7 : 3),
          );
      this.currentTarget = this.extensionTarget(aim) || hit?.object?.userData || null;
      if (
        ['chair', 'poster', 'phone'].includes(this.currentTarget?.type) &&
        this.currentTarget.meeting &&
        this.currentTarget.meeting.id !== room
      )
        this.currentTarget = null;
      if (!this.currentTarget && this.seated === null && p.z < 22) {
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
      if (this.atriumSeat)
        this.currentTarget = this.atriumSeat.treeId === BACK_ROW ? null : { type: 'reading' };
      const target = this.currentTarget;
      const hint =
        target?.hint ??
        (target?.type === 'portal'
          ? `${this.openDoors.has(target.id) ? 'Close' : 'Open'} ${p.z > target.z ? target.back : target.label}`
          : target?.type === 'product'
            ? `Pickup · ${target.item.name}`
            : target?.type === 'door'
              ? `${this.openDoors.has(target.meeting.id) ? 'Close' : 'Open'} ${target.meeting.name}`
              : target?.type === 'chair'
                ? 'Take a seat'
                : target?.type === 'phone'
                  ? 'Get the C.A. Meeting Finder app'
                  : target?.type === 'poster'
                    ? `Read ${POSTERS.find((poster) => poster.id === target.posterId)?.short}`
                    : target?.type === 'screen'
                      ? 'Open Zoom meeting'
                      : target?.type === 'tree-seat'
                        ? target.treeId === SHOP_BENCH.id
                          ? 'Sit'
                          : 'Sit under the tree'
                        : target?.type === 'reading'
                          ? 'Sit & read the Big Book'
                          : target?.type === 'staff'
                            ? 'Say hello'
                            : '');
      if (hint !== this.lastHint) {
        this.lastHint = hint;
        this.callbacks.onHint?.(hint);
      }
    }
    this.updatePhone(dt, time);
    const z = this.camera.position.z;
    const lookingBack = Math.cos(this.yaw);
    const below = this.camera.position.y < 0;
    const downstairs = this.inBasement();
    if (!this.basement && below) {
      this.basement = buildBasement({
        scene: this.scene,
        box,
        mat,
        textPanel,
        addModel,
        addInstances,
        makeFigure,
        woodGrain,
      });
    }
    if (this.basement) {
      this.basement.root.visible = below && (downstairs || lookingBack < 0.65);
      if (downstairs) this.basement.animate(time);
    }
    this.hall.visible = !downstairs && (z < 25 || (z <= SHOP_ENTRY && lookingBack > -0.6));
    this.extension.shop.visible = !below && (z >= SHOP_ENTRY || (z > 24 && lookingBack < 0.6));
    const dim = THREE.MathUtils.clamp(-this.camera.position.y / 1.85, 0, 1);
    this.sky.intensity = 2.7 - 1.24 * dim;
    this.sun.intensity = 3.6 - 2.76 * dim;
    // Move the shadow camera along with the visitor, preserving the direction of sunlight.
    this.sun.target.position.z = THREE.MathUtils.clamp((z - 22) * 4, 0, 40);
    this.sun.position.z = this.sun.target.position.z + 8;
    if (!this.products && !below && z > 24 && this.camera.position.x > -1.5) {
      this.extension.furnishShop();
      this.products = buildDisplays(this.extension.shop, loadModel);
    }
    for (const door of this.extension.doors) {
      const { id, hinge } = door;
      // The lower door swings back onto its landing, keeping both branches clear.
      const open = id === SHOP_DOOR ? -0.12 : id === BASEMENT_DOOR ? -Math.PI + 0.12 : 0;
      const goal = this.openDoors.has(id) ? open : -Math.PI / 2;
      hinge.rotation.y = THREE.MathUtils.damp(hinge.rotation.y, goal, 9, dt);
      this.doorSound(door, this.openDoors.has(id), hinge.rotation.y - goal);
    }
    for (const door of this.doors) {
      const goal = this.openDoors.has(door.meeting.id)
        ? roomSign(door.meeting) * Math.PI * 0.48
        : 0;
      door.hinge.rotation.y = THREE.MathUtils.damp(door.hinge.rotation.y, goal, 8, dt);
      this.doorSound(door, this.openDoors.has(door.meeting.id), door.hinge.rotation.y - goal);
    }
    for (const avatar of this.avatars.values()) {
      avatar.visible = !this.active || avatar.userData.roomId === this.room;
      if (avatar.userData.target) {
        const { x, z } = avatar.position;
        avatar.position.lerp(avatar.userData.target, Math.min(1, dt * 12));
        // Turn the figure the short way round toward where they are facing.
        const { figure, yaw } = avatar.userData;
        const turn = Math.atan2(
          Math.sin(yaw - figure.rotation.y),
          Math.cos(yaw - figure.rotation.y),
        );
        figure.rotation.y += turn * Math.min(1, dt * 12);
        const dx = avatar.position.x - x,
          dz = avatar.position.z - z,
          distance = Math.hypot(dx, dz);
        // The figure faces -z, so this is how far they went the way they are facing.
        const ahead = -dx * Math.sin(figure.rotation.y) - dz * Math.cos(figure.rotation.y);
        // Sidestepping walks forward; only clearly backwards movement reverses the steps.
        figure.userData.walk(ahead < -distance / 2 ? -distance : distance, dt);
      }
      avatar.userData.label.quaternion.copy(this.camera.quaternion);
    }
    this.renderer.render(this.scene, this.camera);
    if (this.pickup) {
      this.pickup.render(this.renderer, this.camera.aspect, dt);
      if (this.pickup.returning && this.pickup.t === 0) this.clearPickup();
    }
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
    this.clearPickup();
    this.sounds.dispose();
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
