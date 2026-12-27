// ============================================================
// 糖果奇缘 · 自动游玩策略引擎（隐藏辅助模式专用）
// 通过克隆引擎实际模拟候选交换 / 道具动作，按目标进度、
// 连锁得分、特殊糖与障碍收益综合评分，选出最优决策。
// 纯逻辑、无 DOM 依赖，可独立测试。
// ============================================================
import { ROWS, COLS, RAINBOW_TYPE, SPECIAL } from './config.js';
import { BoardEngine } from './board.js';

export function makeRng(seed) {
  let s = seed >>> 0;
  const fn = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  fn.getState = () => s;
  fn.setState = (v) => { s = v >>> 0; };
  return fn;
}

// 在不触发 init() 的前提下完整复制引擎状态
// 若源引擎使用可导出状态的伪随机源，则克隆后随机序列与真实对局严格同步，
// 使前瞻搜索能够精确复现未来补位、毒液蔓延与自动洗牌。
export function cloneEngine(engine, seed = null) {
  const c = Object.create(BoardEngine.prototype);
  c.level = engine.level;
  c.rows = engine.rows;
  c.cols = engine.cols;
  const baseSeed = seed === null
    ? (0x9e3779b9 ^ (engine.score * 31 + engine.movesLeft * 17))
    : seed;
  c.rng = makeRng(baseSeed);
  if (seed === null && typeof engine.rng?.getState === 'function') {
    c.rng.setState(engine.rng.getState());
  }
  c.nextGemId = engine.nextGemId;
  c.movesLeft = engine.movesLeft;
  c.score = engine.score;
  c.comboMax = engine.comboMax;
  c.energy = engine.energy;
  c.progress = {
    ...engine.progress,
    collect: { ...engine.progress.collect },
  };
  c.stats = { ...engine.stats };
  c.assistUsed = engine.assistUsed;
  c._lastSwap = engine._lastSwap ? { a: { ...engine._lastSwap.a }, b: { ...engine._lastSwap.b } } : null;
  c.cells = engine.cells.map(row => row.map(cell => ({
    gem: cell.gem ? { ...cell.gem } : null,
    stone: cell.stone,
    ice: cell.ice,
    snow: cell.snow,
    chain: cell.chain,
    poison: cell.poison,
    bubble: cell.bubble,
    gift: cell.gift,
    portal: cell.portal,
  })));
  return c;
}

function countBoardSpecials(engine) {
  let n = 0;
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      const g = engine.cell(r, c).gem;
      if (g && g.special) n++;
    }
  }
  return n;
}

// 评估一次模拟结果相对于当前局面的实际收益
function evaluate(engine, sim, phases, opts = {}) {
  let value = 0;
  let goalDone = true;
  const goalGains = [];
  for (const g of engine.level.goals) {
    const before = engine.goalProgress(g);
    const after = sim.goalProgress(g);
    const delta = Math.max(0, after - before);
    goalGains.push(delta);
    if (g.kind === 'score') value += delta * 0.11;
    else value += delta * (g.kind === 'collect' ? 95 : g.kind === 'poison' ? 165 : 115);
    if (after < g.target) goalDone = false;
  }
  if (sim.status() === 'win') value += 60000;
  else if (sim.movesLeft <= 0) value -= 50000;
  // 毒液会持续蔓延，优先压制场上毒液数量
  let poisonLeft = 0;
  for (let r = 0; r < sim.rows; r++) for (let c = 0; c < sim.cols; c++) if (sim.cell(r, c).poison > 0) poisonLeft++;
  if (engine.level.goals.some(g => g.kind === 'poison')) value -= poisonLeft * 22;

  const scoreGain = sim.score - engine.score;
  value += scoreGain * 0.035;

  let specialCreated = 0;
  let fxCount = 0;
  let maxCombo = 0;
  for (const p of phases) {
    if (p.type !== 'clear') continue;
    specialCreated += (p.spawns || []).length;
    fxCount += (p.fx || []).length;
    if ((p.combo || 0) > maxCombo) maxCombo = p.combo;
  }
  value += specialCreated * 150 + fxCount * 110 + Math.max(0, maxCombo - 1) * 95;
  value += countBoardSpecials(sim) * 24;
  if (opts.itemCost) value -= opts.itemCost;
  return { value, goalDone, goalGains, scoreGain, specialCreated, fxCount, maxCombo };
}

// 快速判断某交换在交换后是否能形成匹配或特殊组合
function isPromisingSwap(engine, a, b) {
  if (!engine.canSwap(a, b)) return false;
  const ga = engine.cell(a.r, a.c).gem;
  const gb = engine.cell(b.r, b.c).gem;
  if (ga.special === SPECIAL.RAINBOW || gb.special === SPECIAL.RAINBOW) return true;
  if (ga.special && gb.special) return true;
  engine.doSwap(a, b);
  const ok = engine.findMatchGroups().length > 0;
  engine.doSwap(a, b);
  return ok;
}

function listSwaps(engine) {
  const out = [];
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      const a = { r, c };
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const b = { r: r + dr, c: c + dc };
        if (isPromisingSwap(engine, a, b)) out.push({ a, b });
      }
    }
  }
  return out;
}

