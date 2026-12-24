// ============================================================
// 糖果奇缘 · 隐藏辅助模式触发器
// 常规界面不显示任何入口；仅通过特殊方式解锁
//   1) 入口页标题 Logo 连续点击 7 次（2.5 秒内）
//   2) 键盘输入 ↑ ↑ ↓ ↓ ← → ← → B A
// ============================================================

const KONAMI = [
  'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown',
  'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight',
  'b', 'a',
];

export class AssistTrigger {
  constructor(onUnlock) {
    this.onUnlock = onUnlock;
    this.taps = [];
    this.sequence = [];
    this._bindKonami();
  }

  bindLogo(el) {
    if (!el) return;
    el.addEventListener('click', () => {
      const now = Date.now();
      this.taps.push(now);
      this.taps = this.taps.filter(t => now - t <= 2500);
      if (this.taps.length >= 7) {
        this.taps = [];
        this.onUnlock('logo');
      }
    });
  }

  _bindKonami() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      this.sequence.push(k);
      if (this.sequence.length > KONAMI.length) this.sequence.shift();
      if (this.sequence.length === KONAMI.length && KONAMI.every((v, i) => this.sequence[i] === v)) {
        this.sequence = [];
        this.onUnlock('konami');
      }
    });
  }
}
