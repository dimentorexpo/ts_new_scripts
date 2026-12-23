/* =========================================================
   TSM Content Script — общие утилиты для всех модулей
   ========================================================= */

const MESSENGER_WEB_LINK = "https://mm-time.skyeng.tech/skyeng/pl/";
const SERVICE_HOSTS = ["skyeng.autofaq.ai", "crm2.skyeng.ru"];
const TSM_TOAST_TTL = 3500;
const TSM_TOAST_ACTION_TTL = 10000;
const TSM_TOAST_LIMIT = 4;

let token;
let lastChatIdF = null;

/* ---------- Shadow DOM: UI изолирован от стилей страницы ---------- */
/* Окна, тосты и диалоги живут в собственном слое: стили Skyeng не протекают
   внутрь, наши — наружу. Обращения document.* из модулей прозрачно находят
   элементы TSM в shadow-корне (сначала всегда проверяется страница). */
const tsmShadowHost = document.createElement("div");
tsmShadowHost.id = "tsm-shadow-host";
tsmShadowHost.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;visibility:hidden;";
const tsmShadowRoot = tsmShadowHost.attachShadow({ mode: "open" });
document.body.appendChild(tsmShadowHost);

(function loadTsmShadowStyles() {
    const ready = () => { tsmShadowHost.style.visibility = "visible"; };
    /* CSP страницы блокирует и <link>, и fetch к chrome-extension: из контент-скрипта,
       поэтому текст CSS забираем через background, а применяем constructed stylesheet —
       он от CSP страницы не зависит. */
    sendRuntimeMessage({ action: "tsmGetCss" }).then((response) => {
        if (!response?.css) throw new Error("css unavailable");
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(response.css);
        tsmShadowRoot.adoptedStyleSheets = [sheet];
        ready();
    }).catch(() => {
        /* Резерв: вдруг messaging недоступен, а link CSP страницы пропускает */
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = chrome.runtime.getURL("CSS/styles.css");
        link.onload = ready;
        link.onerror = ready;
        tsmShadowRoot.appendChild(link);
    });
    setTimeout(ready, 2500);
})();

const tsmNativeGetElementById = document.getElementById.bind(document);
const tsmNativeQuerySelector = document.querySelector.bind(document);
const tsmNativeQuerySelectorAll = document.querySelectorAll.bind(document);
/* В shadow проваливаемся только для «адресных» селекторов (id/класс/атрибут) —
   общие селекторы страницы («div», «a») не должны доставать элементы TSM. */
