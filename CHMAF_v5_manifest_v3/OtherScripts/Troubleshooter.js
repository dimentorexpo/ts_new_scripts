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
    const raw = (bar.textContent || '') + ' ' + (bar.getAttribute('dstooltip') || '') + ' ' + (bar.className || '');
    const text = raw.toLowerCase();
    if (text.includes('safari')) {
      bar.classList.add('chmaf-browser-safari');
    } else if (text.includes('chrome')) {
      bar.classList.add('chmaf-browser-chrome');
    } else if (/yandex|\bya\b/.test(text)) {
      bar.classList.add('chmaf-browser-yandex');
    } else if (text.includes('firefox')) {
      bar.classList.add('chmaf-browser-firefox');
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

  const fetchURL = `https://backend.skyeng.ru/api/persons/${userid}?crm2=true&debugParam=person-page`;

  const request = new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(
        { action: 'getFetchRequest', fetchURL, requestOptions: { method: 'GET' } },
        (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (!response?.success) {
            reject(new Error(response?.error || 'пустой ответ расширения'));
            return;
          }

          let data;
          try {
            data = JSON.parse(response.fetchansver)?.data;
          } catch (e) {
            reject(new Error('CRM вернула не JSON (возможно, нужно войти в CRM)'));
            return;
          }
          if (!data) {
            reject(new Error('в ответе CRM нет данных пользователя'));
            return;
          }

          const info = {
            nameofuser: [data.name, data.surname].filter(Boolean).join(' '),
            flagusertype: data.type
          };

          if (processedUserIds.size >= PROCESSED_CACHE_MAX) {
            processedUserIds.delete(processedUserIds.keys().next().value);
          }
          processedUserIds.set(userid, info);
          failedUserRequests.delete(userid);
          resolve(info);
        }
      );
    } catch (e) {
      // Extension context invalidated: расширение обновили, страница старая
      reject(e);
    }
  })
    .catch((error) => {
      failedUserRequests.set(userid, {
        at: Date.now(),
        message: error.message,
        count: (failedUserRequests.get(userid)?.count || 0) + 1
      });
      console.warn(`[ChMAF:TS] Не удалось получить данные пользователя ${userid}:`, error.message);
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

// ==========================================
// Тёмная тема страницы TroubleShooter
// Включается/выключается в Настройках ChMAF (chrome.storage: tsDarkTheme,
// по умолчанию — тёмная). Страница — Angular Material со своими светлыми
// стилями, поэтому делаем «реверс»: инвертируем содержимое страницы и
// возвращаем исходные оттенки hue-rotate. Цвета статусов (красный, зелёный,
// подписи (У)/(П)) сохраняют свой тон, светлые фоны становятся тёмными.
// Наши окна (диагностика, кнопка 🔍) не инвертируются.
// ==========================================

const TS_THEME_KEY = 'tsDarkTheme';
const TS_THEME_STYLE_ID = 'chmaf-ts-dark-theme';

function ensureTsThemeStyle() {
  if (document.getElementById(TS_THEME_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = TS_THEME_STYLE_ID;
  style.textContent = `
    /* Базовый стиль ссылки пользователя в верхней строке */
    .chmaf-ts-topline-user {
      color: #1565c0;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }

    html.chmaf-ts-dark,
    html.chmaf-ts-dark body {
      background: #2e3440 !important; /* Nord: polar night */
      color-scheme: dark;
    }

    /* Страница задаёт body { font-weight: 300 } (Light). Тонкие штрихи после
       инверсии и фильтра расплываются: подписи полей, «Устройства пользователя»,
       время под полосами браузеров, текст плашки «Внимание!». Поднимаем
       унаследованный вес до 500; явные жирные элементы остаются как были. */
    html.chmaf-ts-dark body {
      font-weight: 500 !important;
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.form-control-name, .ant-select-selection-placeholder) {
      color: #000000 !important;
      letter-spacing: .01em !important;
    }

    /* Общее сглаживание и четкость шрифтов */
    html.chmaf-ts-dark,
    html.chmaf-ts-dark body,
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) * {
      -webkit-font-smoothing: antialiased !important;
      -moz-osx-font-smoothing: grayscale !important;
      text-rendering: optimizeLegibility !important;
    }

    /* Всё содержимое страницы, кроме окон ChMAF. Полная инверсия + SVG-фильтр
       #chmaf-ts-nord: белый фон → Nord #2e3440, чёрный текст → #eceff4, а гамма
       0.7 поднимает серый второстепенный текст (#64748b было ≈ #898989, стало ≈ #afb3b6)
       и делает видимыми светло-серые панели и рамки. */
    html.chmaf-ts-dark body > :not(script):not(style):not(link):not(.chmaf-ts-keep):not(#webrtc-diag-floating-btn) {
      filter: invert(1) hue-rotate(180deg) url(#chmaf-ts-nord);
    }

    /* Картинки и видео возвращаем к нормальным цветам */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep):not(#webrtc-diag-floating-btn) :is(img, video, picture) {
      filter: invert(1) hue-rotate(180deg);
    }

    /* Единый четкий читаемый шрифт для всех текстовых элементов */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(
      body, p, span, div, label, input, button, td, th, h1, h2, h3, h4, h5, h6,
      .ant-form-item-label > label,
      .ant-form-item-label,
      .ant-picker,
      .ant-select,
      .mat-mdc-tab,
      [role="tab"]
    ) {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
    }

    /* Заголовки полей ввода, фильтров и разделов («Введите хэш урока», «Введите ID пользователя», «Выберите промежуток», «Устройства пользователя» и др.) */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(
      label,
      .ant-form-item-label > label,
      .ant-form-item-label,
      .mat-mdc-floating-label,
      .mat-form-field-label,
      .mat-mdc-form-field-label,
      .cdk-header-cell,
      h1, h2, h3, h4, h5, h6,
      [class*="label" i],
      [class*="title" i],
      .mw-title
    ) {
      color: #000000 !important;
      font-weight: 600 !important;
      letter-spacing: .01em !important;
    }

    /* Ссылка на пользователя в верхней строке («4367448 (П)») */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) .chmaf-ts-topline-user {
      color: #002266 !important; /* При инверсии становится ярким контрастным голубым #a0c2f8 */
      font-weight: 600 !important;
      text-decoration: underline !important;
      text-underline-offset: 3px !important;
    }

    /* Бейджи ролей (У) и (П) */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) .chmaf-usertype-badge {
      font-weight: 700 !important;
      letter-spacing: .02em !important;
    }

    /* Кнопки («Обновить» и т. п.); вкладки, чипы и кнопки-иконки не трогаем */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) button:not([role="tab"]):not([class*="chip"]):not([class*="icon-button"]):not([class*="mat-mdc-tab"]):not([class*="expansion"]) {
      color: #000317 !important;
      background: #e0f0ff !important;
      border: 1px solid #aec3e5 !important;
      border-radius: 8px !important;
      box-shadow: none !important;
      font-weight: 600 !important;
      transition: background-color .16s ease, border-color .16s ease;
    }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) button:not([role="tab"]):not([class*="chip"]):not([class*="icon-button"]):not([class*="mat-mdc-tab"]):not([class*="expansion"]):hover:not(:disabled) {
      background: #c3dafc !important;
      border-color: #3a65c0 !important;
    }

    /* Поля ввода: «Выберите промежуток» (.ant-picker), выпадающие списки
       ng-zorro (хэш, ID), селект «Сортировка» (Angular Material) */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.ant-select-selector, .ant-picker, .mat-mdc-text-field-wrapper, .mdc-text-field--filled) {
      color: #000000 !important;
      background-color: #f5faff !important;
      border: 1px solid #b5c7e5 !important;
      border-radius: 8px !important;
      box-shadow: none !important;
    }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) .mdc-line-ripple { display: none !important; }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(
      input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),
      textarea,
      .ant-picker-input > input,
      .ant-select-selection-item,
      .ant-select-selection-search-input,
      .mat-mdc-input-element
    ) {
      color: #000000 !important;
      background-color: transparent !important;
      opacity: 1 !important;
      -webkit-text-fill-color: #000000 !important;
      font-weight: 600 !important;
      font-size: 13px !important;
    }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(
      .ant-picker-range-separator,
      .ant-picker-suffix,
      .ant-picker-clear,
      .ant-select-arrow
    ) {
      color: #112244 !important;
      font-weight: 600 !important;
    }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(input, textarea)::placeholder {
      color: #556688 !important;
      -webkit-text-fill-color: #556688 !important;
    }

    /* Вкладки страницы (Логи, Чек лист, Ошибки, Статистика...) */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.mat-mdc-tab, [role="tab"]) {
      color: #222b3a !important;
      font-weight: 500 !important;
      font-size: 13px !important;
    }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.mat-mdc-tab.mdc-tab--active, [role="tab"][aria-selected="true"]) {
      color: #0033aa !important;
      font-weight: 700 !important;
    }

    /* Всплывающие подсказки (браузер и ОС на полосе «Устройства пользователя» — ds-tooltip) */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(
      ds-tooltip .root, .mdc-tooltip__surface, .mat-mdc-tooltip, .mat-tooltip, .tooltip-inner, .tooltip, [role="tooltip"]
    ) {
      color: #000000 !important;
      background: #e0f0ff !important;
      border: 1px solid #aec3e5 !important;
      box-shadow: none !important;
    }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) ds-tooltip :is(.content, .body) { color: #000000 !important; font-weight: 500 !important; }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) ds-tooltip .arrow :is(svg, path) { fill: #e0f0ff !important; color: #e0f0ff !important; }

    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.tooltip-arrow, .arrow)::before {
      border-top-color: #e0f0ff !important;
      border-bottom-color: #e0f0ff !important;
    }


    /* --- Цвета журнала и полосы устройств (заданы «прообразы» под инверсию) --- */

    /* Таблица логов: четкие шрифты */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) td {
      font-size: 12px !important;
      font-weight: 500 !important;
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) th {
      font-size: 12px !important;
      font-weight: 700 !important;
    }

    /* Ячейки журнала: тёмный фон + цветная полоса слева вместо сплошной заливки */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) td.-info {
      background: #eef6ff !important;            /* → Nord-синий #3b4a5e */
      box-shadow: inset 3px 0 0 #285ac5 !important; /* → #7aa2f7 */
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) td.-good {
      background: #e6f8ef !important;            /* → тёмно-зелёный */
      box-shadow: inset 3px 0 0 #006900 !important; /* → #4ade80 */
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) td.-warning {
      background: #fbf2e2 !important;            /* → тёмно-янтарный */
      box-shadow: inset 3px 0 0 #622800 !important; /* → #facc15 */
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(td.-error, td.-bad, td.-danger, td.-critical) {
      background: #fff3f8 !important;            /* → тёмно-красный */
      box-shadow: inset 3px 0 0 #f24a4a !important; /* → #f87171 */
    }

    /* Полосы браузеров: мягкие градиенты вместо «кислотных» плашек */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) .browser {
      color: #000000 !important;                 /* → белый текст */
      border: 0 !important;
      background: linear-gradient(90deg, #66abff, #7194ff) !important; /* → синий/индиго */
      font-weight: 600;
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.browser.chrome, .browser.Chrome, .browser[class*="chrome" i], .chmaf-browser-chrome) {
      background: linear-gradient(90deg, #3e96e9, #09aad9) !important;  /* → синий → бирюза */
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.browser.yandex, .browser.Yandex, .browser[class*="yandex" i], .chmaf-browser-yandex) {
      background: linear-gradient(90deg, #ad85ff, #ff7bbb) !important;  /* → фиолет → малина */
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.browser.safari, .browser.Safari, .browser[class*="safari" i], .chmaf-browser-safari) {
      background: linear-gradient(90deg, #10b981, #059669) !important;  /* → морская волна / изумруд */
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) :is(.browser.firefox, .browser.Firefox, .browser[class*="firefox" i], .chmaf-browser-firefox) {
      background: linear-gradient(90deg, #f96c1e, #ff8d8d) !important;  /* → оранжевый → коралл */
    }

    /* Графики «Статистики» (canvas) инвертируются вместе со страницей —
       это рисунок на прозрачном фоне. Чуть приглушаем перед инверсией,
       чтобы линии стали ярче на тёмном фоне */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) canvas.canvas-max-h {
      filter: brightness(.72) contrast(1.15) saturate(1.3);
    }

    /* Плашка «Внимание!» во вкладке «Статистика» → насыщенная янтарная, без полосы сбоку */
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) .b-warning {
      background: #fcefd6 !important;          /* → приглушённый янтарь на Nord */
      border: 1px solid #bc8521 !important;    /* → #a07424 */
      box-shadow: none !important;
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) .b-warning h3 {
      color: #4e1400 !important;               /* → #ffd166 */
      font-weight: 700;
    }
    html.chmaf-ts-dark body > :not(.chmaf-ts-keep) .b-warning p {
      color: #140000 !important;               /* → #f3e3c3 */
    }

    html.chmaf-ts-dark ::-webkit-scrollbar { width: 10px; height: 10px; background: #2e3440; }
    html.chmaf-ts-dark ::-webkit-scrollbar-thumb { background: #4c566a; border-radius: 8px; border: 2px solid #2e3440; }
    html.chmaf-ts-dark ::-webkit-scrollbar-thumb:hover { background: #616e88; }
  `;
  (document.head || document.documentElement).appendChild(style);
}

// SVG-фильтр палитры Nord. Лежит в body с классом chmaf-ts-keep, поэтому сам
// не фильтруется. Каналы: offset = Nord #2e3440, offset + amplitude = #eceff4.
const TS_NORD_FILTER_ID = 'chmaf-ts-nord';

function ensureTsNordFilter() {
  if (document.getElementById(TS_NORD_FILTER_ID)) return;
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', ensureTsNordFilter, { once: true });
    return;
  }
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'chmaf-ts-keep');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
  const filter = document.createElementNS(NS, 'filter');
  filter.id = TS_NORD_FILTER_ID;
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  const transfer = document.createElementNS(NS, 'feComponentTransfer');
  const channels = { R: [0.745, 0.180], G: [0.733, 0.204], B: [0.706, 0.251] };
  for (const [ch, [amplitude, offset]] of Object.entries(channels)) {
    const fn = document.createElementNS(NS, 'feFunc' + ch);
    fn.setAttribute('type', 'gamma');
    fn.setAttribute('amplitude', String(amplitude));
    fn.setAttribute('exponent', '0.7');
    fn.setAttribute('offset', String(offset));
    transfer.appendChild(fn);
  }
  filter.appendChild(transfer);
  svg.appendChild(filter);
  document.body.appendChild(svg);
}

function applyTsTheme(dark) {
  ensureTsThemeStyle();
  if (dark) ensureTsNordFilter();
  document.documentElement.classList.toggle('chmaf-ts-dark', Boolean(dark));
  if (dark) tagBrowserBars();
}

if (window.location.href.includes('video-trouble-shooter.skyeng.ru') && globalThis.chrome?.storage?.local) {
  try {
    chrome.storage.local.get(TS_THEME_KEY, (res) => {
      if (chrome.runtime?.lastError) { applyTsTheme(true); return; }
      applyTsTheme(res?.[TS_THEME_KEY] !== false);
    });

    // Переключили в Настройках — меняем тему сразу, без перезагрузки страницы
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[TS_THEME_KEY]) {
        applyTsTheme(changes[TS_THEME_KEY].newValue !== false);
      }
    });
  } catch (e) {
    applyTsTheme(true);
  }
}

