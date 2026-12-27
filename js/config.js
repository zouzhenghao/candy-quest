// ============================================================
// 糖果奇缘 · 配置与关卡数据
// 纯静态游戏，无任何外部依赖
// ============================================================
import { FORGED_LEVELS } from './forge-levels.js';

export const ROWS = 8;
export const COLS = 8;

export const GEM_TYPES = [
  { id: 0, name: '草莓', color: '#ff4d6d', light: '#ff9bb0', dark: '#c9184a', shape: 'heart' },
  { id: 1, name: '蜜橘', color: '#ff9f1c', light: '#ffd166', dark: '#d96b00', shape: 'orange' },
  { id: 2, name: '柠檬', color: '#ffd60a', light: '#fff3a3', dark: '#d9a400', shape: 'lemon' },
  { id: 3, name: '青苹', color: '#52d681', light: '#a8f0c6', dark: '#1c9c55', shape: 'apple' },
  { id: 4, name: '蓝莓', color: '#4cc9f0', light: '#a8e8ff', dark: '#1479b8', shape: 'drop' },
  { id: 5, name: '紫葡', color: '#b185ff', light: '#dbc4ff', dark: '#7238d6', shape: 'grape' },
];

export const RAINBOW_TYPE = 6;

export const SPECIAL = {
  LINE_H: 'lineH',
  LINE_V: 'lineV',
  BOMB: 'bomb',
  RAINBOW: 'rainbow',
};

export const SPECIAL_LABELS = {
  lineH: '直线消除 · 横向',
  lineV: '直线消除 · 纵向',
  bomb: '爆炸消除 · 3×3',
  rainbow: '同色全屏消除',
};

export const ITEMS = {
  hammer: { id: 'hammer', name: '糖果锤', icon: '🔨', desc: '敲碎任意一格糖果或障碍', price: 12 },
  shuffle: { id: 'shuffle', name: '魔法洗牌', icon: '🌀', desc: '重新排列棋盘，保证有可消除步', price: 8 },
  moves: { id: 'moves', name: '时间沙漏', icon: '⏳', desc: '立即增加 5 步（限时模式 +15 秒）', price: 16 },
  wand: { id: 'wand', name: '彩虹魔杖', icon: '🪄', desc: '把一颗糖果变成彩虹糖', price: 22 },
  broom: { id: 'broom', name: '全屏清扫', icon: '🧹', desc: '一次扫清全场普通糖果与一层障碍，不消耗步数', price: 28 },
  swap: { id: 'swap', name: '强制交换', icon: '🔀', desc: '任意交换两颗相邻糖果，无需凑成三连', price: 14 },
};

export const ACHIEVEMENTS = [
  { id: 'first_clear', name: '初试甜蜜', icon: '🍬', desc: '通关第 1 关' },
  { id: 'combo5', name: '连锁大师', icon: '⚡', desc: '单关触发 5 连击' },
  { id: 'ice100', name: '破冰专家', icon: '❄️', desc: '累计打碎 100 块冰' },
  { id: 'rainbow10', name: '彩虹工匠', icon: '🌈', desc: '累计合成 10 颗彩虹糖' },
  { id: 'star30', name: '星光璀璨', icon: '⭐', desc: '累计获得 30 颗星' },
  { id: 'level10', name: '糖海纵横', icon: '🏆', desc: '通关 10 个关卡' },
  { id: 'five3star', name: '完美主义者', icon: '💎', desc: '任意 5 关达成 3 星' },
  { id: 'noItem', name: '纯粹手法', icon: '✨', desc: '不使用道具通关任意关卡' },
  { id: 'endless15k', name: '无尽甜心', icon: '♾️', desc: '无尽挑战单局达到 15000 分' },
  { id: 'speedrun', name: '闪电手法', icon: '⚡', desc: '10 步以内通关任意关卡' },
  { id: 'obstacle200', name: '障碍克星', icon: '💥', desc: '累计清除 200 个障碍' },
  { id: 'all3star', name: '满星传奇', icon: '👑', desc: '全部 21 关达成 3 星' },
  { id: 'poison30', name: '净化大师', icon: '🧪', desc: '累计清除 30 格毒液' },
  { id: 'gift10', name: '惊喜连连', icon: '🎁', desc: '累计打开 10 个礼盒' },
  { id: 'storm5', name: '甜蜜风暴', icon: '🌟', desc: '累计释放 5 次甜蜜能量风暴' },
  { id: 'timed15k', name: '争分夺秒', icon: '⏱️', desc: '限时冲刺单局达到 15000 分' },
  { id: 'ai_breaker', name: '极限破局者', icon: '🤖', desc: '在 AI 极限突破中由深度 AI 完成一次破局' },
  { id: 'forged_master', name: '随机极难征服者', icon: '🔥', desc: '由 AI 攻破任意一张随机锻造的极难棋盘' },
  { id: 'deep_auto', name: '深潜自动驾驶', icon: '🧠', desc: '使用深潜自动游玩通关任意关卡' },
  { id: 'combo8', name: '连锁狂欢', icon: '🌈', desc: '单关触发 8 连击' },
  { id: 'score50k', name: '甜蜜大亨', icon: '💰', desc: '单局得分达到 50000 分' },
  { id: 'forge3', name: '极难三连破', icon: '🔥', desc: '由 AI 攻破 3 张随机极难棋盘' },
];

