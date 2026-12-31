import { Btn, CHARS, MAX_ENERGY, MAX_GUARD, MOVES, ROUNDS_TO_WIN, TICK_RATE, type CharId, type Fighter } from '@fg/shared';
import type { Controls } from '../input/controls';

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as T;
const portrait = (id: CharId) => `${import.meta.env.BASE_URL}portraits/${id}.png`;
const SLOTS = ['s1', 's2', 's3', 'ult'] as const;
const BITS = [Btn.S1, Btn.S2, Btn.S3, Btn.Ult];

export class Hud {
  private text = new Map<Element, string>();

  constructor(private root: HTMLElement, private touch: HTMLElement, controls: Controls, onPause: () => void) {
    const side = (cls: string) => `<div class="pl ${cls}"><img class="face" alt=""><div class="meters"><div class="name"><span></span><span class="wins"></span></div>
      <div class="bar hp"><u></u><i></i></div><div class="bar en"><i></i></div><div class="bar gd"><i></i></div><em class="ult">ULTIMATE READY</em></div></div>`;
    root.innerHTML = `<div class="top">${side('left')}<div class="timer">180</div>${side('right')}</div>
      <div class="info"></div><button class="pause-btn">Menu</button><div class="lines"></div><div class="combo"></div><div class="announce"></div><div class="cutin"></div><div class="intro"></div>
      <div class="abil">${SLOTS.map((_, i) => `<div><span></span><br><small></small><em hidden></em></div>`).join('')}</div>`;
    el(root, '.pause-btn').addEventListener('click', onPause);

    // x = distance from the right edge, y = from the bottom.
    const layout: [string, number, string, number, number, string][] = [
      ['ATK', Btn.Light, 'main', 20, 62, ''], ['HEAVY', Btn.Heavy, '', 112, 22, ''], ['KICK', Btn.Kick, '', 114, 90, ''],
      ['JUMP', Btn.Jump, '', 34, 156, ''], ['DODGE', Btn.Dodge, '', 180, 22, ''], ['BLOCK', Btn.Block, '', 180, 90, ''],
      ['S1', Btn.S1, 'sp', 104, 162, 's'], ['S2', Btn.S2, 'sp', 164, 162, 's'], ['S3', Btn.S3, 'sp', 224, 140, 's'], ['ULT', Btn.Ult, 'sp', 248, 70, 's'],
    ];
    touch.innerHTML = `<div class="stick-zone"><div class="stick"><div class="knob"></div></div></div>` +
      layout.map(([label, bit, cls, x, y]) => `<div class="tb ${cls}" data-bit="${bit}" style="--x:${x}px;--y:${y}px"><span>${label}</span><em hidden></em></div>`).join('');
    controls.bindStick(el(touch, '.stick-zone'), el(touch, '.stick'), el(touch, '.knob'));
    touch.querySelectorAll<HTMLElement>('.tb').forEach((b) => controls.bindButton(b, Number(b.dataset.bit)));
  }

  private set(node: Element, value: string) {
    if (this.text.get(node) !== value) {
      this.text.set(node, value);
      node.textContent = value;
    }
  }

  setup(names: [string, string], chars: [CharId, CharId]) {
    this.root.querySelectorAll<HTMLElement>('.pl').forEach((pl, i) => {
      this.set(pl.querySelector('.name span')!, names[i]!);
      const img = pl.querySelector('img')!;
      if (!img.src.endsWith(`${chars[i]}.png`)) img.src = portrait(chars[i]!);
      pl.style.setProperty('--c', CHARS[chars[i]!].color);
    });
  }

  /** Restarts a one-shot CSS animation on an overlay. */
  private flash(sel: string, html?: string) {
    const node = el(this.root, sel);
    if (html !== undefined) node.innerHTML = html;
    node.classList.remove('show');
    void node.offsetWidth;
    node.classList.add('show');
  }

