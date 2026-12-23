/**
 * Smartroom.js — форма «Smartroom: пожелания» преподавателей.
 * Ответ уходит в Google-форму (через bg.js). ID и комментарий подставляются из открытой карточки/задачи CRM.
 *
 * С 18.11.2026 пожелания учеников вручную не передаём: их направляют на доску идей (IDEAS_URL).
 * Варианты ниже должны слово в слово совпадать с Google-формой — чужой вариант она не примет.
 * Сверено с формой 23.12.2026.
 */
(function () {
    'use strict';

    const FORM_URL = 'https://docs.google.com/forms/u/1/d/e/1FAIpQLScnX8PdboJjcq2hgLmIyHvZoaqKXmgfp-6gGkyFjwJ1JYAK3Q/formResponse';
    const HELP_URL = 'https://confluence.skyeng.link/pages/viewpage.action?pageId=316713627#id-%F0%9F%A7%A9%D0%A0%D0%B0%D1%81%D1%88%D0%B8%D1%80%D0%B5%D0%BD%D0%B8%D0%B5CRMHelper-%F0%9F%A6%90Smartroom%3A%D0%BF%D0%BE%D0%B6%D0%B5%D0%BB%D0%B0%D0%BD%D0%B8%D1%8F%D0%B8%D0%BD%D0%B5%D0%B3%D0%B0%D1%82%D0%B8%D0%B2';

    const IDEAS_URL = 'https://ux.skyeng.ru/feedback';
    const IDEAS_HELP_URL = 'https://confluence.skyeng.link/pages/viewpage.action?pageId=442718540'; // шаблоны ответа ученику

    const CLIENT_TYPES = [['typeteach', 'Преподаватель'], ['typestud', 'Ученик']];
    const FORMATS = [['formatF2F', 'F2F'], ['formatF2G', 'F2G'], ['formatvebinar', 'Вебинар'], ['formatPU', 'ПУ']];
    const TOPICS = ['Домашние задания', 'Интерфейс платформы', 'Функционал урока П', 'Вернуть старую платформу'];
    const SUBTOPICS = ['Интерфейс раздела домашки', 'Нет', 'Перемешаны слайды в уроке', 'План урока', 'План урока\\домашки', 'Вложения', 'Домашка', 'Информирование', 'Навигация в домашке', 'Не видно какие уроки уже пройдены У', 'П не может изменить оценку', 'Предложения по улучшению', 'Сброс ответов', 'Вход в урок', 'Заметки', 'Масштабирование видео', 'Не находит словарь', 'Нет отображения кол-ва символов', 'Нумерация степов в уроке', 'ОС', 'Плохой шрифт', 'Словарь', 'Урок', 'Ширина доски', 'Баллы и картинки', 'Нет прохождения тестов', 'Повтор пройденного материала', 'Связь У с П', 'Звуки', 'Перевод слов на стороне У'];

    const choices = (name, items) => items.map(([id, value]) =>
        `<label class="crm-choice"><input type="radio" name="${name}" id="${id}" value="${crmEsc(value)}"><span>${crmEsc(value)}</span></label>`
    ).join('');

    const options = (items) => '<option value="" disabled selected>Выберите…</option>' +
        items.map((v) => `<option value="${crmEsc(v)}">${crmEsc(v)}</option>`).join('');

    const html = `
        ${crmWinHeader({
            icon: '🦐',
            title: 'Smartroom: пожелания',
            tools: crmToolButton('refreshhashsmartform', crmIcon('refresh', 15), 'Подставить ID и комментарий из открытой задачи') +
                   crmToolButton('clearsmartroomform', crmIcon('clear', 15), 'Очистить форму') +
                   crmToolButton('smartroomforminstr', crmIcon('help', 15), 'Инструкция'),
            closeId: 'hideMeSmartRoomForm'
        })}
        <div class="crm-body" id="smartroom_form_menu">
            <div class="crm-section-title">Кто обратился</div>
            <div class="crm-choices" id="smartroomuser">${choices('typetoform', CLIENT_TYPES)}</div>

            <div class="crm-note crm-hidden" id="smartroomstudent" data-tone="info" style="margin-top:12px; white-space:normal">Пожелания учеников вручную не передаём. Подскажите ученику страницу «Идеи учеников и планы»: в личном кабинете «Помощь» → «Предложить улучшение».
                <div class="crm-row" style="margin-top:10px">
                    <button type="button" class="crm-btn crm-btn-primary" id="smartroomideas">${crmIcon('copy', 14)} Скопировать ссылку на доску идей</button>
                    <button type="button" class="crm-btn" id="smartroomideashelp">${crmIcon('external', 14)} Шаблоны ответа</button>
                </div>
            </div>

            <div id="smartroomteacher">
            <div class="crm-section-title" style="margin-top:12px">Формат обучения</div>
            <div class="crm-choices" id="smartroomformat">${choices('formattoform', FORMATS)}</div>

            <div class="crm-row" style="margin-top:12px; align-items:flex-start">
                <label class="crm-grow"><span class="crm-section-title" style="display:block">ID преподавателя</span>
                    <input class="crm-input crm-mono" id="clientid" placeholder="Например, 12345678" autocomplete="off" inputmode="numeric"></label>
            </div>

            <div class="crm-row" style="margin-top:10px; align-items:flex-start">
                <label class="crm-grow"><span class="crm-section-title" style="display:block">Тема</span>
                    <select class="crm-select" id="cattwosmatrtoom">${options(TOPICS)}</select></label>
                <label class="crm-grow"><span class="crm-section-title" style="display:block">Подтема</span>
                    <select class="crm-select" id="catthreesmatrtoom">${options(SUBTOPICS)}</select></label>
            </div>

            <label style="display:block; margin-top:10px"><span class="crm-section-title" style="display:block">Комментарий</span>
                <textarea class="crm-textarea" id="fullcomentsmartroom" rows="4" placeholder="Что именно предлагает преподаватель" data-gramm="false"></textarea></label>

            <button type="button" class="crm-btn crm-btn-primary crm-btn-block" id="send2smartroom" style="margin-top:12px; height:36px">Отправить в документ</button>
            </div>
        </div>`;

    createWindowCRM('AF_Smartroomform', 'winTopSmartroom', 'winLeftSmartroom', html);
    const win = document.getElementById('AF_Smartroomform');
    win.style.width = '500px';
    hideWindowOnDoubleClick('AF_Smartroomform');
    hideWindowOnClick('AF_Smartroomform', 'hideMeSmartRoomForm');

    const $ = (id) => document.getElementById(id);
    $('clientid').addEventListener('input', (e) => onlyNumbers(e.target));

    /* ---------- Данные со страницы CRM ---------- */

    let autoComment = ''; // комментарий, который подставили сами: его можно заменить, правку оператора — нет
    let unsure = false;   // прошлая отправка осталась без подтверждения

    function setClientType(id) {
        $(id).checked = true;
        syncClientType();
    }

    /** Ученику показываем подсказку вместо формы. */
    function syncClientType() {
        const student = $('typestud').checked;
        $('smartroomstudent').classList.toggle('crm-hidden', !student);
        $('smartroomteacher').classList.toggle('crm-hidden', student);
    }

    function commentFromTask() {
        if (location.pathname.split('/')[4] !== 'task') return '';
        const row = crmFindCommentRow();
        return row ? row.innerText.replace(/^Комментарий\s*/, '').trim() : '';
    }

    /**
     * Данные из открытой карточки или задачи. Открыт другой человек — форма начинается заново.
     * Тот же — набранное остаётся; force (кнопка в шапке) подставляет комментарий задачи поверх правок.
     */
    function fillFromPage(force = false) {
        const personId = crmPersonIdFromUrl();
        const current = $('clientid').value.trim();
        if (personId && current && current !== personId) clearForm();
        if (personId) $('clientid').value = personId;

        const comment = $('fullcomentsmartroom');
        const text = commentFromTask();
        const untouched = !comment.value.trim() || comment.value === autoComment;
        if (force ? text : untouched) comment.value = autoComment = text;

        const role = [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().toLowerCase());
        const teacher = role.includes('преподаватель') || !!document.querySelector('div[data-qa="is-teacher-badge"]');
        if (teacher) setClientType('typeteach');
        else if (role.includes('ученик') || role.includes('родитель')) setClientType('typestud');
    }

    function clearForm() {
        win.querySelectorAll('input[type="radio"]').forEach((r) => { r.checked = false; });
        setClientType('typeteach');
        $('cattwosmatrtoom').selectedIndex = 0;
        $('catthreesmatrtoom').selectedIndex = 0;
        $('clientid').value = '';
        $('fullcomentsmartroom').value = autoComment = '';
        unsure = false;
        win.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    }

    /* ---------- Отправка ---------- */

    const checked = (name) => {
        const el = win.querySelector(`input[name="${name}"]:checked`);
        return el ? el.value : '';
    };

    function validate() {
        const rules = [
            ['smartroomformat', !!checked('formattoform')],
            ['clientid', $('clientid').value.trim().length >= 3],
            ['cattwosmatrtoom', !!$('cattwosmatrtoom').value],
            ['catthreesmatrtoom', !!$('catthreesmatrtoom').value],
            ['fullcomentsmartroom', $('fullcomentsmartroom').value.trim().length >= 3]
        ];
        rules.forEach(([id, ok]) => $(id).classList.toggle('is-invalid', !ok));
        return rules.every(([, ok]) => ok);
    }

    // Выбор снимает подсветку ошибки с группы.
    win.addEventListener('change', (e) => {
        const group = e.target.closest('.crm-choices') || e.target;
        group.classList.remove('is-invalid');
        if (e.target.name === 'typetoform') syncClientType();
    });

    $('send2smartroom').onclick = async () => {
        const btn = $('send2smartroom');
        if (btn.disabled || $('typestud').checked) return;
        if (!validate()) {
            crmToast('Заполните выделенные поля', 'warning', { title: 'Smartroom' });
            return;
        }
        if (unsure && !(await crmConfirm({
            title: 'Отправить ещё раз?',
            message: 'Прошлый ответ мог записаться, хотя Google этого не подтвердил. Повторная отправка может создать второй такой же.',
            okText: 'Отправить ещё раз'
        }))) return;

        const body = new URLSearchParams({
            'entry.505070950': $('clientid').value.trim(),
            'entry.1879097323': $('fullcomentsmartroom').value.trim(),
            'entry.1625340245': $('cattwosmatrtoom').value,
            'entry.478427702': $('catthreesmatrtoom').value,
            'entry.466256037': 'Преподаватель',
            'entry.685236831': checked('formattoform'),
            'entry.876256156': 'Пожелание по улучшению',
            'entry.156405977': 'Функционал платформы'
        }).toString();

        crmSetBusy(btn, true);
        try {
            const res = await crmRequestFull(FORM_URL, {
                method: 'POST',
                headers: { 'content-type': 'application/x-www-form-urlencoded' },
                body
            });
            if (crmIsLoginPage(res)) throw new Error('Google просит войти в аккаунт');
            // Форма вернулась вместо подтверждения — ответ не принят.
            if (/<form[^>]+action="[^"]*formResponse/i.test(res.text)) throw new Error('Google-форма не приняла ответ');
            if (/closedform/i.test(res.url) || /больше не принима|no longer accepting/i.test(res.text)) throw new Error('форма закрыта и больше не принимает ответы');
            // Страница «Ответ записан» со ссылкой «Отправить ещё один ответ»
            if (!/usp=form_confirm|Ответ записан|response has been recorded/i.test(res.text)) {
                throw Object.assign(new Error('Google не подтвердил запись'), { unsure: true });
            }
            crmToast('Пожелание записано в документ Smartroom', 'success', { title: 'Smartroom' });
            clearForm();
            crmHideWindow(win);
        } catch (e) {
            unsure = !!e.unsure || e.status >= 500 || (!e.status && /не ответил/.test(e.message));
            if (unsure) {
                crmToast(`${e.message}. Ответ мог записаться: проверьте документ, прежде чем отправлять снова.`, 'warning', { title: 'Smartroom', duration: 12000 });
            } else {
                const changed = e.status === 400 ? ' Возможно, в Google-форме поменялись варианты ответов.' : '';
                crmToast(`Не отправлено: ${e.message}.${changed}`, 'error', { title: 'Smartroom' });
            }
        } finally {
            crmSetBusy(btn, false);
        }
    };

    $('clearsmartroomform').onclick = clearForm;
    $('refreshhashsmartform').onclick = () => fillFromPage(true);
    $('smartroomideas').onclick = async () => {
        if (await crmCopy(IDEAS_URL)) crmToast('Ссылка на доску идей скопирована', 'success', { duration: 2200 });
        else crmToast('Не удалось скопировать ссылку', 'error');
    };
    $('smartroomideashelp').onclick = () => window.open(IDEAS_HELP_URL, '_blank', 'noopener');
    setClientType('typeteach');
    $('smartroomforminstr').onclick = () => window.open(HELP_URL, '_blank', 'noopener');

    $('smartroomformCRM').onclick = () => {
        if (crmToggleWindow(win)) fillFromPage();
    };
})();
