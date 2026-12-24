'use strict';

// ================================================================
// ChMAF ▸ Общие детали окон (классы cx-*, стили в CSS/uikit.css)
// ----------------------------------------------------------------
// Подключается сразу после utils.js. Здесь то, что раньше каждый модуль
// рисовал заново: SVG-иконки, шапка окна, переключатель, данные открытого
// чата, имя человека по ID и защита от ответа на устаревший запрос.
// ================================================================

const CX_ICONS = Object.freeze({
    import:'M12 4v11M7 10l5 5 5-5M4 20h16',
    export:'M12 15V4M7 9l5-5 5 5M4 20h16',
    close:'M6 6l12 12M18 6 6 18',
    search:'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4',
    clear:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    refresh:'M20 11a8 8 0 1 0-2 6M20 5v6h-6',
    book:'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12',
    copy:'M9 9h11v11H9zM5 15H4V4h11v1',
    open:'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    send:'M21 3 10 14M21 3l-7 18-4-7-7-4z',
    plus:'M12 5v14M5 12h14',
    clock:'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4l3 2',
    bell:'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
    chat:'M4 5h16v11H9l-5 4z',
    list:'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    user:'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M4 21a8 8 0 0 1 16 0',
    users:'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M2.500 20a6.500 6.500 0 0 1 13 0M16 5.500a3.500 3.500 0 0 1 0 6.500M18 14.500a6.500 6.500 0 0 1 3.500 5.500',
    parent:'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M2.500 20a6.500 6.500 0 0 1 13 0M16 5.500a3.500 3.500 0 0 1 0 6.500M18 14.500a6.500 6.500 0 0 1 3.500 5.500',
    star:'M12 3l2.700 5.700 6.300.9-4.500 4.400 1 6.200-5.500-3-5.500 3 1-6.200L3 9.600l6.300-.9z',
    phone:'M6 3h3l2 5-2.500 1.500a12 12 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3',
    gear:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
    pin:'M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12M12 7a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
    link:'M10 13a5 5 0 0 0 7.500.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.500-.5l-3 3a5 5 0 0 0 7 7L12 19',
    flask:'M9 3h6M10 3v6L5 19a1.500 1.500 0 0 0 1.500 2h11a1.500 1.500 0 0 0 1.500-2L14 9V3M7.500 15h9',
    cal:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    chart:'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
    grip:'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
    check:'m5 12 5 5 9-10',
    warn:'M12 4 2.500 20h19zM12 10v4M12 17h.01',
    palette:'M12 3a9 9 0 1 0 0 18c2 0 1.500-2 1-3s0-2 2-2h3a3 3 0 0 0 3-3c0-6-4-10-9-10M8 10h.01M12 7h.01M16 10h.01',
    snow:'M12 2v20M3.500 7l17 10M20.500 7l-17 10',
    box:'M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10',
    play:'M7 4l12 8-12 8z',
    grad:'<path fill="currentColor" fill-opacity=".28" d="M12 1.800L2.500 5.800 12 9.800l9.500-4z"/><path d="M7 8v3.200a5 5 0 0010 0V8M4 6.600v5.200M3 22c.5-3.600 3-5.300 5.600-5.600L12 19l3.400-2.600c2.600.3 5.100 2 5.600 5.600"/>',
    alien:'<path d="M12 2.500c-5 0-8.300 3.400-8.300 7.800 0 4.700 3.900 9.600 8.300 11.200 4.400-1.600 8.300-6.500 8.300-11.200 0-4.400-3.300-7.800-8.300-7.800z"/><path fill="currentColor" stroke-width="1.200" d="M6.600 10.300c2.300-.2 4.100 1.300 4.100 3.700-2.300.3-4.200-1.200-4.100-3.700zM17.400 10.300c-2.300-.2-4.100 1.300-4.100 3.700 2.300.3 4.200-1.200 4.100-3.700z"/><path d="M10.700 17.700h2.600"/>',
    left:'M15 5l-7 7 7 7',
    right:'M9 5l7 7-7 7',
    up:'M6 15l6-6 6 6',
    down:'M6 9l6 6 6-6',
    edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    mic:'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3',
    door:'M5 21V4h10v17M3 21h18M12 12h.01M15 8h4v13',
    pay:'M3 6h18v12H3zM3 10h18M7 15h3',
    key:'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8M11 12l8-8M16 7l3 3M14 9l2 2',
    mobile:'M7 3h10v18H7zM11 18h2',
    help:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.4-1 .9-1 1.700M12 17h.01',
    pause:'M8 5v14M16 5v14',
    bot:'M5 9h14v10H5zM12 5v4M9 13v2M15 13v2M2 13v3M22 13v3',
    globe:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
    save:'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
    undo:'M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2',
    eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
    sound:'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6M19.500 6.500a8 8 0 0 1 0 11',
    mute:'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
    off:'M12 3v9M6.500 7a8 8 0 1 0 11 0',
    file:'M6 3h8l4 4v14H6zM14 3v5h4M9 13h6M9 17h6',
    image:'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15 9h.01'});