export const ANIM_PROFILES = {
  silky: { id: 'silky', name: '丝滑', icon: '🍯', desc: '下落与消除节奏更舒缓，看清每颗糖落定' },
  normal: { id: 'normal', name: '标准', icon: '🍬', desc: '经典节奏，流畅紧凑' },
  fast: { id: 'fast', name: '极速', icon: '⚡', desc: '快速连锁，适合刷分与自动游玩' },
};

export const AVATARS = ['🐻', '🐰', '🦊', '🐱', '🐼', '🦄', '🐸', '🐧'];

// 关卡地图字符：
// . 普通格  1 一层冰  2 二层冰  s 雪块  c 锁链  X 一层石墙  Y 二层石墙
// p 毒液  o 气泡  g 礼盒  A/B 传送门一对  C/D 传送门第二对
// 可选字段：conveyors:[{row,dir}] 传送带行；preSpecials:[{r,c,special}] 开局预置特效糖
export const LEVELS = [
  {
    id: 1,
    name: '糖果初遇',
    chapter: '糖果森林',
    theme: 'meadow',
    colors: 4,
    moves: 22,
    goals: [
      { kind: 'score', target: 12000 },
    ],
    starScores: [14000, 18500, 22000],
    tutorial: '交换相邻糖果，连成 3 颗同色即可消除！',
    layout: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ],
  },
  {
    id: 2,
    name: '草莓采摘',
    chapter: '糖果森林',
    theme: 'meadow',
    colors: 4,
    moves: 22,
    goals: [
      { kind: 'collect', type: 0, target: 20 },
      { kind: 'collect', type: 2, target: 20 },
    ],
    starScores: [15000, 21000, 27000],
    tutorial: '留意上方的收集目标，凑够数量就能过关！',
    layout: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ],
  },
  {
    id: 3,
    name: '破冰启程',
    chapter: '糖果森林',
    theme: 'ice',
    colors: 5,
    moves: 24,
    goals: [
      { kind: 'ice', target: 12 },
    ],
    starScores: [12000, 17500, 22500],
    tutorial: '消除冰块上的糖果即可破冰，蓝色越深需要消除的次数越多。',
    layout: [
      '........',
      '........',
      '...11...',
      '..1221..',
      '..1221..',
      '...11...',
      '........',
      '........',
    ],
  },
  {
    id: 4,
    name: '四连光芒',
    chapter: '糖果森林',
    theme: 'meadow',
    colors: 5,
    moves: 22,
    goals: [
      { kind: 'stone', target: 4 },
      { kind: 'score', target: 9000 },
    ],
    starScores: [11000, 14500, 17500],
    tutorial: '连成 4 颗会生成「直线消除」；在石墙旁消除可将其击碎。',
    layout: [
      '........',
      '........',
      '........',
      '..X..X..',
      '..X..X..',
      '........',
      '........',
      '........',
    ],
  },
  {
    id: 5,
    name: '雪落糖村',
    chapter: '雪岭村',
    theme: 'ice',
    colors: 5,
    moves: 24,
    goals: [
      { kind: 'snow', target: 16 },
    ],
    starScores: [10000, 15000, 20000],
    tutorial: '在雪块上或紧邻雪块的位置消除，就能把积雪扫干净。',
    layout: [
      '........',
      '.ss..ss.',
      '.ss..ss.',
      '........',
      '........',
      '.ss..ss.',
      '.ss..ss.',
      '........',
    ],
  },
  {
    id: 6,
    name: '锁链花园',
    chapter: '雪岭村',
    theme: 'garden',
    colors: 5,
    moves: 24,
    goals: [
      { kind: 'chain', target: 8 },
      { kind: 'collect', type: 4, target: 18 },
    ],
    starScores: [11500, 16500, 20500],
    tutorial: '被锁链缠住的糖果无法交换，消除它或释放特效即可解开。',
    layout: [
      '........',
      '...c....',
      '...c....',
      '.cc...cc',
      '...c....',
      '...c....',
      '........',
      '........',
    ],
  },
  {
    id: 7,
    name: '石墙迷阵',
    chapter: '雪岭村',
    theme: 'canyon',
    colors: 5,
    moves: 26,
    goals: [
      { kind: 'stone', target: 8 },
      { kind: 'score', target: 10000 },
    ],
    starScores: [13000, 16500, 19800],
    tutorial: '石墙会挡住糖果下落，在它旁边制造消除或使用特效更省力。',
    layout: [
      '........',
      '..X..X..',
      '..X..X..',
      '........',
      '........',
      '..X..X..',
      '..X..X..',
      '........',
    ],
  },
  {
    id: 8,
    name: '双层冰封',
    chapter: '冰川湖',
    theme: 'ice',
    colors: 6,
    moves: 26,
    goals: [
      { kind: 'ice', target: 16 },
    ],
    starScores: [14500, 18500, 21200],
    tutorial: '厚冰需要两次消除才能击碎，连锁与特效是破冰利器！',
    layout: [
      '........',
      '........',
      '..2222..',
      '..2112..',
      '..2112..',
      '..2222..',
      '........',
      '........',
    ],
  },
  {
    id: 9,
    name: '爆炸实验室',
    chapter: '冰川湖',
    theme: 'candy',
    colors: 5,
    moves: 24,
    goals: [
      { kind: 'ice', target: 20 },
      { kind: 'stone', target: 4 },
    ],
    starScores: [15000, 21000, 26500],
    tutorial: 'L 形或 T 形 5 颗同色合成「爆炸糖」，一次炸开 3×3 区域！',
    layout: [
      '........',
      '...11...',
      '..1221..',
      '.12XX21.',
      '.12XX21.',
      '..1221..',
      '...11...',
      '........',
    ],
  },
  {
    id: 10,
    name: '彩虹糖雨',
    chapter: '冰川湖',
    theme: 'candy',
    colors: 5,
    moves: 26,
    goals: [
      { kind: 'snow', target: 4 },
      { kind: 'collect', type: 0, target: 16 },
      { kind: 'collect', type: 2, target: 16 },
      { kind: 'collect', type: 4, target: 16 },
    ],
    starScores: [13000, 19000, 25000],
    tutorial: '直线 5 连合成「彩虹糖」，和任意糖果交换即可清空全场同色！',
    layout: [
      '........',
      '........',
      '........',
      '...ss...',
      '...ss...',
      '........',
      '........',
      '........',
    ],
  },
  {
    id: 11,
    name: '冰封回廊',
    chapter: '水晶宫',
    theme: 'ice',
    colors: 6,
    moves: 32,
    goals: [
      { kind: 'ice', target: 12 },
      { kind: 'chain', target: 4 },
      { kind: 'stone', target: 4 },
    ],
    starScores: [12000, 16500, 20500],
    tutorial: '冰、锁链与石墙同时登场，先打开通道，再让特效穿行全场。',
    layout: [
      '........',
      '.11..11.',
      '.1c..c1.',
      '.XX..XX.',
      '.1c..c1.',
      '.11..11.',
      '........',
      '........',
    ],
  },
  {
    id: 12,
    name: '甜蜜风暴',
    chapter: '水晶宫',
    theme: 'garden',
    colors: 6,
    moves: 32,
    goals: [
      { kind: 'snow', target: 14 },
      { kind: 'chain', target: 2 },
      { kind: 'collect', type: 5, target: 20 },
    ],
    starScores: [12500, 17500, 22000],
    tutorial: '用直线消除横扫整排积雪，效率比逐个消除高得多。',
    layout: [
      '.ss.....',
      '.ss..ss.',
      '.....ss.',
      '..c.....',
      '....c...',
      '.ss..ss.',
      '.ss.....',
      '........',
    ],
  },
  {
    id: 13,
    name: '极寒王座',
    chapter: '水晶宫',
    theme: 'ice',
    colors: 6,
    moves: 34,
    goals: [
      { kind: 'ice', target: 16 },
      { kind: 'chain', target: 2 },
      { kind: 'stone', target: 2 },
      { kind: 'score', target: 12000 },
    ],
    starScores: [15000, 20000, 23500],
    tutorial: '王座中央的厚冰最难啃，试试组合两颗特殊糖果制造大爆炸。',
    layout: [
      '........',
      '..2..2..',
      '.222222.',
      '.21cc12.',
      '.21XX12.',
      '.222222.',
      '........',
      '........',
    ],
  },
  {
    id: 14,
    name: '糖果要塞',
    chapter: '风暴之巅',
    theme: 'canyon',
    colors: 6,
    moves: 30,
    goals: [
      { kind: 'stone', target: 10 },
      { kind: 'chain', target: 4 },
      { kind: 'score', target: 12000 },
    ],
    starScores: [13500, 17000, 19500],
    tutorial: '双层石墙格外坚固，先把锁链解开，让爆炸糖贴近要塞核心。',
    layout: [
      '........',
      '.Y....Y.',
      '.Xc..cX.',
      '.X....X.',
      '.Xc..cX.',
      '.Y....Y.',
      '........',
      '........',
    ],
  },
  {
    id: 15,
    name: '终极甜蜜',
    chapter: '风暴之巅',
    theme: 'finale',
    colors: 6,
    moves: 38,
    goals: [
      { kind: 'ice', target: 16 },
      { kind: 'snow', target: 4 },
      { kind: 'stone', target: 4 },
      { kind: 'chain', target: 4 },
      { kind: 'score', target: 15000 },
    ],
    starScores: [16000, 22000, 26500],
    tutorial: '全部机制齐聚一堂！把连击与特殊糖果组合起来，写下甜蜜终章。',
    layout: [
      '.11..11.',
      '.1sXXs1.',
      '..c..c..',
      '.22..22.',
      '.22..22.',
      '..c..c..',
      '.1sXXs1.',
      '.11..11.',
    ],
  },
  {
    id: 16,
    name: '毒液初现',
    chapter: '毒液沼泽',
    theme: 'swamp',
    colors: 5,
    moves: 26,
    goals: [
      { kind: 'poison', target: 6 },
      { kind: 'score', target: 10000 },
    ],
    starScores: [12500, 17000, 21000],
    tutorial: '紫色毒液每走一步就会向周围蔓延！消除毒液格上的糖果即可净化它。',
    layout: [
      '........',
      '........',
      '..p..p..',
      '...pp...',
      '...pp...',
      '..p..p..',
      '........',
      '........',
    ],
  },
  {
    id: 17,
    name: '蔓延危机',
    chapter: '毒液沼泽',
    theme: 'swamp',
    colors: 6,
    moves: 30,
    goals: [
      { kind: 'poison', target: 8 },
      { kind: 'ice', target: 12 },
    ],
    starScores: [14000, 19000, 24000],
    tutorial: '毒液会不断扩散，优先用直线与爆炸糖一口气清掉成片毒液！',
    layout: [
      '........',
      '.11.p.11',
      '.1..p..1',
      '..p11p..',
      '..p11p..',
      '.1..p..1',
      '.11.p.11',
      '........',
    ],
  },
  {
    id: 18,
    name: '泡泡秘境',
    chapter: '泡泡海湾',
    theme: 'garden',
    colors: 5,
    moves: 26,
    goals: [
      { kind: 'bubble', target: 10 },
      { kind: 'collect', type: 1, target: 18 },
    ],
    starScores: [12500, 17500, 22000],
    tutorial: '泡泡裹住的糖果不能移动，在它旁边消除一次就能把泡泡戳破。',
    layout: [
      '........',
      '..o..o..',
      '.o....o.',
      '...oo...',
      '...oo...',
      '.o....o.',
      '..o..o..',
      '........',
    ],
  },
  {
    id: 19,
    name: '传送迷宫',
    chapter: '传送秘境',
    theme: 'candy',
    colors: 6,
    moves: 30,
    goals: [
      { kind: 'ice', target: 16 },
      { kind: 'score', target: 12000 },
    ],
    starScores: [15000, 20000, 24500],
    tutorial: '糖果落入传送门会从另一端出现，利用跨区连锁同时击碎两侧厚冰！',
    preSpecials: [{ r: 3, c: 3, special: SPECIAL.LINE_H }],
    layout: [
      '........',
      '..2222..',
      '..2AB2..',
      '..2222..',
      '..2222..',
      '..2BA2..',
      '..2222..',
      '........',
    ],
  },
  {
    id: 20,
    name: '礼盒工坊',
    chapter: '传送秘境',
    theme: 'candy',
    colors: 6,
    moves: 30,
    goals: [
      { kind: 'gift', target: 4 },
      { kind: 'snow', target: 6 },
    ],
    starScores: [22000, 30000, 38000],
    tutorial: '消除礼盒旁边的糖果即可拆开礼盒，里面藏着特效糖！传送带每步会把糖果推向箭头方向。',
    conveyors: [{ row: 3, dir: 1 }, { row: 5, dir: -1 }],
    layout: [
      '........',
      '.ss.....',
      '.s.g.g..',
      '........',
      '..g.g.s.',
      '........',
      '.....ss.',
      '........',
    ],
  },
  {
    id: 21,
    name: '甜蜜总动员',
    chapter: '风暴之巅',
    theme: 'finale',
    colors: 6,
    moves: 38,
    goals: [
      { kind: 'poison', target: 8 },
      { kind: 'bubble', target: 4 },
      { kind: 'gift', target: 2 },
      { kind: 'ice', target: 12 },
    ],
    starScores: [16500, 22000, 27500],
    tutorial: '毒液、传送门、气泡、礼盒与传送带全部登场！攒满甜蜜能量，一击清场。',
    conveyors: [{ row: 4, dir: 1 }],
    preSpecials: [{ r: 2, c: 3, special: SPECIAL.BOMB }],
    layout: [
      '........',
      '.11.p.11',
      '..1oAo1.',
      '..p.g.p.',
      '........',
      '..p.g.p.',
      '..1oBo1.',
      '.11.p.11',
    ],
  },
];

