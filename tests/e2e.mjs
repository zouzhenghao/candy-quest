// 端到端浏览器验收（需配合本地静态服务与 Chrome CDP 9222）
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8766';
const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
const page = list.find(x => x.type === 'page' && x.url.startsWith(BASE));
assert.ok(page, '未找到目标页面，请先启动 Chrome 并打开游戏');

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
async function click(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
async function drag(x1, y1, x2, y2) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x1, y: y1, button: 'left', clickCount: 1 });
  for (let i = 1; i <= 6; i++) {
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved', x: x1 + (x2 - x1) * i / 6, y: y1 + (y2 - y1) * i / 6,
      button: 'left', buttons: 1,
    });
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x2, y: y2, button: 'left', clickCount: 1 });
}
async function waitApp(maxMs = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    try { if (await evaluate(`!!window.__candyApp`)) return; } catch { /* 页面重载中 */ }
    await sleep(100);
  }
  throw new Error('应用未能在重载后初始化');
}
async function waitIdle(maxMs = 9000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) {
    const st = await evaluate(`({ busy: window.__candyApp.busy, anim: window.__candyApp.renderer.anim?.kind || null })`);
    if (!st.busy) return;
    await sleep(120);
  }
  throw new Error('动画超时未结束：' + JSON.stringify(await evaluate(`({ busy: window.__candyApp.busy, anim: window.__candyApp.renderer.anim?.kind || null, status: window.__candyApp.engine?.status() })`)));
}
async function cellXY(r, c) {
  return evaluate(`(() => { const a = window.__candyApp; const p = a.renderer.center(${r}, ${c});
    const rect = a.renderer.canvas.getBoundingClientRect();
    return { x: rect.left + p.x * rect.width / a.renderer.size, y: rect.top + p.y * rect.height / a.renderer.size }; })()`);
}

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `${BASE}/index.html?e2e=${Date.now()}` });
await sleep(900);
await evaluate(`localStorage.clear()`);
await send('Page.reload');
await waitApp();

console.log('1) 入口与新建玩家档案');
await evaluate(`document.getElementById('btnNewProfile').click()`);
await sleep(150);
await evaluate(`(() => { document.getElementById('newProfileName').value = '测试玩家';
  document.getElementById('npOk').click(); })()`);
await sleep(250);
assert.equal(await evaluate(`window.__candyApp.store.profiles.length`), 1);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.name`), '测试玩家');
assert.equal(await evaluate(`document.getElementById('screen-map').classList.contains('active')`), true);

console.log('2) 开局目标卡与棋盘自适应');
await evaluate(`document.querySelector('[data-level="1"]').click()`);
await sleep(150);
assert.ok(await evaluate(`document.getElementById('introGo') !== null`));
await evaluate(`document.getElementById('introGo').click()`);
await sleep(250);
const fit = await evaluate(`(() => { const a = window.__candyApp, c = a.renderer.canvas, s = c.parentElement;
  return { cw: c.clientWidth, ch: c.clientHeight, sw: s.clientWidth, sh: s.clientHeight, engine: !!a.engine }; })()`);
assert.equal(fit.engine, true);
assert.ok(fit.cw <= fit.sw + 1 && fit.ch <= fit.sh + 1, `棋盘应完全适配舞台 ${JSON.stringify(fit)}`);
assert.ok(Math.abs(fit.cw - fit.ch) <= 2, '棋盘应为正方形');

console.log('3) 拖拽交换、消除与计分');
const hint = await evaluate(`window.__candyApp.engine.findHint()`);
assert.ok(hint, '存在可走步');
const p1 = await cellXY(hint.a.r, hint.a.c);
const p2 = await cellXY(hint.b.r, hint.b.c);
await drag(p1.x, p1.y, p2.x, p2.y);
await waitIdle();
const afterSwap = await evaluate(`({ moves: window.__candyApp.engine.movesLeft, score: window.__candyApp.engine.score, busy: window.__candyApp.busy })`);
assert.equal(afterSwap.moves, 21, '拖拽交换应扣 1 步');
assert.ok(afterSwap.score > 0, '应产生消除得分');
assert.equal(afterSwap.busy, false, '动画结束后应解锁输入');

console.log('4) 点击选中 + 相邻点击交换');
const hint2 = await evaluate(`window.__candyApp.engine.findHint()`);
const q1 = await cellXY(hint2.a.r, hint2.a.c);
const q2 = await cellXY(hint2.b.r, hint2.b.c);
await click(q1.x, q1.y);
await click(q2.x, q2.y);
await waitIdle();
assert.equal(await evaluate(`window.__candyApp.engine.movesLeft`), 20, '点击交换应扣 1 步');

console.log('5) 道具系统（时间沙漏 + 糖果锤）');
await evaluate(`document.querySelector('[data-item="moves"]').click()`);
await sleep(100);
assert.equal(await evaluate(`window.__candyApp.engine.movesLeft`), 25);
await evaluate(`document.querySelector('[data-item="hammer"]').click()`);
const hp = await cellXY(3, 3);
await click(hp.x, hp.y);
await waitIdle();
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.items.hammer`), 1);

