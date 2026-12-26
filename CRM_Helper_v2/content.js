/**
 * content.js — основной контент-скрипт CRMHelper.
 *
 *  1. Общие утилиты для модулей: окна, запросы через bg.js, тосты, диалоги, иконки.
 *  2. Кнопка «Меню» в тулбаре CRM и выпадающее меню модулей.
 *  3. Звук новой задачи и превью скриншотов в карточке задачи.
 *  4. Бейдж статуса пользователя на /persons/:id.
 *  5. SkyAuto — автовзятие задачи из пула.
 *
 * Скрипт подключается и на video-trouble-shooter.skyeng.ru (ради общих утилит),
 * поэтому всё, что относится только к CRM, запускается под флагом CRM_IS_CRM.
 * Все контент-скрипты расширения делят одну глобальную область: имена верхнего
 * уровня здесь — публичное API для модулей, повторять их в модулях нельзя.
 */

const CRM_IS_CRM = location.hostname === 'crm2.skyeng.ru';

/* ============================================================
 *  1. ОБЩИЕ УТИЛИТЫ
 * ============================================================ */

/** Экранирование текста для вставки в HTML. */
function crmEsc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** Набор линейных иконок (stroke = currentColor). */
const CRM_ICON_PATHS = {
    close: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
    clear: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6"/><line x1="12" y1="17" x2="12" y2="17.01"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    play: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    minus: '<line x1="5" y1="12" x2="19" y2="12"/>',
    star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    insert: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    back: '<polyline points="15 18 9 12 15 6"/>',
    next: '<polyline points="9 18 15 12 9 6"/>',
    thread: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'
};

/** Старые имена иконок → имена в цветном наборе. */
const CRM_ICON_ALIASES = { clear: 'trash', insert: 'link', thread: 'chat', help: 'question' };

/** SVG-иконка по имени. */
function crmIcon(name, size = 16) {
    // Цветные иконки (Modules/ColorIcons.js); линейный набор ниже — запасной вариант.
    if (typeof crmColorIcon === 'function') {
        const colored = crmColorIcon(CRM_ICON_ALIASES[name] || name, size);
        if (colored) return colored;
    }
    const paths = CRM_ICON_PATHS[name] || '';
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

/** Системная ошибка связи с bg.js → понятный текст. */
function crmBridgeError(message) {
    if (/context invalidated/i.test(message)) return 'Расширение обновилось — перезагрузите страницу';
    if (/establish connection|Receiving end|(port|channel) (is )?closed/i.test(message)) {
        return 'Расширение не ответило. Повторите попытку, а если не поможет — перезагрузите страницу';
    }
    return message;
}

/**
 * Запрос через bg.js (обход CORS). Возвращает { text, status, url, redirected }:
 * url — итоговый адрес после перенаправлений.
 * Ошибка содержит .status (HTTP-код, если сервер ответил).
 */
function crmRequestFull(url, options = {}) {
    return new Promise((resolve, reject) => {
        try {
            chrome.runtime.sendMessage(
                { action: 'getFetchRequest', fetchURL: url, requestOptions: options },
                (resp) => {
                    if (chrome.runtime.lastError) {
                        reject(new Error(crmBridgeError(chrome.runtime.lastError.message)));
                        return;
                    }
                    if (!resp || !resp.success) {
                        const err = new Error((resp && resp.error) || 'Нет ответа от расширения');
                        err.status = (resp && resp.status) || 0;
                        reject(err);
                        return;
                    }
                    resolve({ text: resp.fetchansver, status: resp.status, url: resp.url || url, redirected: !!resp.redirected });
                }
            );
        } catch (e) {
            // Бывает после обновления расширения: старая вкладка теряет связь с bg.js.
            reject(new Error('Расширение обновилось — перезагрузите страницу'));
        }
    });
}

/** То же, но возвращает только текст ответа. */
async function crmRequest(url, options = {}) {
    return (await crmRequestFull(url, options)).text;
}

/** Вместо ответа пришла страница входа? Сервер отдаёт её с кодом 200, поэтому одного статуса мало. */
function crmIsLoginPage(res) {
    let host = '';
    let path = '';
    try { ({ hostname: host, pathname: path } = new URL(res.url)); } catch (_) { /* адреса нет — смотрим текст */ }
    return host === 'accounts.google.com' ||
        (res.redirected && /\/(login|signin|sign-in|auth)(\/|$)/i.test(path)) ||
        /<input[^>]+type=["']?password/i.test(res.text);
}

/** То же, что crmRequest, но с разбором JSON. */
async function crmRequestJson(url, options = {}) {
    const text = await crmRequest(url, options);
    try {
        return JSON.parse(text);
    } catch (e) {
        throw new Error('Сервер вернул не JSON');
    }
}

/** Копирование в буфер обмена с запасным путём через execCommand. */
async function crmCopy(text) {
    try {
        await navigator.clipboard.writeText(String(text));
        return true;
    } catch (_) { /* пробуем старый способ */ }

    const el = document.createElement('textarea');
    el.value = String(text);
    el.setAttribute('readonly', '');
    el.style.cssText = 'position:fixed;top:-1000px;opacity:0;';
    document.body.appendChild(el);
    el.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    el.remove();
    return ok;
}

/** Кнопка в состоянии «идёт запрос». */
function crmSetBusy(button, busy) {
    if (!button) return;
    button.disabled = !!busy;
    button.classList.toggle('is-busy', !!busy);
}

/** ID пользователя из адреса /persons/<id>, если открыта карточка. */
function crmPersonIdFromUrl() {
    const m = location.pathname.match(/\/persons\/(\d{3,12})/);
    return m ? m[1] : '';
}

/** Ссылка на пользователя (CRM, TRM, id.skyeng.ru) → его ID: иначе к номеру прилипла бы двойка из «crm2». */
const crmLinksToIds = (text) => text.replace(/[^\s,;]*\/(?:persons|teacher|users)\/(\d+)[^\s,;]*/gi, ' $1 ');

/** Меняем значение, только если оно другое: иначе курсор прыгал бы в конец поля. */
function crmSetInput(input, value) {
    if (input.value !== value) input.value = value;
}

/** Поле для одного ID: только цифры. Можно вставить ссылку на пользователя; из нескольких ID остаётся первый. */
function onlyNumbers(input) {
    const text = crmLinksToIds(input.value).trim();
    const grouped = /^\d{1,3}(?:\s\d{3})+$/.test(text); // «12 345 678» — одно число
    const parts = text.match(/\d+/g) || [];
    crmSetInput(input, grouped || parts.length < 2 ? parts.join('') : parts.find((x) => x.length > 3) || parts.join(''));
}

/** Поле для списка ID: цифры через запятую. Пробелы, переносы и точки с запятой считаем разделителями. */
function onlyNumbersAndComma(input) {
    crmSetInput(input, crmLinksToIds(input.value)
        .replace(/[\s;,]+/g, ',')
        .replace(/[^\d,]/g, '')
        .replace(/,{2,}/g, ',')
        .replace(/^,/, ''));
}

/** Добавить <option> в выпадающий список. */
function addOptionCRM(listbox, text, value) {
    const option = document.createElement('option');
    option.textContent = text;
    option.value = value;
    listbox.appendChild(option);
}

/* ============================================================
 *  ТОСТЫ И ДИАЛОГИ
 * ============================================================ */

/**
 * Уведомление в правом верхнем углу.
 * @param {string} message - текст (выводится как текст, не HTML).
 * @param {'info'|'success'|'warning'|'error'} type
 * @param {{title?:string, duration?:number, sticky?:boolean, html?:boolean}} opts
 */
function crmToast(message, type = 'info', opts = {}) {
    let container = document.getElementById('crm-toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'crm-toast-container';
        container.setAttribute('aria-live', 'polite');
        document.body.appendChild(container);
    }

    // Не больше пяти уведомлений одновременно. Закреплённые (напоминания) не вытесняем: их закрывает оператор.
    while (container.children.length >= 5) {
        const oldest = container.querySelector('.crm-toast:not([data-sticky])');
        if (!oldest) break;
        oldest.remove();
    }

    const icons = { success: crmIcon('check', 18), error: crmIcon('exclam', 18), warning: crmIcon('warning', 18), info: crmIcon('info', 18) };
    const titles = { success: 'Готово', error: 'Ошибка', warning: 'Внимание', info: 'Информация' };
    const duration = opts.sticky ? 0 : (opts.duration || (type === 'error' ? 6000 : 3500));

    const toast = document.createElement('div');
    toast.className = `crm-toast ${type}`;
    if (opts.sticky) toast.dataset.sticky = '1';
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.innerHTML = `
        <div class="crm-toast-icon">${icons[type] || icons.info}</div>
        <div class="crm-toast-content">
            <div class="crm-toast-title"></div>
            <div class="crm-toast-msg"></div>
        </div>
        <button type="button" class="crm-toast-close" title="Закрыть" aria-label="Закрыть">${crmIcon('close', 14)}</button>
        ${duration ? '<div class="crm-toast-progress"></div>' : ''}`;

    toast.querySelector('.crm-toast-title').textContent = opts.title || titles[type] || titles.info;
    const msgEl = toast.querySelector('.crm-toast-msg');
    if (opts.html) msgEl.innerHTML = String(message);
    else msgEl.textContent = String(message ?? '');
    if (!String(message ?? '').trim()) msgEl.remove();

    container.appendChild(toast);

    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        toast.classList.add('closing');
        setTimeout(() => toast.remove(), 180);
    };

    toast.querySelector('.crm-toast-close').onclick = (e) => { e.stopPropagation(); close(); };
    toast.onclick = close;

    if (duration) {
        const progress = toast.querySelector('.crm-toast-progress');
        let remaining = duration;
        let startedAt = Date.now();
        let timer = setTimeout(close, remaining);

        progress.style.transition = `transform ${remaining}ms linear`;
        requestAnimationFrame(() => { progress.style.transform = 'scaleX(0)'; });

        // Наведение «замораживает» таймер.
        toast.onmouseenter = () => {
            clearTimeout(timer);
            remaining = Math.max(600, remaining - (Date.now() - startedAt));
            const scale = progress.getBoundingClientRect().width / toast.getBoundingClientRect().width;
            progress.style.transition = 'none';
            progress.style.transform = `scaleX(${scale})`;
        };
        toast.onmouseleave = () => {
            startedAt = Date.now();
            progress.style.transition = `transform ${remaining}ms linear`;
            requestAnimationFrame(() => { progress.style.transform = 'scaleX(0)'; });
            timer = setTimeout(close, remaining);
        };
    }

    return toast;
}
window.crmToast = crmToast;

/** Элементы внутри root, на которые можно перейти по Tab. */
function crmFocusable(root) {
    return [...root.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')]
        .filter((el) => !el.disabled && !el.hidden && el.getClientRects().length);
}

/**
 * Клавиатура модального окна: Tab ходит по кругу внутри, Esc вызывает onEsc и не доходит до страницы.
 * Возвращает функцию, которая возвращает фокус туда, где он был до открытия.
 */
function crmModalKeys(overlay, onEsc) {
    const opener = document.activeElement;
    overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            if (onEsc) onEsc();
            return;
        }
        if (e.key !== 'Tab') return;
        const items = crmFocusable(overlay);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    return () => { if (opener && opener.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true }); };
}

