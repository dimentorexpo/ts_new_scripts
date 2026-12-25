'use strict';

// ================================================================
// ChMAF — общие утилиты, окна, FAB и загрузка шаблонов
// Порядок загрузки: utils.js → остальные модули → content.js
// ================================================================

// -------------------- ОБЩЕЕ СОСТОЯНИЕ --------------------

let bool = 0;
let table = [];
let opsection = '';

function getOpSection() {
    return String(opsection || '').trim();
}

function isTpOperator() {
    return getOpSection().startsWith('ТП');
}

const DEFAULT_SCRIPT_ADR =
    'https://script.google.com/macros/s/' +
    'AKfycbzsf72GllYQdCGg-L4Jw1qx9iv9Vz3eyiQ9QO81HEnlr0K2DKqy6zvi7IYu77GB6EMU/exec';

function readLocalStorage(key, fallback = null) {
    try {
        return localStorage.getItem(key) ?? fallback;
    } catch {
        return fallback;
    }
}

function writeLocalStorage(key, value) {
    try {
        localStorage.setItem(key, String(value));
        return true;
    } catch (error) {
        console.warn(`[ChMAF] Не удалось сохранить ${key}:`, error);
        return false;
    }
}

/**
 * JSON из localStorage с защитой от битых данных: невалидная запись
 * удаляется (самолечение), модуль продолжает работать с fallback.
 * Все JSON.parse(localStorage...) в модулях должны идти через него.
 */
function readJsonLocal(key, fallback) {
    let raw = null;
    try {
        raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
    } catch (error) {
        console.warn(`[ChMAF] Битый JSON в localStorage «${key}» — использую значение по умолчанию`, error);
        try { localStorage.removeItem(key); } catch { /* приватный режим и т.п. */ }
        return fallback;
    }
}
window.readJsonLocal = readJsonLocal;

let scriptAdr =
    readLocalStorage('scriptAdr') ||
    DEFAULT_SCRIPT_ADR;

if (!readLocalStorage('scriptAdr')) {
    writeLocalStorage('scriptAdr', DEFAULT_SCRIPT_ADR);
}

// -------------------- ЕДИНЫЙ ВИД ОКОН --------------------
// Настройки → Оформление → «Единый вид окон». Все правила CSS/unified.css работают только
// под классом chmaf-ui2, поэтому выключение сразу возвращает прежний вид.
function applyUnifiedUi() {
    document.documentElement.classList.toggle('chmaf-ui2', readLocalStorage('chmafUnifiedUi') !== '0');
}
window.applyUnifiedUi = applyUnifiedUi;
applyUnifiedUi();

// -------------------- ОБЩИЕ ФУНКЦИИ МОДУЛЕЙ --------------------

const CHMAF_HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Экранирует текст для вставки в HTML (и в атрибуты в кавычках). null и undefined дают пустую строку. */
function chmafEsc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => CHMAF_HTML_ENTITIES[ch]);
}
window.chmafEsc = chmafEsc;

// ============================================================
// AFRT — единое правило для «Статистики» и Grabber
// ============================================================
const CHMAF_GROUP_TP = 'c7bbb211-a217-4ed3-8112-98728dc382d8';
const CHMAF_GROUP_TP_OS = '8266dbb1-db44-4910-8b5f-a140deeec5c0';
const CHMAF_AFRT_LIMIT_SECONDS = 60;

/** Время из AutoFAQ → мс. Понимает число, строку и строку с суффиксом [Europe/Moscow]. */
function chmafParseTs(value) {
    if (value === null || value === undefined || value === '') return NaN;
    if (typeof value === 'number') return value;
    const text = String(value).trim();
    if (/^\d{10,}$/.test(text)) return Number(text);
    return new Date(text.replace(/\s*\[[^\]]*\]\s*$/, '')).getTime();
}

// Рабочее время ТП по Москве, задаётся в «Настройках». Чаты, пришедшие в другое время,
// в AFRT и SLA не считаются: ответить на них было некому.
const CHMAF_WORK_TIME_KEY = 'chmafWorkTime';
const CHMAF_WORK_TIME_DEFAULT = { on: true, from: '07:00', to: '23:00' };

function chmafWorkTime() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(CHMAF_WORK_TIME_KEY)); } catch { /* битая настройка — берём стандартную */ }
    const time = (value) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null);
    const from = time(saved?.from);
    const to = time(saved?.to);
    return from && to && from !== to
        ? { on: saved.on !== false, from, to }
        : { ...CHMAF_WORK_TIME_DEFAULT, on: saved?.on !== false };
}

/** Пришёл ли чат вне рабочего времени. Время до «23:00» — рабочее, ровно 23:00 — уже нет. */
function chmafIsOffHours(ts) {
    const { on, from, to } = chmafWorkTime();
    const at = chmafParseTs(ts);
    if (!on || !Number.isFinite(at)) return false;
    const now = new Date(at + 3 * 60 * 60 * 1000).toISOString().slice(11, 16); // МСК
    return from < to
        ? now < from || now >= to
        : now < from && now >= to; // смена через полночь
}

/** Чат ТП, пришедший вне рабочего времени: SLA закрытия для него не считаем. */
function chmafIsOffHoursChat(chat) {
    const messages = chat?.messages || [];
    const isTp = (group) => group === CHMAF_GROUP_TP || group === CHMAF_GROUP_TP_OS;
    if (!isTp(chat?.groupId) && !messages.some((message) => isTp(message?.payload?.group))) return false;
    return chmafIsOffHours(messages[messages.length - 1]?.ts ?? chat?.tsCreate);
}

/** Ответ клиенту от оператора: вручную, шаблоном или быстрым ответом. То, что отправил сам бот, не считается. */
function chmafIsOperatorAnswer(message) {
    const author = message?.operatorId;
    if (author === 'autoFAQ') return false;
    if (message?.tpe === 'AnswerOperatorQuickReply') return Boolean(author);
    return ['AnswerOperator', 'AnswerOperatorWithBot'].includes(message?.tpe);
}

/** Закрыт ли чат. Статус не пришёл — считаем закрытым: так отдаёт только архив. Пауза (ClosedTemporary) — ещё не закрытие. */
const chmafIsClosedChat = (chat) => !chat?.status || (chat.status !== 'ClosedTemporary' && /^Closed/.test(chat.status));

/** Настоящее закрытие. Пауза приходит тем же событием, но со статусом ClosedTemporary. */
const chmafIsRealClose = (message) => message?.eventTpe === 'CloseConversation' &&
    (message.payload?.src === 'pause' || message.payload?.status !== 'ClosedTemporary');

/** Чем закрылся чат сам: 'inactivity_timer' — тишина, 'pause' — после паузы, '' — закрыл человек. Решает последнее закрытие. */
function chmafAutoCloseSrc(messages) {
    const src = (messages || []).find(chmafIsRealClose)?.payload?.src;
    return src === 'inactivity_timer' || src === 'pause' ? src : '';
}

/**
 * Сколько чат фактически был у оператора в техподдержке (AHT).
 * Время идёт, пока чат назначен на него и находится в ТП или ТП ОС. Останавливается, когда чат передали,
 * вернули в очередь, увели в другую группу, поставили на паузу или закрыли. Несколько заходов складываются.
 * После паузы счёт продолжается с нового назначения, сообщения клиента или ответа этого оператора.
 * Возвращает { seconds, from, to } или null: чат у него не был или работа с ним ещё не закончена.
 * messages — как отдаёт API: от новых к старым.
 */
function chmafOperatorTime(messages, operatorId, groupId) {
    const isTp = (group) => group === CHMAF_GROUP_TP || group === CHMAF_GROUP_TP_OS;
    const me = String(operatorId);
    const list = [...(messages || [])].reverse();
    const firstGroup = list.find((m) => m?.payload?.group)?.payload;

    let group = firstGroup?.prevGroup ?? firstGroup?.group ?? groupId; // где чат был до первого перевода
    let mine = false, stopped = false, since = null;
    let total = 0, from = null, to = null, assignedAt = NaN;

    for (const message of list) {
        const { eventTpe, payload } = message || {};
        const at = chmafParseTs(message?.ts);
        if (!Number.isFinite(at)) continue;

        if (payload?.group) {
            // Чат пришёл в ТП из другой группы: прежний оператор остался там. Свежее назначение могли записать чуть раньше перевода
            if (!isTp(group) && isTp(payload.group) && at - assignedAt > 5000) mine = false;
            group = payload.group;
        }
        if (eventTpe === 'AssignToOperator') {
            mine = String(payload?.oid) === me;
            assignedAt = at;
            stopped = false;
        } else if (eventTpe === 'CloseConversation') {
            stopped = true;
            if (chmafIsRealClose(message)) mine = false;
        } else if (stopped && (message.tpe === 'Question' || (chmafIsOperatorAnswer(message) && String(message.operatorId) === me))) {
            stopped = false;
        }

        const working = mine && !stopped && isTp(group);
        if (working && since === null) {
            since = at;
            from ??= at;
        } else if (!working && since !== null) {
            total += at - since;
            to = at;
            since = null;
        }
    }

    // Чат всё ещё у него (в работе или на паузе) — считать рано
    if (mine && isTp(group)) return null;
    return total > 0 ? { seconds: Math.round(total / 1000), from, to } : null;
}

/**
 * AFRT чата: { afrt, seconds, reason, operatorId }.
 *   operatorId — кто ответил первым: AFRT идёт ему, даже если закрыл чат другой
 *   afrt    — 1 (ответ за 60 с), 0 (позже) или null (AFRT для чата не считается никому)
 *   reason  — почему null: 'transfer-in'  пришёл в ТП переводом из другой группы
 *                          'transfer-out' ушёл из ТП в КЦ / Prem / Sales и т. д. до первого ответа
 *                          'not-tp'       в ТП не был
 *                          'no-reply'     оператор не ответил
 *                          'no-question'  чат начал не клиент
 *                          'bad-time'     не удалось прочитать время
 *                          'off-hours'    пришёл вне рабочего времени
 * Перевод ТП → ТП ОС остаётся внутри техподдержки и AFRT не отменяет.
 * messages — как отдаёт API: от новых к старым.
 */
function chmafCalcAfrt(messages) {
    const skip = (reason) => ({ afrt: null, seconds: null, reason, operatorId: null });

    const first = Array.isArray(messages) ? messages[messages.length - 1] : null;
    if (first?.tpe !== 'Question') return skip('no-question');

    let started = false;      // группа, с которой начался чат, уже известна
    let startedInTp = false;
    let leftTp = false;
    let reply = null;

    for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i];
        const group = message?.payload?.group;

        if (group) {
            if (!started) {
                // Есть prevGroup — значит, это уже перевод, а не стартовая группа
                started = true;
                startedInTp = group === CHMAF_GROUP_TP && message.payload.prevGroup === undefined;
            }
            if (!startedInTp && group === CHMAF_GROUP_TP) return skip('transfer-in');
            if (startedInTp && !reply && group !== CHMAF_GROUP_TP && group !== CHMAF_GROUP_TP_OS) leftTp = true;
        }

        if (!reply && chmafIsOperatorAnswer(message)) {
            reply = message;
            if (startedInTp) break;
        }
    }

    if (!startedInTp) return skip('not-tp');
    if (leftTp) return skip('transfer-out');
    if (!reply) return skip('no-reply');

    const seconds = (chmafParseTs(reply.ts) - chmafParseTs(first.ts)) / 1000;
    if (!Number.isFinite(seconds)) return skip('bad-time');
    if (chmafIsOffHours(first.ts)) return skip('off-hours');

    return { afrt: seconds > CHMAF_AFRT_LIMIT_SECONDS ? 0 : 1, seconds, reason: null, operatorId: String(reply.operatorId ?? '') };
}

/**
 * Сообщение фоновому скрипту. Возвращает ответ как есть (в том числе { success: false, error }).
 * Бросает ошибку, если фон недоступен или не ответил за timeoutMs (0 — ждать без ограничения);
 * у ошибки таймаута стоит isTimeout: запрос при этом мог выполниться.
 */
function chmafBg(message, timeoutMs = 25_000) {
    return new Promise((resolve, reject) => {
        let timer = 0;
        const fail = (text, extra) => {
            clearTimeout(timer);
            reject(Object.assign(new Error(text), extra));
        };

        if (!globalThis.chrome?.runtime?.sendMessage) {
            fail('Расширение обновилось — перезагрузите страницу');
            return;
        }
        if (timeoutMs > 0) {
            timer = setTimeout(
                () => fail(`Нет ответа за ${Math.round(timeoutMs / 1000)} с`, { isTimeout: true }),
                timeoutMs
            );
        }
        try {
            chrome.runtime.sendMessage(message, (response) => {
                const lastError = chrome.runtime.lastError;
                if (lastError) { fail(lastError.message); return; }
                clearTimeout(timer);
                resolve(response);
            });
        } catch (error) {
            fail(error?.message || 'Расширение недоступно');
        }
    });
}
window.chmafBg = chmafBg;

/** То же, но неуспешный ответ фона тоже превращается в ошибку. */
async function chmafBgOk(message, timeoutMs) {
    const response = await chmafBg(message, timeoutMs);
    if (!response?.success) throw new Error(response?.error || 'Нет ответа от расширения');
    return response;
}
window.chmafBgOk = chmafBgOk;

/** @type {ReturnType<typeof setInterval>|null} */
let checkchatsIntervalId = null;

/** @type {ReturnType<typeof setInterval>|null} */
let timerHideButtonsIntervalId = null;

for (const key of [
    'girlyanda',
    'snowcursor',
    'AF_elka',
    'AF_hat',
    'AF_bag'
]) {
    try {
        localStorage.removeItem(key);
    } catch {
        // Очистка устаревших настроек не должна ломать запуск.
    }
}


// -------------------- РЕЕСТР ОЧИСТКИ --------------------

