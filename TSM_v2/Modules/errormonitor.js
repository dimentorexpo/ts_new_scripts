/* =========================================================
   TSM Монитор ошибок
   Показывает 4xx / 5xx и сетевые сбои запросов текущей вкладки с расшифровкой.
   Журнал ведёт фоновый скрипт (chrome.storage.session по номеру вкладки),
   поэтому он переживает обновление страницы. Окно после перезагрузки
   открывается само, если было открыто.
   ========================================================= */

const ERRMON_OPEN_KEY = "tsmErrMonOpen";
const ERRMON_MAX_ROWS = 200;
/* Те же сетевые «ошибки», что фоновый скрипт не пишет: прячем и из старых записей журнала */
const ERRMON_IGNORED_NET = new Set(["net::ERR_ABORTED", "net::ERR_CACHE_MISS", "net::ERR_BLOCKED_BY_CLIENT", "net::ERR_BLOCKED_BY_LOCAL_NETWORK_ACCESS_CHECKS"]);
const ERRMON_NET_TYPES = new Set(["xmlhttprequest", "main_frame", "sub_frame", "websocket", "other"]);
const ERRMON_IGNORED_HTTP = new Set([400, 404]);
const errmonIsNoise = (e) => ERRMON_IGNORED_HTTP.has(e.status) || !e.status && (ERRMON_IGNORED_NET.has(e.error) || (e.type && !ERRMON_NET_TYPES.has(e.type)));

const ERRMON_HTTP_HINTS = {
    400: ["Некорректный запрос", "Сервер не принял параметры или тело запроса. Проверьте ID и передаваемые данные."],
    401: ["Не авторизован", "Токен не передан или истёк. Обновите страницу или войдите на сайт заново."],
    402: ["Требуется оплата", "Функция недоступна без оплаты или активной услуги."],
    403: ["Доступ запрещён", "У аккаунта нет прав на это действие или объект. Проверьте роль и доступ."],
    404: ["Не найдено", "Объекта нет: неверный ID или адрес, либо он удалён."],
    405: ["Метод не разрешён", "Адрес не принимает этот тип запроса (GET/POST/PUT/DELETE)."],
    406: ["Недопустимый формат ответа", "Сервер не может ответить в запрошенном формате."],
    408: ["Таймаут запроса", "Сервер не дождался запроса целиком. Обычно проблема сети, достаточно повторить."],
    409: ["Конфликт состояния", "Объект уже изменён или уже существует. Обновите данные и повторите."],
    410: ["Удалено навсегда", "Ресурс больше не существует."],
    412: ["Не выполнено предусловие", "Данные устарели — объект изменили после загрузки."],
    413: ["Слишком большой запрос", "Тело запроса превышает лимит сервера."],
    415: ["Неподдерживаемый тип данных", "Сервер не принимает этот Content-Type."],
    422: ["Данные не прошли проверку", "Формат верный, но значения не подходят (валидация на сервере)."],
    423: ["Заблокировано", "Ресурс заблокирован для изменений."],
    429: ["Слишком много запросов", "Сработало ограничение частоты. Подождите минуту и повторите."],
    431: ["Слишком большие заголовки", "Обычно раздувшиеся cookie. Очистите cookie сайта."],
    451: ["Недоступно по юридическим причинам", "Ресурс закрыт по требованию закона или правообладателя."],
    500: ["Внутренняя ошибка сервера", "Сбой на стороне Skyeng. Повтор обычно не поможет — передайте разработчикам URL, время и ID."],
    501: ["Не реализовано", "Сервер не поддерживает эту операцию."],
    502: ["Плохой шлюз (Bad Gateway)", "Шлюз не получил ответ от сервиса: он упал или идёт деплой. Часто временно."],
    503: ["Сервис недоступен", "Сервис перегружен или на обслуживании. Повторите позже."],
    504: ["Таймаут шлюза", "Сервис не ответил вовремя. Тяжёлый запрос или проблемы сервиса."],
    505: ["Версия HTTP не поддерживается", "Сервер не поддерживает версию протокола запроса."],
    507: ["Недостаточно места", "На сервере закончилось место для сохранения."],
    508: ["Обнаружен цикл", "Сервер зациклился при обработке запроса."],
    511: ["Нужна авторизация в сети", "Сеть требует входа (корпоративный Wi-Fi, прокси)."]
};

