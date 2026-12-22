/**
 * Sound effect recipes, synthesised with Web Audio so the game ships no audio files.
 * Each recipe schedules a few short-lived nodes on `out` starting at `t` and returns how long
 * the sound lasts (s), so the caller can count it as a playing voice until then.
 */

export type SfxName =
  | 'shot_MachineGun'
  | 'shot_Sniper'
  | 'shot_Shotgun'
  | 'shot_Flame'
  | 'shot_Grenade'
  | 'shot_Tesla'
  | 'shot_Sludge'
  | 'hit'
  | 'explosion'
  | 'zombie_death'
  | 'zombie_death_big'
  | 'gib'
  | 'life_lost'
  | 'wave_start'
  | 'wave_clear'
  | 'tower_place'
  | 'tower_upgrade'
  | 'tower_sell'
  | 'tower_smash'
  | 'tower_wrecked'
  | 'tower_repair'
  | 'boss_roar'
  | 'necro_raise'
  | 'boss_windup'
  | 'boss_strike'
  | 'boss_broken'
  | 'victory'
  | 'game_over';

export interface SfxContext {
  ctx: BaseAudioContext;
  out: AudioNode;
  noise: AudioBuffer;
  /** Start time (ctx.currentTime). */
  t: number;
  /** Pitch multiplier (1 = as designed), for a little variety between repeats. */
  pitch: number;
}

/** A tone whose frequency glides from f0 to f1 with a quick attack and exponential decay. */
function tone(
  c: SfxContext,
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  gain: number,
  delay = 0,
  lowpass = 0
): void {
  const { ctx, t } = c;
  const start = t + delay;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0 * c.pitch, start);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * c.pitch), start + dur);
  const g = envelope(c, gain, dur, start);
  if (lowpass > 0) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass;
    osc.connect(f).connect(g);
  } else {
    osc.connect(g);
  }
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

/** A burst of filtered noise; the filter can sweep from freq to freqEnd. */
function noise(
  c: SfxContext,
  filter: BiquadFilterType,
  freq: number,
  dur: number,
  gain: number,
  freqEnd = freq,
  delay = 0,
  q = 0.8
): void {
  const { ctx, t } = c;
  const start = t + delay;
  const src = ctx.createBufferSource();
  src.buffer = c.noise;
  // Start somewhere random in the buffer so repeats don't sound identical
  const offset = Math.random() * Math.max(0, c.noise.duration - dur - 0.05);
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(freq * c.pitch, start);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd * c.pitch), start + dur);
  src.connect(f).connect(envelope(c, gain, dur, start));
  src.start(start, offset);
  src.stop(start + dur + 0.02);
}

