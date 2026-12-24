/* =========================================================
   ChMAF ▸ Компенсация (Яндекс Форма бюджета ТП)
   Отправка идёт через background (bg-yaforms.js):
   у контент-скрипта нет доступа к кукам forms.yandex.ru.
   Пункт меню: buttonCompensation в MODULE_MENU_CONFIG (utils.js).
   ========================================================= */
(() => {
    'use strict';

    const COMP_FORM = {
        surveyId: '6876066349363940156734b8',
        budgetDefault: '2381',
        q: {
            department: 'answer_dropdown_9008951824401440',
            email:      'answer_short_text_9008951827325054',
            studentId:  'answer_short_text_9008951824679360',
            serviceId:  'answer_short_text_9008951824803296',
            bonusType:  'answer_multiple_answers_9008951824861384',
            amount:     'answer_short_text_9008951825696712',
            operation:  'answer_quiz_one_answer_9008951825848504',
            budget:     'answer_short_text_9008951826038430',
            comment:    'answer_long_text_9008951826082878'
        },
        /* Запасные варианты, если не удалось прочитать их со страницы формы.
           id: null — id подтянется по совпадению подписи. */
        fallback: {
            department: [
                'Техподдержка чаты',
                'Техподдержка 2 линия',
                'Техподдержка Исход'
            ].map(label => ({ id: null, label })),
            bonusType: [
                'Бонусный урок',
                'Бонусные баллы(рубли)',
                'Бонусные баллы(доллары)',
                'Бонусные баллы(евро)',
                'Другое'
            ].map(label => ({ id: null, label })),
            operation: [
                'Компенсация за списанный преподавателем урок',
                'Компенсация за ошибку менеджера',
                'Компенсация за технические неполадки, которые не привели к срыву урока',
                'Компенсация по сглаживанию негатива',
                'Проявление лояльности для ученика',
                'Компенсация за пропуск преподавателем занятия',
                'Начисление уроков по промокоду',
                'Компенсация за смену преподавателя',
                'Компенсация за долгий подбор преподавателя',
                'Программа лояльности для корпоративных клиентов'
            ].map(label => ({ id: null, label }))
        }
    };

    const WIN_ID = 'AF_Compensation';
    const COMP_LS = { dept: 'chmafCompDept', email: 'chmafCompEmail', budget: 'chmafCompBudget' };
    const compQid = key => COMP_FORM.q[key].replace(/^answer_[a-z_]+_/, '');

    let compOptions = { department: [], bonusType: [], operation: [] };
    let compAuthorized = null;
    let compCanSend = false;
    let compLoginOpened = false;   // нажали «Войти» — перепроверим вход при возврате на вкладку
    let compLastCheck = null;      // { id, honest } — последняя проверка честных оплат
    let win = null;

    /* ---------- Утилиты ---------- */

    const $ = id => document.getElementById(id);

    const esc = chmafEsc;

    const lsGet = key => { try { return localStorage.getItem(key); } catch { return null; } };
    const lsSet = (key, value) => { try { localStorage.setItem(key, value); } catch { /* приватный режим */ } };

    function toast(message, type = 'info') {
        if (typeof window.notify === 'function') return window.notify(message, type);
        if (typeof window.createAndShowButton === 'function') return window.createAndShowButton(message, type);
        console.log('[ChMAF Компенсация]', message);
    }

    function setBusy(btn, busy) {
        if (!btn) return;
        btn.disabled = !!busy;
        btn.classList.toggle('is-busy', !!busy);
    }

    const COMP_SUBMIT_TIMEOUT = 90_000; // дольше, чем ждёт фон: на проверку входа и саму отправку

    async function compAsk(message, timeoutMs) {
        const resp = await chmafBg(message, timeoutMs);
        if (!resp) throw new Error('Нет ответа от фонового скрипта');
        // Фон ответил отказом — значит, точно ничего не отправил
        if (resp.success === false) throw Object.assign(new Error(resp.error || 'Ошибка фонового скрипта'), { notSent: true });
        return resp;
    }

    /* ---------- Разметка ---------- */

    const WIN_HTML = `
<div class="comp-panel">
    <div class="comp-header chmaf-drag-handle">
        <span class="comp-title" title="Компенсация из бюджета ТП, когда у ученика нет честных оплат">${cxIcon('pay')} Компенсация · нет честных оплат</span>
        <span class="comp-spacer"></span>
        <button type="button" class="comp-btn comp-btn-icon" id="compRefresh" title="Проверить вход и обновить варианты">${cxIcon('refresh')}</button>
        <button type="button" class="comp-btn comp-btn-icon" id="hideComp" title="Скрыть" aria-label="Скрыть">${cxIcon('close')}</button>
    </div>

    <div class="comp-auth" id="compAuth" data-state="loading">
        <span class="comp-auth-dot"></span>
        <span id="compAuthText">Проверяю вход в Яндекс Формы…</span>
        <button type="button" class="comp-btn comp-auth-btn" id="compLogin" hidden>Войти</button>
    </div>

    <div class="comp-check">
        <div class="comp-check-row">
            <span class="comp-label">Проверка честных оплат</span>
            <input id="compCheckId" class="comp-input comp-check-input" inputmode="numeric" autocomplete="off" placeholder="ID ученика">
            <button type="button" class="comp-btn" id="compCheckBtn">${cxIcon('search')} Проверить</button>
        </div>
    </div>
    <div class="comp-check-result" id="compCheckResult" hidden></div>

    <div class="comp-grid">
        <label class="comp-field">
            <span class="comp-label">Отдел</span>
            <select id="compDept" class="comp-input"></select>
        </label>
        <label class="comp-field">
            <span class="comp-label">Корп. почта</span>
            <input id="compEmail" class="comp-input" autocomplete="off" placeholder="name@skyeng.ru">
        </label>
        <label class="comp-field">
            <span class="comp-label">ID ученика</span>
            <input id="compStudent" class="comp-input" inputmode="numeric" autocomplete="off" placeholder="только цифры">
        </label>
        <label class="comp-field">
            <span class="comp-label">ID услуги</span>
            <input id="compService" class="comp-input" inputmode="numeric" autocomplete="off" list="compServiceList" placeholder="только цифры">
        </label>
        <label class="comp-field">
            <span class="comp-label">Вид бонуса</span>
            <select id="compBonus" class="comp-input"></select>
        </label>
        <label class="comp-field">
            <span class="comp-label">Количество</span>
            <input id="compAmount" class="comp-input" autocomplete="off" placeholder="1, 2, 500…">
        </label>
    </div>
    <div class="comp-hint" id="compAmountHint">Число без единиц: «500», а не «500 рублей».</div>

    <div class="comp-label comp-label-block">Тип операции</div>
    <div class="comp-ops" id="compOps" role="radiogroup"></div>

    <div class="comp-row">
        <label class="comp-field comp-budget">
            <span class="comp-label">Секция бюджета</span>
            <input id="compBudget" class="comp-input" inputmode="numeric" autocomplete="off">
        </label>
        <span class="comp-spacer"></span>
        <button type="button" class="comp-btn" id="compAddLink" title="Вставить ссылку на текущий чат в комментарий">${cxIcon('chat')} Ссылка на чат</button>
    </div>
    <datalist id="compServiceList"></datalist>
    <textarea id="compComment" class="comp-input comp-comment" placeholder="Обращение — ссылка на тред/баг, что произошло: урок списан, преподаватель не вышел…"></textarea>

    <div class="comp-actions">
        <button type="button" class="comp-btn" id="compClear">Очистить</button>
        <button type="button" class="comp-btn comp-btn-primary" id="compSend">Отправить</button>
    </div>
</div>`;

    /* ---------- Состояние входа ---------- */

    function compSetAuth(state, text) {
        $('compAuth').dataset.state = state;
        $('compAuthText').textContent = text;
        $('compLogin').hidden = state !== 'out' && state !== 'warn';
        compAuthorized = state === 'ok';
        // warn: форма открылась, но вход по странице не распознан — отправить можно, без входа форма сама откажет
        compCanSend = state === 'ok' || state === 'warn';
        $('compSend').disabled = !compCanSend;
    }

    /* ---------- Варианты ответов ---------- */

    /* Берём варианты со страницы формы; если не нашлись — запасной список,
       а id для него ищем по совпадению подписи среди всех пар id/подпись страницы. */
    /* id, подтверждённые реальной отправкой формы */
    const KNOWN_IDS = {
        'техподдержка чаты': '9008951824401450',
        'бонусный урок': '9008951824861394',
        'компенсация за списанный преподавателем урок': '9008951825848514'
    };

    /* Список всегда полный (из кода). id берём: известный → со страницы формы по подписи.
       Варианты со страницы, которых нет в коде, добавляем в конец. */
    function compMergeOptions(fromPage, fallback, labels = {}) {
        const norm = t => String(t).toLowerCase().replace(/\s+/g, ' ').replace(/\s*\(\s*/g, '(').trim();
        const byNorm = {};
        for (const [l, id] of Object.entries(labels)) byNorm[norm(l)] = id;
        for (const o of fromPage || []) byNorm[norm(o.label)] = o.id;

        const list = fallback.map(f => ({
            id: f.id || KNOWN_IDS[norm(f.label)] || byNorm[norm(f.label)] || `label:${f.label}`,
            label: f.label
        }));
        const have = new Set(list.map(o => norm(o.label)));
        for (const o of fromPage || []) if (!have.has(norm(o.label))) list.push(o);
        return list;
    }

    function compFillSelect(select, options, storedKey) {
        const stored = storedKey ? lsGet(storedKey) : null;
        const chosen = select.value ? select.selectedOptions[0]?.textContent : '';
        select.innerHTML = `<option value="">${options.length ? '— выберите —' : 'варианты не загрузились'}</option>`
            + options.map(o => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('');
        // Выбранное до обновления списка сохраняем по подписи: id мог уточниться со страницы формы
        const same = chosen && options.find(o => o.label === chosen);
        if (same) select.value = same.id;
        else if (stored && options.some(o => o.id === stored)) select.value = stored;
    }

    function compRenderOps(options) {
        const box = $('compOps');
        const chosen = box.querySelector('input:checked')?.closest('label')?.textContent.trim();
        if (!options.length) {
            box.innerHTML = '<div class="comp-empty">Не удалось прочитать варианты со страницы формы. Нажмите ♻ или проверьте вход.</div>';
            return;
        }
        box.innerHTML = options.map(o => `
            <label class="comp-op">
                <input type="radio" name="compOp" value="${esc(o.id)}"${o.label.trim() === chosen ? ' checked' : ''}>
                <span>${esc(o.label)}</span>
            </label>`).join('');
    }

    function compApplyOptions(pageOptions) {
        const page = pageOptions || {};
        const labels = page.__labels || {};
        const fb = COMP_FORM.fallback;
        compOptions.department = compMergeOptions(page[compQid('department')], fb.department, labels);
        compOptions.bonusType = compMergeOptions(page[compQid('bonusType')], fb.bonusType, labels);
        compOptions.operation = compMergeOptions(page[compQid('operation')], fb.operation, labels);

        const missing = ['department', 'bonusType', 'operation'].filter(k => compOptions[k].some(o => String(o.id ?? '').startsWith('label:')));
        if (missing.length) {
            console.warn('[ChMAF] Компенсация: id не найдены, отправится текст подписи для', missing,
                '| пар id/подпись на странице формы:', Object.keys(labels).length);
        }

        compFillSelect($('compDept'), compOptions.department, COMP_LS.dept);
        compFillSelect($('compBonus'), compOptions.bonusType, null);
        compRenderOps(compOptions.operation);
    }

    async function compCheckAuth(force = false) {
        compSetAuth('loading', 'Проверяю вход в Яндекс Формы…');
        const btn = $('compRefresh');
        setBusy(btn, true);
        try {
            const questionIds = ['department', 'bonusType', 'operation'].map(compQid);
            const r = await compAsk({ action: 'yaForms:status', surveyId: COMP_FORM.surveyId, questionIds, force });
            if (!r.authorized) {
                compSetAuth('out', 'Нет входа в Яндекс Формы');
                return false;
            }
            if (r.authConfirmed) {
                compSetAuth('ok', 'Вход выполнен — можно отправлять');
            } else {
                compSetAuth('warn', 'Вход не удалось проверить. Отправить можно; если форма откажет — нажмите «Войти»');
            }
            compApplyOptions(r.options);
            return true;
        } catch (e) {
            compSetAuth('err', e.message);
            toast(`Компенсация: ${e.message}`, 'error');
            return false;
        } finally {
            setBusy(btn, false);
        }
    }

    /* ---------- Очистка, проверка, отправка ---------- */

    function compClear(all = false) {
        ['compStudent', 'compService', 'compAmount', 'compComment'].forEach(id => { $(id).value = ''; });
        $('compBonus').value = '';
        win.querySelectorAll('input[name="compOp"]').forEach(r => { r.checked = false; });
        if (all) $('compDept').value = '';
        win.querySelectorAll('.is-invalid').forEach(el => el.classList.remove('is-invalid'));
        $('compBonus').dispatchEvent(new Event('change', { bubbles: true })); // подсказка и формат количества
        $('compServiceList').replaceChildren();
        servicesFor = '';
        serviceOwner = '';
        resetConfirm();
    }

    function compCollect() {
        const errors = [];
        const mark = (id, msg) => { $(id)?.classList.add('is-invalid'); errors.push(msg); };

        const dept = $('compDept').value;
        const email = $('compEmail').value.trim().toLowerCase();
        const student = $('compStudent').value.trim();
        const service = $('compService').value.trim();
        const bonus = $('compBonus').value;
        const amountRaw = $('compAmount').value.trim();
        const op = win.querySelector('input[name="compOp"]:checked')?.value || '';
        const budget = $('compBudget').value.trim();
        const comment = $('compComment').value.trim();

        if (!dept) mark('compDept', 'отдел');
        if (!/^[a-z0-9._-]+@skyeng\.ru$/.test(email)) mark('compEmail', 'почта вида name@skyeng.ru');
        if (!student) mark('compStudent', 'ID ученика');
        if (!service) mark('compService', 'ID услуги');
        if (!bonus) mark('compBonus', 'вид бонуса');
        const free = !!$('compAmount').dataset.free;
        if (free ? !/[1-9]/.test(amountRaw) : !(/^\d+(\.\d+)?$/.test(amountRaw) && Number(amountRaw) > 0)) mark('compAmount', free ? 'количество с числом больше нуля' : 'количество больше нуля');
        if (!op) { $('compOps').classList.add('is-invalid'); errors.push('тип операции'); }
        if (!budget) mark('compBudget', 'секция бюджета');
        if (comment.length < 5) mark('compComment', 'комментарий');

        if (errors.length) return { errors };

        const noId = [dept, bonus, op].filter(v => v.startsWith('label:')).map(v => `«${v.slice(6)}»`);
        if (noId.length) return { noId: `Для ${noId.join(', ')} пока нет id в форме — выберите другой вариант или сообщите разработчику` };

        const label = (list, id) => list.find(o => o.id === id)?.label || id;
        const val = id => id.startsWith('label:') ? id.slice(6) : id;
        return {
            values: {
                [COMP_FORM.q.department]: [val(dept)],
                [COMP_FORM.q.email]: email,
                [COMP_FORM.q.studentId]: student,
                [COMP_FORM.q.serviceId]: service,
                [COMP_FORM.q.bonusType]: [val(bonus)],
                [COMP_FORM.q.amount]: amountRaw,
                [COMP_FORM.q.operation]: [val(op)],
                [COMP_FORM.q.budget]: budget,
                [COMP_FORM.q.comment]: comment
            },
            summary: {
                student, service, amount: amountRaw,
                bonus: label(compOptions.bonusType, bonus),
                op: label(compOptions.operation, op)
            }
        };
    }

    /* Подтверждение без модалок: первый клик «вооружает» кнопку на 5 сек,
       второй — отправляет. Нативный confirm() блокирует страницу AutoFAQ. */
    let confirmTimer = null;
    let armedKey = '';   // что именно показали в подтверждении: изменили поля — спросим заново

    /* Журнал отправок за сутки (localStorage): защита от второй такой же заявки,
       даже если страницу обновили или первая отправка зависла. */
    const COMP_SENT_KEY = 'chmafCompSent';
    const COMP_SENT_TTL = 24 * 60 * 60 * 1000;
    const compKey = v => JSON.stringify(['studentId', 'serviceId', 'bonusType', 'amount', 'operation'].map(k => v[COMP_FORM.q[k]]));
    const compJournal = () => {
        try {
            const list = JSON.parse(lsGet(COMP_SENT_KEY) || '[]');
            return Array.isArray(list) ? list.filter(r => r && Date.now() - r.at < COMP_SENT_TTL) : [];
        } catch { return []; }
    };
    const compWrite = (key, record) => lsSet(COMP_SENT_KEY, JSON.stringify(
        [...compJournal().filter(r => r.key !== key), ...(record ? [record] : [])].slice(-50)
    ));
    const compRemember = (key, state) => compWrite(key, { key, state, at: Date.now() });
    // Сообщение до фона не дошло: расширение обновили, а страница старая
    const COMP_NOT_DELIVERED = /Расширение обновилось|context invalidated|Receiving end does not exist/i;

    function resetConfirm() {
        clearTimeout(confirmTimer);
        armedKey = '';
        const btn = $('compSend');
        if (!btn) return;
        btn.classList.remove('is-armed');
        btn.textContent = 'Отправить';
    }

    /** Всё, что введено в форму, — чтобы заметить, что поля изменили, пока заявка отправлялась. */
    const compSnapshot = () => JSON.stringify([
        ...['compDept', 'compEmail', 'compStudent', 'compService', 'compBonus', 'compAmount', 'compBudget', 'compComment'].map(id => $(id).value),
        win.querySelector('input[name="compOp"]:checked')?.value || ''
    ]);

    /** Что стоит перепроверить перед отправкой. Отправку не запрещает. */
    function compWarnings({ student, service }) {
        const out = [];
        if (compLastCheck && compLastCheck.id !== student) out.push(`Честные оплаты проверяли у другого ученика: ${compLastCheck.id}.`);
        else if (compLastCheck?.honest) out.push('У ученика есть честная оплата — эта форма для случаев без неё.');

        if (compServices.student === student) { // список услуг этого ученика загружен
            if (!compServices.all.has(service)) out.push(`Услуги ${service} нет у ученика ${student}.`);
            else if (!compServices.open.has(service)) out.push(`Услуга ${service} потеряна или помечена ошибочной.`);
        }

        const chatStudent = String(cxChatUser().studentId || '');
        if (chatStudent && chatStudent !== student) out.push(`В открытом чате другой ученик: ${chatStudent}.`);
        return out;
    }

    async function compSend() {
        $('compOps').classList.remove('is-invalid');
        const btn = $('compSend');
        const data = compCollect();
        if (data.noId) {
            resetConfirm();
            toast(data.noId, 'error');
            return;
        }
        if (data.errors) {
            resetConfirm();
            toast(`Заполните: ${data.errors.join(', ')}`, 'error');
            return;
        }

        const key = compKey(data.values);
        const payloadKey = JSON.stringify(data.values);

        if (!btn.classList.contains('is-armed') || armedKey !== payloadKey) {
            clearTimeout(confirmTimer);
            const s = data.summary;
            const warnings = compWarnings(s);
            btn.classList.add('is-armed');
            btn.textContent = 'Точно отправить?';
            armedKey = payloadKey;
            toast(`${warnings.map(w => `${w}\n`).join('')}Ученик ${s.student}, услуга ${s.service}: ${s.amount} — ${s.bonus}. ${s.op}. Нажмите «Точно отправить?» для подтверждения.`, warnings.length ? 'warning' : 'info');
            confirmTimer = setTimeout(resetConfirm, warnings.length ? 10_000 : 5000);
            return;
        }
        resetConfirm();

        const before = compJournal().find(r => r.key === key);
        if (before) {
            const at = new Date(before.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
            const again = await chmafDialog.confirm({
                title: 'Похожая заявка уже была',
                message: (before.state === 'sent'
                    ? `Такая же компенсация отправлена в ${at}.`
                    : `Такая же компенсация отправлялась в ${at}, но ответа формы не было — она могла сохраниться.`) +
                    '\nПроверьте ответы формы: повтор начислит компенсацию второй раз.',
                okText: 'Отправить ещё раз',
                danger: true,
                modal: true
            });
            if (!again) return;
        }

        setBusy(btn, true);
        btn.textContent = 'Отправляю…';
        compRemember(key, 'pending');
        const sentFields = compSnapshot();
        try {
            const r = await compAsk({ action: 'yaForms:submit', surveyId: COMP_FORM.surveyId, values: data.values, dryRun: false }, COMP_SUBMIT_TIMEOUT);
            if (r.authorized === false) {
                compWrite(key, before); // не отправлено: возвращаем запись о прошлой заявке, если она была
                compSetAuth('out', 'Нет входа в Яндекс Формы — войдите и отправьте снова');
                toast('Заявка не отправлена: нужно войти в Яндекс Формы', 'error');
                return;
            }
            if (r.uncertain) throw Object.assign(new Error(String(r.error || `HTTP ${r.status}`)), { uncertain: true });
            if (!r.ok) {
                const detail = typeof r.error === 'string' ? r.error : JSON.stringify(r.error);
                throw Object.assign(new Error(`HTTP ${r.status}: ${detail}`), { notSent: true });
            }
            compRemember(key, 'sent');
            toast(`Компенсация для ${data.summary.student} отправлена`, 'success');
            // Уже заполняют следующую заявку — не стираем
            if (compSnapshot() === sentFields) compClear(false);
        } catch (e) {
            // Стираем отметку, только если точно знаем, что заявка не ушла. Обрыв связи с фоном — не отказ
            if (!e.notSent && !COMP_NOT_DELIVERED.test(e.message)) {
                toast(`Неизвестно, дошла ли заявка (${e.message}). Проверьте ответы формы, прежде чем отправлять ещё раз`, 'warning');
            } else {
                compWrite(key, before);
                toast(`Не отправилось: ${e.message}`, 'error');
            }
        } finally {
            setBusy(btn, false);
            btn.disabled = !compCanSend;
            if (!btn.classList.contains('is-armed')) btn.textContent = 'Отправить';
        }
    }

    /* ---------- Проверка честных оплат (billing-marketing) ---------- */

    const BOUNTY_URL = 'https://billing-marketing.skyeng.ru/api/frontend/v1/bounty/student-info';

    function bgFetch(url, requestOptions) {
        return compAsk({ action: 'getFetchRequest', fetchURL: url, requestOptions })
            .then(r => r.fetchansver);
    }

    /* Боковая панель результата: справа от окна, если не влезает — слева */
    function placeSide() {
        const r = win.getBoundingClientRect();
        const W = 300;
        win.classList.toggle('comp-side-left', r.right + W + 12 > window.innerWidth && r.left > W + 12);
    }

    let compCheckRun = 0; // показываем ответ только на последнюю проверку

    async function compCheckHonest() {
        const id = $('compCheckId').value.trim();
        const box = $('compCheckResult');
        if (!id) { $('compCheckId').classList.add('is-invalid'); return; }

        const run = ++compCheckRun;
        const btn = $('compCheckBtn');
        setBusy(btn, true);
        placeSide();
        box.hidden = false;
        box.dataset.state = 'loading';
        box.textContent = 'Проверяю…';
        try {
            const text = await bgFetch(BOUNTY_URL, {
                method: 'POST',
                credentials: 'include',
                headers: { 'accept': 'application/json, text/plain, */*', 'content-type': 'application/json' },
                body: JSON.stringify({ studentId: Number(id) })
            });
            if (run !== compCheckRun) return;
            const json = cxParse(text, 'billing-marketing.skyeng.ru');
            const d = json?.data;
            if (!d) throw new Error(json?.message || 'Пустой ответ сервера');

            const yesNo = v => v ? '<b class="comp-yes">Имеет</b>' : '<b class="comp-no">Не имеет</b>';
            const honest = !!d.hasHonestPayment;
            compLastCheck = { id, honest };
            box.dataset.state = honest ? 'honest' : 'nohonest';
            box.innerHTML = `
                <button type="button" class="comp-check-close" title="Скрыть">${cxIcon('close')}</button>
                <div class="comp-check-verdict">${honest
                    ? 'Есть честная оплата — компенсация через эту форму не нужна'
                    : 'Нет честных оплат — можно оформлять компенсацию'}</div>
                <div class="comp-check-grid">
                    <span>Имя</span><span>${esc(d.name || '—')}</span>
                    <span>Тип ученика</span><span>${esc(d.type || '—')}</span>
                    <span>Применение сертификата</span><span>${yesNo(d.hasCertificateApplied)}${d.certificateType ? ` (${esc(d.certificateType)})` : ''}</span>
                    <span>Первая оплата</span><span>${yesNo(honest)}</span>
                    <span>Тип продукта</span><span>${esc(d.productType || '—')}</span>
                </div>`;
            if (!$('compStudent').value) {
                $('compStudent').value = id;
                compLoadServices();
            }
        } catch (e) {
            if (run !== compCheckRun) return;
            box.dataset.state = 'err';
            const msg = /HTTP 40[13]/.test(e.message)
                ? 'Нет доступа — откройте billing-marketing.skyeng.ru и войдите'
                : e.message;
            box.textContent = `Ошибка: ${msg}`;
        } finally {
            if (run === compCheckRun) setBusy(btn, false);
        }
    }

    /* ---------- Создание окна (лениво, при первом открытии) ---------- */

    function hide() {
        if (win) win.style.display = 'none';
        resetConfirm();
    }

    function build() {
        win = typeof window.createWindow === 'function' || typeof createWindow === 'function'
            ? createWindow(WIN_ID, 'winTopComp', 'winLeftComp', WIN_HTML)
            : null;

        if (!win) {
            win = document.createElement('div');
            win.id = WIN_ID;
            win.className = 'extwindows';
            win.style.cssText = 'position:fixed;top:120px;left:295px;display:none;';
            win.innerHTML = WIN_HTML;
            document.body.appendChild(win);
        }
        win.classList.add('comp-window');

        ['compStudent', 'compService', 'compBudget'].forEach(id => {
            $(id).addEventListener('input', e => {
                const clean = e.target.value.replace(/\D+/g, '');
                if (clean !== e.target.value) e.target.value = clean;
                e.target.classList.remove('is-invalid');
            });
        });

        $('compAmount').addEventListener('input', e => {
            if (!e.target.dataset.free) e.target.value = e.target.value.replace(/[^\d.,]/g, '').replace(',', '.');
            e.target.classList.remove('is-invalid');
        });

        win.addEventListener('change', e => {
            if (e.target.matches?.('select, input')) e.target.classList.remove('is-invalid');
            if (e.target.name === 'compOp') $('compOps').classList.remove('is-invalid');
        });

        $('compDept').addEventListener('change', e => lsSet(COMP_LS.dept, e.target.value));
        $('compEmail').addEventListener('change', e => lsSet(COMP_LS.email, e.target.value.trim()));
        $('compBudget').addEventListener('change', e => lsSet(COMP_LS.budget, e.target.value.trim()));

        /* «Другое» и баллы — количество с валютой, разрешаем любой текст */
        $('compBonus').addEventListener('change', () => {
            const label = $('compBonus').selectedOptions[0]?.textContent || '';
            const free = /друг|балл/i.test(label);
            $('compAmount').dataset.free = free ? '1' : '';
            $('compAmountHint').textContent = free
                ? 'Для «Другое» и баллов укажите количество и валюту: «300 рублей», «50 баллов».'
                : 'Число без единиц: «500», а не «500 рублей».';
        });

        $('compStudent').addEventListener('change', compLoadServices);
        $('compService').addEventListener('input', () => { serviceOwner = $('compStudent').value.trim(); });
        $('compAddLink').addEventListener('click', () => {
            const ta = $('compComment');
            let chatId = '';
            try { chatId = getChatId() || ''; } catch { /* чат не выбран */ }
            if (!chatId) { notify('Сначала откройте чат', 'warning'); ta.focus(); return; }
            const link = `https://skyeng.autofaq.ai/tickets/assigned/${chatId}`;
            if (!ta.value.includes(link)) ta.value = `Обращение — ${link}\n${ta.value}`.trimEnd() + (ta.value ? '' : '\n');
            ta.focus();
        });

        $('compCheckId').addEventListener('input', e => {
            const clean = e.target.value.replace(/\D+/g, '');
            if (clean !== e.target.value) e.target.value = clean;
            e.target.classList.remove('is-invalid');
        });
        $('compCheckId').addEventListener('keydown', e => { if (e.key === 'Enter') compCheckHonest(); });
        $('compCheckBtn').addEventListener('click', compCheckHonest);
        $('compCheckResult').addEventListener('click', e => {
            if (e.target.closest('.comp-check-close')) $('compCheckResult').hidden = true;
        });
        $('hideComp').addEventListener('click', hide);
        $('compRefresh').addEventListener('click', () => compCheckAuth(true));
        $('compSend').addEventListener('click', compSend);
        $('compClear').addEventListener('click', () => compClear(false));
        $('compLogin').addEventListener('click', async () => {
            try {
                await compAsk({ action: 'yaForms:login', surveyId: COMP_FORM.surveyId });
                compLoginOpened = true;
                compSetAuth('loading', 'Войдите во вкладке Яндекса — проверю, когда вернётесь');
            } catch (e) {
                toast(e.message, 'error');
            }
        });

        /* Вернулись на вкладку после входа — перепроверяем сами */
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && win.style.display !== 'none' && compLoginOpened) {
                compLoginOpened = false;
                compCheckAuth(true);
            }
        }, window.cleanupRegistry?.signal ? { signal: window.cleanupRegistry.signal } : undefined);
    }

    /* ---------- Точка входа из меню ---------- */

    /* ---------- Ученик и услуга из открытого чата ---------- */
    let servicesFor = '';  // для какого ученика загружены услуги
    let serviceOwner = ''; // для какого ученика указана услуга в поле
    let compServices = { student: '', all: new Set(), open: new Set() };

    async function compFillFromChat() {
        cxAutofill($('compStudent'), cxChatUser().studentId);
        await compLoadServices();
    }

    /** Рабочие услуги ученика: одна — подставляем сами, несколько — предлагаем списком. */
    async function compLoadServices() {
        const id = $('compStudent').value.trim();
        if (serviceOwner && serviceOwner !== id) { // услуга прошлого ученика
            $('compService').value = '';
            $('compServiceList').replaceChildren();
            serviceOwner = '';
        }
        if (!/^\d{4,}$/.test(id) || id === servicesFor) return;
        servicesFor = id;
        const list = $('compServiceList');
        const service = $('compService');
        list.replaceChildren();
        if (service.value && service.value === service.dataset.auto) service.value = ''; // это услуга прошлого ученика
        try {
            const response = await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: `https://backend.skyeng.ru/api/persons/${id}/education-services/`,
                requestOptions: { method: 'GET' }
            }, 15_000);
            if ($('compStudent').value.trim() !== id) return; // ученика успели сменить
            const data = JSON.parse(response.fetchansver)?.data;
            if (!Array.isArray(data)) throw new Error('список услуг не распознан');
            const open = data.filter((s) => s?.id && s.stage !== 'lost' && !s.incorrectnessReason);
            list.replaceChildren(...open.map((s) => new Option(s.serviceTypeKey || '', s.id)));
            compServices = {
                student: id,
                all: new Set(data.map((s) => String(s?.id))),
                open: new Set(open.map((s) => String(s.id)))
            };
            if (open.length === 1) {
                cxAutofill(service, String(open[0].id));
                serviceOwner = id;
            }
        } catch (error) {
            servicesFor = '';
            console.warn('[Компенсация] Услуги не загрузились:', error);
        }
    }

    window.getCompensationPress = () => {
        if (!win) build();

        if (win.style.display !== 'none') {
            hide();
            return;
        }
        win.style.display = 'block';

        if (!$('compEmail').value) $('compEmail').value = lsGet(COMP_LS.email) || '';
        if (!$('compBudget').value) $('compBudget').value = lsGet(COMP_LS.budget) || COMP_FORM.budgetDefault;
        if (!compOptions.department.length) compApplyOptions(null);
        if (compAuthorized !== true) compCheckAuth(false);
        compFillFromChat();
    };
    console.log('[ChMAF] Компенсация загружена, press-функция:', typeof window.getCompensationPress);
})();
