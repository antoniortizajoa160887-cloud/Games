/** Music that loops without a gap, and the sounds of the game. */
import { idle } from '../platform/idle';
import { RATE, RECIPES, type MadeSound } from './synth';

export type Track = 'home' | 'space' | 'sea' | 'gems' | 'sweets' | 'boss' | 'rush' | 'zen' | 'arcade';
type Recorded = 'meow' | 'mew' | 'growl' | 'ice' | 'rock' | 'pop' | 'bomb' | 'nova' | 'chest' | 'win' | 'lose';
export type SoundName = MadeSound | Recorded;

const FILES: Record<Recorded, string> = {
  meow: 'meow.wav', mew: 'mew.wav', growl: 'growl.wav', ice: 'ice.wav', rock: 'rock.wav', pop: 'pop.wav', bomb: 'bomb.wav',
  nova: 'nova.mp3', chest: 'chest.mp3', win: 'win.mp3', lose: 'lose.mp3',
};

/** Notes that sound right with a track, in half tones from C4. */
const C_MAJOR = [0, 2, 4, 7, 9];
const G_MAJOR = [-5, -3, -1, 2, 4];
const E_FLAT = [-9, -7, -5, -2, 0];

/**
 * Seconds of one lap. The files carry a quarter of a second more on both ends, so the jump back can sit
 * anywhere in there and is never heard, whatever a phone's decoder adds at the start.
 */
const TRACKS: Record<Track, { lap: number; notes: number[] }> = {
  home: { lap: 48.912789, notes: C_MAJOR },
  space: { lap: 64.780045, notes: C_MAJOR },
  sea: { lap: 50.001179, notes: G_MAJOR },
  gems: { lap: 48.977415, notes: E_FLAT },
  sweets: { lap: 60.004082, notes: G_MAJOR },
  boss: { lap: 67.251497, notes: E_FLAT },
  rush: { lap: 52.179093, notes: C_MAJOR },
  zen: { lap: 48.020862, notes: C_MAJOR },
  arcade: { lap: 54.311043, notes: G_MAJOR },
};
const LAP_FROM = 0.12;
/** steps from the middle to the far left or right, and how far each one goes */
const SIDES = 3;
const SIDE = 0.15;

const url = (file: string) => `${import.meta.env.BASE_URL}audio/${file}`;

interface Deck {
  track: Track;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

class Sound {
  private ctx: AudioContext | null = null;
  private musicBus!: GainNode;
  private tone!: BiquadFilterNode;
  private sfxBus!: GainNode;
  /** where a sound can come from, from left to right */
  private places: AudioNode[] = [];
  private clips = new Map<SoundName, AudioBuffer>();
  private songs = new Map<Track, Promise<AudioBuffer>>();
  private deck: Deck | null = null;
  private want: Track | null = null;
  private volume = { music: 0.6, sfx: 0.8 };
  private lastAt = new Map<SoundName, number>();
  private voices = 0;
  private dim = 1;
  private jingle: AudioBufferSourceNode | null = null;
  private hidden = false;

