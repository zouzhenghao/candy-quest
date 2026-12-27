// ============================================================
// 糖果奇缘 · 粒子、果汁飞溅、光束、冲击波与飘字特效系统
// ============================================================

export class Effects {
  constructor() {
    this.particles = [];
    this.floaters = [];
    this.rings = [];
    this.beams = [];
    this.arcs = [];
    this.flashes = [];
    this.sweep = null;
    this.storm = null;
    this.glow = null;
    this.shake = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }

  clear() {
    this.particles = []; this.floaters = []; this.rings = [];
    this.beams = []; this.arcs = []; this.flashes = [];
    this.sweep = null; this.storm = null; this.glow = null; this.shake = 0;
  }

  burst(x, y, color, count = 14, opts = {}) {
    const speed = opts.speed || 190;
    const shape = opts.shape || 'circle';
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        g: opts.gravity ?? 420, drag: 0.97,
        size: (opts.size || 5) * (0.6 + Math.random() * 0.9),
        life: 0.45 + Math.random() * 0.35, maxLife: 0.8,
        color, shape, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 10,
        alpha: 1,
      });
    }
    this.trim();
  }

  // 果汁飞溅：液滴 + 星芒 + 糖霜碎屑分层
  juice(x, y, color, light = '#fff') {
    this.burst(x, y, color, 12, { shape: 'circle', speed: 210, size: 6, gravity: 480 });
    this.burst(x, y, light, 5, { shape: 'star', speed: 150, size: 5, gravity: 240 });
    this.burst(x, y, '#ffffff', 4, { shape: 'droplet', speed: 110, size: 4, gravity: 180 });
    this.ring(x, y, color, 26, 3);
  }

  // 特殊糖汇聚：四周光点向中心收拢，蓄力感
  gather(x, y, color = '#ffd60a', count = 16) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const dist = 38 + Math.random() * 34;
      this.particles.push({
        x: x + Math.cos(a) * dist, y: y + Math.sin(a) * dist,
        tx: x, ty: y, gather: true,
        vx: 0, vy: 0, g: 0, drag: 1,
        size: 3 + Math.random() * 3.5,
        life: 0.26 + Math.random() * 0.1, maxLife: 0.36,
        color, shape: 'star', rot: a, vr: 8, alpha: 1,
      });
    }
    this.ring(x, y, '#fff3a3', 30, 3);
  }

  iceShards(x, y) {
    this.burst(x, y, '#bdeeff', 12, { shape: 'shard', speed: 210, size: 7, gravity: 520 });
    this.burst(x, y, '#ffffff', 6, { shape: 'star', speed: 140, size: 5, gravity: 300 });
    this.ring(x, y, '#8ce3ff', 30, 3);
  }
  snowPuff(x, y) {
    this.burst(x, y, '#ffffff', 14, { shape: 'circle', speed: 120, size: 8, gravity: 120 });
    this.burst(x, y, '#d8f4ff', 6, { shape: 'circle', speed: 90, size: 6, gravity: 100 });
  }
  stoneDebris(x, y) {
    this.burst(x, y, '#a98467', 12, { shape: 'square', speed: 190, size: 7, gravity: 620 });
    this.burst(x, y, '#d8c3ae', 5, { shape: 'square', speed: 130, size: 5, gravity: 560 });
  }
  chainSpark(x, y) {
    this.burst(x, y, '#ffe08a', 10, { shape: 'star', speed: 180, size: 5, gravity: 320 });
    this.burst(x, y, '#cdd6e0', 6, { shape: 'shard', speed: 150, size: 5, gravity: 420 });
  }
  poisonPop(x, y) {
    this.burst(x, y, '#9d4edd', 14, { shape: 'droplet', speed: 170, size: 7, gravity: 340 });
    this.burst(x, y, '#c77dff', 7, { shape: 'circle', speed: 110, size: 5, gravity: 220 });
    this.ring(x, y, '#9d4edd', 36, 4);
  }
  poisonSpread(x, y) {
    this.burst(x, y, '#9d4edd', 7, { shape: 'droplet', speed: 70, size: 4, gravity: 80 });
    this.ring(x, y, '#9d4edd', 26, 3);
  }
  bubblePop(x, y) {
    this.burst(x, y, '#a8e8ff', 12, { shape: 'circle', speed: 160, size: 5, gravity: 120 });
    this.burst(x, y, '#ffffff', 6, { shape: 'star', speed: 120, size: 4, gravity: 100 });
    this.ring(x, y, '#7bdff2', 32, 3);
  }
  giftOpen(x, y) {
    this.burst(x, y, '#ff9f1c', 18, { shape: 'square', speed: 220, size: 7, gravity: 420 });
    this.burst(x, y, '#ff4d6d', 10, { shape: 'star', speed: 190, size: 6, gravity: 280 });
    this.ring(x, y, '#ffd60a', 44, 5);
  }

  // 糖果落定：糖霜微尘与轻弹光点，强化「落稳了才继续」的节奏感
  landing(x, y, color = '#ffffff', cell = 54) {
    const count = 4;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.particles.push({
        x: x + side * cell * 0.22, y: y + cell * 0.32,
        vx: side * (28 + Math.random() * 34), vy: -(26 + Math.random() * 26),
        g: 210, drag: 0.94, size: 2 + Math.random() * 2,
        life: 0.24 + Math.random() * 0.12, maxLife: 0.36,
        color: i === 1 ? color : '#ffffff', shape: 'circle',
        rot: 0, vr: 0, alpha: 0.85,
      });
    }
    this.trim();
  }

  // 连击光晕：棋盘边缘泛起暖色呼吸光
  comboGlow(combo, size) {
    const color = combo >= 5 ? '#ff9f1c' : combo >= 3 ? '#ffd60a' : '#ff9bb0';
    this.glow = { color, t: 0, dur: 0.7, w: size, h: size, strength: Math.min(1, 0.25 + combo * 0.11) };
  }

  ring(x, y, color, maxR = 90, width = 5) {
    this.rings.push({ x, y, color, maxR, width, t: 0, dur: 0.42 });
  }

  beam(x1, y1, x2, y2, color, width = 12) {
    this.beams.push({ x1, y1, x2, y2, color, width, t: 0, dur: 0.36 });
  }

  // 传送门弧线光束
  arc(x1, y1, x2, y2, color = '#b185ff') {
    const mx = (x1 + x2) / 2 + (Math.random() - 0.5) * 80;
    const my = (y1 + y2) / 2 + (Math.random() - 0.5) * 80;
    this.arcs.push({ x1, y1, x2, y2, mx, my, color, t: 0, dur: 0.48 });
    this.ring(x1, y1, color, 34, 4);
    this.ring(x2, y2, color, 34, 4);
  }

  // 全屏闪光（连击、能量风暴、全屏清扫）
  flash(color = '#fff3a3', alpha = 0.35, dur = 0.35) {
    this.flashes.push({ color, alpha, t: 0, dur });
  }

  rainbowSweep(w, h) {
    this.sweep = { t: 0, dur: 0.62, w, h };
  }

  stormSweep(w, h) {
    this.storm = { t: 0, dur: 0.85, w, h };
    this.rainbowSweep(w, h);
    this.flash('#fff', 0.42, 0.45);
  }

  floatText(x, y, text, color = '#fff', size = 20, stroke = '#d92563') {
    this.floaters.push({ x, y, text, color, size, stroke, t: 0, dur: 0.95 });
  }

  confetti(w, h, count = 90) {
    const colors = ['#ff4d6d', '#ff9f1c', '#ffd60a', '#52d681', '#4cc9f0', '#b185ff'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * w, y: -20 - Math.random() * h * 0.6,
        vx: (Math.random() - 0.5) * 120, vy: 80 + Math.random() * 180,
        g: 260, drag: 0.995, size: 5 + Math.random() * 6,
        life: 2.2 + Math.random(), maxLife: 3.2,
        color: colors[i % colors.length], shape: 'square',
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12, alpha: 1,
      });
    }
    this.trim();
  }

  shakeScreen(amount = 6) { this.shake = Math.max(this.shake, amount); }

  trim() {
    if (this.particles.length > 520) this.particles.splice(0, this.particles.length - 520);
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      if (p.gather) {
        const k = 1 - p.life / p.maxLife;
        const ease = Math.min(1, k * k * 2.2);
        p.x += (p.tx - p.x) * ease * 0.42;
        p.y += (p.ty - p.y) * ease * 0.42;
      } else {
        p.vy += p.g * dt;
        p.vx *= p.drag; p.vy *= p.drag;
        p.x += p.vx * dt; p.y += p.vy * dt;
      }
      p.rot += p.vr * dt;
      p.alpha = Math.min(1, p.life / 0.3);
    }
    for (const list of [this.floaters, this.rings, this.beams, this.arcs, this.flashes]) {
      for (let i = list.length - 1; i >= 0; i--) {
        list[i].t += dt;
        if (list[i].t >= list[i].dur) list.splice(i, 1);
      }
    }
    if (this.sweep) {
      this.sweep.t += dt;
      if (this.sweep.t >= this.sweep.dur) this.sweep = null;
    }
    if (this.storm) {
      this.storm.t += dt;
      if (this.storm.t >= this.storm.dur) this.storm = null;
    }
    if (this.glow) {
      this.glow.t += dt;
      if (this.glow.t >= this.glow.dur) this.glow = null;
    }
    if (this.shake > 0.1) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shake;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shake;
      this.shake *= Math.pow(0.015, dt);
    } else { this.shake = 0; this.shakeX = 0; this.shakeY = 0; }
  }

  draw(ctx) {
    ctx.save();
    // 连击边缘光晕
    if (this.glow) {
      const g = this.glow;
      const k = g.t / g.dur;
      ctx.save();
      ctx.globalAlpha = Math.sin(k * Math.PI) * g.strength * 0.65;
      ctx.strokeStyle = g.color;
      ctx.lineWidth = 10 + Math.sin(k * Math.PI) * 8;
      ctx.shadowColor = g.color; ctx.shadowBlur = 26;
      const x = 3, y = 3, w = g.w - 6, h = g.h - 6, r = 20;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    // 光束
    for (const b of this.beams) {
      const k = 1 - b.t / b.dur;
      ctx.save();
      ctx.globalAlpha = k * 0.9;
      ctx.lineCap = 'round';
      ctx.shadowColor = b.color; ctx.shadowBlur = 22;
      ctx.strokeStyle = b.color; ctx.lineWidth = b.width * (0.4 + k * 0.8);
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, b.width * 0.32 * k);
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.restore();
    }
    // 传送弧线
    for (const a of this.arcs) {
      const k = 1 - a.t / a.dur;
      ctx.save();
      ctx.globalAlpha = k * 0.95;
      ctx.lineCap = 'round';
      ctx.shadowColor = a.color; ctx.shadowBlur = 20;
      ctx.strokeStyle = a.color; ctx.lineWidth = 8 * k + 2;
      ctx.beginPath(); ctx.moveTo(a.x1, a.y1); ctx.quadraticCurveTo(a.mx, a.my, a.x2, a.y2); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * k;
      ctx.beginPath(); ctx.moveTo(a.x1, a.y1); ctx.quadraticCurveTo(a.mx, a.my, a.x2, a.y2); ctx.stroke();
      ctx.restore();
    }
    // 冲击波
    for (const r of this.rings) {
      const k = r.t / r.dur;
      ctx.save();
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = r.color; ctx.lineWidth = r.width * (1 - k * 0.6);
      ctx.shadowColor = r.color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(r.x, r.y, 8 + r.maxR * (1 - Math.pow(1 - k, 2)), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // 彩虹全屏扫光
    if (this.sweep) {
      const k = this.sweep.t / this.sweep.dur;
      const x = -this.sweep.w * 0.3 + k * this.sweep.w * 1.6;
      const grad = ctx.createLinearGradient(x - 110, 0, x + 110, 0);
      grad.addColorStop(0, 'rgba(255,77,109,0)');
      grad.addColorStop(0.25, 'rgba(255,77,109,.45)');
      grad.addColorStop(0.45, 'rgba(255,214,10,.5)');
      grad.addColorStop(0.65, 'rgba(82,214,129,.5)');
      grad.addColorStop(0.85, 'rgba(76,201,240,.45)');
      grad.addColorStop(1, 'rgba(177,133,255,0)');
      ctx.save();
      ctx.globalAlpha = Math.sin(k * Math.PI);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.sweep.w, this.sweep.h);
      ctx.restore();
    }
    // 能量风暴：旋转星芒
    if (this.storm) {
      const k = this.storm.t / this.storm.dur;
      const { w, h } = this.storm;
      const colors = ['#ff4d6d', '#ffd60a', '#52d681', '#4cc9f0', '#b185ff'];
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(k * Math.PI * 1.5);
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.6;
      for (let i = 0; i < 10; i++) {
        ctx.rotate(Math.PI / 5);
        const grad = ctx.createLinearGradient(0, 0, w * 0.72, 0);
        grad.addColorStop(0, colors[i % colors.length]);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(w * 0.72, -16); ctx.lineTo(w * 0.72, 16); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // 粒子
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        ctx.beginPath(); ctx.arc(0, 0, p.size, 0, Math.PI * 2); ctx.fill();
      } else if (p.shape === 'square') {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else if (p.shape === 'droplet') {
        ctx.beginPath();
        ctx.moveTo(0, -p.size * 1.4);
        ctx.bezierCurveTo(p.size, -p.size * 0.2, p.size * 0.8, p.size, 0, p.size);
        ctx.bezierCurveTo(-p.size * 0.8, p.size, -p.size, -p.size * 0.2, 0, -p.size * 1.4);
        ctx.fill();
      } else if (p.shape === 'shard') {
        ctx.beginPath(); ctx.moveTo(0, -p.size); ctx.lineTo(p.size * 0.65, p.size * 0.6);
        ctx.lineTo(-p.size * 0.65, p.size * 0.4); ctx.closePath(); ctx.fill();
      } else if (p.shape === 'star') {
        drawStar(ctx, 0, 0, 5, p.size, p.size * 0.45); ctx.fill();
      }
      ctx.restore();
    }
    // 全屏闪光（覆盖在粒子之上，柔和不刺眼）
    for (const f of this.flashes) {
      const k = f.t / f.dur;
      const grad = ctx.createRadialGradient(this.sweep?.w / 2 || 180, this.sweep?.h / 2 || 180, 10,
        this.sweep?.w / 2 || 180, this.sweep?.h / 2 || 180, 360);
      grad.addColorStop(0, f.color); grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save();
      ctx.globalAlpha = f.alpha * Math.sin(k * Math.PI);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.sweep?.w || 400, this.sweep?.h || 400);
      ctx.restore();
    }
    // 飘字
    for (const f of this.floaters) {
      const k = f.t / f.dur;
      const pop = k < 0.18 ? 0.5 + (k / 0.18) * 0.7 : 1.2 - (k - 0.18) * 0.25;
      ctx.save();
      ctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      ctx.translate(f.x, f.y - k * 58);
      ctx.scale(pop, pop);
      ctx.font = `900 ${f.size}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.strokeStyle = f.stroke; ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color; ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
}

export function drawStar(ctx, cx, cy, spikes, outer, inner) {
  let rot = -Math.PI / 2;
  const step = Math.PI / spikes;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const x = cx + Math.cos(rot) * r, y = cy + Math.sin(rot) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    rot += step;
  }
  ctx.closePath();
}
