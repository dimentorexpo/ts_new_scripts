// ============================================================
// ChMAF — TemplatesFuncs.js: шаблоны из Google Sheets, кнопки
// информации о пользователе, быстрые теги, отправка ответов.
// ============================================================

// Адреса ТП-скриптов (загружаются асинхронно из chrome.storage)
let TP_addres = '';
let TP_addresRzrv = '';
try {
    chrome.storage.local.get({ TP_addr: '', TP_addrRzrv: '' }, function (result) {
        if (chrome.runtime.lastError) {
            tplErr('chrome.storage.local: не удалось прочитать TP_addr —', chrome.runtime.lastError.message);
        }
        TP_addres = result?.TP_addr || '';
        TP_addresRzrv = result?.TP_addrRzrv || '';
        tplLog('TP-адреса из chrome.storage:', { TP_addres, TP_addresRzrv });
    });
} catch (e) {
    // Extension context invalidated (расширение обновили, а страница открыта) —
    // без этого catch весь файл падал бы и шаблоны перестали бы работать целиком.
    tplErr('chrome.storage.local.get недоступен (context invalidated?) —', e?.message || e);
}

const editorExtensionId = localStorage.getItem('ext_id');

var nameContainer = '';     // ID чата, для которого собрана панель UsersInfo
let currentUserType = '';   // userType активного чата (startTimer ↔ buttonsFromDoc)
let currentVertical = '';   // vertical активного чата

const AF_API_ORIGIN = 'https://skyeng.autofaq.ai';
const AUTOFAQ_TOP_BATCH_URL = `${AF_API_ORIGIN}/api/reason8/autofaq/top/batch`;
const ANSWERS_URL = `${AF_API_ORIGIN}/api/reason8/answers`;

// ============================================================
// Логирование / диагностика
// ============================================================
// Подробные (отладочные) логи включаются флагом: localStorage.setItem('chmafDebug', '1')
// Ошибки и предупреждения пишутся ВСЕГДА — ищи в консоли префикс [ChMAF:Tpl].
const TPL_DEBUG = (() => {
    try { return localStorage.getItem('chmafDebug') === '1'; } catch (e) { return false; }
})();

function tplLog(...args) { if (TPL_DEBUG) console.log('[ChMAF:Tpl]', ...args); }
function tplWarn(...args) { console.warn('[ChMAF:Tpl]', ...args); }
function tplErr(...args) { console.error('[ChMAF:Tpl]', ...args); }

/** Ошибка + тост: оператор видит, что шаблон не отправился, причина — в консоли. */
function tplFail(message) {
    tplErr(message);
    window.showCustomAlert?.(message, 'error');
}

/** Не спамим в консоль одинаковым предупреждением (раз в 60 с на ключ). */
const _tplWarnedAt = new Map();
function tplWarnOnce(key, message, data) {
    const now = Date.now();
    if (now - (_tplWarnedAt.get(key) || 0) < 60000) return;
    _tplWarnedAt.set(key, now);
    if (data === undefined) tplWarn(message);
    else tplWarn(message, data);
}

/**
 * Запускает async-отправку с единым логом ошибки (иначе unhandled rejection молчит).
 * Возвращает true, если шаблон отправлен или вставлен в поле ответа.
 */
function tplRun(promise, label) {
    return Promise.resolve(promise).then((done) => done === true, (error) => {
        tplErr(`${label}: исключение`, { error: error?.message || error, stack: error?.stack });
        if (!error?.toasted) tplFail(`⚠️ ${label}: ошибка отправки — подробности в консоли (ChMAF:Tpl)`);
        return false;
    });
}

/** URL картинок расширения. chrome.runtime.getURL надёжнее localStorage 'ext_id'
 *  (ext_id пишется асинхронно из content.js и на свежих профилях может быть пуст). */
function tplAssetUrl(path) {
    try {
        if (chrome.runtime && chrome.runtime.getURL) return chrome.runtime.getURL(path);
    } catch (e) { /* extension context invalidated — запасной вариант ниже */ }
    return `chrome-extension://${editorExtensionId || ''}/${path}`;
}

/**
 * Сводка состояния для поддержки: попроси коллегу выполнить в консоли (F12)
 * chmafTemplatesDiag() и прислать вывод.
 */
window.chmafTemplatesDiag = function chmafTemplatesDiag() {
    const diag = {
        version: (() => { try { return chrome.runtime.getManifest().version; } catch (e) { return '?'; } })(),
        href: location.href,
        scriptAdr: typeof scriptAdr !== 'undefined' ? scriptAdr : '(не определён)',
        tpflag: (() => { try { return localStorage.getItem('tpflag'); } catch (e) { return null; } })(),
        opsection: typeof getOpSection === 'function'
            ? getOpSection()
            : (typeof opsection !== 'undefined' ? opsection : '?'),
        TP_addres: TP_addres,
        TP_addresRzrv: TP_addresRzrv,
        tableRows: (typeof table !== 'undefined' && Array.isArray(table)) ? table.length : '(не массив)',
        langButton: document.getElementById('languageAF')?.textContent || null,
        modeButton: document.getElementById('msg1')?.textContent || null,
        chatId: typeof getChatId === 'function' ? getChatId() : '?',
        csrfTokenInCookie: (() => { try { return /csrf_token=([^;]*)/.test(document.cookie); } catch (e) { return false; } })(),
        currentUserType: currentUserType,
        currentVertical: currentVertical,
        debug: TPL_DEBUG
    };
    console.log('[ChMAF:Tpl] diag:', diag);
    return diag;
};

/**
 * Копирует текущий диагностический отчёт в буфер обмена и выводит тост.
 */
window.chmafCopyDiagnostics = async function chmafCopyDiagnostics() {
    try {
        const diag = typeof window.chmafTemplatesDiag === 'function'
            ? window.chmafTemplatesDiag()
            : { error: 'chmafTemplatesDiag is not defined' };
        const text = JSON.stringify(diag, null, 2);
        if (typeof copyToClipboard === 'function') {
            await copyToClipboard(text);
        } else if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
        }
        if (typeof createAndShowButton === 'function') {
            createAndShowButton('🩺 Диагностика скопирована в буфер обмена!', 'message');
        }
        return true;
    } catch (e) {
        console.error('[ChMAF] chmafCopyDiagnostics error:', e);
        if (typeof createAndShowButton === 'function') {
            createAndShowButton('⚠️ Не удалось скопировать диагностику', 'error');
        }
        return false;
    }
};

// ============================================================
// Панель кнопок текущего/следующего пользователя (win_UsersInfo)
// ============================================================
const UI_PREFIX = 'usinf';

// SVG-иконки вместо эмодзи: линейные, цвет берут из --acc кнопки (currentColor)
const UI_ICONS = {
    student:  '<path d="M2 9l10-5 10 5-10 5L2 9z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/><path d="M22 9v6"/>',
    teacher:  '<path d="M12 3C7.6 3 4.5 6.4 4.5 10.2c0 4.3 3.2 8 7.5 10.8 4.3-2.8 7.5-6.5 7.5-10.8C19.5 6.4 16.4 3 12 3z"/><path d="M6.8 9.6c2 .1 3.6 1.4 4 3.1-2.1.2-3.9-.9-4-3.1zM17.2 9.6c-2 .1-3.6 1.4-4 3.1 2.1.2 3.9-.9 4-3.1z" fill="currentColor"/><path d="M10.6 16.6h2.8"/>',
    unknown:  '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.6-2.5 2-2.5 3.5M12 17h.01"/>',
    key:      '<circle cx="8" cy="15" r="4"/><path d="M10.8 12.2L20 3M16 7l3 3M14 9l2 2"/>',
    pulse:    '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    history:  '<path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
    idcard:   '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.4 1.8-2 3-2s2.4.6 3 2M15 10h3M15 14h3"/>',
    pencil:   '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    copy:     '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
    check:    '<path d="M5 12.5l5 5 9-11"/>'
};
// Свой цвет иконки (иначе берётся цвет кнопки): инопланетянин — зелёный
const UI_ICON_COLOR = { teacher: '#7ee787' };
function svgIcon(name, size = 18) {
    const d = UI_ICONS[name] || UI_ICONS.unknown;
    const col = UI_ICON_COLOR[name] ? ` style="color:${UI_ICON_COLOR[name]}"` : '';
    return `<svg${col} viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

const usersConfig = [
    {
        rowId: 'currUserRow', rowVisible: true,
        buttons: [
            { id: 'CurrUser',       content: 'student', label: 'CRM',            accent: '#4f8cff' },
            { id: 'CurUsLoginer',   content: 'key', label: 'Логинер',        accent: '#f5b300' },
            { id: 'CurUstroublesh', content: 'pulse', label: 'Troubleshooter', accent: '#a66bff' },
            { id: 'CurUsChatHis',   content: 'history', label: 'История',        accent: '#ff8a3d' },
            { id: 'CurUsUserInf',   content: 'idcard', label: 'Инфо',           accent: '#e0a526' },
            { id: 'CurUsAdminka',   content: 'pencil', label: 'Админка',        accent: '#ff5d73' }
        ]
    },
    {
        rowId: 'nextUsersp', rowVisible: false,
        buttons: [
            { id: 'NextUser',        content: 'teacher', label: 'CRM',            accent: '#4f8cff' },
            { id: 'NextUsLoginer',   content: 'key', label: 'Логинер',        accent: '#f5b300' },
            { id: 'NextUstroublesh', content: 'pulse', label: 'Troubleshooter', accent: '#a66bff' },
            { id: 'NextUsChatHis',   content: 'history', label: 'История',        accent: '#ff8a3d' },
            { id: 'NextUsUserInf',   content: 'idcard', label: 'Инфо',           accent: '#e0a526' },
            { id: 'NextUsAdminka',   content: 'pencil', label: 'Админка',        accent: '#ff5d73' }
        ]
    }
];

const glassmorphismCSS = `
.${UI_PREFIX}-glass-panel {
    display: flex !important;
    flex-direction: column !important;
    gap: 8px !important;
    width: fit-content !important;
    padding: 10px !important;
    border-radius: 16px !important;
    background: rgba(127,127,127,0.06);
    border: 1px solid rgba(127,127,127,0.18);
}

.${UI_PREFIX}-row {
    display: flex !important;
    align-items: center !important;
    gap: 6px !important;
    padding: 4px 6px 4px 4px !important;
    border-radius: 999px !important;
    background: rgba(127,127,127,0.10);
    animation: ${UI_PREFIX}-in .35s cubic-bezier(.2,.8,.2,1) both;
}

/* Метка ряда: Тек. / След. */
.${UI_PREFIX}-row-tag {
    min-width: 44px !important;
    height: 22px !important;
    padding: 0 8px !important;
    margin-right: 2px !important;
    border-radius: 999px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    font: 700 10px/1 'Segoe UI', system-ui, sans-serif !important;
    letter-spacing: .4px !important;
    text-transform: uppercase !important;
    color: rgba(150,150,150,1) !important;
    background: rgba(127,127,127,0.16) !important;
}
#nextUsersp .${UI_PREFIX}-row-tag { color: #8fb4ff !important; background: rgba(79,140,255,.16) !important; }

.${UI_PREFIX}-btn-glass {
    --acc: #8a8a8a;
    position: relative !important;
    width: 34px !important;
    height: 34px !important;
    min-width: 34px !important;
    padding: 0 !important;
    margin: 0 !important;
    border-radius: 50% !important;
    border: 1px solid color-mix(in srgb, var(--acc) 38%, transparent);
    background: color-mix(in srgb, var(--acc) 14%, transparent);   /* без !important: тема из Settings.js может перекрасить */
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    cursor: pointer !important;
    outline: none !important;
    transition: transform .18s cubic-bezier(.3,1.4,.6,1), box-shadow .18s ease,
                border-color .18s ease, background .25s ease !important;
}
.${UI_PREFIX}-btn-glass:hover {
    z-index: 100 !important;
    transform: translateY(-3px) scale(1.08) !important;
    border-color: var(--acc) !important;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--acc) 22%, transparent),
                0 6px 14px rgba(0,0,0,.25) !important;
}
.${UI_PREFIX}-btn-glass:active { transform: scale(.9) !important; transition-duration: .05s !important; }
.${UI_PREFIX}-btn-glass:focus-visible { box-shadow: 0 0 0 2px var(--acc) !important; }