console.log('6) 隐藏辅助模式（连点 Logo 7 次）与状态标识');
await evaluate(`window.__candyApp.backToMap()`);
await sleep(150);
await evaluate(`document.getElementById('btnMapBack').click()`);
await sleep(150);
for (let i = 0; i < 7; i++) await evaluate(`document.getElementById('logoHit').click()`);
await sleep(120);
assert.equal(await evaluate(`window.__candyApp.store.assistUnlocked`), true);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.assistEnabled`), true);
assert.ok(await evaluate(`document.getElementById('btnAssistMap') !== null`), '辅助入口仅在解锁后出现');
await evaluate(`document.getElementById('btnAssistMap').click()`);
await sleep(120);
assert.ok(await evaluate(`document.getElementById('asMoves') === null`));
await evaluate(`document.getElementById('asItems').click()`);
await sleep(120);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.items.hammer`), 9);
await evaluate(`document.getElementById('asClose').click()`);

console.log('7) 辅助跳关与辅助标记');
await evaluate(`window.__candyApp.assistJump(3)`);
await sleep(300);
await evaluate(`document.getElementById('introGo').click()`);
await sleep(250);
assert.equal(await evaluate(`window.__candyApp.engine.level.id`), 3);
assert.equal(await evaluate(`window.__candyApp.engine.assistUsed`), true);
assert.equal(await evaluate(`document.getElementById('gameAssistChip').classList.contains('hidden')`), false);
assert.equal(await evaluate(`document.getElementById('assistBanner').classList.contains('hidden')`), false);

console.log('8) 音效开关与本地存档刷新恢复');
await evaluate(`document.getElementById('btnGameSound').click()`);
await sleep(80);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.settings.sfx`), false);
await send('Page.reload');
await sleep(700);
assert.equal(await evaluate(`window.__candyApp.store.profiles.length`), 1);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.name`), '测试玩家');
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.settings.sfx`), false);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.items.hammer`), 9);
assert.equal(await evaluate(`window.__candyApp.store.assistUnlocked`), true);

console.log('9) 通关结算与记录保存');
await evaluate(`(() => { const a = window.__candyApp; a.startLevel(1, true); })()`);
await sleep(300);
// 用辅助加步 + 直接驱动引擎模拟达标，验证结算链路
await evaluate(`(() => { const a = window.__candyApp; a.engine.score = a.engine.level.starScores[2] + 100;
  a.engine.progress.score = a.engine.score; a.finishWin(); })()`);
let resultShown = false;
for (let i = 0; i < 60; i++) {
  if (await evaluate(`document.getElementById('resNext') !== null`)) { resultShown = true; break; }
  await sleep(150);
}
assert.equal(resultShown, true, '剩余步数连锁引爆后应显示结算与下一关按钮');
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.levels[1].cleared`), true);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.unlockedLevel >= 2`), true);

console.log('10) 终关全障碍压力游玩（冰/雪/链/石墙/特效）');
await evaluate(`window.__candyApp.assistJump(15)`);
await sleep(200);
await evaluate(`document.getElementById('introGo').click()`);
await sleep(250);
for (let i = 0; i < 12; i++) {
  const status = await evaluate(`window.__candyApp.engine.status()`);
  if (status !== 'playing') break;
  const h = await evaluate(`window.__candyApp.engine.findHint()`);
  assert.ok(h, '终关应始终存在可走步');
  const a = await cellXY(h.a.r, h.a.c), b = await cellXY(h.b.r, h.b.c);
  await drag(a.x, a.y, b.x, b.y);
  await waitIdle();
}
assert.equal(errors.length, 0, `压力游玩期间不应有控制台错误：${errors.join(' | ')}`);
const shot15 = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('tests/e2e-mobile-level15.png', Buffer.from(shot15.data, 'base64'));

