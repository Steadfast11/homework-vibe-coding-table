/* ============================================================
   Склад — WEPRO
   Данные читаются из настоящей HTML-таблицы один раз (SEED),
   дальше приложение перерисовывает те же теги table/tr/td.
   ============================================================ */

'use strict';

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const STORE_DATA     = 'wepro-items';
const STORE_LOG      = 'wepro-log';
const STORE_THEME    = 'wepro-theme';
const STORE_BASELINE = 'wepro-baseline';

const GROUPS = {
  ingredients: 'Ингредиенты и продукты',
  semi: 'Полуфабрикаты собственного производства'
};
const STATUS = { danger: 'Критично', warn: 'Заканчивается', ok: 'В норме' };
const COLUMNS = ['Позиция', 'Остаток', 'Хватит на', 'Расход / мес', 'Дозаказать', 'Цена', 'На складе', 'Статус'];
const COLUMN_COUNT = 10;   // checkbox + 8 колонок данных + действия — используется в colspan группы
const PAGE_SIZE = 8;

const table = $('#warehouse');
const tbody = $('#tbody');

/* ---------- Форматирование ---------- */
const nf0 = new Intl.NumberFormat('ru-RU');
const nf1 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const money = (n) => nf0.format(Math.round(n)) + ' ₽';
const qty   = (n, unit) => nf1.format(n) + (unit ? ' ' + unit : '');

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return n + ' ' + one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return n + ' ' + few;
  return n + ' ' + many;
}
const days = (n) => plural(n, 'день', 'дня', 'дней');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ============================================================
   МОДЕЛЬ
   ============================================================ */
function daysLeft(it) { return it.usage ? Math.round(it.stock / (it.usage / 30)) : 999; }
function stockValue(it) { return it.stock * it.price; }
function statusOf(it) {
  const d = daysLeft(it);
  if (d <= 4) return 'danger';
  if (d <= 10) return 'warn';
  return 'ok';
}
const STATUS_ORDER = { danger: 0, warn: 1, ok: 2 };

/* ============================================================
   ИКОНКИ ПОЗИЦИЙ
   Вместо эмодзи — векторные (SVG) значки: одинаковая толщина линий,
   свой цвет плитки на каждую категорию продукта. Тип определяется
   по названию позиции, поэтому новые позиции тоже получают значок.
   ============================================================ */
const ICON_SHAPES = {
  cheese:  '<path d="M3 11 14 5l7 6v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><circle cx="8" cy="14.5" r="1.1"/><circle cx="14" cy="15.5" r="1.1"/><circle cx="17.5" cy="12.8" r=".9"/>',
  dairy:   '<path d="M7 9.5 9.5 4h5L17 9.5V20a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z"/><path d="M9.5 4h5"/><path d="M7 9.5h10"/>',
  fish:    '<ellipse cx="10" cy="12" rx="7" ry="5"/><path d="m17 12 4-3.5v7z"/><circle cx="6.8" cy="10.8" r=".9"/>',
  meat:    '<path d="M4.5 11c0-3.6 3.4-6.5 7.5-6.5s7.5 2.9 7.5 6.5-3.4 8.5-7.5 8.5S4.5 14.6 4.5 11Z"/><path d="M9 11.5c0-1.4 1.3-2.5 3-2.5s3 1.1 3 2.5-1.3 3-3 3-3-1.6-3-3Z"/>',
  egg:     '<path d="M12 3c3.6 0 6.5 5 6.5 9a6.5 6.5 0 0 1-13 0c0-4 2.9-9 6.5-9Z"/>',
  dough:   '<path d="M12 3 21 20a24 24 0 0 1-18 0z"/><circle cx="10" cy="13.5" r="1.1"/><circle cx="14" cy="15" r="1.1"/><circle cx="12" cy="9" r="1"/>',
  pasta:   '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0Z"/><path d="M6.5 8.6c1.2-1.3 2.4-1.3 3.6 0s2.4 1.3 3.6 0 2.4-1.3 3.6 0"/><path d="M6 20.5h12"/>',
  sauce:   '<rect x="5.5" y="7" width="13" height="14" rx="2.5"/><path d="M8 7V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V7"/><path d="M5.5 11.5h13"/>',
  soup:    '<path d="M3.5 12h17a8.5 8.5 0 0 1-17 0Z"/><path d="M6 20.5h12"/><path d="M9.5 7c-.9-1.1.9-2.2 0-3.3"/><path d="M14 7c-.9-1.1.9-2.2 0-3.3"/>',
  drink:   '<path d="M6 4h12l-1.5 8.5a4.5 4.5 0 0 1-9 0z"/><path d="M12 13v6"/><path d="M8.5 19.5h7"/>',
  oil:     '<path d="M10 2.5h4v3.2l2.6 3A3.5 3.5 0 0 1 17.5 11v7.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V11a3.5 3.5 0 0 1 .9-2.3l2.6-3z"/><path d="M6.5 13.5h11"/>',
  spice:   '<path d="M8.5 21V11a3.5 3.5 0 0 1 7 0v10z"/><path d="M8.5 14.5h7"/><path d="M10 8.5V7M12 7.5V6M14 8.5V7"/>',
  greens:  '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z"/><path d="M2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12"/>',
  veggie:  '<circle cx="12" cy="14.5" r="6"/><path d="M12 8.5V6.8"/><path d="M12 8.5c-1.5-.2-2.6-1.1-3-2.5 1.8-.3 2.8.5 3 2.5Z"/><path d="M12 8.5c1.5-.2 2.6-1.1 3-2.5-1.8-.3-2.8.5-3 2.5Z"/>',
  fruit:   '<path d="M12 7.8c-1-2-3-3-4.7-2.3C5 6.3 4 8.7 4.7 12c.7 3.4 3 8 5.3 8 .8 0 1.4-.4 2-.4s1.2.4 2 .4c2.3 0 4.6-4.6 5.3-8 .7-3.3-.3-5.7-2.6-6.5C15 5 13 5.8 12 7.8Z"/><path d="M12 7.8V4.6"/><path d="M12 4.6c1.8 0 3-1 3-2.6-1.8 0-3 1-3 2.6Z"/>',
  grain:   '<path d="M12 21V9"/><path d="M12 9c0-2.2 1.6-4 3.5-4 0 2.2-1.6 4-3.5 4Z"/><path d="M12 9c0-2.2-1.6-4-3.5-4 0 2.2 1.6 4 3.5 4Z"/><path d="M12 14c0-2.2 1.6-4 3.5-4 0 2.2-1.6 4-3.5 4Z"/><path d="M12 14c0-2.2-1.6-4-3.5-4 0 2.2 1.6 4 3.5 4Z"/><path d="M12 19c0-2.2 1.6-4 3.5-4 0 2.2-1.6 4-3.5 4Z"/><path d="M12 19c0-2.2-1.6-4-3.5-4 0 2.2 1.6 4 3.5 4Z"/>',
  dessert: '<path d="M5 11h14l-1.2 8.2A2 2 0 0 1 15.8 21H8.2a2 2 0 0 1-2-1.8z"/><path d="M6.6 11a3 3 0 0 1 .5-4.4A3.5 3.5 0 0 1 12 3.6a3.5 3.5 0 0 1 4.9 3 3 3 0 0 1 .5 4.4"/>',
  box:     '<path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9z"/><path d="m3.5 7.5 8.5 4.5 8.5-4.5"/><path d="M12 12v9"/>'
};

/* Порядок важен: первое совпадение выигрывает.
   Поэтому «соус» стоит выше «помидора» — иначе «Помодоро» попал бы в овощи. */
