import { Btn, type CharId, type Fighter, type GameEvent, type GameEventType, type Input, type Projectile, type World } from './types';
import { CHARS, MOVES, type Move } from './moves';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
export const ARENA_RADIUS = 14;
export const MATCH_SECONDS = 180;
export const MAX_ENERGY = 100;
export const MAX_GUARD = 100;
export const ROUNDS = 3;
export const ROUNDS_TO_WIN = 2;
export const ROUND_BREAK_TICKS = 150;

const GRAVITY = 30;
const JUMP_V = 11;
const BODY = 0.55;
const DODGE_TICKS = 24;
const PERFECT_TICKS = 9;
const PARRY_TICKS = 8;
const COUNTER_TICKS = 45;
/** The hit that reaches this count throws the defender clear and ends the combo. */
export const COMBO_LIMIT = 5;
/** A defender must stay free this long before a new combo count starts. */
const COMBO_RESET_TICKS = 30;
const RECOVERY_INV = 45;
const ESCAPE_DELAY = 6;
const BUFFER_TICKS = 8;
export const ESCAPE_COOLDOWN = 4 * TICK_RATE;

export function createFighter(char: CharId, side: 0 | 1): Fighter {
  return {
    char,
    x: side === 0 ? -4 : 4, y: 0, z: 0,
    vx: 0, vy: 0, vz: 0,
    yaw: side === 0 ? Math.PI / 2 : -Math.PI / 2,
    hp: CHARS[char].maxHp, energy: 0, guard: MAX_GUARD,
    act: 'idle', move: '', t: 0, stun: 0, inv: 0, counter: 0, combo: 0, comboT: 0,
    cd: [0, 0, 0, 0], airUsed: false, stop: 0, jbuf: 0, dbuf: 0, landed: false, taken: 0, free: 0, esc: 0, connected: true, prevB: 0, buffer: 0, bufferT: 0,
  };
}

export function createWorld(a: CharId, b: CharId): World {
  return { tick: 0, fighters: [createFighter(a, 0), createFighter(b, 1)], projectiles: [], events: [], nextId: 1 };
}

export const NEUTRAL: Input = { seq: 0, mx: 0, mz: 0, b: 0 };

/** Clamp untrusted input from the network. */
export function sanitizeInput(raw: unknown): Input | null {
  const r = raw as Partial<Input> | null;
  if (!r || typeof r !== 'object') return null;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
  if (!Number.isSafeInteger(r.seq) || (r.seq as number) < 0) return null;
  return { seq: r.seq as number, mx: n(r.mx), mz: n(r.mz), b: Number.isInteger(r.b) ? (r.b as number) & 1023 : 0 };
}

function emit(w: World, e: GameEventType, p: number, x: number, y: number, z: number, extra?: Partial<GameEvent>) {
  w.events.push({ id: w.nextId++, e, p, x, y, z, ...extra });
}

const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const faceYaw = (from: Fighter, to: { x: number; z: number }) => Math.atan2(to.x - from.x, to.z - from.z);

function set(f: Fighter, act: Fighter['act'], move = '') {
  f.act = act;
  f.move = move;
  f.t = 0;
}

const SPECIAL_SLOT: Record<string, number> = { s1: 0, s2: 1, s3: 2, ult: 3 };

function canPay(f: Fighter, mv: Move): boolean {
  const slot = SPECIAL_SLOT[mv.id];
  if (slot === undefined) return true;
  return f.cd[slot] === 0 && f.energy >= (mv.cost ?? 0);
}