.${UI_PREFIX}-icon-box {
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    line-height: 1 !important;
    color: var(--acc) !important;
    filter: drop-shadow(0 0 4px color-mix(in srgb, var(--acc) 55%, transparent));
}
.${UI_PREFIX}-icon-box svg { display: block !important; }
.${UI_PREFIX}-btn-glass:hover .${UI_PREFIX}-icon-box { color: #fff !important; }
.${UI_PREFIX}-btn-glass:hover { background: color-mix(in srgb, var(--acc) 38%, transparent); }
.${UI_PREFIX}-copy svg { display: block !important; }

/* Подсказка */
.${UI_PREFIX}-label-text {
    position: absolute !important;
    bottom: calc(100% + 8px) !important;
    left: 50% !important;
    transform: translate(-50%, 6px) scale(.92) !important;
    opacity: 0 !important;
    pointer-events: none !important;
    padding: 4px 9px !important;
    border-radius: 7px !important;
    white-space: nowrap !important;
    font: 600 11.5px/1.2 'Segoe UI', system-ui, sans-serif !important;
    color: #fff !important;
    background: #1f2430 !important;
    border-bottom: 2px solid var(--acc) !important;
    box-shadow: 0 6px 16px rgba(0,0,0,.3) !important;
    transition: opacity .18s ease, transform .22s cubic-bezier(.3,1.4,.6,1) !important;
}
.${UI_PREFIX}-btn-glass:hover .${UI_PREFIX}-label-text {
    opacity: 1 !important;
    transform: translate(-50%, 0) scale(1) !important;
}

/* Бейдж роли рядом с именем: У / П / РУ */
.${UI_PREFIX}-role {
    --rc: #8a8a8a;
    display: inline-flex !important;
    align-items: center !important;
    gap: 7px !important;
    height: 30px !important;
    margin: 4px 0 10px 0 !important;
    padding: 0 14px 0 5px !important;
    border-radius: 999px !important;
    vertical-align: middle !important;
    font: 700 14px/1 'Segoe UI', system-ui, sans-serif !important;
    letter-spacing: .3px !important;
    color: var(--rc) !important;
    background: color-mix(in srgb, var(--rc) 14%, transparent) !important;
    border: 1px solid color-mix(in srgb, var(--rc) 40%, transparent) !important;
    box-shadow: 0 0 14px color-mix(in srgb, var(--rc) 30%, transparent) !important;
    cursor: default !important;
    animation: ${UI_PREFIX}-in .35s cubic-bezier(.2,.8,.2,1) both;
}
.${UI_PREFIX}-role:empty { display: none !important; }
.${UI_PREFIX}-role-code {
    min-width: 22px !important;
    height: 22px !important;
    padding: 0 6px !important;
    border-radius: 999px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    font-size: 12px !important;
    color: #fff !important;
    background: var(--rc) !important;
}
.${UI_PREFIX}-role--student { --rc: #ff5d73; }
.${UI_PREFIX}-role--parent  { --rc: #ff8a3d; }
.${UI_PREFIX}-role--teacher { --rc: #4f8cff; }

/* Кнопка копирования ссылки на CRM */
.${UI_PREFIX}-copy {
    width: 26px !important;
    height: 26px !important;
    margin-left: 6px !important;
    padding: 0 !important;
    border-radius: 50% !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    vertical-align: middle !important;
    color: #9aa9ff !important;
    line-height: 1 !important;
    cursor: pointer !important;
    border: 1px solid rgba(127,127,127,0.25) !important;
    background: rgba(127,127,127,0.12) !important;
    transition: transform .18s cubic-bezier(.3,1.4,.6,1), box-shadow .18s ease, border-color .18s ease, background .25s ease !important;
}
.${UI_PREFIX}-copy:hover {
    transform: translateY(-2px) scale(1.1) !important;
    border-color: #7c8cff !important;
    box-shadow: 0 0 0 3px rgba(124,140,255,.22), 0 4px 10px rgba(0,0,0,.25) !important;
}
.${UI_PREFIX}-copy:active { transform: scale(.88) !important; transition-duration: .05s !important; }
.${UI_PREFIX}-copy.is-done {
    border-color: #2ed573 !important;
    background: rgba(46,213,115,.18) !important;
    box-shadow: 0 0 0 3px rgba(46,213,115,.25) !important;
    animation: ${UI_PREFIX}-pop .35s cubic-bezier(.3,1.6,.5,1);
}
@keyframes ${UI_PREFIX}-pop { 0% { transform: scale(.7); } 100% { transform: scale(1); } }

@keyframes ${UI_PREFIX}-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
`;

function buildBtn(cfg) {
    const accent = cfg.accent ? ` style="--acc:${cfg.accent}"` : '';
    return `
    <button class="${UI_PREFIX}-btn-glass" id="${cfg.id}" aria-label="${cfg.label}"${accent}>
        <div class="${UI_PREFIX}-icon-box"><span>${svgIcon(cfg.content)}</span></div>
        <span class="${UI_PREFIX}-label-text">${cfg.label}</span>
    </button>`;
}

function buildRow(cfg) {
    const display = cfg.rowVisible ? 'flex' : 'none';
    const tag = cfg.tag ? `<span class="${UI_PREFIX}-row-tag">${cfg.tag}</span>` : '';
    return `
    <div id="${cfg.rowId}" class="${UI_PREFIX}-row" style="display: ${display}">
        ${tag}${cfg.buttons.map(buildBtn).join('')}
    </div>`;
}

var win_UsersInfo = `
<style>${glassmorphismCSS}</style>
<div class="${UI_PREFIX}-glass-panel">
    ${usersConfig.map(buildRow).join('')}
</div>
`;

// ============================================================
// Кнопка «Взять запрос» и индикатор урока
// ============================================================

/** Внедряет в документ (iframe AutoFAQ) CSS анимированной кнопки «Взять запрос». */
function ensureTakeRequestStyle(doc) {
    if (!doc || !doc.head || doc.getElementById('chmaf-take-style')) return;
    const B = 'button[class*="Operator_TakeRequestButton"].chmaf-take-hot';
    const style = doc.createElement('style');
    style.id = 'chmaf-take-style';
    style.textContent = `
@keyframes chmafFlow{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}
@keyframes chmafGlow{0%,100%{box-shadow:0 0 0 0 rgba(243,71,35,.55),0 4px 14px rgba(243,71,35,.35)}50%{box-shadow:0 0 0 7px rgba(243,71,35,0),0 6px 22px rgba(221,36,118,.55)}}
@keyframes chmafSweep{0%{left:-70%}60%,100%{left:140%}}
@keyframes chmafDot{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.6);opacity:.5}}
${B}{position:relative;overflow:hidden;border:0 !important;color:#fff !important;font-weight:700;letter-spacing:.2px;opacity:1 !important;
background:linear-gradient(115deg,#ff512f,#f34723 30%,#dd2476 60%,#ff8a00 90%) !important;background-size:300% 100% !important;
animation:chmafFlow 4s ease infinite,chmafGlow 1.7s ease-in-out infinite;transition:transform .15s ease,filter .2s ease;text-shadow:0 1px 2px rgba(0,0,0,.35)}
${B}::before{content:"";position:absolute;top:0;left:-70%;width:45%;height:100%;pointer-events:none;background:linear-gradient(100deg,transparent,rgba(255,255,255,.45),transparent);transform:skewX(-20deg);animation:chmafSweep 2.6s ease-in-out infinite}
${B}::after{content:"";display:inline-block;width:8px;height:8px;margin-left:8px;border-radius:50%;background:#fff;vertical-align:middle;animation:chmafDot 1.2s ease-in-out infinite}
${B}:hover{transform:translateY(-1px) scale(1.03);filter:brightness(1.12)}
${B}:active{transform:scale(.98)}
@media (prefers-reduced-motion:reduce){${B},${B}::before,${B}::after{animation:none}}`;
    doc.head.appendChild(style);
}

/** Красит кнопку взятия запроса при наличии входящих. */
function requestsRed(taketaskElement) {
    if (!taketaskElement) return;

    const text = taketaskElement.textContent.trim();
    const hasRequests = /Взять запрос\s*\(\d+\)/.test(text);

    // Активна ли тёмная/кастомная тема
    const doc = taketaskElement.ownerDocument;
    const isDark = !!(doc.getElementById('chmaf-bg-iframe') || document.getElementById('chmaf-bg-main'));

    ensureTakeRequestStyle(doc);

    if (hasRequests) {
        // Анимированный градиент вместо плоской красной заливки (стили — ensureTakeRequestStyle)
        taketaskElement.style.removeProperty('background');
        taketaskElement.style.removeProperty('color');
        taketaskElement.classList.add('chmaf-take-hot');
    } else {
        taketaskElement.classList.remove('chmaf-take-hot');
        taketaskElement.style.removeProperty('background');
        taketaskElement.style.removeProperty('color');

        if (!isDark && text === 'Нет входящих запросов') {
            taketaskElement.style.setProperty('background', 'white', 'important');
        }
    }
}

/** Теги из payload чата: сервер отдаёт список, JSON-строку или строку через запятую. */
function parseChatTags(payload) {
    const raw = payload?.tags?.value;
    if (Array.isArray(raw)) return raw.map(String);
    if (typeof raw !== 'string' || !raw.trim()) return [];
    try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(String);
    } catch { /* обычный список через запятую */ }
    return raw.split(',');
}

/** Теги, которые уже стоят в чате. null — узнать не удалось. */
async function currentChatTags(chatId) {
    for (let attempt = 1; attempt <= 2; attempt++) {
        try {
            return parseChatTags((await doOperationsWithConversations(chatId))?.payload);
        } catch (error) {
            tplWarn('currentChatTags: не удалось прочитать теги чата', { chatId, attempt, error: error?.message || error });
        }
    }
    return null;
}

// Сервер хранит теги одним списком: читаем и пишем строго по очереди, иначе два быстрых нажатия затрут друг друга
let tagsTail = Promise.resolve();
function inTagOrder(job) {
    tagsTail = tagsTail.then(job, job);
    return tagsTail;
}

/** Добавляет или снимает теги, остальные теги чата остаются. Значения из таблицы не меняем: у части есть пробел в конце. */
function changeChatTags(chatId, { add = [], remove = [] }) {
    return inTagOrder(async () => {
        const before = await currentChatTags(chatId);
        if (!before) { // не знаем, что стоит, — не рискуем стереть
            window.showCustomAlert?.('Теги не изменены: не удалось прочитать теги чата', 'error');
            return false;
        }
        const off = new Set(remove.map((tag) => tag.trim()));
        const all = new Map(before.filter((tag) => tag.trim() && !off.has(tag.trim())).map((tag) => [tag.trim(), tag]));
        for (const tag of add) if (!all.has(tag.trim())) all.set(tag.trim(), tag);

        const ok = await setChatPayload(chatId, [{ name: 'tags', value: [...all.values()] }], 'Теги не изменены');
        if (ok) quickTagsSet.set(chatId, new Set(all.keys()));
        return ok;
    });
}

/**
 * Добавляет теги шаблона (строкой «тег1,тег2») к тем, что уже стоят в чате:
 * сервер хранит список целиком, поэтому отправляем старые и новые вместе.
 */
async function newTags(tagName, chatId = getChatId()) {
    const tags = String(tagName).split(',').map((t) => t.trim()).filter(Boolean);
    if (!chatId || !tags.length) {
        tplLog('newTags: нет чата или тегов', { chatId, tagName });
        return false;
    }
    return inTagOrder(async () => {
        const before = await currentChatTags(chatId);
        if (!before) { // сервер хранит список целиком: не зная его, стёрли бы чужие теги
            window.showCustomAlert?.(`Теги шаблона не поставлены: не удалось прочитать теги чата. Поставьте вручную: ${tags.join(', ')}`, 'error');
            return false;
        }
        const all = before.filter((tag) => tag.trim());
        const known = new Set(all.map((tag) => tag.trim()));
        for (const tag of tags) if (!known.has(tag)) all.push(tag);
        if (tags.every((tag) => known.has(tag))) return true; // всё уже стоит

        const ok = await setChatPayload(chatId, [{ name: 'tags', value: all }], 'Теги не поставлены');
        if (ok) quickTagsSet.set(chatId, new Set(all.map((tag) => tag.trim())));
        return ok;
    });
}

/** Красная плашка «идёт урок» на активной карточке чата. */
function Lessonisnow(iframeDoc) {
    if (!iframeDoc) return;
    const convList = iframeDoc.querySelectorAll('#__next [class^="DialogsCard_Card"]');
    if (!convList.length) return;

    const lessonStatus = SearchinAFnewUI('nextClass-statusHTML');
    if (!lessonStatus.includes('идет') && !lessonStatus.includes('идёт')) return;

    const activeConvElem =
        Array.from(convList).find((card) => card.getAttribute('aria-selected') === 'true');

    if (activeConvElem && activeConvElem.getElementsByClassName('LessonIndicator').length === 0) {
        const host = activeConvElem.children[0]?.children[0];
        if (!host) {
            tplLog('Lessonisnow: вёрстка карточки чата изменилась — индикатор урока не вставлен');
            return;
        }
        const indicator = iframeDoc.createElement('span');
        indicator.style.cssText =
            'background:rgb(187,5,5);padding:5px;color:#fff;font-weight:400;border:1px solid black;';
        indicator.className = 'LessonIndicator';
        indicator.textContent = lessonStatus;

        host.append(indicator);
    }
}

// ============================================================
// Автостатус при входе на /tickets/common
// ============================================================
// Автостатус при входе перенесён в content.js (runLoginStatus): работает на любой странице, проверяет результат и повторяет


// ============================================================
// startTimer — основной цикл (каждые 500 мс)
// ============================================================

/** Обновляет строку «вертикаль + тип» в окне тестовых пользователей. */
function updateUserBadgeInTestUsers(iframeDoc) {
    // ⚡ Сначала обновляем userType/vertical (нужны buttonsFromDoc для «ус+брауз»),
    // потом уже UI. Раньше при отсутствии панели TestUsers/чата значения
    // оставались от предыдущего чата и у коллег уходил неверный шаблон.
    currentUserType = SearchinAFnewUI('userType');
    currentVertical = currentUserType === 'teacher'
        ? SearchinAFnewUI('teacherVertical')
        : SearchinAFnewUI('supportVertical');

    if (!document.getElementById('TestUsers')) return;

    const infoUserEl = document.getElementById('addInfoUser');
    if (!infoUserEl) return;

    const convList = iframeDoc.querySelectorAll('#__next [class^="DialogsCard_Card"]');
    if (!convList.length) {
        infoUserEl.innerHTML = '';
        return;
    }

    if (currentUserType === '' || currentVertical === '') {
        tplLog('updateUserBadgeInTestUsers: пустые userType/vertical', { currentUserType, currentVertical });
    }

    // textContent вместо innerHTML: vertical/userType приходят из DOM сайта
    // (SearchinAFnewUI) и не должны интерпретироваться как HTML.
    infoUserEl.textContent = (currentUserType === '' || currentVertical === '')
        ? ''
        : `${currentVertical} + ${currentUserType}`;
}

/** Показывает/скрывает панель быстрых тегов согласно настройке. */
function toggleQuickTags(iframeDoc, usernameField, tagsShowFlag) {
    if (!usernameField) return;

    if (tagsShowFlag === '1') {
        showTaggs(iframeDoc);
    } else {
        iframeDoc.getElementById('quickTagsdiv')?.remove();
    }
}

/** Строит или пересобирает панель UsersInfo при смене чата. */
function rebuildUsersPanelIfNeeded(iframeDoc, usernameField) {
    const panels = iframeDoc.getElementsByClassName('UsersInfo');

    if (panels.length === 0) {
        buildUsersPanel(iframeDoc, usernameField);
    } else if (panels.length === 1 && getChatId() !== nameContainer) {
        // Чат сменился — убираем старую панель для пересборки
        panels[0].remove();
        iframeDoc.getElementById('userTypeId')?.remove();
        iframeDoc.getElementById('diskettocopy')?.remove();
    }
}

function buildUsersPanel(iframeDoc, usernameField) {
    const nameRow = usernameField.children[0];
    if (!nameRow) {
        tplWarnOnce('noNameRow',
            'buildUsersPanel: строка имени пользователя пуста (usernameField.children[0]) — панель UsersInfo не построена. Вёрстка AutoFAQ изменилась?');
        return;
    }

    const userTypeName = iframeDoc.createElement('span');
    userTypeName.id = 'userTypeId';
    userTypeName.className = `${UI_PREFIX}-role`;

    const usersInfoField = iframeDoc.createElement('div');
    usersInfoField.className = 'UsersInfo';
    usersInfoField.style.cssText = 'display:block;';
    usersInfoField.innerHTML = win_UsersInfo;
    usersInfoField.prepend(userTypeName); // бейдж роли — под именем, над панелью кнопок
    usernameField.append(usersInfoField);

    nameContainer = getChatId();
    const usertypeis = SearchinAFnewUI('userType');

    // 💾 копировать ссылку на карточку в CRM
    const copyCrmFromName = iframeDoc.createElement('span');
    copyCrmFromName.innerHTML = svgIcon('copy', 14);
    copyCrmFromName.className = `${UI_PREFIX}-copy`;
    copyCrmFromName.title = 'Скопировать ссылку на CRM';
    copyCrmFromName.id = 'diskettocopy';
    nameRow.append(copyCrmFromName);
    let copyResetTimer = null;
    copyCrmFromName.onclick = async function () {
        const idaf = SearchinAFnewUI('id');
        if (!idaf) {
            createAndShowButton('ID пользователя не найден — ссылка не скопирована', 'error');
            return;
        }
        try {
            await copyToClipboard('https://crm2.skyeng.ru/persons/' + idaf);
        } catch (error) {
            createAndShowButton('Не удалось скопировать ссылку на CRM', 'error');
            return;
        }
        createAndShowButton('💾 Cкопировано', 'message');

        clearTimeout(copyResetTimer);
        copyCrmFromName.innerHTML = svgIcon('check', 14);
        copyCrmFromName.classList.remove('is-done');
        void copyCrmFromName.offsetWidth; // перезапуск анимации
        copyCrmFromName.classList.add('is-done');
        copyResetTimer = setTimeout(() => {
            copyCrmFromName.innerHTML = svgIcon('copy', 14);
            copyCrmFromName.classList.remove('is-done');
        }, 1200);
    };

    paintUserTypeBadge(iframeDoc, usertypeis);
    buttonsfunctionsinfo(iframeDoc, usertypeis);
}

/** Иконка+подпись для кнопки Curr/Next панели. */
function setUserIcon(iframeDoc, buttonId, icon, label) {
    const iconEl = iframeDoc.querySelector(`#${buttonId} .usinf-icon-box span`);
    if (iconEl) iconEl.innerHTML = svgIcon(icon);

    if (label) {
        const labelEl = iframeDoc.querySelector(`#${buttonId} .usinf-label-text`);
        if (labelEl) labelEl.textContent = label;
    }
}

const ROLE_BADGES = {
    student: { code: 'У',  name: 'Ученик' },
    parent:  { code: 'РУ', name: 'Родитель' },
    teacher: { code: 'П',  name: 'Преподаватель' }
};

/** Красит бейдж роли: цветная таблетка «[У] Ученик». */
function setRoleBadge(badge, role) {
    const info = ROLE_BADGES[role];
    if (!info) return;
    badge.className = `${UI_PREFIX}-role ${UI_PREFIX}-role--${role}`;
    badge.title = info.name;
    badge.innerHTML = `<span class="${UI_PREFIX}-role-code">${info.code}</span>${info.name}`;
}

/** Бейдж типа пользователя и пары «текущий → следующий». */
function paintUserTypeBadge(iframeDoc, usertypeis) {
    const badge = iframeDoc.getElementById('userTypeId');
    if (!badge) {
        tplWarnOnce('noUserTypeBadge', 'paintUserTypeBadge: элемент #userTypeId не найден — панель UsersInfo не построена');
        return;
    }

    const showNextRow = () => {
        const nextRow = iframeDoc.getElementById('nextUsersp');
        if (nextRow) nextRow.style.display = 'flex';
        else tplWarnOnce('noNextUsersp', 'paintUserTypeBadge: блок #nextUsersp не найден в панели UsersInfo');
    };

    const ICON_TEACHER = 'teacher';
    const LABEL_TEACHER = 'CRM П';
    const ICON_STUDENT = 'student';
    const LABEL_STUDENT = 'CRM У';

    if (usertypeis === 'teacher') {
        setRoleBadge(badge, 'teacher');

        setUserIcon(iframeDoc, 'CurrUser', ICON_TEACHER, LABEL_TEACHER);

        if (SearchinAFnewUI('nextClass-studentId') !== '') {
            setUserIcon(iframeDoc, 'NextUser', ICON_STUDENT, LABEL_STUDENT);
            showNextRow();
        }
    } else if (usertypeis === 'student' || usertypeis === 'parent') {
        setRoleBadge(badge, usertypeis);

        setUserIcon(iframeDoc, 'CurrUser', ICON_STUDENT, LABEL_STUDENT);

        if (SearchinAFnewUI('nextClass-teacherId') !== '') {
            setUserIcon(iframeDoc, 'NextUser', ICON_TEACHER, LABEL_TEACHER);
            showNextRow();
        }
    } else {
        setUserIcon(iframeDoc, 'CurrUser', 'unknown', null);
    }
}

function startTimer() {
    const tagsShowFlag = localStorage.getItem('showquicktags');
    const hrefIsNow = window.location.href;
    const iframeElement = document.querySelector('[class^="NEW_FRONTEND__frame"]');
    let taketaskElement = null;

    if (iframeElement) {
        const iframeDoc = iframeElement.contentDocument || iframeElement.contentWindow?.document;
        const usernameField = iframeDoc?.querySelectorAll('[class^="User_Preview"]')[0];
        const searchList = iframeDoc?.querySelectorAll('[class^="Operator_DialogsActions"]') ?? [];

        // Ищем кнопку «Взять запрос»
        for (const actions of searchList) {
            const candidate = actions.children[1];
            if (candidate &&
                Array.from(candidate.classList).some((c) => c.includes('Operator_TakeRequestButton'))) {
                taketaskElement = candidate;
                break;
            }
        }

        if (hrefIsNow.includes('skyeng.autofaq.ai/tickets/assigned')) {
            Lessonisnow(iframeDoc);
            requestsRed(taketaskElement);

            const isTpBranch = scriptAdr === TP_addres || scriptAdr === TP_addresRzrv;
            const expectsTpBranch =
                localStorage.getItem('tpflag') === 'ТП' ||
                (typeof isTpOperator === 'function' && isTpOperator());
            if (!isTpBranch && expectsTpBranch) {
                // Раз в минуту: коллега считается ТП-оператором, а ТП-блок (панель,
                // теги, бейдж) не активен — scriptAdr не совпал с TP_addr из storage.
                tplWarnOnce('tpBranch',
                    'ТП-блок отключён: scriptAdr не совпадает с TP_addr из chrome.storage',
                    { scriptAdr, TP_addres, TP_addresRzrv, tpflag: localStorage.getItem('tpflag') });
            }

            if (isTpBranch) { // блок только для ТП
                updateUserBadgeInTestUsers(iframeDoc);
                toggleQuickTags(iframeDoc, usernameField, tagsShowFlag);

                if (hrefIsNow.includes('skyeng.autofaq.ai/tickets/assigned') && usernameField) {
                    rebuildUsersPanelIfNeeded(iframeDoc, usernameField);
                }
            }
        }
    }

    // Звук при входящих запросах. Если звук выключили в настройках, ушли со
    // страницы /assigned или кнопка «Взять запрос» пропала — звук глушим.
    // Раньше в этих случаях ConvAudio не вызывался, и сигнал повторялся бесконечно.
    const soundWanted = localStorage.getItem('audio') === '1' &&
        hrefIsNow.includes('skyeng.autofaq.ai') && taketaskElement &&
        taketaskElement.textContent !== 'Нет входящих запросов';
    // soundintervalset/audio объявлены в content.js — проверяем через typeof,
    // чтобы вызов каждые 500 мс не падал, если их там нет
    if (soundWanted) ConvAudio('on');
    else if (typeof soundintervalset !== 'undefined' && soundintervalset) ConvAudio('off');
}

// ============================================================
// Действия кнопок панели UsersInfo
// ============================================================

/** Ссылка на Troubleshooter: вчера и сегодня. */
function buildTroubleshooterUrl(userId) {
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const year = now.getFullYear();
    const month = pad2(now.getMonth() + 1);
    const day = pad2(now.getDate());
    // «Вчера» считаем датой, а не вычитанием из числа: 1-го числа это последний день прошлого месяца
    const prev = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const prevDate = `${prev.getFullYear()}-${pad2(prev.getMonth() + 1)}-${pad2(prev.getDate())}`;

    return (
        'https://video-trouble-shooter.skyeng.ru/?userId=' + userId +
        '&from=' + `${prevDate}T00:00:00` +
        '&to=' + `${year}-${month}-${day}T23:59:00&order=desc`
    );
}

function findrequestargument(usertypeis) {
    return usertypeis === 'teacher' ? 'nextClass-studentId' : 'nextClass-teacherId';
}

function buttonsfunctionsinfo(iframeDoc, usertypeis) {
    /** Зелёная вспышка кнопки на 1 с. */
    function flashGreen(btn) {
        btn.style.background = 'lightgreen';
        setTimeout(() => { btn.style.background = ''; }, 1000);
    }

    /** Вспышка с important (перебивает классы темы). */
    function flashImportant(btn, color) {
        btn.style.setProperty('background', color, 'important');
        setTimeout(() => btn.style.removeProperty('background'), 1000);
    }

    /** true — новая ссылка получена и лежит в буфере. При ошибке буфер не меняется. */
    async function handleLoginLinkClick(idNode, buttonStyle) {
        buttonStyle.background = 'coral';
        try {
            await getLoginLink(idNode);
            return true;
        } catch (error) {
            console.error('[ChMAF] Логинер:', error);
            createAndShowButton(`Ссылка-логинер не получена: ${error?.message || 'неизвестная ошибка'}. Буфер обмена не изменён`, 'error');
            return false;
        } finally {
            buttonStyle.background = '';
        }
    }

    const currentUserId = () => SearchinAFnewUI('id');
    const nextUserId = () => SearchinAFnewUI(findrequestargument(usertypeis));

    function openCrm(idNode) {
        window.open('https://crm2.skyeng.ru/persons/' + idNode);
    }

    function openTroubleshooter(idNode) {
        window.open(buildTroubleshooterUrl(idNode));
    }

    function openAdminka(idNode) {
        window.open(`https://id.skyeng.ru/admin/users/${idNode}/update-contacts`);
    }

    function openUserInfo(idNode) {
        const serviceWin = document.getElementById('AF_Service');
        if (serviceWin && serviceWin.style.display === 'none') serviceWin.style.display = '';
        const idInput = document.getElementById('idstudent');
        if (idInput) idInput.value = idNode;
        document.getElementById('getidstudent')?.click();
    }

    function openChatHistory(idNode) {
        // Окно истории открывается даже без ID — как в оригинале
        document.getElementById('opennewcat')?.click();
        if (!idNode) return;

        const input = document.getElementById('chatuserhis');
        if (input) input.value = idNode;
        document.getElementById('btn_search_history')?.click();
    }

    /** Простая кнопка: вспышка + действие при наличии ID. */
    function bindSimple(btnId, getIdNode, action) {
        const btn = iframeDoc.getElementById(btnId);
        if (!btn) {
            tplErr(`buttonsfunctionsinfo: кнопка #${btnId} не найдена в панели UsersInfo — обработчик не навешан`);
            return;
        }
        btn.onclick = function () {
            flashGreen(this);
            const idNode = getIdNode();
            if (idNode) action(idNode);
            else tplLog(`buttonsfunctionsinfo: #${btnId} — пустой ID пользователя, действие пропущено`);
        };
    }

    /** Кнопка логинера: зелёная вспышка и тост — только когда ссылка действительно скопирована. */
    function bindLoginer(btnId, getIdNode) {
        const btn = iframeDoc.getElementById(btnId);
        if (!btn) {
            tplErr(`buttonsfunctionsinfo: кнопка #${btnId} не найдена в панели UsersInfo — обработчик не навешан`);
            return;
        }
        btn.onclick = async function () {
            const idNode = getIdNode();
            if (!idNode) {
                flashImportant(this, 'rgba(255, 71, 87, 0.9)');
                tplLog(`bindLoginer: #${btnId} — пустой ID пользователя`);
                return;
            }

            if (this.disabled) return;
            this.disabled = true;
            const copied = await handleLoginLinkClick(idNode, this.style);
            this.disabled = false;
            flashImportant(this, copied ? 'rgba(46, 213, 115, 0.9)' : 'rgba(255, 71, 87, 0.9)');
            if (copied) createAndShowButton('💾 Ссылка-логинер скопирована', 'success');
        };
    }

    bindSimple('CurrUser', currentUserId, openCrm);
    bindLoginer('CurUsLoginer', currentUserId);
    bindSimple('CurUstroublesh', currentUserId, openTroubleshooter);
    bindSimple('CurUsAdminka', currentUserId, openAdminka);
    bindSimple('CurUsChatHis', currentUserId, openChatHistory);
    bindSimple('CurUsUserInf', currentUserId, openUserInfo);

    bindSimple('NextUser', nextUserId, openCrm);
    bindLoginer('NextUsLoginer', nextUserId);
    bindSimple('NextUstroublesh', nextUserId, openTroubleshooter);
    bindSimple('NextUsAdminka', nextUserId, openAdminka);
    bindSimple('NextUsChatHis', nextUserId, openChatHistory);
    bindSimple('NextUsUserInf', nextUserId, openUserInfo);
}

// ============================================================
// Звук входящих запросов
// ============================================================
function ConvAudio(triger) {
    if (!soundintervalset && triger === 'on') {
        audio.play().catch(() => { });

        const repeatSeconds = parseInt(localStorage.getItem('splinter'), 10) || 3;
        soundintervalset = setInterval(() => {
            audio.play().catch(() => { });
        }, repeatSeconds * 1000);
    } else if (soundintervalset && triger === 'off') {
        clearInterval(soundintervalset);
        soundintervalset = null;
    }
}

// ============================================================
// Быстрые теги в чате
// ============================================================
const QUICK_TAGS_CSS = `
#quickTagsdiv { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 10px; }
#quickTagsdiv button { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border: 1px solid; border-color: color-mix(in srgb, var(--qt) 40%, transparent); border-radius: 99px; background: color-mix(in srgb, var(--qt) 9%, transparent); color: var(--qt); font-size: 12px; font-weight: 600; line-height: 1.4; cursor: pointer; transition: background-color .15s; }
#quickTagsdiv button:hover { background: color-mix(in srgb, var(--qt) 22%, transparent); }
#quickTagsdiv button:focus-visible { outline: 2px solid #4268c9; outline-offset: 1px; }
#quickTagsdiv button[aria-pressed="true"] { background: #15803d; border-color: #15803d; color: #fff; }
#quickTagsdiv button[aria-pressed="true"]::before { content: '✓'; }`;
// Какие теги расширение поставило в чатах: в карточке AutoFAQ они появляются не сразу
const quickTagsSet = new Map(); // chatId → Set(тегов)
const QUICK_TAG_BUTTONS = [
    { id: 'continue_chat_button', label: 'Дубль', tag: 'double' },
    { id: 'refuse', label: 'Отказ', tag: 'refusal_of_help' },
    { id: 'TPcallsend', label: 'Исход', tag: 'request_forwarded_to_outgoing_tp_crm2' },
    // Завершающий пробел в теге ниже сохранён намеренно (как в оригинале)
    { id: 'recgiv', label: 'Даны реком', tag: 'recommendations_given ' },
    { id: 'solvd', label: 'Решен', tag: 'request_solved' },
    { id: 'servis', label: 'Серверные', tag: 'server_issues' },
    { id: 'untargeted', label: 'Нецелевой', tag: 'untargeted' },
    { id: 'ochered', label: 'Очередь', tag: 'queue' },
    { id: 'svyazsU', label: 'П->связь У', comment: 'Обратился П, связаться с У', color: '#1e90ff' },
    { id: 'svyazsP', label: 'У->связь П', comment: 'Обратился У, связаться с П', color: '#c92e52' },
    { id: 'PNO', label: 'П НО', comment: 'Крит Н.О. П', color: '#1e90ff' },
    { id: 'UNO', label: 'У НО', comment: 'Крит Н.О. У', color: '#c92e52' }
];

/** Отмечает теги, которые в чате уже стоят: по тексту поля тегов и по тому, что поставили сами. */
function markQuickTags(iframeDoc) {
    const field = [...iframeDoc.querySelectorAll('[class*="conversation-payload-form_fieldsList"] div[class*="List_ListWrapper"]')]
        .find((el) => !el.querySelector('div[class*="List_ListWrapper"]') && el.textContent.includes('Выбор тегов'));
    const text = field?.textContent || '';
    const own = quickTagsSet.get(getChatId());
    iframeDoc.querySelectorAll('#quickTagsdiv [data-tag]').forEach((btn) => {
        const { tag } = btn.dataset;
        const on = new RegExp(`(^|[^a-z_0-9])${tag}([^a-z_0-9]|$)`, 'i').test(text) || Boolean(own?.has(tag));
        if (btn.getAttribute('aria-pressed') !== String(on)) btn.setAttribute('aria-pressed', String(on));
    });
}

function showTaggs(iframeDoc) {
    if (iframeDoc.getElementById('quickTagsdiv')) { markQuickTags(iframeDoc); return; }

    const fieldToTags = iframeDoc.querySelectorAll('[class^="conversation-payload-form"]')[0];
    if (!fieldToTags) {
        // Обычное состояние, когда чат/панель не открыта — галка в режиме отладки
        tplLog('showTaggs: блок conversation-payload-form не найден — быстрые теги не отрисованы');
        return;
    }

    const host = fieldToTags.children[0]?.children[0]?.children[0];
    if (!host) {
        tplWarnOnce('noTagHost',
            'showTaggs: изменилась вложенность conversation-payload-form — быстрые теги не отрисованы');
        return;
    }

    const quickTagsDiv = iframeDoc.createElement('div');
    quickTagsDiv.id = 'quickTagsdiv';
    host.append(quickTagsDiv);

    if (!iframeDoc.getElementById('chmaf-quick-tags-css')) {
        const style = iframeDoc.createElement('style');
        style.id = 'chmaf-quick-tags-css';
        style.textContent = QUICK_TAGS_CSS;
        iframeDoc.head.append(style);
    }
    // На светлой теме тёмный текст, на тёмной — светлый
    const [r, g, b] = (iframeDoc.defaultView.getComputedStyle(host).color.match(/\d+/g) || [0, 0, 0]).map(Number);
    const plain = r + g + b > 380 ? '#cbd5e1' : '#334155';
    for (const cfg of QUICK_TAG_BUTTONS) {
        const btn = iframeDoc.createElement('button');
        btn.type = 'button';
        btn.id = cfg.id;
        btn.textContent = cfg.label;
        btn.title = cfg.tag ? `Поставить тег ${cfg.tag.trim()}` : `Оставить заметку «${cfg.comment}»`;
        btn.style.setProperty('--qt', cfg.color || plain);
        if (cfg.tag) btn.dataset.tag = cfg.tag.trim();
        btn.addEventListener('click', () => {
            if (cfg.tag) window.dispatchEvent(new CustomEvent('callNewTaggg', { detail: { tagName: cfg.tag } }));
            if (cfg.comment) window.dispatchEvent(new CustomEvent('CallNewComment', { detail: { comment: cfg.comment } }));
        });
        quickTagsDiv.append(btn);
    }
    markQuickTags(iframeDoc);
}

// ============================================================
// Маскирование персональных данных
// ============================================================

function maskPhoneNumber(number) {
    const start = number.startsWith('+') ? number.substring(0, 5) : number.substring(0, 4);
    const end = number.slice(-2);
    const stars = '*'.repeat(number.length - start.length - end.length);
    return start + stars + end;
}

function maskEmail(email) {
    const [localPart, domainPart] = email.split('@');
    let maskedLocalPart;

    if (localPart.length > 5) {
        maskedLocalPart = localPart.substring(0, 3) + '*'.repeat(localPart.length - 5) + localPart.slice(-2);
    } else if (localPart.length >= 4) {
        maskedLocalPart = localPart.substring(0, 2) + '*'.repeat(localPart.length - 3) + localPart.slice(-1);
    } else {
        maskedLocalPart = localPart.substring(0, 1) + '*'.repeat(localPart.length - 1);
    }

    return maskedLocalPart + '@' + domainPart;
}

/** Имя для приветствия: любое слово из букв (кириллица или латиница); иначе пустая строка. */
function pickGreetingName(raw) {
    const n = String(raw || '').trim();
    if (!n || n === 'Неизвестный') return '';
    return /^[\p{L}][\p{L}'’-]*$/u.test(n) ? n : '';
}

/**
 * Снимок чата в момент клика. Пока шаблон ищется в AutoFAQ, оператор может открыть другой чат,
 * поэтому адресат, имя и контакты берутся отсюда, а не с экрана после ожидания.
 */
function makeSendContext() {
    // Телефон и почта должны быть от чата, открытого сейчас: сами поля обновляются раз в секунду
    window.afSyncDraft?.();
    if (typeof updateContactPlaceholders === 'function') updateContactPlaceholders();
    const field = (id) => {
        const el = document.getElementById(id);
        return el ? (el.value || el.placeholder) : null;
    };
    return {
        chatId: getChatId() || '',
        userName: getActiveConvUserName(),
        phone: field('phone_tr'),
        email: field('email_tr')
    };
}
window.makeSendContext = makeSendContext;

/** Режим «Доработать»: чат сменился, пока грузился шаблон, — в поле ответа другого чата его не вставляем. */
function chatSwitchedSince(ctx) {
    if (!ctx.chatId || getChatId() === ctx.chatId) return false;
    window.showCustomAlert?.('Вы открыли другой чат, пока загружался шаблон, поэтому он не вставлен. Нажмите шаблон ещё раз', 'warning');
    return true;
}

/** Подставляет телефон/почту/имя в шаблон вместо маркеров (phone)/(email)/(name). */
function transfPageButtons(textFromTable, ctx = makeSendContext()) {
    if (textFromTable == null) return textFromTable;
    const langEl = document.getElementById('languageAF');
    if (!langEl) tplWarnOnce('noLangEl', 'transfPageButtons: кнопка #languageAF не найдена — проверка языка имени пропущена');

    if (textFromTable.includes('(phone)')) {
        if (ctx.phone === null) {
            tplWarnOnce('noPhoneTr', 'transfPageButtons: поле #phone_tr не найдено — маркер (phone) оставлен как есть');
            return textFromTable;
        }
        const phone = ctx.phone;

        const phonePattern = /^(\+?[0-9]{7,20})$/;
        if (!phonePattern.test(phone) || phone === 'Телефон') {
            templateStopped('Шаблон не отправлен: введите номер телефона', 'phone_tr');
            return;
        }

        textFromTable = textFromTable.split('(phone)').join(maskPhoneNumber(phone));
    }

    if (textFromTable.includes('(email)')) {
        if (ctx.email === null) {
            tplWarnOnce('noEmailTr', 'transfPageButtons: поле #email_tr не найдено — маркер (email) оставлен как есть');
            return textFromTable;
        }
        const email = ctx.email;

        const emailPattern = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6}$/;
        if (!emailPattern.test(email) || email === 'Почта') {
            templateStopped('Шаблон не отправлен: введите почту', 'email_tr');
            return;
        }

        textFromTable = textFromTable.split('(email)').join(maskEmail(email));
    }

    if (/(\(name\))/i.test(textFromTable)) {
        const tempname = ctx.userName;
        // Имя подставляем любое (кириллицей или латиницей, напр. Anastasia); нет имени — убираем и запятую рядом
        const name = pickGreetingName(tempname);
        if (name) {
            textFromTable = textFromTable.replace(/\(name\)/gi, name);
        } else {
            textFromTable = textFromTable
                .replace(/[ \t]*,[ \t]*\(name\)/gi, '')
                .replace(/\(name\)[ \t]*,[ \t]*/gi, '')
                .replace(/\(name\)/gi, '');
        }
    }

    return textFromTable;
}

// ============================================================
// Отправка сообщений и работа с таблицей шаблонов
// ============================================================

/** Почему шаблон не ушёл: уведомление, а не текст в поле ответа, иначе его можно отправить клиенту. */
function templateStopped(message, fieldId = '') {
    window.showCustomAlert?.(message, 'warning');
    if (fieldId) document.getElementById(fieldId)?.focus();
}

/** Приветствие с учётом языка интерфейса и языка имени пользователя. */
function buildGreeting() {
    const tempname = getActiveConvUserName();
    const langEl = document.getElementById('languageAF');
    const isRussian = langEl ? langEl.innerHTML === 'Русский' : true;
    const msg1El = document.getElementById('msg1');
    if (!msg1El) tplWarnOnce('noMsg1', 'buildGreeting: кнопка #msg1 не найдена — режим «Доработать» не определён');

    const canUseName = !!pickGreetingName(tempname) && !!msg1El && msg1El.innerHTML === 'Доработать';

    const hello = isRussian ? 'Здравствуйте' : 'Hello';
    const tail = isRussian
        ? 'Работаю над вашим вопросом — скоро вернусь с результатом.'
        : "I'm working on your question - I'll be back with the results soon.";

    return canUseName
        ? `${hello}, ${tempname}!\r\n${tail}`
        : `${hello}!\r\n${tail}`;
}

const SMARTROOM_TEMPLATE_NAMES = [
    '🤬Негатив ОС',
    '🖼Нет изобр в ДЗ ЛК',
    '💨Сброс ответов ДЗ ЛК',
    '🔇Звук ответов ЛК',
    '🖥Размер видео',
    '🖼📱Нет изобр ДЗ в МП'
];

/** Второе нажатие на тот же шаблон в том же чате пропускаем, пока не ушло первое (и ещё секунду от нажатия). */
const templatesInFlight = new Set();
async function onceAtATime(name, chatId, send) {
    const key = `${chatId || ''}|${name}`;
    if (templatesInFlight.has(key)) return false;
    templatesInFlight.add(key);
    const startedAt = Date.now();
    try {
        return await send();
    } finally {
        setTimeout(() => templatesInFlight.delete(key), Math.max(0, 1000 - (Date.now() - startedAt)));
    }
}

async function buttonsFromDoc(butName) {
    tplLog('buttonsFromDoc:', JSON.stringify(butName), { currentUserType });
    try {
        await onceAtATime(butName, getChatId(), () => buttonsFromDocInner(butName));
    } catch (error) {
        tplErr('buttonsFromDoc: исключение', { butName, error: error?.message || error, stack: error?.stack });
        tplFail('⚠️ Ошибка при отправке шаблона — подробности в консоли (ChMAF:Tpl)');
    }
}

async function buttonsFromDocInner(butName) {
    // «ус+брауз» разворачивается в вариант для ученика/учителя
    if (butName === 'ус+брауз') {
        butName = (!currentUserType || currentUserType === 'student')
            ? 'ус+брауз (У)'
            : 'ус+брауз (П)';
        tplLog('buttonsFromDoc: «ус+брауз» развёрнут в', JSON.stringify(butName), { currentUserType });
    }

    if (butName === 'Привет') {
        return tplRun(sendAnswerTemplate2(buildGreeting(), 0, makeSendContext()), 'Привет');
    }

    // Шаблоны Smartroom открывают своё окно настроек
    if (SMARTROOM_TEMPLATE_NAMES.includes(butName) &&
        document.getElementById('AF_Smartroomform')?.style.display === 'none') {
        document.getElementById('smartroomform')?.click();
    }

    return msgFromTable(butName);
}

async function addJiraURL(URLvalue, chatId = getChatId()) {
    return setChatPayload(chatId, [{ name: 'taskUrl', value: URLvalue }], 'Ссылка на задачу не записана в чат');
}

async function servFromDoc(eventOrName) {
    let btnName = '';

    try {
        // 1. Если передали строку напрямую (надёжный путь — textContent кнопки из content.js)
        if (typeof eventOrName === 'string') {
            btnName = eventOrName;
        }
        // 2. Если передали нативное событие клика
        else if (eventOrName && eventOrName.target && eventOrName.target.textContent) {
            btnName = eventOrName.target.textContent;
        }
        // 3. Фолбэк: ищем кнопку в DOM, если событие потерялось при вызове
        // (важно: на macOS Chrome клик по <button> НЕ ставит focus — activeElement
        // остаётся body, поэтому этот путь вторичен, а primary — передача строки из content.js)
        else {
            const activeBtn = document.activeElement;
            if (activeBtn && activeBtn.classList && activeBtn.classList.contains('mainButton')) {
                btnName = activeBtn.textContent;
                tplLog('servFromDoc: имя взято из activeElement:', JSON.stringify(btnName));
            } else {
                tplErr('[servFromDoc] Не удалось определить имя шаблона. Активный элемент:', activeBtn && activeBtn.tagName,
                    '— content.js должен вызывать servFromDoc(textContent)');
                return;
            }
        }

        if (!btnName) return;

        tplLog('servFromDoc:', JSON.stringify(btnName));

        // Остальная логика функции без изменений
        const ctx = makeSendContext();
        if (!(await onceAtATime(btnName, ctx.chatId, () => msgFromTable(btnName, ctx)))) return;

        const linkInput = document.getElementById('avariyalink');
        if (linkInput && linkInput.value.trim() !== '') {
            const linkToSend = linkInput.value.trim();
            await sendCommentQuiet(linkToSend, ctx.chatId);
            await addJiraURL(linkToSend, ctx.chatId);
        }

        const themeSelect = document.getElementById('avariyatema');
        if (themeSelect && themeSelect.selectedIndex > 0) {
            setTheme(encodeURIComponent(themeSelect.value), ctx.chatId);
        }
    } catch (error) {
        tplErr('servFromDoc: исключение', { btnName, error: error?.message || error, stack: error?.stack });
        tplFail('⚠️ Ошибка при отправке серверного шаблона — подробности в консоли (ChMAF:Tpl)');
    }
}

/**
 * Информация о чате: [url, conversationId, sessionId].
 * sessionId берётся из кэша; вне режима «Доработать» (или при flag1 = 0)
 * дополнительно запускается фоновый запрос для обновления кэша.
 */
async function getInfo(flag1 = 1, chatId = getChatId()) {
    const activeConvId = chatId || '';
    const url = `${AF_API_ORIGIN}/tickets/assigned/${activeConvId}`;

    const cached = chatsArray.find((chat) => chat.id === activeConvId);
    if (cached) return [url, activeConvId, cached.sessionId];

    if (!activeConvId) tplWarnOnce('noChatId', 'getInfo: chatId пуст — выбери чат, иначе ответ не уйдёт');

    const msg1El = document.getElementById('msg1');
    const needBackgroundFetch = (msg1El ? msg1El.innerHTML !== 'Доработать' : true) || flag1 === 0;
    if (needBackgroundFetch && activeConvId) {
        doOperationsWithConversations(activeConvId)
            .then((result) => {
                chatsArray.push(result);
                localStorage.setItem('serviceIdGlob', result.serviceId);
                tplLog('getInfo: данные чата закэшированы', { id: result.id, sessionId: result.sessionId });
            })
            .catch((error) => {
                tplErr('getInfo: ошибка при получении данных чата', { activeConvId, error: error?.message || error });
            });
    }

    return [url, activeConvId, ''];
}

function setTheme(valueId, chatId = getChatId()) {
    if (!chatId) {
        tplLog('setTheme: chatId пуст — тема не установлена', valueId);
        return Promise.resolve(false);
    }
    return setChatPayload(chatId, [{ name: 'topicId', value: String(valueId) }], 'Тема не поставлена');
}

/** Пустая ли ячейка таблицы шаблонов. */
function isEmptyCell(value) {
    return value == null || value === '' || value === ' ';
}

/** Тематика (сразу) и теги (через 1 с) для строки шаблонов. */
function applyRowThemeAndTags(row, chatId) {
    if (isEmptyCell(row[8])) tplLog('applyRowThemeAndTags: нет значения тематики (колонка 8)');
    else setTheme(row[8], chatId);

    setTimeout(() => {
        if (isEmptyCell(row[9])) tplLog('applyRowThemeAndTags: нет значения тегов (колонка 9)');
        else newTags(row[9], chatId);
    }, 1000);
}

/** Шаблоны, тематики и теги из таблицы по имени кнопки. */
function msgFromTable(btnName, ctx = makeSendContext()) {
    if (!Array.isArray(table) || table.length === 0) {
        tplWarnOnce('emptyTable',
            'msgFromTable: таблица шаблонов пуста — кнопки нажимаются вхолостую. Проверь загрузку (getText) и scriptAdr.',
            { scriptAdr: typeof scriptAdr !== 'undefined' ? scriptAdr : '?' });
        return Promise.resolve(false);
    }

    let matched = false;
    let row = null;
    let task = true; // строка без шаблона, только с темой и тегами, тоже считается сработавшей
    for (let l = 0; l < table.length; l++) {
        if (btnName !== table[l][0]) continue;

        matched = true;
        row = table[l];
        const ruKind = String(row[1] ?? '');
        const enKind = String(row[5] ?? '');
        tplLog('msgFromTable: совпадение', { btnName, row: l, ruKind, enKind });

        const langBtn = document.getElementById('languageAF');
        const isRussian = langBtn ? langBtn.innerHTML === 'Русский' : true;
        if (!langBtn) tplWarnOnce('noLangBtn', 'msgFromTable: кнопка #languageAF не найдена — считаю язык русским');

        if (isRussian) {
            if (ruKind === 'Быстрый шаблон') {
                task = tplRun(sendAnswerTemplate2(row[2], 0, ctx), `Быстрый шаблон «${btnName}»`);
            } else if (ruKind === 'Текст') {
                task = tplRun(sendAnswer(transfPageButtons(row[2], ctx), 1, ctx), `Текст «${btnName}»`);
            } else if (ruKind === 'Шаблон') {
                task = tplRun(sendAnswerTemplate(row[2], row[3], 0, '', 0, ctx), `Шаблон «${btnName}»`);
            } else if (ruKind.indexOf('Рандом') !== -1) {
                // Формат типа: "РандомN" — N вариантов в колонках 2..2+N
                const variantsCount = Number(ruKind[7]);
                if (!Number.isInteger(variantsCount) || variantsCount < 1) {
                    tplErr(`msgFromTable: не удалось разобрать «${ruKind}» (нужен формат РандомN) для «${btnName}»`);
                    task = false;
                    templateStopped(`Шаблон «${btnName}» заполнен в таблице с ошибкой, поэтому не отправлен`);
                } else {
                    const variantIndex = Math.floor(Math.random() * variantsCount);
                    const cell = String(row[2 + variantIndex] ?? '');
                    const [kind, value] = cell.split('$');

                    if (kind === 'Текст') task = tplRun(sendAnswer(transfPageButtons(value, ctx), 1, ctx), `Рандом «${btnName}»`);
                    else if (kind === 'Шаблон') task = tplRun(sendAnswerTemplate(value, value, 0, '', 0, ctx), `Рандом «${btnName}»`);
                    else {
                        tplErr(`msgFromTable: пустой/неверный вариант ${2 + variantIndex} в «${ruKind}» для «${btnName}»:`, JSON.stringify(cell));
                        task = false;
                        templateStopped(`Шаблон «${btnName}» заполнен в таблице с ошибкой, поэтому не отправлен`);
                    }
                }
            } else {
                tplWarn(`msgFromTable: неизвестный тип шаблона (RU) у «${btnName}»: «${ruKind}»`);
            }
            break;
        }

        if (ruKind.indexOf('Рандом') !== -1) {
            // Формат типа: "РандомN/M" — сначала N русских, затем M английских
            const ruCount = parseInt(ruKind[7], 10);
            const enCount = Number(ruKind[9]);

            if (!(enCount > 0)) {
                task = false;
                templateStopped(`У шаблона «${btnName}» нет английского варианта`);
            } else if (ruCount + parseInt(enCount, 10) > 6) {
                task = false;
                templateStopped(`Шаблон «${btnName}» заполнен в таблице с ошибкой, поэтому не отправлен`);
            } else {
                const variantIndex = Math.floor(Math.random() * enCount);
                const cell = String(row[2 + ruCount + variantIndex] ?? '');
                const [kind, value] = cell.split('$');

                if (kind === 'Текст') task = tplRun(sendAnswer(transfPageButtons(value, ctx), 1, ctx), `Рандом EN «${btnName}»`);
                else if (kind === 'Шаблон') task = tplRun(sendAnswerTemplate(value, value, 0, '', 0, ctx), `Рандом EN «${btnName}»`);
                else {
                    tplErr(`msgFromTable: пустой/неверный EN-вариант в «${ruKind}» для «${btnName}»:`, JSON.stringify(cell));
                    task = false;
                    templateStopped(`Шаблон «${btnName}» заполнен в таблице с ошибкой, поэтому не отправлен`);
                }
            }
            break;
        } else if (isEmptyCell(row[4])) {
            tplLog('msgFromTable: нет английского варианта у', btnName);
            task = false;
            templateStopped(`У шаблона «${btnName}» нет английского варианта`);
            break;
        } else {
            if (enKind === 'Быстрый шаблон') {
                task = tplRun(sendAnswerTemplate2(row[6], 0, ctx), `Быстрый шаблон EN «${btnName}»`);
            } else if (enKind === 'Текст') {
                task = tplRun(sendAnswer(transfPageButtons(row[6], ctx), 1, ctx), `Текст EN «${btnName}»`);
            } else if (enKind === 'Шаблон') {
                task = tplRun(sendAnswerTemplate(row[6], row[7], 0, '', 0, ctx), `Шаблон EN «${btnName}»`);
            } else {
                tplWarn(`msgFromTable: неизвестный тип шаблона (EN) у «${btnName}»: «${enKind}»`);
            }
            break;
        }
    }

    if (!matched) {
        tplWarn(`msgFromTable: кнопка «${btnName}» не найдена в таблице (${table.length} строк). Возможно, устаревшая таблица — нажми 🔄.`, { scriptAdr: typeof scriptAdr !== 'undefined' ? scriptAdr : '?' });
    }

    // Тема и теги — только после того, как шаблон действительно ушёл или вставлен в поле
    return Promise.resolve(task).then((done) => {
        if (done && row) applyRowThemeAndTags(row, ctx.chatId);
        return Boolean(done && row);
    });
}

// ============================================================
// Загрузка шаблонов из AutoFAQ API
// ============================================================
const AUTOFAQ_SERVICE_IDS = {
    tp: [121286, 119638, 121385, 119843, 118980, 121692, 121386, 119636, 119649,
        121381, 119841, 120181, 119646, 121384, 121387, 119844, 119025],
    tpPrem: [121533, 121775, 121527, 121531, 121831]
};

/**
 * Чистит HTML ответа AutoFAQ, сохраняя ссылки <a>.
 * Цепочка преобразований — как в оригинале.
 */
/**
 * Чистит HTML ответа AutoFAQ, сохраняя структуру абзацев, пустые строки и ссылки <a>.
 */
function stripAutoFaqHtml(html) {
    if (!html) return '';

    return html
        // 1. Сначала превращаем пустые абзацы (<p><br></p>, <p>&nbsp;</p>, <p></p>) в перенос строки
        .replace(/<p[^>]*>\s*(?:<br\s*\/?>|&nbsp;)?\s*<\/p>/gi, '\n')
        // 2. Обычные переносы <br>
        .replace(/<br\s*\/?>↵?/gi, '\n')
        // 3. Закрывающие теги абзацев и блоков превращаем в перенос строки
        .replace(/<\/(p|div|li)>/gi, '\n')
        // 4. Удаляем открывающие теги абзацев/блоков (с любыми классами)
        .replace(/<(p|div|ul|ol|li)[^>]*>/gi, '')
        // 5. Неразрывные пробелы
        .replace(/&nbsp;/gi, ' ')
        // 6. Сохраняем ссылки <a>...</a> и вырезаем остальные HTML-теги
        .split('<a').join('TMPaTMP')
        .split('</a').join('TMPENDaTMEPEND')
        .replace(/<\/?[^>]+>/g, '')
        .split('TMPaTMP').join('<a')
        .split('TMPENDaTMEPEND').join('</a')
        // 7. Убираем лишние пробелы/переносы по краям всего текста и более 2 переносов подряд
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Укороченная цепочка очистки (для быстрых шаблонов). */
function stripAutoFaqHtmlLight(html) {
    return html
        .split('<br>↵').join('\n')
        .split('&nbsp;').join(' ')
        .split('<br />').join('\n')
        .split('<a').join('TMPaTMP')
        .split('</a').join('TMPENDaTMEPEND')
        .replace(/<\/?[^>]+>/g, '')
        .split('TMPaTMP').join('<a')
        .split('TMPENDaTMEPEND').join('</a');
}

/**
 * Список autoFaqServiceIds для поиска шаблонов.
 * Порядок: tpflag → реальный отдел оператора → адрес ТП-скрипта.
 * Раньше при отсутствии tpflag (свежий профиль, чистка localStorage)
 * функция молча ничего не возвращала и шаблоны типа «Шаблон» не работали.
 */
function resolveAutoFaqServiceIds() {
    const tpflag = (() => { try { return localStorage.getItem('tpflag'); } catch (e) { return null; } })();

    if (tpflag === 'ТП') return { ids: AUTOFAQ_SERVICE_IDS.tp, via: 'tpflag=ТП' };
    if (tpflag === 'ТПPrem') return { ids: AUTOFAQ_SERVICE_IDS.tpPrem, via: 'tpflag=ТПPrem' };

    // Фолбэк 1: отдел реально ТП (opsection из профиля оператора)
    if (typeof isTpOperator === 'function' && isTpOperator()) {
        const section = typeof getOpSection === 'function' ? getOpSection() : '';
        if (!/Prem/i.test(section)) {
            tplWarnOnce('svcViaOpsection', `resolveAutoFaqServiceIds: tpflag пуст, взял список ТП по отделу «${section}»`);
            return { ids: AUTOFAQ_SERVICE_IDS.tp, via: `opsection=${section}` };
        }
    }

    // Фолбэк 2: активный скрипт — ТП-адрес из chrome.storage
    if (scriptAdr && (scriptAdr === TP_addres || scriptAdr === TP_addresRzrv)) {
        tplWarnOnce('svcViaAdr', 'resolveAutoFaqServiceIds: tpflag пуст, взял список ТП по scriptAdr');
        return { ids: AUTOFAQ_SERVICE_IDS.tp, via: 'scriptAdr=TP' };
    }

    return { ids: null, via: `tpflag=${JSON.stringify(tpflag)}, scriptAdr=${scriptAdr}` };
}

async function loadTemplates(template, word) {
    const { ids: serviceIds, via } = resolveAutoFaqServiceIds();

    if (!serviceIds) {
        // Тихий отказ в оригинале: шаблон просто «не нажимается» без единого сообщения.
        tplFail(`⚠️ Шаблон «${template}» не загружен: не удалось определить отдел AutoFAQ (${via}). Выполни chmafTemplatesDiag() в консоли.`);
        return null;
    }
    tplLog('loadTemplates: поиск', { template, word, via });

    let result;
    try {
        const response = await afApiFetch(AUTOFAQ_TOP_BATCH_URL, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ query: word, answersLimit: 10, autoFaqServiceIds: serviceIds })
        });
        if (!response.ok) {
            tplFail(`Шаблон «${template}» не загружен: AutoFAQ ответил ошибкой ${response.status}`);
            tplErr(`loadTemplates: HTTP ${response.status} при поиске «${template}» (query: ${JSON.stringify(word)})`);
            return null;
        }
        result = await response.json();
    } catch (error) {
        tplFail(`Шаблон «${template}» не загружен: нет связи с AutoFAQ`);
        tplErr('loadTemplates: ошибка сети/парсинга', { template, word, error: error?.message || error });
        return null;
    }

    if (!Array.isArray(result)) {
        tplFail(`Шаблон «${template}» не загружен: AutoFAQ вернул неожиданный ответ`);
        tplErr('loadTemplates: ответ AutoFAQ не массив', { template, sample: JSON.stringify(result)?.slice(0, 200) });
        return null;
    }

    const match = result.find((item) => item.title === template);
    if (!match) {
        tplFail(`Шаблон «${template}» не найден в AutoFAQ. Возможно, его переименовали или удалили`);
        tplWarnOnce('tplNotFound:' + template,
            `loadTemplates: «${template}» не найден среди ${result.length} ответов AutoFAQ (query: ${JSON.stringify(word)}, via: ${via})`,
            result.slice(0, 5).map((i) => i.title));
        return null;
    }
    tplLog('loadTemplates: найден', { template, serviceId: match.serviceId, accuracy: match.accuracy });

    const entry = [
        template,
        match.documentId,
        match.serviceId,
        match.queryId,
        match.sessionId,
        stripAutoFaqHtml(match.text),
        match.title,
        match.accuracy
    ];
    templatesAF.push(entry);

    return entry;
}

// ============================================================
// Отправка ответов (multipart/form-data c JSON-payload)
// ============================================================

/** Ссылки и оформление остаются разметкой, а «<Settings>» или «5 < 6» уходит клиенту обычным текстом. */
const ANSWER_TAG = /<(?!\/?(?:a|b|strong|i|em|u|s|br|p|div|span|ul|ol|li|h[1-6]|img|blockquote|code|pre|font|sub|sup|hr)(?=[\s>/]))/gi;
const escapeUnknownTags = (text) => String(text).replace(ANSWER_TAG, '&lt;');

/** Текст → HTML-абзацы (<p>…</p>), пустые строки → <p><br></p>. */
function toParagraphHtml(text) {
    return escapeUnknownTags(text)
        .split('\n')
        .map((el) => `<p>${el}</p>`)
        .join('\n')
        .split('<p></p>')
        .join('<p><br></p>');
}

/**
 * POST в /answers с payload через нативный FormData (boundary генерирует браузер).
 * Ответ не принят — бросает ошибку (тост уже показан), поэтому поле ввода не очищается.
 */
async function sendAnswersRequest(payloadObj) {
    if (!payloadObj.conversationId) throw toastedError('Ответ не отправлен: сначала откройте чат');

    const formData = new FormData();
    formData.append('payload', JSON.stringify(payloadObj));

    let response;
    try {
        response = await afApiFetch(ANSWERS_URL, { method: 'POST', body: formData });
    } catch (error) {
        // Таймаут или обрыв: сервер мог успеть принять сообщение
        tplErr('sendAnswersRequest: нет ответа', { conversationId: payloadObj.conversationId, error: error?.message || error });
        throw toastedError('Нет ответа от AutoFAQ. Проверьте, появилось ли сообщение в чате, прежде чем отправлять ещё раз', error);
    }

    if (!response.ok) {
        tplErr(`sendAnswersRequest: HTTP ${response.status}`, {
            conversationId: payloadObj.conversationId,
            sessionId: payloadObj.sessionId || '(пусто)'
        });
        throw toastedError(`❌ Ответ не отправлен (HTTP ${response.status})`);
    }

    tplLog('sendAnswersRequest: OK', { conversationId: payloadObj.conversationId, sessionId: payloadObj.sessionId || '(пусто)' });
    return response;
}

/** Быстрый шаблон: короткий текст ищется в AutoFAQ, иначе отправляется как есть. */
async function sendAnswerTemplate2(word, flag = 0, ctx = makeSendContext()) {
    let tmpTxt = '';

    if (word.length < 50) {
        try {
            const response = await afApiFetch(AUTOFAQ_TOP_BATCH_URL, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ query: word, answersLimit: 25, autoFaqServiceIds: [121384] })
            });
            const result = await response.json();

            if (Array.isArray(result)) {
                const match = result.find((k) => k.title === word);
                if (match) tmpTxt = stripAutoFaqHtmlLight(match.text);
                else tplLog('sendAnswerTemplate2: в AutoFAQ не найдено, отправляю исходный текст', JSON.stringify(word));
            } else {
                tplWarn('sendAnswerTemplate2: ответ AutoFAQ не массив', JSON.stringify(result)?.slice(0, 200));
            }
        } catch (e) {
            // Как в оригинале: ошибка поиска не ломает отправку
            tplLog('sendAnswerTemplate2: ошибка поиска (не критично):', e?.message || e);
        }
    }

    if (!tmpTxt) tmpTxt = word;

    if (isEditMode() && flag === 0) {
        if (chatSwitchedSince(ctx)) return;
        if (!setInpValue(tmpTxt)) return;
        template_flag = 1;
        template_flag2 = 1;
        afKeepDraft();
        return true;
    }

    const values = await getInfo(0, ctx.chatId);
    await sendAnswersRequest({
        sessionId: values[2],
        conversationId: values[1],
        text: toParagraphHtml(tmpTxt),
        suggestedAnswerDocId: 0
    });

    resetFlags();
    flagggg = 0;
    return true;
}

