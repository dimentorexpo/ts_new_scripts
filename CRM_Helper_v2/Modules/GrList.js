/**
 * GrList.js — «Состав группы»: по ID группы показывает преподавателя
 * и учеников (ID, услуга, имя). Клик по ID открывает карточку в CRM, правый клик — копирует ID.
 * Окно открывается кнопкой «Список гр.» из «Ссылок и инструментов» (Link.js).
 */

/** Показать/скрыть окно (вызывается из Link.js — имя менять нельзя). */
function getGrListDataButtonPress() {
    if (crmToggleWindow('AF_GrList')) document.getElementById('idgrouptolist').focus();
}

(function () {
    'use strict';

    const html = `
        ${crmWinHeader({ icon: '👥', title: 'Состав группы', closeId: 'hideList' })}
        <div class="crm-body">
            <div class="crm-input-group">
                <input class="crm-input crm-mono" id="idgrouptolist" placeholder="ID группы" autocomplete="off" inputmode="numeric">
                <button type="button" class="crm-btn crm-btn-primary" id="getidgrouptolist">Показать</button>
            </div>
            <div id="grlistinfo" style="margin-top:10px"></div>
        </div>`;

    createWindowCRM('AF_GrList', 'winTopGrList', 'winLeftGrList', html);
    document.getElementById('AF_GrList').style.width = '460px';
    hideWindowOnDoubleClick('AF_GrList');

    const input = document.getElementById('idgrouptolist');
    const output = document.getElementById('grlistinfo');
    const loadBtn = document.getElementById('getidgrouptolist');

    input.addEventListener('input', () => onlyNumbers(input));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') loadGroup(); });
    loadBtn.addEventListener('click', loadGroup);

    document.getElementById('hideList').addEventListener('click', () => {
        crmHideWindow(document.getElementById('AF_GrList')); // список остаётся до нового поиска
    });

    /** Строка участника: номер, ID (ссылка), услуга, имя. */
    function rowHtml(num, userId, serviceId, role) {
        return `
            <div class="gr-row" data-user="${crmEsc(userId)}">
                <span class="gr-num">${num}</span>
                <a class="crm-link crm-mono" href="https://crm2.skyeng.ru/persons/${encodeURIComponent(userId)}" target="_blank" rel="noopener" data-open="${crmEsc(userId)}" title="Открыть в CRM. Правый клик — скопировать ID">${crmEsc(userId)}</a>
                ${role ? `<span class="crm-pill" data-tone="info">${role}</span>` : ''}
                ${serviceId ? `<span class="crm-pill" title="ID услуги">услуга ${crmEsc(serviceId)}</span>` : ''}
                <span class="gr-name"></span>
            </div>`;
    }

    // Правый клик по ID — копирование (левый открывает карточку: это обычная ссылка).
    output.addEventListener('contextmenu', async (e) => {
        const link = e.target.closest('[data-open]');
        if (!link) return;
        e.preventDefault();
        if (await crmCopy(link.dataset.open)) crmToast(`ID ${link.dataset.open} скопирован`, 'success', { duration: 1800 });
        else crmToast('Не удалось скопировать ID', 'error');
    });

    let shown = { students: [], ids: [] }; // ID учеников и всех участников на экране, без повторов

    output.addEventListener('click', async (e) => {
        if (e.target.closest('[data-retry]')) { fillNames(requestSeq); return; }
        if (!e.target.closest('[data-copy-students]')) return;
        if (await crmCopy(shown.students.join(','))) crmToast(`Скопировано ID учеников: ${shown.students.length}`, 'success', { duration: 2000 });
        else crmToast('Не удалось скопировать ID', 'error');
    });

    let requestSeq = 0;

    function errorText(e) {
        if (e.status === 404) return 'Группа с таким ID не найдена.';
        if (e.status === 401 || e.status === 403 || /не JSON/.test(e.message)) return 'Войдите в LGS (learning-groups-storage.skyeng.ru) и повторите.';
        return `Не удалось загрузить группу: ${e.message}. Повторите попытку.`;
    }

    async function loadGroup() {
        const groupId = input.value.trim();
        if (!groupId) {
            input.classList.add('is-invalid');
            input.focus();
            return;
        }
        input.classList.remove('is-invalid');

        const seq = ++requestSeq;
        crmSetBusy(loadBtn, true);
        output.innerHTML = '<div class="crm-loading"><span class="crm-spinner"></span>Загружаю состав группы…</div>';

        try {
            const res = await crmRequestJson(
                `https://learning-groups-storage-api.skyeng.ru/api/v1/groupParticipants/getParticipants/${encodeURIComponent(groupId)}`,
                { method: 'GET' }
            );
            if (seq !== requestSeq) return;

            const students = (res && res.data && res.data.students) || [];
            const teachers = (res && res.data && res.data.teachers) || [];

            if (!students.length && !teachers.length) {
                output.innerHTML = '<div class="crm-empty">В группе нет участников. Проверьте ID группы.</div>';
                return;
            }

            const unique = (list) => [...new Set(list.map((p) => String(p.userId)))];
            shown = { students: unique(students), ids: unique([...teachers, ...students]) };
            const groupUrl = `https://learning-groups-storage.skyeng.ru/group/${encodeURIComponent(groupId)}?cp=(section:participants)`;

            output.innerHTML =
                `<div class="crm-row" style="margin-bottom:8px">
                    <span class="crm-hint">Группа ${crmEsc(groupId)} · учеников: ${shown.students.length}</span>
                    <span class="crm-grow"></span>
                    <a class="crm-link" href="${crmEsc(groupUrl)}" target="_blank" rel="noopener">Открыть в LGS</a>
                    ${shown.students.length ? `<button type="button" class="crm-btn crm-btn-sm" data-copy-students title="Через запятую — можно вставить в «Тестовый урок»">${crmIcon('copy', 14)} ID учеников</button>` : ''}
                </div>
                <div class="crm-hint is-error crm-hidden" id="grlistnames" style="margin-bottom:8px">Имена не загрузились. <button type="button" class="crm-btn crm-btn-sm" data-retry>Повторить</button></div>` +
                '<div class="crm-table-wrap" style="max-height:480px">' +
                teachers.map((t) => rowHtml('П', t.userId, '', 'преподаватель')).join('') +
                students.map((s, i) => rowHtml(i + 1, s.userId, s.educationServiceId, '')).join('') +
                '</div>';

            await fillNames(seq);
        } catch (e) {
            if (seq !== requestSeq) return;
            output.innerHTML = `<div class="crm-empty is-error">${crmEsc(errorText(e))}</div>`;
        } finally {
            if (seq === requestSeq) crmSetBusy(loadBtn, false);
        }
    }

    function setName(id, text, known) {
        output.querySelectorAll(`.gr-row[data-user="${CSS.escape(id)}"] .gr-name`).forEach((el) => {
            el.textContent = text;
            el.title = known ? text : '';
            el.classList.toggle('is-muted', !known);
            el.style.opacity = known ? '' : '.6';
        });
    }

    /**
     * Подставляет имена по ID. Если сервис вернул их без ID, сопоставляем по порядку, но только когда
     * имён ровно столько, сколько мы спросили: иначе имя досталось бы чужому ID.
     */
    async function fillNames(seq) {
        const { ids } = shown;
        const failed = document.getElementById('grlistnames');
        failed.classList.add('crm-hidden');
        ids.forEach((id) => setName(id, 'загрузка…', false));
        try {
            const res = await crmRequestJson('https://learning-groups-storage-api.skyeng.ru/api/v1/userInfo/findByIds', {
                method: 'POST',
                headers: { accept: 'application/json, text/plain, */*', 'content-type': 'application/json; charset=UTF-8' },
                body: JSON.stringify({ ids: ids.map(Number) }),
                credentials: 'include'
            });
            if (seq !== requestSeq) return;

            const list = Array.isArray(res && res.data) ? res.data : [];
            const names = new Map();
            list.forEach((info, i) => {
                const name = info && info.name ? `${info.name.first || ''} ${info.name.last || ''}`.trim() : '';
                const id = (info && (info.id ?? info.userId)) ?? (list.length === ids.length ? ids[i] : null);
                if (name && id !== null) names.set(String(id), name);
            });
            ids.forEach((id) => setName(id, names.get(id) || 'имя не определено', names.has(id)));
        } catch (e) {
            if (seq !== requestSeq) return;
            console.warn('[GrList] имена не загружены:', e.message);
            ids.forEach((id) => setName(id, '', false));
            failed.classList.remove('crm-hidden');
        }
    }
})();