export const GOAL_META = {
  score: { icon: '🏆', label: '得分', color: '#ffb703' },
  ice: { icon: '🧊', label: '破冰', color: '#48cae4' },
  snow: { icon: '❄️', label: '扫雪', color: '#90e0ef' },
  chain: { icon: '⛓️', label: '解锁', color: '#8d99ae' },
  stone: { icon: '🪨', label: '碎石', color: '#a98467' },
  collect: { icon: '🍬', label: '收集', color: '#ff6b9d' },
  poison: { icon: '🧪', label: '净化毒液', color: '#9d4edd' },
  bubble: { icon: '🫧', label: '戳破泡泡', color: '#4cc9f0' },
  gift: { icon: '🎁', label: '拆开礼盒', color: '#ff9f1c' },
  combo: { icon: '⚡', label: '达成连击', color: '#ff4d6d' },
  special: { icon: '✨', label: '合成特效糖', color: '#b185ff' },
};

export function goalText(goal) {
  if (goal.kind === 'collect') {
    return `收集 ${GEM_TYPES[goal.type].name} ×${goal.target}`;
  }
  return `${GOAL_META[goal.kind].label} ${goal.target}`;
}

export function goalIcon(goal) {
  if (goal.kind === 'collect') return GEM_TYPES[goal.type].color;
  return GOAL_META[goal.kind].icon;
}