function startMove(w: World, i: number, id: string): boolean {
  const f = w.fighters[i]!;
  const foe = w.fighters[1 - i]!;
  const mv = MOVES[f.char][id]!;
  if (!canPay(f, mv)) return false;
  const slot = SPECIAL_SLOT[id];
  if (slot !== undefined) {
    f.cd[slot] = mv.cooldown ?? 0;
    f.energy -= mv.cost ?? 0;
    emit(w, 'cast', i, f.x, f.y, f.z, { move: id });
    if (id === 'ult') f.inv = mv.startup;
  } else {
    emit(w, 'swing', i, f.x, f.y, f.z, { move: id });
  }
  if (id === 'counter') {
    f.counter = 0;
    f.inv = mv.startup + mv.active;
    emit(w, 'counter', i, f.x, f.y, f.z);
  }
  // Soft lock-on: attacks turn toward the opponent.
  f.yaw = faceYaw(f, foe);
  set(f, 'attack', id);
  f.buffer = 0;
  f.landed = false;
  return true;
}

/** Which move a fresh button press asks for, given the current state. */
function chooseMove(f: Fighter, pressed: number): string | null {
  const air = f.y > 0.05;
  if (pressed & Btn.Ult) return 'ult';
  if (pressed & Btn.S1) return 's1';
  if (pressed & Btn.S2) return 's2';
  if (pressed & Btn.S3) return 's3';
  if (air) {
    // Air string: strike, cross, then the drop. Each follow-up needs the last one to connect.
    const chained = f.act === 'attack' && f.landed;
    if (chained && f.move === 'airL') return pressed & Btn.Heavy ? 'airH' : pressed & (Btn.Light | Btn.Kick) ? 'airL2' : null;
    if (chained && f.move === 'airL2') return pressed & (Btn.Light | Btn.Heavy | Btn.Kick) ? 'airH' : null;
    if (f.airUsed) return null;
    if (pressed & Btn.Heavy) return 'airH';
    if (pressed & (Btn.Light | Btn.Kick)) return 'airL';
    return null;
  }
  if (pressed & (Btn.Light | Btn.Heavy | Btn.Kick)) {
    if (f.counter > 0) return 'counter';
    if (f.act === 'dodge') return 'dashL';
    if (pressed & Btn.Heavy) return 'heavy';
    if (pressed & Btn.Kick) return 'kick';
    if (f.act === 'attack' && f.move === 'l1') return 'l2';
    if (f.act === 'attack' && f.move === 'l2') return 'l3';
    return 'l1';
  }
  return null;
}

/** Cancel rules that make combos: light chain into kick / heavy / special on hit. */
function canCancel(f: Fighter, next: string): boolean {
  const mv = MOVES[f.char][f.move]!;
  if (f.t < mv.startup + mv.active) return false;
  const cur = f.move;
  if (cur === 'airL' || cur === 'airL2') return next === 'airL2' || next === 'airH';
  if (cur === 'l1') return next === 'l2' || next === 'kick' || next === 'heavy' || next in SPECIAL_SLOT;
  if (cur === 'l2') return next === 'l3' || next === 'kick' || next === 'heavy' || next in SPECIAL_SLOT;
  if (cur === 'l3' || cur === 'kick') return next in SPECIAL_SLOT || (cur === 'kick' && next === 'heavy');
  return false;
}

/**
 * Advance one fighter's self-controlled behaviour by one tick. The client runs this
 * for its own fighter (prediction); the server runs it for both (authority).
 */
