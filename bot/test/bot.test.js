// Перевірка логіки бота без Telegram: підміняємо сховище і fetch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HubStore, webhookSecret } from '../src/worker.js';

function mkStore() {
  const m = new Map();
  const storage = {
    get: async (k) => structuredClone(m.get(k)),
    put: async (k, v) => { if (typeof k === 'object') for (const [a, b] of Object.entries(k)) m.set(a, structuredClone(b)); else m.set(k, structuredClone(v)); },
    delete: async (k) => m.delete(k)
  };
  const sent = [];
  globalThis.fetch = async (url, opt) => { sent.push({ url, body: opt && opt.body ? JSON.parse(opt.body) : null }); return new Response(JSON.stringify({ ok: true, result: {} })); };
  return { hs: new HubStore({ storage }, { TELEGRAM_BOT_TOKEN: 'T' }), m, sent };
}
const tgReq = async (u) => new Request('https://hub-bot.x.workers.dev/tg', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': await webhookSecret('T') }, body: JSON.stringify(u) });
const msg = (text, id = 1) => ({ message: { text, from: { id }, chat: { id } } });
const btn = (data, id = 1) => ({ callback_query: { id: 'c', data, from: { id }, message: { message_id: 5, chat: { id } } } });

test('власник, стікер, задача, API', async () => {
  const { hs, m, sent } = mkStore();
  await hs.fetch(await tgReq(msg('/start')));
  assert.equal(m.get('owner'), 1);
  await hs.fetch(await tgReq(msg('/start', 2)));
  assert.match(sent.at(-1).body.text, /особистий/);
  await hs.fetch(await tgReq(msg('купити плівку')));
  assert.equal(m.get('doc').inbox[0].text, 'купити плівку');
  assert.equal(m.get('rev'), 1);
  // API: без ключа не пускає
  let r = await hs.fetch(new Request('https://hub-bot.x.workers.dev/api/data'));
  assert.equal(r.status, 401);
  await hs.fetch(await tgReq(msg('🔗 Підключити Хаб')));
  const key = m.get('syncKey'); assert.ok(key);
  assert.ok(sent.at(-1).body.text.includes('https://hub-bot.x.workers.dev#' + key));
  const H = { Authorization: 'Bearer ' + key };
  r = await (await hs.fetch(new Request('https://hub-bot.x.workers.dev/api/data', { headers: H }))).json();
  assert.equal(r.rev, 1);
  const data = { ...r.data, spheres: [{ id: 's1', name: 'Навчання', tasks: [], notes: [], links: [] }], wx: { city: 'Київ' } };
  let p = await hs.fetch(new Request('https://hub-bot.x.workers.dev/api/data', { method: 'PUT', headers: H, body: JSON.stringify({ base: 0, data }) }));
  assert.equal(p.status, 409);
  p = await (await hs.fetch(new Request('https://hub-bot.x.workers.dev/api/data', { method: 'PUT', headers: H, body: JSON.stringify({ base: 1, data }) }))).json();
  assert.equal(p.rev, 2);
  // задача через кнопки
  await hs.fetch(await tgReq(btn('a:s1')));
  await hs.fetch(await tgReq(msg('реферат\nконспект')));
  assert.deepEqual(m.get('doc').spheres[0].tasks.map((t) => t.text), ['реферат', 'конспект']);
  const tid = m.get('doc').spheres[0].tasks[0].id;
  await hs.fetch(await tgReq(btn('m:s1:' + tid + ':3')));
  assert.equal(m.get('doc').spheres[0].tasks[0].status, 'done');
  await hs.fetch(await tgReq(btn('s:s1')));
  assert.match(sent.filter((x) => /editMessageText/.test(x.url)).at(-1).body.text, /конспект/);
  // стікер → задача
  const kid = m.get('doc').inbox[0].id;
  await hs.fetch(await tgReq(btn(`ks:${kid}:s1`)));
  assert.equal(m.get('doc').inbox.length, 0);
  assert.equal(m.get('doc').spheres[0].tasks.at(-1).text, 'купити плівку');
  // «Сьогодні»: галочка з телефона ставить doneAt, щоб ПК порахував день
  const doc = m.get('doc'); const t2 = doc.spheres[0].tasks[1];
  doc.today = [{ sid: 's1', tid: t2.id, when: 'О 19:00' }]; m.set('doc', doc);
  await hs.fetch(await tgReq(msg('☀️ Сьогодні')));
  assert.match(sent.at(-1).body.text, /конспект.*\n.*О 19:00/);
  await hs.fetch(await tgReq(btn('y:s1:' + t2.id)));
  assert.ok(m.get('doc').spheres[0].tasks[1].doneAt);
  // чужий webhook без секрету
  r = await hs.fetch(new Request('https://hub-bot.x.workers.dev/tg', { method: 'POST', body: '{}' }));
  assert.equal(r.status, 403);
});