// Эмодзи тех же значков — для настройки «Новые иконки → Окна модулей» = выкл
const CX_EMOJI = Object.freeze({
    import: '📥', export: '📤', close: '❌', search: '🔍', clear: '🧹', refresh: '♻️', book: '📖', copy: '📋',
    open: '🔗', send: '🚀', plus: '➕', clock: '⏰', bell: '🔔', chat: '💬', list: '📋', user: '👤', users: '👥',
    parent: '😵‍💫', star: '⭐', phone: '📞', gear: '⚙️', pin: '📌', link: '🔗', flask: '🧪', cal: '📅', chart: '📊',
    check: '✅', warn: '⚠️', palette: '🎨', snow: '🎄', box: '📦', play: '▶️', grad: '👨‍🎓', alien: '👽', edit: '✏️',
    mic: '🎤', door: '🚪', pay: '💳', key: '🔑', mobile: '📱', help: '❓', pause: '⏸️', bot: '🤖', globe: '🌐',
    save: '💾', undo: '↩️', eye: '👁️', sound: '🔊', mute: '🔇', off: '⛔', file: '📄', image: '🖼️'
});
// У этих окон в шапке раньше был свой эмодзи; ключ — id кнопки «Скрыть»
const CX_HEAD_EMOJI = Object.freeze({
    hideMeMarks: '📊', hideshowcrmcomments: '🚀', 'af-ns-hide': '📋', hidecrmsp: '☄️', hideVimbot: '💬',
    'cyber-hide-btn': '📡', hideMeAlarm: '⏰', hidefrozechat: '⚡', 'qg5-hide': '🔎'
});

/** SVG-иконка по имени. Цвет берёт у текста, размер в em, если не задан в px. */
function cxIcon(name, size, emoji = CX_EMOJI[name]) {
    const body = CX_ICONS[name] || 'M0 0';
    const px = size ? ` width="${size}" height="${size}" style="width:${size}px;height:${size}px"` : '';
    return `<svg class="cx-i" viewBox="0 0 24 24" aria-hidden="true"${px}>${emojiMark('win', emoji)}${body[0] === '<' ? body : `<path d="${body}"/>`}</svg>`;
}

/** Ученик — зелёный выпускник, преподаватель — фиолетовый инопланетянин, остальные — силуэт. */
function cxWho(type) {
    if (type === 'teacher') return `<span class="cx-te" title="Преподаватель">${cxIcon('alien')}</span>`;
    if (type === 'student') return `<span class="cx-st" title="Ученик">${cxIcon('grad')}</span>`;
    if (type === 'parent') return `<span class="cx-pa" title="Родитель">${cxIcon('parent')}</span>`;
    return `<span class="cx-m">${cxIcon('user')}</span>`;
}

/** Шапка окна: значок, заголовок (HTML), кнопки [[id, иконка, подсказка]] и крестик справа. */
function cxHead(icon, title, buttons, closeId) {
    const btn = ([id, ic, tip]) =>
        `<button type="button" class="cx-sq" id="${id}" title="${tip}" aria-label="${tip}">${cxIcon(ic)}</button>`;
    return `<div class="cx-hd chmaf-drag-handle"><span class="cx-lg">${cxIcon(icon, 0, CX_HEAD_EMOJI[closeId])}</span><strong>${title}</strong>` +
        `${buttons.map(btn).join('')}` +
        `<button type="button" class="cx-sq cx-x" id="${closeId}" title="Скрыть окно" aria-label="Скрыть окно">${cxIcon('close')}</button></div>`;
}

/** Поле ввода с иконкой внутри. attrs — готовые атрибуты input. */
const cxField = (icon, attrs) => `<label class="cx-f">${icon ? cxIcon(icon) : ''}<input ${attrs} autocomplete="off"></label>`;

/** Переключатель из кнопок. items: [[значение, подпись]]. */
function cxSeg(id, items, active) {
    return `<div class="cx-seg" id="${id}" role="group">${items.map(([v, t]) =>
        `<button type="button" data-v="${v}" aria-pressed="${v === active}">${t}</button>`).join('')}</div>`;
}