const ICON_RULES = [
  [/сыр|страчател|моцарел|пармез|горгонзол|рикотт|маскарпон|фет[ае]|чеддер|сулугуни|брынз|бри\b/i, 'cheese'],
  [/молок|сливк|сметан|йогурт|кефир|творог|масло сливочн/i,                                        'dairy'],
  [/рыб|лосос|с[её]мг|тунец|форел|креветк|кальмар|мидии|морепрод|икр|дорад|сибас|краб/i,           'fish'],
  [/мяс|говядин|свинин|курин|куриц|цыпл|индейк|бекон|ветчин|фарш|рибай|стейк|утк|баран|телятин|колбас|салями|прошутт|болоньез/i, 'meat'],
  [/яйц|яич|меланж/i,                                                                              'egg'],
  [/тест|пицц|хлеб|булк|фокачч|багет|лаваш|корж|чиабатт/i,                                         'dough'],
  [/паст[аы]|спагетти|тальятел|феттучин|лапш|макарон|равиол|ньокк|пенне/i,                         'pasta'],
  [/соус|песто|кетчуп|майонез|помодор|маринад|дж[еа]м|конфитюр|м[её]д\b/i,                         'sauce'],
  [/бульон|суп|даси|отвар/i,                                                                       'soup'],
  [/вино|пиво|сок\b|вода|напит|кола|тоник|сироп|кофе|ча[йя]|эспрессо|лимонад/i,                    'drink'],
  [/масл|олив|уксус/i,                                                                             'oil'],
  [/специ|припр|паприк|карри|корица|ваниль|шафран|куркум|перец/i,                                  'spice'],
  [/базилик|зелен|рукол|шпинат|салат|петрушк|укроп|кинз|м[яе]т|тимьян|розмарин|орегано/i,          'greens'],
  [/томат|помидор|овощ|огурц|лук\b|чеснок|картоф|морков|кабач|баклаж|гриб|шампинь|цуккини|капуст/i,'veggie'],
  [/фрукт|яблок|лимон|апельсин|ягод|клубник|банан|груш|авокадо|манго|виноград/i,                   'fruit'],
  [/мук|круп|рис\b|булгур|кускус|отруб|дрожж|панир|сахар|соль|полент/i,                            'grain'],
  [/десерт|торт|пирож|мороже|шоколад|тирамису|чизкейк|крем\b/i,                                    'dessert']
];

function iconKey(it) {
  const text = `${it.name} ${it.pack || ''}`;
  const hit = ICON_RULES.find(([re]) => re.test(text));
  return hit ? hit[1] : 'box';
}

/* Готовая плитка со значком. aria-hidden — значок декоративный,
   название позиции и так есть текстом рядом. */
function itemIcon(it) {
  const key = iconKey(it);
  return `<span class="thumb thumb--${key}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON_SHAPES[key]}</svg></span>`;
}

/* Исходные демо-данные (те же 10 позиций из ТЗ). Таблица в разметке рендерится
   приложением с нуля, поэтому «сид» задаём напрямую, а не парсим из HTML. */
const SEED = [
  { id: 'i1', name: 'Страчателла', supplier: 'ООО «Латте Арт»', pack: 'кг', unit: 'кг', group: 'ingredients', stock: 2.1, usage: 31.5, reorder: 12, price: 1240 },
  { id: 'i2', name: 'Моцарелла Фиор ди Латте', supplier: 'ООО «Латте Арт»', pack: 'кг', unit: 'кг', group: 'ingredients', stock: 9.4, usage: 68, reorder: 40, price: 890 },
  { id: 'i3', name: 'Мука «Капуто Куоко»', supplier: 'Pasta Group', pack: 'мешок 25 кг', unit: 'меш', group: 'ingredients', stock: 4, usage: 20, reorder: 10, price: 3150 },
  { id: 'i4', name: 'Базилик свежий', supplier: 'Зелень Плюс', pack: 'пучок', unit: 'пуч', group: 'ingredients', stock: 14, usage: 70, reorder: 60, price: 95 },
  { id: 'i5', name: 'Томаты San Marzano', supplier: 'Италфуд', pack: 'банка 3 кг', unit: 'бан', group: 'ingredients', stock: 38, usage: 47, reorder: 20, price: 620 },
  { id: 'i6', name: 'Оливковое масло Extra Virgin', supplier: 'Италфуд', pack: 'бутыль 5 л', unit: 'бут', group: 'ingredients', stock: 11, usage: 18, reorder: 8, price: 2480 },
  { id: 's1', name: 'Тесто для пиццы 280 г', supplier: 'Цех заготовки', pack: 'шт', unit: 'шт', group: 'semi', stock: 96, usage: 1450, reorder: 600, price: 38 },
  { id: 's2', name: 'Соус «Помодоро»', supplier: 'Цех заготовки', pack: 'л', unit: 'л', group: 'semi', stock: 22, usage: 96, reorder: 40, price: 210 },
  { id: 's3', name: 'Песто «Дженовезе»', supplier: 'Цех заготовки', pack: 'кг', unit: 'кг', group: 'semi', stock: 6.5, usage: 13, reorder: 5, price: 1480 },
  { id: 's4', name: 'Заготовка «Болоньезе»', supplier: 'Цех заготовки', pack: 'кг', unit: 'кг', group: 'semi', stock: 18, usage: 26, reorder: 0, price: 640 }
];

function loadItems() {
  try {
    const raw = localStorage.getItem(STORE_DATA);
    if (raw) { const p = JSON.parse(raw); if (Array.isArray(p) && p.length) return p; }
  } catch (e) { /* повреждённые данные — игнорируем */ }
  return SEED.map((it) => ({ ...it }));
}

let items = loadItems();
let log   = JSON.parse(localStorage.getItem(STORE_LOG) || '[]');

function save() {
  localStorage.setItem(STORE_DATA, JSON.stringify(items));
  localStorage.setItem(STORE_LOG, JSON.stringify(log.slice(0, 300)));
}

/* ---------- Журнал: kind нужен, чтобы отдельно суммировать закупки/списания за месяц ---------- */
function addLog(kind, icon, title, note, amount = 0) {
  log.unshift({ kind, icon, title, note, amount, time: new Date().toISOString() });
}

function monthSum(kind) {
  const now = new Date();
  const key = now.getFullYear() + '-' + now.getMonth();
  return log.filter((e) => e.kind === kind)
    .filter((e) => { const d = new Date(e.time); return (d.getFullYear() + '-' + d.getMonth()) === key; })
    .reduce((s, e) => s + (e.amount || 0), 0);
}

function loadBaseline() {
  const raw = localStorage.getItem(STORE_BASELINE);
  if (raw !== null) return +raw;
  const total = items.reduce((s, it) => s + stockValue(it), 0);
  localStorage.setItem(STORE_BASELINE, total);
  return total;
}
function resetBaseline() {
  const total = items.reduce((s, it) => s + stockValue(it), 0);
  localStorage.setItem(STORE_BASELINE, total);
}

/* ---------- Отмена последнего действия ---------- */
const undoStack = [];
function snapshot() { undoStack.push({ items: JSON.stringify(items), log: JSON.stringify(log) }); if (undoStack.length > 30) undoStack.shift(); }
function undo() {
  const prev = undoStack.pop();
  if (!prev) return toast('Нечего отменять');
  items = JSON.parse(prev.items); log = JSON.parse(prev.log);
  save(); renderAll();
  toast('Действие отменено');
}

/* ============================================================
   СОСТОЯНИЕ
   ============================================================ */
const state = {
  query: '', status: 'all', group: 'all', supplier: 'all',
  sortCol: 2, sortDir: 'asc',     // по умолчанию — «Хватит на» по возрастанию (самое срочное сверху)
  collapsed: new Set(), selected: new Set(), page: 1
};

/* ============================================================
   ФИЛЬТРАЦИЯ / СОРТИРОВКА
   ============================================================ */
function matches(it) {
  const q = state.query.trim().toLowerCase();
  const hay = (it.name + ' ' + it.supplier + ' ' + (it.pack || '')).toLowerCase();
  if (q && !hay.includes(q)) return false;
  if (state.status !== 'all' && statusOf(it) !== state.status) return false;
  if (state.group !== 'all' && it.group !== state.group) return false;
  if (state.supplier !== 'all' && it.supplier !== state.supplier) return false;
  return true;
}

function sortItems(list) {
  const dir = state.sortDir === 'asc' ? 1 : -1;
  const key = {
    0: (it) => it.name, 1: (it) => it.stock, 2: (it) => daysLeft(it), 3: (it) => it.usage,
    4: (it) => it.reorder, 5: (it) => it.price, 6: (it) => stockValue(it), 7: (it) => STATUS_ORDER[statusOf(it)]
  }[state.sortCol];
  return list.slice().sort((a, b) => {
    const va = key(a), vb = key(b);
    if (typeof va === 'string') return va.localeCompare(vb, 'ru') * dir;
    return (va - vb) * dir;
  });
}
function sumOf(list) { return list.reduce((s, it) => s + stockValue(it), 0); }

function resetPage() { state.page = 1; }

/* ============================================================
   ПОСТРОЕНИЕ СТРОК ТАБЛИЦЫ
   ============================================================ */
