/** CPU-vs-CPU round robin, to spot fighters that are too strong or weak. */
import { CHARS, CpuPlayer, TICK_RATE, createWorld, matchResult, stepWorld, type CharId } from '../shared/src/index';
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ids = Object.keys(CHARS) as CharId[];
const score = Object.fromEntries(ids.map((i) => [i, [0, 0]]));
for (const a of ids) for (const b of ids) {
  if (a === b) continue;
  for (let n = 0; n < 30; n++) {
    const w = createWorld(a, b);
    const cpus = [new CpuPlayer(0, 'hard', rnd), new CpuPlayer(1, 'hard', rnd)];
    let left = 180 * TICK_RATE, r: number | null = null;
    while (r === null) {
      w.events = [];
      stepWorld(w, [cpus[0]!.think(w), cpus[1]!.think(w)]);
      r = matchResult(w, --left);
    }
    score[a]![1]++; score[b]![1]++;
    if (r >= 0) score[r ? b : a]![0]++;
  }
}
for (const i of ids) console.log(i.padEnd(8), Math.round((100 * score[i]![0]) / score[i]![1]) + '%');
