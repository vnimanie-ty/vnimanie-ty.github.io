/* «Внимание: ты» — демо-приложение. Все данные хранятся в localStorage этого устройства. */

const DB_KEY = 'vt_db_v1';
const SESSION_KEY = 'vt_session';
const ADMIN_KEY = 'vt_admin';
const ADMIN_PASSWORD = 'admin2026';

const view = document.getElementById('view');
const tabbar = document.getElementById('tabbar');

/* ---------- хранилище ---------- */
function seedDB() {
  return {
    users: {},
    events: SEED_EVENTS.map(e => ({ ...e })),
    articles: SEED_ARTICLES.map(a => ({ ...a })),
    questions: [],
  };
}
function loadDB() {
  try { const d = JSON.parse(localStorage.getItem(DB_KEY)); if (d && d.users) return d; } catch (e) {}
  return seedDB();
}
let db = loadDB();
SEED_EVENTS.forEach(se => { const e = db.events.find(x => x.id === se.id); if (e && e.title !== se.title && /[„“]|Как отказывать/.test(e.title)) e.title = se.title; if (e && /Профорганизац/.test(e.desc || '')) e.desc = se.desc; });
const save = () => localStorage.setItem(DB_KEY, JSON.stringify(db));
const me = () => { const e = localStorage.getItem(SESSION_KEY); return e ? db.users[e] || null : null; };