// ============================================================
// 无尽挑战：随机主题 + 分数里程碑续步，冲击本地最高分
// ============================================================
export const ENDLESS = {
  moves: 30,
  colors: 5,
  milestoneStep: 6000,
  milestoneBonus: 5,
  themes: ['meadow', 'ice', 'garden', 'canyon', 'candy', 'finale'],
  layouts: [
    LEVELS[2].layout, LEVELS[4].layout, LEVELS[6].layout,
    LEVELS[8].layout, LEVELS[10].layout, LEVELS[12].layout,
  ],
};

export function makeEndlessLevel() {
  const pick = Math.floor(Math.random() * ENDLESS.layouts.length);
  return {
    id: 0,
    endless: true,
    name: '甜蜜永动机',
    chapter: '无尽挑战',
    theme: ENDLESS.themes[pick % ENDLESS.themes.length],
    colors: ENDLESS.colors,
    moves: ENDLESS.moves,
    goals: [{ kind: 'score', target: 99999999 }],
    starScores: [ENDLESS.milestoneStep, ENDLESS.milestoneStep * 2, ENDLESS.milestoneStep * 3],
    tutorial: '不限目标，疯狂冲分！每跨过 6000 分里程碑自动奖励 +5 步。',
    layout: ENDLESS.layouts[pick],
  };
}

