// ============================================================
// 糖果奇缘 · Canvas 棋盘渲染与分步动画
// ============================================================
import { ROWS, COLS, GEM_TYPES, RAINBOW_TYPE, SPECIAL } from './config.js';
import { drawStar } from './effects.js';

const THEMES = {
  meadow: { bg1: '#fff5e6', bg2: '#ffe2ec', tile1: '#fffdf8', tile2: '#fff1f6', edge: '#ffd9e5' },
  ice: { bg1: '#eafaff', bg2: '#e3f0ff', tile1: '#f7fdff', tile2: '#e9f7ff', edge: '#c5e9fa' },
  garden: { bg1: '#f0fff4', bg2: '#ffeaf4', tile1: '#fbfffb', tile2: '#f0fbf1', edge: '#ccecd4' },
  canyon: { bg1: '#fff2e2', bg2: '#ffe6dc', tile1: '#fffcf6', tile2: '#fff0e2', edge: '#f3d3b6' },
  candy: { bg1: '#fff0fb', bg2: '#e8f5ff', tile1: '#fffaff', tile2: '#f9ecff', edge: '#ebd0f7' },
  finale: { bg1: '#f2e9ff', bg2: '#ffe3f1', tile1: '#fffaff', tile2: '#f3ebff', edge: '#dfc7f8' },
  swamp: { bg1: '#f6eaff', bg2: '#e6f7f1', tile1: '#fdf9ff', tile2: '#f0e9fb', edge: '#d9c4ee' },
};

function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
// 重力下落：前段自由落体加速，撞地后以固定像素过冲回弹到目标格
// ov 是「过冲像素 / 总位移」，保证无论下落 1 格还是 8 格，过冲量都恒定，杜绝穿模
function fallProgress(u, ov = 0) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const impact = 0.8;
  if (u <= impact) return Math.pow(u / impact, 1.85) * (1 + ov);
  const w = (u - impact) / (1 - impact);
  return 1 + ov * (1 - w) * (1 - w);
}
function easeFall(t) { return fallProgress(t, 0.05); }
function clamp01(x) { return Math.max(0, Math.min(1, x)); }
function gemColor(gem) {
  if (!gem || gem.type >= RAINBOW_TYPE) return '#ffd60a';
  return GEM_TYPES[gem.type]?.color || '#ffd60a';
}
function cloneSnapshot(snap) {
  return snap ? snap.map(row => row.map(c => ({ ...c, gem: c.gem ? { ...c.gem } : null }))) : null;
}

// 从「下落前」视图与重力事件重建「重力后、传送门前」的棋盘，避免按终局快照 id 反查造成错位
function buildAfterGravity(before, phase) {
  if (!before) return null;
  const snap = cloneSnapshot(before);
  for (const m of phase.moves || []) {
    snap[m.toR][m.toC].gem = { ...m.gem };
    snap[m.fromR][m.fromC].gem = null;
  }
  for (const s of phase.spawns || []) snap[s.r][s.c].gem = { ...s.gem };
  return snap;
}

// 纯函数：把重力阶段展开成逐颗糖果的独立时间轴、传送门弧线与落定停驻时长
export function buildFallPlan(phase, { rows, pad, cell, mult = 1, center, before = null }) {
  const overshootPx = cell * 0.055;
  const spanFor = (distPx) => {
    const d = Math.max(0.6, distPx / cell);
    return (0.14 + 0.27 * Math.sqrt(d / 8)) * mult;
  };
  const items = [];
  // 同列按目标行从下到上错峰启动：下方先腾出空位，上方糖果随后跟上
  const groups = new Map();
  for (const m of phase.moves || []) {
    const arr = groups.get(m.fromC) || [];
    arr.push(m); groups.set(m.fromC, arr);
  }
  for (const arr of groups.values()) {
    arr.sort((a, b) => b.toR - a.toR);
    arr.forEach((m, idx) => {
      const from = center(m.fromR, m.fromC), to = center(m.toR, m.toC);
      const dist = Math.max(1, to.y - from.y);
      const delay = Math.min(0.05 * mult, idx * 0.014 * mult);
      items.push({
        id: m.gem.id, gem: m.gem,
        fromX: from.x, fromY: from.y, toX: to.x, toY: to.y,
        delay, span: spanFor(dist),
        overshootRatio: Math.min(0.14, overshootPx / dist),
        color: gemColor(m.gem), isSpawn: false,
      });
    });
  }
  // 同列补位糖在棋盘上方纵向排队，目标越靠下越先启动、越先落定
  const colCount = new Map();
  for (const sp of [...(phase.spawns || [])].sort((a, b) => b.r - a.r || a.c - b.c)) {
    const j = colCount.get(sp.c) || 0;
    colCount.set(sp.c, j + 1);
    const to = center(sp.r, sp.c);
    const startY = pad - cell * (0.62 + j * 0.98);
    const dist = Math.max(1, to.y - startY);
    const delay = Math.min(0.08 * mult, (0.02 + j * 0.018) * mult);
    items.push({
      id: sp.gem.id, gem: sp.gem,
      fromX: to.x, fromY: startY, toX: to.x, toY: to.y,
      delay, span: spanFor(dist),
      overshootRatio: Math.min(0.1, overshootPx / dist),
      color: gemColor(sp.gem), isSpawn: true,
    });
  }
  const moveDur = Math.max(0.18 * mult, ...items.map(it => it.delay + it.span));
  const settleDur = 0.09 * mult;
  const afterGravity = buildAfterGravity(before, phase);
  const finalView = cloneSnapshot(afterGravity);
  const teleportItems = [];
  const teleportIds = new Set();
  const impactOf = (id) => {
    const it = items.find(x => x.id === id);
    return it ? it.delay + it.span * 0.8 : 0;
  };
  for (const t of phase.teleports || []) {
    if (!afterGravity || !finalView) continue;
    const ga = afterGravity[t.fromR]?.[t.fromC]?.gem;
    const gb = afterGravity[t.toR]?.[t.toC]?.gem;
    if (!ga || !gb) continue;
    finalView[t.fromR][t.fromC].gem = gb;
    finalView[t.toR][t.toC].gem = ga;
    const p1 = center(t.fromR, t.fromC), p2 = center(t.toR, t.toC);
    const start = Math.max(moveDur * 0.82, impactOf(ga.id), impactOf(gb.id));
    const span = 0.24 * mult;
    teleportItems.push({ id: ga.id, gem: ga, fromX: p1.x, fromY: p1.y, toX: p2.x, toY: p2.y, start, span, color: gemColor(ga) });
    teleportItems.push({ id: gb.id, gem: gb, fromX: p2.x, fromY: p2.y, toX: p1.x, toY: p1.y, start, span, color: gemColor(gb) });
    teleportIds.add(ga.id); teleportIds.add(gb.id);
  }
  const dur = Math.max(moveDur, ...teleportItems.map(t => t.start + t.span)) + settleDur;
  return { dur, moveDur, settleDur, items, teleportItems, teleportIds, afterGravity, finalView, overshootPx };
}