const ERRMON_NET_HINTS = {
    ERR_CONNECTION_RESET: ["Соединение сброшено", "Сервер или сеть оборвали соединение. Проверьте VPN/прокси, повторите."],
    ERR_CONNECTION_REFUSED: ["Соединение отклонено", "Сервер не принимает подключения (сервис выключен или закрыт порт)."],
    ERR_CONNECTION_CLOSED: ["Соединение закрыто", "Сервер закрыл соединение без ответа."],
    ERR_CONNECTION_TIMED_OUT: ["Таймаут соединения", "Сервер не отвечает. Проверьте сеть и VPN."],
    ERR_TIMED_OUT: ["Таймаут", "Ответ не пришёл вовремя."],
    ERR_NAME_NOT_RESOLVED: ["Адрес не найден (DNS)", "Не удалось определить IP домена. Проверьте интернет, DNS и VPN."],
    ERR_INTERNET_DISCONNECTED: ["Нет интернета", "Компьютер потерял сетевое соединение."],
    ERR_NETWORK_CHANGED: ["Сеть изменилась", "Во время запроса переключилась сеть (Wi-Fi/VPN)."],
    ERR_BLOCKED_BY_CLIENT: ["Заблокировано на стороне браузера", "Запрос режет расширение или блокировщик рекламы."],
    ERR_BLOCKED_BY_RESPONSE: ["Заблокировано политикой ответа", "Ответ запрещён политикой безопасности (CORS/CORP/COEP)."],
    ERR_EMPTY_RESPONSE: ["Пустой ответ", "Сервер закрыл соединение, ничего не отправив."],
    ERR_CONTENT_LENGTH_MISMATCH: ["Ответ оборван", "Длина полученных данных не совпала с заявленной."],
    ERR_HTTP2_PROTOCOL_ERROR: ["Ошибка HTTP/2", "Сбой протокола между браузером и сервером или прокси."],
    ERR_QUIC_PROTOCOL_ERROR: ["Ошибка QUIC", "Сбой протокола HTTP/3. Обычно решает перезапуск соединения."],
    ERR_SSL_PROTOCOL_ERROR: ["Ошибка SSL", "Не удалось установить защищённое соединение."],
    ERR_FAILED: ["Запрос не выполнен", "Общий сбой без уточнения причины. Посмотрите вкладку Network."]
};

function errmonKind(entry) {
    if (entry.status >= 500) return "5xx";
    if (entry.status >= 400) return "4xx";
    return "net";
}

function errmonDescribe(entry) {
    if (entry.status) {
        const known = ERRMON_HTTP_HINTS[entry.status];
        if (known) return { title: known[0], hint: known[1] };
        return entry.status >= 500
            ? { title: "Ошибка сервера", hint: "Сбой на стороне сервера. Передайте разработчикам URL и время." }
            : { title: "Ошибка запроса", hint: "Сервер отклонил запрос. Проверьте адрес, права и данные." };
    }
    const code = String(entry.error || "").replace(/^net::/, "");
    const known = ERRMON_NET_HINTS[code] || (code.startsWith("ERR_CERT") ? ["Проблема с сертификатом", "Сертификат сайта недействителен или не доверенный."] : null);
    return known ? { title: known[0], hint: known[1] } : { title: "Сетевая ошибка", hint: code || "Запрос не завершился." };
}

function errmonShortUrl(url) {
    try {
        const parsed = new URL(url);
        const path = `${parsed.pathname}${parsed.search}`;
        return `${parsed.host}${path.length > 90 ? `${path.slice(0, 90)}…` : path}`;
    } catch {
        return String(url);
    }
}

const errmonFormatTime = (ms) => new Date(ms).toLocaleTimeString("ru-RU");
const errmonKey = (e) => `${e.method}|${e.url}|${e.status}|${e.error || ""}|${e.own ? "tsm" : ""}`;

let errmonEntries = [];
let errmonFilter = "all";
let errmonQuery = "";
const errmonExpanded = new Set();
let errmonRenderQueued = false;