const cleanupRegistry = {
    _fns: [],
    _intervals: new Set(),
    _timeouts: new Set(),
    _globalAbort: null,
    _tornDown: false,

    init() {
        if (this._globalAbort) return;

        this._globalAbort = new AbortController();
        this._tornDown = false;

        // pagehide, а не beforeunload: тот приходит и при отменённом уходе со страницы,
        // и при клике по mailto: — расширение отключалось до F5, хотя страница оставалась.
        // persisted — страница ушла в кэш «назад/вперёд» и может вернуться, её не трогаем.
        window.addEventListener('pagehide', event => {
            if (!event.persisted) this.teardown();
        });
    },

    register(fn) {
        if (typeof fn === 'function') {
            this._fns.push(fn);
        }

        return fn;
    },

    registerInterval(id) {
        this._intervals.add(id);
        return id;
    },

    clearInterval(id) {
        globalThis.clearInterval(id);
        this._intervals.delete(id);
    },

    registerTimeout(id) {
        this._timeouts.add(id);
        return id;
    },

    clearTimeout(id) {
        globalThis.clearTimeout(id);
        this._timeouts.delete(id);
    },

    get signal() {
        return this._globalAbort?.signal;
    },

    teardown() {
        if (this._tornDown) return;
        this._tornDown = true;

        this._globalAbort?.abort();

        for (const id of this._intervals) {
            globalThis.clearInterval(id);
        }

        this._intervals.clear();

        for (const id of this._timeouts) {
            globalThis.clearTimeout(id);
        }

        this._timeouts.clear();

        for (const fn of this._fns.splice(0)) {
            try {
                fn();
            } catch (error) {
                console.warn('[ChMAF] Ошибка очистки:', error);
            }
        }

        this._globalAbort = null;
    }
};

cleanupRegistry.init();
window.cleanupRegistry = cleanupRegistry;


// -------------------- ДИАГНОСТИКА --------------------

window.addEventListener(
    'error',
    event => {
        console.error(
            '[ChMAF Global Error]',
            event.error || event.message
        );
    },
    { signal: cleanupRegistry.signal }
);

window.addEventListener(
    'unhandledrejection',
    event => {
        console.error(
            '[ChMAF Unhandled Promise]',
            event.reason
        );
    },
    { signal: cleanupRegistry.signal }
);



// -------------------- SVG ИЛИ ЭМОДЗИ --------------------
// Настройки → Оформление → «Новые иконки». Эмодзи лежит внутри самой SVG первым
// элементом и скрыт; класс emo-<группа> на <html> показывает его вместо рисунка
// (правила в CSS/uikit.css). Поэтому переключение мгновенное, окна не перерисовываются.
const EMOJI_GROUPS = Object.freeze({
    task: 'newIconsTask', win: 'newIconsWin', themes: 'newIconsThemes',
    know: 'newIconsKnowledge', hist: 'newIconsHistory', menu: 'newIconsMenu'
});

const emojiMark = (group, emoji) => emoji
    ? `<text class="emo emo-${group}" display="none" x="12" y="12.500" text-anchor="middle" dominant-baseline="central" font-size="19" stroke="none" fill="currentColor">${emoji}</text>`
    : '';

function applyEmojiGroups() {
    for (const [group, key] of Object.entries(EMOJI_GROUPS)) {
        document.documentElement.classList.toggle(`emo-${group}-on`, localStorage.getItem(key) === '0');
    }
}
applyEmojiGroups();
window.addEventListener('chmaf:icons-mode', applyEmojiGroups);

const MODULE_MENU_EMOJI = Object.freeze({
    bug: '🐞', book: '📘', star: '⭐', lightbulb: '🦐', cap: '🎓', snowflake: '❄️', chart: '📊',
    calclock: '📅', clipboard: '📝', messages: '💬', badgealert: '☄️', gift: '🎁', wallet: '💰', queue: '🔎'
});

// -------------------- SVG-ИКОНКИ МЕНЮ (Lucide, stroke = currentColor) --------------------
const MODULE_MENU_ICONS = Object.freeze({
    bug: '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
    headset: '<path d="M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5Zm0 0a9 9 0 1 1 18 0m0 0v5a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3Z"/><path d="M21 16v2a4 4 0 0 1-4 4h-5"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    cap: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
    snowflake: '<path d="M2 12h20"/><path d="M12 2v20"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>',
    chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    calclock: '<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h5"/><path d="M17.5 17.5 16 16.3V14"/><circle cx="16" cy="16" r="6"/>',
    clipboard: '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    messages: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
    badgealert: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    wallet: '<path d="M19 7V5a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v3"/><path d="M3 6v13a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    queue: '<path d="M10 12h11"/><path d="M10 18h11"/><path d="M10 6h11"/><path d="M4 10h2"/><path d="M4 6h1v4"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>'
});

const moduleMenuIconSvg = (name) =>
    `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${emojiMark('menu', MODULE_MENU_EMOJI[name])}${MODULE_MENU_ICONS[name] || ''}</svg>`;

// -------------------- КОНФИГУРАЦИЯ МЕНЮ --------------------

const MODULE_MENU_CONFIG = Object.freeze([
    Object.freeze({
        id: 'JiraOpenForm',
        text: 'Jira Search',
        icon: 'bug',
        color: '#f87171',
        fn: () => window.getJiraOpenFormPress?.(),
        tp: true
    }),
    Object.freeze({
        id: 'buttonConfluence',
        text: 'Confluence',
        icon: 'book',
        color: '#38bdf8',
        fn: () => window.getConfluenceSearchPress?.(),
        tp: false
    }),
    Object.freeze({
        id: 'butMarks',
        text: 'Оценки',
        icon: 'star',
        color: '#fbbf24',
        fn: () => window.getbutMarksButtonPress?.(),
        tp: false
    }),
    Object.freeze({
        id: 'smartroomform',
        text: 'Smartroom',
        icon: 'lightbulb',
        color: '#facc15',
        fn: () => window.getsmartroomformButtonPress?.(),
        tp: true
    }),
    Object.freeze({
        id: 'butLessonInfo',
        text: 'Lesson Info',
        icon: 'cap',
        color: '#a78bfa',
        fn: () => window.getbutLessonInfoButtonPress?.(),
        tp: false
    }),
    Object.freeze({
        id: 'butFrozeChat',
        text: 'Auto Respond',
        icon: 'snowflake',
        color: '#67e8f9',
        fn: () => window.getbutFrozeChatButtonPress?.(),
        tp: false
    }),
    Object.freeze({
        id: 'buttonGetStat',
        text: 'Статистика',
        icon: 'chart',
        color: '#34d399',
        fn: () => window.getbuttonGetStatButtonPress?.(),
        tp: false
    }),
    Object.freeze({
        id: 'buttonTimetable',
        text: 'Timetable',
        icon: 'calclock',
        color: '#f472b6',
        fn: () => window.getbutTimetableButtonPress?.(),
        tp: false
    }),
    Object.freeze({
        id: 'buttonCheckCRMComments',
        text: 'CRM Task',
        icon: 'clipboard',
        color: '#93c5fd',
        fn: () => window.getbutCRMCommentsButtonPress?.(),
        tp: true
    }),
    Object.freeze({
        id: 'butMattermost',
        text: 'Mattermost',
        icon: 'messages',
        color: '#38bdf8',
        fn: () => {
            if (typeof window.getMattermostSearchPress === 'function') {
                window.getMattermostSearchPress();
            } else {
                window.createAndShowButton?.(
                    'Модуль Mattermost не загружен.',
                    'warning'
                );
            }
        },
        tp: false
    }),
    Object.freeze({
        id: 'buttonCRMSPecial',
        text: 'CRM Спец.ком',
        icon: 'badgealert',
        color: '#fb923c',
        fn: () => {
            if (typeof window.getbutCRMSPecialButtonPress === 'function') {
                window.getbutCRMSPecialButtonPress();
            } else {
                // Иначе «кнопка молча ничего не делает»: расширение
                // не перезагружено или модуль не внедрён на эту страницу.
                window.createAndShowButton?.(
                    'Модуль CRM Спец.ком не загружен. Обновите расширение (chrome://extensions ⟳) и нажмите Ctrl+Shift+R.',
                    'warning'
                );
            }
        },
        tp: false
    }),
    Object.freeze({
        id: 'buttonAccrual',
        text: 'Начисление',
        icon: 'wallet',
        color: '#34d399',
        fn: () => window.getAccrualPress?.(),
        tp: false
    }),
    Object.freeze({
        id: 'buttonCompensation',
        text: 'Нет честных оплат',
        icon: 'gift',
        color: '#f43f5e',
        fn: () => {
            if (typeof window.getCompensationPress === 'function') {
                window.getCompensationPress();
            } else {
                window.createAndShowButton?.(
                    'Модуль «Компенсация» не загружен. Обновите расширение и нажмите Ctrl+Shift+R.',
                    'warning'
                );
            }
        },
        tp: true
    }),
    Object.freeze({
        id: 'buttonGetQueue',
        text: 'Очередь',
        icon: 'queue',
        color: '#a3e635',
        fn: () => window.getQueuePress?.(),
        tp: false
    })
]);

const MODULE_MENU_MAP = new Map(
    MODULE_MENU_CONFIG.map(item => [item.id, item])
);

// Группы меню. Пункт, которого здесь нет, попадёт в «Ещё», а не пропадёт
const MODULE_MENU_GROUPS = Object.freeze([
    ['Клиент', ['butMarks', 'buttonCheckCRMComments', 'buttonCRMSPecial', 'buttonAccrual', 'buttonCompensation', 'smartroomform']],
    ['Расписание', ['butLessonInfo', 'buttonTimetable']],
    ['Поиск', ['JiraOpenForm', 'buttonConfluence', 'butMattermost']],
    ['Смена', ['buttonGetQueue', 'buttonGetStat', 'butFrozeChat']]
]);

const MODULE_MENU_PINS_KEY = 'chmafMenuPins';

/** Закреплённые пункты меню в порядке закрепления. */
function moduleMenuPins() {
    try {
        const saved = JSON.parse(localStorage.getItem(MODULE_MENU_PINS_KEY));
        return Array.isArray(saved) ? [...new Set(saved)].filter(id => MODULE_MENU_MAP.has(id)) : [];
    } catch {
        return [];
    }
}


// ================================================================
// DOM-УТИЛИТЫ И ОКНА
// ================================================================

function checkelementtype(event) {
    const element = event?.target;

    if (!(element instanceof Element)) {
        return false;
    }

    if (
        element.closest(
            'input, textarea, select, button, a, ' +
            '[onclick], [contenteditable="true"], ' +
            '[class*="btn"], [class*="Button"], ' +
            '[class*="clickable"]'
        )
    ) {
        return false;
    }

    let current = element;
    const boundary = event.currentTarget;

    while (current && current !== boundary) {
        if (current.onclick || current.onmousedown) {
            return false;
        }

        current = current.parentElement;
    }

    return true;
}

function readStoredCoordinate(key, fallback) {
    const raw = readLocalStorage(key);

    if (raw == null) return fallback;

    const value = String(raw).trim();

    if (!/^-?\d+(?:\.\d+)?(?:px)?$/i.test(value)) {
        return fallback;
    }

    const number = Number.parseFloat(value);

    return Number.isFinite(number)
        ? number
        : fallback;
}

function clampWindowPosition(element) {
    if (
        !element ||
        getComputedStyle(element).display === 'none'
    ) {
        return null;
    }

    const rect = element.getBoundingClientRect();

    if (!rect.width || !rect.height) {
        return null;
    }

    const maxX = Math.max(0, window.innerWidth - rect.width);
    const maxY = Math.max(0, window.innerHeight - rect.height);

    const x = Math.min(Math.max(rect.left, 0), maxX);
    const y = Math.min(Math.max(rect.top, 0), maxY);

    if (
        Math.abs(x - rect.left) >= 1 ||
        Math.abs(y - rect.top) >= 1
    ) {
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
        element.style.right = 'auto';
    }

    return { x, y };
}

