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
const failedUserRequests = new Map();
const FAILED_RETRY_MS = 30000;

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
  teacher: { text: '(П)', label: 'Преподаватель', color: '#1E90FF' }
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
  badge.textContent = typeStyle.label;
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
      if (type !== 'input') addErrorBadge(element, error);
    });
}

/** Данные пользователя из CRM: кэш → запрос в полёте → новый запрос. */
function getUserInfo(userid) {
  const cached = processedUserIds.get(userid);
  if (cached) return Promise.resolve(cached);

  const pending = pendingUserRequests.get(userid);
  if (pending) return pending;

  const failedAt = failedUserRequests.get(userid);
  if (failedAt && Date.now() - failedAt < FAILED_RETRY_MS) {
    return Promise.reject(new Error('недавний запрос не удался, повтор позже'));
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
      failedUserRequests.set(userid, Date.now());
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
function addErrorBadge(element, error) {
  if (element.querySelector(`:scope > .${BADGE_CLASS}`)) return;
  element.appendChild(makeBadge('(?)', '#8a94a6',
    `Не удалось получить данные из CRM: ${error?.message || error}. Повтор через 30 с.`));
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

  const span = makeBadge(text, color, elemtype === 'topline' ? info.nameofuser : '');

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
        // Скрипт живёт изолированно — copyToClipboard недоступен
        navigator.clipboard?.writeText(id).then(() => {
          const badge = pageelement.querySelector(`:scope > .${BADGE_CLASS}`);
          if (!badge) return;
          const prev = badge.textContent;
          badge.textContent = '📋';
          setTimeout(() => { badge.textContent = prev; }, 1200);
        }).catch(() => { });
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

  const hasForeignNodes = mutations.some((mutation) =>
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

userBadgeObserver.observe(document.body, { childList: true, subtree: true });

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
// «Статистика»: аналитика под графиком метрики (RTT, lost, lost-by-remote…)
// Данные берём там же, где страница: API video.skyeng.ru (Elasticsearch),
// с тем же токеном token_global из localStorage страницы.
//   1) logs_videocall (по хэшу урока) → какие janus-сессии у какого userId;
//   2) logs_janus_events (type 32 / subtype 3) → значения метрик по сессиям.
// Панель свёрстана в светлых цветах страницы: в тёмной теме она
// инвертируется вместе со страницей и становится тёмной сама.
// ==========================================
const TS_STATS = (() => {
  const API = 'https://video.skyeng.ru/api/analytics/logs/elasticsearch?options=';
  const STYLE_ID = 'chmaf-ts-stats-style';

  // Описание полей: подпись, единица, тип (gauge — мгновенное значение, counter — накопительный счётчик)
  const FIELDS = {
    // skipZero: 0 = «замера не было» (RTT без трафика не считается), в статистику не берём
    'rtt': { title: 'RTT (задержка)', unit: 'мс', kind: 'gauge', good: 150, bad: 300, lowerIsBetter: true, skipZero: true },
    'jitter-local': { title: 'Джиттер (локальный)', unit: 'мс', kind: 'gauge', good: 30, bad: 60, lowerIsBetter: true, skipZero: true },
    'jitter-remote': { title: 'Джиттер (удалённый)', unit: 'мс', kind: 'gauge', good: 30, bad: 60, lowerIsBetter: true, skipZero: true },
    'lost': { title: 'Потерянные пакеты (от пользователя к серверу)', unit: 'пак.', kind: 'counter', total: 'packets-received', lossy: true },
    'lost-by-remote': { title: 'Потерянные пакеты (от сервера к пользователю)', unit: 'пак.', kind: 'counter', total: 'packets-sent', lossy: true },
    'nacks-sent': { title: 'NACK отправлено', unit: 'шт.', kind: 'counter' },
    'nacks-received': { title: 'NACK получено', unit: 'шт.', kind: 'counter' },
    'retransmissions-received': { title: 'Повторные передачи', unit: 'шт.', kind: 'counter' },
    'packets-sent': { title: 'Пакетов отправлено', unit: 'пак.', kind: 'counter' },
    'packets-received': { title: 'Пакетов получено', unit: 'пак.', kind: 'counter' },
    'bytes-sent': { title: 'Отправлено данных', unit: 'МБ', kind: 'counter', scale: 1 / 1048576 },
    'bytes-received': { title: 'Получено данных', unit: 'МБ', kind: 'counter', scale: 1 / 1048576 },
    'bytes-sent-lastsec': { title: 'Скорость отправки', unit: 'кбит/с', kind: 'gauge', scale: 8 / 1000 },
    'bytes-received-lastsec': { title: 'Скорость приёма', unit: 'кбит/с', kind: 'gauge', scale: 8 / 1000 },
    'in-link-quality': { title: 'Качество канала (вход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'out-link-quality': { title: 'Качество канала (выход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'in-media-link-quality': { title: 'Качество медиа (вход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'out-media-link-quality': { title: 'Качество медиа (выход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'base': { title: 'base', unit: '', kind: 'gauge' }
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
  const ERROR_RETRY_MS = 30000;

  const token = () => {
    try { return localStorage.getItem('token_global') || ''; } catch (e) { return ''; }
  };

  async function es(options) {
    const response = await fetch(API + encodeURIComponent(JSON.stringify(options)), {
      credentials: 'include',
      headers: { Authorization: 'Bearer ' + token() }
    });
    if (response.status === 401) throw new Error('нет доступа к API (обновите страницу TroubleShooter и войдите заново)');
    if (!response.ok) throw new Error(`API ответил ${response.status}`);
    return response.json();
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

  // Замеры качества (type 32) сервер хранит недолго, а журнал подключений — дольше.
  // Самую раннюю сохранившуюся запись узнаём одним лёгким запросом и кэшируем на 10 минут.
  const RETENTION_CACHE_MS = 10 * 60 * 1000;
  let oldestStatPromise = null;
  let oldestStatAt = 0;

  function loadOldestStat() {
    if (oldestStatPromise && Date.now() - oldestStatAt < RETENTION_CACHE_MS) return oldestStatPromise;
    oldestStatAt = Date.now();
    oldestStatPromise = es({
      index: 'logs_janus_events*',
      from: 0,
      size: 1,
      body: {
        query: { bool: { filter: [{ match: { type: 32 } }, { match: { subtype: 3 } }] } },
        sort: [{ '@timestamp': { order: 'asc', unmapped_type: 'boolean' } }]
      }
    }).then(result => {
      const source = result?.hits?.hits?.[0]?._source;
      return source ? timeOf(source) : null;
    }).catch(() => null);
    return oldestStatPromise;
  }

  async function loadStats(sessionIds) {
    if (!sessionIds.length) return [];
    const result = await es({
      index: 'logs_janus_events*',
      from: 0,
      size: 10000,
      body: {
        query: {
          bool: {
            filter: [
              { match: { type: 32 } },
              { match: { subtype: 3 } },
              { bool: { should: sessionIds.map(id => ({ match: { session_id: id } })), minimum_should_match: 1 } }
            ]
          }
        },
        sort: [{ timestamp: { order: 'asc', unmapped_type: 'boolean' } }]
      }
    });
    return (result?.hits?.hits || []).map(hit => hit._source).filter(Boolean);
  }

  function loadAll() {
    const params = pageParams();
    const key = `${params.hash}|${params.from}|${params.to}`;
    if (key === cacheKey && cachePromise) return cachePromise;

    // Пауза после ошибки: запросы в ES не отправляем, пока не прошло 30 с
    if (failedAt && Date.now() - failedAt < ERROR_RETRY_MS) {
      return Promise.reject(new Error('предыдущий запрос не удался — повтор через 30 с'));
    }

    cacheKey = key;
    cachePromise = (async () => {
      const { map: users, start } = await loadUserSessions(params);
      const all = [...new Set([...users.values()].flatMap(set => [...set]))];
      const samples = await loadStats(all);
      failedAt = 0;
      return { users, samples, start };
    })();
    cachePromise.catch(() => { failedAt = Date.now(); cacheKey = ''; cachePromise = null; });
    return cachePromise;
  }

  // ---------- расчёты ----------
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

  // Чем меньше значение, тем лучше (RTT, джиттер); для «качества» в % — наоборот
  const lowerBetter = (meta) => meta.lowerIsBetter !== false && meta.unit !== '%';

  // Прореживание ряда для графика: сохраняем «худшие» значения, а не усредняем их
  function downsample(points, from, to, pick, maxPoints = 120) {
    if (points.length <= maxPoints) return points;
    const span = Math.max(1, to - from);
    const buckets = Array.from({ length: maxPoints }, () => []);
    for (const point of points) {
      buckets[Math.min(maxPoints - 1, Math.floor((point[0] - from) / span * maxPoints))].push(point);
    }
    return buckets.filter(bucket => bucket.length).map(bucket => {
      const values = bucket.map(point => point[1]);
      const value = pick === 'max' ? Math.max(...values)
        : pick === 'min' ? Math.min(...values)
        : values.reduce((sum, v) => sum + v, 0) / values.length;
      return [bucket[Math.floor(bucket.length / 2)][0], value];
    });
  }

  // Приросты счётчика по времени: столбики по корзинам
  function bucketSum(points, from, to, maxBuckets = 60) {
    const count = Math.max(1, Math.min(maxBuckets, points.length));
    const span = Math.max(1, to - from);
    const sums = new Array(count).fill(0);
    for (const [t, v] of points) sums[Math.min(count - 1, Math.floor((t - from) / span * count))] += v;
    return sums;
  }

  function analyse(samples, field, mediaKey) {
    const meta = FIELDS[field] || { title: field, unit: '', kind: 'gauge' };
    const scale = meta.scale || 1;

    const ofMedia = samples.filter(s => s.event && s.event.media === mediaKey);

    // Сессии считаем по всем замерам (в т. ч. нулевым), чтобы число переподключений
    // не зависело от выбранной метрики
    const firstSeen = new Map();
    for (const s of ofMedia) {
      const id = String(s.session_id);
      const t = timeOf(s);
      if (!firstSeen.has(id) || t < firstSeen.get(id)) firstSeen.set(id, t);
    }
    const sessionCount = firstSeen.size;
    // Момент переподключения = первый замер каждой следующей сессии
    const reconnects = [...firstSeen.values()].sort((a, b) => a - b).slice(1);

    const rows = ofMedia
      .filter(s => typeof s.event[field] === 'number')
      .filter(s => !(meta.skipZero && s.event[field] === 0))
      .map(s => ({ t: timeOf(s), v: s.event[field], stream: `${s.session_id}|${s.handle_id}`, ev: s.event }))
      .sort((a, b) => a.t - b.t);

    if (!rows.length) return null;

    // Разрывы: пауза между соседними замерами заметно больше обычного шага
    const steps = [];
    for (let i = 1; i < rows.length; i++) steps.push(rows[i].t - rows[i - 1].t);
    const sortedSteps = [...steps].sort((a, b) => a - b);
    const typicalStep = median(sortedSteps) || 0;
    const gapLimit = Math.max(10000, typicalStep * 3);
    const gapList = [];
    steps.forEach((step, i) => {
      if (step > gapLimit) gapList.push({ from: rows[i].t, to: rows[i + 1].t });
    });

    const base = {
      meta,
      samples: rows.length,
      sessions: sessionCount,
      reconnects,
      gaps: gapList.length,
      gapList,
      gapLimit,
      gapTime: gapList.reduce((sum, g) => sum + (g.to - g.from), 0),
      from: rows[0].t,
      to: rows[rows.length - 1].t
    };

    if (meta.kind === 'counter') {
      // Накопительный счётчик: считаем прирост внутри каждого потока, сбросы — новый отсчёт
      const last = new Map();
      const lastTotal = new Map();
      const deltas = [];
      let total = 0, episodes = 0, burst = 0, denominator = 0;

      for (const r of rows) {
        const prev = last.get(r.stream);
        const delta = prev == null ? 0 : (r.v >= prev ? r.v - prev : r.v);
        last.set(r.stream, r.v);
        deltas.push([r.t, delta * scale]);
        if (delta > 0) { total += delta; episodes++; burst = Math.max(burst, delta); }

        if (meta.total && typeof r.ev[meta.total] === 'number') {
          const pt = lastTotal.get(r.stream);
          const dt = pt == null ? 0 : (r.ev[meta.total] >= pt ? r.ev[meta.total] - pt : r.ev[meta.total]);
          lastTotal.set(r.stream, r.ev[meta.total]);
          denominator += Math.max(0, dt);
        }
      }

      return {
        ...base,
        total: total * scale,
        episodes,
        burst: burst * scale,
        share: meta.total && denominator + total > 0 ? total / (denominator + total) * 100 : null,
        series: bucketSum(deltas, base.from, base.to)
      };
    }

    const values = rows.map(r => r.v * scale).sort((a, b) => a - b);
    const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
    let badShare = null;
    if (meta.bad != null) {
      const badCount = values.filter(v => meta.lowerIsBetter ? v >= meta.bad : v < meta.bad).length;
      badShare = badCount / values.length * 100;
    }

    const pick = meta.good == null ? 'avg' : lowerBetter(meta) ? 'max' : 'min';

    return {
      ...base,
      min: values[0],
      max: values[values.length - 1],
      avg,
      median: median(values),
      // «95% замеров не хуже»: для RTT это верхний хвост, для качества канала (больше — лучше) — нижний
      p95: lowerBetter(meta) ? percentile(values, 95) : percentile(values, 5),
      badShare,
      series: downsample(rows.map(r => [r.t, r.v * scale]), base.from, base.to, pick)
    };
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

  function tone(meta, value) {
    if (meta.good == null || value == null) return '';
    if (lowerBetter(meta)) return value < meta.good ? 'good' : value < meta.bad ? 'warn' : 'bad';
    return value >= meta.good ? 'good' : value >= meta.bad ? 'warn' : 'bad';
  }

  // Итоговый тон по одному потоку: для счётчиков — доля потерь, для метрик — 95-й перцентиль
  function resultTone(result) {
    if (!result) return '';
    const { meta } = result;
    if (meta.kind === 'counter') {
      if (!meta.lossy) return '';
      return result.total === 0 ? 'good' : result.share == null ? 'warn'
        : result.share < 1 ? 'good' : result.share < 3 ? 'warn' : 'bad';
    }
    return tone(meta, result.p95);
  }

  const VERDICT_TEXT = { good: 'в норме', warn: 'есть просадки', bad: 'проблемы' };

  function overallVerdict(results) {
    const tones = results.map(resultTone).filter(Boolean);
    if (!tones.length) return null;
    const worst = tones.includes('bad') ? 'bad' : tones.includes('warn') ? 'warn' : 'good';
    return { tone: worst, text: VERDICT_TEXT[worst] };
  }

  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function stat(label, value, cls = '', title = '') {
    const box = node('div', `ts-an-stat ${cls}`.trim());
    if (title) box.title = title;
    box.append(node('div', 'ts-an-stat-value', value), node('div', 'ts-an-stat-label', label));
    return box;
  }

  // ---------- график ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let sparkSeq = 0;

  const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) n.setAttribute(name, String(value));
    return n;
  };

  // Цвета светлой темы страницы: в тёмной они инвертируются вместе с ней
  const SPARK = { line: '#2f56b5', good: '#157347', warn: '#d97706', bad: '#c02646', grid: '#d9e1ee' };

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

  const fmtAxisClock = (t, spanMs) => new Date(t).toLocaleTimeString('ru-RU',
    spanMs < 10 * 60 * 1000 ? { hour: '2-digit', minute: '2-digit', second: '2-digit' } : { hour: '2-digit', minute: '2-digit' });

  const el = (tag, cls, style) => {
    const n = node(tag, cls);
    if (style) Object.assign(n.style, style);
    return n;
  };

  function spark(result) {
    const { meta, series, from, to } = result;
    const isCounter = meta.kind === 'counter';
    if (!series || series.length < (isCounter ? 1 : 2)) return null;

    const W = 300, H = 96, PX = 3, PY = 8;
    const span = Math.max(1, to - from);
    const x = (t) => PX + (t - from) / span * (W - 2 * PX);
    const xPct = (t) => x(t) / W * 100;
    const unit = meta.unit || '';

    // ---- шкала Y ----
    let lo = 0, hi;
    if (isCounter) {
      hi = Math.max(...series, 0) || 1;
    } else {
      const values = series.map(point => point[1]);
      lo = Math.min(...values); hi = Math.max(...values);
      if (meta.unit === '%') { lo = Math.min(lo, meta.bad ?? lo) - 5; hi = Math.max(hi, 100); }
      else { lo = 0; hi = Math.max(hi, (meta.bad ?? 0) * 1.15); }
      if (hi <= lo) hi = lo + 1;
    }
    const { ticks, step } = niceTicks(lo, hi);
    const y = (v) => H - PY - (v - lo) / (hi - lo) * (H - 2 * PY);
    const yPct = (v) => y(v) / H * 100;
    const tickDigits = step < 1 ? 1 : 0;

    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'ts-an-spark', role: 'img', 'aria-label': `График: ${meta.title}` });
    const stroke = (extra) => ({ 'vector-effect': 'non-scaling-stroke', fill: 'none', ...extra });

    // Сетка: горизонтали по делениям Y, вертикали по делениям времени
    const xTicks = Array.from({ length: 5 }, (_, i) => from + span * i / 4);
    for (const v of ticks) svg.append(svgEl('line', stroke({ x1: PX, x2: W - PX, y1: y(v), y2: y(v), stroke: '#e3e9f3', 'stroke-width': 1 })));
    for (const t of xTicks.slice(1, -1)) svg.append(svgEl('line', stroke({ x1: x(t), x2: x(t), y1: PY / 2, y2: H - PY, stroke: '#eef2f8', 'stroke-width': 1 })));

    // Разрывы данных — янтарные полосы
    for (const gap of result.gapList) {
      svg.append(svgEl('rect', { x: x(gap.from), y: 0, width: Math.max(1.5, x(gap.to) - x(gap.from)), height: H, fill: '#f59e0b', 'fill-opacity': 0.2 }));
    }

    if (isCounter) {
      const slot = (W - 2 * PX) / series.length;
      series.forEach((value, i) => {
        if (value <= 0) return;
        const h = Math.max(2, (value - lo) / (hi - lo) * (H - 2 * PY));
        svg.append(svgEl('rect', {
          x: PX + i * slot + slot * 0.15, y: H - PY - h, width: Math.max(1, slot * 0.7), height: h, rx: 1,
          fill: meta.lossy ? SPARK.bad : SPARK.line, 'fill-opacity': 0.85
        }));
      });
    } else {
      let lineColor = SPARK.line;
      if (meta.good != null) {
        const gradId = `ts-an-grad-${++sparkSeq}`;
        const grad = svgEl('linearGradient', { id: gradId, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: y(hi), y2: y(lo) });
        const off = (v) => Math.min(1, Math.max(0, (y(v) - y(hi)) / (y(lo) - y(hi))));
        const lowGood = lowerBetter(meta);
        const top = lowGood ? SPARK.bad : SPARK.good;
        const bottom = lowGood ? SPARK.good : SPARK.bad;
        const o1 = off(lowGood ? meta.bad : meta.good);
        const o2 = off(lowGood ? meta.good : meta.bad);
        for (const [offset, color] of [[0, top], [o1, top], [o1, SPARK.warn], [o2, SPARK.warn], [o2, bottom], [1, bottom]]) {
          grad.append(svgEl('stop', { offset, 'stop-color': color }));
        }
        const defs = svgEl('defs');
        defs.append(grad);
        svg.append(defs);
        lineColor = `url(#${gradId})`;

        for (const [value, color] of [[meta.good, SPARK.good], [meta.bad, SPARK.bad]]) {
          if (value > lo && value < hi) {
            svg.append(svgEl('line', stroke({ x1: PX, x2: W - PX, y1: y(value), y2: y(value), stroke: color, 'stroke-opacity': 0.6, 'stroke-width': 1, 'stroke-dasharray': '3 3' })));
          }
        }
      }

      // На разрыве данных линия прерывается, а не тянется наклонным отрезком
      const breakAfter = Math.max(result.gapLimit, span / series.length * 2.5);
      const segments = [[]];
      series.forEach((point, i) => {
        if (i && point[0] - series[i - 1][0] > breakAfter) segments.push([]);
        segments[segments.length - 1].push(point);
      });
      const pathOf = (points) => points.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
      const line = segments.map(pathOf).join(' ');
      const area = segments.filter(points => points.length > 1)
        .map(points => `${pathOf(points)} L${x(points[points.length - 1][0]).toFixed(1)} ${H - PY} L${x(points[0][0]).toFixed(1)} ${H - PY} Z`)
        .join(' ');
      svg.append(
        svgEl('path', { d: area, fill: lineColor, 'fill-opacity': 0.1, stroke: 'none' }),
        svgEl('path', stroke({ d: line, stroke: lineColor, 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))
      );
    }

    svg.append(svgEl('line', stroke({ x1: PX, x2: W - PX, y1: y(lo), y2: y(lo), stroke: SPARK.grid, 'stroke-width': 1 })));
    for (const t of result.reconnects) {
      svg.append(svgEl('line', stroke({ x1: x(t), x2: x(t), y1: 0, y2: H, stroke: SPARK.line, 'stroke-width': 1, 'stroke-dasharray': '2 3' })));
    }

    // ---- HTML-слой: подписи не искажаются растяжением SVG ----
    const plot = el('div', 'ts-an-plot');
    plot.append(svg);

    if (!isCounter && meta.good != null) {
      for (const [value, label, cls] of [[meta.good, 'норма', 'good'], [meta.bad, 'плохо', 'bad']]) {
        if (value > lo && value < hi) {
          const tag = el('span', `ts-an-thr ${cls}`, { top: `${yPct(value)}%` });
          tag.textContent = `${label} ${lowerBetter(meta) ? '<' : '≥'} ${fmt(value)}`;
          if (cls === 'bad') tag.textContent = `${label} ${lowerBetter(meta) ? '≥' : '<'} ${fmt(value)}`;
          plot.append(tag);
        }
      }
    }

    const cursor = el('div', 'ts-an-cursor');
    const dot = el('div', 'ts-an-dot');
    const tip = el('div', 'ts-an-tip');
    cursor.hidden = dot.hidden = tip.hidden = true;
    plot.append(cursor, dot, tip);

    const yAxis = el('div', 'ts-an-yaxis');
    ticks.forEach((v, i) => {
      const label = el('span', '', { top: `${yPct(v)}%` });
      label.textContent = fmt(v, tickDigits) + (i === ticks.length - 1 && unit ? ` ${unit}` : '');
      yAxis.append(label);
    });

    const xAxis = el('div', 'ts-an-xaxis');
    xTicks.forEach((t, i) => {
      const label = el('span', i === 0 ? 'is-first' : i === xTicks.length - 1 ? 'is-last' : '', { left: `${xPct(t)}%` });
      label.textContent = fmtAxisClock(t, span);
      xAxis.append(label);
    });

    // Легенда: только то, что есть на графике
    const legend = el('div', 'ts-an-legend');
    const add = (swatch, text) => { const item = el('span'); item.append(el('i', swatch), document.createTextNode(text)); legend.append(item); };
    if (isCounter) {
      add(meta.lossy ? 'sw-bar-bad' : 'sw-bar', `${meta.lossy ? 'потери' : 'прирост'} за интервал ≈ ${fmtDuration(span / series.length)}`);
    } else {
      add('sw-line', 'значение');
      if (meta.good != null) { add('sw-good', 'норма'); add('sw-bad', 'плохо'); }
    }
    if (result.gapList.length) add('sw-gap', 'разрыв данных');
    if (result.reconnects.length) add('sw-recon', 'переподключение');

    const chart = el('div', 'ts-an-chart');
    chart.append(yAxis, plot, el('div'), xAxis, legend);

    // ---- подсказка при наведении ----
    const tipDigits = meta.unit === 'МБ' ? 1 : 0;
    plot.addEventListener('mousemove', (event) => {
      const rect = plot.getBoundingClientRect();
      if (!rect.width) return;
      const fx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const t = from + Math.min(1, Math.max(0, (fx * W - PX) / (W - 2 * PX))) * span;
      const nearRecon = result.reconnects.find(r => Math.abs(xPct(r) - fx * 100) < 1.2);
      const inGap = result.gapList.find(g => t >= g.from && t <= g.to);

      let text, point = null;
      if (nearRecon != null) {
        text = `Переподключение · ${fmtClock(nearRecon)}`;
      } else if (inGap) {
        text = `Разрыв данных · ${fmtClock(inGap.from)} → ${fmtClock(inGap.to)} (${fmtDuration(inGap.to - inGap.from)})`;
      } else if (isCounter) {
        const n = series.length;
        const i = Math.min(n - 1, Math.floor((t - from) / span * n));
        const width = span / n;
        text = `${fmtClock(from + i * width)} – ${fmtClock(from + (i + 1) * width)} · +${fmt(series[i], tipDigits)} ${unit}`;
      } else {
        point = series.reduce((best, p) => Math.abs(p[0] - t) < Math.abs(best[0] - t) ? p : best, series[0]);
        const level = tone(meta, point[1]);
        text = `${fmtClock(point[0])} · ${fmt(point[1], tipDigits)} ${unit}${level ? ` · ${VERDICT_TEXT[level]}` : ''}`;
      }

      tip.textContent = text;
      tip.style.left = `${fx * 100}%`;
      tip.style.transform = fx > 0.7 ? 'translateX(-100%)' : fx < 0.3 ? 'translateX(0)' : 'translateX(-50%)';
      cursor.style.left = `${fx * 100}%`;
      cursor.hidden = tip.hidden = false;
      if (point) {
        dot.style.left = `${xPct(point[0])}%`;
        dot.style.top = `${yPct(point[1])}%`;
        dot.hidden = false;
      } else {
        dot.hidden = true;
      }
    });
    plot.addEventListener('mouseleave', () => { cursor.hidden = dot.hidden = tip.hidden = true; });

    return chart;
  }

  // «Как читать»: раскрывающаяся справка под панелью. Состояние помним между перерисовками.
  let helpOpen = false;

  function helpBlock(field, meta) {
    const details = node('details', 'ts-an-help');
    details.open = helpOpen;
    details.addEventListener('toggle', () => { helpOpen = details.open; });
    details.append(node('summary', '', 'Как читать эту статистику'));

    const list = node('ul');
    const item = (term, text) => { const li = node('li'); li.append(node('b', '', `${term} `), document.createTextNode(text)); list.append(li); };

    if (meta.kind === 'counter') {
      if (field === 'lost') item('Что это.', 'Пакеты, которые не дошли от пользователя до сервера. Если их много, у собеседника рвётся картинка или звук этого человека.');
      else if (field === 'lost-by-remote') item('Что это.', 'Пакеты, которые сервер отправил пользователю, но тот не подтвердил получение. Если их много, рвётся то, что человек видит и слышит сам.');
      item('Всего за урок.', 'На сколько вырос счётчик за период.');
      item('Эпизодов.', 'Сколько раз значение увеличивалось, то есть сколько было отдельных всплесков.');
      item('Макс. за раз.', 'Самый крупный всплеск между двумя соседними замерами.');
      if (meta.lossy) item('Доля потерь.', 'Потерянные / (принятые или отправленные + потерянные). До 1 % — норма, 1–3 % — заметно, больше 3 % — качество страдает.');
      item('Столбики.', 'Прирост за интервал, высота — относительно самого крупного всплеска. Ось Y — пакеты за интервал.');
    } else {
      item('Медиана.', 'Типичное значение: половина замеров лучше, половина хуже. Устойчива к редким выбросам.');
      item('Среднее.', 'Чувствительно к выбросам: одна яркая «вспышка» заметно его сдвигает.');
      item('95%.', lowerBetter(meta)
        ? '95 % замеров не хуже этого значения, то есть почти «худший случай» без единичных выбросов.'
        : '95 % замеров не опускались ниже этого значения. Для качества канала это нижняя граница.');
      item('Линия.', 'Зелёная — норма, оранжевая — внимание, красная — плохо. Пунктиры — пороги.');
      if (field === 'rtt') item('Пустоты в RTT.', 'Задержка без трафика не считается, поэтому значения есть, только когда сервер отправляет данные пользователю.');
    }
    item('Янтарная полоса.', 'Разрыв: между замерами пауза заметно больше обычной (от 10 секунд). Связь пропадала, вкладка «засыпала» или сеть отваливалась.');
    item('Пунктирная вертикаль.', 'Переподключение: началась новая сессия Janus.');
    item('Курсор.', 'Наведите мышь на график: покажет точное время и значение, а над разрывом и переподключением — их время.');
    item('Вердикт.', meta.kind === 'counter' ? 'Считается по доле потерь.' : 'Считается по значению 95%.');
    details.append(list);
    return details;
  }

  // Строка «подпись + чипы» (разрывы, переподключения)
  function chipRow(caption, chips) {
    const row = node('div', 'ts-an-chiprow');
    row.append(node('span', 'ts-an-caption', caption));
    for (const chip of chips) row.append(chip);
    return row;
  }

  function renderMedia(column, label, result) {
    column.append(node('div', 'ts-an-media', label));
    if (!result) {
      column.append(node('div', 'ts-an-empty', 'нет данных'));
      return;
    }

    const { meta } = result;
    const unit = meta.unit ? ` ${meta.unit}` : '';
    const grid = node('div', 'ts-an-grid');
    const digits = meta.unit === 'МБ' ? 1 : 0;

    if (meta.kind === 'counter') {
      grid.append(
        stat('всего за урок', fmt(result.total, digits) + unit, `${meta.lossy ? resultTone(result) : ''} is-key`),
        stat('эпизодов', fmt(result.episodes), '', 'Сколько раз значение увеличивалось'),
        stat('макс. за раз', fmt(result.burst, digits) + unit)
      );
      if (result.share != null) {
        const share = result.share;
        grid.append(stat('доля потерь', `${fmt(share, share < 1 ? 2 : 1)} %`, share < 1 ? 'good' : share < 3 ? 'warn' : 'bad',
          'Потерянные / (полученные или отправленные + потерянные)'));
      }
    } else {
      grid.append(
        stat('медиана', fmt(result.median) + unit, `${tone(meta, result.median)} is-key`, 'Типичное значение: половина замеров не хуже'),
        stat('среднее', fmt(result.avg) + unit, tone(meta, result.avg)),
        stat('95%', fmt(result.p95) + unit, `${tone(meta, result.p95)} is-key`, '95% замеров не хуже этого значения'),
        stat('мин', fmt(result.min) + unit, tone(meta, result.min)),
        stat('макс', fmt(result.max) + unit, tone(meta, result.max))
      );
    }
    column.append(grid);

    const chart = spark(result);
    if (chart) column.append(chart);

    const facts = node('div', 'ts-an-facts');
    facts.append(node('span', '', `замеров: ${fmt(result.samples)}`));
    facts.append(node('span', result.gaps ? 'is-warn' : '',
      result.gaps ? `разрывов: ${result.gaps} (${fmtDuration(result.gapTime)} без данных)` : 'разрывов нет'));
    if (result.sessions > 1) facts.append(node('span', 'is-info', `переподключений: ${result.sessions - 1}`));
    if (result.badShare != null && result.badShare > 0) {
      facts.append(node('span', result.badShare > 20 ? 'is-bad' : 'is-warn',
        `плохих значений: ${fmt(result.badShare, 1)} %`));
    }
    column.append(facts);

    // Когда именно: самые долгие разрывы и моменты переподключений
    if (result.gapList.length) {
      const longest = [...result.gapList].sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, 3).sort((a, b) => a.from - b.from);
      const chips = longest.map(gap => node('span', 'is-warn', `${fmtClock(gap.from)} → ${fmtClock(gap.to)} · ${fmtDuration(gap.to - gap.from)}`));
      if (result.gapList.length > longest.length) chips.push(node('span', 'is-more', `и ещё ${result.gapList.length - longest.length}`));
      column.append(chipRow('Разрывы', chips));
    }
    if (result.reconnects.length) {
      const shown = result.reconnects.slice(0, 4).map(t => node('span', 'is-info', fmtClock(t)));
      if (result.reconnects.length > shown.length) shown.push(node('span', 'is-more', `и ещё ${result.reconnects.length - shown.length}`));
      column.append(chipRow('Переподключения', shown));
    }
  }

  async function update(chart) {
    const panel = chart.querySelector('.ts-an');
    const fieldInput = [...chart.querySelectorAll('input')].find(i => /fields/i.test(i.closest('mat-form-field')?.textContent || ''));
    const userInput = [...chart.querySelectorAll('input')].find(i => /пользовател/i.test(i.closest('mat-form-field')?.textContent || ''));
    const field = (fieldInput?.value || '').trim();
    // Бейдж роли больше не дописывается в value. Regex оставлен как страховка
    // (старая вкладка, ручной ввод с помехами) — берём из значения только номер
    const userId = ((userInput?.value || '').match(/\d{5,}/) || [''])[0];

    const state = `${field}|${userId}|${location.search}`;
    if (panel.dataset.state === state) return;
    panel.dataset.state = state;

    if (!field || !FIELDS[field] && !/^[a-z-]+$/.test(field)) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.replaceChildren(node('div', 'ts-an-loading', 'Считаю аналитику…'));

    try {
      const { users, samples, start } = await loadAll();
      if (panel.dataset.state !== state) return; // пока грузили, выбрали другое

      const sessions = users.get(userId);
      const own = sessions ? samples.filter(s => sessions.has(String(s.session_id))) : [];

      // Замеров нет — объясняем почему, а не просто «нет данных»
      let emptyNote = null;
      if (!own.length) {
        emptyNote = { text: sessions ? 'Для этого пользователя замеров нет.' : 'Не нашёл сессий этого пользователя в уроке.', tone: '' };
        if (sessions) {
          const oldest = await loadOldestStat();
          if (panel.dataset.state !== state) return;
          const when = (t) => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
          if (oldest && start && start < oldest) {
            const days = Math.round((Date.now() - oldest) / 86400000);
            emptyNote = {
              tone: 'expired',
              text: `Замеры качества по этому уроку уже удалены: сервер хранит их около ${days} дн. (самая старая запись — ${when(oldest)}), а урок начался ${when(start)}. RTT и потери по нему больше недоступны. Журнал подключений при этом сохранён — вкладки «Логи» и «Ошибки» работают.`
            };
          } else if (!samples.length) {
            emptyNote = { tone: 'expired', text: 'В журнале Janus нет замеров качества ни по одной сессии этого урока (их могли не записывать).' };
          } else {
            emptyNote.text = 'Для этого пользователя замеров нет, хотя у других участников урока они есть.';
          }
        }
      }
      const meta = FIELDS[field] || { title: field, unit: '', kind: 'gauge' };

      const results = own.length ? MEDIA.map(media => analyse(own, field, media.key)) : [];
      const verdict = overallVerdict(results);

      const head = node('div', 'ts-an-head');
      head.append(node('span', 'ts-an-title', meta.title));
      if (verdict) head.append(node('span', `ts-an-verdict ${verdict.tone}`, verdict.text));
      if (meta.good != null) {
        const hint = meta.lowerIsBetter === false || meta.unit === '%'
          ? `норма ≥ ${meta.good}${meta.unit === '%' ? '%' : ''}`
          : `норма < ${meta.good} ${meta.unit}, плохо ≥ ${meta.bad} ${meta.unit}`;
        head.append(node('span', 'ts-an-hint', hint));
      }

      const body = node('div', 'ts-an-body');
      if (!own.length) {
        body.append(node('div', `ts-an-empty ${emptyNote.tone}`.trim(), emptyNote.text));
      } else {
        MEDIA.forEach((media, index) => {
          const col = node('div', `ts-an-col ts-an-${media.key}`);
          renderMedia(col, media.label, results[index]);
          body.append(col);
        });
      }
      panel.replaceChildren(head, body, helpBlock(field, meta));
    } catch (error) {
      panel.replaceChildren(node('div', 'ts-an-error', `Аналитика недоступна: ${error.message}`));
      panel.dataset.state = '';
    }
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    // Светлые цвета страницы: в тёмной теме инвертируются вместе с ней
    style.textContent = `
      .ts-an { margin: 6px 0 14px; padding: 12px 14px; background: #ffffff; border: 1px solid #d9e1ee;
        border-radius: 12px; box-shadow: 0 1px 3px rgba(15, 23, 42, .06); font: 13px/1.45 "Inter", -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; }
      .ts-an[hidden], .ts-field-hint[hidden] { display: none; }
      .ts-an-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
      .ts-an-title { font-weight: 700; font-size: 14px; color: #0f172a; }
      .ts-an-hint { color: #475569; font-size: 12.5px; font-weight: 500; }
      .ts-an-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
      .ts-an-col { padding: 10px 12px; border: 1px solid #e5eaf2; border-left: 3px solid #d6337a; border-radius: 10px; background: #fbfcfe; }
      .ts-an-audio { border-left-color: #0ea5c6; }
      .ts-an-media { margin-bottom: 8px; color: #1e293b; font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
      .ts-an-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(76px, 1fr)); gap: 6px; }
      .ts-an-stat { padding: 7px 8px; background: #f1f5fb; border-radius: 8px; text-align: center; }
      .ts-an-stat-value { font-size: 15px; font-weight: 800; color: #0f172a; white-space: nowrap; font-variant-numeric: tabular-nums; }
      .ts-an-stat-label { margin-top: 2px; color: #334155; font-size: 12px; font-weight: 500; }
      .ts-an-stat.good { background: #e8f7ee; } .ts-an-stat.good .ts-an-stat-value { color: #157347; }
      .ts-an-stat.warn { background: #fff4e0; } .ts-an-stat.warn .ts-an-stat-value { color: #b45309; }
      .ts-an-stat.bad  { background: #fdecef; } .ts-an-stat.bad  .ts-an-stat-value { color: #c02646; }
      .ts-an-facts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .ts-an-facts span { padding: 2px 8px; background: #eef2f8; border-radius: 999px; color: #1e293b; font-size: 12px; font-weight: 600; }
      .ts-an-facts .is-warn { background: #fff4e0; color: #b45309; }
      .ts-an-facts .is-bad { background: #fdecef; color: #c02646; }
      .ts-an-facts .is-info { background: #e8efff; color: #2f56b5; }
      .ts-an-empty, .ts-an-loading { color: #334155; font-size: 13px; font-weight: 500; }
      .ts-an-error { color: #c02646; font-size: 12.5px; }

      .ts-an-empty.expired { grid-column: 1 / -1; padding: 10px 12px; background: #fff4e0; border: 1px solid #f1d6a0; border-radius: 10px; color: #7a4a05; font-weight: 500; line-height: 1.5; }
      .ts-an-verdict { padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
      .ts-an-verdict.good { background: #e8f7ee; color: #157347; }
      .ts-an-verdict.warn { background: #fff4e0; color: #b45309; }
      .ts-an-verdict.bad { background: #fdecef; color: #c02646; }
      .ts-an-stat.is-key { box-shadow: inset 0 0 0 1px rgba(47, 86, 181, .28); }
      .ts-an-chart { display: grid; grid-template-columns: 52px minmax(0, 1fr); column-gap: 6px; margin-top: 10px; }
      .ts-an-plot { position: relative; height: 96px; border-radius: 8px; background: #f6f8fc; cursor: crosshair; }
      .ts-an-spark { display: block; width: 100%; height: 100%; overflow: hidden; border-radius: 8px; }
      .ts-an-yaxis { position: relative; height: 96px; }
      .ts-an-yaxis span { position: absolute; right: 0; transform: translateY(-50%); color: #475569; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .ts-an-xaxis { position: relative; height: 16px; margin-top: 3px; }
      .ts-an-xaxis span { position: absolute; transform: translateX(-50%); color: #475569; font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .ts-an-xaxis span.is-first { transform: none; }
      .ts-an-xaxis span.is-last { transform: translateX(-100%); }
      .ts-an-thr { position: absolute; right: 4px; transform: translateY(-100%); padding: 0 5px; border-radius: 4px; background: rgba(255, 255, 255, .85); font-size: 10.5px; font-weight: 700; pointer-events: none; }
      .ts-an-thr.good { color: #157347; }
      .ts-an-thr.bad { color: #c02646; }
      .ts-an-cursor { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px solid rgba(15, 23, 42, .35); pointer-events: none; }
      .ts-an-dot { position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; background: #fff; border: 2px solid #2f56b5; pointer-events: none; }
      .ts-an-tip { position: absolute; top: 4px; z-index: 2; max-width: 92%; padding: 4px 8px; border-radius: 8px; background: #fff; border: 1px solid #cdd6e6; box-shadow: 0 4px 14px rgba(15, 23, 42, .18); color: #0f172a; font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none; font-variant-numeric: tabular-nums; }
      .ts-an-cursor[hidden], .ts-an-dot[hidden], .ts-an-tip[hidden] { display: none; }
      .ts-an-legend { grid-column: 2; display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 5px; color: #475569; font-size: 11px; font-weight: 500; }
      .ts-an-legend span { display: inline-flex; align-items: center; gap: 5px; }
      .ts-an-legend i { display: inline-block; width: 14px; height: 0; border-top: 2px solid #2f56b5; }
      .ts-an-legend i.sw-line { border-top: 2px solid #157347; }
      .ts-an-legend i.sw-good { border-top: 1px dashed #157347; }
      .ts-an-legend i.sw-bad { border-top: 1px dashed #c02646; }
      .ts-an-legend i.sw-recon { border-top: 1px dotted #2f56b5; }
      .ts-an-legend i.sw-gap, .ts-an-legend i.sw-bar, .ts-an-legend i.sw-bar-bad { width: 10px; height: 9px; border: 0; border-radius: 2px; }
      .ts-an-legend i.sw-gap { background: rgba(245, 158, 11, .35); }
      .ts-an-legend i.sw-bar { background: #2f56b5; }
      .ts-an-legend i.sw-bar-bad { background: #c02646; }
      .ts-an-help { margin-top: 12px; padding: 8px 12px; border: 1px solid #e5eaf2; border-radius: 10px; background: #fbfcfe; color: #1e293b; font-size: 12.5px; }
      .ts-an-help summary { cursor: pointer; font-weight: 700; color: #2f56b5; }
      .ts-an-help ul { margin: 8px 0 2px; padding-left: 18px; line-height: 1.5; }
      .ts-an-help li + li { margin-top: 3px; }
      .ts-an-axis { display: flex; justify-content: space-between; margin-top: 3px; color: #475569; font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .ts-an-chiprow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
      .ts-an-caption { color: #475569; font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
      .ts-an-chiprow span:not(.ts-an-caption) { padding: 2px 8px; background: #eef2f8; border-radius: 999px; color: #1e293b; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
      .ts-an-chiprow .is-warn { background: #fff4e0; color: #b45309; }
      .ts-an-chiprow .is-info { background: #e8efff; color: #2f56b5; }
      .ts-an-chiprow .is-more { background: transparent; color: #475569; padding-left: 0; }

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

  function attach(chart) {
    if (chart.querySelector('.ts-an')) return;
    const container = chart.querySelector('.charts-container');
    if (!container) return;
    const panel = node('div', 'ts-an');
    panel.hidden = true;
    container.prepend(panel);
  }

  function tick() {
    const charts = document.querySelectorAll('app-charts');
    if (!charts.length) return;
    injectStyle();
    charts.forEach(chart => {
      wrapHint(chart);
      attach(chart);
      if (chart.querySelector('.ts-an')) update(chart);
    });
  }

  return {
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
    }
  }

  window[KEY] = { destroy };

  async function expandPanels() {
    let expanded = false;

    for (const header of document.querySelectorAll(
      "mat-expansion-panel-header"
    )) {
      if (signal.aborted) return;

      if (header.getAttribute("aria-expanded") !== "true") {
        header.click();
        expanded = true;
        await wait(20);
      }
    }

    if (expanded) await wait(300);
  }

  function findUsers() {
    const marked = [
      ...document.querySelectorAll('th[info-added="true"]')
    ];

    const headers = marked.length
      ? marked
      : [...document.querySelectorAll("th")].filter(th =>
        /\((П|У)\)/i.test(th.innerText || th.textContent || "")
      );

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

        role: /\(П\)/i.test(title)
          ? "teacher"
          : /\(У\)/i.test(title)
            ? "student"
            : "unknown",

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

    const date =
      /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(text);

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
      return hours * 3600 + minutes * 60 + seconds;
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
    const [h, m] = String(time).split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  }

  // Подсказка ds-tooltip создаётся только при наведении (в .cdk-overlay-pane).
  // Имитируем наведение, ждём её и читаем «браузер <br> ОС».
  async function hoverTooltipLines(bar) {
    const label = clean(bar.textContent);
    bar.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    bar.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));

    let lines = [];
    const started = performance.now();
    while (performance.now() - started < 1200 && !signal.aborted) {
      const tip = [...document.querySelectorAll("ds-tooltip")].pop();
      const content = tip?.querySelector(".content") || tip;
      if (content && clean(content.textContent)) {
        lines = content.innerHTML
          .split(/<br\b[^>]*>/i)
          .map(part => {
            const div = document.createElement("div");
            div.innerHTML = part;
            return clean(div.textContent);
          })
          .filter(Boolean);
        if (!label || lines.some(line => line.toLowerCase().includes(label.toLowerCase()))) break;
      }
      await wait(30);
    }

    bar.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    bar.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    await wait(60);
    return lines;
  }

  async function readDeviceSessions(found) {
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
            const lines = await hoverTooltipLines(bar);
            if (lines.length) {
              browser = lines[0];
              os = lines.slice(1).join(" ");
            }
          }

          sessions.push({ label, browser, os, start: times[0] || null, end: times[1] || null });
        }

        user.sessions = sessions;
      }
    } finally {
      hideTips.remove();
    }
  }

  async function collect() {
    await expandPanels();

    // Роли (П)/(У) приходят из CRM асинхронно: если 🔍 нажали сразу
    // после открытия страницы, дожидаемся ответов (не дольше 3 с),
    // иначе участники попадут в «Участник» без роли.
    if (typeof waitForUserBadges === "function") {
      if (typeof addusersinfo === "function") addusersinfo();
      await waitForUserBadges();
    }

    if (signal.aborted) return [];

    const found = findUsers();

    // Новые полосы браузеров (другой урок без перезагрузки) — сразу пометить для тёмной темы
    try { tagBrowserBars(); } catch (error) { /* не критично */ }

    try {
      await readDeviceSessions(found);
    } catch (error) {
      console.warn("[ChMAF:TS] Не удалось прочитать полосу устройств:", error);
    }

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

    let sequence = 0;

    for (const item of rowData) {
      if (signal.aborted) return [];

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

        readBannedServers(user, cell, {
          time: item.time,
          sortTime: item.sortTime,
          sequence: sequence++
        });

        const fragments = getFragments(cell);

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
      }
    }

    return [...found.values()].sort(
      (a, b) =>
        ROLE_ORDER[a.role] -
        ROLE_ORDER[b.role]
    );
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
    .sessions { margin: 0; padding: 0; list-style: none; }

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
    .history-subtitle { margin: 4px 0 0; color: #94a3b8; font-size: 11.5px; overflow-wrap: anywhere; }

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

    .history-group-title {
      margin: 4px 0 12px;
      color: #fefefe;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .history-group-title:not(:first-child) { margin-top: 22px; }

    .timeline {
      margin: 0;
      padding: 0 0 0 20px;
      list-style: none;
      border-left: 2px solid #344258;
    }

    .timeline-item { position: relative; margin: 0 0 14px; padding: 0 0 0 12px; }

    .timeline-item::before {
      content: "";
      position: absolute;
      top: 5px;
      left: -26px;
      width: 10px;
      height: 10px;
      background: #7799e2;
      border: 2px solid #111827;
      border-radius: 50%;
      box-shadow: 0 0 0 1px #344258;
    }

    .timeline-item.good::before { background: #86efac; }
    .timeline-item.warn::before { background: #fca5a5; }

    .timeline-time {
      display: block;
      margin-bottom: 3px;
      color: #94a3b8;
      font: 700 11.5px 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .timeline-label { color: #f1f5f9; font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
    .timeline-note { margin-top: 4px; color: #94a3b8; font-size: 11.5px; line-height: 1.4; }

    button:focus-visible,
    input:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }

    @media (max-width: 650px) {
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
    .webrtc-line-label { display: inline-flex; align-items: center; gap: 6px; }
    .webrtc-line.has .webrtc-line-label svg { color: #fdba74; }

    /* Скелетон на время первого чтения журнала */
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
  const diagnosticsTab = el("button", "tab active", "Диагностика");
  diagnosticsTab.type = "button";

  const bannedTab = el("button", "tab", "Бан серверов");
  bannedTab.type = "button";
  bannedTab.hidden = true;

  tabs.append(diagnosticsTab, bannedTab);

  const summary = el("div", "summary");
  const grid = el("div", "grid");
  const notice = el("p", "notice");
  const search = el("input", "search");

  search.type = "search";
  search.placeholder = "Поиск по ID и логам";
  search.setAttribute("aria-label", "Поиск участников");

  content.append(tabs, summary, grid, notice);
  panel.append(header, content);
  shadow.append(style, backdrop, panel);
  document.body.append(host);
  panel.tabIndex = -1;
  panel.focus({ preventScroll: true }); // клавиатура сразу работает внутри окна

  const expandedHardware = new Set();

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

  function verdictItems(user) {
    const items = [];
    const errors = user.errors.length;
    const webrtc = user.webrtcProblems.length;
    const sessions = user.sessions || [];
    const { mic, micStatus, camera, cameraStatus } = user.devices;

    if (errors) items.push({ tone: "bad", icon: "alert", text: `${errors} ${plural(errors, "событие", "события", "событий")} подключения` });
    if (webrtc) items.push({ tone: "warn", icon: "warn", text: `${webrtc} ${plural(webrtc, "сбой", "сбоя", "сбоев")} WebRTC` });

    if (sessions.length > 1) {
      const devices = new Set(sessions.map(item => `${item.browser}|${item.os}`.toLowerCase()));
      items.push(devices.size > 1
        ? { tone: "info", icon: "switch", text: `сменил устройство (${sessions.map(shortBrowser).join(" → ")})` }
        : { tone: "info", icon: "repeat", text: `переподключался ${sessions.length - 1} ${plural(sessions.length - 1, "раз", "раза", "раз")}` });
    }

    if (!unknown(mic) && /стерео|stereo|mixer|микшер/i.test(mic)) items.push({ tone: "bad", icon: "microphone", text: "стереомикшер вместо микрофона" });
    else if (micStatus === "off") items.push({ tone: "bad", icon: "microphone-off", text: "микрофон отключён" });
    else if (unknown(mic)) items.push({ tone: "warn", icon: "microphone", text: "микрофон не определён" });

    if (unknown(camera)) items.push({ tone: "warn", icon: "camera", text: "камера не определена" });
    else if (cameraStatus === "off") items.push({ tone: "muted", icon: "camera-off", text: "камера выключена" });

    if (!items.some(item => item.tone === "bad" || item.tone === "warn")) {
      items.unshift({ tone: "ok", icon: "check-circle", text: "Проблем не найдено" });
    }
    return items;
  }

  function deviceIcon(session) {
    return /android|ios|iphone|ipad/i.test(`${session.os} ${session.browser}`) ? "smartphone" : "monitor";
  }

  function addSessionsSection(card, user) {
    const sessions = user.sessions || [];
    if (!sessions.length) return;

    const section = el("section", "section");
    const devices = new Set(sessions.map(s => `${s.browser}|${s.os}`.toLowerCase()));
    const title = sessions.length > 1
      ? `Подключения: ${sessions.length} · ${devices.size > 1 ? "разные устройства" : "одно устройство"}`
      : "Подключение";
    section.append(el("h3", "section-title", title));

    const list = el("ol", "sessions");

    sessions.forEach((session, index) => {
      if (index > 0) {
        const prev = sessions[index - 1];
        const gap = minutesOf(session.start) - minutesOf(prev.end);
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
      list.append(item);
    });

    section.append(list);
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

  function appendTimeline(container, entries, type) {
    const timeline = el("ol", "timeline");
    for (const entry of entries) {
      const tone =
        type === "microphone"
          ? entry.state === "on" ? "good" : "warn"
          : type === "camera"
            ? entry.isUndefined || entry.status === "off" ? "warn" : "good"
            : entry.isUndefined ? "warn" : "good";
      const item = el("li", `timeline-item ${tone}`);
      item.append(el("time", "timeline-time", entry.time), el("div", "timeline-label", entry.label));
      if (type === "codecs" && entry.isUndefined) {
        item.append(el("div", "timeline-note", `В журнале явно указано: ${entry.value}`));
      }
      if (type === "camera" && entry.isUndefined) {
        item.append(el("div", "timeline-note", entry.rawName
          ? `В журнале явно указано: camera: ${entry.rawName}`
          : "В журнале имя камеры отсутствует."));
      }
      timeline.append(item);
    }
    container.append(timeline);
  }

  function openHistory(userId, type) {
    const user = users.find(item => item.id === userId);
    if (!user) return;
    activeHistory?.remove();

    const overlay = el("div", "history-overlay");
    const windowElement = el("section", "history-window");
    windowElement.setAttribute("role", "dialog");
    windowElement.setAttribute("aria-modal", "true");

    const titleText =
      type === "microphone"
        ? "История микрофона"
        : type === "camera"
          ? "История камеры"
          : "История кодеков";
    windowElement.setAttribute("aria-label", `${titleText}: ${ROLE_NAME[user.role]}`);

    const historyHead = el("div", "history-head");
    const historyHeading = el("div");
    historyHeading.append(el("h2", "history-title", titleText), el("p", "history-subtitle", `${ROLE_NAME[user.role]} · ID: ${user.id}`));

    const close = el("button", "history-close");
    close.append(svgIcon("close"));
    close.type = "button";
    close.title = "Закрыть историю";
    close.setAttribute("aria-label", "Закрыть историю");
    historyHead.append(historyHeading, close);

    const body = el("div", "history-body");
    const entries = [...user.history[type]].sort((a, b) => compareByTime(a, b, false));

    if (type === "microphone" || type === "camera") {
      const isCamera = type === "camera";
      const accessEntries = entries.filter(item => item.source === "access");
      const regularEntries = entries.filter(item => item.source !== "access");

      body.append(el("h3", "history-group-title", "При получении доступа к устройствам"));
      if (accessEntries.length) appendTimeline(body, accessEntries, type);
      else body.append(el("div", "empty", isCamera
        ? "Состояния камеры в момент получения доступа к устройствам в журнале не найдены."
        : "В журнале не найдено состояния микрофона, связанного с получением доступа."));

      body.append(el("h3", "history-group-title", isCamera ? "Остальные изменения камеры" : "Остальные включения и отключения"));
      if (regularEntries.length) appendTimeline(body, regularEntries, type);
      else body.append(el("div", "empty", isCamera
        ? "Других изменений камеры в журнале не найдено."
        : "Других переключений микрофона не найдено."));
    } else if (!entries.length) {
      body.append(el("div", "empty", "Явные записи audio: или video: в журнале не найдены."));
    } else {
      appendTimeline(body, entries, type);
    }

    windowElement.append(historyHead, body);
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
      : items.some(item => item.tone === "warn") ? "warn" : "ok";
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
    const micTone = unknown(mic) ? "warn" : micStatus === "off" ? "bad" : micStatus === "on" ? "good" : "";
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

    tabs.hidden = !hasBans; // одна вкладка — переключатель не нужен

    const events = users.reduce((sum, user) => sum + user.errors.length, 0);
    const webrtc = users.reduce((sum, user) => sum + user.webrtcProblems.length, 0);
    const platforms = users.reduce((sum, user) => sum + user.platforms.length, 0);

    summary.replaceChildren(
      metric(plural(users.length, "участник", "участника", "участников"), users.length),
      ...(events ? [metric(plural(events, "событие", "события", "событий"), events, "", "bad")] : []),
      ...(webrtc ? [metric(`${plural(webrtc, "сбой", "сбоя", "сбоев")} WebRTC`, webrtc,
        "Записей «Зафиксированы проблемы WebRTC» у всех участников", "warn")] : []),
      ...(platforms ? [metric(plural(platforms, "запись о платформе", "записи о платформе", "записей о платформе"), platforms)] : []),
      search
    );
    renderGrid();
    notice.textContent = "История показывает записи журнала, а не причину изменения состояния устройства.";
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

    for (const user of users) {
      const { mic, micStatus, camera, cameraStatus } = user.devices;
      lines.push("", `${ROLE_NAME[user.role]} · ID ${user.id}`);
      lines.push(`  Итог: ${verdictItems(user).map(item => bare(item.text)).join("; ")}`);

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

  async function refresh() {
    refreshButton.disabled = true;
    refreshButton.classList.add("is-loading");
    notice.textContent = "Считываем журнал…";
    // Пока данных нет вообще — вместо пустоты показываем скелетон карточек
    if (!users.length) grid.replaceChildren(...skeletonCards());
    try {
      const result = await collect();
      if (signal.aborted) return;
      users = result;
      activeHistory?.remove();
      activeHistory = null;
      render();
      copyButton.disabled = !users.length;
      subtitle.textContent = `Обновлено в ${new Date().toLocaleTimeString("ru-RU")}`;
      // Анимация появления — только при чтении журнала, не при поиске и сортировке
      grid.classList.add("enter");
      setTimeout(() => grid.classList.remove("enter"), 700);
    } catch (error) {
      if (!signal.aborted) {
        notice.textContent = `Не удалось прочитать журнал: ${error.message}`;
        subtitle.textContent = "Не удалось прочитать журнал";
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
    diagnosticsTab.classList.toggle("active", tab === "diagnostics");
    bannedTab.classList.toggle("active", tab === "bans");
    renderGrid();
  }

  diagnosticsTab.addEventListener("click", () => switchTab("diagnostics"), { signal });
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
    const focusable = [...scope.querySelectorAll("button, input")]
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