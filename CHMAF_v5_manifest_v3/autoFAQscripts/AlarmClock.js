// ============================================================
// ChMAF — Напоминания и автостатус «Занят» по времени
// ------------------------------------------------------------
// localStorage:
//   chronostamp / chronostamp1 + alc_ls_h1..2, alc_ls_m1..2 — время статуса «Занят»
//   alc_daily — '1': статус «Занят» повторяется каждый день
//   alc_reminders — [{ id, text, at, created, chatId?, chatName?, shown? }]
//     shown — напоминание сработало и висит на экране всех вкладок, пока его не закроют
// ============================================================
(function () {
    'use strict';

    // ═══════════════════════════════════════════════════════════════════
    //  CONFIG
    // ═══════════════════════════════════════════════════════════════════

    const ALARMS_CONFIG = [
        { id: 1, inputId: 'alc_busy1', key: 'chronostamp', lsHourKey: 'alc_ls_h1', lsMinKey: 'alc_ls_m1' },
        { id: 2, inputId: 'alc_busy2', key: 'chronostamp1', lsHourKey: 'alc_ls_h2', lsMinKey: 'alc_ls_m2' }
    ];
    const REM_KEY = 'alc_reminders';
    const DAILY_KEY = 'alc_daily';
    const MISSED_GRACE_MS = 5 * 60 * 1000;      // будильник «Занят»: сработать, если опоздали ≤5 мин
    const REM_MISSED_GRACE_MS = 24 * 60 * 60 * 1000; // пропущенное напоминание покажем и на следующий день
    const CLAIM_TTL_MS = 60 * 1000;             // TTL захвата действия вкладкой (образец — AutoRespond.js)
    const TAB_ID = Math.random().toString(36).slice(2);

    const timeouts = {};       // будильники
    const remTimeouts = {};    // напоминания
    const MAX_TIMEOUT_MS = 2147483000; // предел setTimeout: дальние напоминания переставляются по пути
    let updateInterval = null;
    let isInitialized = false;
    let picked = '15';         // через сколько минут напомнить; 'own' — своё время
    let editingId = null;      // какое напоминание правим
    let chat = null;           // чат, к которому привязать напоминание: { chatId, name }

    // ═══════════════════════════════════════════════════════════════════
    //  STYLES
    // ═══════════════════════════════════════════════════════════════════

    const STYLES = `<style>
        #AF_AlarmClock .alc-item b { font-variant-numeric: tabular-nums; white-space: nowrap; }
        #AF_AlarmClock .alc-item.on { outline: 1px solid #829fff; }
        #AF_AlarmClock .alc-text { min-height: 62px; }
        #AF_AlarmClock .alc-busy { flex: 0 1 112px; min-height: 36px; padding: 0 8px; }
        #AF_AlarmClock .alc-busy.on { border-color: #3f8a6d; }
        #AF_AlarmClock .alc-busy input { height: 34px; }
        .alc-toast-wrap { position: fixed; right: 20px; bottom: 20px; z-index: var(--z-popover, 2147483000); display: grid; gap: 10px; width: min(410px, calc(100vw - 40px)); }
        .alc-toast.cx { width: 100%; border-color: #7293ed; animation: alc-in .3s ease; }
        .alc-toast .alc-toast-text { font-size: 15px; white-space: pre-wrap; overflow-wrap: anywhere; }
        @keyframes alc-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
    </style>`;

    // ═══════════════════════════════════════════════════════════════════
    //  UTILS
    // ═══════════════════════════════════════════════════════════════════

    const $ = (id) => document.getElementById(id);
    const format = (v) => String(Number(v)).padStart(2, '0');
    const esc = chmafEsc;
    const hhmm = (ts) => { const d = new Date(Number(ts)); return `${format(d.getHours())}:${format(d.getMinutes())}`; };
    const dayStart = (ts) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
    /** «16:18», «завтра 10:00», «25 дек. 10:00» */
    const whenText = (ts) => {
        const days = Math.round((dayStart(ts) - dayStart(Date.now())) / 864e5);
        if (days <= 0) return hhmm(ts);
        return `${days === 1 ? 'завтра' : new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })} ${hhmm(ts)}`;
    };
    const fmtLeftShort = (ms) => {
        if (ms <= 0) return 'сейчас';
        const m = Math.ceil(ms / 60000);
        if (m < 60) return `через ${m} мин`;
        return m >= 24 * 60 ? '' : `через ${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ''}`;
    };

    const safeShowAlert = (msg, type = 0) => {
        if (typeof showCustomAlert === 'function') {
            try { showCustomAlert(msg, type); } catch (e) { console.warn('Alert error:', e); }
        } else console.log('[AlarmClock]', msg);
    };
    // Атомарный захват действия между вкладками (образец — AutoRespond.js):
    // пишем метку с timestamp, ждём случайную паузу, перечитываем и проверяем,
    // что метка наша. Просроченную (TTL) метку можно перехватить.
    const readClaim = (key) => {
        try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; }
    };
    const claimAction = async (key) => {
        const now = Date.now();
        const existing = readClaim(key);
        if (existing && existing.by !== TAB_ID && now - existing.at < CLAIM_TTL_MS) return false;
        try { localStorage.setItem(key, JSON.stringify({ by: TAB_ID, at: now })); } catch (_) { return false; }
        await new Promise(r => setTimeout(r, 150 + Math.random() * 250));
        const again = readClaim(key);
        return !!(again && again.by === TAB_ID);
    };
    const releaseClaim = (key) => {
        const cur = readClaim(key);
        if (cur && cur.by === TAB_ID) { try { localStorage.removeItem(key); } catch (_) { /* ignore */ } }
    };

    // ═══════════════════════════════════════════════════════════════════
    //  АВТОСТАТУС «ЗАНЯТ»
    // ═══════════════════════════════════════════════════════════════════

    // Результат показывает setStatusByOperator (content.js): «Статус: Занят» или причина, почему он не встал
    const setOperatorBusy = () => {
        if (readHeaderStatus() === 'Offline') { // смена закончилась: «Занят» вернул бы оператора в линию
            safeShowAlert('Автостатус «Занят» пропущен: вы офлайн', 'info');
            return;
        }
        setStatusByOperator('Busy', { prefix: 'По будильнику. ' }).catch(err => {
            console.warn('Status update failed:', err);
            safeShowAlert('Будильник сработал, но статус «Занят» не установлен — поставьте вручную', 'error');
        });
    };

    const isDaily = () => localStorage.getItem(DAILY_KEY) === '1';
    /** Сработал или пропущен: ежедневный переносим на ближайший такой же час, разовый убираем. */
    const finishAlarm = (cfg) => {
        const stamp = Number(localStorage.getItem(cfg.key));
        clearAlarmTimer(cfg);
        if (!stamp || !isDaily()) { clearAlarmStorage(cfg); return; }
        const next = new Date(stamp);
        do next.setDate(next.getDate() + 1); while (next.getTime() <= Date.now());
        localStorage.setItem(cfg.key, next.getTime());
        timeouts[cfg.id] = setTimeout(() => triggerAlarm(cfg), next.getTime() - Date.now());
    };

    const clearAlarmStorage = (cfg) => {
        localStorage.removeItem(cfg.key);
        localStorage.removeItem(cfg.lsHourKey);
        localStorage.removeItem(cfg.lsMinKey);
    };

    const clearAlarmTimer = (cfg) => {
        if (timeouts[cfg.id]) { clearTimeout(timeouts[cfg.id]); delete timeouts[cfg.id]; }
    };

    // Поле времени по данным хранилища
    const restoreInputs = (cfg) => {
        const input = $(cfg.inputId);
        if (!input) return;
        const stamp = Number(localStorage.getItem(cfg.key));
        input.value = stamp ? hhmm(stamp) : '';
        input.closest('.alc-busy').classList.toggle('on', Boolean(stamp));
    };

    const triggerAlarm = async (cfg) => {
        // Сверяемся с хранилищем: будильник могли удалить/переставить в другой вкладке,
        // а первая сработавшая вкладка удаляет ключ — остальные не дублируют.
        const stamp = Number(localStorage.getItem(cfg.key));
        if (!stamp || stamp - Date.now() > 1000) {
            clearAlarmTimer(cfg);
            if (stamp) timeouts[cfg.id] = setTimeout(() => triggerAlarm(cfg), stamp - Date.now());
            return;
        }
        // Атомарный захват: busy-POST и тост выполняет только одна вкладка
        const claimKey = cfg.key + '_claim';
        if (!(await claimAction(claimKey))) {
            // Захват у другой вкладки. Если она «умрёт» до очистки — попробуем после TTL
            // (storage-событие об очистке ключа снимет этот повторный таймер).
            const still = Number(localStorage.getItem(cfg.key));
            if (still && still - Date.now() <= 1000) {
                clearAlarmTimer(cfg);
                timeouts[cfg.id] = setTimeout(() => triggerAlarm(cfg), CLAIM_TTL_MS + 1000);
            }
            return;
        }
        // Пока ждали захват, будильник могли удалить/переставить
        const stampNow = Number(localStorage.getItem(cfg.key));
        if (!stampNow || stampNow - Date.now() > 1000) {
            releaseClaim(claimKey);
            clearAlarmTimer(cfg);
            if (stampNow) timeouts[cfg.id] = setTimeout(() => triggerAlarm(cfg), stampNow - Date.now());
            return;
        }
        setOperatorBusy();
        finishAlarm(cfg);
        releaseClaim(claimKey);
        restoreInputs(cfg);
        refreshGlobalReminderIcon();
    };

    const setAlarm = (cfg, value) => {
        const [h, m] = value.split(':').map(Number);
        const now = new Date();
        const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
        if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
        const stamp = target.getTime();

        localStorage.setItem(cfg.key, stamp);
        localStorage.setItem(cfg.lsHourKey, h);
        localStorage.setItem(cfg.lsMinKey, m);

        clearAlarmTimer(cfg);
        timeouts[cfg.id] = setTimeout(() => triggerAlarm(cfg), stamp - Date.now());
        restoreInputs(cfg);
        safeShowAlert(`Статус «Занят» включится ${whenText(stamp)}${isDaily() ? ' и дальше каждый день' : ''}`);
        refreshGlobalReminderIcon();
    };

    const removeAlarm = (cfg) => {
        if (!localStorage.getItem(cfg.key)) return;
        clearAlarmTimer(cfg);
        clearAlarmStorage(cfg);
        restoreInputs(cfg);
        safeShowAlert('Автостатус «Занят» отменён');
        refreshGlobalReminderIcon();
    };

    const restoreAlarmState = (cfg) => {
        const stamp = Number(localStorage.getItem(cfg.key));
        if (stamp) {
            const left = stamp - Date.now();
            if (left > 0) timeouts[cfg.id] = setTimeout(() => triggerAlarm(cfg), left);
            else if (left > -MISSED_GRACE_MS) { triggerAlarm(cfg); return; }
            else finishAlarm(cfg);
        }
        restoreInputs(cfg);
    };

    // ═══════════════════════════════════════════════════════════════════
    //  НАПОМИНАНИЯ
    // ═══════════════════════════════════════════════════════════════════

    const loadReminders = () => {
        const arr = readJsonLocal(REM_KEY, []);
        return Array.isArray(arr) ? arr.filter(r => r && r.id && r.at) : [];
    };
    const saveReminders = (list) => {
        list.sort((a, b) => a.at - b.at);
        if (list.length) localStorage.setItem(REM_KEY, JSON.stringify(list));
        else localStorage.removeItem(REM_KEY);
    };

    const clearRemTimer = (id) => {
        if (remTimeouts[id]) { clearTimeout(remTimeouts[id]); delete remTimeouts[id]; }
    };

    // Пересоздать таймеры по хранилищу (после изменений/в другой вкладке)
    const scheduleAllReminders = () => {
        Object.keys(remTimeouts).forEach(clearRemTimer);
        const now = Date.now();
        const list = loadReminders();
        let changed = false;
        const keep = [];
        list.forEach(r => {
            const left = r.at - now;
            if (r.shown && left > -REM_MISSED_GRACE_MS) {
                keep.push(r); // уже на экране, ждёт «Готово»
            } else if (left > 0) {
                remTimeouts[r.id] = setTimeout(() => fireReminder(r.id), Math.min(left, MAX_TIMEOUT_MS));
                keep.push(r);
            } else if (left > -REM_MISSED_GRACE_MS) {
                keep.push(r);
                setTimeout(() => fireReminder(r.id), 0);
            } else {
                changed = true; // протухшее (например, со вчера) — выкидываем
            }
        });
        if (changed) saveReminders(keep);
        syncReminderToasts();
    };

    const fireReminder = async (id) => {
        clearRemTimer(id);
        const list = loadReminders();
        const r = list.find(x => x.id === id);
        if (!r || r.shown) return; // уже удалено или показано
        if (r.at - Date.now() > 1000) { // перенесли в другой вкладке или ещё далеко
            remTimeouts[id] = setTimeout(() => fireReminder(id), Math.min(r.at - Date.now(), MAX_TIMEOUT_MS));
            return;
        }
        // Атомарный захват: тост и звук — только в одной вкладке
        const claimKey = REM_KEY + '_claim_' + id;
        if (!(await claimAction(claimKey))) {
            // Захват у другой вкладки; если она не покажет — попробуем после TTL
            // (storage-событие об удалении напоминания пересоздаст таймеры и снимет этот).
            if (loadReminders().some(x => x.id === id && !x.shown)) {
                remTimeouts[id] = setTimeout(() => fireReminder(id), CLAIM_TTL_MS + 1000);
            }
            return;
        }
        // Пока ждали захват, напоминание могли удалить/перенести
        const cur = loadReminders().find(x => x.id === id);
        if (!cur || cur.shown) { releaseClaim(claimKey); return; }
        if (cur.at - Date.now() > 1000) {
            releaseClaim(claimKey);
            remTimeouts[id] = setTimeout(() => fireReminder(id), Math.min(cur.at - Date.now(), MAX_TIMEOUT_MS));
            return;
        }
        // Не удаляем до «Готово»: обновление страницы больше не теряет напоминание,
        // а остальные вкладки показывают его же — видно в той, которая открыта
        saveReminders(loadReminders().map(x => (x.id === id ? { ...x, shown: true } : x)));
        releaseClaim(claimKey);
        announceReminder(cur);
        syncReminderToasts();
        refreshGlobalReminderIcon();
        renderReminderList();
    };

    const playBeep = () => {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            const ctx = new Ctx();
            [0, 0.25].forEach(t => {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.frequency.value = 880; o.type = 'sine';
                g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
                g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + t + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
                o.connect(g).connect(ctx.destination);
                o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.22);
            });
            setTimeout(() => ctx.close().catch(() => {}), 800);
        } catch (_) { /* без звука */ }
    };

    /** «Без push-уведомлений» в настройках: остаются звук и плашка на странице. */
    const pushOff = () => localStorage.getItem('brnotificatios') === '1';

    /** Звук и системное уведомление — только от вкладки, которая забрала напоминание. */
    const announceReminder = (r) => {
        playBeep();
        try {
            if (!pushOff() && 'Notification' in window && Notification.permission === 'granted') {
                new Notification('Напоминание', { body: r.chatName ? `${r.text}\n${r.chatName}` : r.text, requireInteraction: true });
            }
        } catch (_) { /* ignore */ }
    };

    /** На экране ровно те напоминания, которые сработали и ещё не закрыты — в этой вкладке или в другой. */
    const syncReminderToasts = () => {
        const shown = loadReminders().filter(x => x.shown);
        document.querySelectorAll('.alc-toast').forEach((t) => {
            if (!shown.some(x => x.id === t.dataset.id)) t.remove();
        });
        shown.forEach((r) => {
            if (!document.querySelector(`.alc-toast[data-id="${CSS.escape(r.id)}"]`)) showReminderToast(r);
        });
        const wrap = document.querySelector('.alc-toast-wrap');
        if (wrap && !wrap.children.length) wrap.remove();
    };

    const showReminderToast = (r) => {
        let wrap = document.querySelector('.alc-toast-wrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.className = 'alc-toast-wrap';
            document.body.appendChild(wrap);
        }
        const t = document.createElement('div');
        t.className = 'alc-toast cx';
        t.dataset.id = r.id;
        t.innerHTML = `
            <div class="cx-r nw"><span class="cx-lg">${cxIcon('bell')}</span><b class="cx-g cx-el">${esc(r.chatName || 'Напоминание')}</b><span class="cx-m">${whenText(r.at)}</span></div>
            <div class="alc-toast-text">${esc(r.text)}</div>
            <div class="cx-r"><button type="button" class="cx-b s" data-snooze="5">+5</button><button type="button" class="cx-b s" data-snooze="15">+15 мин</button><span class="cx-g"></span>
                ${r.chatId ? `<button type="button" class="cx-b s" data-chat>${cxIcon('chat')}Открыть чат</button>` : ''}
                <button type="button" class="cx-b s p" data-ok>Готово</button></div>`;
        t.addEventListener('click', (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;
            if ('chat' in btn.dataset) { cxOpenChat(r.chatId); return; } // само напоминание остаётся до «Готово»
            deleteReminder(r.id);
            if (btn.dataset.snooze) addReminder(r.text, Date.now() + Number(btn.dataset.snooze) * 60000, r);
        });
        wrap.appendChild(t);
    };

    const addReminder = (text, at, from = null) => {
        const list = loadReminders();
        const r = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, at, created: Date.now(), ...(from?.chatId ? { chatId: from.chatId, chatName: from.chatName || from.name || '' } : {}) };
        list.push(r);
        saveReminders(list);
        scheduleAllReminders();
        refreshGlobalReminderIcon();
        renderReminderList();
        return r;
    };

    const updateReminder = (id, text, at, from) => {
        const list = loadReminders();
        const r = list.find(x => x.id === id && !x.shown);
        if (!r) { safeShowAlert('Напоминание уже сработало или удалено'); return false; }
        r.text = text; r.at = at;
        if (from) { r.chatId = from.chatId; r.chatName = from.name; } else { delete r.chatId; delete r.chatName; }
        saveReminders(list);
        scheduleAllReminders();
        renderReminderList();
        return true;
    };

    const deleteReminder = (id) => {
        clearRemTimer(id);
        saveReminders(loadReminders().filter(x => x.id !== id));
        syncReminderToasts();
        refreshGlobalReminderIcon();
        renderReminderList();
    };

    // ─── Форма ──────────────────────────────────────────────────────
    /** Когда напомнить по тому, что выбрано сейчас. 0 — время не указано. */
    const targetTime = () => {
        if (picked !== 'own') return Date.now() + Number(picked) * 60000;
        const [date, time] = [$('alc_date').value, $('alc_time').value];
        return date && time ? new Date(`${date}T${time}`).getTime() : 0;
    };
    const dateValue = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${format(d.getMonth() + 1)}-${format(d.getDate())}`; };

    const drawForm = () => {
        document.querySelectorAll('#AF_AlarmClock [data-min]').forEach((b) => b.classList.toggle('on', b.dataset.min === picked));
        $('alc_own').hidden = picked !== 'own';
        const at = targetTime();
        $('alc_add').querySelector('span').textContent = !at ? 'Укажите дату и время'
            : `${editingId ? 'Перенести на' : at - Date.now() < 864e5 && dayStart(at) === dayStart(Date.now()) ? 'Напомнить в' : 'Напомнить'} ${whenText(at)}`;
        $('alc_cancel').hidden = !editingId;
        $('alc_chat_row').hidden = !chat;
        if (chat) $('alc_chat_name').textContent = chat.name || 'Открытый чат';
    };

    /** Берём открытый чат: напоминание чаще всего про него. */
    const bindChat = () => {
        const user = cxChatUser();
        chat = user.chatId ? { chatId: user.chatId, name: user.name } : null;
    };

    const resetForm = () => {
        editingId = null;
        picked = '15';
        $('alc_text').value = '';
        $('alc_chat_on').checked = true;
        bindChat();
        drawForm();
    };

    const submitReminder = () => {
        const field = $('alc_text');
        const withChat = chat && $('alc_chat_on').checked ? chat : null;
        const text = field.value.trim() || (withChat ? 'Вернуться к чату' : '');
        if (!text) { field.focus(); safeShowAlert('Напишите, о чём напомнить', 'warning'); return; }
        const at = targetTime();
        if (!at) { safeShowAlert('Укажите дату и время', 'warning'); return; }
        if (at <= Date.now()) { safeShowAlert('Это время уже прошло', 'warning'); return; }
        if (editingId) updateReminder(editingId, text, at, withChat);
        else addReminder(text, at, withChat);
        if (!pushOff() && typeof Notification !== 'undefined' && Notification.permission === 'default') {
            try { Notification.requestPermission(); } catch (_) { /* без системных уведомлений */ }
        }
        resetForm();
        renderReminderList();
    };

    // ─── Список ─────────────────────────────────────────────────────
    const renderReminderList = () => {
        const box = $('alc_rem_list');
        if (!box) return;
        const list = loadReminders().filter((r) => !r.shown).sort((a, b) => a.at - b.at);
        box.innerHTML = list.length ? list.map((r) => `
            <div class="cx-row alc-item ${r.id === editingId ? 'on' : ''}" data-id="${esc(r.id)}">
                <b>${whenText(r.at)}</b>
                <span class="cx-g"><span style="overflow-wrap:anywhere">${esc(r.text)}</span> <span class="cx-m cx-sm" data-left="${r.at}">${fmtLeftShort(r.at - Date.now())}</span>
                    ${r.chatId ? `<br><span class="cx-m cx-sm">${cxIcon('chat')} ${esc(r.chatName || 'чат')}</span>` : ''}</span>
                ${r.chatId ? `<button type="button" class="cx-sq cx-mini" data-act="chat" title="Открыть чат" aria-label="Открыть чат">${cxIcon('open')}</button>` : ''}
                <button type="button" class="cx-sq cx-mini" data-act="edit" title="Изменить" aria-label="Изменить">${cxIcon('edit')}</button>
                <button type="button" class="cx-sq cx-mini cx-del" data-act="del" title="Удалить" aria-label="Удалить">${cxIcon('clear')}</button>
            </div>`).join('') : cxEmpty('Напоминаний нет');
    };

    const onListClick = (e) => {
        const btn = e.target.closest('button[data-act]');
        if (!btn) return;
        const { id } = btn.closest('.alc-item').dataset;
        const r = loadReminders().find((x) => x.id === id);
        if (!r) { renderReminderList(); return; }
        if (btn.dataset.act === 'chat') cxOpenChat(r.chatId);
        if (btn.dataset.act === 'edit') {
            editingId = id;
            picked = 'own';
            $('alc_text').value = r.text;
            $('alc_date').value = dateValue(r.at);
            $('alc_time').value = hhmm(r.at);
            if (r.chatId) chat = { chatId: r.chatId, name: r.chatName }; else bindChat();
            $('alc_chat_on').checked = Boolean(r.chatId);
            drawForm();
            renderReminderList();
            $('alc_text').focus();
        }
        if (btn.dataset.act === 'del') {
            if (editingId === id) resetForm();
            deleteReminder(id);
            window.showCustomAlert?.('Напоминание удалено', 'info', {
                duration: 7000,
                action: {
                    label: 'Вернуть',
                    onClick: () => {
                        if (r.at <= Date.now()) { safeShowAlert('Время напоминания уже вышло'); return; }
                        addReminder(r.text, r.at, r);
                    }
                }
            });
        }
    };

    // ═══════════════════════════════════════════════════════════════════
    //  ОБЩЕЕ
    // ═══════════════════════════════════════════════════════════════════

    const refreshGlobalReminderIcon = () => {
        const active = ALARMS_CONFIG.some(cfg => localStorage.getItem(cfg.key)) || loadReminders().length > 0;
        const icon = $('reminderstatus');
        if (icon) {
            // SVG-колокольчик (цвет — из CSS по классу is-active)
            const wantState = active ? 'on' : 'off';
            if (icon.dataset.bell !== wantState) {
                icon.innerHTML = active
                    ? '<svg class="afh-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg>'
                    : '<svg class="afh-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742"/><path d="m2 2 20 20"/><path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05"/></svg>';
                icon.dataset.bell = wantState;
            }
            icon.classList.toggle('is-active', active);
            icon.style.opacity = '';
        }
    };

    const updateUI = () => {
        const win = $('AF_AlarmClock');
        if (!win || win.style.display === 'none') return;
        drawForm(); // время на кнопке не должно отставать от часов
        win.querySelectorAll('[data-left]').forEach((el) => { el.textContent = fmtLeftShort(Number(el.dataset.left) - Date.now()); });
    };

    // ═══════════════════════════════════════════════════════════════════
    //  HTML
    // ═══════════════════════════════════════════════════════════════════

    const win_Alarm = `${STYLES}
        <div class="cx" style="--w:450px">
            ${cxHead('bell', 'Напоминания', [], 'hideMeAlarm')}
            <textarea class="cx-ta alc-text" id="alc_text" maxlength="500" placeholder="О чём напомнить?"></textarea>
            <div class="cx-c" id="alc_chat_row"><label class="cx-swl">${cxIcon('chat')}<span class="cx-g cx-el">Про чат: <b id="alc_chat_name"></b></span><input type="checkbox" class="cx-sw" id="alc_chat_on" checked></label></div>
            <div class="cx-r" id="alc_when">
                ${[['5', '5 мин'], ['15', '15 мин'], ['30', '30 мин'], ['60', '1 час']].map(([v, t]) => `<button type="button" class="cx-b s" data-min="${v}">${t}</button>`).join('')}
                <button type="button" class="cx-b s" data-min="own">${cxIcon('clock')}Своё время</button>
            </div>
            <div class="cx-r nw" id="alc_own" hidden>${cxField('cal', 'type="date" id="alc_date" aria-label="Дата"')}${cxField('clock', 'type="time" id="alc_time" aria-label="Время"')}</div>
            <div class="cx-r nw"><button type="button" class="cx-b" id="alc_cancel" hidden>Отмена</button><button type="button" class="cx-b p cx-g" id="alc_add">${cxIcon('bell')}<span></span></button></div>
            <div class="cx-li cx-scroll" id="alc_rem_list" style="--mh:min(280px, 32vh)"></div>
            <div class="cx-c"><div class="cx-r nw"><span class="cx-g">Статус «Занят» в</span>
                ${ALARMS_CONFIG.map((cfg) => `<label class="cx-f alc-busy"><input type="time" id="${cfg.inputId}" title="Когда включить статус «Занят». Очистите поле, чтобы отменить" aria-label="Время статуса «Занят», ${cfg.id}"></label>`).join('')}</div>
                <label class="cx-swl"><span class="cx-g cx-sm">Каждый день</span><input type="checkbox" class="cx-sw" id="alc_daily"></label>
                <span class="cx-m cx-sm" id="alc_daily_note"></span></div>
        </div>`;

    // ═══════════════════════════════════════════════════════════════════
    //  INIT
    // ═══════════════════════════════════════════════════════════════════

    const init = () => {
        if (isInitialized) return;
        isInitialized = true;

        createWindow('AF_AlarmClock', 'winTopAlarmclock', 'winLeftAlarmclock', win_Alarm);
        hideWindowOnDoubleClick('AF_AlarmClock');
        hideWindowOnClick('AF_AlarmClock', 'hideMeAlarm');

        const setup = () => {
            const panel = $('AF_AlarmClock');

            ALARMS_CONFIG.forEach((cfg) => {
                // blur, а не change: пока время набирают, браузер шлёт change на каждой цифре
                $(cfg.inputId).addEventListener('blur', (e) => {
                    const stamp = Number(localStorage.getItem(cfg.key));
                    if (e.target.value === (stamp ? hhmm(stamp) : '')) return;
                    if (e.target.value) setAlarm(cfg, e.target.value); else removeAlarm(cfg);
                });
                $(cfg.inputId).addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
                restoreAlarmState(cfg);
            });

            const drawDaily = () => {
                $('alc_daily').checked = isDaily();
                $('alc_daily_note').textContent = `${isDaily() ? 'Повторяется каждый день, кроме времени, когда вы офлайн' : 'Сработает один раз'}. Чтобы отменить, очистите время`;
            };
            $('alc_daily').addEventListener('change', (e) => {
                localStorage.setItem(DAILY_KEY, e.target.checked ? '1' : '0');
                drawDaily();
            });
            drawDaily();

            $('alc_add').onclick = submitReminder;
            $('alc_cancel').onclick = () => { resetForm(); renderReminderList(); };
            $('alc_text').addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submitReminder(); }
            });
            $('alc_when').addEventListener('click', (e) => {
                const min = e.target.closest('[data-min]')?.dataset.min;
                if (!min) return;
                picked = min;
                if (min === 'own' && !$('alc_date').value) {
                    $('alc_date').value = dateValue(Date.now() + 36e5);
                    $('alc_time').value = hhmm(Date.now() + 36e5);
                }
                drawForm();
            });
            $('alc_own').addEventListener('input', drawForm);
            $('alc_rem_list').addEventListener('click', onListClick);

            // Колокольчик в AF_helper
            const menuBtn = $('reminderstatus');
            if (menuBtn) {
                menuBtn.onclick = () => {
                    if (!cxToggle('AF_AlarmClock')) return;
                    if (!editingId) { bindChat(); drawForm(); }
                    renderReminderList();
                };
            }

            // Синхронизация вкладок
            window.addEventListener('storage', (e) => {
                if (e.key === REM_KEY) {
                    scheduleAllReminders();
                    renderReminderList();
                    refreshGlobalReminderIcon();
                    return;
                }
                if (e.key === DAILY_KEY) { drawDaily(); return; }
                const cfg = ALARMS_CONFIG.find(c => c.key === e.key);
                if (!cfg) return;
                clearAlarmTimer(cfg);
                const stamp = Number(e.newValue);
                if (stamp && stamp > Date.now()) timeouts[cfg.id] = setTimeout(() => triggerAlarm(cfg), stamp - Date.now());
                restoreInputs(cfg);
                refreshGlobalReminderIcon();
            });

            scheduleAllReminders();

            if (updateInterval) clearInterval(updateInterval);
            updateInterval = setInterval(updateUI, 1000);
            resetForm();
            renderReminderList();
            refreshGlobalReminderIcon();
        };
        setup();
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
