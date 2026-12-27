import assert from 'node:assert/strict';
import { LEVELS, ROWS, COLS, SPECIAL, TIMED, TURING, LIMIT, FORGED_LEVELS, makeDailyLevel, makeTimedLevel, makeTuringLevel, makeLimitLevel, makeForgedLevel } from '../js/config.js';
import { BoardEngine } from '../js/board.js';
import { AutoPlayer, cloneEngine, describeAction, makeRng } from '../js/autoplay.js';
import { TuringSolver, ExtremeSolver, HyperSolver, assess, summarizeTuringRun, summarizeExtremeRun } from '../js/turing-ai.js';
import { runHyperSolution } from '../js/level-forge.js';
import { BoardRenderer, buildFallPlan, easeFall, fallProgress } from '../js/renderer.js';

function checkInvariants(engine, where) {
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = engine.cell(r, c);
      assert.ok(cell, `${where}: cell missing ${r},${c}`);
      if (cell.stone > 0) assert.equal(cell.gem, null, `${where}: stone has gem ${r},${c}`);
      else assert.ok(cell.gem, `${where}: empty non-stone cell ${r},${c}`);
    }
  }
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ✓', name);
}

console.log('糖果奇缘 · 核心引擎测试');

test('关卡配置完整且布局尺寸正确', () => {
  assert.equal(LEVELS.length, 21);
  for (const lv of LEVELS) {
    assert.equal(lv.layout.length, ROWS, `关卡 ${lv.id} 行数`);
    for (const row of lv.layout) {
      assert.equal(row.length, COLS, `关卡 ${lv.id} 列数`);
      assert.ok(/^[.12scXYpogABCD]+$/.test(row), `关卡 ${lv.id} 字符合法`);
    }
    assert.ok(lv.moves > 0 && lv.goals.length > 0 && lv.starScores.length === 3);
  }
});

test('全部关卡初始棋盘无预匹配、有可走步且满足不变量', () => {
  for (const lv of LEVELS) {
    for (let seed = 1; seed <= 5; seed++) {
      const e = new BoardEngine(lv, makeRng(lv.id * 1000 + seed));
      assert.equal(e.findMatchGroups().length, 0, `关卡 ${lv.id} seed ${seed} 初始无匹配`);
      assert.ok(e.hasValidMove(), `关卡 ${lv.id} seed ${seed} 有可走步`);
      checkInvariants(e, `init L${lv.id}`);
    }
  }
});

test('随机游玩全部关卡无异常、无死局、无网格破损', () => {
  for (const lv of LEVELS) {
    const rng = makeRng(lv.id * 7919 + 42);
    const e = new BoardEngine(lv, rng);
    let turns = 0;
    while (e.status() === 'playing' && turns < lv.moves) {
      const hint = e.findHint();
      assert.ok(hint, `关卡 ${lv.id} 第 ${turns} 步存在可走步`);
      const res = e.resolveSwap(hint.a, hint.b);
      assert.equal(res.valid, true, `关卡 ${lv.id} 提示步有效`);
      checkInvariants(e, `L${lv.id} turn${turns}`);
      assert.ok(e.hasValidMove(), `关卡 ${lv.id} turn${turns} 结算后无死局`);
      turns++;
    }
    assert.ok(e.score > 0);
    assert.ok(e.movesLeft === 0 || e.allGoalsMet());
  }
});

test('策略性游玩能通关每一关（目标数值可达）', () => {
  const cleared = [];
  for (const lv of LEVELS) {
    let best = 0;
    for (let attempt = 0; attempt < 4; attempt++) {
      const e = new BoardEngine(lv, makeRng(lv.id * 31337 + attempt * 97 + 3));
      const ai = new AutoPlayer(e, { useItems: false });
      while (e.status() === 'playing') {
        const act = ai.chooseAction();
        if (!act) break;
        if (act.kind === 'storm') { e.useStorm(); continue; }
        if (act.kind !== 'swap') break;
        e.resolveSwap(act.a, act.b);
      }
      if (e.allGoalsMet()) { e.finalizeWin(); best = Math.max(best, e.stars()); break; }
    }
    cleared.push({ id: lv.id, stars: best });
  }
  console.log('    通关星级:', cleared.map(x => `${x.id}:${x.stars}★`).join(' '));
  assert.ok(cleared.every(x => x.stars > 0), '所有关卡均可在合理步数内通关');
});