/* ---------- утилиты ---------- */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DOW = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const DOW_LONG = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const fmtDate = s => { const d = parseYmd(s); return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`; };
const uid = () => Math.random().toString(36).slice(2, 10);
const hashPass = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'h' + (h >>> 0).toString(36); };
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const scaleById = id => SCALES.find(s => s.id === id);
const emoById = id => EMOTIONS.find(e => e.id === id);
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c; };

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  t.style.animation = 'none'; t.offsetHeight; t.style.animation = '';
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2400);
}
const scaleTag = s => `<span class="tag" style="--c:${s.color};--soft:${s.soft}">${s.emoji} ${s.name}</span>`;

/* ---------- тест: подсчёт ---------- */
function scoreTest(answers) {
  const sums = {}; const counts = {}; const risk = new Set(); const flags = new Set();
  QUESTIONS.forEach((q, i) => {
    const v = answers[i];
    sums[q.scale] = (sums[q.scale] || 0) + (q.reverse ? 4 - v : v);
    counts[q.scale] = (counts[q.scale] || 0) + 1;
    if (q.risk && v >= 3) risk.add(q.scale);
    if (q.flag && v >= q.flagFrom) flags.add(q.flag);
  });
  if (flags.has('selfharm')) risk.add('emotions');
  const scores = {};
  SCALES.forEach(s => {
    scores[s.id] = Math.round((sums[s.id] / (counts[s.id] * 4)) * 100) / 10; // всегда 0–10, сколько бы ни было вопросов
    if (scores[s.id] < 2.5) risk.add(s.id);
  });
  const overall = Math.round((SCALES.reduce((a, s) => a + scores[s.id], 0) / SCALES.length) * 10) / 10;
  return { scores, overall, risk: [...risk], flags: [...flags] };
}
const level = v => (v < 4 ? 'low' : v <= 7 ? 'mid' : 'high');
const LEVEL_LABEL = { low: 'Стоит обратить внимание', mid: 'В норме', high: 'Сильная сторона' };
const lastTest = u => u.tests[u.tests.length - 1];
const weakest = (u, n = 2) => { const t = lastTest(u); return [...SCALES].sort((a, b) => t.scores[a.id] - t.scores[b.id]).slice(0, n); };

/* ---------- состояние экранов (в памяти) ---------- */
let testState = null;           // { i, answers }
let diaryDraft = { emotion: null, intensity: 3 };
let authError = '';
let adminError = '';

/* ---------- роутер ---------- */
function parseRoute() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/');
  return { name: parts[0] || 'home', arg: parts[1], q: new URLSearchParams(qs || '') };
}
const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };

const TAB_OF = { home: 'home', results: 'home', diary: 'diary', practice: 'practice', events: 'events',
  more: 'more', library: 'more', article: 'more', support: 'more', wins: 'more', about: 'more' };

function render(keepScroll) {
  const r = parseRoute();
  const u = me();
  const y = window.scrollY;

  if (r.name === 'admin') {
    view.innerHTML = screenAdmin(r);
    tabbar.hidden = true;
    view.className = 'view view--plain';
  } else if (!u) {
    if (r.name !== 'auth' && r.name !== 'about') return location.replace('#/auth');
    view.innerHTML = r.name === 'about' ? SCREENS.about(r, null) : screenAuth(r);
    tabbar.hidden = true;
    view.className = 'view view--plain';
  } else if (!u.tests.length && r.name !== 'test') {
    return location.replace('#/test');
  } else {
    const fn = SCREENS[r.name] || SCREENS.home;
    if (r.name === 'auth') return location.replace('#/home');
    view.innerHTML = fn(r, u);
    const tab = TAB_OF[r.name];
    tabbar.hidden = !tab;
    if (tab) tabbar.innerHTML = renderTabbar(tab);
    view.className = 'view' + (tab ? '' : ' view--plain');
  }
  if (window.typograph) { typograph(view); typograph(tabbar); }
  if (!keepScroll) { view.classList.add('fade'); window.scrollTo(0, 0); } else window.scrollTo(0, y);
}
const rerender = () => render(true);
window.addEventListener('hashchange', () => render());

/* ---------- таббар ---------- */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  diary: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8h6"/>',
  practice: '<path d="M12 21V11"/><path d="M12 11c0-4 3-7 8-7 0 5-3 7-8 7z"/><path d="M12 14c0-3-2.5-5.5-7-5.5 0 4 2.5 5.5 7 5.5z"/>',
  events: '<rect x="3.5" y="5" width="17" height="16" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  more: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
};
const TABS = [['home', 'Главная'], ['diary', 'Дневник'], ['practice', 'Практика'], ['events', 'События'], ['more', 'Профиль']];
const renderTabbar = active => TABS.map(([id, label]) =>
  `<a href="#/${id}" class="${id === active ? 'on' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg>${label}</a>`).join('');

const partnersStrip = () => `
  <div class="partners-strip">
    <p>Проект Московского Политеха<br>при поддержке Профкома Политеха</p>
    <div class="partners-strip__logos">
      <img src="img/partners/mospolytech.svg" alt="Московский Политех" class="ps-poly">
      <img src="img/partners/profkom.svg" alt="Профком Политеха" class="ps-prof">
    </div>
  </div>`;

const topBar = (title, backHash) => `<div class="top">${backHash ? `<a class="back" href="${backHash}" aria-label="Назад">‹</a>` : ''}<h1>${title}</h1></div>`;

/* =========================================================
   ЭКРАНЫ
   ========================================================= */
const SCREENS = {};

/* ---------- регистрация / вход ---------- */
function screenAuth(r) {
  const m = r.q.get('m') === 'login' ? 'login' : 'reg';
  const err = authError ? `<p class="error">${esc(authError)}</p>` : '';
  return `
  <div class="auth-hero">
    <div class="brand auth-brand"><b>внимание:</b><i>ты</i></div>
    <p class="muted mt">Платформа заботы о себе<br>для студентов Московского Политеха</p>
  </div>
  <div class="seg">
    <button data-act="nav" data-to="#/auth" class="${m === 'reg' ? 'on' : ''}">Регистрация</button>
    <button data-act="nav" data-to="#/auth?m=login" class="${m === 'login' ? 'on' : ''}">Вход</button>
  </div>
  ${m === 'reg' ? `
  <form data-form="register" novalidate>
    <label class="field"><span>Имя</span><input class="input" name="name" autocomplete="given-name" placeholder="Как к тебе обращаться?" required></label>
    <label class="field"><span>Почта</span><input class="input" name="email" type="email" autocomplete="email" placeholder="name@example.ru" required></label>
    <label class="field"><span>Пароль</span><input class="input" name="pass" type="password" autocomplete="new-password" placeholder="Не меньше 6 символов" required></label>
    <label class="field"><span>Курс</span>
      <select class="input" name="course">
        <option>1 курс</option><option>2 курс</option><option>3 курс</option><option>4 курс</option><option>5 курс</option>
        <option>Магистратура</option><option>Аспирантура</option>
      </select></label>
    <label class="check"><input type="checkbox" name="consent"> <span>Я согласен(на) на обработку персональных данных и принимаю условия использования платформы</span></label>
    ${err}
    <button class="btn">Создать аккаунт</button>
  </form>` : `
  <form data-form="login" novalidate>
    <label class="field"><span>Почта</span><input class="input" name="email" type="email" autocomplete="email" required></label>
    <label class="field"><span>Пароль</span><input class="input" name="pass" type="password" autocomplete="current-password" required></label>
    ${err}
    <button class="btn">Войти</button>
  </form>`}
  <p class="center mt2"><a href="#/admin" class="small">Вход для организаторов</a> · <a href="#/about" class="small">О проекте</a></p>
  ${partnersStrip()}
  <p class="demo-note">Демо-версия: данные хранятся только на этом устройстве${isStandalone() ? '' : '. Хочешь пользоваться с экрана «Домой»? Сначала установи приложение, потом регистрируйся в нём'}.</p>`;
}

/* ---------- тест ---------- */
SCREENS.test = (r, u) => {
  if (!testState) {
    const first = !u.tests.length;
    return `
    ${first ? '' : topBar('', '#/more')}
    <div class="center" style="padding-top:${first ? 30 : 0}px">
      <div style="font-size:64px">🧭</div>
      <h1 class="mt">${first ? `<span class="serif">${esc(u.name)}</span>, давай познакомимся` : 'Пройти тест заново'}</h1>
      <p class="muted mt">${QUESTIONS.length} коротких ${plural(QUESTIONS.length, 'вопрос', 'вопроса', 'вопросов')} о том, как ты обычно себя чувствуешь и ведёшь. Это займёт около 5 минут.</p>
    </div>
    <div class="card mt2 scale-legend">
      ${SCALES.map(s => `${scaleTag(s)}<span class="small muted">${s.desc}</span>`).join('')}
    </div>
    <div class="card card--tint mt small">
      Здесь нет правильных и неправильных ответов. Отвечай честно — результаты видишь только ты. Тест не является диагнозом.
    </div>
    <button class="btn mt2" data-act="test-start">Начать тест</button>`;
  }
  const i = testState.i; const q = QUESTIONS[i]; const s = scaleById(q.scale); const sel = testState.answers[i];
  return `
  <div class="row row--between">
    <button class="back" data-act="test-back" aria-label="Назад">‹</button>
    <span class="small muted">${i + 1} из ${QUESTIONS.length}</span>
    ${u.tests.length ? `<button class="back" data-act="test-cancel" aria-label="Закрыть">×</button>` : '<span style="width:40px"></span>'}
  </div>
  <div class="progress"><i style="width:${(i / QUESTIONS.length) * 100}%"></i></div>
  <div class="q-scale">${scaleTag(s)}</div>
  <div class="q-text">${esc(q.text)}</div>
  <div class="answers">
    ${ANSWERS.map((a, v) => `<button class="answer ${sel === v ? 'on' : ''}" data-act="answer" data-v="${v}"><i></i>${a}</button>`).join('')}
  </div>`;
};

/* ---------- результаты ---------- */
function riskBlock(riskScales, flags = []) {
  if (flags.includes('selfharm')) {
    return `
  <div class="risk">
    <h3>💜 Тебе может быть важно поговорить с кем-то</h3>
    <p class="small muted">Когда очень тяжело, хочется хоть как-то это остановить — это понятно. Ты не один(одна), и с этим можно справиться вместе со специалистом. Позвонить можно прямо сейчас — бесплатно и анонимно.</p>
    ${contactsList([HELP_CONTACTS[1], HELP_CONTACTS[2], HELP_CONTACTS[5], HELP_CONTACTS[0]])}
    <a href="#/support" class="btn btn--soft btn--sm mt">Все контакты помощи</a>
  </div>`;
  }
  if (!riskScales.length) return '';
  return `
  <div class="risk">
    <h3>💜 Тебе может быть важно поговорить с кем-то</h3>
    <p class="small muted">Некоторые ответы говорят о том, что сейчас может быть непросто (${riskScales.map(id => scaleById(id).name.toLowerCase()).join(', ')}). Это нормально — просить о помощи. Специалисты помогут бесплатно и конфиденциально.</p>
    ${contactsList(HELP_CONTACTS.slice(0, 3))}
    <a href="#/support" class="btn btn--soft btn--sm mt">Все контакты помощи</a>
  </div>`;
}
function bullyBlock(flags = []) {
  if (!flags.includes('bully')) return '';
  const art = db.articles.find(a => a.id === 'a2') || db.articles.find(a => a.scales.includes('relations'));
  return `
  <div class="card card--tint">
    <h3>🤝 Иногда мы задеваем других, не замечая этого</h3>
    <p class="small muted mt">Шутка, которая смешна всем, кроме одного человека, или реакция под чужим сообщением в чате — для него это может быть очень больно. Это не делает тебя плохим человеком, но об этом стоит подумать.</p>
    <div class="row mt" style="gap:8px;flex-wrap:wrap">
      ${art ? `<a href="#/article/${art.id}" class="btn btn--soft btn--sm">Почитать про травлю</a>` : ''}
      <a href="#/practice" class="btn btn--ghost btn--sm">Задание «Глазами другого»</a>
    </div>
  </div>`;
}
function contactsList(list) {
  return list.map(c => `
    <div class="contact">
      <b>${esc(c.title)}</b><span class="small muted">${esc(c.note)}</span>
      <div class="links">${c.items.map(it => `<a href="${it.href}" ${it.href.startsWith('http') ? 'target="_blank" rel="noopener"' : ''}>${esc(it.label)}</a>`).join('')}</div>
    </div>`).join('');
}
function scaleBars(t, withNotes) {
  return SCALES.map(s => {
    const v = t.scores[s.id]; const lv = level(v);
    return `
    <div class="sbar">
      <div class="sbar__head"><span>${s.emoji} ${s.name}</span><span><span class="level level--${lv}">${LEVEL_LABEL[lv]}</span> <b>${v.toFixed(1)}</b></span></div>
      <div class="sbar__track"><div class="sbar__fill" style="width:${v * 10}%;--c:${s.color}"></div></div>
      ${withNotes ? `<div class="sbar__note">${LEVEL_TEXT[s.id][lv]}</div>` : ''}
    </div>`;
  }).join('');
}
SCREENS.results = (r, u) => {
  const t = lastTest(u);
  const fresh = r.q.get('new') === '1';
  return `
  ${topBar('Твои результаты', fresh ? '' : '#/home')}
  <div class="card card--accent">
    <span class="muted small">Общий индекс · ${fmtDate(t.date)}</span>
    <div class="index-big mt">${t.overall.toFixed(1)}<small> / 10</small></div>
    <p class="small muted mt">Индекс — среднее по пяти шкалам. Чем выше балл, тем увереннее ты чувствуешь себя в этой сфере.</p>
  </div>
  <div class="mt">${riskBlock(t.risk, t.flags)}${bullyBlock(t.flags)}</div>
  <div class="card">${scaleBars(t, true)}</div>
  <p class="small muted mt center">Тест не является психологическим диагнозом и не заменяет консультацию специалиста.</p>
  ${u.tests.length > 1 ? `
    <div class="section-title"><h2>История</h2></div>
    <div class="card">${u.tests.slice().reverse().map(x => `<div class="row row--between" style="padding:6px 0"><span>${fmtDate(x.date)}</span><b>${x.overall.toFixed(1)}</b></div>`).join('')}</div>` : ''}
  <a href="#/home" class="btn mt2">${fresh ? 'Перейти на главную' : 'На главную'}</a>
  <button class="btn btn--ghost mt" data-act="nav" data-to="#/test">Пройти тест заново</button>`;
};

/* ---------- главная ---------- */
function upcomingMine(u, days) {
  const t = today(); const lim = addDays(t, days);
  return db.events.filter(e => u.events.includes(e.id) && e.date >= t && e.date <= lim).sort((a, b) => a.date.localeCompare(b.date));
}
function whenLabel(e) {
  const t = today();
  if (e.date === t) return `Сегодня в ${e.time}`;
  if (e.date === addDays(t, 1)) return `Завтра в ${e.time}`;
  return `${fmtDate(e.date)} в ${e.time}`;
}
SCREENS.home = (r, u) => {
  const t = lastTest(u); const now = new Date();
  const todayEntry = u.diary.filter(d => d.date === today()).slice(-1)[0];
  const reminders = upcomingMine(u, 3);
  const weak = weakest(u, 2);
  const recTasks = weak.map(s => TASKS.find(x => x.scale === s.id && !u.tasks[x.id]) || TASKS.find(x => x.scale === s.id));
  const recArticles = weak.map(s => db.articles.find(a => a.scales.includes(s.id))).filter(Boolean);
  const next = db.events.filter(e => e.date >= today() && !u.events.includes(e.id)).sort((a, b) => a.date.localeCompare(b.date))[0];
  const hour = now.getHours();
  const greet = hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер';
  return `
  <div class="hello">
    <div><p>${DOW_LONG[now.getDay()]}, ${now.getDate()} ${MONTHS_GEN[now.getMonth()]}</p><h1>${greet}, <span class="serif">${esc(u.name)}</span></h1></div>
    <a class="avatar" href="#/more">${esc(u.name[0].toUpperCase())}</a>
  </div>

  ${reminders.map(e => `
    <a class="reminder" href="#/events?my=1" style="color:inherit"><span style="font-size:26px">🔔</span><div><b>${whenLabel(e)}</b><span class="small">${esc(e.title)}</span></div></a>`).join('')}

  <a class="card card--accent" href="#/results" style="display:block;color:#fff">
    <div class="row row--between"><span class="muted small">Твой индекс</span><span class="small muted">Подробнее ›</span></div>
    <div class="index-big mt">${t.overall.toFixed(1)}<small> / 10</small></div>
    <div class="minibars">${SCALES.map(s => `<div title="${s.name}: ${t.scores[s.id].toFixed(1)}"><b>${t.scores[s.id].toFixed(1)}</b><span class="mb-track"><i style="height:${Math.max(t.scores[s.id] * 10, 6)}%"></i></span><span class="mb-emo">${s.emoji}</span></div>`).join('')}</div>
  </a>

  <div class="card mt">
    ${todayEntry ? `
      <div class="row row--between"><div><span class="small muted">Сегодня в дневнике</span><h3>${emoById(todayEntry.emotion).emoji} ${emoById(todayEntry.emotion).name}</h3></div>
      <a href="#/diary" class="btn btn--soft btn--sm">Ещё запись</a></div>` : `
      <h3>Как ты сегодня?</h3>
      <div class="emo-quick">${['joy', 'calm', 'tired', 'anxiety', 'anger'].map(id => `<button data-act="nav" data-to="#/diary?e=${id}" title="${emoById(id).name}">${emoById(id).emoji}</button>`).join('')}</div>`}
  </div>

  <div class="section-title"><h2>Для тебя</h2><a href="#/practice">Все практики</a></div>
  ${recTasks.map(x => { const s = scaleById(x.scale); const done = !!u.tasks[x.id]; return `
    <div class="card task">
      <button class="task__done ${done ? 'on' : ''}" data-act="task" data-id="${x.id}" aria-label="Отметить">✓</button>
      <div>${scaleTag(s)}<h3 class="mt" style="margin-top:8px">${esc(x.title)}</h3><p>${esc(x.text)}</p></div>
    </div>`; }).join('')}
  ${recArticles.map(a => articleCard(a)).join('')}

  ${next ? `
  <div class="section-title"><h2>Ближайшее событие</h2><a href="#/events">Все</a></div>
  ${eventCard(next, u)}` : ''}

  <div class="section-title"><h2>Разделы</h2></div>
  <div class="tiles">
    <a class="tile" href="#/library" style="color:inherit"><span class="ico">📚</span><b>Материалы</b><span class="muted">Статьи психологов</span></a>
    <a class="tile" href="#/support" style="color:inherit"><span class="ico">💬</span><b>Поддержка</b><span class="muted">Вопрос психологу</span></a>
    <a class="tile" href="#/wins" style="color:inherit"><span class="ico">🏆</span><b>Мои победы</b><span class="muted">Личные достижения</span></a>
    <a class="tile" href="#/practice?t=habits" style="color:inherit"><span class="ico">🔁</span><b>Привычки</b><span class="muted">Трекер на неделю</span></a>
  </div>`;
};

/* ---------- дневник эмоций ---------- */
SCREENS.diary = (r, u) => {
  if (r.q.get('e') && diaryDraft._q !== location.hash) { diaryDraft = { emotion: r.q.get('e'), intensity: 3, _q: location.hash }; }
  const d = diaryDraft;
  const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
  const first = new Date(y, m, 1); const offset = (first.getDay() + 6) % 7; const days = new Date(y, m + 1, 0).getDate();
  const byDay = {}; u.diary.forEach(e => { byDay[e.date] = e; });
  let cells = DOW.map(x => `<div class="dow">${x}</div>`).join('');
  for (let i = 0; i < offset; i++) cells += '<div class="d empty"></div>';
  for (let day = 1; day <= days; day++) {
    const key = `${y}-${pad(m + 1)}-${pad(day)}`; const e = byDay[key];
    cells += `<div class="d ${e ? 'has' : ''} ${key === today() ? 'today' : ''}" ${e ? `style="--c:${emoById(e.emotion).color}" title="${emoById(e.emotion).name}"` : ''}>${day}</div>`;
  }
  const entries = u.diary.slice().reverse().slice(0, 15);
  return `
  ${topBar('Дневник эмоций')}
  <form class="card" data-form="diary">
    <h3>Что ты сейчас чувствуешь?</h3>
    <div class="emo-grid mt">
      ${EMOTIONS.map(e => `<button type="button" class="emo ${d.emotion === e.id ? 'on' : ''}" style="--c:${e.color}" data-act="emo" data-id="${e.id}"><span>${e.emoji}</span>${e.name}</button>`).join('')}
    </div>
    <h3 class="mt2">Насколько сильно?</h3>
    <div class="intensity mt">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${d.intensity === n ? 'on' : ''}" data-act="intensity" data-v="${n}">${n}</button>`).join('')}</div>
    <div class="row row--between small muted" style="margin-top:6px"><span>слабо</span><span>очень сильно</span></div>
    <label class="field mt2"><span>Заметка (необязательно)</span><textarea class="input" name="note" placeholder="Что произошло? Что помогло бы сейчас?"></textarea></label>
    <button class="btn" ${d.emotion ? '' : 'disabled'}>Сохранить запись</button>
  </form>

  <div class="section-title"><h2>${MONTHS[m]}</h2><span class="small muted">${u.diary.length} ${plural(u.diary.length, 'запись', 'записи', 'записей')}</span></div>
  <div class="card">
    <div class="cal">${cells}</div>
    <div class="legend">${EMOTIONS.map(e => `<span><i style="--c:${e.color}"></i>${e.name}</span>`).join('')}</div>
  </div>

  ${entries.length ? `
  <div class="section-title"><h2>Последние записи</h2></div>
  <div class="card">
    ${entries.map(e => { const em = emoById(e.emotion); return `
      <div class="entry">
        <div class="entry__emo" style="--c:${em.color}">${em.emoji}</div>
        <div style="flex:1"><div class="row row--between"><b>${em.name} · ${e.intensity}/5</b><span class="small muted">${fmtDate(e.date)}, ${e.time}</span></div>
        ${e.note ? `<p>${esc(e.note)}</p>` : ''}</div>
      </div>`; }).join('')}
  </div>` : `<div class="empty-state"><span class="big">📔</span>Здесь появятся твои записи. Отмечай состояние каждый день — так легче замечать, что на него влияет.</div>`}`;
};

/* ---------- практика: задания + привычки ---------- */
function weekDays() {
  const now = new Date(); const shift = (now.getDay() + 6) % 7;
  const mon = new Date(now); mon.setDate(now.getDate() - shift);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return d; });
}
function streak(h) {
  let s = 0; let d = today();
  if (!h.days[d]) d = addDays(d, -1);
  while (h.days[d]) { s++; d = addDays(d, -1); }
  return s;
}
SCREENS.practice = (r, u) => {
  const tab = r.q.get('t') === 'habits' ? 'habits' : 'tasks';
  const seg = `<div class="seg">
    <button data-act="nav" data-to="#/practice" class="${tab === 'tasks' ? 'on' : ''}">Задания</button>
    <button data-act="nav" data-to="#/practice?t=habits" class="${tab === 'habits' ? 'on' : ''}">Привычки</button></div>`;

  if (tab === 'tasks') {
    const weakIds = weakest(u, 2).map(s => s.id);
    const order = [...SCALES].sort((a, b) => lastTest(u).scores[a.id] - lastTest(u).scores[b.id]);
    const done = TASKS.filter(x => u.tasks[x.id]).length;
    return `${topBar('Практика')}${seg}
    <div class="card card--tint row row--between"><span>Выполнено заданий</span><b style="font-size:20px">${done} из ${TASKS.length}</b></div>
    ${order.map(s => `
      <div class="section-title"><h2>${s.emoji} ${s.name}</h2>${weakIds.includes(s.id) ? '<span class="tag">Рекомендуем</span>' : ''}</div>
      ${TASKS.filter(x => x.scale === s.id).map(x => `
        <div class="card task">
          <button class="task__done ${u.tasks[x.id] ? 'on' : ''}" data-act="task" data-id="${x.id}" aria-label="Отметить">✓</button>
          <div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${u.tasks[x.id] ? `<p class="small" style="color:var(--ok)">Выполнено ${fmtDate(u.tasks[x.id])}</p>` : ''}</div>
        </div>`).join('')}`).join('')}`;
  }

  const week = weekDays(); const sugg = HABIT_SUGGESTIONS.filter(s => !u.habits.some(h => h.name === s));
  return `${topBar('Практика')}${seg}
  <form class="card" data-form="habit">
    <h3>Новая привычка</h3>
    <div class="row mt"><input class="input" name="name" placeholder="Например: прогулка 20 минут" maxlength="60"><button class="btn btn--sm" style="padding:14px 16px">Добавить</button></div>
    ${sugg.length ? `<div class="chips mt">${sugg.map(s => `<button type="button" class="chip" data-act="habit-sugg" data-name="${esc(s)}">+ ${esc(s)}</button>`).join('')}</div>` : ''}
  </form>
  ${u.habits.length ? u.habits.map(h => { const st = streak(h); return `
    <div class="card">
      <div class="row row--between"><h3>${esc(h.name)}</h3>
        <div class="row" style="gap:6px">${st ? `<span class="streak">🔥 ${st} ${plural(st, 'день', 'дня', 'дней')}</span>` : ''}<button class="icon-btn" data-act="habit-del" data-id="${h.id}" aria-label="Удалить">✕</button></div></div>
      <div class="habit-week">${week.map((d, i) => { const k = ymd(d); const future = k > today(); return `
        <button class="habit-day ${h.days[k] ? 'on' : ''} ${k === today() ? 'today' : ''}" data-act="habit-toggle" data-id="${h.id}" data-d="${k}" ${future ? 'disabled style="opacity:.4"' : ''}>${DOW[i]}<b>${d.getDate()}</b></button>`; }).join('')}</div>
    </div>`; }).join('') : `<div class="empty-state"><span class="big">🔁</span>Добавь первую привычку — и отмечай дни, когда получилось.</div>`}`;
};

/* ---------- мероприятия ---------- */
const regCount = id => Object.values(db.users).filter(x => x.events.includes(id)).length;
function eventCard(e, u) {
  const d = parseYmd(e.date); const mine = u.events.includes(e.id); const s = scaleById(e.scale);
  const left = e.capacity - regCount(e.id);
  return `
  <div class="card event">
    <div class="event__date"><b>${d.getDate()}</b><span>${MONTHS_SHORT[d.getMonth()]}</span></div>
    <div class="event__body">
      ${mine ? '<span class="badge-ok">✓ Ты записан(а)</span>' : ''}
      <h3>${esc(e.title)}</h3>
      <div class="event__meta">${DOW_LONG[d.getDay()]}, ${e.time} · ${esc(e.format)}<br>${esc(e.place)}</div>
      <p class="event__desc">${esc(e.desc)}</p>
      <div class="row row--between mb">${s ? scaleTag(s) : '<span></span>'}<span class="small muted">${left > 0 ? `Осталось мест: ${left}` : 'Мест нет'}</span></div>
      <div class="event__actions">
        ${mine
          ? `<button class="btn btn--soft btn--sm" data-act="ics" data-id="${e.id}">📅 В календарь</button><button class="btn btn--ghost btn--sm" data-act="unreg" data-id="${e.id}">Отменить запись</button>`
          : `<button class="btn btn--sm" data-act="reg" data-id="${e.id}" ${left > 0 ? '' : 'disabled'}>Записаться</button>`}
      </div>
    </div>
  </div>`;
}
SCREENS.events = (r, u) => {
  const my = r.q.get('my') === '1';
  let list = db.events.filter(e => e.date >= today()).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  if (my) list = list.filter(e => u.events.includes(e.id));
  return `${topBar('Мероприятия')}
  <div class="seg">
    <button data-act="nav" data-to="#/events" class="${!my ? 'on' : ''}">Все</button>
    <button data-act="nav" data-to="#/events?my=1" class="${my ? 'on' : ''}">Мои записи (${u.events.filter(id => db.events.some(e => e.id === id && e.date >= today())).length})</button>
  </div>
  ${list.length ? list.map(e => eventCard(e, u)).join('') : `<div class="empty-state"><span class="big">📅</span>${my ? 'Ты пока никуда не записан(а). Загляни во вкладку «Все».' : 'Скоро здесь появятся новые мероприятия.'}</div>`}
  <p class="small muted center mt2">Мероприятия проекта «Внимание: ты» и Профкома Политеха. В демо-версии события приведены для примера.</p>`;
};
function downloadIcs(e) {
  const dt = e.date.replace(/-/g, '') + 'T' + e.time.replace(':', '') + '00';
  const [h, mi] = e.time.split(':').map(Number);
  const endH = pad((h + 2) % 24);
  const dtEnd = e.date.replace(/-/g, '') + 'T' + endH + pad(mi) + '00';
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vnimanie Ty//RU', 'BEGIN:VEVENT',
    `UID:${e.id}@vnimanie-ty`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART;TZID=Europe/Moscow:${dt}`, `DTEND;TZID=Europe/Moscow:${dtEnd}`,
    `SUMMARY:${e.title}`, `LOCATION:${e.place}`, `DESCRIPTION:${e.desc}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Напоминание', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  a.download = 'vnimanie-ty-event.ics'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- материалы ---------- */
function articleCard(a) {
  const s = scaleById(a.scales[0]);
  return `
  <a class="card article-card" href="#/article/${a.id}">
    <div class="row" style="gap:6px;flex-wrap:wrap">${a.scales.map(id => scaleTag(scaleById(id))).join('')}${a.topic ? `<span class="tag" style="--c:#444;--soft:#F0EEF4">${esc(a.topic)}</span>` : ''}</div>
    <h3>${esc(a.title)}</h3>
    <p>${esc(a.summary)}</p>
    <div class="article-meta">${esc(a.author)} · ${esc(a.source)}${a.minutes ? ` · ${a.minutes} мин` : ''}</div>
  </a>`;
}
SCREENS.library = (r, u) => {
  const f = r.q.get('s') || 'all';
  const list = db.articles.filter(a => f === 'all' || a.scales.includes(f));
  return `${topBar('Материалы', '#/more')}
  <p class="muted mb">Статьи психологов о буллинге, зависимостях, конфликтах, границах и эмоциях.</p>
  <div class="chips chips--scroll">
    <button class="chip ${f === 'all' ? 'on' : ''}" data-act="nav" data-to="#/library">Все</button>
    ${SCALES.map(s => `<button class="chip ${f === s.id ? 'on' : ''}" data-act="nav" data-to="#/library?s=${s.id}">${s.emoji} ${s.name}</button>`).join('')}
  </div>
  ${list.map(articleCard).join('') || '<div class="empty-state">Пока нет материалов по этой теме.</div>'}`;
};
SCREENS.article = (r, u) => {
  const a = db.articles.find(x => x.id === r.arg);
  if (!a) return `${topBar('Материал', '#/library')}<div class="empty-state">Материал не найден.</div>`;
  return `${topBar('', '#/library')}
  <div class="row" style="gap:6px;flex-wrap:wrap">${a.scales.map(id => scaleTag(scaleById(id))).join('')}</div>
  <h1 class="mt" style="font-size:26px">${esc(a.title)}</h1>
  <p class="muted small mt">${esc(a.author)}<br>${esc(a.source)}${a.minutes ? ` · ${a.minutes} мин чтения` : ''}</p>
  <div class="card mt2"><h3>Коротко</h3><p class="mt">${esc(a.summary)}</p></div>
  ${a.points && a.points.length ? `<div class="card"><h3 class="mb">Главные мысли</h3><ul class="points">${a.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
  <a class="btn mt2" href="${esc(a.url)}" target="_blank" rel="noopener">Читать полностью на ${esc(a.source)} ↗</a>
  <p class="small muted center mt">Краткий пересказ подготовлен командой проекта. Полный текст и авторские права — у источника.</p>`;
};

