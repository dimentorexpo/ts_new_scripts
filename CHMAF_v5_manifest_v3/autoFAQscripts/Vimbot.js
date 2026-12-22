// ============================================================
// ChMAF — Vimbot: сообщение ученику в чат Vimbox от бота
// ============================================================
(function () {
    'use strict';

    const API = 'https://communications.skyeng.ru/gateway/widget/vimbot';

    createWindow('AF_Vimbot', 'winTopVimbot', 'winLeftVimbot', `
        <div class="cx" style="--w:430px">
            ${cxHead('bot', 'Сообщение в Vimbox', [['clearVimbotMenu', 'clear', 'Очистить']], 'hideVimbot')}
            <div class="cx-r nw">
                ${cxField('user', 'id="uIdToVimbot" inputmode="numeric" placeholder="ID получателя"')}
                <button type="button" class="cx-b" id="vimbot-from-chat" title="Взять ID из открытого чата">Из чата</button>
            </div>
            <div class="cx-c" id="chattype" hidden></div>
            <textarea class="cx-ta" id="textToVimbotSend" style="min-height:110px" placeholder="Текст сообщения"></textarea>
            <div class="cx-r nw">
                <span class="cx-m cx-sm cx-g" id="vimbot-len"></span>
                <button type="button" class="cx-b" id="GetTexttmplt" title="Взять текст из поля ответа">${cxIcon('copy')}Из ответа</button>
                <button type="button" class="cx-b p" id="sendToVimbotFromCRM">${cxIcon('send')}<span>Отправить</span></button>
            </div>
        </div>`);
    hideWindowOnClick('AF_Vimbot', 'hideVimbot');
    hideWindowOnDoubleClick('AF_Vimbot');

    const $ = (id) => document.getElementById(id);
    const win = $('AF_Vimbot');
    const input = $('uIdToVimbot');
    const text = $('textToVimbotSend');
    const guard = cxGuard();
    let timer = 0;
    let target = null; // { id, ready: Promise<{ chat: true|false|null, person }> } — всегда про ID, который в поле

    async function request(path, requestOptions) {
        return (await chmafBgOk({ action: 'getFetchRequest', fetchURL: `${API}${path}`, requestOptions: { credentials: 'include', ...requestOptions } })).fetchansver;
    }

    /** Есть ли у человека чат поддержки. null — узнать не удалось. */
    async function hasSupportChat(id) {
        try {
            const { data } = JSON.parse(await request(`/users/${id}/channels`, { method: 'GET' }));
            return Boolean(data?.some?.((item) => item.label === 'Support chat'));
        } catch (error) {
            console.warn('[Vimbot] Чат не проверен:', error);
            return null;
        }
    }

    function draw(state) {
        const box = $('chattype');
        box.hidden = !state;
        if (!state) return;
        const { person, chat } = state;
        const tag = state.loading ? '<span class="cx-t">Проверяю…</span>'
            : chat ? '<span class="cx-t ok">Чат есть</span>'
                : chat === false ? '<span class="cx-t bd">Чата нет</span>' : '<span class="cx-t wr">Чат не проверен</span>';
        box.innerHTML = `<div class="cx-r nw">${cxWho(person?.type)}<b class="cx-el cx-g">${chmafEsc(person?.name || (state.loading ? 'Ищу имя…' : 'Имя не найдено'))}</b>${tag}</div>`;
    }

    /** Проверяет получателя. Прошлая проверка сбрасывается сразу, поэтому к новому ID не относится. */
    function check(id) {
        clearTimeout(timer);
        const isMine = guard.next();
        target = null;
        if (id.length < 4) return draw(null);
        draw({ loading: true });
        const ready = Promise.all([hasSupportChat(id), cxPerson(id).catch(() => null)]).then(([chat, person]) => {
            if (isMine()) draw({ chat, person });
            return { chat, person };
        });
        target = { id, ready };
    }

    async function send() {
        const id = input.value.trim();
        const body = text.value.trim();
        if (id.length < 4) return notify('Введите ID получателя', 'warning');
        if (!body) return notify('Введите текст сообщения', 'warning');

        const button = $('sendToVimbotFromCRM');
        const label = button.querySelector('span');
        button.disabled = true;
        label.textContent = 'Проверяю…';
        try {
            if (target?.id !== id) check(id);
            const { chat, person } = await target.ready;
            if (input.value.trim() !== id) return; // пока проверяли, ID поменяли
            if (!chat && !(await chmafDialog.confirm({
                title: chat === false ? 'Чата поддержки нет' : 'Не удалось проверить чат',
                message: `Всё равно отправить: ${person?.name || `ID ${id}`}?`,
                okText: 'Отправить',
                danger: true
            }))) return;
            label.textContent = 'Отправляю…';
            await request('/send/from-bot', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chatType: 'customer_support', recipientId: Number(id), text: body, attachments: [] })
            });
            notify(`Отправлено: ${person?.name || `ID ${id}`}`, 'success');
            text.value = '';
            count();
        } catch (error) {
            console.error('[Vimbot] Не отправлено:', error);
            notify(error.isTimeout ? 'Ответа нет: проверьте чат, прежде чем отправлять ещё раз' : `Не отправлено: ${error.message}`, 'error');
        } finally {
            button.disabled = false;
            label.textContent = 'Отправить';
        }
    }

    const count = () => { $('vimbot-len').textContent = text.value ? `Знаков: ${text.value.length}` : ''; };

    function open(id) {
        win.style.display = 'block';
        if (id) { input.value = id; check(id); } else input.focus();
    }

    input.addEventListener('input', () => {
        input.value = input.value.replace(/\D/g, '');
        clearTimeout(timer);
        guard.cancel();
        target = null;
        draw(null);
        if (input.value.length > 3) timer = setTimeout(() => check(input.value), 600);
    });
    text.addEventListener('input', count);
    $('sendToVimbotFromCRM').addEventListener('click', send);
    $('GetTexttmplt').addEventListener('click', () => {
        const from = $('inp')?.value;
        if (!from) return notify('Поле ответа пустое', 'info');
        text.value = from;
        count();
    });
    $('vimbot-from-chat').addEventListener('click', () => {
        const { id } = cxChatUser();
        if (id) open(id); else notify('В открытом чате нет ID клиента', 'warning');
    });
    $('clearVimbotMenu').addEventListener('click', () => {
        input.value = text.value = '';
        check('');
        count();
    });
    $('openVimbotWindows')?.addEventListener('click', () => {
        if (cxToggle('AF_Vimbot') && cxAutofill(input, cxChatUser().id)) check(input.value);
    });
    $('openVimbotWindowsUserinfo')?.addEventListener('click', () => open($('idstudent')?.value.trim()));
})();
