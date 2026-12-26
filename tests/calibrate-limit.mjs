// AI 极限突破难度标定：随机 / 提示 / 单步贪心 / 3 步浅前瞻 / 4 步迭代极限
// 用法：node tests/calibrate-limit.mjs [stage|all] [attempts] [salt]
import { LIMIT, makeLimitLevel } from '../js/config.js';
import { BoardEngine } from '../js/board.js';
import { AutoPlayer, makeRng } from '../js/autoplay.js';
import { TuringSolver, ExtremeSolver, generateActions } from '../js/turing-ai.js';

const stageArg = process.argv[2] ?? 'all';
const attempts = Number(process.argv[3] ?? 3);
const saltArg = process.argv[4] !== undefined ? Number(process.argv[4]) : null;
const movesOverride = process.env.LIMIT_MOVES ? Number(process.env.LIMIT_MOVES) : null;
const stageList = stageArg === 'all' ? LIMIT.stages.map((_, i) => i) : [Number(stageArg)];

function run(level, strategy, opts = {}) {
  const e = new BoardEngine(level, makeRng(level.limitSeed));
  let guard = level.moves + 2;
  let iterations = 0, rollbacks = 0, unique = 0, nodes = 0;
  while (e.status() === 'playing' && guard-- > 0) {
    let act = null;
    if (strategy === 'random') {
      const acts = generateActions(e, true);
      act = acts.length ? acts[Math.floor(e.rng() * acts.length)] : null;
    } else if (strategy === 'hint') {
      act = e.findHint();
    } else if (strategy === 'greedy') {
      act = new AutoPlayer(e, { useItems: false }).chooseAction();
    } else if (strategy === 'shallow') {
      act = new TuringSolver(e, { depth: opts.shallowDepth ?? 3, beam: 10, budgetMs: 900 }).analyze()?.action;
    } else if (strategy === 'extreme') {
      const a = new ExtremeSolver(e, {
        depth: opts.depth ?? 4, rounds: opts.rounds ?? 3,
        beam: opts.beam ?? 8, budgetMs: opts.budgetMs ?? 2200,
      }).analyze();
      act = a?.action;
      if (a) {
        iterations += a.iterations || 0;
        rollbacks += a.rollbacks || 0;
        unique += a.uniqueBreakthrough ? 1 : 0;
        nodes += a.nodes || 0;
      }
    }
    if (!act) break;
    if (act.kind === 'storm') e.useStorm();
    else e.resolveSwap(act.a, act.b);
  }
  return { win: e.allGoalsMet(), score: e.score, iterations, rollbacks, unique, nodes };
}

const strategies = (process.env.LIMIT_STRATS || 'random,hint,greedy,shallow,extreme').split(',');
for (const stage of stageList) {
  const sample = makeLimitLevel(stage, 0, saltArg !== null ? { salt: saltArg } : {});
  console.log(`\n=== 极限 ${stage + 1} · ${sample.name} (moves=${movesOverride ?? sample.moves}, salt=${saltArg ?? sample.limitSeed}) ===`);
  for (const s of strategies) {
    const results = [];
    for (let a = 0; a < attempts; a++) {
      const lv = makeLimitLevel(stage, a, {
        ...(saltArg !== null ? { salt: saltArg } : {}),
        ...(movesOverride !== null ? { moves: movesOverride } : {}),
      });
      results.push(run(lv, s));
    }
    const wins = results.filter(r => r.win).length;
    const score = Math.round(results.reduce((t, r) => t + r.score, 0) / results.length);
    const extra = s === 'extreme'
      ? ` · 迭代 ${Math.round(results.reduce((t, r) => t + r.iterations, 0) / results.length)} 轮 · 回退 ${Math.round(results.reduce((t, r) => t + r.rollbacks, 0) / results.length)} 次 · 唯一突破口 ${results.filter(r => r.unique > 0).length}/${results.length} 局`
      : '';
    console.log(`  ${s.padEnd(8)} 通关 ${wins}/${attempts} · 均分 ${score}${extra}`);
  }
}
