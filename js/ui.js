// ============================================================
// 糖果奇缘 · 界面渲染与弹层管理
// ============================================================
import { LEVELS, ITEMS, ACHIEVEMENTS, GEM_TYPES, GOAL_META, TURING, LIMIT, FORGED_LEVELS, ANIM_PROFILES, makeForgedLevel, goalText } from './config.js';

const THEME_ACCENTS = {
  meadow: '#ff7aa2', ice: '#4cc9f0', garden: '#52d681',
  canyon: '#ff9f1c', candy: '#b185ff', finale: '#ff4d6d',
};

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}

export class UI {
  constructor(store, cb) {
    this.store = store;
    this.cb = cb;
    this._lastGoalValues = {};
    this._toastSeq = 0;
    this.autoRunning = false;
  }

  el(id) { return document.getElementById(id); }

  showScreen(name) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    this.el(`screen-${name}`)?.classList.add('active');
    if (name === 'game') requestAnimationFrame(() => this.cb.onGameResize?.());
  }

  toast(msg, kind = '') {
    const root = this.el('toastRoot');
    const node = document.createElement('div');
    node.className = `toast ${kind}`;
    node.textContent = msg;
    root.appendChild(node);
    const id = ++this._toastSeq;
    node.dataset.id = id;
    setTimeout(() => {
      node.style.transition = 'opacity .25s, transform .25s';
      node.style.opacity = '0'; node.style.transform = 'translateY(-10px)';
      setTimeout(() => node.remove(), 260);
    }, 2300);
  }

  openModal(html, { dismissible = true, onClose } = {}) {
    this.closeModal();
    const root = this.el('modalRoot');
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = `<div class="modal">${html}</div>`;
    if (dismissible) {
      back.addEventListener('click', (e) => {
        if (e.target === back) { this.closeModal(); onClose?.(); }
      });
    }
    root.appendChild(back);
    return back.querySelector('.modal');
  }

  closeModal() { this.el('modalRoot').innerHTML = ''; }

  updateSoundButtons() {
    const p = this.store.activeProfile;
    const on = p ? p.settings.sfx : true;
    ['btnGlobalSound', 'btnMapSound', 'btnGameSound'].forEach(id => {
      const b = this.el(id);
      if (b) b.textContent = on ? '🔊' : '🔇';
    });
  }

  // ---------- 入口玩家列表 ----------
  renderProfiles() {
    const list = this.el('profileList');
    const profiles = this.store.profiles;
    if (!profiles.length) {
      list.innerHTML = '<div class="empty-profiles">还没有玩家档案，点下方按钮创建第一个吧 ✨</div>';
      return;
    }
    list.innerHTML = profiles.map(p => {
      const cleared = this.store.clearedCount(p);
      const stars = this.store.totalStars(p);
      const assist = p.assistEverUsed || Object.values(p.levels).some(r => r.assistUsed);
      return `
        <div class="profile-card" data-id="${esc(p.id)}">
          <div class="profile-avatar">${esc(p.avatar)}</div>
          <div class="profile-info">
            <div class="profile-name">${esc(p.name)} ${assist ? '<span class="tag-assist">🛠 辅助</span>' : ''}</div>
            <div class="profile-meta">
              <span>🎯 ${cleared}/15 关</span><span>⭐ ${stars}</span><span>🪙 ${p.starCoins}</span>
            </div>
          </div>
          <button class="btn btn-primary btn-sm profile-play" data-action="play" data-id="${esc(p.id)}">进入</button>
          <button class="profile-del" data-action="del" data-id="${esc(p.id)}" title="删除档案">✕</button>
        </div>`;
    }).join('');
    list.querySelectorAll('[data-action="play"]').forEach(b => b.onclick = () => this.cb.onSelectProfile(b.dataset.id));
    list.querySelectorAll('[data-action="del"]').forEach(b => b.onclick = () => this.cb.onDeleteProfile(b.dataset.id));
  }

  showNewProfileModal() {
    let avatar = '🐻';
    const modal = this.openModal(`
      <h2>新建玩家档案</h2>
      <p class="modal-sub">每位玩家独立保存关卡进度、道具、成就与音效设置</p>
      <div class="field"><label for="newProfileName">玩家昵称</label>
        <input id="newProfileName" maxlength="12" placeholder="输入昵称" autocomplete="off"></div>
      <div class="field"><label>选择头像</label>
        <div class="avatar-pick" id="avatarPick">
          ${['🐻', '🐰', '🦊', '🐱', '🐼', '🦄', '🐸', '🐧'].map((a, i) =>
            `<button class="avatar-opt ${i === 0 ? 'sel' : ''}" data-avatar="${a}">${a}</button>`).join('')}
        </div></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="npCancel">取消</button>
        <button class="btn btn-primary" id="npOk">创建并开始</button>
      </div>`);
    modal.querySelectorAll('.avatar-opt').forEach(b => b.onclick = () => {
      avatar = b.dataset.avatar;
      modal.querySelectorAll('.avatar-opt').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    const input = modal.querySelector('#newProfileName');
    setTimeout(() => input.focus(), 80);
    const submit = () => {
      const name = input.value.trim();
      if (!name) { this.toast('请输入玩家昵称'); return; }
      this.closeModal();
      this.cb.onCreateProfile(name, avatar);
    };
    modal.querySelector('#npOk').onclick = submit;
    modal.querySelector('#npCancel').onclick = () => this.closeModal();
    input.onkeydown = e => { if (e.key === 'Enter') submit(); };
  }

  showDeleteConfirm(profile) {
    const modal = this.openModal(`
      <h2>删除玩家档案？</h2>
      <p class="modal-sub">「${esc(profile.name)}」的关卡进度、道具与成就都将被清除，无法恢复。</p>
      <div class="modal-actions">
        <button class="btn btn-soft" id="delCancel">再想想</button>
        <button class="btn btn-primary" id="delOk">确认删除</button>
      </div>`);
    modal.querySelector('#delCancel').onclick = () => this.closeModal();
    modal.querySelector('#delOk').onclick = () => { this.closeModal(); this.cb.onDeleteProfile(profile.id, true); };
  }

  // ---------- 关卡地图 ----------
  renderMap() {
    const p = this.store.activeProfile;
    if (!p) return;
    this.el('mapProfileName').textContent = `${p.avatar} ${p.name}`;
    this.el('mapProfileStars').textContent = `⭐ ${this.store.totalStars(p)} · 🪙 ${p.starCoins}`;
    const bestEndless = p.endless?.best || 0;
    this.el('mapProgressText').textContent = `已通关 ${this.store.clearedCount(p)} / ${LEVELS.length} 关 · 三星 ${this.store.threeStarCount(p)} 关${bestEndless ? ` · ♾ ${bestEndless.toLocaleString()}` : ''}`;

    const grid = this.el('levelGrid');
    grid.innerHTML = LEVELS.map(lv => {
      const rec = p.levels[lv.id];
      const locked = lv.id > p.unlockedLevel;
      const stars = rec?.stars || 0;
      const assist = rec?.assistUsed;
      return `
        <button class="level-card ${locked ? 'locked' : ''} ${rec?.cleared ? 'cleared' : ''}"
                style="--card-accent:${THEME_ACCENTS[lv.theme] || '#ff7aa2'}"
                data-level="${lv.id}" ${locked ? 'disabled' : ''}>
          ${assist ? '<span class="level-assist" title="该关成绩使用过辅助">🛠</span>' : ''}
          <div class="level-badge">${locked ? '🔒' : lv.id}</div>
          <div class="level-name">${esc(lv.name)}</div>
          <div class="level-chapter">${esc(lv.chapter)}</div>
          <div class="level-stars">${[1, 2, 3].map(i => `<span class="${i <= stars ? '' : 'off'}">★</span>`).join('')}</div>
          <div class="level-best">${rec?.bestScore ? '最高 ' + rec.bestScore : (locked ? '未解锁' : '待挑战')}</div>
        </button>`;
    }).join('');
    grid.querySelectorAll('.level-card:not(.locked)').forEach(b => {
      b.onclick = () => this.cb.onSelectLevel(Number(b.dataset.level));
    });

    const slot = this.el('assistSlot');
    slot.innerHTML = this.store.assistUnlocked
      ? `<button class="btn btn-sm" style="background:#fff0c4;color:#8c5300;border:1px solid #ffc95c" id="btnAssistMap">🛠 辅助模式 ${p.assistEnabled ? 'ON' : 'OFF'}</button>`
      : '';
    if (this.store.assistUnlocked) this.el('btnAssistMap').onclick = () => this.cb.onOpenAssist();
  }

  // ---------- 游戏 HUD ----------
  renderGoalBar(engine, animate = false) {
    const bar = this.el('goalBar');
    if (engine.level.endless) {
      const next = this._endlessMilestone || 6000;
      const html = `<div class="goal-chip" title="每达成 6000 分自动奖励 5 步">♾️ <span class="goal-count">冲分 ${engine.score} / 下个里程碑 ${next}</span></div>`;
      if (bar.innerHTML !== html) bar.innerHTML = html;
      return;
    }
    if (engine.level.timed) {
      const next = this._timedMilestone || 5000;
      const html = `<div class="goal-chip" title="每满 5000 分自动奖励 +10 秒">⏱️ <span class="goal-count">冲分 ${engine.score} / 下个 +10 秒 ${next}</span></div>`;
      if (bar.innerHTML !== html) bar.innerHTML = html;
      return;
    }
    const html = engine.level.goals.map((g, i) => {
      const cur = engine.goalProgress(g);
      const done = cur >= g.target;
      const ico = g.kind === 'collect'
        ? `<span class="gem-dot" style="background:${GEM_TYPES[g.type].color}"></span>`
        : `<span class="goal-ico">${GOAL_META[g.kind].icon}</span>`;
      const prev = this._lastGoalValues[i];
      const pop = animate && prev !== undefined && cur > prev ? ' pop' : '';
      this._lastGoalValues[i] = cur;
      return `<div class="goal-chip ${done ? 'done' : ''}${pop}" title="${esc(goalText(g))}">${ico}<span class="goal-count">${cur}/${g.target}</span>${done ? '✓' : ''}</div>`;
    }).join('');
    if (bar.innerHTML !== html) bar.innerHTML = html;
  }

  renderItems(profile, selectedItem = null) {
    const bar = this.el('itemBar');
    bar.innerHTML = Object.values(ITEMS).map(it => `
      <button class="item-btn ${selectedItem === it.id ? 'selected' : ''}" data-item="${it.id}" title="${esc(it.desc)}">
        <span class="item-count">${profile.items[it.id] || 0}</span>
        <span class="item-ico">${it.icon}</span>
        <span class="item-name">${it.name}</span>
      </button>`).join('');
    bar.querySelectorAll('.item-btn').forEach(b => {
      b.onclick = () => this.cb.onItemClick(b.dataset.item);
    });
  }

  updateHUD(engine, profile) {
    this.el('gameLevelNum').textContent = engine.level.limit
      ? `🔥 AI 极限突破 ${engine.level.custom ? '· 自定义' : `${engine.level.limitStage + 1} / ${LIMIT.stages.length}`} · 零道具唯一解`
      : engine.level.turing
        ? `🤖 图灵试炼 ${engine.level.turingStage + 1} / ${TURING.stages.length} · AI 级难度`
      : engine.level.endless
        ? '♾ 无尽挑战 · 冲刺最高分'
        : engine.level.timed
          ? '⏱ 限时冲刺 · 争分夺秒'
          : engine.level.daily
            ? `📅 ${engine.level.name}`
            : `第 ${engine.level.id} 关 · ${engine.level.chapter}`;
    this.el('gameLevelName').textContent = engine.level.name;
    this.el('gameMoves').textContent = engine.level.timed
      ? `${Math.ceil(engine.timeLeft ?? 0)}s`
      : engine.movesLeft;
    const label = this.el('movesBox')?.querySelector('.stat-label');
    if (label) label.textContent = engine.level.timed ? '剩余时间' : '剩余步数';
    this.el('gameScore').textContent = engine.score;
    const box = this.el('movesBox');
    box.classList.toggle('danger', engine.level.timed ? (engine.timeLeft ?? 0) <= 10 : engine.movesLeft <= 5);
    this.renderGoalBar(engine, true);
    this.renderItems(profile);
    this.updateStarProgress(engine);
    this.updateEnergy(engine);
    const chip = this.el('gameAssistChip');
    const banner = this.el('assistBanner');
    const isTuring = !!engine.level.turing;
    const show = !isTuring && this.store.assistUnlocked && profile.assistEnabled;
    chip.classList.toggle('hidden', !show);
    banner.classList.toggle('hidden', !show || this.autoRunning);
    if (show) {
      chip.textContent = '🛠 辅助';
      chip.onclick = () => this.cb.onOpenAssist();
      chip.style.cursor = 'pointer';
    }
    // 图灵试炼 / AI 极限：禁用提示与风暴，人类与 AI 在完全相同的零道具条件下比较推演能力
    const turingChip = this.el('gameTuringChip');
    if (turingChip && isTuring) turingChip.textContent = engine.level.limit ? '🔥 AI 极限' : '🤖 AI 级难度';
    this.el('gameTuringChip')?.classList.toggle('hidden', !isTuring);
    this.el('itemBar')?.classList.toggle('hidden', isTuring);
    this.el('turingBottom')?.classList.toggle('hidden', !isTuring);
    this.el('energyRow')?.classList.toggle('hidden', isTuring);
    this.el('starProgress')?.classList.toggle('hidden', isTuring);
    document.querySelector('.turing-bottom-note')?.classList.toggle('hidden', isTuring);
    document.querySelector('.bottom-tools')?.classList.toggle('hidden', isTuring);
  }

  updateStarProgress(engine) {
    const [a, b, c] = engine.level.starScores;
    const fill = this.el('starFill');
    const hint = this.el('starHint');
    const t1 = this.el('starTick1'), t2 = this.el('starTick2');
    if (!fill || !hint) return;
    const ratio = Math.min(1, engine.score / c);
    fill.style.width = `${(ratio * 100).toFixed(1)}%`;
    t1.style.left = `${(a / c * 100).toFixed(1)}%`;
    t2.style.left = `${(b / c * 100).toFixed(1)}%`;
    if (engine.level.endless) {
      const next = this._endlessMilestone || 6000;
      hint.textContent = `下个 +5 步 ${Math.max(0, next - engine.score)} 分`;
    } else if (engine.level.timed) {
      const next = this._timedMilestone || 5000;
      hint.textContent = `下个 +10 秒 ${Math.max(0, next - engine.score)} 分`;
    } else {
      const next = engine.score < a ? { s: 1, t: a } : engine.score < b ? { s: 2, t: b } : engine.score < c ? { s: 3, t: c } : null;
      hint.textContent = next ? `距 ${'★'.repeat(next.s)} 还差 ${next.t - engine.score}` : '🌟 三星达成';
    }
  }

  updateEnergy(engine) {
    const fill = this.el('energyFill');
    const btn = this.el('btnStorm');
    if (!fill || !btn || !engine) return;
    const e = Math.max(0, Math.min(100, engine.energy || 0));
    fill.style.width = `${e.toFixed(0)}%`;
    const ready = engine.canStorm();
    btn.disabled = !ready;
    btn.classList.toggle('ready', ready);
    btn.textContent = ready ? '🌟 释放风暴！' : `🌟 甜蜜能量 ${Math.floor(e)}%`;
  }

  updateAutoBar(state) {
    const bar = this.el('autoBar');
    if (!bar) return;
    this.autoRunning = !!state?.running;
    bar.classList.toggle('hidden', !this.autoRunning);
    bar.classList.toggle('paused', !!state?.paused);
    // 自动游玩时由状态条统一展示辅助状态，避免两条横幅重叠
    const banner = this.el('assistBanner');
    const showAssist = this.store.assistUnlocked && this.store.activeProfile?.assistEnabled;
    banner?.classList.toggle('hidden', this.autoRunning || !showAssist);
    if (!state?.running) return;
    this.el('autoLabel').textContent = state.paused ? '⏸ 自动已暂停'
      : `${state.deep === false ? '🤖 自动游玩' : '🧠 深潜自动'} ${state.speed}×`;
    this.el('autoDetail').textContent = state.detail || '思考中…';
    this.el('btnAutoPause').textContent = state.paused ? '▶' : '⏸';
  }

  showCombo(combo) {
    const banner = this.el('comboBanner');
    const texts = { 2: '漂亮连击 ×2', 3: '超赞连击 ×3', 4: '火力全开 ×4', 5: '无敌连锁 ×5' };
    banner.textContent = texts[combo] || `神级连锁 ×${combo}!`;
    banner.classList.toggle('mega', combo >= 4);
    banner.classList.remove('show');
    void banner.offsetWidth;
    banner.classList.add('show');
  }

  showTip(text, ms = 4000) {
    const el = this.el('stageTip');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._tipTimer);
    this._tipTimer = setTimeout(() => el.classList.remove('show'), ms);
  }

  // ---------- 开局目标 ----------
  showIntro(level, profile) {
    const rec = profile.levels[level.id];
    return new Promise(resolve => {
      const modal = this.openModal(`
        <div class="intro-level-num">第 ${level.id} 关 · ${esc(level.chapter)}</div>
        <div class="intro-title">${esc(level.name)}</div>
        <div class="intro-card">
          <div class="intro-row"><span>🎯 过关目标</span><span>📌 步数 <b>${level.moves}</b></span></div>
          <div class="intro-goals">
            ${level.goals.map(g => `<div class="intro-goal">${g.kind === 'collect'
              ? `<span class="gem-dot" style="background:${GEM_TYPES[g.type].color}"></span>`
              : GOAL_META[g.kind].icon} ${esc(goalText(g))}</div>`).join('')}
          </div>
          <div class="star-scale">
            <span>★ ${level.starScores[0]}</span><span>★★ ${level.starScores[1]}</span><span>★★★ ${level.starScores[2]}</span>
          </div>
          ${rec?.bestScore ? `<div class="intro-row" style="font-size:12px;color:#8a6b82">历史最高 ${rec.bestScore} 分 · ${'★'.repeat(rec.stars)}${'☆'.repeat(3 - rec.stars)}</div>` : ''}
        </div>
        <div class="intro-tutorial">💡 ${esc(level.tutorial)}</div>
        <div class="modal-actions">
          <button class="btn btn-ghost" id="introBack">返回</button>
          <button class="btn btn-primary" id="introGo">开始闯关 ▶</button>
        </div>`, { dismissible: false });
      modal.querySelector('#introBack').onclick = () => { this.closeModal(); resolve(false); };
      modal.querySelector('#introGo').onclick = () => { this.closeModal(); resolve(true); };
    });
  }

  // ---------- 结算 ----------
  showResult({ win, level, score, stars, movesLeft, bonus, rewards, newAchievements, assistUsed, isLast, endless, timed, daily }) {
    const achNames = (newAchievements || []).map(id => ACHIEVEMENTS.find(a => a.id === id)?.name).filter(Boolean);
    const extraRewards = [];
    if (endless || timed) {
      if ((endless || timed).isBest) extraRewards.push('👑 刷新个人最高分！');
      if ((endless || timed).rank > 0) extraRewards.push(`🏆 本地排行榜第 ${(endless || timed).rank} 名`);
    }
    if (daily?.isBest) extraRewards.push('📅 今日最佳成绩！');
    const sub = endless ? '无尽挑战 · 本局得分'
      : timed ? '限时冲刺 · 本局得分'
        : level.daily ? esc(level.name)
          : `第 ${level.id} 关 · ${esc(level.name)}`;
    const html = `
      <h2>${endless ? '♾️ 挑战结束！' : timed ? '⏱️ 时间到！' : win ? '🎉 闯关成功！' : '😢 步数用完啦'}</h2>
      <p class="modal-sub">${sub} ${assistUsed ? '<span class="tag-assist">🛠 辅助成绩</span>' : ''}</p>
      ${endless || timed
        ? `<div style="text-align:center;font-size:48px;margin:6px 0">${(endless || timed).isBest ? '👑' : '🍬'}</div>`
        : win ? `<div class="result-stars">${[1, 2, 3].map(i =>
          `<span class="result-star ${i <= stars ? 'on' : ''}" style="animation-delay:${(i - 1) * 0.2}s">★</span>`).join('')}</div>`
          : '<div style="text-align:center;font-size:54px;margin:10px 0">🍭</div>'}
      <div class="result-score" id="resultScore">0</div>
      ${win && bonus ? `<div style="text-align:center;font-size:12px;color:#8a6b82;margin-top:4px">剩余步数 +${bonus.movesBonus} · 特效糖 +${bonus.specialBonus}${bonus.cascadeBonus ? ` · 步数连锁 +${bonus.cascadeBonus}` : ''}</div>` : ''}
      ${(rewards?.length || extraRewards.length || achNames.length) ? `
        <div class="result-rewards">
          <h4>🎁 本局收获</h4>
          ${[...extraRewards, ...(rewards || [])].map(r => `<div class="reward-line"><span>${esc(r)}</span></div>`).join('')}
          ${achNames.length ? `<div class="reward-line"><span>🏅 解锁成就：${esc(achNames.join('、'))}</span></div>` : ''}
        </div>` : ''}
      ${assistUsed ? '<div class="assist-note" style="text-align:center">🛠 本关使用了辅助能力，成绩已标记为辅助</div>' : ''}
      <div class="modal-actions">
        <button class="btn btn-soft" id="resBack">关卡地图</button>
        <button class="btn btn-ghost" id="resRetry">${endless || timed ? '再来一局' : level.daily ? '再试一次' : '再玩一次'}</button>
        ${win && !isLast && !endless && !timed && !level.daily ? '<button class="btn btn-gold" id="resNext">下一关 ▶</button>' : ''}
      </div>`;
    const modal = this.openModal(html, { dismissible: false });
    // 分数滚动动画
    const el = modal.querySelector('#resultScore');
    const start = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - start) / 700);
      el.textContent = Math.round(score * (1 - Math.pow(1 - k, 3))).toLocaleString();
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    modal.querySelector('#resBack').onclick = () => { this.closeModal(); this.cb.onBackToMap(); };
    modal.querySelector('#resRetry').onclick = () => { this.closeModal(); this.cb.onRetry(); };
    modal.querySelector('#resNext')?.addEventListener('click', () => { this.closeModal(); this.cb.onNextLevel(); });
  }

  // ---------- 暂停 / 设置 ----------
  showPause(profile) {
    const s = profile.settings;
    const modal = this.openModal(`
      <h2>⏸ 暂停一下</h2>
      <p class="modal-sub">设置仅保存在当前玩家档案中</p>
      <div class="toggle-row"><span>🔊 音效</span><div class="switch ${s.sfx ? 'on' : ''}" data-set="sfx"></div></div>
      <div class="toggle-row"><span>🎵 背景音乐</span><div class="switch ${s.music ? 'on' : ''}" data-set="music"></div></div>
      <div class="toggle-row"><span>📳 震动反馈</span><div class="switch ${s.vibration ? 'on' : ''}" data-set="vibration"></div></div>
      <div class="anim-profile-row">
        <span>🎞️ 动画节奏</span>
        <div class="anim-profile-opts">
          ${Object.values(ANIM_PROFILES).map(a => `<button class="opt-pill ${(s.animProfile || 'silky') === a.id ? 'sel' : ''}" data-anim="${a.id}" title="${esc(a.desc)}">${a.icon} ${a.name}</button>`).join('')}
        </div>
      </div>
      ${this.store.assistUnlocked ? '<button class="btn btn-sm" id="pauseAssist" style="margin-top:12px;width:100%;background:#fff0c4;color:#8c5300;border:1px solid #ffc95c">🛠 辅助模式</button>' : ''}
      <p class="assist-note" style="text-align:center;margin-top:10px">键盘快捷键：H 提示 · E 释放风暴 · R 重来 · Esc 暂停${this.store.assistUnlocked ? ' · Shift+A 自动游玩 · 空格暂停/继续' : ''}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="pauseRestart">重玩本关</button>
        <button class="btn btn-primary" id="pauseResume">继续游戏</button>
      </div>`);
    modal.querySelectorAll('.switch').forEach(sw => sw.onclick = () => {
      const key = sw.dataset.set;
      const val = !this.store.activeProfile.settings[key];
      this.cb.onToggleSetting(key, val);
      sw.classList.toggle('on', val);
    });
    modal.querySelectorAll('[data-anim]').forEach(btn => btn.onclick = () => {
      const val = btn.dataset.anim;
      this.cb.onToggleSetting('animProfile', val);
      modal.querySelectorAll('[data-anim]').forEach(x => x.classList.remove('sel'));
      btn.classList.add('sel');
    });
    modal.querySelector('#pauseResume').onclick = () => { this.closeModal(); this.cb.onResume(); };
    modal.querySelector('#pauseRestart').onclick = () => { this.closeModal(); this.cb.onRetry(); };
    modal.querySelector('#pauseAssist')?.addEventListener('click', () => this.cb.onOpenAssist());
  }

  // ---------- 道具屋 ----------
  showShop() {
    const p = this.store.activeProfile;
    const render = () => {
      const modal = this.openModal(`
        <h2>🎁 道具屋</h2>
        <p class="star-wallet">当前星币 🪙 ${p.starCoins} · 通关与星级评价可获得星币</p>
        <div class="shop-grid">
          ${Object.values(ITEMS).map(it => `
            <div class="shop-item">
              <div class="si-top"><span class="si-ico">${it.icon}</span>
                <div><div class="si-name">${it.name}</div><div class="si-own">已有 ${p.items[it.id] || 0}</div></div></div>
              <p>${esc(it.desc)}</p>
              <button class="btn btn-sm ${p.starCoins >= it.price ? 'btn-gold' : 'btn-ghost'}" data-buy="${it.id}" ${p.starCoins < it.price ? 'disabled' : ''}>🪙 ${it.price} 兑换</button>
            </div>`).join('')}
        </div>
        <div class="modal-actions"><button class="btn btn-primary" id="shopClose">完成</button></div>`);
      modal.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => {
        if (this.store.buyItem(b.dataset.buy)) {
          this.cb.onSound('item');
          this.toast('兑换成功！', 'gold');
          render();
        }
      });
      modal.querySelector('#shopClose').onclick = () => this.closeModal();
    };
    render();
  }

  showAchievements() {
    const p = this.store.activeProfile;
    const count = Object.keys(p.achievements).length;
    this.openModal(`
      <h2>🏅 成就殿堂</h2>
      <p class="modal-sub">已解锁 ${count} / ${ACHIEVEMENTS.length}</p>
      <div class="ach-list">
        ${ACHIEVEMENTS.map(a => {
          const got = !!p.achievements[a.id];
          return `<div class="ach-item ${got ? '' : 'locked'}">
            <span class="ach-ico">${a.icon}</span>
            <div><strong>${esc(a.name)}</strong><small>${esc(a.desc)}</small></div>
            <span class="ach-check">${got ? '✅' : '🔒'}</span>
          </div>`;
        }).join('')}
      </div>
      <div class="modal-actions"><button class="btn btn-primary" id="achClose">关闭</button></div>`)
      .querySelector('#achClose').onclick = () => this.closeModal();
  }

  // ---------- 隐藏辅助面板 ----------
  showAssistPanel({ inGame, enabled, levelId, auto, autoOptions }) {
    const running = !!auto?.running;
    const speeds = [1, 2, 4, 8];
    const labels = { 1: '1× 观摩', 2: '2× 流畅', 4: '4× 极速', 8: '8× 闪通' };
    const modal = this.openModal(`
      <div class="assist-head">🛠 辅助模式 ${enabled ? '已开启' : '已关闭'}</div>
      <p class="modal-sub">辅助能力仅修改本机数据；开启期间完成的关卡将永久标记为「辅助成绩」。</p>
      <div class="assist-auto">
        <div class="assist-auto-title">🤖 自动游玩 ${running ? `<span style="margin-left:auto;font-size:11px;color:#2b8ec7">运行中</span>` : ''}</div>
        <div style="font-size:11px;font-weight:800;color:#5a7896">演出速度</div>
        <div class="assist-seg">
          ${speeds.map(s => `<button data-speed="${s}" class="${autoOptions.speed === s ? 'sel' : ''}">${labels[s]}</button>`).join('')}
        </div>
        <div class="assist-checks">
          <label><input type="checkbox" id="asDeep" ${autoOptions.deep !== false ? 'checked' : ''}> 🧠 深潜求解（AI 极限算法）</label>
          <label><input type="checkbox" id="asUseItems" ${autoOptions.useItems ? 'checked' : ''}> 允许使用道具</label>
          <label><input type="checkbox" id="asChain" ${autoOptions.chain ? 'checked' : ''}> 连续闯关</label>
        </div>
        <button class="btn btn-auto btn-block ${running ? 'stop' : ''}" id="asAutoRun">
          ${running ? '■ 停止自动游玩' : '▶ 开始自动游玩'}
        </button>
        <div class="assist-auto-desc">默认启用「深潜求解」：直接接入 AI 极限突破的迭代加深、局面去重与终局胜路验证算法，每一步都优先锁定真正通向通关的路线；关闭则退回极速单步贪心。连续闯关会在结算后自动进入下一关或重试。</div>
      </div>
      <div class="assist-actions">
        <button class="btn btn-ghost" id="asToggle">${enabled ? '关闭辅助模式' : '开启辅助模式'}</button>
        ${inGame ? '<button class="btn btn-gold" id="asMoves">➕ 当前关卡 +10 步</button>' : ''}
        <button class="btn btn-gold" id="asItems">🎁 补满全部道具（每项 9）</button>
        <div>
          <div style="font-size:13px;font-weight:900;margin-bottom:4px">⏩ 跳关（解锁并直接进入）</div>
          <div class="assist-levels">${LEVELS.map(l => `<button class="assist-level-btn ${l.id === levelId && inGame ? 'cur' : ''}" data-jump="${l.id}">${l.id}</button>`).join('')}</div>
        </div>
      </div>
      <p class="assist-note">触发方式：入口页标题连点 7 次，或键盘 ↑↑↓↓←→←→BA。此面板不会出现在常规界面中。</p>
      <div class="modal-actions"><button class="btn btn-soft" id="asClose">关闭</button></div>`);
    modal.querySelector('#asClose').onclick = () => this.closeModal();
    modal.querySelector('#asToggle').onclick = () => { this.closeModal(); this.cb.onToggleAssist(!enabled); };
    modal.querySelector('#asItems')?.addEventListener('click', () => {
      this.cb.onAssistItems();
      this.toast('🛠 辅助：全部道具已补满', 'assist');
    });
    modal.querySelector('#asMoves')?.addEventListener('click', () => {
      this.closeModal();
      this.cb.onAssistMoves();
    });
    modal.querySelectorAll('[data-speed]').forEach(b => b.onclick = () => {
      this.cb.onAutoOption('speed', Number(b.dataset.speed));
      modal.querySelectorAll('[data-speed]').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    });
    modal.querySelector('#asDeep').onchange = e => this.cb.onAutoOption('deep', e.target.checked);
    modal.querySelector('#asUseItems').onchange = e => this.cb.onAutoOption('useItems', e.target.checked);
    modal.querySelector('#asChain').onchange = e => this.cb.onAutoOption('chain', e.target.checked);
    modal.querySelector('#asAutoRun').onclick = () => {
      this.closeModal();
      this.cb.onAutoControl(running ? 'stop' : 'start');
    };
    modal.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => {
      this.closeModal();
      this.cb.onAssistJump(Number(b.dataset.jump));
    });
  }

  // ---------- 无尽挑战入口 ----------
  showEndlessBoard() {
    const p = this.store.activeProfile;
    const e = p.endless || { best: 0, runs: [] };
    const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
    const modal = this.openModal(`
      <h2>♾️ 无尽挑战</h2>
      <p class="modal-sub">没有终点，只有更高的分数。每 6000 分自动奖励 +5 步！</p>
      <div class="endless-best">🏆 个人最高 ${e.best || 0} 分</div>
      <div class="endless-rank">
        ${e.runs?.length ? e.runs.map((r, i) => `
          <div class="endless-row ${i === 0 ? 'top' : ''}">
            <span class="rank-no">${medals[i] || i + 1}</span>
            <span>${new Date(r.at).toLocaleDateString('zh-CN')}</span>
            <span class="rank-score">${r.score.toLocaleString()}</span>
          </div>`).join('') : '<div class="endless-empty">还没有挑战记录，来创下第一个纪录吧 ✨</div>'}
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="endlessClose">返回</button>
        <button class="btn btn-primary" id="endlessGo">开始挑战 ▶</button>
      </div>`);
    modal.querySelector('#endlessClose').onclick = () => this.closeModal();
    modal.querySelector('#endlessGo').onclick = () => { this.closeModal(); this.cb.onStartEndless(); };
  }

  // ---------- 限时冲刺入口 ----------
  showTimedBoard() {
    const p = this.store.activeProfile;
    const t = p.timed || { best: 0, runs: [] };
    const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
    const modal = this.openModal(`
      <h2>⏱ 限时冲刺</h2>
      <p class="modal-sub">60 秒争分夺秒，每满 5000 分自动奖励 +10 秒！</p>
      <div class="endless-best">🏆 个人最高 ${t.best || 0} 分</div>
      <div class="endless-rank">
        ${t.runs?.length ? t.runs.map((r, i) => `
          <div class="endless-row ${i === 0 ? 'top' : ''}">
            <span class="rank-no">${medals[i] || i + 1}</span>
            <span>${new Date(r.at).toLocaleDateString('zh-CN')}</span>
            <span class="rank-score">${r.score.toLocaleString()}</span>
          </div>`).join('') : '<div class="endless-empty">还没有挑战记录，来创下第一个纪录吧 ✨</div>'}
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="timedClose">返回</button>
        <button class="btn btn-primary" id="timedGo">开始冲刺 ▶</button>
      </div>`);
    modal.querySelector('#timedClose').onclick = () => this.closeModal();
    modal.querySelector('#timedGo').onclick = () => { this.closeModal(); this.cb.onStartTimed(); };
  }

  // ---------- 每日挑战入口 ----------
  showDailyBoard(dateKey, rec, level) {
    const modal = this.openModal(`
      <h2>📅 每日挑战</h2>
      <p class="modal-sub">每天 0 点更新，所有玩家挑战同一关，做本地每日记录。</p>
      <div class="mode-cards">
        <div class="mode-card"><strong>今日日期</strong><small>${esc(dateKey)}</small></div>
        <div class="mode-card"><strong>今日目标</strong><small>${esc(level.goals.map(goalText).join(' · '))}</small></div>
      </div>
      <div class="endless-best">${rec?.score ? `🏆 今日最佳 ${rec.score} 分 · ${'★'.repeat(rec.stars)}${'☆'.repeat(3 - rec.stars)}` : '✨ 今日尚未挑战'}</div>
      <div class="modal-actions">
        <button class="btn btn-ghost" id="dailyClose">返回</button>
        <button class="btn btn-primary" id="dailyGo">${rec?.score ? '再次挑战 ▶' : '开始挑战 ▶'}</button>
      </div>`);
    modal.querySelector('#dailyClose').onclick = () => this.closeModal();
    modal.querySelector('#dailyGo').onclick = () => { this.closeModal(); this.cb.onStartDaily(); };
  }

  // ---------- 玩法图鉴 ----------
  showGuide() {
    const items = [
      ['⚡', '直线消除', '4 颗同色连成一线，消除整行或整列'],
      ['💥', '爆炸糖', 'L / T 形 5 连，炸开周围 3×3 区域'],
      ['🌈', '彩虹糖', '直线 5 连，与任意糖交换清空全场同色'],
      ['✨', '组合技', '两颗特效糖交换可触发十字、宽十字、大爆炸与全屏连锁'],
      ['🧪', '毒液', '每步向周围蔓延，消除其上糖果即可净化，切勿拖延'],
      ['🌀', '传送门', '糖果落入 A/B 或 C/D 会瞬移到另一端，制造跨区连锁'],
      ['🫧', '泡泡', '包裹糖果无法移动，在旁边消除 1 次即可戳破'],
      ['🎁', '礼盒', '在旁边消除 2 次拆开，爆出随机特效糖'],
      ['➡️', '传送带', '每步把整行糖果朝箭头方向推动一格'],
      ['🌟', '甜蜜能量', '消除积攒能量，满 100% 点击释放全屏风暴，不耗步数'],
      ['🧹', '全屏清扫', '道具：一次扫清全场糖果与一层障碍，不耗步数'],
      ['🍬', '剩余步数爆破', '通关后剩余步数自动变为特效糖依次引爆，冲刺三星'],
      ['🔥', '随机极难锻造', '按种子随机生成 5~6 步零道具棋盘，经提示/贪心/浅前瞻 0 通关与深潜 AI 真解双重标定'],
      ['🧠', '深潜求解算法', '迭代加深 + 局面去重 + 终局胜路验证：先算到终点再落子，普通辅助自动游玩亦已接入'],
      ['⬇️', '重力补位与落定弹跳', '消除后糖果按距离错峰加速下落、过冲回弹并轻轻停稳，全部落定才触发下一轮连锁'],
      ['🎚️', '动画节奏设置', '暂停菜单可选丝滑 / 标准 / 极速三档，按玩家档案独立保存'],
    ];
    this.openModal(`
      <h2>📖 玩法图鉴</h2>
      <p class="modal-sub">《开心消消乐》风格的经典机制与进阶组合，全部收录</p>
      <div class="guide-grid">
        ${items.map(([ico, name, desc]) => `
          <div class="guide-item"><span class="guide-ico">${ico}</span>
            <div><strong>${name}</strong><small>${desc}</small></div></div>`).join('')}
      </div>
      <div class="modal-actions"><button class="btn btn-primary" id="guideClose">明白了</button></div>`)
      .querySelector('#guideClose').onclick = () => this.closeModal();
  }

  // ---------- 图灵试炼：AI 级难度入口 ----------
  showTuringBoard() {
    const p = this.store.activeProfile;
    const rec = p?.turing || {};
    let selected = TURING.stages.findIndex((_, i) => !rec[i]?.aiSolved);
    if (selected < 0) selected = 0;
    const html = `
      <h2>🤖 图灵试炼 · AI 级难度</h2>
      <p class="modal-sub">零道具 · 6 色 · 6~7 步 · 多目标极限，只有深度前瞻才能通关</p>
      <div class="turing-hero">
        <strong>为什么这一关「只有 AI 能过」？</strong>
        <p>步数与目标按多步搜索的能力上限标定：人类直觉与单步贪心在同一棋盘上都会步数耗尽，而 AI 会推演未来 3 步，提前铺垫特效糖、卡准风暴时机，让一次消除同时击穿多个目标。你可以先手动挑战；一旦失败，AI 会自动从同一起始棋盘以 <b>0.5× 慢动作</b>演示破局，并逐步讲解用了什么方法。</p>
      </div>
      ${TURING.stages.map((s, i) => {
        const r = rec[i] || {};
        return `<div class="turing-stage-card ${i === selected ? 'sel' : ''}" data-turing-stage="${i}">
          <div class="turing-stage-no">${i + 1}</div>
          <div class="turing-stage-info">
            <strong>${esc(s.name)}</strong>
            <small>${esc(s.subtitle)} · ${s.moves} 步 · ${s.goals.map(goalText).join(' / ')}</small>
          </div>
          <div class="turing-stage-badges">
            <span class="turing-badge-ai">${r.aiSolved ? `🤖 已求解 ${r.aiBest}` : '🤖 待求解'}</span>
            <span class="turing-badge-human">${r.humanWins ? `👤 人类通关 ${r.humanWins} 次` : r.humanBest ? `👤 最佳 ${r.humanBest}` : '👤 未通关'}</span>
          </div>
        </div>`;
      }).join('')}
      <div class="turing-mode-actions">
        <button class="btn btn-primary" id="tuManual">✊ 手动挑战</button>
        <button class="btn btn-turing-go" id="tuReplay">🎬 看 AI 慢动作求解</button>
      </div>
      <div class="modal-actions"><button class="btn btn-soft" id="tuClose">返回</button></div>`;
    const modal = this.openModal(html);
    modal.querySelectorAll('[data-turing-stage]').forEach(card => card.onclick = () => {
      selected = Number(card.dataset.turingStage);
      modal.querySelectorAll('[data-turing-stage]').forEach(c => c.classList.remove('sel'));
      card.classList.add('sel');
    });
    modal.querySelector('#tuClose').onclick = () => this.closeModal();
    modal.querySelector('#tuManual').onclick = () => { this.closeModal(); this.cb.onStartTuring(selected, false); };
    modal.querySelector('#tuReplay').onclick = () => { this.closeModal(); this.cb.onStartTuring(selected, true); };
  }

  // ---------- AI 极限突破：零道具 · 唯一突破口入口 ----------
  showLimitBoard() {
    const p = this.store.activeProfile;
    const rec = p?.limit || {};
    let selected = LIMIT.stages.findIndex((_, i) => !rec[i]?.aiSolved);
    if (selected < 0) selected = 0;
    let forgedIndex = Math.floor(Math.random() * Math.max(1, FORGED_LEVELS.length));
    const forgedInfo = (idx) => {
      const lv = makeForgedLevel(idx);
      if (!lv) return '暂无随机极难地图';
      const c = lv.calibration || {};
      return `${lv.name} · ${lv.moves} 步 · ${lv.goals.map(goalText).join(' / ')} · AI ${c.aiScore || 0} 分真解验证 · 贪心仅 ${c.greedyScore || 0} 分`;
    };
    const html = `
      <h2>🔥 AI 极限突破</h2>
      <p class="modal-sub">零道具 · 5 步 · 唯一突破口 · AI 必须反复迭代重算</p>
      <div class="limit-hero">
        <strong>和「图灵试炼」有什么不同？</strong>
        <p>图灵试炼让 AI 向前看 3 步；这里把道具压到 <b>0</b>、步数压到 <b>5</b>，随机走法、提示走法、单步贪心、甚至 3 步浅前瞻全部 0 通关。AI 必须在同一局面上<b>连续加深到 4 层、逐轮推翻上一轮首选、回退重算</b>，再对全部合法起手逐一做反事实检验，才能锁定那条唯一能通关的突破口。回放默认 <b>0.1× 超慢分镜</b>，把每一轮的计算过程放给你看。</p>
        <div class="limit-stat"><span>🎯 唯一突破口</span><span>🔁 迭代加深 + 回退重算</span><span>🎬 0.05×~1× 超慢放</span><span>🎲 随机极难已标定</span></div>
      </div>
      ${LIMIT.stages.map((s, i) => {
        const r = rec[i] || {};
        return `<div class="turing-stage-card ${i === selected ? 'sel' : ''}" data-limit-stage="${i}">
          <div class="turing-stage-no" style="background:linear-gradient(135deg,#7a2140,#ff9f43)">${i + 1}</div>
          <div class="turing-stage-info">
            <strong>${esc(s.name)}</strong>
            <small>${esc(s.subtitle)} · ${s.moves} 步 · 道具 0 · ${s.goals.map(goalText).join(' / ')}</small>
          </div>
          <div class="turing-stage-badges">
            <span class="turing-badge-ai">${r.aiSolved ? `🤖 已破局 ${r.aiBest}` : '🤖 待破局'}</span>
            <span class="turing-badge-human">${r.humanWins ? `👤 人类通关 ${r.humanWins} 次` : r.humanBest ? `👤 最佳 ${r.humanBest}` : '👤 未通关'}</span>
          </div>
        </div>`;
      }).join('')}
      <div class="turing-stage-card forged-card" data-forged="1">
        <div class="turing-stage-no" style="background:linear-gradient(135deg,#8e2de2,#ff6b6b)">🎲</div>
        <div class="turing-stage-info">
          <strong>随机极难锻造 · ${FORGED_LEVELS.length} 张已标定棋局</strong>
          <small id="liForgedInfo">${esc(forgedInfo(forgedIndex))}</small>
        </div>
        <div class="turing-stage-badges">
          <span class="turing-badge-ai">🤖 AI 真解验证</span>
          <span class="turing-badge-human">👤 直觉 0 通关</span>
        </div>
      </div>
      <div class="limit-mode-actions">
        <button class="btn btn-primary" id="liManual">✊ 手动挑战</button>
        <button class="btn btn-turing-go" id="liReplay">🎬 看 AI 反复计算</button>
        <button class="btn btn-gold" id="liForgedRandom">🎲 换一张随机极难</button>
        <button class="btn btn-soft" id="liCustom">⚙️ 自定义极限</button>
      </div>
      <div class="modal-actions"><button class="btn btn-soft" id="liClose">返回</button></div>`;
    const modal = this.openModal(html);
    const markSel = (card) => {
      modal.querySelectorAll('[data-limit-stage],[data-forged]').forEach(c => c.classList.remove('sel'));
      card?.classList.add('sel');
    };
    modal.querySelectorAll('[data-limit-stage]').forEach(card => card.onclick = () => {
      selected = Number(card.dataset.limitStage);
      markSel(card);
    });
    const forgedCard = modal.querySelector('[data-forged]');
    forgedCard.onclick = () => { selected = 'forged'; markSel(forgedCard); };
    modal.querySelector('#liForgedRandom').onclick = () => {
      forgedIndex = (forgedIndex + 1 + Math.floor(Math.random() * Math.max(1, FORGED_LEVELS.length - 1))) % Math.max(1, FORGED_LEVELS.length);
      modal.querySelector('#liForgedInfo').textContent = forgedInfo(forgedIndex);
      selected = 'forged';
      markSel(forgedCard);
    };
    const startSelected = (replay) => {
      this.closeModal();
      if (selected === 'forged') this.cb.onStartForged(forgedIndex, replay);
      else this.cb.onStartLimit(selected, replay);
    };
    modal.querySelector('#liClose').onclick = () => this.closeModal();
    modal.querySelector('#liManual').onclick = () => startSelected(false);
    modal.querySelector('#liReplay').onclick = () => startSelected(true);
    modal.querySelector('#liCustom').onclick = () => { this.closeModal(); this.cb.onOpenLimitCustom(); };
  }

  // ---------- 自定义极限模式（步数 / 道具配额 / 目标强度 / AI 算力 / 回放与轨迹） ----------
  showLimitCustom(opts = {}) {
    const o = { ...LIMIT.defaultOptions, ...opts };
    let forgedIndex = o.mapIndex || 0;
    const forgedLabel = () => {
      const lv = makeForgedLevel(forgedIndex);
      if (!lv) return '';
      const c = lv.calibration || {};
      return `${lv.name} · AI ${c.aiScore || 0} 分真解验证 · 贪心 ${c.greedyScore || 0} 分`;
    };
    const html = `
      <h2>⚙️ 自定义 AI 极限模式</h2>
      <p class="modal-sub">自己设定苛刻条件，看 AI 反复推演能打到什么极限</p>
      <div class="limit-options">
        <div class="limit-opt-group">
          <h4>🎮 关卡条件</h4>
          <label class="opt-row">地图来源 <select id="lcMapMode"><option value="fixed" ${!o.randomMap ? 'selected' : ''}>固定标定棋盘（可调步数/目标）</option><option value="random" ${o.randomMap ? 'selected' : ''}>🎲 随机极难锻造（已验证真解）</option></select></label>
          <label class="opt-row" id="lcForgedRow" style="${o.randomMap ? '' : 'display:none'}">当前棋局 <b id="lcForgedName" style="font-size:10px">${esc(forgedLabel())}</b> <button class="btn btn-ghost" id="lcForgedNext" type="button" style="padding:2px 7px;font-size:10px">🎲 换一张</button></label>
          <label class="opt-row">可用步数 <input type="range" id="lcMoves" min="3" max="10" step="1" value="${o.moves}"><b id="lcMovesVal">${o.moves} 步</b></label>
          <label class="opt-row">道具配额 <select id="lcItems"><option value="0" ${o.itemQuota === 0 ? 'selected' : ''}>0（零道具 · 纯推演）</option><option value="1" ${o.itemQuota === 1 ? 'selected' : ''}>1（仅 1 件）</option><option value="2" ${o.itemQuota === 2 ? 'selected' : ''}>2（极少）</option></select></label>
          <label class="opt-row">目标强度 <select id="lcScale"><option value="0.75" ${o.goalScale === 0.75 ? 'selected' : ''}>×0.75 宽松</option><option value="0.9" ${o.goalScale === 0.9 ? 'selected' : ''}>×0.9 标准</option><option value="1" ${o.goalScale === 1 ? 'selected' : ''}>×1.0 极限</option><option value="1.15" ${o.goalScale === 1.15 ? 'selected' : ''}>×1.15 超极限</option><option value="1.3" ${o.goalScale === 1.3 ? 'selected' : ''}>×1.3 未知领域</option></select></label>
          <label class="opt-row">棋盘变体 <input type="number" id="lcSeed" min="0" max="99" value="${o.seedOffset || 0}"></label>
        </div>
        <div class="limit-opt-group">
          <h4>🧠 AI 推演算力</h4>
          <label class="opt-row">最大前瞻深度 <select id="lcDepth"><option value="3" ${o.depth === 3 ? 'selected' : ''}>3 层（浅）</option><option value="4" ${o.depth === 4 ? 'selected' : ''}>4 层（极限）</option><option value="5" ${o.depth === 5 ? 'selected' : ''}>5 层（深潜）</option></select></label>
          <label class="opt-row">反复计算轮数 <select id="lcRounds"><option value="2" ${o.rounds === 2 ? 'selected' : ''}>2 轮</option><option value="3" ${o.rounds === 3 ? 'selected' : ''}>3 轮</option><option value="4" ${o.rounds === 4 ? 'selected' : ''}>4 轮</option></select></label>
        </div>
        <div class="limit-opt-group">
          <h4>🎬 慢动作与显示</h4>
          <label class="opt-row">回放倍速 <select id="lcSpeed">
            <option value="0.05" ${o.speed === 0.05 ? 'selected' : ''}>0.05×（极慢分镜）</option>
            <option value="0.1" ${o.speed === 0.1 ? 'selected' : ''}>0.1×（超慢）</option>
            <option value="0.25" ${o.speed === 0.25 ? 'selected' : ''}>0.25×</option>
            <option value="0.5" ${o.speed === 0.5 ? 'selected' : ''}>0.5×</option>
            <option value="1" ${o.speed === 1 ? 'selected' : ''}>1×</option>
          </select></label>
          <label class="opt-row">每轮思考停顿 <input type="range" id="lcThink" min="300" max="3000" step="100" value="${o.thinkMs}"><b id="lcThinkVal">${o.thinkMs}ms</b></label>
          <label class="opt-check"><input type="checkbox" id="lcTrace" ${o.showTrajectory ? 'checked' : ''}> 显示 AI 推演轨迹（突破口 / 候选连线 / 后续路线）</label>
          <label class="opt-check"><input type="checkbox" id="lcCompute" ${o.showComputation ? 'checked' : ''}> 显示逐轮反复计算日志</label>
          <label class="opt-check"><input type="checkbox" id="lcCands" ${o.showCandidates ? 'checked' : ''}> 显示候选对比与淘汰原因</label>
          <label class="opt-check"><input type="checkbox" id="lcStep" ${o.stepMode ? 'checked' : ''}> 逐帧单步模式（每步点 ▶| 才推进）</label>
        </div>
      </div>
      <p class="modal-sub" style="font-size:10px">注：AI 始终零道具纯推演，道具配额仅给人类使用；设置会保存在当前玩家档案，刷新后依旧生效。</p>
      <div class="modal-actions">
        <button class="btn btn-soft" id="lcReset">恢复默认</button>
        <button class="btn btn-primary" id="lcSave">保存设置</button>
        <button class="btn btn-turing-go" id="lcStart">🎬 生成并开始</button>
      </div>`;
    const modal = this.openModal(html);
    const read = () => ({
      moves: Number(modal.querySelector('#lcMoves').value),
      itemQuota: Number(modal.querySelector('#lcItems').value),
      goalScale: Number(modal.querySelector('#lcScale').value),
      seedOffset: Number(modal.querySelector('#lcSeed').value) || 0,
      depth: Number(modal.querySelector('#lcDepth').value),
      rounds: Number(modal.querySelector('#lcRounds').value),
      speed: Number(modal.querySelector('#lcSpeed').value),
      thinkMs: Number(modal.querySelector('#lcThink').value),
      showTrajectory: modal.querySelector('#lcTrace').checked,
      showComputation: modal.querySelector('#lcCompute').checked,
      showCandidates: modal.querySelector('#lcCands').checked,
      stepMode: modal.querySelector('#lcStep').checked,
      randomMap: modal.querySelector('#lcMapMode').value === 'random',
      mapIndex: forgedIndex,
    });
    const syncMapMode = () => {
      const isRandom = modal.querySelector('#lcMapMode').value === 'random';
      modal.querySelector('#lcForgedRow').style.display = isRandom ? '' : 'none';
      modal.querySelector('#lcForgedName').textContent = forgedLabel();
    };
    modal.querySelector('#lcMapMode').onchange = syncMapMode;
    modal.querySelector('#lcForgedNext').onclick = () => {
      forgedIndex = (forgedIndex + 1) % Math.max(1, FORGED_LEVELS.length);
      syncMapMode();
    };
    modal.querySelector('#lcMoves').oninput = e => { modal.querySelector('#lcMovesVal').textContent = `${e.target.value} 步`; };
    modal.querySelector('#lcThink').oninput = e => { modal.querySelector('#lcThinkVal').textContent = `${e.target.value}ms`; };
    modal.querySelector('#lcSave').onclick = () => { this.cb.onSaveLimitOptions(read(), false); this.closeModal(); this.toast('自定义设置已保存'); };
    modal.querySelector('#lcReset').onclick = () => { this.closeModal(); this.showLimitCustom(LIMIT.defaultOptions); };
    modal.querySelector('#lcStart').onclick = () => { const v = read(); this.cb.onSaveLimitOptions(v, true); this.closeModal(); };
  }

  // ---------- AI 推算台（右侧栏可见性与折叠同步） ----------
  syncAiSide() {
    const side = this.el('aiSide');
    const wrap = this.el('gameWrap');
    const visible = ['aiNarration', 'aiComputeLog', 'replayBar']
      .some(id => { const n = this.el(id); return n && !n.classList.contains('hidden'); });
    const narrow = window.innerWidth < 900;
    if (this._aiSideNarrow !== undefined && this._aiSideNarrow !== narrow) {
      side?.classList.toggle('compact', narrow);
    }
    this._aiSideNarrow = narrow;
    const folded = !!side?.classList.contains('folded');
    const compact = !!side?.classList.contains('compact');
    side?.classList.toggle('hidden', !visible);
    wrap?.classList.toggle('ai-side-open', visible && !folded);
    this.el('btnAiSideOpen')?.classList.toggle('hidden', !(visible && folded && !narrow));
    const foldBtn = this.el('btnAiSideFold');
    if (foldBtn) foldBtn.textContent = narrow && compact ? '展开 ▾' : '收起 ▸';
    if (visible && !folded) requestAnimationFrame(() => this.cb.onGameResize?.());
  }

  toggleAiSide(fold) {
    const side = this.el('aiSide');
    if (!side) return;
    const key = window.innerWidth < 900 ? 'compact' : 'folded';
    const next = typeof fold === 'boolean' ? fold : !side.classList.contains(key);
    side.classList.toggle(key, next);
    this.syncAiSide();
  }

  // ---------- AI 逐步战术解说 ----------
  renderTuringNarration(analysis, pending = false, options = {}) {
    const box = this.el('aiNarration');
    if (!box) return;
    if (!analysis) { box.classList.add('hidden'); this.syncAiSide(); return; }
    const e = analysis.explanation;
    const showCands = options.showCandidates !== false;
    const cands = showCands ? (analysis.candidates || []).map(c =>
      `<span class="ai-cand ${c.label === analysis.chosenLabel ? 'pick' : ''}">${esc(c.label)} ${c.win ? '✓通关' : `+${c.gain}`}</span>`).join('') : '';
    const meta = pending ? '推演中…'
      : analysis.extreme
        ? `${analysis.iterations} 轮迭代 · ${analysis.rollbacks} 次回退 · ${e.nodes} 分支 · 可行度 ${analysis.feasibility}%`
        : `前瞻 ${e.depth} 层 · ${e.nodes} 分支 · 可行度 ${analysis.feasibility}%`;
    const badge = analysis.uniqueBreakthrough ? '<span class="ai-breakthrough">★ 唯一突破口</span>' : '';
    box.innerHTML = `
      <div class="ai-nar-head">
        <span class="ai-method">${esc(e.method)}</span>${badge}
        <span class="ai-meta">${esc(meta)}</span>
      </div>
      <div class="ai-headline">${esc(pending ? `AI 正在推演：${e.headline}` : e.headline)}</div>
      <div class="ai-why">${esc(e.why)}</div>
      <div class="ai-effect">📈 ${esc(e.effect)}</div>
      <div class="ai-lesson">💡 方法：${esc(e.lesson)}</div>
      ${cands ? `<div class="ai-cands">${cands}</div>` : ''}
      ${!pending && analysis.plan?.length > 1 ? `<div class="ai-plan">🗺 后续路线：${esc(analysis.plan.slice(1).join(' → '))}</div>` : ''}`;
    box.classList.remove('hidden');
    this.syncAiSide();
  }

  renderComputeLog(analysis, activeIndex = 0, options = {}) {
    const box = this.el('aiComputeLog');
    if (!box) return;
    const log = analysis?.computationLog || [];
    if (!log.length || options.showComputation === false) { box.classList.add('hidden'); this.syncAiSide(); return; }
    const rows = log.map((l, i) => `
      <div class="compute-row ${i === activeIndex ? 'active' : ''} ${l.rollback ? 'rollback' : ''} ${l.probe ? 'probe' : ''}">
        <b>${esc(l.headline)}</b>
        <small>${esc(l.detail)}</small>
      </div>`).join('');
    box.innerHTML = `
      <div class="ai-compute-head">🧮 AI 反复计算 · 第 ${Math.min(activeIndex + 1, log.length)} / ${log.length} 镜头
        <span class="ai-meta">累计 ${(analysis.totalNodes || analysis.nodes || 0).toLocaleString()} 分支 · 回退 ${analysis.rollbacks || 0} 次</span>
      </div>${rows}`;
    box.classList.remove('hidden');
    box.querySelector('.compute-row.active')?.scrollIntoView({ block: 'nearest' });
    this.syncAiSide();
  }

  hideComputeLog() {
    this.el('aiComputeLog')?.classList.add('hidden');
    this.syncAiSide();
  }

  hideTuringNarration() {
    this.el('aiNarration')?.classList.add('hidden');
    this.hideComputeLog();
    this.syncAiSide();
  }

  updateReplayBar(state) {
    const bar = this.el('replayBar');
    if (!bar) return;
    bar.classList.toggle('hidden', !state?.active);
    this.syncAiSide();
    if (!state?.active) return;
    bar.querySelectorAll('[data-replay-speed]').forEach(b => {
      b.classList.toggle('sel', Number(b.dataset.replaySpeed) === state.speed);
    });
    this.el('btnReplayPause').textContent = state.paused ? '▶' : '⏸';
    this.el('btnReplayTrace')?.classList.toggle('on', state.showTrajectory !== false);
    this.el('btnReplayStep')?.classList.toggle('step-on', !!state.stepMode);
    const tag = bar.querySelector('.replay-tag');
    if (tag) tag.textContent = state.kind === 'limit' ? '🔥 AI 极限超慢分镜' : '🎬 AI 慢动作破局';
  }

  // ---------- AI 慢动作破局后的战术复盘 ----------
  showTuringReplayReview({ level, human, ai, summary, records }) {
    const isLimit = !!level.limit;
    const stepHtml = (records || []).map(r => {
      const e = r.explanation;
      const extra = isLimit
        ? ` <span style="color:#7a4fd8">↻ 迭代 ${r.iterations || 0} / 回退 ${r.rollbacks || 0}</span>${r.uniqueBreakthrough ? ' <span style="color:#d97706">★ 唯一突破口</span>' : ''}`
        : '';
      return `<div class="review-step">
        <b>第 ${r.step} 步 · ${esc(e.method)}</b>${e.divergence ? ' <span style="color:#d54d82">↗ 主动改道</span>' : ''}${extra}
        <div>${esc(e.headline)}</div>
        <small>${esc(e.effect)}</small>
      </div>`;
    }).join('');
    const badges = (summary.methods || []).map(m =>
      `<span class="ai-cand pick" style="margin:2px">${esc(m.name)} ×${m.count}</span>`).join('');
    const html = `
      <h2>${isLimit ? '🔥 AI 极限破局完成' : '🎬 AI 慢动作破局完成'}</h2>
      <p class="modal-sub">${level.custom ? '自定义极限棋盘' : `第 ${level.turingStage + 1} 关`} · ${esc(level.name)} · 人类 vs AI 同棋盘对照</p>
      ${isLimit ? `<div class="limit-hero" style="margin:0 0 8px"><strong>AI 到底算了多少次？</strong><p>迭代加深 <b>${summary.totalIterations}</b> 轮 · 回退重算 <b>${summary.totalRollbacks}</b> 次 · 累计推演 <b>${(summary.totalComputations || summary.totalNodes).toLocaleString()}</b> 个分支 · 唯一突破口 <b>${summary.uniqueSteps}</b> 步</p></div>` : ''}
      <div class="review-score-row">
        <div class="review-score-box">
          <strong>👤 人类本局</strong>
          <span class="rv-num">${human?.score || 0}</span>
          <small>${human?.win ? '通关！' : '步数耗尽，目标未达成'}</small>
        </div>
        <div class="review-score-box ai">
          <strong>🤖 AI 深度求解</strong>
          <span class="rv-num">${ai.score}</span>
          <small>${ai.win ? `✅ 全部达成 · 用 ${records.length} 步` : '未达成'}</small>
        </div>
      </div>
      <div style="text-align:left;margin:6px 0"><span style="font-size:11px;font-weight:900;color:#5a4a8a">AI 使用的战术：</span>${badges}</div>
      <div class="review-steps">${stepHtml}</div>
      <div class="review-note"><b>${isLimit ? '为什么人类绝对达不到' : '为什么人类做不到'}：</b>${esc(summary.verdict)}</div>
      <div class="review-note"><b>AI 靠什么分析：</b>${esc(summary.tech)}</div>
      <div class="modal-actions">
        <button class="btn btn-soft" id="rvMap">关卡地图</button>
        <button class="btn btn-ghost" id="rvRetry">✊ 我再试一次</button>
        ${isLimit
          ? '<button class="btn btn-soft" id="rvCustom">⚙️ 自定义</button>'
          : ''}
        ${!level.custom && (isLimit ? level.turingStage + 1 < LIMIT.stages.length : level.turingStage + 1 < TURING.stages.length)
          ? '<button class="btn btn-turing-go" id="rvNext">下一关 ▶</button>' : ''}
      </div>`;
    const modal = this.openModal(html, { dismissible: false });
    const start = (replay, stage) => {
      this.closeModal();
      if (isLimit) this.cb.onStartLimit(stage, replay);
      else this.cb.onStartTuring(stage, replay);
    };
    modal.querySelector('#rvMap').onclick = () => { this.closeModal(); this.cb.onBackToMap(); };
    modal.querySelector('#rvRetry').onclick = () => start(false, level.turingStage);
    modal.querySelector('#rvCustom')?.addEventListener('click', () => {
      this.closeModal(); this.cb.onOpenLimitCustom();
    });
    modal.querySelector('#rvNext')?.addEventListener('click', () => start(true, level.turingStage + 1));
  }

  showTuringHumanWin({ level, score, aiBest }) {
    const isLimit = !!level.limit;
    const html = `
      <h2>🏆 人类攻克${isLimit ? 'AI 极限突破' : '图灵试炼'}！</h2>
      <p class="modal-sub">第 ${level.turingStage + 1} 关 · ${esc(level.name)} · 零道具纯推演</p>
      <div class="result-stars"><span class="result-star on">★</span><span class="result-star on">★</span><span class="result-star on">★</span></div>
      <div class="result-score">${score}</div>
      <div class="review-note" style="margin-top:10px">你完成了连单步贪心与 3 步浅前瞻都过不去的极限关卡${aiBest ? `，本关 AI 求解成绩为 ${aiBest} 分` : ''}。想看看 AI 反复计算后会怎么走？可以播放超慢分镜对照路线。</div>
      <div class="modal-actions">
        <button class="btn btn-soft" id="hwMap">关卡地图</button>
        <button class="btn btn-turing-go" id="hwAI">🎬 看 AI 怎么过</button>
      </div>`;
    const modal = this.openModal(html, { dismissible: false });
    modal.querySelector('#hwMap').onclick = () => { this.closeModal(); this.cb.onBackToMap(); };
    modal.querySelector('#hwAI').onclick = () => {
      this.closeModal();
      if (isLimit) this.cb.onStartLimit(level.turingStage, true);
      else this.cb.onStartTuring(level.turingStage, true);
    };
  }
}