/**
 * Модальный диалог подтверждения (замена confirm()).
 * Для разрушительных действий danger: true — фокус по умолчанию на «Отмена».
 * @returns {Promise<boolean>}
 */
function crmConfirm({ title = 'Подтвердите действие', message = '', okText = 'Продолжить', cancelText = 'Отмена', danger = false } = {}) {
    return new Promise((resolve) => {
        const overlay = document.createElement('div');
        overlay.className = 'crm-scope crm-dialog-overlay';
        overlay.innerHTML = `
            <div class="crm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="crmConfirmTitle" aria-describedby="crmConfirmMsg">
                <div class="crm-dialog-body">
                    <div class="crm-dialog-title" id="crmConfirmTitle"></div>
                    <div class="crm-dialog-msg" id="crmConfirmMsg"></div>
                </div>
                <div class="crm-dialog-foot">
                    <button type="button" class="crm-btn" data-answer="0"></button>
                    <button type="button" class="crm-btn ${danger ? 'crm-btn-danger-solid' : 'crm-btn-primary'}" data-answer="1"></button>
                </div>
            </div>`;
        overlay.querySelector('.crm-dialog-title').textContent = title;
        overlay.querySelector('.crm-dialog-msg').textContent = message;
        const cancelBtn = overlay.querySelector('[data-answer="0"]');
        const okBtn = overlay.querySelector('[data-answer="1"]');
        cancelBtn.textContent = cancelText;
        okBtn.textContent = okText;

        const finish = (answer) => {
            overlay.remove();
            restoreFocus();
            resolve(answer);
        };
        const restoreFocus = crmModalKeys(overlay, () => finish(false));

        cancelBtn.onclick = () => finish(false);
        okBtn.onclick = () => finish(true);
        overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) finish(false); });
        document.body.appendChild(overlay);
        (danger ? cancelBtn : okBtn).focus();
    });
}

/* ============================================================
 *  ОТДЕЛ ОПЕРАТОРА
 * ============================================================ */

/**
 * Отдел пользователя: 'tp' (Техподдержка) или 'other' (другие отделы).
 * От него зависит вид полосы «Вспомогательная информация по У».
 *
 * Хранение: chrome.storage.local (общее для всех страниц расширения) +
 * зеркало в localStorage 'crm_department'. Если одно хранилище очистят,
 * значение восстановится из другого. Пока отдел нигде не задан, на crm2
 * один раз показывается окно выбора.
 *
 *   crmGetDepartment()         — 'tp' | 'other' | null (не выбран или ещё не загружен);
 *   crmSetDepartment(dept)     — сохранить, Promise<boolean> (false — не записалось в chrome.storage);
 *   crmOnDepartmentChange(fn)  — подписка на смену, в том числе из другой вкладки.
 */
const CRM_DEPT_KEY = 'crmDepartment';
const CRM_DEPT_MIRROR_KEY = 'crm_department';
const CRM_DEPARTMENTS = { tp: 'Техподдержка (ТП)', other: 'Другие отделы' };

let crmDeptValue = null;
let crmDeptDialog = null;
const crmDeptListeners = new Set();

const crmValidDept = (v) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(CRM_DEPARTMENTS, v) ? v : null);
const crmReadDeptMirror = () => { try { return crmValidDept(localStorage.getItem(CRM_DEPT_MIRROR_KEY)); } catch (_) { return null; } };
const crmWriteDeptMirror = (dept) => { try { localStorage.setItem(CRM_DEPT_MIRROR_KEY, dept); } catch (_) { /* localStorage недоступен */ } };

function crmGetDepartment() { return crmDeptValue; }

function crmOnDepartmentChange(fn) {
    crmDeptListeners.add(fn);
    return () => crmDeptListeners.delete(fn);
}

function crmCloseDeptDialog() {
    if (!crmDeptDialog) return;
    crmDeptDialog.remove();
    crmDeptDialog = null;
}

function crmApplyDepartment(dept) {
    crmCloseDeptDialog(); // выбрали в другой вкладке — окно больше не нужно
    if (dept === crmDeptValue) return;
    crmDeptValue = dept;
    crmDeptListeners.forEach((fn) => {
        try { fn(dept); } catch (e) { console.warn('[CRMHelper] department listener', e); }
    });
}

function crmSetDepartment(dept) {
    const value = crmValidDept(dept);
    if (!value) return Promise.resolve(false);
    crmWriteDeptMirror(value);
    crmApplyDepartment(value);
    return new Promise((resolve) => {
        try {
            chrome.storage.local.set({ [CRM_DEPT_KEY]: value }, () => resolve(!chrome.runtime.lastError));
        } catch (_) {
            resolve(false);
        }
    });
}