// ============================================================
// 限时冲刺：60 秒争分夺秒，每 5000 分奖励 +10 秒
// ============================================================
export const TIMED = {
  seconds: 60,
  milestoneStep: 5000,
  milestoneBonus: 10,
  colors: 5,
};

export function makeTimedLevel() {
  const pick = Math.floor(Math.random() * ENDLESS.layouts.length);
  return {
    id: 0,
    timed: true,
    timeLimit: TIMED.seconds,
    name: '争分夺秒',
    chapter: '限时冲刺',
    theme: ENDLESS.themes[pick % ENDLESS.themes.length],
    colors: TIMED.colors,
    moves: 999,
    goals: [{ kind: 'score', target: 99999999 }],
    starScores: [10000, 18000, 28000],
    tutorial: '时间就是分数！快速交换消除，每满 5000 分自动奖励 +10 秒。',
    layout: ENDLESS.layouts[pick],
  };
}

// ============================================================
// 每日挑战：按本地日期确定性生成，所有玩家当天同一关
// ============================================================
const DAILY_POOL = [
  LEVELS[2].layout, LEVELS[4].layout, LEVELS[8].layout,
  LEVELS[10].layout, LEVELS[12].layout, LEVELS[15].layout,
  LEVELS[16].layout, LEVELS[17].layout, LEVELS[18].layout,
  LEVELS[20].layout,
];

