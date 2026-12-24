// ============================================================
// 糖果奇缘 · 核心三消引擎（无 DOM 依赖，可独立测试）
// 分步产出动画事件，保证演出与逻辑严格同步
// ============================================================
import { ROWS, COLS, GEM_TYPES, RAINBOW_TYPE, SPECIAL } from './config.js';

const key = (r, c) => `${r},${c}`;
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const PORTAL_PAIRS = { A: 'B', B: 'A', C: 'D', D: 'C' };
const OBSTACLE_FIELDS = ['stone', 'ice', 'snow', 'chain', 'poison', 'bubble', 'gift'];

export class BoardEngine {
  constructor(level, rng = Math.random) {
    this.level = level;
    this.rows = ROWS;
    this.cols = COLS;
    this.rng = rng;
    this.nextGemId = 1;
    this.cells = [];
    this.movesLeft = level.moves;
    this.score = 0;
    this.comboMax = 0;
    this.energy = 0;
    this.progress = {
      score: 0,
      ice: 0,
      snow: 0,
      chain: 0,
      stone: 0,
      poison: 0,
      bubble: 0,
      gift: 0,
      combo: 0,
      special: 0,
      collect: {},
    };
    this.stats = {
      iceBroken: 0,
      snowCleared: 0,
      chainCleared: 0,
      stoneBroken: 0,
      poisonCleared: 0,
      bubblesPopped: 0,
      giftsOpened: 0,
      teleports: 0,
      rainbowCreated: 0,
      specialsCreated: 0,
      maxCombo: 0,
      itemsUsed: 0,
      stormsUsed: 0,
    };
    this.assistUsed = false;
    this.init();
  }

  // ---------- 基础工具 ----------
  inBounds(r, c) { return r >= 0 && r < this.rows && c >= 0 && c < this.cols; }
  cell(r, c) { return this.cells[r][c]; }
  randomType() { return Math.floor(this.rng() * this.level.colors); }
  makeGem(type, special = null) { return { id: this.nextGemId++, type, special }; }

  snapshot() {
    return this.cells.map(row => row.map(c => ({
      gem: c.gem ? { ...c.gem } : null,
      stone: c.stone,
      ice: c.ice,
      snow: c.snow,
      chain: c.chain,
      poison: c.poison,
      bubble: c.bubble,
      gift: c.gift,
      portal: c.portal,
    })));
  }

  // ---------- 初始化 ----------
  init() {
    const layout = this.level.layout;
    this.cells = [];
    for (let r = 0; r < this.rows; r++) {
      const row = [];
      for (let c = 0; c < this.cols; c++) {
        const ch = (layout[r] && layout[r][c]) || '.';
        row.push({
          gem: null,
          stone: ch === 'X' ? 1 : ch === 'Y' ? 2 : 0,
          ice: ch === '1' ? 1 : ch === '2' ? 2 : 0,
          snow: ch === 's' ? 1 : 0,
          chain: ch === 'c' ? 1 : 0,
          poison: ch === 'p' ? 1 : 0,
          bubble: ch === 'o' ? 1 : 0,
          gift: ch === 'g' ? 2 : 0,
          portal: PORTAL_PAIRS[ch] ? ch : null,
        });
      }
      this.cells.push(row);
    }
    this.fillInitialGems();
    // 开局预置特效糖（关卡记忆点）
    for (const pre of this.level.preSpecials || []) {
      const cell = this.cell(pre.r, pre.c);
      if (cell && !cell.stone) cell.gem = this.makeGem(pre.special === SPECIAL.RAINBOW ? RAINBOW_TYPE : this.randomType(), pre.special);
    }
  }