/** Окно первого запуска: без выбора не закрывается (Esc и клик по фону отключены). */
function crmAskDepartment() {
    if (crmDeptDialog || crmDeptValue) return;
    if (!document.body) {
        document.addEventListener('DOMContentLoaded', crmAskDepartment, { once: true });
        return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'crm-scope crm-dialog-overlay';
    overlay.innerHTML = `
        <div class="crm-dialog" role="dialog" aria-modal="true" aria-labelledby="crmDeptTitle">
            <div class="crm-dialog-body">
                <div class="crm-dialog-title" id="crmDeptTitle">Из какого вы отдела?</div>
                <div class="crm-dialog-msg">Выбор нужен один раз: от него зависит, какие данные покажет полоса «Вспомогательная информация по У» на странице пользователя. Позже отдел можно сменить в «Настройках».</div>
                <div class="crm-dept-choices">
                    <button type="button" class="crm-dept-choice" data-dept="tp">
                        <b>${CRM_DEPARTMENTS.tp}</b>
                        <span>Компактно: КМ, рассрочка, задачи ТП, уроки сегодня</span>
                    </button>
                    <button type="button" class="crm-dept-choice" data-dept="other">
                        <b>${CRM_DEPARTMENTS.other}</b>
                        <span>Подробно: услуги, баланс, преподаватель, промокод, последний урок</span>
                    </button>
                </div>
            </div>
        </div>`;

    overlay.querySelectorAll('.crm-dept-choice').forEach((btn) => {
        btn.onclick = async () => {
            const dept = btn.dataset.dept;
            const saved = await crmSetDepartment(dept);
            crmToast(
                saved
                    ? 'Изменить отдел можно в «Настройках».'
                    : 'Отдел запомнен только в этом браузере: хранилище расширения не отвечает.',
                saved ? 'success' : 'warning',
                { title: `Отдел: ${CRM_DEPARTMENTS[dept]}` }
            );
        };
    });
    // Esc не закрывает окно: без отдела полоса не знает, что показывать.
    crmModalKeys(overlay, null);

    crmDeptDialog = overlay;
    document.body.appendChild(overlay);
    overlay.querySelector('.crm-dept-choice').focus();
}

(function initDepartment() {
    const resolveDepartment = (stored) => {
        const dept = crmValidDept(stored) || crmReadDeptMirror();
        if (dept) {
            crmWriteDeptMirror(dept);
            // Одно хранилище пустое, другое нет — восстанавливаем.
            if (dept !== stored) {
                try { chrome.storage.local.set({ [CRM_DEPT_KEY]: dept }); } catch (_) { /* ignore */ }
            }
            crmApplyDepartment(dept);
        } else if (location.hostname === 'crm2.skyeng.ru') {
            crmAskDepartment(); // отдел нигде не задан — спрашиваем
        }
    };

    try {
        chrome.storage.local.get(CRM_DEPT_KEY, (res) => {
            resolveDepartment(chrome.runtime.lastError ? null : res?.[CRM_DEPT_KEY]);
        });
    } catch (_) {
        resolveDepartment(null); // контекст расширения недоступен — работаем на зеркале
    }

    try {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !changes[CRM_DEPT_KEY]) return;
            const dept = crmValidDept(changes[CRM_DEPT_KEY].newValue);
            if (!dept) return;
            crmWriteDeptMirror(dept);
            crmApplyDepartment(dept);
        });
    } catch (_) { /* ignore */ }
})();

/* ============================================================
 *  ОКНА
 * ============================================================ */

// Слои окон: выше базового из styles.css (9950), но ниже меню (#idmymenucrm, 9990).
const CRM_WIN_Z_BASE = 9950;
const CRM_WIN_Z_MAX = 9989;
let crmTopZ = CRM_WIN_Z_BASE;

/** Поднимает окно поверх остальных окон расширения. */
function crmBringToFront(win) {
    if (win.style.zIndex === String(crmTopZ)) return; // уже верхнее
    if (crmTopZ >= CRM_WIN_Z_MAX) {
        // Слои кончились — нумеруем окна заново, порядок сохраняем.
        crmTopZ = CRM_WIN_Z_BASE;
        [...document.querySelectorAll('.showedwindows, .crm-win-layer')] // .crm-win-layer — окно шаблонов
            .filter((w) => w !== win && w.style.zIndex)
            .sort((a, b) => Number(a.style.zIndex) - Number(b.style.zIndex))
            .forEach((w) => { crmTopZ += 1; w.style.zIndex = String(crmTopZ); });
    }
    crmTopZ += 1;
    win.style.zIndex = String(crmTopZ);
}

/** Возвращает окно в видимую область экрана (хотя бы шапка должна быть видна). */
function crmClampWindow(win) {
    if (!win || win.style.display === 'none') return;
    const rect = win.getBoundingClientRect();
    const minLeft = Math.min(8, 140 - rect.width);
    const maxLeft = Math.max(minLeft, window.innerWidth - 140);
    const maxTop = Math.max(8, window.innerHeight - 48);
    const left = Math.min(maxLeft, Math.max(minLeft, rect.left));
    const top = Math.min(maxTop, Math.max(8, rect.top));
    if (left !== rect.left) win.style.left = `${Math.round(left)}px`;
    if (top !== rect.top) win.style.top = `${Math.round(top)}px`;
}

/** Ставит окно целиком в видимую область (если оно выше или шире экрана — к верхнему левому краю). */
function crmFitWindow(win) {
    if (!win || win.style.display === 'none') return;
    const left = Math.max(8, Math.min(win.offsetLeft, window.innerWidth - win.offsetWidth - 8));
    const top = Math.max(8, Math.min(win.offsetTop, window.innerHeight - win.offsetHeight - 8));
    if (left !== win.offsetLeft) win.style.left = `${left}px`;
    if (top !== win.offsetTop) win.style.top = `${top}px`;
}

/** Верхнее из открытых окон расширения. */
function crmTopWindow() {
    return [...document.querySelectorAll('.showedwindows')]
        .filter((w) => w.style.display !== 'none')
        .sort((a, b) => (Number(b.style.zIndex) || 0) - (Number(a.style.zIndex) || 0))[0] || null;
}

/**
 * Проверка цели mousedown/dblclick: true — клик по «свободному» месту,
 * false — по интерактивному элементу (кнопке, полю, ссылке и т. п.).
 */
function checkelementtype(event) {
    const target = event && event.target instanceof Element ? event.target : null;
    if (!target) return true;
    return !target.closest('button, input, textarea, select, option, label, a, [contenteditable="true"], [contenteditable=""], .crm-no-drag');
}

/**
 * Общее перетаскивание мышью: тянем за handle, двигаем target.
 * Слушатели навешиваются на время перетаскивания, после отпускания снимаются.
 * @param {Element} handle - за что тянем
 * @param {Element} target - что двигаем (меняет style.left/top)
 * @param {{onEnd?: Function, freeArea?: Function}} [opts]
 *   freeArea(event) — true, если цель клика не интерактивный элемент (по умолчанию checkelementtype).
 *   onEnd() — вызывается после отпускания (сохранить позицию и т. п.).
 */
function crmDraggable(handle, target, opts = {}) {
    if (!handle || !target) return;
    const isFree = opts.freeArea || checkelementtype;
    handle.addEventListener('mousedown', (event) => {
        if (event.button !== 0 || !isFree(event)) return;
        event.preventDefault();

        const startX = event.clientX;
        const startY = event.clientY;
        const elemLeft = target.offsetLeft;
        const elemTop = target.offsetTop;

        const onMove = (e) => {
            if (!(e.buttons & 1)) { onUp(); return; }
            target.style.left = `${elemLeft + e.clientX - startX}px`;
            target.style.top = `${elemTop + e.clientY - startY}px`;
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            if (opts.onEnd) opts.onEnd();
        };

        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    });
}

/**
 * Создаёт плавающее окно расширения.
 * Перетаскивается за шапку (.crm-head), позиция запоминается в localStorage.
 */
