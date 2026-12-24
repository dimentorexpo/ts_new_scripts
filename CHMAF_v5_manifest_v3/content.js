'use strict';
// ═══════════════════════════════════════════════════════════════
// ВАЖНО: этот файл грузится ПОСЛЕ utils.js и разделяет scope.
// НЕ ОБЪЯВЛЯЕМ повторно переменные из utils.js (table, scriptAdr,
// opsection, bool) — иначе SyntaxError.
// ═══════════════════════════════════════════════════════════════

if (typeof window.Settings === 'undefined') {
    window.Settings = {
        get(key) { try { return localStorage.getItem(key); } catch { return null; } },
        set(key, value) { try { localStorage.setItem(key, value); } catch { } }
    };
}

chrome.runtime.sendMessage({ question: 'get-extension-id' }, (result) => {
    if (chrome.runtime.lastError) {
        console.warn('[ChMAF] get-extension-id:', chrome.runtime.lastError.message);
        return;
    }
    if (result) try { localStorage.setItem('ext_id', result); } catch { }
});

const AF_ORIGIN = 'https://skyeng.autofaq.ai';
const SERVER_THEMES_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxNjuQ7EbZZkLEfC1_aSoK4ncsF0W0XSkjYttCj2nQ23BBzMEmDq-vqJL3MvwJk9Pnm_g/exec';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const subjectTranslations = {
    algebra: 'Алгебра', basemath: 'Математика', biology: 'Биология',
    chemistry: 'Химия', computer: 'Информатика', english: 'Английский',
    geography: 'География', geometry: 'Геометрия', history: 'История',
    literature: 'Литература', math: 'Математика', physics: 'Физика',
    russian: 'Русский язык', social: 'Обществознание'
};
const formatTranslations = {
    webinar: 'ВЕБИНАР', f2g: 'F2G', coach: 'Практика с коучем',
    f2f: 'F2F', life: 'Разговорные Клубы', talks: 'Talks'
};
const MEDIA_TYPES = [
    { extensions: /\.(mp4|mov|mkv|webm)$/i, label: 'Видео📺', labelType: 'video-label', tag: 'video', playerType: 'video-player' },
    { extensions: /\.(mp3|wav|ogg|oga)$/i, label: '🎧 Аудио', labelType: 'audio-label', tag: 'audio', playerType: 'audio-player' }
];
const IMAGE_EXTENSIONS = /\.(png|jpg|jpeg|gif|webp)$/i;

// ⚡ ТОЛЬКО локальные для content.js переменные
// (глобальные table/scriptAdr/opsection/bool — из utils.js)
let aftoken = '';
let operatorFullTitle = '';
let operatorId = '';
let operatorsarray = [];
let template_flag = 0;
let template_flag2 = 0;
let word_text = '';
let template_text = '';
let flagggg = 0;
let templatesAF = [];
let chatsArray = [];
let soundintervalset;
let flagsearch;
let foundarr;
let operchatsdata;
let isChatOnOperator = false;
let flag = 0;
let audio;
let selectedinpth = 'calendarmyinputsdark';
let otherinpth = 'othercalendardark';

// Очистка мусора AutoFAQ
const LS_GARBAGE_RE = /^(SMART_TABLE\.|messageContent\.)/;
try {
    Object.keys(localStorage).forEach((key) => {
        if (LS_GARBAGE_RE.test(key)) localStorage.removeItem(key);
    });
    localStorage.setItem('SMART_TABLE_SORTED_INFO(/tickets/archive)', '{"columnKey":"ts","order":"descend"}');
} catch { }

{
    const savedSound = localStorage.getItem('sound_str');
    audio = new Audio(savedSound || 'https://dimentorexpo.github.io/Sounds/msg.mp3');
}

// ============================================================
// Идентификация оператора
// ============================================================
async function findOperator(fullName) {
    try {
        const state = await fetchStaticData();
        if (!Array.isArray(state.onOperator)) throw new Error('onOperator не массив');
        operatorsarray = state.onOperator;
        const user = state.onOperator.find((op) => op.operator?.fullName === fullName);
        if (user) {
            operatorId = user.operator?.id ?? '';
            return user;
        }
        console.warn(`[ChMAF] Оператор "${fullName}" не найден`);
        return null;
    } catch (error) {
        console.error('[ChMAF] findOperator:', error);
        return null;
    }
}

let whoAmICompleted = false;

// ⚡ Валидация заголовка оператора формата "ОТДЕЛ-Фамилия Имя".
// Mantine рендерит множество span[id$="-target"] (фильтры, селекты статусов и т.п.),
// и ПЕРВЫЙ попавшийся — не всегда селектор отдела. Без валидации whoAmI
// "защёлкивал" чужой текст в opsection навсегда (whoAmICompleted=true),
// из-за чего isTP считался false и элементы .onlyfortp не появлялись до F5.
function parseOperatorTitle(raw) {
    const title = (raw || '').replace(/\s+/g, ' ').trim();
    const dash = title.indexOf('-');
    if (dash < 1) return null;
    const section = title.slice(0, dash).trim();
    const name = title.slice(dash + 1).trim();
    // Префикс отдела короткий и без цифр (ТП, ТП ОС, КЦ, Prem, ТПPrem...), имя не пустое
    if (section.length < 2 || section.length > 15 || /\d/.test(section) || name.length < 2) return null;
    return { title, section };
}

async function whoAmI() {
    if (whoAmICompleted) return true;
    if (!location.host.includes('autofaq')) return false;
    const tokenMatch = document.cookie.match(/csrf_token=([^;]*)/);
    if (!tokenMatch) return false;
    aftoken = tokenMatch[1];

    // ⚡ Кандидаты: имя в шапке сайта + ВСЕ mantine-селекторы в iframe.
    // Берём первый текст, прошедший валидацию "ОТДЕЛ-Имя"; мусорные селекторы
    // пропускаем — return false, и waitForOperator повторит попытку позже.
    const candidates = [];
    const menuNameField = document.getElementsByClassName('user_menu-dropdown-user_name')[0];
    if (menuNameField) candidates.push(menuNameField.textContent);
    const iframeDoc = getIframeDoc();
    if (iframeDoc) {
        iframeDoc.querySelectorAll('span[id^="mantine-"][id$="-target"]')
            .forEach(el => candidates.push(el.textContent));
    }

    for (const raw of candidates) {
        const parsed = parseOperatorTitle(raw);
        if (!parsed) continue;
        operatorFullTitle = parsed.title;
        opsection = parsed.section; // ⚡ уже trim → строгие сравнения 'ТП' везде работают
        operatorIdCheckAt = Date.now();
        findOperator(operatorFullTitle);
        whoAmICompleted = true;
        return true;
    }
    return false;
}
window.whoAmI = whoAmI;

// ID нужен «Моим чатам» и «Забрать». Запрос мог сорваться при входе — повторяем, пока ID не найдётся
let operatorIdCheckAt = 0;
function ensureOperatorId() {
    if (operatorId || !whoAmICompleted || document.hidden || Date.now() - operatorIdCheckAt < 15_000) return;
    operatorIdCheckAt = Date.now();
    findOperator(operatorFullTitle);
}

function readCsrfFromCookie() {
    const match = document.cookie.match(/csrf_token=([^;]*)/);
    return match ? match[1] : '';
}
function getCsrfToken() {
    if (!aftoken) aftoken = readCsrfFromCookie();
    return aftoken;
}

async function afApiFetch(url, options = {}) {
    options.credentials = options.credentials || 'include';
    options.headers = { 'x-csrf-token': getCsrfToken(), ...(options.headers || {}) };
    const controller = new AbortController();
    if (!options.signal) options.signal = controller.signal;
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    let response;
    try {
        response = await fetch(url, options);
        if (response.status === 403) {
            const freshToken = readCsrfFromCookie();
            if (freshToken && freshToken !== aftoken) {
                aftoken = freshToken;
                options.headers['x-csrf-token'] = freshToken;
                response = await fetch(url, options);
            }
        }
    } finally {
        clearTimeout(timeoutId);
    }
    if (!response.ok) {
        let details = '';
        try { details = (await response.text()).slice(0, 300); } catch { }
        console.error(`[ChMAF API] ${options.method || 'GET'} ${url} → ${response.status}`, details);
    }
    return response;
}