  /** Sets everything up. Sound itself may only start once the player has touched the screen. */
  start() {
    if (this.ctx) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    this.ctx = ctx;
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -5;
    limit.knee.value = 4;
    limit.ratio.value = 12;
    limit.attack.value = 0.002;
    limit.release.value = 0.12;
    limit.connect(ctx.destination);
    this.musicBus = ctx.createGain();
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 20000;
    this.musicBus.connect(this.tone).connect(limit);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(limit);
    this.places = Array.from({ length: SIDES * 2 + 1 }, (_, i) => {
      if (i === SIDES || !ctx.createStereoPanner) return this.sfxBus;
      const p = ctx.createStereoPanner();
      p.pan.value = (i - SIDES) * SIDE;
      p.connect(this.sfxBus);
      return p;
    });
    this.setVolume(this.volume.music, this.volume.sfx);

    const wake = () => {
      if (ctx.state !== 'running' && !this.hidden) void ctx.resume();
    };
    for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) window.addEventListener(e, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden;
      void (document.hidden ? ctx.suspend() : ctx.resume());
    });
    this.fill();
  }

  /** Gets all sounds: the small ones from a thread of their own, then the recorded ones. */
  private fill() {
    const names = Object.keys(RECIPES) as MadeSound[];
    const files = Object.keys(FILES) as Recorded[];
    const next = () => {
      const name = names.find(n => !this.clips.has(n));
      if (name) {
        // without such a thread they are made here, one by one between other things
        this.keep(name, RECIPES[name]());
        idle(next, 400);
        return;
      }
      const file = files.shift();
      if (file) void this.record(file).finally(() => idle(next, 400));
    };
    try {
      const maker = new Worker(new URL('./maker.ts', import.meta.url), { type: 'module' });
      const done = () => {
        clearTimeout(limit);
        maker.onmessage = maker.onerror = null;
        maker.terminate();
        next();
      };
      // whatever happens to it, the game does not stay silent
      const limit = setTimeout(done, 5000);
      maker.onerror = done;
      maker.onmessage = ({ data: [name, d] }: MessageEvent<[MadeSound, Float32Array]>) => {
        this.keep(name, d);
        if (name === names[names.length - 1]) done();
      };
    } catch {
      idle(next, 400);
    }
  }

  private keep(name: MadeSound, d: Float32Array) {
    const b = this.ctx!.createBuffer(1, d.length, RATE);
    b.getChannelData(0).set(d);
    this.clips.set(name, b);
  }

  private async record(name: Recorded) {
    if (this.clips.has(name)) return;
    try {
      const data = await (await fetch(url(FILES[name]))).arrayBuffer();
      this.clips.set(name, await this.ctx!.decodeAudioData(data));
    } catch {
      /* a missing sound is no reason to stop */
    }
  }

  setVolume(music: number, sfx: number) {
    this.volume = { music, sfx };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(music ** 1.6 * 0.95 * this.dim, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(sfx ** 1.6 * 1.15, t, 0.03);
    if (music > 0 && this.want && this.deck?.track !== this.want) this.music(this.want);
  }

  // ------------------------------------------------------------------ music

  private song(track: Track): Promise<AudioBuffer> {
    let p = this.songs.get(track);
    if (!p) {
      p = fetch(url(`${track}.mp3`))
        .then(r => r.arrayBuffer())
        .then(d => this.ctx!.decodeAudioData(d));
      p.catch(() => this.songs.delete(track));
      this.songs.set(track, p);
      // only two songs stay in memory
      for (const k of this.songs.keys()) if (this.songs.size > 2 && k !== track && k !== this.deck?.track) this.songs.delete(k);
    }
    return p;
  }

  /** Gets a song ready before it is needed. */
  prepare(track: Track) {
    if (this.ctx && this.volume.music > 0) void this.song(track).catch(() => {});
  }

  music(track: Track | null, fade = 0.7) {
    this.want = track;
    const ctx = this.ctx;
    if (!ctx || this.deck?.track === track) return;
    if (!track) return this.stop(fade);
    if (this.volume.music <= 0) return this.stop(0.05);
    void this.song(track).then(buf => {
      if (this.want !== track || this.deck?.track === track) return;
      this.stop(fade);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = LAP_FROM;
      src.loopEnd = Math.min(buf.duration, LAP_FROM + TRACKS[track].lap);
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(1, t + fade);
      src.connect(gain).connect(this.musicBus);
      // the first beat sits a quarter of a second into the file
      src.start(t, 0.24);
      this.deck = { track, src, gain };
    }, () => {});
  }

  private stop(fade: number) {
    const d = this.deck;
    this.deck = null;
    if (!d || !this.ctx) return;
    const t = this.ctx.currentTime;
    d.gain.gain.cancelScheduledValues(t);
    d.gain.gain.setTargetAtTime(0, t, fade / 3);
    d.src.stop(t + fade * 1.6);
  }

  /** Softer, duller music behind a pause sheet. */
  muffle(on: boolean) {
    if (!this.ctx) return;
    this.dim = on ? 0.55 : 1;
    this.tone.frequency.setTargetAtTime(on ? 700 : 20000, this.ctx.currentTime, 0.12);
    this.setVolume(this.volume.music, this.volume.sfx);
  }

  /** A closing tune; the music steps back while it plays. */
  finale(name: 'win' | 'lose') {
    this.hush();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(0.0001, t, 0.12);
    this.jingle = this.play(name, { vol: 0.95 });
    const secs = name === 'win' ? 4.2 : 3.4;
    this.musicBus.gain.setTargetAtTime(this.volume.music ** 1.6 * 0.55, t + secs, 0.7);
    this.dim = 0.58;
  }

  /** Ends a closing tune early and brings the music back. */
  hush() {
    if (!this.ctx) return;
    try {
      this.jingle?.stop(this.ctx.currentTime + 0.05);
    } catch {
      /* it already ended */
    }
    this.jingle = null;
    this.dim = 1;
    this.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
    this.setVolume(this.volume.music, this.volume.sfx);
  }

  // ------------------------------------------------------------------ sounds

  play(name: SoundName, o: { vol?: number; rate?: number; pan?: number; delay?: number; gap?: number } = {}): AudioBufferSourceNode | null {
    const ctx = this.ctx;
    if (!ctx || this.volume.sfx <= 0 || ctx.state === 'closed' || this.hidden) return null;
    const now = ctx.currentTime;
    // the same sound twice at once is only louder, not better
    const gap = o.gap ?? 0.03;
    if (now - (this.lastAt.get(name) ?? -1) < gap && !o.delay) return null;
    const buf = this.clips.get(name);
    if (!buf || this.voices > 26) return null;
    this.lastAt.set(name, now);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const g = ctx.createGain();
    g.gain.value = o.vol ?? 1;
    const side = Math.max(-SIDES, Math.min(SIDES, Math.round((o.pan ?? 0) / SIDE)));
    src.connect(g).connect(this.places[SIDES + side]);
    this.voices++;
    src.onended = () => {
      this.voices--;
      g.disconnect();
    };
    src.start(now + (o.delay ?? 0));
    return src;
  }

  /** A note of the scale that fits the music: 0 is low, every step is one note up. */
  note(step: number, o: { vol?: number; pan?: number; delay?: number; bell?: boolean } = {}) {
    const notes = TRACKS[this.want ?? 'home'].notes;
    const s = Math.max(0, Math.min(19, Math.round(step)));
    const half = notes[s % 5] + 12 * Math.floor(s / 5);
    // the bell is recorded an octave higher
    this.play(o.bell ? 'bell' : 'note', { ...o, rate: 2 ** ((o.bell ? half - 12 : half) / 12), gap: 0.012 });
  }
}

export const sound = new Sound();
