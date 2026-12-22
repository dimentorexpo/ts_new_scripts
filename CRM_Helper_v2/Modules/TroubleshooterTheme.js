/**
 * TroubleshooterTheme.js — video-trouble-shooter.skyeng.ru: тёмная и светлая тема страницы.
 * Переключатель — в окне «Настройки» (chrome.storage: tsDarkTheme).
 */

// ==========================================
// Тёмная тема страницы TroubleShooter
// Включается/выключается в Настройках CRM Helper (chrome.storage: tsDarkTheme,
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

    /* Всё содержимое страницы, кроме окон CRM Helper. Полная инверсия + SVG-фильтр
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
