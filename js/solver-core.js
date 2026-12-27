// ============================================================
// 糖果奇缘 · 深度求解内核（纯逻辑，无 DOM 依赖）
// ------------------------------------------------------------
// 为图灵试炼、AI 极限突破、随机极难地图生成与普通辅助自动游玩
// 提供统一的高精度搜索能力：
//   1. 精确状态克隆：连同伪随机序列一起复制，前瞻与真实执行严格同步。
//   2. 瓶颈感知估值：按目标完成度与每步期望效率折算所需步数，
//      奖励推进最短板目标，避免被单步高分带偏。
//   3. 迭代加深 Beam Search + 局面哈希去重 + 胜路早停。
//   4. 终局胜路验证：从任一候选起手滚动模拟到终局，确认真解而非高分死路。
//   5. 反事实全起手检验：统计全部合法起手中究竟有几条能真正通关。
// ============================================================
import { SPECIAL, goalText } from './config.js';
import { cloneEngine } from './autoplay.js';

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// 各目标类型的「单步期望效率」，用于把目标缺口折算成所需步数
export const EXPECTED_RATE = {
  score: 1350,
  ice: 2.2,
  snow: 2.5,
  chain: 2.2,
  stone: 2.0,
  collect: 3.2,
  poison: 2.3,
  bubble: 1.7,
  gift: 1.4,
  combo: 1,
  special: 0.7,
};

const GAP_WEIGHT = {
  score: 0.55,
  ice: 1.25,
  snow: 1.15,
  chain: 1.2,
  stone: 1.3,
  collect: 0.95,
  poison: 1.6,
  bubble: 1.25,
  gift: 1.2,
};

// 每个目标单位进展的真实收益权重（与引擎实际消除/障碍收益对齐）
export const GOAL_UNIT = {
  score: 0.024,
  ice: 135,
  snow: 125,
  chain: 130,
  stone: 145,
  collect: 115,
  poison: 205,
  bubble: 165,
  gift: 175,
  combo: 0,
  special: 0,
};

export function countPoisonCells(engine) {
  let n = 0;
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      if (engine.cell(r, c).poison > 0) n++;
    }
  }
  return n;
}

function boardFeatures(engine) {
  let specials = 0;
  let energyPotential = 0;
  let chains = 0;
  let targetColorPotential = 0;
  const targetColors = new Set(
    engine.level.goals.filter(g => g.kind === 'collect').map(g => g.type)
  );
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      const cell = engine.cell(r, c);
      const g = cell.gem;
      if (!g) continue;
      if (g.special) {
        specials++;
        if (r + 1 < engine.rows && engine.cell(r + 1, c).gem?.special) chains++;
        if (c + 1 < engine.cols && engine.cell(r, c + 1).gem?.special) chains++;
      }
      if (targetColors.has(g.type)) targetColorPotential++;
      if (cell.ice) energyPotential += cell.ice * 0.4;
      if (cell.stone) energyPotential += cell.stone * 0.3;
    }
  }
  return { specials, chains, targetColorPotential, energyPotential: Math.round(energyPotential) };
}

