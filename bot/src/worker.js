// Telegram-бот «Хаб» + хмарне сховище для синхронізації з програмою Hub.
// Працює на Cloudflare Workers (безкоштовний план). Усі дані лежать в одному Durable Object.

const MENU = { today: '☀️ Сьогодні', spheres: '🗂 Сфери', stickers: '🗒 Стікери', weather: '🌤 Погода', link: '🔗 Підключити Хаб' };
const KEYBOARD = { keyboard: [[{ text: MENU.today }], [{ text: MENU.spheres }, { text: MENU.stickers }], [{ text: MENU.weather }, { text: MENU.link }]], resize_keyboard: true, is_persistent: true };
const DEF_COLS = [['todo', 'Не почато', '#9A958B'], ['doing', 'В процесі', '#2F5BD3'], ['wait', 'Очікую підтвердження', '#E8590C'], ['done', 'Виконано', '#0E9F6E']];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' };

export const uid = () => Math.random().toString(36).slice(2, 9);
export const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const cut = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
export const cols = (s) => (s.cols && s.cols.length ? s.cols : DEF_COLS.map(([id, name, color]) => ({ id, name, color })));
const tStatus = (t) => t.status || (t.done ? 'done' : 'todo');
export const stOf = (s, t) => { const st = tStatus(t); return cols(s).some((c) => c.id === st) ? st : cols(s)[0].id; };
const setStatus = (t, st) => { t.status = st; t.done = st === 'done'; if (st === 'done') t.doneAt = t.doneAt || Date.now(); else delete t.doneAt; };
const emptyDoc = () => ({ spheres: [], stickers: [], trash: [], links: [], inbox: [], later: [], today: [], wx: {} });
const list = (x) => (Array.isArray(x) ? x : []);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS } });

export async function webhookSecret(token) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hub-bot:' + token));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (url.pathname === '/') return new Response('Hub bot працює ✓', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    if (url.pathname === '/tg' || url.pathname.startsWith('/api/')) {
      const stub = env.STORE.get(env.STORE.idFromName('main'));
      return stub.fetch(req);
    }
    return new Response('Not found', { status: 404 });
  }
};

export class HubStore {
  constructor(state, env) { this.st = state.storage; this.env = env; }

  async doc() { return (await this.st.get('doc')) || emptyDoc(); }
  async rev() { return (await this.st.get('rev')) || 0; }
  async putDoc(doc) { const rev = (await this.rev()) + 1; await this.st.put({ doc, rev }); return rev; }

  async fetch(req) {
    const url = new URL(req.url);
    await this.st.put('origin', url.origin);
    try {
      if (url.pathname === '/tg') return await this.telegram(req);
      if (url.pathname === '/api/data') return await this.api(req);
    } catch (e) {
      console.log('error', e && e.stack || e);
      if (url.pathname === '/tg') return new Response('ok'); // щоб Telegram не повторював без кінця
      return json({ error: String(e) }, 500);
    }
    return new Response('Not found', { status: 404 });
  }