function enableDrag(element, options = {}) {
    const {
        handle = '.chmaf-drag-handle',
        storageKey = null,
        savePosition = true,
        snapToEdges = true,
        snapGrid = 0,
        snapThreshold = 18,
        onDragStart = null,
        onDragEnd = null
    } = options;

    if (!(element instanceof Element)) {
        return () => { };
    }

    let isDragging = false;
    let offsetX = 0;
    let offsetY = 0;
    let cachedWidth = 0;
    let cachedHeight = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let moveFrame = 0;

    const previousUserSelect = document.body.style.userSelect;
    const previousCursor = document.body.style.cursor;

    function isInteractive(target) {
        return Boolean(
            target?.closest?.(
                'input, select, textarea, ' +
                '[contenteditable="true"], button, a'
            )
        );
    }

    function isDragHandle(target) {
        if (!(target instanceof Element)) {
            return false;
        }

        if (!handle) {
            return element.contains(target);
        }

        if (typeof handle === 'string') {
            const matched = target.closest(handle);
            return Boolean(matched && element.contains(matched));
        }

        return target === handle || handle.contains(target);
    }

    if (storageKey && savePosition) {
        try {
            const raw = readLocalStorage(storageKey);

            if (raw) {
                const position = JSON.parse(raw);

                if (
                    Number.isFinite(position?.x) &&
                    Number.isFinite(position?.y)
                ) {
                    element.style.left = `${position.x}px`;
                    element.style.top = `${position.y}px`;
                    element.style.right = 'auto';
                }
            }
        } catch (error) {
            console.warn(
                '[ChMAF] Не удалось восстановить позицию:',
                error
            );
        }
    }

    function clampPosition(x, y, width, height) {
        return {
            x: Math.min(
                Math.max(x, 0),
                Math.max(0, window.innerWidth - width)
            ),
            y: Math.min(
                Math.max(y, 0),
                Math.max(0, window.innerHeight - height)
            )
        };
    }

    function applySnap(x, y, isFinal, width, height) {
        let next = clampPosition(x, y, width, height);

        if (snapToEdges) {
            const rightEdge = window.innerWidth - width;
            const bottomEdge = window.innerHeight - height;

            if (Math.abs(next.x) < snapThreshold) {
                next.x = 0;
            } else if (
                Math.abs(next.x - rightEdge) < snapThreshold
            ) {
                next.x = Math.max(0, rightEdge);
            }

            if (Math.abs(next.y) < snapThreshold) {
                next.y = 0;
            } else if (
                Math.abs(next.y - bottomEdge) < snapThreshold
            ) {
                next.y = Math.max(0, bottomEdge);
            }
        }

        if (snapGrid > 0 && isFinal) {
            next.x = Math.round(next.x / snapGrid) * snapGrid;
            next.y = Math.round(next.y / snapGrid) * snapGrid;
        }

        return clampPosition(
            next.x,
            next.y,
            width,
            height
        );
    }

    function restoreBodyStyles() {
        document.body.style.userSelect = previousUserSelect;
        document.body.style.cursor = previousCursor;
    }

    function onMouseDown(event) {
        if (
            event.button !== 0 ||
            !isDragHandle(event.target) ||
            isInteractive(event.target)
        ) {
            return;
        }

        const rect = element.getBoundingClientRect();
        if (!rect.width || !rect.height) return;

        isDragging = true;
        cachedWidth = rect.width;
        cachedHeight = rect.height;

        offsetX = event.clientX - rect.left;
        offsetY = event.clientY - rect.top;

        // 🚀 Оптимизация драга: отключаем тяжелые стили и выносим окно
        // в отдельный GPU-слой (will-change: transform). Сдвиг слоя
        // не требует перерисовки содержимого окна на каждом кадре.
        element.style.willChange = 'transform';
        element.classList.add('is-dragging-fast');

        element.style.transition = 'none';
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';

        try {
            onDragStart?.();
        } catch (error) {
            console.error('[ChMAF] Ошибка onDragStart:', error);
        }

        event.preventDefault();
    }

    function applyMove() {
        moveFrame = 0;
        if (!isDragging) return;

        const position = applySnap(
            lastClientX - offsetX,
            lastClientY - offsetY,
            false,
            cachedWidth,
            cachedHeight
        );

        element.style.left = `${position.x}px`;
        element.style.top = `${position.y}px`;
        element.style.right = 'auto';
    }

    function onMouseMove(event) {
        if (!isDragging) return;

        // Мышь с опросом 500–1000 Гц шлёт mousemove чаще, чем экран
        // успевает рисовать. Двигаем окно не чаще одного раза за кадр.
        lastClientX = event.clientX;
        lastClientY = event.clientY;
        if (!moveFrame) moveFrame = requestAnimationFrame(applyMove);
    }

    function onMouseUp() {
        if (!isDragging) return;

        isDragging = false;

        if (moveFrame) {
            cancelAnimationFrame(moveFrame);
            moveFrame = 0;
        }

        // 🚀 Возвращаем стандартные стили после завершения перемещения
        element.style.willChange = 'auto';
        element.classList.remove('is-dragging-fast');

        element.style.transition = '';
        restoreBodyStyles();

        const rect = element.getBoundingClientRect();
        const position = applySnap(
            rect.left,
            rect.top,
            true,
            rect.width,
            rect.height
        );

        element.style.left = `${position.x}px`;
        element.style.top = `${position.y}px`;
        element.style.right = 'auto';

        if (storageKey && savePosition) {
            writeLocalStorage(
                storageKey,
                JSON.stringify(position)
            );
        }

        try {
            onDragEnd?.(position);
        } catch (error) {
            console.error('[ChMAF] Ошибка onDragEnd:', error);
        }
    }

    const signal = cleanupRegistry.signal;

    element.addEventListener(
        'mousedown',
        onMouseDown,
        { signal }
    );

    document.addEventListener(
        'mousemove',
        onMouseMove,
        { signal, passive: true }
    );

    document.addEventListener(
        'mouseup',
        onMouseUp,
        { signal }
    );

    const cleanup = () => {
        if (isDragging) {
            isDragging = false;
            restoreBodyStyles();
        }

        element.removeEventListener('mousedown', onMouseDown);
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
    };

    cleanupRegistry.register(cleanup);

    return cleanup;
}

// Окна без сохранённого места открываются лесенкой, а не ровно друг на друге
const WINDOW_CASCADE_STEP = 24;
const WINDOW_CASCADE_LENGTH = 8;
let cascadedWindows = 0;

/** Окно выше экрана получает прокрутку: иначе нижние кнопки недоступны на ноутбуке и при масштабе страницы. */
function fitWindowHeight(element) {
    if (getComputedStyle(element).display === 'none') return;
    const tall = element.classList.contains('chmaf-tall');
    const natural = tall ? element.scrollHeight : element.offsetHeight;
    // offsetHeight не учитывает transform: scale() из настройки масштаба окна
    const scale = element.offsetHeight ? element.getBoundingClientRect().height / element.offsetHeight : 1;
    const needed = natural * scale > window.innerHeight;
    if (needed) element.style.setProperty('--chmaf-tall-h', `${Math.floor((window.innerHeight - 8) / scale)}px`);
    if (needed !== tall) element.classList.toggle('chmaf-tall', needed);
}

function createWindow(id, topKey, leftKey, content) {
    const existing = document.getElementById(id);

    if (existing) return existing;

    const windowElement = document.createElement('div');

    const hasSavedPlace = readLocalStorage(topKey) !== null || readLocalStorage(leftKey) !== null;
    const shift = hasSavedPlace ? 0 : (cascadedWindows++ % WINDOW_CASCADE_LENGTH) * WINDOW_CASCADE_STEP;
    const storedTop = readStoredCoordinate(topKey, 120 + shift);
    const storedLeft = readStoredCoordinate(leftKey, 295 + shift);

    if (id === 'TestUsers') {
        windowElement.classList.add(
            'onlyfortp',
            'testuserwindow'
        );
    } else if (id === 'AF_addChatMenu') {
        windowElement.classList.add('wintInitializeChat');
    } else {
        windowElement.classList.add('extwindows');
    }

    windowElement.id = id;
    windowElement.style.position = 'fixed';
    windowElement.style.top = `${storedTop}px`;
    windowElement.style.left = `${storedLeft}px`;
    windowElement.style.display = 'none';

    if (
        [
            'AF_Timetable',
            'AF_Grabber',
            'AF_GrList',
            'AF_SpecCommWindow'
        ].includes(id)
    ) {
        windowElement.style.zIndex = 'var(--z-window-raised, 1000100)';
    }

    // Разметка content создаётся доверенными модулями
    // расширения. API-данные нельзя передавать сюда
    // без экранирования.
    const template = document.createElement('template');
    template.innerHTML = String(content ?? '');

    template.content
        .querySelectorAll('script, iframe, object, embed')
        .forEach(node => node.remove());

    windowElement.appendChild(template.content);
    document.body.appendChild(windowElement);

    // Место запоминает только перетаскивание. Если окно пришлось сдвинуть, чтобы оно не ушло
    // за край браузера, помним, откуда, и возвращаем обратно, когда места снова хватит.
    let home = null;

    function keepOnScreen() {
        fitWindowHeight(windowElement);
        const { left, top } = windowElement.style;
        clampWindowPosition(windowElement);
        if (left !== windowElement.style.left || top !== windowElement.style.top) home ??= { left, top };
    }

    const dragCleanup = enableDrag(windowElement, {
        handle: '.chmaf-drag-handle',

        // Используем только topKey/leftKey.
        savePosition: false,
        snapToEdges: true,
        snapGrid: 8,

        onDragEnd(position) {
            home = null;
            writeLocalStorage(topKey, position.y);
            writeLocalStorage(leftKey, position.x);
        }
    });

    let lastClickTime = 0;

    function onInputMouseDown(event) {
        // Игнорируем любые нажатия, кроме левой кнопки мыши (0 = Main/Left click).
        // Правая кнопка мыши (2) не должна трогать выделение или глушить событие.
        if (event.button !== 0) {
            return;
        }

        const input = event.target;

        if (
            !(
                input instanceof HTMLInputElement ||
                input instanceof HTMLTextAreaElement
            )
        ) {
            return;
        }

        if (
            input.type === 'button' ||
            input.type === 'submit'
        ) {
            return;
        }

        const now = Date.now();

        // Защита от дабл-клика / тройного клика для выделения слов и строк
        if (now - lastClickTime < 400 || event.detail > 1) {
            return;
        }

        lastClickTime = now;

        if (input.selectionStart !== input.selectionEnd) {
            const position = getCaretPositionFromPoint(
                input,
                event.clientX,
                event.clientY
            );

            input.setSelectionRange(position, position);
        }

        event.stopPropagation();
    }

    windowElement.addEventListener(
        'mousedown',
        onInputMouseDown,
        { signal: cleanupRegistry.signal }
    );

    // Следит за показом окна, чтобы оно не оказалось за краем экрана.
    // Во время drag style меняется на каждом кадре, а clampWindowPosition
    // делает getComputedStyle + getBoundingClientRect: это принудительный
    // пересчёт вёрстки каждый кадр.
    // Поэтому во время перетаскивания пропускаем (позицию сохранит onDragEnd),
    // а в остальное время схлопываем серию изменений в одну проверку за кадр.
    let clampFrame = 0;

    const observer = new MutationObserver(() => {
        if (
            clampFrame ||
            windowElement.style.display === 'none' ||
            windowElement.classList.contains('is-dragging-fast')
        ) {
            return;
        }

        clampFrame = requestAnimationFrame(() => {
            clampFrame = 0;

            keepOnScreen();
        });
    });

    observer.observe(windowElement, {
        attributes: true,
        attributeFilter: ['style']
    });

    // Содержимое могло вырасти уже после открытия (загрузились услуги, результаты поиска)
    const sizeObserver = new ResizeObserver(() => {
        requestAnimationFrame(() => fitWindowHeight(windowElement));
    });
    sizeObserver.observe(windowElement);
    if (windowElement.firstElementChild) sizeObserver.observe(windowElement.firstElementChild);

    const onResize = () => {
        requestAnimationFrame(() => {
            if (home && !windowElement.classList.contains('is-dragging-fast')) {
                Object.assign(windowElement.style, home);
                home = null;
            }
            keepOnScreen();
        });
    };

    window.addEventListener(
        'resize',
        onResize,
        { signal: cleanupRegistry.signal }
    );

    cleanupRegistry.register(() => {
        observer.disconnect();
        sizeObserver.disconnect();
        dragCleanup();
        windowElement.remove();
    });

    return windowElement;
}

function getCaretPositionFromPoint(element, x, y) {
    if (document.caretPositionFromPoint) {
        const position = document.caretPositionFromPoint(x, y);

        if (
            position &&
            (
                position.offsetNode === element ||
                element.contains(position.offsetNode)
            )
        ) {
            return position.offset;
        }
    }

    if (document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(x, y);

        if (
            range &&
            (
                range.startContainer === element ||
                element.contains(range.startContainer)
            )
        ) {
            return range.startOffset;
        }
    }

    return element.selectionStart ?? 0;
}

function getStorageData(keys) {
    return new Promise((resolve, reject) => {
        try {
            if (!globalThis.chrome?.storage?.local) {
                reject(
                    new Error('chrome.storage.local недоступен')
                );
                return;
            }

            chrome.storage.local.get(keys, result => {
                const error = chrome.runtime?.lastError;

                if (error) {
                    reject(new Error(error.message));
                    return;
                }

                resolve(result ?? {});
            });
        } catch (error) {
            reject(error);
        }
    });
}


// ================================================================
// FAB И МЕНЮ
// ================================================================