// 局面评估：累计目标进展 + 瓶颈完成度 + 剩余步数通行价值 + 盘面潜力 + 可行性约束。
export function assess(engine) {
  const goals = engine.level.goals;
  let value = 0;
  let ratioSum = 0;
  let minRatio = 1;
  let nonScoreCount = 0;
  for (const g of goals) {
    const progress = engine.goalProgress(g);
    value += progress * (GOAL_UNIT[g.kind] || 100);
    if (g.kind !== 'score') {
      nonScoreCount++;
      const ratio = Math.min(1, progress / Math.max(1, g.target));
      ratioSum += ratio;
      if (ratio < minRatio) minRatio = ratio;
    }
  }
  value += engine.score * 0.006;
  value += engine.movesLeft * 320;

  const feats = boardFeatures(engine);
  value += feats.specials * 180 + feats.chains * 260;
  value += engine.energy * 3.5 + (engine.canStorm() ? 650 : 0);
  value += feats.targetColorPotential * 6;
  // 短板导向：优先把最滞后的目标推过线，避免刷满已达标项却输在唯一瓶颈
  if (nonScoreCount) {
    value += minRatio * 360 + (ratioSum / nonScoreCount) * 140;
  }

  const poison = countPoisonCells(engine);
  const poisonGoal = goals.some(g => g.kind === 'poison');
  if (poison) value -= poison * (poisonGoal ? 150 : 60);

  let totalNeeded = 0;
  let critical = 0;
  for (const g of goals) {
    const need = Math.max(0, g.target - engine.goalProgress(g)) / (EXPECTED_RATE[g.kind] || 1);
    totalNeeded += need;
    critical = Math.max(critical, need);
  }
  const required = Math.max(critical, totalNeeded / Math.max(1, goals.length * 0.78));
  const slack = engine.movesLeft - required;
  if (slack < 0) value += slack * 1100;

  const status = engine.status();
  if (status === 'win') value += 100_000_000 + engine.movesLeft * 2500;
  if (status === 'lose') value -= 100_000_000;
  return value;
}

export function goalPressure(engine) {
  const goals = engine.level.goals;
  const gaps = goals.map(g => {
    const gap = Math.max(0, g.target - engine.goalProgress(g));
    return {
      label: goalText(g),
      kind: g.kind,
      gap,
      target: g.target,
      needed: gap / (EXPECTED_RATE[g.kind] || 1),
    };
  });
  const critical = Math.max(0, ...gaps.map(x => x.needed));
  const aggregate = gaps.reduce((s, x) => s + x.needed, 0) / Math.max(1, goals.length * 0.78);
  const required = Math.max(critical, aggregate);
  const slack = engine.movesLeft - required;
  return {
    gaps,
    required: Math.round(required * 10) / 10,
    slack: Math.round(slack * 10) / 10,
    poison: countPoisonCells(engine),
  };
}

// 判断某次交换是否值得进入模拟（特效组合、彩虹一律直接放行）
export function isCandidateSwap(engine, a, b) {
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

// 生成全部合法主动作（默认禁道具；extraActions 可注入道具/风暴动作）
export function generateActions(engine, allowStorm = true, options = {}) {
  const out = [];
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      const a = { r, c };
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const b = { r: r + dr, c: c + dc };
        if (isCandidateSwap(engine, a, b)) out.push({ kind: 'swap', a, b });
      }
    }
  }
  if (allowStorm && engine.canStorm()) out.push({ kind: 'storm' });
  if (options.extraActions?.length) out.push(...options.extraActions);
  return out;
}

export function applyAction(engine, action) {
  if (action.kind === 'storm') {
    const phases = engine.useStorm();
    return phases ? { valid: true, phases } : { valid: false, phases: [] };
  }
  if (action.kind === 'item') {
    switch (action.item) {
      case 'hammer': return { valid: true, phases: engine.useHammer(action.r, action.c) };
      case 'broom': return { valid: true, phases: engine.useBroom() };
      case 'shuffle': return { valid: true, phases: engine.useShuffle() };
      case 'swap': {
        const res = engine.useForceSwap(action.a, action.b);
        return { valid: !!res?.valid, phases: res?.phases || [] };
      }
      default: return { valid: false, phases: [] };
    }
  }
  return engine.resolveSwap(action.a, action.b);
}

export function describeTuringAction(action) {
  if (!action) return '无动作';
  if (action.kind === 'storm') return '🌟 甜蜜能量风暴';
  if (action.kind === 'item') {
    const names = {
      hammer: '🔨 糖果锤', wand: '🪄 彩虹魔杖', shuffle: '🌀 魔法洗牌',
      broom: '🧹 全屏清扫', swap: '🔀 强制交换', moves: '⏳ 时间沙漏',
    };
    const pos = action.r !== undefined ? `(${action.r + 1},${action.c + 1})` : '';
    return `${names[action.item] || '道具'}${pos}`;
  }
  const a = `(${action.a.r + 1},${action.a.c + 1})`;
  const b = `(${action.b.r + 1},${action.b.c + 1})`;
  const ga = action._ga, gb = action._gb;
  if (ga === SPECIAL.RAINBOW || gb === SPECIAL.RAINBOW) return `${a}⇄${b} 彩虹引爆`;
  if (ga && gb) return `${a}⇄${b} 特效组合`;
  return `${a}⇄${b}`;
}