export function stepFighter(w: World, i: number, input: Input) {
  const f = w.fighters[i]!;
  const foe = w.fighters[1 - i]!;
  const def = CHARS[f.char];
  const pressed = input.b & ~f.prevB;
  f.prevB = input.b;
  const attackBits = pressed & (Btn.Light | Btn.Heavy | Btn.Kick | Btn.S1 | Btn.S2 | Btn.S3 | Btn.Ult);
  if (pressed & Btn.Jump) f.jbuf = BUFFER_TICKS;
  if (pressed & Btn.Dodge) f.dbuf = BUFFER_TICKS;
  // Hit-stop freezes the action but keeps listening, so nothing pressed during it is lost.
  if (f.stop > 0) {
    f.stop--;
    if (attackBits) {
      f.buffer = attackBits;
      f.bufferT = 14;
    }
    return;
  }

  for (let k = 0; k < 4; k++) if (f.cd[k]! > 0) f.cd[k]!--;
  if (f.inv > 0) f.inv--;
  if (f.esc > 0) f.esc--;
  if (f.act === 'hit' || f.act === 'down' || f.act === 'broken') f.free = 0;
  else if (f.taken > 0 && ++f.free >= COMBO_RESET_TICKS) f.taken = f.free = 0;
  if (f.counter > 0) f.counter--;
  if (f.comboT > 0 && --f.comboT === 0) f.combo = 0;
  if (f.act !== 'ko') f.energy = Math.min(MAX_ENERGY, f.energy + 0.035);
  if (f.act !== 'block' && f.act !== 'broken') f.guard = Math.min(MAX_GUARD, f.guard + 0.18);

  if (attackBits) {
    f.buffer = attackBits;
    f.bufferT = 14;
  } else if (f.bufferT > 0 && --f.bufferT === 0) f.buffer = 0;
  const jump = f.jbuf > 0;
  const dodge = f.dbuf > 0;
  if (f.jbuf > 0) f.jbuf--;
  if (f.dbuf > 0) f.dbuf--;

  f.t++;
  const mlen = Math.hypot(input.mx, input.mz);
  const mx = mlen > 1 ? input.mx / mlen : input.mx;
  const mz = mlen > 1 ? input.mz / mlen : input.mz;
  const moving = mlen > 0.15;
  const grounded = f.y <= 0.001;

  switch (f.act) {
    case 'ko':
      f.vx *= 0.9;
      f.vz *= 0.9;
      break;
    case 'hit':
    case 'down':
    case 'broken':
      // Combo escape: Dodge breaks out of hit stun.
      if (dodge && f.act !== 'broken' && f.esc === 0 && f.t > ESCAPE_DELAY) {
        f.dbuf = 0;
        f.esc = ESCAPE_COOLDOWN;
        f.stun = 0;
        f.buffer = 0;
        startDodge(w, i, mx, mz, moving);
        f.inv = DODGE_TICKS + 8;
        break;
      }
      f.vx *= 0.88;
      f.vz *= 0.88;
      if (--f.stun <= 0 && grounded) {
        if (f.act === 'down') f.inv = Math.max(f.inv, 30);
        if (f.act === 'broken') f.guard = MAX_GUARD * 0.6;
        set(f, 'idle');
      }
      break;
    case 'dodge': {
      f.vx *= 0.92;
      f.vz *= 0.92;
      const next = f.t > 12 && f.buffer ? chooseMove(f, f.buffer) : null;
      if (next && startMove(w, i, next)) break;
      if (f.t >= DODGE_TICKS) set(f, grounded ? 'idle' : 'air');
      break;
    }
    case 'attack': {
      const mv = MOVES[f.char][f.move]!;
      if (mv.lunge && f.t <= mv.startup + mv.active) {
        const gap = Math.hypot(foe.x - f.x, foe.z - f.z);
        const s = gap > 1.3 ? mv.lunge : 0;
        f.vx = Math.sin(f.yaw) * s;
        f.vz = Math.cos(f.yaw) * s;
      } else {
        f.vx *= 0.8;
        f.vz *= 0.8;
      }
      if (f.buffer) {
        const next = chooseMove(f, f.buffer);
        if (next && canCancel(f, next) && startMove(w, i, next)) break;
      }
      // A launcher that connects can be followed into the air.
      if (jump && f.landed && f.move === 'l3' && grounded) {
        f.jbuf = 0;
        f.vy = JUMP_V;
        f.vx = Math.sin(f.yaw) * 3;
        f.vz = Math.cos(f.yaw) * 3;
        emit(w, 'jump', i, f.x, f.y, f.z);
        set(f, 'air');
        break;
      }
      if (mv.kind === 'teleport' && f.t === mv.startup - 2) {
        const yaw = faceYaw(f, foe);
        emit(w, 'teleport', i, f.x, f.y, f.z);
        f.x = foe.x + Math.sin(yaw) * 1.3;
        f.z = foe.z + Math.cos(yaw) * 1.3;
        f.y = foe.y;
        f.yaw = faceYaw(f, foe);
        f.inv = 4;
        emit(w, 'teleport', i, f.x, f.y, f.z);
      }
      if (f.t >= mv.startup + mv.active + mv.recovery) set(f, f.y > 0.05 ? 'air' : 'idle');
      break;
    }
    case 'block':
      f.vx *= 0.75;
      f.vz *= 0.75;
      f.yaw = faceYaw(f, foe);
      if (!(input.b & Btn.Block)) set(f, 'idle');
      else if (dodge) {
        f.dbuf = 0;
        startDodge(w, i, mx, mz, moving);
      }
      break;
    default: {
      // idle / run / air
      if (grounded) f.airUsed = false;
      if (dodge && grounded) {
        f.dbuf = 0;
        startDodge(w, i, mx, mz, moving);
        break;
      }
      if (f.buffer) {
        const next = chooseMove(f, f.buffer);
        if (next && startMove(w, i, next)) {
          if (next.startsWith('air')) f.airUsed = true;
          break;
        }
      }
      if (input.b & Btn.Block && grounded) {
        set(f, 'block');
        break;
      }
      const tvx = moving ? mx * def.speed : 0;
      const tvz = moving ? mz * def.speed : 0;
      const accel = grounded ? 0.35 : 0.08;
      f.vx += (tvx - f.vx) * accel;
      f.vz += (tvz - f.vz) * accel;
      if (moving) {
        const want = Math.atan2(mx, mz);
        f.yaw += angleDiff(want, f.yaw) * 0.25;
      } else {
        f.yaw += angleDiff(faceYaw(f, foe), f.yaw) * 0.15;
      }
      if (jump && grounded) {
        f.jbuf = 0;
        f.vy = JUMP_V;
        emit(w, 'jump', i, f.x, f.y, f.z);
        set(f, 'air');
      } else {
        const want = f.y > 0.05 || f.vy > 0 ? 'air' : moving ? 'run' : 'idle';
        if (f.act !== want) set(f, want);
      }
    }
  }
  integrate(w, i);
}

