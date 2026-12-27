// ============================================================
// 糖果奇缘 · 纯本地多玩家档案存储（localStorage）
// ============================================================
import { ITEMS, LEVELS } from './config.js';

const KEY = 'candy_quest_save_v1';

function uid() {
  return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function defaultProfile(name, avatar) {
  return {
    id: uid(),
    name,
    avatar,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    unlockedLevel: 1,
    levels: {},
    items: { hammer: 2, shuffle: 2, moves: 1, wand: 1, broom: 0, swap: 1 },
    starCoins: 6,
    achievements: {},
    endless: { best: 0, runs: [] },
    timed: { best: 0, runs: [] },
    daily: {},
    turing: {},
    limit: {},
    forged: { solved: 0, seeds: [] },
    stats: {
      iceBroken: 0, snowCleared: 0, chainCleared: 0, stoneBroken: 0,
      poisonCleared: 0, bubblesPopped: 0, giftsOpened: 0, teleports: 0, stormsUsed: 0,
      rainbowCreated: 0, totalScore: 0, maxCombo: 0, deepAutoWins: 0,
    },
    settings: { sfx: true, music: true, vibration: true, animProfile: 'silky' },
    assistEnabled: false,
    assistEverUsed: false,
  };
}

export class SaveStore {
  constructor() {
    this.data = this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return { version: 1, activeProfileId: null, assistUnlocked: false, profiles: [] };
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.profiles)) throw new Error('bad save');
      // 补齐字段，兼容旧存档
      parsed.profiles = parsed.profiles.map(p => ({
        ...defaultProfile(p.name || '玩家', p.avatar || '🐻'),
        ...p,
        items: { ...defaultProfile('', '').items, ...(p.items || {}) },
        settings: { sfx: true, music: true, vibration: true, animProfile: 'silky', ...(p.settings || {}) },
        stats: { ...defaultProfile('', '').stats, ...(p.stats || {}) },
        levels: p.levels || {},
        achievements: p.achievements || {},
        endless: { best: 0, runs: [], ...(p.endless || {}) },
        timed: { best: 0, runs: [], ...(p.timed || {}) },
        daily: p.daily || {},
        turing: p.turing || {},
        limit: p.limit || {},
        forged: { solved: 0, seeds: [], ...(p.forged || {}) },
      }));
      if (!parsed.profiles.some(p => p.id === parsed.activeProfileId)) {
        parsed.activeProfileId = parsed.profiles[0]?.id || null;
      }
      parsed.assistUnlocked = !!parsed.assistUnlocked;
      return parsed;
    } catch {
      return { version: 1, activeProfileId: null, assistUnlocked: false, profiles: [] };
    }
  }

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); }
    catch { /* 隐私模式下静默退化为内存存档 */ }
  }

  get profiles() { return this.data.profiles; }
  get activeProfile() {
    return this.data.profiles.find(p => p.id === this.data.activeProfileId) || null;
  }
  get assistUnlocked() { return this.data.assistUnlocked; }

  setActive(id) {
    if (this.data.profiles.some(p => p.id === id)) {
      this.data.activeProfileId = id;
      this.save();
    }
  }

  createProfile(name, avatar) {
    const clean = (name || '').trim().slice(0, 12) || `玩家${this.profiles.length + 1}`;
    const p = defaultProfile(clean, avatar || '🐻');
    this.data.profiles.push(p);
    this.data.activeProfileId = p.id;
    this.save();
    return p;
  }

  deleteProfile(id) {
    this.data.profiles = this.data.profiles.filter(p => p.id !== id);
    if (this.data.activeProfileId === id) {
      this.data.activeProfileId = this.data.profiles[0]?.id || null;
    }
    this.save();
  }

  updateProfile(id, fn) {
    const p = this.data.profiles.find(x => x.id === id);
    if (!p) return null;
    fn(p);
    p.updatedAt = Date.now();
    this.save();
    return p;
  }

  totalStars(p) {
    return Object.values(p.levels || {}).reduce((s, r) => s + (r.stars || 0), 0);
  }

  clearedCount(p) {
    return Object.values(p.levels || {}).filter(r => r.cleared).length;
  }

  threeStarCount(p) {
    return Object.values(p.levels || {}).filter(r => r.stars >= 3).length;
  }

  setSetting(key, val) {
    const p = this.activeProfile;
    if (!p) return;
    p.settings[key] = val;
    this.save();
  }

  buyItem(itemId) {
    const p = this.activeProfile;
    const item = ITEMS[itemId];
    if (!p || !item || p.starCoins < item.price) return false;
    p.starCoins -= item.price;
    p.items[itemId] = (p.items[itemId] || 0) + 1;
    this.save();
    return true;
  }

  // 通关结算：更新关卡记录、发放奖励与成就
  recordWin(profileId, levelId, { score, stars, movesLeft, assistUsed, noItem, engine }) {
    const p = this.data.profiles.find(x => x.id === profileId);
    if (!p) return { rewards: [], newAchievements: [] };
    const prev = p.levels[levelId] || { stars: 0, bestScore: 0, bestMovesLeft: 0, cleared: false, assistUsed: false };
    const firstClear = !prev.cleared;
    const deltaStars = Math.max(0, stars - (prev.stars || 0));
    const rewards = [];

    const coins = deltaStars * 2 + (firstClear ? 5 : 0);
    p.starCoins += coins;
    if (coins > 0) rewards.push(`⭐ 星币 +${coins}`);
    if (firstClear) {
      p.items.hammer++; p.items.shuffle++;
      rewards.push('🔨 糖果锤 +1', '🌀 魔法洗牌 +1');
    }
    if (stars >= 3 && (!prev.stars || prev.stars < 3)) {
      p.items.moves++;
      rewards.push('⏳ 时间沙漏 +1');
    }
    if (firstClear && levelId % 3 === 0) {
      p.items.wand++;
      rewards.push('🪄 彩虹魔杖 +1');
    }

    p.levels[levelId] = {
      stars: Math.max(prev.stars || 0, stars),
      bestScore: Math.max(prev.bestScore || 0, score),
      bestMovesLeft: Math.max(prev.bestMovesLeft || 0, movesLeft),
      cleared: true,
      // 一旦使用辅助，永久标记该关成绩带辅助状态；未使用辅助的成绩不会被辅助覆盖
      assistUsed: (prev.assistUsed || false) || !!assistUsed,
    };
    p.unlockedLevel = Math.min(LEVELS.length, Math.max(p.unlockedLevel, levelId + 1));

    if (engine) {
      p.stats.iceBroken += engine.stats.iceBroken;
      p.stats.snowCleared += engine.stats.snowCleared;
      p.stats.chainCleared += engine.stats.chainCleared;
      p.stats.stoneBroken += engine.stats.stoneBroken;
      p.stats.poisonCleared += engine.stats.poisonCleared || 0;
      p.stats.bubblesPopped += engine.stats.bubblesPopped || 0;
      p.stats.giftsOpened += engine.stats.giftsOpened || 0;
      p.stats.teleports += engine.stats.teleports || 0;
      p.stats.stormsUsed += engine.stats.stormsUsed || 0;
      p.stats.rainbowCreated += engine.stats.rainbowCreated;
      p.stats.totalScore += score;
      p.stats.maxCombo = Math.max(p.stats.maxCombo, engine.stats.maxCombo);
    }
    if (assistUsed) p.assistEverUsed = true;

    const newAchievements = this.checkAchievements(p, {
      noItem, engine, levelId,
      movesUsed: Math.max(0, (engine.level.moves || 0) - movesLeft),
    });
    this.save();
    return { rewards, newAchievements };
  }

  // 无尽挑战成绩记录：保留本地前 5 名
  recordEndless(profileId, score) {
    const p = this.data.profiles.find(x => x.id === profileId);
    if (!p) return { rank: 0, isBest: false, top: [] };
    p.endless = p.endless || { best: 0, runs: [] };
    const isBest = score > (p.endless.best || 0);
    p.endless.best = Math.max(p.endless.best || 0, score);
    const entry = { score, at: Date.now() };
    const runs = [...(p.endless.runs || []), entry]
      .sort((a, b) => b.score - a.score).slice(0, 5);
    p.endless.runs = runs;
    const rank = runs.indexOf(entry) + 1;
    this.save();
    return { rank, isBest, top: runs };
  }

  // 限时冲刺成绩：保留本地前 5 名
  recordTimed(profileId, score) {
    const p = this.data.profiles.find(x => x.id === profileId);
    if (!p) return { rank: 0, isBest: false, top: [] };
    p.timed = p.timed || { best: 0, runs: [] };
    const isBest = score > (p.timed.best || 0);
    p.timed.best = Math.max(p.timed.best || 0, score);
    const entry = { score, at: Date.now() };
    const runs = [...(p.timed.runs || []), entry].sort((a, b) => b.score - a.score).slice(0, 5);
    p.timed.runs = runs;
    const rank = runs.indexOf(entry) + 1;
    this.save();
    return { rank, isBest, top: runs };
  }

  // 每日挑战：记录当天最佳分与星级
  recordDaily(profileId, dateKey, score, stars, assistUsed) {
    const p = this.data.profiles.find(x => x.id === profileId);
    if (!p) return { isBest: false, stars: 0 };
    p.daily = p.daily || {};
    const prev = p.daily[dateKey] || { score: 0, stars: 0, assistUsed: false };
    const isBest = score > (prev.score || 0);
    p.daily[dateKey] = {
      score: Math.max(prev.score || 0, score),
      stars: Math.max(prev.stars || 0, stars),
      assistUsed: (prev.assistUsed || false) || !!assistUsed,
    };
    if (score > 0) {
      p.starCoins += isBest ? 4 : 1;
    }
    this.save();
    return { isBest, stars: p.daily[dateKey].stars };
  }

  // 图灵试炼：与主线进度、星币、成就完全隔离，独立记录人类挑战与 AI 求解成绩
  recordTuringHuman(profileId, stage, { score = 0, win = false, stars = 0, movesLeft = 0 }, bucket = 'turing') {
    const p = this.data.profiles.find(x => x.id === profileId);
    if (!p) return null;
    p[bucket] = p[bucket] || {};
    const prev = p[bucket][stage] || {
      humanBest: 0, humanStars: 0, humanWins: 0, humanAttempts: 0,
      aiSolved: false, aiBest: 0, aiSteps: 0, aiNodes: 0,
    };
    p[bucket][stage] = {
      ...prev,
      humanBest: Math.max(prev.humanBest || 0, score),
      humanStars: Math.max(prev.humanStars || 0, stars),
      humanWins: (prev.humanWins || 0) + (win ? 1 : 0),
      humanAttempts: (prev.humanAttempts || 0) + 1,
      lastMovesLeft: movesLeft,
    };
    this.save();
    return p[bucket][stage];
  }

  recordTuringAi(profileId, stage, { score = 0, steps = 0, nodes = 0, summary = null }, bucket = 'turing') {
    const p = this.data.profiles.find(x => x.id === profileId);
    if (!p) return null;
    p[bucket] = p[bucket] || {};
    const prev = p[bucket][stage] || {
      humanBest: 0, humanStars: 0, humanWins: 0, humanAttempts: 0,
      aiSolved: false, aiBest: 0, aiSteps: 0, aiNodes: 0,
    };
    p[bucket][stage] = {
      ...prev,
      aiSolved: true,
      aiBest: Math.max(prev.aiBest || 0, score),
      aiSteps: steps,
      aiNodes: nodes,
      aiMethods: summary?.methods || [],
      aiIterations: summary?.totalIterations || 0,
      aiRollbacks: summary?.totalRollbacks || 0,
      aiUniqueSteps: summary?.uniqueSteps || 0,
      aiAt: Date.now(),
    };
    this.save();
    return p[bucket][stage];
  }

  checkAchievements(p, ctx = {}) {
    const unlocked = [];
    const grant = id => {
      if (!p.achievements[id]) { p.achievements[id] = Date.now(); unlocked.push(id); }
    };
    if (this.clearedCount(p) >= 1) grant('first_clear');
    if ((ctx.engine?.stats.maxCombo || 0) >= 5 || p.stats.maxCombo >= 5) grant('combo5');
    if (p.stats.iceBroken >= 100) grant('ice100');
    if (p.stats.rainbowCreated >= 10) grant('rainbow10');
    if (this.totalStars(p) >= 30) grant('star30');
    if (this.clearedCount(p) >= 10) grant('level10');
    if (this.threeStarCount(p) >= 5) grant('five3star');
    if (ctx.noItem && ctx.levelId >= 1) grant('noItem');
    if ((p.endless?.best || 0) >= 15000) grant('endless15k');
    if (ctx.movesUsed > 0 && ctx.movesUsed <= 10 && ctx.levelId >= 1) grant('speedrun');
    const obstacles = p.stats.iceBroken + p.stats.snowCleared + p.stats.chainCleared + p.stats.stoneBroken;
    if (obstacles >= 200) grant('obstacle200');
    if (LEVELS.every(l => (p.levels[l.id]?.stars || 0) >= 3)) grant('all3star');
    if (p.stats.poisonCleared >= 30 || (ctx.engine?.stats.poisonCleared || 0) >= 30) grant('poison30');
    if (p.stats.giftsOpened >= 10 || (ctx.engine?.stats.giftsOpened || 0) >= 10) grant('gift10');
    if (p.stats.stormsUsed >= 5 || (ctx.engine?.stats.stormsUsed || 0) >= 5) grant('storm5');
    if ((p.timed?.best || 0) >= 15000) grant('timed15k');
    if (Object.values(p.limit || {}).some(r => r?.aiSolved)) grant('ai_breaker');
    if ((p.forged?.solved || 0) >= 1) grant('forged_master');
    if ((p.stats?.deepAutoWins || 0) >= 1) grant('deep_auto');
    if ((ctx.engine?.stats.maxCombo || 0) >= 8 || p.stats.maxCombo >= 8) grant('combo8');
    if ((ctx.engine?.score || 0) >= 50000 || (p.endless?.best || 0) >= 50000 || (p.timed?.best || 0) >= 50000) grant('score50k');
    if ((p.forged?.solved || 0) >= 3) grant('forge3');
    return unlocked;
  }

  unlockAssist() {
    const was = this.data.assistUnlocked;
    this.data.assistUnlocked = true;
    this.save();
    return !was;
  }

  setAssistEnabled(on) {
    const p = this.activeProfile;
    if (!p) return;
    p.assistEnabled = !!on;
    this.save();
  }
}