export function attachGemInfo(engine, action) {
  if (action.kind === 'swap') {
    return {
      ...action,
      _ga: engine.cell(action.a.r, action.a.c).gem?.special || null,
      _gb: engine.cell(action.b.r, action.b.c).gem?.special || null,
    };
  }
  return action;
}

export function phaseStats(phases) {
  let maxCombo = 0;
  let spawns = 0;
  let fx = 0;
  let destroyed = 0;
  for (const p of phases) {
    if (p.type !== 'clear') continue;
    maxCombo = Math.max(maxCombo, p.combo || 0);
    spawns += (p.spawns || []).length;
    fx += (p.fx || []).length;
    destroyed += (p.damage || []).filter(d => d.destroyed).length;
  }
  return { maxCombo, spawns, fx, destroyed };
}

export function goalDeltas(root, sim) {
  return root.level.goals.filter(g => g.kind !== 'score').map(g => ({
    label: goalText(g),
    delta: Math.max(0, sim.goalProgress(g) - root.goalProgress(g)),
  })).filter(x => x.delta > 0);
}

// 按「开局路线」分配 Beam 配额，避免某一条略优分支垄断整层
export function selectDiverse(entries, beam, minRoots = 4) {
  entries.sort((a, b) => b.value - a.value);
  const quota = Math.max(2, Math.ceil(beam / minRoots));
  const perRoot = new Map();
  const picked = [];
  for (const e of entries) {
    const rootKey = e.path[0].label;
    const n = perRoot.get(rootKey) || 0;
    if (n >= quota) continue;
    perRoot.set(rootKey, n + 1);
    picked.push(e);
    if (picked.length >= beam) break;
  }
  if (picked.length < beam) {
    const ids = new Set(picked);
    for (const e of entries) {
      if (ids.has(e)) continue;
      picked.push(e);
      if (picked.length >= beam) break;
    }
  }
  return picked;
}

// 局面哈希（FNV-1a）：用于同一深度剪除等价局面，扩大有效搜索宽度
export function stateHash(engine) {
  let h = 2166136261;
  const mix = v => { h ^= v & 255; h = Math.imul(h, 16777619); };
  mix(engine.movesLeft);
  mix(engine.energy);
  mix(engine.score >> 4);
  mix(typeof engine.rng?.getState === 'function' ? engine.rng.getState() : 0);
  for (const g of engine.level.goals) mix(g.target & 255);
  for (let r = 0; r < engine.rows; r++) {
    for (let c = 0; c < engine.cols; c++) {
      const cell = engine.cell(r, c);
      const gem = cell.gem;
      mix(gem ? (gem.type + 1) * 7 + (gem.special ? 3 : 0) : 0);
      mix(cell.ice | (cell.snow << 2) | (cell.chain << 3) | (cell.stone << 4)
        | (cell.poison << 6) | (cell.bubble << 7) | (cell.gift << 8));
    }
  }
  for (const g of engine.level.goals) {
    if (g.kind === 'collect') mix(engine.goalProgress(g));
  }
  return h >>> 0;
}

// 生成第一层的全部候选（每个起手都做一次完整真实模拟）
export function buildRootCandidates(root, allowStorm = true, options = {}) {
  const rootValue = assess(root);
  const out = [];
  for (const rawAct of generateActions(root, allowStorm, options)) {
    const act = attachGemInfo(root, rawAct);
    const sim = cloneEngine(root);
    const res = applyAction(sim, act);
    if (!res.valid) continue;
    const value = assess(sim);
    out.push({
      action: act, sim, phases: res.phases, value,
      gain: value - rootValue,
      win: sim.status() === 'win',
      deltas: goalDeltas(root, sim),
      stats: phaseStats(res.phases),
      label: describeTuringAction(act),
    });
  }
  out.sort((a, b) => b.value - a.value);
  return out;
}