test('自动游玩策略引擎：克隆隔离、决策有效、道具可用', () => {
  const lv = LEVELS[7];
  const e = new BoardEngine(lv, makeRng(2026));
  const before = JSON.stringify(e.snapshot());
  const cl = cloneEngine(e);
  assert.equal(JSON.stringify(cl.snapshot()), before, '克隆棋盘与源一致');
  cl.resolveSwap(cl.findHint().a, cl.findHint().b);
  assert.equal(JSON.stringify(e.snapshot()), before, '模拟不影响主棋盘');

  const ai = new AutoPlayer(e, { useItems: true });
  const profile = { items: { hammer: 3, shuffle: 3, moves: 3, wand: 3 } };
  const act = ai.chooseAction(profile);
  assert.ok(act, '应产出有效决策');
  assert.ok(['swap', 'item'].includes(act.kind));
  assert.ok(describeAction(act).length > 0, '决策有可读描述');
  if (act.kind === 'swap') {
    assert.equal(e.canSwap(act.a, act.b), true, '交换决策合法');
    const res = e.resolveSwap(act.a, act.b);
    assert.equal(res.valid, true, '交换决策能产生消除');
  }
  // 步数告急且仅有沙漏时，策略应主动续命
  const low = cloneEngine(e);
  low.movesLeft = 1;
  const urgent = new AutoPlayer(low, { useItems: true }).chooseAction({ items: { moves: 2 } });
  assert.equal(urgent?.item, 'moves', '步数告急时优先使用时间沙漏');
});

function listGoodMoves(e) {
  const out = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const a = { r, c };
    for (const [dr, dc] of [[0, 1], [1, 0]]) {
      const b = { r: r + dr, c: c + dc };
      if (!e.canSwap(a, b)) continue;
      const ga = e.cell(a.r, a.c).gem, gb = e.cell(b.r, b.c).gem;
      if (ga.special === SPECIAL.RAINBOW || gb.special === SPECIAL.RAINBOW) {
        out.push({ a, b, weight: 100 }); continue;
      }
      if (ga.special && gb.special) { out.push({ a, b, weight: 120 }); continue; }
      e.doSwap(a, b);
      const groups = e.findMatchGroups();
      if (groups.length) {
        let weight = groups.reduce((s, g) => s + g.cells.length * 2, 0);
        for (const g of groups) {
          if (g.hasIntersection) weight += 12;
          if (g.maxRun >= 5) weight += 15;
          else if (g.maxRun === 4) weight += 8;
          for (const p of g.cells) {
            const cell = e.cell(p.r, p.c);
            if (cell.ice) weight += 8;
            if (cell.snow) weight += 8;
            if (cell.chain) weight += 6;
            if (cell.stone) weight += 6;
            for (const [rr, cc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
              if (e.inBounds(p.r + rr, p.c + cc) && e.cell(p.r + rr, p.c + cc).stone) weight += 4;
            }
            if (e.level.goals.some(g2 => g2.kind === 'collect' && g2.type === g.type)) weight += 3;
          }
        }
        out.push({ a, b, weight });
      }
      e.doSwap(a, b);
    }
  }
  return out;
}

function fillPattern(e) {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    e.cell(r, c).gem = e.makeGem((r + c) % 4);
  }
}

test('四连生成直线糖果，五连生成彩虹糖，L/T 生成爆炸糖', () => {
  const lv = { ...LEVELS[0], colors: 4, layout: Array(ROWS).fill('........'), goals: [{ kind: 'score', target: 1 }] };
  // 4 连：先摆好 3 连，交换补入第 4 颗
  const e2 = new BoardEngine(lv, makeRng(12));
  fillPattern(e2);
  for (let c = 0; c < 3; c++) e2.cell(3, c).gem = e2.makeGem(0);
  e2.cell(3, 3).gem = e2.makeGem(1);
  e2.cell(2, 3).gem = e2.makeGem(0);
  const r2 = e2.resolveSwap({ r: 2, c: 3 }, { r: 3, c: 3 });
  assert.equal(r2.valid, true);
  assert.ok(r2.phases.some(p => p.type === 'clear' && p.spawns.some(s => s.special === SPECIAL.LINE_H)), '4连生成横向直线');
  checkInvariants(e2, '4连');

  // 5 连（通过已存在 3 连 + 交换形成 5 连）
  const e3 = new BoardEngine(lv, makeRng(13));
  fillPattern(e3);
  e3.cell(4, 0).gem = e3.makeGem(2); e3.cell(4, 1).gem = e3.makeGem(2);
  e3.cell(4, 3).gem = e3.makeGem(2); e3.cell(4, 4).gem = e3.makeGem(2);
  e3.cell(4, 2).gem = e3.makeGem(1); e3.cell(3, 2).gem = e3.makeGem(2);
  const r3 = e3.resolveSwap({ r: 3, c: 2 }, { r: 4, c: 2 });
  assert.equal(r3.valid, true);
  assert.ok(r3.phases.some(p => p.type === 'clear' && p.spawns.some(s => s.special === SPECIAL.RAINBOW)), '5连生成彩虹糖');
  checkInvariants(e3, '5连');

  // L 形：交换后形成横 3 + 竖 2 的 L 型 5 连
  const e4 = new BoardEngine(lv, makeRng(14));
  fillPattern(e4);
  e4.cell(4, 2).gem = e4.makeGem(3); e4.cell(4, 3).gem = e4.makeGem(1); e4.cell(4, 4).gem = e4.makeGem(3);
  e4.cell(3, 3).gem = e4.makeGem(3); e4.cell(5, 3).gem = e4.makeGem(3); e4.cell(6, 3).gem = e4.makeGem(3);
  const r4 = e4.resolveSwap({ r: 3, c: 3 }, { r: 4, c: 3 });
  assert.equal(r4.valid, true);
  assert.ok(r4.phases.some(p => p.type === 'clear' && p.spawns.some(s => s.special === SPECIAL.BOMB)), 'L形生成爆炸糖');
  checkInvariants(e4, 'L形');
});