/* ---------- поддержка ---------- */
SCREENS.support = (r, u) => {
  const mine = db.questions.filter(q => q.user === u.email).slice().reverse();
  return `${topBar('Поддержка', '#/more')}
  <div class="card card--accent spp">
    <h3>Поговорить с психологом</h3>
    <p class="small mt">Служба психологической помощи Московского Политеха. Бесплатно и конфиденциально, очно и онлайн.</p>
    <div class="spp__btns mt">
      <a class="btn btn--light" href="https://t.me/MoscowPolytechBot" target="_blank" rel="noopener">Записаться в Telegram</a>
      <a class="btn btn--outline" href="mailto:psycholog@mospolytech.ru">Написать на почту</a>
    </div>
    <p class="small spp__phone">Телефон: <a href="tel:+74952230541">+7 495 223-05-41</a>, пн–пт</p>
  </div>

  <form class="card" data-form="question">
    <h3>💬 Анонимный вопрос психологу</h3>
    <div class="demo-banner mt"><b>Демо-версия.</b> Вопрос сохраняется только на этом устройстве и пока не уходит психологам. Чтобы получить ответ сейчас, напиши в Службу психологической помощи по кнопкам выше.</div>
    <label class="field mt"><span>Тема</span>
      <select class="input" name="topic"><option>Эмоции и стресс</option><option>Личные границы</option><option>Конфликты</option><option>Травля / буллинг</option><option>Зависимости</option><option>Другое</option></select></label>
    <label class="field"><span>Вопрос</span><textarea class="input" name="text" placeholder="Опиши, что тебя беспокоит" maxlength="1500"></textarea></label>
    <button class="btn btn--soft">Сохранить вопрос (демо)</button>
  </form>

  ${mine.length ? `<div class="section-title"><h2>Мои вопросы</h2></div>
  ${mine.map(q => `<div class="card">
    <div class="row row--between"><span class="tag">${esc(q.topic)}</span><span class="small muted">${fmtDate(q.date)}</span></div>
    <p class="mt">${esc(q.text)}</p>
    ${q.answer ? `<div class="card card--tint mt"><b class="small">Ответ психолога</b><p class="mt small">${esc(q.answer)}</p></div>` : `<p class="small muted mt">В демо-версии вопрос не отправляется психологам</p>`}
  </div>`).join('')}` : ''}

  <div class="section-title"><h2>Частые вопросы</h2></div>
  ${FAQ.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
  <p class="small muted mt">Ответы подготовлены командой проекта на основе материалов психологов.</p>

  <div class="section-title"><h2>Контакты помощи</h2></div>
  <div class="card">${contactsList(HELP_CONTACTS)}</div>`;
};

