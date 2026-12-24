// ============================================================
// ChMAF — Оценки: средняя, сколько каких и в каких чатах
// Чаты берём через doOperationsWithHistory (content.js),
// переписку открываем в окне «История чатов» (cxOpenChat).
// ============================================================

const MARK_NAMES = { 5: 'Отлично', 4: 'Хорошо', 3: 'Нормально', 2: 'Плохо', 1: 'Ужасно' };
const MARK_PERIODS = [['7', 'Неделя'], ['30', 'Месяц'], ['90', '3 месяца'], ['own', 'Свои даты']];
const markStar = '<svg class="mk-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.400l-5.800 3 1.100-6.400L2.600 9.400l6.500-.9z"/></svg>';

const win_Marks = `
<style>
    #AF_Marks .mk-star { width: 1em; height: 1em; fill: currentColor; stroke: none; flex: none; }
    #AF_Marks .m5 { --m: #34d399; --mb: #123a2c; } #AF_Marks .m4 { --m: #a3e635; --mb: #2b3a16; } #AF_Marks .m3 { --m: #fbbf24; --mb: #40351a; }
    #AF_Marks .m2 { --m: #fb923c; --mb: #452a18; } #AF_Marks .m1 { --m: #fb7185; --mb: #45212b; }
    #AF_Marks .mk-badge { display: inline-flex; align-items: center; justify-content: center; gap: 4px; width: 46px; height: 28px; border-radius: 9px; background: var(--mb); color: var(--m); font-weight: 800; flex: none; }
    #AF_Marks .mk-hero { display: flex; align-items: center; gap: 16px; }
    #AF_Marks .mk-avg { font-size: 44px; font-weight: 800; line-height: 1; color: var(--m); }
    #AF_Marks .mk-stars { position: relative; display: inline-flex; width: fit-content; align-self: flex-start; gap: 3px; font-size: 21px; color: #2b3a54; }
    #AF_Marks .mk-stars > span { position: absolute; inset: 0 auto 0 0; display: flex; gap: 3px; overflow: hidden; color: var(--m); }
    #AF_Marks .mk-row { display: grid; grid-template-columns: 46px 78px minmax(40px, 1fr) 74px 42px; gap: 10px; align-items: center; width: 100%; padding: 6px 8px; border: 1px solid transparent; border-radius: 11px; background: none; color: inherit; text-align: left; cursor: pointer; }
    #AF_Marks .mk-row:hover:not(:disabled) { background: #17243b; } #AF_Marks .mk-row[aria-pressed="true"] { background: #17243b; border-color: var(--m); }
    #AF_Marks .mk-row:disabled { opacity: .5; } #AF_Marks .mk-row .cx-bar > i { background: var(--m); }
    #AF_Marks .mk-row > :nth-child(n+4) { text-align: right; }
    #AF_Marks .mk-hash { font: 500 13px/1 var(--font-mono); color: #a9c0ff; }
</style>
<div class="cx" style="--w:470px">
    ${cxHead('star', 'Оценки', [['marksinstr', 'book', 'Инструкция'], ['clearmarksstat', 'clear', 'Очистить']], 'hideMeMarks')}
    <div class="cx-r nw">
        ${cxField('search', 'id="useridsearch" inputmode="numeric" placeholder="ID ученика или преподавателя"')}
        <button type="button" class="cx-b p" id="findmarksstat">Найти</button>
    </div>
    ${cxSeg('marks-period', MARK_PERIODS, '30')}
    <div class="cx-r nw" id="marks-dates" hidden>
        ${cxField('', 'type="date" id="dateFromMarks" aria-label="Период с"')}
        ${cxField('', 'type="date" id="dateToMarks" aria-label="Период по"')}
    </div>
    <div id="markstable" class="cx-li" style="gap:12px" aria-live="polite"></div>
</div>`;

createWindow('AF_Marks', 'winTopMarks', 'winLeftMarks', win_Marks);
hideWindowOnDoubleClick('AF_Marks');
hideWindowOnClick('AF_Marks', 'hideMeMarks');