function startDodge(w: World, i: number, mx: number, mz: number, moving: boolean) {
  const f = w.fighters[i]!;
  // With no direction held, hop backwards.
  const dx = moving ? mx : -Math.sin(f.yaw);
  const dz = moving ? mz : -Math.cos(f.yaw);
  f.vx = dx * 15;
  f.vz = dz * 15;
  f.inv = 14;
  set(f, 'dodge');
  emit(w, 'dodge', i, f.x, f.y, f.z);
}

function integrate(w: World, i: number) {
  const f = w.fighters[i]!;
  const foe = w.fighters[1 - i]!;
  const wasAir = f.y > 0.05;
  f.x += f.vx * DT;
  f.z += f.vz * DT;
  if (f.y > 0 || f.vy > 0) {
    f.vy -= GRAVITY * DT;
    f.y += f.vy * DT;
  }
  if (f.y <= 0) {
    f.y = 0;
    f.vy = 0;
    if (wasAir) {
      emit(w, 'land', i, f.x, 0, f.z);
      if (f.act === 'air' || (f.act === 'attack' && f.move.startsWith('air'))) set(f, 'idle');
    }
  }
  // Keep bodies apart and inside the ring.
  const dx = f.x - foe.x;
  const dz = f.z - foe.z;
  const d = Math.hypot(dx, dz);
  if (d < BODY * 2 && Math.abs(f.y - foe.y) < 1.4 && f.act !== 'dodge' && foe.act !== 'ko') {
    const push = BODY * 2 - d;
    f.x += (d > 1e-4 ? dx / d : i ? 1 : -1) * push;
    f.z += (d > 1e-4 ? dz / d : 0) * push;
  }
  const r = Math.hypot(f.x, f.z);
  if (r > ARENA_RADIUS) {
    f.x *= ARENA_RADIUS / r;
    f.z *= ARENA_RADIUS / r;
  }
}