/* ---------- о проекте ---------- */
SCREENS.about = (r, u) => `${topBar('О проекте', u ? '#/more' : '#/auth')}
  <div class="brand about-brand"><b>внимание:</b><i>ты</i></div>
  <div class="card">
    <h3>Забота о себе — это <span class="serif">навык</span></h3>
    <p class="muted mt">«Внимание: ты» помогает студентам развивать саморефлексию: понимать свои эмоции, выстраивать личные границы и решать конфликты без вреда. Здесь собраны материалы о причинах и механизмах буллинга, зависимого поведения и межличностных конфликтов.</p>
    <p class="muted mt">Платформа — отправная точка для участия в мероприятиях проекта, которые развивают эмпатию и командное взаимодействие, и способ оставаться на связи после них.</p>
  </div>
  <div class="card">
    <h3>Что внутри</h3>
    <ul class="points mt">
      <li>Тест по пяти навыкам и личный индекс</li>
      <li>Дневник эмоций и трекер привычек</li>
      <li>Практические задания на каждый навык</li>
      <li>Статьи психологов</li>
      <li>Мероприятия проекта с записью и напоминаниями</li>
      <li>Контакты психологической помощи</li>
    </ul>
  </div>
  <div class="card">
    <h3>Пять навыков</h3>
    <div class="scale-legend mt">${SCALES.map(s => `${scaleTag(s)}<span class="small muted">${s.desc}</span>`).join('')}</div>
  </div>
  ${partnersStrip()}
  <a class="btn btn--ghost mt2" href="index.html" target="_blank" rel="noopener">Открыть сайт проекта ↗</a>`;