// 多层 Beam Search：完整复制引擎与 RNG、同层局面去重、胜路优先早停
export function beamSearch(root, {
  depth = 3,
  beam = 12,
  budgetMs = 900,
  allowStorm = true,
  minRoots = 4,
  maxNodes = 8000,
  extraActions = null,
  rootCandidates = null,
} = {}) {
  const t0 = now();
  const candidates = rootCandidates || buildRootCandidates(root, allowStorm, { extraActions });
  if (!candidates.length) {
    return { rootCandidates: [], layer: [], bestNode: null, winNode: null, nodes: 0, elapsedMs: 0 };
  }
  let layer = candidates.map(c => ({
    engine: c.sim, path: [c.action], value: c.value,
    label: c.label, rootRef: c, depth: 1, win: c.win,
  }));
  let terminal = layer.find(n => n.win) || null;
  let nodes = candidates.length;

  for (let d = 2; d <= depth && !terminal; d++) {
    const next = [];
    const seen = new Set([stateHash(root)]);
    for (const node of layer) {
      if (node.engine.status() !== 'playing') continue;
      if (nodes >= maxNodes) break;
      // 时间仅作异常慢机器上的兜底；搜索规模由 maxNodes 决定，保证确定性
      if (now() - t0 > budgetMs * 2.5 && next.length >= beam) break;
      for (const act of generateActions(node.engine, allowStorm, { extraActions })) {
        const sim = cloneEngine(node.engine);
        const res = applyAction(sim, act);
        if (!res.valid) continue;
        const key = stateHash(sim);
        if (seen.has(key)) continue;
        seen.add(key);
        nodes++;
        const value = assess(sim);
        const win = sim.status() === 'win';
        const entry = {
          engine: sim, path: [...node.path, act], value,
          label: describeTuringAction(attachGemInfo(node.engine, act)),
          rootRef: node.rootRef, depth: d, win,
        };
        next.push(entry);
        if (win && (!terminal || value > terminal.value)) terminal = entry;
        if (nodes >= maxNodes) break;
      }
      if (nodes >= maxNodes) break;
    }
    if (!next.length) break;
    layer = selectDiverse(next, beam, Math.min(minRoots, candidates.length));
    if (terminal) break;
  }
  return {
    rootCandidates: candidates,
    layer,
    bestNode: terminal || layer[0],
    winNode: terminal,
    nodes,
    elapsedMs: Math.round(now() - t0),
  };
}

// 终局胜路验证：从某局面出发滚动前瞻直到通关或步数耗尽，
// 回答「这条分支到底能不能真正走到终点」，避免被高分死路欺骗。
export function verifyWinPath(startEngine, {
  depth = 3,
  beam = 16,
  budgetMs = 900,
  maxNodes = 4000,
  allowStorm = true,
  extraActions = null,
} = {}) {
  const t0 = now();
  let sim = cloneEngine(startEngine);
  const actions = [];
  let guard = sim.movesLeft + 2;
  while (sim.status() === 'playing' && guard-- > 0) {
    if (now() - t0 > budgetMs * 2.5 && actions.length) break;
    const search = beamSearch(sim, {
      depth: Math.min(depth, Math.max(1, sim.movesLeft)),
      beam,
      budgetMs: Math.max(400, budgetMs),
      maxNodes,
      allowStorm,
      minRoots: 3,
      extraActions,
    });
    if (!search.bestNode?.rootRef) break;
    const chosen = search.bestNode.rootRef;
    actions.push(chosen.action);
    sim = chosen.sim;
    if (search.bestNode.win || sim.status() === 'win') {
      return { win: true, actions, score: sim.score, engine: sim, nodes: search.nodes };
    }
    if (sim.status() !== 'playing') break;
  }
  return { win: sim.status() === 'win', actions, score: sim.score, engine: sim };
}