  /** Versus splash before the first round. */
  intro(names: [string, string], chars: [CharId, CharId]) {
    const card = (i: number) => `<div style="--c:${CHARS[chars[i]!].color}"><img src="${portrait(chars[i]!)}" alt=""><b></b></div>`;
    this.flash('.intro', `${card(0)}<span>VS</span>${card(1)}`);
    this.root.querySelectorAll('.intro b').forEach((b, i) => (b.textContent = names[i]!));
  }

  /** The portrait banner that sweeps in for an ultimate. */
  cutIn(char: CharId, move: string, side: number) {
    const node = el(this.root, '.cutin');
    node.style.setProperty('--c', CHARS[char].color);
    node.classList.toggle('right', side === 1);
    this.flash('.cutin', `<img src="${portrait(char)}" alt=""><b>${move}</b>`);
  }

  speedLines() {
    this.flash('.lines');
  }

  update(fighters: [Fighter, Fighter], me: number, seconds: number, info: string, announce: string) {
    this.root.querySelectorAll<HTMLElement>('.pl').forEach((pl, i) => {
      const f = fighters[i]!;
      const hp = `scaleX(${f.hp / CHARS[f.char].maxHp})`;
      el(pl, '.hp i').style.transform = hp;
      // The pale bar behind follows late, so the size of each hit can be read.
      el(pl, '.hp u').style.transform = hp;
      el(pl, '.ult').classList.toggle('on', f.energy >= MAX_ENERGY && f.cd[3] === 0);
      el(pl, '.en i').style.transform = `scaleX(${f.energy / MAX_ENERGY})`;
      el(pl, '.gd i').style.transform = `scaleX(${f.guard / MAX_GUARD})`;
    });
    this.set(el(this.root, '.timer'), seconds < 0 ? '∞' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
    this.set(el(this.root, '.info'), info);
    const banner = el(this.root, '.announce');
    if (this.text.get(banner) !== announce) {
      this.set(banner, announce);
      if (announce) this.flash('.announce');
    }
    const f = fighters[me]!;
    const trapped = (f.act === 'hit' || f.act === 'down') && f.taken >= 2 && f.esc === 0;
    const combo = el(this.root, '.combo');
    const label = trapped ? 'DODGE to break free!' : f.combo > 1 ? `${f.combo} HITS` : '';
    if (this.text.get(combo) !== label) {
      this.set(combo, label);
      combo.classList.toggle('warn', trapped);
      if (label) this.flash('.combo');
    }
    el(this.root, '.abil').querySelectorAll<HTMLElement>(':scope > div').forEach((box, i) => {
      const mv = MOVES[f.char][SLOTS[i]!]!;
      const cd = Math.ceil(f.cd[i]! / TICK_RATE);
      const off = cd > 0 || f.energy < (mv.cost ?? 0);
      this.set(box.querySelector('span')!, mv.name);
      box.classList.toggle('off', off);
      const em = box.querySelector('em')!;
      em.hidden = cd <= 0;
      this.set(em, String(cd));
      const t = this.touch.querySelector<HTMLElement>(`[data-bit="${BITS[i]}"]`)!;
      t.classList.toggle('off', off);
      t.style.setProperty('--c', CHARS[f.char].color);
      const tem = t.querySelector('em')!;
      tem.hidden = cd <= 0;
      this.set(tem, String(cd));
    });
  }

  /** Rounds won by each side; pass null to hide (training). */
  setRounds(score: [number, number] | null) {
    this.root.querySelectorAll('.wins').forEach((w, i) => this.set(w, score ? '●'.repeat(score[i]!) + '○'.repeat(ROUNDS_TO_WIN - score[i]!) : ''));
  }

  /** Shows keyboard or controller hints on the ability bar. */
  setHints(pad: boolean) {
    const keys = pad ? ['LT + X', 'LT + Y', 'LT + B', 'RT'] : ['key 1', 'key 2', 'key 3', 'key R'];
    el(this.root, '.abil').querySelectorAll('small').forEach((s, i) => this.set(s, keys[i]!));
  }

  showAbilityBar(show: boolean) {
    el(this.root, '.abil').hidden = !show;
  }
}
