// 离线搜索 AI 极限关卡参数：浅前瞻必败、深度迭代求解必胜
import { makeLimitLevel } from '../js/config.js';
import { BoardEngine } from '../js/board.js';
import { AutoPlayer, makeRng } from '../js/autoplay.js';
import { TuringSolver, ExtremeSolver } from '../js/turing-ai.js';

function simulate(level, strategy, budget = 1200) {
  const e = new BoardEngine(level, makeRng(level.limitSeed));
  let guard = level.moves + 2, unique = 0, rollbacks = 0, iters = 0;
  while (e.status() === 'playing' && guard-- > 0) {
    let a;
    if (strategy === 'greedy') a = new AutoPlayer(e, { useItems: false }).chooseAction();
    else if (strategy === 'shallow') a = new TuringSolver(e, { depth: 3, beam: 10, budgetMs: 600 }).analyze()?.action;
    else {
      const r = new ExtremeSolver(e, { depth: 4, rounds: 3, beam: 8, budgetMs: budget }).analyze();
      a = r?.action;
      if (r) { unique += r.uniqueBreakthrough ? 1 : 0; rollbacks += r.rollbacks; iters += r.iterations; }
    }
    if (!a) break;
    if (a.kind === 'storm') e.useStorm(); else e.resolveSwap(a.a, a.b);
  }
  return { win: e.allGoalsMet(), score: e.score, unique, rollbacks, iters };
}

const stage = Number(process.argv[2] ?? 0);
const scales = (process.env.SCALES || '1,1.04,1.08,1.12,1.16').split(',').map(Number);
const movesList = (process.env.MOVES || '5,6,7').split(',').map(Number);
const saltMax = Number(process.env.SALT_MAX || 8);

for (const moves of movesList) {
  for (const sc of scales) {
    for (let salt = 0; salt < saltMax; salt++) {
      const lv = makeLimitLevel(stage, 0, { salt, moves, goalScale: sc });
      const g = simulate(lv, 'greedy');
      const s = simulate(lv, 'shallow');
      if (g.win || s.win) continue;
      const x = simulate(lv, 'extreme', 1400);
      if (x.win) {
        console.log(`FOUND stage=${stage} moves=${moves} scale=${sc} salt=${salt} extremeScore=${x.score} unique=${x.unique} rollbacks=${x.rollbacks} iters=${x.iters}`);
        process.exit(0);
      }
    }
  }
}
console.log('NOT_FOUND');