  /* ---------- API для програми Hub ---------- */
  async api(req) {
    const key = await this.st.get('syncKey');
    const auth = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!key || auth !== key) return json({ error: 'Невірний код підключення' }, 401);
    if (req.method === 'GET') return json({ rev: await this.rev(), data: await this.doc() });
    if (req.method === 'PUT') {
      const txt = await req.text();
      if (txt.length > 4_000_000) return json({ error: 'Забагато даних' }, 413);
      const body = JSON.parse(txt), d = body && body.data;
      if (!d || !Array.isArray(d.spheres) || !Array.isArray(d.stickers)) return json({ error: 'Невірний формат' }, 400);
      const rev = await this.rev();
      if (body.base !== rev) return json({ rev, data: await this.doc() }, 409);
      const doc = { spheres: d.spheres, stickers: d.stickers, trash: list(d.trash), links: list(d.links), inbox: list(d.inbox), later: list(d.later), today: list(d.today), wx: d.wx && typeof d.wx === 'object' ? d.wx : {} };
      return json({ rev: await this.putDoc(doc) });
    }
    return json({ error: 'Метод не підтримується' }, 405);
  }

  /* ---------- Telegram ---------- */
  async tg(method, body) {
    const r = await fetch(`https://api.telegram.org/bot${this.env.TELEGRAM_BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!j.ok) console.log('tg', method, JSON.stringify(j));
    return j;
  }
  send(chat, text, markup) { return this.tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: markup || KEYBOARD }); }
  async show(chat, msgId, text, markup) {
    if (msgId) { const r = await this.tg('editMessageText', { chat_id: chat, message_id: msgId, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: markup }); if (r.ok || /not modified/.test(r.description || '')) return; }
    return this.tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: markup });
  }

  async telegram(req) {
    this.toast = '';
    if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== await webhookSecret(this.env.TELEGRAM_BOT_TOKEN)) return new Response('forbidden', { status: 403 });
    const u = await req.json();
    const msg = u.message, cb = u.callback_query;
    const from = (msg || cb || {}).from; if (!from) return new Response('ok');
    const chat = msg ? msg.chat.id : cb.message.chat.id;
    let owner = await this.st.get('owner');
    if (!owner && msg && /^\/start/.test(msg.text || '')) { owner = from.id; await this.st.put('owner', owner); }
    if (from.id !== owner) {
      if (cb) await this.tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Це особистий бот.' });
      else await this.tg('sendMessage', { chat_id: chat, text: 'Це особистий бот, він працює лише для свого власника.' });
      return new Response('ok');
    }
    if (cb) { await this.onButton(chat, cb); await this.tg('answerCallbackQuery', { callback_query_id: cb.id, text: this.toast || undefined }); }
    else if (msg && typeof msg.text === 'string') await this.onText(chat, msg.text.trim());
    else if (msg) await this.send(chat, 'Поки що я розумію лише текст. Напишіть думку словами.');
    return new Response('ok');
  }

  async onText(chat, text) {
    if (/^\/start/.test(text)) {
      return this.send(chat, '👋 Це ваш Хаб у Telegram.\n\n• Просто напишіть думку, і вона з’явиться в Хабі в «Розібрати записане».\n• <b>Сьогодні</b>: ваші три справи з галочками.\n• <b>Сфери</b>: задачі по сферах, можна додавати й переносити.\n• <b>Погода</b>: прогноз для міста з Хабу.\n• <b>Підключити Хаб</b>: код для програми на ПК, щоб усе синхронізувалось.');
    }
    if (text === MENU.today || text === '/today') { await this.st.delete('pending'); return this.viewToday(chat); }
    if (text === MENU.spheres || text === '/spheres') { await this.st.delete('pending'); return this.viewSpheres(chat); }
    if (text === MENU.stickers || text === '/stickers') { await this.st.delete('pending'); return this.viewStickers(chat); }
    if (text === MENU.weather || text === '/weather') return this.viewWeather(chat);
    if (text === MENU.link || text === '/link') return this.viewLink(chat);
    if (text === '/cancel') { await this.st.delete('pending'); return this.send(chat, 'Скасовано.'); }

    const pending = await this.st.get('pending');
    const doc = await this.doc();
    if (pending && pending.kind === 'task') {
      await this.st.delete('pending');
      const s = doc.spheres.find((x) => x.id === pending.sid);
      if (s) {
        const lines = text.split('\n').map((l) => l.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
        lines.forEach((l) => s.tasks.push({ id: uid(), text: l, done: false, status: cols(s)[0].id }));
        await this.putDoc(doc);
        return this.send(chat, `✅ ${lines.length > 1 ? 'Додав ' + lines.length + ' задачі' : 'Додав задачу'} у «${esc(s.name)}»`, { inline_keyboard: [[{ text: '📂 Відкрити сферу', callback_data: 's:' + s.id }, { text: '➕ Ще задача', callback_data: 'a:' + s.id }]] });
      }
    }
    const k = { id: uid(), text, at: Date.now() };
    doc.inbox = [...list(doc.inbox), k];
    await this.putDoc(doc);
    return this.send(chat, '📝 Записав. Розберете ввечері.', { inline_keyboard: [[{ text: '➡️ Зробити задачею', callback_data: 'k:' + k.id }, { text: '↩️ Скасувати', callback_data: 'u:' + k.id }]] });
  }

  async onButton(chat, cb) {
    const mid = cb.message.message_id, [cmd, a, b, c] = String(cb.data || '').split(':');
    const doc = await this.doc();
    const s = a ? doc.spheres.find((x) => x.id === a) : null;
    const t = s && b ? s.tasks.find((x) => x.id === b) : null;
    switch (cmd) {
      case 'y': { // галочка в «Сьогодні»
        if (!t) return this.viewToday(chat, mid, doc);
        setStatus(t, stOf(s, t) === 'done' ? cols(s)[0].id : 'done'); await this.putDoc(doc);
        return this.viewToday(chat, mid, doc);
      }
      case 'S': return this.viewSpheres(chat, mid, doc);
      case 's': return s ? this.viewSphere(chat, mid, s) : this.viewSpheres(chat, mid, doc);
      case 'd': return s ? this.viewDone(chat, mid, s) : this.viewSpheres(chat, mid, doc);
      case 't': return t ? this.viewTask(chat, mid, s, t) : s ? this.viewSphere(chat, mid, s) : this.viewSpheres(chat, mid, doc);
      case 'a':
        if (!s) return;
        await this.st.put('pending', { kind: 'task', sid: s.id });
        return this.send(chat, `✏️ Напишіть задачу для «${esc(s.name)}».\nКілька задач: кожну з нового рядка. /cancel щоб скасувати.`);
      case 'm': {
        if (!t) return;
        const col = cols(s)[+c]; if (!col) return;
        setStatus(t, col.id); await this.putDoc(doc); this.toast = '→ ' + col.name;
        return this.viewTask(chat, mid, s, t);
      }
      case 'f': if (!t) return; t.fire = !t.fire; await this.putDoc(doc); this.toast = t.fire ? '🔥 Важливо' : 'Вогник знято'; return this.viewTask(chat, mid, s, t);
      case 'x': if (!t) return; s.tasks = s.tasks.filter((x) => x !== t); await this.putDoc(doc); this.toast = 'Задачу видалено'; return this.viewSphere(chat, mid, s);
      case 'k': { // стікер → задача: вибір сфери
        const k = [...list(doc.inbox), ...doc.stickers].find((x) => x.id === a); if (!k) { this.toast = 'Цього запису вже нема'; return; }
        if (!doc.spheres.length) { this.toast = 'Спершу підключіть Хаб'; return; }
        return this.show(chat, mid, '📌 ' + esc(cut(k.text, 200)) + '\n\nУ яку сферу перенести?', { inline_keyboard: [...doc.spheres.map((x) => [{ text: x.name, callback_data: `ks:${k.id}:${x.id}` }]), [{ text: '⬅️ Лишити на вечір', callback_data: 'n' }]] });
      }
      case 'ks': {
        const k = [...list(doc.inbox), ...doc.stickers].find((x) => x.id === a), sp = doc.spheres.find((x) => x.id === b);
        if (!k || !sp) { this.toast = 'Не знайшов'; return; }
        doc.stickers = doc.stickers.filter((x) => x !== k); doc.inbox = list(doc.inbox).filter((x) => x !== k);
        sp.tasks.push({ id: uid(), text: k.text, done: false, status: cols(sp)[0].id });
        await this.putDoc(doc);
        return this.show(chat, mid, `✅ Тепер це задача у «${esc(sp.name)}»:\n${esc(cut(k.text, 300))}`, { inline_keyboard: [[{ text: '📂 Відкрити сферу', callback_data: 's:' + sp.id }]] });
      }
      case 'u': { // скасувати щойно записане
        const before = list(doc.inbox).length; doc.inbox = list(doc.inbox).filter((x) => x.id !== a);
        if (doc.inbox.length !== before) await this.putDoc(doc);
        return this.show(chat, mid, '↩️ Запис прибрано.', { inline_keyboard: [] });
      }
      case 'r': { // зняти стікер у кошик
        const k = doc.stickers.find((x) => x.id === a);
        if (k) { doc.stickers = doc.stickers.filter((x) => x !== k); (doc.trash = doc.trash || []).unshift({ ...k, deletedAt: Date.now() }); await this.putDoc(doc); this.toast = 'Стікер у кошику'; }
        return this.viewStickers(chat, mid, doc);
      }
      case 'n': return this.show(chat, mid, '📝 Лишив на вечір.', { inline_keyboard: [] });
      case 'K': { await this.st.delete('syncKey'); this.toast = 'Старий код вимкнено'; return this.viewLink(chat, mid); }
    }
  }

  /* ---------- екрани ---------- */
  async viewToday(chat, mid, doc) {
    doc = doc || await this.doc();
    const rows = [], lines = [];
    list(doc.today).forEach((r) => {
      const s = doc.spheres.find((x) => x.id === r.sid), t = s && s.tasks.find((x) => x.id === r.tid); if (!t) return;
      const done = stOf(s, t) === 'done', plan = [r.when, r.where].filter(Boolean).join(' · ');
      lines.push(`${done ? '✅' : '⬜️'} <b>${esc(cut(t.text, 200))}</b>${plan ? '\n     ' + esc(plan) : ''}`);
      rows.push([{ text: (done ? '✅ ' : '⬜️ ') + cut(t.text, 48), callback_data: `y:${s.id}:${t.id}` }]);
    });
    const n = list(doc.inbox).length;
    const text = '☀️ <b>Сьогодні</b>\n\n' + (lines.join('\n') || 'Поки порожньо. Оберіть справи в Хабі на ПК.') + (n ? `\n\nЗаписів на вечір: ${n}` : '');
    return this.show(chat, mid, text.slice(0, 4000), { inline_keyboard: rows.slice(0, 30) });
  }

  async viewSpheres(chat, mid, doc) {
    doc = doc || await this.doc();
    if (!doc.spheres.length) return this.show(chat, mid, 'Тут поки немає сфер. Натисніть «🔗 Підключити Хаб», щоб підтягнути їх з програми на ПК.', mid ? { inline_keyboard: [] } : KEYBOARD);
    const rows = doc.spheres.map((s) => [{ text: `${s.name}  ·  ${s.tasks.filter((t) => stOf(s, t) !== 'done').length}${s.tasks.some((t) => t.fire && stOf(s, t) !== 'done') ? ' 🔥' : ''}`, callback_data: 's:' + s.id }]);
    return this.show(chat, mid, '🗂 <b>Сфери</b>\nЧисло біля сфери: скільки відкритих задач.', { inline_keyboard: rows });
  }

  viewSphere(chat, mid, s) {
    const C = cols(s), open = C.filter((c) => c.id !== 'done');
    let text = `📂 <b>${esc(s.name)}</b>${s.sub ? '\n<i>' + esc(s.sub) + '</i>' : ''}\n`;
    const rows = [];
    open.forEach((c) => {
      const list = s.tasks.filter((t) => stOf(s, t) === c.id); if (!list.length) return;
      text += `\n<b>${esc(c.name)}</b> (${list.length})`;
      list.forEach((t) => rows.push([{ text: (t.fire ? '🔥 ' : '') + cut(t.text, 48), callback_data: `t:${s.id}:${t.id}` }]));
      text += '\n' + list.map((t) => '• ' + (t.fire ? '🔥 ' : '') + esc(cut(t.text, 120))).join('\n') + '\n';
    });
    if (!rows.length) text += '\nВідкритих задач немає 🎉';
    const done = s.tasks.filter((t) => stOf(s, t) === 'done').length;
    rows.push([{ text: '➕ Задача', callback_data: 'a:' + s.id }, ...(done ? [{ text: `✅ Виконані (${done})`, callback_data: 'd:' + s.id }] : [])]);
    rows.push([{ text: '⬅️ Сфери', callback_data: 'S' }]);
    return this.show(chat, mid, text.slice(0, 4000), { inline_keyboard: rows.slice(-90) });
  }

  viewDone(chat, mid, s) {
    const list = s.tasks.filter((t) => stOf(s, t) === 'done');
    const rows = list.slice(-40).map((t) => [{ text: '✅ ' + cut(t.text, 48), callback_data: `t:${s.id}:${t.id}` }]);
    rows.push([{ text: '⬅️ ' + cut(s.name, 30), callback_data: 's:' + s.id }]);
    return this.show(chat, mid, `✅ <b>Виконані</b> у «${esc(s.name)}»: ${list.length}\nНатисніть задачу, щоб повернути її в роботу.`, { inline_keyboard: rows });
  }

  viewTask(chat, mid, s, t) {
    const C = cols(s), cur = stOf(s, t), ci = C.findIndex((c) => c.id === cur);
    const text = `${t.fire ? '🔥 ' : ''}<b>${esc(cut(t.text, 1500))}</b>\n\nСфера: ${esc(s.name)}\nЕтап: <b>${esc(C[ci].name)}</b>\n\nКуди перенести?`;
    const moves = C.map((c, i) => ({ c, i })).filter(({ i }) => i !== ci).map(({ c, i }) => ({ text: (c.id === 'done' ? '✅ ' : '→ ') + cut(c.name, 22), callback_data: `m:${s.id}:${t.id}:${i}` }));
    const rows = []; for (let i = 0; i < moves.length; i += 2) rows.push(moves.slice(i, i + 2));
    rows.push([{ text: t.fire ? '🔥 Зняти вогник' : '🔥 Вогник', callback_data: `f:${s.id}:${t.id}` }, { text: '🗑 Видалити', callback_data: `x:${s.id}:${t.id}` }]);
    rows.push([{ text: '⬅️ ' + cut(s.name, 30), callback_data: 's:' + s.id }]);
    return this.show(chat, mid, text, { inline_keyboard: rows });
  }

  async viewStickers(chat, mid, doc) {
    doc = doc || await this.doc();
    const list = doc.stickers.slice(0, 15);
    if (!list.length) return this.show(chat, mid, '🗒 Стікерів немає. Напишіть мені будь-яку думку, і вона стане стікером.', mid ? { inline_keyboard: [] } : KEYBOARD);
    const text = '🗒 <b>Стікери</b>' + (doc.stickers.length > 15 ? ` (останні 15 з ${doc.stickers.length})` : '') + '\n\n' + list.map((k, i) => `<b>${i + 1}.</b> ${esc(cut(k.text, 300))}`).join('\n\n');
    const btns = list.map((k, i) => ({ text: '✕ ' + (i + 1), callback_data: 'r:' + k.id }));
    const rows = []; for (let i = 0; i < btns.length; i += 5) rows.push(btns.slice(i, i + 5));
    return this.show(chat, mid, text.slice(0, 4000) + '\n\n<i>✕ знімає стікер у кошик.</i>', { inline_keyboard: rows });
  }

  async viewWeather(chat) {
    const doc = await this.doc(), wx = doc.wx || {};
    let p = wx.place && wx.place.lat != null ? { name: wx.place.name, lat: wx.place.lat, lon: wx.place.lon } : null;
    if (!p && wx.city) {
      const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=uk&name=' + encodeURIComponent(wx.city))).json();
      const r = g.results && g.results[0]; if (r) p = { name: r.name, lat: r.latitude, lon: r.longitude };
    }
    if (!p) return this.send(chat, 'Місто для погоди ще не відоме. Вкажіть його в Хабі (Налаштування) і підключіть Хаб до бота.');
    const f = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&wind_speed_unit=ms&timezone=auto&forecast_days=4`)).json();
    if (!f.current) return this.send(chat, 'Сервіс погоди зараз не відповідає, спробуйте пізніше.');
    const W = (c) => wxName(c);
    const days = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    let text = `🌤 <b>${esc(p.name)}</b>\n\nЗараз ${W(f.current.weather_code)}, <b>${Math.round(f.current.temperature_2m)}°</b> (відчувається ${Math.round(f.current.apparent_temperature)}°), вітер ${Math.round(f.current.wind_speed_10m)} м/с\n`;
    f.daily.time.forEach((d, i) => {
      const label = i === 0 ? 'Сьогодні' : i === 1 ? 'Завтра' : days[new Date(d + 'T12:00').getDay()] + ' ' + d.slice(8) + '.' + d.slice(5, 7);
      text += `\n<b>${label}</b>: ${W(f.daily.weather_code[i])}, ${Math.round(f.daily.temperature_2m_min[i])}…${Math.round(f.daily.temperature_2m_max[i])}°` + (f.daily.precipitation_probability_max[i] ? `, опади ${f.daily.precipitation_probability_max[i]}%` : '');
    });
    return this.send(chat, text);
  }

  async viewLink(chat, mid) {
    let key = await this.st.get('syncKey');
    if (!key) { key = [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join(''); await this.st.put('syncKey', key); }
    const code = (await this.st.get('origin')) + '#' + key;
    const text = '🔗 <b>Підключення програми Hub</b>\n\n1. Скопіюйте код нижче (натисніть на нього).\n2. У Хабі на ПК: ⚙️ Налаштування → «Telegram-бот» → вставте код → Зберегти.\n\n<code>' + esc(code) + '</code>\n\nНікому не показуйте цей код. Якщо він потрапив до когось, натисніть «Новий код», і старий перестане працювати.';
    return this.show(chat, mid, text, { inline_keyboard: [[{ text: '🔄 Новий код', callback_data: 'K' }]] });
  }
}

export function wxName(c) {
  if (c === 0) return '☀️ ясно';
  if (c <= 2) return '🌤 мінлива хмарність';
  if (c === 3) return '☁️ хмарно';
  if (c <= 48) return '🌫 туман';
  if (c <= 57) return '🌦 мряка';
  if (c <= 67) return '🌧 дощ';
  if (c <= 77) return '❄️ сніг';
  if (c <= 82) return '🌧 злива';
  if (c <= 86) return '🌨 снігопад';
  return '⛈ гроза';
}