function changeStatus(status, token = aftoken) {
    return afApiFetch(`${AF_ORIGIN}/api/reason8/operator/status`, {
        method: 'POST',
        referrer: `${AF_ORIGIN}/tickets/archive`,
        referrerPolicy: 'strict-origin-when-cross-origin',
        headers: Object.assign({ 'content-type': 'application/json' }, token ? { 'x-csrf-token': token } : {}),
        body: JSON.stringify({ command: 'DO_SET_OPERATOR_STATUS', status, source: 'Operator' })
    }).then((r) => { console.log(`[AutoStatus] POST статус ${status} → HTTP ${r.status}`); return r; }).catch((e) => { console.error('[AutoStatus] POST статус: ошибка', e); });
}

const STATUS_LABELS = { Online: 'Онлайн', Busy: 'Занят', Pause: 'Перерыв', Offline: 'Офлайн' };

/** Статус из шапки AutoFAQ (Online / Busy / Pause / Offline) или '' — нужен, чтобы предложить «Вернуть». */
function readHeaderStatus() {
    const known = Object.entries(STATUS_LABELS);
    const nodes = [
        ...document.querySelectorAll('.user_menu-status-name'),
        ...(getIframeDoc()?.querySelectorAll('[class*="currentOperatorStatusText"]') || [])
    ];
    for (const el of nodes) {
        const text = el.textContent.trim().toLowerCase();
        const hit = known.find(([, label]) => label.toLowerCase() === text);
        if (hit) return hit[0];
    }
    return '';
}

/** Смена статуса человеком (горячая клавиша, будильник): автостатус больше не вмешивается, результат виден в тосте. */
async function setStatusByOperator(status, { undo = true, prefix = '' } = {}) {
    markManualStatus();
    const previous = readHeaderStatus();
    const label = STATUS_LABELS[status] || status;
    const response = await changeStatus(status);
    if (!response?.ok) {
        window.showCustomAlert?.(`${prefix}Статус «${label}» не установлен${response ? ` (HTTP ${response.status})` : ' — нет связи'}. Поставьте его вручную.`, 'error');
        return false;
    }
    const canUndo = undo && previous && previous !== status;
    window.showCustomAlert?.(`${prefix}Статус: ${label}`, 'success', canUndo ? {
        duration: 7000,
        action: { label: `Вернуть «${STATUS_LABELS[previous]}»`, onClick: () => setStatusByOperator(previous, { undo: false }) }
    } : {});
    return true;
}
window.setStatusByOperator = setStatusByOperator;

// ── «Статус при входе» ───────────────────────────────────────────────────
// Ставится ТОЛЬКО после входа через /login. Обновление страницы, новая вкладка и возврат в AutoFAQ
// статус не трогают: раньше он сбрасывал вручную поставленные «Перерыв», «Занят» и «Офлайн».
// После входа ~35 с следим лишь за одним случаем: сам AutoFAQ вернул «Онлайн» вместо выбранного.
// Любое ручное действие со статусом (клик в меню, Alt+O / Alt+I, будильник, другая вкладка) прекращает слежение.
const LOGIN_PENDING_KEY = 'chmafLoginPending';     // sessionStorage: в этой вкладке был вход
const MANUAL_STATUS_KEY = 'chmafManualStatusAt';   // localStorage: когда статус меняли вручную (видно всем вкладкам)
const LOGIN_PAGE_MIN_MS = 3000;                    // мимолётный редирект через /login входом не считаем
const STATUS_ITEM_SEL = '.ant-dropdown-menu-item, li[class*="operatorStatusListItem"]';
let loginStatusRunning = false;
let loginPageSince = 0;
const asLog = (...a) => console.log('[AutoStatus]', ...a);
const asSleep = (ms) => new Promise((r) => setTimeout(r, ms));

function markManualStatus() { try { localStorage.setItem(MANUAL_STATUS_KEY, String(Date.now())); } catch { } }
function manualStatusSince(ts) { try { return Number(localStorage.getItem(MANUAL_STATUS_KEY) || 0) >= ts; } catch { return false; } }

const manualWatchDocs = new WeakSet();
function watchManualStatus(doc) {
    if (!doc || manualWatchDocs.has(doc)) return;
    manualWatchDocs.add(doc);
    doc.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
        const item = e.target.closest?.(STATUS_ITEM_SEL);
        if (!item) return;
        const text = item.textContent.trim().toLowerCase();
        if (Object.values(STATUS_LABELS).some((label) => label.toLowerCase() === text)) markManualStatus();
    }, true);
}

function markLoginPending() { try { sessionStorage.setItem(LOGIN_PENDING_KEY, String(Date.now())); } catch { } }
['pointerdown', 'keydown'].forEach((type) => document.addEventListener(type, (e) => {
    if (e.isTrusted && location.host === 'skyeng.autofaq.ai' && location.pathname === '/login') markLoginPending();
}, true));

/** null — оператора нет в списке (Офлайн), undefined — прочитать не удалось. */
async function asMyStatus(fullName) {
    try {
        const state = await fetchStaticData();
        const me = (state.onOperator || []).find((o) => (o.operator?.fullName || '').trim() === fullName);
        return me ? me.operator.status : null;
    } catch (e) { asLog('не удалось прочитать текущий статус:', e.message); return undefined; }
}

async function runLoginStatus() {
    const startedAt = Date.now();
    const settingStatus = window.Settings.get('defaultStatusAfterLogin') || window.Settings.get('afterLoginFunction');
    const desired = settingStatus || 'Online';
    if (!settingStatus) { try { window.Settings.set('defaultStatusAfterLogin', desired); } catch { } }
    asLog('вход выполнен, нужный статус =', desired);
    let name = '';
    for (let i = 0; i < 100 && !name; i++) {            // ждём имя в шапке до ~30 с
        name = (document.querySelector('.user_menu-dropdown-user_name')?.textContent || '').trim();
        if (!name) await asSleep(300);
    }
    if (!name) { asLog('шапка с именем оператора не появилась за 30 с — статус не меняю'); return; }
    if (name.includes('Обратная связь')) { asLog('это ТП ОС — автостатус не нужен'); return; }

    const delays = [0, 1000, 2000, 3000, 5000, 8000, 15000];   // проверки на 0, 1, 3, 6, 11, 19 и 34-й секунде
    let applied = false;
    for (const delay of delays) {
        if (delay) await asSleep(delay);
        if (manualStatusSince(startedAt)) { asLog('статус изменён вручную — больше не вмешиваюсь'); return; }
        const cur = await asMyStatus(name);
        if (cur === undefined) continue;                                   // не знаем статус — ничего не отправляем
        if (cur === desired || (cur === null && desired === 'Offline')) { applied = true; continue; }
        // После того как нужный статус встал, исправляем только автоматический «Онлайн» самого AutoFAQ
        if (applied && cur !== 'Online') { asLog('статус сменился на', cur, '— не вмешиваюсь'); return; }
        if (manualStatusSince(startedAt)) return;
        const r = await changeStatus(desired, getCsrfToken());
        if (!r?.ok) asLog('запрос статуса отклонён', r ? `HTTP ${r.status}` : '(нет связи)');
    }
    asLog('наблюдение за статусом завершено');
}