const tsmSpecificSelector = /[.#\[]/;

document.getElementById = (id) => tsmNativeGetElementById(id) || tsmShadowRoot.getElementById(id);
document.querySelector = (selector) => tsmNativeQuerySelector(selector)
    || (tsmSpecificSelector.test(selector) ? tsmShadowRoot.querySelector(selector) : null);
document.querySelectorAll = (selector) => {
    const found = tsmNativeQuerySelectorAll(selector);
    return found.length || !tsmSpecificSelector.test(selector) ? found : tsmShadowRoot.querySelectorAll(selector);
};

/* Свои элементы модули ищут ТОЛЬКО внутри TSM: одинаковый id на странице Skyeng
   (mainmenu, addChat…) больше не может перехватить нашу кнопку. Подмена document.* выше
   остаётся лишь для совместимости — в новом коде используйте эти функции. */
const tsmById = (id) => tsmShadowRoot.getElementById(id);
const tsmQuery = (selector) => tsmShadowRoot.querySelector(selector);
const tsmQueryAll = (selector) => tsmShadowRoot.querySelectorAll(selector);

/* Набор текста в окнах TSM не должен задевать горячие клавиши страницы.
   Escape и сочетания с Alt/Ctrl/Meta пропускаем: на них завязаны и TSM, и браузер. */
["keydown", "keypress", "keyup"].forEach((type) => {
    tsmShadowHost.addEventListener(type, (event) => {
        if (event.key === "Escape" || event.altKey || event.ctrlKey || event.metaKey) return;
        event.stopPropagation();
    });
});

/* Фокус внутри shadow-retarget'ится на хост — для диалогов нужен настоящий элемент */
function tsmActiveElement() {
    let active = document.activeElement;
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
    return active;
}

/* ---------- Общие утилиты ---------- */

function escapeHTML(str) {
    if (str == null) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

/* 1 ученик, 2 ученика, 5 учеников */
function tsmPlural(count, one, few, many) {
    const n = Math.abs(count) % 100;
    const n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 === 1) return one;
    return n1 >= 2 && n1 <= 4 ? few : many;
}

/* Один ID из поля ввода. «9 000 123» и «ID: 9000123» собираются в одно число, а список из нескольких
   ID не склеивается: возвращается several. Длиннее 10 цифр — тоже список: поле ввода само убирает
   переносы строк, и вставленный столбик ID превращается в одно длинное число */
function parseSingleId(raw) {
    const text = String(raw ?? "");
    const groups = text.match(/\d+/g) || [];
    const id = groups.join("");
    const several = id.length > 10 || /\d\s*[,;\n]\s*\d/.test(text) || groups.filter((g) => g.length >= 5).length > 1;
    return { id, several };
}

/* ---------- Собственные запросы TSM ---------- */

/* Монитор ошибок не должен выдавать запросы самого TSM за ошибки сайта. Обёртка только запоминает
   адрес на время запроса, сам запрос не меняется. Работает лишь в изолированном мире расширения:
   fetch страницы не затрагивается */
const tsmOwnRequests = new Map();
const tsmNativeFetch = window.fetch.bind(window);
const tsmRequestKey = (method, url) => `${String(method || "GET").toUpperCase()} ${url}`;

function tsmReleaseOwnRequest(key) {
    const left = (tsmOwnRequests.get(key) || 0) - 1;
    if (left > 0) tsmOwnRequests.set(key, left);
    else tsmOwnRequests.delete(key);
}

window.fetch = (input, options) => {
    let key = "";
    try {
        const url = new URL(input?.url || input, location.href);
        url.hash = "";
        key = tsmRequestKey(options?.method || input?.method, url.href);
        tsmOwnRequests.set(key, (tsmOwnRequests.get(key) || 0) + 1);
    } catch { /* странный адрес — просто не помечаем */ }
    const promise = tsmNativeFetch(input, options);
    /* Сообщение об ошибке от фонового скрипта может прийти чуть позже ответа */
    const release = () => { if (key) setTimeout(tsmReleaseOwnRequest, 5000, key); };
    promise.then(release, release);
    return promise;
};

/* OPTIONS — предварительная проверка браузера перед запросом TSM на тот же адрес */
function isTsmOwnRequest(method, url) {
    if (method !== "OPTIONS") return tsmOwnRequests.has(tsmRequestKey(method, url));
    return [...tsmOwnRequests.keys()].some((key) => key.slice(key.indexOf(" ") + 1) === url);
}

/* ---------- Иконки ---------- */

/* Цветной двухтоновый SVG-набор (24×24). У каждой иконки своя тема: основной цвет
   обводки и заливки + светлый акцент. Цвета вшиты в сам SVG (атрибутами), поэтому
   иконки одинаково выглядят в окнах TSM, тостах, диалогах и отдельных вкладках.
   Эмодзи остаются только в нативном контекстном меню Chrome — оно рисует лишь текст.
   Метки в разметке: f — заливка без обводки, fs — заливка + обводка,
   a — обводка акцентным цветом, af — акцентная заливка. */
const TSM_ICON_THEMES = {
    blue:   ["#5eb8ff", "#b6e0ff"],
    green:  ["#4fd69c", "#b0f2d4"],
    red:    ["#ff6b72", "#ffb8bc"],
    amber:  ["#ffb940", "#ffe29a"],
    violet: ["#a78bfa", "#d9ceff"],
    teal:   ["#2ed3c6", "#a6f2ec"],
    pink:   ["#ff7ac6", "#ffc4e4"]
};

const TSM_ICONS = {
    "close": ["red", '<circle class="f" cx="12" cy="12" r="10.5"/><line x1="16" y1="8" x2="8" y2="16"/><line x1="8" y1="8" x2="16" y2="16"/>'],
    "check": ["green", '<circle class="f" cx="12" cy="12" r="10.5"/><polyline points="17 9 10.5 15.5 7 12"/>'],
    "refresh": ["blue", '<circle class="f" cx="12" cy="12" r="6.5"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/><polyline class="a" points="23 4 23 10 17 10"/>'],
    "reset": ["amber", '<circle class="f" cx="12" cy="12" r="6.5"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/><polyline class="a" points="1 4 1 10 7 10"/>'],
    "trash": ["red", '<path class="fs" d="M5 6h14v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><line class="a" x1="3" y1="6" x2="21" y2="6"/><path class="a" d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>'],
    "copy": ["violet", '<rect class="fs" x="9" y="9" width="13" height="13" rx="2" ry="2"/><path class="a" d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'],
    "link": ["blue", '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path class="a" d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'],
    "chat": ["teal", '<path class="fs" d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><circle class="af" cx="8" cy="10" r="1.2"/><circle class="af" cx="12" cy="10" r="1.2"/><circle class="af" cx="16" cy="10" r="1.2"/>'],
    "info": ["blue", '<circle class="fs" cx="12" cy="12" r="10"/><line class="a" x1="12" y1="16" x2="12" y2="12"/><line class="a" x1="12" y1="8" x2="12.01" y2="8"/>'],
    "user": ["violet", '<path class="fs" d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2z"/><circle class="fs" cx="12" cy="7" r="4"/>'],
    "users": ["pink", '<path class="fs" d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2z"/><circle class="fs" cx="9" cy="7" r="4"/><path class="a" d="M23 21v-2a4 4 0 0 0-3-3.87"/><path class="a" d="M16 3.13a4 4 0 0 1 0 7.75"/>'],
    "target": ["pink", '<circle class="fs" cx="12" cy="12" r="10"/><circle class="a" cx="12" cy="12" r="6"/><circle class="af" cx="12" cy="12" r="2"/>'],
    "book": ["amber", '<path class="fs" d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/><path class="a" d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>'],
    "monitor": ["blue", '<rect class="fs" x="2" y="3" width="20" height="14" rx="2" ry="2"/><line class="a" x1="8" y1="21" x2="16" y2="21"/><line class="a" x1="12" y1="17" x2="12" y2="21"/>'],
    "layers": ["violet", '<polygon class="fs" points="12 2 2 7 12 12 22 7 12 2"/><polyline class="a" points="2 17 12 22 22 17"/><polyline class="a" points="2 12 12 17 22 12"/>'],
    "package": ["amber", '<path class="fs" d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline class="a" points="3.27 6.96 12 12.01 20.73 6.96"/><line class="a" x1="12" y1="22.08" x2="12" y2="12"/>'],
    "tool": ["teal", '<path class="fs" d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'],
    "arrow-left": ["blue", '<line x1="19" y1="12" x2="5" y2="12"/><polyline class="a" points="12 19 5 12 12 5"/>'],
    "eraser": ["blue", '<path class="fs" d="M8.5 20l-5-5a2 2 0 0 1 0-2.8l8.7-8.7a2 2 0 0 1 2.8 0l5.5 5.5a2 2 0 0 1 0 2.8L12.3 20z"/><line class="a" x1="8" y1="8" x2="16" y2="16"/><line class="a" x1="8" y1="20" x2="21" y2="20"/>'],
    "stop": ["red", '<rect class="fs" x="5" y="5" width="14" height="14" rx="2.5"/>'],
    "pause": ["amber", '<rect class="fs" x="6" y="4" width="4" height="16" rx="1"/><rect class="fs" x="14" y="4" width="4" height="16" rx="1"/>'],
    "play": ["green", '<polygon class="fs" points="5 3 19 12 5 21 5 3"/>'],
    "check-circle": ["green", '<circle class="fs" cx="12" cy="12" r="10"/><polyline class="a" points="16.5 9 10.5 15 7.5 12"/>'],
    "x-circle": ["red", '<circle class="fs" cx="12" cy="12" r="10"/><line class="a" x1="15" y1="9" x2="9" y2="15"/><line class="a" x1="9" y1="9" x2="15" y2="15"/>'],
    "alert": ["amber", '<path class="fs" d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line class="a" x1="12" y1="9" x2="12" y2="13"/><line class="a" x1="12" y1="17" x2="12.01" y2="17"/>'],
    "clipboard": ["teal", '<path class="fs" d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect class="a" x="8" y="2" width="8" height="4" rx="1" ry="1"/>'],
    "file-text": ["blue", '<path class="fs" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline class="a" points="14 2 14 8 20 8"/><line class="a" x1="16" y1="13" x2="8" y2="13"/><line class="a" x1="16" y1="17" x2="8" y2="17"/>'],
    "credit-card": ["green", '<rect class="fs" x="1" y="4" width="22" height="16" rx="2" ry="2"/><line class="a" x1="1" y1="10" x2="23" y2="10"/>'],
    "eye": ["teal", '<path class="fs" d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle class="af" cx="12" cy="12" r="3"/>'],
    "pencil": ["amber", '<path class="fs" d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>'],
    "headphones": ["violet", '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path class="fs" d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>'],
    "mic": ["pink", '<path class="fs" d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path class="a" d="M19 10v2a7 7 0 0 1-14 0v-2"/><line class="a" x1="12" y1="19" x2="12" y2="23"/>'],
    "check-square": ["green", '<path class="fs" d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/><polyline class="a" points="9 11 12 14 22 4"/>'],
    "grad": ["violet", '<polygon class="fs" points="12 3 1 9 12 15 23 9"/><path class="a" d="M5 11.5V17c0 1.5 3.1 3 7 3s7-1.5 7-3v-5.5"/><line class="a" x1="23" y1="9" x2="23" y2="15"/>'],
    "briefcase": ["amber", '<rect class="fs" x="2" y="7" width="20" height="14" rx="2" ry="2"/><path class="a" d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line class="a" x1="2" y1="13" x2="22" y2="13"/>'],
    "flask": ["teal", '<path class="fs" d="M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9V3"/><line class="a" x1="8.5" y1="3" x2="15.5" y2="3"/><line class="a" x1="7" y1="15" x2="17" y2="15"/>'],
    "phone": ["teal", '<rect class="fs" x="6" y="2" width="12" height="20" rx="2.5"/><line class="a" x1="10.5" y1="18.5" x2="13.5" y2="18.5"/>'],
    "hash": ["blue", '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line class="a" x1="10" y1="3" x2="8" y2="21"/><line class="a" x1="16" y1="3" x2="14" y2="21"/>'],
    "slide": ["violet", '<rect class="fs" x="2" y="3" width="20" height="14" rx="2.5"/><polyline class="a" points="6.5 12.5 10 9 13 11.5 17.5 7"/><path class="a" d="M8.5 21l3.5-4 3.5 4"/>'],
    "star": ["amber", '<polygon class="fs" points="12 2.5 14.9 8.6 21.5 9.4 16.7 14 17.9 20.6 12 17.4 6.1 20.6 7.3 14 2.5 9.4 9.1 8.6 12 2.5"/>'],
    "percent": ["teal", '<line x1="19" y1="5" x2="5" y2="19"/><circle class="fs" cx="6.5" cy="6.5" r="2.7"/><circle class="fs" cx="17.5" cy="17.5" r="2.7"/>'],
    "calendar-check": ["green", '<rect class="fs" x="3" y="4.5" width="18" height="17" rx="2.5"/><line class="a" x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="2.5" x2="8" y2="6.5"/><line x1="16" y1="2.5" x2="16" y2="6.5"/><polyline class="a" points="9 16 11.2 18.2 15.2 14"/>'],
    "clock-refresh": ["teal", '<circle class="f" cx="12" cy="12" r="7.5"/><path d="M21 12a9 9 0 1 1-3-6.7"/><polyline class="a" points="21 3 21 8 16 8"/><polyline class="a" points="12 7 12 12 15.5 14"/>'],
    "steps": ["violet", '<path class="fs" d="M3 21v-4h4v-4h4V9h4V5h6v16z"/>'],
    "cards-done": ["green", '<rect class="fs" x="6" y="3" width="15" height="15" rx="2.5"/><path class="a" d="M3 7v12a2 2 0 0 0 2 2h12"/><polyline points="10 10.5 12.5 13 17 8"/>'],
    "gauge": ["blue", '<circle class="fs" cx="12" cy="12" r="10"/><path class="a" d="M12 12l4.5-4.5"/><circle class="af" cx="12" cy="12" r="1.8"/><path d="M6.4 15.2A6 6 0 0 1 12 6"/>'],
    "trophy": ["amber", '<path class="fs" d="M7 4h10v5a5 5 0 0 1-10 0z"/><path class="a" d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/><line x1="12" y1="14" x2="12" y2="18"/><path class="a" d="M8 21h8M9 18h6"/>'],
    "moon": ["blue", '<path class="fs" d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'],
    "sun": ["amber", '<circle class="fs" cx="12" cy="12" r="4.5"/><line class="a" x1="12" y1="1.5" x2="12" y2="3.5"/><line class="a" x1="12" y1="20.5" x2="12" y2="22.5"/><line class="a" x1="1.5" y1="12" x2="3.5" y2="12"/><line class="a" x1="20.5" y1="12" x2="22.5" y2="12"/><line class="a" x1="4.6" y1="4.6" x2="6" y2="6"/><line class="a" x1="18" y1="18" x2="19.4" y2="19.4"/><line class="a" x1="4.6" y1="19.4" x2="6" y2="18"/><line class="a" x1="18" y1="6" x2="19.4" y2="4.6"/>'],
    "library": ["pink", '<rect class="fs" x="3" y="3" width="5" height="18" rx="1"/><rect class="fs" x="9.5" y="3" width="5" height="18" rx="1"/><path class="a" d="M16.2 5.2l4.4-1.2 3 15.6-4.4 1.2z" transform="translate(-1.6 0)"/>']
};

const TSM_ICON_CACHE = new Map();

function tsmIcon(name, size = 16, extraClass = "") {
    const def = TSM_ICONS[name];
    if (!def) return "";
    const key = `${name}|${size}|${extraClass}`;
    const cached = TSM_ICON_CACHE.get(key);
    if (cached) return cached;
    const [main, accent] = TSM_ICON_THEMES[def[0]];
    const body = def[1]
        .replace(/class="fs"/g, `fill="${main}" fill-opacity=".24"`)
        .replace(/class="f"/g, `fill="${main}" fill-opacity=".24" stroke="none"`)
        .replace(/class="af"/g, `fill="${accent}" stroke="none"`)
        .replace(/class="a"/g, `stroke="${accent}"`);
    const cls = extraClass ? ` ${extraClass}` : "";
    const html = `<svg class="tsm-icon${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${main}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
    TSM_ICON_CACHE.set(key, html);
    return html;
}

/* Заголовок с ведущим эмодзи → цветная SVG-иконка + экранированный текст.
   Так заголовки секций можно оставлять строками вида «🎓 План урока». */
const TSM_TITLE_EMOJI = { "🎓": "grad", "💼": "briefcase", "🧪": "flask", "💬": "chat", "📚": "library", "⚠": "alert", "📱": "phone" };
function tsmTitleHTML(title, size = 16) {
    const text = String(title ?? "");
    const first = [...text][0];
    const icon = TSM_TITLE_EMOJI[first] || (text.startsWith("⚠") ? "alert" : "");
    if (!icon) return escapeHTML(text);
    const rest = text.slice(first.length).replace(/^️?\s*/, "");
    return `${tsmIcon(icon, size)}<span>${escapeHTML(rest)}</span>`;
}

/* Пустое состояние: иконка + заголовок + подсказка */
function tsmEmptyState(icon, title, hint = "", extraHTML = "") {
    return `<div class="tsm-empty">
        <span class="tsm-empty-icon">${tsmIcon(icon, 24)}</span>
        <div class="tsm-empty-title">${escapeHTML(title)}</div>
        ${hint ? `<div class="tsm-text-xs">${escapeHTML(hint)}</div>` : ""}
        ${extraHTML}
    </div>`;
}

/* Кнопка «Повторить» для ошибок загрузки */
function tsmRetryButton() {
    return '<button type="button" class="tsm-btn tsm-btn-primary tsm-empty-retry">Повторить</button>';
}

/* Скелетон-заглушка списка на время загрузки */
function tsmSkeleton(rows = 5) {
    let html = '<div class="tsm-skeleton-stack">';
    for (let i = 0; i < rows; i++) {
        html += `<div class="tsm-skeleton" style="width:${58 + ((i * 37) % 42)}%"></div>`;
    }
    return `${html}</div>`;
}

function parsePageCookies() {
    return Object.fromEntries(
        document.cookie.split(/; */).filter(Boolean).map((c) => {
            const [key, ...rest] = c.split("=");
            let value = rest.join("=");
            try { value = decodeURIComponent(value); } catch { /* битая кука — оставляем как есть */ }
            return [key, value];
        })
    );
}

function getGlobalToken() {
    return parsePageCookies().token_global || "";
}

function toMoscowTime(isoString) {
    if (!isoString) return "—";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "—";
    return date.toLocaleString("ru-RU", {
        timeZone: "Europe/Moscow",
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });
}

/* ---------- Буфер обмена ---------- */

function legacyCopy(str) {
    const area = document.createElement("textarea");
    area.value = str;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:-1000px;left:-1000px;opacity:0;";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    area.remove();
    return ok;
}

/* FIX: navigator.clipboard падает без фокуса документа (например, после клика по
   контекстному меню) — добавлен запасной вариант через execCommand */
async function copyToClipboardTSM(str) {
    const text = String(str ?? "");
    if (!text) return false;
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        if (legacyCopy(text)) return true;
        createNotify("Не удалось скопировать в буфер обмена", "error");
        return false;
    }
}

/* Копирует и сразу показывает подтверждение — общий сценарий для всех кнопок 💾 / 📋 */
async function copyWithNotify(text, label = "Скопировано") {
    const ok = await copyToClipboardTSM(text);
    if (ok) createNotify(`${label}`);
    return ok;
}

/* ---------- Уведомления ---------- */

/* FIX: раньше все тосты висели в одной точке и перекрывали друг друга.
   Теперь они складываются в стопку снизу справа. */
function getToastStack() {
    let stack = tsmById("tsm-toast-stack");
    if (!stack) {
        stack = document.createElement("div");
        stack.id = "tsm-toast-stack";
        stack.className = "tsm-toast-stack";
        stack.setAttribute("role", "status");
        stack.setAttribute("aria-live", "polite");
        tsmShadowRoot.appendChild(stack);
    }
    return stack;
}

function dismissToast(toast) {
    if (!toast || toast.dataset.leaving) return;
    toast.dataset.leaving = "1";
    toast.classList.add("tsm-toast-leaving");
    setTimeout(() => toast.remove(), 220);
}

function createToast(content, type = "info", isHTML = false, ttl = TSM_TOAST_TTL, action = null) {
    const stack = getToastStack();
    const live = stack.querySelectorAll(".tsm-toast:not([data-leaving])");
    if (live.length >= TSM_TOAST_LIMIT) dismissToast(live[0]);

    const toast = document.createElement("div");
    toast.className = `tsm-toast tsm-toast--${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");

    const icon = document.createElement("span");
    icon.className = "tsm-toast-icon";
    icon.innerHTML = tsmIcon(type === "error" ? "x-circle" : type === "ok" ? "check-circle" : "info", 15);

    const body = document.createElement("div");
    body.className = "tsm-toast-body";
    if (isHTML) body.innerHTML = content;
    else body.textContent = content;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "tsm-toast-close";
    closeBtn.setAttribute("aria-label", "Закрыть уведомление");
    closeBtn.innerHTML = tsmIcon("close", 13);

    const countdownBar = document.createElement("div");
    countdownBar.className = "tsm-countdown-bar";
    countdownBar.style.animationDuration = `${ttl}ms`;

    let actionBtn = null;
    if (action) {
        actionBtn = document.createElement("button");
        actionBtn.type = "button";
        actionBtn.className = "tsm-toast-action";
        actionBtn.textContent = action.label;
        actionBtn.addEventListener("click", (event) => {
            event.stopPropagation();
            dismissToast(toast);
            action.onClick();
        });
    }

    toast.append(...[icon, body, actionBtn, closeBtn, countdownBar].filter(Boolean));

    /* Наведение приостанавливает обратный отсчёт — текст можно спокойно прочитать */
    let remaining = ttl;
    let startedAt = Date.now();
    let hideTimer = setTimeout(() => dismissToast(toast), ttl);
    toast.addEventListener("mouseenter", () => {
        clearTimeout(hideTimer);
        remaining -= Date.now() - startedAt;
        countdownBar.style.animationPlayState = "paused";
    });
    toast.addEventListener("mouseleave", () => {
        startedAt = Date.now();
        countdownBar.style.animationPlayState = "running";
        hideTimer = setTimeout(() => dismissToast(toast), Math.max(remaining, 0));
    });

    toast.addEventListener("click", (event) => {
        if (event.target.closest("a")) return;
        dismissToast(toast);
    });

    stack.appendChild(toast);
    return toast;
}

function createNotify(text, result = "message", action = null) {
    createToast(text, result === "error" ? "error" : "ok", false, action ? TSM_TOAST_ACTION_TTL : TSM_TOAST_TTL, action);
}

/* ---------- Копируемые по клику значения ---------- */

/* FIX: раньше обработчик навешивался один раз и запоминал ПЕРВОЕ значение,
   поэтому после обновления данных копировался старый ID. Теперь значение
   хранится на элементе и обновляется при каждом вызове. */
function markCopyable(element, getText) {
    if (!element) return;
    element._tsmCopySource = getText;
    if (element.dataset.tsmCopyable) return;

    element.dataset.tsmCopyable = "1";
    element.classList.add("tsm-copyable");
    element.tabIndex = 0;
    const hint = "Клик — скопировать";
    element.title = element.title ? `${element.title}\n${hint}` : hint;

    const doCopy = async (event) => {
        event.stopPropagation();
        const source = element._tsmCopySource;
        const text = typeof source === "function" ? source() : String(source ?? "");
        if (!text || text === "undefined" || text === "null") return;
        if (await copyToClipboardTSM(text)) createNotify(`Скопировано: ${text}`);
    };

    element.addEventListener("mousedown", (event) => event.stopPropagation());
    element.addEventListener("click", doCopy);
    element.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            doCopy(event);
        }
    });
}

