import { createWorld, stepWorld, Btn, CHARS, hitboxTouches, MOVES, type Input, type CharId } from '../shared/src/index';
import assert from 'node:assert';

const inp = (b = 0): Input => ({ seq: 0, mx: 0, mz: 0, b });
function setup(a: CharId = 'raizen', b: CharId = 'kairu', gap = 1.5) {
  const w = createWorld(a, b);
  w.fighters[0].x = -gap / 2; w.fighters[1].x = gap / 2;
  return w;
}
function run(w: ReturnType<typeof createWorld>, n: number, a: (t: number) => number, b: (t: number) => number = () => 0) {
  const seen = new Set<string>();
  for (let t = 0; t < n; t++) {
    w.events = [];
    stepWorld(w, [inp(a(t)), inp(b(t))]);
    w.events.forEach((e) => seen.add(e.e));
  }
  return seen;
}
const tap = (btn: number, at = 0) => (t: number) => (t === at ? btn : 0);

let w = setup();
run(w, 40, tap(Btn.Light));
assert(w.fighters[1].hp < 1080, 'light hits');

w = setup();
run(w, 80, (t) => (t % 12 === 0 && t < 40 ? Btn.Light : 0));
assert(1080 - w.fighters[1].hp > 100, 'combo chains');

w = setup();
let seen = run(w, 60, tap(Btn.Heavy, 30), () => Btn.Block);
assert(seen.has('block') && w.fighters[1].guard < 70, 'block and guard damage');

w = setup();
seen = run(w, 400, (t) => (t % 50 === 30 ? Btn.Heavy : 0), () => Btn.Block);
assert(seen.has('break'), 'guard break');

w = setup();
seen = run(w, 40, tap(Btn.Light), tap(Btn.Dodge, 4));
assert(seen.has('perfect') && w.fighters[1].counter > 0, 'perfect dodge');

for (const c of ['raizen', 'kairu'] as CharId[]) {
  for (const btn of [Btn.S1, Btn.S2, Btn.S3, Btn.Ult]) {
    w = setup(c, 'kairu', btn === Btn.S1 || btn === Btn.Ult ? 6 : 2);
    w.fighters[0].energy = 100;
    run(w, 150, tap(btn));
    assert(w.fighters[1].hp < 1080, `${c} ability ${btn} deals damage`);
  }
}
console.log('sim tests passed');

// CPU levels must really differ: play full matches between them.
{
  const { CpuPlayer, matchResult, TICK_RATE } = await import('../shared/src/index');
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const duel = (a: 'easy' | 'medium' | 'hard', b: 'easy' | 'medium' | 'hard', rounds = 30) => {
    let wins = 0, ko = 0;
    for (let n = 0; n < rounds; n++) {
      const chars: [CharId, CharId] = n % 2 ? ['raizen', 'kairu'] : ['kairu', 'raizen'];
      const world = createWorld(...chars);
      const cpus = [new CpuPlayer(0, a, rnd), new CpuPlayer(1, b, rnd)];
      let left = 180 * TICK_RATE;
      let result: number | null = null;
      while (result === null) {
        world.events = [];
        stepWorld(world, [cpus[0]!.think(world), cpus[1]!.think(world)]);
        result = matchResult(world, --left);
      }
      if (result === 0) wins++;
      if (world.fighters.some((f) => f.hp <= 0)) ko++;
      assert(world.fighters.every((f) => f.hp >= 0 && f.hp <= CHARS[f.char].maxHp && Number.isFinite(f.x)));
    }
    console.log(`${a} vs ${b}: ${a} won ${wins}/${rounds}, ${ko} by K.O.`);
    return wins / rounds;
  };
  assert(duel('hard', 'easy') >= 0.85, 'hard beats easy');
  assert(duel('medium', 'easy') >= 0.7, 'medium beats easy');
  assert(duel('hard', 'medium') >= 0.65, 'hard beats medium');
  console.log('cpu tests passed');
}

// Best of three.
{
  const { matchWinner, nextRound } = await import('../shared/src/index');
  assert(matchWinner([1, 0], 1) === null && matchWinner([1, 1], 2) === null);
  assert(matchWinner([2, 0], 2) === 0 && matchWinner([1, 2], 3) === 1);
  assert(matchWinner([1, 1], 3) === -1 && matchWinner([1, 0], 3) === 0);
  const w1 = createWorld('raizen', 'kairu');
  w1.fighters[0].energy = 60; w1.fighters[1].hp = 0;
  const w2 = nextRound(w1);
  assert(w2.fighters[1].hp === 1080 && w2.fighters[0].energy === 60);
  console.log('round tests passed');
}

