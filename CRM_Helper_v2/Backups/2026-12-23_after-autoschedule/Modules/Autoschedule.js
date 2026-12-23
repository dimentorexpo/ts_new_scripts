/**
 * Autoschedule.js — «Автоподбор»: для каждой рабочей услуги ученика показывает,
 * доступен ли автоподбор преподавателя, ссылку на него или причину, почему нет.
 * Закрытые услуги проверяются только по кнопке.
 */
(function () {
    'use strict';

    // Услуги, для которых автоподбор не применяется.
    const SKIP_SERVICE_TYPES = new Set(['english_adult_self_study', 'english_adult_not_native_speaker_talks_15min', 'life_adult']);

    const MAX_PARALLEL = 6; // одновременных запросов: услуг бывают десятки

    const html = `
        ${crmWinHeader({
            icon: '🗓️',
            title: 'Автоподбор',
            tools: crmToolButton('clearAutoSchedule', crmIcon('clear', 15), 'Очистить'),
            closeId: 'hideMeAutoSchedule'
        })}
        <div class="crm-body">
            <div class="crm-input-group">
                <input class="crm-input crm-mono" id="studentAPSearch" placeholder="ID ученика" autocomplete="off" inputmode="numeric">
                <button type="button" class="crm-btn crm-btn-primary" id="startlookAPstatus">Проверить</button>
            </div>
            <div id="aptabledata" style="margin-top:12px"><div class="crm-empty">Введите ID ученика — покажу автоподбор по каждой услуге.</div></div>
        </div>`;

    createWindowCRM('AF_Autoschedule', 'winTopAutoSchedule', 'winLeftAutoSchedule', html);
    const win = document.getElementById('AF_Autoschedule');
    win.style.width = '760px';
    hideWindowOnDoubleClick('AF_Autoschedule');

    const input = document.getElementById('studentAPSearch');
    const out = document.getElementById('aptabledata');
    const btn = document.getElementById('startlookAPstatus');
    const EMPTY = '<div class="crm-empty">Введите ID ученика — покажу автоподбор по каждой услуге.</div>';

    /* ---------- Справочник названий услуг (грузим один раз) ---------- */

    let configsPromise = null;

    function loadConfigs() {
        if (!configsPromise) {
            configsPromise = crmRequestJson('https://backend.skyeng.ru/api/products/configurations/', { method: 'GET' })
                .then((res) => new Map((res.data || []).map((d) => [d.serviceTypeKey, d.shortTitle])))
                .catch((e) => {
                    console.warn('[Autoschedule] справочник услуг не загружен:', e.message);
                    configsPromise = null; // попробуем ещё раз в следующий раз
                    return new Map();
                });
        }
        return configsPromise;
    }

    /** Причины бывают строками или объектами — приводим к тексту, служебный номер («17: …») убираем. */
    function formatReasons(reasons) {
        if (!Array.isArray(reasons)) return '';
        return reasons
            .map((r) => (typeof r === 'string' ? r : r?.message || r?.title || r?.code || JSON.stringify(r)))
            .map((text) => String(text).replace(/^\d+:\s*/, ''))
            .join('; ');
    }

    function errorText(e) {
        if (e.status === 401 || e.status === 403 || /не JSON/.test(e.message)) return 'Войдите в CRM заново';
        return e.message;
    }

    /** Закрытая услуга: потеряна или некорректна (как в полосе по ученику). */
    const isClosed = (s) => s.stage === 'lost' || (Array.isArray(s.incorrectnessReason) ? s.incorrectnessReason.length > 0 : !!s.incorrectnessReason);

    /** Ссылка на автоподбор из ответа сервера; принимаем только https. */
    function safeLink(raw) {
        try {
            const url = new URL(String(raw));
            return url.protocol === 'https:' ? url.href : '';
        } catch (_) { return ''; }
    }

    let requestSeq = 0;

    /** Проверяет услуги, не больше MAX_PARALLEL запросов сразу. Результат — как у Promise.allSettled. */
    async function checkServices(items, seq) {
        const results = new Array(items.length);
        let next = 0;
        const worker = async () => {
            while (next < items.length && seq === requestSeq) {
                const i = next++;
                try {
                    const value = await crmRequestJson(`https://teachers-schedule.skyeng.ru/api/education-services/${items[i].id}/auto-schedule/is-available/`, { method: 'GET' });
                    results[i] = { data: value?.data || {} };
                } catch (error) {
                    results[i] = { error };
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL, items.length) }, worker));
        return results;
    }

    function rowsHtml(items, results, names) {
        return items.map((s, i) => {
            const { data, error } = results[i];
            let status;
            let note;
            if (error) {
                status = '<span class="crm-pill">нет ответа</span>';
                note = `<span class="is-muted">${crmEsc(errorText(error))}</span>`;
            } else if (data.isAvailable === true) {
                const link = safeLink(data.linkToTas);
                status = '<span class="crm-pill" data-tone="ok"><span class="crm-dot"></span>Доступен</span>';
                note = link
                    ? `<button type="button" class="crm-btn crm-btn-sm" data-link="${crmEsc(link)}" title="${crmEsc(link)}">${crmIcon('copy', 14)} Скопировать ссылку</button>`
                    : '—';
            } else {
                status = '<span class="crm-pill" data-tone="bad"><span class="crm-dot"></span>Недоступен</span>';
                note = crmEsc(formatReasons(data.reasons) || '—');
            }
            return `<tr${isClosed(s) ? ' style="opacity:.6"' : ''}>
                <td class="crm-mono">${crmEsc(s.id)}</td>
                <td title="${crmEsc(s.serviceTypeKey)}">${crmEsc(names.get(s.serviceTypeKey) || s.serviceTypeKey)}${isClosed(s) ? ' <span class="crm-pill">закрыта</span>' : ''}</td>
                <td>${status}</td>
                <td class="is-wrap">${note}</td>
            </tr>`;
        }).join('');
    }

    let closedServices = []; // закрытые услуги показанного ученика, ещё не проверенные
    let serviceNames = new Map();

    async function check() {
        const studentId = input.value.replace(/\D/g, '');
        input.classList.toggle('is-invalid', studentId.length < 3);
        if (studentId.length < 3) { input.focus(); return; }

        const seq = ++requestSeq;
        closedServices = [];
        out.innerHTML = '<div class="crm-loading"><span class="crm-spinner"></span>Загружаю услуги ученика…</div>';

        try {
            const [services, names] = await Promise.all([
                crmRequestJson(`https://backend.skyeng.ru/api/students/${studentId}/education-services/`, { method: 'GET' }),
                loadConfigs()
            ]);
            if (seq !== requestSeq) return;

            const all = (services.data || []).filter((s) => !SKIP_SERVICE_TYPES.has(s.serviceTypeKey));
            const open = all.filter((s) => !isClosed(s));
            const results = await checkServices(open, seq);
            if (seq !== requestSeq) return;

            closedServices = all.filter(isClosed);
            serviceNames = names;
            const table = `
                <div class="crm-table-wrap">
                    <table class="crm-table">
                        <thead><tr><th>ID услуги</th><th>Услуга</th><th>Автоподбор</th><th>Ссылка или причина</th></tr></thead>
                        <tbody>${rowsHtml(open, results, names)}</tbody>
                    </table>
                </div>`;
            const empty = `<div class="crm-empty">${all.length ? 'Рабочих услуг нет.' : 'У ученика нет услуг, для которых работает автоподбор.'}</div>`;
            out.innerHTML = (open.length ? table : empty) + (closedServices.length
                ? `<button type="button" class="crm-btn crm-btn-sm" data-closed style="margin-top:8px">Показать закрытые услуги: ${closedServices.length}</button>` : '');
        } catch (e) {
            if (seq !== requestSeq) return;
            const text = e.status === 404 ? 'Ученик с таким ID не найден' : errorText(e);
            out.innerHTML = `<div class="crm-empty is-error">Не удалось получить услуги: ${crmEsc(text)}.</div>`;
        }
    }

    /** Закрытые услуги добавляем к таблице, рабочие заново не запрашиваем. */
    async function showClosed(button) {
        const seq = requestSeq;
        const items = closedServices;
        button.disabled = true;
        button.textContent = 'Проверяю…';
        const results = await checkServices(items, seq);
        if (seq !== requestSeq) return;
        const rows = rowsHtml(items, results, serviceNames);
        const body = out.querySelector('tbody');
        if (body) body.insertAdjacentHTML('beforeend', rows);
        else {
            out.innerHTML = `<div class="crm-table-wrap"><table class="crm-table">
                <thead><tr><th>ID услуги</th><th>Услуга</th><th>Автоподбор</th><th>Ссылка или причина</th></tr></thead><tbody>${rows}</tbody></table></div>`;
        }
        button.remove();
    }

    out.addEventListener('click', async (e) => {
        const closed = e.target.closest('[data-closed]');
        if (closed) { showClosed(closed); return; }
        const link = e.target.closest('[data-link]');
        if (!link) return;
        if (await crmCopy(link.dataset.link)) crmToast('Ссылка на автоподбор скопирована', 'success', { duration: 2000 });
        else crmToast('Не удалось скопировать ссылку', 'error');
    });

    let lastPerson = ''; // чья карточка была открыта при прошлом показе окна

    function clear() {
        requestSeq++;
        lastPerson = '';
        closedServices = [];
        input.value = '';
        input.classList.remove('is-invalid');
        out.innerHTML = EMPTY;
    }

    input.addEventListener('input', () => onlyNumbers(input));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
    btn.addEventListener('click', check);
    document.getElementById('clearAutoSchedule').onclick = clear;
    document.getElementById('hideMeAutoSchedule').onclick = () => { crmHideWindow(win); clear(); };

    document.getElementById('butAutoschedule').onclick = () => {
        if (!crmToggleWindow(win)) return;
        loadConfigs();
        input.focus();

        const personId = crmPersonIdFromUrl();
        if (!personId || personId === lastPerson) return; // тот же человек — оставляем как было
        const roles = [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().toLowerCase());
        const teacher = roles.includes('преподаватель') || !!document.querySelector('div[data-qa="is-teacher-badge"]');
        clear();
        lastPerson = personId;
        if (teacher) return; // автоподбор — только для учеников
        input.value = personId;
        if (roles.includes('ученик')) check();
    };
})();
