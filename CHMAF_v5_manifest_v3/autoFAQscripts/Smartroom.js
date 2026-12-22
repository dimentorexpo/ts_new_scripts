// ============================================================
// ChMAF — SmartRoom: пожелание по улучшению в Google-форму
// Форма привязана к чату, из которого её открыли. Для каждого
// чата свой черновик: открыли в другом чате — там его клиент.
// ============================================================
(function () {
    'use strict';

    const WINDOW_ID = 'AF_Smartroomform';
    if (document.getElementById(WINDOW_ID)) return;

    const FORM_URL = 'https://docs.google.com/forms/u/1/d/e/1FAIpQLScnX8PdboJjcq2hgLmIyHvZoaqKXmgfp-6gGkyFjwJ1JYAK3Q/formResponse';
    const HELP_URL = 'https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971#id-%F0%9F%A7%A9%D0%A0%D0%B0%D1%81%D1%88%D0%B8%D1%80%D0%B5%D0%BD%D0%B8%D0%B5ChatMasterAutoFaq-smartroom%F0%9F%A6%90Smartroom';

    // Поля формы: значения уходят в Google-форму как есть, менять их нельзя
    const RADIOS = {
        type: { entry: 'entry.466256037', items: [['Ученик Adults', 'Adults'], ['Ученик Kids', 'Kids'], ['Ученик Premium', 'Premium'], ['Преподаватель', 'Препод.']] },
        format: { entry: 'entry.685236831', items: [['F2F', 'F2F'], ['F2G', 'F2G'], ['Вебинар', 'Вебинар'], ['ПУ', 'ПУ']] },
        eco: { entry: 'entry.156405977', items: [['Функционал платформы', 'Платформа'], ['Мобильное приложение IOS', 'iOS'], ['Мобильное приложение Android', 'Android']] }
    };

    // Тема → подтемы, которые к ней обычно подходят. Остальные тоже можно выбрать, они ниже в списке
    const TOPICS = {
        'Домашние задания': ['Интерфейс раздела домашки', 'Домашка', 'Навигация в домашке', 'План урока\\домашки', 'Сброс ответов', 'П не может изменить оценку', 'Баллы и картинки', 'Вложения'],
        'Интерфейс платформы': ['Плохой шрифт', 'Ширина доски', 'Масштабирование видео', 'Не видно какие уроки уже пройдены У', 'Предложения по улучшению'],
        'Функционал урока П': ['План урока', 'Перемешаны слайды в уроке', 'Нумерация степов в уроке', 'Заметки', 'Вход в урок', 'П не может изменить оценку', 'Урок'],
        'Функционал урока У': ['Вход в урок', 'Заметки', 'Словарь', 'Не находит словарь', 'Перевод слов на стороне У', 'Звуки', 'Повтор пройденного материала', 'Урок'],
        'Вернуть старую платформу': ['Нет', 'ОС', 'Информирование'],
        'Мобильное приложение Skyeng': ['Словарь', 'Нет прохождения тестов', 'Связь У с П', 'Звуки', 'Домашка']
    };
    const SUBTOPICS = [
        'Интерфейс раздела домашки', 'Нет', 'Перемешаны слайды в уроке', 'План урока', 'План урока\\домашки', 'Вложения', 'Домашка',
        'Информирование', 'Навигация в домашке', 'Не видно какие уроки уже пройдены У', 'П не может изменить оценку',
        'Предложения по улучшению', 'Сброс ответов', 'Вход в урок', 'Заметки', 'Масштабирование видео', 'Не находит словарь',
        'Нет отображения кол-ва символов', 'Нумерация степов в уроке', 'ОС', 'Плохой шрифт', 'Словарь', 'Урок', 'Ширина доски',
        'Баллы и картинки', 'Нет прохождения тестов', 'Повтор пройденного материала', 'Связь У с П', 'Звуки', 'Перевод слов на стороне У'
    ];

    const options = (list) => list.map((v) => `<option value="${chmafEsc(v)}">${chmafEsc(v)}</option>`).join('');
    const radio = (name) => `<div class="cx-seg" id="sr-${name}">${RADIOS[name].items.map(([v, t], i) =>
        `<input type="radio" name="sr-${name}" id="sr-${name}-${i}" value="${v}"><label for="sr-${name}-${i}" title="${v}">${t}</label>`).join('')}</div>`;

    createWindow(WINDOW_ID, 'winTopSmartroom', 'winLeftSmartroom', `
        <form class="cx" id="smartroom_form_menu" style="--w:440px" novalidate>
            ${cxHead('flask', 'SmartRoom', [
        ['refreshhashsmartform', 'refresh', 'Взять клиента из открытого чата'],
        ['clearsmartroomform', 'clear', 'Очистить форму'],
        ['smartroomforminstr', 'book', 'Инструкция']], 'hideMeSmartRoomForm')}
            <div class="cx-c">
                <div class="cx-r nw"><span id="sr-who"></span><b class="cx-el cx-g" id="sr-name"></b><span class="cx-t" id="sr-tag"></span></div>
                ${cxField('user', 'id="clientid" type="text" inputmode="numeric" placeholder="ID пользователя"')}
            </div>
            ${radio('type')}${radio('format')}${radio('eco')}
            <div class="cx-r nw">
                <label class="cx-f"><select id="cattwosmatrtoom" aria-label="Тема"><option value="">Тема</option>${options(Object.keys(TOPICS))}</select></label>
                <label class="cx-f"><select id="catthreesmatrtoom" aria-label="Подтема"></select></label>
            </div>
            <textarea class="cx-ta" id="fullcomentsmartroom" data-gramm="false" wt-ignore-input="true" placeholder="Что стоит изменить и почему?"></textarea>
            <div class="cx-r nw">
                <span class="cx-m cx-sm cx-g" id="smartroomformstatus" role="status" aria-live="polite"></span>
                <button type="submit" class="cx-b p" id="send2smartroom">${cxIcon('send')}<span>Отправить</span></button>
            </div>
        </form>`);

    const win = document.getElementById(WINDOW_ID);
    const $ = (id) => document.getElementById(id);
    const el = { id: $('clientid'), topic: $('cattwosmatrtoom'), sub: $('catthreesmatrtoom'), text: $('fullcomentsmartroom'), status: $('smartroomformstatus'), send: $('send2smartroom') };
    hideWindowOnClick(WINDOW_ID, 'hideMeSmartRoomForm');
    hideWindowOnDoubleClick(WINDOW_ID);

    const drafts = new Map();   // chatId → поля формы
    let chat = { chatId: '', name: '', type: '' };
    let sending = false;
    // Ответа не дождались: дошла ли отправка, неизвестно. Повторить можно только после «Очистить»
    let uncertain = false;

    const picked = (name) => win.querySelector(`input[name="sr-${name}"]:checked`)?.value || '';
    const pick = (name, value) => win.querySelectorAll(`input[name="sr-${name}"]`).forEach((r) => { r.checked = r.value === value; });

    function setStatus(text = '', tone = '') {
        el.status.textContent = text;
        el.status.style.color = tone === 'bad' ? '#fca5a5' : tone === 'ok' ? '#86efac' : '';
    }

    function fillSubtopics(value = '') {
        const main = TOPICS[el.topic.value] || [];
        const rest = SUBTOPICS.filter((s) => !main.includes(s));
        el.sub.innerHTML = '<option value="">Подтема</option>' + (main.length
            ? `<optgroup label="Обычно подходят">${options(main)}</optgroup><optgroup label="Остальные">${options(rest)}</optgroup>`
            : options(rest));
        el.sub.value = value;
    }

    const readForm = () => ({ id: el.id.value, type: picked('type'), format: picked('format'), eco: picked('eco'), topic: el.topic.value, sub: el.sub.value, text: el.text.value });
    function writeForm(d = {}) {
        el.id.value = d.id || '';
        for (const name of Object.keys(RADIOS)) pick(name, d[name] || '');
        el.topic.value = d.topic || '';
        fillSubtopics(d.sub || '');
        el.text.value = d.text || '';
        win.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
    }

    function clientType(user) {
        if (user.type === 'teacher') return 'Преподаватель';
        const v = user.vertical.toLowerCase();
        if (user.type === 'parent' || (user.type === 'student' && v.includes('kid'))) return 'Ученик Kids';
        if (user.type === 'student' && v.includes('premium')) return 'Ученик Premium';
        if (user.type === 'student' && v.includes('adult')) return 'Ученик Adults';
        return '';
    }

    function drawChat() {
        let now = '';
        try { now = getChatId() || ''; } catch { /* чат не выбран */ }
        $('sr-who').innerHTML = cxWho(chat.type);
        $('sr-name').textContent = chat.name || (chat.chatId ? 'Имя не определено' : 'Чат не выбран');
        const tag = $('sr-tag');
        const same = chat.chatId && now === chat.chatId;
        tag.hidden = !chat.chatId;
        tag.className = `cx-t ${same ? 'ok' : 'wr'}`;
        tag.textContent = same ? 'открытый чат' : 'сейчас открыт другой чат';
    }

    /** Переключает форму на открытый чат. force — взять ID и тип из чата, даже если они введены руками. */
    function bindChat(force = false) {
        const user = cxChatUser();
        if (user.chatId !== chat.chatId) {
            if (chat.chatId) drafts.set(chat.chatId, readForm());
            if (user.chatId || chat.chatId) writeForm(drafts.get(user.chatId));
        }
        chat = user;
        if (user.id && (force || !el.id.value)) el.id.value = user.id;
        const type = clientType(user);
        if (type && (force || !picked('type'))) pick('type', type);
        drawChat();
        return Boolean(user.id);
    }

    function clearForm() {
        if (sending) return;
        uncertain = false;
        el.send.disabled = false;
        drafts.delete(chat.chatId);
        writeForm();
        bindChat();
        setStatus();
    }

    function validate() {
        const checks = [
            [$('sr-type'), picked('type')], [$('sr-format'), picked('format')], [$('sr-eco'), picked('eco')],
            [el.id.closest('.cx-f'), /^\d{3,}$/.test(el.id.value.trim())],
            [el.topic.closest('.cx-f'), el.topic.value], [el.sub.closest('.cx-f'), el.sub.value],
            [el.text, el.text.value.trim().length >= 3]
        ];
        checks.forEach(([node, ok]) => node.classList.toggle('bad', !ok));
        const wrong = checks.find(([, ok]) => !ok);
        if (wrong) {
            setStatus('Заполните выделенное', 'bad');
            (wrong[0].querySelector?.('input, select') || wrong[0]).focus();
        }
        return !wrong;
    }

    async function submit(event) {
        event.preventDefault();
        if (sending || uncertain || !validate()) return;
        const target = chat.chatId; // заметка уйдёт в чат, для которого заполняли форму
        const d = readForm();
        const body = new URLSearchParams({
            'entry.505070950': d.id.trim(),
            'entry.1879097323': d.text.trim(),
            'entry.1625340245': d.topic,
            'entry.478427702': d.sub,
            [RADIOS.type.entry]: d.type,
            [RADIOS.format.entry]: d.format,
            'entry.876256156': 'Пожелание по улучшению',
            [RADIOS.eco.entry]: d.eco
        }).toString();

        sending = true;
        el.send.disabled = true;
        setStatus('Отправляю…');
        try {
            await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: FORM_URL,
                requestOptions: { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body }
            }, 20_000);
        } catch (error) {
            console.error('[SmartRoom] Пожелание не отправлено:', error);
            uncertain = Boolean(error.isTimeout);
            setStatus(uncertain
                ? 'Ответа нет. Проверьте документ «Пожелания Смартрум», для повтора нажмите «Очистить»'
                : `Не отправлено: ${error.message}`, 'bad');
            return;
        } finally {
            sending = false;
            el.send.disabled = uncertain;
        }
        drafts.delete(target);
        writeForm();
        setStatus();
        win.style.display = 'none';
        if (target && typeof sendCommentQuiet === 'function') sendCommentQuiet('Отправка в документ "Пожелания Смартрум" прошла успешно', target);
        notify('Пожелание отправлено', 'success');
    }

    win.querySelector('form').addEventListener('submit', submit);
    win.addEventListener('input', (event) => {
        event.target.closest('.bad')?.classList.remove('bad');
        if (!uncertain) setStatus();
    });
    el.topic.addEventListener('change', () => fillSubtopics(el.sub.value));
    $('clearsmartroomform').addEventListener('click', clearForm);
    $('refreshhashsmartform').addEventListener('click', () => {
        const ok = bindChat(true);
        setStatus(ok ? 'Клиент взят из открытого чата' : 'В открытом чате нет ID клиента', ok ? 'ok' : 'bad');
    });
    $('smartroomforminstr').addEventListener('click', () => window.open(HELP_URL, '_blank', 'noopener,noreferrer'));

    let watch = 0;
    window.getsmartroomformButtonPress = () => {
        const open = cxToggle(WINDOW_ID);
        clearInterval(watch);
        if (!open) return;
        if (!uncertain) setStatus();
        bindChat();
        watch = setInterval(() => {
            if (win.style.display === 'none') clearInterval(watch); else drawChat();
        }, 1000);
    };
    fillSubtopics();
})();