function evaluateSwap(engine, a, b) {
  const sim = cloneEngine(engine);
  const res = sim.resolveSwap(a, b);
  if (!res.valid) return null;
  const info = evaluate(engine, sim, res.phases);
  return {
    kind: 'swap', a, b,
    value: info.value,
    win: sim.status() === 'win',
    scoreGain: info.scoreGain,
    maxCombo: info.maxCombo,
    specialCreated: info.specialCreated,
    reason: info.value >= 60000
      ? '一击通关！'
      : info.specialCreated || info.fxCount
        ? '制造特殊糖 / 组合技'
        : info.maxCombo >= 2
          ? `连锁 ×${info.maxCombo}`
          : '目标收益最高',
  };
}

function evaluateHammer(engine, r, c, cost) {
  const sim = cloneEngine(engine);
  const phases = sim.useHammer(r, c);
  const info = evaluate(engine, sim, phases, { itemCost: cost });
  return {
    kind: 'item', item: 'hammer', r, c,
    value: info.value,
    win: sim.status() === 'win',
    reason: '糖果锤精准破除',
  };
}

function evaluateWand(engine, r, c, cost) {
  const sim = cloneEngine(engine);
  const transform = sim.useWand(r, c);
  if (!transform) return null;
  let best = null;
  for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const b = { r: r + dr, c: c + dc };
    if (!sim.canSwap({ r, c }, b)) continue;
    const s2 = cloneEngine(sim);
    const res = s2.resolveSwap({ r, c }, b);
    if (!res.valid) continue;
    const info = evaluate(engine, s2, res.phases, { itemCost: cost });
    if (!best || info.value > best.value) {
      best = {
        kind: 'item', item: 'wand', r, c, swapWith: b,
        value: info.value, win: s2.status() === 'win',
        reason: '彩虹魔杖引爆全屏',
      };
    }
  }
  return best;
}

function evaluateShuffle(engine, cost) {
  const sim = cloneEngine(engine);
  const phases = sim.useShuffle();
  // 洗牌本身不消除，评估洗牌后最好一步的潜力
  const swaps = listSwaps(sim).slice(0, 24);
  let best = 0;
  for (const s of swaps) {
    const s2 = cloneEngine(sim);
    const res = s2.resolveSwap(s.a, s.b);
    if (!res.valid) continue;
    const info = evaluate(engine, s2, res.phases, { itemCost: cost });
    if (info.value > best) best = info.value;
  }
  return {
    kind: 'item', item: 'shuffle',
    value: best - 180, // 洗牌的额外机会成本
    win: false,
    reason: '魔法洗牌重排棋局',
  };
}

function evaluateBroom(engine, cost) {
  const sim = cloneEngine(engine);
  const phases = sim.useBroom();
  const info = evaluate(engine, sim, phases, { itemCost: cost });
  return { kind: 'item', item: 'broom', value: info.value, win: sim.status() === 'win', reason: '🧹 全屏清扫' };
}

function evaluateStorm(engine) {
  const sim = cloneEngine(engine);
  const phases = sim.useStorm();
  if (!phases) return null;
  const info = evaluate(engine, sim, phases, { itemCost: 80 });
  return { kind: 'storm', value: info.value, win: sim.status() === 'win', reason: '🌟 释放甜蜜能量风暴' };
}

function evaluateForceSwap(engine, cost) {
  let best = null;
  for (let r = 0; r < engine.rows; r++) for (let c = 0; c < engine.cols; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const a = { r, c }, b = { r: r + dr, c: c + dc };
      if (!engine.canSwap(a, b)) continue;
      const ga = engine.cell(a.r, a.c).gem, gb = engine.cell(b.r, b.c).gem;
      if (ga.special || gb.special) continue; // 普通交换已覆盖
      const sim = cloneEngine(engine);
      const res = sim.useForceSwap(a, b);
      if (!res.valid) continue;
      const info = evaluate(engine, sim, res.phases, { itemCost: cost });
      if (!best || info.value > best.value) {
        best = { kind: 'item', item: 'swap', a, b, value: info.value, win: sim.status() === 'win', reason: '🔀 强制交换造势' };
      }
    }
  }
  return best;
}

// 道具候选格筛选：优先有障碍、特殊糖、目标色附近的位置
function interestingCells(engine, limit = 14) {
  const scored = [];
  const targetTypes = new Set(engine.level.goals.filter(g => g.kind === 'collect').map(g => g.type));
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      const cell = engine.cell(r, c);
      if (cell.stone) continue;
      let w = 0;
      if (cell.ice) w += 12 * cell.ice;
      if (cell.snow) w += 12;
      if (cell.chain) w += 10;
      if (cell.poison) w += 24;
      if (cell.bubble) w += 12;
      if (cell.gift) w += 14;
      if (cell.gem?.special) w += 16;
      if (cell.gem && targetTypes.has(cell.gem.type)) w += 4;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        if (!engine.inBounds(r + dr, c + dc)) continue;
        const n = engine.cell(r + dr, c + dc);
        if (n.stone) w += 5 * n.stone;
        if (n.ice) w += 5 * n.ice;
        if (n.snow) w += 5;
        if (n.chain) w += 4;
        if (n.poison) w += 6;
        if (n.bubble) w += 6;
        if (n.gift) w += 6;
      }
      if (w > 0) scored.push({ r, c, w });
    }
  }
  scored.sort((a, b) => b.w - a.w);
  return scored.slice(0, limit).map(({ r, c }) => ({ r, c }));
}