test('特殊糖果组合技与障碍物破除', () => {
  const layout = Array(ROWS).fill('........');
  layout[2] = '..11....';
  layout[3] = '..X.....';
  const lv = { ...LEVELS[0], colors: 4, layout, goals: [{ kind: 'ice', target: 2 }] };
  const e = new BoardEngine(lv, makeRng(99));
  e.cell(4, 2).gem = e.makeGem(0, SPECIAL.LINE_V);
  e.cell(4, 3).gem = e.makeGem(1, SPECIAL.BOMB);
  const beforeIce = e.cell(2, 2).ice;
  const res = e.resolveSwap({ r: 4, c: 2 }, { r: 4, c: 3 });
  assert.equal(res.valid, true);
  assert.ok(res.phases.some(p => p.type === 'clear' && p.fx.length > 0), '触发组合技特效');
  assert.ok(e.cell(2, 2).ice < beforeIce, '纵向直线轰击上方冰层');
  checkInvariants(e, '组合技');
});

test('道具锤子与魔杖生效', () => {
  const lv = { ...LEVELS[0], layout: Array(ROWS).fill('........') };
  const e = new BoardEngine(lv, makeRng(7));
  const hammerPhases = e.useHammer(3, 3);
  assert.ok(hammerPhases.length >= 1);
  checkInvariants(e, 'hammer');
  const wand = e.useWand(3, 3);
  assert.equal(wand.type, 'transform');
  assert.equal(e.cell(3, 3).gem.special, SPECIAL.RAINBOW);
});

test('毒液会蔓延、可被净化，且总量受控', () => {
  const layout = Array(ROWS).fill('........');
  layout[3] = '...p....';
  const lv = { ...LEVELS[0], colors: 4, layout, goals: [{ kind: 'poison', target: 6 }] };
  const e = new BoardEngine(lv, makeRng(401));
  const countPoison = () => e.cells.flat().filter(c => c.poison > 0).length;
  assert.equal(countPoison(), 1);
  const hint = e.findHint();
  e.resolveSwap(hint.a, hint.b);
  const after = countPoison();
  assert.ok(after >= 1 && after <= 3, `单步蔓延受控（实际 ${after}）`);
  e.useBroom();
  assert.equal(countPoison(), 0, '全屏清扫可净化全部毒液');
  assert.ok(e.stats.poisonCleared >= 1);
  checkInvariants(e, '毒液');
});

test('泡泡包裹不可交换、礼盒直击打开并爆出特效糖', () => {
  const layout = Array(ROWS).fill('........');
  layout[3] = '..o.g...';
  const lv = { ...LEVELS[0], colors: 4, layout, goals: [{ kind: 'bubble', target: 1 }, { kind: 'gift', target: 1 }] };
  const e = new BoardEngine(lv, makeRng(402));
  assert.equal(e.canSwap({ r: 3, c: 2 }, { r: 3, c: 3 }), false, '泡泡格不可交换');
  assert.equal(e.canSwap({ r: 3, c: 4 }, { r: 3, c: 5 }), false, '礼盒格不可交换');
  e.useHammer(3, 2);
  assert.equal(e.cell(3, 2).bubble, 0, '锤子击破泡泡');
  assert.equal(e.stats.bubblesPopped, 1);
  e.useHammer(3, 4);
  assert.equal(e.cell(3, 4).gift, 0, '锤子打开礼盒');
  assert.equal(e.stats.giftsOpened, 1);
  checkInvariants(e, '泡泡礼盒');
});

test('传送带每步推动整行糖果，传送门产生跨区连锁', () => {
  const layout = Array(ROWS).fill('........');
  layout[2] = '..A....B';
  const lv = {
    ...LEVELS[0], colors: 4, layout,
    conveyors: [{ row: 5, dir: 1 }],
    goals: [{ kind: 'score', target: 1 }],
  };
  const e = new BoardEngine(lv, makeRng(403));
  const before = e.cell(5, 0).gem.id;
  const hint = e.findHint();
  const phases = e.resolveSwap(hint.a, hint.b).phases;
  assert.equal(e.cell(5, 1).gem.id, before, '传送带整行右移一格');
  assert.ok(phases.some(p => p.type === 'conveyor'), '产出传送带动画阶段');
  // 传送门在补位时触发交换
  const t = new BoardEngine(lv, makeRng(404));
  t.cell(2, 2).gem = null;
  const fall = t.applyGravity();
  assert.ok(fall.teleports && fall.teleports.length >= 1, '传送门产出跨区传送事件');
  checkInvariants(e, '传送带');
  checkInvariants(t, '传送门');
});