export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function makeDailyLevel(dateStr = todayKey()) {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const seed = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296; };
  const layout = DAILY_POOL[Math.floor(seed() * DAILY_POOL.length)];
  const colors = 5 + (seed() < 0.5 ? 0 : 1);
  const counts = { '1': 0, '2': 0, s: 0, c: 0, X: 0, Y: 0, p: 0, o: 0, g: 0 };
  for (const row of layout) for (const ch of row) if (ch in counts) counts[ch]++;
  const kinds = [
    { kind: 'ice', n: counts['1'] + counts['2'], ch: '🧊' },
    { kind: 'snow', n: counts.s, ch: '❄️' },
    { kind: 'chain', n: counts.c, ch: '⛓️' },
    { kind: 'stone', n: counts.X + counts.Y, ch: '🪨' },
    { kind: 'poison', n: counts.p, ch: '🧪' },
    { kind: 'bubble', n: counts.o, ch: '🫧' },
    { kind: 'gift', n: counts.g, ch: '🎁' },
  ].filter(x => x.n > 0);
  const pick = kinds[Math.floor(seed() * kinds.length)] || { kind: 'score', n: 0, ch: '🏆' };
  const target = pick.kind === 'poison' ? pick.n + 4 : pick.kind === 'score' ? 12000 : pick.n;
  const goals = pick.kind === 'score'
    ? [{ kind: 'score', target }]
    : [{ kind: pick.kind, target }, { kind: 'score', target: 9000 }];
  const theme = ['meadow', 'ice', 'garden', 'canyon', 'candy', 'finale', 'swamp'][Math.floor(seed() * 7)];
  return {
    id: 0,
    daily: true,
    dateKey: dateStr,
    name: `每日挑战 · ${dateStr.slice(5)}`,
    chapter: '每日挑战',
    theme,
    colors,
    moves: 28,
    goals,
    starScores: [13000, 18000, 23000],
    tutorial: `今日主题：${GOAL_META[pick.kind].label} ${target}！每天 0 点更新，加油冲三星。`,
    layout,
  };
}

// ============================================================
// 图灵试炼：AI 级难度（人类直觉走法几乎无法通关，深度前瞻 AI 可稳定求解）
// ------------------------------------------------------------
// 使用固定随机种子，保证所有玩家面对同一批标准化棋盘，
// 也让离线难度标定与线上实际执行严格一致。
// 人类仍可手动挑战；点击「交给 AI 求解」即可观战深度求解器的实时推演。
// ============================================================
export const TURING = {
  stages: [
    {
      name: '算力初醒',
      subtitle: '双层冰阵 · 6 色极限',
      seedSalt: 1,
      theme: 'ice',
      colors: 6,
      moves: 6,
      goals: [{ kind: 'ice', target: 20 }, { kind: 'score', target: 12000 }],
      starScores: [14000, 19000, 25000],
      tutorial: 'AI 级难度：步数与厚冰按多步前瞻能力标定，普通直觉走法难以达标。可手动挑战，或交给 AI 求解观战。',
      layout: [
        '........',
        '..2222..',
        '..2112..',
        '..1..1..',
        '..1..1..',
        '..2112..',
        '..2222..',
        '........',
      ],
    },
    {
      name: '毒液矩阵',
      subtitle: '毒液蔓延 · 厚冰夹击',
      seedSalt: 1,
      theme: 'swamp',
      colors: 6,
      moves: 7,
      goals: [
        { kind: 'poison', target: 10 },
        { kind: 'ice', target: 12 },
        { kind: 'score', target: 13000 },
      ],
      starScores: [15000, 20500, 26000],
      tutorial: '毒液每步扩散，且必须同时破冰与净化。需要提前两三步规划连锁与特效路线。',
      layout: [
        '........',
        '.11.p.11',
        '.1.p.p.1',
        '..p11p..',
        '..p11p..',
        '.1.p.p.1',
        '.11.p.11',
        '........',
      ],
    },
    {
      name: '图灵终局',
      subtitle: '全机制叠加 · 终极求解',
      seedSalt: 8,
      theme: 'finale',
      colors: 6,
      moves: 6,
      goals: [
        { kind: 'poison', target: 8 },
        { kind: 'ice', target: 10 },
        { kind: 'bubble', target: 4 },
        { kind: 'gift', target: 2 },
      ],
      starScores: [16000, 22000, 28000],
      tutorial: '毒液、传送门、传送带、气泡、礼盒与冰层同时生效。只有连续多步推演才能找到唯一通关路线。',
      conveyors: [{ row: 4, dir: 1 }],
      preSpecials: [{ r: 3, c: 3, special: SPECIAL.LINE_H }],
      layout: [
        '........',
        '.11.p.11',
        '..1oAo1.',
        '..p.g.p.',
        '........',
        '..p.g.p.',
        '..1oBo1.',
        '.11.p.11',
      ],
    },
  ],
};

