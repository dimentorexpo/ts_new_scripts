/* =========================================================
   ChMAF ▸ Начисление (billing-marketing → «Создать операцию начисления»)
   Вкладка «Новое»: проверка полей и готовый комментарий. Для технических проблем, срочных начислений
   и программы лояльности — ещё и отправка: resolve-operation-params → окно подтверждения → process-manual-operation.
   Технические проблемы и лояльность уходят заявкой руководителю, срочные выполняются сразу.
   Запрос создания никогда не повторяется сам: каждое повторение — новое начисление.
   Вкладка «Уже начислено»: чтение списка операций по ученику (через bg.js, с cookie оператора).
   Пункт меню: buttonAccrual в MODULE_MENU_CONFIG (utils.js).
   ========================================================= */
(() => {
    'use strict';

    const FORM_URL = 'https://billing-marketing.skyeng.ru/accrual-operations/create';
    const UNITS = { lessons: 'уроки', bonus: 'бонусные рубли', months: 'месяцы подписки', days: 'дни подписки' };
    const BOTH = ['lessons', 'bonus'];
    const LIST_URL = 'https://billing-marketing.skyeng.ru/api/frontend/v1/bounty/list';
    const LIST_PAGE = 'https://billing-marketing.skyeng.ru/accrual-operations/list';
    const LINKS_KEY = 'chmaf_accrual_links';
    const API = 'https://billing-marketing.skyeng.ru/api/frontend/v1/bounty/';
    const SENDABLE = { tech: 'compensation_technical_problems', urgent: 'other_bonus', loyalty: 'loyalty' };
    const BY_MANAGER = ['tech', 'loyalty'];   // не выполняются сразу, а уходят заявкой
    const WITH_TEMPLATES = ['tech', 'urgent'];
    const LESSONS_ONLY_SUBTYPE = 'Лояльность (комплектации)';
    const DEFAULT_BUDGET = '2381';
    const OP_STATUS = { 2: ['Начислено', 'ok'], 4: ['Ожидает подтверждения', 'wr'], 5: ['Отклонено', 'bd'], 6: ['В процессе', 'wr'] };
    const OP_UNITS = { product: 'уроки', bonus: 'бонусы', day: 'дни' };

    // Типы и поля — как на странице. Типы, на которые там отвечают «Недостаточно прав», не включены
    const TYPES = [
        ['tech', 'Компенсация за технические проблемы', { units: BOTH, service: true }],
        ['teacherSkip', 'Компенсация из-за пропуска преподавателем урока', { units: BOTH, service: true }],
        ['writtenOff', 'Компенсация за списанный преподавателем урок', { units: BOTH, service: true }],
        ['teacherChange', 'Компенсация за смену преподавателя', { units: BOTH, service: true }],
        ['longSearch', 'Компенсация за долгий подбор преподавателя', { units: BOTH, service: true }],
        ['managerError', 'Компенсация за ошибку менеджера', { units: BOTH, service: true, extra: 'manager' }],
        ['urgent', 'Срочные начисления', { units: BOTH, service: true, extra: 'budget' }],
        ['loyalty', 'Программа лояльности', { units: BOTH, service: true, extra: 'subtype' }],
        ['corp', 'Программа лояльности для корпоративных клиентов', { units: ['lessons'], service: true }],
        ['promo', 'Начисление уроков по промокоду', { units: null, extra: 'promo', idLabel: 'ID услуги ученика' }],
        ['rkKids', 'Начисление детских РК', { units: ['months'] }],
        ['rkAdult', 'Начисление взрослых РК', { units: ['days'], extra: 'product', products: ['лайф адалты', 'лайф адалты (global)'] }],
        ['bonusKids', 'Начисление детских бонусных продуктов', { units: ['lessons'], extra: 'product', products: ['филологический клуб', 'физика', 'математика', 'дошколка', 'мастер классы'] }]
    ];
    const SUBTYPES = ['Лояльность (комплектации)', 'Восстановление уроков после сжигания', 'Лояльность по маркетинговой акции', 'Тест драйв преподавателя', 'Другое'];
    const STATUSES = ['Не выставлен статус', 'Прошёл', 'Пропущен студентом'];

    // Быстрые шаблоны для технических проблем: какая ссылка нужна и как выглядит строка с ней
    const TEMPLATES = {
        base: { label: 'Стандарт' },   // без ссылки: «Описание:» — только подсказка, писать под ней необязательно
        server: { label: 'Серверные', linkLabel: 'Ссылка на инцидент (DSTR)', placeholder: 'https://jira.skyeng.link/browse/DSTR-1726',
            re: /^https:\/\/jira\.skyeng\.link\/browse\/DSTR-\d+$/, line: (url) => `Серверные ${url}`,
            error: 'Нужна ссылка вида https://jira.skyeng.link/browse/DSTR-1726' },
        bug: { label: 'Баг', linkLabel: 'Ссылка на баг', placeholder: 'https://jira.skyeng.link/browse/VIM-123',
            re: /^https:\/\/jira\.skyeng\.link\/browse\/[A-Z][A-Z0-9]*-\d+$/, line: (url) => `Баг ${url}`,
            error: 'Нужна ссылка на задачу вида https://jira.skyeng.link/browse/VIM-123' },
        thread: { label: 'Тред (бага нет)', linkLabel: 'Ссылка на тред, куда передали обращение', placeholder: 'https://mm-time.skyeng.tech/…/pl/…',
            re: /^https:\/\/mm-time\.skyeng\.tech\/[\w-]+\/pl\/[a-z0-9]+$/, line: (url) => `Обращение передано: ${url}`,
            error: 'Нужна ссылка на сообщение в Mattermost вида https://mm-time.skyeng.tech/команда/pl/…' }
    };

    const opt = (value, label = value) => `<option value="${chmafEsc(value)}">${chmafEsc(label)}</option>`;
    const field = (id, label, control) => `<div class="acc-field" data-row="${id}"><span class="cx-m cx-sm">${label}</span>${control}</div>`;
    const input = (id, placeholder, extra = '') => `<label class="cx-f"><input id="${id}" placeholder="${placeholder}" autocomplete="off" ${extra}></label>`;
    const select = (id, options, first) => `<label class="cx-f"><select id="${id}">${first === undefined ? '' : opt('', first)}${options}</select></label>`;

    createWindow('AF_Accrual', 'winTopAccrual', 'winLeftAccrual', `
<style>
    #AF_Accrual .acc-field { display: grid; gap: 4px; min-width: 0; }
    #AF_Accrual .acc-field[hidden], #AF_Accrual .acc-box[hidden] { display: none; }
    #AF_Accrual .acc-two { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-items: end; }
    #AF_Accrual .acc-box { display: grid; gap: 8px; }
    #AF_Accrual .acc-bad .cx-f, #AF_Accrual .acc-bad .cx-ta { border-color: #f87171; }
    #AF_Accrual .acc-err { color: #fca5a5; font-size: 12px; }
    #AF_Accrual .acc-body { display: grid; gap: 10px; max-height: min(720px, 70vh); overflow: auto; }
    #AF_Accrual textarea.cx-ta { min-height: 66px; }
    #AF_Accrual #acc-copy[hidden], #AF_Accrual #acc-send[hidden] { display: none; }
    #AF_Accrual #acc-send { justify-content: center; }
    #AF_Accrual .acc-pane { display: grid; gap: 10px; }
    #AF_Accrual .acc-pane[hidden] { display: none; }
    /* Пока не подтверждена первая оплата, поля и отправка скрыты (кроме срочных начислений) */
    #AF_Accrual .acc-locked :is(.acc-chips, #acc-rules, #acc-tpl, [data-row]:not([data-row="student"], [data-row="type"]), #acc-send, #acc-copy, #acc-confirm) { display: none; }
    #AF_Accrual .acc-saved { display: flex; flex-wrap: wrap; gap: 6px; }
    #AF_Accrual .acc-saved:empty { display: none; }
    #AF_Accrual .acc-chip { display: inline-flex; gap: 2px; }
    #AF_Accrual .acc-op { display: grid; gap: 4px; overflow-wrap: anywhere; white-space: pre-line; }
    #AF_Accrual .acc-op a { color: #93c5fd; }
</style>
<div class="cx" style="--w:560px">
    ${cxHead('pay', 'Начисление', [['acc-clear', 'clear', 'Очистить форму']], 'acc-hide')}
    ${cxSeg('acc-tabs', [['form', 'Новое начисление'], ['list', 'Уже начислено']], 'form')}
    <div class="acc-pane" data-pane="list" hidden>
        <div class="cx-r">
            <label class="cx-f cx-g"><input id="acc-list-id" placeholder="ID ученика" autocomplete="off" inputmode="numeric"></label>
            <button type="button" class="cx-b p" id="acc-list-find">Найти</button>
            <button type="button" class="cx-b" id="acc-list-open">${cxIcon('open')}Открыть страницу</button>
        </div>
        <div class="acc-body cx-scroll" id="acc-list" aria-live="polite"></div>
    </div>
    <div class="acc-pane" data-pane="form">
    <div class="acc-body cx-scroll">
        <div class="cx-r acc-chips"><span class="cx-m cx-sm">Быстрый шаблон:</span>
            ${Object.entries(TEMPLATES).map(([k, t]) => `<button type="button" class="cx-b s" data-template="${k}" aria-pressed="false">${t.label}</button>`).join('')}</div>
        <div class="acc-two">
            ${field('student', '<span id="acc-id-label">ID ученика</span>', input('acc-student', 'только цифры', 'inputmode="numeric"'))}
            ${field('type', 'Тип операции', select('acc-type', TYPES.map(([k, name]) => opt(k, name)).join(''), 'Выберите тип операции…'))}
        </div>
        <div id="acc-info" aria-live="polite"></div>
        <div class="cx-c acc-box" id="acc-rules" hidden>
            <span class="cx-sm"><b>Добавьте ссылку на баг</b>, а если он не заведён — на тред, куда передали обращение.</span>
            <div class="cx-r"><span class="cx-m cx-sm cx-g">Некритичный баг — бонусными рублями, с третьего обращения</span></div>
        </div>
        <div class="cx-c acc-box" id="acc-tpl" hidden>
            <div class="acc-two">
                ${field('date', 'Дата и время урока', input('acc-date', '', 'type="datetime-local"'))}
                ${field('status', 'Статус урока', select('acc-status', STATUSES.map((s) => opt(s)).join(''), 'Выберите статус…'))}
            </div>
            ${field('link', '<span id="acc-link-label"></span>', input('acc-link', '', 'type="url"'))}
            <div class="acc-saved" id="acc-saved"></div>
        </div>
        ${field('subtype', 'Подтип', select('acc-subtype', SUBTYPES.map((s) => opt(s)).join(''), 'Выберите подтип…'))}
        ${field('promo', 'Промокод', input('acc-promo', 'как прислал клиент'))}
        ${field('product', 'Продукт', select('acc-product', '', 'Выберите продукт…'))}
        <div class="acc-two">
            ${field('amount', 'Количество', input('acc-amount', 'например, 1', 'inputmode="numeric"'))}
            ${field('unit', 'Вид бонусов', '<div id="acc-unit-box"></div>')}
        </div>
        ${field('service', 'ID услуги', input('acc-service', 'из информации об ученике', 'inputmode="numeric"'))}
        ${field('manager', 'ID менеджера, который совершил ошибку', input('acc-manager', 'только цифры', 'inputmode="numeric"'))}
        ${field('budget', 'Секция бюджета', input('acc-budget', 'номер или название', 'list="acc-budget-list"') + '<datalist id="acc-budget-list"></datalist>')}
        ${field('comment', 'Комментарий', '<textarea class="cx-ta" id="acc-comment"></textarea>')}
    </div>
    <div class="cx-r">
        <button type="button" class="cx-b p cx-g" id="acc-copy">${cxIcon('copy')}Скопировать комментарий</button>
        <button type="button" class="cx-b" id="acc-open">${cxIcon('open')}Открыть страницу</button>
        <button type="button" class="cx-b p cx-g" id="acc-send" disabled>${cxIcon('send')}<span id="acc-send-label">Создать заявку</span></button>
    </div>
    <div class="cx-c acc-box" id="acc-confirm" hidden role="alertdialog" aria-label="Подтверждение начисления">
        <div class="acc-op cx-sm" id="acc-confirm-text"></div>
        <div class="cx-r"><button type="button" class="cx-b p cx-g" id="acc-yes"></button><button type="button" class="cx-b" id="acc-no">Отмена</button></div>
    </div>
    <div id="acc-result" aria-live="polite"></div>
    </div>
</div>`);
    hideWindowOnDoubleClick('AF_Accrual');
    hideWindowOnClick('AF_Accrual', 'acc-hide');

    const root = document.getElementById('AF_Accrual');
    const el = (id) => root.querySelector(`#${id}`);
    const row = (name) => root.querySelector(`[data-row="${name}"]`);
    const state = { template: null, unit: 'lessons' };   // template: null — ещё не выбран, '' — выключен оператором
    // Бонусные рубли за технические проблемы и срочные начисляются без услуги
    const needsService = (conf) => Boolean(conf?.service) && !(WITH_TEMPLATES.includes(el('acc-type').value) && state.unit === 'bonus');
    const current = () => TYPES.find(([k]) => k === el('acc-type').value)?.[2];

    const PLACEHOLDERS = {
        tech: 'Дата и время урока, статус и ссылка на баг или тред. Проще выбрать быстрый шаблон выше',
        promo: 'Почему начисляем по промокоду',
        managerError: 'Что сделал менеджер и что из-за этого произошло'
    };

    // Ссылки на инциденты хранятся, пока оператор сам не удалит
    function savedLinks() {
        try {
            const list = JSON.parse(localStorage.getItem(LINKS_KEY) || '[]');
            return Array.isArray(list) ? list.filter((x) => x && TEMPLATES[x.tpl]?.re?.test(x.url)) : [];
        } catch { return []; }
    }
    function storeLinks(list) {
        try { localStorage.setItem(LINKS_KEY, JSON.stringify(list.slice(0, 15))); } catch { /* нет места или запрещено */ }
    }
    function rememberLink() {
        const url = el('acc-link').value.trim();
        if (!TEMPLATES[state.template]?.re || linkError()) return;
        storeLinks([{ tpl: state.template, url }, ...savedLinks().filter((x) => x.url !== url || x.tpl !== state.template)]);
        paintSaved();
    }
    function paintSaved() {
        el('acc-saved').innerHTML = savedLinks().filter((x) => x.tpl === state.template).map((x) => {
            const name = x.url.split('/').pop();
            return `<span class="acc-chip"><button type="button" class="cx-b s" data-use="${chmafEsc(x.url)}" title="${chmafEsc(x.url)}">${chmafEsc(name)}</button>` +
                `<button type="button" class="cx-b s" data-forget="${chmafEsc(x.url)}" title="Удалить сохранённую ссылку" aria-label="Удалить ${chmafEsc(name)}">${cxIcon('close')}</button></span>`;
        }).join('');
    }

    // ───────── Отправка ─────────
    let page = null;        // operatorId и секции бюджета: только в памяти вкладки
    let pending = null;     // проверенная операция, ждёт подтверждения
    let sending = false;
    const sendGuard = cxGuard();

    async function billing(url, body) {
        const resp = await chmafBgOk({
            action: 'getFetchRequest',
            fetchURL: url,
            requestOptions: body === undefined ? { method: 'GET', credentials: 'include' } : {
                method: 'POST', credentials: 'include',
                headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            }
        });
        return resp.fetchansver;
    }
    const answer = (text) => {
        if (/^\s*</.test(text)) throw new Error('billing-marketing вернул страницу входа. Войдите и повторите');
        const data = JSON.parse(text)?.data;
        if (!data) throw new Error('Ответ пришёл в незнакомом виде');
        return data;
    };
    const errorsText = (errors) => [errors].flat(3).map((e) => typeof e === 'object' && e ? Object.values(e).join(' ') : e).filter(Boolean).join('; ');

    /** operatorId берём только со страницы создания: не угадываем и не храним между перезагрузками. */
    async function loadPage() {
        if (page) return page;
        const html = await billing(FORM_URL);
        const found = /initial_page_data\s*=\s*(\{[\s\S]*?\})\s*;\s*[\r\n]/.exec(html);
        const data = found && JSON.parse(found[1]);
        if (!Number.isInteger(data?.operatorId)) throw new Error('Не нашёл ваш operatorId. Откройте страницу начислений и войдите');
        page = { operatorId: data.operatorId, sections: data.availableBillingSections || [] };
        el('acc-budget-list').innerHTML = page.sections.map((x) => opt(x.name)).join('');
        fillBudget();
        return page;
    }
    function findSection(value) {
        const v = value.trim().toLowerCase();
        return page?.sections.find((x) => String(x.id) === v || x.name.toLowerCase() === v);
    }
    function fillBudget() {
        const box = el('acc-budget');
        if (!box.value || box.value === DEFAULT_BUDGET) box.value = findSection(DEFAULT_BUDGET)?.name || DEFAULT_BUDGET;
    }

    function result(text, tone = '') { el('acc-result').innerHTML = text ? cxEmpty(text, tone) : ''; }
    function dropPending() {
        sendGuard.cancel();
        pending = null;
        el('acc-confirm').hidden = true;
    }
    function paintSend() {
        const type = el('acc-type').value;
        el('acc-send').disabled = sending || !SENDABLE[type];
        el('acc-send').title = SENDABLE[type] ? '' : 'Отправка есть для технических проблем, срочных начислений и программы лояльности';
        // Где есть отправка, копировать незачем
        el('acc-copy').hidden = Boolean(SENDABLE[type]);
        el('acc-send').hidden = !SENDABLE[type];
        el('acc-send-label').textContent = type === 'urgent' ? 'Начислить' : 'Создать заявку';
    }

    /** Шаг 1: проверка на сервере. Начисления ещё нет. */
    async function check() {
        const type = el('acc-type').value;
        if (sending || !SENDABLE[type] || isLocked()) return;
        dropPending();
        result('');
        if (!validate()) return;
        rememberLink();
        const mine = sendGuard.next();
        result('Проверяем на сервере…');
        try {
            const { operatorId } = await loadPage();
            if (!mine()) return;
            const bonus = state.unit === 'bonus';
            let section = null;
            if (type === 'urgent') {
                section = findSection(el('acc-budget').value);
                if (!section) { result(''); markError('budget', 'Нет такой секции. Выберите из списка'); return; }
            }
            const request = {
                type: SENDABLE[type],
                attributes: {
                    operatorId,
                    userId: Number(el('acc-student').value.trim()),
                    educationServiceId: needsService(current()) ? Number(el('acc-service').value.trim()) : null,
                    bonusSize: el('acc-amount').value.trim(),
                    bonusUnit: bonus ? 'bonus' : 'product',
                    bonusCurrency: bonus ? 'RUB' : null,
                    comment: finalComment(),
                    billingSectionId: section ? Number(section.id) : null,
                    ...(type === 'loyalty' ? { subtype: el('acc-subtype').value } : {})
                }
            };
            const data = answer(await billing(API + 'resolve-operation-params', request));
            if (!mine()) return;
            if (data.errors && errorsText(data.errors)) throw new Error(errorsText(data.errors));
            if (!data.params) throw new Error('Сервер не вернул параметры операции');
            const manager = BY_MANAGER.includes(type) ? data.managerParams : null;
            if (BY_MANAGER.includes(type) && !manager?.managerId) throw new Error('Сервер не назвал руководителя для заявки');
            pending = { body: { ...request, operationParams: data.params, ...(manager ? { managerId: manager.managerId } : {}) }, manager };
            const lines = Object.values(data.params).filter((x) => x?.title && x.displayValue !== '' && x.name !== 'comment')
                .map((x) => `${x.title}: ${x.displayValue}`);
            el('acc-confirm-text').textContent = [`Ученик: ${request.attributes.userId}`, `Тип: ${TYPES.find(([k]) => k === type)[1]}`,
                `Начисляем: ${request.attributes.bonusSize} ${UNITS[state.unit]}`, ...lines, `Комментарий: ${request.attributes.comment}`,
                ...(info?.id === request.attributes.userId && !info.paid ? ['ВНИМАНИЕ: у ученика нет первой оплаты'] : []),
                manager ? `Заявка уйдёт руководителю: ${manager.managerName || manager.managerId}` : 'Начисление выполнится сразу'].join('\n');
            el('acc-yes').textContent = manager ? 'Да, отправить заявку' : 'Да, начислить';
            el('acc-confirm').hidden = false;
            result('');
            el('acc-confirm').scrollIntoView({ block: 'nearest' });
        } catch (error) {
            if (mine()) result(error.message, 'bd');
        }
    }

    /** Шаг 2: создание. Один запрос на одно нажатие, без повторов. */
    async function create() {
        if (!pending || sending) return;
        const { body, manager } = pending;
        dropPending();
        sending = true;
        paintSend();
        result('Отправляем…');
        try {
            const data = answer(await billing(API + 'process-manual-operation', body));
            if (data.success) {
                result(manager ? `Заявка отправлена руководителю ${manager.managerName || ''}` : 'Начислено', 'ok');
                // ID ученика и количество остаются для перепроверки и следующего начисления;
                // услугу и статус выбирают заново, поэтому то же самое повторно не уйдёт
                el('acc-service').value = '';
                el('acc-status').value = '';
                buildComment();
                el('acc-list-id').value = '';
            } else {
                result(errorsText(data.errors) || 'Сервер не выполнил операцию', 'bd');
            }
        } catch (error) {
            result(`${error.message}. Неизвестно, прошла ли операция: проверьте «Уже начислено», прежде чем повторять`, 'bd');
        } finally {
            sending = false;
            paintSend();
        }
    }

    // ───────── Информация об ученике ─────────
    const infoGuard = cxGuard();
    let info = null;        // только на экране, нигде не сохраняется
    let infoFor = '';
    let infoTimer = 0;

    // Срочные начисления доступны и без первой оплаты: о ней только предупреждаем
    const isLocked = () => el('acc-type').value !== 'urgent' && !info?.paid;
    function paintLock() {
        root.querySelector('[data-pane="form"]').classList.toggle('acc-locked', isLocked());
        if (isLocked()) dropPending();
    }
    const askId = () => cxEmpty('Впишите ID ученика, чтобы проверить первую оплату');

    async function loadInfo() {
        clearTimeout(infoTimer);
        const id = el('acc-student').value.trim();
        if (id === infoFor) return;
        infoFor = id;
        info = null;
        paintLock();
        const mine = infoGuard.next();
        const box = el('acc-info');
        if (!/^\d{5,}$/.test(id)) { box.innerHTML = askId(); return; }
        box.innerHTML = cxEmpty('Проверяем ученика…');
        try {
            const data = answer(await billing(API + 'student-info', { studentId: Number(id) }));
            if (!mine()) return;
            if (typeof data.hasHonestPayment !== 'boolean') throw new Error(errorsText(data.errors || []) || 'Нет данных об ученике');
            info = { id: Number(id), paid: data.hasHonestPayment };
            paintLock();
            const paid = data.hasHonestPayment;
            box.innerHTML = `<div class="cx-c acc-op">` +
                `<div class="cx-r"><b class="cx-g">${chmafEsc(data.name)}</b><span class="cx-t ${paid ? 'ok' : 'bd'}">${paid ? 'Первая оплата есть' : 'Первой оплаты нет'}</span></div>` +
                `<div class="cx-sm">Тип: ${chmafEsc(data.type || '—')} · Сертификат: ${data.hasCertificateApplied ? `применён${data.certificateType ? ` (${chmafEsc(data.certificateType)})` : ''}` : 'не применён'}</div>` +
                `<div class="cx-m cx-sm">${chmafEsc(data.productType || '')}</div>` +
                `${paid ? '' : '<div class="cx-r"><button type="button" class="cx-b s" data-nohonest>Нет честных оплат: отдельная форма</button></div>'}</div>`;
        } catch (error) {
            if (!mine()) return;
            infoFor = '';   // можно повторить тем же ID
            box.innerHTML = cxEmpty(`Ученик не проверен: ${error.message}`, 'bd') + '<button type="button" class="cx-b s" data-retry>Проверить ещё раз</button>';
        }
    }

    // ───────── Уже начислено ─────────
    const listGuard = cxGuard();
    const linkify = (text) => chmafEsc(text || '').replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);

    function opCard(x) {
        const [status, tone] = OP_STATUS[x.accrualStatus] || [`статус ${x.accrualStatus}`, ''];
        const date = String(x.createdAt || '');
        // разбираем только ISO: «05.06.2026» браузер прочитал бы как 6 мая
        const when = !/^\d{4}-/.test(date) || isNaN(Date.parse(date)) ? date : new Date(date).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
        const who = [x.operatorName, x.section?.name].filter(Boolean).join(' · ');
        return `<div class="cx-c acc-op">` +
            `<div class="cx-r"><b class="cx-g">${chmafEsc(x.accrualType)}</b><span class="cx-t ${tone}">${chmafEsc(status)}</span></div>` +
            `<div class="cx-sm">${chmafEsc(when)} · ${chmafEsc(x.bonusSize)} ${chmafEsc(OP_UNITS[x.bonusUnit] || x.bonusUnit || '')} ${chmafEsc(x.bonusCurrency || '')}</div>` +
            `${x.operatorComment ? `<div class="cx-sm">${linkify(x.operatorComment)}</div>` : ''}` +
            `${x.managerComment ? `<div class="cx-sm"><b>Комментарий КМ:</b> ${linkify(x.managerComment)}</div>` : ''}` +
            `${who ? `<div class="cx-m cx-sm">${chmafEsc(who)}</div>` : ''}</div>`;
    }

    async function findOps() {
        const box = el('acc-list');
        const id = el('acc-list-id').value.trim();
        const mine = listGuard.next();
        if (!/^\d+$/.test(id)) { box.innerHTML = cxEmpty('Впишите ID ученика цифрами'); return; }
        box.innerHTML = cxEmpty('Ищем начисления…');
        try {
            const resp = await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: LIST_URL,
                requestOptions: {
                    method: 'POST',
                    credentials: 'include',
                    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sortBy: 'id', sortDesc: true, perPage: 50, currentPage: 1, filters: { status: null, userId: Number(id) } })
                }
            });
            if (!mine()) return;
            if (/^\s*</.test(resp.fetchansver)) throw new Error('billing-marketing вернул страницу входа. Нажмите «Открыть страницу», войдите и повторите поиск');
            const data = JSON.parse(resp.fetchansver)?.data;
            if (!Array.isArray(data?.items)) throw new Error('Ответ пришёл в незнакомом виде');
            if (!data.items.length) { box.innerHTML = cxEmpty('Начислений по этому ID нет'); return; }
            const more = data.total > data.items.length ? `, показаны последние ${data.items.length}` : '';
            box.innerHTML = `<span class="cx-m cx-sm">Всего операций: ${chmafEsc(data.total)}${more}</span>` + data.items.map(opCard).join('');
        } catch (error) {
            if (mine()) box.innerHTML = cxEmpty(error.message, 'bd');
        }
    }

    function showTab(tab) {
        cxSegSet(el('acc-tabs'), tab);
        root.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== tab; });
        if (tab !== 'list') return;
        const id = el('acc-student').value.trim() || cxChatUser().studentId;
        if (/^\d+$/.test(id) && el('acc-list-id').value !== id) {
            el('acc-list-id').value = id;
            findOps();
        }
    }

    function clearErrors() {
        root.querySelectorAll('.acc-err').forEach((e) => e.remove());
        root.querySelectorAll('.acc-bad').forEach((e) => e.classList.remove('acc-bad'));
    }

    function markError(name, message) {
        const box = row(name);
        box.classList.add('acc-bad');
        box.querySelector('.acc-err')?.remove();
        box.insertAdjacentHTML('beforeend', `<span class="acc-err">${chmafEsc(message)}</span>`);
    }

    /** Показывает только поля выбранного типа. */
    function paint() {
        const type = el('acc-type').value;
        const conf = current();
        // У технических проблем и срочных «Стандарт» включён сразу; у остальных шаблонов нет
        const fresh = WITH_TEMPLATES.includes(type) && state.template === null;
        if (!WITH_TEMPLATES.includes(type)) {
            state.template = null;
            if (/<(дата и время|статус|ссылка)>/.test(el('acc-comment').value)) el('acc-comment').value = '';
        } else if (fresh) state.template = 'base';
        clearErrors();

        const show = { amount: Boolean(conf?.units), unit: Boolean(conf?.units), service: needsService(conf), comment: Boolean(conf) };
        ['manager', 'budget', 'subtype', 'promo', 'product'].forEach((name) => { show[name] = conf?.extra === name; });
        Object.entries(show).forEach(([name, on]) => { row(name).hidden = !on; });
        el('acc-id-label').textContent = conf?.idLabel || 'ID ученика';
        el('acc-rules').hidden = type !== 'tech';
        el('acc-comment').placeholder = PLACEHOLDERS[type] || 'Почему начисляем';

        if (conf?.units) {
            const units = type === 'loyalty' && el('acc-subtype').value === LESSONS_ONLY_SUBTYPE ? ['lessons'] : conf.units;
            if (!units.includes(state.unit)) state.unit = units[0];
            el('acc-unit-box').innerHTML = cxSeg('acc-unit', units.map((u) => [u, UNITS[u]]), state.unit);
            row('service').hidden = !needsService(conf);
        }
        if (conf?.products) el('acc-product').innerHTML = opt('', 'Выберите продукт…') + conf.products.map((p) => opt(p)).join('');

        const tpl = TEMPLATES[state.template];
        el('acc-tpl').hidden = !tpl;
        row('link').hidden = !tpl?.re;
        el('acc-saved').hidden = !tpl?.re;
        if (tpl?.re) {
            el('acc-link-label').textContent = tpl.linkLabel;
            el('acc-link').placeholder = tpl.placeholder;
        }
        paintSaved();
        if (type === 'urgent') { fillBudget(); loadPage().catch((error) => result(error.message, 'bd')); }
        dropPending();
        paintSend();
        root.querySelectorAll('[data-template]').forEach((b) => {
            const on = b.dataset.template === state.template;
            b.classList.toggle('p', on);
            b.setAttribute('aria-pressed', String(on));
        });
        if (fresh) buildComment();
        paintLock();
    }

    /** «пт, 25.12.26, 11:00» — так же пишут в комментарии вручную. */
    function lessonDate(value) {
        const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)/.exec(value);
        if (!m) return '';
        const day = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][new Date(+m[1], +m[2] - 1, +m[3]).getDay()];
        return `${day}, ${m[3]}.${m[2]}.${m[1].slice(2)}, ${m[4]}`;
    }

    /** Комментарий из полей шаблона. Незаполненное видно как пропуск в угловых скобках. */
    function buildComment() {
        const tpl = TEMPLATES[state.template];
        if (!tpl) return;
        const date = lessonDate(el('acc-date').value) || '<дата и время>';
        const status = el('acc-status').value || '<статус>';
        // Своё, что оператор дописал под первой строкой, переживает смену даты, статуса и шаблона.
        // Убираем только то, что подставили сами: первую строку и прошлую строку со ссылкой.
        const own = el('acc-comment').value.split('\n')
            .filter((l, i) => !(i === 0 && l.startsWith('Урок ')) && l !== state.line && l.trim() !== 'Описание:')
            .join('\n').trim();
        state.line = tpl.re ? tpl.line(el('acc-link').value.trim() || '<ссылка>') : '';
        const rest = tpl.re ? [state.line, own] : [own || 'Описание: '];
        el('acc-comment').value = [`Урок ${date} ${status}`, ...rest].filter(Boolean).join('\n');
    }

    /** Комментарий без пустой подсказки «Описание:». */
    const finalComment = () => el('acc-comment').value.replace(/\n?Описание:\s*$/, '').trim();

    function linkError() {
        const tpl = TEMPLATES[state.template];
        const link = el('acc-link').value.trim();
        return tpl?.re && !tpl.re.test(link) ? tpl.error : '';
    }

    /** Всё ли заполнено. Ошибки подписываются под своими полями. */
    function validate() {
        clearErrors();
        const errors = [];
        const need = (name, ok, message) => { if (!ok) errors.push([name, message]); };
        const value = (id) => el(id).value.trim();
        const conf = current();

        need('student', /^\d+$/.test(value('acc-student')), 'Нужен ID цифрами');
        need('type', Boolean(conf), 'Выберите тип операции');
        if (conf) {
            if (conf.units) need('amount', /^[1-9]\d*$/.test(value('acc-amount')), 'Нужно целое число больше нуля');
            if (needsService(conf)) need('service', /^\d+$/.test(value('acc-service')), 'Нужен ID услуги цифрами');
            if (conf.extra === 'manager') need('manager', /^\d+$/.test(value('acc-manager')), 'Нужен ID менеджера цифрами');
            if (conf.extra === 'budget') need('budget', value('acc-budget'), 'Укажите секцию бюджета');
            if (conf.extra === 'subtype') need('subtype', value('acc-subtype'), 'Выберите подтип');
            if (conf.extra === 'promo') need('promo', value('acc-promo'), 'Впишите промокод');
            if (conf.extra === 'product') need('product', value('acc-product'), 'Выберите продукт');
        }
        const comment = value('acc-comment');
        if (state.template) {
            need('date', lessonDate(value('acc-date')), 'Укажите дату и время урока');
            need('status', value('acc-status'), 'Выберите статус');
            if (TEMPLATES[state.template].re) {
                need('link', !linkError(), linkError());
                need('comment', !/<(дата и время|статус|ссылка)>/.test(comment) && comment.includes(value('acc-link')), 'В комментарии остался пропуск или пропала ссылка');
            } else {
                need('comment', !/<(дата и время|статус)>/.test(comment), 'В комментарии остался пропуск даты или статуса');
            }
        } else if (el('acc-type').value === 'tech') {
            need('comment', comment.split(/\s+/).some((w) => Object.values(TEMPLATES).some((t) => t.re?.test(w))), 'Нужна ссылка на баг или тред. Выберите быстрый шаблон выше');
        }
        errors.forEach(([name, message]) => markError(name, message));
        if (errors.length) row(errors[0][0]).scrollIntoView({ block: 'nearest' });
        return !errors.length;
    }

    function reset() {
        dropPending();
        result('');
        root.querySelectorAll('[data-pane="form"] :is(input, textarea, select)').forEach((i) => { i.value = ''; delete i.dataset.auto; });
        Object.assign(state, { template: null, unit: 'lessons', line: '' });
        el('acc-type').value = 'tech';
        paint();
        cxAutofill(el('acc-student'), cxChatUser().studentId);
        loadInfo();
    }

    el('acc-type').addEventListener('change', paint);
    // Вставка и набор ID: ждём, пока значение перестанет меняться
    el('acc-student').addEventListener('input', () => {
        clearTimeout(infoTimer);
        if (el('acc-student').value.trim() !== infoFor) { infoGuard.cancel(); infoFor = ''; info = null; el('acc-info').innerHTML = ''; paintLock(); }
        infoTimer = setTimeout(loadInfo, 500);
    });
    el('acc-student').addEventListener('paste', () => setTimeout(loadInfo));
    el('acc-student').addEventListener('change', loadInfo);
    el('acc-subtype').addEventListener('change', paint);
    el('acc-clear').addEventListener('click', reset);
    el('acc-open').addEventListener('click', () => window.open(FORM_URL, '_blank', 'noopener'));
    el('acc-copy').addEventListener('click', () => {
        if (!validate()) return;
        rememberLink();
        cxCopy(finalComment(), 'Всё заполнено, комментарий скопирован');
    });
    el('acc-send').addEventListener('click', check);
    el('acc-yes').addEventListener('click', create);
    el('acc-no').addEventListener('click', dropPending);
    // Любая правка после проверки отменяет подтверждение: отправить можно только то, что проверено
    const form = root.querySelector('[data-pane="form"] .acc-body');
    ['input', 'change'].forEach((type) => form.addEventListener(type, dropPending));
    form.addEventListener('click', (event) => { if (event.target.closest('[data-v], [data-use], [data-forget]')) dropPending(); });
    el('acc-list-find').addEventListener('click', findOps);
    el('acc-list-id').addEventListener('keydown', (event) => { if (event.key === 'Enter') findOps(); });
    el('acc-list-open').addEventListener('click', () => window.open(LIST_PAGE, '_blank', 'noopener'));
    root.addEventListener('click', (event) => {
        const tab = event.target.closest('#acc-tabs [data-v]');
        if (tab) { showTab(tab.dataset.v); return; }
        if (event.target.closest('[data-retry]')) { loadInfo(); return; }
        if (event.target.closest('[data-nohonest]')) { window.getCompensationPress?.(); return; }
        const use = event.target.closest('[data-use]');
        if (use) { el('acc-link').value = use.dataset.use; el('acc-link').dispatchEvent(new Event('input')); return; }
        const forget = event.target.closest('[data-forget]');
        if (forget) {
            storeLinks(savedLinks().filter((x) => x.url !== forget.dataset.forget || x.tpl !== state.template));
            if (el('acc-link').value === forget.dataset.forget) { el('acc-link').value = ''; buildComment(); }
            paintSaved();
            return;
        }
        const chip = event.target.closest('[data-template]');
        if (chip) {
            // повторный клик: с ссылочного шаблона — назад на «Стандарт», со «Стандарта» — свободный комментарий
            const picked = chip.dataset.template;
            state.template = state.template !== picked ? picked : picked === 'base' ? '' : 'base';
            if (!state.template && /<(дата и время|статус|ссылка)>/.test(el('acc-comment').value)) el('acc-comment').value = '';
            if (el('acc-type').value !== 'urgent') el('acc-type').value = 'tech';
            el('acc-link').value = savedLinks().find((x) => x.tpl === state.template)?.url || '';
            paint();
            buildComment();
            return;
        }
        const unit = event.target.closest('#acc-unit [data-v]');
        if (unit) {
            state.unit = cxSegSet(el('acc-unit'), unit.dataset.v);
            row('service').hidden = !needsService(current());
        }
    });
    ['acc-date', 'acc-status', 'acc-link'].forEach((id) => el(id).addEventListener('input', () => {
        row(id.slice(4)).classList.remove('acc-bad');
        row(id.slice(4)).querySelector('.acc-err')?.remove();
        buildComment();
    }));
    // Ссылку проверяем сразу, как только поле покинули
    el('acc-link').addEventListener('change', () => {
        el('acc-link').value = el('acc-link').value.trim().replace(/\/+$/, '');
        buildComment();
        if (el('acc-link').value && linkError()) markError('link', linkError());
        else rememberLink();
    });

    el('acc-type').value = 'tech';
    paint();
    paintLock();
    el('acc-info').innerHTML = askId();

    window.getAccrualPress = () => {
        if (!cxToggle('AF_Accrual')) return;
        cxAutofill(el('acc-student'), cxChatUser().studentId);
        loadInfo();
    };
})();