function createWindowCRM(id, topKey, leftKey, content, opts = {}) {
    const win = document.createElement('div');
    win.id = id;
    win.className = 'showedwindows crm-scope' + (opts.className ? ` ${opts.className}` : '');

    const storedTop = parseInt(localStorage.getItem(topKey), 10);
    const storedLeft = parseInt(localStorage.getItem(leftKey), 10);
    win.style.top = `${Number.isFinite(storedTop) ? storedTop : 120}px`;
    win.style.left = `${Number.isFinite(storedLeft) ? storedLeft : 295}px`;
    win.style.display = 'none';
    win.innerHTML = content;
    document.body.append(win);

    win.setAttribute('role', 'dialog');
    win.tabIndex = -1;
    const titleEl = win.querySelector('.crm-title > span:last-child, .kb-logo');
    if (titleEl) win.setAttribute('aria-label', titleEl.textContent.trim());

    win.addEventListener('mousedown', () => crmBringToFront(win), true);

    // Загрузились результаты и окно выросло — не даём нижнему краю уйти за экран.
    let lastHeight = 0;
    new ResizeObserver(() => {
        const grown = win.offsetHeight > lastHeight;
        lastHeight = win.offsetHeight;
        if (grown && win.offsetTop + win.offsetHeight > window.innerHeight) crmFitWindow(win);
    }).observe(win);

    const handle = win.querySelector('.crm-head');
    if (handle) {
        crmDraggable(handle, win, {
            freeArea: (event) => handle.contains(event.target) && checkelementtype(event),
            onEnd: () => {
                crmClampWindow(win);
                localStorage.setItem(topKey, String(win.offsetTop));
                localStorage.setItem(leftKey, String(win.offsetLeft));
            }
        });
    }

    return win;
}

/** Показать окно. */
function crmShowWindow(win) {
    if (!win) return;
    win.style.display = '';
    crmBringToFront(win);
    crmFitWindow(win);
    if (!win.contains(document.activeElement)) win.focus({ preventScroll: true });
    win.dispatchEvent(new CustomEvent('crm:shown'));
}

/** Скрыть окно (модули могут слушать событие crm:hidden). */
function crmHideWindow(win) {
    if (!win || win.style.display === 'none') return;
    const hadFocus = win.contains(document.activeElement);
    win.style.display = 'none';
    if (hadFocus && upmenubtn.isConnected) upmenubtn.focus({ preventScroll: true });
    win.dispatchEvent(new CustomEvent('crm:hidden'));
}

/** Переключить окно; возвращает true, если окно открылось. */
function crmToggleWindow(idOrEl) {
    const win = typeof idOrEl === 'string' ? document.getElementById(idOrEl) : idOrEl;
    crmCloseMenu();
    if (!win) return false;
    if (win.style.display === 'none') {
        crmShowWindow(win);
        return true;
    }
    crmHideWindow(win);
    return false;
}

/** Скрыть окно двойным кликом по шапке. */
function hideWindowOnDoubleClick(id) {
    const win = document.getElementById(id);
    if (!win) return;
    win.addEventListener('dblclick', (event) => {
        const head = win.querySelector('.crm-head');
        if (head && !head.contains(event.target)) return;
        if (!checkelementtype(event)) return;
        crmHideWindow(win);
    });
}

/** Скрыть окно кликом по кнопке. */
function hideWindowOnClick(windowId, buttonId) {
    const win = document.getElementById(windowId);
    const button = document.getElementById(buttonId);
    if (win && button) button.onclick = () => crmHideWindow(win);
}

/**
 * Разметка шапки окна: иконка и заголовок слева, инструменты и «Скрыть» справа.
 * Все аргументы — доверенные строки из кода модулей.
 */
function crmWinHeader({ icon = '', title = '', tools = '', closeId = '', closeTitle = 'Скрыть' }) {
    return `
        <div class="crm-head">
            <span class="crm-title">${icon ? `<span class="crm-title-ico">${crmEmojiIcon(icon, 18)}</span>` : ''}<span>${title}</span></span>
            <span class="crm-head-tools">
                ${tools}
                <button type="button" class="crm-icon-btn is-close" id="${closeId}" title="${closeTitle}" aria-label="${closeTitle}">${crmIcon('close')}</button>
            </span>
        </div>`;
}

/** Иконка-кнопка для шапки. */
function crmToolButton(id, icon, title) {
    return `<button type="button" class="crm-icon-btn" id="${id}" title="${title}" aria-label="${title}">${icon}</button>`;
}

window.addEventListener('resize', () => {
    document.querySelectorAll('.showedwindows').forEach(crmFitWindow);
});

/* ============================================================
 *  ЛОГИНЕР ДЛЯ ТЕСТОВЫХ У/П
 * ============================================================ */