console.log('11) 自动游玩：辅助面板启动并自动通关');
await evaluate(`window.__candyApp.startLevel(1, true)`);
await sleep(220);
await evaluate(`window.__candyApp.openAssistPanel()`);
await sleep(120);
assert.ok(await evaluate(`document.getElementById('asAutoRun') !== null`), '辅助面板应包含自动游玩入口');
await evaluate(`(() => {
  document.querySelector('[data-speed="8"]').click();
  const chain = document.getElementById('asChain'); if (chain.checked) chain.click();
  document.getElementById('asAutoRun').click();
})()`);
await sleep(300);
assert.equal(await evaluate(`window.__candyApp.auto.running`), true, '自动游玩应启动');
assert.equal(await evaluate(`document.getElementById('autoBar').classList.contains('hidden')`), false, '状态条应可见');
let autoDone = false;
for (let i = 0; i < 90; i++) {
  const st = await evaluate(`({ running: window.__candyApp.auto.running, status: window.__candyApp.engine?.status(), steps: window.__candyApp.auto.steps })`);
  if (!st.running && st.status !== 'playing') { autoDone = true; break; }
  await sleep(200);
}
assert.equal(autoDone, true, '自动游玩应在合理时间内完成本关');
assert.ok(await evaluate(`window.__candyApp.auto.steps >= 2`), '自动游玩应执行多步决策');
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.levels[1].assistUsed`), true, '自动通关应标记辅助');
assert.equal(await evaluate(`document.getElementById('autoBar').classList.contains('hidden')`), true, '结束后状态条应隐藏');
await evaluate(`document.getElementById('resBack').click()`);
await sleep(150);

console.log('12) 自动游玩：连续闯关自动推进');
await evaluate(`(() => { const a = window.__candyApp; a.startLevel(1, true); })()`);
await sleep(220);
await evaluate(`window.__candyApp.openAssistPanel()`);
await sleep(120);
await evaluate(`(() => {
  const chain = document.getElementById('asChain'); if (!chain.checked) chain.click();
  document.getElementById('asAutoRun').click();
})()`);
await sleep(300);
const startLv = await evaluate(`window.__candyApp.levelId`);
let advanced = false;
for (let i = 0; i < 100; i++) {
  const st = await evaluate(`({ lv: window.__candyApp.levelId, running: window.__candyApp.auto.running })`);
  if (st.lv > startLv && st.running) { advanced = true; break; }
  if (!st.running) break;
  await sleep(200);
}
assert.equal(advanced, true, '连续闯关应自动进入下一关');
await evaluate(`window.__candyApp.stopAuto()`);
assert.equal(await evaluate(`window.__candyApp.renderer.speed`), 1, '停止后动画速度应恢复');

console.log('13) 无尽挑战：里程碑奖励与本地排行榜');
await evaluate(`window.__candyApp.backToMap()`);
await sleep(120);
await evaluate(`document.getElementById('btnEndless').click()`);
await sleep(120);
assert.ok(await evaluate(`document.getElementById('endlessGo') !== null`), '应显示无尽挑战面板');
await evaluate(`document.getElementById('endlessGo').click()`);
await sleep(250);
assert.equal(await evaluate(`window.__candyApp.engine.level.endless`), true);
assert.ok((await evaluate(`document.getElementById('goalBar').textContent`)).includes('冲分'));
const beforeBonus = await evaluate(`window.__candyApp.engine.movesLeft`);
await evaluate(`(() => { const a = window.__candyApp; a.engine.score = 6200; a.engine.progress.score = 6200; a.afterTurn(); })()`);
await sleep(120);
assert.equal(await evaluate(`window.__candyApp.engine.movesLeft`), beforeBonus + 5, '跨过里程碑应奖励 5 步');
await evaluate(`(() => { const a = window.__candyApp; a.engine.movesLeft = 0; a.afterTurn(); })()`);
await sleep(650);
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.endless.best`), 6200, '无尽最高分应写入档案');
assert.ok((await evaluate(`document.getElementById('resultScore') !== null`)), '应显示无尽结算');
await evaluate(`document.getElementById('resBack').click()`);
await sleep(150);
await evaluate(`document.getElementById('btnEndless').click()`);
await sleep(120);
assert.ok((await evaluate(`document.querySelector('.endless-rank').textContent`)).includes('6,200'), '排行榜应显示本局成绩');
await evaluate(`document.getElementById('endlessClose').click()`);