/* Временная иконка-статус на кнопке (✓ / ✕), затем возврат исходной */
function flashButton(button, symbol, ms = 2500) {
    if (!button) return;
    if (!button.dataset.tsmFlashHtml) button.dataset.tsmFlashHtml = button.innerHTML;
    button.innerHTML = symbol === "✕" ? tsmIcon("close", 14, "tsm-flash-bad") : tsmIcon("check", 14, "tsm-flash-ok");
    clearTimeout(button._tsmFlashTimer);
    button._tsmFlashTimer = setTimeout(() => {
        button.innerHTML = button.dataset.tsmFlashHtml;
    }, ms);
}

/* ---------- Диалоговые окна ---------- */

let tsmDialogSeq = 0;

function buildTsmDialog({ title, message, okText, cancelText, inputMode }) {
    const overlay = document.createElement("div");
    overlay.className = "tsm-dialog-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");

    const id = `tsm-dialog-${++tsmDialogSeq}`;
    const titleHtml = title ? `<div class="tsm-dialog-title" id="${id}-title">${tsmTitleHTML(title)}</div>` : "";
    const inputHtml = inputMode === "text"
        ? '<input class="tsm-dialog-input" type="text">'
        : inputMode === "multiline"
            ? '<textarea class="tsm-dialog-input" rows="4"></textarea>'
            : "";
    const hint = inputMode === "multiline" ? '<div class="tsm-dialog-hint">Ctrl + Enter — отправить</div>' : "";
    if (title) overlay.setAttribute("aria-labelledby", `${id}-title`);
    overlay.setAttribute("aria-describedby", `${id}-message`);

    overlay.innerHTML = `
        <div class="tsm-dialog">
            ${titleHtml}
            <div class="tsm-dialog-message" id="${id}-message">${escapeHTML(message)}</div>
            ${inputHtml}
            ${hint}
            <div class="tsm-dialog-actions">
                <button type="button" class="tsm-dialog-btn tsm-dialog-btn-cancel">${escapeHTML(cancelText)}</button>
                <button type="button" class="tsm-dialog-btn tsm-dialog-btn-ok">${escapeHTML(okText)}</button>
            </div>
        </div>`;

    tsmShadowRoot.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add("tsm-dialog-visible"));
    return overlay;
}

