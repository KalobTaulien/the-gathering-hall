// The recordings in public/sounds, told apart by their length in seconds.
export const [DOOR_OPEN, DOOR_CLOSE, PAGE_TURN] = ['1.29', '0.72', '0.54'];
export const [TILE_STEP, WOOD_STEP] = ['0.42', '0.27'];

// Call before opening the page. Lists each recording in `window.__sounds` as it plays.
export function recordSounds(page) {
  return page.addInitScript(() => {
    window.__sounds = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__sounds.push(this.buffer.duration.toFixed(2));
      return start.apply(this, args);
    };
  });
}
