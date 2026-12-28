/**
 * TroubleshooterUsers.js — video-trouble-shooter.skyeng.ru: подписи (У)/(П) и имя рядом с ID пользователей.
 * Данные берутся из CRM через crmRequest (content.js). Функции addusersinfo, waitForUserBadges
 * и tagBrowserBars используют соседние файлы Troubleshooter*.js: у них общая область видимости.
 */

// ============================================================
// Troubleshooter: подписи (У)/(П) рядом с ID пользователей
// ============================================================

// id → { nameofuser, flagusertype }. Map сохраняет порядок вставки,
// поэтому при переполнении удаляем самую старую запись.
const processedUserIds = new Map();
const PROCESSED_CACHE_MAX = 500;

// Запросы «в полёте»: 10 ячеек с одним ID = один запрос к CRM, а не десять
const pendingUserRequests = new Map();

// Неудачные запросы не повторяем чаще раза в 30 с (иначе при разлогине
// в CRM каждое изменение страницы отправляло бы новую пачку запросов)
// id → { at, message, count }: причину храним, чтобы показывать её до следующей попытки.
const failedUserRequests = new Map();
const FAILED_RETRY_MS = 30000;
const AUTO_RETRY_MAX = 10; // сами повторяем около 5 минут, дальше — только вместе с изменениями страницы
let failedRetryTimer = 0;

const ID_RE = /^\d+$/;

// Inter лежит в расширении (Fonts/*.woff2, OFL): шрифт не зависит от того,
// установлен ли он в системе и доступен ли Google Fonts. @font-face обязан быть
// в документе страницы — внутри shadow DOM он не работает, зато объявленный
// здесь шрифт доступен и окну диагностики (оно лежит в shadow).
const INTER_STYLE_ID = 'chmaf-ts-inter-font';