test('全屏清扫、强制交换与甜蜜能量风暴', () => {
  const layout = Array(ROWS).fill('........');
  layout[2] = '..11....';
  const lv = { ...LEVELS[0], colors: 4, layout, goals: [{ kind: 'ice', target: 2 }] };
  const e = new BoardEngine(lv, makeRng(405));
  const beforeMoves = e.movesLeft;
  const forced = e.useForceSwap({ r: 6, c: 0 }, { r: 6, c: 1 });
  assert.equal(forced.valid, true);
  assert.equal(e.movesLeft, beforeMoves, '强制交换不扣步数');
  const broomPhases = e.useBroom();
  assert.ok(broomPhases.some(p => p.type === 'clear' && p.fx.some(f => f.kind === 'broom')), '全屏清扫产出扫屏特效');
  assert.equal(e.cell(2, 2).ice, 0, '全屏清扫可破除一层冰');
  e.energy = 100;
  assert.equal(e.canStorm(), true);
  const storm = e.useStorm();
  assert.ok(storm && storm.length > 0, '满能量可释放风暴');
  assert.equal(e.stats.stormsUsed, 1, '风暴释放计入统计');
  assert.ok(e.energy < 100, '释放后能量清空并重新累积');
  checkInvariants(e, '风暴');
});

test('通关剩余步数变特效糖自动引爆并产出结算阶段', () => {
  const lv = { ...LEVELS[0], moves: 25, goals: [{ kind: 'score', target: 1 }] };
  const e = new BoardEngine(lv, makeRng(406));
  e.movesLeft = 4;
  const before = e.score;
  const bonus = e.finalizeWin();
  assert.ok(bonus.bonusPhases.length > 0, '剩余步数转化为引爆阶段');
  assert.ok(bonus.cascadeBonus > 0, '连锁引爆产生额外分数');
  assert.ok(e.score > before + bonus.movesBonus, '总得分含连锁奖励');
});

test('每日挑战确定性生成，限时模式配置完整', () => {
  const d1 = makeDailyLevel('2026-12-24');
  const d2 = makeDailyLevel('2026-12-24');
  assert.equal(JSON.stringify(d1), JSON.stringify(d2), '同一天关卡完全一致');
  assert.ok(d1.goals.length > 0 && d1.dateKey === '2026-12-24');
  const t = makeTimedLevel();
  assert.equal(t.timed, true);
  assert.equal(t.timeLimit, TIMED.seconds);
});

function runTuringStrategy(level, strategy) {
  const e = new BoardEngine(level, makeRng(level.turingSeed));
  const greedy = strategy === 'greedy' ? new AutoPlayer(e, { useItems: false }) : null;
  const solver = strategy === 'turing' ? new TuringSolver(e, { depth: 3, beam: 10, budgetMs: 900 }) : null;
  let guard = level.moves + 2;
  while (e.status() === 'playing' && guard-- > 0) {
    let act = null;
    if (strategy === 'hint') act = e.findHint();
    else if (strategy === 'greedy') act = greedy.chooseAction();
    else if (strategy === 'turing') act = solver.analyze()?.action;
    if (!act) break;
    if (act.kind === 'storm') e.useStorm();
    else e.resolveSwap(act.a, act.b);
  }
  return { win: e.allGoalsMet(), score: e.score, engine: e };
}

test('图灵试炼配置合法、种子确定、目标可达', () => {
  assert.equal(TURING.stages.length, 3);
  for (let i = 0; i < TURING.stages.length; i++) {
    const a = makeTuringLevel(i);
    const b = makeTuringLevel(i);
    assert.equal(JSON.stringify(a), JSON.stringify(b), `试炼 ${i + 1} 生成确定`);
    assert.equal(a.turing, true);
    assert.ok(a.moves > 0 && a.moves <= 8);
    assert.equal(a.layout.length, ROWS);
    for (const row of a.layout) assert.equal(row.length, COLS);
    // 目标总量不得超过棋盘可提供的上限（冰/石/泡泡/礼盒按布局格子统计）
    const counts = { '1': 0, '2': 0, X: 0, Y: 0, o: 0, g: 0 };
    for (const row of a.layout) for (const ch of row) if (ch in counts) counts[ch]++;
    const ceiling = {
      ice: counts['1'] + counts['2'],
      stone: counts.X + counts.Y,
      bubble: counts.o,
      gift: counts.g,
    };
    for (const g of a.goals) {
      if (g.kind in ceiling) assert.ok(g.target <= ceiling[g.kind], `试炼 ${i + 1} ${g.kind} 目标可达`);
    }
    const e = new BoardEngine(a, makeRng(a.turingSeed));
    assert.equal(e.findMatchGroups().length, 0, `试炼 ${i + 1} 初始无预匹配`);
    assert.ok(e.hasValidMove(), `试炼 ${i + 1} 初始有可走步`);
  }
});