/** Freeze both sides for a moment. Only melee attackers freeze: a thrown shot leaves its caster free. */
function hitStop(atk: Fighter, def: Fighter, mv: Move, ticks: number) {
  def.stop = ticks;
  if (mv.kind === 'melee' || mv.kind === 'teleport') atk.stop = ticks;
}

/** Apply one hit from attacker `a` to the other fighter. Server only. */
function applyHit(w: World, a: number, mv: Move, fromX: number, fromZ: number) {
  const atk = w.fighters[a]!;
  const def = w.fighters[1 - a]!;
  if (def.act === 'ko') return;
  if (def.act === 'dodge' && def.t <= PERFECT_TICKS) {
    if (def.counter === 0) {
      def.counter = COUNTER_TICKS;
      def.energy = Math.min(MAX_ENERGY, def.energy + 15);
      emit(w, 'perfect', 1 - a, def.x, def.y, def.z);
    }
    return;
  }
  if (def.inv > 0) return;

  const dir = Math.atan2(def.x - fromX, def.z - fromZ);
  const facing = Math.abs(angleDiff(Math.atan2(fromX - def.x, fromZ - def.z), def.yaw)) < 1.9;
  if (def.act === 'block' && facing && !mv.unblockable) {
    if (def.t <= PARRY_TICKS) {
      def.counter = COUNTER_TICKS;
      def.energy = Math.min(MAX_ENERGY, def.energy + 12);
      emit(w, 'parry', 1 - a, def.x, def.y, def.z);
      if (mv.kind === 'melee' || mv.kind === 'teleport') {
        set(atk, 'hit');
        atk.stun = 26;
      }
      return;
    }
    def.guard -= mv.guardDmg;
    def.vx = Math.sin(dir) * mv.push * 0.5;
    def.vz = Math.cos(dir) * mv.push * 0.5;
    def.hp = Math.max(1, def.hp - Math.round(mv.dmg * 0.08));
    atk.energy = Math.min(MAX_ENERGY, atk.energy + 2);
    if (def.guard <= 0) {
      def.guard = 0;
      set(def, 'broken');
      def.stun = 100;
      emit(w, 'break', 1 - a, def.x, def.y, def.z);
    } else {
      emit(w, 'block', a, def.x, def.y + 1, def.z);
    }
    hitStop(atk, def, mv, 4);
    return;
  }

  atk.combo++;
  atk.comboT = 90;
  // Damage scaling keeps long combos from ending a round outright.
  const scale = Math.max(0.5, 1 - (atk.combo - 1) * 0.08);
  const dmg = Math.round(mv.dmg * scale * (def.act === 'broken' ? 1.3 : 1));
  def.hp = Math.max(0, def.hp - dmg);
  if (mv.id !== 'ult') atk.energy = Math.min(MAX_ENERGY, atk.energy + dmg * 0.09);
  def.energy = Math.min(MAX_ENERGY, def.energy + dmg * 0.05);
  def.vx = Math.sin(dir) * mv.push;
  def.vz = Math.cos(dir) * mv.push;
  def.yaw = dir + Math.PI;
  if (mv.launch) def.vy = mv.launch;
  else if (def.y > 0.05) def.vy = 3;
  def.counter = 0;
  def.buffer = 0;
  emit(w, 'hit', a, def.x, def.y + 1.1, def.z, { move: mv.id, dmg });
  def.taken++;
  def.free = 0;
  if (mv.kind === 'melee' || mv.kind === 'teleport') {
    atk.landed = true;
    // Air hits hang both fighters so the string can continue.
    if (atk.y > 0.05 && mv.launch >= 0) atk.vy = Math.max(atk.vy, 3.5);
  }
  hitStop(atk, def, mv, mv.multi ? 2 : mv.id === 'ult' ? 14 : mv.dmg >= 80 ? 9 : 5);
  if (def.hp <= 0) {
    set(def, 'ko');
    def.vy = Math.max(def.vy, 6);
    emit(w, 'ko', 1 - a, def.x, def.y, def.z);
  } else if (def.taken >= COMBO_LIMIT) {
    // Combo limit: thrown clear, and safe until back on their feet.
    set(def, 'down');
    def.stun = 40;
    def.inv = def.stun + RECOVERY_INV;
    def.taken = 0;
    def.vx = Math.sin(dir) * 14;
    def.vz = Math.cos(dir) * 14;
    def.vy = Math.max(def.vy, 5);
  } else if (mv.knockdown) {
    set(def, 'down');
    def.stun = mv.stun + 24;
  } else {
    set(def, 'hit');
    def.stun = mv.stun;
  }
}

