import * as THREE from 'three';
import { POSTER_SIZE } from '../shared/posters.js';

// Draws a wall poster (title, rule and a numbered list) onto a canvas texture. Both posters share
// one font size, chosen so the longer text still fits, so the pair look like a matching set.
const WIDTH = 1024;
const HEIGHT = Math.round((WIDTH * POSTER_SIZE.height) / POSTER_SIZE.width);
const MARGIN = 92;
const TOP = 112;
const BOTTOM = 118;
const TITLE_PX = 60;
const SERIF = 'Georgia, "Times New Roman", serif';

function wrap(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const attempt = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(attempt).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = attempt;
  }
  if (line) lines.push(line);
  return lines;
}

function layout(ctx, poster, px) {
  const inner = WIDTH - 2 * MARGIN;
  ctx.font = `700 ${TITLE_PX}px ${SERIF}`;
  const titleLines = wrap(ctx, poster.title, inner);
  ctx.font = `600 ${px}px ${SERIF}`;
  const numberWidth = ctx.measureText('12.').width + px * 0.55;
  ctx.font = `500 ${px}px ${SERIF}`;
  const items = poster.items.map((text) => wrap(ctx, text, inner - numberWidth));
  const lineHeight = px * 1.38;
  const gap = px * 0.62;
  const titleHeight = titleLines.length * TITLE_PX * 1.15;
  const head = TOP + titleHeight + 78;
  const body = items.reduce((sum, lines) => sum + lines.length * lineHeight + gap, 0) - gap;
  return { titleLines, items, numberWidth, lineHeight, gap, head, height: head + body + BOTTOM };
}

let fitted;
function fitFontSize(ctx, posters) {
  if (fitted) return fitted;
  for (let px = 36; px >= 18; px--)
    if (posters.every((poster) => layout(ctx, poster, px).height <= HEIGHT)) return (fitted = px);
  return (fitted = 18);
}

export function makePosterTexture(poster, allPosters) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  const px = fitFontSize(ctx, allPosters);
  const { titleLines, items, numberWidth, lineHeight, gap, head } = layout(ctx, poster, px);

  ctx.fillStyle = '#f4eedb';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.strokeStyle = '#c9bf9d';
  ctx.lineWidth = 3;
  ctx.strokeRect(34, 34, WIDTH - 68, HEIGHT - 68);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(46, 46, WIDTH - 92, HEIGHT - 92);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#2f4a3b';
  ctx.font = `700 ${TITLE_PX}px ${SERIF}`;
  titleLines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, TOP + 44 + i * TITLE_PX * 1.15));

  // A short brass rule with a diamond in the middle.
  const ruleY = head - 30;
  ctx.strokeStyle = '#bbaa72';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(WIDTH / 2 - 150, ruleY);
  ctx.lineTo(WIDTH / 2 - 16, ruleY);
  ctx.moveTo(WIDTH / 2 + 16, ruleY);
  ctx.lineTo(WIDTH / 2 + 150, ruleY);
  ctx.stroke();
  ctx.fillStyle = '#bbaa72';
  ctx.beginPath();
  ctx.moveTo(WIDTH / 2, ruleY - 9);
  ctx.lineTo(WIDTH / 2 + 9, ruleY);
  ctx.lineTo(WIDTH / 2, ruleY + 9);
  ctx.lineTo(WIDTH / 2 - 9, ruleY);
  ctx.fill();

  ctx.textAlign = 'left';
  let y = head + px;
  items.forEach((lines, index) => {
    ctx.fillStyle = '#5f7a48';
    ctx.font = `700 ${px}px ${SERIF}`;
    ctx.fillText(`${index + 1}.`, MARGIN, y);
    ctx.fillStyle = '#3a473d';
    ctx.font = `500 ${px}px ${SERIF}`;
    lines.forEach((line, i) => ctx.fillText(line, MARGIN + numberWidth, y + i * lineHeight));
    y += lines.length * lineHeight + gap;
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