test('图灵试炼难度标定：提示与单步贪心全败，深度前瞻 AI 全胜', () => {
  for (let i = 0; i < TURING.stages.length; i++) {
    const level = makeTuringLevel(i);
    const h = runTuringStrategy(level, 'hint');
    const g = runTuringStrategy(level, 'greedy');
    const t = runTuringStrategy(level, 'turing');
    assert.equal(h.win, false, `试炼 ${i + 1} 提示走法不能通关`);
    assert.equal(g.win, false, `试炼 ${i + 1} 单步贪心不能通关`);
    assert.equal(t.win, true, `试炼 ${i + 1} 深度前瞻 AI 稳定通关`);
    assert.ok(t.score > g.score, `试炼 ${i + 1} AI 得分高于贪心基线`);
  }
});

test('图灵试炼战术解说与复盘输出完整', () => {
  const level = makeTuringLevel(0);
  const e = new BoardEngine(level, makeRng(level.turingSeed));
  const solver = new TuringSolver(e, { depth: 3, beam: 10, budgetMs: 900 });
  const a = solver.analyze();
  assert.ok(a.explanation, '产出逐步战术解说');
  assert.ok(a.explanation.method.length > 0, '含方法标签');
  assert.ok(a.explanation.headline.length > 0, '含动作解说');
  assert.ok(a.explanation.why.includes('推演'), '含推演依据');
  assert.ok(a.explanation.effect.length > 0, '含实际收益');
  assert.ok(a.explanation.lesson.length > 0, '含方法论');
  assert.ok(a.candidates.length >= 2 && a.plan.length >= 1);
  assert.equal(typeof assess(e), 'number');
  const summary = summarizeTuringRun(
    [{ step: 1, explanation: a.explanation }],
    { greedyWin: false, greedyScore: 5000 }
  );
  assert.ok(summary.methods.length > 0 && summary.verdict.includes('5000'));
  assert.ok(summary.tech.includes('多步前瞻'));
});

test('AI 极限突破配置合法、确定性且零道具', () => {
  assert.equal(LIMIT.stages.length, 3);
  for (let i = 0; i < LIMIT.stages.length; i++) {
    const a = makeLimitLevel(i);
    const b = makeLimitLevel(i);
    assert.equal(a.limit, true);
    assert.equal(a.itemQuota, 0);
    assert.equal(a.turingSeed, b.turingSeed, '极限关卡种子确定');
    assert.equal(a.layout.length, ROWS);
    for (const row of a.layout) assert.equal(row.length, COLS);
    const e = new BoardEngine(a, makeRng(a.turingSeed));
    assert.equal(e.findMatchGroups().length, 0);
    assert.ok(e.hasValidMove());
  }
  const custom = makeLimitLevel(0, 0, { custom: true, moves: 7, itemQuota: 1, goalScale: 0.9, depth: 5 });
  assert.equal(custom.moves, 7);
  assert.equal(custom.itemQuota, 1);
  assert.equal(custom.custom, true);
  assert.ok(custom.tutorial.includes('5 层'));
});

test('AI 极限突破难度标定：随机/提示/贪心/浅前瞻全败，迭代极限求解全胜', () => {
  for (let i = 0; i < LIMIT.stages.length; i++) {
    const level = makeLimitLevel(i);
    const h = runTuringStrategy(level, 'hint');
    const g = runTuringStrategy(level, 'greedy');
    const s = new BoardEngine(level, makeRng(level.turingSeed));
    let guard = level.moves + 2;
    while (s.status() === 'playing' && guard-- > 0) {
      const a = new TuringSolver(s, { depth: 3, beam: 10, budgetMs: 700 }).analyze();
      if (!a) break;
      if (a.action.kind === 'storm') s.useStorm(); else s.resolveSwap(a.action.a, a.action.b);
    }
    assert.equal(h.win, false, `极限 ${i + 1} 提示不能通关`);
    assert.equal(g.win, false, `极限 ${i + 1} 单步贪心不能通关`);
    assert.equal(s.allGoalsMet(), false, `极限 ${i + 1} 3 步浅前瞻不能通关`);

    const e = new BoardEngine(level, makeRng(level.turingSeed));
    let steps = 0, rollbacks = 0, iterations = 0;
    guard = level.moves + 2;
    while (e.status() === 'playing' && guard-- > 0) {
      const a = new ExtremeSolver(e, { depth: 4, rounds: 3, beam: 8, budgetMs: 2200 }).analyze();
      assert.ok(a && a.action, `极限 ${i + 1} 应产出动作`);
      assert.ok(a.computationLog.length >= 3, '应包含逐轮计算日志与反事实检验');
      assert.ok(a.trajectory && a.trajectory.candidates.length > 0, '应产出可视化轨迹');
      iterations += a.iterations; rollbacks += a.rollbacks;
      if (a.action.kind === 'storm') e.useStorm(); else e.resolveSwap(a.action.a, a.action.b);
      steps++;
    }
    assert.equal(e.allGoalsMet(), true, `极限 ${i + 1} 深度迭代极限求解应通关`);
    assert.ok(iterations >= steps * 3 && rollbacks >= 0, '应执行多轮反复计算');
  }
});