/** Достаёт из HTML-ответа последнюю ссылку логинера. */
function extractLoginLink(text) {
    const matches = String(text || '').match(/https:\/\/id\.skyeng\.ru\/auth\/login-link\/[^\s"'<>]+/g);
    return matches && matches.length ? matches[matches.length - 1] : null;
}

/** Создаёт ссылку входа пользователя (действует час) и копирует её в буфер. */
async function crmCopyLoginLink(userId) {
    if (!userId) throw new Error('ID тестового пользователя не задан в настройках');

    const body = new URLSearchParams({
        'login_link_form[identity]': '',
        'login_link_form[id]': String(userId),
        'login_link_form[target]': 'https://vimbox.skyeng.ru/',
        'login_link_form[lifetime]': '3600',
        'login_link_form[create]': ''
    }).toString();

    const html = await crmRequest('https://id.skyeng.ru/admin/auth/login-links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        credentials: 'include'
    });

    const link = extractLoginLink(html);
    if (!link) throw new Error('Ссылка не найдена в ответе — проверьте вход в id.skyeng.ru');
    if (!(await crmCopy(link))) throw new Error('Не удалось скопировать ссылку');
    return link;
}

/* ============================================================
 *  2. КНОПКА «МЕНЮ» И МЕНЮ МОДУЛЕЙ
 * ============================================================ */

// [id, иконка, подпись, подсказка]; строка — заголовок группы.
// id используются модулями — не переименовывать.
const CRM_MENU_ITEMS = [
    'Поиск и тексты',
    ['templatesCRM', '📑', 'Шаблоны ответов', 'Поиск, правка и вставка шаблона в поле ответа'],
    ['knowledgebase', '📚', 'База знаний', 'Кейсы TSUP: чеклисты, поиск, избранное, недавние'],
    ['confluencefinder', '📖', 'Поиск в Confluence', 'Страницы, блоги и вложения, фильтр по пространству'],
    ['jirafinder', '🔎', 'Поиск в Jira', 'Баги и задачи, избранное, Support Tab'],
    ['mattermostfinder', '💬', 'Поиск в Mattermost', 'Поиск сообщений по каналам'],
    'Ученик и уроки',
    ['butLessonInfoCRM', '🎓', 'Статусы уроков', 'Уроки преподавателя за период'],
    ['btnTimetableCRM', '📅', 'Расписание преподавателя', 'Неделя сеткой: занятия, свободные слоты, постоянные уроки'],
    ['btnAccrualCRM', '💸', 'Начисление', 'Новое начисление и список уже начисленного по ученику'],
    ['butAutoschedule', '🗓️', 'Автоподбор', 'Доступность автоподбора по услугам ученика'],
    ['btnCreateTestRoom', '🎲', 'Тестовый урок', 'Создать тестовую комнату'],
    ['smartroomformCRM', '🦐', 'Smartroom: пожелания', 'Отправить пожелание или негатив в документ Smartroom'],
    'Работа',
    ['butdiagtoolsCRM', '🧰', 'Ссылки и инструменты', 'Быстрые ссылки и переходы по ID'],
    ['btnAlarmclock', '🔕', 'Напоминания', 'Напоминания на время, разовые и ежедневные'],
    ['btnSettingsApp', '⚙️', 'Настройки', 'Звук, автовзятие, тестовые аккаунты, резервная копия']
];

const menubarcrm = document.createElement('div');
menubarcrm.id = 'idmymenucrm';
menubarcrm.className = 'crm-scope';
menubarcrm.setAttribute('role', 'menu');
menubarcrm.style.display = 'none';
menubarcrm.innerHTML =
    CRM_MENU_ITEMS.map((item) => {
        if (typeof item === 'string') return `<div class="crm-menu-group" role="presentation">${item}</div>`;
        const [id, icon, label, hint] = item;
        return `<button type="button" class="menubtnsCRM" id="${id}" role="menuitem" title="${crmEsc(hint)}">` +
        `<span class="crm-menu-ico">${crmEmojiIcon(icon, 16)}</span><span class="crm-menu-text">${crmEsc(label)}</span></button>`;
    }).join('') +
    `<div class="crm-menu-sep"></div>
     <div class="crm-menu-foot">
        <span class="crm-label" title="Ссылка входа для тестового пользователя копируется в буфер">Логинер</span>
        <button type="button" class="crm-btn crm-btn-sm" id="testuchenik" title="Скопировать ссылку входа тестового ученика">Тест У</button>
        <button type="button" class="crm-btn crm-btn-sm" id="testprepod" title="Скопировать ссылку входа тестового преподавателя">Тест П</button>
        <span class="crm-menu-ver" title="Версия CRMHelper">v${chrome.runtime.getManifest().version}</span>
     </div>`;
document.body.append(menubarcrm);

const upmenubtn = document.createElement('button');
upmenubtn.type = 'button';
upmenubtn.id = 'MenubarCRM';
upmenubtn.innerHTML = `
    <svg class="crm-mb-ico" width="19" height="19" viewBox="0 0 24 24" stroke="#fff" stroke-width="1.5" aria-hidden="true" focusable="false">
        <defs>
            <linearGradient id="crmMbA" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6d8dff"/><stop offset="1" stop-color="#2b50e0"/></linearGradient>
            <linearGradient id="crmMbB" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6be8a4"/><stop offset="1" stop-color="#1fb268"/></linearGradient>
            <linearGradient id="crmMbC" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffd767"/><stop offset="1" stop-color="#ff9d1c"/></linearGradient>
            <linearGradient id="crmMbD" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ff9ccb"/><stop offset="1" stop-color="#f0448f"/></linearGradient>
        </defs>
        <rect class="crm-mb-a" x="2.5" y="2.5" width="8.5" height="8.5" rx="2.6" fill="url(#crmMbA)"/>
        <rect class="crm-mb-b" x="13" y="2.5" width="8.5" height="8.5" rx="2.6" fill="url(#crmMbB)"/>
        <rect class="crm-mb-c" x="2.5" y="13" width="8.5" height="8.5" rx="2.6" fill="url(#crmMbC)"/>
        <rect class="crm-mb-d" x="13" y="13" width="8.5" height="8.5" rx="4.25" fill="url(#crmMbD)"/>
    </svg>
    <span>Меню</span>
    <svg class="crm-mb-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>`;
upmenubtn.title = 'Модули CRMHelper';
upmenubtn.setAttribute('aria-haspopup', 'menu');
upmenubtn.setAttribute('aria-expanded', 'false');

/** Иконка пункта меню (например, индикатор напоминаний). */
function crmSetMenuIcon(itemId, icon) {
    const el = document.querySelector(`#${itemId} .crm-menu-ico`);
    if (el) el.innerHTML = crmEmojiIcon(icon, 16);
}

function crmCloseMenu() {
    menubarcrm.style.display = 'none';
    upmenubtn.classList.remove('is-open');
    upmenubtn.setAttribute('aria-expanded', 'false');
}

function crmOpenMenu() {
    menubarcrm.style.display = '';
    upmenubtn.classList.add('is-open');
    upmenubtn.setAttribute('aria-expanded', 'true');
    const btnRect = upmenubtn.getBoundingClientRect();
    const width = menubarcrm.offsetWidth;
    const left = Math.min(Math.max(8, btnRect.left), window.innerWidth - width - 8);
    menubarcrm.style.left = `${Math.round(left)}px`;
    const top = Math.round(btnRect.bottom + 6);
    menubarcrm.style.top = `${top}px`;
    menubarcrm.style.maxHeight = `${window.innerHeight - top - 8}px`;
}

upmenubtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menubarcrm.style.display === 'none') {
        crmOpenMenu();
        if (e.detail === 0) crmFocusable(menubarcrm)[0]?.focus(); // открыли с клавиатуры
    } else crmCloseMenu();
});

// Стрелки, Home и End — по пунктам; Tab закрывает меню.
menubarcrm.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { crmCloseMenu(); return; }
    const items = crmFocusable(menubarcrm);
    const current = items.indexOf(document.activeElement);
    const target = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: items.length - 1 }[e.key];
    if (target === undefined) return;
    e.preventDefault();
    items[(target + items.length) % items.length].focus();
});

upmenubtn.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (menubarcrm.style.display === 'none') crmOpenMenu();
    crmFocusable(menubarcrm)[0]?.focus();
});

// Клик мимо меню или Esc — закрываем.
document.addEventListener('mousedown', (e) => {
    if (menubarcrm.style.display === 'none') return;
    if (menubarcrm.contains(e.target) || upmenubtn.contains(e.target)) return;
    crmCloseMenu();
}, true);

// Esc: сначала меню, затем верхнее окно расширения. Если фокус в поле самой CRM — не вмешиваемся.
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (menubarcrm.style.display !== 'none') {
        const inMenu = menubarcrm.contains(document.activeElement);
        crmCloseMenu();
        if (inMenu) upmenubtn.focus();
        e.preventDefault();
        return;
    }
    const win = crmTopWindow();
    if (!win || win.id === 'AF_Knowledge') return; // у «Базы знаний» свой Esc: сначала очищает поиск
    const active = document.activeElement;
    if (active && active !== document.body && active !== upmenubtn && !win.contains(active)) return;
    e.preventDefault();
    crmHideWindow(win);
});

/** Вставляет кнопку «Меню» в тулбар CRM, как только он появится (SPA). */
function initialize() {
    if (!CRM_IS_CRM || document.getElementById('MenubarCRM')) return;
    const toolbarRow = document.querySelector('.mat-toolbar-row');
    if (!toolbarRow) return;
    const slot = (toolbarRow.children[1] && toolbarRow.children[1].children[0]) || toolbarRow;
    slot.append(upmenubtn);
}

if (CRM_IS_CRM) {
    initialize();
    let menuInitQueued = false;
    new MutationObserver(() => {
        if (menuInitQueued) return;
        menuInitQueued = true;
        requestAnimationFrame(() => {
            menuInitQueued = false;
            if (!document.getElementById('MenubarCRM')) initialize();
        });
    }).observe(document.body, { childList: true, subtree: true });
}

/** Кнопки «Тест У» / «Тест П»: создать логинер и показать результат. */
function setupTestLoginButton(buttonId, storageKey, label) {
    const btn = document.getElementById(buttonId);
    btn.onclick = async () => {
        if (btn.disabled) return;
        crmSetBusy(btn, true);
        try {
            await crmCopyLoginLink(localStorage.getItem(storageKey));
            btn.classList.add('successbtn');
            crmToast(`Ссылка входа (${label}) скопирована`, 'success', { duration: 2500 });
        } catch (e) {
            btn.classList.add('errorbtn');
            crmToast(e.message, 'error', { title: `Логинер: ${label}` });
        } finally {
            crmSetBusy(btn, false);
            setTimeout(() => btn.classList.remove('successbtn', 'errorbtn'), 1500);
        }
    };
}

setupTestLoginButton('testuchenik', 'test_studCRM', 'тестовый ученик');
setupTestLoginButton('testprepod', 'test_teachCRM', 'тестовый преподаватель');

/* ============================================================
 *  3. ПРЕВЬЮ СКРИНШОТОВ В КАРТОЧКЕ ЗАДАЧИ
 * ============================================================ */

const SCREENSHOT_HOSTS = new Set([
    'vimbox-resource-chat-prod.imgix.net',
    'vimbox-resource-storage-prod-ru-1.storage.yandexcloud.net',
    'math-prod.storage.yandexcloud.net',
    'i.imgur.com',
    'joxi.ru',
    'skr.sh'
]);

