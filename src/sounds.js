// Small sound effects. Only the visitor who causes one hears it.
// Each file in public/sounds with its volume. Footsteps are faint: they repeat all the time.
const VOLUMES = { 'door-open': 0.65, 'door-close': 0.65, 'page-turn': 1 };
const STEP_VOLUME = 0.5;
const STEPS = 4; // recordings of each floor
for (const floor of ['tile', 'wood'])
  for (let i = 1; i <= STEPS; i++) VOLUMES[`step-${floor}-${i}`] = STEP_VOLUME;

// A struck brass dome: each partial's pitch, level and seconds to fade. The close pair shimmers.
const BELL = [
  [1, 0.5, 2.2],
  [1.004, 0.3, 1.9],
  [2.02, 0.16, 1.1],
  [2.76, 0.22, 0.8],
  [5.4, 0.1, 0.3],
];
// Unhurried British voices, by the names that different systems give them.
const VOICES = /^(Daniel|Google UK English Male|Microsoft (Ryan|George))/;

export class Sounds {
  constructor() {
    this.context = null;
    this.files = {};
    this.buffers = {};
    this.lastStep = 0;
    // Browsers load their list of voices in the background, starting from the first request.
    window.speechSynthesis?.getVoices();
  }

  // Fetch the recordings ahead of time, without starting any audio.
  load() {
    for (const name of Object.keys(VOLUMES))
      this.files[name] ??= fetch(`/sounds/${name}.wav`)
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.arrayBuffer();
        })
        .catch((error) => console.error(`Could not load the ${name} sound`, error));
  }

  // Browsers allow audio to start only during a click or key press, so call this from one.
  start() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      this.context = new AudioContext();
      this.output = this.context.createGain();
      this.output.gain.value = 0.5;
      this.output.connect(this.context.destination);
      for (const [name, file] of Object.entries(this.files))
        this.buffers[name] = file
          .then((data) => data && this.context?.decodeAudioData(data))
          .catch((error) => console.error(`Could not decode the ${name} sound`, error));
    }
    this.context.resume().catch(() => {});
    return this.context;
  }

  // `rate` changes the speed and pitch together.
  async play(name, rate = 1) {
    if (!this.start()) return;
    const buffer = await this.buffers[name];
    if (!buffer || !this.context) return;
    const source = this.context.createBufferSource();
    const volume = this.context.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    volume.gain.value = VOLUMES[name];
    source.connect(volume);
    volume.connect(this.output);
    source.onended = () => volume.disconnect();
    source.start();
  }

  // One footfall on 'tile' or 'wood': never the same recording twice running, nor quite the same pitch.
  step(floor) {
    // Steps taken while audio is still blocked would all sound at once when it starts.
    if (this.context?.state !== 'running') return;
    this.lastStep = (this.lastStep + 1 + Math.floor(Math.random() * (STEPS - 1))) % STEPS;
    this.play(`step-${floor}-${this.lastStep + 1}`, 0.94 + Math.random() * 0.12);
  }

  ding(pitch) {
    if (!this.start()) return;
    const now = this.context.currentTime + 0.01;
    for (const [ratio, level, fade] of BELL) {
      const partial = this.context.createOscillator(),
        envelope = this.context.createGain();
      partial.frequency.value = pitch * ratio;
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(level * 0.5, now + 0.002);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + fade);
      partial.connect(envelope);
      envelope.connect(this.output);
      partial.onended = () => envelope.disconnect();
      partial.start(now);
      partial.stop(now + fade);
    }
  }

  // Speaks with one of the device's own voices. Returns false if it has none.
  say(text, pitch) {
    const speech = window.speechSynthesis;
    const voices = speech?.getVoices() || [];
    if (!voices.length) return false;
    if (speech.speaking) return true;
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'en-GB';
    line.voice =
      voices.find((voice) => VOICES.test(voice.name)) ||
      voices.find((voice) => /^en[-_]GB/.test(voice.lang)) ||
      null;
    line.pitch = pitch;
    line.rate = 0.9;
    speech.speak(line);
    return true;
  }

  dispose() {
    window.speechSynthesis?.cancel();
    this.context?.close().catch(() => {});
    this.context = null;
  }
}