function injectFABStyles() {
    if (document.getElementById('fab-premium-styles')) {
        return;
    }

    const style = document.createElement('style');
    style.id = 'fab-premium-styles';

    style.textContent = `
#rightPanel {
    position: fixed;
    top: 50%;
    right: 16px;
    transform: translateY(-50%);
    z-index: var(--z-fab, 2147483400);
    display: flex;
    flex-direction: column;
    gap: 12px;
    transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
    pointer-events: none;
}

#rightPanel > * {
    pointer-events: auto;
}

.fab-premium {
    --fab-size: 45px;
    --fab-color: 190;
    --fab-sat: 90%;
    --fab-light: 60%;

    position: relative;
    width: var(--fab-size);
    height: var(--fab-size);
    border-radius: 50%;
    border: none;
    cursor: pointer;

    background:
        linear-gradient(
            145deg,
            rgba(255, 255, 255, 0.1) 0%,
            rgba(255, 255, 255, 0.02) 100%
        ),
        rgba(18, 18, 28, 0.85);

    backdrop-filter: blur(20px) saturate(150%);
    -webkit-backdrop-filter: blur(20px) saturate(150%);

    box-shadow:
        0 8px 32px rgba(0, 0, 0, 0.4),
        0 0 0 1px rgba(255, 255, 255, 0.1),
        inset 0 1px 1px rgba(255, 255, 255, 0.15);

    font-size: 19px;
    color: hsl(
        var(--fab-color),
        var(--fab-sat),
        var(--fab-light)
    );

    display: flex;
    align-items: center;
    justify-content: center;

    transition:
        all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);

    overflow: hidden;
    outline: none;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    margin: 0;
    padding: 0;
}

.fab-premium::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;

    background:
        radial-gradient(
            circle at 50% 20%,
            rgba(255, 255, 255, 0.2) 0%,
            transparent 60%
        );

    pointer-events: none;
    opacity: 0.6;
}

.fab-premium::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;

    background:
        radial-gradient(
            circle,
            hsla(
                var(--fab-color),
                var(--fab-sat),
                var(--fab-light),
                0.3
            ) 0%,
            transparent 70%
        );

    transform: scale(0);
    opacity: 0;
    pointer-events: none;
}

.fab-premium:hover {
    transform: scale(1.1) translateY(-2px);

    box-shadow:
        0 12px 48px rgba(0, 0, 0, 0.5),
        0 0 24px hsla(
            var(--fab-color),
            var(--fab-sat),
            var(--fab-light),
            0.3
        ),
        0 0 0 1px hsla(
            var(--fab-color),
            var(--fab-sat),
            var(--fab-light),
            0.5
        ),
        inset 0 1px 1px rgba(255, 255, 255, 0.2);

    color: #fff;

    text-shadow:
        0 0 12px hsla(
            var(--fab-color),
            var(--fab-sat),
            var(--fab-light),
            0.8
        );
}

.fab-premium:active {
    transform: scale(0.95);
    box-shadow:
        0 4px 16px rgba(0, 0, 0, 0.4),
        inset 0 2px 8px rgba(0, 0, 0, 0.6);
    transition: all 0.1s ease;
}

.fab-premium:active::after {
    animation: fab-ripple 0.6s ease-out;
}

@keyframes fab-ripple {
    0% {
        transform: scale(0);
        opacity: 1;
    }

    100% {
        transform: scale(2.5);
        opacity: 0;
    }
}

.fab-premium.active {
    background:
        linear-gradient(
            145deg,
            hsla(
                var(--fab-color),
                var(--fab-sat),
                50%,
                0.2
            ) 0%,
            hsla(
                var(--fab-color),
                var(--fab-sat),
                30%,
                0.1
            ) 100%
        ),
        rgba(18, 18, 28, 0.95);

    box-shadow:
        0 8px 32px hsla(
            var(--fab-color),
            var(--fab-sat),
            var(--fab-light),
            0.3
        ),
        0 0 0 2px hsla(
            var(--fab-color),
            var(--fab-sat),
            var(--fab-light),
            0.6
        ),
        inset 0 0 20px hsla(
            var(--fab-color),
            var(--fab-sat),
            var(--fab-light),
            0.1
        );
}

.fab-premium .fab-tooltip {
    position: absolute;
    right: calc(100% + 12px);
    top: 50%;
    transform: translateY(-50%) translateX(10px);

    background: rgba(18, 18, 28, 0.95);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);

    color: #fff;
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);

    opacity: 0;
    pointer-events: none;

    transition:
        all 0.25s cubic-bezier(0.4, 0, 0.2, 1);

    z-index: 10;
}

.fab-premium .fab-tooltip::after {
    content: '';
    position: absolute;
    left: 100%;
    top: 50%;
    transform: translateY(-50%);
    border: 6px solid transparent;
    border-left-color: rgba(18, 18, 28, 0.95);
}

.fab-premium:hover .fab-tooltip {
    opacity: 1;
    transform: translateY(-50%) translateX(0);
}

.fab-premium[data-theme="cyan"] {
    --fab-color: 190;
    --fab-sat: 90%;
    --fab-light: 60%;
}

.fab-premium[data-theme="amber"] {
    --fab-color: 35;
    --fab-sat: 95%;
    --fab-light: 58%;
}

.fab-premium[data-theme="emerald"] {
    --fab-color: 150;
    --fab-sat: 80%;
    --fab-light: 55%;
}

.fab-premium[data-theme="rose"] {
    --fab-color: 340;
    --fab-sat: 90%;
    --fab-light: 65%;
}

.fab-premium[data-theme="violet"] {
    --fab-color: 265;
    --fab-sat: 90%;
    --fab-light: 68%;
}

.fab-premium[data-theme="orange"] {
    --fab-color: 25;
    --fab-sat: 95%;
    --fab-light: 60%;
}

.fab-premium[data-theme="sky"] {
    --fab-color: 212;
    --fab-sat: 92%;
    --fab-light: 66%;
}

.fab-premium[data-theme="gold"] {
    --fab-color: 46;
    --fab-sat: 95%;
    --fab-light: 58%;
}

.fab-premium .fab-icon {
    display: inline-flex;
    line-height: 0;
}

.fab-premium .fab-icon.is-emoji {
    line-height: 1;
}

.fab-premium .fab-icon svg {
    width: 21px;
    height: 21px;
    display: block;
    filter: drop-shadow(0 0 6px hsla(var(--fab-color), var(--fab-sat), var(--fab-light), 0.35));
    transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.fab-premium:hover .fab-icon svg {
    transform: rotate(-6deg) scale(1.05);
}

.fab-premium.onlyfortp {
    display: none;
}

@keyframes fab-slide-in {
    from {
        opacity: 0;
        transform: translateX(100px) scale(0.8);
    }

    to {
        opacity: 1;
        transform: translateX(0) scale(1);
    }
}

.fab-premium {
    animation:
        fab-slide-in
        0.4s
        cubic-bezier(0.34, 1.56, 0.64, 1)
        backwards;
}

.fab-premium:nth-child(1) { animation-delay: 0.05s; }
.fab-premium:nth-child(2) { animation-delay: 0.1s; }
.fab-premium:nth-child(3) { animation-delay: 0.15s; }
.fab-premium:nth-child(4) { animation-delay: 0.2s; }
.fab-premium:nth-child(5) { animation-delay: 0.25s; }
.fab-premium:nth-child(6) { animation-delay: 0.3s; }
.fab-premium:nth-child(7) { animation-delay: 0.35s; }
.fab-premium:nth-child(8) { animation-delay: 0.4s; }

/*
 * Меню находится непосредственно в document.body.
 * Поэтому fixed-координаты задаются относительно экрана,
 * а не относительно трансформированной панели FAB.
 */
#idmymenu.m-menu-panel {
    position: fixed;
    top: 0;
    left: 0;
    right: auto;
    bottom: auto;
    transform: none !important;

    z-index: var(--z-fab, 2147483400);

    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 3px;

    width: min(248px, calc(100vw - 24px));
    min-width: 0;
    height: auto !important;
    max-height: calc(100dvh - 24px);

    padding: 8px;
    margin: 0;

    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;

    background: rgba(20, 22, 34, 0.97);
    backdrop-filter: blur(20px);
    -webkit-backdrop-filter: blur(20px);

    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 16px;

    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.42);
}

/* Не показываем меню, когда JS выставил display:none. */
#idmymenu.m-menu-panel[style*="display: none"] {
    display: none !important;
}

#idmymenu::before,
#idmymenu::after {
    display: none !important;
}

#idmymenu .m-menu-btn {
    box-sizing: border-box;
    display: flex !important;
    align-items: center;
    justify-content: flex-start;
    gap: 11px;

    width: 100%;
    min-width: 0;
    min-height: 42px;
    margin: 0;
    padding: 9px 12px;

    color: #e9ecf5;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 9px;
    box-shadow: none;

    font: 500 13px/1.35 system-ui, sans-serif;
    text-align: left;
    white-space: nowrap;

    cursor: pointer;
    transform: none;
    transition:
        background 0.18s ease,
        border-color 0.18s ease,
        color 0.18s ease;
}

#idmymenu .m-menu-btn:hover,
#idmymenu .m-menu-btn:focus-visible {
    color: #fff;
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.08);
    transform: none;
    outline: none;
}

#idmymenu .m-menu-btn:active {
    background: rgba(255, 255, 255, 0.15);
}

#idmymenu .chmaf-menu-icon {
    flex: 0 0 22px;
    width: 22px;
    font-size: 17px;
    line-height: 1;
    text-align: center;
}

#idmymenu .chmaf-menu-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
}
    `;

    document.head.appendChild(style);
}


// -------------------- SVG-ИКОНКИ ПРАВОЙ ПАНЕЛИ (Lucide) --------------------
const FAB_ICONS = Object.freeze({
    puzzle: '<path d="M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z"/>',
    books: '<path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/>',
    grid: '<rect width="7" height="7" x="3" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="3" rx="1.5"/><rect width="7" height="7" x="14" y="14" rx="1.5"/><rect width="7" height="7" x="3" y="14" rx="1.5"/>',
    history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/><path d="M8 14h.01"/><path d="M12 14h.01"/><path d="M16 14h.01"/><path d="M8 18h.01"/><path d="M12 18h.01"/><path d="M16 18h.01"/>',
    idcard: '<rect width="20" height="16" x="2" y="4" rx="2"/><circle cx="8" cy="11" r="2.5"/><path d="M4.5 17a3.5 3.5 0 0 1 7 0"/><path d="M14 9h5"/><path d="M14 13h5"/>',
    lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>'
});

// Прежние эмодзи — для настройки «Новые иконки → Правая панель» = выкл
const FAB_LEGACY_EMOJI = Object.freeze({
    puzzle: '🧩', books: '📚', grid: '👺', history: '☢',
    calendar: '📅', idcard: '⚜', lightbulb: '💡', wrench: '🛠'
});

const useNewFabIcons = () => localStorage.getItem('newIconsFab') !== '0';

function renderFabIcon(iconElement, icon) {
    if (useNewFabIcons() && FAB_ICONS[icon]) {
        iconElement.classList.remove('is-emoji');
        iconElement.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${FAB_ICONS[icon]}</svg>`;
    } else {
        iconElement.classList.add('is-emoji');
        iconElement.textContent = FAB_LEGACY_EMOJI[icon] || icon;
    }
}

window.addEventListener('chmaf:icons-mode', () => {
    document.querySelectorAll('#rightPanel .fab-premium[data-icon] .fab-icon').forEach(el => {
        renderFabIcon(el, el.closest('.fab-premium').dataset.icon);
    });
});

function createFAB(config) {
    const {
        id,
        icon,
        title,
        theme = 'cyan',
        onClick
    } = config;

    const button = document.createElement('button');

    button.type = 'button';
    button.id = id;
    button.className = 'fab-premium';
    button.dataset.theme = theme;
    button.setAttribute('aria-label', title);

    const iconElement = document.createElement('span');
    iconElement.className = 'fab-icon';
    button.dataset.icon = icon;
    renderFabIcon(iconElement, icon);

    const tooltip = document.createElement('span');
    tooltip.className = 'fab-tooltip';
    tooltip.textContent = title;

    button.append(iconElement, tooltip);

    if (typeof onClick === 'function') {
        button.addEventListener(
            'click',
            onClick,
            { signal: cleanupRegistry.signal }
        );
    }

    return button;
}

function buildSidePanel() {
    document.getElementById('rightPanel')?.remove();

    injectFABStyles();

    const panel = document.createElement('div');
    panel.id = 'rightPanel';

    document.body.appendChild(panel);

    return panel;
}

function addFabButton(
    panel,
    id,
    icon,
    title,
    theme,
    onClick
) {
    const button = createFAB({
        id,
        icon,
        title,
        theme,
        onClick
    });

    panel.appendChild(button);

    return button;
}

/**
 * Ставит меню слева от панели кнопок, верхом вровень с ней.
 * Меряем саму панель, а не кнопку: кнопка увеличивается при наведении.
 */
function positionModuleMenu(menu) {
    const panel = document.getElementById('rightPanel');

    if (!menu || !panel) return;

    const margin = 12;
    const gap = 14;
    const panelRect = panel.getBoundingClientRect();
    const setPx = (name, value) =>
        menu.style.setProperty(name, `${Math.round(value)}px`, 'important');

    // На узком экране меню сжимается, а не заезжает на кнопки
    setPx('max-width', Math.max(200, panelRect.left - gap - margin));

    const menuRect = menu.getBoundingClientRect();
    const lowest = Math.max(margin, window.innerHeight - menuRect.height - margin);

    setPx('left', Math.max(margin, panelRect.left - menuRect.width - gap));
    setPx('top', Math.min(Math.max(margin, panelRect.top), lowest));
}

/**
 * Пока меню открыто, держит его рядом с панелью: она плавно
 * отъезжает, когда открывают или скрывают историю чатов.
 */
function followModuleMenu(menu) {
    let last = '';

    const step = () => {
        const panel = document.getElementById('rightPanel');

        if (!panel || !menu.isConnected || menu.style.display === 'none') return;

        const { left, top } = panel.getBoundingClientRect();
        const now = `${left}|${top}`;

        if (now !== last) {
            last = now;
            positionModuleMenu(menu);
        }

        requestAnimationFrame(step);
    };

    step();
}

function closeModuleMenu() {
    const menu = document.getElementById('chmaf-module-menu');

    if (menu) {
        menu.style.setProperty(
            'display',
            'none',
            'important'
        );
    }

    document
        .getElementById('MainMenuBtn')
        ?.classList.remove('active');
}
window.closeModuleMenu = closeModuleMenu;

/** Пункт меню с кнопкой закрепления. Кнопки рядом, а не одна в другой: так они доступны и с клавиатуры. */
function createModuleMenuRow(item, pinned) {
    const row = document.createElement('div');
    row.className = 'chmaf-menu-row';

    const button = document.createElement('button');
    button.type = 'button';
    button.id = item.id;
    button.className = 'm-menu-btn';

    const iconElement = document.createElement('span');
    iconElement.className = 'chmaf-menu-icon';
    if (item.icon && MODULE_MENU_ICONS[item.icon]) {
        iconElement.innerHTML = moduleMenuIconSvg(item.icon);
        iconElement.style.setProperty('--chmaf-menu-icon-color', item.color || 'currentColor');
    }

    const labelElement = document.createElement('span');
    labelElement.className = 'chmaf-menu-label';
    labelElement.textContent = item.text;

    button.append(iconElement, labelElement);

    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'chmaf-menu-pin';
    pin.dataset.pin = item.id;
    pin.setAttribute('aria-pressed', String(pinned));
    pin.title = pinned ? 'Открепить' : 'Закрепить сверху';
    pin.setAttribute('aria-label', `${pin.title}: ${item.text}`);
    pin.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';

    row.append(button, pin);
    return row;
}

/** Закреплённое сверху, остальное по группам. Каждый пункт в меню один раз: по его id на него нажимают другие модули. */
function renderModuleMenu(menubar, isTP) {
    const available = MODULE_MENU_CONFIG.filter(item => isTP || !item.tp).map(item => item.id);
    const pins = moduleMenuPins().filter(id => available.includes(id));
    const grouped = new Set(MODULE_MENU_GROUPS.flatMap(([, ids]) => ids));

    const sections = [
        ['Закреплено', pins],
        ...MODULE_MENU_GROUPS,
        ['Ещё', available.filter(id => !grouped.has(id))]
    ].map(([title, ids], index) => {
        const shown = index === 0 ? ids : ids.filter(id => available.includes(id) && !pins.includes(id));
        if (!shown.length) return null;

        const section = document.createElement('div');
        section.className = 'chmaf-menu-group';
        section.setAttribute('role', 'group');
        section.setAttribute('aria-label', title);

        const heading = document.createElement('div');
        heading.className = 'chmaf-menu-title';
        heading.textContent = title;

        section.append(heading, ...shown.map(id => createModuleMenuRow(MODULE_MENU_MAP.get(id), index === 0)));
        return section;
    }).filter(Boolean);

    menubar.replaceChildren(...sections);
}

function buildModuleMenu(panel, isTP) {
    injectModuleMenuStyles();

    document.getElementById('chmaf-module-menu')?.remove();

    const menubar = document.createElement('div');

    // Новый ID: старые стили #idmymenu больше не действуют.
    menubar.id = 'chmaf-module-menu';

    // Не добавляем старые классы m-menu-panel и menubarstyle:
    // на них тоже могут действовать стили сайта.
    menubar.style.setProperty(
        'display',
        'none',
        'important'
    );

    renderModuleMenu(menubar, isTP);

    document.body.appendChild(menubar);

    menubar.addEventListener(
        'click',
        event => {
            const pin = event.target instanceof Element
                ? event.target.closest('.chmaf-menu-pin')
                : null;

            if (pin) {
                const { pin: id } = pin.dataset;
                const pins = moduleMenuPins();

                localStorage.setItem(MODULE_MENU_PINS_KEY, JSON.stringify(
                    pins.includes(id) ? pins.filter(other => other !== id) : [...pins, id]
                ));
                renderModuleMenu(menubar, isTP);
                positionModuleMenu(menubar);
                menubar.querySelector(`[data-pin="${id}"]`)?.focus({ preventScroll: true });
                return;
            }

            const button = event.target instanceof Element
                ? event.target.closest('.m-menu-btn')
                : null;

            if (!button || !menubar.contains(button)) return;

            const config = MODULE_MENU_MAP.get(button.id);

            try {
                const result = config?.fn();

                if (result && typeof result.catch === 'function') {
                    result.catch(error => {
                        console.error(
                            `[ChMAF] Ошибка модуля ${button.id}:`,
                            error
                        );

                        window.showCustomAlert?.(
                            `Ошибка модуля: ${button.id}`,
                            'error'
                        );
                    });
                }
            } catch (error) {
                console.error(
                    `[ChMAF] Ошибка модуля ${button.id}:`,
                    error
                );

                window.showCustomAlert?.(
                    `Ошибка модуля: ${button.id}`,
                    'error'
                );
            }

            closeModuleMenu();
        },
        { signal: cleanupRegistry.signal }
    );

    return menubar;
}


function injectModuleMenuStyles() {
    if (document.getElementById('chmaf-module-menu-styles')) {
        return;
    }

    const style = document.createElement('style');
    style.id = 'chmaf-module-menu-styles';

    style.textContent = `
#chmaf-module-menu {
    position: fixed !important;
    right: auto !important;
    bottom: auto !important;
    transform: none !important;
    z-index: var(--z-fab, 2147483400) !important;

    box-sizing: border-box;
    width: min(420px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    padding: 8px;
    margin: 0;
    overflow-x: hidden;
    overflow-y: auto;

    /* Группы одна под другой, в каждой — два столбца. Меню открывается через display:flex */
    flex-direction: column;
    gap: 8px;

    background: rgba(20, 22, 34, 0.97);
    backdrop-filter: blur(20px);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 16px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.42);
}

#chmaf-module-menu .chmaf-menu-group {
    flex: 0 0 auto;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4px;
}