console.log('14) 旧存档兼容与快捷键');
await evaluate(`(() => {
  const raw = JSON.parse(localStorage.getItem('candy_quest_save_v1'));
  delete raw.profiles[0].endless;
  localStorage.setItem('candy_quest_save_v1', JSON.stringify(raw));
})()`);
await send('Page.reload');
await waitApp();
assert.deepEqual(await evaluate(`window.__candyApp.store.activeProfile.endless`), { best: 0, runs: [] }, '旧存档应自动补齐无尽字段');
await evaluate(`window.__candyApp.startLevel(1, true)`);
await waitIdle();
await evaluate(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' })); })()`);
await sleep(80);
assert.ok(await evaluate(`window.__candyApp.renderer.hint !== null`), 'H 键应触发提示');
await evaluate(`(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); })()`);
await sleep(80);
assert.equal(await evaluate(`window.__candyApp.paused`), true, 'Esc 键应打开暂停');
await evaluate(`document.getElementById('pauseResume').click()`);

console.log('15) 玩法图鉴与 21 关地图');
await evaluate(`window.__candyApp.backToMap()`);
await sleep(150);
await evaluate(`document.getElementById('btnGuide').click()`);
await sleep(120);
assert.ok((await evaluate(`document.querySelector('.guide-grid').textContent`)).includes('毒液'), '图鉴应包含新机制说明');
await evaluate(`document.getElementById('guideClose').click()`);
assert.equal(await evaluate(`document.querySelectorAll('.level-card').length`), 21, '关卡地图应有 21 关');

console.log('16) 新机制关卡加载与渲染（毒液/泡泡/传送门/礼盒/传送带）');
for (const id of [16, 18, 19, 20, 21]) {
  await evaluate(`window.__candyApp.assistJump(${id})`);
  await sleep(180);
  await evaluate(`document.getElementById('introGo').click()`);
  await sleep(220);
  const info = await evaluate(`(() => { const a = window.__candyApp, cells = a.engine.cells.flat();
    return { id: a.engine.level.id, poison: cells.filter(c => c.poison).length,
      bubble: cells.filter(c => c.bubble).length, gift: cells.filter(c => c.gift).length,
      portal: cells.filter(c => c.portal).length, view: a.renderer.view.length }; })()`);
  assert.equal(info.id, id);
  assert.equal(info.view, 8);
  if (id === 16) assert.ok(info.poison >= 6);
  if (id === 18) assert.ok(info.bubble >= 8);
  if (id === 19) assert.equal(info.portal, 4);
  if (id === 20) assert.ok(info.gift >= 4);
  if (id === 21) assert.ok(info.poison && info.bubble && info.gift && info.portal);
}

console.log('17) 新道具（全屏清扫 / 强制交换）与甜蜜能量风暴');
await evaluate(`window.__candyApp.startLevel(21, true)`);
await sleep(250);
await evaluate(`window.__candyApp.assistFillItems()`);
await evaluate(`document.querySelector('[data-item="broom"]').click()`);
await waitIdle();
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.items.broom`), 8, '全屏清扫应消耗 1 个');
await evaluate(`document.querySelector('[data-item="swap"]').click()`);
const s1 = await cellXY(6, 2), s2 = await cellXY(6, 3);
await click(s1.x, s1.y);
await click(s2.x, s2.y);
await waitIdle();
assert.equal(await evaluate(`window.__candyApp.store.activeProfile.items.swap`), 8, '强制交换应消耗 1 个');
await evaluate(`(() => { const a = window.__candyApp; a.engine.energy = 100; a.ui.updateHUD(a.engine, a.store.activeProfile); })()`);
await sleep(80);
assert.equal(await evaluate(`document.getElementById('btnStorm').disabled`), false, '能量满时风暴按钮应激活');
await evaluate(`document.getElementById('btnStorm').click()`);
await waitIdle();
assert.ok(await evaluate(`window.__candyApp.engine.stats.stormsUsed >= 1`), '风暴应实际释放');

console.log('18) 限时冲刺：倒计时、里程碑 +10 秒与排行榜');
await evaluate(`window.__candyApp.backToMap()`);
await sleep(120);
await evaluate(`document.getElementById('btnTimed').click()`);
await sleep(100);
await evaluate(`document.getElementById('timedGo').click()`);
await sleep(250);
assert.equal(await evaluate(`window.__candyApp.engine.level.timed`), true);
assert.equal(await evaluate(`document.getElementById('movesBox').querySelector('.stat-label').textContent`), '剩余时间');
const t0 = await evaluate(`window.__candyApp.timeLeft`);
await sleep(1150);
assert.ok(await evaluate(`window.__candyApp.timeLeft`) < t0, '倒计时应随时间减少');
const beforeTime = await evaluate(`window.__candyApp.timeLeft`);
await evaluate(`(() => { const a = window.__candyApp; a.engine.score = 5200; a.engine.progress.score = 5200; a.afterTurn(); })()`);
assert.ok(await evaluate(`window.__candyApp.timeLeft`) >= beforeTime + 10, '跨过里程碑应奖励 10 秒');
await evaluate(`(() => { const a = window.__candyApp; a.timeLeft = 0; a.finishLose(); })()`);
await sleep(600);
assert.ok(await evaluate(`window.__candyApp.store.activeProfile.timed.best >= 5200`), '限时成绩应写入档案');
await evaluate(`document.getElementById('resBack').click()`);

console.log('19) 每日挑战：确定性关卡与每日记录');
await evaluate(`document.getElementById('btnDaily').click()`);
await sleep(100);
assert.ok(await evaluate(`document.getElementById('dailyGo') !== null`));
await evaluate(`document.getElementById('dailyGo').click()`);
await sleep(250);
assert.equal(await evaluate(`window.__candyApp.engine.level.daily`), true);
await evaluate(`(() => { const a = window.__candyApp; a.engine.score = 20000; a.engine.progress.score = 20000;
  for (const g of a.engine.level.goals) if (g.kind !== 'score') a.engine.progress[g.kind] = g.target;
  a.finishWin(); })()`);
let dailyDone = false;
for (let i = 0; i < 60; i++) {
  if (await evaluate(`document.getElementById('resBack') !== null && window.__candyApp.engine.status() === 'win'`)) { dailyDone = true; break; }
  await sleep(150);
}
assert.equal(dailyDone, true, '每日挑战应正常结算');
assert.equal(await evaluate(`Object.keys(window.__candyApp.store.activeProfile.daily).length >= 1`), true, '每日成绩应保存');
await evaluate(`document.getElementById('resBack').click()`);

console.log('20) 自动游玩适配新机制（毒液关自动通关）');
await evaluate(`window.__candyApp.startLevel(16, true)`);
await sleep(220);
await evaluate(`(() => { const a = window.__candyApp; a.setAutoOption('speed', 8);
  a.setAutoOption('chain', false); a.startAuto(); })()`);
let auto16 = false;
for (let i = 0; i < 140; i++) {
  const st = await evaluate(`({ running: window.__candyApp.auto.running, cleared: !!window.__candyApp.store.activeProfile.levels[16]?.cleared })`);
  if (st.cleared) { auto16 = true; break; }
  if (!st.running) break;
  await sleep(200);
}
assert.equal(auto16, true, '自动游玩应能通关含毒液机制的第 16 关');
await evaluate(`window.__candyApp.stopAuto()`);

// 移动端截图
await evaluate(`window.__candyApp.backToMap()`);
await sleep(300);
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('tests/e2e-mobile-map.png', Buffer.from(shot.data, 'base64'));

await evaluate(`window.__candyApp.startLevel(1, true)`);
await sleep(400);
const shot2 = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('tests/e2e-mobile-game.png', Buffer.from(shot2.data, 'base64'));

await evaluate(`window.__candyApp.startLevel(21, true)`);
await sleep(400);
const shot3 = await send('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('tests/e2e-mobile-level21.png', Buffer.from(shot3.data, 'base64'));

assert.equal(errors.length, 0, `控制台错误：${errors.join(' | ')}`);
console.log(`\n全部端到端验收通过，控制台 0 错误。`);
ws.close();