/** Хранилища картинок мессенджеров и файлообменников: подходит и сам домен, и любой его поддомен. */
const SCREENSHOT_DOMAINS = [
    'telesco.pe', 'cdn-telegram.org', 'telegram-cdn.org',  // Telegram
    'whatsapp.net',                                        // WhatsApp
    'oneme.ru', 'max.ru', 'okcdn.ru', 'mycdn.me',          // MAX и Одноклассники
    'userapi.com',                                         // ВКонтакте
    'i.ibb.co', 'i.postimg.cc'
];
const IMAGE_PATH_RE = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;

const crmIsScreenshotDomain = (host) => SCREENSHOT_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));

/** Строка «Комментарий» в карточке задачи (crm-row). */
function crmFindCommentRow() {
    for (const row of document.getElementsByTagName('crm-row')) {
        if (row.children.length && row.children[0].innerText.trim() === 'Комментарий') return row;
    }
    return null;
}

/** Заменяет ссылку на картинку превью. Не загрузилась (по ссылке страница, файл удалён) — возвращает исходную ссылку. */
function crmShowPreview(a, hideReferrer) {
    const link = document.createElement('a');
    link.className = 'crm-screenshot-link';  // триггер для ImageViewer.js
    link.href = a.href;

    const img = document.createElement('img');
    img.alt = 'Скриншот';
    img.loading = 'lazy';
    if (hideReferrer) img.referrerPolicy = 'no-referrer'; // чужому сайту не сообщаем адрес страницы CRM
    img.onerror = () => {
        a.dataset.crmNoPreview = '1';
        link.replaceWith(a);
    };
    img.src = a.href;
    link.append(img);
    a.replaceWith(link);
}

/**
 * Превью картинок в комментарии задачи. Знакомые хранилища показываем сразу. Картинку с незнакомого сайта —
 * по кнопке: сама загрузка сообщила бы этому сайту IP оператора.
 */
function screenshotsCRM() {
    const row = crmFindCommentRow();
    if (!row) return;
    for (const a of row.querySelectorAll('a:not(.crm-screenshot-link):not([data-crm-no-preview])')) {
        if (SCREENSHOT_HOSTS.has(a.host)) { crmShowPreview(a, false); continue; }
        if (!/^https?:$/.test(a.protocol)) continue;
        if (crmIsScreenshotDomain(a.hostname)) { crmShowPreview(a, true); continue; }
        if (!IMAGE_PATH_RE.test(a.pathname)) continue;

        a.dataset.crmNoPreview = '1'; // кнопку добавляем один раз
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'crm-screenshot-ask';
        btn.textContent = 'Показать картинку';
        btn.title = `Загрузить с сайта ${a.hostname}`;
        btn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            btn.remove();
            crmShowPreview(a, true);
        };
        a.after(btn);
    }
}

if (CRM_IS_CRM) {
    screenshotsCRM();
    let screenshotsDebounce = null;
    new MutationObserver(() => {
        clearTimeout(screenshotsDebounce);
        screenshotsDebounce = setTimeout(screenshotsCRM, 250);
    }).observe(document.body, { childList: true, subtree: true });
}

/* ============================================================
 *  ЗВУК НОВОЙ ЗАДАЧИ
 *  Плеер общий: настройки (SettingsApp.js) меняют источник и громкость.
 * ============================================================ */

const CRM_DEFAULT_SOUND = chrome.runtime.getURL('Sounds/msg.mp3');
const CRM_LEGACY_SOUND = 'https://dimentorexpo.github.io/Sounds/msg.mp3'; // прежний стандартный звук, теперь он внутри расширения

/** Адрес выбранного звука (пусто или прежний адрес — стандартный). */
function crmSoundUrl() {
    const saved = localStorage.getItem('sound_strCRM');
    return !saved || saved === CRM_LEGACY_SOUND ? CRM_DEFAULT_SOUND : saved;
}

let soundintervalsetCRM = null;    // true — разовый звук проигран; число — id интервала повтора
let audioCRM = CRM_IS_CRM ? new Audio(crmSoundUrl()) : new Audio(); // на TroubleShooter звук не нужен и недоступен
audioCRM.volume = Math.min(1, Math.max(0, parseFloat(localStorage.getItem('audioCRMvol') ?? '1') || 0));

/** Меняет источник звука, сохраняя громкость. */
function crmSetSound(url) {
    const volume = audioCRM.volume;
    audioCRM.pause();
    audioCRM = new Audio(url || CRM_DEFAULT_SOUND);
    audioCRM.volume = volume;
}

let crmSoundBlockedShown = false;
let crmSoundBrokenShown = false;

/** Chrome не даёт звук, пока на странице не было клика. Предупреждаем один раз; первый же клик убирает сообщение. */
function crmWarnSoundBlocked() {
    if (crmSoundBlockedShown) return;
    crmSoundBlockedShown = true;
    const toast = crmToast('Кликните в любом месте страницы, иначе Chrome не даст проиграть сигнал.', 'warning',
        { title: 'Звук заблокирован браузером', sticky: true });
    document.addEventListener('pointerdown', () => toast.remove(), { once: true, capture: true });
}

/** Проиграть звук. Свой звук не загрузился — играем стандартный. */
function crmPlaySound() {
    const player = audioCRM;
    const onError = (e) => {
        if (e.name === 'AbortError') return; // остановили или сменили звук
        console.warn('[CRMHelper] звук не воспроизведён:', e.name);
        if (e.name === 'NotAllowedError') { crmWarnSoundBlocked(); return; }
        if (player.src === CRM_DEFAULT_SOUND) return;

        if (!crmSoundBrokenShown) {
            crmSoundBrokenShown = true;
            crmToast('Играет стандартный. Проверьте ссылку на звук в «Настройках».', 'warning',
                { title: 'Выбранный звук не загрузился', duration: 10000 });
        }
        const spare = new Audio(CRM_DEFAULT_SOUND);
        spare.volume = player.volume;
        spare.play().catch((err) => { if (err.name === 'NotAllowedError') crmWarnSoundBlocked(); });
    };
    try {
        player.currentTime = 0;
        player.play().catch(onError);
    } catch (e) {
        onError(e);
    }
}

/** Полностью останавливает повтор звука. */
function stopSoundInterval() {
    if (typeof soundintervalsetCRM === 'number') clearInterval(soundintervalsetCRM);
    soundintervalsetCRM = null;
}

function checkforsoundplay() {
    const onStartPage = location.href.includes('https://crm2.skyeng.ru/customer-support/start');
    const soundEnabled = localStorage.getItem('audioCRM') !== '0';
    if (!soundEnabled || !onStartPage) { stopSoundInterval(); return; }

    const btn = Array.from(document.getElementsByClassName('mdc-button'))
        .find((b) => b.innerText.trim() === 'Взять новую задачу');
    const btnActive = btn && !btn.disabled && !btn.classList.contains('mat-mdc-button-disabled');

    if (!btnActive) { stopSoundInterval(); return; }
    if (soundintervalsetCRM) return; // уже играет / уже проиграно

    crmPlaySound();
    if (localStorage.getItem('repeatsound') === '1') {
        const seconds = Math.min(59, Math.max(1, parseInt(localStorage.getItem('splinterCRM'), 10) || 3));
        soundintervalsetCRM = setInterval(crmPlaySound, seconds * 1000);
    } else {
        soundintervalsetCRM = true;
    }
}

/** Проверки, которые запускает изменение кнопок на странице; SkyAuto добавляет сюда свою. */
const crmButtonWatchers = new Set([checkforsoundplay]);

if (CRM_IS_CRM) {
    setInterval(checkforsoundplay, 1000);

    // В фоновой вкладке Chrome со временем запускает таймеры раз в минуту, а MutationObserver не замедляет.
    // Поэтому там дополнительно реагируем на само появление или включение кнопки.
    const hasButton = (node) => node.nodeType === 1 && (node.matches('button') || !!node.querySelector('button'));
    new MutationObserver((mutations) => {
        if (!document.hidden || !location.pathname.includes('/customer-support/start')) return;
        const changed = mutations.some((m) => (m.type === 'attributes'
            ? m.target.matches('button')
            : [...m.addedNodes, ...m.removedNodes].some(hasButton)));
        if (changed) crmButtonWatchers.forEach((check) => check());
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'class'] });
}