// A player who never stops attacking cannot trap the other one.
for (const c of Object.keys(CHARS) as CharId[]) {
  const w = setup(c, 'kairu');
  let streak = 0;
  let worst = 0;
  let free = 0;
  const buttons = [Btn.Light, Btn.Kick, Btn.Light, Btn.S3, Btn.S2, Btn.Heavy];
  for (let t = 0; t < 1200; t++) {
    w.events = [];
    w.fighters[0].energy = 100;
    w.fighters[0].cd = [0, 0, 0, 0];
    w.fighters[1].hp = 1000;
    // Keep chasing the opponent.
    const [a, b] = w.fighters;
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    stepWorld(w, [{ seq: 0, mx: (b.x - a.x) / d, mz: (b.z - a.z) / d, b: t % 8 < 2 ? buttons[Math.floor(t / 8) % buttons.length]! : 0 }, inp()]);
    free = ['idle', 'run'].includes(w.fighters[1].act) ? free + 1 : 0;
    if (free >= 30) streak = 0;
    streak += w.events.filter((e) => e.e === 'hit' && e.p === 0).length;
    worst = Math.max(worst, streak);
  }
  assert(worst <= 5, `${c} combo is capped, got ${worst}`);
}
{
  const w = setup();
  let escaped = false;
  for (let t = 0; t < 60; t++) {
    w.events = [];
    stepWorld(w, [inp(t % 12 === 0 ? Btn.Light : 0), inp(t > 8 && t % 4 === 0 ? Btn.Dodge : 0)]);
    if (w.events.some((e) => e.e === 'dodge' && e.p === 1)) escaped = true;
  }
  assert(escaped && w.fighters[1].esc > 0, 'dodge breaks out of a combo');
}
console.log('combo protection tests passed');

// Hit-stop, air combos, input buffering and hurtboxes.
{
  const w = setup();
  let frozen = 0;
  for (let t = 0; t < 30; t++) {
    w.events = [];
    stepWorld(w, [inp(t === 0 ? Btn.Light : 0), inp()]);
    if (w.fighters[0].stop > 0 && w.fighters[1].stop > 0) frozen++;
  }
  assert(frozen > 0, 'a landed blow freezes both fighters');
}
{
  // Jab, cross, launcher, jump, then keep striking: the defender must be hit in the air.
  const w = setup('raizen', 'kairu', 1.3);
  const hits: string[] = [];
  let jumped = false;
  for (let t = 0; t < 140; t++) {
    w.events = [];
    const [a] = w.fighters;
    let b = t % 6 === 0 ? Btn.Light : 0;
    if (a.move === 'l3' && a.landed) { b = t % 2 ? Btn.Jump : 0; jumped = true; }
    stepWorld(w, [inp(b), inp()]);
    w.events.forEach((e) => e.e === 'hit' && e.p === 0 && hits.push(e.move!));
  }
  assert(jumped && hits.some((m) => m.startsWith('air')), `air combo, got ${hits}`);
}
{
  // A jump pressed just before landing still happens.
  const w = setup('raizen', 'kairu', 8);
  let jumps = 0;
  let pressed = false;
  for (let t = 0; t < 120; t++) {
    w.events = [];
    const a = w.fighters[0];
    const early = !pressed && a.vy < 0 && a.y < 0.5 && a.y > 0;
    if (early) pressed = true;
    stepWorld(w, [inp(t === 0 || early ? Btn.Jump : 0), inp()]);
    jumps += w.events.filter((e) => e.e === 'jump').length;
  }
  assert(jumps === 2, `jump buffer, got ${jumps}`);
}
{
  const w = setup('raizen', 'kairu', 1.5);
  const [a, b] = w.fighters;
  assert(hitboxTouches(a, b, MOVES.raizen.l1!), 'punch reaches');
  b.act = 'down';
  assert(!hitboxTouches(a, b, MOVES.raizen.l1!), 'punch passes over a downed fighter');
  b.act = 'idle';
  b.y = 3;
  assert(!hitboxTouches(a, b, MOVES.raizen.l1!), 'punch misses a fighter overhead');
}
console.log('combat feel tests passed');
