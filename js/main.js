// ============================================================
// 糖果奇缘 · 主控制器
// ============================================================
import { LEVELS, ITEMS, SPECIAL, ENDLESS, TIMED, TURING, LIMIT, ANIM_PROFILES, makeEndlessLevel, makeTimedLevel, makeDailyLevel, makeTuringLevel, makeLimitLevel, todayKey } from './config.js';
import { BoardEngine } from './board.js';
import { AudioEngine } from './audio.js';
import { Effects } from './effects.js';
import { BoardRenderer } from './renderer.js';
import { SaveStore } from './storage.js';
import { UI } from './ui.js';
import { AssistTrigger } from './cheats.js';
import { AutoPlayer, cloneEngine, makeRng, describeAction } from './autoplay.js';
import { TuringSolver, ExtremeSolver, HyperSolver, summarizeTuringRun, summarizeExtremeRun } from './turing-ai.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

class GameApp {
  constructor() {
    this.store = new SaveStore();
    this.audio = new AudioEngine();
    this.effects = new Effects();
    this.renderer = new BoardRenderer(document.getElementById('boardCanvas'), this.effects);
    this.engine = null;
    this.levelId = 1;
    this.busy = false;
    this.paused = false;
    this.armedItem = null;
    this.selected = null;
    this.pointer = null;
    this.usedItemsThisLevel = false;
    this.idleTimer = null;
    this.lastWarnMoves = 99;
    this.endlessMode = false;
    this.endlessMilestone = ENDLESS.milestoneStep;
    this.mode = 'level';
    this.timeLeft = 0;
    this.timerInterval = null;
    this.timedMilestone = TIMED.milestoneStep;
    this.armedSwapFrom = null;
    this._wasEnergyReady = false;
    this.auto = {
      running: false, paused: false, speed: 2,
      useItems: true, chain: false, deep: true,
      steps: 0, retries: 0, detail: '',
      timer: null, chainTimer: null,
    };
    this.turing = {
      active: false, kind: 'turing', stage: 0, attempt: 0,
      replay: false, speed: 0.5, paused: false,
      records: [], humanResult: null, token: 0,
      timer: null, stepResolve: null, stepRunning: false,
      options: { ...LIMIT.defaultOptions },
    };

    this.ui = new UI(this.store, {
      onSelectProfile: id => this.selectProfile(id),
      onCreateProfile: (name, avatar) => this.createProfile(name, avatar),
      onDeleteProfile: (id, confirm) => this.deleteProfile(id, confirm),
      onSelectLevel: id => this.startLevel(id),
      onBackToMap: () => this.backToMap(),
      onRetry: () => {
        if (this.mode === 'turing') {
          return this.turing.kind === 'limit'
            ? this.startLimit(this.turing.stage, false, this.turing.attempt, this.turing.levelOverrides)
            : this.startTuring(this.turing.stage, false, this.turing.attempt);
        }
        if (this.mode === 'endless') return this.startEndless();
        if (this.mode === 'timed') return this.startTimed();
        if (this.mode === 'daily') return this.startDaily();
        return this.startLevel(this.levelId, true);
      },
      onNextLevel: () => this.startLevel(Math.min(LEVELS.length, this.levelId + 1)),
      onStartTuring: (stage, replay) => this.startTuring(stage, replay),
      onStartLimit: (stage, replay, overrides) => this.startLimit(stage, replay, 0, overrides),
      onStartForged: (index, replay) => this.startLimit(0, replay, 0, {
        ...this.turing.options, randomMap: true, mapIndex: index, custom: false,
      }),
      onOpenLimitCustom: () => this.ui.showLimitCustom(this.turing.options),
      onSaveLimitOptions: (opts, start) => this.saveLimitOptions(opts, start),
      onReplaySpeed: v => this.setReplaySpeed(v),
      onReplayPause: () => this.toggleReplayPause(),
      onReplaySkip: () => this.skipTuringReplay(),
      onReplayStep: () => this.replayStepNext(),
      onReplayToggleTrace: () => this.toggleReplayTrace(),
      onResume: () => { this.paused = false; this.resetIdle(); },
      onToggleSetting: (k, v) => this.toggleSetting(k, v),
      onItemClick: id => this.onItemClick(id),
      onOpenAssist: () => this.openAssistPanel(),
      onToggleAssist: on => this.toggleAssist(on),
      onAssistItems: () => this.assistFillItems(),
      onAssistMoves: () => this.assistAddMoves(),
      onAssistJump: id => this.assistJump(id),
      onOpenEndless: () => this.openEndless(),
      onStartEndless: () => this.startEndless(),
      onStartTimed: () => this.startTimed(),
      onStartDaily: () => this.startDaily(),
      onAutoControl: cmd => this.autoControl(cmd),
      onAutoOption: (k, v) => this.setAutoOption(k, v),
      onGameResize: () => this.renderer.resize(),
      onSound: name => this.audio.play(name),
    });

    new AssistTrigger(source => this.onAssistUnlocked(source)).bindLogo(document.getElementById('logoHit'));
    this.buildDecor();
    this.bindEvents();
    this.syncAudioSettings();
    this.syncAnimProfile();
    this.ui.updateSoundButtons();
    this.ui.renderProfiles();
    this.ui.showScreen('profiles');
  }

  // ---------- 初始化 ----------
  buildDecor() {
    const root = document.getElementById('bgDecor');
    const colors = ['#ff9bb0', '#ffd166', '#a8f0c6', '#a8e8ff', '#dbc4ff', '#ffb36b'];
    for (let i = 0; i < 7; i++) {
      const b = document.createElement('div');
      b.className = 'bg-blob';
      b.style.cssText = `width:${120 + i * 35}px;height:${120 + i * 35}px;left:${(i * 17) % 90}%;top:${(i * 23) % 80}%;background:${colors[i % colors.length]};animation-delay:${i * -2}s`;
      root.appendChild(b);
    }
    for (let i = 0; i < 10; i++) {
      const g = document.createElement('div');
      g.className = 'bg-gem';
      const sz = 26 + (i % 4) * 14;
      g.style.cssText = `width:${sz}px;height:${sz}px;left:${(i * 11 + 5) % 94}%;top:${(i * 13 + 8) % 92}%;background:${colors[i % colors.length]};animation-delay:${i * -1.7}s;animation-duration:${15 + i}s`;
      root.appendChild(g);
    }
  }

  bindEvents() {
    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    document.getElementById('btnNewProfile').onclick = () => { this.audio.play('click'); this.ui.showNewProfileModal(); };
    document.getElementById('btnMapBack').onclick = () => { this.audio.play('click'); this.ui.renderProfiles(); this.ui.showScreen('profiles'); };
    document.getElementById('btnSwitchProfile').onclick = () => { this.audio.play('click'); this.ui.renderProfiles(); this.ui.showScreen('profiles'); };
    document.getElementById('btnEndless').onclick = () => { this.audio.play('click'); this.ui.showEndlessBoard(); };
    document.getElementById('btnTuring').onclick = () => { this.audio.play('click'); this.ui.showTuringBoard(); };
    document.getElementById('btnLimit').onclick = () => { this.audio.play('click'); this.ui.showLimitBoard(); };
    document.getElementById('btnTimed').onclick = () => { this.audio.play('click'); this.ui.showTimedBoard(); };
    document.getElementById('btnDaily').onclick = () => { this.audio.play('click'); this.ui.showDailyBoard(todayKey(), this.store.activeProfile?.daily?.[todayKey()], makeDailyLevel()); };
    document.getElementById('btnGuide').onclick = () => { this.audio.play('click'); this.ui.showGuide(); };
    document.getElementById('btnStorm').onclick = () => this.triggerStorm();
    document.getElementById('btnShop').onclick = () => { this.audio.play('click'); this.ui.showShop(); };
    document.getElementById('btnAchievements').onclick = () => { this.audio.play('click'); this.ui.showAchievements(); };
    document.getElementById('btnAutoPause').onclick = () => this.autoControl('pause');
    document.getElementById('btnAutoStop').onclick = () => this.autoControl('stop');
    document.getElementById('btnGameBack').onclick = () => { this.audio.play('click'); this.backToMap(); };
    document.getElementById('btnGameMenu').onclick = () => {
      if (this.busy || !this.engine) return;
      this.audio.play('click');
      this.paused = true;
      this.ui.showPause(this.store.activeProfile);
    };
    document.getElementById('btnHint').onclick = () => this.showHint();
    document.getElementById('btnRestart').onclick = () => {
      this.audio.play('click');
      if (this.mode === 'turing') this.retryTuringChallenge();
      else this.startLevel(this.levelId, true);
    };
    document.getElementById('btnTuringRestart').onclick = () => {
      this.audio.play('click');
      this.retryTuringChallenge();
    };
    document.getElementById('btnTuringAI').onclick = () => {
      this.audio.play('click');
      this.turing.humanResult = null;
      this.startTuringReplay();
    };
    document.querySelectorAll('[data-replay-speed]').forEach(b => b.onclick = () => {
      this.audio.play('click');
      this.setReplaySpeed(Number(b.dataset.replaySpeed));
    });
    document.getElementById('btnReplayStep').onclick = () => this.replayStepNext();
    document.getElementById('btnReplayTrace').onclick = () => this.toggleReplayTrace();
    document.getElementById('btnReplayCustom').onclick = () => { this.audio.play('click'); this.ui.showLimitCustom(this.turing.options); };
    document.getElementById('btnReplayPause').onclick = () => this.toggleReplayPause();
    document.getElementById('btnReplaySkip').onclick = () => this.skipTuringReplay();
    document.getElementById('btnAiSideFold').onclick = () => { this.audio.play('click'); this.ui.toggleAiSide(); };
    document.getElementById('btnAiSideOpen').onclick = () => { this.audio.play('click'); this.ui.toggleAiSide(false); };
    ['btnGlobalSound', 'btnMapSound', 'btnGameSound'].forEach(id => {
      document.getElementById(id).onclick = () => this.toggleQuickSound();
    });
    window.addEventListener('resize', () => { this.renderer.resize(); this.ui.syncAiSide(); });
    window.addEventListener('keydown', e => this.onShortcut(e));
    this.bindBoardInput();
  }

