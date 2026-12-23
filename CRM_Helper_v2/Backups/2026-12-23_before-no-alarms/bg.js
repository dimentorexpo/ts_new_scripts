/**
 * bg.js — service worker расширения (MV3).
 *
 *  1. Выполняет fetch-запросы по просьбе контент-скриптов: со страниц CRM запросы
 *     к внутренним API блокирует CORS, а service worker ходит с правами расширения.
 *     Разрешены только адреса из GET_RULES / POST_RULES — новый эндпоинт в модуле
 *     нужно добавить и сюда, иначе вернётся «Запрещённый адрес запроса».
 *  2. Хранит напоминания. Время отслеживают будильник Chrome (chrome.alarms) и вкладки CRM,
 *     а сработавшее напоминание этот файл отдаёт одной вкладке — поэтому сигнал приходит один раз.
 *
 * Ответ на запрос: { success: true, fetchansver, fetchAnswer, status, url, redirected }
 *              или { success: false, error, status }.
 * В error есть HTTP-код («HTTP 401 Unauthorized»): по нему модули
 * отличают «нужна авторизация» от прочих ошибок.
 */

/**
 * Лимит одного запроса: зависший сервер не должен подвешивать окна расширения.
 * Меньше 30 с: если ответа на fetch нет 30 с, Chrome может остановить service worker,
 * и вместо понятной ошибки вкладка увидит закрытый порт.
 */
const FETCH_TIMEOUT_MS = 25000;

/** Лимит размера картинки из Confluence. */
const IMAGE_MAX_BYTES = 12 * 1024 * 1024;

/* ============================================================
 *  РАЗРЕШЁННЫЕ АДРЕСА: [хост, путь]
 * ============================================================ */