/* ---------- мои победы ---------- */
SCREENS.wins = (r, u) => `${topBar('Мои победы', '#/more')}
  <form class="card" data-form="win">
    <h3>Что у тебя получилось?</h3>
    <p class="small muted mt">Большое или маленькое — всё считается. Например: «Впервые отказал(а) одногруппнику, и мы не поссорились».</p>
    <textarea class="input mt" name="text" placeholder="Сегодня я…" maxlength="500"></textarea>
    <button class="btn mt">Сохранить</button>
  </form>
  ${u.wins.length ? `<div class="section-title"><h2>Всего: ${u.wins.length}</h2></div>
  ${u.wins.slice().reverse().map(w => `<div class="card row row--between" style="align-items:flex-start">
    <div><span class="small muted">🏆 ${fmtDate(w.date)}</span><p class="mt" style="margin-top:4px">${esc(w.text)}</p></div>
    <button class="icon-btn" data-act="win-del" data-id="${w.id}" aria-label="Удалить">✕</button></div>`).join('')}`
  : `<div class="empty-state"><span class="big">🏆</span>Записывай свои маленькие победы — потом приятно перечитывать.</div>`}`;

/* ---------- профиль ---------- */
SCREENS.more = (r, u) => `
  ${topBar('Профиль')}
  <div class="card row">
    <div class="avatar" style="width:56px;height:56px;font-size:22px">${esc(u.name[0].toUpperCase())}</div>
    <div><h2>${esc(u.name)}</h2><p class="small muted">${esc(u.email)} · ${esc(u.course)}</p></div>
  </div>
  <div class="grid2 mt">
    <div class="stat"><b>${lastTest(u).overall.toFixed(1)}</b><span>индекс</span></div>
    <div class="stat"><b>${u.diary.length}</b><span>${plural(u.diary.length, 'запись', 'записи', 'записей')} в дневнике</span></div>
    <div class="stat"><b>${Object.keys(u.tasks).length}</b><span>заданий выполнено</span></div>
    <div class="stat"><b>${u.events.length}</b><span>${plural(u.events.length, 'мероприятие', 'мероприятия', 'мероприятий')}</span></div>
  </div>
  <div class="menu mt2">
    <a href="#/results"><span class="ico">📊</span>Мои результаты<span class="arr">›</span></a>
    <a href="#/library"><span class="ico">📚</span>Материалы<span class="arr">›</span></a>
    <a href="#/support"><span class="ico">💬</span>Поддержка и контакты<span class="arr">›</span></a>
    <a href="#/wins"><span class="ico">🏆</span>Мои победы<span class="arr">›</span></a>
    <button data-act="retest"><span class="ico">🧭</span>Пройти тест заново<span class="arr">›</span></button>
  </div>
  <div class="menu mt">
    <a href="#/about"><span class="ico">ℹ️</span>О проекте<span class="arr">›</span></a>
    <a href="#/admin"><span class="ico">🛠️</span>Для организаторов<span class="arr">›</span></a>
    <button data-act="logout"><span class="ico">🚪</span>Выйти<span class="arr">›</span></button>
  </div>
  ${partnersStrip()}
  <div class="center"><button class="reset-link" data-act="reset">Сбросить все демо-данные</button></div>`;