// 反事实全起手检验：按估值顺序逐一验证哪些起手真正通向通关
export function findWinningRoots(root, candidates, {
  limit = 14,
  depth = 3,
  beam = 14,
  totalBudgetMs = 1800,
  stopAfter = 3,
  allowStorm = true,
  extraActions = null,
} = {}) {
  const t0 = now();
  const winners = [];
  let checked = 0;
  let nodes = 0;
  for (const cand of candidates) {
    if (checked >= limit) break;
    if (checked >= 2 && now() - t0 > totalBudgetMs * 2.5) break;
    checked++;
    if (cand.win) {
      winners.push({ label: cand.label, action: cand.action, sim: cand.sim, path: [cand.action] });
      if (winners.length >= stopAfter) break;
      continue;
    }
    const v = verifyWinPath(cand.sim, {
      depth, beam,
      budgetMs: Math.max(500, totalBudgetMs),
      maxNodes: 2200,
      allowStorm, extraActions,
    });
    nodes += v.nodes || 0;
    if (v.win) {
      winners.push({ label: cand.label, action: cand.action, sim: cand.sim, path: v.actions });
      if (winners.length >= stopAfter) break;
    }
  }
  return { winners, checked, nodes };
}

// 深潜求解：迭代加深 + 胜路锁定 + 终局验证纠错 + 反事实日志
export function deepSolve(root, {
  minDepth = 2,
  maxDepth = 5,
  rounds = 3,
  beam = 10,
  budgetMs = 2600,
  allowStorm = true,
  extraActions = null,
  verifyFallback = true,
  probe = false,
} = {}) {
  const t0 = now();
  if (!root || root.status() !== 'playing') return null;
  const pressure = goalPressure(root);
  const candidates = buildRootCandidates(root, allowStorm, { extraActions });
  if (!candidates.length) return null;

  const depths = [];
  for (let i = 0; i < rounds; i++) {
    const d = Math.min(maxDepth, minDepth + i);
    if (!depths.includes(d)) depths.push(d);
  }
  if (!depths.length) depths.push(maxDepth);

  const computationLog = [];
  let lastSearch = null;
  let prevBestLabel = null;
  let lockedWin = null; // { rootRef, path, depth }
  let winRound = -1;
  let rollbacks = 0;
  let totalNodes = candidates.length;

  for (let i = 0; i < depths.length; i++) {
    const depth = depths[i];
    const width = Math.min(28, Math.round(beam * (1 + i * 0.55)));
    // 节点预算确定：同一棋盘与参数必得同一搜索树，不受 CPU 负载影响
    const search = beamSearch(root, {
      depth, beam: width,
      budgetMs: Math.max(1500, budgetMs),
      allowStorm,
      maxNodes: Math.max(1200, Math.round(width * depth * 26)),
      extraActions,
      rootCandidates: candidates,
    });
    if (!search.bestNode) continue;
    totalNodes += search.nodes;
    lastSearch = search;
    const chosenRoot = lockedWin ? lockedWin.rootRef : search.bestNode.rootRef;
    const changed = !!prevBestLabel && prevBestLabel !== chosenRoot.label;
    if (changed) rollbacks++;
    if (search.winNode && !lockedWin) {
      lockedWin = { rootRef: search.winNode.rootRef, path: search.winNode.path, depth };
      winRound = i;
    }
    const survivors = [...new Set(search.layer.map(n => n.rootRef.label))];
    const rejected = candidates.length - survivors.length;
    computationLog.push({
      round: i + 1,
      depth,
      beam: width,
      nodes: search.nodes,
      survivors: survivors.length,
      rejected,
      bestLabel: chosenRoot.label,
      value: Math.round(chosenRoot.value),
      win: chosenRoot.win || !!lockedWin,
      rollback: changed,
      path: (lockedWin?.path || search.bestNode.path).map(a => describeTuringAction(a)).slice(0, 4),
      headline: changed
        ? `第 ${i + 1} 轮 · 深度 ${depth} / 束宽 ${width}：推翻上一轮首选「${prevBestLabel}」，重算后锁定「${chosenRoot.label}」`
        : i === 0
          ? `第 ${i + 1} 轮 · 深度 ${depth} / 束宽 ${width}：展开 ${search.nodes} 个分支，暂定「${chosenRoot.label}」`
          : `第 ${i + 1} 轮 · 深度 ${depth} / 束宽 ${width}：加深验证，「${chosenRoot.label}」仍然成立，淘汰 ${rejected} 条支线`,
      detail: `保留 ${survivors.length} 条存活路线，剪枝 ${rejected} 个起手；前瞻路线：${(lockedWin?.path || search.bestNode.path).map(a => describeTuringAction(a)).slice(0, 3).join(' → ')}`,
    });
    prevBestLabel = chosenRoot.label;
    if (lockedWin && i > winRound) break; // 锁定真解后至多再做一轮复核，避免浪费预算
  }
  if (!lastSearch) return null;

  let chosen = lockedWin?.rootRef || lastSearch.bestNode.rootRef;
  let winningRoots = [];
  let verification = lockedWin ? { win: true, actions: lockedWin.path } : null;

  // 没有在束搜索内直接找到终局胜路时，对高估值起手逐一做滚动终局验证
  if (!lockedWin && verifyFallback) {
    const v = findWinningRoots(root, candidates, {
      limit: Math.min(18, candidates.length),
      depth: Math.min(4, maxDepth),
      beam: Math.max(16, beam + 6),
      totalBudgetMs: Math.max(600, budgetMs * 0.8),
      stopAfter: 1,
      allowStorm,
      extraActions,
    });
    totalNodes += v.nodes;
    winningRoots = v.winners.map(w => w.label);
    if (v.winners.length) {
      const best = v.winners[0];
      if (best.label !== chosen.label) { rollbacks++; }
      chosen = candidates.find(c => c.label === best.label) || chosen;
      verification = { win: true, actions: best.path };
    }
  }

  let probeNodes = 0;
  if (probe) {
    const v = findWinningRoots(root, candidates, {
      limit: Math.min(20, candidates.length),
      depth: Math.min(3, maxDepth),
      beam: Math.max(12, beam + 2),
      totalBudgetMs: Math.max(500, budgetMs * 0.8),
      stopAfter: 3,
      allowStorm,
      extraActions,
    });
    probeNodes = v.nodes;
    totalNodes += probeNodes;
    winningRoots = v.winners.map(w => w.label);
    computationLog.push({
      round: computationLog.length + 1,
      depth: maxDepth,
      beam: 0,
      nodes: probeNodes,
      survivors: winningRoots.length,
      rejected: candidates.length - winningRoots.length,
      bestLabel: chosen.label,
      value: Math.round(chosen.value),
      win: chosen.win || winningRoots.includes(chosen.label),
      rollback: false,
      probe: true,
      path: (verification?.actions || lastSearch.bestNode.path).map(a => describeTuringAction(a)).slice(0, 4),
      headline: `反事实检验 · 逐个回放 ${candidates.length} 个起手：${winningRoots.length ? `共 ${winningRoots.length} 条可行路线` : '未发现可行路线'}`,
      detail: `可行起手：${winningRoots.join('、') || '暂无'}；累计推演 ${totalNodes.toLocaleString()} 个分支。`,
    });
  }

  return {
    action: chosen.action,
    chosenLabel: chosen.label,
    value: Math.round(chosen.value),
    win: chosen.win || !!lockedWin || !!verification?.win,
    verifiedWin: !!verification?.win,
    depth: lockedWin?.depth || lastSearch.bestNode.depth,
    nodes: totalNodes,
    elapsedMs: Math.round(now() - t0),
    candidates,
    computationLog,
    iterations: computationLog.length,
    rollbacks,
    totalNodes,
    winningRoots,
    uniqueBreakthrough: probe && winningRoots.length === 1,
    pressure,
    plan: (verification?.actions || lockedWin?.path || lastSearch.bestNode.path).map(a => describeTuringAction(a)).slice(0, 5),
    planActions: (verification?.actions || lockedWin?.path || lastSearch.bestNode.path).slice(0, 5),
  };
}
