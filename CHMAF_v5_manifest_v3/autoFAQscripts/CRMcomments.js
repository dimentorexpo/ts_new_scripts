// ============================================================
// ChMAF — Комментарии CRM: чем закончились задачи по человеку
// ============================================================
(function () {
    'use strict';

    const PAGE_SIZE = 50;
    const TASK_DONE = 'customer_support.common.task_complete';
    // Группа в тексте записи → короткое имя в фильтре
    const GROUPS = [['Техподдержка Исход', 'ТП Исход'], ['Техподдержка 2-я линия', '2ЛТП']];

    createWindow('AF_CRMComments', 'winTopTCRMComments', 'winLeftCRMComments', `
        <div class="cx" style="--w:600px">
            ${cxHead('chat', 'Комментарии CRM', [['gcrm-open', 'open', 'Открыть обращения в CRM']], 'hideshowcrmcomments')}
            <div class="cx-r nw">
                ${cxField('search', 'id="gcrm-user-id" inputmode="numeric" placeholder="ID пользователя"')}
                <button type="button" class="cx-b" id="gcrm-from-chat" title="Взять ID из открытого чата">${cxIcon('user')}Из чата</button>
                <button type="button" class="cx-b p" id="gcrm-run-btn">Найти</button>
            </div>
            <div id="gcrm-filter"></div>
            <div id="gcrm-result" class="cx-li cx-scroll" style="--mh:min(460px, 55vh); gap:8px"></div>
            <div class="cx-r" id="gcrm-foot" hidden><span class="cx-m cx-sm cx-g" id="gcrm-count"></span>
                <button type="button" class="cx-b s" id="gcrm-more">${cxIcon('down')}Загрузить ещё</button></div>
        </div>`);
    hideWindowOnClick('AF_CRMComments', 'hideshowcrmcomments');
    hideWindowOnDoubleClick('AF_CRMComments');

    const $ = (id) => document.getElementById(id);
    const guard = cxGuard();
    const state = { id: '', page: 0, scanned: 0, end: false, items: [], group: GROUPS[0][1] };

    function parse(item) {
        const text = String(item.displayValue || '').replace(/\\n/g, '\n');
        const part = (re) => text.match(re)?.[1].trim() || '';
        const full = text.match(/группой «([^»]+)»/)?.[1] || '';
        return {
            at: new Date(item.occurredAt),
            who: `${item.initiatorName || ''} ${item.initiatorSurname || ''}`.trim(),
            group: GROUPS.find(([name]) => text.includes(name))?.[1] || full || 'Без группы',
            result: part(/Результат:\s*([\s\S]*?)(?=\nКомментарий:|\nСсылка на задачу|$)/),
            comment: part(/Комментарий:\s*([\s\S]*?)(?=\nСсылка на задачу|$)/)
        };
    }

    const resultTone = (result) => (/недозвон|не ответ|не взял|не дозвон|отказ|не реш/i.test(result) ? 'wr' : /реш|успеш|дозвон|выполн|помог/i.test(result) ? 'ok' : 'bl');

    function whenText(date) {
        const zone = { timeZone: 'Europe/Moscow' };
        const day = (d) => d.toLocaleDateString('ru-RU', zone);
        const time = date.toLocaleTimeString('ru-RU', { ...zone, hour: '2-digit', minute: '2-digit' });
        if (day(date) === day(new Date())) return `сегодня, ${time}`;
        if (day(date) === day(new Date(Date.now() - 864e5))) return `вчера, ${time}`;
        return `${date.toLocaleDateString('ru-RU', { ...zone, day: 'numeric', month: 'short', year: 'numeric' })}, ${time}`;
    }

    function render() {
        const count = (name) => state.items.filter((i) => i.group === name).length;
        const names = [...new Set([...GROUPS.map(([, n]) => n), ...state.items.map((i) => i.group)])]
            .filter((n) => count(n) || n === GROUPS[0][1]);
        if (state.group && !names.includes(state.group)) state.group = '';
        $('gcrm-filter').innerHTML = `<div class="cx-r">${[['', `Все · ${state.items.length}`], ...names.map((n) => [n, `${n} · ${count(n)}`])].map(([v, t]) =>
            `<button type="button" class="cx-t cx-tb ${v === state.group ? 'bl' : ''}" data-group="${chmafEsc(v)}" aria-pressed="${v === state.group}">${chmafEsc(t)}</button>`).join('')}</div>`;

        const list = state.items.filter((i) => !state.group || i.group === state.group).sort((a, b) => b.at - a.at);
        const hourAgo = Date.now() - 36e5;
        $('gcrm-result').innerHTML = list.length ? list.map((i) => `
            <div class="cx-c" ${i.at > hourAgo ? 'style="border-color:#829fff"' : ''}>
                <div class="cx-r">${i.result ? `<span class="cx-t ${resultTone(i.result)}">${chmafEsc(i.result)}</span>` : ''}<b>${chmafEsc(i.group)}</b>
                    <span class="cx-g"></span><span class="cx-m cx-sm" title="Время московское">${whenText(i.at)}</span></div>
                ${i.comment ? `<span style="white-space:pre-line;overflow-wrap:anywhere">${chmafEsc(i.comment)}</span>` : '<span class="cx-m">Без комментария</span>'}
                ${i.who ? `<span class="cx-m cx-sm">${chmafEsc(i.who)}</span>` : ''}
            </div>`).join('') : cxEmpty(state.end
            ? `Закрытых задач${state.group ? ` «${state.group}»` : ''} нет`
            : `Среди последних ${state.scanned} записей закрытых задач${state.group ? ` «${state.group}»` : ''} нет. Нажмите «Загрузить ещё», чтобы посмотреть старее`);
        $('gcrm-foot').hidden = false;
        $('gcrm-count').textContent = state.end ? `Проверены все записи: ${state.scanned}` : `Проверено последних записей: ${state.scanned}`;
        $('gcrm-more').hidden = state.end;
    }

    async function load(more) {
        const id = more ? state.id : $('gcrm-user-id').value.trim();
        const isMine = guard.next();
        if (!/^\d+$/.test(id)) {
            $('gcrm-filter').replaceChildren();
            $('gcrm-foot').hidden = true;
            $('gcrm-result').innerHTML = cxEmpty('Введите числовой ID', 'bad');
            return;
        }
        if (!more) {
            Object.assign(state, { id, page: 0, scanned: 0, end: false, items: [], group: GROUPS[0][1] });
            $('gcrm-filter').replaceChildren();
            $('gcrm-foot').hidden = true;
            $('gcrm-result').innerHTML = chmafSkeletons(4);
        }
        $('gcrm-more').disabled = true;
        try {
            const response = await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: `https://backend.skyeng.ru/api/records/${id}/?page=${state.page}&pageSize=${PAGE_SIZE}`,
                requestOptions: {
                    method: 'GET',
                    headers: { accept: 'application/json, text/plain, */*', 'accept-language': 'ru' },
                    referrer: 'https://crm2.skyeng.ru/',
                    credentials: 'include'
                }
            }, 20_000);
            if (!isMine()) return; // уже ищут другого человека
            const data = JSON.parse(response.fetchansver);
            const records = Array.isArray(data) ? data : (data.data || []);
            state.page += 1;
            state.scanned += records.length;
            state.end = records.length < PAGE_SIZE;
            state.items.push(...records.filter((r) => r.recordTypeCode === TASK_DONE).map(parse));
            render();
        } catch (error) {
            if (!isMine()) return;
            console.error('[CRM комментарии]', error);
            if (more) notify(`Не удалось загрузить ещё: ${error.message}`, 'error');
            else $('gcrm-result').innerHTML = cxEmpty(`Не удалось загрузить: ${error.message}`, 'bad');
        } finally {
            if (isMine()) $('gcrm-more').disabled = false;
        }
    }

    $('gcrm-run-btn').addEventListener('click', () => load(false));
    $('gcrm-more').addEventListener('click', () => load(true));
    $('gcrm-user-id').addEventListener('keydown', (event) => { if (event.key === 'Enter') load(false); });
    $('gcrm-from-chat').addEventListener('click', () => {
        const { id } = cxChatUser();
        if (!id) return notify('В открытом чате нет ID клиента', 'warning');
        $('gcrm-user-id').value = id;
        load(false);
    });
    $('gcrm-open').addEventListener('click', () => {
        const id = $('gcrm-user-id').value.trim();
        if (/^\d+$/.test(id)) window.open(`https://crm2.skyeng.ru/persons/${id}/customer-support/list`, '_blank', 'noopener');
        else notify('Введите ID пользователя', 'warning');
    });
    $('gcrm-filter').addEventListener('click', (event) => {
        const button = event.target.closest('[data-group]');
        if (!button) return;
        state.group = button.dataset.group;
        render();
    });
    $('gcrm-result').innerHTML = cxEmpty('Введите ID или возьмите его из открытого чата');

    window.getbutCRMCommentsButtonPress = () => {
        if (cxToggle('AF_CRMComments')) cxAutofill($('gcrm-user-id'), cxChatUser().id);
    };
})();