export function makeTuringLevel(stage, attempt = 0, salt = null) {
  const def = TURING.stages[stage];
  if (!def) return null;
  // 固定种子 + 标定选出的盐值：同一试炼棋盘与补位完全可复现，
  // 保证「单步贪心必败、多步前瞻必胜」的难度结论在线上严格成立
  const useSalt = salt === null ? (def.seedSalt ?? 0) : salt;
  const seed = (0x54555249 ^ ((stage + 1) * 2654435761) ^ (attempt * 1013904223) ^ (useSalt * 1597334677)) >>> 0;
  return {
    ...def,
    id: 0,
    turing: true,
    turingStage: stage,
    turingSeed: seed,
    goals: def.goals.map(g => ({ ...g })),
    starScores: [...def.starScores],
    layout: [...def.layout],
    chapter: '图灵试炼 · AI 级难度',
  };
}

// ============================================================
// AI 极限突破：零道具 · 唯一突破口 · 必须反复迭代重算
// ------------------------------------------------------------
// 比图灵试炼高一档：单步贪心与 3 步浅前瞻全部失败，AI 必须迭代加深
// 到 4~5 层、回退推翻前一轮首选、并逐一反事实检验全部合法起手，
// 才能找出那条唯一通向通关的突破点。
// 与图灵试炼共用同一套固定种子与回放基础设施，独立存档于 profile.limit。
// ============================================================
export const LIMIT = {
  defaultOptions: {
    moves: 6,
    itemQuota: 0,
    goalScale: 1,
    depth: 4,
    rounds: 3,
    beam: 8,
    speed: 0.1,
    thinkMs: 1200,
    showTrajectory: true,
    showComputation: true,
    showCandidates: true,
    stepMode: false,
    randomMap: false,
    mapIndex: 0,
  },
  stages: [
    {
      name: '独木桥',
      subtitle: '零道具 · 唯一破冰起手',
      seedSalt: 2,
      theme: 'ice',
      colors: 6,
      moves: 5,
      itemQuota: 0,
      goals: [{ kind: 'ice', target: 20 }, { kind: 'score', target: 11500 }],
      starScores: [13500, 18000, 23000],
      tutorial: '🔥 AI 极限突破：零道具、5 步、全盘仅一个突破口。人类直觉与 3 步浅前瞻都会走进死路，只有反复加深重算才能找到唯一破局起手。',
      layout: [
        '........',
        '..2222..',
        '..2112..',
        '..1..1..',
        '..1..1..',
        '..2112..',
        '..2222..',
        '........',
      ],
    },
    {
      name: '零弹余地',
      subtitle: '毒液扩散 · 无容错步数',
      seedSalt: 0,
      theme: 'swamp',
      colors: 6,
      moves: 5,
      itemQuota: 0,
      goals: [
        { kind: 'poison', target: 11 },
        { kind: 'ice', target: 13 },
        { kind: 'score', target: 13100 },
      ],
      starScores: [15000, 20000, 26000],
      tutorial: '毒液每步扩散、步数没有任何容错。AI 必须提前算到 4 层以后，才敢落下唯一有效的一手。',
      layout: [
        '........',
        '.11.p.11',
        '.1.p.p.1',
        '..p11p..',
        '..p11p..',
        '.1.p.p.1',
        '.11.p.11',
        '........',
      ],
    },
    {
      name: '唯一解',
      subtitle: '全机制叠加 · 全盘仅一条路',
      seedSalt: 21,
      theme: 'finale',
      colors: 6,
      moves: 5,
      itemQuota: 0,
      goals: [
        { kind: 'poison', target: 10 },
        { kind: 'ice', target: 12 },
        { kind: 'bubble', target: 4 },
        { kind: 'gift', target: 2 },
        { kind: 'score', target: 11200 },
      ],
      starScores: [16000, 22000, 28000],
      tutorial: '毒液、传送门、传送带、气泡、礼盒与冰层全部生效，零道具零容错。AI 要反复回退重算才能锁定唯一突破口。',
      conveyors: [{ row: 4, dir: 1 }],
      preSpecials: [{ r: 3, c: 3, special: SPECIAL.LINE_H }],
      layout: [
        '........',
        '.11.p.11',
        '..1oAo1.',
        '..p.g.p.',
        '........',
        '..p.g.p.',
        '..1oBo1.',
        '.11.p.11',
      ],
    },
  ],
};