/** Отмечает кнопку переключателя и возвращает её значение. */
function cxSegSet(root, value) {
    root.querySelectorAll('button[data-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(value))));
    return value;
}

const cxEmpty = (text, tone = '') => `<div class="cx-empty ${tone}">${chmafEsc(text)}</div>`;

/** Ответ нужен, только если он на последний запрос: const mine = guard.next(); … if (!mine()) return; */
function cxGuard() {
    let version = 0;
    return { next() { const my = ++version; return () => my === version; }, cancel() { version++; } };
}

/** Кто открыт в чате сейчас. Пустые строки, если чат не выбран. */
function cxChatUser() {
    const read = (key) => {
        try { return typeof SearchinAFnewUI === 'function' ? String(SearchinAFnewUI(key) || '').trim() : ''; } catch { return ''; }
    };
    let chatId = '', name = '';
    try { chatId = String(getChatId() || ''); } catch { /* чат не выбран */ }
    try { name = getActiveConvFullName() || ''; } catch { /* чат не выбран */ }
    const type = read('userType');
    return {
        chatId, name, type,
        id: read('id').replace(/\D/g, ''),
        vertical: read('supportVertical'),
        teacherId: type === 'teacher' ? read('id').replace(/\D/g, '') : read('nextClass-teacherId').replace(/\D/g, ''),
        studentId: type === 'teacher' ? read('nextClass-studentId').replace(/\D/g, '') : read('id').replace(/\D/g, '')
    };
}

/** Ответ сервера → объект. Вместо JSON пришла страница — это форма входа на site. */
function cxParse(raw, site) {
    if (raw && typeof raw === 'object') return raw;
    try { return JSON.parse(raw); } catch {
        throw new Error(/^\s*</.test(String(raw)) ? `нужно войти на ${site}` : 'сервер ответил непонятно');
    }
}

/** Бросает причину, если сервер ответил отказом: { error } или { errors: [] }. Без неё отказ похож на пустой список. */
function cxRefusal(answer) {
    const refused = answer?.error || answer?.errors;
    if (!refused || (typeof refused === 'object' && !Object.keys(refused).length)) return;
    const first = Array.isArray(refused) ? refused[0] : refused;
    throw new Error(first?.message || (typeof first === 'string' ? first : 'сервер отказал'));
}

const cxPersons = new Map();
/** Имя и тип человека по ID из CRM: { id, name, type }. Ответ помним до перезагрузки страницы, ошибку — нет. */
function cxPerson(id) {
    const key = String(id);
    if (!cxPersons.has(key)) {
        const request = chmafBgOk({
            action: 'getFetchRequest',
            fetchURL: `https://backend.skyeng.ru/api/persons/${encodeURIComponent(key)}?crm2=true&debugParam=person-page`,
            requestOptions: { method: 'GET' }
        }, 15_000).then((response) => {
            const data = cxParse(response.fetchansver, 'crm2.skyeng.ru')?.data;
            if (!data) throw new Error('Пользователь не найден');
            return { id: key, name: [data.name, data.surname].filter(Boolean).join(' '), type: data.type || '' };
        });
        request.catch(() => cxPersons.delete(key));
        cxPersons.set(key, request);
    }
    return cxPersons.get(key);
}

/** Открывает чат в окне «История чатов». */
function cxOpenChat(chatId) {
    if (!chatId) return;
    const win = document.getElementById('AF_ChatHis');
    if (!win || getComputedStyle(win).display === 'none') {
        if (typeof getopennewcatButtonPress === 'function') getopennewcatButtonPress();
        else document.getElementById('opennewcat')?.click();
    }
    const input = document.getElementById('hashchathis');
    if (!input) return;
    input.value = chatId;
    document.getElementById('btn_search_history')?.click();
}

/** Показать или скрыть окно по кнопке меню. Возвращает true, если окно открылось. */
function cxToggle(id, display = 'block') {
    const win = document.getElementById(id);
    if (!win) return false;
    const open = getComputedStyle(win).display === 'none';
    win.style.display = open ? display : 'none';
    return open;
}

async function cxCopy(text, message = 'Скопировано') {
    try {
        await copyToClipboard(text);
        notify(message, 'success');
    } catch {
        notify('Не удалось скопировать', 'error');
    }
}

/** Текст → безопасный HTML с кликабельными ссылками. Знаки препинания в конце в ссылку не входят. */
function cxLinkify(text) {
    return String(text ?? '').split(/(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/).map((part, i) => (i % 2
        ? `<a href="${chmafEsc(part)}" target="_blank" rel="noopener noreferrer" style="color:#a9c0ff">${chmafEsc(part)}</a>` : chmafEsc(part))).join('');
}

/**
 * Подставляет ID из чата, если поле пустое или там прошлая автоподстановка.
 * Введённое руками не трогает. true — значение изменилось.
 * В чате ID нет, а в поле подстановка из прошлого чата — очищает поле и сообщает
 * окну событием cx-cleared: показанные данные относятся к другому человеку.
 */
function cxAutofill(input, value) {
    if (input && !value && input.value && input.value === input.dataset.auto) {
        input.value = input.dataset.auto = '';
        input.dispatchEvent(new Event('cx-cleared'));
    }
    if (!input || !value || (input.value && input.value !== input.dataset.auto)) return false;
    const changed = input.value !== value;
    input.value = value;
    input.dataset.auto = value;
    return changed;
}

// Статусы занятий из timetable.skyeng.ru: код → [цвет, подпись]. Цвета s-* заданы в CSS/uikit.css
const CX_LESSON_STATUS = Object.freeze({
    success: ['ok', 'Прошёл'],
    moved: ['moved', 'Перенесён'],
    cancelled: ['cancel', 'Отменён'],
    canceled_by_student: ['cancel', 'Отменён учеником'],
    canceled_not_paid: ['cancel', 'Отменён: нет оплаты'],
    failed_by_student: ['missS', 'Пропущен учеником'],
    failed_by_teacher: ['missT', 'Пропущен преподавателем']
});
