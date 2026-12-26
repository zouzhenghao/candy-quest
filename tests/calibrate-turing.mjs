// 图灵试炼难度标定脚本：对比「随机 / 提示 / 单步贪心 / 多步前瞻」四组策略
// 用法：node tests/calibrate-turing.mjs [stage=0|1|2|all] [attempts=3] [depth=3] [beam=7]
import { TURING, makeTuringLevel } from '../js/config.js';
import { BoardEngine } from '../js/board.js';
import { AutoPlayer, makeRng, cloneEngine } from '../js/autoplay.js';
import { TuringSolver, generateActions } from '../js/turing-ai.js';

const stageArg = process.argv[2] ?? 'all';
const attempts = Number(process.argv[3] ?? 3);
const depth = Number(process.argv[4] ?? 3);
const beam = Number(process.argv[5] ?? 7);

function listValidSwaps(e) {
  const out = [];
  for (let r = 0; r < e.rows; r++) for (let c = 0; c < e.cols; c++) {
    const a = { r, c };
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const b = { r: r + dr, c: c + dc };
      if (!e.canSwap(a, b)) continue;
      const s = cloneEngine(e);
      const res = s.resolveSwap(a, b);
      if (res.valid) out.push({ a, b });
    }
  }
  return out;
}

function runStrategy(level, strategy) {
  const e = new BoardEngine(level, makeRng(level.turingSeed));
  const greedy = strategy === 'greedy' ? new AutoPlayer(e, { useItems: false }) : null;
  const solver = strategy === 'turing' ? new TuringSolver(e, { depth, beam, budgetMs: 2500 }) : null;
  let steps = 0;
  let analyzeMs = 0;
  while (e.status() === 'playing' && steps < level.moves + 3) {
    let act = null;
    if (strategy === 'random') {
      const list = listValidSwaps(e);
      if (!list.length) break;
      act = list[Math.floor(e.rng() * list.length)];
    } else if (strategy === 'hint') {
      act = e.findHint();
    } else if (strategy === 'greedy') {
      act = greedy.chooseAction();
    } else {
      const t0 = performance.now();
      const analysis = solver.analyze();
      analyzeMs += performance.now() - t0;
      act = analysis?.action;
    }
    if (!act) break;
    if (act.kind === 'storm') e.useStorm();
    else e.resolveSwap(act.a, act.b);
    steps++;
  }
  return {
    win: e.allGoalsMet(),
    score: e.score,
    movesLeft: e.movesLeft,
    steps,
    analyzeMs: Math.round(analyzeMs),
    goals: level.goals.map(g => `${g.kind}:${e.goalProgress(g)}/${g.target}`).join(' '),
  };
}

const stages = stageArg === 'all' ? TURING.stages.map((_, i) => i) : [Number(stageArg)];
const strategies = (process.env.TURING_STRATS || 'random,hint,greedy,turing').split(',');
const moveOverride = process.env.TURING_MOVES ? Number(process.env.TURING_MOVES) : null;
const goalOverride = process.env.TURING_GOALS ? JSON.parse(process.env.TURING_GOALS) : null;
const salt = process.env.TURING_SALT !== undefined ? Number(process.env.TURING_SALT) : null;

for (const stage of stages) {
  const base = makeTuringLevel(stage, 0);
  if (moveOverride !== null) base.moves = moveOverride;
  if (goalOverride) base.goals = goalOverride;
  console.log(`\n=== 试炼 ${stage + 1} · ${TURING.stages[stage].name} (moves=${base.moves}, goals=${base.goals.map(g => g.kind + ':' + g.target).join(',')}) ===`);
  for (const strat of strategies) {
    let wins = 0, score = 0, maxMs = 0, left = 0;
    const lines = [];
    for (let a = 0; a < attempts; a++) {
      const level = makeTuringLevel(stage, a, salt);
      if (moveOverride !== null) level.moves = moveOverride;
      if (goalOverride) level.goals = goalOverride.map(g => ({ ...g }));
      const r = runStrategy(level, strat);
      if (r.win) wins++;
      score += r.score;
      left += r.movesLeft;
      maxMs = Math.max(maxMs, r.analyzeMs);
      lines.push(`#${a} ${r.win ? 'WIN' : 'LOSE'} ${r.score} 余${r.movesLeft}步 [${r.goals}]`);
    }
    console.log(`  ${strat.padEnd(7)} ${wins}/${attempts} 胜  均分 ${Math.round(score / attempts)}  均余 ${(left / attempts).toFixed(1)} 步  最大推演 ${maxMs}ms`);
    for (const l of lines) console.log('     ', l);
  }
}