const GET_RULES = [
    [/^backend\.skyeng\.ru$/, /^\/api\//],
    [/^teachers-schedule\.skyeng\.ru$/, /^\/api\//],
    [/^student-vacation\.skyeng\.ru$/, /^\/api\//],
    [/^customer-support\.skyeng\.ru$/, /^\/task\/user\/\d+$/],
    [/^learning-groups-storage-api\.skyeng\.ru$/, /^\/api\//],
    [/^id\.skyeng\.ru$/, /^\/admin\/users\/\d+$/],
    [/^jira\.skyeng\.link$/, /^\/($|rest\/|images\/icons\/|secure\/AjaxIssueEditAction!default\.jspa$)/],
    [/^mm-time\.skyeng\.tech$/, /^\/api\/v4\//],
    [/^confluence\.skyeng\.(link|tech)$/, /^\/rest\/api\//],
    [/^script\.google\.com$/, /^\/macros\/s\//]
];

const POST_RULES = [
    [/^id\.skyeng\.ru$/, /^\/admin\/auth\/(login-links|one-time-password)$/],
    [/^api-[a-z-]+\.skyeng\.ru$/, /^\/admin\/tech-support-room\/create$/],
    [/^timetable\.skyeng\.ru$/, /^\/api\/teachers\/search$/],
    [/^learning-groups-storage-api\.skyeng\.ru$/, /^\/api\/v1\/userInfo\/findByIds$/],
    [/^jira\.skyeng\.link$/, /^\/(rest\/issueNav\/1\/issueTable|secure\/AjaxIssueAction\.jspa)$/],
    [/^mm-time\.skyeng\.tech$/, /^\/api\/v4\/(teams\/[a-z0-9]+\/posts\/search|users\/ids)$/],
    [/^docs\.google\.com$/, /^\/forms\/.+\/formResponse$/]
];

/** Поля requestOptions, которые контент-скрипт вправе задать. */
const OPTION_KEYS = ['headers', 'body', 'credentials', 'cache', 'referrer', 'referrerPolicy'];

function isAllowedRequest(raw, method) {
    const rules = { GET: GET_RULES, POST: POST_RULES }[method];
    if (!rules) return false;
    try {
        const url = new URL(raw);
        return url.protocol === 'https:' && !url.port &&
            rules.some(([host, path]) => host.test(url.hostname) && path.test(url.pathname));
    } catch (_) {
        return false;
    }
}

/** Сообщения принимаем только от своих контент-скриптов на страницах CRM и TroubleShooter. */
function isTrustedSender(sender) {
    if (sender.id !== chrome.runtime.id) return false;
    try {
        return ['crm2.skyeng.ru', 'video-trouble-shooter.skyeng.ru'].includes(new URL(sender.url).hostname);
    } catch (_) {
        return false;
    }
}

/** Текст ошибки для оператора. Прерывает запросы только таймаут; старые версии Chrome называют его AbortError. */
const fetchErrorText = (error) => (error.name === 'TimeoutError' || error.name === 'AbortError'
    ? `Сервер не ответил за ${FETCH_TIMEOUT_MS / 1000} с`
    : error.message);

async function handleFetch(request) {
    let status = 0;
    try {
        const options = request.requestOptions || {};
        const method = String(options.method || 'GET').toUpperCase();
        if (!isAllowedRequest(request.fetchURL, method)) throw new Error('Запрещённый адрес запроса');

        const init = { method, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) };
        for (const key of OPTION_KEYS) if (options[key] !== undefined) init[key] = options[key];

        const response = await fetch(request.fetchURL, init);
        status = response.status;
        if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());

        const text = await response.text();
        if (!text) throw new Error('Пустой ответ сервера');

        // fetchansver — исторический ключ, его ждут все модули.
        return { success: true, fetchansver: text, fetchAnswer: text, status, url: response.url, redirected: response.redirected };
    } catch (error) {
        return { success: false, error: fetchErrorText(error), status };
    }
}

/** Картинка из Confluence → data: URL (с cookie пользователя): <img> со страницы CRM без входа не загрузится. */
async function handleImage(request) {
    try {
        const u = new URL(request.fetchURL);
        if (u.protocol !== 'https:' || !/^confluence\.skyeng\.(link|tech)$/i.test(u.hostname)) {
            throw new Error('Запрещённый адрес запроса');
        }
        const response = await fetch(u.href, { credentials: 'include', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const type = (response.headers.get('content-type') || '').split(';')[0].trim();
        if (!/^image\//i.test(type)) throw new Error('Не изображение');
        // Размер по заголовку — чтобы не качать лишнее; заголовка может не быть, поэтому ниже проверяем и сам файл.
        if (Number(response.headers.get('content-length')) > IMAGE_MAX_BYTES) {
            response.body?.cancel().catch(() => {});
            throw new Error('Файл слишком большой');
        }
        const buf = await response.arrayBuffer();
        if (buf.byteLength > IMAGE_MAX_BYTES) throw new Error('Файл слишком большой');
        let bin = '';
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return { success: true, dataUrl: `data:${type};base64,${btoa(bin)}` };
    } catch (error) {
        return { success: false, error: fetchErrorText(error) };
    }
}

/* ============================================================
 *  НАПОМИНАНИЯ
 *  Единственный писатель списка — этот файл: вкладки присылают операции,
 *  а обновлённый список получают через chrome.storage.onChanged.
 * ============================================================ */

const REMINDERS_KEY = 'crmReminders';   // [{ id, text, time: 'ЧЧ:ММ', next: <мс>, daily }]
const LATE_MS = 2 * 60 * 1000;          // опоздали сильнее — пишем «пропущено»

/**
 * Будильник на ближайшее напоминание: в давно скрытых вкладках таймеры срабатывают раз в минуту.
 * Уже просроченные не ставим — их покажет вкладка CRM, как только откроется.
 */
const ALARM_NAME = 'crmReminders';
function scheduleAlarm(list) {
    if (!chrome.alarms) return;
    const now = Date.now();
    const times = list.map((r) => r.next).filter((t) => t > now);
    if (times.length) chrome.alarms.create(ALARM_NAME, { when: Math.min(...times) });
    else chrome.alarms.clear(ALARM_NAME);
}

let reminderQueue = Promise.resolve();
/** Операции со списком — строго по очереди. */
function withReminders(change) {
    const run = reminderQueue.then(async () => {
        const stored = (await chrome.storage.local.get(REMINDERS_KEY))[REMINDERS_KEY];
        const next = await change(Array.isArray(stored) ? stored : []);
        if (next) await chrome.storage.local.set({ [REMINDERS_KEY]: next });
        scheduleAlarm(next || (Array.isArray(stored) ? stored : []));
    });
    reminderQueue = run.catch((e) => console.warn('[CRMHelper] напоминания:', e));
    return run;
}

function cleanReminder(r) {
    if (!r || typeof r.id !== 'string' || !r.id) return null;
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : '';
    return {
        id: r.id.slice(0, 40),
        text: String(r.text || '').slice(0, 300),
        time,
        next: time && Number.isFinite(r.next) && r.next > 0 ? r.next : 0,
        daily: r.daily === true
    };
}

/** Ближайший момент «сегодня в ЧЧ:ММ», а если уже прошёл — завтра. */
function nextOccurrence(time, from = Date.now()) {
    const [h, m] = time.split(':').map(Number);
    const target = new Date(from);
    target.setHours(h, m, 0, 0);
    if (target.getTime() <= from) target.setDate(target.getDate() + 1);
    return target.getTime();
}

/** Показывает напоминание в одной вкладке CRM, в первую очередь в активной. false — показать негде. */
async function showReminder(r) {
    const late = Date.now() - r.next > LATE_MS;
    const at = new Date(r.next);
    const day = at.toDateString() === new Date().toDateString() ? '' : `${at.toLocaleDateString('ru-RU')} `;
    const title = late ? `Пропущено в ${day}${r.time}` : `Напоминание · ${r.time}`;
    const message = r.text || 'Время напоминания наступило';

    const tabs = await chrome.tabs.query({ url: '*://crm2.skyeng.ru/*' });
    tabs.sort((a, b) => Number(b.active) - Number(a.active));
    for (const tab of tabs) {
        try {
            await chrome.tabs.sendMessage(tab.id, { action: 'reminderFired', title, message, text: r.text });
            return true;
        } catch (_) { /* во вкладке нет контент-скрипта — пробуем следующую */ }
    }
    return false;
}

/** Время подошло: сработал будильник или сообщила вкладка. Запросы идут по очереди: второй вкладке показывать уже нечего. */
function fireDueReminders() {
    return withReminders(async (list) => {
        const now = Date.now();
        const due = list.filter((r) => r.next && r.next <= now + 500);
        if (!due.length) return null;
        const ids = new Set();
        for (const r of due) if (await showReminder(r)) ids.add(r.id);
        if (!ids.size) return null; // не показали — напоминание остаётся в списке
        return list
            .filter((r) => !ids.has(r.id) || r.daily)
            .map((r) => (ids.has(r.id) ? { ...r, next: nextOccurrence(r.time, now + 1000) } : r));
    });
}

if (chrome.alarms) {
    chrome.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === ALARM_NAME) fireDueReminders().catch(() => { /* ошибка уже в консоли */ });
    });
    // После перезапуска браузера или обновления расширения будильник мог пропасть.
    withReminders(() => null).catch(() => { /* ошибка уже в консоли */ });
}

function handleReminder(request) {
    return withReminders((list) => {
        if (request.op === 'add') {
            const r = cleanReminder(request.reminder);
            return r && !list.some((x) => x.id === r.id) ? [...list, r] : null;
        }
        if (request.op === 'update') { // уже сработавшее напоминание правкой не воскрешаем
            return list.map((x) => (x.id === request.id ? cleanReminder({ ...x, ...request.patch, id: x.id }) : x));
        }
        if (request.op === 'remove') return list.filter((x) => x.id !== request.id);
        if (request.op === 'replace') return (Array.isArray(request.list) ? request.list : []).map(cleanReminder).filter(Boolean);
        return null;
    });
}

/** Проверка новой версии в Chrome Web Store («Настройки» → «Обновления»). Скачивает и ставит её сам Chrome. */
async function handleUpdateCheck() {
    try {
        const result = await chrome.runtime.requestUpdateCheck();
        return { success: true, status: result.status, version: result.version };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

/* ============================================================
 *  СООБЩЕНИЯ ОТ КОНТЕНТ-СКРИПТОВ
 * ============================================================ */

chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
    if (!request || !isTrustedSender(sender)) return;

    const handlers = {
        getFetchRequest: () => handleFetch(request),
        checkUpdate: handleUpdateCheck,
        kbFetchDataUrl: () => handleImage(request),
        reminder: () => (request.op === 'fire' ? fireDueReminders() : handleReminder(request)).then(() => ({ success: true }), (e) => ({ success: false, error: e.message }))
    };
    if (!Object.prototype.hasOwnProperty.call(handlers, request.action)) return;

    handlers[request.action]().then(sendResponse);
    return true; // ответ асинхронный — держим порт открытым
});