/* =========================================================
   АДМИНКА
   ========================================================= */
function screenAdmin(r) {
  if (sessionStorage.getItem(ADMIN_KEY) !== '1') {
    return `${topBar('Для организаторов', me() ? '#/more' : '#/auth')}
    <div class="card">
      <span class="admin-badge">Админ-панель</span>
      <p class="muted mt">Здесь организаторы добавляют мероприятия и материалы, отвечают на анонимные вопросы и смотрят статистику.</p>
      <form data-form="admin-login" class="mt2">
        <label class="field"><span>Пароль</span><input class="input" type="password" name="pass" autocomplete="off"></label>
        ${adminError ? `<p class="error">${esc(adminError)}</p>` : ''}
        <button class="btn">Войти</button>
      </form>
      <p class="small muted mt">Пароль демо-версии: <b>${ADMIN_PASSWORD}</b></p>
    </div>`;
  }
  const t = r.q.get('t') || 'stats';
  const openQ = db.questions.filter(q => !q.answer).length;
  const seg = `<div class="seg">
    ${[['stats', 'Сводка'], ['events', 'События'], ['articles', 'Статьи'], ['questions', `Вопросы${openQ ? ` (${openQ})` : ''}`]]
      .map(([id, l]) => `<button data-act="nav" data-to="#/admin?t=${id}" class="${t === id ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const head = `<div class="row row--between mb"><div><span class="admin-badge">Организатор</span><h1 class="mt" style="font-size:26px">Панель управления</h1></div>
    <button class="btn btn--ghost btn--sm" data-act="admin-exit">Выйти</button></div>`;
  return head + seg + (ADMIN[t] || ADMIN.stats)(r);
}
const ADMIN = {};
ADMIN.stats = () => {
  const users = Object.values(db.users); const tested = users.filter(u => u.tests.length);
  const regs = users.reduce((a, u) => a + u.events.length, 0);
  const diary = users.reduce((a, u) => a + u.diary.length, 0);
  const risk = tested.filter(u => lastTest(u).risk.length).length;
  const selfharm = tested.filter(u => (lastTest(u).flags || []).includes('selfharm')).length;
  const bully = tested.filter(u => (lastTest(u).flags || []).includes('bully')).length;
  const avg = {}; SCALES.forEach(s => { avg[s.id] = tested.length ? Math.round(tested.reduce((a, u) => a + lastTest(u).scores[s.id], 0) / tested.length * 10) / 10 : 0; });
  return `
  <div class="grid2">
    <div class="stat"><b>${users.length}</b><span>${plural(users.length, 'студент', 'студента', 'студентов')}</span></div>
    <div class="stat"><b>${tested.length}</b><span>прошли тест</span></div>
    <div class="stat"><b>${regs}</b><span>записей на события</span></div>
    <div class="stat"><b>${diary}</b><span>записей в дневниках</span></div>
  </div>
  <div class="section-title"><h2>Средние баллы по шкалам</h2></div>
  <div class="card">${tested.length ? scaleBars({ scores: avg }, false) : '<p class="muted">Пока никто не прошёл тест.</p>'}</div>
  <div class="card card--warn mt stack">
    <div><b>${risk}</b> ${plural(risk, 'студент', 'студента', 'студентов')} с признаками риска по результатам теста</div>
    <div><b>${selfharm}</b> — с признаками самоповреждения</div>
    <div><b>${bully}</b> — с признаками участия в травле</div>
    <p class="small muted">Студентам с признаками риска показаны контакты помощи. Данные обезличены.</p>
  </div>
  <div class="section-title"><h2>Запись на события</h2></div>
  <div class="card">${db.events.slice().sort((a, b) => a.date.localeCompare(b.date)).map(e => `<div class="row row--between" style="padding:7px 0"><span class="small">${fmtDate(e.date)} · ${esc(e.title)}</span><b>${regCount(e.id)}/${e.capacity}</b></div>`).join('')}</div>`;
};
ADMIN.events = r => {
  const editId = r.q.get('edit'); const e = db.events.find(x => x.id === editId) || {};
  return `
  <form class="card" data-form="admin-event" data-id="${esc(editId || '')}">
    <h3>${editId ? 'Редактировать мероприятие' : 'Новое мероприятие'}</h3>
    <label class="field mt"><span>Название</span><input class="input" name="title" value="${esc(e.title)}" required></label>
    <div class="grid2"><label class="field"><span>Дата</span><input class="input" type="date" name="date" value="${esc(e.date || today())}"></label>
    <label class="field"><span>Время</span><input class="input" type="time" name="time" value="${esc(e.time || '18:00')}"></label></div>
    <label class="field"><span>Место</span><input class="input" name="place" value="${esc(e.place)}" placeholder="Адрес или «Онлайн»"></label>
    <div class="grid2"><label class="field"><span>Формат</span><select class="input" name="format">${['Очно', 'Онлайн'].map(f => `<option ${e.format === f ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
    <label class="field"><span>Мест</span><input class="input" type="number" min="1" name="capacity" value="${esc(e.capacity || 30)}"></label></div>
    <label class="field"><span>Навык</span><select class="input" name="scale">${SCALES.map(s => `<option value="${s.id}" ${e.scale === s.id ? 'selected' : ''}>${s.emoji} ${s.name}</option>`).join('')}</select></label>
    <label class="field"><span>Описание</span><textarea class="input" name="desc">${esc(e.desc)}</textarea></label>
    <button class="btn">${editId ? 'Сохранить изменения' : 'Опубликовать'}</button>
    ${editId ? '<button type="button" class="btn btn--ghost mt" data-act="nav" data-to="#/admin?t=events">Отмена</button>' : ''}
  </form>
  <div class="section-title"><h2>Все мероприятия</h2></div>
  ${db.events.slice().sort((a, b) => a.date.localeCompare(b.date)).map(x => {
    const names = Object.values(db.users).filter(u => u.events.includes(x.id)).map(u => u.name);
    return `<div class="card admin-item"><div><b>${esc(x.title)}</b><p class="small muted">${fmtDate(x.date)}, ${x.time} · ${esc(x.place)}</p>
      <p class="small mt" style="margin-top:6px">Записались: <b>${names.length}/${x.capacity}</b>${names.length ? ` — ${names.map(esc).join(', ')}` : ''}</p></div>
      <div class="actions"><button class="icon-btn" data-act="nav" data-to="#/admin?t=events&edit=${x.id}" aria-label="Изменить">✎</button><button class="icon-btn" data-act="admin-event-del" data-id="${x.id}" aria-label="Удалить">✕</button></div></div>`; }).join('')}`;
};
ADMIN.articles = () => `
  <form class="card" data-form="admin-article">
    <h3>Новый материал</h3>
    <label class="field mt"><span>Заголовок</span><input class="input" name="title" required></label>
    <label class="field"><span>Автор</span><input class="input" name="author" placeholder="Имя, специализация"></label>
    <label class="field"><span>Ссылка на источник</span><input class="input" name="url" type="url" placeholder="https://"></label>
    <label class="field"><span>Навык</span><select class="input" name="scale">${SCALES.map(s => `<option value="${s.id}">${s.emoji} ${s.name}</option>`).join('')}</select></label>
    <label class="field"><span>Краткое описание</span><textarea class="input" name="summary"></textarea></label>
    <label class="field"><span>Главные мысли (каждая с новой строки)</span><textarea class="input" name="points"></textarea></label>
    <button class="btn">Опубликовать</button>
  </form>
  <div class="section-title"><h2>Материалы (${db.articles.length})</h2></div>
  ${db.articles.map(a => `<div class="card admin-item"><div><b>${esc(a.title)}</b><p class="small muted">${esc(a.author)}</p></div>
    <div class="actions"><button class="icon-btn" data-act="admin-article-del" data-id="${a.id}" aria-label="Удалить">✕</button></div></div>`).join('')}`;
ADMIN.questions = () => {
  const list = db.questions.slice().sort((a, b) => (!!a.answer - !!b.answer) || b.date.localeCompare(a.date));
  return list.length ? list.map(q => `
  <form class="card" data-form="admin-answer" data-id="${q.id}">
    <div class="row row--between"><span class="tag">${esc(q.topic)}</span><span class="small muted">${fmtDate(q.date)} · аноним</span></div>
    <p class="mt">${esc(q.text)}</p>
    <textarea class="input mt" name="answer" placeholder="Ответ психолога">${esc(q.answer || '')}</textarea>
    <button class="btn btn--sm mt">${q.answer ? 'Обновить ответ' : 'Ответить'}</button>
  </form>`).join('') : '<div class="empty-state"><span class="big">📭</span>Анонимных вопросов пока нет.</div>';
};

/* =========================================================
   ДЕЙСТВИЯ
   ========================================================= */
const ACTIONS = {
  nav: el => go(el.dataset.to),

  'test-start': () => { testState = { i: 0, answers: [] }; render(); },
  'test-back': () => { if (testState.i > 0) { testState.i--; render(); } else { testState = null; render(); } },
  'test-cancel': () => { testState = null; go('#/home'); },
  answer: el => {
    const v = Number(el.dataset.v); testState.answers[testState.i] = v; rerender();
    setTimeout(() => {
      if (testState.i < QUESTIONS.length - 1) { testState.i++; render(); return; }
      const u = me(); const res = scoreTest(testState.answers);
      u.tests.push({ date: today(), answers: testState.answers.slice(), ...res });
      save(); testState = null; go('#/results?new=1');
    }, 220);
  },
  retest: () => { testState = null; go('#/test'); },

  emo: el => { diaryDraft.emotion = el.dataset.id; rerender(); },
  intensity: el => { diaryDraft.intensity = Number(el.dataset.v); rerender(); },

  task: el => {
    const u = me(); const id = el.dataset.id;
    if (u.tasks[id]) delete u.tasks[id]; else { u.tasks[id] = today(); toast('Отлично! Задание выполнено 💪'); }
    save(); rerender();
  },
  'habit-sugg': el => addHabit(el.dataset.name),
  'habit-del': el => { const u = me(); if (!confirm('Удалить привычку?')) return; u.habits = u.habits.filter(h => h.id !== el.dataset.id); save(); rerender(); },
  'habit-toggle': el => {
    const u = me(); const h = u.habits.find(x => x.id === el.dataset.id); const d = el.dataset.d;
    if (h.days[d]) delete h.days[d]; else h.days[d] = true;
    save(); rerender();
  },

  reg: el => { const u = me(); u.events.push(el.dataset.id); save(); toast('Ты записан(а)! Напомним на главном экране'); rerender(); },
  unreg: el => { const u = me(); u.events = u.events.filter(id => id !== el.dataset.id); save(); toast('Запись отменена'); rerender(); },
  ics: el => downloadIcs(db.events.find(e => e.id === el.dataset.id)),

  'win-del': el => { const u = me(); u.wins = u.wins.filter(w => w.id !== el.dataset.id); save(); rerender(); },

  logout: () => { localStorage.removeItem(SESSION_KEY); testState = null; go('#/auth?m=login'); },
  reset: () => {
    if (!confirm('Удалить все демо-данные на этом устройстве: аккаунты, записи, мероприятия? Это нельзя отменить.')) return;
    localStorage.removeItem(DB_KEY); localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(ADMIN_KEY);
    db = seedDB(); testState = null; go('#/auth');
  },

  'admin-exit': () => { sessionStorage.removeItem(ADMIN_KEY); go(me() ? '#/more' : '#/auth'); },
  'admin-event-del': el => { if (!confirm('Удалить мероприятие?')) return; db.events = db.events.filter(e => e.id !== el.dataset.id); Object.values(db.users).forEach(u => { u.events = u.events.filter(id => id !== el.dataset.id); }); save(); rerender(); },
  'admin-article-del': el => { if (!confirm('Удалить материал?')) return; db.articles = db.articles.filter(a => a.id !== el.dataset.id); save(); rerender(); },
};

function addHabit(name) {
  const u = me(); name = (name || '').trim(); if (!name) return;
  u.habits.push({ id: uid(), name, days: {} }); save(); toast('Привычка добавлена'); rerender();
}

const FORMS = {
  register: f => {
    const d = Object.fromEntries(new FormData(f)); const email = (d.email || '').trim().toLowerCase();
    authError = '';
    if (!d.name.trim()) authError = 'Введи имя';
    else if (!/^\S+@\S+\.\S+$/.test(email)) authError = 'Проверь адрес почты';
    else if ((d.pass || '').length < 6) authError = 'Пароль — не меньше 6 символов';
    else if (!d.consent) authError = 'Нужно согласие на обработку данных';
    else if (db.users[email]) authError = 'Аккаунт с такой почтой уже есть — попробуй войти';
    if (authError) return rerenderKeepForm(f);
    db.users[email] = { name: d.name.trim(), email, pass: hashPass(d.pass), course: d.course, createdAt: today(),
      tests: [], diary: [], tasks: {}, habits: [], wins: [], events: [] };
    save(); localStorage.setItem(SESSION_KEY, email); testState = null; go('#/test');
  },
  login: f => {
    const d = Object.fromEntries(new FormData(f)); const email = (d.email || '').trim().toLowerCase();
    const u = db.users[email];
    if (!u) {
      authError = isStandalone()
        ? 'В этом приложении такого аккаунта нет. Приложение на экране «Домой» хранит данные отдельно от браузера — зарегистрируйся здесь заново, можно с той же почтой.'
        : 'Аккаунт с такой почтой не найден на этом устройстве. Проверь почту или зарегистрируйся.';
      return rerenderKeepForm(f);
    }
    if (u.pass !== hashPass(d.pass || '')) { authError = 'Неверный пароль'; return rerenderKeepForm(f); }
    authError = ''; localStorage.setItem(SESSION_KEY, email); go('#/home');
  },
  diary: f => {
    const u = me(); if (!diaryDraft.emotion) return;
    const now = new Date();
    u.diary.push({ date: today(), time: `${pad(now.getHours())}:${pad(now.getMinutes())}`, emotion: diaryDraft.emotion,
      intensity: diaryDraft.intensity, note: f.note.value.trim() });
    save(); diaryDraft = { emotion: null, intensity: 3 };
    toast('Запись сохранена'); history.replaceState(null, '', '#/diary'); rerender();
  },
  habit: f => addHabit(f.name.value),
  question: f => {
    const u = me(); const text = f.text.value.trim();
    if (text.length < 10) return toast('Опиши вопрос чуть подробнее');
    db.questions.push({ id: uid(), user: u.email, topic: f.topic.value, text, date: today(), answer: '' });
    save(); toast('Вопрос сохранён. В демо-версии он не уходит психологам'); rerender();
  },
  win: f => {
    const u = me(); const text = f.text.value.trim(); if (!text) return;
    u.wins.push({ id: uid(), text, date: today() }); save(); toast('Победа записана 🏆'); rerender();
  },
  'admin-login': f => {
    if (f.pass.value === ADMIN_PASSWORD) { sessionStorage.setItem(ADMIN_KEY, '1'); adminError = ''; go('#/admin'); }
    else { adminError = 'Неверный пароль'; rerender(); }
  },
  'admin-event': f => {
    const d = Object.fromEntries(new FormData(f));
    if (!d.title.trim()) return toast('Укажи название');
    const data = { title: d.title.trim(), date: d.date, time: d.time, place: d.place.trim() || 'Уточняется', format: d.format,
      capacity: Math.max(1, Number(d.capacity) || 30), scale: d.scale, desc: d.desc.trim() };
    const id = f.dataset.id;
    if (id) Object.assign(db.events.find(e => e.id === id), data); else db.events.push({ id: 'e' + uid(), ...data });
    save(); toast(id ? 'Изменения сохранены' : 'Мероприятие опубликовано'); go('#/admin?t=events');
  },
  'admin-article': f => {
    const d = Object.fromEntries(new FormData(f));
    if (!d.title.trim()) return toast('Укажи заголовок');
    db.articles.unshift({ id: 'a' + uid(), title: d.title.trim(), author: d.author.trim() || 'Команда проекта', source: d.url ? new URL(d.url).hostname.replace(/^www\./, '') : 'Внимание: ты',
      url: d.url || '#', scales: [d.scale], summary: d.summary.trim(), points: d.points.split('\n').map(s => s.trim()).filter(Boolean) });
    save(); toast('Материал опубликован'); rerender();
  },
  'admin-answer': f => {
    const q = db.questions.find(x => x.id === f.dataset.id); q.answer = f.answer.value.trim();
    save(); toast('Ответ сохранён — студент увидит его в разделе «Поддержка»'); rerender();
  },
};

// сохраняем введённые значения при показе ошибки
function rerenderKeepForm(f) {
  const vals = Object.fromEntries(new FormData(f));
  rerender();
  const nf = document.querySelector(`[data-form="${f.dataset.form}"]`);
  if (!nf) return;
  Object.entries(vals).forEach(([k, v]) => { const el = nf.elements[k]; if (!el) return; if (el.type === 'checkbox') el.checked = true; else if (el.type !== 'password') el.value = v; });
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]'); if (!f) return;
  e.preventDefault();
  const fn = FORMS[f.dataset.form]; if (fn) fn(f);
});

render();