export { easeFall, fallProgress };

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export class BoardRenderer {
  constructor(canvas, effects) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.effects = effects;
    this.pad = 8;
    this.cell = 54;
    this.size = COLS * this.cell + this.pad * 2;
    this.theme = 'meadow';
    this.view = null;
    this.anim = null;
    this.selected = null;
    this.hint = null;
    this.hintKind = 'hint';
    this.trajectory = null;
    this.speed = 1;
    this.animProfile = 'silky';
    this.animMult = 1.25;
    this.elapsed = 0;
    this.dpr = 1;
    this._lastTime = 0;
    this._stageEl = canvas.parentElement;
    this._lastStageW = 0;
    this._lastStageH = 0;
    this.resize();
    if (window.ResizeObserver && this._stageEl) {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this._stageEl);
    }
    this.start();
  }

  resize() {
    const stage = this._stageEl || this.canvas.parentElement;
    if (!stage) return;
    const sw = stage.clientWidth, sh = stage.clientHeight;
    this._lastStageW = sw; this._lastStageH = sh;
    const availW = Math.max(200, sw - 4);
    const availH = Math.max(200, sh - 4);
    const side = Math.floor(Math.min(availW, availH, 620));
    this.pad = Math.round(side * 0.022);
    this.cell = Math.floor((side - this.pad * 2) / COLS);
    this.size = this.cell * COLS + this.pad * 2;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.style.width = `${this.size}px`;
    this.canvas.style.height = `${this.size}px`;
    this.canvas.width = Math.round(this.size * this.dpr);
    this.canvas.height = Math.round(this.size * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  start() {
    if (this._running) return;
    this._running = true;
    const loop = (ts) => {
      const dt = this._lastTime ? Math.min(0.1, (ts - this._lastTime) / 1000) : 0.016;
      this._lastTime = ts;
      this._lastDt = dt;
      this.elapsed += dt;
      this.effects.update(dt);
      this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  center(r, c) {
    return { x: this.pad + (c + 0.5) * this.cell, y: this.pad + (r + 0.5) * this.cell };
  }

  pointToCell(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (this.size / rect.width);
    const y = (clientY - rect.top) * (this.size / rect.height);
    const c = Math.floor((x - this.pad) / this.cell);
    const r = Math.floor((y - this.pad) / this.cell);
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return null;
    return { r, c };
  }

  setBoard(snapshot, theme, level = null) {
    // 切换关卡/模式时若仍有未完成的阶段动画，必须兑现 Promise，避免 playPhases 永久挂起
    if (this._finish) { const fn = this._finish; this._finish = null; fn(); }
    this.view = cloneSnapshot(snapshot);
    if (theme) this.theme = theme;
    this.levelConveyors = level?.conveyors || [];
    this.anim = null;
  }

  setSelected(pos) { this.selected = pos; }
  setHint(pair, kind = 'hint') { this.hint = pair; this.hintKind = kind; }
  setTrajectory(data) { this.trajectory = data || null; }
  setSpeed(mult = 1) { this.speed = Math.max(0.05, Math.min(12, mult)); }
  setAnimProfile(name) {
    const mult = { silky: 1.15, normal: 0.95, fast: 0.6 }[name] ?? 1.15;
    this.animProfile = { silky: 1.15, normal: 0.95, fast: 0.6 }[name] ? name : 'silky';
    this.animMult = mult;
  }
  getAnimMult() { return this.animMult; }

  // 播放一个逻辑阶段，返回 Promise
  animatePhase(phase, engine) {
    return new Promise(resolve => {
      const fx = this.effects;
      const M = this.animMult;
      switch (phase.type) {
        case 'swap':
        case 'swapBack': {
          const valid = phase.type === 'swap';
          const a = valid ? phase.a : phase.b;
          const b = valid ? phase.b : phase.a;
          const gemA = this.view[a.r][a.c].gem;
          const gemB = this.view[b.r][b.c].gem;
          const dur = (valid ? 0.19 : 0.3) * M;
          this.anim = {
            kind: 'swap', t: 0, dur,
            fromA: this.center(a.r, a.c), toA: this.center(b.r, b.c), gemA,
            fromB: this.center(b.r, b.c), toB: this.center(a.r, a.c), gemB,
            arc: valid ? this.cell * 0.14 : this.cell * 0.2,
            back: !valid,
          };
          if (valid) {
            // 逻辑已交换，视图同步交换
            const tmp = this.view[a.r][a.c].gem;
            this.view[a.r][a.c].gem = this.view[b.r][b.c].gem;
            this.view[b.r][b.c].gem = tmp;
          }
          this._finish = resolve;
          break;
        }
        case 'clear': {
          // 错峰演出：光束 → 果汁波浪 → 障碍碎裂 → 飘字 → 特效糖汇聚
          const pendingFx = [];
          (phase.fx || []).forEach((f, i) => pendingFx.push({ at: 0.01 + i * 0.012, run: () => this.playSpecialFx(f) }));
          phase.pops.forEach((p, i) => {
            const { x, y } = this.center(p.r, p.c);
            const def = p.gem.type >= RAINBOW_TYPE ? null : GEM_TYPES[p.gem.type];
            const color = def ? def.color : '#ffd60a';
            pendingFx.push({
              at: Math.min(0.15, i * 0.008),
              run: () => {
                fx.juice(x, y, color, def ? def.light : '#fff');
                if (p.gem.special) fx.ring(x, y, '#fff3a3', this.cell * 0.9, 3);
              },
            });
          });
          phase.damage.forEach((d, i) => {
            const { x, y } = this.center(d.r, d.c);
            pendingFx.push({
              at: 0.04 + Math.min(0.08, i * 0.005),
              run: () => {
                if (d.destroyed) {
                  if (d.kind === 'ice') fx.iceShards(x, y);
                  else if (d.kind === 'snow') fx.snowPuff(x, y);
                  else if (d.kind === 'stone') fx.stoneDebris(x, y);
                  else if (d.kind === 'chain') fx.chainSpark(x, y);
                  else if (d.kind === 'poison') fx.poisonPop(x, y);
                  else if (d.kind === 'bubble') fx.bubblePop(x, y);
                  else if (d.kind === 'gift') fx.giftOpen(x, y);
                } else fx.burst(x, y, '#ffffff', 4, { size: 3, speed: 90 });
              },
            });
          });
          if (phase.score > 0) {
            const first = phase.pops[0] || phase.damage[0] || { r: 3, c: 3 };
            const { x, y } = this.center(first.r, first.c);
            pendingFx.push({ at: 0.1, run: () => fx.floatText(x, y - this.cell * 0.25, `+${phase.score}`, '#fff3a3', Math.max(16, this.cell * 0.42), '#b04a00') });
          }
          if (phase.combo >= 2) {
            pendingFx.push({
              at: 0.06,
              run: () => {
                fx.floatText(this.size / 2, this.size * 0.42, `${phase.combo} 连击!`, '#fff', Math.max(22, this.cell * 0.62), '#e6396f');
                fx.comboGlow(phase.combo, this.size);
                if (phase.combo >= 3) fx.flash(phase.combo >= 5 ? '#ff9f1c' : '#ffd60a', 0.2 + Math.min(0.2, phase.combo * 0.03), 0.3);
              },
            });
          }
          if (phase.specialCreated) {
            const s = phase.spawns[0];
            if (s) {
              const { x, y } = this.center(s.r, s.c);
              pendingFx.push({
                at: 0.2,
                run: () => {
                  fx.gather(x, y, s.special === SPECIAL.RAINBOW ? '#ff4d6d' : '#ffd60a', 18);
                  const label = phase.specialCreated === SPECIAL.RAINBOW ? '🌈 彩虹糖!'
                    : phase.specialCreated === SPECIAL.BOMB ? '💥 爆炸糖!' : '⚡ 直线消除!';
                  fx.floatText(x, y - this.cell * 0.55, label, '#fff', Math.max(14, this.cell * 0.34), '#d92563');
                  fx.ring(x, y, '#ffd60a', this.cell * 1.4, 4);
                },
              });
            }
          }
          pendingFx.sort((a, b) => a.at - b.at);
          // 同步视图到消除后状态，保留爆裂残影
          this.view = engine.snapshot();
          this.anim = {
            kind: 'clear', t: 0,
            dur: (0.32 + Math.min(0.06, phase.pops.length * 0.003)) * M,
            ghosts: phase.pops.map(p => ({ ...p, pos: this.center(p.r, p.c) })),
            spawns: phase.spawns.map(s => s.gem.id),
            pendingFx, fxCursor: 0,
          };
          this._finish = resolve;
          break;
        }
        case 'conveyor': {
          this.view = engine.snapshot();
          this.anim = { kind: 'conveyor', t: 0, dur: 0.28 * M, moves: phase.moves.map(m => ({ ...m })) };
          this._finish = resolve;
          break;
        }
        case 'poisonSpread': {
          this.view = engine.snapshot();
          for (const p of phase.cells || []) {
            const { x, y } = this.center(p.r, p.c);
            fx.poisonSpread(x, y);
          }
          this.anim = { kind: 'poisonSpread', t: 0, dur: 0.18 * M, cells: phase.cells || [] };
          this._finish = resolve;
          break;
        }
        case 'fall': {
          const plan = buildFallPlan(phase, {
            rows: ROWS, pad: this.pad, cell: this.cell, mult: M,
            center: (r, c) => this.center(r, c), before: this.view,
          });
          // 传送门光弧与弧线交换同步播放，避免特效早于落定出现
          const arcAt = plan.teleportItems.length ? Math.min(...plan.teleportItems.map(t => t.start)) : 0;
          const pendingFx = (phase.teleports || []).map(t => {
            const p1 = this.center(t.toR, t.toC), p2 = this.center(t.fromR, t.fromC);
            return { at: arcAt, run: () => fx.arc(p1.x, p1.y, p2.x, p2.y, '#b185ff') };
          });
          // 静止糖果按重力后位置绘制，运动糖果由独立 sprite 列表直接绘制，彻底避免终局 id 反查错位
          this.view = plan.afterGravity || engine.snapshot();
          this.anim = {
            kind: 'fall', t: 0, dur: plan.dur,
            moveDur: plan.moveDur, settleDur: plan.settleDur,
            items: plan.items, teleportItems: plan.teleportItems,
            teleportIds: plan.teleportIds, finalView: plan.finalView || engine.snapshot(),
            pendingFx, fxCursor: 0, landed: new Set(),
          };
          this._finish = resolve;
          break;
        }
        case 'transform': {
          this.view = engine.snapshot();
          const { x, y } = this.center(phase.r, phase.c);
          fx.ring(x, y, '#ffd60a', this.cell * 1.5, 5);
          fx.burst(x, y, '#ffd60a', 18, { shape: 'star', speed: 200 });
          fx.floatText(x, y - this.cell * 0.5, '🌈 彩虹魔杖!', '#fff', Math.max(14, this.cell * 0.34), '#d92563');
          this.anim = { kind: 'transform', t: 0, dur: 0.3 * M, r: phase.r, c: phase.c };
          this._finish = resolve;
          break;
        }
        case 'shuffle': {
          fx.floatText(this.size / 2, this.size / 2, '🌀 自动洗牌', '#fff', Math.max(18, this.cell * 0.5), '#7a3b8d');
          this.anim = { kind: 'shuffle', t: 0, dur: 0.4 * M, next: phase.snapshot };
          this._finish = resolve;
          break;
        }
        default:
          resolve(); break;
      }
    });
  }

  playSpecialFx(f) {
    const fx = this.effects;
    const { x, y } = this.center(f.r, f.c);
    const span = this.cell;
    switch (f.kind) {
      case SPECIAL.LINE_H:
        fx.beam(this.pad, y, this.size - this.pad, y, '#ff9f1c', span * 0.36);
        fx.shakeScreen(4);
        break;
      case SPECIAL.LINE_V:
        fx.beam(x, this.pad, x, this.size - this.pad, '#4cc9f0', span * 0.36);
        fx.shakeScreen(4);
        break;
      case 'cross':
        fx.beam(this.pad, y, this.size - this.pad, y, '#ff9f1c', span * 0.4);
        fx.beam(x, this.pad, x, this.size - this.pad, '#4cc9f0', span * 0.4);
        fx.ring(x, y, '#fff', span * 2.6, 6); fx.shakeScreen(8);
        break;
      case 'thickCross':
        for (let d = -1; d <= 1; d++) {
          fx.beam(this.pad, y + d * span, this.size - this.pad, y + d * span, '#ff9f1c', span * 0.3);
          fx.beam(x + d * span, this.pad, x + d * span, this.size - this.pad, '#4cc9f0', span * 0.3);
        }
        fx.ring(x, y, '#ffd60a', span * 3.2, 8); fx.shakeScreen(11);
        break;
      case SPECIAL.BOMB:
        fx.ring(x, y, '#ff6b35', span * 1.8, 8);
        fx.ring(x, y, '#ffd60a', span * 1.2, 5);
        fx.burst(x, y, '#ff9f1c', 26, { shape: 'star', speed: 260, size: span * 0.12 });
        fx.shakeScreen(9);
        break;
      case 'megaBomb':
        fx.ring(x, y, '#ff4d6d', span * 3.2, 10);
        fx.ring(x, y, '#ffd60a', span * 2.2, 7);
        fx.burst(x, y, '#ff9f1c', 40, { shape: 'star', speed: 320, size: span * 0.14 });
        fx.shakeScreen(14);
        break;
      case SPECIAL.RAINBOW:
        fx.rainbowSweep(this.size, this.size);
        fx.ring(x, y, '#b185ff', span * 3, 8);
        fx.shakeScreen(7);
        break;
      case 'allBoard':
        fx.rainbowSweep(this.size, this.size);
        fx.ring(this.size / 2, this.size / 2, '#ff4d6d', this.size * 0.75, 12);
        fx.confetti(this.size, this.size, 55);
        fx.shakeScreen(15);
        break;
      case 'broom':
        fx.flash('#fff3a3', 0.4, 0.45);
        fx.rainbowSweep(this.size, this.size);
        fx.ring(this.size / 2, this.size / 2, '#ffd60a', this.size * 0.8, 10);
        fx.shakeScreen(10);
        break;
      case 'storm':
        fx.stormSweep(this.size, this.size);
        fx.ring(this.size / 2, this.size / 2, '#b185ff', this.size * 0.85, 12);
        fx.confetti(this.size, this.size, 70);
        fx.shakeScreen(14);
        break;
      case 'giftOpen':
        fx.giftOpen(x, y);
        fx.floatText(x, y - this.cell * 0.5, '🎁 惊喜特效糖!', '#fff', Math.max(13, this.cell * 0.3), '#ff7b00');
        break;
      default: break;
    }
  }

  // 统一推进动画时间轴：特效与落定粒子严格跟随倍速/暂停，不依赖 setTimeout
  advanceAnim(dt) {
    const a = this.anim;
    if (!a) return;
    const prevT = a.t;
    // 正常速度下限制单帧推进，哪怕设备掉帧也不会整段跳过下落；
    // 自动游玩 / AI 回放 / 结算快进（speed > 1.5）保持原有高速，不人为拖慢
    a.t += this.speed <= 1.5 ? Math.min(dt, 0.05) : dt;
    if (a.pendingFx) {
      while (a.fxCursor < a.pendingFx.length && a.pendingFx[a.fxCursor].at <= a.t) {
        a.pendingFx[a.fxCursor++].run();
      }
    }
    if (a.kind === 'fall') {
      for (const it of a.items) {
        if (a.teleportIds?.has(it.id)) continue;
        const impact = it.delay + it.span * 0.8;
        if (!a.landed.has(it.id) && prevT < impact && a.t >= impact) {
          a.landed.add(it.id);
          this.effects.landing(it.toX, it.toY, it.color, this.cell);
        }
      }
      for (const tp of a.teleportItems || []) {
        const end = tp.start + tp.span;
        if (!a.landed.has(`tp${tp.id}`) && prevT < end && a.t >= end) {
          a.landed.add(`tp${tp.id}`);
          this.effects.ring(tp.toX, tp.toY, '#b185ff', this.cell * 1.1, 3);
        }
      }
    }
    if (a.t >= a.dur) {
      if (a.pendingFx) {
        while (a.fxCursor < a.pendingFx.length) a.pendingFx[a.fxCursor++].run();
      }
      if (a.kind === 'fall') {
        for (const it of a.items) {
          if (a.teleportIds?.has(it.id) || a.landed.has(it.id)) continue;
          this.effects.landing(it.toX, it.toY, it.color, this.cell);
        }
        if (a.finalView) this.view = a.finalView;
      }
      if (a.kind === 'shuffle' && a.next) this.view = a.next;
      this.anim = null;
      if (this._finish) { const fn = this._finish; this._finish = null; fn(); }
    }
  }

  draw() {
    if (this._stageEl) {
      const sw = this._stageEl.clientWidth, sh = this._stageEl.clientHeight;
      if (Math.abs(sw - this._lastStageW) > 1 || Math.abs(sh - this._lastStageH) > 1) this.resize();
    }
    const ctx = this.ctx;
    const s = this.size;
    const theme = THEMES[this.theme] || THEMES.meadow;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, s, s);

    // 棋盘底板
    const bg = ctx.createLinearGradient(0, 0, s, s);
    bg.addColorStop(0, theme.bg1); bg.addColorStop(1, theme.bg2);
    roundRect(ctx, 0, 0, s, s, 22); ctx.fillStyle = bg; ctx.fill();
    ctx.save();
    ctx.translate(this.effects.shakeX, this.effects.shakeY);

    // 动画进度与按时间轴同步的分批特效、落定反馈
    this.advanceAnim((this._lastDt || 0.016) * this.speed);
    const animK = this.anim ? clamp01(this.anim.t / this.anim.dur) : 1;

    // 1) 格子底
    const conveyors = this.levelConveyors || [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const x = this.pad + c * this.cell + 2;
      const y = this.pad + r * this.cell + 2;
      const w = this.cell - 4;
      roundRect(ctx, x, y, w, w, this.cell * 0.22);
      ctx.fillStyle = (r + c) % 2 === 0 ? theme.tile1 : theme.tile2;
      ctx.fill();
      ctx.strokeStyle = theme.edge; ctx.lineWidth = 1; ctx.stroke();
      const cell = this.view ? this.view[r][c] : null;
      // 传送带条纹
      const belt = conveyors.find(b => b.row === r);
      if (belt) {
        const shift = (this.elapsed * 34 * belt.dir) % (this.cell * 0.5);
        ctx.save();
        roundRect(ctx, x + 1, y + 1, w - 2, w - 2, this.cell * 0.2);
        ctx.clip();
        ctx.fillStyle = 'rgba(255, 183, 3, .12)';
        ctx.fillRect(x, y, w, w);
        ctx.strokeStyle = 'rgba(255, 159, 28, .45)'; ctx.lineWidth = 2;
        for (let k = -2; k < 5; k++) {
          const bx = x + k * this.cell * 0.5 + shift;
          ctx.beginPath();
          ctx.moveTo(bx - 6, y + 5); ctx.lineTo(bx + 2, y + w / 2); ctx.lineTo(bx - 6, y + w - 5);
          ctx.stroke();
        }
        ctx.restore();
      }
      // 冰层底衬
      if (cell && cell.ice > 0) {
        roundRect(ctx, x + 1, y + 1, w - 2, w - 2, this.cell * 0.2);
        ctx.fillStyle = cell.ice >= 2 ? 'rgba(56, 178, 232, .48)' : 'rgba(144, 224, 239, .42)';
        ctx.fill();
      }
      // 毒液底衬（蠕动）
      if (cell && cell.poison > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 3.5 + r + c);
        roundRect(ctx, x + 1, y + 1, w - 2, w - 2, this.cell * 0.2);
        ctx.fillStyle = `rgba(157, 78, 221, ${0.32 + pulse * 0.14})`;
        ctx.fill();
      }
    }

    // 2) 覆盖层定位 + 糖果
    const overrides = new Map();
    const skipIds = new Set();
    const fallSprites = [];
    if (this.anim) {
      const a = this.anim;
      if (a.kind === 'swap') {
        const kk = a.back
          ? (animK < 0.5 ? animK * 2 : (1 - animK) * 2)
          : easeInOut(animK);
        const lift = Math.sin(kk * Math.PI) * a.arc;
        if (a.gemA) overrides.set(a.gemA.id, { x: a.fromA.x + (a.toA.x - a.fromA.x) * kk, y: a.fromA.y + (a.toA.y - a.fromA.y) * kk - lift, scale: 1 + Math.sin(kk * Math.PI) * 0.1 });
        if (a.gemB) overrides.set(a.gemB.id, { x: a.fromB.x + (a.toB.x - a.fromB.x) * kk, y: a.fromB.y + (a.toB.y - a.fromB.y) * kk + lift, scale: 1 + Math.sin(kk * Math.PI) * 0.1 });
      } else if (a.kind === 'fall') {
        // 独立 sprite 列表：每颗糖按自身距离独立推进，固定像素过冲，不依赖终局快照 id 反查
        for (const it of a.items) {
          if (a.teleportIds?.has(it.id)) continue;
          skipIds.add(it.id);
          const u = clamp01((a.t - it.delay) / it.span);
          const k = fallProgress(u, it.overshootRatio);
          const squash = u > 0.8 ? 1 - Math.sin(((u - 0.8) / 0.2) * Math.PI) * 0.15 : 1;
          fallSprites.push({
            gem: it.gem, x: it.fromX + (it.toX - it.fromX) * k,
            y: it.fromY + (it.toY - it.fromY) * k, scale: 1, squash,
          });
        }
        for (const tp of a.teleportItems || []) {
          skipIds.add(tp.id);
          const u = clamp01((a.t - tp.start) / tp.span);
          const k = easeInOut(u);
          const mx = (tp.fromX + tp.toX) / 2;
          const my = Math.min(tp.fromY, tp.toY) - this.cell * 1.05;
          fallSprites.push({
            gem: tp.gem,
            x: (1 - k) * (1 - k) * tp.fromX + 2 * (1 - k) * k * mx + k * k * tp.toX,
            y: (1 - k) * (1 - k) * tp.fromY + 2 * (1 - k) * k * my + k * k * tp.toY,
            scale: 1 + Math.sin(u * Math.PI) * 0.16, squash: 1,
          });
        }
        fallSprites.sort((p, q) => p.y - q.y);
      } else if (a.kind === 'conveyor') {
        const k = easeInOut(animK);
        for (const m of a.moves) {
          const from = this.center(m.fromR, m.fromC), to = this.center(m.toR, m.toC);
          overrides.set(m.gem.id, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, scale: 1 + Math.sin(animK * Math.PI) * 0.05 });
        }
      } else if (a.kind === 'clear') {
        const spawnSet = new Set(a.spawns);
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
          const g = this.view[r][c].gem;
          if (g && spawnSet.has(g.id)) {
            const p = this.center(r, c);
            overrides.set(g.id, { x: p.x, y: p.y, scale: Math.max(0.01, easeOutBack(clamp01((animK - 0.42) / 0.58))) });
          }
        }
      } else if (a.kind === 'transform') {
        const g = this.view[a.r][a.c].gem;
        if (g) {
          const p = this.center(a.r, a.c);
          overrides.set(g.id, { x: p.x, y: p.y, scale: Math.max(0.01, easeOutBack(animK)) });
        }
      } else if (a.kind === 'shuffle') {
        const k = animK < 0.5 ? 1 - animK * 2 : (animK - 0.5) * 2;
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
          const g = this.view[r][c].gem;
          if (g) { const p = this.center(r, c); overrides.set(g.id, { x: p.x, y: p.y, scale: Math.max(0.05, k) }); }
        }
      }
    }

    if (this.view) {
      // 石墙（先画，糖果不会覆盖它）
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const cell = this.view[r][c];
        if (cell.stone > 0) this.drawStone(ctx, r, c, cell.stone);
      }
      // 静止糖果（裁剪到棋盘内，新补糖从顶部边缘自然滑入，不会溢出压住 HUD）
      ctx.save();
      roundRect(ctx, 0, 0, s, s, 22); ctx.clip();
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const g = this.view[r][c].gem;
        if (!g || overrides.has(g.id) || skipIds.has(g.id)) continue;
        const p = this.center(r, c);
        const sel = this.selected && this.selected.r === r && this.selected.c === c;
        this.drawGem(ctx, p.x, p.y, g, sel ? 1.1 : 1, 0);
        if (sel) {
          ctx.save();
          ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 3.5;
          ctx.shadowColor = '#ff4d6d'; ctx.shadowBlur = 12;
          roundRect(ctx, p.x - this.cell * 0.46, p.y - this.cell * 0.46, this.cell * 0.92, this.cell * 0.92, this.cell * 0.25);
          ctx.stroke(); ctx.restore();
        }
      }
      // 动画中的糖果：按 y 从小到大绘制，保证下方落定糖盖在上方糖之上
      if (fallSprites.length) {
        for (const sp of fallSprites) {
          if (sp.squash && sp.squash !== 1) {
            ctx.save(); ctx.translate(sp.x, sp.y); ctx.scale(1 / sp.squash, sp.squash);
            this.drawGem(ctx, 0, 0, sp.gem, sp.scale ?? 1, 0); ctx.restore();
          } else this.drawGem(ctx, sp.x, sp.y, sp.gem, sp.scale ?? 1, 0);
        }
      } else {
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
          const g = this.view[r][c].gem;
          if (!g || !overrides.has(g.id)) continue;
          const o = overrides.get(g.id);
          if (o.squash && o.squash !== 1) {
            ctx.save(); ctx.translate(o.x, o.y); ctx.scale(1 / o.squash, o.squash);
            this.drawGem(ctx, 0, 0, g, o.scale ?? 1, 0); ctx.restore();
          } else {
            this.drawGem(ctx, o.x, o.y, g, o.scale ?? 1, 0);
          }
        }
      }
      ctx.restore();
      // 覆盖层置于所有糖果之上；下落期间随落定进度淡入，避免链条/冰面悬在半空
      ctx.save();
      if (this.anim?.kind === 'fall') ctx.globalAlpha = clamp01((animK - 0.72) / 0.28);
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const cell = this.view[r][c];
        if (cell.portal) this.drawPortal(ctx, r, c, cell.portal);
        if (cell.snow > 0) this.drawSnow(ctx, r, c);
        if (cell.chain > 0) this.drawChain(ctx, r, c);
        if (cell.ice > 0) this.drawIceGloss(ctx, r, c, cell.ice);
        if (cell.poison > 0) this.drawPoison(ctx, r, c);
        if (cell.bubble > 0) this.drawBubble(ctx, r, c);
        if (cell.gift > 0) this.drawGift(ctx, r, c, cell.gift);
      }
      ctx.restore();
    }

    // 消除残影：先亮闪膨胀，再旋转碎散
    if (this.anim && this.anim.kind === 'clear') {
      const k = clamp01(animK / 0.82);
      for (const g of this.anim.ghosts) {
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.translate(g.pos.x, g.pos.y);
        const sc = k < 0.35
          ? 1 + (k / 0.35) * 0.28
          : Math.max(0.02, 1.28 - ((k - 0.35) / 0.65) * 1.2);
        ctx.scale(sc, sc);
        this.drawGem(ctx, 0, 0, g.gem, 1, k * 2.4);
        if (k < 0.3) {
          ctx.globalAlpha = (1 - k / 0.3) * 0.5;
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(0, 0, this.cell * 0.36, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    // 提示高亮
    if (this.hint && !this.anim) {
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 7);
      const hc = this.hintKind === 'auto' ? '#4cc9f0' : '#ffd60a';
      for (const pos of [this.hint.a, this.hint.b]) {
        const p = this.center(pos.r, pos.c);
        ctx.save();
        ctx.globalAlpha = 0.35 + pulse * 0.55;
        ctx.strokeStyle = hc; ctx.lineWidth = 4;
        ctx.shadowColor = hc; ctx.shadowBlur = 16;
        roundRect(ctx, p.x - this.cell * 0.46, p.y - this.cell * 0.46, this.cell * 0.92, this.cell * 0.92, this.cell * 0.25);
        ctx.stroke(); ctx.restore();
      }
    }

    // AI 推演轨迹：突破口、最终选择、后续路线、被剪枝候选
    if (this.trajectory && this.trajectory.show !== false && !this.anim) {
      this.drawTrajectory(ctx);
    }

    this.effects.draw(ctx);
    ctx.restore();
    ctx.restore();
  }

  drawTrajectory(ctx) {
    const tr = this.trajectory;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 4.5);
    const line = (a, b, color, width, dash = [], alpha = 1) => {
      const p = this.center(a.r, a.c), q = this.center(b.r, b.c);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.setLineDash(dash); ctx.lineCap = 'round';
      ctx.shadowColor = color; ctx.shadowBlur = dash.length ? 0 : 12;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      ctx.restore();
    };
    const ring = (pos, color, alpha, width = 3) => {
      const p = this.center(pos.r, pos.c);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.shadowColor = color; ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.cell * (0.42 + pulse * 0.06), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };
    // 被反事实检验淘汰的起手：淡红虚线
    if (tr.candidates) {
      for (const c of tr.candidates) {
        if (c.status === 'pruned') line(c.a, c.b, '#ff8fa3', 1.5, [4, 5], 0.32);
        else if (c.status === 'alive') line(c.a, c.b, '#7ce0ff', 2, [5, 4], 0.55);
      }
    }
    // 后续计划路线：紫色编号虚线
    if (tr.plan && tr.plan.length > 1) {
      tr.plan.slice(1, 4).forEach((step, i) => {
        line(step.a, step.b, '#c49bff', 2.5, [6, 4], 0.72);
        const p = this.center(step.a.r, step.a.c), q = this.center(step.b.r, step.b.c);
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
        ctx.save();
        ctx.fillStyle = '#c49bff'; ctx.font = `900 ${Math.max(10, this.cell * 0.24)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(`${i + 2}`, mx, my - this.cell * 0.12);
        ctx.restore();
      });
    }
    // 突破口 / 最终选择：金色双环 + 实线
    const focus = tr.breakthrough || tr.chosen;
    if (focus) {
      line(focus.a, focus.b, '#ffd60a', 4, [], 0.72 + pulse * 0.28);
      ring(focus.a, '#ffd60a', 0.6 + pulse * 0.4, 3.5);
      ring(focus.b, '#ffd60a', 0.6 + pulse * 0.4, 3.5);
      if (tr.breakthrough) {
        const p = this.center(focus.a.r, focus.a.c);
        ctx.save();
        ctx.fillStyle = '#ffd60a'; ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 10;
        ctx.font = `900 ${Math.max(11, this.cell * 0.3)}px sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('★', p.x, p.y - this.cell * 0.62);
        ctx.restore();
      }
    }
  }

  // ---------- 糖果绘制 ----------
  drawGem(ctx, x, y, gem, scale = 1, rot = 0) {
    const S = this.cell * 0.8 * scale;
    const def = gem.type >= RAINBOW_TYPE ? null : GEM_TYPES[gem.type];
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot);
    // 投影
    ctx.save();
    ctx.fillStyle = 'rgba(90, 40, 70, .16)';
    ctx.beginPath(); ctx.ellipse(0, S * 0.4, S * 0.38, S * 0.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (gem.special === SPECIAL.RAINBOW || gem.type >= RAINBOW_TYPE) {
      this.drawRainbowGem(ctx, S);
    } else {
      // 特殊糖呼吸光环
      if (gem.special) {
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 6 + gem.id);
        ctx.save();
        ctx.strokeStyle = gem.special === SPECIAL.BOMB ? '#ff9f1c' : '#fff3a3';
        ctx.globalAlpha = 0.35 + pulse * 0.45;
        ctx.lineWidth = Math.max(2, S * 0.05);
        ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 12 + pulse * 8;
        ctx.beginPath(); ctx.arc(0, 0, S * (0.52 + pulse * 0.04), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      const grad = ctx.createLinearGradient(-S * 0.35, -S * 0.45, S * 0.35, S * 0.45);
      grad.addColorStop(0, def.light); grad.addColorStop(0.45, def.color); grad.addColorStop(1, def.dark);
      ctx.fillStyle = grad;
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(1.5, S * 0.045);
      ctx.shadowColor = def.color; ctx.shadowBlur = gem.special ? 14 : 7;
      this.traceShape(ctx, def.shape, S);
      ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
      // 果冻通透内层柔光
      ctx.save();
      this.traceShape(ctx, def.shape, S * 0.88); ctx.clip();
      const inner = ctx.createRadialGradient(-S * 0.18, -S * 0.22, S * 0.02, 0, 0, S * 0.6);
      inner.addColorStop(0, 'rgba(255,255,255,.48)');
      inner.addColorStop(0.55, 'rgba(255,255,255,.06)');
      inner.addColorStop(1, 'rgba(0,0,0,.12)');
      ctx.fillStyle = inner; ctx.fillRect(-S, -S, S * 2, S * 2);
      ctx.restore();
      // 双层高光
      ctx.save();
      ctx.globalAlpha = 0.7; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.ellipse(-S * 0.18, -S * 0.22, S * 0.16, S * 0.08, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.45;
      ctx.beginPath(); ctx.arc(S * 0.22, -S * 0.26, S * 0.045, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      this.drawFace(ctx, S);
      if (gem.special === SPECIAL.LINE_H || gem.special === SPECIAL.LINE_V) {
        this.drawLineOverlay(ctx, S, gem.special === SPECIAL.LINE_H);
      } else if (gem.special === SPECIAL.BOMB) {
        this.drawBombOverlay(ctx, S);
      }
    }
    ctx.restore();
  }

  traceShape(ctx, shape, S) {
    const h = S * 0.5;
    ctx.beginPath();
    switch (shape) {
      case 'heart': {
        ctx.moveTo(0, h * 0.85);
        ctx.bezierCurveTo(-h * 1.25, h * 0.1, -h * 0.95, -h * 0.95, 0, -h * 0.32);
        ctx.bezierCurveTo(h * 0.95, -h * 0.95, h * 1.25, h * 0.1, 0, h * 0.85);
        break;
      }
      case 'orange': {
        ctx.ellipse(0, 0, h * 0.95, h * 0.92, 0, 0, Math.PI * 2);
        break;
      }
      case 'lemon': {
        ctx.moveTo(-h * 1.05, 0);
        ctx.quadraticCurveTo(-h * 0.6, -h * 0.95, 0, -h * 0.82);
        ctx.quadraticCurveTo(h * 0.6, -h * 0.95, h * 1.05, 0);
        ctx.quadraticCurveTo(h * 0.6, h * 0.95, 0, h * 0.82);
        ctx.quadraticCurveTo(-h * 0.6, h * 0.95, -h * 1.05, 0);
        break;
      }
      case 'apple': {
        ctx.moveTo(0, -h * 0.55);
        ctx.bezierCurveTo(-h * 0.55, -h * 1.15, -h * 1.1, -h * 0.55, -h * 0.85, h * 0.2);
        ctx.bezierCurveTo(-h * 0.7, h * 0.95, -h * 0.2, h * 1.0, 0, h * 0.82);
        ctx.bezierCurveTo(h * 0.2, h * 1.0, h * 0.7, h * 0.95, h * 0.85, h * 0.2);
        ctx.bezierCurveTo(h * 1.1, -h * 0.55, h * 0.55, -h * 1.15, 0, -h * 0.55);
        break;
      }
      case 'drop': {
        ctx.moveTo(0, -h * 1.02);
        ctx.bezierCurveTo(h * 0.9, -h * 0.25, h * 0.95, h * 0.65, 0, h * 0.95);
        ctx.bezierCurveTo(-h * 0.95, h * 0.65, -h * 0.9, -h * 0.25, 0, -h * 1.02);
        break;
      }
      default: { // grape / hexagon
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + i * Math.PI / 3;
          const px = Math.cos(a) * h * 0.98, py = Math.sin(a) * h * 0.98;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
      }
    }
  }

  drawFace(ctx, S) {
    const ey = S * 0.03, ex = S * 0.17, r = Math.max(1.8, S * 0.058);
    ctx.save();
    ctx.fillStyle = '#4a2c43';
    ctx.beginPath(); ctx.arc(-ex, ey, r, 0, Math.PI * 2); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-ex - r * 0.3, ey - r * 0.35, r * 0.35, 0, Math.PI * 2);
    ctx.arc(ex - r * 0.3, ey - r * 0.35, r * 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,150,.45)';
    ctx.beginPath(); ctx.ellipse(-S * 0.28, S * 0.16, S * 0.075, S * 0.045, 0, 0, Math.PI * 2);
    ctx.ellipse(S * 0.28, S * 0.16, S * 0.075, S * 0.045, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4a2c43'; ctx.lineWidth = Math.max(1.4, S * 0.042); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, S * 0.15, S * 0.1, 0.18 * Math.PI, 0.82 * Math.PI); ctx.stroke();
    ctx.restore();
  }

  drawLineOverlay(ctx, S, horizontal) {
    ctx.save();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, S * 0.075);
    ctx.lineCap = 'round'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 8;
    if (horizontal) {
      ctx.beginPath();
      ctx.moveTo(-S * 0.42, -S * 0.08); ctx.lineTo(-S * 0.2, -S * 0.08);
      ctx.moveTo(S * 0.2, -S * 0.08); ctx.lineTo(S * 0.42, -S * 0.08);
      ctx.moveTo(-S * 0.46, S * 0.28); ctx.lineTo(S * 0.46, S * 0.28);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(-S * 0.08, -S * 0.42); ctx.lineTo(-S * 0.08, -S * 0.2);
      ctx.moveTo(-S * 0.08, S * 0.2); ctx.lineTo(-S * 0.08, S * 0.42);
      ctx.moveTo(S * 0.28, -S * 0.46); ctx.lineTo(S * 0.28, S * 0.46);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawBombOverlay(ctx, S) {
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 8);
    ctx.save();
    ctx.strokeStyle = '#fff3a3'; ctx.lineWidth = Math.max(2, S * 0.065);
    ctx.shadowColor = '#ff9f1c'; ctx.shadowBlur = 10 + pulse * 8;
    ctx.beginPath(); ctx.arc(0, 0, S * 0.48, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff';
    drawStar(ctx, 0, -S * 0.44, 4, S * (0.12 + pulse * 0.04), S * 0.045); ctx.fill();
    ctx.restore();
  }

  drawRainbowGem(ctx, S) {
    const grad = ctx.createRadialGradient(-S * 0.15, -S * 0.15, S * 0.05, 0, 0, S * 0.6);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.35, '#ffd60a');
    grad.addColorStop(0.6, '#ff4d6d');
    grad.addColorStop(0.82, '#b185ff');
    grad.addColorStop(1, '#4cc9f0');
    ctx.save();
    ctx.shadowColor = '#ffd60a'; ctx.shadowBlur = 14 + Math.sin(this.elapsed * 6) * 6;
    ctx.fillStyle = grad;
    drawStar(ctx, 0, 0, 8, S * 0.55, S * 0.42); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
    this.drawFace(ctx, S * 0.9);
    ctx.save(); ctx.fillStyle = '#fff';
    drawStar(ctx, S * 0.34, -S * 0.34, 4, S * 0.1, S * 0.04); ctx.fill();
    ctx.restore();
  }

  // ---------- 障碍绘制 ----------
  drawStone(ctx, r, c, hp) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.84;
    ctx.save(); ctx.translate(x, y);
    const grad = ctx.createLinearGradient(-S / 2, -S / 2, S / 2, S / 2);
    grad.addColorStop(0, hp >= 2 ? '#b5a29a' : '#d6c5b6');
    grad.addColorStop(1, hp >= 2 ? '#7d6a64' : '#9c8571');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#fff3e6'; ctx.lineWidth = 2;
    roundRect(ctx, -S / 2, -S / 2, S, S, S * 0.22); ctx.fill(); ctx.stroke();
    // 石纹
    ctx.strokeStyle = 'rgba(80,55,45,.38)'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-S * 0.25, -S * 0.12); ctx.lineTo(-S * 0.05, S * 0.05); ctx.lineTo(S * 0.18, -S * 0.18);
    if (hp >= 2) { ctx.moveTo(-S * 0.15, S * 0.25); ctx.lineTo(S * 0.22, S * 0.15); }
    ctx.stroke();
    if (hp >= 2) {
      ctx.fillStyle = '#fff3a3'; ctx.font = `900 ${Math.round(S * 0.28)}px system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('2', 0, 0);
    }
    ctx.restore();
  }

  drawIceGloss(ctx, r, c, layers) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.88;
    ctx.save(); ctx.translate(x, y);
    roundRect(ctx, -S / 2, -S / 2, S, S, S * 0.2);
    ctx.fillStyle = layers >= 2 ? 'rgba(90, 190, 240, .27)' : 'rgba(210, 242, 255, .22)';
    ctx.fill();
    ctx.strokeStyle = layers >= 2 ? 'rgba(255,255,255,.92)' : 'rgba(255,255,255,.72)';
    ctx.lineWidth = layers >= 2 ? 2.5 : 1.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-S * 0.36, -S * 0.1); ctx.lineTo(-S * 0.12, -S * 0.34);
    ctx.moveTo(S * 0.1, S * 0.35); ctx.lineTo(S * 0.36, S * 0.1);
    if (layers >= 2) { ctx.moveTo(-S * 0.32, S * 0.28); ctx.lineTo(S * 0.04, -S * 0.06); }
    ctx.stroke();
    ctx.restore();
  }

  drawSnow(ctx, r, c) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.9;
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.strokeStyle = '#cdeeff'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const rad = S * (i % 2 === 0 ? 0.46 : 0.38);
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#a8ddf5';
    drawStar(ctx, 0, 0, 6, S * 0.13, S * 0.055); ctx.fill();
    ctx.restore();
  }

  drawChain(ctx, r, c) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.9;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-Math.PI / 4);
    ctx.strokeStyle = '#8d99ae'; ctx.lineWidth = Math.max(3, S * 0.11); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-S * 0.48, -S * 0.12); ctx.lineTo(S * 0.48, -S * 0.12);
    ctx.moveTo(-S * 0.48, S * 0.12); ctx.lineTo(S * 0.48, S * 0.12); ctx.stroke();
    ctx.strokeStyle = '#e0e6ee'; ctx.lineWidth = 1.5;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.ellipse(i * S * 0.2, 0, S * 0.085, S * 0.13, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.arc(0, 0, S * 0.085, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawPortal(ctx, r, c, id) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.86;
    const color = id === 'A' || id === 'B' ? '#b185ff' : '#4cc9f0';
    ctx.save(); ctx.translate(x, y);
    ctx.rotate(this.elapsed * 1.6 * (id === 'A' || id === 'C' ? 1 : -1));
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(2.5, S * 0.075);
    ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.globalAlpha = 0.75;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, S * (0.46 - i * 0.11), i * 1.1, i * 1.1 + Math.PI * 1.35);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.35; ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(0, 0, S * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(S * 0.28)}px system-ui`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(id, 0, 0);
    ctx.restore();
  }

  drawPoison(ctx, r, c) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.9;
    const t = this.elapsed * 3 + r * 1.7 + c * 2.3;
    ctx.save(); ctx.translate(x, y);
    // 紫色黏液边界
    ctx.fillStyle = 'rgba(157, 78, 221, .26)';
    ctx.strokeStyle = 'rgba(157, 78, 221, .82)';
    ctx.lineWidth = Math.max(2, S * 0.06);
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const rad = S * (0.43 + Math.sin(a * 5 + t) * 0.035);
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // 冒泡
    for (let i = 0; i < 3; i++) {
      const a = t * 0.7 + i * 2.1;
      const bx = Math.cos(a) * S * 0.25, by = Math.sin(a) * S * 0.25;
      ctx.fillStyle = 'rgba(230, 180, 255, .55)';
      ctx.beginPath(); ctx.arc(bx, by, S * (0.045 + (i % 2) * 0.025), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawBubble(ctx, r, c) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.88;
    const pulse = 1 + Math.sin(this.elapsed * 4 + r + c) * 0.025;
    ctx.save(); ctx.translate(x, y); ctx.scale(pulse, pulse);
    const grad = ctx.createRadialGradient(-S * 0.18, -S * 0.2, S * 0.05, 0, 0, S * 0.5);
    grad.addColorStop(0, 'rgba(255,255,255,.45)');
    grad.addColorStop(0.7, 'rgba(168,232,255,.16)');
    grad.addColorStop(1, 'rgba(76,201,240,.4)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(2, S * 0.055);
    ctx.beginPath(); ctx.arc(0, 0, S * 0.47, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(1.5, S * 0.04);
    ctx.beginPath(); ctx.arc(-S * 0.1, -S * 0.1, S * 0.28, Math.PI * 1.1, Math.PI * 1.55); ctx.stroke();
    ctx.restore();
  }

  drawGift(ctx, r, c, hp) {
    const { x, y } = this.center(r, c);
    const S = this.cell * 0.86;
    ctx.save(); ctx.translate(x, y);
    roundRect(ctx, -S * 0.45, -S * 0.38, S * 0.9, S * 0.8, S * 0.12);
    ctx.fillStyle = 'rgba(255, 159, 28, .34)'; ctx.fill();
    ctx.strokeStyle = '#ff9f1c'; ctx.lineWidth = Math.max(2, S * 0.055); ctx.stroke();
    // 十字缎带
    ctx.fillStyle = 'rgba(255, 77, 109, .72)';
    ctx.fillRect(-S * 0.09, -S * 0.38, S * 0.18, S * 0.8);
    ctx.fillRect(-S * 0.45, -S * 0.07, S * 0.9, S * 0.15);
    // 蝴蝶结
    ctx.fillStyle = '#ff4d6d';
    ctx.beginPath(); ctx.ellipse(-S * 0.14, -S * 0.43, S * 0.13, S * 0.08, -0.4, 0, Math.PI * 2);
    ctx.ellipse(S * 0.14, -S * 0.43, S * 0.13, S * 0.08, 0.4, 0, Math.PI * 2); ctx.fill();
    // 剩余敲击次数
    if (hp > 1) {
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#c94800'; ctx.lineWidth = 3;
      ctx.font = `900 ${Math.round(S * 0.24)}px system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.strokeText(String(hp), S * 0.3, S * 0.26); ctx.fillText(String(hp), S * 0.3, S * 0.26);
    }
    ctx.restore();
  }
}