// 随机极难地图库：每张均由 level-forge.js 完整标定
// （提示/贪心/3 步浅前瞻 0 通关 + HyperSolver 逐步终局验证通关）
export { FORGED_LEVELS };

export function makeForgedLevel(index = 0, options = {}) {
  if (!FORGED_LEVELS.length) return null;
  const i = ((Math.floor(index) % FORGED_LEVELS.length) + FORGED_LEVELS.length) % FORGED_LEVELS.length;
  const entry = FORGED_LEVELS[i];
  const src = entry.level;
  return {
    ...src,
    id: 0,
    turing: true,
    limit: true,
    forged: true,
    custom: !!options.custom,
    limitStage: i,
    goals: src.goals.map(g => ({ ...g })),
    starScores: [...src.starScores],
    layout: [...src.layout],
    calibration: { ...entry.calibration },
    chapter: 'AI 极限突破 · 随机极难',
  };
}

export function makeLimitLevel(stage, attempt = 0, overrides = {}) {
  const o = overrides || {};
  if (o.randomMap) {
    const forged = makeForgedLevel(o.mapIndex ?? o.seedOffset ?? 0, { custom: !!o.custom });
    if (forged) return forged;
  }
  const def = LIMIT.stages[stage];
  if (!def && !overrides.custom) return null;
  const base = def || LIMIT.stages[0];
  const moves = Math.max(3, Math.min(12, Number(o.moves ?? base.moves) || base.moves));
  const itemQuota = Math.max(0, Math.min(2, Number(o.itemQuota ?? base.itemQuota ?? 0) || 0));
  const scale = Math.max(0.5, Math.min(2, Number(o.goalScale ?? 1) || 1));
  const useSalt = o.salt ?? (def?.seedSalt ?? 0);
  const customKey = o.custom
    ? ((moves * 31 + itemQuota * 17 + Math.round(scale * 100) * 7 + (o.seedOffset || 0) * 1013904223) >>> 0)
    : 0;
  const seed = (0x4c494d49 ^ ((stage + 1) * 2654435761) ^ (attempt * 1013904223)
    ^ (useSalt * 1597334677) ^ customKey) >>> 0;
  return {
    ...base,
    ...(o.custom ? { name: '自定义极限棋盘', subtitle: `${moves} 步 · 道具 ${itemQuota} · 目标 ×${scale}`, theme: 'finale' } : {}),
    id: 0,
    turing: true,
    limit: true,
    custom: !!o.custom,
    limitStage: stage,
    limitSeed: seed,
    turingSeed: seed,
    itemQuota,
    moves,
    goals: base.goals.map(g => ({
      ...g,
      target: g.kind === 'score'
        ? Math.round(g.target * scale / 100) * 100
        : Math.max(1, Math.round(g.target * scale)),
    })),
    starScores: base.starScores.map(s => Math.round(s * scale / 100) * 100),
    layout: [...base.layout],
    chapter: 'AI 极限突破 · 唯一解',
    tutorial: o.custom
      ? `自定义极限：${moves} 步 · 道具上限 ${itemQuota} · 目标强度 ×${scale}。AI 始终零道具纯推演，看它如何用 ${o.depth || 4} 层迭代反复重算破局。`
      : base.tutorial,
  };
}

