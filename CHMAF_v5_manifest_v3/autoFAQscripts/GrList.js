// ============================================================
// ChMAF — Состав группы: преподаватель и ученики по ID группы
// ============================================================
(function () {
    'use strict';

    const API = 'https://learning-groups-storage-api.skyeng.ru/api/v1';

    // Ключи позиции разные: один общий ключ когда-то заставлял окно прыгать
    createWindow('AF_GrList', 'winTopGrList', 'winLeftGrList', `
        <div class="cx" style="--w:480px">
            ${cxHead('users', 'Состав группы <span class="cx-m" id="ngu-total"></span>', [['ngu-lgs', 'open', 'Открыть группу в админке LGS'], ['ngu-copy-all', 'copy', 'Скопировать ID учеников из списка']], 'ngu-hide-btn')}
            <div class="cx-r nw">${cxField('users', 'id="ngu-input-id" inputmode="numeric" placeholder="ID группы"')}<button type="button" class="cx-b p" id="ngu-get-btn">Найти</button></div>
            <div class="cx-r" id="ngu-search-row" hidden>${cxField('search', 'id="ngu-search" placeholder="Имя, ID ученика или услуги"')}</div>
            <div class="cx-r" id="ngu-note" hidden></div>
            <div id="ngu-teachers" class="cx-li"></div>
            <div id="ngu-results" class="cx-li cx-scroll" style="--mh:min(420px, 50vh)"></div>
        </div>`);
    hideWindowOnDoubleClick('AF_GrList');
    hideWindowOnClick('AF_GrList', 'ngu-hide-btn');

    const $ = (id) => document.getElementById(`ngu-${id}`);
    const guard = cxGuard();
    let students = [];
    let loadedGroup = '';
    let isCurrent = () => false; // не начали ли искать другую группу

    /** Ответ сервера групп. Отказ и форма входа — это ошибка, а не пустая группа. */
    async function request(path, requestOptions = { method: 'GET' }) {
        const { fetchansver } = await chmafBgOk({ action: 'getFetchRequest', fetchURL: `${API}${path}`, requestOptions });
        const answer = cxParse(fetchansver, 'learning-groups-storage.skyeng.ru');
        cxRefusal(answer);
        return answer;
    }

    // Берём дату из строки как есть: через new Date() часовой пояс мог сдвинуть день
    const day = (value) => String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/)?.slice(1).reverse().join('.') || '';

    const row = (who, name, id, extra = '') => `<div class="cx-row">${cxWho(who)}<span class="cx-g"><span>${chmafEsc(name)}</span>${extra ? `<br><span class="cx-m cx-sm">${extra}</span>` : ''}</span>
        <button type="button" class="cx-b s" data-copy="${chmafEsc(id)}" title="Скопировать ID">${cxIcon('copy')}${chmafEsc(id)}</button>
        <button type="button" class="cx-sq cx-mini" data-open="${chmafEsc(id)}" title="Открыть в CRM" aria-label="Открыть в CRM">${cxIcon('open')}</button></div>`;

    const shown = () => {
        const query = $('search').value.trim().toLowerCase();
        return students.filter((s) => !query || `${s.name} ${s.id} ${s.service}`.toLowerCase().includes(query));
    };

    function render() {
        const list = shown();
        $('results').innerHTML = list.length
            ? list.map((s) => row('student', s.name || 'Имя не найдено', s.id, [s.service && `услуга <button type="button" data-copy="${chmafEsc(s.service)}" title="Скопировать ID услуги" style="all:unset;cursor:pointer;color:#a9c0ff">${chmafEsc(s.service)}</button>`, s.start && `учится с ${s.start}`].filter(Boolean).join(' · '))).join('')
            : cxEmpty(students.length ? 'Никого не нашлось' : 'В группе нет учеников');
    }

    /** Имена приходят отдельным запросом. Не ответил — показываем список без них и предлагаем повторить. */
    async function loadNames() {
        const isMine = isCurrent;
        const list = students;
        let failed = false;
        if (list.length) {
            try {
                const found = await request('/userInfo/findByIds', {
                    method: 'POST',
                    headers: { accept: 'application/json, text/plain, */*', 'content-type': 'application/json; charset=UTF-8' },
                    body: JSON.stringify({ ids: list.map((s) => Number(s.id)) })
                });
                const names = new Map((found.data || []).map((u) => [String(u.id), `${u.name?.first || ''} ${u.name?.last || ''}`.trim()]));
                list.forEach((s) => { s.name = names.get(s.id) || ''; });
            } catch (error) {
                console.warn('[Состав группы] Имена не загрузились:', error);
                failed = true;
            }
        }
        if (!isMine()) return;
        $('note').hidden = !failed;
        $('note').innerHTML = failed ? `<span class="cx-m cx-g">Имена не загрузились: сервис не ответил</span><button type="button" class="cx-b s" data-names>${cxIcon('refresh')}Повторить</button>` : '';
    }

    async function load() {
        const groupId = $('input-id').value.trim();
        const isMine = isCurrent = guard.next();
        students = [];
        loadedGroup = '';
        $('note').hidden = true;
        $('total').textContent = '';
        $('search').value = '';
        $('search-row').hidden = true;
        $('teachers').replaceChildren();
        if (!/^\d+$/.test(groupId)) {
            $('results').innerHTML = cxEmpty('Введите числовой ID группы', 'bad');
            return;
        }
        $('results').innerHTML = chmafSkeletons(5, { dot: true });
        try {
            const group = await request(`/groupParticipants/getParticipants/${groupId}`);
            if (!isMine()) return;
            if (!group.data) throw new Error('непонятный ответ сервера');
            const list = group.data.students || [];
            const teachers = (group.data.teachers || group.teachers || []).map((t) => String(t.userId)).filter(Boolean);

            students = list.map((s) => ({ id: String(s.userId), name: '', service: s.educationServiceId || '', start: day(s.learningStartDate) }));
            loadedGroup = groupId;
            await loadNames();
            if (!isMine()) return;
            $('total').textContent = `· ${students.length}`;
            $('search-row').hidden = students.length < 6;
            $('teachers').innerHTML = teachers.map((id) => row('teacher', 'Преподаватель', id)).join('');
            render();
            teachers.forEach((id, i) => cxPerson(id).then((p) => {
                if (isMine() && p.name) $('teachers').children[i].querySelector('.cx-g > span').textContent = p.name;
            }).catch(() => { /* останется «Преподаватель» и ID */ }));
        } catch (error) {
            if (!isMine()) return;
            console.error('[Состав группы]', error);
            $('results').innerHTML = cxEmpty(`Не удалось загрузить: ${error.message}`, 'bad');
        }
    }

    $('get-btn').addEventListener('click', load);
    $('input-id').addEventListener('input', () => {
        const clean = $('input-id').value.replace(/\D/g, '');
        if (clean !== $('input-id').value) $('input-id').value = clean;
    });
    $('lgs').addEventListener('click', () => {
        const id = loadedGroup || $('input-id').value;
        window.open(`https://learning-groups-storage.skyeng.ru/${id ? `group/${id}?cp=(section:participants)` : ''}`, '_blank', 'noopener');
    });
    $('input-id').addEventListener('keydown', (event) => { if (event.key === 'Enter') load(); });
    $('search').addEventListener('input', render);
    $('copy-all').addEventListener('click', () => {
        const list = shown();
        if (list.length) cxCopy(list.map((s) => s.id).join(', '), `Скопировано ID: ${list.length}`);
        else if (students.length) notify('В списке никого нет: измените поиск', 'info');
        else notify('Сначала найдите группу', 'info');
    });
    document.getElementById('AF_GrList').addEventListener('click', (event) => {
        const again = event.target.closest('[data-names]');
        if (again) {
            again.disabled = true;
            const isMine = isCurrent;
            loadNames().then(() => { if (isMine()) render(); });
            return;
        }
        const { copy, open } = event.target.closest('button')?.dataset || {};
        if (copy) cxCopy(copy, 'ID скопирован');
        if (open) window.open(`https://crm2.skyeng.ru/persons/${encodeURIComponent(open)}`, '_blank', 'noopener');
    });
    $('results').innerHTML = cxEmpty('Введите ID группы');

    // Клик по кнопке в «Ссылках» обрабатывает Link_Hybrid.js
    window.getGrListDataButtonPress = () => { if (cxToggle('AF_GrList')) $('input-id').focus(); };
    /** Открыть состав группы из другого окна (Расписание, Статус уроков). */
    window.cxOpenGroup = (groupId) => {
        document.getElementById('AF_GrList').style.display = 'block';
        $('input-id').value = String(groupId);
        load();
    };
})();
