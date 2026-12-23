/**
 * AlarmClock.js — модуль «Напоминания»: список напоминаний на время ЧЧ:ММ,
 * у каждого — опция повтора «каждый день».
 *
 * Показывается, пока открыта хотя бы одна вкладка CRM. За временем следят будильник Chrome в bg.js
 * и сами вкладки, но показывает напоминание только одна; пропущенное — при открытии CRM.
 * Список хранит bg.js: правки уходят в bg.js операциями add / update / remove,
 * обновлённый список приходит через chrome.storage.onChanged (ключ crmReminders):
 *   [{ id, text, time: "ЧЧ:ММ", next: <мс с 1970>, daily: true|false }]
 *
 * В localStorage (crm_reminders_v2) лежит копия — она попадает в резервную копию настроек.
 */
(function () {
    'use strict';

    const STORE_KEY = 'crmReminders';
    const LS_KEY = 'crm_reminders_v2';
    const SAVE_DELAY_MS = 300;

    const pad2 = (n) => String(n).padStart(2, '0');
    const cards = new Map();        // id → корневой элемент карточки
    let reminders = [];

    const byId = (id) => reminders.find((r) => r.id === id);

    /** Кнопки в уведомлении: [[подпись, действие]]. Действие вернуло false — уведомление остаётся. */
    function addToastButtons(toast, buttons) {
        const row = document.createElement('div');
        row.className = 'crm-row';
        row.style.marginTop = '8px';
        for (const [label, action] of buttons) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'crm-btn crm-btn-sm';
            btn.textContent = label;
            btn.onclick = async (e) => {
                e.stopPropagation();
                const all = [...row.children];
                all.forEach((b) => { b.disabled = true; });
                if (await action() === false) all.forEach((b) => { b.disabled = false; });
                else toast.click(); // закрывает уведомление
            };
            row.append(btn);
        }
        toast.querySelector('.crm-toast-content').append(row);
    }

    const newId = () => `r${Date.now()}${Math.floor(Math.random() * 100)}`;
    const hhmm = (ms) => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };

    /* ---------- Связь с bg.js ---------- */

    function send(op, payload) {
        return new Promise((resolve) => {
            const fail = () => {
                crmToast('Напоминание не сохранено: расширение обновилось, перезагрузите страницу', 'error');
                resolve(false);
            };
            try {
                chrome.runtime.sendMessage({ action: 'reminder', op, ...payload }, (resp) => {
                    if (chrome.runtime.lastError || !resp || !resp.success) fail();
                    else resolve(true);
                });
            } catch (_) { fail(); }
        });
    }

    /** Напоминания из прежних версий: список v2 и два старых слота. Забираем один раз. */
    function legacyReminders(hasStore) {
        let list = [];
        if (!hasStore) {
            try {
                const parsed = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
                if (Array.isArray(parsed)) list = parsed.filter((r) => r && typeof r.id === 'string');
            } catch (_) { /* битый JSON — начинаем с пустого списка */ }
        }
        for (const idx of ['', '1']) {
            const next = Number(localStorage.getItem('chronostamp' + idx));
            if (next > 1e12) {
                list.push({ id: `r${next}${idx || '0'}`, text: localStorage.getItem('remindertextCRM' + idx) || '', next, daily: false });
            }
            ['chronostamp', 'remindertextCRM', 'setchasCRM', 'setminutaCRM'].forEach((k) => localStorage.removeItem(k + idx));
        }
        return list.map((r) => {
            const d = new Date(r.next);
            return r.time || !r.next ? r : { ...r, time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}` };
        });
    }

    /** Ближайший момент «сегодня в ЧЧ:ММ», а если уже прошёл — завтра. */
    function nextOccurrence(time) {
        const [h, m] = time.split(':').map(Number);
        const target = new Date();
        target.setHours(h, m, 0, 0);
        if (target.getTime() <= Date.now()) target.setDate(target.getDate() + 1);
        return target.getTime();
    }

    /* ---------- Окно ---------- */

    createWindowCRM('winAlarmclock', 'winTopAlarmclock', 'winLeftAlarmclock', `
        ${crmWinHeader({
            icon: '⏰',
            title: 'Напоминания',
            tools: '<span class="ac-clock" id="clock_jsCRM" title="Текущее время"></span>',
            closeId: 'hideAlarmclock'
        })}
        <div id="AlarmclockCRM" class="ac-list"></div>
        <div style="padding: 10px 14px 14px">
            <button type="button" class="crm-btn crm-btn-block" id="ac_add">${crmIcon('plus', 15)} Добавить напоминание</button>
        </div>`, { className: 'ac-window' });

    const win = document.getElementById('winAlarmclock');
    win.style.width = '430px';
    hideWindowOnDoubleClick('winAlarmclock');
    hideWindowOnClick('winAlarmclock', 'hideAlarmclock');

    document.getElementById('btnAlarmclock').onclick = () => crmToggleWindow('winAlarmclock');

    const listEl = document.getElementById('AlarmclockCRM');

    /* ---------- Карточки ---------- */

    function cardHtml(r) {
        return `
            <div class="ac-card" data-id="${crmEsc(r.id)}">
                <div class="ac-card-head">
                    <input class="crm-input ac-text" placeholder="О чём напомнить" aria-label="Текст напоминания" autocomplete="off" maxlength="300">
                    <button type="button" class="crm-icon-btn is-boxed ac-del" title="Удалить напоминание" aria-label="Удалить напоминание">${crmIcon('trash')}</button>
                </div>
                <div class="crm-row" style="margin-top:8px">
                    <input class="crm-input is-center ac-time" type="time" step="60" style="width:104px" title="Время срабатывания" aria-label="Время срабатывания">
                    <label class="crm-switch" title="Повторять каждый день в это время">
                        <input type="checkbox" class="ac-daily"><span class="crm-switch-track"></span><span>Каждый день</span>
                    </label>
                    <span class="crm-grow"></span>
                    <span class="crm-pill ac-count" title="Осталось до срабатывания">—</span>
                </div>
            </div>`;
    }

    function createCard(id) {
        const holder = document.createElement('div');
        holder.innerHTML = cardHtml(byId(id));
        const card = holder.firstElementChild;
        const textEl = card.querySelector('.ac-text');
        const timeEl = card.querySelector('.ac-time');
        const dailyEl = card.querySelector('.ac-daily');
        let saveTimer = 0;

        const patch = (changes) => {
            const r = byId(id);
            if (!r) return Promise.resolve(false);
            Object.assign(r, changes);
            renderCountdown(r);
            return send('update', { id, patch: changes });
        };

        const applyTime = async () => {
            const time = timeEl.value;
            clearTimeout(saveTimer);
            if (!/^\d{2}:\d{2}$/.test(time)) { // время стёрли — напоминание не сработает
                await patch({ time: '', next: 0, text: textEl.value });
                return;
            }
            const next = nextOccurrence(time);
            if (!(await patch({ time, next, text: textEl.value }))) return;
            const isToday = new Date(next).toDateString() === new Date().toDateString();
            crmToast(`Сработает ${isToday ? 'сегодня' : 'завтра'} в ${time}${dailyEl.checked ? ', повтор каждый день' : ''}`,
                'success', { title: 'Напоминание поставлено', duration: 2500 });
        };

        const saveText = () => { clearTimeout(saveTimer); patch({ text: textEl.value }); };
        textEl.addEventListener('input', () => {
            clearTimeout(saveTimer);
            saveTimer = setTimeout(saveText, SAVE_DELAY_MS);
        });
        textEl.addEventListener('change', saveText);
        textEl.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return;
            if (timeEl.value) applyTime();
            else { saveText(); timeEl.focus(); }
        });
        timeEl.addEventListener('change', applyTime);
        dailyEl.addEventListener('change', () => {
            if (dailyEl.checked && !timeEl.value) {
                crmToast('Сначала укажите время', 'warning');
                dailyEl.checked = false;
                timeEl.focus();
                return;
            }
            patch({ daily: dailyEl.checked });
        });
        card.querySelector('.ac-del').onclick = async () => {
            clearTimeout(saveTimer);
            const removed = { ...byId(id), text: textEl.value };
            if (!(await send('remove', { id }))) return;
            if (!removed.text.trim() && !removed.time) return; // пустую карточку возвращать незачем
            const toast = crmToast(removed.text || removed.time, 'info', { title: 'Напоминание удалено', duration: 7000 });
            addToastButtons(toast, [['Вернуть', () => {
                if (removed.next && removed.next <= Date.now()) removed.next = nextOccurrence(removed.time);
                return send('add', { reminder: removed });
            }]]);
        };
        return card;
    }

    /** Приводит карточки к списку, не трогая поле, в котором сейчас печатают. */
    function render() {
        for (const [id, card] of cards) {
            if (!byId(id)) { card.remove(); cards.delete(id); }
        }
        listEl.querySelector('.crm-empty')?.remove();
        if (!reminders.length) {
            listEl.innerHTML = '<div class="crm-empty">Напоминаний нет. Сработает, пока открыта вкладка CRM, а пропущенное покажем при следующем открытии.</div>';
        }
        for (const r of reminders) {
            let card = cards.get(r.id);
            if (!card) {
                card = createCard(r.id);
                cards.set(r.id, card);
                listEl.appendChild(card);
            }
            const set = (selector, prop, value) => {
                const el = card.querySelector(selector);
                if (el !== document.activeElement && el[prop] !== value) el[prop] = value;
            };
            set('.ac-text', 'value', r.text);
            set('.ac-time', 'value', r.time);
            set('.ac-daily', 'checked', r.daily);
            renderCountdown(r);
        }
        sortCards();
        crmSetMenuIcon('btnAlarmclock', reminders.some((r) => r.next) ? '🔔' : '🔕');
    }

    /** Ближайшие сверху, без времени — внизу. Пока оператор работает со списком, карточки не двигаем. */
    function sortCards() {
        if (listEl.contains(document.activeElement)) return;
        [...reminders]
            .sort((a, b) => (a.next || Infinity) - (b.next || Infinity) || 0)
            .forEach((r, i) => {
                const card = cards.get(r.id);
                if (listEl.children[i] !== card) listEl.insertBefore(card, listEl.children[i] || null);
            });
    }

    function renderCountdown(r) {
        const el = cards.get(r.id)?.querySelector('.ac-count');
        if (!el) return;
        if (!r.next || r.next <= Date.now()) {
            el.textContent = r.time ? '—' : 'Время не указано';
            el.dataset.tone = r.time ? '' : 'warn';
            return;
        }
        const left = Math.round((r.next - Date.now()) / 1000);
        el.textContent = `${pad2(Math.floor(left / 3600))}:${pad2(Math.floor(left / 60) % 60)}:${pad2(left % 60)}`;
        el.dataset.tone = 'info';
    }

    /**
     * Окно закрыли — убираем карточки без текста и времени. Свежую карточку из другой вкладки не трогаем:
     * там её, возможно, как раз заполняют.
     */
    const createdHere = new Set();
    const HOUR_MS = 60 * 60 * 1000;
    win.addEventListener('crm:hidden', () => {
        for (const r of [...reminders]) {
            const card = cards.get(r.id);
            const filled = r.time || r.text.trim() || card?.querySelector('.ac-text').value.trim() || card?.querySelector('.ac-time').value;
            const age = Date.now() - (Number(/^r(\d{13})/.exec(r.id)?.[1]) || 0);
            if (!filled && (createdHere.has(r.id) || age > HOUR_MS)) send('remove', { id: r.id });
        }
    });

    document.getElementById('ac_add').onclick = async () => {
        const id = newId();
        createdHere.add(id);
        const reminder = { id, text: '', time: '', next: 0, daily: false };
        applyList([...reminders, reminder]); // сразу, чтобы первые буквы не потерялись
        cards.get(id).querySelector('.ac-text').focus();
        if (!(await send('add', { reminder }))) applyList(reminders.filter((r) => r.id !== id));
    };

    /* ---------- Загрузка и синхронизация ---------- */

    function applyList(list) {
        reminders = Array.isArray(list) ? list.map((r) => ({ ...r })) : [];
        try { localStorage.setItem(LS_KEY, JSON.stringify(reminders)); } catch (_) { /* копия не критична */ }
        render();
    }

    render();
    try {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes[STORE_KEY]) applyList(changes[STORE_KEY].newValue);
        });
        chrome.storage.local.get(STORE_KEY, async (res) => {
            const stored = res?.[STORE_KEY];
            const legacy = legacyReminders(Array.isArray(stored));
            if (stored) applyList(stored);
            for (const reminder of legacy) await send('add', { reminder });
        });

        // Напоминание сработало: bg.js выбирает одну вкладку, показываем сообщение и звук в ней.
        chrome.runtime.onMessage.addListener((msg, sender) => {
            if (sender.id !== chrome.runtime.id || msg?.action !== 'reminderFired') return;
            const toast = crmToast(msg.message, 'warning', { title: msg.title, sticky: true });
            const snooze = (minutes) => () => {
                const next = Date.now() + minutes * 60 * 1000;
                return send('add', { reminder: { id: newId(), text: msg.text || '', time: hhmm(next), next, daily: false } });
            };
            addToastButtons(toast, [['Через 5 мин', snooze(5)], ['Через 15 мин', snooze(15)]]);
            crmPlaySound();
        });
    } catch (_) { /* контекст расширения недоступен — страницу нужно перезагрузить */ }

    // Подошло время — просим bg.js показать. Повтор через 5 с, если напоминание всё ещё в списке.
    let askedAt = 0;
    setInterval(() => {
        const now = Date.now();
        if (now - askedAt < 5000 || !reminders.some((r) => r.next && r.next <= now)) return;
        askedAt = now;
        try {
            chrome.runtime.sendMessage({ action: 'reminder', op: 'fire' }, () => void chrome.runtime.lastError);
        } catch (_) { /* расширение обновилось — сработает после перезагрузки страницы */ }
    }, 1000);

    // Часы и обратный отсчёт обновляем только когда окно открыто.
    const tick = () => {
        if (win.style.display === 'none') return;
        const now = new Date();
        document.getElementById('clock_jsCRM').textContent =
            `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
        reminders.forEach(renderCountdown);
    };
    win.addEventListener('crm:shown', () => { sortCards(); tick(); });
    setInterval(tick, 1000);
})();
