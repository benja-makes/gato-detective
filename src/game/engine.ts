import { createAudio, type AudioApi } from "@/game/audio";
import { pointsFor, readSave, writeSave, type SaveData } from "@/game/save";

export const VIEW_W = 320;
export const VIEW_H = 180;

const LANES = 4;
const SPEED = 10;
const MANSION = 1130;
const RUN_LIMIT = 120;
const FOCAL = 4.4;
const HORIZON = 56;
const JUMP_V = 8.4;
const GRAV = 27;
const DUCK_TIME = 0.5;
const LANE_TIME = 0.13;
const STUMBLE_TIME = 6.4;
const STUMBLE_SPEED = 0.22;
const Y_SCALE = 36;

export type Phase = "ready" | "run" | "pause" | "cine" | "win" | "lose";
export type Hold = "left" | "right" | "jump" | "duck";

export type EndInfo = {
  coins: number;
  timeLeft: number;
  reason: string;
  points: number;
  best: SaveData;
};

type Kind = "cone" | "crate" | "box" | "barrier" | "stroller" | "car" | "moto" | "truck" | "gantry" | "coin";

type Ent = {
  kind: Kind;
  lane: number;
  z: number;
  taken: boolean;
};

type Particle = {
  on: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
};

export type GameUi = {
  time: () => HTMLElement | null;
  coins: () => HTMLElement | null;
  bar: () => HTMLElement | null;
  banner: () => HTMLElement | null;
  hearts: () => Array<HTMLElement | null>;
  onPhase: (phase: Phase, info: EndInfo) => void;
};

export type GameHandle = {
  start: () => void;
  restart: () => void;
  pause: () => void;
  resume: () => void;
  hold: (which: Hold, down: boolean) => void;
  alarm: () => void;
  toggleMute: () => boolean;
  isMuted: () => boolean;
  mode: () => Phase;
  dispose: () => void;
};

type ControlsProbe = {
  getYaw: () => number;
  getSpeed: () => number;
  setSteer?: (v: number) => void;
  setKeys?: (codes: string[]) => void;
};

declare global {
  interface Window {
    __controlsTest?: ControlsProbe;
  }
}

const LOW = new Set<Kind>(["cone", "crate", "box", "barrier", "stroller"]);
const MID = new Set<Kind>(["car", "moto"]);

const PROP_FRAME: Partial<Record<Kind, number>> = {
  cone: 0,
  crate: 1,
  barrier: 2,
  box: 3,
};

function hash(n: number) {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}

