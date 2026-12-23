/**
 * LessonStatus.js — «Статусы уроков»: уроки преподавателя за период
 * (по московскому времени) с отметками статусов, комментариями и удалениями.
 * Клик по ID ученика — карточка в CRM, правый клик — копирование.
 */
(function () {
    'use strict';

    const html = `
        ${crmWinHeader({
            icon: '🎓',
            title: 'Статусы уроков',
            tools: crmToolButton('clearlessonstatus', crmIcon('clear', 15), 'Очистить фильтры и результаты'),
            closeId: 'hideMeLessonStatus'
        })}
        <div class="crm-body">
            <div class="crm-row is-wrap">
                <button type="button" class="crm-icon-btn is-boxed" id="prevDay" title="Сдвинуть период на день назад" aria-label="День назад">${crmIcon('back', 15)}</button>
                <input class="crm-input" type="date" id="dateFromLS" style="width:142px" title="С (МСК)">
                <span class="crm-label">—</span>
                <input class="crm-input" type="date" id="dateToLS" style="width:142px" title="По (МСК, включительно)">
                <button type="button" class="crm-icon-btn is-boxed" id="nextDay" title="Сдвинуть период на день вперёд" aria-label="День вперёд">${crmIcon('next', 15)}</button>
                <input class="crm-input crm-mono" id="idteacherforsearch" placeholder="ID преподавателя" autocomplete="off" inputmode="numeric" style="width:150px">
                <input class="crm-input crm-mono" id="idstudentforsearch" placeholder="ID ученика (необяз.)" autocomplete="off" inputmode="numeric" style="width:160px">
                <button type="button" class="crm-btn crm-btn-primary" id="startlookstatus" style="margin-left:auto">Показать уроки</button>
            </div>
            <div id="statustable" style="margin-top:12px">
                <div class="crm-empty">Укажите период и ID преподавателя.</div>
            </div>
        </div>`;

    createWindowCRM('AF_LessonStatus', 'winTopLessonStatus', 'winLeftLessonStatus', html);
    const win = document.getElementById('AF_LessonStatus');
    win.style.width = '1080px';
    hideWindowOnDoubleClick('AF_LessonStatus');
    hideWindowOnClick('AF_LessonStatus', 'hideMeLessonStatus');

    const $ = (id) => document.getElementById(id);
    const out = $('statustable');

    const EMPTY_HTML = '<div class="crm-empty">Укажите период и ID преподавателя.</div>';
    const DAY_MS = 24 * 3600 * 1000;
    const MSK_MS = 3 * 3600 * 1000;

    /** «ГГГГ-ММ-ДД» по Москве: уроки в таблице тоже по московскому времени. */
    const mskDate = (ms) => new Date(ms + MSK_MS).toISOString().slice(0, 10);

    let searchSeq = 0;      // показываем ответ только на последний запрос
    let searched = false;   // таблица уже показана — стрелки дня обновляют её
    let shiftTimer = 0;
    const auto = { teacher: '', student: '' }; // ID, которые подставили сами из открытой карточки

    function clearResults() {
        searchSeq++;
        searched = false;
        clearTimeout(shiftTimer);
        out.innerHTML = EMPTY_HTML;
    }

    function resetForm() {
        $('dateFromLS').value = mskDate(Date.now() - DAY_MS);
        $('dateToLS').value = mskDate(Date.now());
        $('idteacherforsearch').value = auto.teacher = '';
        $('idstudentforsearch').value = auto.student = '';
        $('idteacherforsearch').classList.remove('is-invalid');
        clearResults();
    }

    function shiftDates(days) {
        ['dateFromLS', 'dateToLS'].forEach((id) => {
            const input = $(id);
            if (input.value) input.value = new Date(Date.parse(`${input.value}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
        });
        if (!searched) return;
        clearTimeout(shiftTimer);
        shiftTimer = setTimeout(search, 300); // несколько нажатий подряд — один запрос
    }

    /** ID из открытой карточки. Введённое вручную не трогаем, прежнюю подстановку заменяем. */
    function fillFromPage() {
        const id = crmPersonIdFromUrl();
        const roles = [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().toLowerCase());
        const page = {
            teacher: id && (roles.includes('преподаватель') || document.querySelector('div[data-qa="is-teacher-badge"]')) ? id : '',
            student: id && roles.includes('ученик') ? id : ''
        };
        if (!page.teacher && !page.student) return;
        let changed = false;
        for (const [kind, field] of [['teacher', 'idteacherforsearch'], ['student', 'idstudentforsearch']]) {
            const input = $(field);
            if (input.value && input.value !== auto[kind]) continue; // ввели вручную
            // На карточке ученика преподавателя не стираем: по нему и ищут уроки этого ученика
            const value = page[kind] || (kind === 'teacher' ? input.value : '');
            if (input.value !== value) { input.value = value; changed = true; }
            auto[kind] = value;
        }
        if (changed) clearResults(); // таблица была про других
    }

    /** Дата из поля (как московская) → строка UTC «ДД-ММ-ГГГГ ЧЧ:мм:сс» для API. */
    function toApiDate(value, endOfDay) {
        const [y, m, d] = value.split('-').map(Number);
        const utc = new Date(Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0) - MSK_MS);
        const p = (n) => String(n).padStart(2, '0');
        return `${p(utc.getUTCDate())}-${p(utc.getUTCMonth() + 1)}-${utc.getUTCFullYear()} ${p(utc.getUTCHours())}:${p(utc.getUTCMinutes())}:${p(utc.getUTCSeconds())}`;
    }

    const fmt = (s, short) => {
        if (!s) return '—';
        const text = new Date(s).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' });
        return short ? text.slice(0, 17) : text;
    };

    /* Статусы timetable. Названия — как в календаре уроков; незнакомый статус показываем как есть. */
    const BY = { student: 'учеником', teacher: 'преподавателем' };
    const FIXED_STATUS = {
        success: ['Прошёл', 'ok'],
        moved: ['Перенесён', ''],
        canceled: ['Отменён', 'warn'],
        canceled_not_paid: ['Отменён, не оплачен', 'warn'],
        canceled_not_marked: ['Отменён, не отмечен', 'warn'],
        did_not_get_through_student: ['Не дозвонились ученику', 'bad']
    };
    const STATUS_VERBS = { moved: ['Перенесён', ''], canceled: ['Отменён', 'warn'], missed: ['Пропущен', 'bad'], failed: ['Сорван', 'bad'] };

    /** Статус → [название, цвет плашки]. */
    function statusView(raw) {
        const key = String(raw).trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^cancelled/, 'canceled');
        if (Object.prototype.hasOwnProperty.call(FIXED_STATUS, key)) return FIXED_STATUS[key];
        const m = /^(moved|canceled|missed|failed)_by_(student|teacher)$/.exec(key);
        return m ? [`${STATUS_VERBS[m[1]][0]} ${BY[m[2]]}`, STATUS_VERBS[m[1]][1]] : [String(raw), ''];
    }

    async function search() {
        clearTimeout(shiftTimer);
        const teacherId = $('idteacherforsearch').value.replace(/\D/g, '');
        const studentFilter = $('idstudentforsearch').value.replace(/\D/g, '');
        const from = $('dateFromLS').value;
        const to = $('dateToLS').value;

        $('idteacherforsearch').classList.toggle('is-invalid', !teacherId);
        if (!teacherId) { $('idteacherforsearch').focus(); return; }
        if (!from || !to || from > to) {
            crmToast('Проверьте период: дата «с» не может быть позже даты «по»', 'warning');
            return;
        }

        const seq = ++searchSeq;
        out.innerHTML = '<div class="crm-loading"><span class="crm-spinner"></span>Загружаю уроки…</div>';

        try {
            const body = new URLSearchParams({
                from: toApiDate(from, false),
                to: toApiDate(to, true),
                offset: '0',
                'filters[teacherIds][]': teacherId,
                callback: 'getJSONP'
            }).toString();

            const data = await crmRequestJson('https://timetable.skyeng.ru/api/teachers/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body,
                credentials: 'include'
            });
            if (seq !== searchSeq) return; // уже ищут другое
            searched = true;

            const classes = (data?.[0]?.result?.[0]?.classes || [])
                .filter((l) => l.studentId && (!studentFilter || String(l.studentId) === studentFilter))
                .sort((a, b) => (Date.parse(b.startAt) || 0) - (Date.parse(a.startAt) || 0)); // свежие сверху
            const removed = classes.filter((l) => l.removedAt).length;

            if (!classes.length) {
                out.innerHTML = `<div class="crm-empty">${studentFilter ? 'У этого ученика нет уроков с преподавателем за период.' : 'За период уроков не найдено.'}</div>`;
                return;
            }

            const rows = classes.map((l) => {
                const status = l.classStatus?.status;
                const [label, tone] = status ? statusView(status) : ['', ''];
                return `<tr${l.removedAt ? ' style="opacity:.55"' : ''}>
                    <td><a class="crm-link crm-mono" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(l.studentId)}" target="_blank" rel="noopener" data-id="${crmEsc(l.studentId)}" title="Открыть в CRM. Правый клик — скопировать">${crmEsc(l.studentId)}</a></td>
                    <td class="is-nowrap">${crmEsc(fmt(l.startAt, true))}</td>
                    <td class="is-nowrap">${l.removedAt ? '<span class="crm-pill" title="Урок удалён из расписания">Удалён</span> ' : ''}${status ? `<span class="crm-pill" data-tone="${tone}" title="${crmEsc(status)}">${crmEsc(label)}</span>` : l.removedAt ? '' : '<span class="is-muted">—</span>'}</td>
                    <td class="is-muted is-nowrap">${crmEsc(fmt(l.classStatus?.createdAt))}</td>
                    <td class="crm-mono is-muted">${crmEsc(l.classStatus?.createdByUserId || '—')}</td>
                    <td class="is-muted">${crmEsc(l.type || '—')}</td>
                    <td class="is-wrap">${crmEsc(l.classStatus?.comment || '—')}</td>
                    <td class="is-muted is-nowrap">${crmEsc(fmt(l.removedAt))}</td>
                </tr>`;
            }).join('');

            out.innerHTML = `
                <div class="crm-hint" style="margin-bottom:6px">Найдено уроков: ${classes.length}${removed ? `, из них удалено: ${removed}` : ''}</div>
                <div class="crm-table-wrap">
                    <table class="crm-table">
                        <thead><tr><th>Ученик</th><th>Урок, МСК</th><th>Статус</th><th>Отмечен</th><th>Кем</th><th>Тип</th><th>Комментарий</th><th>Удалён</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>`;
        } catch (e) {
            if (seq !== searchSeq) return;
            const login = e.status === 401 || e.status === 403 || /не JSON/.test(e.message);
            out.innerHTML = `<div class="crm-empty is-error">${login ? 'Войдите в timetable.skyeng.ru и повторите поиск.' : `Не удалось получить уроки: ${crmEsc(e.message)}. Повторите попытку.`}</div>`;
        }
    }

    out.addEventListener('contextmenu', async (e) => {
        const link = e.target.closest('[data-id]');
        if (!link) return;
        e.preventDefault();
        if (await crmCopy(link.dataset.id)) crmToast(`ID ${link.dataset.id} скопирован`, 'success', { duration: 1800 });
        else crmToast('Не удалось скопировать ID', 'error');
    });

    ['idteacherforsearch', 'idstudentforsearch'].forEach((id) => {
        $(id).addEventListener('input', (e) => onlyNumbers(e.target));
        $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    });

    $('prevDay').onclick = () => shiftDates(-1);
    $('nextDay').onclick = () => shiftDates(1);
    $('clearlessonstatus').onclick = resetForm;
    $('startlookstatus').onclick = search;

    resetForm();
    $('butLessonInfoCRM').onclick = () => { if (crmToggleWindow(win)) fillFromPage(); };
})();
