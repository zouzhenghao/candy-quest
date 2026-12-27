// 随机极难锻造 + 深潜辅助端到端验收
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

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${BASE}/index.html?forgeE2E=${Date.now()}` });
await sleep(900);
await evaluate(`localStorage.clear()`);
await send('Page.reload');
await sleep(700);

console.log('1) 建档与随机极难卡片');
await evaluate(`document.getElementById('btnNewProfile').click()`);
await sleep(120);
await evaluate(`(() => { document.getElementById('newProfileName').value = '锻造玩家'; document.getElementById('npOk').click(); })()`);
await sleep(200);
await evaluate(`document.getElementById('btnLimit').click()`);
await sleep(150);
assert.equal(await evaluate(`document.querySelectorAll('[data-forged]').length`), 1, '极限面板应显示随机极难卡片');
const before = await evaluate(`document.getElementById('liForgedInfo').textContent`);
assert.ok(before.includes('AI') && before.includes('真解验证'), '随机极难卡片应展示标定信息');
await evaluate(`document.getElementById('liForgedRandom').click()`);
await sleep(120);
const after = await evaluate(`document.getElementById('liForgedInfo').textContent`);
assert.notEqual(before, after, '换一张应切换随机棋局');
assert.equal(await evaluate(`document.querySelector('[data-forged]').classList.contains('sel')`), true, '换一张应选中随机极难');

console.log('2) 自定义极限模式：地图来源切换与设置持久化');
await evaluate(`document.getElementById('liCustom').click()`);
await sleep(120);
assert.equal(await evaluate(`document.getElementById('lcMapMode').value`), 'fixed');
assert.equal(await evaluate(`document.getElementById('lcForgedRow').style.display`), 'none');
await evaluate(`(() => {
  document.getElementById('lcMapMode').value = 'random';
  document.getElementById('lcMapMode').dispatchEvent(new Event('change'));
  document.getElementById('lcForgedNext').click();
  document.getElementById('lcSave').click();
})()`);
await sleep(150);
const saved = await evaluate(`window.__candyApp.store.activeProfile.settings.limitOptions`);
assert.equal(saved.randomMap, true, '随机地图来源已保存');
assert.equal(saved.mapIndex, 1, '随机棋局编号已切换并保存');

console.log('3) 启动已标定随机极难地图的 AI 慢动作破局');
await evaluate(`window.__candyApp.startForged = window.__candyApp.startLimit`);
await evaluate(`window.__candyApp.startLimit(0, true, 0, { ...window.__candyApp.turing.options, randomMap: true, mapIndex: 1, speed: 1, showTrajectory: true, stepMode: false })`);
await sleep(1400);
const forged = await evaluate(`window.__candyApp.engine?.level?.forged`);
assert.equal(forged, true, '应进入随机极难锻造棋盘');
const narration = await evaluate(`document.getElementById('aiNarration').textContent`);
assert.ok(narration.length > 0, '应展示 AI 战术解说');

console.log('4) 隐藏辅助面板：深潜求解默认开启');
await evaluate(`window.__candyApp.store.unlockAssist(); window.__candyApp.ui.showAssistPanel({ inGame: true, enabled: true, levelId: 1, auto: window.__candyApp.auto, autoOptions: { speed: 2, useItems: true, chain: false, deep: window.__candyApp.auto.deep } })`);
await sleep(150);
assert.equal(await evaluate(`document.getElementById('asDeep').checked`), true, '深潜求解应默认勾选');
await evaluate(`document.getElementById('asClose').click()`);

console.log('5) 玩法图鉴新增条目');
await evaluate(`document.getElementById('btnGuide').click()`);
await sleep(120);
const guide = await evaluate(`document.querySelector('.guide-grid').textContent`);
assert.ok(guide.includes('随机极难锻造') && guide.includes('深潜求解算法'), '图鉴应收录新玩法');

assert.equal(errors.length, 0, `控制台错误：${errors.join(' | ')}`);
console.log(`\n随机极难与深潜辅助验收通过，控制台 0 错误`);
ws.close();