  fillInitialGems() {
    for (let attempt = 0; attempt < 60; attempt++) {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const cell = this.cell(r, c);
          cell.gem = cell.stone ? null : this.makeGem(this.pickNonMatchingType(r, c));
        }
      }
      if (this.findMatchGroups().length === 0 && this.hasValidMove()) return;
    }
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.cell(r, c);
        if (!cell.stone) cell.gem = this.makeGem(this.randomType());
      }
    }
    this.autoShuffle([], true);
  }

  pickNonMatchingType(r, c) {
    const banned = new Set();
    if (c >= 2) {
      const a = this.cell(r, c - 1).gem, b = this.cell(r, c - 2).gem;
      if (a && b && a.type === b.type) banned.add(a.type);
    }
    if (r >= 2) {
      const a = this.cell(r - 1, c).gem, b = this.cell(r - 2, c).gem;
      if (a && b && a.type === b.type) banned.add(a.type);
    }
    const pool = [];
    for (let t = 0; t < this.level.colors; t++) if (!banned.has(t)) pool.push(t);
    return pool[Math.floor(this.rng() * pool.length)] ?? this.randomType();
  }

  // ---------- 匹配检测 ----------
  findMatchGroups() {
    const runs = [];
    const usable = (r, c) => {
      const cell = this.cell(r, c);
      return cell.gem && cell.gem.type < RAINBOW_TYPE && !(cell.bubble > 0) && !(cell.gift > 0);
    };
    for (let r = 0; r < this.rows; r++) {
      let c = 0;
      while (c < this.cols) {
        if (!usable(r, c)) { c++; continue; }
        const g = this.cell(r, c).gem;
        let e = c + 1;
        while (e < this.cols && usable(r, e) && this.cell(r, e).gem.type === g.type) e++;
        if (e - c >= 3) {
          const cells = [];
          for (let x = c; x < e; x++) cells.push({ r, c: x });
          runs.push({ dir: 'h', type: g.type, cells });
        }
        c = e;
      }
    }
    for (let c = 0; c < this.cols; c++) {
      let r = 0;
      while (r < this.rows) {
        if (!usable(r, c)) { r++; continue; }
        const g = this.cell(r, c).gem;
        let e = r + 1;
        while (e < this.rows && usable(e, c) && this.cell(e, c).gem.type === g.type) e++;
        if (e - r >= 3) {
          const cells = [];
          for (let y = r; y < e; y++) cells.push({ r: y, c });
          runs.push({ dir: 'v', type: g.type, cells });
        }
        r = e;
      }
    }
    if (!runs.length) return [];

    const parent = runs.map((_, i) => i);
    const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const union = (a, b) => { const x = find(a), y = find(b); if (x !== y) parent[x] = y; };
    const cellOwner = new Map();
    runs.forEach((run, idx) => {
      for (const p of run.cells) {
        const k = key(p.r, p.c);
        if (cellOwner.has(k)) union(idx, cellOwner.get(k));
        else cellOwner.set(k, idx);
      }
    });
    const map = new Map();
    runs.forEach((run, idx) => {
      const root = find(idx);
      if (!map.has(root)) map.set(root, []);
      map.get(root).push(run);
    });

    return [...map.values()].map(groupRuns => {
      const cellMap = new Map();
      let maxRun = 0;
      let longest = groupRuns[0].cells;
      for (const run of groupRuns) {
        if (run.cells.length > maxRun) { maxRun = run.cells.length; longest = run.cells; }
        for (const p of run.cells) cellMap.set(key(p.r, p.c), p);
      }
      const hasH = groupRuns.some(x => x.dir === 'h');
      const hasV = groupRuns.some(x => x.dir === 'v');
      return {
        type: groupRuns[0].type,
        cells: [...cellMap.values()],
        hasIntersection: hasH && hasV,
        maxRun,
        longest,
        hRuns: groupRuns.filter(x => x.dir === 'h'),
        vRuns: groupRuns.filter(x => x.dir === 'v'),
      };
    });
  }

  canSwap(a, b) {
    if (!this.inBounds(a.r, a.c) || !this.inBounds(b.r, b.c)) return false;
    if (Math.abs(a.r - b.r) + Math.abs(a.c - b.c) !== 1) return false;
    const ca = this.cell(a.r, a.c), cb = this.cell(b.r, b.c);
    if (ca.stone || cb.stone || !ca.gem || !cb.gem) return false;
    if (ca.chain || cb.chain || ca.bubble || cb.bubble || ca.gift || cb.gift) return false;
    return true;
  }

  doSwap(a, b) {
    const ca = this.cell(a.r, a.c), cb = this.cell(b.r, b.c);
    const t = ca.gem; ca.gem = cb.gem; cb.gem = t;
  }

  findHint() {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const a = { r, c };
        for (const [dr, dc] of [[0, 1], [1, 0]]) {
          const b = { r: r + dr, c: c + dc };
          if (!this.canSwap(a, b)) continue;
          const ga = this.cell(a.r, a.c).gem, gb = this.cell(b.r, b.c).gem;
          if (ga.special === SPECIAL.RAINBOW || gb.special === SPECIAL.RAINBOW) return { a, b };
          if (ga.special && gb.special) return { a, b };
          this.doSwap(a, b);
          const ok = this.findMatchGroups().length > 0;
          this.doSwap(a, b);
          if (ok) return { a, b };
        }
      }
    }
    return null;
  }

  hasValidMove() { return this.findHint() !== null; }

  // ---------- 消除计划 ----------
  decideSpawns(groups, swapInfo) {
    const spawns = new Map();
    for (const group of groups) {
      let special = null;
      if (group.maxRun >= 5) special = SPECIAL.RAINBOW;
      else if (group.hasIntersection) special = SPECIAL.BOMB;
      else if (group.maxRun === 4) special = group.hRuns.length ? SPECIAL.LINE_H : SPECIAL.LINE_V;
      if (!special) continue;

      let pos = null;
      const inGroup = p => p && group.cells.some(x => x.r === p.r && x.c === p.c);
      if (swapInfo && inGroup(swapInfo.b)) pos = swapInfo.b;
      else if (swapInfo && inGroup(swapInfo.a)) pos = swapInfo.a;
      else if (group.hasIntersection) {
        const hc = new Set(group.hRuns.flatMap(x => x.cells.map(p => key(p.r, p.c))));
        pos = group.vRuns.flatMap(x => x.cells).find(p => hc.has(key(p.r, p.c))) || group.cells[0];
      } else pos = group.longest[Math.floor(group.longest.length / 2)];

      const k = key(pos.r, pos.c);
      const rank = { lineH: 1, lineV: 1, bomb: 2, rainbow: 3 };
      if (!spawns.has(k) || rank[special] > rank[spawns.get(k).special]) {
        spawns.set(k, { r: pos.r, c: pos.c, special, type: special === SPECIAL.RAINBOW ? RAINBOW_TYPE : group.type });
      }
    }
    return spawns;
  }

  cellsForActivation(act, rng = this.rng) {
    const out = [];
    const push = (r, c) => { if (this.inBounds(r, c)) out.push({ r, c }); };
    switch (act.kind) {
      case SPECIAL.LINE_H:
        for (let c = 0; c < this.cols; c++) push(act.r, c);
        break;
      case SPECIAL.LINE_V:
        for (let r = 0; r < this.rows; r++) push(r, act.c);
        break;
      case SPECIAL.BOMB:
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) push(act.r + dr, act.c + dc);
        break;
      case 'cross':
        for (let c = 0; c < this.cols; c++) push(act.r, c);
        for (let r = 0; r < this.rows; r++) push(r, act.c);
        break;
      case 'thickCross':
        for (let dr = -1; dr <= 1; dr++) for (let c = 0; c < this.cols; c++) push(act.r + dr, c);
        for (let dc = -1; dc <= 1; dc++) for (let r = 0; r < this.rows; r++) push(r, act.c + dc);
        break;
      case 'megaBomb':
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) push(act.r + dr, act.c + dc);
        break;
      case 'allBoard':
        for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) push(r, c);
        break;
      case SPECIAL.RAINBOW: {
        let target = act.targetType;
        if (target === undefined || target === null || target === RAINBOW_TYPE) {
          const counts = new Array(this.level.colors).fill(0);
          for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
            const g = this.cell(r, c).gem;
            if (g && g.type < this.level.colors) counts[g.type]++;
          }
          const max = Math.max(...counts);
          const best = counts.map((n, i) => n === max ? i : -1).filter(i => i >= 0);
          target = best[Math.floor(rng() * best.length)] ?? 0;
        }
        act.targetType = target;
        for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
          const g = this.cell(r, c).gem;
          if (g && g.type === target) push(r, c);
        }
        break;
      }
      default: break;
    }
    return out;
  }

  buildClearPlan(initialCells, spawns, initialActivations, combo, opts = {}) {
    const clearSet = new Set(initialCells.map(p => key(p.r, p.c)));
    const activations = [];
    const processed = new Set();
    const queue = [...initialActivations];

    while (queue.length) {
      const act = queue.shift();
      const ak = key(act.r, act.c);
      if (processed.has(ak)) continue;
      processed.add(ak);
      activations.push(act);
      const affected = this.cellsForActivation(act);
      for (const p of affected) {
        const k = key(p.r, p.c);
        clearSet.add(k);
        const g = this.cell(p.r, p.c).gem;
        if (g && g.special && !processed.has(k) && !spawns.has(k)) {
          queue.push({ kind: g.special, r: p.r, c: p.c, targetType: g.type });
        }
      }
    }

    const pops = [];
    for (const k of clearSet) {
      if (spawns.has(k)) continue;
      const [r, c] = k.split(',').map(Number);
      const gem = this.cell(r, c).gem;
      if (gem) pops.push({ r, c, gem: { ...gem } });
    }

    // 障碍受损：按「字段」分别累计，支持冰+毒液等叠加覆盖
    const damageMap = new Map();
    const addDamage = (r, c, field, amount = 1) => {
      if (!this.inBounds(r, c)) return;
      if (!(this.cell(r, c)[field] > 0)) return;
      const k = `${r},${c},${field}`;
      const prev = damageMap.get(k) || { r, c, kind: field, amount: 0 };
      prev.amount += amount;
      damageMap.set(k, prev);
    };
    const addNeighborDamage = (r, c, fields) => {
      for (const [dr, dc] of DIRS) {
        const nr = r + dr, nc = c + dc;
        if (!this.inBounds(nr, nc)) continue;
        for (const f of fields) addDamage(nr, nc, f, 1);
      }
    };
    const directFields = opts.directFields || OBSTACLE_FIELDS;
    const normalNeighbor = ['snow', 'stone', 'bubble', 'gift'];
    const fxNeighbor = OBSTACLE_FIELDS;

    for (const k of clearSet) {
      const [r, c] = k.split(',').map(Number);
      for (const f of directFields) addDamage(r, c, f, 1);
      addNeighborDamage(r, c, activations.length === 0 ? normalNeighbor : fxNeighbor);
    }

    const damage = [];
    let obstacleScore = 0;
    const openedGifts = [];
    for (const d of damageMap.values()) {
      const cell = this.cell(d.r, d.c);
      const from = cell[d.kind];
      if (from <= 0) continue;
      const asked = d.kind === 'gift' && clearSet.has(key(d.r, d.c)) ? 2 : Math.min(d.amount, 2);
      const to = Math.max(0, from - asked);
      cell[d.kind] = to;
      const destroyed = to === 0;
      damage.push({ r: d.r, c: d.c, kind: d.kind, from, to, destroyed });
      obstacleScore += destroyed ? 130 : 45;
      if (destroyed) {
        this.progress[d.kind] = (this.progress[d.kind] || 0) + 1;
        if (d.kind === 'ice') this.stats.iceBroken++;
        else if (d.kind === 'snow') this.stats.snowCleared++;
        else if (d.kind === 'chain') this.stats.chainCleared++;
        else if (d.kind === 'stone') this.stats.stoneBroken++;
        else if (d.kind === 'poison') this.stats.poisonCleared++;
        else if (d.kind === 'bubble') this.stats.bubblesPopped++;
        else if (d.kind === 'gift') { this.stats.giftsOpened++; openedGifts.push({ r: d.r, c: d.c }); }
      }
    }

    // 计分与连击能量
    const multiplier = 1 + (combo - 1) * 0.55;
    const base = pops.length * 60 + spawns.size * 140 + activations.length * 160 + obstacleScore;
    const gained = Math.round(base * multiplier);
    this.score += gained;
    this.progress.score = this.score;
    this.progress.combo = Math.max(this.progress.combo, combo);
    this.comboMax = Math.max(this.comboMax, combo);
    this.stats.maxCombo = Math.max(this.stats.maxCombo, combo);
    this.energy = Math.min(100, this.energy + Math.min(30, 5 + pops.length * 0.85 + damage.filter(d => d.destroyed).length * 3));

    for (const p of pops) {
      const t = p.gem.type;
      if (t < RAINBOW_TYPE) this.progress.collect[t] = (this.progress.collect[t] || 0) + 1;
    }

    const spawnList = [...spawns.values()].map(s => ({ ...s, gem: this.makeGem(s.type === RAINBOW_TYPE ? RAINBOW_TYPE : s.type, s.special) }));
    for (const s of spawnList) {
      this.cell(s.r, s.c).gem = s.gem;
      this.stats.specialsCreated++;
      this.progress.special++;
      if (s.special === SPECIAL.RAINBOW) this.stats.rainbowCreated++;
    }
    for (const p of pops) {
      if (!spawns.has(key(p.r, p.c))) this.cell(p.r, p.c).gem = null;
    }

    // 礼盒打开时爆出一颗特效糖（惊喜奖励）
    const giftSpawns = [];
    for (const g of openedGifts) {
      const k = key(g.r, g.c);
      const cell = this.cell(g.r, g.c);
      if (cell.stone > 0 || spawns.has(k)) continue;
      const pick = this.rng();
      const special = pick < 0.35 ? SPECIAL.LINE_H : pick < 0.7 ? SPECIAL.LINE_V : SPECIAL.BOMB;
      const gem = this.makeGem(this.randomType(), special);
      cell.gem = gem;
      spawns.set(k, { r: g.r, c: g.c, special });
      giftSpawns.push({ r: g.r, c: g.c, gem: { ...gem }, special });
      this.stats.specialsCreated++;
      this.progress.special++;
    }

    const fx = activations.map(a => ({
      kind: a.kind, r: a.r, c: a.c, targetType: a.targetType,
      affected: this.cellsForActivation(a).slice(0, 24),
    }));
    if (giftSpawns.length) fx.push({ kind: 'giftOpen', r: giftSpawns[0].r, c: giftSpawns[0].c });

    return {
      type: 'clear',
      pops,
      damage,
      spawns: [...spawnList, ...giftSpawns],
      fx,
      score: gained,
      combo,
      specialCreated: spawnList.length ? spawnList[0].special : giftSpawns.length ? giftSpawns[0].special : null,
    };
  }

  // ---------- 重力与补位（按石墙分段 + 传送门跨区） ----------
  applyGravity() {
    const moves = [];
    const spawns = [];
    for (let c = 0; c < this.cols; c++) {
      let segBottom = this.rows - 1;
      for (let r = this.rows - 1; r >= -1; r--) {
        const isBreak = r < 0 || this.cell(r, c).stone > 0;
        if (!isBreak) continue;
        const segTop = r + 1;
        const existing = [];
        for (let y = segBottom; y >= segTop; y--) {
          const g = this.cell(y, c).gem;
          if (g) existing.push({ fromR: y, gem: g });
        }
        let writeR = segBottom;
        for (const item of existing) {
          if (item.fromR !== writeR) {
            this.cell(writeR, c).gem = item.gem;
            this.cell(item.fromR, c).gem = null;
            moves.push({ fromR: item.fromR, fromC: c, toR: writeR, toC: c, gem: { ...item.gem } });
          }
          writeR--;
        }
        for (let y = writeR; y >= segTop; y--) {
          const gem = this.makeGem(this.pickSpawnType(y, c));
          this.cell(y, c).gem = gem;
          spawns.push({ r: y, c, gem: { ...gem } });
        }
        segBottom = r - 1;
      }
    }
    // 传送门：新落入入口的糖果与配对出口交换，制造跨区连锁
    const teleports = [];
    const used = new Set();
    const landed = new Set([...moves.map(m => key(m.toR, m.toC)), ...spawns.map(s => key(s.r, s.c))]);
    for (const k of landed) {
      if (used.has(k)) continue;
      const [r, c] = k.split(',').map(Number);
      const portal = this.cell(r, c).portal;
      const pair = PORTAL_PAIRS[portal];
      if (!pair) continue;
      let target = null;
      for (let rr = 0; rr < this.rows; rr++) for (let cc = 0; cc < this.cols; cc++) {
        if (this.cell(rr, cc).portal === pair) target = { r: rr, c: cc };
      }
      if (!target) continue;
      const tk = key(target.r, target.c);
      if (used.has(tk)) continue;
      const a = this.cell(r, c), b = this.cell(target.r, target.c);
      if (!a.gem || !b.gem) continue;
      const g = a.gem; a.gem = b.gem; b.gem = g;
      used.add(k); used.add(tk);
      teleports.push({ fromR: r, fromC: c, toR: target.r, toC: target.c, gem: { ...a.gem } });
      this.stats.teleports++;
    }
    return { type: 'fall', moves, spawns, teleports };
  }

  pickSpawnType(r, c) {
    const banned = new Set();
    if (r + 2 < this.rows) {
      const a = this.cell(r + 1, c).gem, b = this.cell(r + 2, c).gem;
      if (a && b && a.type === b.type && a.type < RAINBOW_TYPE) banned.add(a.type);
    }
    const pool = [];
    for (let t = 0; t < this.level.colors; t++) if (!banned.has(t)) pool.push(t);
    return pool[Math.floor(this.rng() * pool.length)] ?? this.randomType();
  }

  // ---------- 主流程 ----------
  runCascades(phases, comboStart = 1, maxWaves = 12) {
    let combo = comboStart;
    let groups = this.findMatchGroups();
    let first = true;
    let waves = 0;
    while (groups.length && waves < maxWaves) {
      waves++;
      const spawns = this.decideSpawns(groups, first ? this._lastSwap : null);
      const cells = groups.flatMap(g => g.cells);
      const phase = this.buildClearPlan(cells, spawns, [], combo);
      phases.push(phase);
      const fall = this.applyGravity();
      if (fall.moves.length || fall.spawns.length || fall.teleports?.length) phases.push(fall);
      combo++;
      first = false;
      groups = this.findMatchGroups();
    }
    this.comboMax = Math.max(this.comboMax, combo - 1);
    this.stats.maxCombo = Math.max(this.stats.maxCombo, combo - 1);
  }

  // 每步结束的棋盘机制：传送带 → 毒液蔓延 → 死局洗牌
  endTurn(phases = []) {
    const conv = this.applyConveyors();
    if (conv?.moves.length) phases.push(conv);
    const poison = this.spreadPoison();
    if (poison?.cells.length) phases.push(poison);
    if (!this.hasValidMove()) this.autoShuffle(phases);
    return phases;
  }

  applyConveyors() {
    const rows = this.level.conveyors || [];
    if (!rows.length) return null;
    const moves = [];
    for (const { row, dir } of rows) {
      if (row < 0 || row >= this.rows) continue;
      // 仅对无石墙行生效
      if (this.cells[row].some(c => c.stone > 0)) continue;
      const old = this.cells[row].map(c => c.gem);
      for (let c = 0; c < this.cols; c++) {
        const fromC = (c - dir + this.cols) % this.cols;
        this.cell(row, c).gem = old[fromC];
        if (old[fromC] && fromC !== c) moves.push({ fromR: row, fromC, toR: row, toC: c, gem: { ...old[fromC] } });
      }
    }
    return { type: 'conveyor', moves };
  }

  spreadPoison() {
    const sources = [];
    const poisonCells = new Set();
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (this.cell(r, c).poison > 0) { sources.push({ r, c }); poisonCells.add(key(r, c)); }
    }
    if (!sources.length || poisonCells.size >= 14) return null;
    const added = [];
    // 洗牌顺序，每个毒液源有一定概率向一个随机相邻格蔓延，单步最多 +2
    for (let i = sources.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [sources[i], sources[j]] = [sources[j], sources[i]];
    }
    for (const s of sources) {
      if (added.length >= 2 || poisonCells.size + added.length >= 14) break;
      if (this.rng() > 0.55) continue;
      const opts = [];
      for (const [dr, dc] of DIRS) {
        const nr = s.r + dr, nc = s.c + dc;
        if (!this.inBounds(nr, nc)) continue;
        const cell = this.cell(nr, nc);
        if (cell.stone > 0 || cell.poison > 0) continue;
        opts.push({ r: nr, c: nc });
      }
      if (!opts.length) continue;
      const t = opts[Math.floor(this.rng() * opts.length)];
      if (poisonCells.has(key(t.r, t.c))) continue;
      this.cell(t.r, t.c).poison = 1;
      poisonCells.add(key(t.r, t.c));
      added.push(t);
    }
    return { type: 'poisonSpread', cells: added };
  }

  resolveSwap(a, b) {
    if (!this.canSwap(a, b)) return { valid: false, phases: [{ type: 'swapBack', a, b }] };
    const gemA = this.cell(a.r, a.c).gem;
    const gemB = this.cell(b.r, b.c).gem;
    this.doSwap(a, b);
    this._lastSwap = { a, b };

    const phases = [{ type: 'swap', a, b, valid: true }];
    const isRainbowA = gemA.special === SPECIAL.RAINBOW;
    const isRainbowB = gemB.special === SPECIAL.RAINBOW;

    let initialActivations = null;
    const initialCells = [a, b];
    if (isRainbowA && isRainbowB) {
      initialActivations = [{ kind: 'allBoard', r: b.r, c: b.c }];
    } else if (isRainbowA || isRainbowB) {
      const other = isRainbowA ? gemB : gemA;
      const at = isRainbowA ? b : a;
      if (other.special && other.special !== SPECIAL.RAINBOW) {
        initialActivations = this.rainbowComboActivations(at, other.type, other.special);
      } else {
        initialActivations = [{ kind: SPECIAL.RAINBOW, r: at.r, c: at.c, targetType: other.type }];
      }
    } else if (gemA.special && gemB.special) {
      initialActivations = this.specialComboActivations(a, b, gemA.special, gemB.special);
    }

    if (initialActivations) {
      const phase = this.buildClearPlan(initialCells, new Map(), initialActivations, 1);
      phases.push(phase);
      const fall = this.applyGravity();
      if (fall.moves.length || fall.spawns.length || fall.teleports?.length) phases.push(fall);
      this.runCascades(phases, 2);
    } else {
      const groups = this.findMatchGroups();
      if (!groups.length) {
        this.doSwap(a, b);
        return { valid: false, phases: [{ type: 'swapBack', a, b }] };
      }
      this.runCascades(phases, 1);
    }

    this.movesLeft = Math.max(0, this.movesLeft - 1);
    this.endTurn(phases);
    return { valid: true, phases };
  }

  rainbowComboActivations(at, color, special) {
    const acts = [{ kind: SPECIAL.RAINBOW, r: at.r, c: at.c, targetType: color }];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const g = this.cell(r, c).gem;
      if (g && g.type === color) {
        this.cell(r, c).gem = { ...g, special };
        acts.push({ kind: special, r, c, targetType: color });
      }
    }
    return acts;
  }

  specialComboActivations(a, b, s1, s2) {
    const set = new Set([s1, s2]);
    const at = b;
    if (set.has(SPECIAL.LINE_H) && set.has(SPECIAL.LINE_V)) return [{ kind: 'cross', r: at.r, c: at.c }];
    if ((set.has(SPECIAL.LINE_H) || set.has(SPECIAL.LINE_V)) && set.has(SPECIAL.BOMB)) return [{ kind: 'thickCross', r: at.r, c: at.c }];
    if (s1 === SPECIAL.BOMB && s2 === SPECIAL.BOMB) return [{ kind: 'megaBomb', r: at.r, c: at.c }];
    if (s1 === s2) return [{ kind: s1, r: at.r, c: at.c }];
    return [{ kind: s1, r: b.r, c: b.c }, { kind: s2, r: a.r, c: a.c }];
  }

  autoShuffle(phases = [], silent = false) {
    const pool = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const cell = this.cell(r, c);
      if (!cell.stone && cell.gem && cell.gem.type < RAINBOW_TYPE) pool.push(cell.gem);
    }
    if (pool.length < 4) return;
    for (let attempt = 0; attempt < 80; attempt++) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      let idx = 0;
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
        const cell = this.cell(r, c);
        if (!cell.stone && cell.gem && cell.gem.type < RAINBOW_TYPE) cell.gem = pool[idx++];
      }
      if (this.findMatchGroups().length === 0 && this.hasValidMove()) break;
    }
    if (this.findMatchGroups().length > 0 || !this.hasValidMove()) {
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
        const cell = this.cell(r, c);
        if (!cell.stone && (!cell.gem || cell.gem.type >= RAINBOW_TYPE)) cell.gem = this.makeGem(this.randomType());
      }
      this.fillInitialGems();
    }
    if (!silent) phases.push({ type: 'shuffle', snapshot: this.snapshot() });
  }

  // ---------- 道具与能量大招对棋盘的作用 ----------
  useHammer(r, c) {
    const phases = [];
    const cell = this.cell(r, c);
    this._lastSwap = null;
    const acts = cell.gem && cell.gem.special
      ? [{ kind: cell.gem.special, r, c, targetType: cell.gem.type }]
      : [];
    phases.push(this.buildClearPlan([{ r, c }], new Map(), acts, 1));
    const fall = this.applyGravity();
    if (fall.moves.length || fall.spawns.length || fall.teleports?.length) phases.push(fall);
    this.runCascades(phases, 2);
    this.stats.itemsUsed++;
    this.endTurn(phases);
    return phases;
  }

  useWand(r, c) {
    const cell = this.cell(r, c);
    if (cell.stone || !cell.gem) return null;
    const gem = this.makeGem(RAINBOW_TYPE, SPECIAL.RAINBOW);
    cell.gem = gem;
    this.stats.itemsUsed++;
    return { type: 'transform', r, c, gem: { ...gem } };
  }

  useShuffle() {
    const phases = [];
    this.autoShuffle(phases);
    this.stats.itemsUsed++;
    return phases;
  }

  // 全屏清扫：清空所有糖果并给全场障碍 -1，不消耗步数
  useBroom() {
    const phases = [];
    this._lastSwap = null;
    const all = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (this.cell(r, c).stone === 0) all.push({ r, c });
    }
    phases.push(this.buildClearPlan(all, new Map(), [{ kind: 'broom', r: 3, c: 3 }], 1));
    const fall = this.applyGravity();
    if (fall.moves.length || fall.spawns.length || fall.teleports?.length) phases.push(fall);
    this.runCascades(phases, 2);
    this.stats.itemsUsed++;
    this.endTurn(phases);
    return phases;
  }

  // 强制交换：无视是否成三连，也不消耗步数
  useForceSwap(a, b) {
    if (!this.canSwap(a, b)) return { valid: false, phases: [{ type: 'swapBack', a, b }] };
    this.doSwap(a, b);
    this._lastSwap = { a, b };
    const phases = [{ type: 'swap', a, b, valid: true }];
    this.stats.itemsUsed++;
    const groups = this.findMatchGroups();
    if (groups.length) this.runCascades(phases, 1);
    this.endTurn(phases);
    return { valid: true, phases };
  }

  // 甜蜜能量风暴：满能量释放，随机清扫 16 格 + 全场障碍 -1 + 生成 2 颗特效糖
  canStorm() { return this.energy >= 100; }
  useStorm() {
    if (!this.canStorm()) return null;
    this.energy = 0;
    this.stats.stormsUsed++;
    const phases = [];
    this._lastSwap = null;
    const pool = [];
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const cell = this.cell(r, c);
      if (cell.stone === 0) pool.push({ r, c });
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const chosen = pool.slice(0, 16);
    const spawns = new Map();
    for (let i = 0; i < Math.min(2, chosen.length); i++) {
      const p = chosen[i];
      spawns.set(key(p.r, p.c), {
        r: p.r, c: p.c,
        special: i === 0 ? SPECIAL.LINE_H : SPECIAL.BOMB,
        type: this.randomType(),
      });
    }
    phases.push(this.buildClearPlan(chosen, spawns, [{ kind: 'storm', r: 3, c: 3 }], 1));
    const fall = this.applyGravity();
    if (fall.moves.length || fall.spawns.length || fall.teleports?.length) phases.push(fall);
    this.runCascades(phases, 2);
    this.endTurn(phases);
    return phases;
  }

  // ---------- 目标与结算 ----------
  goalProgress(goal) {
    if (goal.kind === 'collect') return Math.min(goal.target, this.progress.collect[goal.type] || 0);
    return Math.min(goal.target, this.progress[goal.kind] || 0);
  }

  allGoalsMet() {
    if (this.level.endless || this.level.timed) return false;
    return this.level.goals.every(g => this.goalProgress(g) >= g.target);
  }

  stars() {
    const s = this.score;
    const [a, b, c] = this.level.starScores;
    let stars = 0;
    if (s >= c) stars = 3;
    else if (s >= b) stars = 2;
    else if (s >= a) stars = 1;
    if (stars === 0 && this.allGoalsMet()) stars = 1;
    return stars;
  }

  status() {
    if (this.allGoalsMet()) return 'win';
    if (this.movesLeft <= 0) return 'lose';
    return 'playing';
  }

  // 开心消消乐标志性结算：剩余步数变成特效糖，依次全自动引爆
  finalizeWin() {
    let specials = 0;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (this.cell(r, c).gem && this.cell(r, c).gem.special) specials++;
    }
    const movesBonus = this.movesLeft * 300;
    const specialBonus = specials * 200;
    this.score += movesBonus + specialBonus;
    this.progress.score = this.score;

    const beforeCascade = this.score;
    const bonusPhases = [];
    const count = Math.min(3, this.movesLeft);
    const specialsList = [SPECIAL.LINE_H, SPECIAL.LINE_V, SPECIAL.BOMB, SPECIAL.RAINBOW];
    for (let i = 0; i < count; i++) {
      const cells = [];
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
        if (this.cell(r, c).stone === 0) cells.push({ r, c });
      }
      if (!cells.length) break;
      const p = cells[Math.floor(this.rng() * cells.length)];
      const sp = specialsList[Math.floor(this.rng() * specialsList.length)];
      const spawns = new Map([[key(p.r, p.c), { r: p.r, c: p.c, special: sp, type: sp === SPECIAL.RAINBOW ? RAINBOW_TYPE : this.randomType() }]]);
      bonusPhases.push(this.buildClearPlan([p], spawns, [{ kind: sp, r: p.r, c: p.c }], 1));
      const fall = this.applyGravity();
      if (fall.moves.length || fall.spawns.length || fall.teleports?.length) bonusPhases.push(fall);
      this.runCascades(bonusPhases, 2, 3);
    }
    return { movesBonus, specialBonus, cascadeBonus: this.score - beforeCascade, bonusPhases, total: this.score };
  }
}

export { GEM_TYPES };