/** The defender's body as an upright capsule: lower while dodging, flat when knocked down. */
export function hurtbox(f: Fighter) {
  const top = f.act === 'down' || f.act === 'ko' ? 0.6 : f.act === 'dodge' ? 1.1 : 1.8;
  return { radius: 0.45, bottom: f.y, top: f.y + top };
}

/**
 * A melee hitbox is a limb sweeping out from the attacker: a thick horizontal reach at the
 * move's height, within the move's swing angle. It hits if it touches the hurtbox.
 */
export function hitboxTouches(atk: Fighter, def: Fighter, mv: Move): boolean {
  const body = hurtbox(def);
  const thick = 0.35;
  // Air moves and launchers cover more height than a straight punch.
  const air = atk.y > 0.05;
  const y = atk.y + (mv.height ?? (air ? 0.7 : 1.15));
  const tall = air || mv.launch > 0 ? 1.1 : thick;
  if (y + tall < body.bottom || y - tall > body.top) return false;
  const dx = def.x - atk.x;
  const dz = def.z - atk.z;
  const dist = Math.hypot(dx, dz);
  // A dodge timed at the last moment still counts as one, even though it has already left reach.
  const slack = def.act === 'dodge' && def.t <= PERFECT_TICKS ? 0.9 : 0;
  if (dist - body.radius > mv.range - 0.4 + slack) return false;
  return dist < 1.2 || Math.abs(angleDiff(Math.atan2(dx, dz), atk.yaw)) < mv.arc;
}

function resolveAttack(w: World, i: number) {
  const f = w.fighters[i]!;
  const foe = w.fighters[1 - i]!;
  if (f.act !== 'attack' || f.stop > 0) return;
  const mv = MOVES[f.char][f.move]!;
  const k = f.t - mv.startup;
  if (k < 0 || k >= mv.active) return;
  const repeat = mv.multi ? k % mv.multi === 0 : false;

  if (mv.kind === 'projectile') {
    if (k === 0) {
      w.projectiles.push({
        id: w.nextId++, owner: i, move: mv.id,
        x: f.x + Math.sin(f.yaw), y: f.y + 1.1, z: f.z + Math.cos(f.yaw),
        vx: Math.sin(f.yaw) * mv.speed!, vz: Math.cos(f.yaw) * mv.speed!,
        life: 110,
      });
    }
    return;
  }

  const dx = foe.x - f.x;
  const dz = foe.z - f.z;
  const dist = Math.hypot(dx, dz);
  const dy = Math.abs(foe.y - f.y);
  if (mv.kind === 'aoe') {
    if (k === 0) {
      emit(w, 'blast', i, f.x, f.y, f.z, { move: mv.id });
      if (dist <= mv.range && dy < 4) applyHit(w, i, mv, f.x, f.z);
    }
    return;
  }
  if (mv.kind === 'beam') {
    if (k === 0) emit(w, 'beam', i, f.x, f.y + 1.1, f.z, { move: mv.id });
    const along = dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw);
    const side = Math.abs(dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw));
    if (repeat && along > 0 && along < mv.range && side < mv.radius! + BODY && dy < 1.8) applyHit(w, i, mv, f.x, f.z);
    return;
  }
  // Melee strikes connect once per swing unless multi-hit.
  if (mv.multi && !repeat) return;
  if (hitboxTouches(f, foe, mv)) {
    const hpBefore = foe.hp;
    const guardBefore = foe.guard;
    applyHit(w, i, mv, f.x, f.z);
    if (!mv.multi && (foe.hp !== hpBefore || foe.guard !== guardBefore)) {
      // Skip the remaining active frames so this swing cannot hit twice.
      if (f.act === 'attack') f.t = mv.startup + mv.active;
    }
  }
}

