// ============================================================
// ChMAF — Спец. комментарии: заметки по услугам и комплектам
// Сначала показываем услуги с заметками, остальное свёрнуто.
// ============================================================
(function () {
    'use strict';

    const API = 'https://backend.skyeng.ru/api';
    const EXCLUDED = ['self_study', 'talks', 'life_adult'];
    const PARALLEL = 4;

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
        try { return JSON.parse(text); } catch { throw new Error('сервер ответил непонятно'); }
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
        if (!/^\d+$/.test(id)) {
            result.innerHTML = cxEmpty('Введите числовой ID ученика', 'bad');
            return;
        }
        writeLocalStorage('crspUserId', id);
        result.innerHTML = chmafSkeletons(5);
        cxPerson(id).then((p) => { if (isMine()) $('who').textContent = `· ${p.name}`; }).catch(() => { /* имя не обязательно */ });

        try {
            const [servicesRaw, kitsRaw] = await Promise.all([
                get(`${API}/students/${id}/education-services/`),
                get(`${API}/v1/students/${id}/education-service-kits/`)
            ]);
            if (!isMine()) return;
            const services = toArray(servicesRaw).filter((s) => s.serviceTypeKey && !EXCLUDED.some((x) => s.serviceTypeKey.includes(x)));
            const kits = toArray(kitsRaw).filter((k) => k?.id != null);
            const jobs = [...services.map((item) => ({ item, kit: false })), ...kits.map((item) => ({ item, kit: true }))];

            let done = 0;
            const step = () => {
                if (!isMine()) return;
                $('progress').hidden = done >= jobs.length;
                $('status').textContent = `Читаю заметки: ${done} из ${jobs.length}`;
                $('progress').querySelector('i').style.width = `${(done / Math.max(1, jobs.length)) * 100}%`;
            };
            step();

            const cards = await pool(jobs, async ({ item, kit }) => {
                if (!isMine()) return null;
                const card = await readOne(item, kit, id, isMine).catch((error) => ({ ...describe(item, item), isKit: kit, error: error.message }));
                done++;
                step();
                return card;
            });
            if (isMine()) render(cards.filter(Boolean));
        } catch (error) {
            if (!isMine()) return;
            console.error('[Спец. комментарии]', error);
            $('progress').hidden = true;
            result.innerHTML = cxEmpty(`Не удалось загрузить: ${error.message}`, 'bad');
        }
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
                        .catch((error) => ({ ...describe(service, service), error: error.message })));
            }
        }
        return card;
    }

    // ── Карточки ────────────────────────────────────────────
    const hasNote = (c) => Boolean(c.note || c.special) || c.children.some(hasNote);

    function cardHtml(c, child = false) {
        const e = chmafEsc;
        const balance = Number(c.balance);
        const corp = [
            c.company && (c.companyId != null ? `<a href="https://crm2.skyeng.ru/companies/${encodeURIComponent(c.companyId)}" target="_blank" rel="noopener noreferrer">${e(c.company)}</a>` : e(c.company)),
            c.contract && (c.companyId != null && c.contractId != null
                ? `<a href="https://crm2.skyeng.ru/companies/${encodeURIComponent(c.companyId)}/contracts/${encodeURIComponent(c.contractId)}" target="_blank" rel="noopener noreferrer">договор ${e(c.contract)}</a>`
                : `договор ${e(c.contract)}`)
        ].filter(Boolean).join(', ');
        const note = (title, text) => (text ? `<div class="cx-c cx-note"><b style="color:#fde08a">${title}</b><span class="sp-note">${e(text)}</span></div>` : '');
        return `<div class="cx-c ${child ? 'sp-child' : ''}">
            <div class="cx-r"><span class="cx-m">${cxIcon(c.isKit ? 'box' : 'grad')}</span><b>${e(c.title)}</b><span class="cx-m">#${e(c.id ?? '—')}</span><span class="cx-g"></span>
                ${c.crisis ? '<span class="cx-t bd">На КМ</span>' : ''}
                ${c.stage ? `<span class="cx-t ${c.stage === 'lost' ? '' : 'ok'}" title="Этап${c.stageDb ? `. В клиентской базе: ${e(c.stageDb)}` : ''}">${e(c.stage)}</span>` : ''}
                ${c.balance == null || c.balance === '' ? '' : `<span class="cx-t ${balance > 0 ? 'ok' : balance < 0 ? 'bd' : 'wr'}">Баланс ${e(c.balance)}</span>`}</div>
            ${note('Заметка оператора', c.note)}${note('Особенности договора', c.special)}
            ${c.reason ? `<span class="cx-m">Некорректная: ${e(c.reason)}</span>` : ''}
            ${c.error ? `<span style="color:#fca5a5">Подробности не загрузились: ${e(c.error)}</span>` : ''}
            ${corp || c.created ? `<span class="cx-m cx-sm">${[corp, c.created && `создана ${e(c.created)}`].filter(Boolean).join(' · ')}</span>` : ''}
        </div>${c.children.map((x) => cardHtml(x, true)).join('')}`;
    }

    function render(cards) {
        const bad = cards.filter((c) => c.reason);
        const lost = cards.filter((c) => !c.reason && c.stage === 'lost');
        const live = cards.filter((c) => !c.reason && c.stage !== 'lost');
        const noted = live.filter((c) => hasNote(c) || c.error);
        const plain = live.filter((c) => !noted.includes(c));

        $('totals').innerHTML = [
            [live.filter((c) => !c.isKit).length, 'Услуг', 'bl'], [live.filter((c) => c.isKit).length, 'Комплектов', 'bl'],
            [lost.length, 'Потерянных', ''], [bad.length, 'Некорректных', 'wr']
        ].filter(([n]) => n).map(([n, t, tone]) => `<span class="cx-t ${tone}">${t} ${n}</span>`).join('');

        const fold = (title, list, open = false) => (list.length
            ? `<details ${open ? 'open' : ''}><summary>${title} · ${list.length}</summary><div class="cx-li">${list.map((c) => cardHtml(c)).join('')}</div></details>` : '');
        $('result').innerHTML = cards.length
            ? (noted.length ? noted.map((c) => cardHtml(c)).join('') : cxEmpty('В рабочих услугах заметок нет')) +
              fold('Без заметок', plain, !noted.length) +
              // Заметки в закрытых услугах тоже могут пригодиться — подсказываем, что они там есть
              fold(`Потерянные${lost.some(hasNote) ? ' (есть заметки)' : ''}`, lost) + fold('Некорректные', bad)
            : cxEmpty('Услуг и комплектов нет');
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
    $('input').value = $('input').dataset.auto = String(readLocalStorage('crspUserId', '') || '').replace(/\D/g, '');
    $('result').innerHTML = cxEmpty('Введите ID ученика или возьмите его из открытого чата');

    window.getCRMSPecialData = load;
    window.getbutCRMSPecialButtonPress = () => {
        if (!cxToggle('AF_CRMSPecial')) return;
        cxAutofill($('input'), cxChatUser().studentId);
        $('input').focus();
    };
})();