function ensureInterFont() {
  if (document.getElementById(INTER_STYLE_ID)) return;
  let fontUrl;
  try {
    fontUrl = (file) => chrome.runtime.getURL(`Fonts/${file}`);
    fontUrl('Inter-latin.woff2');
  } catch (e) {
    return; // контекст расширения недоступен — остаются системные шрифты
  }
  const style = document.createElement('style');
  style.id = INTER_STYLE_ID;
  style.textContent = `
    @font-face {
      font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap;
      src: url('${fontUrl('Inter-cyrillic.woff2')}') format('woff2');
      unicode-range: U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116;
    }
    @font-face {
      font-family: 'Inter'; font-style: normal; font-weight: 100 900; font-display: swap;
      src: url('${fontUrl('Inter-latin.woff2')}') format('woff2');
      unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}
ensureInterFont();
const BADGE_CLASS = 'chmaf-usertype-badge';

const USER_FIELD_SOURCES = [
  { selector: '.p-10.w-85', type: 'topline' },            // верхние строки с id
  { selector: '.cdk-header-cell', type: 'other' },        // id в столбцах
  { selector: '.mat-option-text', type: 'other' },        // id в выпадающих списках
  { selector: '[id^="mat-input-"]', type: 'input' }       // окно с id в статистике
];

const USER_TYPE_STYLES = {
  student: { text: '(У)', label: 'Ученик', color: '#DC143C' },
  teacher: { text: '(П)', label: 'Преподаватель', color: '#1E90FF' },
  parent: { text: '(Р)', label: 'Родитель', color: '#E67E00' }
};

// Бейдж роли у поля ввода: value поля НЕ трогаем (иначе «11030045(У)»
// уходило в фильтры страницы). Пилюля живёт в обёртке поля справа.
// Troubleshooter грузится без CSS — стили инжектим из самого JS.
const INPUT_BADGE_CLASS = 'chmaf-usertype-input-badge';
const INPUT_BADGE_STYLE_ID = 'chmaf-ts-input-badge-style';

function ensureInputBadgeStyle() {
  if (document.getElementById(INPUT_BADGE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = INPUT_BADGE_STYLE_ID;
  style.textContent = `
    .${INPUT_BADGE_CLASS} {
      position: absolute;
      right: 6px;
      top: 50%;
      transform: translateY(-50%);
      z-index: 1;
      pointer-events: none; /* клики и ввод проходят сквозь бейдж */
      user-select: none;
      white-space: nowrap;
      padding: 0 8px;
      border-radius: 999px;
      font: 600 10.5px/1.7 "Inter", -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
      letter-spacing: .02em;
      color: var(--chmaf-badge-color, #8a94a6);
      background: #ffffff;
      border: 1px solid var(--chmaf-badge-color, #8a94a6);
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

/** Обёртка, внутри которой позиционируется бейдж (не сам input — он void-элемент).
 *  Берём ближайшую обёртку (infix поля): её высота совпадает с высотой input. */
function inputBadgeWrapper(input) {
  return input.parentElement;
}

function removeInputBadge(input) {
  const wrapper = inputBadgeWrapper(input);
  if (wrapper) {
    for (const old of wrapper.querySelectorAll(`.${INPUT_BADGE_CLASS}`)) old.remove();
  }
  if ('chmafPad' in input.dataset) {
    input.style.paddingRight = input.dataset.chmafPad;
    delete input.dataset.chmafPad;
  }
}

/** Компактная пилюля «Ученик»/«Преподаватель» справа внутри обёртки поля.
 *  Повторные вызовы не плодят дубли: старый бейдж этого поля снимается. */
function setInputBadge(input, info) {
  const typeStyle = USER_TYPE_STYLES[info.flagusertype];
  const wrapper = inputBadgeWrapper(input);
  if (!typeStyle || !wrapper) return;
  ensureInputBadgeStyle();
  removeInputBadge(input);

  if (getComputedStyle(wrapper).position === 'static') wrapper.style.position = 'relative';

  const badge = document.createElement('span');
  badge.className = `${BADGE_CLASS} ${INPUT_BADGE_CLASS}`;
  badge.textContent = typeStyle.text.slice(1, -1); // «П»: длинное слово закрывало последние цифры ID
  badge.title = typeStyle.label;
  badge.style.setProperty('--chmaf-badge-color', typeStyle.color);
  wrapper.appendChild(badge);

  // Вводимый текст не заходит под пилюлю; исходный padding восстанавливается при снятии
  if (!('chmafPad' in input.dataset)) input.dataset.chmafPad = input.style.paddingRight;
  input.style.paddingRight = `${badge.offsetWidth + 14}px`;
}

/** Текст элемента без нашей подписи. textContent вместо innerText:
 *  innerText заставляет браузер пересчитывать вёрстку на каждом вызове. */
function ownIdText(element) {
  let text = '';
  for (const node of element.childNodes) {
    if (node.nodeType === Node.ELEMENT_NODE && node.classList.contains(BADGE_CLASS)) continue;
    text += node.textContent;
  }
  return text.trim();
}

function tagBrowserBars() {
  for (const bar of document.querySelectorAll('.browser, [dstooltip].browser, .mw-browser-line [dstooltip]')) {
    // Свой прежний класс не учитываем: Angular может отдать ту же полоску другому браузеру
    const own = (bar.getAttribute('class') || '').replace(/chmaf-browser-\w+/g, '');
    const text = `${bar.textContent || ''} ${bar.getAttribute('dstooltip') || ''} ${own}`.toLowerCase();
    const name = text.includes('safari') ? 'safari'
      : text.includes('chrome') ? 'chrome'
        : /yandex|\bya\b/.test(text) ? 'yandex'
          : text.includes('firefox') ? 'firefox' : '';
    for (const key of ['safari', 'chrome', 'yandex', 'firefox']) {
      const on = key === name;
      if (bar.classList.contains(`chmaf-browser-${key}`) !== on) bar.classList.toggle(`chmaf-browser-${key}`, on);
    }
  }
}

function addusersinfo() {
  for (const { selector, type } of USER_FIELD_SOURCES) {
    for (const element of document.querySelectorAll(selector)) {
      processUserElement(element, type);
    }
  }
  tagBrowserBars();
}

function processUserElement(element, type) {
  const userid = type === 'input' ? element.value.trim() : ownIdText(element);
  if (!ID_RE.test(userid)) {
    // Поле очистили или редактируют: снимаем бейдж, само значение не трогаем
    if (type === 'input' && element.dataset.chmafUid) {
      removeInputBadge(element);
      delete element.dataset.chmafUid;
    }
    // Вместо ID в ячейке теперь обычный текст — подпись прежнего человека не нужна
    if (type !== 'input' && element.hasAttribute('info-added')) {
      for (const old of element.querySelectorAll(`:scope > .${BADGE_CLASS}`)) old.remove();
      delete element.dataset.chmafUid;
      element.removeAttribute('info-added');
    }
    return;
  }

  // Уже подписан этим же ID — ничего не делаем
  if (element.dataset.chmafUid === userid) return;

  // Angular переиспользует узлы: в ячейке мог смениться ID, старую подпись убираем
  for (const old of element.querySelectorAll(`:scope > .${BADGE_CLASS}`)) old.remove();
  if (type === 'input') removeInputBadge(element); // бейдж поля лежит в обёртке, не внутри input

  element.dataset.chmafUid = userid;
  element.setAttribute('info-added', 'true'); // по этому атрибуту диагностика ищет участников

  getUserInfo(userid)
    .then((info) => {
      if (element.dataset.chmafUid === userid) addinginfo(element, userid, type, info);
    })
    .catch((error) => {
      if (element.dataset.chmafUid !== userid) return;
      // Сбрасываем отметку, чтобы после паузы попробовать ещё раз
      delete element.dataset.chmafUid;
      if (type !== 'input') addErrorBadge(element, error, userid);
      scheduleFailedRetry(userid);
    });
}

const canAutoRetry = (userid) => (failedUserRequests.get(userid)?.count || 0) < AUTO_RETRY_MAX;

/** Один таймер на все неудачные ID: повторяем, даже если страница больше не меняется. */
function scheduleFailedRetry(userid) {
  if (failedRetryTimer || !canAutoRetry(userid)) return;
  const left = (failedUserRequests.get(userid)?.at || 0) + FAILED_RETRY_MS - Date.now();
  const run = () => {
    // Вкладка в фоне — CRM не тревожим, дождёмся возвращения
    if (document.hidden) {
      document.addEventListener('visibilitychange', run, { once: true });
      return;
    }
    failedRetryTimer = 0;
    addusersinfo();
  };
  failedRetryTimer = setTimeout(run, Math.max(left, 0) + 50);
}

/** Данные пользователя из CRM: кэш → запрос в полёте → новый запрос. */
function getUserInfo(userid) {
  const cached = processedUserIds.get(userid);
  if (cached) return Promise.resolve(cached);

  const pending = pendingUserRequests.get(userid);
  if (pending) return pending;

  const failed = failedUserRequests.get(userid);
  if (failed && Date.now() - failed.at < FAILED_RETRY_MS) {
    return Promise.reject(new Error(failed.message));
  }

  const request = crmRequest(`https://backend.skyeng.ru/api/persons/${userid}?crm2=true&debugParam=person-page`, { method: 'GET' })
    .then((text) => {
      let data;
      try {
        data = JSON.parse(text)?.data;
      } catch (e) {
        throw new Error('CRM вернула не JSON (возможно, нужно войти в CRM)');
      }
      if (!data) throw new Error('в ответе CRM нет данных пользователя');

      const info = {
        nameofuser: [data.name, data.surname].filter(Boolean).join(' '),
        flagusertype: data.type
      };

      if (processedUserIds.size >= PROCESSED_CACHE_MAX) {
        processedUserIds.delete(processedUserIds.keys().next().value);
      }
      processedUserIds.set(userid, info);
      failedUserRequests.delete(userid);
      return info;
    })
    .catch((error) => {
      failedUserRequests.set(userid, {
        at: Date.now(),
        message: error.message,
        count: (failedUserRequests.get(userid)?.count || 0) + 1
      });
      console.warn(`[CRMHelper:TS] Не удалось получить данные пользователя ${userid}:`, error.message);
      throw error;
    })
    .finally(() => pendingUserRequests.delete(userid));

  pendingUserRequests.set(userid, request);
  return request;
}

/** Ждёт ответы CRM по уже найденным ID (нужно диагностике, чтобы роли были известны). */
function waitForUserBadges(timeoutMs = 3000) {
  if (!pendingUserRequests.size) return Promise.resolve();
  return Promise.race([
    Promise.allSettled([...pendingUserRequests.values()]),
    new Promise((resolve) => setTimeout(resolve, timeoutMs))
  ]);
}

function makeBadge(text, color, title) {
  const span = document.createElement('span');
  span.className = BADGE_CLASS;
  span.style.color = color;
  span.style.fontWeight = '600';
  span.textContent = text;
  if (title) span.title = title;
  return span;
}

/** Вместо alert() на каждую ячейку — тихий серый «(?)» с причиной в подсказке. */
function addErrorBadge(element, error, userid) {
  if (element.querySelector(`:scope > .${BADGE_CLASS}`)) return;
  element.appendChild(makeBadge('(?)', '#8a94a6',
    `Не удалось получить данные из CRM: ${error?.message || error}. ${canAutoRetry(userid) ? 'Повтор через 30 с.' : 'Обновите страницу.'}`));
}

const COPY_ICONS = {
  ok: ['Скопировано', '#2e9e5b', 'M3 8.5l3.2 3.2L13 4.8'],
  fail: ['Не удалось скопировать', '#DC143C', 'M4 4l8 8M12 4l-8 8']
};
const copyIconTimers = new WeakMap();

/** На секунду меняем подпись роли на галочку или крестик. */
function showCopyResult(element, result) {
  const badge = element.querySelector(`:scope > .${BADGE_CLASS}`);
  if (!badge) return;
  const [label, color, path] = COPY_ICONS[result];
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [name, value] of Object.entries({
    viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: color, 'stroke-width': 2.2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', role: 'img', 'aria-label': label
  })) svg.setAttribute(name, value);
  svg.style.cssText = 'vertical-align:-2px;margin-left:3px';
  const line = document.createElementNS(NS, 'path');
  line.setAttribute('d', path);
  svg.appendChild(line);

  // Повторный клик, пока видна иконка: исходную подпись помним с первого раза
  const running = copyIconTimers.get(badge);
  const text = running ? running.text : badge.textContent;
  clearTimeout(running?.timer);
  badge.replaceChildren(svg);
  copyIconTimers.set(badge, {
    text,
    timer: setTimeout(() => { badge.textContent = text; copyIconTimers.delete(badge); }, 1200)
  });
}

async function copyUserId(element, id) {
  try {
    await navigator.clipboard.writeText(id);
    showCopyResult(element, 'ok');
  } catch (e) {
    showCopyResult(element, 'fail');
  }
}

function addinginfo(pageelement, userid, elemtype, info = processedUserIds.get(userid)) {
  if (!info) return;
  const { text, color } = USER_TYPE_STYLES[info.flagusertype] || { text: '', color: '' };

  if (elemtype === 'input') {
    // Роль показываем бейджем рядом с полем; value остаётся чистым числом,
    // поэтому фильтры страницы не портятся. От повторной обработки поле
    // защищает отметка dataset.chmafUid в processUserElement.
    if (text) setInputBadge(pageelement, info);
    return;
  }

  if (!text) return;

  const title = [info.flagusertype === 'parent' && USER_TYPE_STYLES.parent.label, elemtype === 'topline' && info.nameofuser];
  const span = makeBadge(text, color, title.filter(Boolean).join(': '));

  if (elemtype === 'topline') {
    pageelement.style.width = '110px';
    pageelement.classList.add('chmaf-ts-topline-user');
    pageelement.style.cursor = 'pointer';
    pageelement.title = 'ЛКМ - открыть пользователя в CRM. ПКМ - скопировать id';

    // Обработчики вешаем один раз и читаем актуальный ID в момент клика:
    // раньше при смене ID в том же элементе копились дубли обработчиков
    if (!pageelement.dataset.chmafBound) {
      pageelement.dataset.chmafBound = '1';

      pageelement.addEventListener('click', () => {
        const id = pageelement.dataset.chmafUid;
        if (id) window.open(`https://crm2.skyeng.ru/persons/${id}`, '_blank', 'noopener');
      });

      pageelement.addEventListener('contextmenu', (event) => {
        const id = pageelement.dataset.chmafUid;
        if (!id) return;
        event.preventDefault();
        copyUserId(pageelement, id);
      });
    }
  }

  pageelement.appendChild(span);
}

// Первый проход по уже существующим элементам
addusersinfo();

// Angular-страница меняет DOM очень часто. Раньше на КАЖДУЮ мутацию
// запускался полный обход страницы с innerText (пересчёт вёрстки).
// Теперь серия мутаций схлопывается в один проход раз в 150 мс,
// а вставка наших же подписей обход не запускает.
let userScanTimer = 0;

const userBadgeObserver = new MutationObserver((mutations) => {
  if (userScanTimer) return;

  // Angular меняет ID прямо в тексте ячейки, без новых узлов
  const hasForeignNodes = mutations.some((mutation) => mutation.type === 'characterData' ||
    Array.prototype.some.call(mutation.addedNodes, (node) =>
      !(node.nodeType === Node.ELEMENT_NODE && node.classList.contains(BADGE_CLASS))
    )
  );
  if (!hasForeignNodes) return;

  userScanTimer = setTimeout(() => {
    userScanTimer = 0;
    addusersinfo();
  }, 150);
});

userBadgeObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