function stepProjectiles(w: World) {
  const keep: Projectile[] = [];
  for (const p of w.projectiles) {
    const foe = w.fighters[1 - p.owner]!;
    const mv = MOVES[w.fighters[p.owner]!.char][p.move]!;
    if (p.move === 'ult') {
      // The dragon homes gently.
      const speed = Math.hypot(p.vx, p.vz);
      const cur = Math.atan2(p.vx, p.vz);
      const next = cur + Math.max(-0.03, Math.min(0.03, angleDiff(Math.atan2(foe.x - p.x, foe.z - p.z), cur)));
      p.vx = Math.sin(next) * speed;
      p.vz = Math.cos(next) * speed;
    }
    p.x += p.vx * DT;
    p.z += p.vz * DT;
    p.life--;
    const hit = Math.hypot(foe.x - p.x, foe.z - p.z) < mv.radius! + BODY && Math.abs(foe.y + 1 - p.y) < mv.radius! + 0.9;
    if (hit && foe.act !== 'ko') {
      const perfect = foe.act === 'dodge' && foe.t <= PERFECT_TICKS;
      if (perfect || foe.inv === 0) {
        applyHit(w, p.owner, mv, p.x - p.vx * 0.1, p.z - p.vz * 0.1);
        if (!perfect) {
          emit(w, 'blast', p.owner, p.x, p.y, p.z, { move: p.move });
          continue;
        }
      }
    }
    if (p.life > 0 && Math.hypot(p.x, p.z) < ARENA_RADIUS + 4) keep.push(p);
  }
  w.projectiles = keep;
}

/** Full authoritative tick for both fighters. */
export function stepWorld(w: World, inputs: [Input, Input]) {
  w.tick++;
  stepFighter(w, 0, inputs[0]);
  stepFighter(w, 1, inputs[1]);
  // Alternate who resolves first so neither side wins every trade.
  resolveAttack(w, w.tick & 1);
  resolveAttack(w, 1 - (w.tick & 1));
  stepProjectiles(w);
}

/** 0 or 1 for a winner, -1 for a draw, null while the match continues. */
export function matchResult(w: World, timeLeftTicks: number): number | null {
  const [a, b] = w.fighters;
  if (a.hp <= 0 && b.hp <= 0) return -1;
  if (a.hp <= 0) return 1;
  if (b.hp <= 0) return 0;
  if (timeLeftTicks > 0) return null;
  const ra = a.hp / CHARS[a.char].maxHp;
  const rb = b.hp / CHARS[b.char].maxHp;
  return Math.abs(ra - rb) < 1e-6 ? -1 : ra > rb ? 0 : 1;
}

/** Match winner (0, 1, or -1 for a draw) once decided, else null. */
export function matchWinner(score: [number, number], played: number): number | null {
  if (score[0] >= ROUNDS_TO_WIN) return 0;
  if (score[1] >= ROUNDS_TO_WIN) return 1;
  if (played < ROUNDS) return null;
  return score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1;
}

/** Fresh round with full health; earned energy carries over. */
export function nextRound(prev: World): World {
  const w = createWorld(prev.fighters[0].char, prev.fighters[1].char);
  w.tick = prev.tick;
  w.nextId = prev.nextId;
  w.fighters.forEach((f, i) => (f.energy = prev.fighters[i]!.energy));
  return w;
}

/** Lets the knockout play out after a round without anyone taking more damage. */
export function stepAftermath(w: World) {
  w.projectiles = [];
  for (const f of w.fighters) {
    f.inv = 2;
    f.buffer = 0;
  }
  stepWorld(w, [NEUTRAL, NEUTRAL]);
}