#chmaf-module-menu .chmaf-menu-title {
    grid-column: 1 / -1;
    padding: 2px 4px 0;
    color: #a3adc2;
    font: 600 12px/1.4 system-ui, sans-serif;
}

#chmaf-module-menu .chmaf-menu-row {
    position: relative;
    min-width: 0;
}

#chmaf-module-menu .chmaf-menu-pin {
    position: absolute;
    top: 50%;
    right: 5px;
    width: 28px;
    height: 28px;
    margin: -14px 0 0;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #a3adc2;
    background: transparent;
    border: 0;
    border-radius: 7px;
    box-shadow: none;
    cursor: pointer;
    opacity: 0;
}

#chmaf-module-menu .chmaf-menu-row:hover .chmaf-menu-pin,
#chmaf-module-menu .chmaf-menu-pin:focus-visible,
#chmaf-module-menu .chmaf-menu-pin[aria-pressed="true"] {
    opacity: 1;
}

#chmaf-module-menu .chmaf-menu-pin[aria-pressed="true"] {
    color: #fbbf24;
}

#chmaf-module-menu .chmaf-menu-pin[aria-pressed="true"] svg {
    fill: currentColor;
}

#chmaf-module-menu .chmaf-menu-pin:hover,
#chmaf-module-menu .chmaf-menu-pin:focus-visible {
    color: #fff;
    background: rgba(255, 255, 255, 0.14);
    outline: none;
}

@media (hover: none) {
    #chmaf-module-menu .chmaf-menu-pin { opacity: 1; }
}

#chmaf-module-menu .m-menu-btn {
    box-sizing: border-box;
    display: flex !important;
    align-items: center;
    justify-content: flex-start;
    gap: 9px;

    width: 100%;
    min-height: 40px;
    margin: 0;
    padding: 8px 34px 8px 10px;

    color: #e9ecf5;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.05);
    border-radius: 9px;
    box-shadow: none;

    font: 500 13px/1.35 system-ui, sans-serif;
    text-align: left;
    cursor: pointer;
    transform: none;
}

#chmaf-module-menu .m-menu-btn:hover,
#chmaf-module-menu .m-menu-btn:focus-visible {
    color: #fff;
    background: rgba(255, 255, 255, 0.09);
    border-color: rgba(255, 255, 255, 0.14);
    outline: none;
}

@media (max-width: 460px) {
    #chmaf-module-menu .chmaf-menu-group {
        grid-template-columns: minmax(0, 1fr);
    }
}

#chmaf-module-menu .chmaf-menu-icon {
    flex: 0 0 26px;
    width: 26px;
    height: 26px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 7px;
    color: var(--chmaf-menu-icon-color, currentColor);
    background: color-mix(in srgb, var(--chmaf-menu-icon-color, #94a3b8) 14%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--chmaf-menu-icon-color, #94a3b8) 28%, transparent);
    line-height: 0;
}

#chmaf-module-menu .chmaf-menu-icon svg {
    width: 16px;
    height: 16px;
    display: block;
}

#chmaf-module-menu .chmaf-menu-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
    `;

    document.head.appendChild(style);
}

// Если размер окна изменился при открытом меню,
// пересчитываем его расположение.
window.addEventListener(
    'resize',
    () => {
        const menu = document.getElementById('chmaf-module-menu');

        if (
            menu &&
            getComputedStyle(menu).display !== 'none'
        ) {
            positionModuleMenu(menu);
        }
    },
    { signal: cleanupRegistry.signal }
);

cleanupRegistry.register(() => {
    document.getElementById('chmaf-module-menu')?.remove();
});


// ================================================================
// ОПЕРАТОР И АДРЕСА ШАБЛОНОВ
// ================================================================

function delayMs(ms) {
    return new Promise(resolve => {
        const timeout = setTimeout(() => {
            cleanupRegistry._timeouts.delete(timeout);
            resolve();
        }, ms);

        cleanupRegistry.registerTimeout(timeout);
    });
}

async function waitForOperator(maxMs = 60_000) {
    const startedAt = Date.now();
    let delay = 500;

    while (
        !cleanupRegistry.signal?.aborted &&
        Date.now() - startedAt < maxMs
    ) {
        try {
            if (
                typeof window.whoAmI === 'function' &&
                await window.whoAmI()
            ) {
                return true;
            }
        } catch (error) {
            console.warn('[ChMAF] Ошибка whoAmI:', error);
        }

        await delayMs(delay);
        delay = Math.min(delay * 2, 5000);
    }

    console.warn('[ChMAF] Оператор не идентифицирован');
    return false;
}

async function migrateScriptAddresses() {
    const keys = [
        'KC_addr',
        'TP_addr',
        'KC_addrRzrv',
        'TP_addrRzrv'
    ];

    let data = {};

    try {
        data = await getStorageData(keys);
    } catch (error) {
        console.error(
            '[ChMAF] chrome.storage.local недоступен:',
            error
        );
    }

    if (!data || typeof data !== 'object') {
        data = {};
    }

    const defaults = {
        KC_addr:
            'https://script.google.com/macros/s/' +
            'AKfycbzV8BHtyD3XUcPjZmb9pwwY-2cwAKx8hTRZKVENpKhdCJYe-hF0rpyDVdUIXBUin326Lw/exec',

        TP_addr:
            'https://script.google.com/macros/s/' +
            'AKfycbzsf72GllYQdCGg-L4Jw1qx9iv9Vz3eyiQ9QO81HEnlr0K2DKqy6zvi7IYu77GB6EMU/exec',

        KC_addrRzrv:
            'https://script.google.com/macros/s/' +
            'AKfycbzn2Lv0uuqXG5-mSWHu2W_fAmeeVJ9WVtT1hNNMAj9z9p5I0WLZnydzTcE8z1H5nuaTiQ/exec',

        TP_addrRzrv:
            'https://script.google.com/macros/s/' +
            'AKfycbyL2uTpWRlajHmtRXpjUq2yiPw6f_t-tHoBglkG-ojoA7ksnqMXr0_BXzhZFk31qV7jmQ/exec'
    };

    const missing = {};

    for (const key of keys) {
        if (!data[key]) {
            data[key] = defaults[key];
            missing[key] = defaults[key];
        }
    }

    if (
        Object.keys(missing).length &&
        globalThis.chrome?.storage?.local
    ) {
        try {
            chrome.storage.local.set(missing);
        } catch (error) {
            console.warn(
                '[ChMAF] Не удалось записать адреса:',
                error
            );
        }
    }

    const knownAddresses = new Set(
        keys.map(key => data[key]).filter(Boolean)
    );

    if (!knownAddresses.has(scriptAdr)) {
        const isTP = getOpSection()
            ? isTpOperator()
            : readLocalStorage('tpflag') === 'ТП';

        scriptAdr =
            (
                isTP
                    ? data.TP_addr
                    : data.KC_addr
            ) ||
            DEFAULT_SCRIPT_ADR;

        writeLocalStorage('scriptAdr', scriptAdr);

        console.warn(
            '[ChMAF] Адрес шаблонов обновлён:',
            scriptAdr
        );
    }

    return data;
}

function setupDepartment(data) {
    const section = getOpSection();

    const tpAddress = data?.TP_addr || '';
    const tpReserveAddress = data?.TP_addrRzrv || '';

    const isKC = section
        ? !isTpOperator()
        : tpAddress
            ? (
                scriptAdr !== tpAddress &&
                scriptAdr !== tpReserveAddress
            )
            : readLocalStorage('tpflag') !== 'ТП';

    if (
        isKC &&
        readLocalStorage('hideTaskWindow') === '1'
    ) {
        writeLocalStorage('hideTaskWindow', '0');
    }

    try {
        if (isKC) {
            prepKC();
        } else {
            prepTp();
        }
    } catch (error) {
        console.error(
            '[ChMAF] Ошибка настройки отдела:',
            error
        );
    }
}

function startBackgroundTasks() {
    if (!window.__chmafCtrlKeysBound) {
        window.__chmafCtrlKeysBound = true;

        const onKeyDown = event => {
            if (event.key === 'Control') {
                bool = 1;
            }
        };

        const onKeyUp = event => {
            if (event.key === 'Control') {
                bool = 0;
            }
        };

        const onBlur = () => {
            bool = 0;
        };

        window.addEventListener(
            'keydown',
            onKeyDown,
            { signal: cleanupRegistry.signal }
        );

        window.addEventListener(
            'keyup',
            onKeyUp,
            { signal: cleanupRegistry.signal }
        );

        window.addEventListener(
            'blur',
            onBlur,
            { signal: cleanupRegistry.signal }
        );

        cleanupRegistry.register(() => {
            window.__chmafCtrlKeysBound = false;
        });
    }

    if (checkchatsIntervalId !== null) {
        cleanupRegistry.clearInterval(checkchatsIntervalId);
    }

    checkchatsIntervalId = cleanupRegistry.registerInterval(
        setInterval(() => {
            try {
                window.checkchats?.();
            } catch (error) {
                console.error(
                    '[ChMAF] Ошибка checkchats:',
                    error
                );
            }
        }, 1000)
    );
}


// ================================================================
// ОРКЕСТРАТОР И SPA-НАВИГАЦИЯ
// ================================================================

let lastPath = location.pathname;
let lastInitializedPath = '';

let moveAgainScheduled = false;
let moveAgainRunning = false;

let retryOperatorTimeoutId = null;
let lastDepartmentData = {};

function scheduleOperatorRetry() {
    if (retryOperatorTimeoutId !== null) {
        return;
    }

    retryOperatorTimeoutId = cleanupRegistry.registerTimeout(
        setTimeout(async () => {
            const timeoutId = retryOperatorTimeoutId;

            retryOperatorTimeoutId = null;
            cleanupRegistry._timeouts.delete(timeoutId);

            if (location.pathname === '/login') {
                return;
            }

            try {
                const ready = await waitForOperator(30_000);

                if (cleanupRegistry.signal?.aborted || location.pathname === '/login') {
                    return;
                }

                if (!ready) {
                    scheduleOperatorRetry(); // пробуем, пока AutoFAQ не отдаст имя
                    return;
                }

                const data = await migrateScriptAddresses();
                lastDepartmentData = data;

                const panel = document.getElementById(
                    'rightPanel'
                );

                if (!panel) return;

                buildModuleMenu(panel, isTpOperator());
                setupDepartment(data);

                console.log(
                    '[ChMAF] Оператор идентифицирован после повторной попытки'
                );
            } catch (error) {
                console.error(
                    '[ChMAF] Ошибка повторной идентификации:',
                    error
                );
            }
        }, 15_000)
    );
}

async function move_again_AF() {
    const panel = document.getElementById('rightPanel');

    if (location.pathname === '/login') {
        closeModuleMenu();

        if (panel) {
            panel.style.display = 'none';
        }

        return;
    }

    if (panel && panel.children.length) {
        panel.style.display = '';

        if (getOpSection() && lastDepartmentData) {
            buildModuleMenu(panel, isTpOperator());
            setupDepartment(lastDepartmentData);
        } else if (!moveAgainRunning) {
            scheduleOperatorRetry();
        }

        return;
    }

    if (moveAgainRunning) {
        return;
    }

    moveAgainRunning = true;

    try {
        console.log(
            '[ChMAF] Инициализация:',
            location.pathname
        );

        const operatorPromise = waitForOperator();

        const dataPromise = migrateScriptAddresses()
            .catch(error => {
                console.error(
                    '[ChMAF] Ошибка миграции адресов:',
                    error
                );

                return {};
            });

        // Не блокируем построение панели, но не загружаем
        // шаблоны по старому адресу.
        void dataPromise
            .then(() => getText())
            .catch(error => {
                console.error(
                    '[ChMAF] Ошибка загрузки шаблонов:',
                    error
                );
            });

        const newPanel = buildSidePanel();

        window.__chmafPanel = newPanel;
        lastInitializedPath = location.pathname;

        addFabButton(
            newPanel,
            'scriptBut',
            'puzzle',
            'Шаблоны',
            'emerald',
            () => {
                const element = document.getElementById(
                    'AF_helper'
                );

                if (!element) {
                    window.createAndShowButton?.(
                        'Панель шаблонов ещё не построена.',
                        'warning'
                    );

                    return;
                }

                const hidden =
                    getComputedStyle(element).display === 'none';

                element.style.display = hidden
                    ? 'flex'
                    : 'none';

                document
                    .getElementById('scriptBut')
                    ?.classList.toggle('active', hidden);
            }
        );

        addFabButton(
            newPanel,
            'themes',
            'books',
            'Темы',
            'violet',
            () => window.getThemesButtonPress?.()
        );

        addFabButton(
            newPanel,
            'MainMenuBtn',
            'grid',
            'Меню',
            'rose',
            () => {
                let menu = document.getElementById('chmaf-module-menu');

                if (!menu) {
                    menu = buildModuleMenu(newPanel, isTpOperator());
                }

                const isClosed =
                    getComputedStyle(menu).display === 'none';

                if (isClosed) {
                    // Сначала показываем: иначе невозможно измерить высоту.
                    menu.style.setProperty(
                        'display',
                        'flex',
                        'important'
                    );

                    followModuleMenu(menu);
                } else {
                    closeModuleMenu();
                }

                document
                    .getElementById('MainMenuBtn')
                    ?.classList.toggle('active', isClosed);
            }
        );

        buildModuleMenu(newPanel, isTpOperator());

        addFabButton(
            newPanel,
            'opennewcat',
            'history',
            'История чатов',
            'amber',
            () => window.getopennewcatButtonPress?.()
        );

        startBackgroundTasks();

        const [operatorReady, data] = await Promise.all([
            operatorPromise,
            dataPromise
        ]);

        lastDepartmentData = data;

        if (location.pathname === '/login') {
            closeModuleMenu();
            newPanel.style.display = 'none';
            return;
        }

        buildModuleMenu(newPanel, isTpOperator());

        if (operatorReady) {
            setupDepartment(data);
        } else {
            scheduleOperatorRetry();
        }

        console.log('[ChMAF] Инициализация завершена');
    } catch (error) {
        console.error(
            '[ChMAF] Критическая ошибка инициализации:',
            error
        );

        window.showCustomAlert?.(
            'Ошибка инициализации. Перезагрузите страницу.',
            'error'
        );
    } finally {
        moveAgainRunning = false;
    }
}

function scheduleMoveAgain(delay = 1500) {
    if (moveAgainScheduled) {
        return;
    }

    moveAgainScheduled = true;

    const timeoutId = setTimeout(() => {
        cleanupRegistry._timeouts.delete(timeoutId);
        moveAgainScheduled = false;

        void move_again_AF();
    }, delay);

    cleanupRegistry.registerTimeout(timeoutId);
}

function checkPathChange() {
    const currentPath = location.pathname;

    if (currentPath === lastPath) {
        return;
    }

    lastPath = currentPath;

    console.log(
        '[ChMAF] Путь изменился:',
        currentPath
    );

    scheduleMoveAgain(
        currentPath === '/login' ? 0 : 1500
    );
}

if (lastPath !== '/login') {
    scheduleMoveAgain(3000);
}

{
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function (...args) {
        const result = originalPushState.apply(this, args);
        checkPathChange();
        return result;
    };

    history.replaceState = function (...args) {
        const result = originalReplaceState.apply(this, args);
        checkPathChange();
        return result;
    };

    window.addEventListener(
        'popstate',
        checkPathChange,
        { signal: cleanupRegistry.signal }
    );

    window.addEventListener(
        'hashchange',
        checkPathChange,
        { signal: cleanupRegistry.signal }
    );

    cleanupRegistry.register(() => {
        if (history.pushState !== originalPushState) {
            history.pushState = originalPushState;
        }

        if (history.replaceState !== originalReplaceState) {
            history.replaceState = originalReplaceState;
        }
    });
}

cleanupRegistry.registerInterval(
    setInterval(checkPathChange, 700)
);


// ================================================================
// НАСТРОЙКА ОТДЕЛА
// ================================================================

function prepTp() {
    const panel = document.getElementById('rightPanel');

    if (!panel) return;

    document
        .querySelectorAll('.onlyfortp:not(.fab-premium)')
        .forEach(element => {
            if (
                element.id === 'TestUsers' ||
                element.closest('#TestUsers') ||
                element.classList.contains('extwindows') ||
                element.classList.contains('testuserwindow')
            ) {
                return;
            }

            element.style.removeProperty('display');
        });

    function create(id, icon, title, theme, handler) {
        const existing = panel.querySelector(
            `#${CSS.escape(id)}`
        );

        if (existing) {
            existing.style.setProperty(
                'display',
                'flex',
                'important'
            );

            return;
        }

        if (typeof handler !== 'function') {
            console.warn(
                `[ChMAF] Модуль кнопки ${id} недоступен`
            );

            return;
        }

        const button = createFAB({
            id,
            icon,
            title,
            theme,
            onClick: handler
        });

        button.classList.add('onlyfortp');

        button.style.setProperty(
            'display',
            'flex',
            'important'
        );

        panel.appendChild(button);
    }

    create(
        'datsyCalendar',
        'calendar',
        'Datsy',
        'sky',
        () => window.getdatsyCalendarButtonPress?.()
    );

    create(
        'butServ',
        'idcard',
        'Сервисы',
        'gold',
        function () {
            const serviceWindow = document.getElementById(
                'AF_Service'
            );

            if (!serviceWindow) {
                return;
            }

            const visible =
                getComputedStyle(serviceWindow).display !==
                'none';

            serviceWindow.style.display = visible
                ? 'none'
                : '';

            this.classList.toggle('active', !visible);
        }
    );

    create(
        'knowledgeCenter',
        'lightbulb',
        'БЗ',
        'gold',
        () => window.getknowledgeCenterButtonPress?.()
    );

    create(
        'taskBut',
        'wrench',
        'Задачи',
        'orange',
        () => window.gettaskButButtonPress?.()
    );

    if (
        timerHideButtonsIntervalId === null &&
        typeof window.timerHideButtons === 'function'
    ) {
        timerHideButtonsIntervalId =
            cleanupRegistry.registerInterval(
                setInterval(() => {
                    try {
                        window.timerHideButtons?.();
                    } catch (error) {
                        console.error(
                            '[ChMAF] timerHideButtons:',
                            error
                        );
                    }
                }, 500)
            );
    }
}