export class AutoPlayer {
  constructor(engine, options = {}) {
    this.engine = engine;
    this.options = {
      useItems: options.useItems !== false,
      // 道具心理成本，避免在有好步时乱用道具
      costs: {
        hammer: 520,
        wand: 720,
        shuffle: 260,
        moves: 280,
        broom: 720,
        swap: 480,
      },
      ...options,
    };
  }

  chooseAction(profile) {
    const engine = this.engine;
    if (!engine || engine.status() !== 'playing') return null;
    const items = profile?.items || {};
    let best = null;
    const consider = (cand) => {
      if (cand && (!best || cand.value > best.value)) best = cand;
    };

    // 1) 枚举并模拟所有有潜力的交换
    const swaps = listSwaps(engine);
    for (const s of swaps) consider(evaluateSwap(engine, s.a, s.b));
    const bestSwapValue = best ? best.value : -Infinity;
    if (best?.win) return best;

    // 甜蜜能量满时，风暴是最高性价比的全屏爆发
    if (engine.canStorm()) {
      const storm = evaluateStorm(engine);
      if (storm && storm.value > (best?.value ?? -Infinity)) return storm;
    }

    if (!this.options.useItems) return best;

    // 2) 步数告急时，时间沙漏优先续命
    if ((items.moves || 0) > 0 && engine.movesLeft <= 3) {
      const urgent = engine.movesLeft <= 1 ? 1800 : 1050;
      consider({
        kind: 'item', item: 'moves',
        value: urgent - this.options.costs.moves,
        win: false,
        reason: '步数告急，沙漏加步',
      });
    }

    // 3) 无有效步或最佳交换收益很低时，考虑洗牌
    if ((items.shuffle || 0) > 0 && bestSwapValue < 160) {
      consider(evaluateShuffle(engine, this.options.costs.shuffle));
    }

    // 4) 最佳交换收益偏低时，评估道具爆发
    const needPower = bestSwapValue < 620;
    if (needPower) {
      const cells = interestingCells(engine, 12);
      if ((items.hammer || 0) > 0) {
        for (const p of cells) consider(evaluateHammer(engine, p.r, p.c, this.options.costs.hammer));
      }
      if ((items.wand || 0) > 0) {
        for (const p of cells.slice(0, 8)) consider(evaluateWand(engine, p.r, p.c, this.options.costs.wand));
      }
      if ((items.broom || 0) > 0) consider(evaluateBroom(engine, this.options.costs.broom));
      if ((items.swap || 0) > 0 && bestSwapValue < 260) consider(evaluateForceSwap(engine, this.options.costs.swap));
    }

    return best;
  }

  // 深度求解入口（普通辅助自动游玩调用）：接入 AI 极限突破的迭代加深、
  // 终局胜路验证与反事实纠错算法，而不是单步贪心。
  // 同步的 chooseAction() 保持原贪心策略，供难度基线标定使用。
  async chooseDeepAction(profile, options = {}) {
    const engine = this.engine;
    if (!engine || engine.status() !== 'playing') return null;
    const { solveAssistAction } = await import('./turing-ai.js');
    const analysis = solveAssistAction(engine, {
      items: this.options.useItems === false ? {} : (profile?.items || {}),
    }, options);
    if (!analysis?.action) return null;
    const act = { ...analysis.action };
    if (act.kind === 'swap') {
      act.reason = analysis.verifiedWin ? '深潜验证·锁定通关路线' : (analysis.explanation?.method || '深潜前瞻');
    } else if (act.kind === 'storm') {
      act.reason = '深潜求解·释放甜蜜能量风暴';
    } else {
      const names = { hammer: '糖果锤', broom: '全屏清扫', shuffle: '魔法洗牌' };
      act.reason = `深潜求解·${names[act.item] || '道具'}`;
    }
    act._analysis = analysis;
    return act;
  }
}

export function describeAction(action) {
  if (!action) return '等待中';
  if (action.kind === 'swap') {
    return `交换 (${action.a.r + 1},${action.a.c + 1}) → (${action.b.r + 1},${action.b.c + 1}) · ${action.reason}`;
  }
  if (action.kind === 'storm') return action.reason || '🌟 甜蜜能量风暴';
  const names = {
    hammer: '🔨 糖果锤', wand: '🪄 彩虹魔杖', shuffle: '🌀 魔法洗牌',
    moves: '⏳ 时间沙漏', broom: '🧹 全屏清扫', swap: '🔀 强制交换',
  };
  const pos = action.r !== undefined ? ` (${action.r + 1},${action.c + 1})` : '';
  return `${names[action.item] || '道具'}${pos} · ${action.reason}`;
}