test('AI 极限求解器产出计算镜头、唯一突破口与极限复盘', () => {
  const level = makeLimitLevel(0);
  const e = new BoardEngine(level, makeRng(level.turingSeed));
  const a = new ExtremeSolver(e, { depth: 4, rounds: 3, beam: 8, budgetMs: 2200 }).analyze();
  assert.equal(a.uniqueBreakthrough, true, '试炼一开局应确认唯一突破口');
  assert.ok(a.explanation.method === '唯一突破口' || a.explanation.method === '回退重算');
  assert.ok(a.explanation.why.includes('迭代加深'));
  assert.ok(a.computationLog.some(l => l.probe), '应包含反事实检验镜头');
  const summary = summarizeExtremeRun(
    [{ step: 1, explanation: a.explanation, iterations: a.iterations, rollbacks: a.rollbacks, uniqueBreakthrough: true, totalNodes: a.totalNodes, computationLog: a.computationLog }],
    { greedyWin: false, greedyScore: 4895 }
  );
  assert.ok(summary.verdict.includes('迭代加深'));
  assert.ok(summary.uniqueSteps === 1 && summary.totalIterations >= 3);
  assert.ok(summary.tech.includes('回退重算'));
});

test('随机极难锻造地图库：确定性、布局合法、难度标定完整', () => {
  assert.ok(FORGED_LEVELS.length >= 10, '至少预锻 10 张随机极难地图');
  for (let i = 0; i < FORGED_LEVELS.length; i++) {
    const a = makeForgedLevel(i);
    const b = makeForgedLevel(i);
    assert.equal(JSON.stringify(a), JSON.stringify(b), `随机极难 #${i} 生成确定`);
    assert.equal(a.forged, true);
    assert.equal(a.itemQuota, 0);
    assert.equal(a.layout.length, ROWS);
    for (const row of a.layout) assert.equal(row.length, COLS);
    const c = a.calibration;
    assert.equal(c.hintWin, false, `随机极难 #${i} 提示走法 0 通关`);
    assert.equal(c.greedyWin, false, `随机极难 #${i} 单步贪心 0 通关`);
    assert.equal(c.shallowWin, false, `随机极难 #${i} 3 步浅前瞻 0 通关`);
    assert.equal(c.aiWin, true, `随机极难 #${i} AI 真解验证通过`);
    const e = new BoardEngine(a, makeRng(a.turingSeed));
    assert.equal(e.findMatchGroups().length, 0, `随机极难 #${i} 初始无预匹配`);
    assert.ok(e.hasValidMove(), `随机极难 #${i} 初始有可走步`);
  }
  const customRandom = makeLimitLevel(0, 0, { custom: true, randomMap: true, mapIndex: 3 });
  assert.equal(customRandom.forged, true);
  assert.equal(customRandom.forgeSeed, makeForgedLevel(3).forgeSeed);
});

test('HyperSolver 在固定极限关卡稳定通关且输出完整解说', () => {
  for (let i = 0; i < LIMIT.stages.length; i++) {
    const level = makeLimitLevel(i);
    const e = new BoardEngine(level, makeRng(level.turingSeed));
    let guard = level.moves + 2;
    while (e.status() === 'playing' && guard-- > 0) {
      const a = new HyperSolver(e, { maxDepth: 4, rounds: 3, beam: 8, budgetMs: 1800 }).analyze();
      assert.ok(a?.action, `HyperSolver 极限 ${i + 1} 应产出动作`);
      assert.ok(a.computationLog?.length >= 2 && a.explanation?.why, '含计算日志与解说');
      assert.ok(a.trajectory?.candidates?.length > 0, '含可视化轨迹');
      if (a.action.kind === 'storm') e.useStorm(); else e.resolveSwap(a.action.a, a.action.b);
    }
    assert.equal(e.allGoalsMet(), true, `HyperSolver 极限 ${i + 1} 稳定通关`);
  }
});

test('随机极难地图 AI 正确率：全库 100% 通关', () => {
  let wins = 0;
  for (let i = 0; i < FORGED_LEVELS.length; i++) {
    const r = runHyperSolution(makeForgedLevel(i), { maxDepth: 4, rounds: 3, beam: 10, budgetMs: 1600 });
    if (r.win) wins++;
    assert.equal(r.win, true, `随机极难 #${i} 深潜求解应稳定通关`);
  }
  assert.equal(wins, FORGED_LEVELS.length, '全部随机极难地图 100% 通关');
});

