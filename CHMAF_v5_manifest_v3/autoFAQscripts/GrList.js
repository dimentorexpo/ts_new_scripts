// ============================================================
// ChMAF — Состав группы: преподаватель и ученики по ID группы
// ============================================================
(function () {
    'use strict';

    const API = 'https://learning-groups-storage-api.skyeng.ru/api/v1';

    // Ключи позиции разные: один общий ключ когда-то заставлял окно прыгать
    createWindow('AF_GrList', 'winTopGrList', 'winLeftGrList', `
        <div class="cx" style="--w:480px">
            ${cxHead('users', 'Состав группы <span class="cx-m" id="ngu-total"></span>', [['ngu-copy-all', 'copy', 'Скопировать ID всех учеников']], 'ngu-hide-btn')}
            <div class="cx-r nw">${cxField('users', 'id="ngu-input-id" inputmode="numeric" placeholder="ID группы"')}<button type="button" class="cx-b p" id="ngu-get-btn">Найти</button></div>
            <div class="cx-r" id="ngu-search-row" hidden>${cxField('search', 'id="ngu-search" placeholder="Имя, ID ученика или услуги"')}</div>
            <div id="ngu-teachers" class="cx-li"></div>
            <div id="ngu-results" class="cx-li cx-scroll" style="--mh:min(420px, 50vh)"></div>
        </div>`);
    hideWindowOnDoubleClick('AF_GrList');
    hideWindowOnClick('AF_GrList', 'ngu-hide-btn');

    const $ = (id) => document.getElementById(`ngu-${id}`);
    const guard = cxGuard();
    let students = [];

    const request = async (path, requestOptions = { method: 'GET' }) =>
        JSON.parse((await chmafBgOk({ action: 'getFetchRequest', fetchURL: `${API}${path}`, requestOptions })).fetchansver);

    // Берём дату из строки как есть: через new Date() часовой пояс мог сдвинуть день
    const day = (value) => String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/)?.slice(1).reverse().join('.') || '';

    const row = (who, name, id, extra = '') => `<div class="cx-row">${cxWho(who)}<span class="cx-g"><span>${chmafEsc(name)}</span>${extra ? `<br><span class="cx-m cx-sm">${extra}</span>` : ''}</span>
        <button type="button" class="cx-b s" data-copy="${chmafEsc(id)}" title="Скопировать ID">${cxIcon('copy')}${chmafEsc(id)}</button>
        <button type="button" class="cx-sq cx-mini" data-open="${chmafEsc(id)}" title="Открыть в CRM" aria-label="Открыть в CRM">${cxIcon('open')}</button></div>`;

    function render() {
        const query = $('search').value.trim().toLowerCase();
        const list = students.filter((s) => !query || `${s.name} ${s.id} ${s.service}`.toLowerCase().includes(query));
        $('results').innerHTML = list.length
            ? list.map((s) => row('student', s.name, s.id, [s.service && `услуга ${chmafEsc(s.service)}`, s.start && `учится с ${s.start}`].filter(Boolean).join(' · '))).join('')
            : cxEmpty(students.length ? 'Никого не нашлось' : 'В группе нет учеников или такой группы нет');
    }

    async function load() {
        const groupId = $('input-id').value.trim();
        const isMine = guard.next();
        students = [];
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
            const list = group.data?.students || [];
            const teachers = (group.data?.teachers || group.teachers || []).map((t) => String(t.userId)).filter(Boolean);

            // Имена — отдельным запросом. Не ответил — показываем список без них
            const names = new Map();
            if (list.length) {
                const found = await request('/userInfo/findByIds', {
                    method: 'POST',
                    headers: { accept: 'application/json, text/plain, */*', 'content-type': 'application/json; charset=UTF-8' },
                    body: JSON.stringify({ ids: list.map((s) => s.userId) })
                }).catch((error) => { console.warn('[Состав группы] Имена не загрузились:', error); return {}; });
                (found.data || []).forEach((u) => names.set(String(u.id), `${u.name?.first || ''} ${u.name?.last || ''}`.trim()));
            }
            if (!isMine()) return;
            students = list.map((s) => ({ id: String(s.userId), name: names.get(String(s.userId)) || 'Имя не найдено', service: s.educationServiceId || '', start: day(s.learningStartDate) }));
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
    $('input-id').addEventListener('keydown', (event) => { if (event.key === 'Enter') load(); });
    $('search').addEventListener('input', render);
    $('copy-all').addEventListener('click', () => {
        if (students.length) cxCopy(students.map((s) => s.id).join(', '), `Скопировано ID: ${students.length}`);
        else notify('Сначала найдите группу', 'info');
    });
    document.getElementById('AF_GrList').addEventListener('click', (event) => {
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
