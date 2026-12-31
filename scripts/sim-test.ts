import { createWorld, stepWorld, Btn, type Input, type CharId } from '../shared/src/index';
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