const win_ErrorMonitor = `
<div class="tsm-window-grab">
    <div class="tsm-window-header">
        <span class="tsm-window-title">${tsmIcon("alert", 15)} Монитор ошибок</span>
        <span class="tsm-toolbar-spacer"></span>
        <button type="button" class="tsm-btn tsm-btn-icon" id="ErrMonReload" title="Обновить страницу — журнал сохранится, окно откроется снова" aria-label="Обновить страницу">${tsmIcon("refresh")}</button>
        <button type="button" class="tsm-btn tsm-btn-icon" id="ErrMonCopy" title="Скопировать отчёт (TSV)" aria-label="Скопировать отчёт">${tsmIcon("clipboard")}</button>
        <button type="button" class="tsm-btn tsm-btn-icon" id="ErrMonClear" title="Очистить журнал" aria-label="Очистить журнал">${tsmIcon("trash")}</button>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" id="hideErrMon" title="Скрыть" aria-label="Скрыть">${tsmIcon("close")}</button>
    </div>
    <div class="tsm-err-tip tsm-err-tip-top">${tsmIcon("info", 14)}<span><b>Как найти причину:</b> откройте DevTools (F12) → вкладка <b>Network</b>, повторите действие, найдите запрос с ошибкой (красная строка) и посмотрите вкладки <b>Preview</b> и <b>Response</b> — там видно, что ответил сервер.</span></div>
    <div class="tsm-err-filters" id="errMonFilters">
        <button type="button" class="tsm-err-chip is-active" data-filter="all">Все <b></b></button>
        <button type="button" class="tsm-err-chip tsm-err-chip-4xx" data-filter="4xx" title="Ошибки 4xx, кроме 400 и 404: они слишком частые и в журнал не пишутся">4xx <b></b></button>
        <button type="button" class="tsm-err-chip tsm-err-chip-5xx" data-filter="5xx">5xx <b></b></button>
        <button type="button" class="tsm-err-chip tsm-err-chip-net" data-filter="net">Сеть <b></b></button>
        <label class="tsm-err-alerts-toggle" title="Всплывающие плашки о новых ошибках 4xx и 5xx справа на экране">
            <span class="tsm-custom-checkbox"><input type="checkbox" id="errMonAlertsToggle" checked><span class="tsm-checkmark"></span></span>
            Плашки
        </label>
    </div>
    <input id="errMonSearch" class="tsm-input tsm-mb-8" autocomplete="off" placeholder="Поиск по адресу, коду или описанию">
    <div id="errMonList" class="tsm-err-list"></div>
</div>`;

const wintErrorMonitor = createTSMWindow("AFMS_ErrorMonitor", "winTopErrMon", "winLeftErrMon", win_ErrorMonitor);
wintErrorMonitor.className = "tsm-window tsm-window-errmon";

/* ---------- Состояние окна / бейдж в меню ---------- */

/* Непросмотренные ошибки сайта. Отметка хранится в журнале вкладки у фонового скрипта, поэтому
   не теряется при переходе между vimbox, student и другими сайтами Skyeng */
const errmonUnseen = () => errmonEntries.reduce((sum, e) => sum + (e.own ? 0 : Math.max(0, (e.count || 1) - (e.seen || 0))), 0);
const errmonIsOpen = () => wintErrorMonitor.style.display !== "none";

function errmonMarkSeen() {
    if (!errmonUnseen()) return;
    errmonEntries.forEach((e) => { e.seen = e.count || 1; });
    sendRuntimeMessage({ action: "tsmMarkErrorsSeen" });
}
function errmonSetOpenFlag(open) {
    try {
        if (open) sessionStorage.setItem(ERRMON_OPEN_KEY, "1");
        else sessionStorage.removeItem(ERRMON_OPEN_KEY);
    } catch { /* sessionStorage недоступен */ }
}

function errmonUpdateBadge() {
    const badge = tsmById("errMonMenuBadge");
    if (!badge) return;
    if (errmonIsOpen()) errmonMarkSeen();
    const unseen = errmonUnseen();
    badge.textContent = unseen > 99 ? "99+" : String(unseen);
    badge.classList.toggle("tsm-hidden", unseen === 0 || errmonIsOpen());
}

/* ---------- Рендер ---------- */

function errmonVisibleEntries() {
    const q = errmonQuery.trim().toLowerCase();
    return errmonEntries
        .filter((e) => errmonFilter === "all" || errmonKind(e) === errmonFilter)
        .filter((e) => {
            if (!q) return true;
            const d = errmonDescribe(e);
            return `${e.status || e.error} ${e.method} ${e.url} ${d.title} ${d.hint}`.toLowerCase().includes(q);
        })
        .slice()
        .sort((a, b) => b.last - a.last);
}

