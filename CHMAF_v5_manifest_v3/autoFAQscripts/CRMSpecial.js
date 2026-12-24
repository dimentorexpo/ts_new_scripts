// ============================================================
// ChMAF — Спец. комментарии: заметки по услугам и комплектам
// Сначала показываем услуги с заметками, остальное свёрнуто.
// ============================================================
(function () {
    'use strict';

    const API = 'https://backend.skyeng.ru/api';
    const EXCLUDED = ['self_study', 'talks', 'life_adult'];
    const PARALLEL = 4;
    const FRESH = 5 * 60 * 1000; // старше — при открытии окна обновляем

    createWindow('AF_CRMSPecial', 'winTopCRMSPecial', 'winLeftCRMSPecial', `
        <style>
            #AF_CRMSPecial .sp-note { white-space: pre-wrap; overflow-wrap: anywhere; }
            #AF_CRMSPecial details > summary { cursor: pointer; padding: 6px 2px; font-weight: 600; color: #c9d5ea; }
            #AF_CRMSPecial details > .cx-li { padding-top: 6px; }
            #AF_CRMSPecial .sp-child { margin-left: 18px; }
        </style>
        <div class="cx" style="--w:700px">
            ${cxHead('star', 'Спец. комментарии <span class="cx-m" id="skyeng-who"></span>', [['skyeng-open', 'open', 'Открыть в CRM']], 'hidecrmsp')}
            <div class="cx-r nw">
                ${cxField('search', 'id="skyeng-input" inputmode="numeric" placeholder="ID ученика"')}
                <button type="button" class="cx-b" id="skyeng-from-chat" title="Взять ученика из открытого чата">${cxIcon('user')}Из чата</button>
                <button type="button" class="cx-b p" id="skyeng-btn">Загрузить</button>
            </div>
            <div id="skyeng-progress" hidden><span class="cx-m cx-sm" id="skyeng-status"></span><span class="cx-bar"><i style="width:0"></i></span></div>
            <div class="cx-r" id="skyeng-totals"></div>
            <div class="cx-li cx-scroll" id="skyeng-result" style="--mh:min(560px, 60vh); gap:8px"></div>
        </div>`);
    hideWindowOnClick('AF_CRMSPecial', 'hidecrmsp');
    hideWindowOnDoubleClick('AF_CRMSPecial');

    const $ = (id) => document.getElementById(`skyeng-${id}`);
    const guard = cxGuard();
    // jobs[i] — услуга или комплект из списка, cards[i] — его карточка (null, пока не загрузилась)
    const state = { id: '', jobs: [], cards: [], missing: [], loadedAt: 0, isMine: () => false };
    const reasonText = (error) => (/HTTP 40[13]/.test(error.message) ? 'нужно войти на crm2.skyeng.ru' : error.message);

    // ── Разбор ответов: формат у разных адресов отличается ──────
    async function get(url) {
        const response = await chmafBgOk({
            action: 'getFetchRequest',
            fetchURL: url,
            requestOptions: {
                method: 'GET',
                headers: { accept: 'application/json, text/plain, */*', 'accept-language': 'ru' },
                referrer: 'https://crm2.skyeng.ru/',
                credentials: 'include'
            }
        }, 20_000);
        const text = String(response.fetchansver ?? '');
        if (!text.trim()) return {};
        const answer = cxParse(text, 'crm2.skyeng.ru');
        cxRefusal(answer);
        return answer;
    }

    function toArray(raw) {
        if (Array.isArray(raw)) return raw;
        for (const key of ['data', 'items', 'results', 'services', 'kits']) {
            if (Array.isArray(raw?.[key])) return raw[key];
        }
        return raw && typeof raw === 'object' && Object.keys(raw).length ? [raw] : [];
    }

    function deepFind(obj, test, depth = 0) {
        if (!obj || typeof obj !== 'object' || depth > 8) return null;
        if (!Array.isArray(obj) && test(obj)) return obj;
        for (const value of Object.values(obj)) {
            const found = deepFind(value, test, depth + 1);
            if (found) return found;
        }
        return null;
    }
    /** Поле объекта или ближайшее одноимённое внутри вложенных. */
    const pick = (obj, key) => deepFind(obj, (o) => key in o)?.[key];
    const incorrect = (obj) => { const v = obj?.incorrectnessReason ?? pick(obj, 'incorrectnessReason'); return v == null || v === '' ? '' : String(v); };

    /** Детали услуги или комплекта → то, что показываем. */
    function describe(raw, base = {}) {
        const main = deepFind(raw, (o) => 'id' in o && Object.keys(o).length >= 5) || raw || {};
        const field = (key) => main[key] ?? pick(raw, key);
        const corp = field('corporate');
        const contract = corp?.contract ?? field('contract') ?? {};
        const kit = field('productKit');
        const isKit = Boolean(kit) && !field('serviceTypeKey');
        return {
            id: field('id') ?? base.id,
            isKit,
            title: isKit ? kit.title || kit.code || 'Комплект' : field('serviceTypeKey') || base.serviceTypeKey || 'Услуга',
            stage: field('stage') ?? base.stage ?? '',
            stageDb: field('stageFromClientDb') || '',
            crisis: Boolean(field('isOnCrisisSupport')),
            balance: field('balance'),
            created: String(field('createdAt') || '').slice(0, 10).split('-').reverse().join('.'),
            note: String(field('operatorNote') || '').trim(),
            special: String(contract.specialNote ?? field('specialNote') ?? '').trim(),
            company: corp?.companyName || field('companyName') || '',
            companyId: corp?.companyId ?? null,
            contract: contract.title || (contract.id != null ? `№ ${contract.id}` : ''),
            contractId: contract.id ?? null,
            children: []
        };
    }

    async function kitDetail(kitId, userId) {
        try {
            return await get(`${API}/v1/students/${userId}/education-service-kits/${kitId}/general/`);
        } catch (error) {
            if (!/404/.test(error.message)) throw error;
            // У части комплектов карточки нет — берём короткую версию и отдельно услуги внутри
            const short = await get(`${API}/v1/education-service-kits/${kitId}/`).catch(() => { throw error; });
            return { ...short, _short: true };
        }
    }

    /** Выполняет задачи по нескольку сразу, порядок результатов сохраняется. */
    async function pool(items, work) {
        const out = new Array(items.length);
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, async () => {
            while (next < items.length) { const i = next++; out[i] = await work(items[i]); }
        }));
        return out;
    }

    async function load(userId) {
        const input = $('input');
        if (userId !== undefined) input.value = String(userId).replace(/\D/g, '');
        const id = input.value.trim();
        const isMine = guard.next(); // новый поиск отменяет прежний
        const result = $('result');
        $('totals').replaceChildren();
        $('who').textContent = '';
        $('progress').hidden = true;
        state.loadedAt = 0;
        if (!/^\d+$/.test(id)) {
            result.innerHTML = cxEmpty('Введите числовой ID ученика', 'bad');
            return;
        }
        Object.assign(state, { id, jobs: [], cards: [], missing: [], loadedAt: 0, isMine });
        result.innerHTML = chmafSkeletons(5);
        cxPerson(id).then((p) => { if (isMine()) $('who').textContent = `· ${p.name}`; }).catch(() => { /* имя не обязательно */ });

        try {
            const lists = await Promise.allSettled([
                get(`${API}/students/${id}/education-services/`),
                get(`${API}/v1/students/${id}/education-service-kits/`)
            ]);
            if (!isMine()) return;
            if (lists.every((l) => l.status === 'rejected')) throw lists[0].reason;
            state.missing = lists.map((l, i) => l.reason && `${['Услуги', 'Комплекты'][i]} не загрузились: ${reasonText(l.reason)}`).filter(Boolean);
            const [servicesRaw, kitsRaw] = lists.map((l) => l.value);
            const services = toArray(servicesRaw).filter((s) => s.serviceTypeKey && !EXCLUDED.some((x) => s.serviceTypeKey.includes(x)));
            const kits = toArray(kitsRaw).filter((k) => k?.id != null);
            state.jobs = [...services.map((item) => ({ item, kit: false })), ...kits.map((item) => ({ item, kit: true }))];
            state.cards = state.jobs.map(() => null);

            let done = 0;
            const step = () => {
                const total = state.jobs.length;
                $('progress').hidden = done >= total;
                $('status').textContent = `Читаю заметки: ${done} из ${total}`;
                $('progress').querySelector('i').style.width = `${(done / Math.max(1, total)) * 100}%`;
            };
            step();
            await pool(state.jobs.map((_, i) => i), async (i) => {
                if (!isMine()) return;
                const card = await readCard(i, isMine);
                if (!isMine()) return;
                state.cards[i] = card;
                done++;
                step();
                if (hasNote(card) && done < state.jobs.length) renderEarly();
            });
            if (!isMine()) return;
            state.loadedAt = Date.now();
            render();
        } catch (error) {
            if (!isMine()) return;
            console.error('[Спец. комментарии]', error);
            $('progress').hidden = true;
            result.innerHTML = cxEmpty(`Не удалось загрузить: ${reasonText(error)}`, 'bad');
        }
    }

    const readCard = (i, isMine) => {
        const { item, kit } = state.jobs[i];
        return readOne(item, kit, state.id, isMine).catch((error) => ({ ...describe(item, item), isKit: kit, error: reasonText(error) }));
    };

    /** «Повторить» на карточке: перечитываем только её. */
    async function retry(i, button) {
        const { isMine } = state;
        button.disabled = true;
        button.textContent = 'Загружаю…';
        const card = await readCard(i, isMine);
        if (!isMine() || !card) return;
        state.cards[i] = card;
        render();
    }

    async function readOne(item, kit, userId, isMine) {
        // Детали некорректной услуги сервер отдаёт с ошибкой 500, поэтому не запрашиваем
        const reason = incorrect(item);
        if (reason) return { ...describe(item, item), isKit: kit, reason };

        const raw = kit ? await kitDetail(item.id, userId) : await get(`${API}/students/${userId}/education-services/${item.id}/general/`);
        const card = { ...describe(raw, item), isKit: kit, reason: incorrect(raw) };
        if (kit && raw._short && !card.reason && card.stage !== 'lost') {
            for (const service of pick(raw, 'educationServices') || []) {
                if (!isMine()) return null;
                const why = incorrect(service);
                card.children.push(why ? { ...describe(service, service), reason: why }
                    : await get(`${API}/students/${userId}/education-services/${service.id}/general/`)
                        .then((r) => ({ ...describe(r, service), reason: incorrect(r) }))
                        .catch((error) => ({ ...describe(service, service), error: reasonText(error) })));
            }
        }
        return card;
    }

    // ── Карточки ────────────────────────────────────────────
    const hasNote = (c) => Boolean(c.note || c.special) || c.children.some(hasNote);

    const failed = (c) => Boolean(c.error) || c.children.some(failed);

    /** path — где карточка лежит: «номер» или «номер.номер услуги внутри комплекта». */
    function cardHtml(c, path, child = false) {
        const e = chmafEsc;
        const balance = Number(c.balance);
        const corp = [
            c.company && (c.companyId != null ? `<a href="https://crm2.skyeng.ru/companies/${encodeURIComponent(c.companyId)}" target="_blank" rel="noopener noreferrer">${e(c.company)}</a>` : e(c.company)),
            c.contract && (c.companyId != null && c.contractId != null
                ? `<a href="https://crm2.skyeng.ru/companies/${encodeURIComponent(c.companyId)}/contracts/${encodeURIComponent(c.contractId)}" target="_blank" rel="noopener noreferrer">договор ${e(c.contract)}</a>`
                : `договор ${e(c.contract)}`)
        ].filter(Boolean).join(', ');
        const note = (title, key) => (c[key] ? `<div class="cx-c cx-note"><div class="cx-r"><b class="cx-g" style="color:#fde08a">${title}</b>
            <button type="button" class="cx-sq cx-mini" data-copy="${path}" data-key="${key}" title="Скопировать заметку" aria-label="Скопировать заметку">${cxIcon('copy')}</button></div>
            <span class="sp-note">${cxLinkify(c[key])}</span></div>` : '');
        return `<div class="cx-c ${child ? 'sp-child' : ''}">
            <div class="cx-r"><span class="cx-m">${cxIcon(c.isKit ? 'box' : 'grad')}</span><b>${e(c.title)}</b><span class="cx-m">#${e(c.id ?? '—')}</span><span class="cx-g"></span>
                ${c.crisis ? '<span class="cx-t bd">На КМ</span>' : ''}
                ${c.stage ? `<span class="cx-t ${c.stage === 'lost' ? '' : 'ok'}" title="Этап${c.stageDb ? `. В клиентской базе: ${e(c.stageDb)}` : ''}">${e(c.stage)}</span>` : ''}
                ${c.balance == null || c.balance === '' ? '' : `<span class="cx-t ${balance > 0 ? 'ok' : balance < 0 ? 'bd' : 'wr'}">Баланс ${e(c.balance)}</span>`}</div>
            ${note('Заметка оператора', 'note')}${note('Особенности договора', 'special')}
            ${c.reason ? `<span class="cx-m">Некорректная: ${e(c.reason)}</span>` : ''}
            ${c.error ? `<span style="color:#fca5a5">Подробности не загрузились: ${e(c.error)}</span>` : ''}
            ${!child && failed(c) ? `<div class="cx-r"><button type="button" class="cx-b s" data-retry="${path}">${cxIcon('refresh')}Повторить</button></div>` : ''}
            ${corp || c.created ? `<span class="cx-m cx-sm">${[corp, c.created && `создана ${e(c.created)}`].filter(Boolean).join(' · ')}</span>` : ''}
        </div>${c.children.map((x, n) => cardHtml(x, `${path}.${n}`, true)).join('')}`;
    }

    const cardAt = (c) => cardHtml(c, state.cards.indexOf(c));
    const isLive = (c) => !c.reason && c.stage !== 'lost';

    /** Пока грузятся остальные услуги, показываем уже найденные заметки. */
    function renderEarly() {
        $('result').innerHTML = state.cards.filter((c) => c && isLive(c) && hasNote(c)).map(cardAt).join('') + chmafSkeletons(2);
    }

    function render() {
        const cards = state.cards.filter(Boolean);
        const bad = cards.filter((c) => c.reason);
        const lost = cards.filter((c) => !c.reason && c.stage === 'lost');
        const live = cards.filter(isLive);
        const noted = live.filter((c) => hasNote(c) || failed(c));
        const plain = live.filter((c) => !noted.includes(c));

        $('totals').innerHTML = [
            [live.filter((c) => !c.isKit).length, 'Услуг', 'bl'], [live.filter((c) => c.isKit).length, 'Комплектов', 'bl'],
            [lost.length, 'Потерянных', ''], [bad.length, 'Некорректных', 'wr']
        ].filter(([n]) => n).map(([n, t, tone]) => `<span class="cx-t ${tone}">${t} ${n}</span>`).join('') +
            state.missing.map((text) => `<span class="cx-t bd">${chmafEsc(text)}</span>`).join('');

        const opened = new Set([...$('result').querySelectorAll('details[open]')].map((d) => d.dataset.fold)); // после «Повторить» разделы остаются открытыми
        const fold = (key, title, list, open = false) => (list.length
            ? `<details data-fold="${key}" ${open || opened.has(key) ? 'open' : ''}><summary>${title} · ${list.length}</summary><div class="cx-li">${list.map(cardAt).join('')}</div></details>` : '');
        $('result').innerHTML = cards.length
            ? (noted.length ? noted.map(cardAt).join('') : cxEmpty('В рабочих услугах заметок нет')) +
              fold('plain', 'Без заметок', plain, !noted.length) +
              // Заметки в закрытых услугах тоже могут пригодиться — подсказываем, что они там есть
              fold('lost', `Потерянные${lost.some(hasNote) ? ' (есть заметки)' : ''}`, lost) + fold('bad', 'Некорректные', bad)
            : cxEmpty(state.missing.length ? 'Загрузилось не всё, показать нечего' : 'Услуг и комплектов нет');
    }

    $('btn').addEventListener('click', () => load());
    $('input').addEventListener('keydown', (event) => { if (event.key === 'Enter') load(); });
    $('from-chat').addEventListener('click', () => {
        const { studentId } = cxChatUser();
        if (studentId) load(studentId); else notify('В открытом чате нет ID ученика', 'warning');
    });
    $('open').addEventListener('click', () => {
        const id = $('input').value.trim();
        if (/^\d+$/.test(id)) window.open(`https://crm2.skyeng.ru/persons/${id}`, '_blank', 'noopener');
    });
    $('input').addEventListener('input', () => {
        const clean = $('input').value.replace(/\D/g, '');
        if (clean !== $('input').value) $('input').value = clean;
    });
    $('result').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (button?.dataset.retry) retry(Number(button.dataset.retry), button);
        if (!button?.dataset.copy) return;
        const [i, child] = button.dataset.copy.split('.');
        const card = child === undefined ? state.cards[i] : state.cards[i].children[child];
        cxCopy(card[button.dataset.key], 'Заметка скопирована');
    });
    localStorage.removeItem('crspUserId'); // последнего ученика больше не запоминаем
    const START = 'Введите ID ученика или возьмите его из открытого чата';
    $('result').innerHTML = cxEmpty(START);
    $('input').addEventListener('cx-cleared', () => {
        guard.cancel();
        Object.assign(state, { id: '', jobs: [], cards: [], missing: [], loadedAt: 0 });
        $('totals').replaceChildren();
        $('who').textContent = '';
        $('progress').hidden = true;
        $('result').innerHTML = cxEmpty(START);
    });

    window.getCRMSPecialData = load;
    window.getbutCRMSPecialButtonPress = () => {
        if (!cxToggle('AF_CRMSPecial')) return;
        cxAutofill($('input'), cxChatUser().studentId);
        const id = $('input').value;
        // Ученик сменился или данные устарели. Пока идёт загрузка этого же ученика, второй раз не начинаем
        const loading = state.id === id && !state.loadedAt && $('result').querySelector('.chmaf-skel, [class*="skel"]');
        if (id && !loading && (id !== state.id || Date.now() - state.loadedAt > FRESH)) load();
        if (!id) $('input').focus();
    };
})();