{
  const level = LEVELS[2];
  const e = new BoardEngine(level, makeRng(12345));
  const player = new AutoPlayer(e, { useItems: true });
  const act = await player.chooseDeepAction({ items: { hammer: 1, broom: 0, shuffle: 1 } });
  assert.ok(act && act._analysis, '深潜入口产出带分析结果的动作');
  assert.ok(act.reason.includes('深潜'), '动作说明标注深潜求解');
  if (act.kind === 'swap') assert.equal(e.canSwap(act.a, act.b), true);
  if (act.kind === 'item') assert.ok(['hammer', 'broom', 'shuffle'].includes(act.item));
  assert.ok(player.chooseAction(), '同步贪心基线保持可用');
  passed++;
  console.log('  ✓ 普通辅助自动游玩已接入深潜求解算法');
}

test('重力补位动画：逐颗错峰、顶部排队、落定停驻与倍速节奏', () => {
  const center = (r, c) => ({ x: 8 + (c + 0.5) * 54, y: 8 + (r + 0.5) * 54 });
  const phase = {
    type: 'fall',
    moves: [
      { fromR: 3, fromC: 2, toR: 6, toC: 2, gem: { id: 101, type: 0 } },
      { fromR: 1, fromC: 5, toR: 4, toC: 5, gem: { id: 102, type: 3, special: 'lineH' } },
    ],
    spawns: [
      { r: 0, c: 2, gem: { id: 201, type: 1 } },
      { r: 1, c: 2, gem: { id: 202, type: 2 } },
      { r: 2, c: 2, gem: { id: 203, type: 4 } },
    ],
  };
  const cfg = { rows: 8, pad: 8, cell: 54, mult: 1.15, center };
  const plan = buildFallPlan(phase, cfg);
  assert.equal(plan.items.length, 5, '移动糖与新补糖都进入独立时间轴');
  assert.ok(plan.settleDur > 0.05, '存在明确的落定停驻时间');
  assert.ok(plan.dur > plan.moveDur, '总时长包含落定缓冲，保证完整出现后才进入下一轮消除');
  for (const it of plan.items) {
    assert.ok(it.delay + it.span <= plan.moveDur + 1e-9, `糖 ${it.id} 在移动段内落位`);
  }
  const spawns = plan.items.filter(it => it.isSpawn);
  assert.ok(spawns.every(s => s.fromY < cfg.pad), '所有新补糖从棋盘上方进入');
  assert.ok(spawns[0].fromY > spawns[1].fromY && spawns[1].fromY > spawns[2].fromY, '同列补位糖按落位先后纵向排队');
  assert.ok(spawns[0].fromY - spawns[1].fromY >= cfg.cell * 0.9, '排队间距足够，互不重叠');
  assert.ok(buildFallPlan(phase, { ...cfg, mult: 1.15 }).dur > buildFallPlan(phase, { ...cfg, mult: 0.95 }).dur);
  assert.ok(buildFallPlan(phase, { ...cfg, mult: 0.95 }).dur > buildFallPlan(phase, { ...cfg, mult: 0.6 }).dur);

  assert.equal(easeFall(0), 0, '下落从静止起步');
  assert.ok(Math.abs(easeFall(1) - 1) < 1e-9, '过冲后精确归位');
  for (let t = 0.05; t <= 0.8; t += 0.05) {
    assert.ok(easeFall(t) > easeFall(t - 0.05), '重力加速段单调向下');
  }
});

