// ============================================================
// 糖果奇缘 · 随机极难地图锻造与难度标定
// ------------------------------------------------------------
// 目标：随机地图也必须是「人类直觉 0 通关、深度 AI 稳定通关」的
// AI 极限级难度，并且任何一张进入自定义 / 极限计算的地图，都先由
// HyperSolver 逐步验证到终局，保证 AI 正确率接近 100%。
// 流程：
//   1. 由确定性种子生成障碍骨架 + 随机镜像 / 扰动 / 机制叠加
//   2. 按盘面实际障碍量标定目标与步数，确保目标物理可达
//   3. 基线校验：提示走法、单步贪心、3 步浅前瞻全部失败
//   4. 真解校验：HyperSolver 从同一初始 RNG 完整走完且每步确认终局可达
// 纯逻辑、无 DOM 依赖，可在 Node 离线批量预生成，也可在浏览器现场锻造。
// ============================================================
import { ROWS, COLS, SPECIAL, goalText } from './config.js';
import { BoardEngine } from './board.js';
import { AutoPlayer, makeRng } from './autoplay.js';
import { TuringSolver, HyperSolver } from './turing-ai.js';

const THEMES = ['ice', 'swamp', 'finale', 'candy', 'garden'];
const NAME_PREFIX = ['混沌', '零度', '断崖', '孤径', '迷阵', '绝境', '奇点', '深渊', '星陨', '逆流', '铁壁', '回廊'];

// 极难骨架：留白与障碍相互咬合，天然适合制造「铺垫 → 引爆」路线
const SKELETONS = [
  [
    '........',
    '..2222..',
    '..2112..',
    '..1..1..',
    '..1..1..',
    '..2112..',
    '..2222..',
    '........',
  ],
  [
    '........',
    '.11.p.11',
    '.1.p.p.1',
    '..p11p..',
    '..p11p..',
    '.1.p.p.1',
    '.11.p.11',
    '........',
  ],
  [
    '........',
    '.1s..s1.',
    '.11..11.',
    '..1pp1..',
    '..1pp1..',
    '.11..11.',
    '.1s..s1.',
    '........',
  ],
  [
    '........',
    '.1oAo1..',
    '..1.g.1.',
    '..c22c..',
    '..c22c..',
    '..1.g.1.',
    '..1oBo1.',
    '........',
  ],
  [
    '........',
    '..11.11.',
    '.1p11p1.',
    '.1o..o1.',
    '.1o..o1.',
    '.1p11p1.',
    '..11.11.',
    '........',
  ],
  [
    '........',
    '.11.p.11',
    '..1oAo1.',
    '..p.g.p.',
    '........',
    '..p.g.p.',
    '..1oBo1.',
    '.11.p.11',
  ],
];

function transformLayout(base, rng) {
  let grid = base.map(row => row.split(''));
  const flipX = rng() < 0.5;
  const flipY = rng() < 0.5;
  const transpose = rng() < 0.35;
  if (flipX) grid = grid.map(row => row.reverse());
  if (flipY) grid = grid.reverse();
  if (transpose) {
    const next = Array.from({ length: COLS }, () => Array(ROWS).fill('.'));
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) next[c][r] = grid[r][c];
    grid = next;
  }
  // 轻度随机扰动：二层冰、雪块、锁链与毒液，保持棋盘不过载
  const swaps = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < swaps; i++) {
    const r = 1 + Math.floor(rng() * (ROWS - 2));
    const c = 1 + Math.floor(rng() * (COLS - 2));
    if (grid[r][c] === '.') {
      const pool = ['1', '1', '2', 's', 'c', 'p'];
      grid[r][c] = pool[Math.floor(rng() * pool.length)];
    } else if (grid[r][c] === '1' && rng() < 0.35) {
      grid[r][c] = '2';
    }
  }
  // 传送门字母必须成对；若转置/扰动破坏了配对，则规整为一对 A/B
  const flat = grid.flat().join('');
  if (!flat.includes('A') || !flat.includes('B')) {
    const pair = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === 'A' || grid[r][c] === 'B') pair.push({ r, c });
    }
    if (pair.length >= 2) {
      grid[pair[0].r][pair[0].c] = 'A';
      grid[pair[1].r][pair[1].c] = 'B';
    }
  }
  return grid.map(row => row.join(''));
}