function buildRow(it, zebra) {
  const st = statusOf(it), d = daysLeft(it);
  const tr = document.createElement('tr');
  tr.dataset.id = it.id; tr.dataset.group = it.group;
  if (zebra) tr.classList.add('is-zebra');
  if (state.selected.has(it.id)) tr.classList.add('is-selected');

  const levelPct = Math.max(4, Math.min(100, Math.round(d / 30 * 100)));

  const tdCheck = document.createElement('td');
  tdCheck.className = 'col-check';
  tdCheck.innerHTML = `<input type="checkbox" class="row-check" aria-label="Выбрать ${esc(it.name)}" ${state.selected.has(it.id) ? 'checked' : ''}>`;
  tr.appendChild(tdCheck);

  const tdName = document.createElement('td');
  tdName.className = 'cell-name';
  tdName.dataset.value = it.name;
  tdName.innerHTML = `${itemIcon(it)}<span class="cell-name__text"><span class="item">${esc(it.name)}</span><span class="item__meta">${esc(it.supplier)} · ${esc(it.pack || it.unit)}</span></span>`;
  tr.appendChild(tdName);

  const tdStock = document.createElement('td');
  tdStock.className = 'num cell-stock'; tdStock.dataset.value = it.stock;
  tdStock.innerHTML = `${qty(it.stock, it.unit)}<span class="level"><span class="level__fill level__fill--${st}" style="width:${levelPct}%"></span></span>`;
  tr.appendChild(tdStock);

  const tdDays = document.createElement('td');
  tdDays.className = 'num'; tdDays.dataset.value = d;
  tdDays.innerHTML = it.usage ? `<span class="status-label status-label--${st}">${days(d)}</span>` : '<span class="num--muted">—</span>';
  tr.appendChild(tdDays);

  const tdUsage = document.createElement('td');
  tdUsage.className = 'num cell-usage'; tdUsage.dataset.value = it.usage;
  tdUsage.innerHTML = `${qty(it.usage, it.unit)}<span class="num-sub">${money(it.usage * it.price)}/мес</span>`;
  tr.appendChild(tdUsage);

  const tdReorder = document.createElement('td');
  tdReorder.className = 'num'; tdReorder.dataset.value = it.reorder;
  tdReorder.innerHTML = `
    <span class="stepper">
      <button type="button" class="stepper__btn" data-step="-1" ${it.reorder <= 0 ? 'disabled' : ''} aria-label="Уменьшить дозаказ">−</button>
      <span class="stepper__val">${it.reorder > 0 ? qty(it.reorder, it.unit) : '—'}</span>
      <button type="button" class="stepper__btn" data-step="1" aria-label="Увеличить дозаказ">+</button>
    </span>`;
  tr.appendChild(tdReorder);

  const tdPrice = document.createElement('td');
  tdPrice.className = 'num'; tdPrice.dataset.value = it.price; tdPrice.textContent = money(it.price);
  tr.appendChild(tdPrice);

  const tdValue = document.createElement('td');
  tdValue.className = 'num num--strong'; tdValue.dataset.value = stockValue(it); tdValue.textContent = money(stockValue(it));
  tr.appendChild(tdValue);

  const tdStatus = document.createElement('td');
  tdStatus.className = 'cell-status'; tdStatus.dataset.value = STATUS_ORDER[st];
  tdStatus.innerHTML = `<span class="status-dot status-dot--${st}"></span><span class="status-label status-label--${st}">${STATUS[st]}</span>`;
  tr.appendChild(tdStatus);

  const tdActions = document.createElement('td');
  tdActions.className = 'col-actions';
  tdActions.innerHTML = `
    <span class="row-actions">
      <button type="button" class="row-btn" data-act="in" title="Приёмка">＋</button>
      <button type="button" class="row-btn" data-act="out" title="Списание">−</button>
      <button type="button" class="row-btn" data-act="edit" title="Изменить">✎</button>
      <button type="button" class="row-btn row-btn--del" data-act="del" title="Удалить">🗑</button>
    </span>`;
  tr.appendChild(tdActions);

  return tr;
}

function groupCheckState(list) {
  const sel = list.filter((it) => state.selected.has(it.id)).length;
  if (sel === 0) return 'none';
  if (sel === list.length) return 'all';
  return 'some';
}

function buildGroupRow(groupKey, list, continuation) {
  const collapsed = state.collapsed.has(groupKey);
  const tr = document.createElement('tr');
  tr.className = 'group-row' + (collapsed ? ' is-collapsed' : '');
  tr.dataset.group = groupKey;

  const cs = groupCheckState(list);
  const td = document.createElement('td');
  td.colSpan = COLUMN_COUNT;
  td.innerHTML = `
    <span class="group-head">
      <input type="checkbox" class="group-check" aria-label="Выбрать всю категорию ${esc(GROUPS[groupKey])}"
        ${cs === 'all' ? 'checked' : ''}>
      <button type="button" class="group-toggle" aria-expanded="${!collapsed}">
        <span class="group-toggle__chevron">▾</span>
        <span class="group-toggle__name">${GROUPS[groupKey]}</span>
        ${continuation ? '<span class="group-toggle__cont">· продолжение</span>' : ''}
      </button>
      <span class="group-toggle__count">${plural(list.length, 'позиция', 'позиции', 'позиций')}</span>
      <span class="group-toggle__sum">на складе ${money(sumOf(list))}</span>
    </span>`;
  const cb = $('.group-check', td);
  cb.indeterminate = cs === 'some';
  tr.appendChild(td);
  return tr;
}

/* ============================================================
   ОСНОВНАЯ ОТРИСОВКА ТАБЛИЦЫ (с пагинацией)
   ============================================================ */
function renderTable() {
  const activeGroups = Object.keys(GROUPS).filter((g) => state.group === 'all' || state.group === g);
  const groupData = {};
  activeGroups.forEach((g) => { groupData[g] = sortItems(items.filter((it) => it.group === g && matches(it))); });

  const allRows = [];
  activeGroups.forEach((g) => groupData[g].forEach((it) => allRows.push({ g, it })));

  const total = allRows.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.page > totalPages) state.page = totalPages;
  if (state.page < 1) state.page = 1;
  const pageStart = (state.page - 1) * PAGE_SIZE;
  const pageRows = allRows.slice(pageStart, pageStart + PAGE_SIZE);

  const groupStartIdx = {};
  let running = 0;
  activeGroups.forEach((g) => { groupStartIdx[g] = running; running += groupData[g].length; });

  tbody.innerHTML = '';
  let zebra = false, lastGroup = null;

  pageRows.forEach((row, i) => {
    const globalIdx = pageStart + i;
    if (row.g !== lastGroup) {
      const offsetInGroup = globalIdx - groupStartIdx[row.g];
      const collapsedGroup = state.collapsed.has(row.g);
      tbody.appendChild(buildGroupRow(row.g, groupData[row.g], offsetInGroup > 0));
      lastGroup = row.g;
      if (collapsedGroup) { lastGroup = null; return; }   // строки этой группы на странице не показываем
    }
    if (state.collapsed.has(row.g)) return;
    zebra = !zebra;
    tbody.appendChild(buildRow(row.it, zebra));
  });

  // если на странице оказались ТОЛЬКО свёрнутые группы — покажем как есть (просто заголовки без строк)

  $('#footSum').textContent = money(sumOf(allRows.map((r) => r.it)));
  $('#shownCount').textContent = pageRows.filter((r) => !state.collapsed.has(r.g)).length;
  $('#matchedCount').textContent = total;
  $('#totalCount').textContent = items.length;
  $('#emptyState').hidden = total > 0;
  table.style.display = total ? '' : 'none';
  $('#pager').style.display = total ? '' : 'none';

  syncSelectAllHeader(allRows.map((r) => r.it));
  renderPager(totalPages);
  renderBulkbar();
}

function syncSelectAllHeader(allFilteredItems) {
  const cb = $('#selectAll');
  if (!allFilteredItems.length) { cb.checked = false; cb.indeterminate = false; return; }
  const sel = allFilteredItems.filter((it) => state.selected.has(it.id)).length;
  cb.checked = sel === allFilteredItems.length;
  cb.indeterminate = sel > 0 && sel < allFilteredItems.length;
  cb.dataset.scope = JSON.stringify(allFilteredItems.map((it) => it.id));
}

