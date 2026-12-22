// ============================================================
// ChMAF — Статус уроков преподавателя за день или период
// ============================================================
(function () {
    'use strict';

    const API = 'https://timetable.skyeng.ru/api/teachers/search';
    const MSK = 'Europe/Moscow';
    let guard = null;
    let lessons = null;   // последняя загрузка: из неё без запроса работают фильтры
    let filter = '';      // выбранный статус

    const $ = (id) => document.getElementById(`gls-${id}`);
    const dayValue = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const msk = (value, options) => new Date(value).toLocaleString('ru-RU', { timeZone: MSK, ...options });
    const stamp = (value) => (value ? msk(value, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');

    /** Граница дня по Москве в формате API: «ДД-ММ-ГГГГ чч:мм:сс» по UTC. */
    function apiDate(day, endOfDay) {
        const iso = new Date(`${day}T${endOfDay ? '23:59:59' : '00:00:00'}+03:00`).toISOString();
        return `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)} ${iso.slice(11, 19)}`;
    }

    function statusOf(item) {
        const code = item.classStatus?.status;
        if (item.removedAt && !code) return ['gone', 'Удалён'];
        if (CX_LESSON_STATUS[code]) return CX_LESSON_STATUS[code];
        if (code) return ['none', code];
        const start = new Date(item.startAt).getTime();
        const end = item.endAt ? new Date(item.endAt).getTime() : start + 50 * 60 * 1000;
        if (Date.now() < start) return ['plan', 'Запланирован'];
        return Date.now() <= end ? ['live', 'Идёт сейчас'] : ['none', 'Нет статуса'];
    }

    const message = (text, tone) => { $('totals').replaceChildren(); $('content').innerHTML = cxEmpty(text, tone); };
    const START = 'Введите ID преподавателя. Если открыт чат, ID подставится сам';

    function render() {
        if (!lessons) return;
        const student = $('student-id').value.trim();
        const list = lessons.filter((l) => !student || l.id === student || l.groupId === student);
        const counts = new Map();
        for (const l of list) counts.set(l.status, { tone: l.tone, n: (counts.get(l.status)?.n || 0) + 1 });
        if (filter && !counts.has(filter)) filter = '';
        const groups = list.filter((l) => l.groupId).length;
        $('totals').innerHTML = [...counts].sort((a, b) => b[1].n - a[1].n).map(([label, c]) =>
            `<button type="button" class="cx-t cx-tb cx-ls s-${c.tone}" data-status="${chmafEsc(label)}" aria-pressed="${filter === label}">${chmafEsc(label)} ${c.n}</button>`).join('') +
            (groups ? `<span class="cx-t">Групповых ${groups}</span>` : '');

        const shown = list.filter((l) => !filter || l.status === filter);
        if (!shown.length) {
            $('content').innerHTML = cxEmpty(student ? `Уроков с ID ${student} за этот период нет` : 'Уроков нет');
            return;
        }
        let day = '';
        const many = $('date-from').value !== $('date-to').value;
        $('content').innerHTML = shown.map((l) => {
            const title = msk(l.item.startAt, { weekday: 'long', day: 'numeric', month: 'long' });
            const head = many && title !== day ? `<b style="padding:8px 2px 2px">${title}</b>` : '';
            day = title;
            const s = l.item.classStatus;
            const facts = [
                l.item.type === 'regular' ? 'регулярный' : l.item.type === 'single' ? 'разовый' : l.item.type,
                s?.createdAt && `отметили ${stamp(s.createdAt)}`, s?.createdByUserId && `кто: ${s.createdByUserId}`,
                l.item.removedAt && `удалили ${stamp(l.item.removedAt)}`
            ].filter(Boolean).join(' · ');
            const id = l.groupId || l.id;
            return `${head}<div class="cx-row" style="align-items:flex-start">
                <b style="font-variant-numeric:tabular-nums">${msk(l.item.startAt, { hour: '2-digit', minute: '2-digit' })}</b>
                ${l.groupId ? cxIcon('users') : cxWho('student')}
                <span class="cx-g"><span>${chmafEsc(l.name)}</span><br><span class="cx-m cx-sm">${chmafEsc(facts)}</span>
                    ${s?.comment ? `<br><span class="cx-sm" style="overflow-wrap:anywhere">${chmafEsc(s.comment)}</span>` : ''}</span>
                <span class="cx-t cx-ls s-${l.tone}">${chmafEsc(l.status)}</span>
                ${id ? `<button type="button" class="cx-sq cx-mini" data-copy="${chmafEsc(id)}" title="Скопировать ID ${chmafEsc(id)}" aria-label="Скопировать ID">${cxIcon('copy')}</button>
                <button type="button" class="cx-sq cx-mini" data-${l.groupId ? 'group' : 'open'}="${chmafEsc(id)}" title="${l.groupId ? 'Состав группы' : 'Открыть в CRM'}" aria-label="Открыть">${cxIcon('open')}</button>` : ''}
            </div>`;
        }).join('');
    }

    async function load() {
        const teacher = $('teacher-id').value.trim();
        const [from, to] = [$('date-from').value, $('date-to').value];
        const isMine = guard.next();
        lessons = null;
        if (!/^\d+$/.test(teacher)) return message('Введите числовой ID преподавателя', 'bad');
        if (!from || !to || from > to) return message('Проверьте даты: начало не может быть позже конца', 'bad');

        $('totals').replaceChildren();
        $('content').innerHTML = chmafSkeletons(5);
        const body = new URLSearchParams({ from: apiDate(from, false), to: apiDate(to, true), offset: '0' });
        body.append('filters[teacherIds][]', teacher);
        body.append('callback', 'getJSONP');
        try {
            const response = await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: API,
                requestOptions: { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString(), credentials: 'include' }
            });
            if (!isMine()) return; // уже другой день или преподаватель
            const classes = JSON.parse(response.fetchansver)?.[0]?.result?.[0]?.classes;
            if (!classes?.length) return message('Уроков за этот период нет');
            lessons = classes.map((item) => {
                const groupId = item.groupId ? String(item.groupId) : '';
                const id = String(item.studentId || '');
                const person = [item.student?.user?.name, item.student?.user?.surname].filter(Boolean).join(' ');
                const [tone, status] = statusOf(item);
                return { item, id, groupId, tone, status, name: groupId ? `${item.group?.name || 'Группа'} · ${groupId}` : id ? `${person || 'Ученик'} · ${id}` : 'Без ученика' };
            }).sort((a, b) => new Date(a.item.startAt) - new Date(b.item.startAt));
            filter = '';
            render();
        } catch (error) {
            if (!isMine()) return;
            console.error('[LessonStatus]', error);
            message(`Не удалось загрузить: ${error.message}`, 'bad');
        }
    }

    function shift(days) {
        for (const id of ['date-from', 'date-to']) {
            const d = new Date(`${$(id).value || dayValue(new Date())}T00:00:00`);
            d.setDate(d.getDate() + days);
            $(id).value = dayValue(d);
        }
        if ($('teacher-id').value.trim()) load();
    }
    const today = () => { $('date-from').value = $('date-to').value = dayValue(new Date()); };

    function clear() {
        guard.cancel();
        lessons = null;
        today();
        $('teacher-id').value = $('student-id').value = '';
        message(START);
        $('teacher-id').focus();
    }

    function create() {
        createWindow('AF_LessonStatus', 'winTopLessonStatus', 'winLeftLessonStatus', `
            <div class="cx" style="--w:700px">
                ${cxHead('chart', 'Статус уроков', [['gls-clear', 'clear', 'Очистить']], 'gls-hide')}
                <div class="cx-r">
                    <button type="button" class="cx-sq" id="gls-prev-day" title="День назад" aria-label="День назад">${cxIcon('left')}</button>
                    ${cxField('', 'type="date" id="gls-date-from" aria-label="С"')}<span class="cx-m">–</span>${cxField('', 'type="date" id="gls-date-to" aria-label="По"')}
                    <button type="button" class="cx-sq" id="gls-next-day" title="День вперёд" aria-label="День вперёд">${cxIcon('right')}</button>
                    <button type="button" class="cx-b" id="gls-today">Сегодня</button>
                </div>
                <div class="cx-r">
                    ${cxField('alien', 'id="gls-teacher-id" inputmode="numeric" placeholder="ID преподавателя"')}
                    ${cxField('grad', 'id="gls-student-id" inputmode="numeric" placeholder="ID ученика или группы" title="Фильтр по уже загруженным урокам"')}
                    <button type="button" class="cx-b p" id="gls-search">Найти</button>
                </div>
                <div class="cx-r" id="gls-totals"></div>
                <div class="cx-li cx-scroll" id="gls-content" style="--mh:min(440px, 52vh)"></div>
            </div>`);
        guard = cxGuard();
        hideWindowOnDoubleClick('AF_LessonStatus');
        $('hide').addEventListener('click', toggle);
        $('clear').addEventListener('click', clear);
        $('search').addEventListener('click', load);
        $('prev-day').addEventListener('click', () => shift(-1));
        $('next-day').addEventListener('click', () => shift(1));
        $('today').addEventListener('click', () => { today(); if ($('teacher-id').value.trim()) load(); });
        $('teacher-id').addEventListener('keydown', (e) => { if (e.key === 'Enter') load(); });
        $('teacher-id').addEventListener('paste', () => requestAnimationFrame(() => { if ($('teacher-id').value.trim()) load(); }));
        $('student-id').addEventListener('input', render);
        $('totals').addEventListener('click', (e) => {
            const status = e.target.closest('[data-status]')?.dataset.status;
            if (!status) return;
            filter = filter === status ? '' : status;
            render();
        });
        $('content').addEventListener('click', (e) => {
            const { copy, open, group } = e.target.closest('button')?.dataset || {};
            if (copy) cxCopy(copy, 'ID скопирован');
            if (open) window.open(`https://crm2.skyeng.ru/persons/${encodeURIComponent(open)}`, '_blank', 'noopener');
            if (group) window.cxOpenGroup?.(group);
        });
        today();
        message(START);
    }

    function toggle() {
        if (!document.getElementById('AF_LessonStatus')) create();
        const open = cxToggle('AF_LessonStatus');
        if (!open) {
            // Настройка «Не очищать LessonInfo» выключена — при закрытии убираем результат
            if (localStorage.getItem('clearlessoninfo') === '0') { guard.cancel(); lessons = null; message(START); }
            return;
        }
        if (cxAutofill($('teacher-id'), cxChatUser().teacherId)) load();
        else $('teacher-id').focus();
    }
    window.getbutLessonInfoButtonPress = toggle;
})();