/** Раз в секунду (uiTick): отмечает вход на /login и один раз запускает установку статуса после него. */
function applyLoginStatus() {
    if (location.host !== 'skyeng.autofaq.ai') return;
    watchManualStatus(document);
    watchManualStatus(getIframeDoc());

    if (location.pathname === '/login') {
        if (!loginPageSince) loginPageSince = Date.now();
        if (Date.now() - loginPageSince >= LOGIN_PAGE_MIN_MS) markLoginPending();
        return;
    }
    loginPageSince = 0;

    let pending = false;
    try { pending = !!sessionStorage.getItem(LOGIN_PENDING_KEY); } catch { }
    if (!pending || loginStatusRunning || !readCsrfFromCookie()) return;
    try { sessionStorage.removeItem(LOGIN_PENDING_KEY); } catch { }
    aftoken = readCsrfFromCookie();   // после повторного входа токен новый
    loginStatusRunning = true;
    runLoginStatus()
        .catch((e) => console.error('[AutoStatus] ошибка:', e))
        .finally(() => { loginStatusRunning = false; });
}

function resetFlags() { template_flag = 0; template_flag2 = 0; }

/** Ошибка, о которой оператору уже показали тост: выше по цепочке второй раз не сообщаем. */
function toastedError(message, cause) {
    window.showCustomAlert?.(message, 'error');
    const error = new Error(message);
    error.toasted = true;
    if (cause) error.cause = cause;
    return error;
}
window.toastedError = toastedError;

/**
 * Заметка в чат. Ждёт ответа сервера и бросает ошибку, если заметка не ушла (тост уже показан).
 * activeConvId — чат, для которого заметка; без него берётся открытый сейчас.
 */
async function sendComment(txt, activeConvId) {
    const conversationId = activeConvId || getChatId();
    if (!conversationId) throw toastedError('Заметка не отправлена: сначала откройте чат');

    const values = await window.getInfo?.(0, conversationId);
    const formData = new FormData();
    formData.append('payload', JSON.stringify({ sessionId: values?.[2] || '', conversationId, text: txt, isComment: true }));

    let response;
    try {
        response = await afApiFetch(`${AF_ORIGIN}/api/reason8/answers`, { method: 'POST', body: formData });
    } catch (error) {
        throw toastedError('Нет ответа от AutoFAQ. Проверьте, появилась ли заметка в чате, прежде чем отправлять ещё раз', error);
    }
    if (!response.ok) throw toastedError(`Заметка не отправлена (HTTP ${response.status})`);
    // Отметку шаблона не сбрасываем: в поле может ждать отправки ответ клиенту. Поле чистит afAnswerSent()
    return response;
}

/** Заметка «выстрелил и забыл» для быстрых кнопок: об ошибке скажет тост, исключение наружу не идёт. */
function sendCommentQuiet(txt, chatId) {
    return sendComment(txt, chatId).then(() => true).catch((error) => {
        console.error('[ChMAF] Заметка не отправлена:', error);
        if (!error.toasted) window.showCustomAlert?.('Заметка не отправлена', 'error');
        return false;
    });
}
window.sendCommentQuiet = sendCommentQuiet;

/**
 * Запись полей чата (теги, тема, ссылка на задачу). Возвращает true/false, об ошибке сообщает тостом.
 * failText — начало сообщения об ошибке, например «Теги не поставлены».
 */
async function setChatPayload(chatId, elements, failText) {
    if (!chatId) return false;
    try {
        const response = await afApiFetch(`${AF_ORIGIN}/api/conversation/${chatId}/payload`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ conversationId: chatId, elements })
        });
        if (response.ok) {
            window.dispatchEvent(new CustomEvent('chmafPayloadSaved', { detail: { chatId, elements } })); // окно «Темы и теги» отметит новое
            return true;
        }
        window.showCustomAlert?.(`${failText} (HTTP ${response.status})`, 'error');
    } catch (error) {
        console.error('[ChMAF] payload:', error);
        window.showCustomAlert?.(`${failText}: нет связи с AutoFAQ`, 'error');
    }
    return false;
}
window.setChatPayload = setChatPayload;