function renderPager(totalPages) {
  const box = $('#pagerPages');
  box.innerHTML = '';
  const p = state.page;

  const addBtn = (n, label, active) => {
    const b = document.createElement('button');
    b.className = 'page-btn' + (active ? ' is-active' : '');
    b.textContent = label ?? n;
    b.addEventListener('click', () => { state.page = n; renderTable(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    box.appendChild(b);
  };
  const addDots = () => { const s = document.createElement('span'); s.className = 'page-btn is-ellipsis'; s.textContent = '…'; box.appendChild(s); };

  const pages = new Set([1, totalPages, p, p - 1, p + 1]);
  let prev = 0;
  [...pages].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b).forEach((n) => {
    if (prev && n - prev > 1) addDots();
    addBtn(n, null, n === p);
    prev = n;
  });

  $('#pagerPrev').disabled = p <= 1;
  $('#pagerNext').disabled = p >= totalPages;
  $('#pagerPrev').onclick = () => { state.page = Math.max(1, p - 1); renderTable(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  $('#pagerNext').onclick = () => { state.page = Math.min(totalPages, p + 1); renderTable(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
}

/* ============================================================
   СОБЫТИЯ ВНУТРИ ТАБЛИЦЫ
   ============================================================ */
tbody.addEventListener('click', (e) => {
  const step = e.target.closest('.stepper__btn');
  const toggle = e.target.closest('.group-toggle');
  const actBtn = e.target.closest('.row-btn');
  const row = e.target.closest('tr[data-id]');

  if (step) {
    const tr = step.closest('tr[data-id]');
    const it = items.find((x) => x.id === tr.dataset.id);
    const delta = +step.dataset.step;
    it.reorder = Math.max(0, Math.min(1e6, +(it.reorder + delta).toFixed(2)));
    save();
    renderTable(); renderCards(); renderPurchase();
    return;
  }

  if (toggle) {
    const g = toggle.closest('tr').dataset.group;
    state.collapsed.has(g) ? state.collapsed.delete(g) : state.collapsed.add(g);
    renderTable();
    return;
  }

  if (actBtn && row) {
    const it = items.find((x) => x.id === row.dataset.id);
    const act = actBtn.dataset.act;
    if (act === 'in' || act === 'out') openMove(it, act);
    if (act === 'edit') openItemDialog(it);
    if (act === 'del') confirmDelete([it]);
    return;
  }
});

tbody.addEventListener('change', (e) => {
  if (e.target.classList.contains('row-check')) {
    const tr = e.target.closest('tr[data-id]');
    const id = tr.dataset.id;
    e.target.checked ? state.selected.add(id) : state.selected.delete(id);
    tr.classList.toggle('is-selected', e.target.checked);
    syncSelectAllHeader(items.filter(matches));
    renderBulkbar();
    // обновим состояние чекбокса группы без полного перерендера
    const groupTr = [...tbody.querySelectorAll('tr.group-row')].find((g) => {
      let n = tr.previousElementSibling;
      while (n && !n.classList.contains('group-row')) n = n.previousElementSibling;
      return n === g;
    });
  }
  if (e.target.classList.contains('group-check')) {
    const g = e.target.closest('tr.group-row').dataset.group;
    const list = items.filter((it) => it.group === g && matches(it));
    if (e.target.checked) list.forEach((it) => state.selected.add(it.id));
    else list.forEach((it) => state.selected.delete(it.id));
    renderTable();
  }
});

$('#selectAll').addEventListener('change', (e) => {
  const ids = JSON.parse(e.target.dataset.scope || '[]');
  if (e.target.checked) ids.forEach((id) => state.selected.add(id));
  else ids.forEach((id) => state.selected.delete(id));
  renderTable();
});

function renderBulkbar() {
  const chosen = items.filter((it) => state.selected.has(it.id));
  $('#bulkbar').hidden = chosen.length === 0;
  $('#bulkCount').textContent = chosen.length;
  $('#bulkSum').textContent = money(sumOf(chosen));
}

$('#bulkClear').addEventListener('click', () => { state.selected.clear(); renderTable(); });
$('#bulkDelete').addEventListener('click', () => confirmDelete(items.filter((it) => state.selected.has(it.id))));
$('#bulkExport').addEventListener('click', () => exportItems(items.filter((it) => state.selected.has(it.id)), 'vydelennye.csv'));
$('#bulkGroup').addEventListener('click', () => {
  const chosen = items.filter((it) => state.selected.has(it.id));
  if (!chosen.length) return;
  $('#groupSub').textContent = `Позиций к переносу: ${chosen.length}`;
  $('#dlgGroup').showModal();
});
$('#groupForm').addEventListener('submit', () => {
  const g = new FormData($('#groupForm')).get('group');
  const chosen = items.filter((it) => state.selected.has(it.id));
  snapshot();
  chosen.forEach((it) => { it.group = g; });
  addLog('group', '📂', 'Перенос между категориями', `${chosen.length} поз. → ${GROUPS[g]}`);
  state.selected.clear();
  save(); renderAll();
  toast(`Перенесено позиций: ${chosen.length}`, undo);
});

/* ============================================================
   СОРТИРОВКА (заголовки + выпадающий список)
   ============================================================ */
function buildSortOptions() {
  const sel = $('#sortSelect');
  sel.innerHTML = '';
  COLUMNS.forEach((name, i) => {
    [['asc', i === 0 ? 'А→Я' : '↑'], ['desc', i === 0 ? 'Я→А' : '↓']].forEach(([dir, arrow]) => {
      const opt = document.createElement('option');
      opt.value = i + ':' + dir;
      opt.textContent = `${name} ${arrow}`;
      sel.appendChild(opt);
    });
  });
}
function syncSortUI() {
  $('#sortSelect').value = state.sortCol + ':' + state.sortDir;
  $$('thead th', table).forEach((th) => th.removeAttribute('aria-sort'));
  const th = $$('thead th', table)[state.sortCol + 1];   // +1 — сдвиг из-за колонки чекбокса
  if (th) th.setAttribute('aria-sort', state.sortDir === 'asc' ? 'ascending' : 'descending');
}
function applySort(col, dir) { state.sortCol = col; state.sortDir = dir; syncSortUI(); resetPage(); renderTable(); }

$$('.th-btn', table).forEach((btn) => {
  btn.addEventListener('click', () => {
    const col = +btn.dataset.col;
    const dir = (state.sortCol === col && state.sortDir === 'asc') ? 'desc' : 'asc';
    applySort(col, dir);
  });
});
$('#sortSelect').addEventListener('change', (e) => {
  const [col, dir] = e.target.value.split(':');
  applySort(+col, dir);
});

/* ============================================================
   ФИЛЬТРЫ
   ============================================================ */
$('#search').addEventListener('input', (e) => { state.query = e.target.value; resetPage(); renderTable(); });

$$('.seg__btn').forEach((btn) => btn.addEventListener('click', () => setStatus(btn.dataset.status)));
function setStatus(status) {
  state.status = status;
  $$('.seg__btn').forEach((b) => b.classList.toggle('is-active', b.dataset.status === status));
  $$('.card').forEach((c) => c.classList.toggle('is-active', c.dataset.cardStatus === status));
  resetPage(); renderTable();
}

$('#groupFilter').addEventListener('change', (e) => { state.group = e.target.value; resetPage(); renderTable(); });
$('#supplierFilter').addEventListener('change', (e) => { state.supplier = e.target.value; resetPage(); renderTable(); });

function renderSupplierOptions() {
  const sel = $('#supplierFilter');
  const current = sel.value || 'all';
  const suppliers = [...new Set(items.map((it) => it.supplier))].sort((a, b) => a.localeCompare(b, 'ru'));
  sel.innerHTML = '<option value="all">Все поставщики</option>' + suppliers.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  sel.value = suppliers.includes(current) ? current : 'all';
  state.supplier = sel.value;
}

$$('.card[data-card-status]').forEach((card) => {
  card.addEventListener('click', () => {
    const s = card.dataset.cardStatus;
    if (s === 'none') return;
    if (s === 'reorder') { switchView('purchase'); return; }
    setStatus(state.status === s ? 'all' : s);
  });
});

$('#resetBtn').addEventListener('click', () => {
  state.query = ''; state.group = 'all'; state.supplier = 'all';
  state.collapsed.clear(); state.selected.clear();
  $('#search').value = ''; $('#groupFilter').value = 'all'; $('#supplierFilter').value = 'all';
  applySort(2, 'asc');
  setStatus('all');
  toast('Фильтры сброшены');
});

/* ============================================================
   ДИАЛОГ: ДОБАВИТЬ / ИЗМЕНИТЬ ПОЗИЦИЮ
   ============================================================ */
let editingId = null;

function openItemDialog(it) {
  editingId = it ? it.id : null;
  const f = $('#itemForm');
  f.reset();
  $('#itemError').hidden = true;
  $('#itemTitle').textContent = it ? 'Изменить позицию' : 'Новая позиция';
  $('#itemSubmit').textContent = it ? 'Сохранить' : 'Добавить';
  if (it) {
    f.name.value = it.name; f.supplier.value = it.supplier; f.group.value = it.group;
    f.pack.value = it.pack || ''; f.unit.value = it.unit;
    f.stock.value = it.stock; f.usage.value = it.usage; f.reorder.value = it.reorder; f.price.value = it.price;
  }
  updateItemPreview();
  $('#dlgItem').showModal();
  setTimeout(() => f.name.focus(), 50);
}

function updateItemPreview() {
  const f = $('#itemForm');
  const draft = { stock: +f.stock.value || 0, usage: +f.usage.value || 0, price: +f.price.value || 0 };
  const d = daysLeft(draft), st = statusOf(draft);
  $('#itemPreview').innerHTML =
    `Расчёт: хватит на <b>${draft.usage ? days(d) : '—'}</b> · на складе <b>${money(stockValue(draft))}</b> · статус ` +
    `<span class="status-dot status-dot--${st}"></span><span class="status-label status-label--${st}">${STATUS[st]}</span>`;
}
$('#itemForm').addEventListener('input', updateItemPreview);

$('#itemForm').addEventListener('submit', (e) => {
  const f = e.target;
  const data = Object.fromEntries(new FormData(f));
  const num = (v, max = 1e6) => Math.min(max, Math.max(0, +v || 0));
  const name = data.name.trim();

  const dup = items.some((it) => it.name.toLowerCase() === name.toLowerCase() && it.id !== editingId);
  if (dup) {
    e.preventDefault();
    $('#itemError').textContent = 'Позиция с таким названием уже есть.';
    $('#itemError').hidden = false;
    return;
  }

  snapshot();
  if (editingId) {
    const it = items.find((x) => x.id === editingId);
    Object.assign(it, {
      name, supplier: data.supplier.trim(), group: data.group, pack: data.pack.trim(), unit: data.unit.trim(),
      stock: num(data.stock), usage: num(data.usage), reorder: num(data.reorder), price: num(data.price, 1e7)
    });
    addLog('edit', '✎', 'Изменена позиция', it.name);
    toast(`Сохранено: ${it.name}`, undo);
  } else {
    const it = {
      id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name, supplier: data.supplier.trim(), group: data.group, pack: data.pack.trim(), unit: data.unit.trim(),
      stock: num(data.stock), usage: num(data.usage), reorder: num(data.reorder), price: num(data.price, 1e7)
    };
    items.push(it);
    addLog('add', '➕', 'Добавлена позиция', `${it.name} · ${qty(it.stock, it.unit)}`);
    toast(`Добавлено: ${it.name}`, undo);
  }
  save(); renderAll();
});

$('#addBtn').addEventListener('click', () => openItemDialog(null));

/* ============================================================
   ДИАЛОГ: ПРИЁМКА / СПИСАНИЕ
   ============================================================ */
let moveItem = null, moveKind = 'in';

function openMove(it, kind) {
  moveItem = it; moveKind = kind;
  const f = $('#moveForm');
  f.reset();
  $('#moveError').hidden = true;
  $('#moveTitle').textContent = kind === 'in' ? 'Приёмка на склад' : 'Списание со склада';
  $('#moveSub').textContent = `${it.name} · сейчас ${qty(it.stock, it.unit)}`;
  $('#moveLabel').textContent = kind === 'in' ? `Сколько приняли (${it.unit})` : `Сколько списали (${it.unit})`;
  /* max намеренно не завязан на текущий остаток: иначе браузер молча блокирует
     отправку нативной валидацией раньше, чем сработает наш обработчик, и
     дружелюбное русское сообщение об ошибке просто не успевает показаться.
     Проверку «нельзя списать больше остатка» делаем сами в submit ниже. */
  if (kind === 'in' && it.reorder > 0) f.qty.value = it.reorder;
  updateMovePreview();
  $('#dlgMove').showModal();
  setTimeout(() => f.qty.focus(), 50);
}

function updateMovePreview() {
  if (!moveItem) return;
  const v = +$('#moveForm').qty.value || 0;
  const next = moveKind === 'in' ? moveItem.stock + v : moveItem.stock - v;
  if (next < 0) { $('#movePreview').textContent = 'Нельзя списать больше, чем есть на складе.'; return; }
  const draft = { ...moveItem, stock: next };
  const st = statusOf(draft);
  $('#movePreview').innerHTML =
    `Станет: <b>${qty(next, moveItem.unit)}</b> · хватит на <b>${draft.usage ? days(daysLeft(draft)) : '—'}</b> · ` +
    `<span class="status-dot status-dot--${st}"></span><span class="status-label status-label--${st}">${STATUS[st]}</span>`;
}
$('#moveForm').addEventListener('input', updateMovePreview);

$('#moveForm').addEventListener('submit', (e) => {
  const f = e.target;
  const v = +f.qty.value || 0;
  const next = moveKind === 'in' ? moveItem.stock + v : moveItem.stock - v;

  if (v <= 0 || next < 0 || next > 1e6) {
    e.preventDefault();
    $('#moveError').textContent = v <= 0 ? 'Введите количество больше нуля.'
      : next < 0 ? 'Нельзя списать больше текущего остатка.' : 'Слишком большое количество — максимум 1 000 000.';
    $('#moveError').hidden = false;
    return;
  }

  snapshot();
  const before = moveItem.stock;
  moveItem.stock = +next.toFixed(2);
  const note = f.note.value.trim();
  const amount = v * moveItem.price;
  addLog(
    moveKind === 'in' ? 'receive' : 'writeoff',
    moveKind === 'in' ? '📥' : '📤',
    moveKind === 'in' ? 'Приёмка' : 'Списание',
    `${moveItem.name}: ${qty(before, moveItem.unit)} → ${qty(moveItem.stock, moveItem.unit)}${note ? ' · ' + note : ''}`,
    amount
  );
  save(); renderAll();
  toast(`${moveKind === 'in' ? 'Принято' : 'Списано'}: ${qty(v, moveItem.unit)}`, undo);
});

/* ============================================================
   ДИАЛОГ: ИНВЕНТАРИЗАЦИЯ (массовая сверка остатков)
   ============================================================ */
function openStocktake() {
  const box = $('#stocktakeList');
  box.innerHTML = '';
  Object.keys(GROUPS).forEach((g) => {
    const list = items.filter((it) => it.group === g);
    if (!list.length) return;
    const head = document.createElement('div');
    head.className = 'stocktake-group';
    head.textContent = GROUPS[g];
    box.appendChild(head);

    list.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'stocktake-row';
      row.dataset.id = it.id;
      row.innerHTML = `
        <span class="stocktake-row__name"><b>${esc(it.name)}</b><span>${esc(it.supplier)} · ${esc(it.unit)}</span></span>
        <span class="stocktake-row__now">было ${qty(it.stock, it.unit)}</span>
        <input type="number" step="0.1" min="0" max="1000000" value="${it.stock}" aria-label="Фактический остаток: ${esc(it.name)}">
        <span class="stocktake-row__delta"></span>`;
      box.appendChild(row);
    });
  });
  updateStocktakePreview();
  $('#dlgStocktake').showModal();
}

function updateStocktakePreview() {
  let changed = 0, deltaValue = 0;
  $$('.stocktake-row', $('#stocktakeList')).forEach((row) => {
    const it = items.find((x) => x.id === row.dataset.id);
    const input = $('input', row);
    const actual = Math.max(0, Math.min(1e6, +input.value || 0));
    const delta = +(actual - it.stock).toFixed(2);
    const badge = $('.stocktake-row__delta', row);
    if (Math.abs(delta) < 1e-9) { badge.textContent = ''; return; }
    changed++;
    deltaValue += delta * it.price;
    badge.textContent = (delta > 0 ? '+' : '') + nf1.format(delta) + ' ' + it.unit;
    badge.className = 'stocktake-row__delta ' + (delta > 0 ? 'stocktake-row__delta--up' : 'stocktake-row__delta--down');
  });
  $('#stocktakePreview').innerHTML = changed
    ? `Будет изменено позиций: <b>${changed}</b> · разница по стоимости: <b>${deltaValue >= 0 ? '+' : ''}${money(deltaValue)}</b>`
    : 'Изменений пока нет.';
}

$('#stocktakeBtn').addEventListener('click', openStocktake);
$('#stocktakeList').addEventListener('input', updateStocktakePreview);

$('#stocktakeForm').addEventListener('submit', () => {
  const changes = [];
  $$('.stocktake-row', $('#stocktakeList')).forEach((row) => {
    const it = items.find((x) => x.id === row.dataset.id);
    const actual = Math.max(0, Math.min(1e6, +$('input', row).value || 0));
    if (Math.abs(actual - it.stock) > 1e-9) changes.push({ it, before: it.stock, after: actual });
  });
  if (!changes.length) { toast('Изменений не обнаружено'); return; }

  snapshot();
  changes.forEach(({ it, before, after }) => {
    it.stock = after;
    const delta = +(after - before).toFixed(2);
    addLog('stocktake', '📋', 'Инвентаризация', `${it.name}: ${qty(before, it.unit)} → ${qty(after, it.unit)} (${delta > 0 ? '+' : ''}${nf1.format(delta)})`);
  });
  resetBaseline();
  save(); renderAll();
  toast(`Инвентаризация проведена: изменено позиций — ${changes.length}`, undo);
});

/* ============================================================
   ДИАЛОГ: УДАЛЕНИЕ / СБРОС ДАННЫХ
   ============================================================ */
let pendingDelete = [];

function confirmDelete(list) {
  if (!list.length) return;
  pendingDelete = list;
  $('#confirmOk').textContent = 'Удалить';
  $('#confirmOk').dataset.mode = 'delete';
  $('#confirmTitle').textContent = list.length === 1 ? 'Удалить позицию?' : 'Удалить позиции?';
  $('#confirmText').textContent = list.length === 1
    ? `«${list[0].name}» будет удалена из таблицы. Действие можно отменить.`
    : `Будет удалено позиций: ${list.length}. Действие можно отменить.`;
  $('#dlgConfirm').showModal();
}

function confirmDemoReset() {
  $('#confirmOk').textContent = 'Сбросить';
  $('#confirmOk').dataset.mode = 'reset';
  $('#confirmTitle').textContent = 'Вернуть демо-данные?';
  $('#confirmText').textContent = 'Все изменения и журнал операций будут сброшены к исходной таблице. Это тоже можно отменить.';
  $('#dlgConfirm').showModal();
}

$('#confirmOk').addEventListener('click', () => {
  snapshot();
  if ($('#confirmOk').dataset.mode === 'reset') {
    items = SEED.map((it) => ({ ...it }));
    log = [];
    state.selected.clear();
    localStorage.removeItem(STORE_BASELINE);
    save(); renderAll();
    $('#dlgConfirm').close();
    toast('Демо-данные восстановлены', undo);
    return;
  }
  const names = pendingDelete.map((it) => it.name);
  const ids = new Set(pendingDelete.map((it) => it.id));
  items = items.filter((it) => !ids.has(it.id));
  ids.forEach((id) => state.selected.delete(id));
  addLog('delete', '🗑', 'Удаление', names.join(', '));
  save(); renderAll();
  $('#dlgConfirm').close();
  toast(`Удалено позиций: ${names.length}`, undo);
});

$$('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

/* ============================================================
   ЭКСПОРТ CSV
   ============================================================ */
function downloadCSV(rows, filename) {
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
function exportItems(list, filename) {
  if (!list.length) return toast('Нечего выгружать');
  const head = ['Категория', 'Позиция', 'Поставщик', 'Остаток', 'Хватит на, дн', 'Расход/мес', 'Дозаказать', 'Цена', 'На складе', 'Статус'];
  const body = list.map((it) => [
    GROUPS[it.group], it.name, it.supplier, qty(it.stock, it.unit), daysLeft(it), qty(it.usage, it.unit),
    it.reorder > 0 ? qty(it.reorder, it.unit) : '—', money(it.price), money(stockValue(it)), STATUS[statusOf(it)]
  ]);
  downloadCSV([head, ...body], filename);
  toast(`Выгружено строк: ${body.length}`);
}
$('#exportBtn').addEventListener('click', () => exportItems(items.filter(matches), 'sklad.csv'));

/* ============================================================
   РАЗДЕЛ: ЗАКУПКИ
   ============================================================ */
const checked = new Set();
let purchaseTouched = false;
function buyList() { return items.filter((it) => it.reorder > 0); }

function renderPurchase() {
  const list = buyList().slice().sort((a, b) => daysLeft(a) - daysLeft(b));
  [...checked].forEach((id) => { if (!list.some((it) => it.id === id)) checked.delete(id); });
  if (!purchaseTouched) list.forEach((it) => checked.add(it.id));

  const box = $('#purchaseBody');
  box.innerHTML = '';
  if (!list.length) box.innerHTML = '<p class="empty">Дозаказ не нужен — все позиции в достатке.</p>';

  list.forEach((it) => {
    const st = statusOf(it);
    const row = document.createElement('div');
    row.className = 'buy-row';
    row.innerHTML = `
      <input type="checkbox" ${checked.has(it.id) ? 'checked' : ''} aria-label="${esc(it.name)}">
      ${itemIcon(it)}
      <span class="buy-row__name"><b>${esc(it.name)}</b><span>${esc(it.supplier)} · запаса на ${it.usage ? days(daysLeft(it)) : '—'}</span></span>
      <span class="buy-row__qty">${qty(it.reorder, it.unit)}</span>
      <span class="buy-row__sum">${money(it.reorder * it.price)}</span>
      <span class="status-dot status-dot--${st}"></span><span class="status-label status-label--${st}">${STATUS[st]}</span>`;
    $('input', row).addEventListener('change', (e) => {
      purchaseTouched = true;
      e.target.checked ? checked.add(it.id) : checked.delete(it.id);
      updatePurchaseTotal();
    });
    box.appendChild(row);
  });
  updatePurchaseTotal();
}

function updatePurchaseTotal() {
  const chosen = buyList().filter((it) => checked.has(it.id));
  $('#purchaseTotal').textContent = money(chosen.reduce((s, it) => s + it.reorder * it.price, 0));
  $('#purchaseExport').disabled = chosen.length === 0;
  $('#purchaseReceive').disabled = chosen.length === 0;
  $('#purchaseAll').textContent = chosen.length === buyList().length && buyList().length ? 'Снять все' : 'Отметить все';
  $('#navPurchaseCount').textContent = buyList().length;
}

$('#purchaseAll').addEventListener('click', () => {
  const all = buyList();
  const allOn = checked.size === all.length && all.length > 0;
  purchaseTouched = true;
  checked.clear();
  if (!allOn) all.forEach((it) => checked.add(it.id));
  renderPurchase();
});

$('#purchaseExport').addEventListener('click', () => {
  const chosen = buyList().filter((it) => checked.has(it.id));
  if (!chosen.length) return toast('Не выбрано ни одной позиции');
  const head = ['Позиция', 'Поставщик', 'Дозаказать', 'Цена', 'Сумма'];
  const body = chosen.map((it) => [it.name, it.supplier, qty(it.reorder, it.unit), money(it.price), money(it.reorder * it.price)]);
  const total = chosen.reduce((s, it) => s + it.reorder * it.price, 0);
  downloadCSV([head, ...body, ['', '', '', 'ИТОГО', money(total)]], 'zayavka.csv');
  toast(`Заявка на ${money(total)} сохранена`);
});

$('#purchaseReceive').addEventListener('click', () => {
  const chosen = buyList().filter((it) => checked.has(it.id));
  if (!chosen.length) return;
  snapshot();
  chosen.forEach((it) => {
    const before = it.stock;
    it.stock = +(it.stock + it.reorder).toFixed(2);
    addLog('receive', '📥', 'Приёмка по заявке', `${it.name}: ${qty(before, it.unit)} → ${qty(it.stock, it.unit)}`, it.reorder * it.price);
  });
  checked.clear();
  save(); renderAll();
  toast(`Оприходовано позиций: ${chosen.length}`, undo);
});

/* ============================================================
   РАЗДЕЛ: ПОСТАВЩИКИ
   ============================================================ */
function renderSuppliers() {
  const map = new Map();
  items.forEach((it) => {
    if (!map.has(it.supplier)) map.set(it.supplier, { count: 0, value: 0, reorder: 0, danger: 0 });
    const s = map.get(it.supplier);
    s.count++; s.value += stockValue(it); s.reorder += it.reorder * it.price;
    if (statusOf(it) === 'danger') s.danger++;
  });
  const box = $('#suppliersBody');
  box.innerHTML = '';
  if (!map.size) { box.innerHTML = '<p class="empty">Нет позиций.</p>'; return; }
  const grid = document.createElement('div');
  grid.className = 'sup-grid';
  [...map.entries()].sort((a, b) => b[1].value - a[1].value).forEach(([name, s]) => {
    const card = document.createElement('button');
    card.className = 'sup-card';
    card.innerHTML = `
      <span class="sup-card__name">${esc(name)}</span>
      <span class="sup-card__row"><span>Позиций</span><b>${s.count}</b></span>
      <span class="sup-card__row"><span>Стоимость запаса</span><b>${money(s.value)}</b></span>
      <span class="sup-card__row"><span>К дозаказу</span><b>${money(s.reorder)}</b></span>
      <span class="sup-card__row"><span>Критичных</span><b style="color:${s.danger ? 'var(--danger)' : 'inherit'}">${s.danger}</b></span>`;
    card.addEventListener('click', () => {
      switchView('stock'); setStatus('all');
      state.group = 'all'; $('#groupFilter').value = 'all';
      state.supplier = name; renderSupplierOptions(); $('#supplierFilter').value = name;
      state.query = ''; $('#search').value = '';
      resetPage(); renderTable();
      toast(`Показаны позиции: ${name}`);
    });
    grid.appendChild(card);
  });
  box.appendChild(grid);
}

/* ============================================================
   РАЗДЕЛ: АНАЛИТИКА
   ============================================================ */
function renderAnalytics() {
  const box = $('#analyticsBody');
  if (!items.length) { box.innerHTML = '<p class="empty">Нет данных.</p>'; return; }

  const total = sumOf(items);
  const reorder = items.reduce((s, it) => s + it.reorder * it.price, 0);
  const avgDays = Math.round(items.reduce((s, it) => s + Math.min(daysLeft(it), 365), 0) / items.length);
  const danger = items.filter((it) => statusOf(it) === 'danger').length;

  const byStatus = ['danger', 'warn', 'ok'].map((st) => ({ st, label: STATUS[st], value: sumOf(items.filter((it) => statusOf(it) === st)) }));
  const byGroup = Object.keys(GROUPS).map((g) => ({ label: GROUPS[g], value: sumOf(items.filter((it) => it.group === g)) })).filter((g) => g.value > 0);
  const top = items.slice().sort((a, b) => stockValue(b) - stockValue(a)).slice(0, 5);
  const maxTop = stockValue(top[0]) || 1;

  const bar = (label, value, base, mod = '') => `
    <div class="bar"><div class="bar__top"><span>${esc(label)}</span><b>${money(value)}</b></div>
    <div class="bar__track"><div class="bar__fill ${mod}" style="width:${Math.max(2, value / base * 100).toFixed(1)}%"></div></div></div>`;

  box.innerHTML = `
    <div class="stat-row">
      <div class="stat-box"><div class="stat-box__label">Стоимость запасов</div><div class="stat-box__value">${money(total)}</div></div>
      <div class="stat-box"><div class="stat-box__label">Нужен дозаказ на</div><div class="stat-box__value">${money(reorder)}</div></div>
      <div class="stat-box"><div class="stat-box__label">Средний запас</div><div class="stat-box__value">${days(avgDays)}</div></div>
      <div class="stat-box"><div class="stat-box__label">Критичных позиций</div><div class="stat-box__value" style="color:var(--danger)">${danger}</div></div>
    </div>
    <p class="chart-title">Стоимость запаса по статусам</p>
    ${byStatus.map((b) => bar(b.label, b.value, total || 1, 'bar__fill--' + b.st)).join('')}
    <p class="chart-title" style="margin-top:26px">По категориям</p>
    ${byGroup.map((g) => bar(g.label, g.value, total || 1)).join('')}
    <p class="chart-title" style="margin-top:26px">Топ-5 позиций по стоимости остатка</p>
    ${top.map((it) => bar(it.name, stockValue(it), maxTop)).join('')}`;
}

/* ============================================================
   РАЗДЕЛ: ИСТОРИЯ
   ============================================================ */
function renderHistory() {
  const box = $('#historyBody');
  $('#historyTotal').textContent = log.length;
  $('#navHistoryCount').textContent = log.length;
  $('#historyClear').disabled = log.length === 0;
  $('#historyExport').disabled = log.length === 0;
  if (!log.length) { box.innerHTML = '<p class="empty">Пока пусто. Проведите приёмку, списание или инвентаризацию — операция появится здесь.</p>'; return; }
  box.innerHTML = '<ul class="log">' + log.map((e) => `
    <li><span class="log__icon">${e.icon}</span>
    <span class="log__body"><b>${esc(e.title)}</b><span>${esc(e.note)}</span></span>
    <span class="log__time">${fmtTime(e.time)}</span></li>`).join('') + '</ul>';
}
function fmtTime(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}
function fmtRelative(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'только что';
  if (min < 60) return plural(min, 'минуту', 'минуты', 'минут') + ' назад';
  const h = Math.floor(min / 60);
  if (h < 24) return plural(h, 'час', 'часа', 'часов') + ' назад';
  return fmtTime(iso);
}

$('#historyClear').addEventListener('click', () => { snapshot(); log = []; save(); renderAll(); toast('Журнал очищен', undo); });
$('#historyExport').addEventListener('click', () => {
  if (!log.length) return;
  downloadCSV([['Время', 'Операция', 'Детали'], ...log.map((e) => [fmtTime(e.time), e.title, e.note])], 'istoriya.csv');
  toast(`Выгружено записей: ${log.length}`);
});

/* ============================================================
   ПЕРЕКЛЮЧЕНИЕ РАЗДЕЛОВ
   ============================================================ */
const VIEW_META = {
  stock:     ['Закупки / Склад', 'Склад'],
  purchase:  ['Закупки / Заявка на дозаказ', 'Закупки'],
  suppliers: ['Закупки / Поставщики', 'Поставщики'],
  analytics: ['Аналитика / Запасы', 'Аналитика запасов'],
  history:   ['Аналитика / История', 'История операций']
};
const VIEW_KEYS = Object.keys(VIEW_META);

function switchView(name) {
  if (!VIEW_META[name]) name = 'stock';
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === 'view-' + name));
  $$('.nav__item').forEach((b) => b.classList.toggle('is-active', b.dataset.view === name));
  if (location.hash.slice(1) !== name) history.replaceState(null, '', '#' + name);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$$('.nav__item').forEach((btn) => btn.addEventListener('click', () => switchView(btn.dataset.view)));
window.addEventListener('hashchange', () => switchView(location.hash.slice(1)));

/* ============================================================
   УВЕДОМЛЕНИЯ / ПОПОВЕРЫ
   ============================================================ */
function renderBell() {
  const crit = items.filter((it) => statusOf(it) !== 'ok').sort((a, b) => daysLeft(a) - daysLeft(b));
  const dot = $('#bellCount');
  dot.textContent = crit.length; dot.hidden = crit.length === 0;
  const list = $('#bellList');
  list.innerHTML = '';
  if (!crit.length) { list.innerHTML = '<li style="padding:14px;color:var(--text-mute);font-size:13px">Все позиции в норме 👌</li>'; return; }
  crit.forEach((it) => {
    const st = statusOf(it);
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.className = 'popover__btn';
    btn.innerHTML = `<span>${esc(it.name)}</span><b class="status-label status-label--${st}">${days(daysLeft(it))}</b>`;
    btn.addEventListener('click', () => {
      closePopovers();
      switchView('stock'); setStatus('all');
      state.group = 'all'; $('#groupFilter').value = 'all';
      state.supplier = 'all'; renderSupplierOptions();
      state.query = it.name; $('#search').value = it.name;
      resetPage(); renderTable();
    });
    li.appendChild(btn);
    list.appendChild(li);
  });
}

function closePopovers() {
  $('#bellPopover').hidden = true;  $('#bellBtn').setAttribute('aria-expanded', 'false');
  $('#profilePopover').hidden = true; $('#profileBtn').setAttribute('aria-expanded', 'false');
}
function togglePopover(btnId, popId) {
  const pop = $(popId), btn = $(btnId);
  const willOpen = pop.hidden;
  closePopovers();
  pop.hidden = !willOpen;
  btn.setAttribute('aria-expanded', String(willOpen));
}
$('#bellBtn').addEventListener('click', (e) => { e.stopPropagation(); togglePopover('#bellBtn', '#bellPopover'); });
$('#profileBtn').addEventListener('click', (e) => { e.stopPropagation(); togglePopover('#profileBtn', '#profilePopover'); });
document.addEventListener('click', (e) => { if (!e.target.closest('.pop-wrap')) closePopovers(); });

$('#menuTheme').addEventListener('click', () => $('#themeBtn').click());
$('#menuReset').addEventListener('click', () => { closePopovers(); switchView('stock'); $('#resetBtn').click(); });
$('#menuDemo').addEventListener('click', () => { closePopovers(); switchView('history'); confirmDemoReset(); });
$('#menuHelp').addEventListener('click', () => { closePopovers(); $('#dlgHelp').showModal(); });

/* ============================================================
   ТЕМА: авто → светлая → тёмная (влияет только на контент, не на сайдбар)
   ============================================================ */
const mq = window.matchMedia('(prefers-color-scheme: dark)');
let themeMode = localStorage.getItem(STORE_THEME) || 'auto';

function applyTheme() {
  const dark = themeMode === 'dark' || (themeMode === 'auto' && mq.matches);
  if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
  const label = { auto: 'Авто', light: 'Светлая', dark: 'Тёмная' }[themeMode];
  $('#themeBtn').textContent = themeMode === 'auto' ? '🌗' : (themeMode === 'dark' ? '☀️' : '🌙');
  $('#themeBtn').title = 'Тема: ' + label.toLowerCase();
  $('#menuThemeVal').textContent = label;
}
$('#themeBtn').addEventListener('click', () => {
  themeMode = { auto: 'light', light: 'dark', dark: 'auto' }[themeMode];
  localStorage.setItem(STORE_THEME, themeMode);
  applyTheme();
  toast('Тема: ' + { auto: 'авто', light: 'светлая', dark: 'тёмная' }[themeMode]);
});
mq.addEventListener('change', () => { if (themeMode === 'auto') applyTheme(); });

/* ============================================================
   ЦВЕТ АКЦЕНТА (кастомная тема): пользователь выбирает один цвет,
   из него считаем акцент и тёмную палитру сайдбара по HSL.
   ============================================================ */
const STORE_ACCENT = 'wepro-accent';
const ACCENT_PROPS = ['--brand', '--brand-hover', '--brand-ink', '--sb-bg', '--sb-bg-hi', '--sb-active', '--sb-line', '--sb-text', '--sb-text-hi', '--sb-text-dim'];

function hexToHsl(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0; const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h * 360, s * 100, l * 100];
}
function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x) => Math.round(255 * Math.max(0, Math.min(1, x))).toString(16).padStart(2, '0');
  return '#' + to(f(0)) + to(f(8)) + to(f(4));
}
function relLuminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}

function applyAccent(hex) {
  const [h, sRaw] = hexToHsl(hex);
  const s = Math.max(45, Math.min(85, sRaw));
  const brand = hslToHex(h, s, 50);
  const vals = {
    '--brand': brand,
    '--brand-hover': hslToHex(h, s, 42),
    '--brand-ink': relLuminance(brand) > 0.45 ? '#0B120E' : '#FFFFFF',
    '--sb-bg': hslToHex(h, Math.min(34, sRaw), 7),
    '--sb-bg-hi': hslToHex(h, Math.min(34, sRaw), 11),
    '--sb-active': hslToHex(h, Math.min(34, sRaw), 15),
    '--sb-line': hslToHex(h, Math.min(26, sRaw), 19),
    '--sb-text': hslToHex(h, 10, 68),
    '--sb-text-hi': hslToHex(h, 12, 94),
    '--sb-text-dim': hslToHex(h, 10, 42)
  };
  Object.entries(vals).forEach(([k, v]) => document.documentElement.style.setProperty(k, v));
}

function clearAccent() {
  ACCENT_PROPS.forEach((p) => document.documentElement.style.removeProperty(p));
}

function setAccentActive(hex) {
  $$('.swatch[data-color]').forEach((s) => s.classList.toggle('is-active', s.dataset.color.toLowerCase() === (hex || '').toLowerCase()));
  $('#accentCustom').value = hex || '#22C55E';
}

function initAccent() {
  const saved = localStorage.getItem(STORE_ACCENT);
  if (saved) { applyAccent(saved); setAccentActive(saved); }

  $$('.swatch[data-color]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.dataset.color;
      if (hex.toLowerCase() === '#22c55e') { clearAccent(); localStorage.removeItem(STORE_ACCENT); }
      else { applyAccent(hex); localStorage.setItem(STORE_ACCENT, hex); }
      setAccentActive(hex);
      toast('Цвет акцента изменён');
    });
  });

  $('#accentCustom').addEventListener('input', (e) => {
    const hex = e.target.value;
    applyAccent(hex);
    localStorage.setItem(STORE_ACCENT, hex);
    setAccentActive(hex);
  });
}