function errmonRowHTML(e) {
    const key = errmonKey(e);
    const kind = errmonKind(e);
    const open = errmonExpanded.has(key);
    const d = errmonDescribe(e);
    const code = e.status || "ERR";
    const details = open ? `<div class="tsm-err-details">
        <div class="tsm-err-meaning"><b>${escapeHTML(d.title)}</b> ${escapeHTML(d.hint)}</div>
        <div class="tsm-err-url-full">${escapeHTML(e.url)}</div>
        <div class="tsm-err-meta">
            <span>Тип: ${escapeHTML(e.type || "—")}</span>
            <span>Первый раз: ${errmonFormatTime(e.first)}</span>
            <span>Последний: ${errmonFormatTime(e.last)}</span>
            ${e.ip ? `<span>IP: ${escapeHTML(e.ip)}</span>` : ""}
            ${e.error ? `<span>${escapeHTML(e.error)}</span>` : ""}
            ${e.fromCache ? "<span>из кэша</span>" : ""}
        </div>
        <button type="button" class="tsm-btn" data-action="copy-url">${tsmIcon("link", 14)} Копировать URL</button>
    </div>` : "";
    return `<div class="tsm-err-row${open ? " is-open" : ""}" data-key="${escapeHTML(key)}">
        <div class="tsm-err-line" role="button" tabindex="0" aria-expanded="${open}" title="${escapeHTML(`${d.title}. ${d.hint}`)}">
            <span class="tsm-err-code tsm-err-${kind}">${escapeHTML(code)}</span>
            <span class="tsm-err-method">${escapeHTML(e.method)}</span>
            ${e.own ? '<span class="tsm-err-own" title="Запрос отправило само расширение TSM, а не сайт">TSM</span>' : ""}
            <span class="tsm-err-url">${escapeHTML(errmonShortUrl(e.url))}</span>
            ${e.count > 1 ? `<span class="tsm-err-count">×${e.count}</span>` : ""}
            <span class="tsm-err-time">${errmonFormatTime(e.last)}</span>
        </div>
        ${details}
    </div>`;
}

function errmonRender() {
    errmonRenderQueued = false;
    const counts = { all: errmonEntries.length, "4xx": 0, "5xx": 0, net: 0 };
    errmonEntries.forEach((e) => { counts[errmonKind(e)]++; });
    tsmQueryAll("#errMonFilters .tsm-err-chip").forEach((chip) => {
        chip.querySelector("b").textContent = counts[chip.dataset.filter];
        chip.classList.toggle("is-active", chip.dataset.filter === errmonFilter);
    });

    const list = tsmById("errMonList");
    /* Список перерисовывается целиком — запоминаем, где был фокус, чтобы не сбить работу с клавиатуры */
    const active = tsmShadowRoot.activeElement;
    const focusedKey = active && list.contains(active) ? active.closest(".tsm-err-row")?.dataset.key : null;
    const focusedSelector = active?.matches("[data-action]") ? '[data-action="copy-url"]' : ".tsm-err-line";
    const scrollTop = list.scrollTop;
    const rows = errmonVisibleEntries();
    if (!rows.length) {
        list.innerHTML = tsmEmptyState(
            errmonEntries.length ? "info" : "check-circle",
            errmonEntries.length ? "Ничего не найдено" : "Ошибок нет",
            errmonEntries.length ? "Измените фильтр или поиск" : "Монитор следит за вкладкой: новые 4xx (кроме 400 и 404), 5xx и сетевые сбои появятся здесь сами"
        );
    } else {
        list.innerHTML = rows.slice(0, ERRMON_MAX_ROWS).map(errmonRowHTML).join("")
            + (rows.length > ERRMON_MAX_ROWS ? `<div class="tsm-text-xs tsm-err-more">Показаны ${ERRMON_MAX_ROWS} из ${rows.length} — уточните поиск</div>` : "");
    }
    list.scrollTop = scrollTop;
    if (focusedKey) {
        const row = [...list.querySelectorAll(".tsm-err-row")].find((r) => r.dataset.key === focusedKey);
        row?.querySelector(focusedSelector)?.focus({ preventScroll: true });
    }
    errmonUpdateBadge();
}

function errmonScheduleRender() {
    if (errmonRenderQueued) return;
    errmonRenderQueued = true;
    requestAnimationFrame(errmonRender);
}

/* ---------- Данные ---------- */