/* ============================================================
 *  4. СТАТУС ПОЛЬЗОВАТЕЛЯ НА /persons/:id
 *  SPA-роутинг страницы из контент-скрипта не перехватить (у нас свой
 *  экземпляр history), поэтому отслеживаем адрес таймером.
 * ============================================================ */
(function () {
    'use strict';
    if (!CRM_IS_CRM || window.__skyUserBlockerInitialized) return;
    window.__skyUserBlockerInitialized = true;

    let isLoading = false;
    let lastProcessedId = null;

    function parseStatus(html) {
        const m = html.match(/<th[^>]*>\s*Статус\s*<\/th>\s*<td>([^<]+)<\/td>/i) ||
                  html.match(/статус[:\s]*<strong>([^<]+)<\/strong>/i);
        return m ? m[1].trim() : null;
    }

    /** Повторить запрос (клик по бейджу с ошибкой). */
    function retry(e) {
        if (!e.currentTarget.dataset.retry || isLoading) return;
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        e.stopPropagation();
        lastProcessedId = null;
        checkAndFetch();
    }

    /** failHint — пояснение к ошибке; если оно есть, клик по бейджу повторяет запрос. */
    function renderBadge(status, sid, tone, failHint = '') {
        const field = document.querySelector('[data-qa="person-id-field"]');
        if (!field) return;
        const container = field.closest('.data-container') || field.parentElement;

        let badge = document.getElementById('isUserBlocked');
        if (!badge) {
            badge = document.createElement('div');
            badge.id = 'isUserBlocked';
            badge.addEventListener('click', retry);
            badge.addEventListener('keydown', retry);
            const badges = container.querySelector('.badges');
            if (badges) container.insertBefore(badge, badges);
            else container.appendChild(badge);

            // В горизонтальном flex-контейнере бейдж выравниваем по центру строки,
            // иначе он «съезжает» вниз относительно поля ID.
            const cs = getComputedStyle(container);
            const rowFlex = cs.display.includes('flex') && !cs.flexDirection.startsWith('column');
            badge.classList.toggle('is-inline', rowFlex);
        }

        badge.textContent = status || 'неизвестно';
        badge.title = failHint ? `${failHint}\nНажмите, чтобы повторить` : 'Статус учётной записи в id.skyeng.ru';
        badge.style.cursor = failHint ? 'pointer' : '';
        if (failHint) {
            badge.dataset.retry = '1';
            badge.setAttribute('role', 'button');
            badge.tabIndex = 0;
        } else {
            delete badge.dataset.retry;
            badge.removeAttribute('role');
            badge.removeAttribute('tabindex');
        }
        badge.dataset.pid = sid;
        badge.dataset.tone = tone ||
            (status === 'активный' ? 'ok' : status === 'временно отключен' ? 'bad' : 'muted');
    }

    async function checkAndFetch() {
        const sid = crmPersonIdFromUrl();
        const badge = document.getElementById('isUserBlocked');

        if (!sid) {
            if (badge) badge.remove();
            lastProcessedId = null;
            return;
        }
        if (badge && badge.dataset.pid !== sid) badge.remove();
        if (!document.querySelector('[data-qa="person-id-field"]')) return; // карточка ещё рисуется
        if (lastProcessedId === sid && document.getElementById('isUserBlocked')) return;
        if (isLoading) return;

        isLoading = true;
        renderBadge('Загрузка…', sid, 'info');
        try {
            const res = await crmRequestFull(`https://id.skyeng.ru/admin/users/${encodeURIComponent(sid)}`, {
                method: 'GET',
                headers: { accept: 'text/html,application/xhtml+xml' },
                credentials: 'include'
            });
            if (crmPersonIdFromUrl() !== sid) return; // пока шёл запрос, открыли другого пользователя
            const status = parseStatus(res.text);
            // Вход проверяем, только если статуса нет: поле пароля бывает и на странице самого пользователя.
            if (status) renderBadge(status, sid);
            else if (crmIsLoginPage(res)) renderBadge('войдите в id.skyeng.ru', sid, 'muted', 'id.skyeng.ru просит войти в аккаунт');
            else renderBadge('статус не найден', sid, 'muted', 'На странице пользователя нет поля «Статус»');
        } catch (e) {
            if (crmPersonIdFromUrl() === sid) {
                const text = { 401: 'войдите в id.skyeng.ru', 403: 'нет доступа к id.skyeng.ru' }[e.status] || 'статус не загружен';
                renderBadge(text, sid, 'muted', e.message);
            }
            console.warn('[UserBlock]', e.message);
        } finally {
            isLoading = false;
            lastProcessedId = sid;
        }
    }

    window.addEventListener('popstate', checkAndFetch);
    setInterval(checkAndFetch, 1000);
})();

/* ============================================================
 *  5. SKYAUTO — АВТОВЗЯТИЕ ЗАДАЧИ ИЗ ПУЛА
 *  По умолчанию выключено. Задачу берёт только одна вкладка: пауза общая для всех,
 *  а фоновая вкладка не берёт следующую, если предыдущую взяла другая.
 * ============================================================ */
