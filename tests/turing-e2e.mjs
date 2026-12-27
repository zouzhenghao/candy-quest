// 图灵试炼端到端验收：人类失败 → AI 自动慢动作破局 → 战术解说与复盘
// 需配合本地静态服务与 Chrome CDP 9222
import assert from 'node:assert/strict';

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8766';
const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = list.find(x => x.type === 'page' && x.url.startsWith(BASE));
assert.ok(page, '未找到目标页面');

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    errors.push(msg.params.exceptionDetails.text + ' ' + (msg.params.exceptionDetails.exception?.description || ''));
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    errors.push(msg.params.args.map(a => a.value || a.description).join(' '));
  }
};
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, maxMs = 20000, label = '条件') {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    if (await fn()) return;
    await sleep(150);
  }
  throw new Error(`等待超时：${label}`);
}

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `${BASE}/index.html?turingE2E=${Date.now()}` });
await sleep(900);
await evaluate(`localStorage.clear()`);
await send('Page.reload');
await sleep(700);

console.log('1) 建档与图灵试炼入口');
await evaluate(`document.getElementById('btnNewProfile').click()`);
await sleep(120);
await evaluate(`(() => { document.getElementById('newProfileName').value = 'AI试炼玩家'; document.getElementById('npOk').click(); })()`);
await sleep(200);
await evaluate(`document.getElementById('btnTuring').click()`);
await sleep(150);
assert.ok(await evaluate(`document.getElementById('tuManual') !== null`), '应显示试炼入口弹层');
assert.equal(await evaluate(`document.querySelectorAll('[data-turing-stage]').length`), 3, '应列出 3 个 AI 级试炼');
assert.ok((await evaluate(`document.querySelector('.turing-hero').textContent`)).includes('慢动作'), '应介绍慢动作破局机制');

console.log('2) 手动挑战：零道具、极限步数');
await evaluate(`document.getElementById('tuManual').click()`);
await sleep(300);
const init = await evaluate(`(() => { const a = window.__candyApp;
  return { mode: a.mode, turing: a.engine.level.turing, moves: a.engine.movesLeft,
    itemHidden: document.getElementById('itemBar').classList.contains('hidden'),
    bottomVisible: !document.getElementById('turingBottom').classList.contains('hidden'),
    chipVisible: !document.getElementById('gameTuringChip').classList.contains('hidden') }; })()`);
assert.equal(init.mode, 'turing');
assert.equal(init.turing, true);
assert.equal(init.moves, 6);
assert.equal(init.itemHidden, true, '图灵试炼禁用道具');
assert.equal(init.bottomVisible, true);
assert.equal(init.chipVisible, true);

console.log('3) 人类直觉走法失败 → 自动触发 AI 慢动作回放');
await evaluate(`window.__candyApp.renderer.setSpeed(8)`);
for (let i = 0; i < 24; i++) {
  const st = await evaluate(`({ status: window.__candyApp.engine?.status(), busy: window.__candyApp.busy, replay: window.__candyApp.turing.replay })`);
  if (st.replay || st.status !== 'playing') break;
  if (!st.busy) {
    await evaluate(`(() => { const a = window.__candyApp; const h = a.engine.findHint(); if (h) a.attemptSwap(h.a, h.b); })()`);
  }
  await sleep(180);
}
await waitFor(async () => await evaluate(`window.__candyApp.turing.replay === true`), 8000, '自动进入 AI 慢动作回放');
const rep = await evaluate(`(() => { const a = window.__candyApp;
  return { replay: a.turing.replay, speed: a.turing.speed,
    barVisible: !document.getElementById('replayBar').classList.contains('hidden'),
    humanAttempts: a.store.activeProfile.turing[0]?.humanAttempts || 0 }; })()`);
assert.equal(rep.replay, true);
assert.equal(rep.speed, 0.5, '默认 0.5× 慢动作');
assert.equal(rep.barVisible, true);
assert.ok(rep.humanAttempts >= 1, '记录人类挑战成绩');

console.log('4) 逐步战术解说（方法 / 依据 / 收益 / 方法论）');
await waitFor(async () => await evaluate(`!document.getElementById('aiNarration').classList.contains('hidden')`), 6000, '解说面板出现');
const nar = await evaluate(`document.getElementById('aiNarration').textContent`);
assert.ok(nar.includes('推演'), '解说应说明推演过程');
assert.ok(nar.includes('方法：'), '解说应介绍所用方法');
assert.ok(nar.includes('📈'), '解说应列出实际收益');

console.log('5) 切到 1× 并等待 AI 通关与战术复盘');
await evaluate(`document.querySelector('[data-replay-speed="1"]').click()`);
await waitFor(async () => await evaluate(`document.getElementById('rvMap') !== null`), 150000, 'AI 破局复盘弹层');
const review = await evaluate(`document.getElementById('modalRoot').textContent`);
assert.ok(review.includes('AI 慢动作破局完成'));
assert.ok(review.includes('为什么人类做不到'), '应给出人类与 AI 对照');
assert.ok(review.includes('AI 靠什么分析'), '应介绍分析方法');
assert.ok(review.includes('单步贪心'), '应包含客观基线对照');
const saved = await evaluate(`window.__candyApp.store.activeProfile.turing[0]`);
assert.equal(saved.aiSolved, true, 'AI 求解成绩应持久化');
assert.ok(saved.aiBest > 0 && saved.aiNodes > 0);

console.log('6) 刷新后存档恢复');
await send('Page.reload');
await sleep(700);
await evaluate(`document.getElementById('btnTuring').click()`);
await sleep(120);
const badge = await evaluate(`document.querySelector('.turing-stage-card .turing-badge-ai').textContent`);
assert.ok(badge.includes('已求解'), '刷新后应显示 AI 求解记录');

assert.deepEqual(errors, [], '控制台不应有错误');
console.log('\n图灵试炼端到端验收全部通过 ✅');
ws.close();