/* ============================================================
   ТОСТ
   ============================================================ */
let toastTimer;
function toast(text, action) {
  const el = $('#toast');
  $('#toastText').textContent = text;
  const btn = $('#toastAction');
  btn.hidden = !action;
  btn.onclick = action ? () => { hideToast(); action(); } : null;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('is-visible'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 5000 : 2400);
}
function hideToast() {
  const el = $('#toast');
  el.classList.remove('is-visible');
  clearTimeout(toastTimer);
  setTimeout(() => { el.hidden = true; }, 200);
}

/* ============================================================
   ГОРЯЧИЕ КЛАВИШИ
   ============================================================ */
document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
  const inDialog = !!document.querySelector('dialog[open]');

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
  if (inDialog) return;

  if (e.key === '/' && !typing) { e.preventDefault(); switchView('stock'); $('#search').focus(); return; }
  if (e.key === '?') { e.preventDefault(); $('#dlgHelp').showModal(); return; }
  if (typing) {
    if (e.key === 'Escape' && document.activeElement === $('#search')) { $('#search').value = ''; state.query = ''; resetPage(); renderTable(); $('#search').blur(); }
    return;
  }
  if (e.key === 'Escape') { closePopovers(); return; }
  if (e.key.toLowerCase() === 'n') { e.preventDefault(); switchView('stock'); openItemDialog(null); return; }
  if (e.key.toLowerCase() === 't') { $('#themeBtn').click(); return; }
  if (/^[1-5]$/.test(e.key)) switchView(VIEW_KEYS[+e.key - 1]);
});