/* Вызывается из content.js, когда фоновый скрипт сообщил о новой ошибке запроса */
function tsmOnRequestError(entry) {
    if (!entry || !entry.url || errmonIsNoise(entry)) return;
    const key = errmonKey(entry);
    const index = errmonEntries.findIndex((e) => errmonKey(e) === key);
    if (index >= 0) errmonEntries[index] = entry;
    else errmonEntries.push(entry);
    if (errmonIsOpen()) errmonScheduleRender();
    else errmonUpdateBadge();
    errmonShowAlert(entry);
}

async function errmonLoad() {
    const response = await sendRuntimeMessage({ action: "tsmGetErrorLog" });
    errmonEntries = Array.isArray(response?.list) ? response.list.filter((e) => !errmonIsNoise(e)) : [];
    errmonScheduleRender();
}

function errmonReport() {
    const header = ["Время", "Код", "Метод", "URL", "Повторов", "Расшифровка", "Источник"].join("\t");
    const lines = errmonVisibleEntries().map((e) => {
        const d = errmonDescribe(e);
        return [new Date(e.last).toLocaleString("ru-RU"), e.status || e.error, e.method, e.url, e.count || 1, `${d.title}. ${d.hint}`, e.own ? "TSM" : "сайт"].join("\t");
    });
    return [header, ...lines].join("\n");
}

/* ---------- Плашки о новых 4xx / 5xx ---------- */

const ERRMON_ALERTS_KEY = "tsmErrAlerts";
const ERRMON_ALERT_TTL = 12000;
const ERRMON_ALERT_MAX = 3;

const errmonAlertsEnabled = () => tsmGetSetting(ERRMON_ALERTS_KEY) !== "0";

const errmonAlertHost = document.createElement("div");
errmonAlertHost.className = "tsm-err-alerts";
errmonAlertHost.setAttribute("aria-live", "polite");
tsmShadowRoot.append(errmonAlertHost);
const errmonAlerts = new Map();

function errmonRemoveAlert(key) {
    const item = errmonAlerts.get(key);
    if (!item) return;
    clearTimeout(item.timer);
    item.el.remove();
    errmonAlerts.delete(key);
}

function errmonDismissAllAlerts() {
    [...errmonAlerts.keys()].forEach(errmonRemoveAlert);
}

function errmonArmAlertTimer(key) {
    const item = errmonAlerts.get(key);
    if (!item) return;
    clearTimeout(item.timer);
    item.timer = setTimeout(() => errmonRemoveAlert(key), ERRMON_ALERT_TTL);
}

function errmonShowAlert(entry) {
    const kind = errmonKind(entry);
    /* Только HTTP-ошибки сайта (о своих TSM сообщает сам); пока монитор открыт, он и так обновляется на глазах */
    if (entry.own || kind === "net" || errmonIsOpen() || !errmonAlertsEnabled()) return;
    const key = errmonKey(entry);
    const existing = errmonAlerts.get(key);
    if (existing) {
        existing.el.querySelector(".tsm-err-alert-count").textContent = entry.count > 1 ? `×${entry.count}` : "";
        errmonArmAlertTimer(key);
        return;
    }
    if (errmonAlerts.size >= ERRMON_ALERT_MAX) errmonRemoveAlert(errmonAlerts.keys().next().value);

    const d = errmonDescribe(entry);
    const el = document.createElement("div");
    el.className = `tsm-err-alert tsm-err-alert-${kind}`;
    el.setAttribute("role", "alert");
    el.tabIndex = 0;
    el.title = "Нажмите, чтобы открыть монитор ошибок";
    el.innerHTML = `<span class="tsm-err-code tsm-err-${kind}">${escapeHTML(entry.status)}</span>
        <div class="tsm-err-alert-body">
            <div class="tsm-err-alert-title">${escapeHTML(d.title)}</div>
            <div class="tsm-err-alert-url">${escapeHTML(entry.method)} ${escapeHTML(errmonShortUrl(entry.url))}</div>
        </div>
        <span class="tsm-err-alert-count">${entry.count > 1 ? `×${entry.count}` : ""}</span>
        <button type="button" class="tsm-err-alert-close" title="Закрыть" aria-label="Закрыть">${tsmIcon("close", 13)}</button>`;
    el.addEventListener("click", (event) => {
        if (event.target.closest(".tsm-err-alert-close")) {
            errmonRemoveAlert(key);
            return;
        }
        errmonShow(key);
    });
    el.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            errmonShow(key);
        }
    });
    el.addEventListener("mouseenter", () => clearTimeout(errmonAlerts.get(key)?.timer));
    el.addEventListener("mouseleave", () => errmonArmAlertTimer(key));
    errmonAlertHost.append(el);
    errmonAlerts.set(key, { el, timer: null });
    errmonArmAlertTimer(key);
}