function prepKC() {
    const languageSwitcher = document.querySelector(
        '.user_menu-language_switcher'
    );

    if (languageSwitcher) {
        languageSwitcher.style.display =
            readLocalStorage('disablelpmwindow') === '1'
                ? 'none'
                : '';
    }

    document
        .querySelectorAll('.onlyfortp')
        .forEach(element => {
            element.style.setProperty(
                'display',
                'none',
                'important'
            );
        });

    document
        .querySelectorAll('.onlyforkc')
        .forEach(element => {
            element.style.removeProperty('display');
        });

    if (timerHideButtonsIntervalId !== null) {
        cleanupRegistry.clearInterval(
            timerHideButtonsIntervalId
        );

        timerHideButtonsIntervalId = null;
    }
}

window.prepTp = prepTp;
window.prepKC = prepKC;


// ================================================================
// ЗАПРОСЫ И ШАБЛОНЫ
// ================================================================

async function fetchGasJson(url, timeoutMs = 15_000) {
    let parsedUrl;

    try {
        parsedUrl = new URL(url);
    } catch {
        throw new Error('Некорректный адрес шаблонов');
    }

    if (parsedUrl.protocol !== 'https:') {
        throw new Error(
            'Адрес шаблонов должен использовать HTTPS'
        );
    }

    // Адрес приходит из настроек/localStorage, доступного странице:
    // разрешаем только Google Apps Script, иначе импорт настроек
    // мог бы перенаправить загрузку шаблонов на чужой сервер.
    const GAS_HOSTS = ['script.google.com', 'script.googleusercontent.com'];
    if (!GAS_HOSTS.includes(parsedUrl.hostname)) {
        throw new Error(
            'Адрес шаблонов должен быть на script.google.com'
        );
    }

    const controller = new AbortController();

    const timeoutId = setTimeout(
        () => controller.abort(),
        timeoutMs
    );

    const globalSignal = cleanupRegistry.signal;
    const abortWithGlobal = () => controller.abort();

    globalSignal?.addEventListener(
        'abort',
        abortWithGlobal,
        { once: true }
    );

    let directError = null;

    try {
        try {
            const response = await fetch(
                parsedUrl.href,
                { signal: controller.signal }
            );

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const text = await response.text();

            if (text.trim().startsWith('<')) {
                throw new Error(
                    'Сервер вернул HTML вместо JSON'
                );
            }

            try {
                return JSON.parse(text);
            } catch {
                throw new Error(
                    'Сервер вернул некорректный JSON'
                );
            }
        } catch (error) {
            directError = error;

            // Прямой запрос мог зависнуть (GAS режется сетью/прокси) — это не конец:
            // background-запрос идёт другим путём. Выходим только при глобальной отмене.
            if (globalSignal?.aborted) {
                throw new Error(
                    'Таймаут загрузки шаблонов'
                );
            }

            console.warn(
                '[ChMAF] Прямой запрос не удался; пробуем background:',
                error
            );
        }

        if (!globalThis.chrome?.runtime?.sendMessage) {
            throw (
                directError ||
                new Error('API расширения недоступно')
            );
        }

        const answer = await new Promise((resolve, reject) => {
            let settled = false;

            const finish = (error, value) => {
                if (settled) {
                    return;
                }

                settled = true;
                clearTimeout(fallbackTimeout);

                if (error) {
                    reject(error);
                } else {
                    resolve(value);
                }
            };

            const fallbackTimeout = setTimeout(
                () => finish(
                    new Error(
                        'Таймаут background-запроса'
                    )
                ),
                timeoutMs
            );

            try {
                chrome.runtime.sendMessage(
                    {
                        action: 'getFetchRequest',
                        fetchURL: parsedUrl.href
                    },
                    response => {
                        const error = chrome.runtime.lastError;

                        if (error) {
                            finish(new Error(error.message));
                            return;
                        }

                        if (!response?.success) {
                            finish(
                                new Error(
                                    response?.error ||
                                    'Background-запрос завершился с ошибкой'
                                )
                            );

                            return;
                        }

                        finish(
                            null,
                            response.fetchAnswer ??
                            response.fetchansver
                        );
                    }
                );
            } catch (error) {
                finish(error);
            }
        });

        if (
            typeof answer === 'object' &&
            answer !== null
        ) {
            return answer;
        }

        const text = String(answer ?? '');

        if (text.trim().startsWith('<')) {
            throw new Error(
                'Background вернул HTML вместо JSON'
            );
        }

        try {
            return JSON.parse(text);
        } catch {
            throw new Error(
                'Background вернул некорректный JSON'
            );
        }
    } finally {
        clearTimeout(timeoutId);

        globalSignal?.removeEventListener(
            'abort',
            abortWithGlobal
        );
    }
}

let getTextPromise = null;

function getText() {
    if (getTextPromise) {
        return getTextPromise;
    }

    getTextPromise = loadTextWithRetries()
        .finally(() => {
            getTextPromise = null;
        });

    return getTextPromise;
}

// ---------------- Локальный кэш шаблонов ----------------
// Шаблоны хранятся в chrome.storage.local (по адресу скрипта, т.к. у КЦ и ТП
// они разные). Панель берёт их из кэша мгновенно и работает, даже если
// script.google.com заблокирован; свежая версия подтягивается в фоне.
const TPL_CACHE_PREFIX = 'chmafTplCache:';
const TPL_SYNC_INTERVAL_MS = 30 * 60 * 1000;