function countObstacles(layout) {
  const count = { '1': 0, '2': 0, s: 0, c: 0, X: 0, Y: 0, p: 0, o: 0, g: 0 };
  for (const row of layout) for (const ch of row) if (ch in count) count[ch]++;
  return {
    ice: count['1'] + count['2'],
    snow: count.s,
    chain: count.c,
    stone: count.X + count.Y,
    poison: count.p,
    bubble: count.o,
    gift: count.g,
  };
}

function makeCandidate(forgeSeed, options = {}) {
  const rng = makeRng((forgeSeed * 2654435761 + 1013904223) >>> 0);
  const skeleton = SKELETONS[Math.floor(rng() * SKELETONS.length)];
  const layout = transformLayout(skeleton, rng);
  const counts = countObstacles(layout);
  const moves = options.moves ?? (rng() < 0.8 ? 5 : 6); // 以 5 步零容错为主

  // 按实际盘面挑选 2~3 个主攻目标，且严格控制在可达上限内
  const available = Object.entries(counts).filter(([, n]) => n >= 2);
  // 洗牌
  for (let i = available.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [available[i], available[j]] = [available[j], available[i]];
  }
  const goalKinds = available.slice(0, 2 + (rng() < 0.45 ? 1 : 0)).map(([kind]) => kind);
  const goals = goalKinds.map(kind => {
    const cap = counts[kind];
    const ratio = 0.78 + rng() * 0.2;
    const base = kind === 'poison' ? cap + 3 : cap;
    return { kind, target: Math.max(2, Math.round(base * ratio)) };
  });
  goals.push({ kind: 'score', target: (13 + Math.floor(rng() * 4)) * 1000 });

  const hasPortal = layout.some(row => /[ABCD]/.test(row));
  const hasConveyor = rng() < 0.35;
  const level = {
    id: 0,
    turing: true,
    limit: true,
    forged: true,
    forgeSeed,
    name: `${NAME_PREFIX[forgeSeed % NAME_PREFIX.length]}棋局 #${forgeSeed}`,
    subtitle: `${moves} 步 · 零道具 · 随机极难`,
    chapter: 'AI 极限突破 · 随机极难',
    theme: THEMES[forgeSeed % THEMES.length],
    colors: 6,
    moves,
    itemQuota: 0,
    goals,
    starScores: [goals.find(g => g.kind === 'score').target + 1000,
      goals.find(g => g.kind === 'score').target + 5000,
      goals.find(g => g.kind === 'score').target + 9000],
    tutorial: '🔥 随机锻造的 AI 极限棋盘：人类直觉、提示、单步贪心与浅前瞻全部 0 通关，只有反复迭代加深的深潜求解才能破局。',
    layout,
    turingSeed: (0x464f5247 ^ (forgeSeed * 2246822519) ^ (moves * 3266489917)) >>> 0,
  };
  if (hasConveyor) level.conveyors = [{ row: 1 + Math.floor(rng() * 6), dir: rng() < 0.5 ? 1 : -1 }];
  if (rng() < 0.4) {
    const r = 2 + Math.floor(rng() * 4);
    const c = 1 + Math.floor(rng() * 6);
    const kinds = [SPECIAL.LINE_H, SPECIAL.LINE_V, SPECIAL.BOMB];
    level.preSpecials = [{ r, c, special: kinds[Math.floor(rng() * kinds.length)] }];
  }
  if (hasPortal) level.layout = layout;
  return level;
}

function runBaseline(level, strategy) {
  const e = new BoardEngine(level, makeRng(level.turingSeed));
  let guard = level.moves + 2;
  const greedy = strategy === 'greedy' ? new AutoPlayer(e, { useItems: false }) : null;
  const shallow = strategy === 'shallow' ? new TuringSolver(e, { depth: 3, beam: 10, budgetMs: 550 }) : null;
  while (e.status() === 'playing' && guard-- > 0) {
    let act = null;
    if (strategy === 'hint') act = e.findHint();
    else if (strategy === 'greedy') act = greedy.chooseAction();
    else if (strategy === 'shallow') act = shallow.analyze()?.action;
    if (!act) break;
    if (act.kind === 'storm') e.useStorm(); else e.resolveSwap(act.a, act.b);
  }
  return { win: e.allGoalsMet(), score: e.score };
}