/** Шаблон AutoFAQ с метаданными (documentId, accuracy и т.д.). */
async function sendAnswerTemplate(template, word, flag = 0, newText = '', flag2 = 0, ctx = makeSendContext()) {
    if (flag === 1) {
        template = template_text;
        word = word_text;
    }

    let curTemplate = templatesAF.find((entry) => entry[0] === template);
    if (!curTemplate) curTemplate = await loadTemplates(template, word);
    if (!curTemplate) {
        // Причина уже залогирована/показана в loadTemplates
        tplLog('sendAnswerTemplate: шаблон не получен, отправка отменена', { template, word });
        if (flag === 1) throw toastedError('Ответ не отправлен: шаблон не найден в AutoFAQ. Текст остался в поле');
        return;
    }

    // Текст уже отредактирован оператором — маркеры в нём подставлены раньше
    const textAfterSubstitution = flag === 1 ? newText : transfPageButtons(curTemplate[5], ctx);

    if (isEditMode() && flag2 === 0) {
        if (chatSwitchedSince(ctx)) return;
        if (textAfterSubstitution == null) return; // не хватает телефона или почты — уже сообщили
        setInpValue(String(textAfterSubstitution).replace(/\\n/g, '\n'));
        template_text = template;
        word_text = word;
        template_flag = 1;
        template_flag2 = 0; // от вставленного раньше быстрого шаблона
        afKeepDraft();
        return true;
    }

    if (!textAfterSubstitution) {
        tplWarn(`sendAnswerTemplate: пустой текст шаблона «${template}»`);
        return;
    }

    const textToSend = textAfterSubstitution;

    const values = await getInfo(0, ctx.chatId);

    await sendAnswersRequest({
        sessionId: values[2],
        conversationId: values[1],
        text: toParagraphHtml(textToSend),
        ext: null,
        files: [],
        suggestedAnswerDocId: curTemplate[1],
        autoFaqServiceId: curTemplate[2],
        autoFaqSessionId: String(curTemplate[4]),
        autoFaqQueryId: String(curTemplate[3]),
        autoFaqTitle: curTemplate[6],
        autoFaqQuery: word,
        autoFaqAccuracy: curTemplate[7]
    });

    resetFlags();
    return true;
}