const marksUi = {
    window: document.getElementById('AF_Marks'),
    from: document.getElementById('dateFromMarks'),
    to: document.getElementById('dateToMarks'),
    dates: document.getElementById('marks-dates'),
    period: document.getElementById('marks-period'),
    input: document.getElementById('useridsearch'),
    table: document.getElementById('markstable')
};
const marksGuard = cxGuard();
let marksData = null;   // последний результат: { id, name, chats, rated, ... }
let marksFilter = 0;    // показать чаты только с этой оценкой, 0 — все

const marksDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const marksMessage = (text, bad) => { marksData = null; marksUi.table.innerHTML = cxEmpty(text, bad ? 'bad' : ''); };
const marksChats = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'чат' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? 'чата' : 'чатов'}`;

let marksPeriod = '30';
function marksSetPeriod(value) {
    marksPeriod = value;
    cxSegSet(marksUi.period, value);
    marksUi.dates.hidden = value !== 'own';
    if (value === 'own') return;
    const from = new Date();
    from.setDate(from.getDate() - Number(value) + 1); // сегодняшний день тоже входит
    marksUi.from.value = marksDay(from);
    marksUi.to.value = marksDay(new Date());
}

/** Имя оператора, который вёл чат; если его нет в списке операторов — пусто. */
function marksOperator(id) {
    if (!id || typeof operatorsarray === 'undefined' || !Array.isArray(operatorsarray)) return '';
    return operatorsarray.find((row) => String(row?.operator?.id) === String(id))?.operator?.fullName || '';
}

/** Ответ истории → чаты нужного человека. Поиск AutoFAQ ищет ID и внутри других полей, поэтому чужих отсеиваем. */
function marksCollect(id, items) {
    const own = items.filter((item) => { const real = item?.channelUser?.payload?.id; return real == null || real === '' || String(real) === id; });
    const chats = own.map((item) => ({
        chatId: item.conversationId || '',
        at: chmafParseTs(item.ts),
        operator: marksOperator(item.operatorId),
        rate: Number.isInteger(Number(item?.stats?.rate?.rate)) ? Number(item?.stats?.rate?.rate ?? 0) : 0
    }));
    const rated = chats.filter((c) => c.rate >= 1 && c.rate <= 5).sort((a, b) => b.at - a.at);
    return { id, name: own[0]?.channelUser?.fullName || '', type: own[0]?.channelUser?.payload?.userType, total: chats.length, foreign: items.length - own.length, rated };
}

function marksRender() {
    const d = marksData;
    const { rated } = d;
    const person = `<div class="cx-r">${cxWho(d.type)}<b class="cx-el">${chmafEsc(d.name || 'Пользователь')}</b><span class="cx-m">${chmafEsc(d.id)}</span></div>`;
    const notes = [
        d.foreign && `Не посчитаны чужие чаты: ${d.foreign}`,
        !d.complete && `Загружены не все обращения: ${d.loaded} из ${d.reported}${d.failed ? ` (${chmafEsc(d.failed)})` : ''}`
    ].filter(Boolean).map((t) => `<span class="cx-m cx-sm">${t}</span>`).join('');

    if (!rated.length) {
        marksUi.table.innerHTML = `${person}${cxEmpty(`За период ${marksChats(d.total)}, оценок никто не поставил`)}${notes}`;
        return;
    }

    const avg = rated.reduce((sum, c) => sum + c.rate, 0) / rated.length;
    const rows = [5, 4, 3, 2, 1].map((mark) => {
        const n = rated.filter((c) => c.rate === mark).length;
        const share = Math.round((n / rated.length) * 100);
        return `<button type="button" class="mk-row m${mark}" data-mark="${mark}" aria-pressed="${marksFilter === mark}" ${n ? '' : 'disabled'} title="Показать чаты с оценкой ${mark}">
            <span class="mk-badge">${mark}${markStar}</span><span>${MARK_NAMES[mark]}</span>
            <span class="cx-bar"><i style="width:${share}%"></i></span><b>${marksChats(n)}</b><span class="cx-m cx-sm">${share}%</span></button>`;
    }).join('');

    const list = marksFilter ? rated.filter((c) => c.rate === marksFilter) : rated;
    const chats = list.map((c) => `<div class="cx-row m${c.rate}"><span class="mk-badge">${c.rate}${markStar}</span>
        <span>${Number.isFinite(c.at) ? new Date(c.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
        ${c.operator
        ? `<span class="cx-g cx-el cx-sm" title="${chmafEsc(c.operator)}">${chmafEsc(c.operator)}</span>`
        : `<span class="mk-hash cx-g cx-el" title="${chmafEsc(c.chatId)}">${chmafEsc(c.chatId.slice(0, 8))}…</span>`}
        <button type="button" class="cx-sq cx-mini" data-copy="${chmafEsc(c.chatId)}" title="Скопировать хеш чата" aria-label="Скопировать хеш чата">${cxIcon('copy')}</button>
        <button type="button" class="cx-b s" data-open="${chmafEsc(c.chatId)}" title="Открыть в «Истории чатов»">${cxIcon('chat')}Чат</button></div>`).join('');

    marksUi.table.innerHTML = `${person}
        <div class="cx-c mk-hero m${Math.max(1, Math.round(avg))}">
            <span class="mk-avg">${avg.toFixed(1).replace('.', ',')}</span>
            <div class="cx-li"><span class="mk-stars">${markStar.repeat(5)}<span style="width:${(avg / 5) * 100}%">${markStar.repeat(5)}</span></span>
            <span class="cx-m cx-sm">Средняя оценка. Оценили ${marksChats(rated.length)} из ${d.total}</span></div>
        </div>
        <div class="cx-li" style="gap:2px">${rows}</div>
        <div class="cx-r"><b class="cx-g">${marksFilter ? `Чаты с оценкой ${marksFilter}` : 'Все чаты с оценкой'} · ${list.length}</b>
            ${marksFilter ? '<button type="button" class="cx-b s" data-mark="0">Показать все</button>' : ''}</div>
        <div class="cx-li cx-scroll" style="--mh:230px">${chats}</div>${notes}`;
}

async function getUserMarks() {
    const isMine = marksGuard.next();
    const id = marksUi.input.value.replace(/\D/g, '');
    const { from: { value: from }, to: { value: to } } = marksUi;
    if (!id) return marksMessage('Введите ID ученика или преподавателя', true);
    if (!from || !to) return marksMessage('Укажите обе даты', true);
    if (from > to) return marksMessage('Начало периода позже окончания', true);

    const PAGE_SIZE = 100;
    const MAX_PAGES = 50; // защита от чрезмерной загрузки
    const items = [];
    const seen = new Set(); // новые обращения сдвигают страницы — один чат может прийти дважды
    let reported = null;
    let complete = false;
    let failed = '';
    marksData = null;
    marksUi.table.innerHTML = chmafSkeletons(5);

    try {
        for (let page = 1; page <= MAX_PAGES && !complete; page++) {
            let data;
            try {
                const response = await doOperationsWithHistory(JSON.stringify({
                    serviceId: '361c681b-340a-4e47-9342-c7309e27e7b5',
                    mode: 'Json',
                    channelUserFullTextLike: id,
                    // Границы дня по времени оператора, а не по UTC
                    tsFrom: new Date(`${from}T00:00:00`).toISOString(),
                    tsTo: new Date(`${to}T23:59:59.999`).toISOString(),
                    orderBy: 'ts',
                    orderDirection: 'Desc',
                    limit: PAGE_SIZE,
                    page
                }));
                if (response?.ok === false) throw new Error(`HTTP ${response.status}`);
                data = typeof response?.json === 'function' ? await response.json() : response;
                if (!Array.isArray(data?.items)) throw new Error('непонятный ответ сервера');
            } catch (error) {
                if (!items.length) throw error;
                if (!isMine()) return;
                console.error('[Marks] Страница не загрузилась:', page, error);
                failed = error?.message || 'сбой загрузки';
                break; // показываем то, что успели загрузить
            }
            if (!isMine()) return;
            if (page === 1 && Number(data.total) >= 0) reported = Number(data.total);
            for (const item of data.items) {
                if (item?.conversationId && seen.has(item.conversationId)) continue;
                seen.add(item?.conversationId);
                items.push(item);
            }
            complete = data.items.length === 0 || (reported !== null && items.length >= reported) || (reported === null && data.items.length < PAGE_SIZE);
            if (data.items.length < PAGE_SIZE) break;
        }
        if (!items.length) return marksMessage('За этот период обращений нет');
        marksFilter = 0;
        marksData = { ...marksCollect(id, items), loaded: items.length, reported: reported ?? `${items.length}+`, complete, failed };
        if (!marksData.total) return marksMessage('За этот период обращений с таким ID нет');
        marksRender();
    } catch (error) {
        if (!isMine()) return;
        console.error('[Marks] Оценки не загрузились:', error);
        marksMessage(`Не удалось загрузить оценки: ${error?.message || 'неизвестная ошибка'}`, true);
    }
}

document.getElementById('marksinstr').addEventListener('click', () => {
    window.open(
        'https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971#id-%F0%9F%A7%A9%D0%A0%D0%B0%D1%81%D1%88%D0%B8%D1%80%D0%B5%D0%BD%D0%B8%D0%B5ChatMasterAutoFaq-Score%F0%9F%93%8A%D0%9E%D1%86%D0%B5%D0%BD%D0%BA%D0%B8',
        '_blank', 'noopener,noreferrer'
    );
});
document.getElementById('findmarksstat').addEventListener('click', getUserMarks);
marksUi.input.addEventListener('input', () => {
    const clean = marksUi.input.value.replace(/\D/g, '');
    if (clean !== marksUi.input.value) marksUi.input.value = clean;
});
marksUi.input.addEventListener('cx-cleared', () => {
    marksGuard.cancel();
    marksMessage('Введите ID и нажмите «Найти»');
});
let marksDatesTimer = 0;
[marksUi.from, marksUi.to].forEach((input) => input.addEventListener('change', () => {
    clearTimeout(marksDatesTimer);
    const ready = [marksUi.from, marksUi.to].every(({ value }) => Number(value.slice(0, 4)) >= 2000); // год ещё печатают
    if (ready && marksUi.input.value) marksDatesTimer = setTimeout(getUserMarks, 600);
}));
marksUi.input.addEventListener('keydown', (event) => { if (event.key === 'Enter') getUserMarks(); });
marksUi.period.addEventListener('click', (event) => {
    const value = event.target.closest('[data-v]')?.dataset.v;
    if (!value) return;
    marksSetPeriod(value);
    if (value !== 'own' && marksUi.input.value.trim()) getUserMarks();
});
document.getElementById('clearmarksstat').addEventListener('click', () => {
    marksGuard.cancel();
    marksUi.input.value = '';
    marksMessage('Введите ID и нажмите «Найти»');
    marksUi.input.focus();
});
marksUi.table.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.copy) cxCopy(button.dataset.copy, 'Хеш чата скопирован');
    else if (button.dataset.open) cxOpenChat(button.dataset.open);
    else if (button.dataset.mark) {
        const mark = Number(button.dataset.mark);
        marksFilter = marksFilter === mark ? 0 : mark;
        marksRender();
    }
});

function getbutMarksButtonPress() {
    if (!cxToggle('AF_Marks')) return;
    // Вкладка пережила полночь: «30 дней» считаем от сегодня. Свои даты не трогаем
    const before = marksUi.to.value;
    if (marksPeriod !== 'own') marksSetPeriod(marksPeriod);
    const newDay = marksUi.to.value !== before;
    cxAutofill(marksUi.input, cxChatUser().id);
    // Клиент сменился — старые оценки не оставляем
    if (marksUi.input.value && (newDay || marksData?.id !== marksUi.input.value)) getUserMarks();
}
window.getbutMarksButtonPress = getbutMarksButtonPress;

marksSetPeriod('30');
marksMessage('Введите ID и нажмите «Найти»');
