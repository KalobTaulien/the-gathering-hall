// An original, quiet ambient composition. No downloads, streams, or microphone access.
const CHORDS = [
  [48, 55, 59, 64],
  [45, 52, 55, 60],
  [41, 48, 52, 57],
  [43, 50, 57, 59],
];
const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

export class AtriumMusic {
  constructor() {
    this.context = null;
    this.master = null;
    this.voices = new Set();
    this.playing = false;
    this.volume = 0.22;
    this.generation = 0;
    this.bar = 0;
  }

  createContext() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error('This browser does not support atrium music.');
    this.context = new AudioContext();
    this.master = this.context.createGain();
    this.master.gain.value = 0;
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    filter.Q.value = 0.3;
    this.master.connect(filter);
    filter.connect(this.context.destination);
    const delay = this.context.createDelay(2),
      feedback = this.context.createGain(),
      wet = this.context.createGain();
    delay.delayTime.value = 0.45;
    feedback.gain.value = 0.17;
    wet.gain.value = 0.18;
    filter.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(wet);
    wet.connect(this.context.destination);
  }

  note(midi, when, duration, level, pad = false) {
    const oscillator = this.context.createOscillator(),
      envelope = this.context.createGain();
    oscillator.type = pad ? 'triangle' : 'sine';
    oscillator.frequency.value = frequency(midi);
    const attack = pad ? 1.7 : 0.035;
    envelope.gain.setValueAtTime(0, when);
    envelope.gain.linearRampToValueAtTime(level, when + attack);
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    oscillator.connect(envelope);
    envelope.connect(this.master);
    this.voices.add(oscillator);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
      this.voices.delete(oscillator);
    };
    oscillator.start(when);
    oscillator.stop(when + duration + 0.05);
  }

  schedule() {
    if (!this.playing) return;
    while (this.nextBar < this.context.currentTime + 0.7) {
      const chord = CHORDS[this.bar++ % CHORDS.length];
      for (const note of chord) this.note(note, this.nextBar, 9.5, 0.023, true);
      [2, 3, 1, 3].forEach((index, beat) =>
        this.note(chord[index] + 12, this.nextBar + beat * 2, 3.2, 0.085),
      );
      this.nextBar += 8;
    }
  }

  async setPlaying(playing) {
    if (playing && this.playing && this.context?.state === 'running') return;
    if (!playing && !this.playing) return;
    const generation = ++this.generation;
    this.playing = playing;
    clearInterval(this.timer);
    clearTimeout(this.suspendTimer);
    if (playing) {
      try {
        if (!this.context) this.createContext();
        await this.context.resume();
        if (generation !== this.generation) return;
        this.nextBar = this.context.currentTime + 0.06;
        this.master.gain.cancelScheduledValues(this.context.currentTime);
        this.master.gain.setValueAtTime(this.master.gain.value, this.context.currentTime);
        this.master.gain.linearRampToValueAtTime(this.volume, this.context.currentTime + 1.2);
        this.schedule();
        this.timer = setInterval(() => this.schedule(), 250);
      } catch (error) {
        this.playing = false;
        throw error;
      }
    } else if (this.context && this.context.state !== 'closed') {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setValueAtTime(this.master.gain.value, now);
      this.master.gain.linearRampToValueAtTime(0, now + 0.65);
      // Stop scheduled notes too, so returning from a meeting starts a clean phrase.
      for (const voice of this.voices) {
        try {
          voice.stop(now + 0.7);
        } catch {
          /* Already ended. */
        }
      }
      this.suspendTimer = setTimeout(() => {
        if (generation === this.generation && this.context.state !== 'closed')
          this.context.suspend().catch(() => {});
      }, 800);
    }
  }

  setVolume(volume) {
    this.volume = Math.max(0, Math.min(0.5, volume));
    if (this.playing && this.master)
      this.master.gain.setTargetAtTime(this.volume, this.context.currentTime, 0.15);
  }

  dispose() {
    this.generation++;
    this.playing = false;
    clearInterval(this.timer);
    clearTimeout(this.suspendTimer);
    for (const voice of this.voices) {
      try {
        voice.stop();
      } catch {
        /* Already ended. */
      }
    }
    this.voices.clear();
    if (this.context?.state !== 'closed') this.context?.close().catch(() => {});
    this.context = null;
    this.master = null;
  }
}
