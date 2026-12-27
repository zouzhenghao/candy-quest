// 离线批量锻造随机极难地图 → js/forge-levels.js
// 每张地图都经过：提示/贪心/3 步浅前瞻 0 通关 + HyperSolver 完整真解验证
import { writeFileSync } from 'node:fs';
import { forgeExtremeLevel } from '../js/level-forge.js';

const TARGET = 12;
const out = [];
let seed = 1;
let tried = 0;
while (out.length < TARGET && tried < 80) {
  tried++;
  const res = forgeExtremeLevel(seed, { maxTries: 5, budgetMs: 1400, noCache: true });
  seed++;
  if (!res.level) continue;
  const { calibration, ...level } = res.level;
  out.push({
    level: {
      name: level.name,
      subtitle: level.subtitle,
      chapter: level.chapter,
      theme: level.theme,
      colors: level.colors,
      moves: level.moves,
      itemQuota: level.itemQuota,
      goals: level.goals,
      starScores: level.starScores,
      tutorial: level.tutorial,
      layout: level.layout,
      turingSeed: level.turingSeed,
      forgeSeed: level.forgeSeed,
      ...(level.conveyors ? { conveyors: level.conveyors } : {}),
      ...(level.preSpecials ? { preSpecials: level.preSpecials } : {}),
    },
    calibration: res.calibration,
  });
  console.log(`#${out.length}`, level.name, level.moves + '步',
    level.goals.map(g => g.kind + ':' + g.target).join(','),
    'AI', res.calibration.aiScore, res.calibration.aiSteps + '步',
    'verified', res.calibration.verifiedSteps, 'try', tried);
}

const content = `// ============================================================
// 糖果奇缘 · 离线预锻随机极难地图库（自动生成，勿手工编辑）
// ------------------------------------------------------------
// 共 ${out.length} 张，每张均已通过 level-forge.js 的全套难度标定：
//   提示 / 单步贪心 / 3 步浅前瞻 0 通关，HyperSolver 逐步终局验证通关。
// 在线直接按种子抽取，零等待、可复现、极高正确率。
// 生成脚本：tests/generate-forge.mjs
// ============================================================
export const FORGED_LEVELS = ${JSON.stringify(out, null, 2)};
`;
writeFileSync(new URL('../js/forge-levels.js', import.meta.url), content, 'utf8');
console.log(`\n已写入 ${out.length} 张极难地图 → js/forge-levels.js（尝试 ${tried} 个种子）`);