  onShortcut(e) {
    if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'TEXTAREA') return;
    if (document.querySelector('.modal-backdrop')) return;
    const k = e.key.toLowerCase();
    const turing = this.mode === 'turing';
    if (k === 'h' && !turing) this.showHint();
    else if (k === 'r' && !e.repeat) {
      this.audio.play('click');
      this.ui.cb.onRetry();
    } else if (k === 'escape' && this.engine && !this.busy && !this.turing.replay) {
      this.audio.play('click');
      this.paused = true;
      this.ui.showPause(this.store.activeProfile);
    } else if (k === 'e' && !e.repeat && !turing && this.engine?.canStorm()) {
      this.triggerStorm();
    } else if (e.shiftKey && k === 'a' && this.store.assistUnlocked && !e.repeat && !turing) {
      this.autoControl(this.auto.running ? 'stop' : 'start');
    } else if (e.code === 'Space' && this.auto.running) {
      e.preventDefault();
      this.autoControl('pause');
    } else if (e.code === 'Space' && this.turing.replay) {
      e.preventDefault();
      this.toggleReplayPause();
    } else if ((e.code === 'ArrowRight' || k === '.') && this.turing.replay) {
      e.preventDefault();
      this.replayStepNext();
    } else if (k === 't' && this.turing.replay) {
      this.toggleReplayTrace();
    }
  }

  // ---------- 玩家档案 ----------
  syncAudioSettings() {
    const p = this.store.activeProfile;
    this.audio.setSfx(p ? p.settings.sfx : true);
    this.audio.setMusic(p ? p.settings.music : true);
  }

  syncAnimProfile() {
    const name = this.store.activeProfile?.settings?.animProfile || 'silky';
    this.renderer.setAnimProfile(name);
  }

  toggleSetting(key, val) {
    this.store.setSetting(key, val);
    this.syncAudioSettings();
    if (key === 'animProfile') {
      this.syncAnimProfile();
      this.ui.toast(`🎞️ 动画节奏已切换为「${ANIM_PROFILES[val]?.name || '丝滑'}」`, 'gold');
    }
    this.ui.updateSoundButtons();
  }

  toggleQuickSound() {
    this.audio.unlock();
    const p = this.store.activeProfile;
    const next = p ? !p.settings.sfx : true;
    this.store.setSetting('sfx', next);
    this.store.setSetting('music', next);
    this.syncAudioSettings();
    this.ui.updateSoundButtons();
    this.audio.play('click');
    this.ui.toast(next ? '🔊 音效已开启' : '🔇 音效已关闭');
  }

  selectProfile(id) {
    this.audio.unlock(); this.audio.play('click');
    this.store.setActive(id);
    this.loadLimitOptions();
    this.syncAudioSettings();
    this.syncAnimProfile();
    this.ui.updateSoundButtons();
    this.ui.renderMap();
    this.ui.showScreen('map');
  }

  createProfile(name, avatar) {
    this.audio.unlock(); this.audio.play('star');
    const p = this.store.createProfile(name, avatar);
    this.loadLimitOptions();
    this.syncAudioSettings();
    this.syncAnimProfile();
    this.ui.updateSoundButtons();
    this.ui.renderMap();
    this.ui.showScreen('map');
    this.ui.toast(`欢迎，${p.name}！🍬`, 'gold');
  }

  deleteProfile(id, confirm = false) {
    const p = this.store.profiles.find(x => x.id === id);
    if (!p) return;
    if (!confirm) { this.audio.play('click'); this.ui.showDeleteConfirm(p); return; }
    this.store.deleteProfile(id);
    this.audio.play('click');
    this.syncAudioSettings();
    this.ui.updateSoundButtons();
    this.ui.renderProfiles();
    this.ui.toast('档案已删除');
  }

  // ---------- 关卡流程 ----------
  backToMap() {
    this.stopAuto(false);
    this.clearTimer();
    this.endlessMode = false;
    this.mode = 'level';
    this.turing.token++;
    this.turing.active = false;
    this.turing.replay = false;
    if (this.turing.stepResolve) { this.turing.stepResolve(); this.turing.stepResolve = null; }
    this.turing.stepRunning = false;
    clearTimeout(this.turing.timer);
    this.turing.timer = null;
    this.renderer.setTrajectory(null);
    this.ui.updateReplayBar(null);
    this.ui.hideTuringNarration();
    this.renderer.setSpeed(1);
    this.armedSwapFrom = null;
    this.busy = false; this.paused = false; this.engine = null;
    this.clearIdle();
    this.effects.clear();
    this.ui.renderMap();
    this.ui.updateSoundButtons();
    this.ui.showScreen('map');
  }

  async startLevel(id, skipIntro = false) {
    if (this.auto.running && !this.auto.chain) this.stopAuto(false);
    const level = LEVELS.find(l => l.id === id);
    if (!level) return;
    this.endlessMode = false;
    this.mode = 'level';
    this.levelId = id;
    await this.beginSession(level, skipIntro);
  }

  startEndless() {
    if (this.auto.running && !this.auto.chain) this.stopAuto(false);
    this.endlessMode = true;
    this.mode = 'endless';
    this.levelId = 0;
    this.endlessMilestone = ENDLESS.milestoneStep;
    this.ui._endlessMilestone = this.endlessMilestone;
    this.audio.unlock();
    return this.beginSession(makeEndlessLevel(), true);
  }

  startTimed() {
    if (this.auto.running && !this.auto.chain) this.stopAuto(false);
    this.endlessMode = false;
    this.mode = 'timed';
    this.levelId = 0;
    this.timedMilestone = TIMED.milestoneStep;
    this.ui._timedMilestone = this.timedMilestone;
    this.audio.unlock();
    return this.beginSession(makeTimedLevel(), true);
  }

  startDaily() {
    if (this.auto.running && !this.auto.chain) this.stopAuto(false);
    this.endlessMode = false;
    this.mode = 'daily';
    this.levelId = 0;
    this.audio.unlock();
    return this.beginSession(makeDailyLevel(todayKey()), true);
  }

  // ---------- 图灵试炼 / AI 极限突破：共享回放基础设施 ----------
  loadLimitOptions() {
    const saved = this.store.activeProfile?.settings?.limitOptions;
    this.turing.options = { ...LIMIT.defaultOptions, ...(saved || {}) };
  }

  saveLimitOptions(opts, start) {
    this.turing.options = { ...this.turing.options, ...opts };
    const p = this.store.activeProfile;
    if (p) {
      p.settings = p.settings || {};
      p.settings.limitOptions = { ...this.turing.options };
      this.store.save();
    }
    if (start) this.startLimit(this.turing.stage, true, this.turing.attempt, { ...this.turing.options, custom: true });
  }

  replayBarState() {
    const isLimit = this.turing.kind === 'limit';
    return {
      active: this.turing.replay,
      kind: this.turing.kind,
      speed: this.turing.speed,
      paused: this.turing.paused,
      showTrajectory: this.turing.options.showTrajectory,
      stepMode: this.turing.options.stepMode,
      thinkMs: this.turing.options.thinkMs,
    };
  }

  async startTuring(stage, replay = false, attempt = 0) {
    const level = makeTuringLevel(stage, attempt);
    if (!level) return;
    if (this.auto.running && !this.auto.chain) this.stopAuto(false);
    this.clearTimer();
    this.endlessMode = false;
    this.mode = 'turing';
    this.levelId = 0;
    this.turing.token++;
    const token = this.turing.token;
    this.turing.active = true;
    this.turing.kind = 'turing';
    this.turing.levelOverrides = null;
    this.turing.stage = stage;
    this.turing.attempt = attempt;
    this.turing.replay = !!replay;
    this.turing.paused = false;
    this.turing.speed = 0.5;
    this.turing.records = [];
    this.turing.stepResolve = null;
    this.turing.stepRunning = false;
    if (!replay && !this.turing.humanResult) this.turing.humanResult = null;
    clearTimeout(this.turing.timer);
    this.renderer.setTrajectory(null);
    const aiSide = this.ui.el('aiSide');
    aiSide?.classList.remove('folded');
    aiSide?.classList.toggle('compact', window.innerWidth < 900);
    this.ui.hideTuringNarration();
    this.ui.updateReplayBar(null);
    this.audio.unlock();
    await this.beginSession(level, true);
    if (token !== this.turing.token) return;
    this.ui.updateReplayBar(this.replayBarState());
    if (replay) {
      this.ui.showTip('🎬 AI 慢动作破局：逐步展示推演理由与所用方法', 2200);
      this.scheduleTuringReplayStep(650);
    } else {
      const rec = this.store.activeProfile?.turing?.[stage];
      this.ui.showTip(`🤖 第 ${stage + 1} 关 · 零道具 ${level.moves} 步${rec?.aiSolved ? ` · AI 已求解 ${rec.aiBest} 分` : ''} · 过不去时 AI 会自动慢动作演示`, 4800);
    }
  }

  // AI 极限突破：零道具、唯一突破口、迭代加深 + 回退重算
  async startLimit(stage, replay = false, attempt = 0, overrides = null) {
    // 会话级覆盖同步到运行时选项（不直接写回档案，除非用户点保存设置）
    if (overrides) this.turing.options = { ...this.turing.options, ...overrides };
    const opts = this.turing.options;
    // 非自定义模式沿用关卡标定的步数与目标，回放/算力选项不影响关卡数值
    const isCustom = !!overrides?.custom;
    const levelOpts = isCustom
      ? { ...opts, custom: true }
      : { depth: opts.depth, rounds: opts.rounds, beam: opts.beam,
          ...(opts.randomMap ? { randomMap: true, mapIndex: opts.mapIndex } : {}) };
    const level = makeLimitLevel(stage, attempt, levelOpts);
    if (!level) return;
    if (this.auto.running && !this.auto.chain) this.stopAuto(false);
    this.clearTimer();
    this.endlessMode = false;
    this.mode = 'turing';
    this.levelId = 0;
    this.turing.token++;
    const token = this.turing.token;
    this.turing.active = true;
    this.turing.kind = 'limit';
    this.turing.levelOverrides = overrides || null;
    this.turing.stage = stage;
    this.turing.attempt = attempt;
    this.turing.replay = !!replay;
    this.turing.paused = false;
    this.turing.speed = Number(opts.speed) || 0.1;
    this.turing.records = [];
    this.turing.stepResolve = null;
    this.turing.stepRunning = false;
    clearTimeout(this.turing.timer);
    this.renderer.setTrajectory(null);
    const aiSide = this.ui.el('aiSide');
    aiSide?.classList.remove('folded');
    aiSide?.classList.toggle('compact', window.innerWidth < 900);
    this.ui.hideTuringNarration();
    this.ui.updateReplayBar(null);
    this.audio.unlock();
    await this.beginSession(level, true);
    if (token !== this.turing.token) return;
    this.ui.updateReplayBar(this.replayBarState());
    if (level.forged) {
      const c = level.calibration || {};
      this.ui.showTip(`🎲 随机极难「${level.name}」· 提示/贪心/浅前瞻 0 通关 · AI 已标定真解 ${c.aiScore || 0} 分`, 4200);
    } else if (replay) {
      this.ui.showTip(`🔥 AI 极限超慢分镜 · ${this.turing.speed}× · ${opts.depth} 层迭代加深 · 可点 ▶| 逐帧推进`, 2800);
    } else {
      const rec = this.store.activeProfile?.limit?.[stage];
      this.ui.showTip(`🔥 极限 ${stage + 1} · 零道具 ${level.moves} 步 · 人类过不去时 AI 将反复重算并超慢演示${rec?.aiSolved ? ` · AI 已破局 ${rec.aiBest} 分` : ''}`, 4800);
    }
    if (replay) this.scheduleTuringReplayStep(700);
  }

  retryTuringChallenge() {
    if (this.turing.kind === 'limit') {
      return this.startLimit(this.turing.stage, false, this.turing.attempt, this.turing.levelOverrides);
    }
    return this.startTuring(this.turing.stage, false, this.turing.attempt);
  }

  // 人类失败或主动点击后，从同一棋盘种子启动 AI 慢动作演示
  startTuringReplay() {
    if (this.turing.kind === 'limit') {
      return this.startLimit(this.turing.stage, true, this.turing.attempt, this.turing.levelOverrides);
    }
    return this.startTuring(this.turing.stage, true, this.turing.attempt);
  }

  scheduleTuringReplayStep(ms) {
    clearTimeout(this.turing.timer);
    if (!this.turing.replay || this.turing.paused || this.turing.options.stepMode) return;
    this.turing.timer = setTimeout(() => this.turingReplayStep(), ms);
  }

  // 超慢分镜时钟：支持暂停、逐帧单步
  async waitReplayBeats(ms, token) {
    if (this.turing.options.stepMode) {
      return new Promise(resolve => {
        this.turing.stepResolve = () => { this.turing.stepResolve = null; resolve(); };
      });
    }
    let left = ms;
    while (left > 0) {
      await sleep(100);
      if (token !== this.turing.token || !this.turing.replay) return;
      if (!this.turing.paused) left -= 100;
    }
  }

  replayStepNext() {
    if (!this.turing.replay) return;
    if (this.turing.stepResolve) { const fn = this.turing.stepResolve; fn(); return; }
    if (this.turing.stepRunning) return;
    if (this.turing.paused) this.toggleReplayPause();
    else this.turingReplayStep();
  }

  async turingReplayStep() {
    if (!this.turing.replay || this.turing.paused || this.turing.stepRunning) return;
    if (!this.engine || this.engine.status() !== 'playing' || this.busy || this.paused) {
      this.scheduleTuringReplayStep(130);
      return;
    }
    this.turing.stepRunning = true;
    try {
      if (this.turing.kind === 'limit') return await this.limitReplayStep();
      return await this.turingStandardStep();
    } finally {
      this.turing.stepRunning = false;
    }
  }

  async turingStandardStep() {
    const token = this.turing.token;
    let analysis = null;
    try {
      analysis = new TuringSolver(this.engine, { depth: 3, beam: 10, budgetMs: 900, verify: true }).analyze();
    } catch (err) {
      console.error('[turing-ai]', err);
      this.stopTuringReplay(false);
      this.ui.toast('AI 求解遇到异常');
      return;
    }
    if (!analysis) { this.scheduleTuringReplayStep(200); return; }

    // 先展示推演结论与高亮目标格，慢放停顿留足阅读解说的时间
    this.ui.renderTuringNarration(analysis, true);
    this.renderer.setHint(analysis.action.kind === 'swap' ? { a: analysis.action.a, b: analysis.action.b } : null, 'auto');
    await this.waitReplayBeats(Math.max(450, 950 / this.turing.speed), token);
    if (token !== this.turing.token || !this.turing.replay) return;

    this.ui.renderTuringNarration(analysis, false);
    this.turing.records.push({ step: this.turing.records.length + 1, explanation: analysis.explanation });
    // 落子动画按倍速放慢，0.05× 时以 0.12× 下限演出，既看得清单颗糖果移动又不会卡住整局
    this.renderer.setSpeed(Math.max(0.12, this.turing.speed));
    this.renderer.setHint(null);
    if (analysis.action.kind === 'storm') {
      this.busy = true;
      this.clearIdle();
      this.audio.play('storm');
      this.vibrate([40, 60, 40]);
      await this.playPhases(this.engine.useStorm());
    } else {
      await this.attemptSwap(analysis.action.a, analysis.action.b);
    }
    if (token !== this.turing.token || !this.turing.replay) return;
    if (this.engine && this.engine.status() === 'playing') {
      this.scheduleTuringReplayStep(Math.max(120, 280 / this.turing.speed));
    }
  }

  // AI 极限分镜：① 逐镜头播放反复计算 → ② 定格唯一突破口与轨迹 → ③ 超慢执行落子
  async limitReplayStep() {
    const token = this.turing.token;
    const opts = this.turing.options;
    let analysis = null;
    try {
      analysis = new HyperSolver(this.engine, {
        minDepth: Math.max(2, opts.depth - 2),
        maxDepth: opts.depth, rounds: opts.rounds, beam: opts.beam,
        budgetMs: Math.max(1800, 400 * opts.depth + 200 * opts.rounds),
      }).analyze();
    } catch (err) {
      console.error('[limit-ai]', err);
      this.stopTuringReplay(false);
      this.ui.toast('AI 极限求解遇到异常');
      return;
    }
    if (!analysis) { this.scheduleTuringReplayStep(200); return; }

    const log = analysis.computationLog || [];
    this.turing.lastTrajectory = analysis.trajectory;
    if (opts.showTrajectory) this.renderer.setTrajectory({ ...analysis.trajectory, show: true });
    this.renderer.setHint(analysis.action.kind === 'swap' ? { a: analysis.action.a, b: analysis.action.b } : null, 'auto');
    this.ui.renderTuringNarration(analysis, true, opts);

    // 计算镜头：把每一轮加深、回退与反事实检验逐一慢放出来
    for (let i = 0; i < log.length; i++) {
      if (opts.showComputation) this.ui.renderComputeLog(analysis, i, opts);
      const beat = Math.min(6000, Math.max(280, (opts.thinkMs || 1200) / Math.max(0.1, this.turing.speed * 2)));
      await this.waitReplayBeats(beat, token);
      if (token !== this.turing.token || !this.turing.replay) return;
    }
    this.ui.renderTuringNarration(analysis, false, opts);
    if (opts.showComputation) this.ui.renderComputeLog(analysis, log.length - 1, opts);
    this.turing.records.push({
      step: this.turing.records.length + 1,
      explanation: analysis.explanation,
      iterations: analysis.iterations,
      rollbacks: analysis.rollbacks,
      uniqueBreakthrough: analysis.uniqueBreakthrough,
      totalNodes: analysis.totalNodes,
      computationLog: log,
    });
    await this.waitReplayBeats(Math.min(5000, Math.max(350, 1400 / this.turing.speed)), token);
    if (token !== this.turing.token || !this.turing.replay) return;

    // 落子动画按倍速放慢，0.05× 时以 0.12× 下限演出，既看得清单颗糖果移动又不会卡住整局
    this.renderer.setSpeed(Math.max(0.12, this.turing.speed));
    this.renderer.setHint(null);
    if (analysis.action.kind === 'storm') {
      this.busy = true;
      this.clearIdle();
      this.audio.play('storm');
      this.vibrate([40, 60, 40]);
      await this.playPhases(this.engine.useStorm());
    } else {
      await this.attemptSwap(analysis.action.a, analysis.action.b);
    }
    this.renderer.setTrajectory(null);
    if (token !== this.turing.token || !this.turing.replay) return;
    if (this.engine && this.engine.status() === 'playing') {
      this.scheduleTuringReplayStep(Math.min(4000, Math.max(200, 700 / this.turing.speed)));
    }
  }

  setReplaySpeed(v) {
    this.turing.speed = v;
    this.renderer.setSpeed(v);
    this.ui.updateReplayBar(this.replayBarState());
  }

  toggleReplayTrace() {
    this.turing.options.showTrajectory = !this.turing.options.showTrajectory;
    if (!this.turing.options.showTrajectory) this.renderer.setTrajectory(null);
    else if (this.turing.lastTrajectory) this.renderer.setTrajectory({ ...this.turing.lastTrajectory, show: true });
    this.ui.updateReplayBar(this.replayBarState());
    this.ui.toast(this.turing.options.showTrajectory ? '🗺 已显示 AI 推演轨迹' : '🗺 已隐藏 AI 推演轨迹');
  }

  toggleReplayPause() {
    if (!this.turing.replay) return;
    this.turing.paused = !this.turing.paused;
    this.renderer.setSpeed(this.turing.paused ? 0.05 : this.turing.speed);
    this.ui.updateReplayBar(this.replayBarState());
    if (!this.turing.paused) this.scheduleTuringReplayStep(120);
  }

  stopTuringReplay(notify = true) {
    this.turing.token++;
    this.turing.replay = false;
    this.turing.paused = false;
    if (this.turing.stepResolve) { this.turing.stepResolve(); this.turing.stepResolve = null; }
    this.turing.stepRunning = false;
    clearTimeout(this.turing.timer);
    this.turing.timer = null;
    this.renderer.setSpeed(1);
    this.renderer.setHint(null);
    this.renderer.setTrajectory(null);
    this.ui.updateReplayBar(null);
    this.ui.hideTuringNarration();
    if (notify) this.ui.toast('AI 慢动作演示已结束', 'assist');
  }

  // 跳过动画但保留完整推演记录，直接给出战术复盘
  skipTuringReplay() {
    if (!this.turing.replay) return;
    const isLimit = this.turing.kind === 'limit';
    const opts = this.turing.options;
    this.stopTuringReplay(false);
    const sim = cloneEngine(this.engine);
    const records = this.turing.records.slice();
    let guard = sim.movesLeft + 2;
    while (sim.status() === 'playing' && guard-- > 0) {
      const a = isLimit
        ? new HyperSolver(sim, { minDepth: 2, maxDepth: opts.depth, rounds: opts.rounds, beam: opts.beam, budgetMs: 1400 }).analyze()
        : new TuringSolver(sim, { depth: 3, beam: 10, budgetMs: 900, verify: true }).analyze();
      if (!a) break;
      records.push({
        step: records.length + 1, explanation: a.explanation,
        iterations: a.iterations, rollbacks: a.rollbacks,
        uniqueBreakthrough: a.uniqueBreakthrough, totalNodes: a.totalNodes,
        computationLog: a.computationLog,
      });
      if (a.action.kind === 'storm') sim.useStorm();
      else sim.resolveSwap(a.action.a, a.action.b);
    }
    const baseline = this.computeTuringBaseline(sim.level);
    const summary = isLimit ? summarizeExtremeRun(records, baseline) : summarizeTuringRun(records, baseline);
    const profile = this.store.activeProfile;
    const bucket = isLimit ? 'limit' : 'turing';
    if (profile && sim.allGoalsMet()) {
      this.store.recordTuringAi(profile.id, this.turing.stage, {
        score: sim.score, steps: records.length, nodes: summary.totalNodes, summary,
      }, bucket);
      if (sim.level.forged) {
        const seed = sim.level.forgeSeed ?? 0;
        profile.forged = profile.forged || { solved: 0, seeds: [] };
        profile.forged.solved = (profile.forged.solved || 0) + 1;
        profile.forged.seeds = [...new Set([...(profile.forged.seeds || []), seed])].slice(-30);
      }
      const ach = this.store.checkAchievements(profile, { engine: sim });
      if (ach.length) this.store.save();
    }
    this.ui.showTuringReplayReview({
      level: sim.level,
      human: this.turing.humanResult,
      ai: { score: sim.score, win: sim.allGoalsMet() },
      summary, records,
    });
  }

  // 同一棋盘上单步贪心的表现，作为「人类直觉」的客观对照基线
  computeTuringBaseline(level) {
    const e = new BoardEngine(level, makeRng(level.turingSeed));
    const ai = new AutoPlayer(e, { useItems: false });
    let guard = level.moves + 2;
    while (e.status() === 'playing' && guard-- > 0) {
      const act = ai.chooseAction();
      if (!act) break;
      if (act.kind === 'storm') e.useStorm();
      else e.resolveSwap(act.a, act.b);
    }
    return { greedyWin: e.allGoalsMet(), greedyScore: e.score };
  }

  finishTuringReplayWin() {
    this.busy = true;
    this.clearIdle();
    this.clearTimer();
    const isLimit = this.turing.kind === 'limit';
    const engine = this.engine;
    engine.finalizeWin();
    const records = this.turing.records;
    const baseline = this.computeTuringBaseline(engine.level);
    const summary = isLimit ? summarizeExtremeRun(records, baseline) : summarizeTuringRun(records, baseline);
    const profile = this.store.activeProfile;
    if (profile) {
      this.store.recordTuringAi(profile.id, this.turing.stage, {
        score: engine.score, steps: records.length, nodes: summary.totalNodes, summary,
      }, isLimit ? 'limit' : 'turing');
      if (engine.level.forged) {
        const seed = engine.level.forgeSeed ?? 0;
        profile.forged = profile.forged || { solved: 0, seeds: [] };
        profile.forged.solved = (profile.forged.solved || 0) + 1;
        profile.forged.seeds = [...new Set([...(profile.forged.seeds || []), seed])].slice(-30);
      }
      const ach = this.store.checkAchievements(profile, { engine });
      if (ach.length) this.store.save();
    }
    this.audio.play('win');
    this.vibrate([30, 60, 30]);
    this.effects.confetti(this.renderer.size, this.renderer.size, 90);
    this.stopTuringReplay(false);
    this.ui.showTuringReplayReview({
      level: engine.level,
      human: this.turing.humanResult,
      ai: { score: engine.score, win: true },
      summary, records,
    });
  }

  clearTimer() {
    if (this.timerInterval) { clearInterval(this.timerInterval); this.timerInterval = null; }
  }

  onTimerTick() {
    if (!this.engine || !this.engine.level.timed || this.paused || this.busy) return;
    this.timeLeft = Math.max(0, this.timeLeft - 1);
    this.ui.updateHUD(this.engine, this.store.activeProfile);
    if (this.timeLeft <= 10 && this.timeLeft > 0) this.audio.play('tick');
    if (this.timeLeft <= 0) {
      this.clearTimer();
      this.finishLose();
    }
  }

  async beginSession(level, skipIntro = false) {
    const p = this.store.activeProfile;
    if (!p) return;
    this.clearTimer();
    this.audio.unlock();
    this.busy = true; this.paused = false;
    this.armedItem = null; this.armedSwapFrom = null; this.selected = null;
    this.usedItemsThisLevel = false;
    this.clearIdle();
    this.effects.clear();
    if (this.mode !== 'turing') {
      this.turing.replay = false;
      this.ui.updateReplayBar(null);
      this.ui.hideTuringNarration();
    }
    this.ui.showScreen('game');
    this.renderer.resize();
    this.renderer.setSelected(null);
    this.renderer.setHint(null);
    clearTimeout(this.auto.chainTimer);
    this.auto.chainTimer = null;
    this.auto.retries = 0;

    if (!skipIntro) {
      const go = await this.ui.showIntro(level, p);
      if (!go) { this.backToMap(); return; }
      if (!this.store.activeProfile) return; // 防止过程中切档
    }

    // 图灵试炼使用固定种子的确定性随机源，保证 AI 前瞻模拟与真实执行完全一致
    this.engine = level.turing
      ? new BoardEngine(level, makeRng(level.turingSeed))
      : new BoardEngine(level);
    if (this.store.assistUnlocked && p.assistEnabled) this.engine.assistUsed = true;
    this.renderer.setBoard(this.engine.snapshot(), level.theme, level);
    this.renderer.setSpeed(this.auto.running && !this.auto.paused ? this.auto.speed : 1);
    this.lastWarnMoves = level.moves;
    this._wasEnergyReady = false;
    this.timeLeft = level.timeLimit || 0;
    if (level.timed) {
      this.timerInterval = setInterval(() => this.onTimerTick(), 1000);
    }
    this.ui.updateHUD(this.engine, this.store.activeProfile);
    this.ui.showTip(`💡 ${level.tutorial}`, 5200);
    this.busy = false;
    this.resetIdle();
  }

  vibrate(ms = 20) {
    const p = this.store.activeProfile;
    if (p?.settings.vibration && navigator.vibrate) {
      try { navigator.vibrate(ms); } catch { /* ignore */ }
    }
  }

  clearIdle() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  resetIdle() {
    this.clearIdle();
    this.renderer.setHint(null);
    if (this.mode === 'turing' || !this.engine || this.busy || this.paused) return;
    this.idleTimer = setTimeout(() => {
      if (this.engine && !this.busy && !this.paused && this.engine.status() === 'playing') {
        const h = this.engine.findHint();
        this.renderer.setHint(h);
      }
    }, 5000);
  }

  showHint() {
    if (this.mode === 'turing' || !this.engine || this.busy || this.paused) return;
    this.audio.play('click');
    const h = this.engine.findHint();
    if (h) {
      this.resetIdle(); // 先重置空闲逻辑，避免紧接着清空刚设置的提示
      this.renderer.setHint(h);
      this.ui.showTip('✨ 已为你标记一组可消除的糖果', 1800);
    }
  }

  // ---------- 棋盘输入（鼠标 + 触控统一 Pointer Events） ----------
  bindBoardInput() {
    const canvas = this.renderer.canvas;
    canvas.addEventListener('pointerdown', (e) => {
      if (this.turing.replay) return;
      if (this.busy || this.paused || !this.engine || this.engine.status() !== 'playing') return;
      e.preventDefault();
      canvas.setPointerCapture?.(e.pointerId);
      const cell = this.renderer.pointToCell(e.clientX, e.clientY);
      if (!cell) return;
      this.resetIdle();
      if (this.armedItem === 'swap') { this.applySwapItem(cell); return; }
      if (this.armedItem) { this.applyArmedItem(cell); return; }
      // 点击选中 + 再点相邻格交换
      if (this.selected && Math.abs(this.selected.r - cell.r) + Math.abs(this.selected.c - cell.c) === 1) {
        const from = this.selected;
        this.selected = null;
        this.renderer.setSelected(null);
        this.pointer = null;
        this.attemptSwap(from, cell);
        return;
      }
      this.pointer = { r: cell.r, c: cell.c, x: e.clientX, y: e.clientY, dragged: false };
      this.selected = cell;
      this.renderer.setSelected(cell);
      this.audio.play('click');
    });

    canvas.addEventListener('pointermove', (e) => {
      if (this.turing.replay || !this.pointer || this.busy || this.paused) return;
      const dx = e.clientX - this.pointer.x, dy = e.clientY - this.pointer.y;
      const threshold = Math.max(16, this.renderer.cell * 0.28);
      if (Math.hypot(dx, dy) < threshold) return;
      const dir = Math.abs(dx) > Math.abs(dy)
        ? { r: 0, c: dx > 0 ? 1 : -1 }
        : { r: dy > 0 ? 1 : -1, c: 0 };
      const target = { r: this.pointer.r + dir.r, c: this.pointer.c + dir.c };
      const from = { r: this.pointer.r, c: this.pointer.c };
      this.pointer = null;
      this.selected = null;
      this.renderer.setSelected(null);
      this.attemptSwap(from, target);
    });

    const end = (e) => {
      if (this.turing.replay || !this.pointer || this.busy || this.paused) return;
      const cell = this.renderer.pointToCell(e.clientX, e.clientY);
      const start = this.pointer;
      this.pointer = null;
      if (!cell) { this.selected = null; this.renderer.setSelected(null); return; }
      if (cell.r === start.r && cell.c === start.c) return; // 保持选中
      if (Math.abs(cell.r - start.r) + Math.abs(cell.c - start.c) === 1) {
        this.selected = null;
        this.renderer.setSelected(null);
        this.attemptSwap(start, cell);
      } else {
        this.selected = cell;
        this.renderer.setSelected(cell);
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', () => { this.pointer = null; });
  }

  async attemptSwap(a, b) {
    if (this.busy || !this.engine || this.engine.status() !== 'playing') return;
    if (!this.engine.canSwap(a, b)) {
      this.audio.play('invalid');
      this.vibrate(30);
      const cellA = this.engine.cell(a.r, a.c), cellB = this.engine.cell(b.r, b.c);
      if (cellA.chain || cellB.chain) this.ui.showTip('⛓️ 锁链糖果无法移动，先消除它！', 1800);
      return;
    }
    this.busy = true;
    this.clearIdle();
    this.renderer.setHint(null);
    const res = this.engine.resolveSwap(a, b);
    if (!res.valid) {
      this.audio.play('invalid');
      await this.renderer.animatePhase(res.phases[0], this.engine);
      this.busy = false;
      this.resetIdle();
      return;
    }
    this.audio.play('swap');
    await this.playPhases(res.phases);
  }

  async playPhases(phases) {
    for (const phase of phases) {
      if (phase.type === 'clear') {
        if (phase.combo >= 2) {
          this.ui.showCombo(phase.combo);
          this.audio.play('match', { combo: phase.combo });
        } else this.audio.play('match', { combo: 1 });
        if (phase.specialCreated) {
          setTimeout(() => this.audio.play('special_create'), 90);
        }
        for (const f of phase.fx || []) {
          if (f.kind === SPECIAL.LINE_H || f.kind === SPECIAL.LINE_V || f.kind === 'cross' || f.kind === 'thickCross') this.audio.play('line');
          else if (f.kind === SPECIAL.BOMB || f.kind === 'megaBomb') this.audio.play('bomb');
          else if (f.kind === SPECIAL.RAINBOW || f.kind === 'allBoard') this.audio.play('rainbow');
          else if (f.kind === 'broom') this.audio.play('broom');
          else if (f.kind === 'storm') this.audio.play('storm');
          else if (f.kind === 'giftOpen') this.audio.play('gift');
          this.vibrate(f.kind === 'allBoard' || f.kind === 'storm' ? 60 : 25);
        }
        for (const d of phase.damage) {
          if (!d.destroyed) continue;
          if (d.kind === 'ice') this.audio.play('ice');
          else if (d.kind === 'snow') this.audio.play('snow');
          else if (d.kind === 'stone') this.audio.play('stone');
          else if (d.kind === 'chain') this.audio.play('chain');
          else if (d.kind === 'poison') this.audio.play('poison');
          else if (d.kind === 'bubble') this.audio.play('bubble');
        }
      } else if (phase.type === 'shuffle') this.audio.play('shuffle');
      else if (phase.type === 'conveyor') this.audio.play('conveyor');
      else if (phase.type === 'poisonSpread') this.audio.play('poisonSpread');
      if (phase.teleports?.length) this.audio.play('portal');
      await this.renderer.animatePhase(phase, this.engine);
      this.ui.updateHUD(this.engine, this.store.activeProfile);
      if (this.engine.canStorm() && !this._wasEnergyReady) {
        this._wasEnergyReady = true;
        this.audio.play('energy');
        this.ui.toast('🌟 甜蜜能量已满！点击「释放风暴」或按 E 键', 'gold');
      }
    }
    this.afterTurn();
  }

  afterTurn() {
    if (!this.engine) return;
    // 无尽挑战：跨过里程碑即奖励步数，可把「最后一步」救回来
    if (this.engine.level.endless) {
      let gained = 0;
      while (this.engine.score >= this.endlessMilestone) {
        this.endlessMilestone += ENDLESS.milestoneStep;
        gained += ENDLESS.milestoneBonus;
      }
      if (gained > 0) {
        this.engine.movesLeft += gained;
        this.lastWarnMoves = this.engine.movesLeft;
        this.ui._endlessMilestone = this.endlessMilestone;
        this.audio.play('unlock');
        this.vibrate(40);
        this.ui.showTip(`🔥 分数里程碑！步数 +${gained}，继续冲！`, 2200);
        this.ui.updateHUD(this.engine, this.store.activeProfile);
      }
    }
    // 限时冲刺：每满 5000 分奖励 +10 秒
    if (this.engine.level.timed) {
      let gained = 0;
      while (this.engine.score >= this.timedMilestone) {
        this.timedMilestone += TIMED.milestoneStep;
        gained += TIMED.milestoneBonus;
      }
      if (gained > 0) {
        this.timeLeft += gained;
        this.ui._timedMilestone = this.timedMilestone;
        this.audio.play('unlock');
        this.vibrate(40);
        this.ui.showTip(`🔥 分数里程碑！时间 +${gained} 秒，继续冲！`, 2200);
        this.ui.updateHUD(this.engine, this.store.activeProfile);
      }
    }
    const st = this.engine.status();
    if (st === 'win') { this.finishWin(); return; }
    if (st === 'lose') { this.finishLose(); return; }
    // 步数压力提示
    const left = this.engine.movesLeft;
    if (left <= 5 && left < this.lastWarnMoves) {
      this.lastWarnMoves = left;
      this.audio.play('warning');
      this.vibrate(40);
      this.ui.showTip(`⚠️ 仅剩 ${left} 步，加油！`, 2200);
    }
    this.busy = false;
    this.resetIdle();
    if (this.auto.running) this.ui.updateAutoBar(this.autoBarState());
  }

  async playBonusPhases(phases) {
    const prevSpeed = this.renderer.speed;
    this.renderer.setSpeed(Math.max(prevSpeed, 4));
    try {
      for (const phase of phases.slice(0, 24)) {
        if (phase.type === 'clear' && phase.combo >= 2) this.ui.showCombo(phase.combo);
        await this.renderer.animatePhase(phase, this.engine);
        this.ui.updateHUD(this.engine, this.store.activeProfile);
      }
    } finally {
      this.renderer.setSpeed(prevSpeed);
    }
  }

  async finishWin() {
    this.busy = true;
    this.clearIdle();
    this.clearTimer();
    const engine = this.engine;
    const mode = this.mode;
    const levelId = this.levelId;
    if (mode === 'turing' && this.turing.replay) {
      this.finishTuringReplayWin();
      return;
    }
    const bonus = engine.finalizeWin();
    const stars = engine.stars();
    const profile = this.store.activeProfile;
    const assistUsed = !!engine.assistUsed;
    if (mode === 'turing') {
      // 人类手动攻克 AI 级难度 / 极限突破：独立记录，不污染主线关卡与成就
      const bucket = this.turing.kind === 'limit' ? 'limit' : 'turing';
      this.store.recordTuringHuman(profile.id, this.turing.stage, {
        score: engine.score, win: true, stars, movesLeft: engine.movesLeft,
      }, bucket);
      if (bonus.bonusPhases?.length) {
        this.ui.showTip('🍬 剩余步数化作特效糖，连锁引爆！', 2400);
        await this.playBonusPhases(bonus.bonusPhases);
      }
      if (this.engine !== engine) return;
      this.audio.play('win');
      this.vibrate([30, 60, 30]);
      this.effects.confetti(this.renderer.size, this.renderer.size, 90);
      setTimeout(() => {
        if (this.engine !== engine) return;
        const bucket = this.turing.kind === 'limit' ? 'limit' : 'turing';
        const aiBest = this.store.activeProfile?.[bucket]?.[this.turing.stage]?.aiBest || 0;
        this.ui.showTuringHumanWin({ level: engine.level, score: engine.score, aiBest });
      }, 620);
      return;
    }
    // 开心消消乐标志性结算：剩余步数变特效糖依次自动引爆
    if (bonus.bonusPhases?.length) {
      this.ui.showTip('🍬 剩余步数化作特效糖，连锁引爆！', 2400);
      this.audio.play('special_create');
      await this.playBonusPhases(bonus.bonusPhases);
    }
    if (this.engine !== engine) return;
    if (this.auto.deep && this.auto.running && profile?.stats) {
      profile.stats.deepAutoWins = (profile.stats.deepAutoWins || 0) + 1;
    }
    const { rewards, newAchievements } = this.store.recordWin(profile.id, levelId, {
      score: engine.score,
      stars,
      movesLeft: engine.movesLeft,
      assistUsed,
      noItem: !this.usedItemsThisLevel && !assistUsed,
      engine,
    });
    this.audio.play('win');
    this.vibrate([30, 60, 30]);
    this.effects.confetti(this.renderer.size, this.renderer.size, 90);
    this.ui.updateHUD(engine, this.store.activeProfile);
    setTimeout(() => {
      if (this.engine !== engine) return;
      this.ui.showResult({
        win: true, level: engine.level, score: engine.score, stars,
        movesLeft: engine.movesLeft, bonus, rewards, newAchievements,
        assistUsed, isLast: levelId >= LEVELS.length,
        daily: mode === 'daily' ? this.store.recordDaily(profile.id, engine.level.dateKey, engine.score, stars, assistUsed) : null,
      });
      if (this.auto.running) {
        if (this.auto.chain && mode === 'level' && levelId < LEVELS.length) {
          this.ui.updateAutoBar(this.autoBarState(`通关！即将进入第 ${levelId + 1} 关…`));
          this.auto.chainTimer = setTimeout(() => {
            if (this.auto.running && this.auto.chain) {
              this.ui.closeModal();
              this.startLevel(levelId + 1, true);
            }
          }, 1300);
        } else {
          this.stopAuto(false);
        }
      }
    }, 620);
  }

  finishLose() {
    this.busy = true;
    this.clearIdle();
    this.clearTimer();
    this.audio.play('lose');
    this.vibrate([50, 80, 50]);
    this.effects.shakeScreen(8);
    const engine = this.engine;
    if (this.mode === 'turing') {
      const isLimit = this.turing.kind === 'limit';
      const bucket = isLimit ? 'limit' : 'turing';
      if (this.turing.replay) {
        const nextAttempt = this.turing.attempt + 1;
        this.ui.showTip('🤖 AI 换一组同难度棋盘继续推演…', 2600);
        this.turing.timer = setTimeout(() => {
          if (isLimit) this.startLimit(this.turing.stage, true, nextAttempt, this.turing.levelOverrides);
          else this.startTuring(this.turing.stage, true, nextAttempt);
        }, 900);
        return;
      }
      const profile = this.store.activeProfile;
      this.store.recordTuringHuman(profile.id, this.turing.stage, { score: engine.score, win: false, movesLeft: 0 }, bucket);
      this.turing.humanResult = { score: engine.score, win: false };
      this.ui.showTip(isLimit
        ? '🛑 人类直觉已到极限 · AI 将反复重算并以超慢分镜演示唯一破局点…'
        : '🛑 人类直觉已到极限 · AI 即将以慢动作演示它如何破局…', 3400);
      this.audio.play('warning');
      this.turing.timer = setTimeout(() => {
        if (isLimit) this.startLimit(this.turing.stage, true, this.turing.attempt, this.turing.levelOverrides);
        else this.startTuring(this.turing.stage, true, this.turing.attempt);
      }, 1150);
      return;
    }
    const assistUsed = !!engine.assistUsed;
    const p = this.store.activeProfile;
    let endlessRec = null;
    let timedRec = null;
    let dailyRec = null;
    let modeAch = [];
    if (this.engine.level.endless) {
      endlessRec = this.store.recordEndless(p.id, this.engine.score);
      modeAch = this.store.checkAchievements(p, { engine: this.engine });
      this.store.save();
      this.audio.play('star');
    } else if (this.engine.level.timed) {
      timedRec = this.store.recordTimed(p.id, this.engine.score);
      modeAch = this.store.checkAchievements(p, { engine: this.engine });
      this.store.save();
      this.audio.play('star');
    } else if (this.engine.level.daily) {
      dailyRec = this.store.recordDaily(p.id, this.engine.level.dateKey, this.engine.score, 0, assistUsed);
      modeAch = this.store.checkAchievements(p, { engine: this.engine });
      this.store.save();
    }
    const mode = this.mode;
    setTimeout(() => {
      if (this.engine !== engine) return;
      this.ui.showResult({
        win: false, level: engine.level, score: engine.score, stars: 0,
        movesLeft: 0, bonus: null, rewards: [], newAchievements: modeAch,
        assistUsed, isLast: false, endless: endlessRec, timed: timedRec, daily: dailyRec,
      });
      if (this.auto.running) {
        if (this.auto.chain && (mode === 'endless' || mode === 'timed' || this.auto.retries < 3)) {
          if (mode !== 'endless' && mode !== 'timed') this.auto.retries++;
          this.ui.updateAutoBar(this.autoBarState(mode === 'level' ? '重试本关…' : '新一局即将开始…'));
          this.auto.chainTimer = setTimeout(() => {
            if (!this.auto.running || !this.auto.chain) return;
            this.ui.closeModal();
            if (mode === 'endless') this.startEndless();
            else if (mode === 'timed') this.startTimed();
            else this.startLevel(this.levelId, true);
          }, 1300);
        } else {
          this.stopAuto(false);
        }
      }
    }, 420);
  }

  // ---------- 道具系统 ----------
  onItemClick(id) {
    if (this.mode === 'turing' || this.busy || this.paused || !this.engine || this.engine.status() !== 'playing') return;
    const p = this.store.activeProfile;
    if (!p.items[id]) { this.audio.play('invalid'); this.ui.toast('道具不足，可在道具屋用星币兑换'); return; }
    this.audio.play('click');
    if (id === 'moves') {
      p.items.moves--; this.store.save();
      this.usedItemsThisLevel = true;
      this.audio.play('item');
      if (this.engine.level.timed) {
        this.timeLeft += 15;
        this.ui.toast('⏳ 增加 15 秒！', 'gold');
      } else {
        this.engine.movesLeft += 5;
        this.lastWarnMoves = this.engine.movesLeft;
        this.ui.toast('⏳ 增加 5 步！', 'gold');
      }
      this.ui.updateHUD(this.engine, p);
      return;
    }
    if (id === 'shuffle') {
      p.items.shuffle--; this.store.save();
      this.usedItemsThisLevel = true;
      this.busy = true;
      const phases = this.engine.useShuffle();
      this.audio.play('shuffle');
      this.playPhases(phases);
      return;
    }
    if (id === 'broom') {
      p.items.broom--; this.store.save();
      this.usedItemsThisLevel = true;
      this.busy = true;
      this.clearIdle();
      this.audio.play('broom');
      this.ui.toast('🧹 全屏清扫！', 'gold');
      this.playPhases(this.engine.useBroom());
      return;
    }
    if (id === 'swap') {
      this.armedSwapFrom = null;
      this.armedItem = this.armedItem === 'swap' ? null : 'swap';
    } else {
      // hammer / wand：需要选格
      this.armedItem = this.armedItem === id ? null : id;
    }
    this.ui.renderItems(p, this.armedItem);
    this.ui.showTip(
      this.armedItem === 'hammer' ? '🔨 点击棋盘任意一格敲碎糖果或障碍'
        : this.armedItem === 'wand' ? '🪄 点击任意糖果将其变为彩虹糖'
          : this.armedItem === 'swap' ? '🔀 依次点击两颗相邻的糖果强制交换'
            : '', 3000);
  }

  applySwapItem(cell) {
    const p = this.store.activeProfile;
    if (!p.items.swap) { this.armedItem = null; this.armedSwapFrom = null; return; }
    if (!this.armedSwapFrom) {
      this.armedSwapFrom = cell;
      this.selected = cell;
      this.renderer.setSelected(cell);
      this.audio.play('click');
      this.ui.showTip('🔀 再点一颗相邻糖果完成强制交换', 2500);
      return;
    }
    const a = this.armedSwapFrom;
    if (Math.abs(a.r - cell.r) + Math.abs(a.c - cell.c) !== 1) {
      this.armedSwapFrom = cell;
      this.selected = cell;
      this.renderer.setSelected(cell);
      this.audio.play('invalid');
      this.ui.showTip('🔀 请选择相邻的糖果', 1800);
      return;
    }
    p.items.swap--; this.store.save();
    this.armedItem = null; this.armedSwapFrom = null;
    this.selected = null; this.renderer.setSelected(null);
    this.usedItemsThisLevel = true;
    this.busy = true;
    this.clearIdle();
    this.audio.play('item');
    const res = this.engine.useForceSwap(a, cell);
    if (!res.valid) {
      this.audio.play('invalid');
      this.busy = false;
      this.resetIdle();
      return;
    }
    this.playPhases(res.phases);
  }

  applyArmedItem(cell) {
    const id = this.armedItem;
    const p = this.store.activeProfile;
    if (!p.items[id]) { this.armedItem = null; return; }
    if (id === 'wand' && (this.engine.cell(cell.r, cell.c).stone || !this.engine.cell(cell.r, cell.c).gem)) {
      this.audio.play('invalid'); this.ui.showTip('石墙不能变成彩虹糖哦', 1600); return;
    }
    this.armedItem = null;
    this.selected = null;
    this.renderer.setSelected(null);
    p.items[id]--;
    this.store.save();
    this.usedItemsThisLevel = true;
    this.busy = true;
    this.clearIdle();
    this.audio.play('item');
    const phases = id === 'hammer' ? this.engine.useHammer(cell.r, cell.c) : [this.engine.useWand(cell.r, cell.c)];
    this.playPhases(phases);
  }

  // ---------- 甜蜜能量风暴 ----------
  triggerStorm() {
    if (this.mode === 'turing' || this.busy || this.paused || !this.engine || !this.engine.canStorm()) return;
    this.busy = true;
    this.clearIdle();
    this.armedItem = null; this.armedSwapFrom = null;
    this.selected = null; this.renderer.setSelected(null);
    this.audio.play('storm');
    this.vibrate([40, 60, 40]);
    this.ui.toast('🌟 甜蜜能量风暴！', 'gold');
    this.playPhases(this.engine.useStorm());
  }

  // ---------- 隐藏辅助模式 ----------
  onAssistUnlocked(source) {
    const newly = this.store.unlockAssist();
    if (newly) {
      this.audio.play('unlock');
      this.ui.toast('🛠 隐藏辅助模式已解锁！', 'assist');
    } else {
      this.ui.toast('🛠 辅助模式已解锁', 'assist');
    }
    this.store.setAssistEnabled(true);
    if (this.engine) this.engine.assistUsed = true;
    this.ui.renderMap();
    if (this.engine) this.ui.updateHUD(this.engine, this.store.activeProfile);
  }

  openAssistPanel() {
    if (!this.store.assistUnlocked) return;
    this.audio.play('click');
    const p = this.store.activeProfile;
    this.ui.showAssistPanel({
      inGame: !!this.engine,
      enabled: !!p?.assistEnabled,
      levelId: this.levelId,
      auto: this.auto,
      autoOptions: {
        speed: this.auto.speed,
        deep: this.auto.deep,
        useItems: this.auto.useItems,
        chain: this.auto.chain,
      },
    });
  }

  toggleAssist(on) {
    this.store.setAssistEnabled(on);
    if (on && this.engine) this.engine.assistUsed = true;
    if (on) this.store.updateProfile(this.store.activeProfile.id, p => { p.assistEverUsed = true; });
    this.ui.toast(on ? '🛠 辅助模式已开启 · 成绩将标记辅助' : '辅助模式已关闭', on ? 'assist' : '');
    this.ui.renderMap();
    if (this.engine) this.ui.updateHUD(this.engine, this.store.activeProfile);
  }

  markAssist() {
    const p = this.store.activeProfile;
    if (!p) return;
    this.store.setAssistEnabled(true);
    this.store.updateProfile(p.id, x => { x.assistEverUsed = true; });
    if (this.engine) this.engine.assistUsed = true;
    this.ui.renderMap();
    if (this.engine) this.ui.updateHUD(this.engine, p);
  }

  assistFillItems() {
    this.markAssist();
    this.store.updateProfile(this.store.activeProfile.id, p => {
      Object.keys(ITEMS).forEach(k => { p.items[k] = 9; });
    });
    this.audio.play('unlock');
    if (this.engine) this.ui.updateHUD(this.engine, this.store.activeProfile);
    else this.ui.renderMap();
  }

  assistAddMoves() {
    this.markAssist();
    if (this.engine) {
      this.engine.movesLeft += 10;
      this.lastWarnMoves = this.engine.movesLeft;
      this.ui.updateHUD(this.engine, this.store.activeProfile);
      this.audio.play('item');
      this.ui.toast('🛠 辅助：已增加 10 步', 'assist');
    } else this.ui.toast('请先进入一关再使用加步', 'assist');
  }

  assistJump(id) {
    this.markAssist();
    this.store.updateProfile(this.store.activeProfile.id, p => {
      p.unlockedLevel = Math.max(p.unlockedLevel, id);
    });
    this.ui.toast(`🛠 辅助：已跳转至第 ${id} 关`, 'assist');
    this.startLevel(id);
  }

  // ---------- 自动游玩 ----------
  autoBarState(detail) {
    return {
      running: this.auto.running,
      paused: this.auto.paused,
      speed: this.auto.speed,
      deep: this.auto.deep,
      detail: detail ?? this.auto.detail,
    };
  }

  setAutoOption(key, val) {
    this.auto[key] = val;
    if (key === 'speed' && this.auto.running && !this.auto.paused) {
      this.renderer.setSpeed(val);
      this.ui.updateAutoBar(this.autoBarState());
    }
  }

  autoControl(cmd) {
    if (cmd === 'start') return this.startAuto();
    if (cmd === 'stop') return this.stopAuto();
    if (cmd === 'pause' && this.auto.running) {
      this.auto.paused = !this.auto.paused;
      this.renderer.setSpeed(this.auto.paused ? 0.4 : this.auto.speed);
      this.ui.updateAutoBar(this.autoBarState());
      if (!this.auto.paused) this.scheduleAutoStep(120);
    }
  }

  startAuto() {
    if (!this.store.assistUnlocked) return;
    this.markAssist();
    this.auto.running = true;
    this.auto.paused = false;
    this.auto.steps = 0;
    this.auto.retries = 0;
    this.auto.detail = '启动中…';
    this.renderer.setSpeed(this.auto.speed);
    this.ui.updateAutoBar(this.autoBarState());
    if (!this.engine) {
      if (this.mode === 'endless') this.startEndless();
      else if (this.mode === 'timed') this.startTimed();
      else if (this.mode === 'daily') this.startDaily();
      else {
        const p = this.store.activeProfile;
        const target = Math.min(LEVELS.length, Math.max(1, p?.unlockedLevel || 1));
        this.startLevel(target, true);
      }
    }
    this.ui.toast('🧠 深潜自动游玩已启动（接入 AI 极限求解算法）', 'assist');
    this.scheduleAutoStep(240);
  }

  stopAuto(notify = true) {
    this.auto.running = false;
    this.auto.paused = false;
    clearTimeout(this.auto.timer);
    clearTimeout(this.auto.chainTimer);
    this.auto.timer = null;
    this.auto.chainTimer = null;
    this.renderer.setSpeed(1);
    this.renderer.setHint(null);
    this.ui.updateAutoBar(null);
    if (notify) this.ui.toast('自动游玩已停止', 'assist');
  }

  scheduleAutoStep(ms) {
    clearTimeout(this.auto.timer);
    if (!this.auto.running || this.auto.paused) return;
    this.auto.timer = setTimeout(() => this.autoStep(), ms);
  }

  async autoStep() {
    if (!this.auto.running || this.auto.paused) return;
    if (!this.engine || this.engine.status() !== 'playing' || this.busy || this.paused) {
      this.scheduleAutoStep(130);
      return;
    }
    const profile = this.store.activeProfile;
    let act = null;
    try {
      const player = new AutoPlayer(this.engine, { useItems: this.auto.useItems });
      // 普通辅助自动游玩已接入 AI 极限的迭代加深 + 终局胜路验证算法
      act = this.auto.deep
        ? await player.chooseDeepAction(profile)
        : player.chooseAction(profile);
    } catch (err) {
      console.error('[autoplay]', err);
      this.stopAuto(false);
      this.ui.toast('自动游玩遇到异常，已停止', 'assist');
      return;
    }
    if (!act) {
      this.ui.updateAutoBar(this.autoBarState('无可用步骤，等待系统洗牌…'));
      this.scheduleAutoStep(320);
      return;
    }
    const desc = describeAction(act);
    this.auto.steps++;
    this.auto.detail = `第 ${this.auto.steps} 步 · ${desc}`;
    this.ui.updateAutoBar(this.autoBarState());
    if (act.kind === 'storm') {
      this.busy = true;
      this.clearIdle();
      this.audio.play('storm');
      this.vibrate([40, 60, 40]);
      await this.playPhases(this.engine.useStorm());
    } else if (act.kind === 'swap') {
      this.renderer.setHint({ a: act.a, b: act.b }, 'auto');
      await sleep(30 + 40 / this.auto.speed);
      if (!this.auto.running || this.auto.paused) return;
      this.renderer.setHint(null);
      await this.attemptSwap(act.a, act.b);
    } else {
      await this.autoUseItem(act);
    }
    if (this.auto.running && !this.auto.paused && this.engine && this.engine.status() === 'playing') {
      this.scheduleAutoStep(Math.max(15, 110 / this.auto.speed));
    }
  }

  async autoUseItem(act) {
    const p = this.store.activeProfile;
    const id = act.item;
    if (!p.items[id]) { this.scheduleAutoStep(120); return; }
    p.items[id]--;
    this.store.save();
    this.usedItemsThisLevel = true;
    this.busy = true;
    this.clearIdle();
    this.renderer.setHint(null);
    this.audio.play('item');

    if (id === 'moves') {
      if (this.engine.level.timed) {
        this.timeLeft += 15;
        this.ui.toast('⏳ 自动：时间沙漏 +15 秒', 'assist');
      } else {
        this.engine.movesLeft += 5;
        this.lastWarnMoves = this.engine.movesLeft;
        this.ui.toast('⏳ 自动：时间沙漏 +5 步', 'assist');
      }
      this.ui.updateHUD(this.engine, p);
      this.afterTurn();
      return;
    }
    if (id === 'broom') {
      this.audio.play('broom');
      await this.playPhases(this.engine.useBroom());
      return;
    }
    if (id === 'swap') {
      const res = this.engine.useForceSwap(act.a, act.b);
      if (res.valid) { this.audio.play('item'); await this.playPhases(res.phases); }
      else { this.audio.play('invalid'); this.afterTurn(); }
      return;
    }
    if (id === 'wand') {
      const t = this.engine.useWand(act.r, act.c);
      if (t) await this.renderer.animatePhase(t, this.engine);
      const res = this.engine.resolveSwap({ r: act.r, c: act.c }, act.swapWith);
      if (res.valid) { this.audio.play('swap'); await this.playPhases(res.phases); }
      else this.afterTurn();
      return;
    }
    const phases = id === 'hammer'
      ? this.engine.useHammer(act.r, act.c)
      : this.engine.useShuffle();
    await this.playPhases(phases);
  }
}

window.addEventListener('DOMContentLoaded', () => { window.__candyApp = new GameApp(); });