/* Tab не должен уводить фокус за пределы модального диалога */
function cycleDialogFocus(event, overlay) {
    const focusables = overlay.querySelectorAll("button, input, textarea, select");
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = tsmActiveElement();
    const outside = !overlay.contains(active);
    if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
    }
}

function restoreFocusToOpener(opener) {
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
}

function closeTsmDialog(overlay, onKeyDown) {
    document.removeEventListener("keydown", onKeyDown, true);
    overlay.classList.remove("tsm-dialog-visible");
    setTimeout(() => overlay.remove(), 200);
}

function tsmConfirm({ title = "", message = "", okText = "OK", cancelText = "Отмена", danger = false } = {}) {
    return new Promise((resolve) => {
        const opener = tsmActiveElement();
        const overlay = buildTsmDialog({ title, message, okText, cancelText });
        const okBtn = overlay.querySelector(".tsm-dialog-btn-ok");
        const cancelBtn = overlay.querySelector(".tsm-dialog-btn-cancel");
        if (danger) okBtn.classList.add("tsm-dialog-btn-danger");

        const close = (result) => {
            closeTsmDialog(overlay, onKeyDown);
            restoreFocusToOpener(opener);
            resolve(result);
        };
        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                close(false);
            } else if (event.key === "Tab") {
                cycleDialogFocus(event, overlay);
            } else if (event.key === "Enter") {
                /* Enter срабатывает только на кнопке в фокусе (нативный клик). Если фокус ушёл
                   с кнопок — например, кликнули по тексту диалога, — возвращаем его, но ничего не
                   подтверждаем. Удержание Enter с кнопки, открывшей диалог, тоже не считается. */
                const active = tsmActiveElement();
                if (event.repeat || (active !== okBtn && active !== cancelBtn)) {
                    event.preventDefault();
                    if (active !== okBtn && active !== cancelBtn) (danger ? cancelBtn : okBtn).focus();
                }
            }
        };

        okBtn.onclick = () => close(true);
        cancelBtn.onclick = () => close(false);
        overlay.addEventListener("mousedown", (event) => {
            if (event.target === overlay) close(false);
        });
        document.addEventListener("keydown", onKeyDown, true);
        /* Для опасных действий фокус по умолчанию на «Отмена» — случайный Enter не запустит удаление */
        (danger ? cancelBtn : okBtn).focus();
    });
}