function formatTime(remaining: number) {
  const s = Math.max(0, Math.ceil(remaining - 1e-4));
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${m}:${ss.toString().padStart(2, "0")}`;
}

function loadImage(src: string) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = src;
  return img;
}

function ready(img: HTMLImageElement) {
  return img.complete && img.naturalWidth > 0;
}

export function mountGame(canvas: HTMLCanvasElement, ui: GameUi): GameHandle {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo crear el lienzo del juego.");

  const audio: AudioApi = createAudio();
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  const sprites = {
    ride: loadImage("sprites/cat-ride.png"),
    jump: loadImage("sprites/cat-jump.png"),
    duck: loadImage("sprites/cat-duck.png"),
    coin: loadImage("sprites/coin.png"),
    props: loadImage("sprites/props.png"),
    car: loadImage("sprites/car.png"),
    truck: loadImage("sprites/truck.png"),
    moto: loadImage("sprites/moto.png"),
    stroller: loadImage("sprites/stroller.png"),
    mansion: loadImage("sprites/mansion.png"),
    mansionOpen: loadImage("sprites/mansion-open.png"),
  };

  const keys = new Set<string>();
  let injected: Set<string> | null = null;
  let steer = 0;
  let prevSteer = 0;
  const touch = { left: false, right: false, jump: false, duck: false };
  let prevLeft = false;
  let prevRight = false;
  let prevJump = false;
  let prevDuck = false;

  let mode: Phase = "ready";
  let dist = 0;
  let elapsed = 0;
  let lives = 3;
  let coins = 0;
  let y = 0;
  let vy = 0;
  let duckT = 0;
  let lane = 1;
  let laneFrom = 1;
  let laneTo = 1;
  let laneT = 1;
  let pending = 0;
  let invuln = 0;
  let stumble = 0;
  let anim = 0;
  let cineT = 0;
  let doorPlayed = false;
  let shake = 0;
  let flash = 0;
  let nextRow = 16;
  let reason = "";
  let banner = "";
  const ents: Ent[] = [];
  const particles: Particle[] = Array.from({ length: 72 }, () => ({
    on: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    max: 1,
    color: "#f8d800",
  }));

  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let disposed = false;

  function timeLeft() {
    return Math.max(0, RUN_LIMIT - elapsed);
  }

  function info(): EndInfo {
    const won = mode === "win" || mode === "cine";
    return {
      coins,
      timeLeft: timeLeft(),
      reason,
      points: pointsFor(coins, timeLeft(), won),
      best: readSave(),
    };
  }

  function emit(next: Phase) {
    mode = next;
    ui.onPhase(next, info());
  }

  function visualLane() {
    if (laneT >= 1) return lane;
    const t = laneT * laneT * (3 - 2 * laneT);
    return laneFrom + (laneTo - laneFrom) * t;
  }

  function requestLane(dir: number) {
    if (mode !== "run") return;
    if (laneT < 1) {
      pending = dir;
      return;
    }
    const next = lane + dir;
    if (next < 0 || next >= LANES) return;
    laneFrom = lane;
    laneTo = next;
    laneT = 0;
    lane = next;
  }

  function reset() {
    dist = 0;
    elapsed = 0;
    lives = 3;
    coins = 0;
    y = 0;
    vy = 0;
    duckT = 0;
    lane = 1;
    laneFrom = 1;
    laneTo = 1;
    laneT = 1;
    pending = 0;
    invuln = 0;
    stumble = 0;
    anim = 0;
    cineT = 0;
    doorPlayed = false;
    shake = 0;
    flash = 0;
    nextRow = 16;
    reason = "";
    banner = "";
    ents.length = 0;
    for (const p of particles) p.on = false;
  }

  function commitScore(won: boolean) {
    const current = readSave();
    const pts = pointsFor(coins, timeLeft(), won);
    const next: SaveData = {
      version: 1,
      bestCoins: Math.max(current.bestCoins, coins),
      bestTimeLeft: won ? Math.max(current.bestTimeLeft, timeLeft()) : current.bestTimeLeft,
      bestPoints: Math.max(current.bestPoints, pts),
    };
    writeSave(next);
  }

  function burst(x: number, y0: number, color: string, n: number) {
    let left = n;
    for (const p of particles) {
      if (left <= 0) break;
      if (p.on) continue;
      p.on = true;
      p.x = x;
      p.y = y0;
      p.vx = (Math.random() - 0.5) * 70;
      p.vy = -30 - Math.random() * 50;
      p.life = 0.35 + Math.random() * 0.25;
      p.max = p.life;
      p.color = color;
      left -= 1;
    }
  }

  function hurt() {
    lives -= 1;
    invuln = STUMBLE_TIME;
    stumble = STUMBLE_TIME;
    shake = reduceMotion ? 0 : 6;
    flash = 0.18;
    audio.hit();
    banner = "¡Choque!";
    if (lives <= 0) {
      reason = "vidas";
      audio.stopMusic();
      commitScore(false);
      audio.lose();
      emit("lose");
    }
  }

  function pickLow(): Kind {
    const bag: Kind[] = ["cone", "crate", "box", "barrier", "stroller"];
    return bag[hash(nextRow * 17 + ents.length) % bag.length] ?? "cone";
  }

  function pickMid(hard: boolean): Kind {
    const roll = hash(nextRow * 13 + coins * 3 + ents.length) % 100;
    if (hard) {
      if (roll < 22) return "truck";
      if (roll < 44) return "car";
      if (roll < 62) return "moto";
      return pickLow();
    }
    if (roll < 28) return "car";
    if (roll < 46) return "moto";
    if (roll < 58) return "truck";
    return pickLow();
  }

  function pushObs(z: number, laneIndex: number, kind: Kind) {
    ents.push({ kind, lane: laneIndex, z, taken: false });
  }

  function coinLine(z: number, laneIndex: number, count: number) {
    for (let i = 0; i < count; i += 1) {
      ents.push({ kind: "coin", lane: laneIndex, z: z + i * 1.55, taken: false });
    }
  }

  function spawnRow(z: number, t: number) {
    const lanePick = hash(Math.floor(z * 10)) % LANES;
    if (t < 12) {
      coinLine(z, lanePick, 4);
      if (hash(Math.floor(z)) % 3 !== 0) pushObs(z + 2.2, (lanePick + 1) % LANES, hash(Math.floor(z)) % 2 ? "cone" : "crate");
      return;
    }
    if (t >= 108) {
      coinLine(z, lanePick, 5);
      return;
    }
    const hard = t >= 90;
    const gantryChance = hard ? 22 : t > 40 ? 12 : 0;
    if (hash(Math.floor(z * 3)) % 100 < gantryChance) {
      ents.push({ kind: "gantry", lane: -1, z, taken: false });
      coinLine(z + 4.2, lanePick, 3);
      return;
    }
    const free = hash(Math.floor(z * 5) + 9) % LANES;
    const count = hard ? (hash(Math.floor(z)) % 2 === 0 ? 3 : 2) : hash(Math.floor(z)) % 5 === 0 ? 2 : 1;
    const order = [0, 1, 2, 3].filter((n) => n !== free);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = hash(Math.floor(z) + i * 17) % (i + 1);
      const a = order[i] ?? 0;
      const b = order[j] ?? 0;
      order[i] = b;
      order[j] = a;
    }
    let solids = 0;
    for (let i = 0; i < count; i += 1) {
      const laneIndex = order[i];
      if (laneIndex === undefined) continue;
      let kind = t < 28 ? pickLow() : pickMid(hard);
      if (MID.has(kind) || kind === "truck") {
        solids += 1;
        if (solids > (hard ? 2 : 1)) kind = pickLow();
      }
      pushObs(z, laneIndex, kind);
    }
    coinLine(z - 3.4, free, 4);
  }

  function spawnAhead() {
    const horizon = dist + 38;
    while (nextRow < horizon && nextRow < MANSION - 8) {
      const t = nextRow / SPEED;
      spawnRow(nextRow, t);
      const gap = t < 12 ? 14 : t < 90 ? 10.6 : t < 108 ? 8.1 : 15;
      nextRow += gap;
    }
  }

  function blocked(kind: Kind, height: number, duck: number) {
    if (kind === "gantry") return duck <= 0;
    if (kind === "truck") return height < 1.55;
    if (MID.has(kind)) return height < 0.8;
    if (LOW.has(kind)) return height < 0.42;
    return false;
  }

  function collide() {
    if (mode !== "run" || invuln > 0) return;
    const laneNow = visualLane();
    for (const e of ents) {
      if (e.taken || e.kind === "coin") continue;
      const rel = e.z - dist;
      const windowZ = e.kind === "truck" ? 1.7 : e.kind === "gantry" ? 1.25 : e.kind === "car" ? 1.45 : 1.1;
      if (rel > windowZ || rel < -0.2) continue;
      const laneOk = e.lane < 0 || Math.abs(laneNow - e.lane) < 0.42;
      if (!laneOk) continue;
      if (!blocked(e.kind, y, duckT)) continue;
      e.taken = true;
      const p = project(Math.max(rel, 0.2), e.lane < 0 ? laneNow : e.lane);
      burst(p.x, p.y - 10, "#fcfcfc", 10);
      hurt();
      if (mode !== "run") return;
    }
  }

  function collect() {
    const laneNow = visualLane();
    for (const e of ents) {
      if (e.taken || e.kind !== "coin") continue;
      const rel = e.z - dist;
      if (rel > 0.85 || rel < -0.15) continue;
      if (Math.abs(laneNow - e.lane) > 0.46) continue;
      if (y > 1.6) continue;
      e.taken = true;
      coins += 1;
      audio.coin();
      const p = project(Math.max(rel, 0.15), e.lane);
      burst(p.x, p.y - 16, "#f8d800", 6);
    }
  }

  function project(z: number, laneIndex: number) {
    const scale = FOCAL / (FOCAL + Math.max(0, z));
    const py = HORIZON + (172 - HORIZON) * scale;
    const half = 12 + 112 * scale;
    const px = VIEW_W / 2 + ((laneIndex - 1.5) / 1.5) * half;
    return { x: px, y: py, scale };
  }

  function step(dt: number) {
    anim += dt;
    if (mode === "ready" || mode === "pause" || mode === "win" || mode === "lose") {
      syncHud();
      return;
    }
    if (mode === "cine") {
      cineT += dt;
      if (!doorPlayed && cineT > 1.15) {
        doorPlayed = true;
        audio.door();
        banner = "Las puertas se abren.";
      }
      if (cineT > 4.15) {
        audio.stopMusic();
        commitScore(true);
        audio.win();
        emit("win");
      }
      syncHud();
      audio.tick(dt);
      return;
    }

    const input = readInput();
    if (input.leftEdge) requestLane(-1);
    if (input.rightEdge) requestLane(1);
    if (laneT < 1) {
      laneT = Math.min(1, laneT + dt / LANE_TIME);
      if (laneT >= 1 && pending !== 0) {
        const dir = pending;
        pending = 0;
        requestLane(dir);
      }
    }
    if (input.jumpEdge && y <= 0.02 && duckT <= 0) {
      vy = JUMP_V;
      audio.jump();
    }
    if (input.duckEdge && y <= 0.02 && duckT <= 0) {
      duckT = DUCK_TIME;
      audio.duck();
    }
    if (duckT > 0) duckT = Math.max(0, duckT - dt);
    vy -= GRAV * dt;
    y += vy * dt;
    if (y <= 0) {
      y = 0;
      vy = 0;
    }

    const factor = stumble > 0 ? STUMBLE_SPEED : 1;
    dist += SPEED * factor * dt;
    elapsed += dt;
    if (stumble > 0) stumble = Math.max(0, stumble - dt);
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 9);
    if (flash > 0) flash = Math.max(0, flash - dt);

    spawnAhead();
    collect();
    collide();

    if (mode === "run") {
      if (dist >= MANSION) {
        banner = "La mansión.";
        emit("cine");
        cineT = 0;
      } else if (elapsed >= RUN_LIMIT) {
        reason = "tiempo";
        audio.stopMusic();
        commitScore(false);
        audio.lose();
        emit("lose");
      } else if (stumble <= 0 && elapsed < 8) {
        banner = "Hacia la mansión.";
      } else if (stumble <= 0 && MANSION - dist < 90) {
        banner = "La mansión está cerca.";
      } else if (stumble <= 0) {
        const gantry = ents.find((e) => e.kind === "gantry" && !e.taken && e.z - dist < 14 && e.z - dist > 2);
        banner = gantry ? "Agáchate." : "";
      }
    }

    for (let i = ents.length - 1; i >= 0; i -= 1) {
      const e = ents[i];
      if (!e) continue;
      if (e.taken || e.z - dist < -2.2) ents.splice(i, 1);
    }
    for (const p of particles) {
      if (!p.on) continue;
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 90 * dt;
      if (p.life <= 0) p.on = false;
    }
    syncHud();
    audio.tick(dt);
  }

  function heldSet() {
    if (injected) return injected;
    return keys;
  }

  function readInput() {
    const set = heldSet();
    let left = set.has("KeyA") || set.has("ArrowLeft");
    let right = set.has("KeyD") || set.has("ArrowRight");
    let jump = set.has("KeyW") || set.has("ArrowUp") || set.has("Space");
    let duck = set.has("KeyS") || set.has("ArrowDown");
    if (!injected) {
      left = left || touch.left;
      right = right || touch.right;
      jump = jump || touch.jump;
      duck = duck || touch.duck;
      const pad = readPad();
      left = left || pad.left;
      right = right || pad.right;
      jump = jump || pad.jump;
      duck = duck || pad.duck;
    }
    if (left && right) {
      left = false;
      right = false;
    }
    const leftEdge = left && !prevLeft;
    const rightEdge = right && !prevRight;
    const jumpEdge = jump && !prevJump;
    const duckEdge = duck && !prevDuck;
    prevLeft = left;
    prevRight = right;
    prevJump = jump;
    prevDuck = duck;

    if (!injected && steer > 0.45 && prevSteer <= 0.45) requestLane(-1);
    if (!injected && steer < -0.45 && prevSteer >= -0.45) requestLane(1);
    prevSteer = steer;

    return { leftEdge, rightEdge, jumpEdge, duckEdge };
  }

  function readPad() {
    const pads = navigator.getGamepads?.();
    let left = false;
    let right = false;
    let jump = false;
    let duck = false;
    if (pads) {
      for (const pad of pads) {
        if (!pad) continue;
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        if (pad.buttons[14]?.pressed || ax < -0.45) left = true;
        if (pad.buttons[15]?.pressed || ax > 0.45) right = true;
        if (pad.buttons[12]?.pressed || ay < -0.45 || pad.buttons[0]?.pressed) jump = true;
        if (pad.buttons[13]?.pressed || ay > 0.45 || pad.buttons[1]?.pressed) duck = true;
      }
    }
    return { left, right, jump, duck };
  }

  function syncHud() {
    const timeEl = ui.time();
    if (timeEl) {
      timeEl.textContent = formatTime(timeLeft());
      timeEl.classList.toggle("is-low", mode === "run" && timeLeft() <= 15);
    }
    const coinsEl = ui.coins();
    if (coinsEl) coinsEl.textContent = String(coins);
    const bar = ui.bar();
    if (bar) bar.style.width = `${clamp(dist / MANSION, 0, 1) * 100}%`;
    const bannerEl = ui.banner();
    if (bannerEl && bannerEl.textContent !== banner) bannerEl.textContent = banner;
    ui.hearts().forEach((el, i) => {
      if (!el) return;
      el.style.opacity = i < lives ? "1" : "0.28";
    });
  }

  function drawImage(
    img: HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ) {
    if (!ready(img)) return false;
    ctx!.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    return true;
  }

  function drawSheet(img: HTMLImageElement, frame: number, dx: number, dy: number, dw: number, dh: number) {
    if (!ready(img)) return false;
    const cols = 2;
    const rows = 2;
    const fw = img.naturalWidth / cols;
    const fh = img.naturalHeight / rows;
    const c = frame % cols;
    const r = Math.floor(frame / cols) % rows;
    return drawImage(img, c * fw, r * fh, fw, fh, dx, dy, dw, dh);
  }

  function render() {
    const c = ctx!;
    c.imageSmoothingEnabled = false;
    const ox = !reduceMotion && shake > 0 ? (Math.random() - 0.5) * shake * 2 : 0;
    const oy = !reduceMotion && shake > 0 ? (Math.random() - 0.5) * shake * 1.2 : 0;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = "#5c94fc";
    c.fillRect(0, 0, VIEW_W, VIEW_H);
    c.setTransform(1, 0, 0, 1, ox, oy);

    c.fillStyle = "#fcfcfc";
    for (let i = 0; i < 4; i += 1) {
      const x = ((i * 96 - dist * 4) % (VIEW_W + 50) + VIEW_W + 50) % (VIEW_W + 50) - 24;
      const cy = 8 + (i % 3) * 12;
      c.fillRect(x, cy, 22, 6);
      c.fillRect(x + 6, cy - 4, 16, 6);
    }

    c.fillStyle = "#3040b0";
    const shift = (dist * 8) % 48;
    for (let i = -1; i < 10; i += 1) {
      const n = hash(i + 40);
      const bh = 8 + (n % 26);
      c.fillRect(i * 36 - shift, HORIZON - bh, 28, bh);
    }

    const yH = HORIZON;
    c.fillStyle = "#3a9c28";
    c.fillRect(0, yH, VIEW_W, VIEW_H - yH);
    fillLaneQuad("#c8c8d4", -1.4, 4.4);
    fillLaneQuad("#34343f", -0.62, 3.62);

    c.strokeStyle = "#f8d800";
    c.lineWidth = 2;
    strokeEdge(-0.62);
    strokeEdge(3.62);

    c.strokeStyle = "#f4f4f4";
    const period = 2.5;
    const offset = dist % period;
    for (let i = 0; i < 16; i += 1) {
      const z0 = i * period - offset;
      if (z0 < 0.2) continue;
      const z1 = z0 + period * 0.42;
      for (const divider of [0.5, 1.5, 2.5]) {
        c.lineWidth = Math.max(1, 4 * (FOCAL / (FOCAL + z0)));
        c.beginPath();
        const a = project(z0, divider);
        const b = project(z1, divider);
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
    }

    drawBuildings();
    drawHouse();

    const sorted = ents
      .filter((e) => !e.taken)
      .map((e) => ({ e, rel: e.z - dist }))
      .filter((row) => row.rel > -1 && row.rel < 40)
      .sort((a, b) => b.rel - a.rel);

    for (const row of sorted) {
      if (row.e.kind === "gantry") drawGantry(row.rel);
      else if (row.e.kind === "coin") drawCoin(row.e, row.rel);
      else drawObstacle(row.e, row.rel);
    }

    if (MANSION - dist < 70) drawMansion();
    drawPlayer();

    for (const p of particles) {
      if (!p.on) continue;
      c.globalAlpha = clamp(p.life / p.max, 0, 1);
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 3, 3);
    }
    c.globalAlpha = 1;

    if (flash > 0) {
      c.fillStyle = `rgba(229, 37, 33, ${flash * 2.2})`;
      c.fillRect(-10, -10, VIEW_W + 20, VIEW_H + 20);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  function fillLaneQuad(color: string, laneL: number, laneR: number) {
    const near = project(0.12, laneL);
    const nearR = project(0.12, laneR);
    const far = project(30, laneL);
    const farR = project(30, laneR);
    const c = ctx!;
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(near.x, near.y);
    c.lineTo(nearR.x, nearR.y);
    c.lineTo(farR.x, farR.y);
    c.lineTo(far.x, far.y);
    c.fill();
  }

  function strokeEdge(laneIndex: number) {
    const a = project(0.15, laneIndex);
    const b = project(26, laneIndex);
    const c = ctx!;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }

  function drawBuildings() {
    const spacing = 5.4;
    const colors = ["#c84c0c", "#fc9838", "#8c4a22", "#e09040", "#6a4030"];
    const base = Math.floor((dist - 4) / spacing) * spacing;
    for (let i = 0; i < 12; i += 1) {
      const wz = base + i * spacing;
      const z = wz - dist;
      if (z < 0.35 || z > 36) continue;
      const n = hash(Math.floor(wz * 2) + 11);
      const scale = FOCAL / (FOCAL + z);
      const bh = (30 + (n % 46)) * scale * 2.5;
      const bw = (16 + (n % 18)) * scale * 2.3;
      const yb = project(z, 0).y;
      const left = project(z, -1.2).x;
      const right = project(z, 4.2).x;
      const col = colors[n % colors.length] ?? "#c84c0c";
      paintBlock(left - bw, yb - bh, bw, bh, col, n);
      paintBlock(right, yb - bh * 0.92, bw * 0.9, bh * 0.92, colors[(n + 2) % colors.length] ?? col, n + 3);
    }
  }

  function paintBlock(x: number, y0: number, w: number, h: number, color: string, n: number) {
    const c = ctx!;
    c.fillStyle = color;
    c.fillRect(x, y0, w, h);
    c.fillStyle = "#1a1a1a";
    c.fillRect(x, y0, w, 2);
    const win = n % 3 === 0 ? "#fcfca0" : "#141428";
    c.fillStyle = win;
    const s = Math.max(2, Math.floor(w / 7));
    for (let wy = y0 + s; wy < y0 + h - s; wy += s * 2) {
      for (let wx = x + s; wx < x + w - s; wx += s * 2) {
        c.fillRect(wx, wy, s, s);
      }
    }
  }

  function drawHouse() {
    const z = 9 - dist;
    if (z < 0.4 || z > 28) return;
    const p = project(z, -0.85);
    const s = p.scale;
    const w = 54 * s * 2.4;
    const h = 48 * s * 2.4;
    const c = ctx!;
    c.fillStyle = "#d07040";
    c.fillRect(p.x - w, p.y - h, w, h);
    c.fillStyle = "#8c2010";
    c.beginPath();
    c.moveTo(p.x - w - 4, p.y - h);
    c.lineTo(p.x - w / 2, p.y - h - 16 * s * 2);
    c.lineTo(p.x + 4, p.y - h);
    c.fill();
    c.fillStyle = "#f8d878";
    c.fillRect(p.x - w * 0.62, p.y - h * 0.72, w * 0.22, w * 0.22);
    c.fillStyle = "#3a2418";
    c.fillRect(p.x - w * 0.38, p.y - h * 0.42, w * 0.22, h * 0.42);
  }

  function drawGantry(rel: number) {
    const yb = project(rel, 1.5).y;
    const x0 = project(rel, -0.15).x;
    const x1 = project(rel, 3.15).x;
    const s = FOCAL / (FOCAL + rel);
    const post = Math.max(2, 8 * s);
    const bar = Math.max(4, 14 * s);
    const top = yb - 78 * s * 1.6;
    const c = ctx!;
    c.fillStyle = "#2a2a2a";
    c.fillRect(x0, top, post, yb - top);
    c.fillRect(x1 - post, top, post, yb - top);
    for (let x = x0; x < x1; x += bar) {
      c.fillStyle = Math.floor(x / bar) % 2 === 0 ? "#f8d800" : "#141414";
      c.fillRect(x, top, Math.min(bar, x1 - x), bar * 0.85);
    }
  }

  function drawCoin(e: Ent, rel: number) {
    const p = project(rel, e.lane);
    const size = Math.max(6, 22 * p.scale * 1.7);
    const frame = Math.floor(anim * 8) % 4;
    const ok = drawSheet(sprites.coin, frame, p.x - size / 2, p.y - size - 8 * p.scale, size, size);
    if (ok) return;
    const c = ctx!;
    c.fillStyle = "#f8d800";
    c.fillRect(p.x - size / 2, p.y - size, size, size);
  }

  function drawObstacle(e: Ent, rel: number) {
    const p = project(rel, e.lane);
    const spec = sizeOf(e.kind);
    const h = spec.h * p.scale * 1.65;
    const w = h * spec.w;
    const dx = p.x - w / 2;
    const dy = p.y - h;
    if (e.kind === "car" && drawContain(sprites.car, dx, dy, w, h)) return;
    if (e.kind === "truck" && drawContain(sprites.truck, dx, dy, w, h)) return;
    if (e.kind === "moto" && drawContain(sprites.moto, dx, dy, w, h)) return;
    if (e.kind === "stroller" && drawContain(sprites.stroller, dx, dy, w, h)) return;
    const frame = PROP_FRAME[e.kind];
    if (frame !== undefined && drawSheet(sprites.props, frame, dx, dy, w, h)) return;
    const c = ctx!;
    c.fillStyle = spec.color;
    c.fillRect(dx, dy, w, h);
  }

  function sizeOf(kind: Kind) {
    switch (kind) {
      case "cone":
        return { w: 0.62, h: 34, color: "#fc7420" };
      case "crate":
        return { w: 0.9, h: 38, color: "#a86c30" };
      case "box":
        return { w: 0.95, h: 42, color: "#c49a62" };
      case "barrier":
        return { w: 1.35, h: 30, color: "#f8d800" };
      case "stroller":
        return { w: 0.8, h: 48, color: "#70b0e8" };
      case "car":
        return { w: 1.05, h: 50, color: "#e52521" };
      case "moto":
        return { w: 0.62, h: 56, color: "#404040" };
      case "truck":
        return { w: 1.12, h: 72, color: "#6a7a32" };
      default:
        return { w: 1, h: 40, color: "#ffffff" };
    }
  }

  function drawContain(img: HTMLImageElement, dx: number, dy: number, dw: number, dh: number) {
    if (!ready(img)) return false;
    return drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
  }

  function drawMansion() {
    const rel = Math.max(0.45, MANSION - dist);
    const p = project(rel, 1.5);
    const w = 250 * p.scale * 2.35;
    const h = w * 0.78;
    const img = mode === "cine" && cineT > 1.15 ? sprites.mansionOpen : sprites.mansion;
    const dx = p.x - w / 2;
    const dy = p.y - h;
    if (!drawContain(img, dx, dy, w, h)) {
      const c = ctx!;
      c.fillStyle = "#d8d0c4";
      c.fillRect(dx, dy, w, h);
      c.fillStyle = "#6a2018";
      c.fillRect(p.x - w * 0.08, p.y - h * 0.42, w * 0.16, h * 0.42);
    }
  }

  function drawPlayer() {
    if (invuln > 0 && Math.floor(anim * 18) % 2 === 0 && mode === "run") return;
    const base = project(0.5, visualLane());
    let px = base.x;
    let py = base.y - y * Y_SCALE;
    let alpha = 1;
    let scale = 1;
    if (mode === "cine") {
      const u = clamp(cineT / 3.3, 0, 1);
      const ease = u * u * (3 - 2 * u);
      px += (VIEW_W / 2 - px) * ease;
      py -= ease * 28;
      scale = 1 - ease * 0.35;
      if (u > 0.78) alpha = 1 - (u - 0.78) / 0.22;
    }
    const c = ctx!;
    c.save();
    c.globalAlpha = clamp(alpha, 0, 1);
    c.fillStyle = "rgba(0,0,0,0.35)";
    const shadowW = 18 * scale * (y > 0.2 ? 0.7 : 1);
    c.fillRect(px - shadowW / 2, base.y - 3, shadowW, 4);

    const ducked = duckT > 0 && y <= 0.05;
    const airborne = y > 0.08;
    const ph = (ducked ? 46 : 60) * scale;
    const pw = 44 * scale;
    const lean = laneT < 1 ? (laneTo - laneFrom) * 0.08 * (1 - laneT) : 0;
    c.translate(px, py);
    c.rotate(lean);
    let frame = Math.floor(anim * 8) % 4;
    let sheet = sprites.ride;
    if (ducked) {
      sheet = sprites.duck;
      frame = Math.floor(anim * 10) % 4;
    } else if (airborne) {
      sheet = sprites.jump;
      if (vy > 3) frame = 1;
      else if (y > 0.85) frame = 2;
      else if (vy < 0) frame = 3;
      else frame = 0;
    }
    const drew = drawSheet(sheet, frame, -pw / 2, -ph, pw, ph);
    if (!drew) {
      c.fillStyle = "#e07020";
      c.fillRect(-pw * 0.28, -ph, pw * 0.56, ph * 0.72);
      c.fillStyle = "#e52521";
      c.fillRect(-pw * 0.22, -8, pw * 0.44, 8);
    }
    c.restore();
    c.globalAlpha = 1;
  }

  function loop(now: number) {
    if (disposed) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    acc += dt;
    let steps = 0;
    while (acc >= 1 / 60 && steps < 4) {
      step(1 / 60);
      acc -= 1 / 60;
      steps += 1;
    }
    if (steps === 4) acc = 0;
    render();
    raf = requestAnimationFrame(loop);
  }

  function onKeyDown(e: KeyboardEvent) {
    const playing = mode === "run" || mode === "pause" || mode === "cine";
    if (playing && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
  }
  function onKeyUp(e: KeyboardEvent) {
    keys.delete(e.code);
  }
  function onBlur() {
    keys.clear();
    touch.left = touch.right = touch.jump = touch.duck = false;
  }
  function onVis() {
    if (document.visibilityState === "visible") audio.unlock();
    onBlur();
  }

  let swipeX = 0;
  let swipeY = 0;
  let swipeId = -1;
  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    swipeId = e.pointerId;
    swipeX = e.clientX;
    swipeY = e.clientY;
  }
  function onPointerUp(e: PointerEvent) {
    if (e.pointerId !== swipeId) return;
    swipeId = -1;
    const dx = e.clientX - swipeX;
    const dy = e.clientY - swipeY;
    if (Math.hypot(dx, dy) < 28) return;
    if (Math.abs(dx) > Math.abs(dy)) requestLane(dx < 0 ? -1 : 1);
    else if (dy < 0 && y <= 0.02 && duckT <= 0) {
      vy = JUMP_V;
      audio.jump();
    } else if (duckT <= 0 && y <= 0.02) {
      duckT = DUCK_TIME;
      audio.duck();
    }
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("visibilitychange", onVis);
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", () => {
    swipeId = -1;
  });

  // Lane index 0 is screen-left. A decreases the lane, which is +yaw in the
  // chase-cam basis (nose / body moves left). Probe maps that to +yaw.
  window.__controlsTest = {
    getYaw: () => (1.5 - visualLane()) * 0.6,
    getSpeed: () => (mode === "run" ? SPEED * (stumble > 0 ? STUMBLE_SPEED : 1) : 0),
    setSteer(v: number) {
      steer = v;
    },
    setKeys(codes: string[]) {
      injected = new Set(codes);
    },
  };

  reset();
  syncHud();
  raf = requestAnimationFrame(loop);

  return {
    start() {
      audio.unlock();
      if (mode === "run" || mode === "cine") return;
      reset();
      mode = "run";
      audio.startMusic();
      emit("run");
    },
    restart() {
      audio.unlock();
      reset();
      mode = "run";
      audio.startMusic();
      emit("run");
    },
    pause() {
      if (mode !== "run") return;
      mode = "pause";
      emit("pause");
    },
    resume() {
      if (mode !== "pause") return;
      audio.unlock();
      mode = "run";
      emit("run");
    },
    hold(which, down) {
      touch[which] = down;
    },
    alarm() {
      audio.unlock();
      audio.alarm();
    },
    toggleMute() {
      audio.unlock();
      return audio.toggleMute();
    },
    isMuted: () => audio.isMuted(),
    mode: () => mode,
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
      audio.stopMusic();
      delete window.__controlsTest;
    },
  };
}
