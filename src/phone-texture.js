import * as THREE from 'three';

// Screens for the phone model (blender/make_phone.py). The phone's ScreenFace is 0.0671 x 0.1491 m,
// so the canvases use that aspect. `makePhoneScreen('idle')` is what the phone shows while it sits on
// a table; 'open' is the screen once it has been picked up, with an iOS and an Android button.
// The buttons' rectangles (in canvas pixels) are returned so the hall can tell what was tapped.
export const PHONE_SCREEN = { width: 512, height: Math.round((512 * 0.1491) / 0.0671) };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function paintLogo(ctx, texture, cx, cy, size, ring) {
  // The logo is a green mark on white: sit it on a round white badge.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, size / 2 + ring, 0, Math.PI * 2);
  ctx.fill();
  const image = new Image();
  image.onload = () => {
    ctx.drawImage(image, cx - size / 2, cy - size / 2, size, size);
    texture.needsUpdate = true;
  };
  image.src = '/ca-logo.png';
}

function statusBar(ctx, color) {
  ctx.fillStyle = color;
  ctx.font = '600 30px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('9:41', 48, 52);
  // Signal, and a battery.
  for (let i = 0; i < 4; i++) ctx.fillRect(366 + i * 11, 58 - i * 6, 7, 6 + i * 6);
  roundRect(ctx, 422, 40, 44, 22, 6);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  roundRect(ctx, 426, 44, 30, 14, 3);
  ctx.fill();
}

export function makePhoneScreen(kind) {
  const { width, height } = PHONE_SCREEN;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.flipY = false; // glTF UVs start at the top-left of the image
  const buttons = {};
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (kind === 'idle') {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#2f5a4a');
    sky.addColorStop(1, '#1c342d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    statusBar(ctx, '#e8efe6');
    ctx.textAlign = 'center';
    paintLogo(ctx, texture, width / 2, 420, 250, 14);
    ctx.fillStyle = '#f5efdd';
    ctx.font = '500 58px Georgia';
    ctx.fillText('Meeting Finder', width / 2, 640);
    ctx.fillStyle = '#c9d6c6';
    ctx.font = '500 27px sans-serif';
    ctx.fillText('FIND A C.A. MEETING NEAR YOU', width / 2, 702);
    ctx.fillStyle = 'rgba(245, 239, 221, 0.16)';
    roundRect(ctx, 96, 900, 320, 78, 39);
    ctx.fill();
    ctx.fillStyle = '#f5efdd';
    ctx.font = '600 29px sans-serif';
    ctx.fillText('Get the app', width / 2, 939);
    ctx.fillStyle = 'rgba(245, 239, 221, 0.5)';
    roundRect(ctx, 176, height - 38, 160, 8, 4);
    ctx.fill();
    return { texture, buttons };
  }

  // The picked-up phone: a cream page with the two store buttons.
  ctx.fillStyle = '#f4f0e4';
  ctx.fillRect(0, 0, width, height);
  const header = ctx.createLinearGradient(0, 0, 0, 380);
  header.addColorStop(0, '#2f5a4a');
  header.addColorStop(1, '#244638');
  ctx.fillStyle = header;
  ctx.fillRect(0, 0, width, 380);
  statusBar(ctx, '#e8efe6');
  ctx.textAlign = 'center';
  paintLogo(ctx, texture, width / 2, 188, 170, 10);
  ctx.fillStyle = '#f5efdd';
  ctx.font = '500 46px Georgia';
  ctx.fillText('C.A. Meeting Finder', width / 2, 318);
  ctx.fillStyle = '#3f5546';
  ctx.font = '600 28px sans-serif';
  ctx.fillText('GET THE APP', width / 2, 440);
  ctx.fillStyle = '#747b67';
  ctx.font = '500 24px sans-serif';
  ctx.fillText('Choose your phone', width / 2, 480);

  const draw = (id, y, color, title, subtitle) => {
    const rect = { x: 44, y, w: width - 88, h: 230 };
    buttons[id] = rect;
    ctx.fillStyle = 'rgba(30, 50, 42, 0.16)';
    roundRect(ctx, rect.x, rect.y + 8, rect.w, rect.h, 40);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 40);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 86px sans-serif';
    ctx.fillText(title, width / 2, rect.y + 96);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = '500 29px sans-serif';
    ctx.fillText(subtitle, width / 2, rect.y + 170);
  };
  draw('ios', 520, '#25332e', 'iOS', 'Download on the App Store');
  draw('android', 790, '#2c7a56', 'Android', 'Get it on Google Play');
  ctx.fillStyle = '#747b67';
  ctx.font = '500 23px sans-serif';
  ctx.fillText('Tap a button to open the store', width / 2, 1085);
  ctx.fillStyle = 'rgba(63, 85, 70, 0.4)';
  roundRect(ctx, 176, height - 38, 160, 8, 4);
  ctx.fill();
  return { texture, buttons };
}