// ==========================================
// Связь участников с видеосервером (RTT, lost, lost-by-remote): вкладка «Связь» в окне диагностики.
// Данные берём там же, где страница: API video.skyeng.ru (Elasticsearch),
// с тем же токеном token_global из localStorage страницы.
//   1) logs_videocall (по хэшу урока) → какие janus-сессии у какого userId;
//   2) logs_janus_events (type 32 / subtype 3) → значения метрик по сессиям.
// На вкладке «Статистика» самой страницы только оформляем описание поля — графиков там не рисуем.
// ==========================================
const TS_STATS = (() => {
  const API = 'https://video.skyeng.ru/api/analytics/logs/elasticsearch?options=';
  const STYLE_ID = 'chmaf-ts-stats-style';

  // skipZero: 0 = «замера не было» (RTT без трафика не считается), в расчёт не берём.
  // Счётчики накопительные; total — счётчик всех пакетов того же направления
  const FIELDS = {
    'rtt': { good: 150, bad: 300, skipZero: true },
    'lost': { total: 'packets-received' },
    'lost-by-remote': { total: 'packets-sent' }
  };

  const MEDIA = [
    { key: 'video', label: 'Видео' },
    { key: 'audio', label: 'Аудио' }
  ];

  let cacheKey = '';
  let cachePromise = null;
  // После ошибки API кэш сбрасывается, и тик раз в секунду снова дёргал ES.
  // Backoff: следующая попытка не раньше чем через 30 с (частоту нормального
  // режима не меняем — успешные данные по-прежнему кэшируются по ключу).
  let failedAt = 0;
  let failedKey = ''; // к какому уроку относится ошибка: другому её не показываем
  let good = null;    // последние удачные замеры { key, data, at }: сбой обновления их не стирает
  const ERROR_RETRY_MS = 30000;
  const ES_TIMEOUT_MS = 30000;

  const token = () => {
    try { return localStorage.getItem('token_global') || ''; } catch (e) { return ''; }
  };

  async function es(options) {
    // Ограничение общее на ответ и на чтение его тела
    const readable = (error) => new Error(error?.name === 'TimeoutError' ? 'сервер не ответил за 30 секунд'
      : error?.name === 'SyntaxError' ? 'сервер прислал непонятный ответ' : 'нет связи с сервером');
    const response = await fetch(API + encodeURIComponent(JSON.stringify(options)), {
      credentials: 'include',
      headers: { Authorization: 'Bearer ' + token() },
      signal: AbortSignal.timeout(ES_TIMEOUT_MS)
    }).catch(error => { throw readable(error); });
    if (response.status === 401) throw new Error('нет доступа к API (обновите страницу TroubleShooter и войдите заново)');
    if (!response.ok) throw new Error(`API ответил ${response.status}`);
    return response.json().catch(error => { throw readable(error); });
  }

  function pageParams() {
    const params = new URLSearchParams(location.search);
    return { hash: params.get('hash') || '', from: params.get('from') || '', to: params.get('to') || '' };
  }

  // Локальное время из адреса страницы → ISO (как делает сама страница)
  const toIso = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };

  // userId → janus-сессии урока
  async function loadUserSessions({ hash, from, to }) {
    const range = {};
    if (toIso(from)) range.gte = toIso(from);
    if (toIso(to)) range.lte = toIso(to);

    const result = await es({
      index: 'logs_videocall',
      from: 0,
      size: 3000,
      body: {
        query: {
          bool: {
            filter: [
              { match: { appSessionId: hash } },
              {
                bool: {
                  should: [
                    { match_phrase: { event: 'tech-summary-minute' } },
                    { match_phrase: { event: 'vimbox.video.client.partner.joined' } },
                    { match_phrase: { event: 'connect' } }
                  ], minimum_should_match: 1
                }
              },
              ...(Object.keys(range).length ? [{ range: { '@timestamp': { format: 'strict_date_optional_time', ...range } } }] : [])
            ]
          }
        },
        sort: [{ '@timestamp': { order: 'asc', unmapped_type: 'boolean' } }]
      }
    });

    const map = new Map();
    let start = null; // самое раннее событие урока — нужно, чтобы объяснить отсутствие замеров
    for (const hit of result?.hits?.hits || []) {
      const source = hit._source || {};
      const t = Date.parse(source['@timestamp']);
      if (!Number.isNaN(t) && (start == null || t < start)) start = t;
      if (source.userId == null || source.sessionId == null) continue;
      const user = String(source.userId);
      if (!map.has(user)) map.set(user, new Set());
      map.get(user).add(String(source.sessionId));
    }
    return { map, start };
  }

  // За один запрос сервер отдаёт не больше 10 000 замеров, на долгий или групповой урок
  // этого не хватает: конец урока молча пропадал. Дочитываем страницами по времени.
  const PAGE = 10000;
  const MAX_PAGES = 8;

  async function loadStats(sessionIds) {
    const samples = [];
    if (!sessionIds.length) return { samples, truncated: false };
    const seen = new Set();
    let since = null;

    for (let page = 0; page < MAX_PAGES; page++) {
      let hits;
      try {
        const result = await es({
          index: 'logs_janus_events*',
          from: 0,
          size: PAGE,
          body: {
            query: {
              bool: {
                filter: [
                  { match: { type: 32 } },
                  { match: { subtype: 3 } },
                  { bool: { should: sessionIds.map(id => ({ match: { session_id: id } })), minimum_should_match: 1 } },
                  ...(since == null ? [] : [{ range: { '@timestamp': { format: 'strict_date_optional_time', gte: new Date(since).toISOString() } } }])
                ]
              }
            },
            sort: [{ [page ? '@timestamp' : 'timestamp']: { order: 'asc', unmapped_type: 'boolean' } }]
          }
        });
        hits = result?.hits?.hits || [];
      } catch (error) {
        if (!page) throw error;
        return { samples, truncated: true }; // начало урока есть — показываем его и говорим, что не всё
      }

      let added = 0;
      for (const { _source: item } of hits) {
        if (!item || !(timeOf(item) > 0)) continue; // замер без времени на график не поставить
        const key = `${item.session_id}|${item.handle_id}|${item.event?.media}|${item.event?.mid ?? ''}|${item.timestamp ?? item['@timestamp']}`;
        if (seen.has(key)) continue;
        seen.add(key);
        samples.push(item);
        added++;
      }
      if (hits.length < PAGE) return { samples, truncated: false };
      if (!added) return { samples, truncated: true };
      since = timeOf(samples[samples.length - 1]) - 5000; // нахлёст: записи могли прийти не по порядку
    }
    return { samples, truncated: true };
  }

  // Урок ещё идёт (конец периода не задан или впереди) — данные раз в минуту обновляем
  const LIVE_REFRESH_MS = 60 * 1000;
  let loadedAt = 0;
  let lastError = null;
  const isLive = () => {
    const to = Date.parse(pageParams().to);
    return Number.isNaN(to) || to > Date.now();
  };
  const isStale = () => loadedAt && isLive() && Date.now() - loadedAt > LIVE_REFRESH_MS && !document.hidden;

  const lessonKey = ({ hash, from, to }) => `${hash}|${from}|${to}`;

  function loadAll(force = false) {
    const params = pageParams();
    const key = lessonKey(params);
    if (key === cacheKey && cachePromise && !force && !isStale()) return cachePromise;

    // Пауза после ошибки: запросы в ES не отправляем, пока не прошло 30 с.
    // Показываем саму ошибку: по ней понятно, что делать.
    if (!force && failedKey === key && Date.now() - failedAt < ERROR_RETRY_MS) return Promise.reject(lastError);

    cacheKey = key;
    loadedAt = Date.now();
    const promise = cachePromise = (async () => {
      if (!params.hash) return { users: new Map(), samples: [], start: null, truncated: false }; // урок не выбран — спрашивать не о чем
      const { map: users, start } = await loadUserSessions(params);
      const all = [...new Set([...users.values()].flatMap(set => [...set]))];
      const { samples, truncated } = await loadStats(all);
      if (failedKey === key) failedKey = '';
      const data = { users, samples, start, truncated };
      if (samples.length) good = { key, data, at: Date.now() };
      return data;
    })();
    promise.catch((error) => {
      if (cachePromise !== promise) return;
      failedAt = Date.now(); failedKey = key; lastError = error; cacheKey = ''; cachePromise = null; loadedAt = 0;
    });
    return promise;
  }

  // ---------- расчёты ----------
  // Пороги потерь, %: до 1 — норма, 1–3 — заметно, от 3 — качество страдает
  const LOSS = { good: 1, bad: 3 };
  const levelOf = (value, limits) => value < limits.good ? 'good' : value < limits.bad ? 'warn' : 'bad';
  const LONG_BAD_MS = 60 * 1000; // минута плохой связи — уже проблема, даже если за весь урок её «не видно»

  const timeOf = (s) => {
    const t = Date.parse(s['@timestamp']);
    if (!Number.isNaN(t)) return t;
    const raw = Number(s.timestamp);
    return raw > 1e15 ? raw / 1000 : raw; // timestamp janus — в микросекундах
  };

  const median = (sorted) => {
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  const percentile = (sorted, p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p / 100 * sorted.length) - 1)] : null;

  // Урок по отрезкам: сколько времени связь была плохой и когда хуже всего
  function timeBins({ from, to }, points, minWidth, describe) {
    const span = Math.max(1, to - from);
    const count = Math.max(1, Math.min(100, Math.floor(span / minWidth)));
    const width = span / count;
    const lists = Array.from({ length: count }, () => []);
    for (const point of points) lists[Math.min(count - 1, Math.floor((point[0] - from) / width))].push(point);
    return lists.map((list, i) => ({
      from: from + i * width, to: from + (i + 1) * width,
      ...(list.length ? describe(list) : { value: 0, level: '' })
    }));
  }

  function worstOf(bins) {
    if (!bins) return { bins: null, badTime: 0, worst: null };
    const known = bins.filter(bin => bin.level);
    return {
      bins,
      badTime: known.filter(bin => bin.level === 'bad').reduce((sum, bin) => sum + bin.to - bin.from, 0),
      worst: known.reduce((worst, bin) => !worst || bin.value > worst.value ? bin : worst, null)
    };
  }

  function analyse(samples, field, mediaKey) {
    const meta = FIELDS[field];
    const ofMedia = samples.filter(s => s.event && s.event.media === mediaKey);

    // Момент переподключения = первый замер каждой следующей сессии
    const firstSeen = new Map();
    for (const s of ofMedia) {
      const id = String(s.session_id);
      const t = timeOf(s);
      if (!firstSeen.has(id) || t < firstSeen.get(id)) firstSeen.set(id, t);
    }
    const reconnects = [...firstSeen.values()].sort((a, b) => a - b).slice(1);

    const rows = ofMedia
      .filter(s => typeof s.event[field] === 'number' && !(meta.skipZero && s.event[field] === 0))
      .map(s => ({ t: timeOf(s), v: s.event[field], stream: `${s.session_id}|${s.handle_id}|${s.event.mid ?? ''}`, ev: s.event }))
      .sort((a, b) => a.t - b.t);
    if (!rows.length) return null;
    const range = { from: rows[0].t, to: rows[rows.length - 1].t };

    if (!meta.total) {
      const values = rows.map(r => r.v).sort((a, b) => a - b);
      // Отрезок судим по медиане: одиночный всплеск не делает плохой всю четверть минуты
      const bins = timeBins(range, rows.map(r => [r.t, r.v]), 15000, list => {
        const value = median(list.map(point => point[1]).sort((a, b) => a - b));
        return { value, level: levelOf(value, meta) };
      });
      return {
        reconnects, limits: meta, points: rows.map(r => [r.t, r.v]), ...worstOf(bins),
        value: median(values),     // обычное значение — его показываем
        judged: percentile(values, 95) // почти худший случай — по нему итог
      };
    }

    // Накопительный счётчик: считаем прирост внутри каждого потока.
    // Счётчик потерь умеет откатываться назад (опоздавший пакет всё-таки дошёл) или обнуляться
    // в конце потока. Новый отсчёт — только когда обнулился и счётчик всех пакетов того же потока.
    const last = new Map();
    const deltas = [];
    let total = 0, packets = 0;
    for (const r of rows) {
      const all = typeof r.ev[meta.total] === 'number' ? r.ev[meta.total] : null;
      const prev = last.get(r.stream);
      const restarted = prev && r.v < prev.v && (all != null && prev.all != null ? all < prev.all : r.v < prev.v / 2);
      // Первый замер потока тоже считаем: счётчик начинается с нуля
      const start = !prev || restarted ? { v: 0, all: 0 } : prev;
      const delta = Math.max(0, r.v - start.v);
      const deltaAll = all == null ? 0 : Math.max(0, all - (start.all ?? 0));
      last.set(r.stream, { v: restarted ? r.v : Math.max(r.v, prev?.v ?? 0), all: all ?? prev?.all ?? null });
      deltas.push([r.t, delta, deltaAll]);
      total += delta;
      packets += deltaAll;
    }

    // lost: принятые + потерянные = всё, что отправил пользователь;
    // lost-by-remote: потерянные уже входят в «отправлено»
    const shareOf = (lost, sum) => {
      const sent = field === 'lost' ? sum + lost : Math.max(sum, lost);
      return sent > 0 ? lost / sent * 100 : 0;
    };
    const share = shareOf(total, packets);
    const bins = timeBins(range, deltas, 30000, list => {
      const lost = list.reduce((sum, d) => sum + d[1], 0);
      const value = shareOf(lost, list.reduce((sum, d) => sum + d[2], 0));
      return { value, level: lost < 3 ? 'good' : levelOf(value, LOSS) };
    });
    // Счётчики как есть, по потокам. Потоки другого направления (в них пакетов нет) не нужны
    const raw = new Map();
    for (const r of rows) {
      if (!raw.has(r.stream)) raw.set(r.stream, { values: [], packets: 0 });
      const stream = raw.get(r.stream);
      stream.values.push([r.t, r.v]);
      stream.packets = Math.max(stream.packets, r.ev[meta.total] || 0);
    }
    const counters = [...raw.values()].filter(stream => stream.packets > 0).map(stream => stream.values);
    return { reconnects, limits: LOSS, points: deltas, counters, total, shareOf, ...worstOf(bins), value: share, judged: share };
  }

  // ---------- вывод ----------
  const fmt = (v, digits = 0) => v == null ? '—'
    : Number(v).toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

  const fmtDuration = (ms) => {
    const sec = Math.round(ms / 1000);
    if (sec < 60) return `${sec} с`;
    const min = Math.floor(sec / 60);
    return sec % 60 ? `${min} мин ${sec % 60} с` : `${min} мин`;
  };

  const fmtClock = (t) => new Date(t).toLocaleTimeString('ru-RU');
  const fmtHm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

  // Итог: в целом за урок (доля потерь или 95-й перцентиль RTT) плюс сколько времени было
  // плохо — короткий провал в среднем за час не виден, а люди его слышали
  function resultTone({ limits, judged, badTime }) {
    const average = levelOf(judged, limits);
    if (average === 'bad' || badTime >= LONG_BAD_MS) return 'bad';
    return average === 'warn' || badTime > 0 ? 'warn' : 'good';
  }

  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  // ---------- сводка по участникам ----------
  const OVERVIEW = [
    { field: 'rtt', title: 'RTT', about: 'задержка до сервера и обратно', unit: 'мс', limits: FIELDS.rtt, min: 350 },
    { field: 'lost', title: 'Lost', about: 'не дошло от него до сервера', unit: '%', limits: LOSS, min: 5 },
    { field: 'lost-by-remote', title: 'Lost-by-remote', about: 'не дошло от сервера до него', unit: '%', limits: LOSS, min: 5 }
  ];
  const TONE_RANK = { bad: 3, warn: 2, good: 1, '': 0 };

  // Роль: сначала из CRM (её спрашивает модуль подписей), иначе — подпись (П)/(У) в таблице логов.
  // На вкладке «Статистика» таблицы нет, поэтому ID запрашиваем сами
  const roleOf = (id) => {
    const type = processedUserIds.get(id)?.flagusertype;
    if (type) return type === 'teacher' || type === 'student' ? type : '';
    getUserInfo(id).catch(() => {});
    const text = [...document.querySelectorAll(`th[class~="cdk-column-${CSS.escape(id)}"]`)].map(th => th.textContent).join(' ');
    return /\(П\)/.test(text) ? 'teacher' : /\(У\)/.test(text) ? 'student' : '';
  };
  const ROLE_TEXT = { teacher: 'Преподаватель', student: 'Ученик', '': 'Участник' };
  const ROLE_OF = { teacher: 'преподавателя', student: 'ученика', '': 'участника' };
  const ROLE_LETTER = { teacher: 'П', student: 'У', '': '?' };
  const fmtBy = (col, v) => `${fmt(v, col.unit === '%' && v < 10 ? 1 : 0)} ${col.unit}`;

  // Линия для графика: на каждом шаге — худшее из аудио и видео, без сглаживания,
  // чтобы было видно настоящую глубину провала
  function lineOf(results, col, from, to) {
    const span = Math.max(1, to - from);
    const count = Math.max(1, Math.min(360, Math.floor(span / 10000)));
    const width = span / count;
    const slots = Array.from({ length: count }, () => ({}));
    for (const [key, result] of results) {
      const lists = new Map();
      for (const point of result.points) {
        const i = Math.min(count - 1, Math.floor((point[0] - from) / width));
        if (!lists.has(i)) lists.set(i, []);
        lists.get(i).push(point);
      }
      for (const [i, list] of lists) {
        if (col.unit === 'мс') { slots[i][key] = Math.max(...list.map(p => p[1])); continue; }
        const lost = list.reduce((sum, p) => sum + p[1], 0);
        const all = list.reduce((sum, p) => sum + p[2], 0);
        if (lost + all >= 50) slots[i][key] = result.shareOf(lost, all); // по паре пакетов процент не считаем
      }
    }
    return slots.flatMap((media, i) => {
      const values = Object.values(media).filter(v => v != null);
      return values.length ? [{ t: from + (i + .5) * width, v: Math.max(...values), media }] : [];
    });
  }

  // Потери в пакетах — счётчик ровно таким, каким его прислал сервер: у каждого потока свой,
  // новый поток начинается с нуля. Ничего не склеиваем, чтобы сброс был виден
  function packetsOf(results) {
    const line = [];
    for (const [i, values] of results.flatMap(([, result]) => result.counters).entries()) {
      // Закрывая поток, сервер последним замером присылает ноль — это не новый отсчёт
      const closed = values.length > 1 && values[values.length - 1][1] === 0 && values[values.length - 2][1] > 0;
      const points = closed ? values.slice(0, -1) : values;
      points.forEach(([t, v], k) => line.push({ t, v, seg: i, added: k ? v - points[k - 1][1] : v, last: k === points.length - 1 }));
    }
    return { line, total: results.reduce((sum, [, result]) => sum + result.total, 0) };
  }

  // В чём был провал: в звуке или в картинке. Почти поровну — в обоих
  function mediaOf({ media, v }) {
    const high = Object.keys(media).filter(key => media[key] >= v * .8);
    return high.length > 1 ? 'аудио и видео' : high[0] === 'audio' ? 'аудио' : 'видео';
  }

  // Провалы: подряд идущие «плохие» точки, перерыв до минуты не разделяет
  function dipsOf(line, col) {
    const dips = [];
    for (const point of line) {
      const { t, v } = point;
      if (v < col.limits.bad) continue;
      const last = dips[dips.length - 1];
      if (last && t - last.to <= 60000) { last.to = t; if (v > last.peak) { last.peak = v; last.media = mediaOf(point); } }
      else dips.push({ from: t, to: t, peak: v, media: mediaOf(point) });
    }
    return dips.map(dip => ({ ...dip, weight: dip.peak / col.limits.bad * Math.sqrt(10000 + dip.to - dip.from) }));
  }

  function cellOf(own, col, from, to) {
    const results = MEDIA.map(m => [m.key, analyse(own, col.field, m.key)]).filter(([, r]) => r);
    if (!results.length) return null;
    return { ...buildCell(results, col, from, to), byMedia: Object.fromEntries(results.map(pair => [pair[0], buildCell([pair], col, from, to)])) };
  }

  function buildCell(results, col, from, to) {
    // Итог — по худшему из аудио и видео
    const worst = results.map(([, r]) => r)
      .sort((a, b) => TONE_RANK[resultTone(b)] - TONE_RANK[resultTone(a)] || (b.worst?.value ?? 0) - (a.worst?.value ?? 0))[0];
    const line = lineOf(results, col, from, to);
    const top = line.reduce((max, point) => !max || point.v > max.v ? point : max, null);
    return {
      line, top,
      packets: col.unit === '%' ? packetsOf(results) : null,
      dips: dipsOf(line, col),
      reconnects: worst.reconnects,
      tone: resultTone(worst),
      badTime: worst.badTime,
      value: fmtBy(col, worst.value),
      peak: top && top.v >= col.limits.good ? `до ${fmtBy(col, top.v)} в ${fmtHm(top.t)}` : ''
    };
  }

  /** Все участники урока: задержка и потери в обе стороны. null — замеров нет. */
  function summarise({ users, samples }) {
    if (!samples.length) return null;
    const bySession = new Map();
    let from = Infinity, to = -Infinity;
    for (const item of samples) {
      const id = String(item.session_id);
      if (!bySession.has(id)) bySession.set(id, []);
      bySession.get(id).push(item);
      const t = timeOf(item);
      from = Math.min(from, t); to = Math.max(to, t);
    }
    const everyone = [...users].map(([id, sessions]) => {
      const own = [...sessions].flatMap(session => bySession.get(session) || []);
      return { id, role: roleOf(id), cells: Object.fromEntries(OVERVIEW.map(col => [col.field, own.length ? cellOf(own, col, from, to) : null])) };
    });
    const measured = (person) => OVERVIEW.some(({ field }) => person.cells[field]);
    const missing = everyone.filter(person => !measured(person)).map(person => person.id);
    const people = everyone.filter(measured)
      .sort((a, b) => 'teacher student'.indexOf(a.role || 'zz') - 'teacher student'.indexOf(b.role || 'zz'));
    const letters = {};
    for (const person of people) letters[person.role] = (letters[person.role] || 0) + 1;
    const seen = {};
    for (const person of people) {
      seen[person.role] = (seen[person.role] || 0) + 1;
      person.letter = ROLE_LETTER[person.role] + (letters[person.role] > 1 ? seen[person.role] : ''); // У1, У2… в группе
    }
    return people.length ? { people, from, to, ...conclusion(people, missing) } : null;
  }

  // Роли приходят из CRM с задержкой: узнали — сводку пересобираем
  function summaryOf(data) {
    if (data.summary === undefined || data.summary?.people.some(person => person.role !== roleOf(person.id))) data.summary = summarise(data);
    return data.summary;
  }

  // Вывод словами: у кого слабая связь, в какую сторону и что из-за этого было
  function conclusion(people, missing = []) {
    const notes = people.flatMap(person => {
      const { id, role, cells } = person;
      const who = `У ${ROLE_OF[role]}${people.filter(p => p.role === role).length > 1 ? ` ${id}` : ''}`;
      const [rtt, up, down] = OVERVIEW.map(({ field }) => cells[field]);
      const weak = (cell) => cell && (cell.tone === 'bad' || cell.tone === 'warn');
      const peak = (cell) => cell.peak ? ` (${cell.peak})` : '';
      const often = (cell) => cell.tone === 'bad' ? '' : 'местами ';
      const facts = [], short = [];
      if (weak(up)) { facts.push([up, `теряется то, что он отправляет${peak(up)}: собеседнику его ${often(up)}плохо слышно и видно`]); short.push(`собеседник ${often(up)}плохо его слышит и видит`); }
      if (weak(down)) { facts.push([down, `теряется то, что он получает${peak(down)}: он сам ${often(down)}плохо слышит и видит`]); short.push(`сам ${often(down)}плохо слышит и видит`); }
      if (weak(rtt)) { facts.push([rtt, `${rtt.tone === 'bad' ? 'высокая' : 'повышенная'} задержка${peak(rtt)}: ответы ${rtt.tone === 'bad' ? 'приходят с опозданием' : 'немного запаздывают'}`]); short.push(rtt.tone === 'bad' ? 'ответы с опозданием' : 'ответы немного запаздывают'); }
      person.tone = facts.some(([cell]) => cell.tone === 'bad') ? 'bad' : facts.length ? 'warn' : 'good';
      person.note = short.length ? short.join('; ').replace(/^./, ch => ch.toUpperCase()) : 'Связь в норме';
      return facts.length ? [{ tone: person.tone, text: `${who} ${facts.map(([, text]) => text).join('; ')}.` }] : [];
    });
    // Замеров нет — о связи этого человека ничего не известно, «в норме» про него не говорим
    if (missing.length) {
      if (!notes.length) notes.push({ tone: 'good', text: 'У тех, по кому есть замеры, задержка и потери в норме.' });
      notes.push({ tone: 'warn', text: `Нет замеров связи по ${missing.join(', ')}: о сети этого участника судить нельзя.`.replace('этого участника', missing.length > 1 ? 'этих участников' : 'этого участника') });
    }
    if (!notes.length) return { tone: 'good', notes: [{ tone: 'good', text: 'Задержка и потери у всех в норме: сеть до сервера на качество не влияла.' }] };
    return { tone: notes.some(note => note.tone === 'bad') ? 'bad' : 'warn', notes };
  }

  // ---------- сравнение: переключатели и общий график ----------
  // Блок для вкладки «Связь» в окне диагностики
  const PALETTE = { teacher: ['#6cb2ff', '#66d9e8'], other: ['#ff7d96', '#ffb066', '#b197fc', '#69db7c', '#f783ac', '#91a7ff'] };
  // Выключенные линии помним по роли и метрике, поэтому выбор переходит и на следующий урок
  const OFF_KEY = 'chmafTsOffLines';
  let offLines = new Set();
  try { offLines = new Set(JSON.parse(localStorage.getItem(OFF_KEY) || '[]')); } catch { /* по умолчанию включено всё */ }
  // Звук и видео — двумя соседними графиками, либо что-то одно на всю ширину
  const MEDIA_KEY = 'chmafTsMedia';
  const MEDIA_MODES = [['both', 'Аудио и видео рядом'], ['audio', 'Только аудио'], ['video', 'Только видео']];
  const MEDIA_TITLE = { audio: 'Аудио', video: 'Видео' };
  let mediaMode = 'both';
  try { mediaMode = MEDIA_MODES.find(([key]) => key === localStorage.getItem(MEDIA_KEY))?.[0] || 'both'; } catch { /* по умолчанию */ }
  // Потери: доля или накопленное число пакетов
  const UNIT_KEY = 'chmafTsLossUnit';
  let lossUnit = '%';
  try { lossUnit = localStorage.getItem(UNIT_KEY) === 'пак.' ? 'пак.' : '%'; } catch { /* по умолчанию */ }
  const saveOff = () => { try { localStorage.setItem(OFF_KEY, JSON.stringify([...offLines])); } catch { /* не критично */ } };

  function compare(summary) {
    const palette = PALETTE;
    const count = { teacher: 0, other: 0 };
    const { from, to } = summary;
    const span = Math.max(1, to - from);
    const xPct = (t) => (t - from) / span * 100;
    const all = [];
    const people = summary.people.map(person => {
      const kind = person.role === 'teacher' ? 'teacher' : 'other';
      const color = palette[kind][count[kind]++ % palette[kind].length];
      for (const col of OVERVIEW) if (person.cells[col.field]) all.push({ key: `${person.letter}|${col.field}`, person, col, color, cell: person.cells[col.field] });
      return { ...person, color };
    });

    const root = el('div', 'ts-cmp');
    const isOn = (item) => !offLines.has(item.key);
    // Замеры линии с учётом «Аудио / Видео»
    const cellNow = (item) => mediaMode === 'both' ? item.cell : item.cell.byMedia[mediaMode] || null;
    // В режиме «Пакеты» у потерь вместо процентов — растущий счётчик
    const inPackets = (col) => col.unit === '%' && lossUnit === 'пак.';
    const viewOf = (cell, col) => cell && inPackets(col) ? { ...cell, line: cell.packets.line, top: cell.packets.line.reduce((max, p) => !max || p.v > max.v ? p : max, null) } : cell;
    const show = (col, v) => inPackets(col) ? `${fmt(v)} пак.` : fmtBy(col, v);
    const setOnly = (test) => {
      for (const item of all) { if (test(item)) offLines.delete(item.key); else offLines.add(item.key); }
      saveOff(); draw();
    };
    const button = (cls, text, title, onClick) => {
      const b = node('button', cls, text);
      b.type = 'button'; if (title) b.title = title;
      b.addEventListener('click', onClick);
      return b;
    };

    // ---- переключатели
    const quick = el('div', 'ts-cmp-quick');
    quick.append(button('ts-cmp-q', 'Включить всё', '', () => setOnly(() => true)));
    for (const person of people.length <= 4 ? people : []) {
      quick.append(button('ts-cmp-q', `Только ${person.letter}`, `${ROLE_TEXT[person.role]} ${person.id}`, () => setOnly(item => item.person.id === person.id)));
    }
    const table = el('div', 'ts-cmp-table');
    table.append(quick);
    for (const col of OVERVIEW) {
      const head = button('ts-cmp-col', '', `Показать только ${col.title} у всех`, () => setOnly(item => item.col === col));
      head.append(node('b', '', col.title), node('small', '', col.about));
      table.append(head);
    }
    const toggles = [];
    for (const person of people) {
      const who = el('div', 'ts-cmp-who', { borderColor: person.color });
      const name = el('p');
      const letter = node('b', 'ts-cmp-letter', person.letter);
      letter.style.background = person.color;
      name.append(letter, node('b', '', ROLE_TEXT[person.role]), node('small', '', person.id));
      who.append(name, node('small', `ts-cmp-note ${person.tone}`, person.note));
      table.append(who);
      for (const col of OVERVIEW) {
        const item = all.find(i => i.person.id === person.id && i.col === col);
        if (!item) { table.append(node('small', 'ts-cmp-none', 'нет замеров')); continue; }
        const toggle = button('ts-cmp-toggle', '', 'Показать или скрыть линию на графике', () => {
          if (isOn(item)) offLines.add(item.key); else offLines.delete(item.key);
          saveOff(); draw();
        });
        toggle.style.setProperty('--c', person.color);
        toggle.setAttribute('role', 'switch');
        toggle.setAttribute('aria-label', `${ROLE_TEXT[person.role]}: ${col.title}`);
        toggles.push([toggle, item]);
        table.append(toggle);
        toggle.addEventListener('mouseenter', () => root.querySelectorAll('.ts-cmp-line').forEach(l => l.classList.toggle('is-dim', l.dataset.key !== item.key)));
        toggle.addEventListener('mouseleave', () => root.querySelectorAll('.is-dim').forEach(l => l.classList.remove('is-dim')));
      }
    }
    const plot = el('div', 'ts-cmp-plot');
    const dips = el('div', 'ts-cmp-dips');
    // ---- аудио / видео
    const media = el('div', 'ts-cmp-media');
    media.setAttribute('role', 'group');
    media.setAttribute('aria-label', 'Звук или видео');
    const seg = el('div', 'ts-cmp-seg');
    const modes = MEDIA_MODES.map(([key, text]) => {
      const b = button('ts-cmp-mode', text, '', () => {
        mediaMode = key;
        try { localStorage.setItem(MEDIA_KEY, key); } catch { /* не критично */ }
        draw();
      });
      b.dataset.mode = key;
      return b;
    });
    seg.append(...modes);
    const unitLabel = node('small', 'ts-cmp-unit', 'Потери:');
    const unitSeg = el('div', 'ts-cmp-seg');
    unitSeg.setAttribute('role', 'group');
    unitSeg.setAttribute('aria-label', 'Единицы для Lost и Lost-by-remote');
    const units = [['%', '%', 'Доля потерянных за каждые 10 секунд: видно, когда и насколько было плохо'],
      ['пак.', 'Пакеты', 'Счётчик сервера: растёт с момента подключения, новое подключение — снова с нуля']].map(([key, text, title]) => {
      const b = button('ts-cmp-mode', text, title, () => {
        lossUnit = key;
        try { localStorage.setItem(UNIT_KEY, key); } catch { /* не критично */ }
        draw();
      });
      b.dataset.unit = key;
      return b;
    });
    unitSeg.append(...units);
    media.append(seg, unitLabel, unitSeg);
    const help = node('details', 'ts-cmp-help');
    help.append(node('summary', '', 'Как читать'));
    const list = node('ul');
    for (const [term, text] of [
      ['RTT', 'сколько пакет идёт от сервера до человека и обратно. До 150 мс — норма, от 300 мс собеседники начинают перебивать друг друга.'],
      ['Lost', 'что человек отправил, а сервер не получил. Страдает собеседник: рвётся голос и картинка этого человека.'],
      ['Lost-by-remote', 'что сервер отправил, а человек не получил. Страдает он сам: рвётся то, что он слышит и видит.'],
      ['Линия', 'значение примерно за каждые 10 секунд, без сглаживания. Потери до 1 % — норма, от 3 % — плохо. Разрыв линии — замеров не было.'],
      ['Пакеты', 'счётчик сервера как есть: растёт с момента подключения. Круче подъём — сильнее потери. Сброс в ноль — новый поток. Lost начинается заново, когда переподключился сам человек, Lost-by-remote — ещё и когда переподключился собеседник: его звук и видео приходят уже новым потоком. В переключателе — сумма за весь урок.'],
      ['Числа в переключателях', 'крупно — обычный RTT или доля потерь за весь урок, мелко — самый глубокий провал и сколько всего было плохо. Если звук и видео показаны рядом, берётся худшее из них.'],
      ['Вертикальная черта с флажком', 'человек переподключился. ×2 — два раза почти подряд, точное время видно при наведении.']
    ]) { const li = node('li'); li.append(node('b', '', `${term}: `), document.createTextNode(text)); list.append(li); }
    help.append(list);
    root.append(table, media, plot, dips, help);

    // ---- график: по дорожке на метрику, время общее
    function draw() {
      for (const [toggle, item] of toggles) {
        const cell = cellNow(item);
        toggle.setAttribute('aria-checked', String(isOn(item)));
        toggle.replaceChildren(node('i', 'ts-cmp-sw'), node('b', cell?.tone || '', !cell ? '—' : inPackets(item.col) ? `${fmt(cell.packets.total)} пак.` : cell.value),
          node('small', '', !cell ? 'нет замеров' : [inPackets(item.col) ? `${cell.value} за урок` : cell.peak || 'в норме', cell.badTime >= 15000 ? `плохо ≈ ${fmtDuration(cell.badTime < 150000 ? Math.round(cell.badTime / 15000) * 15000 : Math.round(cell.badTime / 60000) * 60000)}` : ''].filter(Boolean).join(', ')));
      }
      for (const b of units) b.setAttribute('aria-pressed', String(b.dataset.unit === lossUnit));
      for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.mode === mediaMode));
      const shown = all.filter(isOn).map(item => ({ ...item, base: item.cell, cell: cellNow(item) })).filter(item => item.cell);
      const lanes = OVERVIEW.map(col => ({ col, items: shown.filter(item => item.col === col) })).filter(lane => lane.items.length);
      plot.replaceChildren();
      if (!lanes.length) {
        plot.append(node('p', 'ts-cmp-empty', 'Здесь пусто: линии выключены или таких замеров нет. Включите нужные кнопками выше.'));
        dips.replaceChildren();
        return;
      }
      const height = lanes.length === 1 ? 260 : lanes.length === 2 ? 175 : 135;
      const maxGap = Math.max(30000, span / 360 * 3);
      const half = mediaMode === 'both';
      const areas = (half ? ['audio', 'video'] : [mediaMode]).map(key => {
        const column = el('div', 'ts-cmp-column');
        column.append(node('b', 'ts-cmp-media-title', MEDIA_TITLE[key]));
        const area = el('div', 'ts-cmp-area');
        const cellOfMedia = (item) => viewOf(item.base.byMedia[key], item.col);

        for (const { col, items } of lanes) {
          // Шкала общая для звука и видео: одинаковая высота — одинаковая беда
          const packets = inPackets(col);
          const hi = Math.max(packets ? 20 : col.min, ...items.flatMap(({ base }) => Object.entries(base.byMedia)
            .filter(([name]) => half || name === key).map(([, cell]) => viewOf(cell, col).top?.v ?? 0))) * 1.12;
          const y = (v) => (1 - v / hi) * height;
          const lane = el('div', 'ts-cmp-lane', { height: `${height}px` });
          const svg = svgEl('svg', { viewBox: `0 0 1000 ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
          const { ticks } = niceTicks(0, hi, 3);
          for (const v of ticks) {
            svg.append(svgEl('line', { class: 'ts-cmp-grid', x1: 0, x2: 1000, y1: y(v), y2: y(v) }));
            const label = node('small', 'ts-cmp-y', v ? fmt(v) : '0');
            label.style.top = `${y(v)}px`;
            lane.append(label);
          }
          if (!packets) svg.append(svgEl('line', { class: 'ts-cmp-limit', x1: 0, x2: 1000, y1: y(col.limits.bad), y2: y(col.limits.bad) }));
          const drawn = items.map(item => ({ ...item, cell: cellOfMedia(item) })).filter(item => item.cell);
          for (const item of drawn) {
            const parts = [];
            item.cell.line.forEach((point, i, line) => {
              if (!i || point.seg !== line[i - 1].seg || point.t - line[i - 1].t > maxGap) parts.push([]);
              parts[parts.length - 1].push(`${(xPct(point.t) * 10).toFixed(1)} ${y(point.v).toFixed(1)}`);
            });
            const group = svgEl('g', { class: 'ts-cmp-line', 'data-key': item.key });
            for (const part of parts) {
              const line = part.length > 1 ? part : [part[0], part[0]];
              group.append(
                svgEl('path', { d: `M${line.join('L')}L${line[line.length - 1].split(' ')[0]} ${height}L${line[0].split(' ')[0]} ${height}Z`, fill: item.color, 'fill-opacity': .2 }),
                svgEl('path', { d: `M${line.join('L')}`, stroke: item.color, class: 'ts-cmp-stroke' })
              );
            }
            svg.append(group);
          }
          lane.append(svg);
          const title = node('b', 'ts-cmp-lane-title', `${col.title}, ${packets ? 'пакетов с момента подключения' : col.unit}`);
          const limit = node('small', 'ts-cmp-limit-label', `плохо от ${fmtBy(col, col.limits.bad)}`);
          limit.style.top = `${y(col.limits.bad)}px`;
          lane.append(title, ...(packets ? [] : [limit]));

          // Подпись пика: насколько глубоким был провал
          const placed = [];
          // В пакетах подписываем, сколько набрал каждый отсчёт; совсем мелкие пропускаем
          const labels = drawn.flatMap(item => packets
            ? item.cell.line.filter(p => p.last && p.v >= hi * .06).map(point => ({ item, point }))
            : item.cell.top ? [{ item, point: item.cell.top }] : []);
          for (const { item, point: { t, v } } of labels.sort((a, b) => b.point.v - a.point.v)) {
            if (packets ? !v : v < col.limits.good) continue;
            const px = xPct(t);
            // Подписи не должны ложиться друг на друга и вылезать на соседнюю дорожку
            const near = packets ? (half ? 20 : 10) : half ? 36 : 18;
            const busy = (at) => placed.some(p => Math.abs(p.px - px) < near && Math.abs(p.top - at) < 19);
            const wanted = Math.min(height - 9, Math.max(9, y(v)));
            let top = wanted;
            while (busy(top)) top += 19;
            if (top > height - 9) { top = wanted; while (busy(top)) top -= 19; }
            placed.push({ px, top });
            lane.append(el('i', 'ts-cmp-dot', { left: `${px}%`, top: `${y(v)}px`, background: item.color }));
            const label = node('b', `ts-cmp-peak${px > (half ? 62 : 80) ? ' is-left' : ''}`, `${item.person.letter}: ${packets ? `${fmt(v)} пак.` : `${fmtBy(col, v)} в ${fmtHm(t)}`}`);
            Object.assign(label.style, { left: `${px}%`, top: `${top}px`, color: item.color });
            lane.append(label);
          }
          if (!drawn.length) lane.append(node('small', 'ts-cmp-nolane', 'нет замеров'));
          area.append(lane);
        }

        // Переподключения: сплошная черта через все дорожки и флажок над ними.
        // Несколько подряд — один флажок со счётчиком, иначе они закрывали бы друг друга
        const flags = el('div', 'ts-cmp-flags');
        const recons = people.flatMap(person => {
          const times = new Set(shown.filter(item => item.person.id === person.id).flatMap(item => cellOfMedia(item)?.reconnects || []).map(t => Math.round(t / 5000) * 5000));
          return [...times].sort((a, b) => a - b).map(t => ({ t, person }));
        });
        const groups = [];
        for (const recon of recons) {
          const line = el('i', 'ts-cmp-rline', { left: `${xPct(recon.t)}%`, background: recon.person.color });
          area.append(line);
          const last = groups[groups.length - 1];
          if (last && last.person === recon.person && xPct(recon.t) - xPct(last.times[last.times.length - 1]) < (half ? 6 : 3)) last.times.push(recon.t);
          else groups.push({ person: recon.person, times: [recon.t] });
        }
        const rows = [];
        for (const { person, times } of groups) {
          const px = xPct((times[0] + times[times.length - 1]) / 2);
          let row = 0;
          while (rows.some(r => r.row === row && Math.abs(r.px - px) < (half ? 8 : 4))) row++;
          rows.push({ px, row });
          const flag = el('b', 'ts-cmp-flag', { left: `${px}%`, bottom: `${row * 22}px`, background: person.color });
          flag.title = `${ROLE_TEXT[person.role]}: переподключение в ${times.map(fmtClock).join(', ')}`;
          const icon = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
          icon.append(svgEl('path', { d: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6' }));
          flag.append(icon, document.createTextNode(person.letter + (times.length > 1 ? ` ×${times.length}` : '')));
          flags.append(flag);
        }
        flags.style.height = rows.length ? `${(Math.max(...rows.map(r => r.row)) + 1) * 22 + 2}px` : '0';

        const axis = el('div', 'ts-cmp-axis');
        const marks = half ? 4 : 6;
        for (let i = 0; i <= marks; i++) axis.append(node('small', '', fmtHm(from + span * i / marks)));
        const cursor = el('i', 'ts-cmp-cursor');
        const band = el('i', 'ts-cmp-band');
        const tip = el('div', 'ts-cmp-tip');
        cursor.hidden = band.hidden = tip.hidden = true;
        area.append(band, cursor, tip);
        column.append(flags, area, axis);
        plot.append(column);
        return { area, cursor, band, tip, cellOfMedia, recons, flags };
      });
      // Одинаковая высота полосы флажков — чтобы дорожки слева и справа стояли вровень
      const flagsHeight = Math.max(...areas.map(({ flags }) => parseInt(flags.style.height, 10) || 0));
      for (const { flags } of areas) flags.style.height = `${flagsHeight}px`;
      plot.classList.toggle('is-half', half);

      // Курсор общий: наводим на звук — видно, что в ту же секунду было с видео
      const hover = (share) => {
        const t = from + share * span;
        for (const { cursor, tip, cellOfMedia, recons } of areas) {
          const near = recons.filter(recon => Math.abs(recon.t - t) <= span / 90);
          tip.replaceChildren(node('b', 'ts-cmp-time', fmtClock(t)), ...shown.map(item => {
            const point = (cellOfMedia(item)?.line || []).reduce((best, p) => !best || Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best, null);
            const row = node('p');
            const mark = node('b', '', `${item.person.letter} · ${item.col.title}`);
            mark.style.color = item.color;
            row.append(mark, node('b', '', point && Math.abs(point.t - t) <= maxGap ? show(item.col, point.v) + (point.added > 0 ? ` (+${fmt(point.added)})` : '') : 'нет замера'));
            return row;
          }), ...near.map(({ t: at, person }) => {
            const row = node('p', 'ts-cmp-tip-recon', `${person.letter} переподключился в ${fmtClock(at)}`);
            row.style.color = person.color;
            return row;
          }));
          tip.style.left = cursor.style.left = `${share * 100}%`;
          tip.classList.toggle('is-left', share > .5);
          cursor.hidden = tip.hidden = false;
        }
      };
      for (const { area } of areas) {
        area.addEventListener('mousemove', (event) => {
          const rect = area.getBoundingClientRect();
          if (rect.width) hover(Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)));
        });
        area.addEventListener('mouseleave', () => { for (const { cursor, tip } of areas) cursor.hidden = tip.hidden = true; });
      }

      // ---- самые тяжёлые провалы включённых линий
      const list = shown.flatMap(item => item.cell.dips.map(dip => ({ ...dip, item }))).sort((a, b) => b.weight - a.weight);
      const top = list.slice(0, 6).sort((a, b) => a.from - b.from);
      dips.replaceChildren(node('b', '', list.length ? 'Самые тяжёлые провалы' : 'Провалов за красной линией нет'));
      for (const dip of top) {
        const { item } = dip;
        const chip = button('ts-cmp-dip', '', 'Наведите, чтобы увидеть место на графике', () => {});
        const mark = node('b', '', `${item.person.letter} · ${item.col.title}`);
        mark.style.color = item.color;
        const time = fmtHm(dip.from) === fmtHm(dip.to) ? fmtHm(dip.from) : `${fmtHm(dip.from)}–${fmtHm(dip.to)}`;
        chip.append(node('small', '', time), mark, node('b', '', `до ${fmtBy(item.col, dip.peak)}`));
        if (half) chip.append(node('small', '', dip.media));
        const show = () => {
          for (const { band } of areas) {
            band.style.left = `${xPct(dip.from - 5000)}%`;
            band.style.width = `${Math.max(.6, xPct(dip.to + 5000) - xPct(dip.from - 5000))}%`;
            band.hidden = false;
          }
        };
        for (const type of ['mouseenter', 'focus', 'click']) chip.addEventListener(type, show);
        for (const type of ['mouseleave', 'blur']) chip.addEventListener(type, () => { for (const { band } of areas) band.hidden = true; });
        dips.append(chip);
      }
      if (list.length > top.length) dips.append(node('small', '', `и ещё ${list.length - top.length}`));
    }
    draw();
    return root;
  }

  const COMPARE_CSS = `
    .ts-cmp { --fg: #f1f5f9; --mut: #a6b4cb; --line: #344258; --card: #162133; --plot: #0f1929; --good: #86efac; --warn: #fdba74; --bad: #fca5a5; --tip: #1b283c; color: var(--fg); font: 13px/1.4 "Inter", -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .ts-cmp p { margin: 0; } .ts-cmp small { font-size: 12px; } .ts-cmp button { font: inherit; color: var(--fg); cursor: pointer; }
    .ts-cmp button:focus-visible { outline: 2px solid #7799e2; outline-offset: 2px; }
    .ts-cmp-table { display: grid; grid-template-columns: minmax(190px, 1.15fr) repeat(3, minmax(0, 1fr)); gap: 6px 8px; align-items: stretch; }
    .ts-cmp-quick { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 6px; }
    .ts-cmp-q { min-height: 28px; padding: 0 10px; background: none; border: 1px solid var(--line); border-radius: 8px; font-size: 12px !important; font-weight: 600 !important; }
    .ts-cmp-q:hover, .ts-cmp-dip:hover { border-color: #7799e2; }
    .ts-cmp-col { display: flex; flex-direction: column; justify-content: flex-end; padding: 2px 10px; background: none; border: 0; text-align: left; border-radius: 6px; }
    .ts-cmp-col b { font-size: 13.5px; } .ts-cmp-col small { color: var(--mut); } .ts-cmp-col:hover b { text-decoration: underline; text-underline-offset: 3px; }
    .ts-cmp-who { display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 4px 0 4px 10px; border-left: 3px solid; }
    .ts-cmp-who p { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 7px; } .ts-cmp-who p small { color: var(--mut); font-variant-numeric: tabular-nums; }
    .ts-cmp-letter { min-width: 20px; padding: 0 5px; color: #0b1322; border-radius: 5px; text-align: center; font-size: 12.5px; line-height: 20px; }
    .ts-cmp-note { line-height: 1.35; } .ts-cmp-note.good { color: var(--good); } .ts-cmp-note.warn { color: var(--warn); } .ts-cmp-note.bad { color: var(--bad); }
    .ts-cmp-none { display: grid; place-items: center; color: var(--mut); border: 1px dashed var(--line); border-radius: 10px; }
    .ts-cmp-toggle { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 1px 9px; align-items: center; align-content: center; min-width: 0; padding: 7px 10px; background: var(--card); border: 1px solid var(--line); border-radius: 10px; text-align: left; transition: border-color .15s, opacity .15s; }
    .ts-cmp-toggle b { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; } .ts-cmp-toggle b.good { color: var(--good); } .ts-cmp-toggle b.warn { color: var(--warn); } .ts-cmp-toggle b.bad { color: var(--bad); }
    .ts-cmp-toggle small { grid-column: 2; color: var(--mut); line-height: 1.3; }
    .ts-cmp-sw { position: relative; width: 30px; height: 17px; background: rgba(148, 163, 184, .4); border-radius: 9px; transition: background .15s; }
    .ts-cmp-sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; background: #fff; border-radius: 50%; transition: transform .15s; }
    .ts-cmp-toggle[aria-checked="true"] { border-color: var(--c); } .ts-cmp-toggle[aria-checked="true"] .ts-cmp-sw { background: var(--c); } .ts-cmp-toggle[aria-checked="true"] .ts-cmp-sw::after { transform: translateX(13px); }
    .ts-cmp-toggle[aria-checked="false"] :is(b, small) { opacity: .55; }
    .ts-cmp-toggle:hover { border-color: var(--c); }
    .ts-cmp-media { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 14px; }
    .ts-cmp-unit { margin-left: 6px; color: var(--mut); }
    .ts-cmp-seg { display: flex; flex-wrap: wrap; gap: 3px; padding: 3px; background: var(--card); border: 1px solid var(--line); border-radius: 10px; }
    .ts-cmp-mode { min-height: 28px; padding: 0 12px; background: none; border: 0; border-radius: 7px; font-size: 12.5px !important; font-weight: 600 !important; }
    .ts-cmp-mode:hover { background: rgba(119, 153, 226, .18); } .ts-cmp-mode[aria-pressed="true"] { background: #4268c9; color: #fff !important; }
    .ts-cmp-plot { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px 18px; margin-top: 10px; } .ts-cmp-plot.is-half { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ts-cmp-column { min-width: 0; padding-left: 44px; } .ts-cmp-media-title { display: block; margin-bottom: 6px; font-size: 14px; }
    .ts-cmp-nolane { position: absolute; inset: 0; display: grid; place-items: center; color: var(--mut); }
    .ts-cmp-area { position: relative; cursor: crosshair; }
    .ts-cmp-lane { position: relative; background: var(--plot); border-radius: 6px; } .ts-cmp-lane + .ts-cmp-lane { margin-top: 10px; }
    .ts-cmp-lane svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .ts-cmp-lane svg * { vector-effect: non-scaling-stroke; }
    .ts-cmp-grid { stroke: var(--line); stroke-width: 1; } .ts-cmp-limit { stroke: var(--bad); stroke-width: 1; stroke-dasharray: 4 4; opacity: .75; }
    .ts-cmp-rline { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; opacity: .85; pointer-events: none; }
    .ts-cmp-flags { position: relative; }
    .ts-cmp-flag { position: absolute; display: inline-flex; align-items: center; gap: 3px; height: 20px; padding: 0 6px; transform: translateX(-50%); color: #0b1322; border-radius: 5px; font-size: 12px; white-space: nowrap; cursor: help; }
    .ts-cmp-flag svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
    .ts-cmp-tip p.ts-cmp-tip-recon { display: block; margin-top: 4px; font-weight: 700; }
    .ts-cmp-stroke { fill: none; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; } .ts-cmp-line { transition: opacity .15s; } .ts-cmp-line.is-dim { opacity: .12; }
    .ts-cmp-y { position: absolute; right: 100%; margin-right: 8px; transform: translateY(-50%); color: var(--mut); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .ts-cmp-lane-title { position: absolute; top: 5px; left: 9px; font-size: 12.5px; } 
    .ts-cmp-limit-label { position: absolute; z-index: 1; right: 6px; transform: translateY(-100%); color: var(--bad); font-weight: 600; font-size: 11.5px !important; }
    .ts-cmp-dot { position: absolute; z-index: 2; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; pointer-events: none; }
    .ts-cmp-peak { position: absolute; z-index: 2; margin-left: 8px; padding: 0 5px; transform: translateY(-50%); background: var(--plot); border-radius: 4px; white-space: nowrap; font-size: 12.5px; pointer-events: none; font-variant-numeric: tabular-nums; }
    .ts-cmp-peak.is-left { margin-left: -8px; transform: translate(-100%, -50%); }
    .ts-cmp-axis { display: flex; justify-content: space-between; margin-top: 5px; color: var(--mut); font-variant-numeric: tabular-nums; }
    .ts-cmp-cursor { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px solid var(--mut); pointer-events: none; }
    .ts-cmp-band { position: absolute; top: 0; bottom: 0; background: rgba(245, 158, 11, .25); border-radius: 3px; pointer-events: none; }
    .ts-cmp-tip { position: absolute; top: 8px; z-index: 3; margin-left: 12px; padding: 8px 11px; background: var(--tip); border: 1px solid var(--line); border-radius: 9px; box-shadow: 0 8px 24px rgba(3, 9, 22, .25); pointer-events: none; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .ts-cmp-tip.is-left { transform: translateX(-100%); margin-left: -12px; } .ts-cmp-tip p { display: grid; grid-template-columns: 122px auto; gap: 8px; } .ts-cmp-tip small { color: var(--mut); }
    .ts-cmp :is(.ts-cmp-cursor, .ts-cmp-band, .ts-cmp-tip)[hidden] { display: none; }
    .ts-cmp-dips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 12px; } .ts-cmp-dips > small { color: var(--mut); }
    .ts-cmp-dip { display: inline-flex; align-items: baseline; gap: 7px; padding: 4px 10px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; font-variant-numeric: tabular-nums; } .ts-cmp-dip small { color: var(--mut); }
    .ts-cmp-help { margin-top: 14px; color: var(--mut); } .ts-cmp-help summary { width: fit-content; cursor: pointer; color: #a9c0ff; font-weight: 600; } .ts-cmp-help ul { margin: 8px 0 0; padding-left: 18px; line-height: 1.55; } .ts-cmp-help b { color: var(--fg); }
    .ts-cmp-empty { padding: 26px; color: var(--mut); text-align: center; }
    @media (max-width: 900px) { .ts-cmp-plot.is-half { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 760px) { .ts-cmp-table { grid-template-columns: repeat(3, minmax(0, 1fr)); } .ts-cmp-quick, .ts-cmp-who { grid-column: 1 / -1; } }
    @media (prefers-reduced-motion: reduce) { .ts-cmp * { transition: none !important; } }
  `;

  // ---------- график ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) n.setAttribute(name, String(value));
    return n;
  };

  // Цвета светлой темы страницы: в тёмной они инвертируются вместе с ней
  // «Красивые» деления оси: 0, 50, 100… вместо 0, 37, 74…
  function niceTicks(lo, hi, count = 4) {
    const range = hi - lo;
    if (!(range > 0)) return { ticks: [lo], step: 1 };
    const raw = range / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const f = raw / pow;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
    const ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) ticks.push(Number(v.toFixed(10)));
    return { ticks, step };
  }

  const el = (tag, cls, style) => {
    const n = node(tag, cls);
    if (style) Object.assign(n.style, style);
    return n;
  };

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    // Светлые цвета страницы: в тёмной теме инвертируются вместе с ней
    style.textContent = `
      .ts-field-hint[hidden] { display: none; }
      /* Описание метрики рядом с полями: было тонким серым текстом (font-weight 300) */
      .ts-field-hint { display: block; position: relative; flex: 1 1 360px; min-width: 0; align-self: flex-start;
        margin: 0 0 0 4px; padding: 9px 14px 9px 38px; background: #f1f5fb; border: 1px solid #d6e0f0; border-radius: 10px;
        color: #1e293b; font-weight: 500; font-size: 13.5px; line-height: 1.55; letter-spacing: .005em; }
      .ts-field-hint::before { content: 'i'; position: absolute; left: 12px; top: 10px; width: 17px; height: 17px;
        border-radius: 50%; background: #2f56b5; color: #fff; font: 700 11px/17px Georgia, serif; text-align: center; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // Текст описания — «голый» текстовый узел внутри .controls-container.
  // Оборачиваем его в span (сам узел не пересоздаём — Angular продолжит его обновлять).
  function wrapHint(chart) {
    const container = chart.querySelector('.controls-container');
    if (!container) return;
    for (const textNode of [...container.childNodes]) {
      if (textNode.nodeType !== Node.TEXT_NODE || !textNode.textContent.trim()) continue;
      const span = node('span', 'ts-field-hint');
      textNode.before(span);
      span.append(textNode);
    }
    // Описание убрали (поле очищено) — пустую обёртку прячем
    container.querySelectorAll('.ts-field-hint').forEach(span => {
      span.hidden = !span.textContent.trim();
    });
  }

  function tick() {
    const charts = document.querySelectorAll('app-charts');
    if (!charts.length) return;
    injectStyle();
    charts.forEach(wrapHint);
  }

  return {
    /** Для окна диагностики: сводка по участникам или null, если замеров нет.
     *  warnings — что с данными не так: не всё дошло или не обновилось. */
    async summary(force = false) {
      const key = lessonKey(pageParams());
      const warnings = [];
      let data;
      try {
        data = await loadAll(force);
      } catch (error) {
        if (good?.key !== key) throw error;
        data = good.data;
        warnings.push(`Замеры не обновились: ${error.message}. Показаны данные за ${fmtHm(good.at)}.`);
      }
      const summary = summaryOf(data);
      if (summary && data.truncated) warnings.push(`Замеры показаны до ${fmtHm(summary.to)}, остальные не загрузились.`);
      return summary && { ...summary, warnings };
    },
    /** Почему замеров нет — словами. */
    async whyEmpty() {
      if (!pageParams().hash) return 'Урок не выбран: откройте журнал урока, и замеры появятся здесь.';
      const { users, start } = await loadAll();
      if (!users.size) return 'К видеосвязи этого урока за выбранное время никто не подключался.';
      const age = Date.now() - start;
      if (age < 10 * 60 * 1000) return 'Урок только начался, замеры ещё не пришли. Нажмите «Обновить» через пару минут.';
      const when = `${new Date(start).toLocaleDateString('ru-RU')} в ${fmtHm(start)}`;
      return age < 24 * 60 * 60 * 1000
        ? `Участники подключались ${when}, но замеров сервер не записал.`
        : `Участники подключались ${when}, но замеров уже нет: сервер хранит их недолго.`;
    },
    compare,
    compareCss: COMPARE_CSS,
    columns: OVERVIEW,
    start() {
      // Поля выбираются через автодополнение Angular без событий input — проверяем раз в секунду
      setInterval(tick, 1000);
      tick();
    }
  };
})();

if (window.location.href.includes('video-trouble-shooter.skyeng.ru')) {
  TS_STATS.start();
}

// ==========================================
// Кнопка диагностики
// ==========================================

if (window.location.href.includes('video-trouble-shooter.skyeng.ru')) {
  // Стили кнопки живут в <style>, а не в inline: hover/focus/active — чистым CSS
  if (!document.getElementById('chmaf-ts-fab-style')) {
    const fabStyle = document.createElement('style');
    fabStyle.id = 'chmaf-ts-fab-style';
    fabStyle.textContent = `
      #webrtc-diag-floating-btn {
        all: initial;
        position: fixed;
        right: 28px;
        bottom: 28px;
        z-index: 999999;
        box-sizing: border-box;
        width: 56px;
        height: 56px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #dbe7ff;
        background: radial-gradient(circle at 30% 22%, #3a5788 0%, #1b283c 68%);
        border: 1px solid #3c4d68;
        border-radius: 50%;
        box-shadow: 0 10px 28px rgba(3, 9, 22, .45), inset 0 1px rgba(255, 255, 255, .12);
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        animation: chmaf-ts-fab-in .35s cubic-bezier(.2, .8, .2, 1) backwards;
        transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease, color .2s ease;
      }
      #webrtc-diag-floating-btn:hover,
      #webrtc-diag-floating-btn:focus-visible {
        color: #fff;
        border-color: #7799e2;
        transform: translateY(-2px) scale(1.05);
        box-shadow: 0 14px 34px rgba(3, 9, 22, .55), 0 0 0 6px rgba(119, 153, 226, .14), inset 0 1px rgba(255, 255, 255, .16);
      }
      #webrtc-diag-floating-btn:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 3px; }
      #webrtc-diag-floating-btn:active { transform: scale(.96); }
      #webrtc-diag-floating-btn svg { width: 26px; height: 26px; pointer-events: none; }
      @keyframes chmaf-ts-fab-in { from { opacity: 0; transform: translateY(14px) scale(.85); } }
      @media (prefers-reduced-motion: reduce) {
        #webrtc-diag-floating-btn { animation: none; transition: none; }
      }
    `;
    (document.head || document.documentElement).appendChild(fabStyle);
  }

  const diagBtn = document.createElement('button');
  diagBtn.type = 'button';
  diagBtn.id = 'webrtc-diag-floating-btn';
  diagBtn.title = 'Диагностика WebRTC';
  diagBtn.setAttribute('aria-label', 'Открыть диагностику WebRTC');
  {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M3 12h4l3-8 4 16 3-8h4'); // «пульс» вместо эмодзи 🔍
    svg.appendChild(path);
    diagBtn.appendChild(svg);
  }

  diagBtn.addEventListener('click', () => {
    runDiagnostics().catch((error) => console.error('[ChMAF:TS] Диагностика:', error));
  });

  document.body.appendChild(diagBtn);
}

// Записи журнала, которые раскрыло окно диагностики: после закрытия сворачиваем только их
const diagOpenedPanels = new Set();

// Функция с длинным кодом диагностики
async function runDiagnostics() {
  const KEY = "__webrtcPremiumDiagnostics";
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  window[KEY]?.destroy();

  // Откуда открыли окно (кнопка 🔍): после закрытия возвращаем туда фокус
  const opener = document.activeElement;

  const controller = new AbortController();
  const { signal } = controller;

  let host;
  let users = [];
  let searchQuery = "";
  let activeTab = "diagnostics";
  let eventsNewestFirst = true;
  let activeHistory = null;
  let journalRange = null; // начало и конец журнала — шкала в окне истории

  const NOISE = [
    "зафиксированы проблемы webrtc",
    "plugin handle subscriber'a отсоединен",
    "plugin handle publisher'a отсоединен",
    "состояние dtls подключения изменено",
    "вкладка скрыта",
    "вкладка видима"
  ];

  const ISSUE_RE =
    /таймаут|connectionstatefailed|connectionfailed|janussessioncreatetimeout|переподключается|ошибк[аиуеой]\s*:|ошибка подключения|показано уведомление\s*:\s*hardwareerror|не удалось установить видеосвязь\s*\(камера\)|показано уведомление\s*:\s*(?:не выдан доступ к камере\s*\/\s*микрофону|партн[её]р не выдал доступ к камере\s*\/\s*микрофону)/i;

  const WEBRTC_PROBLEM_RE = /зафиксированы проблемы webrtc/i;

  const VIDEO_ISSUE_RE =
    /не удалось установить видеосвязь\s*\(камера\)|таймаут при установке видеосвязи\s*\(камера партн[её]ра\)/i;

  const PLATFORM_RE =
    /\bandroid\b|\bios\b|\bipados\b|\biphone\b|\bipad\b|\btablet\s+[a-zа-яё0-9]/i;

  const ACCESS_GRANTED_RE =
    /доступ к устройствам получен/i;

  const ROLE_NAME = {
    teacher: "Преподаватель",
    student: "Ученик",
    unknown: "Участник"
  };

  const ROLE_ORDER = {
    teacher: 0,
    student: 1,
    unknown: 2
  };

  const clean = value =>
    String(value ?? "").replace(/\s+/g, " ").trim();

  const unknown = value =>
    !value ||
    /^(undefined|null|n\/a|unknown|неизвестно)$/i.test(clean(value));

  function el(tag, className = "", text) {
    const result = document.createElement(tag);

    if (className) result.className = className;
    if (text !== undefined) result.textContent = text;

    return result;
  }

  function destroy() {
    controller.abort();
    activeHistory?.remove();
    host?.remove();
    if (opener?.isConnected) opener.focus?.({ preventScroll: true });

    if (window[KEY]?.destroy === destroy) {
      delete window[KEY];
      collapsePanels();
    }
  }

  async function collapsePanels() {
    await wait(50);
    for (const header of diagOpenedPanels) {
      if (window[KEY]) return; // окно открыли снова — свернём, когда закроют его
      diagOpenedPanels.delete(header);
      if (header.isConnected && header.getAttribute("aria-expanded") === "true") header.click();
      await breathe();
    }
  }

  window[KEY] = { destroy };

  // Отдаём управление браузеру раз в ~14 мс: полоса чтения двигается, страница не замирает
  let sliceStart = 0;
  async function breathe() {
    if (performance.now() - sliceStart < 14) return;
    await new Promise(resolve => {
      // В фоновой вкладке кадров нет — тогда просто таймер
      const timer = setTimeout(resolve, 50);
      requestAnimationFrame(() => { clearTimeout(timer); setTimeout(resolve); });
    });
    sliceStart = performance.now();
  }

  // Однотипные записи («Зафиксированы проблемы WebRTC», «Вкладка скрыта»…) не раскрываем:
  // всё нужное есть в заголовке. Исключение — если внутри уже видны устройства, кодеки или бан.
  const USEFUL_INSIDE_RE = /бан серверов|доступ к устройствам|камер|микрофон|audio\s*:|video\s*:|ошибк/i;
  function isRoutine(header) {
    const title = clean(header.textContent).toLowerCase();
    // Подробности сетевых проблем не нужны: считаем сами записи, а раскрытые блоки тормозят страницу
    if (title.includes("найденные проблемы")) return true;
    if (!NOISE.some(phrase => title.includes(phrase))) return false;
    return !USEFUL_INSIDE_RE.test(header.closest("mat-expansion-panel")?.textContent || title);
  }

  // Записи раскрываем подряд, без паузы после каждой, а потом один раз ждём,
  // пока страница дорисует их содержимое
  async function expandPanels(onProgress) {
    const headers = [...document.querySelectorAll("mat-expansion-panel-header")]
      .filter(header => header.getAttribute("aria-expanded") !== "true" && !isRoutine(header));
    if (!headers.length) return;

    let changedAt = performance.now();
    const observer = new MutationObserver(() => { changedAt = performance.now(); });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    try {
      for (let i = 0; i < headers.length; i++) {
        if (signal.aborted) return;
        diagOpenedPanels.add(headers[i]);
        headers[i].click();
        if (i % 10 === 9) onProgress(i + 1, headers.length);
        await breathe();
      }
      onProgress(headers.length, headers.length);
      const started = changedAt = performance.now();
      while ((performance.now() - started < 300 || performance.now() - changedAt < 120) && performance.now() - started < 1500 && !signal.aborted) await wait(20);
    } finally {
      observer.disconnect();
    }
  }

  const roleFrom = title =>
    /\(П\)/i.test(title) ? "teacher" : /\(У\)/i.test(title) ? "student" : "unknown";

  // Роли (П)/(У) приходят из CRM отдельно, журнал их больше не ждёт
  function updateRoles(found) {
    for (const user of found.values()) {
      if (user.role !== "unknown") continue;
      const titles = [...document.querySelectorAll(`th[class~="cdk-column-${CSS.escape(user.id)}"]`)];
      user.role = roleFrom(titles.map(th => th.textContent).join(" "));
    }
  }

  const sortUsers = found => [...found.values()].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role]);

  function findUsers() {
    const marked = [
      ...document.querySelectorAll('th[info-added="true"]')
    ];

    const headers = [
      ...marked,
      ...[...document.querySelectorAll("th")].filter(th =>
        /\((П|У)\)/i.test(th.textContent || "") ||
        // роль из CRM ещё не пришла — столбец узнаём по ID, роль дополним позже
        /(^|\s)cdk-column-\d{4,}(\s|$)/.test(th.className)
      )
    ];

    const result = new Map();

    for (const th of headers) {
      const column = [...th.classList].find(name =>
        name.startsWith("cdk-column-")
      );

      if (!column) continue;

      const id = column.slice("cdk-column-".length);

      if (!id || id === "time" || result.has(id)) continue;

      const title = th.innerText || th.textContent || "";

      result.set(id, {
        id,

        role: roleFrom(title),

        devices: {
          camera: null,
          mic: null,
          cameraStatus: null,
          micStatus: null,

          // Считываем, но нигде визуально не показываем.
          access: null
        },

        codecs: {
          audio: null,
          video: null
        },

        errors: [],
        platforms: [],
        bannedServers: [],

        history: {
          microphone: [],
          codecs: [],
          camera: []
        },

        seenErrors: new Set(),
        seenPlatforms: new Set(),
        seenBannedServers: new Set(),

        // «Зафиксированы проблемы WebRTC» — в список событий не попадают
        // (их слишком много), но общее количество показываем.
        webrtcProblems: [],
        seenWebrtcProblems: new Set(),

        // Периоды подключения с полосы «Устройства пользователя»
        sessions: [],

        hasRecords: false, // есть ли в журнале хоть одна запись
        lastAt: null,      // время последней записи

        lastMicState: null,
        lastMicSource: null,

        // История камеры: имя + статус на момент каждой записи журнала.
        lastCameraKey: null,
        cameraLogSeen: false,

        lastCodecState: {
          audio: null,
          video: null
        }
      });
    }

    return result;
  }

  function parseTime(value) {
    const text = clean(value);

    // Журнал пишет «2026.12.17 21:00:48»; порядок «17.12.2026» понимаем тоже
    const yearFirst = /(\d{4})[./-](\d{1,2})[./-](\d{1,2})/.exec(text);
    const date = yearFirst
      ? [yearFirst[0], yearFirst[3], yearFirst[2], yearFirst[1]]
      : /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(text);

    const time =
      /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(text);

    if (!time) return null;

    const hours = Number(time[1]);
    const minutes = Number(time[2]);
    const seconds = Number(time[3] || 0);

    if (
      hours > 23 ||
      minutes > 59 ||
      seconds > 59
    ) {
      return null;
    }

    if (!date) {
      return (hours * 3600 + minutes * 60 + seconds) * 1000;
    }

    const day = Number(date[1]);
    const month = Number(date[2]);
    const year = Number(date[3]);

    const parsed = new Date(
      year,
      month - 1,
      day,
      hours,
      minutes,
      seconds
    );

    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return null;
    }

    return parsed.getTime();
  }

  function compareByTime(a, b, newestFirst = true) {
    const direction = newestFirst ? -1 : 1;

    if (a.sortTime != null && b.sortTime != null) {
      const difference = a.sortTime - b.sortTime;

      if (difference) {
        return difference * direction;
      }
    } else if (a.sortTime != null) {
      return -1;
    } else if (b.sortTime != null) {
      return 1;
    }

    return (a.sequence - b.sequence) * direction;
  }

  /*
   * Получаем логические блоки ячейки без повторного чтения вложенных div.
   * Сохраняем переносы строк: они нужны для записи «Видеосервер: ...».
   */
  function getFragments(cell) {
    const logBlocks = [
      ...cell.querySelectorAll("div.ng-star-inserted")
    ];

    const deepestLogs = logBlocks.filter(block =>
      !block.querySelector("div.ng-star-inserted")
    );

    const leafDivs = [
      ...cell.querySelectorAll("div")
    ].filter(div =>
      !div.querySelector("div") &&
      !deepestLogs.some(block => block.contains(div))
    );

    const elements = [...deepestLogs, ...leafDivs]
      .sort((a, b) => {
        const position = a.compareDocumentPosition(b);

        if (position & Node.DOCUMENT_POSITION_FOLLOWING) {
          return -1;
        }

        if (position & Node.DOCUMENT_POSITION_PRECEDING) {
          return 1;
        }

        return 0;
      });

    if (elements.length) {
      return elements
        .map(element => ({
          element,
          raw: element.innerText || element.textContent || ""
        }))
        .filter(item => clean(item.raw));
    }

    return [{
      element: cell,
      raw: cell.innerText || cell.textContent || ""
    }];
  }

  function readAccess(user, text) {
    const matches = [
      ...text.matchAll(
        /доступ к устройствам (получен|не получен|запрещ[её]н|отклон[её]н)/gi
      )
    ];

    const last = matches.at(-1)?.[1]?.toLowerCase();

    if (last) {
      user.devices.access =
        last === "получен" ? "granted" : "denied";
    }
  }

  function readCameraState(user, text) {
    const matches = [
      ...text.matchAll(
        /камера\s+(включена|выключена|отключена)/gi
      )
    ];

    const last = matches.at(-1)?.[1]?.toLowerCase();

    if (last) {
      user.cameraLogSeen = true;
      user.devices.cameraStatus =
        last.startsWith("включ") ? "on" : "off";
    }
  }

  function readDeviceName(user, line) {
    const match =
      /^(camera|mic)\s*:\s*(.*)$/i.exec(line);

    if (!match) return;

    const key = match[1].toLowerCase();
    const value = clean(match[2]);

    if (key === "camera") {
      // Для камеры пустое значение и "undefined"/"null"
      // означают, что в журнале она сейчас не определена —
      // сбрасываем имя, чтобы история видела переход.
      user.cameraLogSeen = true;
      user.devices.camera = value || null;
      return;
    }

    if (value) {
      user.devices.mic = value;
    }
  }

  /*
   * История камеры: одно состояние (имя + вкл/выкл) = одна запись.
   * Ловим переходы вида «камера была → undefined → снова камера»,
   * а не только последнее значение из журнала.
   */
  function trackCameraHistory(user, context, source) {
    if (!user.cameraLogSeen) return;

    const rawName = user.devices.camera;
    const name = unknown(rawName) ? null : rawName;
    const status = user.devices.cameraStatus;

    const key = `${name ?? "~"}|${status ?? "~"}`;

    if (user.lastCameraKey === key) return;
    user.lastCameraKey = key;

    const label = !name
      ? "Камера: не определена"
      : `Камера: ${name}${status === "on"
        ? " · включена"
        : status === "off"
          ? " · выключена"
          : ""
      }`;

    user.history.camera.push({
      ...context,
      source,
      name,
      // Оригинальное «неправильное» значение журнала (undefined/null/пусто).
      rawName: name ? null : (rawName || ""),
      status,
      isUndefined: !name,
      label
    });
  }

  function readCodec(user, line, context) {
    const match =
      /^(audio|video)\s*:\s*(.*)$/i.exec(line);

    if (!match) return false;

    const type = match[1].toLowerCase();
    const value = clean(match[2]);

    if (!value) return true;

    user.codecs[type] = value;

    const normalized = unknown(value)
      ? "__undefined__"
      : value.toLowerCase();

    if (user.lastCodecState[type] !== normalized) {
      user.lastCodecState[type] = normalized;

      user.history.codecs.push({
        ...context,
        codecType: type,
        value,
        isUndefined: unknown(value),
        label: `${type === "audio" ? "Аудио" : "Видео"
          }: ${unknown(value) ? "не определён" : value
          }`
      });
    }

    return true;
  }

  function readMicrophoneState(
    user,
    text,
    context,
    source
  ) {
    const expression =
      /микрофон\s+(включен|включён|выключен|выключён|отключен|отключён)/gi;

    for (const match of text.matchAll(expression)) {
      const word = match[1].toLowerCase();

      const state =
        word.startsWith("включ") ? "on" : "off";

      user.devices.micStatus = state;

      if (
        user.lastMicState === state &&
        user.lastMicSource === source
      ) {
        continue;
      }

      user.lastMicState = state;
      user.lastMicSource = source;

      user.history.microphone.push({
        ...context,
        state,
        source,
        label: state === "on"
          ? "Микрофон включён"
          : "Микрофон отключён"
      });
    }
  }

  function readBannedServers(user, cell, context) {
    const text =
      cell.innerText || cell.textContent || "";

    const pattern =
      /Бан серверов\s*:\s*(\[[\s\S]*?\])/gi;

    for (const match of text.matchAll(pattern)) {
      let parsed;

      try {
        parsed = JSON.parse(match[1]);
      } catch {
        continue;
      }

      if (!Array.isArray(parsed)) continue;

      const servers = [
        ...new Set(
          parsed
            .filter(item => typeof item === "string")
            .map(item => item.trim())
            .filter(Boolean)
        )
      ];

      // [] и [""] не создают вкладку.
      if (!servers.length) continue;

      const key =
        `${context.time}\u0000${JSON.stringify(servers)}`;

      if (user.seenBannedServers.has(key)) continue;

      user.seenBannedServers.add(key);

      user.bannedServers.push({
        ...context,
        servers
      });
    }
  }

  function readEvents(user, text, context) {
    const entry = `[${context.time}] ${text}`;

    if (
      PLATFORM_RE.test(text) &&
      !user.seenPlatforms.has(entry)
    ) {
      user.seenPlatforms.add(entry);

      user.platforms.push({
        ...context,
        text: entry
      });
    }

    if (text.length < 6) return;

    if (WEBRTC_PROBLEM_RE.test(text)) {
      if (!user.seenWebrtcProblems.has(entry)) {
        user.seenWebrtcProblems.add(entry);
        user.webrtcProblems.push({ ...context });
      }
      return;
    }

    if (
      NOISE.some(phrase =>
        text.toLowerCase().includes(phrase)
      )
    ) {
      return;
    }

    if (
      /call-check/i.test(text) &&
      !/ошибк|failed/i.test(text)
    ) {
      return;
    }

    const isIssue =
      ISSUE_RE.test(text) ||
      (
        /call-check/i.test(text) &&
        /ошибк|failed/i.test(text)
      );

    if (
      isIssue &&
      !user.seenErrors.has(entry)
    ) {
      user.seenErrors.add(entry);

      user.errors.push({
        ...context,
        text: entry
      });
    }
  }

  /*
   * Добавляем видеосервер только из того же блока журнала
   * или непосредственно соседнего элемента того же родителя.
   * Не берём первый попавшийся сервер из всей ячейки.
   */
  function videoEventText(fragments, index) {
    const fragment = fragments[index];
    const text = clean(fragment.raw);

    if (!VIDEO_ISSUE_RE.test(text)) {
      return text;
    }

    const ownServer =
      /видеосервер\s*:\s*([^\n\r]+)/i.exec(fragment.raw);

    if (ownServer) {
      const server = clean(ownServer[1]);

      if (server) {
        const withoutDuplicate =
          text.replace(
            /\s*видеосервер\s*:\s*.+$/i,
            ""
          ).trim();

        return `${withoutDuplicate} · Видеосервер: ${server}`;
      }
    }

    const next = fragments[index + 1];

    if (
      next &&
      fragment.element.parentElement ===
      next.element.parentElement
    ) {
      const match =
        /^\s*видеосервер\s*:\s*(.+?)\s*$/i.exec(
          next.raw
        );

      if (match) {
        return `${text} · Видеосервер: ${clean(match[1])}`;
      }
    }

    return text;
  }

  function microphoneSource(fragments, index) {
    const current = fragments[index];
    const element = current?.element;

    if (!element) return "regular";

    // Если фраза о доступе находится прямо в текущем блоке.
    if (ACCESS_GRANTED_RE.test(current.raw)) {
      return "access";
    }

    // Главное исправление: ищем заголовок именно той раскрывающейся
    // панели, внутри которой находится запись о микрофоне.
    const panel = element.closest("mat-expansion-panel");

    if (panel) {
      const header = panel.querySelector(
        "mat-expansion-panel-header"
      );

      const headerText =
        header?.innerText ||
        header?.textContent ||
        "";

      if (ACCESS_GRANTED_RE.test(headerText)) {
        return "access";
      }
    }

    // Запасной вариант: Angular связывает содержимое панели
    // с заголовком через aria-labelledby.
    const region = element.closest(
      '.mat-expansion-panel-content[role="region"]'
    );

    if (region) {
      const headerId = region.getAttribute("aria-labelledby");
      const header = headerId
        ? document.getElementById(headerId)
        : null;

      const headerText =
        header?.innerText ||
        header?.textContent ||
        "";

      if (ACCESS_GRANTED_RE.test(headerText)) {
        return "access";
      }
    }

    // Для других вариантов разметки оставляем прежнюю
    // осторожную проверку соседнего фрагмента.
    const previous = fragments[index - 1];

    if (
      previous &&
      previous.element.parentElement === element.parentElement &&
      ACCESS_GRANTED_RE.test(previous.raw)
    ) {
      return "access";
    }

    return "regular";
  }

  // ------------------------------------------------------------
  // Периоды подключения с разных устройств — из полосы
  // «Устройства пользователя» над таблицей логов (app-user-agent-timeline).
  // ------------------------------------------------------------
  const TIME_ONLY_RE = /^\d{1,2}:\d{2}(?::\d{2})?$/;

  function ownText(element) {
    let text = "";
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
    }
    return clean(text);
  }

  function minutesOf(time) {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(time ?? ""));
    return match ? match[1] * 60 + Number(match[2]) : null;
  }

  // Подсказка ds-tooltip создаётся только при наведении (в .cdk-overlay-pane).
  // Имитируем наведение, ждём её и читаем «браузер <br> ОС».
  // Сколько ждать подсказку, учимся на первой: если они появляются быстро, на полосе
  // без подсказки не стоим секунду с лишним.
  let tooltipLimit = 1200;
  const isLive = tip => tip?.isConnected;

  async function hoverTooltipLines(bar, previousTip) {
    const label = clean(bar.textContent);
    bar.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    bar.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));

    let lines = [];
    let tip = null;
    const started = performance.now();
    while (performance.now() - started < tooltipLimit && !signal.aborted) {
      // Подсказку соседней полосы, которая ещё не исчезла, за свою не принимаем
      tip = [...document.querySelectorAll("ds-tooltip")].filter(item => item !== previousTip).pop();
      const content = tip?.querySelector(".content") || tip;
      if (content && clean(content.textContent)) {
        lines = content.innerHTML
          .split(/<br\b[^>]*>/i)
          .map(part => clean(new DOMParser().parseFromString(part, "text/html").body.textContent))
          .filter(Boolean);
        if (!label || lines.some(line => line.toLowerCase().includes(label.toLowerCase()))) {
          tooltipLimit = Math.max(300, (performance.now() - started) * 4);
          break;
        }
      }
      await wait(12);
    }
    if (!lines.length) tooltipLimit = Math.min(tooltipLimit, 500);

    bar.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    bar.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    const left = performance.now();
    while (isLive(tip) && performance.now() - left < 60) await wait(8);
    return { lines, tip };
  }

  async function readDeviceSessions(found, onProgress = () => {}) {
    // Разметка страницы (проверено в Chrome):
    // app-user-agent-timeline
    //   .display-inline-f            — ряд пользователя
    //     .p-10.w-85                 — ID
    //     app-timelines .mw-browser-line
    //       [dstooltip].browser      — «Chrome», «Yandex»… (подсказка: версия + ОС)
    //       .justify-between p, p    — время начала и конца
    const timeline = document.querySelector("app-user-agent-timeline");
    if (!timeline) return;

    const rows = [...timeline.querySelectorAll(".display-inline-f")]
      .filter(row => row.querySelector(".p-10") && row.querySelector(".mw-browser-line"));
    if (!rows.length) return;

    // Пока перебираем подсказки — прячем их, чтобы ничего не мигало
    const hideTips = el("style");
    hideTips.textContent = "ds-tooltip{visibility:hidden!important}";
    document.head.append(hideTips);

    const total = rows.reduce((sum, row) => sum + row.querySelectorAll(".mw-browser-line").length, 0);
    let done = 0;
    let lastTip = null;

    try {
      for (const row of rows) {
        if (signal.aborted) return;

        const idNode = row.querySelector(".p-10");
        const id = idNode.dataset.chmafUid || (/(\d{5,})/.exec(idNode.textContent) || [])[1];
        const user = id && found.get(id);
        if (!user) continue;

        const sessions = [];
        for (const line of row.querySelectorAll(".mw-browser-line")) {
          const bar = line.querySelector("[dstooltip], .browser");
          const times = [...line.querySelectorAll(".justify-between p, .justify-between span")]
            .map(node => clean(node.textContent))
            .filter(text => TIME_ONLY_RE.test(text));
          const label = clean(bar?.textContent) || "Браузер";

          let browser = label;
          let os = "";
          if (bar) {
            const { lines, tip } = await hoverTooltipLines(bar, lastTip);
            lastTip = tip;
            if (signal.aborted) return;
            if (lines.length) {
              browser = lines[0];
              os = lines.slice(1).join(" ");
            }
          }

          onProgress(++done, total);
          sessions.push({ label, browser, os, start: times[0] || null, end: times[1] || null });
        }

        user.sessions = sessions;
      }
    } finally {
      hideTips.remove();
    }
  }

  // Чтение в два шага: сначала журнал — окно сразу показывает карточки,
  // затем подключения и роли, которые приходится ждать (enrich)
  async function collect(onProgress) {
    if (typeof addusersinfo === "function") addusersinfo(); // роли запрашиваем заранее
    await expandPanels((done, total) => onProgress(`Раскрываю записи: ${done} из ${total}`, .4 * done / total));
    if (signal.aborted) return new Map();

    const found = findUsers();

    const rowData = [
      ...document.querySelectorAll("tr.mat-mdc-row")
    ].map((row, index) => {
      const time =
        clean(
          row.querySelector(
            ".cdk-column-time"
          )?.textContent
        ) || "время неизвестно";

      return {
        row,
        time,
        sortTime: parseTime(time),
        originalIndex: index
      };
    });

    const known = rowData.filter(item =>
      item.sortTime != null
    );

    // Хронологию состояний собираем от ранних строк к поздним.
    if (
      known.length > 1 &&
      known[0].sortTime >
      known.at(-1).sortTime
    ) {
      rowData.reverse();
    }

    const stamps = known.map(item => item.sortTime);
    journalRange = stamps.length ? { from: stamps.reduce((a, b) => Math.min(a, b)), to: stamps.reduce((a, b) => Math.max(a, b)) } : null;

    let sequence = 0;
    let read = 0;

    for (const item of rowData) {
      if (signal.aborted) return found;
      if (++read % 25 === 0) onProgress(`Читаю журнал: ${read} из ${rowData.length} строк`, .4 + .4 * read / rowData.length);
      await breathe();

      const cells = [
        ...item.row.querySelectorAll("td")
      ];

      for (const user of found.values()) {
        const cell = cells.find(td =>
          td.classList.contains(
            `cdk-column-${user.id}`
          )
        );

        if (!cell) continue;
        if (clean(cell.textContent)) {
          user.hasRecords = true;
          if (item.sortTime != null) user.lastAt = Math.max(user.lastAt ?? 0, item.sortTime);
        }

        readBannedServers(user, cell, {
          time: item.time,
          sortTime: item.sortTime,
          sequence: sequence++
        });

        const fragments = getFragments(cell);
        const webrtcBefore = user.webrtcProblems.length;

        for (
          let index = 0;
          index < fragments.length;
          index++
        ) {
          const fragment = fragments[index];

          const context = {
            time: item.time,
            sortTime: item.sortTime,
            sequence: sequence++
          };

          const raw = fragment.raw;
          const text = clean(raw);

          const source = microphoneSource(fragments, index);

          readAccess(user, raw);
          readCameraState(user, raw);

          readMicrophoneState(
            user,
            raw,
            context,
            source
          );

          // Значения устройств и кодеков могут быть
          // отдельными строками одного блока.
          let containsCodec = false;

          for (const line of raw.split(/\r?\n/)) {
            const normalized = clean(line);

            if (
              readCodec(
                user,
                normalized,
                context
              )
            ) {
              containsCodec = true;
            }

            readDeviceName(
              user,
              normalized
            );
          }

          // Фиксируем переходы камеры (имя → undefined → имя,
          // включена/выключена) после разбора всех строк блока.
          trackCameraHistory(user, context, source);

          // Чистые блоки audio:/video: не добавляем в события.
          if (
            !containsCodec ||
            VIDEO_ISSUE_RE.test(text) ||
            ISSUE_RE.test(text)
          ) {
            readEvents(
              user,
              videoEventText(
                fragments,
                index
              ),
              context
            );
          }
        }

        // Нераскрытая запись о сбое WebRTC могла не попасть во фрагменты — считаем по заголовку
        if (
          user.webrtcProblems.length === webrtcBefore &&
          [...cell.querySelectorAll("mat-expansion-panel-header")].some(header => WEBRTC_PROBLEM_RE.test(header.textContent))
        ) {
          readEvents(user, "Зафиксированы проблемы WebRTC", { time: item.time, sortTime: item.sortTime, sequence: sequence++ });
        }
      }
    }

    return found;
  }

  async function enrich(found, onProgress) {
    // Новые полосы браузеров (другой урок без перезагрузки) — сразу пометить для тёмной темы
    try { tagBrowserBars(); } catch (error) { /* не критично */ }

    const roles = typeof waitForUserBadges === "function" ? waitForUserBadges() : null;
    try {
      await readDeviceSessions(found, (done, total) => onProgress(`Уточняю устройства: ${done} из ${total}`, .8 + .2 * done / total));
    } catch (error) {
      console.warn("[ChMAF:TS] Не удалось прочитать полосу устройств:", error);
    }
    await roles;
    updateRoles(found);
  }

  function microphoneIcon(status) {
    const ns =
      "http://www.w3.org/2000/svg";

    const svg =
      document.createElementNS(ns, "svg");

    svg.setAttribute(
      "viewBox",
      "0 0 24 24"
    );
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("fill", "none");
    svg.setAttribute(
      "stroke",
      "currentColor"
    );
    svg.setAttribute(
      "stroke-width",
      "1.8"
    );
    svg.setAttribute(
      "stroke-linecap",
      "round"
    );
    svg.setAttribute(
      "stroke-linejoin",
      "round"
    );
    svg.setAttribute(
      "aria-hidden",
      "true"
    );
    svg.classList.add("mic-icon");

    function add(tag, attributes) {
      const element =
        document.createElementNS(ns, tag);

      for (
        const [name, value] of
        Object.entries(attributes)
      ) {
        element.setAttribute(
          name,
          value
        );
      }

      svg.append(element);
    }

    add("rect", {
      x: "9",
      y: "2.5",
      width: "6",
      height: "12",
      rx: "3"
    });

    add("path", {
      d: "M5 10.5a7 7 0 0 0 14 0M12 17.5V21M8.5 21h7"
    });

    if (status === "off") {
      add("path", {
        d: "M3 3l18 18"
      });
    }

    return svg;
  }

  // ─────────────────────────────────────────────
  // Интерфейс
  // ─────────────────────────────────────────────

  // Единый набор контурных иконок вместо эмодзи (❌ ♻️ 🔍)
  const UI_ICONS = {
    close: ["M6 6l12 12", "M18 6L6 18"],
    refresh: ["M20 11a8 8 0 0 0-14.9-3", "M4 4v4h4", "M4 13a8 8 0 0 0 14.9 3", "M20 20v-4h-4"],
    copy: ["M9 9h11v11H9z", "M5 15V5h10"],
    check: ["M5 12.5l4.5 4.5L19 7.5"],
    pulse: ["M3 12h4l3-8 4 16 3-8h4"],
    alert: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 7.5v5", "M12 16h.01"],
    warn: ["M10.3 4.3L2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z", "M12 9.5v4", "M12 17h.01"],
    switch: ["M17 3l4 4-4 4", "M3 7h18", "M7 21l-4-4 4-4", "M21 17H3"],
    repeat: ["M17 2l4 4-4 4", "M3 11V9a4 4 0 0 1 4-4h14", "M7 22l-4-4 4-4", "M21 13v2a4 4 0 0 1-4 4H3"],
    "check-circle": ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M8.5 12.5l2.5 2.5 4.5-5"],
    microphone: ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M19 11a7 7 0 0 1-14 0", "M12 18v3", "M8.5 21h7"],
    "microphone-off": ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M19 11a7 7 0 0 1-14 0", "M12 18v3", "M8.5 21h7", "M3 3l18 18"],
    camera: ["M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z", "M16 10.5l5-3v9l-5-3"],
    "camera-off": ["M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z", "M16 10.5l5-3v9l-5-3", "M3 3l18 18"],
    codecs: ["M4 6h9", "M17 6h3", "M15 4v4", "M4 12h3", "M11 12h9", "M9 10v4", "M4 18h11", "M19 18h1", "M17 16v4"],
    smartphone: ["M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z", "M11 18h2"],
    monitor: ["M4 5h16v11H4z", "M2 20h20"],
    pause: ["M8 5v14", "M16 5v14"]
  };

  function svgIcon(name, size = 16) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of UI_ICONS[name] || []) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  // Иконка + подпись одним элементом
  function iconLabel(icon, text, className = "", size = 14) {
    const node = el("span", className);
    node.append(svgIcon(icon, size), document.createTextNode(text));
    return node;
  }

  host = el("div");
  host.classList.add("chmaf-ts-keep"); // тёмная тема страницы не должна перекрашивать окно диагностики
  host.id =
    "webrtc-premium-diagnostics";

  Object.assign(host.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    pointerEvents: "none"
  });

  const shadow =
    host.attachShadow({
      mode: "open"
    });

  const style = el("style");

  style.textContent = `
    /* Оформление «corporate graphite» — как окна ChMAF (AF_helper, Userinfo, ChatHistory) */
    :host {
      color-scheme: dark;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI",
        Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 13.5px;
      color: #e2e8f0;
      -webkit-font-smoothing: antialiased;
    }

    * { box-sizing: border-box; }

    button,
    input { font: inherit; }

    .backdrop {
      position: fixed;
      inset: 0;
      background: rgba(3, 9, 22, .6);
      backdrop-filter: blur(6px);
      pointer-events: auto;
    }

    /* --- Окно --- */
    .panel {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: min(1180px, calc(100vw - 28px));
      max-height: min(88vh, 900px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background:
        radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
        #111827;
      border: 1px solid #344258;
      border-radius: 18px;
      box-shadow: 0 26px 70px rgba(3, 9, 22, .6), inset 0 1px rgba(255, 255, 255, .06);
      pointer-events: auto;
    }

    /* --- Шапка: ❌ слева, заголовок, «Обновить» справа --- */
    .header {
      position: relative;
      margin: 0 20px;
      padding: 16px 0 12px;
      border-bottom: 1px solid rgba(66, 104, 201, .15);
      cursor: grab;
      touch-action: none;
      user-select: none;
    }

    .header::after {
      content: '';
      position: absolute;
      bottom: -1px;
      left: 0;
      width: 40%;
      height: 1px;
      background: linear-gradient(90deg, rgba(66, 104, 201, .6), transparent);
    }

    .header:active { cursor: grabbing; }

    .topline,
    .actions,
    .summary,
    .card-head,
    .card-tools,
    .section-heading,
    .history-head {
      display: flex;
      align-items: center;
    }

    .topline { gap: 8px; }
    .heading { flex: 1; min-width: 0; }

    .card-head,
    .section-heading,
    .history-head {
      justify-content: space-between;
      gap: 12px;
    }

    h1 {
      margin: 0;
      color: #fefefe;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: .01em;
      text-shadow: 0 1px 2px rgba(0, 0, 0, .5);
    }

    .actions { gap: 8px; flex-shrink: 0; }

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 0 12px;
      color: #dce5f5;
      background: #1b283c;
      border: 1px solid #3c4d68;
      border-radius: 9px;
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
      text-shadow: 0 1px 2px rgba(0, 0, 0, .45);
      transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
    }

    .btn:hover:not(:disabled) {
      color: #fff;
      background: #293b56;
      border-color: #7799e2;
      transform: translateY(-1px);
    }

    .btn:disabled { opacity: .55; cursor: wait; }

    .btn-close {
      justify-content: center;
      width: 34px;
      padding: 0;
      font-size: 15px;
      line-height: 1;
      background: rgba(255, 116, 140, .08);
      border-color: rgba(255, 116, 140, .3);
    }

    .btn-close:hover:not(:disabled) {
      background: rgba(255, 116, 140, .16);
      border-color: rgba(255, 116, 140, .55);
    }

    /* --- Содержимое --- */
    .content {
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 14px 20px 18px;
      scrollbar-width: thin;
      scrollbar-color: rgba(66, 104, 201, .4) transparent;
    }

    .content::-webkit-scrollbar,
    .logs::-webkit-scrollbar,
    .history-body::-webkit-scrollbar { width: 4px; }

    .content::-webkit-scrollbar-thumb,
    .logs::-webkit-scrollbar-thumb,
    .history-body::-webkit-scrollbar-thumb { background: rgba(66, 104, 201, .3); border-radius: 8px; }

    /* Вкладки — сегментированный переключатель */
    .tabs {
      display: flex;
      gap: 4px;
      width: fit-content;
      margin-bottom: 12px;
      padding: 4px;
      background: #0d1625;
      border: 1px solid #344258;
      border-radius: 12px;
    }

    .tab {
      height: 32px;
      padding: 0 14px;
      color: #94a3b8;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 8px;
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
      transition: background-color .16s ease, color .16s ease;
    }

    .tab:hover { color: #fff; background: rgba(66, 104, 201, .16); }

    .tab.active {
      color: #fff;
      background: #4268c9;
      border-color: #7293ed;
      box-shadow: 0 4px 12px rgba(58, 96, 205, .3);
    }

    .tab[hidden],
    .tabs[hidden] { display: none; }

    /* Иконки историй в шапке карточки */
    .card-icons { display: flex; gap: 6px; flex: none; }

    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      padding: 0;
      color: #a9c0ff;
      background: #1b283c;
      border: 1px solid #3c4d68;
      border-radius: 9px;
      cursor: pointer;
      font-size: 15px;
      line-height: 1;
      transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
    }

    .icon-btn:hover { color: #fff; background: #293b56; border-color: #7799e2; transform: translateY(-1px); }
    .icon-btn:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }

    /* Итог по участнику */
    .verdict {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 12px 16px 0;
    }

    .verdict-chip {
      padding: 4px 10px;
      border: 1px solid;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1.35;
    }

    .verdict-chip.ok    { color: #86efac; background: rgba(69, 199, 52, .12);  border-color: rgba(69, 199, 52, .35); }
    .verdict-chip.bad   { color: #fca5a5; background: rgba(220, 20, 60, .12);  border-color: rgba(220, 20, 60, .38); }
    .verdict-chip.warn  { color: #fdba74; background: rgba(255, 140, 0, .12);  border-color: rgba(255, 140, 0, .38); }
    .verdict-chip.info  { color: #a9c0ff; background: rgba(66, 104, 201, .16); border-color: rgba(119, 153, 226, .45); }
    .verdict-chip.muted { color: #cbd5e1; background: rgba(148, 163, 184, .1); border-color: rgba(148, 163, 184, .28); font-weight: 600; }

    /* Оборудование одной строкой */
    .hw-row { display: flex; flex-wrap: wrap; gap: 6px; }

    .hw-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      min-width: 0;
      padding: 5px 10px;
      color: #e2e8f0;
      background: rgba(0, 0, 0, .22);
      border: 1px solid rgba(66, 104, 201, .18);
      border-radius: 9px;
      font-size: 12.5px;
      cursor: default;
    }

    .hw-chip .hw-name { min-width: 0; max-width: 210px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; }
    .hw-chip .hw-status { flex: none; padding: 0 6px; border-radius: 6px; font-size: 11px; font-weight: 800; color: #cbd5e1; background: rgba(148, 163, 184, .15); }
    .hw-chip.good .hw-status { color: #86efac; background: rgba(69, 199, 52, .15); }
    .hw-chip.bad { border-color: rgba(220, 20, 60, .4); }
    .hw-chip.bad .hw-status { color: #fca5a5; background: rgba(220, 20, 60, .18); }
    .hw-chip.warn { border-color: rgba(255, 140, 0, .38); }
    .hw-chip.warn .hw-name { color: #fdba74; }

    .hw-details { margin-top: 8px; }

    /* Итоги сверху */
    .summary {
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 14px;
    }

    .metric {
      display: inline-flex;
      align-items: baseline;
      padding: 7px 12px;
      color: #94a3b8;
      background: #1a2536;
      border: 1px solid #344258;
      border-radius: 10px;
      font-size: 12.5px;
    }

    .metric strong {
      margin-right: 6px;
      color: #fff;
      font-size: 15px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }

    .search {
      width: min(280px, 100%);
      min-height: 36px;
      margin-left: auto;
      padding: 0 12px;
      color: #edf2fb;
      background: #0d1625;
      border: 1px solid #3a4961;
      border-radius: 10px;
      outline: none;
      transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
    }

    .search::placeholder { color: #7d8ca6; }

    .search:focus {
      background: #142034;
      border-color: #829fff;
      box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
    }

    /* --- Карточки участников --- */
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 365px), 1fr));
      align-items: start;
      gap: 14px;
    }

    .card {
      min-width: 0;
      overflow: hidden;
      background: #1a2536;
      border: 1px solid #344258;
      border-radius: 14px;
    }

    .card-head {
      flex-wrap: wrap;
      padding: 14px 16px;
      background: #162133;
      border-bottom: 1px solid #344258;
    }

    .role {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      width: fit-content;
      margin: 0;
      padding: 3px 11px;
      border: 1px solid;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
    }

    /* Ученик — красный, преподаватель — синий: как подписи (У)/(П) в журнале */
    .role.role-student { color: #fca5a5; background: rgba(220, 20, 60, .12); border-color: rgba(220, 20, 60, .35); }
    .role.role-student::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #fca5a5; }
    .role.role-teacher { color: #a9c0ff; background: rgba(66, 104, 201, .16); border-color: rgba(119, 153, 226, .45); }
    .role.role-teacher::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #a9c0ff; }
    .role.role-unknown { color: #cbd5e1; background: rgba(148, 163, 184, .12); border-color: rgba(148, 163, 184, .3); }

    .id {
      display: block;
      max-width: 100%;
      margin-top: 5px;
      overflow-wrap: anywhere;
      color: #94a3b8;
      font: 600 12px 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .badges { display: flex; flex-wrap: wrap; gap: 6px; }

    .badge {
      padding: 4px 10px;
      border: 1px solid;
      border-radius: 999px;
      white-space: nowrap;
      font-size: 11.5px;
      font-weight: 700;
    }

    .badge.ok { color: #86efac; background: rgba(69, 199, 52, .12); border-color: rgba(69, 199, 52, .35); }
    .badge.bad { color: #fca5a5; background: rgba(220, 20, 60, .12); border-color: rgba(220, 20, 60, .35); }
    .badge.warn { color: #fdba74; background: rgba(255, 140, 0, .12); border-color: rgba(255, 140, 0, .38); cursor: help; }

    .section { padding: 14px 16px 0; }
    .last-section { padding-bottom: 16px; }

    .section-title {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      margin: 0 0 8px;
      color: #fefefe;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .section-title::after {
      content: '';
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, rgba(66, 104, 201, .4), transparent);
    }

    .facts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .fact {
      min-width: 0;
      padding: 9px 11px;
      background: rgba(0, 0, 0, .22);
      border: 1px solid rgba(66, 104, 201, .15);
      border-left: 3px solid #3c4d68;
      border-radius: 10px;
    }

    .fact.good { border-left-color: #86efac; }
    .fact.warn { border-left-color: #fca5a5; background: rgba(220, 20, 60, .07); }
    .fact.missing { border-left-color: #fdba74; background: rgba(255, 140, 0, .07); }
    .fact.missing .fact-label { color: #fdba74; }
    .fact.missing .fact-value { color: #fed7aa; font-weight: 700; }

    .fact-label {
      margin-bottom: 4px;
      color: #94a3b8;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .04em;
    }

    .fact-value {
      overflow-wrap: anywhere;
      color: #f1f5f9;
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.45;
    }

    .device-line { display: flex; align-items: flex-start; gap: 8px; }
    .mic-icon { flex: none; color: #7d8ca6; }
    .good .mic-icon { color: #86efac; }
    .warn .mic-icon { color: #fca5a5; }

    .device-hint {
      display: block;
      margin-top: 6px;
      color: #fca5a5;
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1.45;
    }

    .card-tools { flex-wrap: wrap; gap: 6px; padding: 12px 16px 0; }

    .tool-btn,
    .sort-btn {
      color: #dce5f5;
      background: #1b283c;
      border: 1px solid #3c4d68;
      border-radius: 9px;
      cursor: pointer;
      font-size: 12px;
      font-weight: 600;
      transition: background-color .16s ease, border-color .16s ease;
    }

    .tool-btn { min-height: 30px; padding: 0 10px; }
    .sort-btn { min-height: 26px; padding: 0 8px; white-space: nowrap; font-size: 11.5px; }

    .tool-btn:hover,
    .sort-btn:hover { color: #fff; background: #293b56; border-color: #7799e2; }

    .badge.info { color: #a9c0ff; background: rgba(66, 104, 201, .16); border-color: rgba(119, 153, 226, .45); cursor: help; }

    /* Периоды подключения с разных устройств */
    .sessions { max-height: 290px; overflow: auto; margin: 0; padding: 0; list-style: none; scrollbar-width: thin; scrollbar-color: rgba(66, 104, 201, .4) transparent; }

    .session {
      padding: 7px 10px;
      background: rgba(0, 0, 0, .22);
      border: 1px solid rgba(66, 104, 201, .15);
      border-left: 3px solid #617fbd;
      border-radius: 10px;
    }

    .session + .session { margin-top: 6px; }

    .session-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .session-device { color: #f1f5f9; font-size: 13px; font-weight: 700; overflow-wrap: anywhere; }
    .session-time { flex: none; color: #a9c0ff; font: 700 12.5px 'JetBrains Mono', ui-monospace, Consolas, monospace; }
    .session-os { margin-top: 2px; color: #94a3b8; font-size: 12px; }

    .session-gap {
      margin: 4px 0 4px 12px;
      padding-left: 10px;
      color: #fdba74;
      border-left: 2px dashed rgba(253, 186, 116, .5);
      font-size: 12px;
      font-weight: 600;
    }

    /* Строка «Зафиксированы проблемы WebRTC: N» над событиями */
    .webrtc-line {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 10px;
      margin-bottom: 6px;
      padding: 7px 10px;
      border: 1px solid;
      border-left-width: 3px;
      border-radius: 9px;
      font-size: 12.5px;
      cursor: help;
    }

    .webrtc-line.has { color: #fed7aa; background: rgba(255, 140, 0, .08); border-color: rgba(255, 140, 0, .3); border-left-color: #fdba74; }
    .webrtc-line.none { color: #94a3b8; background: rgba(0, 0, 0, .18); border-color: rgba(66, 104, 201, .15); border-left-color: #3c4d68; }
    .webrtc-line { flex-wrap: nowrap; white-space: nowrap; }
    .webrtc-line-label { flex: none; }
    .webrtc-line-count { color: #fff; font-weight: 800; font-variant-numeric: tabular-nums; }
    .webrtc-line.none .webrtc-line-count { color: #94a3b8; font-weight: 600; }
    .webrtc-line-range { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #94a3b8; font: 600 11.5px 'JetBrains Mono', ui-monospace, Consolas, monospace; }

    /* Журнал событий */
    .logs {
      max-height: 210px;
      overflow: auto;
      margin: 0;
      padding: 0 4px 0 0;
      list-style: none;
      scrollbar-width: thin;
      scrollbar-color: rgba(66, 104, 201, .4) transparent;
    }

    .log {
      margin-top: 6px;
      padding: 7px 10px;
      color: #fecdd3;
      background: rgba(220, 20, 60, .07);
      border-left: 3px solid #fca5a5;
      border-radius: 0 8px 8px 0;
      overflow-wrap: anywhere;
      font: 12.5px/1.5 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .log.platform {
      color: #c7d6ff;
      background: rgba(66, 104, 201, .1);
      border-left-color: #92afff;
    }

    .empty {
      padding: 12px;
      color: #94a3b8;
      border: 1px dashed rgba(66, 104, 201, .3);
      border-radius: 10px;
      font-size: 12.5px;
      line-height: 1.5;
    }

    .notice { min-height: 17px; margin: 12px 0 0; color: #7d8ca6; font-size: 11.5px; }

    /* --- Бан серверов --- */
    .ban-list { margin: 0; padding: 0; list-style: none; }
    .ban-entry { padding: 12px 16px; border-bottom: 1px solid rgba(52, 66, 88, .6); }
    .ban-entry:last-child { border-bottom: 0; }

    .ban-time {
      display: block;
      margin-bottom: 6px;
      color: #94a3b8;
      font: 700 11.5px 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .ban-server {
      display: block;
      margin-top: 6px;
      padding: 8px 10px;
      color: #fca5a5;
      background: rgba(220, 20, 60, .08);
      border: 1px solid rgba(220, 20, 60, .3);
      border-radius: 9px;
      overflow-wrap: anywhere;
      font: 12px/1.5 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    /* --- Окно истории (микрофон / камера / кодеки) --- */
    .history-overlay {
      position: fixed;
      inset: 0;
      z-index: 3;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background: rgba(3, 9, 22, .6);
      backdrop-filter: blur(4px);
      pointer-events: auto;
    }

    .history-window {
      width: min(620px, 100%);
      max-height: min(78vh, 760px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background: #111827;
      border: 1px solid #344258;
      border-radius: 18px;
      box-shadow: 0 26px 70px rgba(3, 9, 22, .6);
    }

    .history-head {
      flex-direction: row-reverse;
      justify-content: flex-end;
      position: relative;
      margin: 0 18px;
      padding: 16px 0 12px;
      border-bottom: 1px solid rgba(66, 104, 201, .15);
    }

    .history-title { margin: 0; color: #fefefe; font-size: 15px; font-weight: 700; }
    .history-subtitle { margin: 4px 0 0; color: #a6b4cb; font-size: 12.5px; overflow-wrap: anywhere; }

    .history-close {
      flex: none;
      width: 34px;
      height: 34px;
      color: #ffb0be;
      background: rgba(255, 116, 140, .08);
      border: 1px solid rgba(255, 116, 140, .3);
      border-radius: 9px;
      cursor: pointer;
      font-size: 15px;
    }

    .history-close:hover { background: rgba(255, 116, 140, .16); border-color: rgba(255, 116, 140, .55); }

    .history-body {
      min-height: 0;
      overflow: auto;
      padding: 14px 18px 18px;
      scrollbar-width: thin;
      scrollbar-color: rgba(66, 104, 201, .4) transparent;
    }

    .history-heading { flex: 1; min-width: 0; }
    .history-switch { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 18px 0; }
    .history-switch .tabs { margin-bottom: 0; }
    .history-switch .tab { display: inline-flex; align-items: center; gap: 7px; }
    .history-switch .tab svg { width: 15px; height: 15px; }

    .ht-now { display: flex; flex-wrap: wrap; gap: 8px; }
    .ht-now-item { display: flex; flex-direction: column; gap: 1px; min-width: 130px; padding: 9px 13px; background: #1a2536; border: 1px solid #344258; border-radius: 10px; }
    .ht-now-item span, .ht-now-item small { color: #a6b4cb; font-size: 12px; }
    .ht-now-item b { color: #f1f5f9; font-size: 16px; overflow-wrap: anywhere; } .ht-now-item b.ht-device { font-size: 14px; line-height: 1.5; }
    .ht-now-item.on b { color: #86efac; } .ht-now-item.off b { color: #fca5a5; } .ht-now-item.none b { color: #fdba74; }

    .ht-scale { margin-top: 16px; }
    .ht-track { display: flex; align-items: center; gap: 10px; } .ht-track + .ht-track { margin-top: 6px; }
    .ht-track-name { flex: none; width: 44px; color: #a6b4cb; font-size: 12.5px; }
    .ht-bar { position: relative; flex: 1; height: 26px; overflow: hidden; background: rgba(148, 163, 184, .14); border-radius: 7px; }
    .ht-bar i { position: absolute; top: 0; bottom: 0; min-width: 2px; overflow: hidden; padding: 0 8px; box-sizing: border-box; color: #0b1322; font: 700 12.5px/26px inherit; font-style: normal; font-size: 12.5px; font-weight: 700; line-height: 26px; white-space: nowrap; text-overflow: ellipsis; }
    .ht-bar i:empty { padding: 0; }
    :is(.ht-bar, .ht-totals) i.on { background: #4ade80; } :is(.ht-bar, .ht-totals) i.off { background: #f87171; } :is(.ht-bar, .ht-totals) i.none { background: #fb923c; } :is(.ht-bar, .ht-totals) i.codec { background: #8fb0ff; }
    .ht-bar i + i { box-shadow: inset 1px 0 #111827; }
    .ht-axis { display: flex; justify-content: space-between; margin-top: 4px; color: #a6b4cb; font-size: 12px; font-variant-numeric: tabular-nums; } .has-names .ht-axis { margin-left: 54px; }
    .ht-totals { display: flex; flex-wrap: wrap; gap: 4px 16px; margin: 8px 0 0; color: #dce5f5; font-size: 13px; }
    .ht-totals span { display: inline-flex; align-items: center; gap: 7px; } .ht-totals i { width: 10px; height: 10px; border-radius: 3px; }

    .ht-list { margin: 16px 0 0; padding: 0; list-style: none; }
    .ht-row { display: grid; grid-template-columns: 66px minmax(0, 1fr) auto; gap: 12px; align-items: start; padding: 10px 2px; border-top: 1px solid rgba(52, 66, 88, .7); }
    .ht-time { padding-top: 2px; color: #dce5f5; font-size: 13.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .ht-time small { display: block; color: #a6b4cb; font-size: 12px; font-weight: 500; }
    .ht-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; } .ht-main small { color: #a6b4cb; font-size: 12.5px; line-height: 1.4; overflow-wrap: anywhere; }
    .ht-steps { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 7px; } .ht-arrow { color: #7d8ca6; }
    .ht-chip { padding: 2px 9px; border-radius: 7px; font-size: 13px; font-weight: 700; line-height: 1.5; }
    .ht-chip.on { color: #86efac; background: rgba(74, 222, 128, .14); } .ht-chip.off { color: #fca5a5; background: rgba(248, 113, 113, .15); }
    .ht-chip.none { color: #fdba74; background: rgba(251, 146, 60, .15); } .ht-chip.codec { color: #bfd0ff; background: rgba(119, 153, 226, .18); }
    /* Промежуточные состояния бледнее: важно, чем всё закончилось */
    .ht-row .ht-chip:not(:last-child):not(.codec) { opacity: .6; }
    .ht-lasted { padding-top: 3px; color: #a6b4cb; font-size: 12.5px; white-space: nowrap; font-variant-numeric: tabular-nums; }

    button:focus-visible,
    input:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }

    @media (max-width: 650px) {
      .net-table { grid-template-columns: 1fr 1fr; } .net-table .ts-strip, .net-axis { grid-column: 1 / -1; } .net-axis-space { display: none; }
      .panel { max-height: calc(100vh - 20px); border-radius: 16px; }
      .header { margin: 0 12px; }
      .btn-label { display: none; }
      .btn { padding: 0 9px; }
      .content { padding: 11px 12px 14px; }
      .search { width: 100%; margin-left: 0; }
      .section-heading { align-items: flex-start; }
    }

    @media (prefers-reduced-motion: reduce) {
      * { transition: none !important; }
    }
  `;

  // Во время перетаскивания окна размытие всей страницы под подложкой
  // пересчитывалось бы на каждом кадре — на время drag его выключаем.
  style.textContent += `
    .backdrop.is-dragging {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  `;

  // Премиум-слой: появление окна, иконки, состояния загрузки, акценты карточек
  style.textContent += `
    @keyframes ts-fade { from { opacity: 0; } }
    @keyframes ts-panel-in { from { opacity: 0; transform: translate(-50%, calc(-50% + 12px)) scale(.985); } }
    @keyframes ts-card-in { from { opacity: 0; transform: translateY(10px); } }
    @keyframes ts-spin { to { transform: rotate(360deg); } }
    @keyframes ts-shimmer { from { background-position: 100% 50%; } to { background-position: 0 50%; } }

    .backdrop { animation: ts-fade .2s ease backwards; }
    .panel { animation: ts-panel-in .26s cubic-bezier(.2, .8, .2, 1) backwards; }
    .panel:focus { outline: none; }

    h1 { display: flex; align-items: center; gap: 9px; }
    h1 svg { flex: none; color: #9ab5ff; }
    .subtitle { margin: 3px 0 0; color: #7d8ca6; font-size: 11.5px; font-variant-numeric: tabular-nums; }

    .btn svg { flex: none; }
    .btn-close { color: #ffb0be; }
    .btn-copy:disabled { cursor: not-allowed; }
    .btn.is-loading svg { animation: ts-spin .9s linear infinite; }
    .btn.is-done { color: #86efac; background: rgba(69, 199, 52, .12); border-color: rgba(69, 199, 52, .45); }
    .history-close { display: inline-flex; align-items: center; justify-content: center; padding: 0; }

    /* Карточки: цветная кромка по тяжести, подъём при наведении */
    .card {
      --sev: transparent;
      position: relative;
      transition: border-color .18s ease, box-shadow .18s ease;
    }
    /* Кромка — псевдоэлемент поверх шапки карточки (inset-тень шапка бы перекрыла) */
    .card::before {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 3px;
      background: var(--sev);
      pointer-events: none;
      z-index: 1;
    }
    .card.sev-bad { --sev: linear-gradient(90deg, #f87171, rgba(248, 113, 113, .15)); }
    .card.sev-warn { --sev: linear-gradient(90deg, #fbbf24, rgba(251, 191, 36, .15)); }
    .card.sev-ok { --sev: linear-gradient(90deg, #4ade80, rgba(74, 222, 128, .15)); }
    .card:hover { border-color: #4a5d7c; box-shadow: 0 12px 30px rgba(3, 9, 22, .38); }

    .grid.enter > .card { animation: ts-card-in .32s cubic-bezier(.2, .8, .2, 1) backwards; }
    .grid.enter > .card:nth-child(2) { animation-delay: .05s; }
    .grid.enter > .card:nth-child(3) { animation-delay: .1s; }
    .grid.enter > .card:nth-child(4) { animation-delay: .15s; }
    .grid.enter > .card:nth-child(n+5) { animation-delay: .2s; }

    .metric.bad { background: rgba(220, 20, 60, .08); border-color: rgba(220, 20, 60, .35); }
    .metric.bad strong { color: #fca5a5; }
    .metric.warn { background: rgba(255, 140, 0, .08); border-color: rgba(255, 140, 0, .38); }
    .metric.warn strong { color: #fdba74; }

    /* Чипы итога и иконки вместо эмодзи */
    .verdict-chip { display: inline-flex; align-items: center; gap: 6px; }
    .verdict-chip svg { flex: none; }
    .hw-chip .hw-icon { display: inline-flex; flex: none; color: #94a3b8; }
    .hw-chip.good .hw-icon { color: #86efac; }
    .hw-chip.bad .hw-icon { color: #fca5a5; }
    .hw-chip.warn .hw-icon { color: #fdba74; }
    .session-device { display: inline-flex; align-items: center; gap: 7px; }
    .session-device svg { flex: none; color: #a9c0ff; }
    .session-gap { display: flex; align-items: center; gap: 6px; }
    .session-gap svg { flex: none; }
    .session.is-mac { border-left-color: #fbbf24; background: rgba(245, 158, 11, .12); }
    .session.is-mac .session-os { color: #fde08a; font-weight: 700; }
    .mac-hint { display: flex; align-items: center; gap: 8px; margin-top: 6px; padding: 7px 10px; color: #fde08a; background: rgba(245, 158, 11, .14); border: 1px solid rgba(245, 158, 11, .36); border-radius: 8px; font-size: 12.5px; font-weight: 600; }
    .mac-hint svg { flex: none; }
    .webrtc-line-label { display: inline-flex; align-items: center; gap: 6px; }
    .webrtc-line.has .webrtc-line-label svg { color: #fdba74; }

    /* Скелетон на время первого чтения журнала */
    /* Связь: задержка и потери в обе стороны */
    .section-heading { margin-bottom: 8px; }
    .section-heading .section-title { margin-bottom: 0; }
    .progress { position: relative; height: 24px; margin: 0 20px; }
    .progress::before, .progress > i { content: ""; position: absolute; inset: 6px 0 auto 0; height: 4px; border-radius: 2px; background: rgba(148, 163, 184, .16); }
    .progress > i { background: linear-gradient(90deg, #4268c9, #8fb0ff); transform: scaleX(0); transform-origin: 0 50%; transition: transform .2s ease-out; }
    .progress-text { position: absolute; top: 11px; left: 0; color: #a6b4cb; font-size: 12px; font-variant-numeric: tabular-nums; }
    .progress { height: 30px; transition: height .3s ease .5s, opacity .3s ease .3s; }
    .progress.is-done { height: 0; opacity: 0; }
    .summary .tabs { margin-bottom: 0; margin-right: 4px; }
    .tab-network { display: inline-flex; align-items: center; gap: 7px; }
    .tab-dot { width: 8px; height: 8px; border-radius: 50%; background: #64748b; }
    [data-tone="good"] .tab-dot { background: #4ade80; } [data-tone="warn"] .tab-dot { background: #fbbf24; } [data-tone="bad"] .tab-dot { background: #fb7185; }
    [data-tone="load"] .tab-dot { animation: ts-fade .7s ease-in-out infinite alternate; }

    .panel.is-wide { width: min(1560px, calc(100vw - 28px)); max-height: 94vh; }
    .grid.is-network { grid-template-columns: minmax(0, 1fr); }
    .net-source { margin: 0; color: #a6b4cb; font-size: 13px; line-height: 1.5; text-wrap: pretty; } .net-source b { color: #dce5f5; }
    .net-warn { margin: 0 0 12px; padding: 9px 13px; color: #fdba74; background: rgba(253, 186, 116, .1); border: 1px solid rgba(253, 186, 116, .35); border-radius: 10px; font-size: 13px; line-height: 1.45; }
    .net-wait { padding: 18px; color: #a6b4cb; }

    .skeleton { padding: 16px; pointer-events: none; }
    .sk {
      border-radius: 8px;
      background: linear-gradient(90deg, rgba(148, 163, 184, .08) 25%, rgba(148, 163, 184, .18) 37%, rgba(148, 163, 184, .08) 63%);
      background-size: 400% 100%;
      animation: ts-shimmer 1.4s ease infinite;
    }
    .sk-title { width: 42%; height: 22px; margin-bottom: 14px; border-radius: 999px; }
    .sk-line { height: 12px; margin-bottom: 10px; }
    .sk-line.short { width: 60%; }
    .sk-block { height: 64px; margin-top: 14px; }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; }
    }
  `;

  style.textContent += TS_STATS.compareCss;

  const backdrop = el("div", "backdrop");
  const panel = el("section", "panel");

  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Диагностика WebRTC");

  const header = el("header", "header");
  const topline = el("div", "topline");
  const heading = el("div");

  heading.className = "heading";
  const title = el("h1");
  title.append(svgIcon("pulse", 18), document.createTextNode("Диагностика WebRTC"));
  const subtitle = el("p", "subtitle", "Читаю журнал…");
  heading.append(title, subtitle);

  const actions = el("div", "actions");
  const refreshButton = el("button", "btn");

  refreshButton.type = "button";
  refreshButton.title = "Обновить данные";
  refreshButton.setAttribute("aria-label", "Обновить данные");
  refreshButton.append(svgIcon("refresh"), el("span", "btn-label", "Обновить"));

  const closeButton = el("button", "btn btn-close");
  closeButton.append(svgIcon("close"));
  closeButton.type = "button";
  closeButton.title = "Закрыть";
  closeButton.setAttribute("aria-label", "Закрыть");

  const copyButton = el("button", "btn btn-copy");
  copyButton.type = "button";
  copyButton.title = "Скопировать краткий отчёт по участникам (для чата или Jira)";
  copyButton.setAttribute("aria-label", "Скопировать отчёт");
  copyButton.append(svgIcon("copy"), el("span", "btn-label", "Копировать"));
  copyButton.disabled = true;

  actions.append(copyButton, refreshButton);
  topline.append(closeButton, heading, actions);
  header.append(topline);

  const content = el("div", "content");
  const tabs = el("div", "tabs");
  const diagnosticsTab = el("button", "tab active", "Журнал");
  diagnosticsTab.type = "button";

  const bannedTab = el("button", "tab", "Бан серверов");
  bannedTab.type = "button";
  bannedTab.hidden = true;

  const networkTab = el("button", "tab tab-network");
  networkTab.type = "button";
  networkTab.append(el("i", "tab-dot"), document.createTextNode("Связь"));

  tabs.append(diagnosticsTab, networkTab, bannedTab);

  // Полоса чтения под шапкой
  const progress = el("div", "progress");
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", "Чтение журнала");
  const progressBar = el("i");
  const progressText = el("span", "progress-text");
  progress.append(progressBar, progressText);
  function setProgress(text, share) {
    progress.classList.remove("is-done");
    progressText.textContent = text;
    progressBar.style.transform = `scaleX(${share})`;
    progress.setAttribute("aria-valuenow", String(Math.round(share * 100)));
  }

  const summary = el("div", "summary");
  const grid = el("div", "grid");
  const notice = el("p", "notice");
  const search = el("input", "search");

  search.type = "search";
  search.placeholder = "Поиск по ID и логам";
  search.setAttribute("aria-label", "Поиск участников");

  content.append(summary, grid, notice);
  panel.append(header, progress, content);
  shadow.append(style, backdrop, panel);
  document.body.append(host);
  panel.tabIndex = -1;
  panel.focus({ preventScroll: true }); // клавиатура сразу работает внутри окна

  const expandedHardware = new Set();

  // Вкладка «Связь». Данные не из журнала, а из замеров видеосервера: их считает TS_STATS.
  // undefined — ещё грузим, null — замеров нет
  let network;
  let networkError = "", networkEmpty = "";
  async function loadNetwork(force) {
    networkError = networkEmpty = "";
    try {
      network = await TS_STATS.summary(force);
      if (!network) networkEmpty = await TS_STATS.whyEmpty();
    }
    catch (error) { network = null; networkError = error.message; }
    if (!signal.aborted && (users.length || activeTab === "network")) render();
  }
  const networkOf = (user) => network?.people.find(person => person.id === String(user.id));
  function renderNetwork() {
    const source = el("p", "net-source");
    source.append(
      el("b", "", "Откуда данные. "),
      document.createTextNode("Видеосервер Janus сам измеряет задержку и потери каждые 10 секунд. По ним же строится график страницы на вкладке «Статистика».")
    );
    if (network === undefined) {
      grid.replaceChildren(source, el("div", "net-wait", "Загружаю замеры…"));
      return;
    }
    if (!network) {
      grid.replaceChildren(source, el("div", "empty", networkError
        ? `Замеры не загрузились: ${networkError}. Нажмите «Обновить».`
        : networkEmpty || "Замеров по этому уроку нет."));
      return;
    }

    grid.replaceChildren(source, ...network.warnings.map(text => el("p", "net-warn", text)), TS_STATS.compare(network));
  }

  function addFact(parent, label, value, tone = "") {
    const fact = el("div", `fact ${tone}`.trim());
    fact.append(el("div", "fact-label", label), el("div", "fact-value", value));
    parent.append(fact);
  }

  function addMicrophoneFact(parent, user) {
    const { mic, micStatus } = user.devices;
    const hasDevice = !unknown(mic);
    const stereoMixer = hasDevice && /стерео|stereo|mixer|микшер/i.test(mic);
    const tone =
      !hasDevice
        ? "missing"
        : micStatus === "off"
          ? "warn"
          : micStatus === "on"
            ? "good"
            : "";
    const fact = el("div", `fact ${tone}`.trim());
    const label = el("div", "fact-label", "Микрофон");
    const value = el("div", "fact-value");
    const line = el("div", "device-line");
    const deviceName =
      hasDevice
        ? mic
        : "Микрофон";
    const description =
      micStatus === "on"
        ? `${deviceName} · включён`
        : micStatus === "off"
          ? `${deviceName} · отключён`
          : hasDevice
            ? `${mic} · статус неизвестен`
            : "не определён";

    line.append(microphoneIcon(micStatus), el("span", "", description));
    value.append(line);

    if (micStatus === "off") {
      value.append(
        el("span", "device-hint", "Если вы не отключали микрофон, проверьте доступ к нему в настройках операционной системы.")
      );
    } else if (stereoMixer) {
      value.append(el("span", "device-hint", "Выбран стереомикшер — НУЖНО изменить на микрофон."));
    }

    fact.append(label, value);
    parent.append(fact);
  }

  function cameraDescription(user) {
    const { camera, cameraStatus } = user.devices;
    if (unknown(camera)) {
      return {
        text: "не определена",
        tone: "missing"
      };
    }
    if (cameraStatus === "on") return { text: `${camera} · включена`, tone: "good" };
    if (cameraStatus === "off") return { text: `${camera} · выключена`, tone: "" };
    return { text: `${camera} · статус неизвестен`, tone: "" };
  }

  // «2026.10.15 17:38:24» → дата и «17:38»
  function splitStamp(stamp) {
    const text = String(stamp || "");
    const time = /(\d{1,2}:\d{2})(?::\d{2})?\s*$/.exec(text);
    return { date: clean(text.slice(0, time ? time.index : text.length)), hm: time ? time[1] : text };
  }

  function webrtcProblemsSummary(user) {
    const list = [...user.webrtcProblems].sort((a, b) => compareByTime(a, b, false));
    const count = list.length;
    if (!count) return { count, range: "" };

    const first = splitStamp(list[0].time);
    const last = splitStamp(list[count - 1].time);
    const sameDay = first.date === last.date;
    const range = count === 1
      ? first.hm
      : sameDay
        ? `${first.hm} → ${last.hm}`
        : `${list[0].time} → ${list[count - 1].time}`;
    return { count, range };
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  const shortBrowser = (session) => clean(String(session.browser || session.label || "").split(/\s+/)[0]) || "браузер";

  /** Насколько серьёзно, что микрофон отключали: null — нечего сказать.
   *  Плохо, когда он молчал больше половины времени, а не когда его выключили перед выходом. */
  function microphoneVerdict(user) {
    const isOff = user.devices.micStatus === "off";
    const entries = user.history.microphone.filter(entry => entry.sortTime != null).sort((a, b) => compareByTime(a, b, false));
    const total = entries.length ? user.lastAt - entries[0].sortTime : 0;
    if (total < 1000) return isOff ? { tone: "bad", text: "микрофон отключён" } : null; // времени нет — судим по последней записи
    const off = entries.reduce((sum, entry, i) =>
      entry.state === "off" ? sum + (entries[i + 1]?.sortTime ?? user.lastAt) - entry.sortTime : sum, 0);
    if (off > total / 2) return { tone: "bad", text: `микрофон был отключён ${spanText(off)} из ${spanText(total)}` };
    return isOff ? { tone: "muted", text: "микрофон выключен в конце" } : null;
  }

  function verdictItems(user) {
    const items = [];
    const errors = user.errors.length;
    const webrtc = user.webrtcProblems.length;
    const sessions = user.sessions || [];
    const { mic } = user.devices;
    const micVerdict = microphoneVerdict(user);

    if (errors) items.push({ tone: "bad", icon: "alert", text: `${errors} ${plural(errors, "событие", "события", "событий")} подключения` });
    if (webrtc) items.push({ tone: "warn", icon: "warn", text: `${webrtc} ${plural(webrtc, "сбой", "сбоя", "сбоев")} WebRTC` });

    if (sessions.length > 1) {
      const devices = new Set(sessions.map(item => `${item.browser}|${item.os}`.toLowerCase()));
      items.push(devices.size > 1
        ? { tone: "info", icon: "switch", text: `устройств: ${devices.size}, подключений: ${sessions.length}` }
        : { tone: "info", icon: "repeat", text: `переподключался ${sessions.length - 1} ${plural(sessions.length - 1, "раз", "раза", "раз")}` });
    }

    if (!unknown(mic) && /стерео|stereo|mixer|микшер/i.test(mic)) items.push({ tone: "bad", icon: "microphone", text: "стереомикшер вместо микрофона" });
    else if (micVerdict) items.push({ icon: "microphone-off", ...micVerdict });

    // Камера и «не определён» видны в строке «Оборудование» — здесь не повторяем

    if (!items.some(item => item.tone === "bad" || item.tone === "warn")) {
      items.unshift(user.hasRecords
        ? { tone: "ok", icon: "check-circle", text: "В журнале проблем нет" }
        : { tone: "muted", icon: "alert", text: "Записей в журнале нет" });
    }
    return items;
  }

  function deviceIcon(session) {
    return /android|ios|iphone|ipad/i.test(`${session.os} ${session.browser}`) ? "smartphone" : "monitor";
  }

  // macOS на компьютере (iPhone и iPad пишут «like Mac OS X» — это не они)
  const isMac = session => {
    const text = `${session.os} ${session.browser}`;
    return /mac\s?os|macintosh/i.test(text) && !/iphone|ipad|\bios\b/i.test(text);
  };

  function addSessionsSection(card, user) {
    const sessions = user.sessions || [];
    if (!sessions.length) return;

    const section = el("section", "section");
    const devices = new Set(sessions.map(s => `${s.browser}|${s.os}`.toLowerCase()));
    const title = sessions.length > 1
      ? `Подключения: ${sessions.length}`
      : "Подключение";
    section.append(el("h3", "section-title", title));

    const list = el("ol", "sessions");

    sessions.forEach((session, index) => {
      if (index > 0) {
        const prev = sessions[index - 1];
        const [ended, started] = [minutesOf(prev.end), minutesOf(session.start)];
        let gap = ended == null || started == null ? NaN : started - ended; // без времени перерыв не считаем
        if (gap < -720) gap += 1440; // урок через полночь
        const changed = `${prev.browser}|${prev.os}` !== `${session.browser}|${session.os}`;
        if (Number.isFinite(gap) || changed) {
          const parts = [];
          if (Number.isFinite(gap) && gap > 0) parts.push(`перерыв ${gap} мин`);
          if (Number.isFinite(gap) && gap <= 0) parts.push("переподключение без перерыва");
          if (changed) parts.push("смена устройства/браузера");
          const gapItem = el("li", "session-gap");
          gapItem.append(svgIcon("pause", 13), document.createTextNode(parts.join(" · ")));
          list.append(gapItem);
        }
      }

      const item = el("li", "session");
      const head = el("div", "session-head");
      head.append(
        iconLabel(deviceIcon(session), session.browser, "session-device", 15),
        el("span", "session-time", `${session.start || "?"} → ${session.end || "?"}`)
      );
      item.append(head);
      if (session.os) item.append(el("div", "session-os", session.os));
      if (isMac(session)) item.classList.add("is-mac");
      list.append(item);
    });

    section.append(list);
    if (sessions.some(isMac)) {
      section.append(iconLabel("warn", "Возможен «макобаг»: предложите пользователю перезагрузить устройство", "mac-hint", 15));
    }
    card.append(section);
  }

  function addLogSection(card, user, type) {
    const isError = type === "error";
    const section = el("section", `section ${isError ? "last-section" : ""}`.trim());
    const sectionHeading = el("div", "section-heading");
    sectionHeading.append(el("h3", "section-title", isError ? "События подключения" : "Платформа и приложение"));

    if (isError && user.errors.length > 1) {
      const sortButton = el("button", "sort-btn", eventsNewestFirst ? "↓ Сначала поздние" : "↑ Сначала ранние");
      sortButton.type = "button";
      sortButton.title = "Переключить порядок событий";
      sortButton.addEventListener("click", () => {
        eventsNewestFirst = !eventsNewestFirst;
        renderGrid();
      });
      sectionHeading.append(sortButton);
    }
    section.append(sectionHeading);

    // Общее число записей «Зафиксированы проблемы WebRTC» — одной строкой над событиями
    if (isError) {
      const { count, range } = webrtcProblemsSummary(user);
      if (count) {
        const line = el("div", "webrtc-line has");
        line.append(
          iconLabel("warn", "Проблемы WebRTC:", "webrtc-line-label", 14),
          el("strong", "webrtc-line-count", String(count))
        );
        if (range) line.append(el("span", "webrtc-line-range", `· ${range}`));
        line.title = "Сколько раз в журнале встретилась запись «Зафиксированы проблемы WebRTC». " +
          "Сами записи в список событий не выводятся — их обычно очень много.";
        section.append(line);
      }
    }

    const entries = isError
      ? [...user.errors].sort((a, b) => compareByTime(a, b, eventsNewestFirst))
      : [...user.platforms].sort((a, b) => compareByTime(a, b, true));

    if (!entries.length) {
      // Пустые списки не показываем — «ничего нет» уже видно по строке-итогу карточки
    } else {
      const list = el("ul", "logs");
      for (const entry of entries) {
        list.append(el("li", isError ? "log" : "log platform", entry.text));
      }
      section.append(list);
    }
    card.append(section);
  }

  // ---- История микрофона, камеры и кодеков ----
  const HISTORY_TYPES = [["microphone", "Микрофон"], ["camera", "Камера"], ["codecs", "Кодеки"]];

  // Одно состояние из журнала: подпись и цвет
  function historyState(entry, type) {
    if (type === "microphone") return entry.state === "on" ? { text: "включён", tone: "on" } : { text: "отключён", tone: "off" };
    if (type === "codecs") {
      const name = entry.isUndefined ? "не определён" : entry.value;
      return { text: name, tone: entry.isUndefined ? "none" : "codec" };
    }
    if (entry.isUndefined) return { text: "не определена", tone: "none" };
    return entry.status === "on" ? { text: "включена", tone: "on" }
      : entry.status === "off" ? { text: "выключена", tone: "off" }
        : { text: "найдена", tone: "codec" };
  }

  const clockOf = entry => /(\d{1,2}:\d{2}(?::\d{2})?)\s*$/.exec(entry.time)?.[1] || entry.time;

  function spanText(ms) {
    const sec = Math.round(ms / 1000);
    if (sec < 60) return `${sec} с`;
    const min = Math.floor(sec / 60);
    return min < 10 && sec % 60 ? `${min} мин ${sec % 60} с` : `${Math.round(sec / 60)} мин`;
  }

  // Записи, идущие почти подряд (до 3 секунд), — это один момент: вход на урок или переключение
  function historyMoments(entries, type) {
    const moments = [];
    for (const entry of entries) {
      const last = moments[moments.length - 1];
      const prev = last?.entries[last.entries.length - 1];
      const near = prev && (prev.sortTime != null && entry.sortTime != null
        ? entry.sortTime - prev.sortTime <= 3000 : prev.time === entry.time);
      if (near) last.entries.push(entry); else moments.push({ entries: [entry] });
    }
    for (const moment of moments) {
      moment.access = moment.entries.some(entry => entry.source === "access");
      moment.steps = [];
      for (const entry of moment.entries) {
        const step = { ...historyState(entry, type), entry };
        const same = [...moment.steps].reverse().find(item => type !== "codecs" || item.entry.codecType === entry.codecType);
        if (same?.text !== step.text || (type === "camera" && same.entry.name !== entry.name)) moment.steps.push(step);
      }
    }
    return moments;
  }

  // Полоса урока: отрезок длится от записи до следующей
  function historyTrack(entries, type, label) {
    const known = entries.filter(entry => entry.sortTime != null);
    if (!known.length || !journalRange) return null;
    const { from } = journalRange;
    const to = Math.max(journalRange.to, known[known.length - 1].sortTime);
    if (to - from < 1000) return null;

    const parts = [];
    known.forEach((entry, i) => {
      const end = known[i + 1]?.sortTime ?? to;
      const state = historyState(entry, type);
      const last = parts[parts.length - 1];
      if (last?.text === state.text) last.to = end;
      else if (end > entry.sortTime) parts.push({ ...state, from: entry.sortTime, to: end });
    });

    const box = el("div", "ht-track");
    if (label) box.append(el("span", "ht-track-name", label));
    const bar = el("div", "ht-bar");
    const clock = t => new Date(t).toLocaleTimeString("ru-RU");
    for (const part of parts) {
      const piece = el("i", part.tone);
      const share = (part.to - part.from) / (to - from) * 100;
      piece.style.left = `${(part.from - from) / (to - from) * 100}%`;
      piece.style.width = `${share}%`;
      piece.title = `${part.text}: ${clock(part.from)} – ${clock(part.to)}, ${spanText(part.to - part.from)}`;
      if (share > 12) piece.textContent = part.text;
      bar.append(piece);
    }
    box.append(bar);
    return { box, parts, from, to };
  }

  function historyAxis({ from, to }) {
    const axis = el("div", "ht-axis");
    for (let i = 0; i <= 4; i++) {
      axis.append(el("span", "", new Date(from + (to - from) * i / 4).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })));
    }
    return axis;
  }

  function renderHistoryBody(user, type) {
    const body = el("div", "history-body");
    const entries = [...user.history[type]].sort((a, b) => compareByTime(a, b, false));
    if (!entries.length) {
      body.append(el("div", "empty", {
        microphone: "В журнале нет записей о включении и отключении микрофона.",
        camera: "В журнале нет записей о камере.",
        codecs: "В журнале нет записей о кодеках (audio: и video:)."
      }[type]));
      return body;
    }

    // ---- чем закончилось
    const now = el("div", "ht-now");
    const lastOf = list => list[list.length - 1];
    if (type === "codecs") {
      for (const [kind, title] of [["audio", "Аудио"], ["video", "Видео"]]) {
        const last = lastOf(entries.filter(entry => entry.codecType === kind));
        if (!last) continue;
        const state = historyState(last, type);
        const item = el("div", `ht-now-item ${state.tone}`);
        item.append(el("span", "", title), el("b", "", state.text), el("small", "", `с ${clockOf(last)}`));
        now.append(item);
      }
    } else {
      const state = historyState(lastOf(entries), type);
      const device = type === "camera" ? user.devices.camera : user.devices.mic;
      const item = el("div", `ht-now-item ${state.tone}`);
      item.append(el("span", "", "Последнее состояние"), el("b", "", state.text));
      now.append(item);
      if (!unknown(device)) {
        const name = el("div", "ht-now-item");
        name.append(el("span", "", "Устройство"), el("b", "ht-device", shortDevice(device)));
        now.append(name);
      }
    }
    body.append(now);

    // ---- шкала урока
    const tracks = (type === "codecs"
      ? [["audio", "Аудио"], ["video", "Видео"]].map(([kind, title]) => historyTrack(entries.filter(entry => entry.codecType === kind), type, title))
      : [historyTrack(entries, type)]).filter(Boolean);
    if (tracks.length) {
      const scale = el("div", `ht-scale${type === "codecs" ? " has-names" : ""}`);
      scale.append(...tracks.map(track => track.box), historyAxis(tracks[0]));
      body.append(scale);
      if (type !== "codecs") {
        const totals = new Map();
        for (const part of tracks[0].parts) totals.set(part.text, { tone: part.tone, ms: (totals.get(part.text)?.ms || 0) + part.to - part.from });
        const line = el("p", "ht-totals");
        for (const [text, { tone, ms }] of totals) {
          const item = el("span");
          item.append(el("i", tone), document.createTextNode(`${text} ${spanText(ms)}`));
          line.append(item);
        }
        body.append(line);
      }
    }

    // ---- события по порядку
    const moments = historyMoments(entries, type);
    const list = el("ol", "ht-list");
    moments.forEach((moment, index) => {
      const first = moment.entries[0];
      const last = lastOf(moment.steps);
      const next = moments[index + 1]?.entries[0];
      const row = el("li", `ht-row ${last.tone}`);
      const stampBox = el("time", "ht-time", clockOf(first));
      // В журнале несколько дней — подписываем дату, иначе непонятно, какой это урок
      const day = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(first.time);
      if (day && entries[0].time.slice(0, 10) !== lastOf(entries).time.slice(0, 10)) stampBox.append(el("small", "", `${day[3]}.${day[2]}`));
      row.append(stampBox);

      const main = el("div", "ht-main");
      const steps = el("div", "ht-steps");
      moment.steps.forEach((step, i) => {
        if (i) steps.append(type === "codecs" ? document.createTextNode(" ") : el("span", "ht-arrow", "→"));
        const chip = el("b", `ht-chip ${step.tone}`, type === "codecs" ? `${step.entry.codecType === "audio" ? "Аудио" : "Видео"}: ${step.text}` : step.text);
        chip.title = step.entry.time;
        steps.append(chip);
      });
      main.append(steps);

      const notes = [];
      if (moment.access) notes.push("при получении доступа к устройствам");
      if (type === "camera" && last.entry.name && last.entry.name !== lastOf(moments[index - 1]?.steps || [])?.entry.name) notes.push(shortDevice(last.entry.name));
      const lost = moment.entries.find(entry => entry.isUndefined);
      if (lost) notes.push(type === "codecs" ? `в журнале: ${lost.value}` : lost.rawName ? `в журнале: ${lost.rawName}` : "имя камеры в журнале не указано");
      if (notes.length) main.append(el("small", "", notes.join(" · ")));
      row.append(main);

      const end = next?.sortTime ?? journalRange?.to;
      const stamp = lastOf(moment.entries).sortTime;
      if (type !== "codecs" && end != null && stamp != null && end > stamp) {
        row.append(el("span", "ht-lasted", next ? `так ${spanText(end - stamp)}` : "до конца журнала"));
      }
      list.append(row);
    });
    body.append(list);
    return body;
  }

  function openHistory(userId, type) {
    if (!users.some(item => item.id === userId)) return;
    activeHistory?.remove();

    const overlay = el("div", "history-overlay");
    const windowElement = el("section", "history-window");
    windowElement.setAttribute("role", "dialog");
    windowElement.setAttribute("aria-modal", "true");

    const close = el("button", "history-close");
    close.append(svgIcon("close"));
    close.type = "button";
    close.title = "Закрыть историю";
    close.setAttribute("aria-label", "Закрыть историю");

    // Устройство и участника меняем прямо здесь, не закрывая окно
    function draw(focusKey) {
      const user = users.find(item => item.id === userId);
      const typeName = HISTORY_TYPES.find(([key]) => key === type)[1];
      windowElement.setAttribute("aria-label", `История: ${typeName}, ${ROLE_NAME[user.role]}`);
      const head = el("div", "history-head");
      const heading = el("div", "history-heading");
      const date = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(user.history[type][0]?.time || "");
      heading.append(el("h2", "history-title", `История: ${typeName.toLowerCase()}`),
        el("p", "history-subtitle", `${ROLE_NAME[user.role]} · ID ${user.id}${date ? ` · ${date[3]}.${date[2]}.${date[1]}` : ""}`));
      head.append(heading, close);

      const bar = el("div", "history-switch");
      const segment = (items, active, onPick, prefix) => {
        const box = el("div", "tabs");
        for (const [key, text, icon] of items) {
          const button = el("button", `tab${key === active ? " active" : ""}`);
          button.type = "button";
          button.dataset.key = `${prefix}${key}`;
          button.setAttribute("aria-pressed", String(key === active));
          if (icon) button.append(historyIcon(icon));
          button.append(document.createTextNode(text));
          button.addEventListener("click", () => { onPick(key); draw(`${prefix}${key}`); });
          box.append(button);
        }
        return box;
      };
      bar.append(segment(HISTORY_TYPES.map(([key, text]) => [key, text, key]), type, key => { type = key; }, "t:"));
      if (users.length > 1 && users.length <= 4) {
        bar.append(segment(users.map(item => [item.id, users.filter(other => other.role === item.role).length > 1 ? item.id : ROLE_NAME[item.role]]), userId, key => { userId = key; }, "u:"));
      }
      windowElement.replaceChildren(head, bar, renderHistoryBody(user, type));
      if (focusKey) windowElement.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus();
    }
    draw();

    overlay.append(windowElement);
    shadow.append(overlay);
    activeHistory = overlay;

    function closeHistory() {
      overlay.remove();
      if (activeHistory === overlay) activeHistory = null;
    }

    close.addEventListener("click", closeHistory);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) closeHistory();
    });
    close.focus();
  }

  // Контурные SVG-иконки для кнопок историй — читаются на тёмном фоне лучше эмодзи
  const HISTORY_ICON_PATHS = {
    microphone: [
      "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z",
      "M19 11a7 7 0 0 1-14 0",
      "M12 18v3",
      "M8.5 21h7"
    ],
    camera: [
      "M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z",
      "M16 10.5l5-3v9l-5-3"
    ],
    codecs: [
      "M4 6h9", "M17 6h3", "M15 4v4",
      "M4 12h3", "M11 12h9", "M9 10v4",
      "M4 18h11", "M19 18h1", "M17 16v4"
    ]
  };

  function historyIcon(type) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of HISTORY_ICON_PATHS[type] || []) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  function historyButton(user, type, icon, title) {
    const button = el("button", "icon-btn");
    button.append(HISTORY_ICON_PATHS[type] ? historyIcon(type) : document.createTextNode(icon));
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("click", () => openHistory(user.id, type));
    return button;
  }

  // Короткое имя устройства для строки «Оборудование»
  function shortDevice(name) {
    return clean(String(name || "")
      .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*/gi, " ")
      .replace(/^по умолчанию\s*-\s*/i, ""));
  }

  function hardwareChip(icon, name, status, tone, title) {
    const chip = el("span", `hw-chip ${tone}`.trim());
    chip.title = title;
    const iconBox = el("span", "hw-icon");
    iconBox.append(UI_ICONS[icon] ? svgIcon(icon, 15) : document.createTextNode(icon));
    chip.append(iconBox, el("span", "hw-name", name));
    if (status) chip.append(el("span", "hw-status", status));
    return chip;
  }

  function renderCard(user) {
    const items = verdictItems(user);
    const severity = items.some(item => item.tone === "bad") ? "bad"
      : items.some(item => item.tone === "warn") ? "warn" : user.hasRecords ? "ok" : "none";
    const card = el("article", `card sev-${severity}`);

    // Шапка: роль + ID слева, истории иконками справа (п. 6)
    const cardHead = el("div", "card-head");
    const identity = el("div");
    identity.append(el("h2", `role role-${user.role}`, ROLE_NAME[user.role]), el("span", "id", `ID: ${user.id}`));
    const tools = el("div", "card-icons");
    tools.append(
      historyButton(user, "microphone", "🎤", "История микрофона"),
      historyButton(user, "camera", "🎥", "История камеры"),
      historyButton(user, "codecs", "🎛", "История кодеков")
    );
    cardHead.append(identity, tools);
    card.append(cardHead);

    // Итог одной строкой (п. 1)
    const verdict = el("div", "verdict");
    for (const item of items) verdict.append(iconLabel(item.icon, item.text, `verdict-chip ${item.tone}`, 14));
    card.append(verdict);

    addSessionsSection(card, user);

    // Оборудование: одна строка, подробности по клику (п. 5)
    const { mic, micStatus } = user.devices;
    const camera = cameraDescription(user);
    const cameraName = unknown(user.devices.camera) ? "не определена" : shortDevice(user.devices.camera);
    const cameraStatus = user.devices.cameraStatus === "on" ? "вкл" : user.devices.cameraStatus === "off" ? "выкл" : "";
    const micName = unknown(mic) ? "не определён" : shortDevice(mic);
    const micState = micStatus === "on" ? "вкл" : micStatus === "off" ? "выкл" : "";
    const micTone = unknown(mic) ? "warn" : micStatus === "on" ? "good" : microphoneVerdict(user)?.tone === "bad" ? "bad" : "";
    const audio = unknown(user.codecs.audio) ? "—" : user.codecs.audio;
    const video = unknown(user.codecs.video) ? "—" : user.codecs.video;

    const hw = el("section", "section");
    const hwHead = el("div", "section-heading");
    hwHead.append(el("h3", "section-title", "Оборудование"));
    const expanded = expandedHardware.has(user.id);
    const toggle = el("button", "sort-btn", expanded ? "Свернуть ▴" : "Подробнее ▾");
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      if (expandedHardware.has(user.id)) expandedHardware.delete(user.id);
      else expandedHardware.add(user.id);
      renderGrid();
    });
    hwHead.append(toggle);
    hw.append(hwHead);

    const hwRow = el("div", "hw-row");
    hwRow.append(
      hardwareChip(user.devices.cameraStatus === "off" ? "camera-off" : "camera", cameraName, cameraStatus, unknown(user.devices.camera) ? "warn" : user.devices.cameraStatus === "on" ? "good" : "", camera.text),
      hardwareChip(micStatus === "off" ? "microphone-off" : "microphone", micName, micState, micTone, micName),
      hardwareChip("codecs", audio === "—" && video === "—" ? "кодеки не определены" : `${audio} / ${video}`, "", "",
        `Последние кодеки — аудио: ${audio}, видео: ${video}`)
    );
    hw.append(hwRow);

    if (expanded) {
      const deviceFacts = el("div", "facts hw-details");
      addFact(deviceFacts, "Камера", camera.text, camera.tone);
      addMicrophoneFact(deviceFacts, user);
      addFact(deviceFacts, "Аудиокодек", unknown(user.codecs.audio) ? "Нет определённого кодека" : user.codecs.audio);
      addFact(deviceFacts, "Видеокодек", unknown(user.codecs.video) ? "Нет определённого кодека" : user.codecs.video);
      hw.append(deviceFacts);
    }
    card.append(hw);

    // Пустые разделы не показываем (п. 2)
    if (user.role === "student" && user.platforms.length) {
      addLogSection(card, user, "platform");
    }
    if (user.errors.length || user.webrtcProblems.length) {
      addLogSection(card, user, "error");
    }

    card.lastElementChild?.classList.add("last-section");
    return card;
  }

  function renderBannedServers() {
    const query = searchQuery.toLowerCase();
    const visible = users.filter(user =>
      user.bannedServers.length &&
      (!query ||
        user.id.toLowerCase().includes(query) ||
        ROLE_NAME[user.role].toLowerCase().includes(query) ||
        user.bannedServers.some(entry => entry.servers.some(server => server.toLowerCase().includes(query))))
    );

    if (!visible.length) {
      grid.replaceChildren(el("div", "empty", "По вашему запросу серверов не найдено."));
      return;
    }

    grid.replaceChildren(
      ...visible.map(user => {
        const card = el("article", "card");
        const head = el("div", "card-head");
        const identity = el("div");
        identity.append(el("h2", `role role-${user.role}`, ROLE_NAME[user.role]), el("span", "id", `ID: ${user.id}`));
        head.append(identity, el("span", "badge bad", `Записей: ${user.bannedServers.length}`));

        const list = el("ul", "ban-list");
        const entries = [...user.bannedServers].sort((a, b) => compareByTime(a, b, true));
        for (const entry of entries) {
          const item = el("li", "ban-entry");
          item.append(el("time", "ban-time", entry.time));
          for (const server of entry.servers) {
            item.append(el("span", "ban-server", server));
          }
          list.append(item);
        }
        card.append(head, list);
        return card;
      })
    );
  }

  function renderGrid() {
    grid.classList.toggle("is-network", activeTab === "network");
    panel.classList.toggle("is-wide", activeTab === "network");
    if (activeTab === "network") {
      renderNetwork();
      return;
    }
    if (activeTab === "bans") {
      renderBannedServers();
      return;
    }

    const query = searchQuery.toLowerCase();
    const visible = users.filter(user =>
      !query ||
      [user.id, ROLE_NAME[user.role], ...user.errors.map(item => item.text), ...user.platforms.map(item => item.text)].some(value =>
        value.toLowerCase().includes(query)
      )
    );

    if (!users.length) {
      grid.replaceChildren(el("div", "empty", "Участники не найдены. Проверьте, что открыт журнал WebRTC с таблицей участников."));
      return;
    }
    if (!visible.length) {
      grid.replaceChildren(el("div", "empty", "По вашему запросу ничего не найдено."));
      return;
    }
    grid.replaceChildren(...visible.map(renderCard));
  }

  function metric(label, value, title = "", tone = "") {
    const result = el("div", `metric ${tone}`.trim());
    if (title) result.title = title;
    result.append(el("strong", "", String(value)), document.createTextNode(label));
    return result;
  }

  function render() {
    const hasBans = users.some(user => user.bannedServers.length);
    bannedTab.hidden = !hasBans;
    if (!hasBans && activeTab === "bans") activeTab = "diagnostics";

    diagnosticsTab.classList.toggle("active", activeTab === "diagnostics");
    bannedTab.classList.toggle("active", activeTab === "bans");

    networkTab.classList.toggle("active", activeTab === "network");
    networkTab.dataset.tone = network ? network.tone : network === undefined ? "load" : "";
    networkTab.title = network ? network.notes.map(note => note.text).join("\n") : "";

    const events = users.reduce((sum, user) => sum + user.errors.length, 0);
    const webrtc = users.reduce((sum, user) => sum + user.webrtcProblems.length, 0);
    const platforms = users.reduce((sum, user) => sum + user.platforms.length, 0);

    const journal = activeTab !== "network";
    const focused = shadow.activeElement; // перестановка узлов сбрасывает фокус
    summary.replaceChildren(
      tabs,
      ...(!journal ? [] : [
      metric(plural(users.length, "участник", "участника", "участников"), users.length),
      ...(events ? [metric(plural(events, "событие", "события", "событий"), events, "", "bad")] : []),
      ...(webrtc ? [metric(`${plural(webrtc, "сбой", "сбоя", "сбоев")} WebRTC`, webrtc,
        "Записей «Зафиксированы проблемы WebRTC» у всех участников", "warn")] : []),
      ...(platforms ? [metric(plural(platforms, "запись о платформе", "записи о платформе", "записей о платформе"), platforms)] : []),
      search])
    );
    if (focused && summary.contains(focused)) focused.focus({ preventScroll: true });
    renderGrid();
    notice.textContent = journal ? "Данные из таблицы логов на этой странице. Они показывают, что записал журнал, а не причину." : "";
  }

  function skeletonCards(count = 2) {
    return Array.from({ length: count }, () => {
      const card = el("div", "card skeleton");
      card.setAttribute("aria-hidden", "true");
      card.append(el("div", "sk sk-title"), el("div", "sk sk-line"), el("div", "sk sk-line short"), el("div", "sk sk-block"));
      return card;
    });
  }

  // Краткий текстовый отчёт: удобно вставить в чат или Jira
  function reportText() {
    const bare = text => clean(String(text ?? "").replace(/^[^\p{L}\p{N}]+/u, ""));
    const cut = (text, max = 220) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
    const state = { on: "включена", off: "выключена" };
    const lines = [`Диагностика WebRTC · ${new Date().toLocaleString("ru-RU")}`];
    for (const text of network?.warnings || []) lines.push(text);
    for (const note of network?.notes || []) lines.push(note.text);
    if (!network) {
      lines.push(network === undefined ? "Связь: замеры ещё загружались, в отчёт не попали."
        : networkError ? `Связь: замеры не загрузились, ${networkError}.`
          : `Связь: ${networkEmpty || "замеров по этому уроку нет."}`);
    }

    for (const user of users) {
      const { mic, micStatus, camera, cameraStatus } = user.devices;
      lines.push("", `${ROLE_NAME[user.role]} · ID ${user.id}`);
      lines.push(`  Итог: ${verdictItems(user).map(item => bare(item.text)).join("; ")}`);

      const person = networkOf(user);
      if (person) lines.push(`  Связь: ${TS_STATS.columns.map(col => {
        const cell = person.cells[col.field];
        return `${col.title} (${col.about}) ${cell ? `${cell.value}${cell.peak ? ` (${cell.peak})` : ""}` : "нет замеров"}`;
      }).join("; ")}`);

      for (const session of user.sessions || []) {
        lines.push(`  Подключение: ${session.browser || "браузер"}${session.os ? ` (${session.os})` : ""} · ${session.start || "?"} → ${session.end || "?"}`);
      }

      lines.push(`  Камера: ${unknown(camera) ? "не определена" : `${shortDevice(camera)} · ${state[cameraStatus] || "статус неизвестен"}`}`);
      lines.push(`  Микрофон: ${unknown(mic) ? "не определён" : `${shortDevice(mic)} · ${micStatus === "on" ? "включён" : micStatus === "off" ? "отключён" : "статус неизвестен"}`}`);
      lines.push(`  Кодеки: аудио ${unknown(user.codecs.audio) ? "—" : user.codecs.audio}, видео ${unknown(user.codecs.video) ? "—" : user.codecs.video}`);

      const problems = webrtcProblemsSummary(user);
      if (problems.count) lines.push(`  Проблемы WebRTC: ${problems.count}${problems.range ? ` (${problems.range})` : ""}`);

      if (user.errors.length) {
        lines.push(`  События подключения (${user.errors.length}):`);
        const sorted = [...user.errors].sort((a, b) => compareByTime(a, b, false));
        for (const entry of sorted.slice(0, 15)) lines.push(`    • ${cut(clean(entry.text))}`);
        if (sorted.length > 15) lines.push(`    … и ещё ${sorted.length - 15}`);
      }

      for (const entry of user.bannedServers || []) {
        lines.push(`  Заблокированные серверы (${entry.time}): ${entry.servers.join(", ")}`);
      }
    }
    return lines.join("\n");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.append(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch { /* буфер недоступен */ }
      area.remove();
      return ok;
    }
  }

  let copyTimer = 0;
  copyButton.addEventListener("click", async () => {
    if (!users.length) return;
    const ok = await copyText(reportText());
    if (signal.aborted) return;
    const label = copyButton.querySelector(".btn-label");
    copyButton.replaceChildren(svgIcon(ok ? "check" : "copy"), label);
    label.textContent = ok ? "Скопировано" : "Не удалось";
    copyButton.classList.toggle("is-done", ok);
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      label.textContent = "Копировать";
      copyButton.replaceChildren(svgIcon("copy"), label);
      copyButton.classList.remove("is-done");
    }, 1800);
  }, { signal });
  signal.addEventListener("abort", () => clearTimeout(copyTimer));

  let opened = false;
  async function refresh() {
    refreshButton.disabled = true;
    refreshButton.classList.add("is-loading");
    notice.textContent = "";
    copyButton.disabled = true;
    setProgress("Открываю журнал", .02);
    // Пока данных нет вообще — вместо пустоты показываем скелетон карточек
    if (!users.length) grid.replaceChildren(...skeletonCards());
    try {
      network = undefined;
      loadNetwork(opened); // первый раз хватит кэша, «Обновить» перечитывает
      opened = true;
      // Загружается своим ходом, журнал его не ждёт
      const found = await collect(setProgress);
      if (signal.aborted) return;
      users = sortUsers(found);
      activeHistory?.remove();
      activeHistory = null;
      render();
      subtitle.textContent = `Обновлено в ${new Date().toLocaleTimeString("ru-RU")}`;
      // Анимация появления — только при чтении журнала, не при поиске и сортировке
      grid.classList.add("enter");
      setTimeout(() => grid.classList.remove("enter"), 700);

      await enrich(found, setProgress);
      if (signal.aborted) return;
      users = sortUsers(found);
      if (network) network = await TS_STATS.summary().catch(() => network); // роли уже известны
      render();
      setProgress("Готово", 1);
      progress.classList.add("is-done");
      copyButton.disabled = !users.length;
    } catch (error) {
      if (!signal.aborted) {
        notice.textContent = `Не удалось прочитать журнал: ${error.message}`;
        subtitle.textContent = "Не удалось прочитать журнал";
        progress.classList.add("is-done");
        if (!users.length) renderGrid();
        console.error("Диагностика WebRTC:", error);
      }
    } finally {
      if (!signal.aborted) {
        refreshButton.disabled = false;
        refreshButton.classList.remove("is-loading");
      }
    }
  }

  function switchTab(tab) {
    if (tab === "bans" && bannedTab.hidden) return;
    activeTab = tab;
    render();
    content.scrollTop = 0;
  }

  diagnosticsTab.addEventListener("click", () => switchTab("diagnostics"), { signal });
  networkTab.addEventListener("click", () => switchTab("network"), { signal });
  bannedTab.addEventListener("click", () => switchTab("bans"), { signal });
  refreshButton.addEventListener("click", refresh, { signal });
  closeButton.addEventListener("click", destroy, { signal });
  backdrop.addEventListener("click", destroy, { signal });
  // Карточки перестраиваются целиком, поэтому не на каждую букву,
  // а после короткой паузы в наборе
  let searchTimer = 0;
  search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = search.value.trim();
      renderGrid();
    }, 150);
  }, { signal });
  signal.addEventListener("abort", () => clearTimeout(searchTimer));

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;

    // Первый Esc в непустом поиске очищает поиск, а не закрывает окно
    if (shadow.activeElement === search && search.value) {
      clearTimeout(searchTimer);
      search.value = "";
      searchQuery = "";
      renderGrid();
      return;
    }

    if (activeHistory) {
      activeHistory.remove();
      activeHistory = null;
    } else {
      destroy();
    }
  }, { signal });

  // Tab/Shift+Tab ходят по кругу внутри окна (или окна истории поверх него)
  document.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const scope = activeHistory || panel;
    const focusable = [...scope.querySelectorAll("button, input, summary")]
      .filter(node => !node.disabled && !node.hidden && node.getClientRects().length);
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const current = shadow.activeElement;

    if (!current || !scope.contains(current) || current === panel) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && current === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }, { signal });

  // Перемещение основного окна.
  // Размеры окна считываем один раз в начале (а не на каждом движении),
  // позицию применяем не чаще одного раза за кадр.
  let drag = null;
  let dragFrame = 0;

  function applyDrag() {
    dragFrame = 0;
    if (!drag) return;
    const left = Math.min(drag.maxLeft, Math.max(0, drag.left + drag.x - drag.startX));
    const top = Math.min(drag.maxTop, Math.max(0, drag.top + drag.y - drag.startY));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  header.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target.closest("button, input")) return;
    const rect = panel.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
      maxLeft: Math.max(0, innerWidth - rect.width),
      maxTop: Math.max(0, innerHeight - rect.height)
    };
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
    panel.style.transform = "none";
    panel.style.willChange = "left, top";
    backdrop.classList.add("is-dragging");
    header.style.cursor = "grabbing";
    header.setPointerCapture(event.pointerId);
  }, { signal });

  header.addEventListener("pointermove", event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!dragFrame) dragFrame = requestAnimationFrame(applyDrag);
  }, { signal });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    header.addEventListener(type, () => {
      if (!drag) return;
      if (dragFrame) {
        cancelAnimationFrame(dragFrame);
        applyDrag();
      }
      drag = null;
      panel.style.willChange = "";
      backdrop.classList.remove("is-dragging");
      header.style.cursor = "";
    }, { signal });
  }

  await refresh();
}