// ============================================================
// Режим «Доработать» (кнопка #msg1) — безопасный доступ
// ============================================================
/** true, если режим редактирования «Доработать» (или кнопка не найдена — считаем отправку). */
function isEditMode() {
    const msg1El = document.getElementById('msg1');
    if (!msg1El) {
        tplWarnOnce('noMsg1', 'isEditMode: кнопка #msg1 не найдена — панель AF_helper не построена, считаю режим «Отправить»');
        return false;
    }
    return msg1El.innerHTML === 'Доработать';
}

/** Запись в поле ввода с защитой от отсутствия #inp. */
function setInpValue(value) {
    const inp = document.getElementById('inp');
    if (!inp) {
        tplWarnOnce('noInp', 'setInpValue: поле #inp не найдено — панель AF_helper не построена');
        return false;
    }
    inp.value = value;
    return true;
}

/** Обычный текстовый ответ в чат. */
async function sendAnswer(txt, flag = 1, ctx = makeSendContext()) {
    if (txt == null) {
        tplLog('sendAnswer: пустой текст (проверка телефона/почты не прошла?) — отправка отменена');
        return;
    }

    const values = await getInfo(flag, ctx.chatId);
    const adr1 = values[1];
    const uid = values[2];

    if (isEditMode() && flag) {
        resetFlags();
        setInpValue(txt);
        afKeepDraft();
        return true;
    }

    await sendAnswersRequest({
        sessionId: uid,
        conversationId: adr1,
        text: toParagraphHtml(txt)
    });

    resetFlags();
    return true;
}

// ============================================================
// Мост событий из iframe (быстрые теги)
// ============================================================
window.addEventListener('callNewTaggg', async (event) => {
    const chatId = getChatId();
    if (chatId) await changeChatTags(chatId, { add: [event.detail.tagName] });
});
window.addEventListener('CallNewComment', (event) => sendCommentQuiet(event.detail.comment));

// Явные экспорты в window (content.js вызывает их через window.*)
window.buttonsFromDoc = buttonsFromDoc;
window.servFromDoc = servFromDoc;
window.getInfo = getInfo;
window.msgFromTable = msgFromTable;
window.setTheme = setTheme;
window.newTags = newTags;

setInterval(startTimer, 500);

// Разовый лог загрузки модуля — видно в консоли, что шаблоны-модуль жив
console.log('[ChMAF:Tpl] TemplatesFuncs.js загружен. Отладка: localStorage.setItem("chmafDebug","1"); диагностика: chmafTemplatesDiag()');