function tsmPrompt({ title = "", message = "", value = "", placeholder = "", okText = "OK", cancelText = "Отмена", multiline = false, danger = false, minLength = 0 } = {}) {
    return new Promise((resolve) => {
        const opener = tsmActiveElement();
        const overlay = buildTsmDialog({ title, message, okText, cancelText, inputMode: multiline ? "multiline" : "text" });
        const input = overlay.querySelector(".tsm-dialog-input");
        const okBtn = overlay.querySelector(".tsm-dialog-btn-ok");
        const cancelBtn = overlay.querySelector(".tsm-dialog-btn-cancel");
        if (danger) okBtn.classList.add("tsm-dialog-btn-danger");

        input.placeholder = placeholder;
        input.value = value;

        const close = (result) => {
            closeTsmDialog(overlay, onKeyDown);
            restoreFocusToOpener(opener);
            resolve(result);
        };
        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                close(null);
            } else if (event.key === "Tab") {
                cycleDialogFocus(event, overlay);
            }
        };
        const submit = () => {
            /* Слишком короткий текст не отправляем и не теряем: диалог остаётся открытым */
            if (input.value.trim().length < minLength) {
                let error = overlay.querySelector(".tsm-dialog-error");
                if (!error) {
                    error = document.createElement("div");
                    error.className = "tsm-dialog-error";
                    error.setAttribute("role", "alert");
                    input.after(error);
                }
                error.textContent = `Слишком короткий текст — нужно не меньше ${minLength} символов`;
                input.focus();
                return;
            }
            close(input.value);
        };

        okBtn.onclick = submit;
        cancelBtn.onclick = () => close(null);
        input.addEventListener("keydown", (event) => {
            if (event.key === "Enter" && (!multiline || event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                submit();
            }
        });
        overlay.addEventListener("mousedown", (event) => {
            if (event.target === overlay) close(null);
        });
        document.addEventListener("keydown", onKeyDown, true);
        input.focus();
        input.select();
    });
}

