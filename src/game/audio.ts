type Bus = "music" | "sfx";

export type AudioApi = {
  unlock: () => void;
  tick: (dt: number) => void;
  startMusic: () => void;
  stopMusic: () => void;
  jump: () => void;
  coin: () => void;
  hit: () => void;
  duck: () => void;
  door: () => void;
  win: () => void;
  lose: () => void;
  alarm: () => void;
  toggleMute: () => boolean;
  isMuted: () => boolean;
};

const LEAD = [523, 659, 784, 880, 784, 659, 587, 523, 494, 587, 698, 784, 698, 587, 523, 440];
const BASS = [131, 0, 131, 0, 110, 0, 98, 0, 87, 0, 110, 0, 131, 0, 98, 0];

export function createAudio(): AudioApi {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let muted = false;
  let musicOn = false;
  let stepT = 0;
  let stepI = 0;
  let generation = 0;

  try {
    muted = localStorage.getItem("gato-mute") === "1";
  } catch {
    muted = false;
  }

  function ensure() {
    if (ctx) return;
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain.gain.value = 0.07;
    sfxGain.gain.value = 0.2;
    master.gain.value = muted ? 0 : 1;
    musicGain.connect(master);
    sfxGain.connect(master);
    master.connect(ctx.destination);
  }

  function unlock() {
    ensure();
    if (ctx && ctx.state === "suspended") void ctx.resume();
  }

  function tone(freq: number, dur: number, type: OscillatorType, gain: number, bus: Bus, slide?: number) {
    if (!ctx || !musicGain || !sfxGain || freq <= 0) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slide && slide > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), ctx.currentTime + dur);
    }
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(amp);
    amp.connect(bus === "music" ? musicGain : sfxGain);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  function sting(notes: number[], stepMs: number) {
    const gen = generation;
    notes.forEach((freq, i) => {
      window.setTimeout(() => {
        if (gen !== generation) return;
        tone(freq, 0.16, "square", 0.22, "sfx");
      }, i * stepMs);
    });
  }

  return {
    unlock,
    tick(dt) {
      if (!musicOn || !ctx) return;
      stepT -= dt;
      if (stepT > 0) return;
      const i = stepI % LEAD.length;
      tone(LEAD[i] ?? 0, 0.11, "square", 0.22, "music");
      tone(BASS[i] ?? 0, 0.12, "triangle", 0.4, "music");
      stepI += 1;
      stepT += 0.15;
    },
    startMusic() {
      unlock();
      musicOn = true;
    },
    stopMusic() {
      musicOn = false;
    },
    jump() {
      tone(380, 0.1, "square", 0.24, "sfx", 720);
    },
    coin() {
      tone(988, 0.05, "square", 0.2, "sfx");
      tone(1318, 0.07, "square", 0.16, "sfx");
    },
    hit() {
      tone(196, 0.22, "sawtooth", 0.28, "sfx", 55);
    },
    duck() {
      tone(240, 0.07, "square", 0.14, "sfx", 110);
    },
    door() {
      tone(146, 0.35, "square", 0.18, "sfx", 70);
    },
    win() {
      generation += 1;
      sting([523, 659, 784, 1046], 110);
    },
    lose() {
      generation += 1;
      sting([392, 330, 262, 196], 130);
    },
    alarm() {
      tone(880, 0.08, "square", 0.18, "sfx");
      const gen = generation;
      window.setTimeout(() => {
        if (gen !== generation) return;
        tone(659, 0.1, "square", 0.16, "sfx");
      }, 110);
    },
    toggleMute() {
      muted = !muted;
      if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02);
      try {
        localStorage.setItem("gato-mute", muted ? "1" : "0");
      } catch {
        /* ignore */
      }
      return muted;
    },
    isMuted: () => muted,
  };
}