test('物理下落终版：按距离独立落定、固定像素过冲、传送门弧线 continuity', () => {
  const cell = 54, pad = 8;
  const center = (r, c) => ({ x: pad + (c + 0.5) * cell, y: pad + (r + 0.5) * cell });
  const phase = {
    type: 'fall',
    moves: [
      { fromR: 6, fromC: 1, toR: 7, toC: 1, gem: { id: 1, type: 0 } },
      { fromR: 0, fromC: 4, toR: 7, toC: 4, gem: { id: 2, type: 1 } },
      { fromR: 3, fromC: 6, toR: 5, toC: 6, gem: { id: 3, type: 2 } },
    ],
    spawns: [
      { r: 0, c: 4, gem: { id: 4, type: 3 } },
      { r: 1, c: 4, gem: { id: 5, type: 4 } },
    ],
  };
  const cfg = { rows: 8, pad, cell, mult: 1.15, center };
  const plan = buildFallPlan(phase, cfg);
  const byId = new Map(plan.items.map(it => [it.id, it]));
  const end = it => it.delay + it.span;
  assert.ok(end(byId.get(1)) < end(byId.get(3)), '下落 1 格比下落 2 格先落定');
  assert.ok(end(byId.get(3)) < end(byId.get(2)), '下落 2 格比下落 7 格先落定');
  assert.ok(end(byId.get(5)) < end(byId.get(4)), '同列补位糖目标越靠下越先落定');
  // 固定像素过冲：不同下落距离的最大超越像素一致，不会随距离放大穿模
  for (const it of plan.items) {
    const dist = it.toY - it.fromY;
    const overshootPx = (fallProgress(0.8, it.overshootRatio) - 1) * dist;
    assert.ok(Math.abs(overshootPx - plan.overshootPx) < 1e-6, `糖 ${it.id} 过冲量恒定，不随距离穿模`);
    assert.ok(Math.abs(fallProgress(0, it.overshootRatio)) < 1e-9, '从静止起步');
    assert.ok(Math.abs(fallProgress(1, it.overshootRatio) - 1) < 1e-9, '精确归位');
  }
  // 正常游玩即便掉帧也不会一帧跳过整段下落；快进模式保持流畅
  const fake = {
    anim: { kind: 'fall', t: 0, dur: plan.dur, items: plan.items, landed: new Set() },
    effects: { landing: () => {} }, _finish: null, view: null, speed: 1,
  };
  BoardRenderer.prototype.advanceAnim.call(fake, 0.8);
  assert.ok(fake.anim && fake.anim.t <= 0.05 + 1e-9, '正常速度单帧推进受限，下落至少可见数帧');
  fake.speed = 8;
  for (let i = 0; i < 12 && fake.anim; i++) BoardRenderer.prototype.advanceAnim.call(fake, 0.8);
  assert.equal(fake.anim, null, '快进模式不拖慢');
});

test('传送门重力阶段：终局快照与动画 sprite 完全自洽', () => {
  const cell = 54, pad = 8;
  const center = (r, c) => ({ x: pad + (c + 0.5) * cell, y: pad + (r + 0.5) * cell });
  const before = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ({ gem: null, ice: 0, stone: 0 })));
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) before[r][c].gem = { id: 100 + r * 8 + c, type: (r + c) % 6 };
  before[7][2].gem = null; before[6][2].gem = null;
  const phase = {
    type: 'fall',
    moves: [],
    spawns: [
      { r: 7, c: 2, gem: { id: 901, type: 0 } },
      { r: 6, c: 2, gem: { id: 902, type: 1 } },
    ],
    teleports: [{ fromR: 7, fromC: 2, toR: 3, toC: 5 }],
  };
  before[3][5].gem = { id: 903, type: 2 };
  const plan = buildFallPlan(phase, { rows: 8, pad, cell, mult: 1, center, before });
  assert.equal(plan.afterGravity[7][2].gem.id, 901);
  assert.equal(plan.finalView[3][5].gem.id, 901, '传送门入口糖落位后交换到出口');
  assert.equal(plan.finalView[7][2].gem.id, 903, '出口糖交换到入口');
  assert.equal(plan.teleportItems.length, 2, '两颗交换糖都有独立弧线动画');
  assert.ok(plan.teleportItems.every(t => t.start >= plan.moveDur * 0.82 - 1e-9), '传送发生在重力落定之后');
  assert.equal(plan.items.filter(it => !plan.teleportIds.has(it.id)).length, 1, '参与传送的糖不重复绘制');
});

test('动画时间轴推进：落定粒子与分批特效严格在阶段结束前触发', () => {
  const plan = buildFallPlan({
    type: 'fall',
    moves: [{ fromR: 2, fromC: 1, toR: 5, toC: 1, gem: { id: 1, type: 2 } }],
    spawns: [{ r: 0, c: 1, gem: { id: 2, type: 5 } }],
  }, { rows: 8, pad: 8, cell: 54, mult: 1, center: (r, c) => ({ x: c * 54, y: r * 54 }) });
  let finished = 0;
  const landings = [];
  const fake = {
    anim: { kind: 'fall', t: 0, dur: plan.dur, items: plan.items, landed: new Set(),
      pendingFx: [{ at: 0.05, run: () => landings.push('fx') }], fxCursor: 0 },
    effects: { landing: (x, y) => landings.push(`land:${x},${y}`) },
    _finish: () => finished++,
    view: null,
  };
  BoardRenderer.prototype.advanceAnim.call(fake, 0.06);
  assert.ok(landings.includes('fx'), '错峰特效按时间轴触发');
  assert.equal(finished, 0, '落定停驻期间阶段尚未结束');
  for (let i = 0; i < 12 && fake.anim; i++) BoardRenderer.prototype.advanceAnim.call(fake, 0.2);
  assert.equal(landings.filter(x => x.startsWith('land:')).length, 2, '每颗糖落定恰好产生一次反馈');
  assert.equal(finished, 1, '停驻结束后阶段仅 resolve 一次');
  BoardRenderer.prototype.advanceAnim.call(fake, 1);
  assert.equal(finished, 1, '阶段结束后不会重复 resolve');
});

console.log(`\n全部通过：${passed} 组测试`);
