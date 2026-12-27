// AI 极限突破端到端验收：入口 / 自定义 / 超慢分镜 / 计算日志 / 轨迹开关 / 单步 / 复盘持久化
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
ws.onmessage = ev => {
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
async function waitFor(fn, maxMs = 30000, label = '条件') {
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
await send('Page.navigate', { url: `${BASE}/index.html?limitE2E=${Date.now()}` });
await sleep(900);
await evaluate(`localStorage.clear()`);
await send('Page.reload');
await sleep(700);

console.log('1) 建档与 AI 极限突破入口');
await evaluate(`document.getElementById('btnNewProfile').click()`);
await sleep(120);
await evaluate(`(() => { document.getElementById('newProfileName').value = '极限玩家'; document.getElementById('npOk').click(); })()`);
await sleep(200);
await evaluate(`document.getElementById('btnLimit').click()`);
await sleep(150);
assert.equal(await evaluate(`document.querySelectorAll('[data-limit-stage]').length`), 3, '应列出 3 个极限关卡');
const hero = await evaluate(`document.querySelector('.limit-hero').textContent`);
assert.ok(hero.includes('回退重算') && hero.includes('超慢分镜'), '应介绍反复重算与超慢分镜');

console.log('2) 自定义极限模式与设置持久化');
await evaluate(`document.getElementById('liCustom').click()`);
await sleep(120);
assert.ok(await evaluate(`document.getElementById('lcMoves') !== null`), '应显示自定义面板');
await evaluate(`(() => {
  document.getElementById('lcMoves').value = 4;
  document.getElementById('lcSpeed').value = '0.05';
  document.getElementById('lcDepth').value = '5';
  document.getElementById('lcTrace').checked = false;
  document.getElementById('lcStep').checked = false;
  document.getElementById('lcSave').click();
})()`);
await sleep(120);
const savedOpts = await evaluate(`window.__candyApp.store.activeProfile.settings.limitOptions`);
assert.equal(savedOpts.moves, 4);
assert.equal(savedOpts.speed, 0.05);
assert.equal(savedOpts.depth, 5);
assert.equal(savedOpts.showTrajectory, false);

console.log('3) 启动极限回放：0.05× 超慢分镜 / 计算日志 / 轨迹开关');
await evaluate(`window.__candyApp.startLimit(0, true, 0, { ...window.__candyApp.turing.options, speed: 1, depth: 4, rounds: 3, showTrajectory: true, stepMode: false })`);
await sleep(900);
const rep = await evaluate(`(() => { const a = window.__candyApp;
  return { kind: a.turing.kind, replay: a.turing.replay, speed: a.turing.speed,
    bar: !document.getElementById('replayBar').classList.contains('hidden'),
    tag: document.querySelector('.replay-tag').textContent,
    slowBtn: !!document.querySelector('[data-replay-speed="0.05"]'),
    stepBtn: !!document.getElementById('btnReplayStep'),
    traceBtn: !!document.getElementById('btnReplayTrace'),
    customBtn: !!document.getElementById('btnReplayCustom') }; })()`);
assert.equal(rep.kind, 'limit');
assert.equal(rep.replay, true);
assert.equal(rep.bar, true);
assert.ok(rep.tag.includes('极限'));
assert.ok(rep.slowBtn && rep.stepBtn && rep.traceBtn && rep.customBtn);

await waitFor(async () => await evaluate(`!document.getElementById('aiComputeLog').classList.contains('hidden')`), 15000, '计算镜头出现');
const compute = await evaluate(`document.getElementById('aiComputeLog').textContent`);
assert.ok(compute.includes('反复计算'), '应显示 AI 反复计算日志');
assert.ok(compute.includes('反事实检验') || compute.includes('展开'), '应展示迭代或反事实检验');
const traj = await evaluate(`window.__candyApp.renderer.trajectory`);
assert.ok(traj && traj.candidates.length > 0, '应绘制 AI 推演轨迹');
await evaluate(`document.getElementById('btnReplayTrace').click()`);
await sleep(100);
assert.equal(await evaluate(`window.__candyApp.turing.options.showTrajectory`), false, '轨迹可关闭');
await evaluate(`document.getElementById('btnReplayTrace').click()`);
assert.equal(await evaluate(`window.__candyApp.turing.options.showTrajectory`), true, '轨迹可重新开启');
await evaluate(`document.querySelector('[data-replay-speed="0.05"]').click()`);
assert.equal(await evaluate(`window.__candyApp.turing.speed`), 0.05, '支持 0.05× 极慢分镜');
await evaluate(`document.querySelector('[data-replay-speed="1"]').click()`);

console.log('4) 逐帧单步模式可用');
await evaluate(`(() => { const a = window.__candyApp; a.turing.options.stepMode = true; a.ui.updateReplayBar(a.replayBarState()); })()`);
await evaluate(`document.getElementById('btnReplayStep').click()`);
await waitFor(async () => await evaluate(`window.__candyApp.turing.stepResolve !== null`), 15000, '单步等待门');
await evaluate(`document.getElementById('btnReplayStep').click()`);
await waitFor(async () => await evaluate(`window.__candyApp.turing.stepResolve !== null`), 15000, '第二个单步等待门');
await evaluate(`(() => { const a = window.__candyApp; a.turing.options.stepMode = false; a.ui.updateReplayBar(a.replayBarState()); a.setReplaySpeed(1); if (a.turing.stepResolve) { a.turing.stepResolve(); a.turing.stepResolve = null; } })()`);

console.log('5) 等待 AI 极限通关与复盘');
await waitFor(async () => await evaluate(`document.getElementById('rvMap') !== null`), 180000, '极限破局复盘');
const review = await evaluate(`document.getElementById('modalRoot').textContent`);
assert.ok(review.includes('AI 极限破局完成'));
assert.ok(review.includes('AI 到底算了多少次'), '应展示迭代与回退统计');
assert.ok(review.includes('为什么人类绝对达不到'), '应解释人类为何无法达到');
assert.ok(review.includes('回退重算'), '应介绍分析方法');
const rec = await evaluate(`window.__candyApp.store.activeProfile.limit[0]`);
assert.equal(rec.aiSolved, true, '极限成绩应持久化');
assert.ok(rec.aiIterations >= 10 && rec.aiBest > 0);

console.log('6) 刷新后存档恢复');
await send('Page.reload');
await sleep(700);
await evaluate(`document.getElementById('btnLimit').click()`);
await sleep(120);
assert.ok((await evaluate(`document.querySelector('.turing-badge-ai').textContent`)).includes('已破局'), '刷新后应显示破局记录');

assert.deepEqual(errors, [], '控制台不应有错误');
console.log('\nAI 极限突破端到端验收全部通过 ✅');
ws.close();