function tplCacheKey(address) {
    const m = String(address || '').match(/\/s\/([^/]+)\//);
    return TPL_CACHE_PREFIX + (m ? m[1] : 'default');
}

async function readTplCache(address) {
    if (!globalThis.chrome?.storage?.local) return null;
    const key = tplCacheKey(address);
    try {
        const data = await chrome.storage.local.get(key);
        const entry = data?.[key];
        return Array.isArray(entry?.rows) && entry.rows.length ? entry : null;
    } catch (error) {
        console.warn('[ChMAF] Не удалось прочитать кэш шаблонов:', error);
        return null;
    }
}

async function writeTplCache(address, rows) {
    if (!globalThis.chrome?.storage?.local) return;
    try {
        await chrome.storage.local.set({
            [tplCacheKey(address)]: { ts: Date.now(), rows }
        });
    } catch (error) {
        console.warn('[ChMAF] Не удалось записать кэш шаблонов:', error);
    }
}

function applyTemplates(rows) {
    table = rows;
    try {
        window.refreshTemplates?.();
    } catch (error) {
        console.error('[ChMAF] Ошибка обновления интерфейса шаблонов:', error);
    }
}

async function loadTextWithRetries() {
    const currentAddress = scriptAdr;
    const cached = await readTplCache(currentAddress);

    // 1) Мгновенно показываем кэш, если таблица ещё пуста
    if (cached && (!Array.isArray(table) || !table.length)) {
        applyTemplates(cached.rows);
        console.log(`[ChMAF] Шаблоны из кэша: ${cached.rows.length} строк`);
    }

    // 2) Сверяемся с сервером. Есть кэш — тихо и коротко, нет — как раньше
    const maxRetries = cached ? 2 : 5;
    const quiet = Boolean(cached);
    let lastError = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        if (cleanupRegistry.signal?.aborted) {
            return cached ? cached.rows : undefined;
        }

        try {
            if (attempt > 1 && !quiet) {
                window.showCustomAlert?.(
                    `Повторная загрузка шаблонов: ${attempt}/${maxRetries}`,
                    'info'
                );
            }

            const json = await fetchGasJson(currentAddress);

            if (!Array.isArray(json?.result) || !json.result.length) {
                throw new Error('В ответе нет непустого массива result');
            }

            const changed =
                !cached ||
                JSON.stringify(cached.rows) !== JSON.stringify(json.result);

            if (changed) {
                await writeTplCache(currentAddress, json.result);
                applyTemplates(json.result);
                console.log(`[ChMAF] Шаблоны обновлены с сервера: ${json.result.length} строк`);
                if (cached) {
                    window.showCustomAlert?.('Шаблоны обновлены до свежей версии.', 'success');
                }
            } else {
                await writeTplCache(currentAddress, json.result); // обновим ts
                console.log('[ChMAF] Шаблоны актуальны (совпадают с кэшем)');
            }

            if (attempt > 1 && !quiet) {
                window.showCustomAlert?.('Шаблоны успешно загружены.', 'success');
            }

            return table;
        } catch (error) {
            lastError = error;

            console.warn(
                `[ChMAF] Загрузка шаблонов: попытка ${attempt}/${maxRetries}`,
                error
            );

            if (attempt < maxRetries) {
                const delay = 2 ** attempt * 1000;
                if (!quiet) {
                    window.showCustomAlert?.(
                        `Не удалось загрузить шаблоны. Повтор через ${delay / 1000} сек.`,
                        'warning'
                    );
                }
                await delayMs(delay);
            }
        }
    }

    console.error('[ChMAF] Шаблоны не загружены с сервера:', lastError);

    if (cached) {
        // Сервер недоступен (блокировка и т.п.) — работаем по локальной копии
        const days = Math.floor((Date.now() - (cached.ts || 0)) / 86400000);
        window.showCustomAlert?.(
            `Сервер шаблонов недоступен — используется сохранённая копия${days > 0 ? ` (${days} дн. назад)` : ''}.`,
            'warning'
        );
        return cached.rows;
    }

    window.showCustomAlert?.(
        'Не удалось загрузить шаблоны после пяти попыток. Проверьте соединение.',
        'error'
    );

    return null;
}

// Периодическая сверка с сервером, пока вкладка открыта
if (!window.__chmafTplSyncTimer) {
    window.__chmafTplSyncTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
            getText().catch(() => { });
        }
    }, TPL_SYNC_INTERVAL_MS);
    cleanupRegistry.signal?.addEventListener(
        'abort',
        () => {
            clearInterval(window.__chmafTplSyncTimer);
            window.__chmafTplSyncTimer = null;
        },
        { once: true }
    );
}

window.getText = getText;


// ================================================================
// УВЕДОМЛЕНИЯ
// ================================================================

// Легаси-тосты (light DOM, иконки ✓ ✕ ⚠ ℹ) — единая система
// уведомлений расширения по решению автора.
(() => {
    const MAX_TOASTS = 5;
    const activeToasts = [];

    window.showCustomAlert = (
        message,
        type = 'info',
        opts = {}
    ) => {
        let normalizedType = type;
        const text = String(message ?? '');

        if (type === 'message') {
            if (/error|ошибка|fail|не удалось|не получилось|нет связи|нет ответа|не отправ(?:лен|ил)/i.test(text)) {
                normalizedType = 'error';
            } else if (/warning|внимание/i.test(text)) {
                normalizedType = 'warning';
            } else if (
                /success|успешно|скопирован|создан/i.test(text)
            ) {
                normalizedType = 'success';
            } else {
                normalizedType = 'info';
            }
        }

        if (
            ![
                'success',
                'error',
                'warning',
                'info'
            ].includes(normalizedType)
        ) {
            normalizedType = 'info';
        }

        // Такое же уведомление уже на экране — увеличиваем счётчик, а не занимаем угол копиями
        const same = opts.action ? null : activeToasts.find(item =>
            item.chmafKey === `${normalizedType}|${opts.title || ''}|${text}`
        );

        if (same) {
            same.chmafRepeat();
            return same;
        }

        let container = document.getElementById(
            'chmaf-toast-container'
        );

        if (!container) {
            container = document.createElement('div');
            container.id = 'chmaf-toast-container';
            document.body.appendChild(container);
        }

        while (activeToasts.length >= MAX_TOASTS) {
            const oldest = activeToasts.shift();
            oldest?.remove();
        }

        const requestedDuration = Number(opts.duration);

        const duration =
            Number.isFinite(requestedDuration) &&
                requestedDuration > 0
                ? requestedDuration
                : normalizedType === 'error'
                    ? 6000
                    : 4000;

        const defaultTitle = {
            success: 'Успешно',
            error: 'Ошибка',
            warning: 'Внимание',
            info: 'Информация'
        };

        const icons = {
            success: '✓',
            error: '✕',
            warning: '⚠',
            info: 'ℹ'
        };

        const toast = document.createElement('div');

        toast.className =
            `chmaf-toast ${normalizedType}`;

        toast.setAttribute(
            'role',
            normalizedType === 'error'
                ? 'alert'
                : 'status'
        );

        const iconElement = document.createElement('div');
        iconElement.className = 'chmaf-toast-icon';
        iconElement.textContent = icons[normalizedType];

        const contentElement = document.createElement('div');
        contentElement.className = 'chmaf-toast-content';

        const titleElement = document.createElement('div');
        titleElement.className = 'chmaf-toast-title';
        titleElement.textContent = String(
            opts.title ||
            defaultTitle[normalizedType]
        );

        const messageElement = document.createElement('div');
        messageElement.className = 'chmaf-toast-msg';
        messageElement.textContent = text;
        messageElement.style.whiteSpace = 'pre-line';

        contentElement.append(
            titleElement,
            messageElement
        );

        // Кнопка в тосте: «Вернуть», «Отменить»… opts.action = { label, onClick }
        if (opts.action && typeof opts.action.onClick === 'function') {
            const actionButton = document.createElement('button');
            actionButton.type = 'button';
            actionButton.className = 'chmaf-toast-action';
            actionButton.textContent = String(opts.action.label || 'Отменить');
            actionButton.addEventListener('click', event => {
                event.stopPropagation();
                closeToast();
                opts.action.onClick();
            });
            contentElement.appendChild(actionButton);
        }

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'chmaf-toast-close';
        closeButton.textContent = '×';

        closeButton.setAttribute(
            'aria-label',
            'Закрыть уведомление'
        );

        const progressElement = document.createElement('div');
        progressElement.className = 'chmaf-toast-progress';

        progressElement.style.transition =
            `transform ${duration}ms linear`;

        progressElement.style.transform = 'scaleX(1)';

        toast.append(
            iconElement,
            contentElement,
            closeButton,
            progressElement
        );

        container.appendChild(toast);
        activeToasts.push(toast);

        requestAnimationFrame(() => {
            if (toast.isConnected) {
                progressElement.style.transform = 'scaleX(0)';
            }
        });

        let closed = false;
        let timer = null;
        let remaining = duration;
        let startedAt = Date.now();

        function removeFromList() {
            const index = activeToasts.indexOf(toast);

            if (index !== -1) {
                activeToasts.splice(index, 1);
            }
        }

        function closeToast() {
            if (closed) {
                return;
            }

            closed = true;
            toast.chmafKey = '';
            clearTimeout(timer);
            toast.classList.add('closing');

            setTimeout(() => {
                toast.remove();
                removeFromList();
            }, 300);
        }

        closeButton.addEventListener('click', event => {
            event.stopPropagation();
            closeToast();
        });

        toast.addEventListener('click', closeToast);

        timer = setTimeout(closeToast, duration);

        toast.addEventListener('mouseenter', () => {
            if (closed) {
                return;
            }

            clearTimeout(timer);

            remaining -= Date.now() - startedAt;
            remaining = Math.max(remaining, 500);

            // Полоска замирает там, где была
            progressElement.style.transition = 'none';
            progressElement.style.transform = `scaleX(${remaining / duration})`;
        });

        toast.addEventListener('mouseleave', () => {
            if (closed) {
                return;
            }

            startedAt = Date.now();

            progressElement.style.transition =
                `transform ${remaining}ms linear`;

            progressElement.style.transform = 'scaleX(0)';

            timer = setTimeout(closeToast, remaining);
        });

        if (!opts.action) {
            let repeats = 1;
            const counter = document.createElement('span');
            counter.style.marginLeft = '6px';

            toast.chmafKey = `${normalizedType}|${opts.title || ''}|${text}`;
            toast.chmafRepeat = () => {
                counter.textContent = `×${++repeats}`;
                titleElement.append(counter);
                remaining = duration;

                if (toast.matches(':hover')) {
                    progressElement.style.transform = 'scaleX(1)';
                    startedAt = Date.now();
                    return;
                }

                clearTimeout(timer);
                startedAt = Date.now();
                progressElement.style.transition = 'none';
                progressElement.style.transform = 'scaleX(1)';
                void progressElement.offsetWidth; // начать полоску заново
                progressElement.style.transition = `transform ${duration}ms linear`;
                progressElement.style.transform = 'scaleX(0)';
                timer = setTimeout(closeToast, duration);
            };
        }

        return toast;
    };
})();