/* ============================================================
   ОБЩАЯ ПЕРЕРИСОВКА + СТАРТ
   ============================================================ */
function renderAll() {
  renderSupplierOptions();
  renderTable();
  renderCards();
  renderBell();
  renderPurchase();
  renderSuppliers();
  renderAnalytics();
  renderHistory();
  renderSidebarFoot();
}

function renderCards() {
  const total = items.length;
  const dangerN = items.filter((it) => statusOf(it) === 'danger').length;
  const warnN = items.filter((it) => statusOf(it) === 'warn').length;
  const reorderN = buyList().length;
  const sum = sumOf(items);
  const baseline = loadBaseline();
  const trendPct = baseline ? ((sum - baseline) / baseline * 100) : 0;

  $('#statSum').textContent = money(sum);
  $('#statTrend').textContent = Math.abs(trendPct) < 0.05
    ? 'без изменений с последней инвентаризации'
    : `${trendPct > 0 ? '▲' : '▼'} ${Math.abs(trendPct).toFixed(1)}% с последней инвентаризации`;

  $('#statTotal').textContent = total;
  $('#statReorder').textContent = reorderN;
  $('#statReorderHint').innerHTML = `<span class="status-dot status-dot--danger"></span>${dangerN} критично · <span class="status-dot status-dot--warn"></span>${warnN} заканчивается`;

  $('#statBuyMonth').textContent = money(monthSum('receive'));
  $('#statOutMonth').textContent = money(monthSum('writeoff'));

  $('#segAll').textContent = total;
  $('#segWarn').textContent = warnN;
  $('#segDanger').textContent = dangerN;

  $('#navStockCount').textContent = dangerN + warnN;
  $('#stockSub').textContent = `${plural(total, 'позиция', 'позиции', 'позиций')} · данные обновлены ${lastSavedLabel()}`;
}

function lastSavedLabel() {
  return log.length ? fmtRelative(log[0].time) : 'при загрузке страницы';
}

function renderSidebarFoot() {
  $('#lastChangeTime').textContent = log.length ? `${log[0].title} · ${fmtRelative(log[0].time)}` : 'Изменений ещё не было';
  $('#lastChangeHint').textContent = `Всего операций: ${log.length}`;
}

function init() {
  buildSortOptions();
  syncSortUI();
  applyTheme();
  initAccent();
  renderAll();
  if (location.hash) switchView(location.hash.slice(1));
}
init();