async function doOperationsWithHistory(body = '') {
    if (typeof body !== 'string' && typeof body !== 'object') throw new Error('body must be string or object');
    const response = await afApiFetch(`${AF_ORIGIN}/api/conversations/history`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: typeof body === 'object' ? JSON.stringify(body) : body
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
}

async function doOperationsWithConversations(id) {
    // ⚡ CONFIGSTAT объявлен top-level const в Statistica.js — это лексический
    // глобал, а НЕ свойство window (старое обращение window.CONFIGSTAT всегда
    // падало с 'CONFIGSTAT not defined'). Порядок: лексический глобал →
    // window-экспорт → жёсткий фолбэк для страниц *.skyeng.ru, где
    // Statistica.js вообще не загружается.
    const CFG = (typeof CONFIGSTAT !== 'undefined' ? CONFIGSTAT : window.CONFIGSTAT) || {
        API: { BASE_URL: 'https://skyeng.autofaq.ai/api', CONVERSATIONS: '/conversations' }
    };
    const response = await afApiFetch(`${CFG.API.BASE_URL}${CFG.API.CONVERSATIONS}/${id}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
}

async function fetchStaticData() {
    const response = await afApiFetch(`${AF_ORIGIN}/api/operators/statistic/currentState`, { method: 'GET' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
}

// ============================================================
// DOM-утилиты
// ============================================================
function setDisplayStyle(element, value) { element.style.display = value; }
function onlyNumber(object) { sanitizeInput(object, /[^0-9-]/g); }
function onlyNumbers(object) { sanitizeInput(object, /[^0-9]/g); }
function sanitizeInput(object, garbagePattern) { if (object) object.value = object.value.replace(garbagePattern, ''); }
function toggleButtonState(buttonId, className) { document.getElementById(buttonId)?.classList.toggle(className); }
function addOption(oListbox, text, value) {
    const oOption = document.createElement('option');
    oOption.appendChild(document.createTextNode(text));
    oOption.setAttribute('value', value);
    oListbox.appendChild(oOption);
}

// ⚡ waitForElement с cleanup через cleanupRegistry
function waitForElement(selector, callback, timeout = 10000, interval = 100) {
    const startTime = Date.now();
    const intervalId = setInterval(() => {
        const element = document.querySelector(selector);
        if (element) {
            clearInterval(intervalId);
            try { callback(); } catch (e) { console.error(e); }
        } else if (Date.now() - startTime > timeout) {
            clearInterval(intervalId);
            console.error(`Элемент ${selector} не найден за ${timeout / 1000}с.`);
        }
    }, interval);
    window.cleanupRegistry?.register(() => clearInterval(intervalId));
}

// Все уведомления идут через легаси-тосты showCustomAlert
// (light DOM) из utils.js — единая система расширения.
function createAndShowButton(message, type = 'message') {
    return window.showCustomAlert?.(message, type);
}
window.createAndShowButton = createAndShowButton;

// ============================================================
// Медиа в сообщениях
// ============================================================
let processTimer = null;
function scheduleProcessAll() {
    clearTimeout(processTimer);
    processTimer = setTimeout(processAll, 150);
}

function initObservers() {
    if (!document.body) {
        document.addEventListener('DOMContentLoaded', initObservers, { once: true });
        return;
    }
    new MutationObserver(scheduleProcessAll).observe(document.body, { childList: true, subtree: true });
}

/**
 * Область чатов живёт в iframe. AutoFAQ может перезагрузить его без обновления страницы,
 * поэтому наблюдение за картинками и горячие клавиши подключаем к каждому новому документу (раз в секунду из uiTick).
 */
const watchedChatDocs = new WeakSet();
function watchChatDoc(doc) {
    if (!doc?.body || watchedChatDocs.has(doc)) return;
    watchedChatDocs.add(doc);
    new MutationObserver(scheduleProcessAll).observe(doc.body, { childList: true, subtree: true });
    doc.addEventListener('keydown', onStatusHotkey);
    scheduleProcessAll();
}

function getIframeDoc() {
    const iframe = document.querySelector('iframe.NEW_FRONTEND__frame') ||
        document.querySelector('iframe[class^="NEW_FRONTEND"]') ||
        document.querySelector('[class^="NEW_FRONTEND"] iframe');
    if (!iframe) return null;
    try { return iframe.contentDocument || iframe.contentWindow?.document || null; }
    catch { return null; }
}

function processAll() {
    handleRootDocument(document, true);
    const iframeDoc = getIframeDoc();
    if (iframeDoc) handleRootDocument(iframeDoc, false);
}

const MEDIA_LABEL_CSS = 'color:#e2e8f0;font-weight:600;background:linear-gradient(135deg, rgba(239, 68, 68, 0.85), rgba(185, 28, 28, 0.9));border:1px solid rgba(255,255,255,0.15);border-radius:10px;text-align:center;font-size:14px;padding:6px 12px;margin-top:8px;';
const MEDIA_PLAYER_CSS = 'max-width:300px;display:block;margin-top:8px;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,0.4);';

function handleRootDocument(root, isOldUi) {
    const selector = isOldUi ? '.chat-messages a[href]' : 'div[class*="ChatMessages_RegularMessageContent"] a[href]';
    // Сообщение перерисовали и ссылки больше нет — её картинка тоже не нужна
    root.querySelectorAll('img[data-chmaf-preview]').forEach((img) => {
        if (!img.chmafLink?.isConnected) img.remove();
    });

    const links = root.querySelectorAll(selector);
    if (!links.length) return;
    links.forEach((link) => {
        if (link.dataset.processed === '1') return;
        const href = link.href || '';
        if (!href) return;
        // Расширение файла смотрим без параметров: у ссылок бывает хвост вида ?sig=…
        let path = '';
        try { path = new URL(href).pathname; } catch { return; }
        const mediaType = MEDIA_TYPES.find((t) => t.extensions.test(path));
        if (mediaType) {
            link.dataset.processed = '1';
            insertMediaPreview(root, link, href, mediaType);
        } else if (IMAGE_EXTENSIONS.test(path)) {
            link.dataset.processed = '1';
            const img = root.createElement('img');
            img.dataset.chmafPreview = '1';
            img.chmafLink = link;
            // Ссылку прячем, а не убираем: AutoFAQ ею управляет, и без неё его интерфейс падал с ошибкой.
            // Картинка не загрузилась — возвращаем ссылку, чтобы открыть её отдельно.
            img.addEventListener('error', () => {
                img.remove();
                link.style.removeProperty('display');
            }, { once: true });
            img.src = href; img.style.width = '120px'; img.style.cursor = 'zoom-in';
            img.dataset.full = href;
            img.addEventListener('click', openImageViewer);
            link.style.setProperty('display', 'none', 'important');
            link.after(img);
        }
    });
}

function insertMediaPreview(root, link, href, mediaType) {
    const parent = link.closest('div, p, span') || link.parentElement;
    if (!parent) return;
    const label = root.createElement('div');
    label.dataset.type = mediaType.labelType;
    label.style.cssText = MEDIA_LABEL_CSS;
    label.textContent = mediaType.label;
    const player = root.createElement(mediaType.tag);
    player.src = href; player.controls = true; player.preload = 'metadata';
    player.style.cssText = MEDIA_PLAYER_CSS + 'opacity:0;transition:opacity 0.3s ease;';
    player.dataset.type = mediaType.playerType;
    // Не открылось — остаётся обычная ссылка над плеером
    player.addEventListener('error', () => { label.remove(); player.remove(); }, { once: true });
    player.addEventListener('loadedmetadata', () => { player.style.opacity = '1'; }, { once: true });
    setTimeout(() => { if (player.style.opacity === '0') player.style.opacity = '1'; }, 1000);
    parent.insertAdjacentElement('afterend', label);
    label.insertAdjacentElement('afterend', player);
}

function openImageViewer(e) {
    const src = e.target.dataset.full;
    if (!src) return;
    const overlay = document.createElement('div');
    overlay.dataset.type = 'img-viewer';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.88);backdrop-filter:blur(12px);display:flex;justify-content:center;align-items:center;z-index:var(--z-popover, 2147483000);cursor:zoom-out;';
    const img = document.createElement('img');
    img.src = src;
    img.style.cssText = 'max-width:90%;max-height:90%;border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,0.7);';
    overlay.appendChild(img);
    document.body.appendChild(overlay);

    const before = document.activeElement;
    const close = () => {
        overlay.remove();
        before?.focus?.({ preventScroll: true });
    };
    overlay.addEventListener('click', close);
    overlay.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        close();
    });
    overlay.tabIndex = -1;
    overlay.style.outline = 'none';
    overlay.focus({ preventScroll: true }); // клик был в области чата, без этого Esc сюда не дойдёт
}

initObservers();
scheduleProcessAll();

// ============================================================
// Панель шаблонов
// ============================================================
function initializeMyLogic() {
    if (!document.getElementById('AF_helper')) console.error('AF_helper не найден');
}
if (location.host === 'skyeng.autofaq.ai') waitForElement('#AF_helper', initializeMyLogic);

// ============================================================
// Панель шаблонов: вкладки строятся из памяти (table), а не из сети.
// DOM вкладки создаётся при первом открытии и дальше кэшируется:
// повторное переключение — это просто перестановка готового узла,
// без пересоздания кнопок и обработчиков. Введённая ссылка и
// выбранная тематика на «Серверных» больше не теряются при переключении.
// ============================================================

let cachedTemplatePages = [];   // [{ id, title, type, rows, dom? }]
let activePageIndex = 0;
const ACTIVE_TAB_KEY = 'chmafActiveTemplateTab';

/** Тематики серверных: грузим один раз за сессию, переиспользуем при 🔄. */
let serverThemesPromise = null;

function pageClick(event) {
    const pageNum = parseInt(event.currentTarget.id, 10);
    if (Number.isNaN(pageNum)) return;
    activatePage(pageNum);
}

function activatePage(pageIdx) {
    const page = cachedTemplatePages[pageIdx];
    if (!page) return;

    document.querySelectorAll('#pages [id$="_page_button"]').forEach((btn) => {
        const isActive = btn.id === `${pageIdx}_page_button`;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
    });

    activePageIndex = pageIdx;
    try { localStorage.setItem(ACTIVE_TAB_KEY, page.title); } catch { /* не критично */ }

    renderActivePage(pageIdx);
}

/** Один обработчик на всю вкладку вместо обработчика на каждую кнопку. */
function onTemplateAreaClick(event) {
    const btn = event.target.closest('button[data-tpl]');
    if (!btn) return;

    if (btn.dataset.kind === 'server') window.servFromDoc?.(btn.dataset.tpl);
    else window.buttonsFromDoc?.(btn.dataset.tpl);
}

/** Строит DOM вкладки (один раз) и кладёт его в кэш страницы. */
function buildPageDom(pageIdx) {
    const pageData = cachedTemplatePages[pageIdx];

    const container = document.createElement('div');
    container.id = `${pageIdx}page`;

    const addTmpBox = document.createDocumentFragment();
    const addTmpNodes = [];

    if (pageData.type === 'Серверные') {
        buildServerInputsSection(container);
    }

    pageData.rows.forEach((rowItems, strIdx) => {
        const rowEl = document.createElement('div');
        rowEl.className = 'flex-row chmaf-drag-handle';
        rowEl.id = `${pageIdx}page_${strIdx}str`;

        rowItems.forEach((btnData) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = btnData.name;
            btn.className = 'glass-btn mainButton';
            btn.dataset.tpl = btnData.name;

            if (pageData.type === 'Шаблоны') {
                if (btnData.name === 'Урок NS') btn.id = 'NS';
                if (btnData.isAdditional) {
                    addTmpNodes.push(btn);
                    return;
                }
            } else if (pageData.type === 'Серверные') {
                btn.dataset.kind = 'server';
            } else {
                return; // неизвестный тип страницы — кнопки не показываем, как и раньше
            }
            rowEl.appendChild(btn);
        });

        if (rowEl.children.length > 0) container.appendChild(rowEl);
    });

    addTmpNodes.forEach((n) => addTmpBox.appendChild(n));

    container.addEventListener('click', onTemplateAreaClick);
    bindAddTmpToggle(document.getElementById('addTmp'), container);

    pageData.dom = { container, addTmpNodes };
    return pageData.dom;
}

// Показ ТОЛЬКО активной страницы (остальные лежат в памяти, вне DOM)
function renderActivePage(pageIdx) {
    const contentArea = document.getElementById('7str');
    const addTmpElement = document.getElementById('addTmp');
    if (!contentArea) return;

    const pageData = cachedTemplatePages[pageIdx];
    if (!pageData) {
        contentArea.replaceChildren();
        addTmpElement?.replaceChildren();
        return;
    }

    const dom = pageData.dom || buildPageDom(pageIdx);

    // replaceChildren снимает прошлую вкладку из DOM, но её узлы живы в кэше
    contentArea.replaceChildren(dom.container);
    addTmpElement?.replaceChildren(...dom.addTmpNodes);
}

function loadServerThemes() {
    if (serverThemesPromise) return serverThemesPromise;

    serverThemesPromise = (async () => {
        const attempts = 3;
        for (let i = 1; i <= attempts; i++) {
            if (window.cleanupRegistry?.signal?.aborted) return [];
            try {
                const response = await fetch(SERVER_THEMES_SCRIPT_URL);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const text = await response.text();
                if (text.trim().startsWith('<')) throw new Error('Сервер вернул HTML');
                const data = JSON.parse(text);
                return Array.isArray(data.result) ? data.result : [];
            } catch (e) {
                console.warn(`[ChMAF] Серверные темы: попытка ${i}/${attempts}`, e);
                if (i < attempts) await new Promise((r) => setTimeout(r, 4000));
            }
        }
        throw new Error('Серверные темы не загрузились');
    })().catch((e) => {
        console.error('[ChMAF] Ошибка загрузки серверных тем:', e);
        serverThemesPromise = null; // при следующем открытии вкладки попробуем снова
        return [];
    });

    return serverThemesPromise;
}

function buildServerInputsSection(targetPageContainer) {
    const linkRow = document.createElement('div');
    linkRow.className = 'flex-row';
    const linkInput = document.createElement('input');
    linkInput.id = 'avariyalink';
    linkInput.placeholder = 'Ссылка на трэд или Jira северных';
    linkInput.autocomplete = 'off';
    linkInput.className = 'glass-input';
    linkInput.style.flexGrow = '1';
    linkRow.appendChild(linkInput);

    const clearLinkBtn = document.createElement('button');
    clearLinkBtn.type = 'button';
    clearLinkBtn.textContent = '🧹';
    clearLinkBtn.title = 'Очистить';
    clearLinkBtn.className = 'glass-btn mainButton';
    clearLinkBtn.onclick = () => { linkInput.value = ''; };
    linkRow.appendChild(clearLinkBtn);

    const themeRow = document.createElement('div');
    themeRow.className = 'flex-row';
    const themeSelect = document.createElement('select');
    themeSelect.id = 'avariyatema';
    themeSelect.className = 'glass-input';
    themeSelect.style.flexGrow = '1';

    const placeholderOption = document.createElement('option');
    placeholderOption.text = 'Загружаю тематики…';
    placeholderOption.selected = true;
    placeholderOption.disabled = true;
    placeholderOption.value = 'thenenotselect';
    placeholderOption.style.cssText = 'background-color:orange;color:white;';
    themeSelect.add(placeholderOption);

    const clearThemeBtn = document.createElement('button');
    clearThemeBtn.type = 'button';
    clearThemeBtn.textContent = '🧹';
    clearThemeBtn.title = 'Сбросить тему';
    clearThemeBtn.className = 'glass-btn mainButton';
    clearThemeBtn.onclick = () => { themeSelect.selectedIndex = 0; };

    themeRow.appendChild(themeSelect);
    themeRow.appendChild(clearThemeBtn);

    targetPageContainer.appendChild(linkRow);
    targetPageContainer.appendChild(themeRow);

    let filling = false;
    const fillThemes = () => {
        if (filling || themeSelect.options.length > 1) return;
        filling = true;
        placeholderOption.text = 'Загружаю тематики…';
        loadServerThemes().then((items) => {
            filling = false;
            if (!items.length) {
                placeholderOption.text = 'Тематики не загрузились — нажми сюда, чтобы повторить';
                return;
            }
            items.forEach((item) => addOption(themeSelect, item[3], item[4]));
            placeholderOption.text = 'Выбери тематику для серверных';
        });
    };

    // Сразу, без прежней 4-секундной паузы перед первым запросом;
    // при неудаче — повтор по клику на список
    fillThemes();
    themeSelect.addEventListener('mousedown', fillThemes);
}

function bindAddTmpToggle(target, pageContainer) {
    if (!target) return;
    pageContainer?.addEventListener('dblclick', (event) => {
        if (window.checkelementtype?.(event)) {
            target.style.display = target.style.display === 'none' ? 'flex' : 'none';
        }
    });
}


// -------------------- SVG-иконки вкладок шаблонов --------------------
// Названия вкладок приходят из таблицы (эмодзи/текст). Узнаём их по ключу
// и рисуем SVG; исходное название остаётся в скрытом span (textContent,
// поиск и AFhelper продолжают работать) и в подсказке title.
const TPL_TAB_SVG = {
    win: '<rect width="7.5" height="7.5" x="3" y="3" rx="1"/><rect width="7.5" height="7.5" x="13.5" y="3" rx="1"/><rect width="7.5" height="7.5" x="3" y="13.5" rx="1"/><rect width="7.5" height="7.5" x="13.5" y="13.5" rx="1"/>',
    mac: '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>',
    ios: '<path d="M12 6.528V3a1 1 0 0 1 1-1"/><path d="M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21"/>',
    android: '<path d="M5 16V11a7 7 0 0 1 14 0v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1Z"/><path d="m7 5-1.5-2.5"/><path d="m17 5 1.5-2.5"/><path d="M9 10h.01"/><path d="M15 10h.01"/><path d="M8 17v3"/><path d="M16 17v3"/>',
    extra: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>',
    transfer: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
    server: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/>',
    faq: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    tpl: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 8h10"/><path d="M7 12h10"/><path d="M7 16h6"/>'
};
const TPL_TAB_META = {
    win: { color: '#60a5fa', label: 'Win' },
    mac: { color: '#cbd5e1', label: 'Mac' },
    ios: { color: '#e2e8f0', label: 'iOS' },
    android: { color: '#4ade80', label: 'Android' },
    extra: { color: '#a78bfa', label: '', tip: 'Дополнительные шаблоны' },
    transfer: { color: '#38bdf8', label: '', tip: 'Передача в другой отдел, ответы по багам' },
    server: { color: '#fb923c', label: '', tip: 'Серверные' },
    chat: { color: '#f472b6', label: '', tip: 'Инициированные чаты и ОС' },
    faq: { color: '#facc15', label: '', tip: 'Частые вопросы от П' },
    tpl: { color: '#22d3ee', label: 'Шаб', tip: 'Основные шаблоны' }
};
function tplTabKey(title) {
    const t = String(title || '').trim();
    const low = t.toLowerCase();
    if (low === 'шаб' || low === 'шаблоны') return 'tpl';
    if (low.startsWith('win')) return 'win';
    if (low.startsWith('mac')) return 'mac';
    if (low === 'ios') return 'ios';
    if (low.startsWith('android')) return 'android';
    if (t.includes('🔥')) return 'server';
    if (t.includes('🔀')) return 'transfer';
    if (t.includes('🦽')) return 'extra';
    if (t.includes('💬')) return 'chat';
    if (t.includes('💡')) return 'faq';
    return null;
}
function decorateTemplateTab(btn, title) {
    btn.dataset.tabTitle = title;
    const key = localStorage.getItem('newIconsTabs') === '0' ? null : tplTabKey(title);
    if (!key) {
        btn.classList.remove('tpl-tab-svg');
        btn.style.removeProperty('--tpl-tab-color');
        btn.removeAttribute('aria-label');
        btn.removeAttribute('title');
        btn.textContent = title;
        return;
    }
    const meta = TPL_TAB_META[key];
    btn.classList.add('tpl-tab-svg');
    btn.style.setProperty('--tpl-tab-color', meta.color);
    btn.title = meta.tip || String(title).trim();
    btn.setAttribute('aria-label', meta.tip || String(title).trim());
    btn.innerHTML = '<svg class="tpl-tab-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
        + TPL_TAB_SVG[key] + '</svg>'
        + (meta.label ? '<span class="tpl-tab-label" aria-hidden="true"></span>' : '')
        + '<span class="tpl-tab-src"></span>';
    if (meta.label) btn.querySelector('.tpl-tab-label').textContent = meta.label;
    // Исходное название — для textContent (AFhelper, поиск, активная вкладка)
    btn.querySelector('.tpl-tab-src').textContent = meta.label ? '' : String(title).trim();
}

// Переключатель в настройках «Новые иконки → Вкладки шаблонов»
window.addEventListener('chmaf:icons-mode', () => {
    document.querySelectorAll('#pages [id$="_page_button"]').forEach((btn) => {
        if (btn.dataset.tabTitle != null) decorateTemplateTab(btn, btn.dataset.tabTitle);
    });
});

// Разбор таблицы в лёгкий кэш и показ вкладки (той же, что была открыта)
function refreshTemplates() {
    if (location.host !== 'skyeng.autofaq.ai') return;
    if (!table || !table.length) {
        console.warn('[ChMAF:Tpl] refreshTemplates: таблица шаблонов пуста');
        return;
    }
    const pagesContainer = document.getElementById('pages');
    const contentArea = document.getElementById('7str');
    const addTmpElement = document.getElementById('addTmp');
    if (!pagesContainer || !contentArea) return;

    // Запоминаем открытую вкладку по названию, чтобы 🔄 не выкидывал на первую
    let wantedTitle = cachedTemplatePages[activePageIndex]?.title;
    if (!wantedTitle) {
        try { wantedTitle = localStorage.getItem(ACTIVE_TAB_KEY); } catch { wantedTitle = null; }
    }

    cachedTemplatePages = [];
    contentArea.replaceChildren();
    if (addTmpElement) addTmpElement.replaceChildren();

    const tabsFragment = document.createDocumentFragment();
    let currentPageData = null;
    let currentRowData = [];
    let isAdditional = false;

    const flushRow = () => {
        if (currentPageData && currentRowData.length) {
            currentPageData.rows.push(currentRowData);
            currentRowData = [];
        }
    };

    for (const row of table) {
        const firstCol = row[0];

        if (firstCol === 'Страница') {
            flushRow();
            const id = cachedTemplatePages.length;
            currentPageData = { id, title: row[1], type: row[2], rows: [], dom: null };
            cachedTemplatePages.push(currentPageData);

            const pageBtn = document.createElement('button');
            pageBtn.type = 'button';
            pageBtn.className = 'glass-btn mainButton';
            decorateTemplateTab(pageBtn, row[1]);
            pageBtn.id = `${id}_page_button`;
            pageBtn.setAttribute('role', 'tab');
            pageBtn.addEventListener('click', pageClick);
            tabsFragment.appendChild(pageBtn);

            isAdditional = false;
        } else if (firstCol === '') {
            isAdditional = false;
            flushRow();
        } else if (firstCol === 'Additional templates') {
            isAdditional = true;
            if (addTmpElement) addTmpElement.className = 'flex-row glass-panel';
        } else if (currentPageData) {
            let btnText = firstCol;
            if (currentPageData.type === 'Шаблоны') {
                if (btnText === 'ус+брауз (П)') continue;
                if (btnText === 'ус+брауз (У)') btnText = 'ус+брауз';
            }
            currentRowData.push({ name: btnText, isAdditional });
        }
    }
    flushRow();

    pagesContainer.setAttribute('role', 'tablist');
    pagesContainer.replaceChildren(tabsFragment);

    const restored = cachedTemplatePages.findIndex((p) => p.title === wantedTitle);
    activatePage(restored >= 0 ? restored : 0);
}
window.refreshTemplates = refreshTemplates;

function timerHideButtons() {
    const iframeDoc = getIframeDoc();
    if (!iframeDoc) return;
    const modalHeader = iframeDoc.getElementsByClassName('mantine-Modal-header')[0];
    const modalClose = iframeDoc.getElementsByClassName('mantine-Modal-close')[0];
    if (modalHeader && modalClose && !iframeDoc.getElementById('maskBackHide')) {
        modalHeader.insertBefore(maskBackHide, modalClose);
    }
}
window.timerHideButtons = timerHideButtons;

// ============================================================
// Кнопки маскировки
// ============================================================
const maskBack = document.createElement('button');
maskBack.id = 'maskBack';
maskBack.innerHTML = '↩️';
maskBack.title = 'Вернуть скрытое окно';
maskBack.style.display = 'none';
maskBack.classList.add('gpanneon-glass-btn', 'fab-premium');

const maskBackHide = document.createElement('span');
maskBackHide.id = 'maskBackHide';
maskBackHide.innerHTML = '❌ Скрыть';
maskBackHide.style.cssText = 'margin-left:auto;margin-right:10px;cursor:pointer;display:none;padding:4px 12px;border-radius:8px;font-size:12px;font-weight:600;background:linear-gradient(135deg, rgba(239,68,68,0.15), rgba(239,68,68,0.08));border:1px solid rgba(239,68,68,0.3);color:#fca5a5;';

let isMasked = false;

function getMaskTargets(iframeDoc) {
    return {
        modalMask: iframeDoc.querySelector('.mantine-Modal-root'),
        chatActions: iframeDoc.querySelector('#__next [class^="ConversationActions_Actions"]'),
        notesButton: iframeDoc.querySelector('.mantine-RichTextEditor-control')
    };
}

function getCurrentChatIdentity() {
    return {
        name: getActiveConvUserName(),
        email: SearchinAFnewUI('email'),
        phone: SearchinAFnewUI('phone')
    };
}

maskBack.onclick = function () {
    const iframeDoc = getIframeDoc();
    if (!iframeDoc) return;
    const saved = {
        name: maskBack.getAttribute('name'),
        email: maskBack.getAttribute('email'),
        phone: maskBack.getAttribute('phone')
    };
    const current = getCurrentChatIdentity();
    if (current.name === saved.name && current.email === saved.email && current.phone === saved.phone) {
        const { modalMask, chatActions, notesButton } = getMaskTargets(iframeDoc);
        if (modalMask) modalMask.style.display = 'block';
        if (chatActions) chatActions.style.display = 'flex';
        if (notesButton) notesButton.style.display = 'flex';
        isMasked = false;
        maskBack.style.display = 'none';
    } else {
        maskBack.innerHTML = '❌';
        maskBack.title = 'Открыт не тот чат';
        setTimeout(() => { maskBack.innerHTML = '↩️'; maskBack.title = 'Вернуть скрытое окно'; }, 3000);
    }
};

maskBackHide.onclick = function () {
    const iframeDoc = getIframeDoc();
    if (!iframeDoc) return;
    const { modalMask, chatActions, notesButton } = getMaskTargets(iframeDoc);
    if (modalMask) modalMask.style.display = 'none';
    if (chatActions) chatActions.style.display = 'none';
    if (notesButton) notesButton.style.display = 'none';
    const current = getCurrentChatIdentity();
    maskBack.setAttribute('name', current.name);
    maskBack.setAttribute('email', current.email);
    maskBack.setAttribute('phone', current.phone);
    isMasked = true;
    maskBackHide.style.display = 'none';
    maskBack.style.display = 'inline-block';
};

// ============================================================
// ⚡ ЕДИНЫЙ uiTick с CLEANUP
// ============================================================
let uiTickIntervalId = null;
function startUiTick() {
    if (uiTickIntervalId !== null) return;
    uiTickIntervalId = setInterval(uiTick, 1000);
    window.cleanupRegistry?.register(() => {
        clearInterval(uiTickIntervalId);
        uiTickIntervalId = null;
    });
}

function uiTick() {
    ensureMaskButtonsPlacement();
    updateContactPlaceholders();
    updateRecipientLabel();
    window.afSyncDraft?.();
    window.themesSyncChat?.();
    applyLoginStatus();
    injectChatCardStyle();
    watchChatDoc(getIframeDoc());
    ensureOperatorId();
}

function ensureMaskButtonsPlacement() {
    const rightPanel = document.getElementById('rightPanel');
    if (rightPanel && !rightPanel.contains(maskBack)) rightPanel.appendChild(maskBack);
    if (isMasked) return;
    const iframeDoc = getIframeDoc();
    if (!iframeDoc) return;
    const modalMask = iframeDoc.querySelector('.mantine-Modal-root');
    if (modalMask && modalMask.style.display !== 'none') {
        const modalHeader = modalMask.querySelector('.mantine-Modal-header');
        if (modalHeader) {
            if (!modalHeader.contains(maskBackHide)) modalHeader.appendChild(maskBackHide);
            maskBackHide.style.display = 'inline-block';
        }
    } else {
        maskBackHide.style.display = 'none';
    }
}

function updateContactPlaceholders() {
    const phoneInput = document.getElementById('phone_tr');
    const emailInput = document.getElementById('email_tr');
    if (!phoneInput && !emailInput) return;
    const phone = SearchinAFnewUI('phone');
    const email = SearchinAFnewUI('email');
    if (phoneInput) phoneInput.placeholder = phone === '-' || phone === '' ? 'Телефон' : phone;
    if (emailInput) emailInput.placeholder = email === '-' || email === '' ? 'Почта' : email;
}

/** Полное имя собеседника открытого чата — для строки «Кому» (без бейджа роли и панели расширения). */
function getActiveConvFullName() {
    const nameField = getIframeDoc()?.querySelector('[class^="User_Preview"]');
    if (!nameField) return '';
    const clone = nameField.cloneNode(true);
    clone.querySelectorAll('.UsersInfo, #userTypeId, #diskettocopy').forEach((n) => n.remove());
    return clone.textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
}

/** Строка над полем ответа: кому уйдёт сообщение. */
function updateRecipientLabel() {
    const el = document.getElementById('afhRecipient');
    if (!el) return;
    const chatId = getChatId();
    const notes = document.getElementById('msg')?.textContent === 'Заметки';
    const text = !chatId ? 'Чат не выбран'
        : `${notes ? 'Заметка в чат' : 'Кому'}: ${getActiveConvFullName() || 'имя не определено'}`;
    if (el.textContent !== text) el.textContent = text;
    const state = !chatId ? 'none' : notes ? 'notes' : 'chat';
    if (el.dataset.state !== state) el.dataset.state = state;
}
window.updateRecipientLabel = updateRecipientLabel;

function SearchinAFnewUI(whatsearch) {
    const doc = getIframeDoc();
    if (!doc) return '';
    const upperName = whatsearch.toUpperCase();
    const keyMatches = (key) => key === whatsearch || key === upperName;
    const valueFromEntry = (el) => {
        const [key, value] = el.textContent.split(':');
        if (value === undefined) return null;
        const k = key.trim();
        return keyMatches(k) ? value.trim() : null;
    };
    const variablesList = doc.querySelector('#__next ul[class*="Variables_List"]');
    if (variablesList) {
        for (const entry of variablesList.children) {
            const value = valueFromEntry(entry);
            if (value !== null) return value;
        }
    }
    if (whatsearch === 'id') {
        for (const wrapper of doc.querySelectorAll('#__next div[class*="List_ListWrapper"]')) {
            const wrapperKey = wrapper.textContent.split(':')[0]?.trim();
            if (!keyMatches(wrapperKey)) continue;
            for (const entry of wrapper.children) {
                const value = valueFromEntry(entry);
                if (value !== null) return value;
            }
        }
    }
    return '';
}

function findUuidIn(rootDoc, selector) {
    for (const el of rootDoc.querySelectorAll(selector)) {
        const text = el.textContent.trim();
        if (UUID_RE.test(text)) return text;
    }
    return null;
}

function getChatId() {
    const hrefnow = window.location.href;
    if (hrefnow.includes('skyeng.autofaq.ai/logs')) {
        const fromAddress = window.location.pathname.split('/').find((part) => UUID_RE.test(part));
        if (fromAddress) return fromAddress;
        const doc = getIframeDoc();
        const candidates = [];
        if (doc) {
            candidates.push(
                findUuidIn(doc, 'span[id^="mantine-"][id$="-target"]'),
                findUuidIn(doc, 'span, div, p, a'),
                findUuidIn(doc, '[aria-controls*="mantine-"]')
            );
        }
        candidates.push(
            findUuidIn(document, 'span[id^="mantine-"][id$="-target"]'),
            findUuidIn(document, 'span, div, p, a')
        );
        return candidates.find(Boolean) || '';
    }
    if (hrefnow.includes('tickets/assigned')) {
        const doc = getIframeDoc();
        const selectedCard = doc?.querySelector('#__next [class^="DialogsCard_Card"][aria-selected="true"]');
        return selectedCard?.getAttribute('data-conv-id') || '';
    }
    if (hrefnow.includes('tickets/archive')) {
        for (const field of document.querySelectorAll('.ant-spin-container')) {
            if (field.textContent.split(':')[0] === 'ID') {
                const firstChild = field.children[0];
                const value = firstChild?.textContent?.split(':')[1]?.trim();
                if (value) return value;
            }
        }
    }
    return '';
}
window.getChatId = getChatId;

const SERVICE_NAME_PREFIXES = ['тьютор', 'тютор', 'тутор', 'бадди', 'tutor', 'buddy'];
function getActiveConvUserName() {
    const nameField = getIframeDoc()?.querySelectorAll('[class^="User_Preview"]')[0];
    if (!nameField) return '';
    // Бейдж роли («У Ученик» / «П Родитель») и панель кнопок вставляет само расширение внутрь этого блока — в имя они попадать не должны
    const clone = nameField.cloneNode(true);
    clone.querySelectorAll('.UsersInfo, #userTypeId').forEach((n) => n.remove());
    const nameParts = clone.textContent.trim().split(/[\s_]+/);
    const firstPart = nameParts[0].toLowerCase();
    if (SERVICE_NAME_PREFIXES.includes(firstPart)) return nameParts[1] || '';
    return firstPart ? nameParts[0] : '';
}

function hmsToSeconds(timeStr) {
    const [h, m, s] = timeStr.split(':').map(Number);
    return (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
}

const CARD_COLOR_KEYS = {
    newChat: 'answchatcolor',
    awaitingAnswer: 'responschatcolor',
    closingSoon: 'defaclschatcolor'
};

function paintCard(card, colorKey) {
    card.style.setProperty('--chat-card-bg', localStorage.getItem(CARD_COLOR_KEYS[colorKey]));
}

// ⚡ checkchats экспортируется в window для utils.js
function checkchats() {
    const doc = getIframeDoc();
    if (!doc) return;
    const cards = doc.querySelectorAll('[class*="DialogsCard_Card"]');
    const timers = doc.querySelectorAll('[class*="DialogsCard_Timers"]');
    cards.forEach((card) => card.style.removeProperty('--chat-card-bg'));
    timers.forEach((timer) => {
        const card = timer.closest('[class*="DialogsCard_Card"]');
        if (!card) return;
        const timeClose = timer.children[2]?.textContent?.trim();
        const timeAnswer = timer.children[1]?.textContent?.trim();
        if (!timeClose && !timeAnswer) paintCard(card, 'newChat');
        else if (!timeClose && timeAnswer) paintCard(card, 'awaitingAnswer');
        else if (timeClose && hmsToSeconds(timeClose) < 120) paintCard(card, 'closingSoon');
    });
}
window.checkchats = checkchats;

// ⚡ injectChatCardStyle: пишем CSS только при изменении
function injectChatCardStyle() {
    const doc = getIframeDoc();
    if (!doc || !doc.head) return;
    let style = doc.getElementById('chmaf-card-fix');
    if (!style) {
        style = doc.createElement('style');
        style.id = 'chmaf-card-fix';
        doc.head.appendChild(style);
    }
    const cssText = `[class*="DialogsCard_Card"] { background-color: var(--chat-card-bg, transparent) !important; transition: background-color 0.3s ease; }`;
    if (style.textContent === cssText) return; // после перезагрузки области чатов стиль пустой — запишем снова
    style.textContent = cssText;
}

// ============================================================
// Синхронизация токенов с CLEANUP
// ============================================================
// Токен CRM нужен одной кнопке синхронизации в окне услуг. Хранится только в chrome.storage расширения:
// раньше он копировался в localStorage AutoFAQ, где его мог прочитать любой скрипт страницы.
async function getToken() {
    return (await chrome.storage.local.get('token_global')).token_global;
}
function setToken(token) { return chrome.storage.local.set({ token_global: token }); }

if (location.host === 'crm2.skyeng.ru') {
    let lastCrmToken = '';
    const syncCrmToken = async () => {
        const token = localStorage.getItem('token_global');
        if (!token || token === lastCrmToken) return;
        try {
            await setToken(token);
            lastCrmToken = token;   // CRM обновила токен — подхватываем без перезагрузки страницы
        } catch (error) {
            clearInterval(crmTokenInterval);   // расширение обновлено, страница старая
        }
    };
    const crmTokenInterval = setInterval(syncCrmToken, 3000);
    window.cleanupRegistry?.register(() => clearInterval(crmTokenInterval));
}

if (location.host === 'skyeng.autofaq.ai') {
    try { localStorage.removeItem('token_global'); } catch { }   // копия от прежних версий
}

function formatServiceType(serviceTypeKey) {
    const parts = serviceTypeKey.split('_');
    let subjectKey, lessontype = 'group';
    if (parts[0] === 'lc' && parts[1] === 'exam') subjectKey = parts[3];
    else if (parts[0] === 'english' && parts[1] === 'adult' && (parts[2] === 'courses' || parts[2] === 'minicourses')) {
        subjectKey = 'english'; lessontype = 'f2f';
    } else subjectKey = parts[2];
    const subject = subjectTranslations[subjectKey] || subjectKey;
    let format = formatTranslations[parts[3]] || formatTranslations[parts[4]] || formatTranslations[parts[parts.length - 1]];
    if (format) format = `<span style="font-weight:bold;color:#00b8ff;text-transform:uppercase">${format}</span>`;
    if (parts.includes('life') || parts.includes('talks') || parts.includes('coach')) {
        return { formattedText: format || '', lessontype };
    }
    return { formattedText: format ? `${subject} ${format}`.trim() : subject, lessontype };
}

function highlightSearchText(item, searchText) {
    if (typeof item !== 'string' || !searchText) return item;
    // item и searchText — внешние данные (Jira/задачи/ввод оператора):
    // экранируем до вставки в innerHTML, иначе <img onerror=...> в тексте
    // задачи превратится в исполняемый HTML
    const escapeHtml = chmafEsc;
    const escaped = searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(escaped, 'i');
    const replacement = `<span style="color:MediumSpringGreen;font-weight:700;">${escapeHtml(searchText.toUpperCase())}</span>`;
    let cleaned = escapeHtml(item).replace(/&quot;\s*:\s*/g, ' – ');
    return cleaned.replace(pattern, replacement);
}

function applyEnLangHue(hue) {
    let h = parseInt(hue ?? localStorage.getItem('enLangHue'), 10);
    if (Number.isNaN(h)) h = 265;
    document.body.style.setProperty('--en-h', String(h));
}
window.applyEnLangHue = applyEnLangHue;
applyEnLangHue();

// Горячие клавиши
function onStatusHotkey(event) {
    if (!event.altKey || event.repeat || window.location.pathname === '/login') return;
    if (event.code === 'KeyO') setStatusByOperator('Offline');
    else if (event.code === 'KeyI') setStatusByOperator('Busy');
}
if (window.location.host === 'skyeng.autofaq.ai') document.addEventListener('keydown', onStatusHotkey);

// ⚡ Banner removal С CLEANUP (было: setInterval навсегда)
if (location.hostname === 'student.skyeng.ru') {
    const bannerInterval = setInterval(() => {
        if (!location.href.startsWith('https://student.skyeng.ru/home')) return;
        document.querySelector('.tag.promo-image')?.remove();
    }, 500);
    window.cleanupRegistry?.register(() => clearInterval(bannerInterval));
}

// Запускаем uiTick только если мы на нужном домене
if (location.host === 'skyeng.autofaq.ai') startUiTick();

// ============================================================
// ⚡ Обнаружение обновления расширения / инвалидации контекста
// ============================================================
(function initContextInvalidationWatcher() {
    // Запускаем только на целевом портале AutoFAQ
    if (location.host !== 'skyeng.autofaq.ai') return;

    let bannerShown = false;

    function showContextInvalidatedBanner() {
        if (bannerShown || document.getElementById('chmaf-context-inval-banner')) return;
        bannerShown = true;

        const banner = document.createElement('div');
        banner.id = 'chmaf-context-inval-banner';
        banner.style.cssText = `
            position: fixed;
            bottom: 20px;
            right: 20px;
            z-index: var(--z-notification, 2147483647);
            background: linear-gradient(135deg, rgba(30, 27, 75, 0.95), rgba(15, 23, 42, 0.95));
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(139, 92, 246, 0.5);
            border-radius: 12px;
            padding: 14px 18px;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5), 0 0 15px rgba(139, 92, 246, 0.3);
            display: flex;
            align-items: center;
            gap: 14px;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            color: #f8fafc;
            animation: chmafSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        `;

        const style = document.createElement('style');
        style.textContent = `
            @keyframes chmafSlideIn {
                from { opacity: 0; transform: translateY(20px) scale(0.95); }
                to { opacity: 1; transform: translateY(0) scale(1); }
            }
        `;
        document.head.appendChild(style);

        banner.innerHTML = `
            <div style="font-size: 24px; line-height: 1;">🚀</div>
            <div style="display: flex; flex-direction: column; gap: 3px;">
                <div style="font-size: 13px; font-weight: 700; color: #fff;">ChMAF обновлён</div>
                <div style="font-size: 12px; color: #94a3b8;">Перезагрузите страницу для активации новых функций</div>
            </div>
            <button id="chmaf-reload-page-btn" style="
                background: linear-gradient(135deg, #7c3aed, #6d28d9);
                border: 1px solid rgba(255, 255, 255, 0.2);
                color: #ffffff;
                font-weight: 600;
                font-size: 12px;
                padding: 7px 14px;
                border-radius: 8px;
                cursor: pointer;
                transition: all 0.2s;
                white-space: nowrap;
            ">Обновить сейчас</button>
            <button id="chmaf-close-inval-banner" style="
                background: transparent;
                border: none;
                color: #94a3b8;
                font-size: 16px;
                cursor: pointer;
                padding: 4px;
                line-height: 1;
            " title="Закрыть">✕</button>
        `;

        document.body.appendChild(banner);

        const reloadBtn = banner.querySelector('#chmaf-reload-page-btn');
        if (reloadBtn) {
            reloadBtn.onmouseover = () => { reloadBtn.style.transform = 'translateY(-1px)'; reloadBtn.style.filter = 'brightness(1.1)'; };
            reloadBtn.onmouseout = () => { reloadBtn.style.transform = 'none'; reloadBtn.style.filter = 'none'; };
            reloadBtn.onclick = () => location.reload();
        }

        const closeBtn = banner.querySelector('#chmaf-close-inval-banner');
        if (closeBtn) {
            closeBtn.onclick = () => banner.remove();
        }
    }

    const checkInterval = setInterval(() => {
        try {
            if (!chrome?.runtime?.id) {
                clearInterval(checkInterval);
                showContextInvalidatedBanner();
            }
        } catch {
            clearInterval(checkInterval);
            showContextInvalidatedBanner();
        }
    }, 10000);

    window.cleanupRegistry?.register(() => clearInterval(checkInterval));
})();