function envelope(c: SfxContext, gain: number, dur: number, start: number): GainNode {
  const g = c.ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + Math.min(0.008, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  g.connect(c.out);
  return g;
}

/** Tesla crackle: a sawtooth that jumps between random pitches. */
function zap(c: SfxContext, dur: number, gain: number): void {
  const { ctx, t } = c;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  for (let s = 0; s < dur; s += 0.012) {
    osc.frequency.setValueAtTime((250 + Math.random() * 1300) * c.pitch, t + s);
  }
  osc.connect(envelope(c, gain, dur, t));
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

const RECIPES: Record<SfxName, (c: SfxContext) => number> = {
  shot_MachineGun: c => {
    noise(c, 'bandpass', 2600, 0.06, 0.22, 1100, 0, 1.2);
    tone(c, 'square', 190, 70, 0.04, 0.05);
    return 0.06;
  },
  shot_Sniper: c => {
    noise(c, 'highpass', 3200, 0.05, 0.35);
    noise(c, 'lowpass', 1800, 0.45, 0.22, 180, 0.02);
    tone(c, 'sine', 220, 50, 0.25, 0.3);
    return 0.47;
  },
  shot_Shotgun: c => {
    noise(c, 'lowpass', 3500, 0.22, 0.45, 350);
    tone(c, 'sine', 130, 45, 0.18, 0.35);
    // Pump action
    noise(c, 'bandpass', 1500, 0.04, 0.08, 1500, 0.28, 3);
    noise(c, 'bandpass', 1100, 0.04, 0.08, 1100, 0.36, 3);
    return 0.42;
  },
  shot_Flame: c => {
    noise(c, 'bandpass', 500, 0.35, 0.16, 900, 0, 0.6);
    return 0.35;
  },
  shot_Grenade: c => {
    tone(c, 'sine', 160, 85, 0.12, 0.3);
    noise(c, 'lowpass', 900, 0.1, 0.12, 300);
    return 0.12;
  },
  shot_Tesla: c => {
    zap(c, 0.18, 0.07);
    noise(c, 'highpass', 5000, 0.14, 0.07);
    return 0.18;
  },
  shot_Sludge: c => {
    tone(c, 'sine', 520, 110, 0.22, 0.18);
    noise(c, 'lowpass', 600, 0.12, 0.08, 200, 0.05);
    return 0.22;
  },
  hit: c => {
    noise(c, 'bandpass', 900, 0.035, 0.1, 500, 0, 1.5);
    return 0.035;
  },
  explosion: c => {
    noise(c, 'lowpass', 1400, 0.7, 0.55, 120);
    tone(c, 'sine', 90, 32, 0.55, 0.5);
    return 0.7;
  },
  zombie_death: c => {
    tone(c, 'sawtooth', 170, 55, 0.38, 0.07, 0, 700);
    noise(c, 'lowpass', 700, 0.18, 0.12, 180, 0.02);
    return 0.4;
  },
  zombie_death_big: c => {
    tone(c, 'sawtooth', 95, 32, 0.9, 0.14, 0, 450);
    noise(c, 'lowpass', 500, 0.7, 0.25, 90, 0.05);
    tone(c, 'sine', 60, 30, 0.6, 0.4, 0.1);
    return 0.9;
  },
  gib: c => {
    noise(c, 'lowpass', 1100, 0.28, 0.35, 160);
    tone(c, 'sine', 110, 38, 0.22, 0.25);
    noise(c, 'bandpass', 700, 0.06, 0.12, 300, 0.12, 2);
    return 0.3;
  },
  life_lost: c => {
    tone(c, 'square', 220, 200, 0.16, 0.09, 0, 1200);
    tone(c, 'square', 165, 140, 0.24, 0.09, 0.18, 1200);
    return 0.42;
  },
  wave_start: c => {
    tone(c, 'sawtooth', 110, 104, 0.9, 0.08, 0, 900);
    tone(c, 'sawtooth', 165, 156, 0.9, 0.06, 0.05, 900);
    tone(c, 'sine', 55, 52, 0.9, 0.2);
    return 0.95;
  },
  wave_clear: c => {
    // A short rising two-note "all clear", softer than the victory fanfare
    tone(c, 'triangle', 392, 392, 0.14, 0.1);
    tone(c, 'triangle', 587, 587, 0.35, 0.1, 0.11);
    return 0.5;
  },
  tower_place: c => {
    tone(c, 'sine', 320, 140, 0.12, 0.25);
    noise(c, 'lowpass', 900, 0.08, 0.15, 200);
    return 0.12;
  },
  tower_upgrade: c => {
    [440, 554, 659, 880].forEach((f, i) => {
      tone(c, 'triangle', f, f, 0.12, 0.12, i * 0.07);
    });
    return 0.33;
  },
  tower_sell: c => {
    tone(c, 'square', 988, 988, 0.07, 0.05, 0, 3000);
    tone(c, 'square', 1319, 1319, 0.2, 0.05, 0.07, 3000);
    return 0.27;
  },
  tower_smash: c => {
    // Heavy thud with a metallic clang on top
    tone(c, 'sine', 120, 45, 0.3, 0.35);
    noise(c, 'lowpass', 900, 0.22, 0.3, 150);
    tone(c, 'square', 620, 540, 0.18, 0.05, 0.01, 2500);
    return 0.32;
  },
  tower_wrecked: c => {
    noise(c, 'lowpass', 1200, 0.6, 0.4, 100);
    tone(c, 'sawtooth', 300, 60, 0.55, 0.1, 0.02, 900);
    tone(c, 'square', 880, 700, 0.12, 0.05, 0.05, 3000);
    return 0.6;
  },
  tower_repair: c => {
    // Three ratchet clicks, then a bright ping
    for (let i = 0; i < 3; i++) {
      noise(c, 'bandpass', 2600, 0.03, 0.12, 800, i * 0.07, 3);
    }
    tone(c, 'triangle', 988, 988, 0.18, 0.1, 0.22);
    return 0.42;
  },
  boss_roar: c => {
    tone(c, 'sawtooth', 95, 50, 1.1, 0.16, 0, 520);
    tone(c, 'sawtooth', 102, 54, 1.1, 0.1, 0.02, 520);
    noise(c, 'lowpass', 600, 1.0, 0.18, 120, 0.05);
    return 1.1;
  },
  necro_raise: c => {
    tone(c, 'sine', 180, 360, 0.9, 0.12);
    tone(c, 'triangle', 186, 372, 0.9, 0.08, 0.05);
    noise(c, 'bandpass', 300, 0.8, 0.1, 1200, 0, 2);
    return 0.95;
  },
  boss_windup: c => {
    // Rising growl: something is coming
    tone(c, 'sawtooth', 60, 210, 0.9, 0.09, 0, 700);
    noise(c, 'bandpass', 250, 0.9, 0.08, 1500, 0, 2);
    return 0.95;
  },
  boss_strike: c => {
    tone(c, 'sawtooth', 210, 60, 0.5, 0.14, 0, 800);
    tone(c, 'sine', 90, 36, 0.5, 0.4);
    noise(c, 'lowpass', 1500, 0.35, 0.28, 140);
    return 0.55;
  },
  boss_broken: c => {
    // A crack, then a bright "got it"
    noise(c, 'bandpass', 2200, 0.09, 0.35, 700, 0, 2);
    tone(c, 'sine', 140, 50, 0.25, 0.3);
    tone(c, 'triangle', 784, 784, 0.12, 0.1, 0.08);
    tone(c, 'triangle', 1175, 1175, 0.3, 0.1, 0.18);
    return 0.5;
  },
  victory: c => {
    [523, 659, 784, 1047].forEach((f, i) => {
      tone(c, 'triangle', f, f, i === 3 ? 0.6 : 0.16, 0.14, i * 0.13);
    });
    return 1.0;
  },
  game_over: c => {
    [392, 311, 262, 196].forEach((f, i) => {
      tone(c, 'sawtooth', f, f * 0.98, i === 3 ? 0.9 : 0.25, 0.08, i * 0.28, 1000);
    });
    return 1.75;
  },
};

/** Schedule `name`; returns its length in seconds. */
export function playRecipe(name: SfxName, c: SfxContext): number {
  return RECIPES[name](c);
}

/** One second of white noise, shared by every recipe. */
export function createNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}
