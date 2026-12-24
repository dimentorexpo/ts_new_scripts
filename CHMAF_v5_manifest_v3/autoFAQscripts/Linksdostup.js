// ============================================================
// ChMAF — Дашборды (Grafana, DataLens) внутри окна «Ссылки»
// Нужен отдельный доступ. Раздел только для ТП.
// Один ID работает для всех дашбордов, где есть такой фильтр.
// ============================================================
(function () {
    'use strict';

    // who: какой ID понимает дашборд — any (любой), teacher (преподаватель), both (свой фильтр у каждого)
    // copy: фильтра в ссылке нет — ID копируем, чтобы вставить на странице
    const DASHBOARDS = [
        { label: 'Виджет входа на урок', who: 'any', need: true, tip: 'Показывался ли пользователю виджет входа на урок. Нужен ID', url: 'https://grafana.skyeng.link/d/DZop3WKVz/nextlesson-analytics?orgId=1&var-UserId=&from=now-24h&to=now', param: 'var-UserId' },
        { label: 'Действия с уроками', who: 'both', tip: 'Кто и когда отменял, удалял, добавлял разовые и регулярные уроки', url: 'https://grafana.skyeng.link/d/f744d199-99db-4d86-98b3-a91edbdc273c/dejstvija-nad-urokami?orgId=1&var-student_id=&var-teacher_id=&var-group_id=&from=now-2d&to=now' },
        { label: 'Запрос на перенос', who: 'teacher', tip: 'Запросы на перенос урока и что с ними стало', url: 'https://grafana.skyeng.link/d/aey5ciha9s35sb/zapros-na-perenos-uroka?orgId=1&var-teacher_id=&from=now-2d&to=now', param: 'var-teacher_id' },
        { label: 'Блокировки', who: 'any', tip: 'Блокировки услуг пользователя', url: 'https://grafana.skyeng.link/d/dd4c2d01-65ec-493b-9089-15591c91aea2/blokirovki-uslug?orgId=1&var-reason_type=All&var-education_service_kit_id=&var-education_service_id=&var-owner_id=&from=now-2d&to=now', param: 'var-owner_id' },
        { label: 'Открытие слотов', copy: true, tip: 'Открытие и закрытие слотов преподавателя', url: 'https://grafana.skyeng.link/d/e457e17f-729c-499d-bd38-b68dc32ef599/logi-otkrytija-zakrytija-slotov-p?orgId=1&from=now-2d&to=now' },
        { label: 'Видеосервера', tip: 'Состояние видеосерверов: проверяйте при наплыве обращений', url: 'https://grafana.skyeng.link/d/NZkMHsVMk/video-servers-health-check?orgId=1&refresh=1m' },
        { label: 'Пул исход CRM2', tip: 'Задачи группы «Техподдержка Исход»', url: 'https://grafana.skyeng.link/d/fzN-fk5Gk/task-dashboard?orgId=1&var-task_id=null&var-task_status=waiting&var-task_status=assigned&var-task_status=processing&var-operator_group_id=All&var-operator_id=All&var-task_operator_group_id=207' },
        { label: 'Действия в ЛК и МП', copy: true, tip: 'DataLens: действия пользователя в личном кабинете и приложении', url: 'https://datalens.yandex.cloud/b4ut2mi8b8z8y-deystvie-polzovateley-v-lk-mp' }
    ];

    const panel = document.getElementById('lkg-container');
    if (!panel) return;

    const section = document.createElement('div');
    section.className = 'lkg-section onlyfortp';
    section.id = 'lkg-dash';
    section.innerHTML = `
        <style>
            #lkg-dash .lkg-dash-id { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
            #lkg-dash .lkg-dash-id input { flex: 1; min-width: 0; height: 34px; padding: 0 12px; color: #edf2fb; background: #0d1625; border: 1px solid #3a4961; border-radius: 9px; font: 500 14px var(--font-sans); outline: 0; }
            #lkg-dash .lkg-dash-id input:focus { border-color: #829fff; }
            #lkg-dash .lkg-dash-id span { font-size: 13px; color: #a6b4cb; white-space: nowrap; }
            #lkg-dash .lkg-dash-id select { height: 34px; padding: 0 8px; color: #dce5f5; background: #182335; border: 1px solid #364660; border-radius: 9px; font: 500 13px var(--font-sans); }
            #lkg-dash #lkg-dash-who { display: inline-flex; align-items: center; gap: 6px; }
            #lkg-dash .lkg-dash-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 7px; }
            #lkg-dash .lkg-dash-grid .lkg-link { justify-content: space-between; }
            #lkg-dash .cx-i { width: 1.1em; height: 1.1em; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
            #lkg-dash .takes .cx-i { color: #86efac; }
        </style>
        <div class="lkg-section-title">Дашборды</div>
        <div class="lkg-dash-id"><input id="WidgetLessonStatus" inputmode="numeric" autocomplete="off" placeholder="ID ученика или преподавателя, можно не указывать"><span id="lkg-dash-who"></span>
            <button type="button" class="lkg-btn lkg-btn-sm" id="lkg-dash-chat" title="Взять ID из открытого чата">Из чата</button>
            <select id="lkg-dash-period" title="За какой период открывать дашборды Grafana" aria-label="Период"><option value="">Как обычно</option><option value="7d">7 дней</option><option value="30d">30 дней</option></select></div>
        <div class="lkg-dash-grid">${DASHBOARDS.map((d, i) => `<button type="button" class="lkg-link" data-dash="${i}" title="${chmafEsc(d.tip)}"><span>${d.label}</span>${cxIcon('open')}</button>`).join('')}</div>`;
    panel.insertBefore(section, panel.querySelector('.lkg-foot'));

    const input = section.querySelector('#WidgetLessonStatus');
    const guard = cxGuard();
    const who = section.querySelector('#lkg-dash-who');
    let kind = '';                 // teacher | student — узнаём по ID в CRM, '' — не определили
    let ready = Promise.resolve(); // закончилась ли проверка ID, который сейчас в поле

    /** Подсвечивает дашборды, которым ID пригодится, и подписывает, чей он. */
    function draw() {
        const id = input.value;
        section.querySelectorAll('[data-dash]').forEach((b) => {
            const d = DASHBOARDS[b.dataset.dash];
            b.classList.toggle('takes', Boolean(id && (d.who || d.copy) && !(d.who === 'teacher' && kind === 'student')));
        });
        if (!id || kind) who.textContent = { teacher: 'преподаватель', student: 'ученик' }[id && kind] || '';
        else {
            who.innerHTML = `Тип не определён:
                <button type="button" class="lkg-btn lkg-btn-sm" data-kind="student">Ученик</button>
                <button type="button" class="lkg-btn lkg-btn-sm" data-kind="teacher">Преподаватель</button>`;
        }
    }

    function identify() {
        clearTimeout(timer);
        const id = input.value;
        const isMine = guard.next();
        kind = '';
        if (id.length < 4) { ready = Promise.resolve(); draw(); return; }
        who.textContent = 'проверяю…';
        ready = cxPerson(id).then((p) => { if (isMine()) kind = p.type === 'teacher' ? 'teacher' : 'student'; })
            .catch(() => { /* тип выберет оператор */ })
            .then(() => { if (isMine()) draw(); });
    }

    async function open(d) {
        const id = input.value;
        if (d.need && !id) { notify('Для этого дашборда нужен ID', 'warning'); input.focus(); return; }
        if (id && ['both', 'teacher'].includes(d.who) && !kind) {
            // Дольше 4 секунд не ждём: браузер посчитает новую вкладку всплывающим окном
            await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, 4000))]);
            if (input.value !== id) return;
            if (!kind) {
                draw();
                notify('Не удалось узнать, чей это ID. Выберите «Ученик» или «Преподаватель» и откройте ещё раз', 'warning');
                return;
            }
        }
        const url = new URL(d.url);
        const period = section.querySelector('#lkg-dash-period').value;
        if (period && url.searchParams.has('from')) url.searchParams.set('from', `now-${period}`);
        if (id && d.who === 'both') url.searchParams.set(kind === 'teacher' ? 'var-teacher_id' : 'var-student_id', id);
        else if (id && d.who === 'teacher' && kind === 'student') notify('Это ID ученика, а дашборд ищет по преподавателю. Открыт без фильтра', 'warning');
        else if (id && d.param) url.searchParams.set(d.param, id);
        if (id && d.copy) cxCopy(id, 'ID скопирован: вставьте его в фильтр на странице');
        window.open(url.href, '_blank', 'noopener,noreferrer');
    }

    let timer = 0;
    let pending = null;
    input.addEventListener('input', () => {
        input.value = input.value.replace(/\D/g, '');
        clearTimeout(timer);
        guard.cancel();
        kind = '';
        ready = new Promise((resolve) => { pending = resolve; }); // проверка начнётся чуть позже
        who.textContent = '';
        timer = setTimeout(() => { const done = pending; identify(); ready.then(done); }, 400);
    });
    input.addEventListener('cx-cleared', identify);
    section.addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        if (button.dataset.dash) open(DASHBOARDS[button.dataset.dash]);
        else if (button.dataset.kind) { kind = button.dataset.kind; draw(); }
        else if (button.id === 'lkg-dash-chat') {
            const { id } = cxChatUser();
            if (!id) { notify('В открытом чате нет ID клиента', 'warning'); return; }
            input.value = input.dataset.auto = id;
            identify();
        }
    });

    // При открытии «Ссылок» подставляем ID из текущего чата; введённое вручную не трогаем
    document.getElementById('links')?.addEventListener('click', () => setTimeout(() => {
        if (getComputedStyle(document.getElementById('AF_Links')).display === 'none') return;
        if (cxAutofill(input, cxChatUser().id)) identify();
    }));
})();