(function () {
    'use strict';
    if (!CRM_IS_CRM) return;

    const BTN_TEXT = 'Взять новую задачу';
    const TARGET_PATH = '/customer-support/start';
    const COOLDOWN_MS = 20000;                 // пауза после клика / возврата на страницу
    const LAST_CLICK_KEY = 'skyauto_last';     // общее для вкладок: { at, tab }
    const ENABLED_KEY = 'skyauto_enabled';
    const CONSENT_KEY = 'skyauto_consent';     // автовзятие включают осознанно
    const UI_POS_KEY = 'skyauto_ui_pos';
    const ALL_STATUSES = ['В работе', 'Оффлайн', 'Перерыв/обед', 'Тренинг', 'Встреча', 'Работа с выгрузкой', 'Работа в другом отделе'];

    let lastClickedBtn = null;
    let wasDisabled = true;
    let cooldownUntil = 0;
    let btnWasVisible = false;
    let isFirstTick = true;

    // Раньше SkyAuto включался сам. Один раз выключаем его у всех и предупреждаем тех, у кого он работал.
    if (localStorage.getItem(CONSENT_KEY) === null) {
        const wasOn = localStorage.getItem(ENABLED_KEY) === '1';
        localStorage.setItem(ENABLED_KEY, '0');
        localStorage.setItem(CONSENT_KEY, '1');
        if (wasOn) {
            crmToast('Автовзятие задач теперь включается вручную: переключатель на панели SkyAuto или в «Настройках».',
                'warning', { title: 'SkyAuto выключен', duration: 15000 });
        }
    }

    const newTabId = () => {
        const id = Math.random().toString(36).slice(2);
        sessionStorage.setItem('skyauto_tab', id);
        return id;
    };
    let tabId = sessionStorage.getItem('skyauto_tab') || newTabId();

    /* Пока вкладка открыта, она держит блокировку со своим id: по ней другие вкладки видят, что она жива. */
    const TAB_LOCK = 'crmhelper-skyauto-tab:';
    const TAB_GONE_MS = 10000; // дольше обычной перезагрузки страницы

    function holdTabLock() {
        if (!navigator.locks) return;
        navigator.locks.request(TAB_LOCK + tabId, { ifAvailable: true }, (lock) => {
            if (lock) return new Promise(() => {}); // держим до закрытия вкладки
            tabId = newTabId(); // вкладку продублировали вместе с sessionStorage — берём свой id
            holdTabLock();
        }).catch((e) => console.warn('[SkyAuto] блокировка вкладки:', e));
    }
    holdTabLock();

    let missingTab = { id: null, since: 0 }; // вкладка, которой не видно, и с какого момента

    /** Закрыта ли вкладка id. Ответ — по прошлым проверкам, новая идёт в фоне. */
    function isTabGone(id) {
        if (navigator.locks) {
            navigator.locks.query().then(({ held }) => {
                if (held.some((l) => l.name === TAB_LOCK + id)) missingTab = { id: null, since: 0 };
                else if (missingTab.id !== id) missingTab = { id, since: Date.now() };
            }).catch(() => { /* не узнали — считаем открытой */ });
        }
        return missingTab.id === id && Date.now() - missingTab.since >= TAB_GONE_MS;
    }

    const isEnabled = () => localStorage.getItem(ENABLED_KEY) === '1';

    /** Последнее автонажатие в любой вкладке. */
    const readLast = () => {
        try {
            const last = JSON.parse(localStorage.getItem(LAST_CLICK_KEY) || 'null');
            if (last && Number.isFinite(last.at)) return last;
        } catch (_) { /* битое значение */ }
        return { at: 0, tab: null };
    };

    /* ---------- Панель статуса ---------- */
    const ui = document.createElement('div');
    ui.className = 'crm-scope crm-skyauto';
    ui.innerHTML = `
        <div class="crm-skyauto-head"><span>SkyAuto</span>
            <label class="crm-switch" title="Автоматически нажимать «Взять новую задачу»"><input type="checkbox" aria-label="Автовзятие задач"><span class="crm-switch-track"></span></label></div>
        <div class="crm-skyauto-body">
            <div class="crm-skyauto-main"><span class="crm-dot"></span><span class="crm-skyauto-text"></span></div>
            <div class="crm-skyauto-sub"></div>
        </div>`;
    const header = ui.querySelector('.crm-skyauto-head');
    const mainEl = ui.querySelector('.crm-skyauto-main');
    const textEl = ui.querySelector('.crm-skyauto-text');
    const subEl = ui.querySelector('.crm-skyauto-sub');
    const toggleEl = ui.querySelector('input');
    ui.style.display = 'none'; // видна только на странице взятия задач

    toggleEl.addEventListener('change', () => {
        localStorage.setItem(ENABLED_KEY, toggleEl.checked ? '1' : '0');
        const inSettings = document.getElementById('skyautoEnabledCRM');
        if (inSettings) inSettings.checked = toggleEl.checked;
        tick();
    });

    try {
        const pos = JSON.parse(localStorage.getItem(UI_POS_KEY) || 'null');
        if (pos && Number.isFinite(pos.top) && Number.isFinite(pos.left)) {
            ui.style.top = `${Math.min(Math.max(0, pos.top), window.innerHeight - 60)}px`;
            ui.style.left = `${Math.min(Math.max(0, pos.left), window.innerWidth - 220)}px`;
        } else throw new Error('нет позиции');
    } catch (_) {
        ui.style.top = '12px';
        ui.style.right = '12px';
    }

    // Позиция может быть задана через right — до перетаскивания переводим её в left/top,
    // которые и двигает crmDraggable.
    header.addEventListener('mousedown', (e) => {
        if (!checkelementtype(e)) return;
        const rect = ui.getBoundingClientRect();
        ui.style.left = `${Math.round(rect.left)}px`;
        ui.style.top = `${Math.round(rect.top)}px`;
        ui.style.right = 'auto';
    });
    crmDraggable(header, ui, {
        onEnd: () => {
            const rect = ui.getBoundingClientRect();
            localStorage.setItem(UI_POS_KEY, JSON.stringify({ top: Math.round(rect.top), left: Math.round(rect.left) }));
        }
    });

    document.body.appendChild(ui);

    let lastRendered = '';
    const updateStatus = (main, tone = '', sub = '') => {
        const key = `${main}|${tone}|${sub}`;
        if (key === lastRendered) return; // не трогаем DOM без изменений
        lastRendered = key;
        textEl.textContent = main;
        mainEl.dataset.tone = tone;
        subEl.textContent = sub;
    };

    /* ---------- Статус оператора ---------- */
    const stripTimer = (text) => text.replace(/\s*\(\d{1,2}:\d{2}:\d{2}\)/, '').trim();
    const matchKnownStatus = (text) => ALL_STATUSES.find((s) => text.includes(s));

    /** Несколько способов определить статус: от точного к грубому. */
    const getOperatorStatus = () => {
        const btn = document.querySelector('crm-operator-statuses button');
        if (btn) {
            const text = stripTimer(btn.textContent);
            const matched = text && matchKnownStatus(text);
            if (matched) return matched;
            if (text && text.length < 50) return text;
        }

        const statusBtn = document.querySelector('button[aria-haspopup="menu"]');
        if (statusBtn && statusBtn.ariaLabel) {
            const matched = matchKnownStatus(stripTimer(statusBtn.ariaLabel));
            if (matched) return matched;
        }

        for (const span of document.querySelectorAll('span.mdc-button__label')) {
            const text = span.textContent.trim();
            if (/\(\d{1,2}:\d{2}:\d{2}\)/.test(text)) {
                const status = stripTimer(text);
                return matchKnownStatus(status) || (status.length < 50 ? status : null);
            }
        }
        return null;
    };

    const isDisabled = (btn) => !btn || btn.disabled ||
        btn.getAttribute('disabled') === 'true' || btn.classList.contains('mat-mdc-button-disabled');

    /* ---------- Нажатие ---------- */

    let taking = false;

    /** Нажимает кнопку, если за время ожидания блокировки задачу не взяла другая вкладка. */
    async function takeTask(btn) {
        if (taking) return;
        taking = true;
        const click = () => {
            if (Date.now() - readLast().at < COOLDOWN_MS || !isEnabled() || !btn.isConnected || isDisabled(btn)) return;
            localStorage.setItem(LAST_CLICK_KEY, JSON.stringify({ at: Date.now(), tab: tabId }));
            lastClickedBtn = btn;
            wasDisabled = false;
            updateStatus('Беру задачу', 'ok', 'Нажата «Взять новую задачу»');
            btn.click();
        };
        try {
            if (navigator.locks) await navigator.locks.request('crmhelper-skyauto', click);
            else click();
        } finally {
            taking = false;
        }
    }

    /* ---------- Основной цикл ---------- */
    const tick = () => {
        const now = Date.now();

        const onPage = location.pathname.includes(TARGET_PATH);
        ui.style.display = onPage ? '' : 'none';
        if (!onPage) {
            btnWasVisible = false;
            return;
        }
        toggleEl.checked = isEnabled();

        const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.trim().includes(BTN_TEXT));
        if (!btn) {
            lastClickedBtn = null;
            wasDisabled = true;
            btnWasVisible = false;
            updateStatus('Ожидание', '', 'Кнопка взятия задачи не найдена');
            return;
        }

        // Кнопка появилась после отсутствия — вернулись на страницу: пауза.
        if (!btnWasVisible && !isFirstTick) {
            cooldownUntil = now + COOLDOWN_MS;
            lastClickedBtn = null;
            wasDisabled = true;
        }
        btnWasVisible = true;
        isFirstTick = false;

        if (!isEnabled()) {
            updateStatus('Выключено', '', 'Включите, чтобы брать задачи автоматически');
            return;
        }

        const status = getOperatorStatus();
        if (status !== 'В работе') {
            updateStatus('Пауза', 'warn', `Статус: ${status || 'не определён'}. Нужен «В работе»`);
            return;
        }

        const last = readLast();
        const until = Math.max(cooldownUntil, last.at + COOLDOWN_MS);
        if (until > now) {
            updateStatus('Кулдаун', 'info', `Автоклик через ${Math.ceil((until - now) / 1000)} с`);
            return;
        }

        // Прошлую задачу взяла другая вкладка, и она ещё открыта: оператор, скорее всего, работает там.
        if (last.tab && last.tab !== tabId && document.hidden && !isTabGone(last.tab)) {
            updateStatus('Пауза', 'warn', 'Задачи берёт другая вкладка');
            return;
        }

        if (isDisabled(btn)) {
            updateStatus('Мониторинг', 'ok', 'Кнопка недоступна, жду активации');
            lastClickedBtn = null;
            wasDisabled = true;
            return;
        }

        if (btn !== lastClickedBtn || wasDisabled) takeTask(btn);
        else updateStatus('Мониторинг', 'ok', 'Кнопка активна, клик уже был');
    };

    tick();
    setInterval(tick, 1000);
    crmButtonWatchers.add(tick);
})();