/* ---------- Обработчики ---------- */

const errmonList = tsmById("errMonList");

function errmonToggleRow(row) {
    const key = row.dataset.key;
    if (errmonExpanded.has(key)) errmonExpanded.delete(key);
    else errmonExpanded.add(key);
    errmonRender();
}

errmonList.addEventListener("click", async (event) => {
    const copyBtn = event.target.closest('[data-action="copy-url"]');
    if (copyBtn) {
        const key = copyBtn.closest(".tsm-err-row").dataset.key;
        const entry = errmonEntries.find((e) => errmonKey(e) === key);
        if (entry && await copyWithNotify(entry.url, "URL скопирован")) flashButton(copyBtn, "✓");
        return;
    }
    const line = event.target.closest(".tsm-err-line");
    if (line) errmonToggleRow(line.closest(".tsm-err-row"));
});

errmonList.addEventListener("keydown", (event) => {
    const line = event.target.closest(".tsm-err-line");
    if (line && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        errmonToggleRow(line.closest(".tsm-err-row"));
    }
});

tsmById("errMonFilters").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-filter]");
    if (!chip) return;
    errmonFilter = chip.dataset.filter;
    errmonRender();
});

tsmById("errMonSearch").addEventListener("input", function () {
    errmonQuery = this.value;
    errmonRender();
});

tsmById("ErrMonReload").onclick = () => location.reload();

const errmonAlertsToggle = tsmById("errMonAlertsToggle");
errmonAlertsToggle.checked = errmonAlertsEnabled();
tsmSettingsReady.then(() => { errmonAlertsToggle.checked = errmonAlertsEnabled(); });
errmonAlertsToggle.addEventListener("change", () => {
    tsmSetSetting(ERRMON_ALERTS_KEY, errmonAlertsToggle.checked ? "1" : "0");
    if (!errmonAlertsToggle.checked) errmonDismissAllAlerts();
});

tsmById("ErrMonCopy").onclick = async () => {
    if (!errmonVisibleEntries().length) {
        createNotify("В журнале нет ошибок для отчёта", "error");
        return;
    }
    await copyWithNotify(errmonReport(), "Отчёт об ошибках скопирован");
};

tsmById("ErrMonClear").onclick = async () => {
    await sendRuntimeMessage({ action: "tsmClearErrorLog" });
    errmonEntries = [];
    errmonExpanded.clear();
    errmonRender();
};

tsmById("hideErrMon").onclick = () => {
    wintErrorMonitor.style.display = "none";
    errmonSetOpenFlag(false);
    errmonUpdateBadge();
};

/* Показывает монитор (при необходимости раскрывает конкретную запись) */
async function errmonShow(expandKey = "") {
    toggleTSMWindow(wintErrorMonitor, true);
    errmonSetOpenFlag(true);
    errmonDismissAllAlerts();
    if (expandKey) errmonExpanded.add(expandKey);
    await errmonLoad();
    if (expandKey) {
        /* Запись из плашки могла быть скрыта прежним фильтром или поиском */
        const entry = errmonEntries.find((e) => errmonKey(e) === expandKey);
        if (entry && !errmonVisibleEntries().includes(entry)) {
            errmonFilter = "all";
            errmonQuery = "";
            tsmById("errMonSearch").value = "";
        }
    }
    errmonRender();
    if (expandKey) {
        const row = [...tsmQueryAll("#errMonList .tsm-err-row")].find((r) => r.dataset.key === expandKey);
        row?.scrollIntoView({ block: "nearest" });
    }
}

async function OpenErrorMonitor() {
    if (errmonIsOpen()) {
        if (!isTopTSMWindow(wintErrorMonitor)) {
            bringToFront(wintErrorMonitor);
            return;
        }
        wintErrorMonitor.style.display = "none";
        errmonSetOpenFlag(false);
        errmonUpdateBadge();
        return;
    }
    await errmonShow();
}

/* После обновления страницы: подтягиваем журнал и возвращаем окно, если оно было открыто */
(async () => {
    let wasOpen = false;
    try { wasOpen = sessionStorage.getItem(ERRMON_OPEN_KEY) === "1"; } catch { /* sessionStorage недоступен */ }
    await errmonLoad();
    if (wasOpen) toggleTSMWindow(wintErrorMonitor, true);
    errmonUpdateBadge();
})();