/* ---------- Плавающие окна ---------- */

/* Перетаскивание не стартует с элементов управления и со списков данных —
   иначе невозможно выделить текст в таблицах и словаре */
const TSM_NO_DRAG_SELECTOR = [
    "button", "input", "textarea", "select", "option", "label", "a",
    "[contenteditable]", ".tsm-copyable",
    ".tsm-exercise-bar", ".tsm-words-out", ".tsm-info-bar-kids", ".tsm-table-wrapper",
    "[data-tsm-no-drag]"
].join(",");

let tsmTopZ = 1000000;

function bringToFront(win) {
    tsmTopZ += 1;
    win.style.setProperty("z-index", String(tsmTopZ), "important");
}

const tsmClamp = (val, min, max) => Math.min(Math.max(val, min), max);

/* Возвращает окно в видимую область (после смены разрешения/размера окна браузера) */
function keepInViewport(win) {
    if (!win || win.style.display === "none") return;
    const maxLeft = Math.max(8, window.innerWidth - win.offsetWidth - 8);
    const maxTop = Math.max(8, window.innerHeight - Math.min(win.offsetHeight, 120) - 8);
    win.style.left = `${tsmClamp(win.offsetLeft, 8, maxLeft)}px`;
    win.style.top = `${tsmClamp(win.offsetTop, 8, maxTop)}px`;
}

/* Синхронизация расположения окон через chrome.storage.local (с памятью и fallback в localStorage) */
const tsmWindowPositionsCache = {};
let tsmResolveSettings;
/* Готово, когда прочитан chrome.storage: до этого доступны только значения из localStorage */
const tsmSettingsReady = new Promise((resolve) => { tsmResolveSettings = resolve; });

if (chrome?.storage?.local) {
    chrome.storage.local.get(null, (items) => {
        if (!chrome.runtime.lastError && items) {
            Object.assign(tsmWindowPositionsCache, items);
            tsmQueryAll(".tsm-window").forEach((win) => {
                if (win._tsmTopKey && win._tsmLeftKey) {
                    const top = parseInt(tsmWindowPositionsCache[win._tsmTopKey], 10);
                    const left = parseInt(tsmWindowPositionsCache[win._tsmLeftKey], 10);
                    if (Number.isFinite(top) && Number.isFinite(left)) {
                        win.style.top = `${top}px`;
                        win.style.left = `${left}px`;
                        keepInViewport(win);
                    }
                }
            });
        }
        tsmResolveSettings();
    });
    /* Настройка, изменённая в другой вкладке, сразу действует и здесь */
    chrome.storage.onChanged?.addListener((changes, area) => {
        if (area !== "local") return;
        for (const [key, change] of Object.entries(changes)) tsmWindowPositionsCache[key] = change.newValue;
    });
} else {
    tsmResolveSettings();
}

/* Настройки интерфейса — общие для всех сайтов Skyeng (раньше запоминались на каждом отдельно).
   Старое значение из localStorage подхватывается, пока общее не задано. */
function tsmGetSetting(key, defaultVal = null) {
    if (tsmWindowPositionsCache[key] != null) return String(tsmWindowPositionsCache[key]);
    try { return localStorage.getItem(key) ?? defaultVal; } catch { return defaultVal; }
}

function tsmSetSetting(key, value) {
    tsmWindowPositionsCache[key] = String(value);
    try { localStorage.setItem(key, String(value)); } catch { /* localStorage недоступен */ }
    if (chrome?.storage?.local) chrome.storage.local.set({ [key]: String(value) }, () => void chrome.runtime.lastError);
}

function getWindowCoord(key, defaultVal) {
    if (key in tsmWindowPositionsCache) {
        const val = parseInt(tsmWindowPositionsCache[key], 10);
        if (Number.isFinite(val)) return val;
    }
    try {
        const localVal = parseInt(localStorage.getItem(key), 10);
        if (Number.isFinite(localVal)) return localVal;
    } catch {}
    return defaultVal;
}

function setWindowCoord(key, val) {
    tsmWindowPositionsCache[key] = val;
    try {
        localStorage.setItem(key, String(val));
    } catch {}
    if (chrome?.storage?.local) {
        chrome.storage.local.set({ [key]: val }, () => void chrome.runtime.lastError);
    }
}

function createTSMWindow(id, topKey, leftKey, content) {
    const windowElement = document.createElement("div");
    windowElement._tsmTopKey = topKey;
    windowElement._tsmLeftKey = leftKey;
    const top = getWindowCoord(topKey, 118);
    const left = getWindowCoord(leftKey, 407);

    windowElement.style.cssText = `display:none; top:${top}px; left:${left}px;`;
    windowElement.id = id;
    windowElement.innerHTML = content;
    tsmShadowRoot.append(windowElement);

    /* Данные загрузились, и окно выросло — поднимаем его, чтобы низ не ушёл за край экрана */
    let lastHeight = 0;
    new ResizeObserver(() => {
        const height = windowElement.offsetHeight;
        const grew = height > lastHeight;
        lastHeight = height;
        if (!grew || windowElement.classList.contains("tsm-dragging")) return;
        const maxTop = Math.max(8, window.innerHeight - height - 8);
        if (windowElement.offsetTop > maxTop) windowElement.style.top = `${maxTop}px`;
    }).observe(windowElement);

    /* При каждом показе — поверх остальных окон TSM и в пределах экрана.
       Реагируем только на переход «скрыто → видно», иначе собственные правки style
       (z-index, left/top) зациклили бы наблюдатель. */
    let wasVisible = false;
    new MutationObserver(() => {
        const visible = windowElement.style.display !== "none";
        if (visible && !wasVisible) {
            bringToFront(windowElement);
            requestAnimationFrame(() => keepInViewport(windowElement));
        }
        wasVisible = visible;
    }).observe(windowElement, { attributes: true, attributeFilter: ["style"] });

    windowElement.addEventListener("mousedown", (event) => {
        if (event.button !== 0) return;
        bringToFront(windowElement);
        if (event.target.closest(TSM_NO_DRAG_SELECTOR)) return;
        event.preventDefault();

        const startX = event.clientX;
        const startY = event.clientY;
        const elemLeft = windowElement.offsetLeft;
        const elemTop = windowElement.offsetTop;
        windowElement.classList.add("tsm-dragging");

        const onMouseMove = (e) => {
            const maxLeft = Math.max(8, window.innerWidth - windowElement.offsetWidth - 8);
            const maxTop = Math.max(8, window.innerHeight - 60);
            windowElement.style.left = `${tsmClamp(elemLeft + e.clientX - startX, 8, maxLeft)}px`;
            windowElement.style.top = `${tsmClamp(elemTop + e.clientY - startY, 8, maxTop)}px`;
        };
        const onMouseUp = () => {
            document.removeEventListener("mousemove", onMouseMove);
            document.removeEventListener("mouseup", onMouseUp);
            windowElement.classList.remove("tsm-dragging");
            setWindowCoord(topKey, windowElement.offsetTop);
            setWindowCoord(leftKey, windowElement.offsetLeft);
        };

        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
    });

    return windowElement;
}