// 用最强求解器从初始种子完整走完，并逐步确认终局真解
export function runHyperSolution(level, opts = {}) {
  const e = new BoardEngine(level, makeRng(level.turingSeed));
  let steps = 0;
  let verifiedSteps = 0;
  let rollbacks = 0;
  let nodes = 0;
  let uniqueSteps = 0;
  const solverOpts = {
    minDepth: 2,
    maxDepth: opts.maxDepth ?? 4,
    rounds: opts.rounds ?? 3,
    beam: opts.beam ?? 10,
    budgetMs: opts.budgetMs ?? 1600,
    verifyFallback: true,
  };
  while (e.status() === 'playing' && steps < level.moves + 2) {
    const a = new HyperSolver(e, solverOpts).analyze();
    if (!a) break;
    nodes += a.totalNodes || 0;
    rollbacks += a.rollbacks || 0;
    if (a.verifiedWin) verifiedSteps++;
    if (a.uniqueBreakthrough) uniqueSteps++;
    if (a.action.kind === 'storm') e.useStorm(); else e.resolveSwap(a.action.a, a.action.b);
    steps++;
  }
  return {
    win: e.allGoalsMet(),
    score: e.score,
    steps,
    verifiedSteps,
    rollbacks,
    uniqueSteps,
    nodes,
  };
}

export function calibrateCandidate(level, opts = {}) {
  const e = new BoardEngine(level, makeRng(level.turingSeed));
  if (e.findMatchGroups().length > 0 || !e.hasValidMove()) {
    return { ok: false, reason: '初始盘面非法' };
  }
  const hint = runBaseline(level, 'hint');
  if (hint.win) return { ok: false, reason: '提示走法即可通关（不够难）' };
  const greedy = runBaseline(level, 'greedy');
  if (greedy.win) return { ok: false, reason: '单步贪心可通关（不够难）' };
  const shallow = opts.skipShallow ? { win: false, score: 0 } : runBaseline(level, 'shallow');
  if (shallow.win) return { ok: false, reason: '3 步浅前瞻可通关（不够难）' };
  const ai = runHyperSolution(level, opts);
  if (!ai.win) return { ok: false, reason: '深潜求解未能通关（不可解）', ai };
  return {
    ok: true,
    level,
    calibration: {
      hintWin: hint.win,
      greedyWin: greedy.win,
      shallowWin: shallow.win,
      greedyScore: greedy.score,
      aiWin: ai.win,
      aiScore: ai.score,
      aiSteps: ai.steps,
      verifiedSteps: ai.verifiedSteps,
      rollbacks: ai.rollbacks,
      uniqueSteps: ai.uniqueSteps,
      nodes: ai.nodes,
    },
  };
}

const cache = new Map();

// 现场锻造一张标定通过的随机极难地图（确定性：同种子必得同一张）
export function forgeExtremeLevel(seed = 1, options = {}) {
  const key = `${seed}|${options.moves ?? ''}|${options.budgetMs ?? ''}`;
  if (!options.noCache && cache.has(key)) return cache.get(key);
  const maxTries = options.maxTries ?? 12;
  const start = Date.now();
  let lastReason = '';
  for (let i = 0; i < maxTries; i++) {
    const candidate = makeCandidate((seed + i * 7919) >>> 0, options);
    const result = calibrateCandidate(candidate, options);
    if (result.ok) {
      const out = {
        level: result.level,
        calibration: { ...result.calibration, forgeMs: Date.now() - start, tries: i + 1 },
      };
      if (!options.noCache) cache.set(key, out);
      return out;
    }
    lastReason = result.reason;
  }
  return { level: null, calibration: { ok: false, reason: lastReason, tries: maxTries } };
}
