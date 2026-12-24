// ============================================================
// ChMAF — Комментарии CRM: чем закончились задачи по человеку
// ============================================================
(function () {
    'use strict';

    const PAGE_SIZE = 50;
    const MORE_PAGES = 10;          // сколько страниц «Загрузить ещё» проверит за один клик
    const FRESH = 5 * 60 * 1000;    // старше — при открытии окна обновляем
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
    const state = { id: '', page: 0, scanned: 0, end: false, items: [], group: GROUPS[0][1], auto: true, loadedAt: 0 };
    let seen = new Set(); // новые записи сдвигают страницы — одна может прийти дважды

    function parse(item) {
        const text = String(item.displayValue || '').replace(/\\n/g, '\n');
        const part = (re) => text.match(re)?.[1].trim() || '';
        const full = text.match(/группой «([^»]+)»/)?.[1] || '';
        const link = part(/Ссылка на задачу:?\s*(https:\/\/\S+)/);
        return {
            link: /^https:\/\/([\w-]+\.)*skyeng\.ru\//.test(link) ? link : '',
            at: new Date(item.occurredAt),
            who: `${item.initiatorName || ''} ${item.initiatorSurname || ''}`.trim(),
            group: GROUPS.find(([name]) => text.includes(name))?.[1] || full || 'Без группы',
            result: part(/Результат:\s*([\s\S]*?)(?=\nКомментарий:|\nСсылка на задачу|$)/),
            comment: part(/Комментарий:\s*([\s\S]*?)(?=\nСсылка на задачу|$)/)
        };
    }

    const resultTone = (result) => (/недозвон|нет ответ|отказ|безуспеш|неуспеш|неудач|(^|[^а-яё])не\s*(был[аои]?\s+)?(дозвон|ответ|взял|реш|выполн|помог|успеш|удал)/i.test(result) ? 'wr' : /реш|успеш|дозвон|выполн|помог/i.test(result) ? 'ok' : 'bl');

    /** Ответ CRM → записи. */
    function parseRecords(raw) {
        const data = cxParse(raw, 'crm2.skyeng.ru');
        if (Array.isArray(data)) return data;
        cxRefusal(data); // отказ сервера — не «задач нет»
        if (data?.data === undefined) throw new Error('сервер ответил непонятно');
        return data.data || [];
    }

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
        // У «ТП Исход» пусто, а у других задачи есть — показываем все, если группу не выбирали
        if (state.auto && state.items.length && !count(state.group)) state.group = '';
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
                ${i.comment ? `<span style="white-space:pre-line;overflow-wrap:anywhere">${cxLinkify(i.comment)}</span>` : '<span class="cx-m">Без комментария</span>'}
                ${i.who || i.comment || i.link ? `<div class="cx-r"><span class="cx-m cx-sm cx-g">${chmafEsc(i.who)}</span>
                    ${i.comment ? `<button type="button" class="cx-sq cx-mini" data-copy="${state.items.indexOf(i)}" title="Скопировать комментарий" aria-label="Скопировать комментарий">${cxIcon('copy')}</button>` : ''}
                    ${i.link ? `<a class="cx-b s" href="${chmafEsc(i.link)}" target="_blank" rel="noopener noreferrer" title="Открыть задачу в CRM">${cxIcon('open')}Задача</a>` : ''}</div>` : ''}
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
            Object.assign(state, { id, page: 0, scanned: 0, end: false, items: [], group: GROUPS[0][1], auto: true, loadedAt: 0 });
            seen = new Set();
            $('gcrm-filter').replaceChildren();
            $('gcrm-foot').hidden = true;
            $('gcrm-result').innerHTML = chmafSkeletons(4);
        }
        $('gcrm-more').disabled = true;
        try {
            for (let n = 0, found = 0; n < (more ? MORE_PAGES : 1) && !found && !state.end; n++) {
                if (n) $('gcrm-count').textContent = `Проверено записей: ${state.scanned}, ищу дальше…`;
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
                const records = parseRecords(response.fetchansver);
                const fresh = records.filter((r) => {
                    const key = String(r.id ?? `${r.occurredAt} ${r.displayValue}`);
                    return !seen.has(key) && seen.add(key);
                });
                state.page += 1;
                state.scanned += fresh.length;
                state.end = records.length < PAGE_SIZE;
                state.loadedAt = Date.now();
                const items = fresh.filter((r) => r.recordTypeCode === TASK_DONE).map(parse);
                state.items.push(...items);
                found = items.filter((i) => state.auto || !state.group || i.group === state.group).length;
            }
            render();
        } catch (error) {
            if (!isMine()) return;
            console.error('[CRM комментарии]', error);
            const text = /HTTP 40[13]/.test(error.message) ? 'нужно войти на crm2.skyeng.ru' : error.message;
            if (more) render(); // то, что успели проверить
            if (more) notify(`Не удалось загрузить ещё: ${text}`, 'error');
            else $('gcrm-result').innerHTML = cxEmpty(`Не удалось загрузить: ${text}`, 'bad');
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
        state.auto = false;
        render();
    });
    $('gcrm-result').addEventListener('click', (event) => {
        const button = event.target.closest('[data-copy]');
        if (button) cxCopy(state.items[button.dataset.copy].comment, 'Комментарий скопирован');
    });
    $('gcrm-user-id').addEventListener('input', () => {
        const clean = $('gcrm-user-id').value.replace(/\D/g, '');
        if (clean !== $('gcrm-user-id').value) $('gcrm-user-id').value = clean;
    });
    const START = 'Введите ID или возьмите его из открытого чата';
    $('gcrm-result').innerHTML = cxEmpty(START);
    $('gcrm-user-id').addEventListener('cx-cleared', () => {
        guard.cancel();
        Object.assign(state, { id: '', items: [], loadedAt: 0 });
        $('gcrm-filter').replaceChildren();
        $('gcrm-foot').hidden = true;
        $('gcrm-result').innerHTML = cxEmpty(START);
    });

    window.getbutCRMCommentsButtonPress = () => {
        if (!cxToggle('AF_CRMComments')) return;
        cxAutofill($('gcrm-user-id'), cxChatUser().id);
        const id = $('gcrm-user-id').value;
        // Клиент сменился или данные устарели
        if (id && (id !== state.id || Date.now() - state.loadedAt > FRESH)) load(false);
    };
})();
