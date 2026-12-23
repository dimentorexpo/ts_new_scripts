const win_FrozeChat = `
<div class="cx" style="--w:430px">
    ${cxHead('clock', 'Автоответ', [['clearallchathash', 'clear', 'Удалить все таймеры']], 'hidefrozechat')}
    <div class="cx-r nw">
        ${cxField('chat', 'id="chatfrozehash" type="text" placeholder="Хеш чата или ссылка"')}
        <button type="button" class="cx-b" id="fz-current" title="Взять чат, который открыт сейчас">${cxIcon('pin')}Текущий чат</button>
    </div>
    <textarea class="cx-ta" id="chatfrozemsg" placeholder="Текст автоответа"></textarea>
    <div class="cx-r" id="fz-default-row" hidden><span class="cx-g"></span>
        <button type="button" class="cx-b s" id="fz-reset" title="Вернуть стандартный текст">${cxIcon('undo')}Стандартный</button>
        <button type="button" class="cx-b s" id="fz-save-default" title="Подставлять этот текст всегда">${cxIcon('save')}Сделать стандартным</button></div>
    <div class="cx-r nw">
        ${cxSeg('fz-minutes', [['3', '3'], ['6', '6'], ['10', '10'], ['15', '15']], '6')}
        <label class="cx-f" style="flex:0 1 66px"><input id="frozetimer" type="number" min="1" max="120" value="6" aria-label="Минут"></label><span class="cx-m">мин</span>
        <button type="button" class="cx-b p cx-g" id="freezechat">${cxIcon('play')}Запустить</button>
    </div>
    <div class="cx-li" id="chathastable"></div>
</div>`;

createWindow('AF_FrozeChat', 'winTopFrozeChat', 'winLeftFrozeChat', win_FrozeChat);
hideWindowOnDoubleClick('AF_FrozeChat');
hideWindowOnClick('AF_FrozeChat', 'hidefrozechat');

// ============================================================
// АВТООТВЕТ ПО ТАЙМЕРУ
//  • Таймеры сохраняются в localStorage и переживают перезагрузку страницы.
//  • Перед отправкой проверяется, не ответил ли оператор в чате сам после
//    запуска таймера, — если ответил, автоответ отменяется.
//  • Уходит только в чат, который ещё за вами, и только от того, кто поставил таймер.
//  • Несколько вкладок AutoFAQ не отправят один автоответ дважды:
//    вкладка «захватывает» таймер перед отправкой.
// ============================================================

const FZ_STORAGE_KEY = 'AF_autoRespondTimers';
const FZ_DEFAULT_RESPONSE = 'Извините за ожидание! Мне нужно еще немного времени, но я уже почти готов с ответом. Спасибо за ваше понимание! 🙏😊';
const FZ_MAX_LATE_MS = 10 * 60 * 1000;   // опоздали больше чем на 10 мин (страница была закрыта) — не отправляем
const FZ_REPLY_CHECK_MS = 30 * 1000;     // как часто проверять, не ответил ли оператор
const FZ_CLAIM_TTL_MS = 60 * 1000;       // «захват» таймера вкладкой на время отправки

const FZ_TEXT_KEY = 'AF_autoRespondText';  // свой стандартный текст

function getbutFrozeChatButtonPress() {
    if (cxToggle('AF_FrozeChat')) window.__FrozeChatState.useCurrentChat?.();
}
window.getbutFrozeChatButtonPress = getbutFrozeChatButtonPress;