// ================================================================
// ДИАЛОГИ (единые для всех модулей)
// ================================================================
// chmafDialog.confirm — вопрос в тосте: страницу не закрывает, работать можно дальше.
// Esc или «Отмена» — отказ, без ответа за 20 с — тоже отказ. modal: true — прежнее окно
// по центру, для действий, которые нельзя отменить и легко нажать случайно.
// chmafDialog.prompt / .alert — модальные окна (focus trap, Esc, Enter). Другие модули используют так:
//   if (await chmafDialog.confirm({ title, message })) { ... }
//   const name = await chmafDialog.prompt({ title, label });
(() => {
    let openLayers = 0;

    function buildDialog({
        title,
        message,
        okText,
        cancelText,
        danger = false,
        withInput = false,
        inputValue = '',
        placeholder = ''
    }) {
        const backdrop = document.createElement('div');
        backdrop.className = 'glass-modal-backdrop';

        const dialog = document.createElement('div');
        dialog.className = 'glass-panel glass-modal';
        dialog.style.width = 'min(440px, 92vw)';
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        if (title) dialog.setAttribute('aria-label', title);

        const header = document.createElement('div');
        header.className = 'glass-modal-header';

        const titleEl = document.createElement('h3');
        titleEl.className = 'glass-modal-title';
        if (title) titleEl.textContent = title;
        header.appendChild(titleEl);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'glass-modal-close';
        closeBtn.setAttribute('aria-label', 'Закрыть');
        closeBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
        header.appendChild(closeBtn);

        const body = document.createElement('div');
        body.className = 'glass-modal-body';

        if (message) {
            const msgEl = document.createElement('div');
            msgEl.style.cssText = 'font-size:var(--font-size-base);color:var(--text-secondary);line-height:1.5;white-space:pre-line;';
            msgEl.textContent = message;
            body.appendChild(msgEl);
        }

        let input = null;
        if (withInput) {
            input = document.createElement('input');
            input.type = 'text';
            input.className = 'glass-input';
            input.value = inputValue;
            input.placeholder = placeholder;
            input.style.marginTop = 'var(--space-md)';
            body.appendChild(input);
        }

        const footer = document.createElement('div');
        footer.className = 'glass-modal-footer';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'glass-btn';
        cancelBtn.textContent = cancelText;

        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = danger ? 'glass-btn glass-btn-danger' : 'glass-btn glass-btn-primary';
        okBtn.textContent = okText;

        footer.append(cancelBtn, okBtn);
        dialog.append(header, body, footer);
        backdrop.appendChild(dialog);

        return { backdrop, dialog, closeBtn, cancelBtn, okBtn, input };
    }

    function runDialog(parts, { resolveOnOk, resolveOnCancel }) {
        const { backdrop, dialog, closeBtn, cancelBtn, okBtn, input } = parts;

        const previouslyFocused = document.activeElement;
        openLayers += 1;

        function finish(result) {
            if (backdrop.dataset.closed === '1') return;
            backdrop.dataset.closed = '1';
            openLayers = Math.max(0, openLayers - 1);
            document.removeEventListener('keydown', onKeydown, true);
            backdrop.remove();
            if (previouslyFocused instanceof HTMLElement) {
                previouslyFocused.focus();
            }
            result();
        }

        function onKeydown(event) {
            if (event.key === 'Escape') {
                event.stopPropagation();
                finish(resolveOnCancel);
                return;
            }
            if (event.key === 'Enter' && event.target !== cancelBtn && event.target !== closeBtn) {
                event.preventDefault();
                finish(resolveOnOk);
                return;
            }
            if (event.key === 'Tab') {
                // Focus trap: цикл по интерактивным элементам диалога
                const focusables = dialog.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
                if (!focusables.length) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }

        okBtn.addEventListener('click', () => finish(resolveOnOk));
        cancelBtn.addEventListener('click', () => finish(resolveOnCancel));
        closeBtn.addEventListener('click', () => finish(resolveOnCancel));
        backdrop.addEventListener('mousedown', (event) => {
            if (event.target === backdrop) finish(resolveOnCancel);
        });

        document.addEventListener('keydown', onKeydown, true);
        document.body.appendChild(backdrop);

        if (input) {
            input.focus();
            input.select();
        } else {
            okBtn.focus();
        }
    }

    const ASK_TIMEOUT_MS = 20_000;
    let cancelOpenAsk = null;

    /** Вопрос в тосте. Одновременно открыт один: новый вопрос отменяет прежний. */
    function askInToast({ title, message, okText, cancelText, danger }) {
        cancelOpenAsk?.();
        return new Promise(resolve => {
            let container = document.getElementById('chmaf-toast-container');
            if (!container) {
                container = document.createElement('div');
                container.id = 'chmaf-toast-container';
                document.body.appendChild(container);
            }

            const toast = document.createElement('div');
            toast.className = `chmaf-toast chmaf-toast-ask ${danger ? 'warning' : 'info'}`;
            toast.setAttribute('role', 'alertdialog');
            toast.setAttribute('aria-label', title);

            const contentElement = document.createElement('div');
            contentElement.className = 'chmaf-toast-content';
            const titleElement = document.createElement('div');
            titleElement.className = 'chmaf-toast-title';
            titleElement.textContent = title;
            const messageElement = document.createElement('div');
            messageElement.className = 'chmaf-toast-msg';
            messageElement.style.whiteSpace = 'pre-line';
            messageElement.textContent = message;

            const buttons = document.createElement('div');
            buttons.className = 'chmaf-toast-buttons';
            const okButton = document.createElement('button');
            okButton.type = 'button';
            okButton.className = 'chmaf-toast-action is-main';
            okButton.textContent = okText;
            const cancelButton = document.createElement('button');
            cancelButton.type = 'button';
            cancelButton.className = 'chmaf-toast-action';
            cancelButton.textContent = cancelText || 'Отмена';
            buttons.append(okButton, cancelButton);

            contentElement.append(titleElement, messageElement, buttons);
            toast.appendChild(contentElement);
            container.prepend(toast);

            const previouslyFocused = document.activeElement;
            let done = false;
            const finish = result => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                document.removeEventListener('keydown', onKeydown, true);
                if (cancelOpenAsk === cancel) cancelOpenAsk = null;
                const hadFocus = toast.contains(document.activeElement);
                toast.remove();
                if (hadFocus && previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
                resolve(result);
            };
            const cancel = () => finish(false);
            const onKeydown = event => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                cancel();
            };

            okButton.addEventListener('click', () => finish(true));
            cancelButton.addEventListener('click', cancel);
            document.addEventListener('keydown', onKeydown, true);
            const timer = setTimeout(cancel, ASK_TIMEOUT_MS);
            cancelOpenAsk = cancel;
            okButton.focus({ preventScroll: true });
        });
    }

    window.chmafDialog = {
        /** Promise<boolean> — true, если нажата кнопка подтверждения */
        confirm({
            title = 'Подтверждение',
            message = '',
            okText = 'Подтвердить',
            cancelText = 'Отмена',
            danger = false,
            modal = false
        } = {}) {
            if (!modal) return askInToast({ title, message, okText, cancelText, danger });
            return new Promise((resolve) => {
                const parts = buildDialog({ title, message, okText, cancelText, danger });
                runDialog(parts, {
                    resolveOnOk: () => resolve(true),
                    resolveOnCancel: () => resolve(false)
                });
            });
        },

        /** Promise<string|null> — текст или null при отмене (как у prompt) */
        prompt({
            title = 'Ввод',
            message = '',
            label = '',
            value = '',
            placeholder = '',
            okText = 'OK',
            cancelText = 'Отмена'
        } = {}) {
            return new Promise((resolve) => {
                const parts = buildDialog({
                    title,
                    message: message || label,
                    okText,
                    cancelText,
                    withInput: true,
                    inputValue: value,
                    placeholder
                });
                runDialog(parts, {
                    resolveOnOk: () => resolve(parts.input.value),
                    resolveOnCancel: () => resolve(null)
                });
            });
        },

        /** Promise<void> — информационное окно с одной кнопкой */
        alert({
            title = 'Информация',
            message = '',
            okText = 'Понятно'
        } = {}) {
            return new Promise((resolve) => {
                const parts = buildDialog({ title, message, okText, cancelText: '' });
                parts.cancelBtn.remove();
                runDialog(parts, {
                    resolveOnOk: () => resolve(),
                    resolveOnCancel: () => resolve()
                });
            });
        }
    };
})();

// ================================================================
// СКЕЛЕТОНЫ ЗАГРУЗКИ
// ================================================================
// HTML-строка заглушки на время загрузки данных (классы
// .chmaf-skeleton* из design-system.css). Использование:
//   el.innerHTML = chmafSkeletons(4);                  // 4 строки-текста
//   el.innerHTML = chmafSkeletons(5, { dot: true });   // строки с аватаром
function chmafSkeletons(count = 3, { dot = false } = {}) {
    const widths = [92, 78, 88, 70, 84, 62];
    const rows = [];

    for (let i = 0; i < Math.max(1, count); i++) {
        const width = widths[i % widths.length];
        const line =
            `<div class="chmaf-skeleton chmaf-skeleton-line" style="width:${width}%"></div>`;

        rows.push(dot
            ? `<div class="chmaf-skeleton-row">` +
              `<div class="chmaf-skeleton chmaf-skeleton-dot"></div>` +
              `<div style="flex:1;min-width:0">${line}</div></div>`
            : line);
    }

    return `<div class="chmaf-skeletons">${rows.join('')}</div>`;
}

window.chmafSkeletons = chmafSkeletons;

function notify(
    message,
    type = 'info',
    opts = {}
) {
    return window.showCustomAlert?.(
        message,
        type,
        opts
    );
}

window.notify = notify;

function showToast(
    message,
    type = 'info'
) {
    return window.showCustomAlert?.(
        message,
        type
    );
}

window.showToast = showToast;


// -------------------- КОНТЕКСТ РАСШИРЕНИЯ --------------------

(() => {
    if (window.__chmafCtxHandler) {
        return;
    }

    window.__chmafCtxHandler = true;

    const hint =
        'Расширение обновилось и временно недоступно. ' +
        'Сделайте Ctrl+Shift+R. Если не поможет — перезапустите браузер.';

    let lastHintAt = 0;

    function handleContextError(raw) {
        const message = raw instanceof Error
            ? raw.message
            : String(raw ?? '');

        if (
            !/Extension context invalidated/i.test(message)
        ) {
            return false;
        }

        const now = Date.now();

        if (now - lastHintAt > 60_000) {
            lastHintAt = now;

            try {
                window.showCustomAlert?.(hint, 'error');
            } catch {
                // Подсказка не должна вызывать новую ошибку.
            }
        }

        return true;
    }

    window.addEventListener(
        'unhandledrejection',
        event => {
            if (handleContextError(event.reason)) {
                event.preventDefault();
            }
        },
        { signal: cleanupRegistry.signal }
    );

    window.addEventListener(
        'error',
        event => {
            handleContextError(
                event.error ||
                event.message
            );
        },
        { signal: cleanupRegistry.signal }
    );
})();


// ================================================================
// МЕЛКИЕ УТИЛИТЫ СОВМЕСТИМОСТИ
// ================================================================

function hideWindowOnDoubleClick(id) {
    const element = document.getElementById(id);

    if (!element) return;

    element.addEventListener(
        'dblclick',
        event => {
            // Настройку читаем в момент клика: её могли сменить только что
            if (readLocalStorage('dblhidewindow', '0') !== '0') return;

            if (
                event.target
                    ?.closest
                    ?.('.chmaf-drag-handle') &&
                checkelementtype(event)
            ) {
                element.style.display = 'none';
            }
        },
        { signal: cleanupRegistry.signal }
    );
}

function hideWindowOnClick(windowId, buttonId) {
    const windowElement = document.getElementById(
        windowId
    );

    const button = document.getElementById(buttonId);

    if (!windowElement || !button) {
        return;
    }

    button.addEventListener(
        'click',
        () => {
            windowElement.style.display = 'none';
        },
        { signal: cleanupRegistry.signal }
    );
}

async function copyToClipboard(text) {
    const value = String(text ?? '');

    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(value);
            return;
        } catch {
            // Пробуем резервный способ.
        }
    }

    const textarea = document.createElement('textarea');

    textarea.value = value;
    textarea.style.cssText =
        'position:fixed;left:-9999px;opacity:0;';

    document.body.appendChild(textarea);
    textarea.select();

    try {
        if (!document.execCommand('copy')) {
            throw new Error(
                'Не удалось скопировать текст'
            );
        }
    } finally {
        textarea.remove();
    }
}

function extractLoginLink(text) {
    if (typeof text !== 'string') {
        return null;
    }

    const matches = text.match(
        /https:\/\/id\.skyeng\.ru\/auth\/login-link\/[A-Za-z0-9_/-]+/g
    );

    return (
        matches
            ?.at(-1)
            ?.replace(/["']+$/, '') ||
        null
    );
}

function getLoginLink(
    userid,
    timeoutMs = 20_000
) {
    const id = String(userid ?? '').trim();

    if (!/^\d+$/.test(id)) {
        return Promise.reject(
            new Error('Некорректный userId')
        );
    }

    return new Promise((resolve, reject) => {
        let settled = false;
        let timedOut = false;

        const finish = (error, value) => {
            if (settled) {
                return;
            }

            settled = true;
            clearTimeout(timeoutId);

            if (error) {
                reject(error);
            } else {
                resolve(value);
            }
        };

        const timeoutId = setTimeout(() => {
            timedOut = true;

            finish(
                new Error(
                    'Таймаут получения ссылки'
                )
            );
        }, timeoutMs);

        const body = new URLSearchParams({
            'login_link_form[id]': id,
            'login_link_form[target]':
                'https://vimbox.skyeng.ru',
            'login_link_form[lifetime]': '3600',
            'login_link_form[create]': ''
        }).toString();

        try {
            if (!globalThis.chrome?.runtime?.sendMessage) {
                finish(
                    new Error(
                        'API расширения недоступно'
                    )
                );

                return;
            }

            chrome.runtime.sendMessage(
                {
                    action: 'getFetchRequest',

                    fetchURL:
                        'https://id.skyeng.ru/admin/auth/login-links',

                    requestOptions: {
                        method: 'POST',

                        headers: {
                            'Content-Type':
                                'application/x-www-form-urlencoded'
                        },

                        body,
                        credentials: 'include'
                    }
                },
                async response => {
                    if (settled || timedOut) {
                        return;
                    }

                    const runtimeError =
                        chrome.runtime.lastError;

                    if (runtimeError) {
                        finish(
                            new Error(
                                runtimeError.message
                            )
                        );

                        return;
                    }

                    if (!response?.success) {
                        finish(
                            new Error(
                                response?.error ||
                                'Ошибка получения ссылки'
                            )
                        );

                        return;
                    }

                    const link = extractLoginLink(
                        response.fetchAnswer ??
                        response.fetchansver
                    );

                    if (!link) {
                        finish(
                            new Error(
                                'Ссылка логинера не найдена'
                            )
                        );

                        return;
                    }

                    try {
                        await copyToClipboard(link);

                        if (!timedOut) {
                            finish(null, true);
                        }
                    } catch (error) {
                        finish(error);
                    }
                }
            );
        } catch (error) {
            finish(error);
        }
    });
}


// -------------------- ОГРАНИЧЕННАЯ ОБРАБОТКА HTML --------------------

function sanitizeHTML(html) {
    if (typeof html !== 'string') {
        return '';
    }

    const parsed = new DOMParser().parseFromString(
        html,
        'text/html'
    );

    const allowedTags = new Set([
        'P',
        'BR',
        'B',
        'I',
        'U',
        'EM',
        'STRONG',
        'A',
        'UL',
        'OL',
        'LI',
        'SPAN',
        'DIV',
        'H1',
        'H2',
        'H3',
        'H4',
        'H5',
        'H6',
        'BLOCKQUOTE',
        'CODE',
        'PRE',
        'TABLE',
        'THEAD',
        'TBODY',
        'TR',
        'TD',
        'TH'
    ]);

    const allowedAttributes = new Set([
        'href',
        'title',
        'class',
        'target',
        'rel'
    ]);

    function safeLink(href) {
        try {
            const url = new URL(href, location.href);

            return [
                'https:',
                'http:',
                'mailto:',
                'tel:'
            ].includes(url.protocol);
        } catch {
            return false;
        }
    }

    function walk(node) {
        for (const child of [...node.childNodes]) {
            if (child.nodeType === Node.COMMENT_NODE) {
                child.remove();
                continue;
            }

            if (child.nodeType !== Node.ELEMENT_NODE) {
                continue;
            }

            if (!allowedTags.has(child.tagName)) {
                if (
                    [
                        'SCRIPT',
                        'STYLE',
                        'IFRAME',
                        'OBJECT',
                        'EMBED',
                        'SVG',
                        'MATH'
                    ].includes(child.tagName)
                ) {
                    child.remove();
                } else {
                    child.replaceWith(
                        document.createTextNode(
                            child.textContent || ''
                        )
                    );
                }

                continue;
            }

            for (const attribute of [...child.attributes]) {
                if (
                    !allowedAttributes.has(attribute.name) &&
                    // объединённые ячейки: без них таблица съезжает
                    !(
                        /^(TD|TH)$/.test(child.tagName) &&
                        /^(col|row)span$/.test(attribute.name) &&
                        /^\d{1,3}$/.test(attribute.value)
                    )
                ) {
                    child.removeAttribute(
                        attribute.name
                    );
                }
            }

            child.removeAttribute('id');

            if (child.tagName === 'A') {
                const href = child.getAttribute('href');

                if (!href || !safeLink(href)) {
                    child.removeAttribute('href');
                }

                child.setAttribute(
                    'rel',
                    'noopener noreferrer'
                );

                if (
                    child.getAttribute('target') !==
                    '_blank'
                ) {
                    child.removeAttribute('target');
                }
            } else {
                child.removeAttribute('href');
                child.removeAttribute('target');
                child.removeAttribute('rel');
            }

            walk(child);
        }
    }

    walk(parsed.body);

    return parsed.body.innerHTML;
}