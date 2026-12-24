(() => {
    const PS_ICONS = {
        search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4', close: 'M6 6l12 12M18 6 6 18', card: 'M3 6h18v12H3zM3 10h18M7 15h3',
        list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', repeat: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', check: 'm5 12 5 5 9-10',
        warn: 'M12 4 2.500 20h19zM12 10v4M12 17h.01', clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4l3 2', bank: 'M3 10 12 4l9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',
        back: 'M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2', stop: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M6.500 6.500l11 11', dot: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'
    };
    // Эмодзи вместо SVG: Настройки ChMAF → «Новые иконки → Страницы CRM»
    const crmEmoji = (emoji) => `<text class="chmaf-emo" display="none" x="12" y="12.500" text-anchor="middle" dominant-baseline="central" font-size="19" stroke="none">${emoji}</text>`;
    (() => {
        const style = document.createElement('style');
        style.textContent = '.chmaf-emo{display:none}html.chmaf-emo-on .chmaf-emo{display:inline}html.chmaf-emo-on .chmaf-emo~*{display:none}';
        document.documentElement.append(style);
        const apply = (on) => document.documentElement.classList.toggle('chmaf-emo-on', !!on);
        try {
            chrome.storage.local.get('chmafCrmEmoji', (data) => apply(data?.chmafCrmEmoji));
            chrome.storage.onChanged.addListener((changes) => { if (changes.chmafCrmEmoji) apply(changes.chmafCrmEmoji.newValue); });
        } catch { /* контекст расширения потерян */ }
    })();

    const PS_EMOJI = { search: '🔍', close: '❌', card: '💳', list: '📋', repeat: '🔄', check: '✅', warn: '⚠️', clock: '⏳', bank: '🇧🇾', back: '↩️', stop: '⛔', dot: '▫️' };
    const psIcon = (name) => `<svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-.2em;flex:none" aria-hidden="true">${crmEmoji(PS_EMOJI[name])}<path d="${PS_ICONS[name]}"/></svg>`;

    // 1. Очистка предыдущих элементов и снятие подсветки
    const existingFab = document.getElementById('ps-fab-btn');
    const existingPanel = document.getElementById('ps-checker-panel');
    const existingStyle = document.getElementById('ps-custom-styles');

    if (existingFab) existingFab.remove();
    if (existingPanel) existingPanel.remove();
    if (existingStyle) existingStyle.remove();

    const MARKS = ['ps-status-completed', 'ps-status-failed', 'ps-status-processing', 'ps-status-refunded', 'ps-status-canceled',
        'ps-recurrent-highlight', 'ps-overpay-failed',
        'ps-highlighted-row-completed', 'ps-highlighted-row-failed', 'ps-highlighted-row-processing', 'ps-row-found'];

    /** Своя подсказка на ячейке; подсказку сайта запоминаем и потом возвращаем. */
    function setTitle(cell, text) {
        if (cell.dataset.psTitle === undefined) cell.dataset.psTitle = cell.title;
        cell.title = text;
    }

    function clearHighlighting() {
        document.querySelectorAll('.ps-overpay-badge').forEach(badge => badge.remove());
        document.querySelectorAll(MARKS.map(name => `.${name}`).join(',')).forEach(el => el.classList.remove(...MARKS));
        document.querySelectorAll('[data-ps-title]').forEach(el => {
            el.title = el.dataset.psTitle;
            delete el.dataset.psTitle;
        });
    }

    clearHighlighting();

    // 2. Список платежных систем с поддержкой автоплатежей
    const paymentSystems = [
        "bank131.agt",
        "gazprombank.skyeng.ano", "gazprombank.skypro.ano", "gazprombank.skysmart.ano",
        "payanyway.skyeng.ano", "payanyway.skypro.ano", "payanyway.skysmart.ano",
        "rsb.bank_card.skyeng.ano", "rsb.bank_card.skypro.ano", "rsb.bank_card.skysmart.ano",
        "sber-direct.skyeng.ano", "sber-direct.skyeng.courses.ano", "sber-direct.skypro.ano",
        "sber-direct.skysmart.ano", "sber-direct.skysmart.homeschool.ano",
        "sber.skyeng.ano", "sber.skyeng.courses.ano", "sber.skysmart.ano", "sber.skysmart.homeschool.ano",
        "stripe.ltitc",
        "tinkoff.ano", "tinkoff.english", "tinkoff.premium.ano", "tinkoff.salebot.ano",
        "tinkoff.skyeng", "tinkoff.skypro.ano", "tinkoff.skysmart-premium.ano", "tinkoff.skysmart.ano"
    ];

    // Точное сравнение по коду системы. Раньше было includes(): «tinkoff.skyeng»
    // совпадало с любым кодом, который начинается так же (например, «tinkoff.skyeng.sbp»),
    // и автоплатёж подсвечивался там, где его нет.
    const recurrentSystems = new Set(paymentSystems.map(ps => ps.toLowerCase()));

    function isRecurrentSystem(psText) {
        return psText
            .toLowerCase()
            .split(/[\s,;()\/|]+/)
            .some(token => recurrentSystems.has(token));
    }

    const rowsOf = tbody => [...tbody.rows];
    const cellText = (row, index) => (row.cells[index]?.textContent || '').trim();

    /** Колонки «Статус» и «Платёжная система»: сначала по заголовкам, потом по содержимому. -1 — не нашли. */
    function findColumns(tbody) {
        const headers = [...(tbody.closest('table')?.tHead?.rows[0]?.cells || [])].map(h => h.textContent.trim().toLowerCase());
        const find = (...list) => {
            for (const re of list) {
                const index = headers.findIndex(h => re.test(h));
                if (index >= 0) return index;
            }
            return -1;
        };
        let status = find(/^(статус|status)$/, /(статус|status)(?!.*(дат|date))/);
        let ps = find(/(платёжн|платежн)\S*\s+систем/, /payment[\s_-]*system|paysystem|provider|gateway/, /^(система|system|пс)$/);

        // Код системы выглядит как «tinkoff.skyeng.ano» — такую колонку видно и без заголовка
        if (ps < 0) {
            const isCode = text => isRecurrentSystem(text) || /overpay/i.test(text) || /^[a-z][\w-]*(\.[a-z][\w-]*)+$/i.test(text);
            for (const row of rowsOf(tbody)) {
                ps = [...row.cells].findIndex(cell => isCode(cell.textContent.trim()));
                if (ps >= 0) break;
            }
        }
        if (!headers.length) { // старая таблица без заголовков
            if (status < 0) status = 1;
            if (ps < 0) ps = 4;
        }
        return { status, ps };
    }

    // Статусы: [ключ, как узнать, подпись, значок]. Порядок важен
    const STATUSES = [
        ['failed', /fail/, 'Платёж не прошёл', 'close'],
        ['refunded', /refund/, 'Платёж возвращён', 'back'],
        ['canceled', /cancel/, 'Платёж отменён', 'stop'],
        ['processing', /processing/, 'Платёж в обработке', 'clock'],
        ['completed', /^completed/, 'Платёж прошёл', 'check']
    ];
    const statusOf = text => STATUSES.find(([, re]) => re.test(text));

    const payments = n => `${n} ${n % 100 > 10 && n % 100 < 15 ? 'платежей' : n % 10 === 1 ? 'платёж' : n % 10 > 1 && n % 10 < 5 ? 'платежа' : 'платежей'}`;
    const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

    // 3. Стили интерфейса и подсветки таблицы
    const style = document.createElement('style');
    style.id = 'ps-custom-styles';
    style.textContent = `
        #ps-fab-btn {
            position: fixed; bottom: 24px; right: 24px; width: 56px; height: 56px;
            border-radius: 50%; background: #303b4d; color: #fff; border: none;
            box-shadow: 0 4px 12px rgba(0,0,0,0.25); cursor: pointer; z-index: 999998;
            font-size: 26px; display: flex; align-items: center; justify-content: center;
            transition: transform 0.2s, background 0.2s;
        }
        #ps-fab-btn:hover { transform: scale(1.1); background: #2563eb; }

        #ps-checker-panel {
            position: fixed; bottom: 90px; right: 24px; width: 390px; max-height: 75vh;
            background: #ffffff; border: 1px solid #d1d5db; box-shadow: 0 10px 25px rgba(0,0,0,0.2);
            z-index: 999999; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            font-size: 13px; display: flex; flex-direction: column; border-radius: 12px; overflow: hidden;
            animation: ps-slide-up 0.3s ease-out;
        }
        @keyframes ps-slide-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }

        #ps-checker-header {
            background: #1f2937; color: #fff; padding: 12px 16px; display: flex;
            justify-content: space-between; align-items: center;
        }
        #ps-checker-header span { font-weight: 600; font-size: 14px; }
        #ps-checker-close { cursor: pointer; font-size: 18px; line-height: 1; opacity: 0.7; }
        #ps-checker-close:hover { opacity: 1; }

        #ps-checker-body { padding: 16px; overflow-y: auto; flex: 1; background: #f9fafb; }

        .verdict-box {
            padding: 12px; border-radius: 8px; font-weight: 700; text-align: center;
            margin-bottom: 12px; font-size: 14px; line-height: 1.4;
        }
        .verdict-yes { background: #d1fae5; color: #065f46; border: 1px solid #6ee7b7; }
        .verdict-warning { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
        .verdict-info { background: #e0f2fe; color: #075985; border: 1px solid #7dd3fc; }
        .verdict-no { background: #f3f4f6; color: #4b5563; border: 1px solid #d1d5db; }

        .ps-recommendation-box {
            margin-bottom: 12px; padding: 10px; background: #fae8ff; border-radius: 6px;
            border-left: 4px solid #9333ea; color: #581c87; font-size: 12px; line-height: 1.4;
        }

        .ps-btn {
            width: 100%; padding: 10px; border: none; border-radius: 6px; cursor: pointer;
            font-size: 13px; font-weight: 600; margin-top: 8px; transition: background 0.2s;
        }
        .ps-btn-reset { background: #e5e7eb; color: #374151; }
        .ps-btn-reset:hover { background: #d1d5db; }

        .legend-item {
            display: flex; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 12px;
        }
        .legend-color {
            width: 16px; height: 16px; border-radius: 4px; border: 1px solid rgba(0,0,0,0.1); flex-shrink: 0;
        }

        /* Табличные стили */
        .ps-highlighted-row-completed { background-color: #f0fdf4 !important; }
        .ps-highlighted-row-failed { background-color: #fef2f2 !important; }
        .ps-highlighted-row-processing { background-color: #fffbeb !important; }

        .ps-status-completed {
            background-color: #d1fae5 !important; color: #065f46 !important;
            font-weight: bold !important; border: 1px solid #10b981 !important;
        }
        .ps-status-failed {
            background-color: #fee2e2 !important; color: #991b1b !important;
            font-weight: bold !important; border: 2px solid #ef4444 !important;
        }
        .ps-status-processing {
            background-color: #fef3c7 !important; color: #92400e !important;
            font-weight: bold !important; border: 2px solid #f59e0b !important;
        }

        .ps-status-refunded {
            background-color: #dbeafe !important; color: #1e40af !important;
            font-weight: bold !important; border: 1px solid #3b82f6 !important;
        }
        .ps-status-canceled {
            background-color: #e5e7eb !important; color: #374151 !important;
            font-weight: bold !important; border: 1px solid #9ca3af !important;
        }
        .ps-row-found { outline: 3px solid #2563eb !important; outline-offset: -3px; }

        .ps-stat {
            display: flex; align-items: center; gap: 7px; width: 100%; padding: 5px 8px; margin-top: 3px;
            background: #fff; border: 1px solid #e5e7eb; border-radius: 6px; color: #374151; font: inherit; text-align: left; cursor: pointer;
        }
        .ps-stat:hover { border-color: #2563eb; color: #1d4ed8; }
        .ps-stat b { margin-left: auto; }

        .ps-recurrent-highlight {
            background-color: #fef08a !important; color: #854d0e !important;
            font-weight: 900 !important; border: 2px dashed #eab308 !important;
        }
        .ps-recurrent-highlight::before {
            content: "↻ "; font-weight: 700;
        }

        /* Стили для overpay + failed */
        .ps-overpay-failed {
            background-color: #f3e8ff !important; color: #581c87 !important;
            font-weight: 800 !important; border: 2px dashed #9333ea !important;
        }
        .ps-overpay-badge {
            display: block; margin-top: 4px; padding: 3px 6px;
            background: #9333ea; color: #ffffff !important;
            font-size: 11px; font-weight: bold; border-radius: 4px;
            text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.2);
        }

		.ps-btn-list { background: #e0f2fe; color: #0369a1; }
        .ps-btn-list:hover { background: #bae6fd; }

        #ps-systems-list-container {
            margin-top: 10px;
            padding: 10px;
            background: #ffffff;
            border: 1px solid #e5e7eb;
            border-radius: 6px;
            max-height: 180px;
            overflow-y: auto;
            font-size: 11px;
            line-height: 1.6;
        }
        .ps-system-item {
            padding: 3px 6px;
            margin-bottom: 4px;
            background: #f3f4f6;
            border-radius: 4px;
            font-family: monospace;
            word-break: break-all;
            color: #1f2937;
        }
    `;
    document.head.appendChild(style);

    // 4. Кнопка запуска (FAB)
    const fabBtn = document.createElement('button');
    fabBtn.id = 'ps-fab-btn';
    fabBtn.title = 'Проверить платежи и автоплатежи';
    fabBtn.type = 'button';
    fabBtn.innerHTML = psIcon('search');
    fabBtn.setAttribute('aria-label', 'Проверить платежи и автоплатежи');
    document.body.appendChild(fabBtn);

    // 5. Боковая панель
    const panel = document.createElement('div');
    panel.id = 'ps-checker-panel';
    panel.style.display = 'none';
    panel.innerHTML = `
        <div id="ps-checker-header">
            <span>${psIcon('card')} Анализ платежей</span>
            <span id="ps-checker-close" role="button" tabindex="0" title="Закрыть">${psIcon('close')}</span>
        </div>
<div id="ps-checker-body">
            <div id="ps-verdict" class="verdict-box verdict-no">Нажмите для сканирования</div>
            <div id="ps-recommendation"></div>
            <div id="ps-legend" style="margin-bottom: 12px; padding: 10px; background: #fff; border-radius: 6px; border: 1px solid #e5e7eb;"></div>
            <div id="ps-details" style="font-size: 13px; color: #4b5563; line-height: 1.5;"></div>
            <button class="ps-btn ps-btn-reset" id="ps-reset-btn">Сбросить подсветку</button>
            <button class="ps-btn ps-btn-list" id="ps-toggle-systems-btn">${psIcon('list')} Список систем с автоплатежами</button>
            <div id="ps-systems-list-container" style="display: none;"></div>
        </div>


    `;
    document.body.appendChild(panel);

    // 6. Основной алгоритм проверки
    let found = new Map(); // вид платежа → его строки: по ним прокручивает статистика
    let current = { kind: '', index: -1 };

    function scanAndHighlight() {
        clearHighlighting();
        found = new Map();
        current = { kind: '', index: -1 };
        let total = 0;
        let psUnknown = false;
        const add = (kind, row) => found.set(kind, [...(found.get(kind) || []), row]);
        const count = kind => found.get(kind)?.length || 0;

        document.querySelectorAll('table > tbody').forEach(tbody => {
            const columns = findColumns(tbody);
            if (columns.status < 0) return;
            const rows = rowsOf(tbody).filter(row => cellText(row, columns.status));
            if (!rows.some(row => statusOf(cellText(row, columns.status).toLowerCase()))) return; // не таблица платежей
            if (columns.ps < 0) psUnknown = true;

            rows.forEach(row => {
                const raw = cellText(row, columns.status);
                const status = statusOf(raw.toLowerCase());
                const kind = status ? status[0] : `other:${raw.slice(0, 40)}`;
                total++;
                add(kind, row);
                if (!status) return;

                const statusCell = row.cells[columns.status];
                statusCell.classList.add(`ps-status-${kind}`);
                setTitle(statusCell, status[2]);
                if (['failed', 'processing', 'completed'].includes(kind)) row.classList.add(`ps-highlighted-row-${kind}`);

                const psCell = row.cells[columns.ps];
                if (!psCell) return;
                if (kind === 'failed' && /overpay/i.test(psCell.textContent)) {
                    add('overpay', row);
                    psCell.classList.add('ps-overpay-failed');
                    setTitle(psCell, 'Ошибка Overpay: рекомендуется использовать платежную систему "Белорусский банк"');
                    const badge = document.createElement('div');
                    badge.className = 'ps-overpay-badge';
                    badge.innerHTML = `${psIcon('bank')} Предложить «Белорусский банк»`;
                    psCell.appendChild(badge);
                }
                if (kind === 'completed' && isRecurrentSystem(psCell.textContent)) {
                    add('recurrent', row);
                    psCell.classList.add('ps-recurrent-highlight');
                    setTitle(psCell, 'Внимание: эта платежная система поддерживает автоплатежи (рекуррент)!');
                }
            });
        });
        const recurrentCount = count('recurrent');
        const completedCount = count('completed');
        const failedCount = count('failed');
        const overpayFailedCount = count('overpay');

        // Обновляем легенду
        const legendBox = document.getElementById('ps-legend');
        legendBox.innerHTML = `
            <div class="legend-item">
                <div class="legend-color" style="background: #fef08a; border: 2px dashed #eab308;"></div>
                <span>${psIcon('repeat')} Completed, возможен автоплатёж</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #f3e8ff; border: 2px dashed #9333ea;"></div>
                <span>${psIcon('bank')} Failed Overpay: предложить Белорусский банк</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #d1fae5; border-color: #10b981;"></div>
                <span>${psIcon('check')} Completed</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #fee2e2; border-color: #ef4444;"></div>
                <span>${psIcon('close')} Failed</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #fef3c7; border-color: #f59e0b;"></div>
                <span>${psIcon('clock')} Processing</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #dbeafe; border-color: #3b82f6;"></div>
                <span>${psIcon('back')} Refunded</span>
            </div>
            <div class="legend-item">
                <div class="legend-color" style="background: #e5e7eb; border-color: #9ca3af;"></div>
                <span>${psIcon('stop')} Canceled</span>
            </div>
        `;

        // Блок рекомендаций
        const recommendationBox = document.getElementById('ps-recommendation');
        if (overpayFailedCount > 0) {
            recommendationBox.innerHTML = `
                <div class="ps-recommendation-box">
                    <b>${psIcon('warn')} Рекомендация по оплате:</b><br>
                    Обнаружено платежей с ошибкой <b>overpay: ${overpayFailedCount}</b>.<br>
                    Предложите клиенту провести оплату через <b>«Белорусский банк»</b>.
                </div>
            `;
        } else {
            recommendationBox.innerHTML = '';
        }

        // Обновляем вердикт и статистику
        const verdictBox = document.getElementById('ps-verdict');
        const detailsBox = document.getElementById('ps-details');

        const line = (kind, icon, label) => (count(kind)
            ? `<button type="button" class="ps-stat" data-kind="${esc(kind)}" title="Показать в таблице. Следующий клик — следующий платёж">${psIcon(icon)} ${esc(label)}<b>${count(kind)}</b></button>` : '');
        const known = [
            ['recurrent', 'repeat', 'С возможными автоплатежами'], ['completed', 'check', 'Completed'], ['failed', 'close', 'Failed'],
            ['overpay', 'bank', 'Из них Overpay'], ['processing', 'clock', 'Processing'], ['refunded', 'back', 'Refunded'], ['canceled', 'stop', 'Canceled']
        ];
        const others = [...found.keys()].filter(kind => kind.startsWith('other:')).map(kind => [kind, 'dot', kind.slice(6)]);
        detailsBox.innerHTML = total ? `<b>Статистика по таблице:</b>${[...known, ...others].map(args => line(...args)).join('')}` : '';

        const verdict = (tone, html) => { verdictBox.className = `verdict-box verdict-${tone}`; verdictBox.innerHTML = html; };
        if (recurrentCount > 0) verdict('yes', `${psIcon('check')} ${recurrentCount % 10 === 1 && recurrentCount % 100 !== 11 ? 'Найден' : 'Найдено'} ${payments(recurrentCount)}, где ${recurrentCount === 1 ? 'возможен автоплатёж' : 'возможны автоплатежи'}`);
        else if (!total) verdict('no', 'Платежи не найдены');
        else if (completedCount > 0 && psUnknown) verdict('warning', `${psIcon('warn')} Не нашёл колонку платёжной системы: автоплатежи проверить не удалось`);
        else if (completedCount > 0) verdict('info', `Завершено: ${completedCount}, но для этих ПС автоплатежи не предусмотрены`);
        else if (failedCount === total) verdict('warning', `${psIcon('warn')} Все платежи failed (${failedCount})`);
        else verdict('info', `${payments(total)}, завершённых среди них нет`);
    }

    /** Прокручивает к следующему платежу этого вида. */
    function goTo(kind) {
        const rows = (found.get(kind) || []).filter(row => row.isConnected);
        if (!rows.length) return;
        current = { kind, index: current.kind === kind ? (current.index + 1) % rows.length : 0 };
        document.querySelectorAll('.ps-row-found').forEach(row => row.classList.remove('ps-row-found'));
        rows[current.index].classList.add('ps-row-found');
        rows[current.index].scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    // 7. Сброс подсветки
    let paused = false; // подсветку сбросили: сама она не возвращается

    function setPaused(value) {
        paused = value;
        document.getElementById('ps-reset-btn').textContent = paused ? 'Подсветить снова' : 'Сбросить подсветку';
    }

    function resetHighlight() {
        if (paused) { setPaused(false); scanAndHighlight(); return; }
        setPaused(true);
        clearTimeout(rescanTimer);
        clearHighlighting();
        document.getElementById('ps-verdict').className = 'verdict-box verdict-no';
        document.getElementById('ps-verdict').innerHTML = 'Подсветка сброшена';
        document.getElementById('ps-recommendation').innerHTML = '';
        document.getElementById('ps-legend').innerHTML = '';
        document.getElementById('ps-details').innerHTML = '';
    }

    // 8. Автообновление: пока панель открыта, при смене страницы таблицы
    // (пагинация, фильтр, подгрузка) анализ пересчитывается сам.
    // Раньше панель показывала цифры по старой странице.
    let rescanTimer = 0;
    const isOwnNode = node =>
        node.nodeType === Node.ELEMENT_NODE &&
        (node.classList.contains('ps-overpay-badge') || panel.contains(node) || node === fabBtn);

    const tableObserver = new MutationObserver(mutations => {
        if (paused) return;
        const relevant = mutations.some(m =>
            !panel.contains(m.target) &&
            (m.type === 'characterData' ? !m.target.parentElement?.closest('.ps-overpay-badge') : [...m.addedNodes].some(n => !isOwnNode(n)) ||
                [...m.removedNodes].some(n => !isOwnNode(n)))
        );
        if (!relevant) return;

        clearTimeout(rescanTimer);
        rescanTimer = setTimeout(scanAndHighlight, 400);
    });

    function openPanel() {
        panel.style.display = 'flex';
        setPaused(false);
        scanAndHighlight();
        tableObserver.observe(document.body, { childList: true, subtree: true, characterData: true }); // статус могут сменить и без перерисовки строки
    }

    function closePanel() {
        panel.style.display = 'none';
        tableObserver.disconnect();
        clearTimeout(rescanTimer);
    }

    // 9. Обработчики событий
    fabBtn.addEventListener('click', () => {
        if (panel.style.display === 'none') openPanel();
        else closePanel();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && panel.style.display === 'flex') closePanel();
    });

    const toggleSystemsBtn = document.getElementById('ps-toggle-systems-btn');
    const systemsListContainer = document.getElementById('ps-systems-list-container');

    toggleSystemsBtn.addEventListener('click', () => {
        if (systemsListContainer.style.display === 'none') {
            systemsListContainer.style.display = 'block';
            toggleSystemsBtn.textContent = '▲ Скрыть список систем';

            // Заполняем список
            systemsListContainer.innerHTML = `
                <div style="font-weight: 600; margin-bottom: 6px; color: #374151;">
                    Всего систем (${paymentSystems.length}):
                </div>
                ${paymentSystems.map(sys => `<div class="ps-system-item">${sys}</div>`).join('')}
            `;
        } else {
            systemsListContainer.style.display = 'none';
            toggleSystemsBtn.innerHTML = `${psIcon('list')} Список систем с автоплатежами`;
        }
    });

    const closeBtn = document.getElementById('ps-checker-close');
    closeBtn.setAttribute('role', 'button');
    closeBtn.setAttribute('tabindex', '0');
    closeBtn.setAttribute('aria-label', 'Закрыть');
    closeBtn.addEventListener('click', closePanel);
    closeBtn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); closePanel(); }
    });

    document.getElementById('ps-reset-btn').addEventListener('click', resetHighlight);
    document.getElementById('ps-details').addEventListener('click', (e) => {
        const stat = e.target.closest('.ps-stat');
        if (stat) goTo(stat.dataset.kind);
    });

    // Клик по таблице панель не закрывает: из неё копируют номера
    document.addEventListener('click', (e) => {
        if (!e.target.isConnected || e.target.closest('table')) return;
        if (panel.style.display === 'flex' && !panel.contains(e.target) && !fabBtn.contains(e.target)) {
            closePanel();
        }
    });
})();