window.addEventListener("resize", () => {
    tsmQueryAll(".tsm-window").forEach(keepInViewport);
});

function isTopTSMWindow(win) {
    const z = (el) => parseInt(window.getComputedStyle(el).zIndex, 10) || 0;
    return !Array.from(tsmQueryAll(".tsm-window")).some((other) => other !== win && other.style.display !== "none" && z(other) > z(win));
}

/* Переключение видимости окна: возвращает true, если окно стало видимым */
function toggleTSMWindow(win, forceShow) {
    /* Открытое, но перекрытое другим окно не прячем, а поднимаем наверх */
    if (forceShow === undefined && win.style.display !== "none" && !isTopTSMWindow(win)) {
        bringToFront(win);
        return false;
    }
    const show = forceShow ?? win.style.display === "none";
    win.style.display = show ? "" : "none";
    return show;
}

/* Состояние «идёт загрузка» для кнопки */
function setBusy(button, busy) {
    if (!button) return;
    button.classList.toggle("is-loading", busy);
    button.disabled = busy;
}

/* Общий хелпер отправки сообщений в background */
function sendRuntimeMessage(message) {
    return new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage(message, (response) => {
                resolve(chrome.runtime.lastError ? { success: false, error: chrome.runtime.lastError.message } : response);
            });
        } catch (err) {
            resolve({ success: false, error: "Расширение было перезагружено — обновите страницу (F5)" });
        }
    });
}

/* Перетаскивание окон за любой handleEl (окно position: fixed или absolute) */
function makeDraggable(windowEl, handleEl = windowEl) {
    if (!windowEl || !handleEl || windowEl._tsmDragInitialized) return;
    windowEl._tsmDragInitialized = true;

    handleEl.addEventListener("mousedown", (e) => {
        if (e.button !== 0 || e.target.closest(TSM_NO_DRAG_SELECTOR)) return;
        e.preventDefault();
        bringToFront(windowEl);
        const rect = windowEl.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        windowEl.classList.add("tsm-dragging");

        const onMouseMove = (ev) => {
            windowEl.style.left = `${tsmClamp(rect.left + ev.clientX - startX, 8, window.innerWidth - rect.width - 8)}px`;
            windowEl.style.top = `${tsmClamp(rect.top + ev.clientY - startY, 8, window.innerHeight - 60)}px`;
        };
        const onMouseUp = () => {
            document.removeEventListener("mousemove", onMouseMove);
            document.removeEventListener("mouseup", onMouseUp);
            windowEl.classList.remove("tsm-dragging");
        };
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
    });
}

/* Закрытие верхнего активного окна TSM по Escape */
function closeTopTSMWindow() {
    if (tsmQuery(".tsm-dialog-overlay")) return false;

    const visibleWindows = Array.from(tsmQueryAll(".tsm-window"))
        .filter((win) => win.style.display !== "none" && (win.offsetWidth > 0 || win.offsetHeight > 0));

    if (!visibleWindows.length) return false;

    visibleWindows.sort((a, b) => {
        const za = parseInt(window.getComputedStyle(a).zIndex, 10) || 0;
        const zb = parseInt(window.getComputedStyle(b).zIndex, 10) || 0;
        return zb - za;
    });

    const topWin = visibleWindows[0];
    const closeBtn = topWin.querySelector(".tsm-btn-hide, .tsm-close-modal, [id^='hide']");
    if (closeBtn) {
        closeBtn.click();
    } else {
        topWin.style.display = "none";
    }
    return true;
}

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !tsmQuery(".tsm-dialog-overlay")) {
        if (closeTopTSMWindow()) {
            event.stopPropagation();
        }
    }
});

/* ---------- Логирование сетевых запросов ---------- */

function logRequest(details) {
    console.log(
        `%cTSM ▸ ${details.statusCode} ${details.method} ${details.url}${details.ip ? " (IP " + details.ip + ")" : ""}`,
        "background:#3a1d24;color:#ffc9cc;padding:2px 6px;border-radius:3px;"
    );
}

/* ---------- Единый хаб сообщений от background ---------- */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.action || message.message) {
        case "isOwnRequest":
            sendResponse({ own: isTsmOwnRequest(message.method, message.url) });
            break;

        case "logRequest":
            logRequest(message.details);
            /* Монитор ошибок (Modules/errormonitor.js) подключён не на всех страницах */
            if (message.entry && typeof tsmOnRequestError === "function") tsmOnRequestError(message.entry);
            break;

        case "notify":
            createNotify(message.text, message.type === "error" ? "error" : "message");
            break;

        /* Клик по иконке расширения */
        case "toggleMenu":
            if (typeof openMainMenu !== "function") {
                createNotify("Меню TSM доступно в личных кабинетах: vimbox, teachers, student, ttc. Здесь работает контекстное меню по правой кнопке мыши");
            } else if (wintAddMenu.style.display === "none") {
                openMainMenu();
            } else {
                closeMainMenu();
            }
            break;

        case "CallMMComment":
            if (SERVICE_HOSTS.includes(location.host)) handleMMComment(message.Chatid);
            break;

        case "copyToClipboard":
            copyToClipboardTSM(message.text).then((copied) => {
                if (copied) createNotify(message.label || "Скопировано в буфер обмена");
                sendResponse(copied ? { success: true } : { success: false, error: "clipboard write failed" });
            });
            return true;

        case "showConfirmDialog":
            (async () => {
                const confirmed = await tsmConfirm({
                    title: "🆘 #dev-disaster",
                    message: "Сообщение увидят все команды поддержки и разработки. Используйте только при массовой проблеме на платформе.",
                    okText: "Продолжить",
                    danger: true
                });
                if (!confirmed) {
                    sendResponse({ confirmed: false });
                    return;
                }
                const textmsg = await tsmPrompt({
                    title: "🆘 #dev-disaster",
                    message: "Опишите проблему: что не работает, у кого и с какого времени.",
                    okText: "Отправить",
                    multiline: true,
                    minLength: 4
                });
                sendResponse({ confirmed: typeof textmsg === "string", textmsg });
            })();
            return true;

        case "showPromptDialog":
            (async () => {
                const textmsg = await tsmPrompt({
                    title: "💬 Сообщение в #techsupport",
                    message: "Текст будет отправлен вместе со ссылкой на задачу.",
                    okText: "Отправить",
                    multiline: true,
                    minLength: 4
                });
                sendResponse({
                    textmsg,
                    confirmed: typeof textmsg === "string" && textmsg.trim().length > 3
                });
            })();
            return true;
    }
    return false;
});