(function initAutoRespond() {
    if (window.__FrozeChatState?.isInitialized) return;

    const TAB_ID = Math.random().toString(36).slice(2);

    const state = window.__FrozeChatState = {
        timers: new Map(),   // hash → { timeoutId }
        pending: new Set(),  // хэши, для которых идёт создание таймера
        isInitialized: true
    };

    const nameOf = (hash) => getRec(hash)?.name || `чата ${hash.slice(0, 8)}…`;
    const notify = (msg, type = 'message') => {
        if (typeof createAndShowButton === 'function') createAndShowButton(msg, type);
        else console.log('[AutoRespond]', msg);
    };

    // ---------- Хранилище ----------
    const loadAll = () => {
        const obj = readJsonLocal(FZ_STORAGE_KEY, {});
        return obj && typeof obj === 'object' ? obj : {};
    };
    const saveAll = (all) => {
        try {
            localStorage.setItem(FZ_STORAGE_KEY, JSON.stringify(all));
        } catch (e) {
            console.warn('[AutoRespond] Не удалось сохранить таймеры:', e);
        }
    };
    const getRec = (hash) => loadAll()[hash] || null;
    const putRec = (hash, rec) => { const all = loadAll(); all[hash] = rec; saveAll(all); };
    const delRec = (hash) => { const all = loadAll(); if (hash in all) { delete all[hash]; saveAll(all); } };

    // ---------- Сообщения оператора в чате ----------
    // Снимок «сколько ответов оператора было на момент запуска таймера».
    // Сравниваем количество, а не время: так не мешает разница часов
    // между компьютером и сервером AutoFAQ.
    // Что считать ответом оператора — chmafIsOperatorAnswer() в utils.js, то же правило, что для AFRT
    const msgTime = (m) => {
        const t = m?.ts ?? m?.createdAt ?? m?.time;
        const n = typeof t === 'number' ? t : Date.parse(t);
        return Number.isFinite(n) ? n : 0;
    };
    const takeSnapshot = (conv) => {
        if (!Array.isArray(conv?.messages)) return null;
        const ops = conv.messages.filter(chmafIsOperatorAnswer);
        return { count: ops.length, lastTs: ops.reduce((max, m) => Math.max(max, msgTime(m)), 0) };
    };
    // true — оператор ответил после запуска; false — нет; null — не удалось понять
    const operatorRepliedSince = (conv, baseline) => {
        const snap = takeSnapshot(conv);
        if (!snap || !baseline) return null;
        return snap.count > baseline.count || snap.lastTs > baseline.lastTs;
    };

    const myId = () => (typeof operatorId !== 'undefined' && operatorId ? String(operatorId) : '');
    /** Таймер поставил другой оператор на этом же компьютере. */
    const isForeign = (rec) => Boolean(rec?.owner && myId() && rec.owner !== myId());

    /** Почему автоответ больше не нужен, или '' — можно отправлять. */
    function cancelReason(conv, rec) {
        if (/closed/i.test(String(conv.status ?? ''))) return 'чат уже закрыт';
        const owner = rec.owner || myId();
        if (owner && 'operatorId' in conv && String(conv.operatorId ?? '') !== owner) return 'чат уже не ваш';
        return operatorRepliedSince(conv, rec.baseline) === true ? 'вы уже ответили клиенту' : '';
    }

    const fetchConversation = async (hash) => {
        if (typeof doOperationsWithConversations !== 'function') {
            throw new Error('doOperationsWithConversations недоступна');
        }
        return doOperationsWithConversations(hash);
    };

    async function sendMessage(sessionId, hash, message) {
        // Через общий слой: FormData вместо ручного multipart,
        // диагностика неуспешных ответов и авто-ретрай с обновлённым CSRF
        const response = await sendAnswersRequest({
            sessionId,
            conversationId: hash,
            text: message
        });

        if (!response.ok) {
            throw new Error(`AutoReply send failed: HTTP ${response.status}`);
        }

        return response;
    }

    // ---------- Планирование ----------
    function unschedule(hash) {
        clearTimeout(state.timers.get(hash)?.timeoutId);
        state.timers.delete(hash);
    }

    function schedule(hash, delayOverride = null) {
        unschedule(hash);
        const rec = getRec(hash);
        if (!rec) return;
        const delay = delayOverride ?? Math.max(0, rec.endTime - Date.now());
        state.timers.set(hash, { timeoutId: setTimeout(() => fire(hash), Math.min(delay, 2 ** 31 - 1)) });
    }

    function finish(hash) {
        unschedule(hash);
        delRec(hash);
        updateChatsList();
    }

    function cancelTimer(hash, reason) {
        const who = nameOf(hash);
        finish(hash);
        notify(`Автоответ для ${who} отменён: ${reason}`, reason === 'вы уже ответили клиенту' ? 'info' : 'warning');
    }

    // Отправка не удалась: снимаем таймер и явно сообщаем, чтобы его можно было запустить заново
    function failTimer(hash, reason = '') {
        const who = nameOf(hash);
        finish(hash);
        notify(`Автоответ для ${who} НЕ отправлен${reason ? ` (${reason})` : ''} — таймер снят, запустите заново или ответьте вручную`, 'error');
    }

    // Чат перед отправкой читаем до трёх раз: без проверки можно ответить поверх оператора или в закрытый чат
    const FZ_READ_DELAYS = [0, 3000, 6000];
    async function readBeforeSend(hash) {
        for (const delay of FZ_READ_DELAYS) {
            if (delay) await new Promise(r => setTimeout(r, delay));
            const rec = getRec(hash);
            if (!rec || (rec.claimedBy && rec.claimedBy !== TAB_ID)) return null; // удалили или перехватила другая вкладка
            rec.claimedBy = TAB_ID;
            rec.claimedAt = Date.now();
            putRec(hash, rec);
            try {
                return await fetchConversation(hash);
            } catch (e) {
                console.warn('[AutoRespond] Не удалось прочитать чат перед отправкой:', e);
            }
        }
        return null;
    }

    // Захват таймера вкладкой: если открыто несколько вкладок, отправит только одна
    async function claim(hash) {
        const rec = getRec(hash);
        if (!rec) return null;
        if (rec.claimedBy && rec.claimedBy !== TAB_ID && Date.now() - rec.claimedAt < FZ_CLAIM_TTL_MS) return null;

        rec.claimedBy = TAB_ID;
        rec.claimedAt = Date.now();
        putRec(hash, rec);

        await new Promise(r => setTimeout(r, 150 + Math.random() * 250));
        const again = getRec(hash);
        return again && again.claimedBy === TAB_ID ? again : null;
    }

    function release(hash) {
        const rec = getRec(hash);
        if (rec && rec.claimedBy === TAB_ID) {
            delete rec.claimedBy;
            delete rec.claimedAt;
            putRec(hash, rec);
        }
    }

    async function fire(hash) {
        state.timers.delete(hash);

        const rec = await claim(hash);
        if (!rec) {
            // Таймер удалили или его отправляет другая вкладка. Если та вкладка
            // «умрёт» посреди отправки, попробуем сами после истечения захвата.
            if (getRec(hash)) schedule(hash, FZ_CLAIM_TTL_MS + 1000);
            updateChatsList();
            return;
        }

        // Таймер успели перезапустить с новым временем
        if (Date.now() < rec.endTime - 1000) {
            release(hash);
            schedule(hash);
            return;
        }

        // Сразу после загрузки страницы ещё неизвестно, кто вошёл
        if (rec.owner && !myId()) {
            release(hash);
            if (Date.now() - rec.endTime > FZ_MAX_LATE_MS) failTimer(hash, 'не удалось определить оператора');
            else schedule(hash, 3000);
            return;
        }
        if (isForeign(rec)) {
            cancelTimer(hash, 'его поставил другой оператор');
            return;
        }

        markItem(hash, 'Отправка…');

        const conv = await readBeforeSend(hash);
        const current = getRec(hash);
        if (!current || (current.claimedBy && current.claimedBy !== TAB_ID)) { updateChatsList(); return; }
        if (!conv) {
            failTimer(hash, 'не удалось проверить чат');
            return;
        }
        const reason = cancelReason(conv, rec);
        if (reason) {
            cancelTimer(hash, reason);
            return;
        }

        try {
            const sessionId = conv?.sessionId || rec.sessionId;
            const response = await sendMessage(sessionId, hash, rec.message);
            if (response && response.ok) {
                const who = nameOf(hash);
                finish(hash);
                notify(`Автоответ отправлен: ${who}`, 'success');
            } else {
                failTimer(hash);
            }
        } catch (e) {
            console.error('AutoReply send error:', e);
            failTimer(hash);
        }
    }

    // ---------- Восстановление после перезагрузки ----------
    function restoreAll() {
        const now = Date.now();
        for (const [hash, rec] of Object.entries(loadAll())) {
            if (!rec || typeof rec.endTime !== 'number') {
                delRec(hash);
                continue;
            }
            if (now - rec.endTime > FZ_MAX_LATE_MS) {
                const who = nameOf(hash);
                delRec(hash);
                notify(`Автоответ для ${who} не отправлен: страница была закрыта в момент отправки`, 'warning');
                continue;
            }
            // Время уже прошло, но недавно — отправим сразу (с проверкой ответа оператора)
            schedule(hash);
        }
        updateChatsList();
    }

    // Другая вкладка добавила / удалила / отправила таймер — синхронизируемся
    window.addEventListener('storage', (e) => {
        if (e.key !== FZ_STORAGE_KEY) return;
        const all = loadAll();
        for (const hash of [...state.timers.keys()]) {
            if (!all[hash]) unschedule(hash);
        }
        for (const hash of Object.keys(all)) {
            if (!state.timers.has(hash)) schedule(hash);
        }
        updateChatsList();
    });

    // Периодически проверяем, не ответил ли оператор сам, — чтобы таймер
    // исчезал из списка сразу, а не только в момент отправки
    setInterval(async () => {
        if (document.visibilityState !== 'visible') return;
        for (const [hash, rec] of Object.entries(loadAll())) {
            if (isForeign(rec)) { cancelTimer(hash, 'его поставил другой оператор'); continue; }
            if (!rec || rec.claimedBy) continue;
            if (rec.endTime - Date.now() < 5000) continue; // скоро проверит fire()
            try {
                const conv = await fetchConversation(hash);
                const reason = cancelReason(conv, rec);
                if (reason && getRec(hash)) cancelTimer(hash, reason);
            } catch (_) { /* сеть — проверим в следующий раз или перед отправкой */ }
        }
    }, FZ_REPLY_CHECK_MS);

    // ---------- Список таймеров в окне ----------
    const escHtml = chmafEsc;

    const formatRemaining = (ms) => {
        const total = Math.max(0, Math.floor(ms / 1000));
        return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    };

    function markItem(hash, text) {
        const el = document.querySelector(`#chathastable [data-hash="${CSS.escape(hash)}"] .fz-left`);
        if (el) { el.textContent = text; el.dataset.frozen = '1'; }
    }

    function updateChatsList() {
        const container = document.getElementById('chathastable');
        if (!container) return;
        const entries = Object.entries(loadAll()).sort((a, b) => a[1].endTime - b[1].endTime);
        container.innerHTML = entries.map(([hash, rec]) => `
            <div class="cx-c fz-item" data-hash="${escHtml(hash)}" data-end="${Number(rec.endTime)}" data-start="${Number(rec.createdAt) || Date.now()}">
                <div class="cx-r nw"><b class="cx-g cx-el" title="${escHtml(rec.message)}">${escHtml(rec.name || hash)}</b>
                    ${rec.baseline ? '' : `<span class="cx-t wr" title="Сообщения чата не прочитались: автоответ уйдёт, даже если вы ответите сами">${cxIcon('warn')}</span>`}
                    <span class="cx-m" title="Во сколько уйдёт автоответ">в ${new Date(rec.endTime).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</span>
                    <b class="fz-left"></b>
                    <button type="button" class="cx-b s" data-act="more" title="Ещё 5 минут">+5</button>
                    <button type="button" class="cx-sq cx-mini" data-act="open" title="Открыть чат" aria-label="Открыть чат">${cxIcon('open')}</button>
                    <button type="button" class="cx-sq cx-mini cx-del" data-act="del" title="Удалить таймер" aria-label="Удалить таймер">${cxIcon('close')}</button></div>
                <span class="cx-bar"><i></i></span>
            </div>`).join('');
        tick();
    }

    // Один общий отсчёт вместо интервала на каждый таймер
    function tick() {
        document.querySelectorAll('#chathastable .fz-item').forEach((item) => {
            const [start, end] = [Number(item.dataset.start), Number(item.dataset.end)];
            const label = item.querySelector('.fz-left');
            if (!label.dataset.frozen) label.textContent = formatRemaining(end - Date.now());
            item.querySelector('.cx-bar > i').style.width = `${Math.min(100, Math.max(0, (Date.now() - start) / Math.max(1, end - start) * 100))}%`;
        });
    }
    setInterval(tick, 1000);

    // Удалённые таймеры можно вернуть кнопкой в тосте; те, чьё время уже вышло, не возвращаем
    function offerRestore(records, text) {
        window.showCustomAlert?.(text, 'info', {
            duration: 8000,
            action: {
                label: 'Вернуть',
                onClick: () => {
                    let late = 0;
                    for (const [hash, rec] of Object.entries(records)) {
                        if (getRec(hash)) continue;
                        if (rec.endTime <= Date.now()) { late++; continue; }
                        delete rec.claimedBy;
                        delete rec.claimedAt;
                        putRec(hash, rec);
                        schedule(hash);
                    }
                    updateChatsList();
                    if (late) notify(`Не возвращены таймеры, время которых уже вышло: ${late}`, 'warning');
                }
            }
        });
    }

    // ---------- Обработчики окна ----------
    document.getElementById('chathastable').addEventListener('click', (e) => {
        const act = e.target.closest('[data-act]')?.dataset.act;
        if (!act) return;
        const { hash } = e.target.closest('.fz-item').dataset;
        const rec = getRec(hash);
        if (act === 'open') cxOpenChat(hash);
        if (act === 'more' && rec && !rec.claimedBy) { // отправка уже идёт — продлевать поздно
            putRec(hash, { ...rec, endTime: Math.max(rec.endTime, Date.now()) + 5 * 60 * 1000 });
            schedule(hash);
            updateChatsList();
        }
        if (act === 'del') {
            finish(hash);
            if (rec) offerRestore({ [hash]: rec }, 'Таймер автоответа удалён');
        }
    });

    document.getElementById('clearallchathash')?.addEventListener('click', () => {
        const removed = loadAll();
        const count = Object.keys(removed).length;
        for (const hash of [...state.timers.keys()]) unschedule(hash);
        saveAll({});
        updateChatsList();
        if (count) offerRestore(removed, `Удалены все таймеры автоответа: ${count}`);
    });

    // Минуты: готовые значения или своё число
    const timerInput = document.getElementById('frozetimer');
    const minutes = document.getElementById('fz-minutes');
    minutes.addEventListener('click', (e) => {
        const value = e.target.closest('[data-v]')?.dataset.v;
        if (value) timerInput.value = cxSegSet(minutes, value);
    });
    timerInput.addEventListener('input', () => cxSegSet(minutes, timerInput.value));

    // Текст: сразу виден тот, который уйдёт, и его можно сделать своим стандартным
    const messageInput = document.getElementById('chatfrozemsg');
    const defaultText = () => readLocalStorage(FZ_TEXT_KEY) || FZ_DEFAULT_RESPONSE;
    const drawDefault = () => { document.getElementById('fz-default-row').hidden = messageInput.value.trim() === defaultText().trim(); };
    const resetText = () => { messageInput.value = defaultText(); drawDefault(); };
    messageInput.addEventListener('input', drawDefault);
    document.getElementById('fz-reset').addEventListener('click', resetText);
    document.getElementById('fz-save-default').addEventListener('click', () => {
        const text = messageInput.value.trim();
        if (text) writeLocalStorage(FZ_TEXT_KEY, text); else localStorage.removeItem(FZ_TEXT_KEY);
        resetText();
        notify(text ? 'Стандартный текст сохранён' : 'Возвращён исходный текст', 'success');
    });
    resetText();

    // В поле чата видно имя клиента, а хеш лежит рядом в dataset
    const chatInput = document.getElementById('chatfrozehash');
    const setChat = (hash = '', name = '') => {
        chatInput.value = name || hash;
        chatInput.title = hash;
        chatInput.dataset.hash = hash;
        chatInput.dataset.name = name;
    };
    chatInput.addEventListener('input', () => { chatInput.dataset.hash = chatInput.dataset.name = chatInput.title = ''; });
    state.useCurrentChat = (loud = false) => {
        if (!loud && chatInput.value && !chatInput.dataset.name) return; // хеш ввели руками
        const user = cxChatUser();
        if (user.chatId) setChat(user.chatId, user.name);
        else if (loud) notify('Чат не открыт', 'warning');
    };
    document.getElementById('fz-current').addEventListener('click', () => state.useCurrentChat(true));

    // Хэш — последний сегмент пути ссылки (assigned / archive / logs / голый хэш)
    const extractHash = (input) => {
        try {
            const url = new URL(input);
            return url.pathname.split('/').filter(Boolean).pop() || '';
        } catch (_) {
            return input.split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
        }
    };

    let warnedNoSnapshot = false;

    document.getElementById('freezechat')?.addEventListener('click', async () => {
        const hashInput = chatInput.dataset.hash || chatInput.value.trim();
        if (!hashInput) {
            return notify('Укажите чат: хеш, ссылку или кнопку «Текущий чат»', 'error');
        }

        const chatHash = extractHash(hashInput);
        if (!/^[\w-]{6,}$/.test(chatHash)) {
            return notify('Не похоже на хеш чата, проверьте ссылку', 'error');
        }

        const customMessage = messageInput.value.trim() || defaultText();
        const mins = parseInt(timerInput.value, 10);
        if (!(mins >= 1 && mins <= 120)) return notify('Минут должно быть от 1 до 120', 'warning');
        const duration = mins * 60 * 1000;
        const chosenName = chatInput.dataset.name;

        if (getRec(chatHash) || state.pending.has(chatHash)) {
            return notify('Таймер для этого чата уже запущен', 'warning');
        }

        // Резервируем синхронно до первого await — иначе быстрый двойной клик
        // успевал создать два таймера на один хэш
        state.pending.add(chatHash);

        try {
            const conv = await fetchConversation(chatHash);
            if (!conv?.sessionId) throw new Error('не найден sessionId чата');

            const me = myId();
            const stop = cancelReason(conv, { owner: me });
            if (stop) return notify(`Автоответ не запущен: ${stop === 'чат уже не ваш' ? 'этот чат не за вами, сначала заберите его' : stop}`, 'warning');

            const baseline = takeSnapshot(conv);
            if (!baseline && !warnedNoSnapshot) {
                warnedNoSnapshot = true;
                console.warn('[AutoRespond] В ответе по чату нет списка сообщений — проверка «оператор уже ответил» недоступна', conv);
                notify('Не удалось прочитать сообщения чата: автоответ уйдёт, даже если вы ответите сами', 'warning');
            }

            const now = Date.now();
            putRec(chatHash, {
                message: customMessage,
                name: chosenName || conv.channelUser?.fullName || '',
                sessionId: conv.sessionId,
                owner: me,
                createdAt: now,
                endTime: now + duration,
                baseline
            });

            schedule(chatHash);
            updateChatsList();

            setChat();
            resetText();
        } catch (error) {
            console.error('Failed to initialize timer:', error);
            notify('Ошибка при инициализации таймера: ' + (error?.message || error), 'error');
        } finally {
            state.pending.delete(chatHash);
        }
    });

    restoreAll();
})();