/* ---------- Передача тикета в #techsupport ---------- */

async function handleMMComment(chatId) {
    if (!chatId || chatId === lastChatIdF) {
        createNotify("Сообщение уже передано. Если нужно повторить — отправьте его в ММ заново", "error");
        return;
    }
    lastChatIdF = chatId;

    const messlink = MESSENGER_WEB_LINK + encodeURIComponent(chatId);

    if (location.host === "crm2.skyeng.ru") {
        const copied = await copyToClipboardTSM(messlink);
        const suffix = copied ? ", ссылка скопирована" : "";
        createToast(`Передано в #techsupport${suffix}: <a href="${escapeHTML(messlink)}" target="_blank" rel="noopener">открыть пост</a>`, "ok", true, 6000);
    } else if (location.href.includes("skyeng.autofaq.ai/tickets/assigned")) {
        const sent = await sendCommentTSM(`Передано в канал #techsupport: <a href="${messlink}" target="_blank" rel="noopener">ссылка</a>`);
        createNotify(sent ? "Передано в #techsupport, комментарий добавлен в тикет" : "Передано в #techsupport, но комментарий в тикет не добавлен", sent ? "message" : "error");
    }
}

function getChatIdTSM() {
    if (!location.href.includes("tickets/assigned")) return "";
    const frame = document.querySelector('[class^="NEW_FRONTEND"]');
    let frameDocument = null;
    try {
        frameDocument = frame && (frame.contentDocument || frame.contentWindow?.document);
    } catch { /* кросс-доменный фрейм */ }
    if (!frameDocument) return "";

    const selected = frameDocument.querySelector('#__next [class^="DialogsCard_Card"][aria-selected="true"]');
    return selected ? selected.getAttribute("data-conv-id") || "" : "";
}

async function getInfoTSM() {
    const activeConvId = getChatIdTSM();
    if (!activeConvId) return ["", ""];
    try {
        const response = await fetch("https://skyeng.autofaq.ai/api/conversations/" + activeConvId);
        const { sessionId = "" } = await response.json();
        return [activeConvId, sessionId];
    } catch (err) {
        console.error("[TSM] Не удалось получить sessionId:", err);
        return [activeConvId, ""];
    }
}

async function sendCommentTSM(txt) {
    const [conversationId, sessionId] = await getInfoTSM();
    if (!conversationId || !sessionId) return false;

    const boundary = "----TSMFormBoundary" + Math.random().toString(36).slice(2);
    const payload = JSON.stringify({ sessionId, conversationId, text: txt, isComment: true });
    try {
        const res = await fetch("https://skyeng.autofaq.ai/api/reason8/answers", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
            body: `--${boundary}\r\nContent-Disposition: form-data; name="payload"\r\n\r\n${payload}\r\n--${boundary}--\r\n`
        });
        return res.ok;
    } catch (err) {
        console.error("[TSM] Ошибка отправки комментария:", err);
        return false;
    }
}

/* ---------- Отслеживание выделения текста ---------- */

function detectSelectionType(text) {
    /* FIX: в классе символов «\:-;» дефис был диапазоном, и ID вида 123-456 не распознавались */
    if (/^(?=(?:\D*\d){4})[\d\s,.:;\/айдиАЙДИIDуУ-]+$/.test(text)) return "NUMERIC_SELECTION";
    if (/^[a-zA-Z]{6,}$/.test(text)) return "HASH_SELECTION";
    return "OTHER_SELECTION";
}

let lastSentSelectionType = null;
/* Документ, где выделяли последним: сама страница или фрейм AutoFAQ */
let tsmSelectionDoc = document;
const tsmWatchedDocs = new WeakSet();

/* Пункты контекстного меню общие для всех вкладок браузера. Пока пользователь был в другой вкладке,
   она могла их переключить, поэтому при возврате (force) тип выделения отправляется заново */
function reportSelection(doc, force = false) {
    let selectedText = "";
    try { selectedText = doc.getSelection()?.toString().trim() || ""; } catch { /* фрейм уже закрыт */ }
    const type = selectedText ? detectSelectionType(selectedText) : null;
    if (!force && type === lastSentSelectionType) return;
    lastSentSelectionType = type;
    try {
        chrome.runtime.sendMessage({ type: type || "OTHER_SELECTION" });
    } catch {
        /* контекст расширения перезагружен — страницу нужно обновить */
    }
}

function setSelectionListener(doc) {
    if (!doc || tsmWatchedDocs.has(doc)) return;
    tsmWatchedDocs.add(doc);
    doc.addEventListener("selectionchange", () => {
        tsmSelectionDoc = doc;
        reportSelection(doc);
    });
    /* Правая кнопка — последний момент перед показом меню */
    doc.addEventListener("mousedown", (event) => {
        if (event.button !== 2) return;
        tsmSelectionDoc = doc;
        reportSelection(doc, true);
    }, true);
}

window.addEventListener("focus", () => reportSelection(tsmSelectionDoc, true));
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") reportSelection(tsmSelectionDoc, true);
});

setSelectionListener(document);

/* AutoFAQ рендерит диалоги во фрейме, который пересоздаётся при навигации.
   FIX: раньше слушатель вешался на документ, захваченный ДО загрузки фрейма,
   и после onload указывал на уже мёртвый документ. */
function attachToAutofaqFrame(frame) {
    const hook = () => {
        try {
            const doc = frame.contentDocument || frame.contentWindow?.document;
            if (doc && doc.readyState !== "uninitialized") setSelectionListener(doc);
        } catch { /* кросс-доменный фрейм */ }
    };
    if (!frame.dataset.tsmHooked) {
        frame.dataset.tsmHooked = "1";
        frame.addEventListener("load", hook);
    }
    hook();
}

if (location.host === "skyeng.autofaq.ai") {
    const scanFrames = () => document.querySelectorAll('[class^="NEW_FRONTEND"]').forEach(attachToAutofaqFrame);
    scanFrames();
    let scanScheduled = false;
    new MutationObserver(() => {
        if (scanScheduled) return;
        scanScheduled = true;
        requestAnimationFrame(() => {
            scanScheduled = false;
            scanFrames();
        });
    }).observe(document.body, { childList: true, subtree: true });
}