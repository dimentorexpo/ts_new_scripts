'use strict';

(() => {
    if (window.__chmafCalendarInitialized) return;

    if (typeof createWindow !== 'function') {
        console.error('[Calendar] createWindow недоступен');
        return;
    }

    const DATSY_URL = 'https://datsy.ru/';
    const BOOKING_CUTOFF_MS = 5 * 60 * 1000;

    const HIDDEN_TIMES = new Set([
        '00:00', '00:20', '00:40',
        '01:00', '01:20', '01:40',
        '02:00', '02:20', '02:40',
        '03:00', '03:20', '03:40',
        '04:00', '04:20', '04:40',
        '05:00', '05:20', '05:40',
        '06:00', '06:20', '06:40',
        '07:00', '07:20', '07:40',
        '23:00', '23:20', '23:40'
    ]);

    const state = {
        today: '',            // московский день, за которым следим: после полуночи календарь переходит на новый
        errorShown: false,    // о сбое автообновления уже сказали
        events: [],
        myEvents: [],
        operatorNames: new Set(),

        selectedKey: null,
        selectedElement: null,

        requestVersion: 0,
        refreshInterval: null,
        bookingInterval: null,

        dirty: false,
        mutationRunning: false,
        authRunning: false,

        slots: [],            // слоты показанного дня
        slotsDate: '',
        showPast: false,      // раскрыты ли прошедшие часы
        editorSignature: '',  // что сейчас показано в редакторе
        pending: [],          // несохранённый текст, который надо вернуть в редактор

        // true — вход подтверждён;
        // false — Datsy ответил «Не авторизован»;
        // null — проверить не удалось.
        authenticated: null
    };

    // ============================================================
    // СТИЛИ
    // ============================================================

    if (!document.getElementById('chmaf-calendar-styles')) {
        const style = document.createElement('style');
        style.id = 'chmaf-calendar-styles';

        style.textContent = `
            /* Оформление «corporate graphite» — как AF_helper / Userinfo / ChatHistory */
            #AF_Calendar {
                color: #e2e8f0;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI",
                    Roboto, "Helvetica Neue", Arial, sans-serif;
                -webkit-font-smoothing: antialiased;
                background: transparent !important;
                border: 0 !important;
                box-shadow: none !important;
            }

            #AF_Calendar *,
            #AF_Calendar *::before,
            #AF_Calendar *::after {
                box-sizing: border-box;
            }

            #AF_Calendar .af-calendar-layout {
                display: flex;
                align-items: flex-start;
                gap: 12px;
                max-width: calc(100vw - 16px);
                max-height: calc(100dvh - 16px);
            }

            /* Панели */
            #AF_Calendar .af-calendar-main,
            #AF_Calendar .af-calendar-side {
                background:
                    radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
                    #111827;
                border: 1px solid #344258;
                border-radius: 18px;
                box-shadow: 0 26px 70px rgba(3, 9, 22, .52), inset 0 1px rgba(255, 255, 255, .06);
            }

            #AF_Calendar .af-calendar-main {
                width: min(540px, calc(100vw - 24px));
                flex: 0 0 auto;
                overflow: hidden;
            }

            #AF_Calendar .af-calendar-scroll,
            #AF_Calendar .af-calendar-side {
                max-height: min(800px, calc(100dvh - 24px));
                overflow: auto;
                overscroll-behavior: contain;
                padding: 18px;
                scrollbar-width: thin;
                scrollbar-color: rgba(66, 104, 201, .4) transparent;
            }

            #AF_Calendar .af-calendar-scroll::-webkit-scrollbar,
            #AF_Calendar .af-calendar-side::-webkit-scrollbar { width: 4px; }
            #AF_Calendar .af-calendar-scroll::-webkit-scrollbar-thumb,
            #AF_Calendar .af-calendar-side::-webkit-scrollbar-thumb { background: rgba(66, 104, 201, .3); border-radius: 8px; }

            #AF_Calendar .af-calendar-side { flex: 0 0 360px; width: 360px; }
            #AF_Calendar .af-calendar-editor { flex-basis: 350px; width: 350px; }

            /* Шапки: крестик слева, заголовок, линия-акцент снизу */
            #AF_Calendar .af-calendar-toolbar,
            #AF_Calendar .af-calendar-nav,
            #AF_Calendar .af-calendar-side-header {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-wrap: wrap;
            }

            #AF_Calendar .af-calendar-toolbar { flex-wrap: nowrap; gap: 6px; }
            #AF_Calendar .af-calendar-toolbar .af-calendar-title { white-space: nowrap; margin-right: 2px; }

            /* У шапки календаря тот же id, что у старой шапки статистики в style.css —
               её серый фон и отступы здесь сбрасываем */
            #AF_Calendar #stataaf_header {
                justify-content: flex-start;
                margin: 0;
                padding: 0 0 12px;
                background: none;
                box-shadow: none;
            }

            #AF_Calendar .af-calendar-toolbar,
            #AF_Calendar .af-calendar-side-header {
                position: relative;
                padding-bottom: 12px;
                border-bottom: 1px solid rgba(66, 104, 201, .15);
            }

            #AF_Calendar .af-calendar-toolbar::after,
            #AF_Calendar .af-calendar-side-header::after {
                content: '';
                position: absolute;
                bottom: -1px;
                left: 0;
                width: 40%;
                height: 1px;
                background: linear-gradient(90deg, rgba(66, 104, 201, .6), transparent);
            }

            /* Окно можно тянуть за любое пустое место панели: кнопки, поля и слоты
               перетаскивание не запускают (это проверяет enableDrag в utils.js) */
            #AF_Calendar .chmaf-drag-handle { cursor: grab; user-select: none; }
            #AF_Calendar .chmaf-drag-handle:active { cursor: grabbing; }
            #AF_Calendar .chmaf-drag-handle :is(button, label) { cursor: pointer; }
            #AF_Calendar .chmaf-drag-handle input { cursor: text; }
            #AF_Calendar .chmaf-drag-handle input[type="checkbox"],
            #AF_Calendar .chmaf-drag-handle input[type="date"] { cursor: pointer; }

            #AF_Calendar .af-calendar-nav {
                justify-content: center;
                flex-wrap: nowrap;
                padding: 12px 0;
            }

            #AF_Calendar .af-calendar-spacer { flex: 1; }

            #AF_Calendar .af-calendar-title {
                color: #fefefe;
                font-size: 15px;
                font-weight: 700;
                text-shadow: 0 1px 2px rgba(0, 0, 0, .5);
            }

            #AF_Calendar .af-calendar-side-header .af-calendar-title { flex: 1; }

            /* Кнопки */
            #AF_Calendar .af-calendar-btn,
            #AF_Calendar .af-calendar-slot,
            #AF_Calendar .af-calendar-badge {
                appearance: none;
                color: #dce5f5;
                background: #1b283c;
                border: 1px solid #3c4d68;
                border-radius: 9px;
                font: inherit;
                font-size: 13px;
                font-weight: 600;
                line-height: 1.2;
                text-shadow: 0 1px 2px rgba(0, 0, 0, .45);
                cursor: pointer;
                transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
            }

            #AF_Calendar .af-calendar-btn {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
                min-width: 34px;
                min-height: 34px;
                padding: 0 12px;
                white-space: nowrap;
            }

            #AF_Calendar .af-calendar-btn--icon { width: 34px; padding: 0; font-size: 15px; }

            #AF_Calendar .af-calendar-btn:hover:not(:disabled),
            #AF_Calendar .af-calendar-badge:hover:not(:disabled) {
                color: #fff;
                background: #293b56;
                border-color: #7799e2;
                transform: translateY(-1px);
            }

            #AF_Calendar .af-calendar-btn:active:not(:disabled) { transform: translateY(0) scale(.98); }

            #AF_Calendar .af-calendar-btn:disabled,
            #AF_Calendar .af-calendar-slot:disabled {
                opacity: .5;
                cursor: not-allowed;
            }

            #AF_Calendar .af-calendar-btn--primary,
            #AF_Calendar .af-calendar-btn.is-active {
                color: #fff;
                background: #4268c9;
                border-color: #7293ed;
                box-shadow: 0 5px 15px rgba(58, 96, 205, .25);
            }

            #AF_Calendar .af-calendar-btn--primary:hover:not(:disabled),
            #AF_Calendar .af-calendar-btn.is-active:hover:not(:disabled) {
                background: #547ce1;
                border-color: #a2b9fa;
            }

            #AF_Calendar #availableActiveSlots { color: #86efac; font-size: 10px; }

            #AF_Calendar .af-calendar-btn--danger {
                color: #ffb0be;
                background: rgba(255, 116, 140, .08);
                border-color: rgba(255, 116, 140, .3);
            }

            #AF_Calendar .af-calendar-btn--danger:hover:not(:disabled) {
                color: #ffc6d0;
                background: rgba(255, 116, 140, .16);
                border-color: rgba(255, 116, 140, .55);
            }

            /* Поля */
            #AF_Calendar .af-calendar-input {
                min-width: 0;
                min-height: 34px;
                padding: 0 10px;
                color: #edf2fb;
                color-scheme: dark;
                background: #0d1625;
                border: 1px solid #3a4961;
                border-radius: 9px;
                outline: none;
                font: inherit;
                font-size: 13px;
                font-weight: 600;
                transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
            }

            #AF_Calendar .af-calendar-input::placeholder { color: #7d8ca6; font-weight: 500; }

            #AF_Calendar .af-calendar-input:focus {
                background: #142034;
                border-color: #829fff;
                box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
            }

            #AF_Calendar .af-calendar-date {
                width: 150px;
                font-family: 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            #AF_Calendar .af-calendar-clock {
                width: 70px;
                color: #a9c0ff;
                text-align: center;
                font-family: 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            #AF_Calendar .af-calendar-muted { color: #94a3b8; font-size: 12px; }

            #AF_Calendar .af-calendar-timezone {
                padding: 4px 10px;
                color: #a9c0ff;
                background: rgba(66, 104, 201, .14);
                border: 1px solid rgba(119, 153, 226, .35);
                border-radius: 999px;
                font: 600 11px 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            /* «Автообновление» — маленький переключатель, как в Настройках */
            #AF_Calendar .af-calendar-auto {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                color: #94a3b8;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
                user-select: none;
            }

            #AF_Calendar .af-calendar-auto input {
                -webkit-appearance: none;
                appearance: none;
                position: relative;
                flex: none;
                width: 30px;
                height: 18px;
                margin: 0;
                background: #0d1625;
                border: 1px solid #3c4d68;
                border-radius: 999px;
                cursor: pointer;
                transition: background-color .16s ease, border-color .16s ease;
            }

            #AF_Calendar .af-calendar-auto input::after {
                content: '';
                position: absolute;
                top: 2px;
                left: 2px;
                width: 12px;
                height: 12px;
                background: #7d8ca6;
                border-radius: 50%;
                transition: transform .18s ease, background-color .16s ease;
            }

            #AF_Calendar .af-calendar-auto input:checked { background: #4268c9; border-color: #7293ed; }
            #AF_Calendar .af-calendar-auto input:checked::after { background: #fff; transform: translateX(12px); }
            #AF_Calendar .af-calendar-auto:has(input:checked) { color: #a9c0ff; }

            /* Сетка слотов */
            #AF_Calendar .af-calendar-slots {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 6px;
            }

            #AF_Calendar .af-calendar-slot {
                position: relative;
                min-height: 34px;
                font: 700 14px 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            #AF_Calendar .af-calendar-slot:hover:not(:disabled) {
                color: #fff;
                border-color: #7799e2;
                transform: translateY(-1px);
            }

            /* Свободно — обычная тёмная плитка со светло-зелёным временем,
               занято — розоватое время, прошло — приглушено. Без заливок и полос. */
            #AF_Calendar .af-slot-free {
                color: #b9e8c8;
                background: #1b283c;
                border-color: #344a5a;
            }

            #AF_Calendar .af-slot-full {
                color: #f3b4bf;
                background: #1f2235;
                border-color: #4a3a4f;
            }

            #AF_Calendar .af-slot-past {
                color: #5f6e86;
                background: #141d2c;
                border-color: #2a3649;
            }

            /*
             * Закрытие бронирования не отключает всю плитку:
             * существующие события по-прежнему можно открыть.
             */
            #AF_Calendar .af-calendar-slot.is-booking-closed.af-slot-free {
                color: #7d8ca6;
                background: #162133;
                border-color: #2f3c51;
            }

            /* Слот с моим событием — синяя метка */
            #AF_Calendar .af-calendar-slot.is-mine {
                outline: 2px solid #7799e2;
                outline-offset: -4px;
            }

            #AF_Calendar .af-calendar-slot.is-mine::after {
                content: '●';
                position: absolute;
                right: 7px;
                top: 2px;
                color: #a9c0ff;
                font-size: 9px;
            }

            #AF_Calendar .af-calendar-slot.is-selected {
                box-shadow: 0 0 0 2px #829fff;
            }

            #AF_Calendar .af-calendar-badge {
                padding: 8px 14px;
                color: #fff;
                background: rgba(66, 104, 201, .2);
                border-color: #7293ed;
                font: 700 13px 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            /* Строки событий (редактор слота и «Мои слоты») */
            #AF_Calendar .af-calendar-slot-row,
            #AF_Calendar .af-calendar-my-row {
                display: flex;
                align-items: center;
                gap: 8px;
                min-width: 0;
                margin-top: 8px;
                padding: 8px 10px;
                background: #1a2536;
                border: 1px solid #344258;
                border-left: 3px solid #3c4d68;
                border-radius: 10px;
            }

            #AF_Calendar .af-calendar-my-row { border-left-color: #617fbd; }

            #AF_Calendar .af-calendar-slot-num {
                flex: 0 0 23px;
                color: #7d8ca6;
                font: 700 11px 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            #AF_Calendar .af-calendar-slot-row .af-calendar-input {
                flex: 1;
                width: 0;
                text-overflow: ellipsis;
            }

            #AF_Calendar .af-calendar-slot-row .af-calendar-btn,
            #AF_Calendar .af-calendar-my-row .af-calendar-btn { width: 34px; padding: 0; }

            #AF_Calendar .af-calendar-slot-row.is-occupied { border-left-color: #617fbd; }

            #AF_Calendar .af-calendar-slot-row.is-mine {
                background: rgba(66, 104, 201, .14);
                border-left-color: #a9c0ff;
            }

            #AF_Calendar .af-calendar-my-time {
                flex: 0 0 52px;
                color: #a9c0ff;
                font: 700 13px 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            #AF_Calendar .af-calendar-my-id {
                flex: 0 0 86px;
                width: 86px;
                text-align: center;
                font-family: 'JetBrains Mono', ui-monospace, Consolas, monospace;
            }

            #AF_Calendar .af-calendar-status {
                padding: 3px 8px;
                color: #cbd5e1;
                background: rgba(148, 163, 184, .12);
                border: 1px solid rgba(148, 163, 184, .3);
                border-radius: 999px;
                font-size: 11px;
                font-weight: 700;
                white-space: nowrap;
                min-width: 0;
                overflow: hidden;
                text-overflow: ellipsis;
                flex: 1 1 auto;
            }

            #AF_Calendar .af-calendar-my-row .af-calendar-btn { flex: none; margin-left: auto; }

            #AF_Calendar .af-calendar-empty {
                grid-column: 1 / -1;
                padding: 22px 12px;
                color: #94a3b8;
                border: 1px dashed rgba(66, 104, 201, .3);
                border-radius: 12px;
                text-align: center;
                font-size: 13px;
            }

            #AF_Calendar .af-calendar-error {
                color: #fca5a5;
                border-color: rgba(220, 20, 60, .4);
            }

            #AF_Calendar :is(button, input):focus-visible {
                outline: 2px solid #9ab5ff;
                outline-offset: 2px;
            }

            @media (max-width: 1050px) {
                #AF_Calendar .af-calendar-layout { overflow-x: auto; }
            }

            @media (max-width: 630px) {
                #AF_Calendar .af-calendar-slots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            }

            /* === Цветные SVG-иконки === */
            #AF_Calendar .afc-i {
                width: 17px; height: 17px; display: block; flex: none;
                fill: none; stroke: var(--ic, currentColor); stroke-width: 1.8;
                stroke-linecap: round; stroke-linejoin: round;
                filter: drop-shadow(0 0 3px color-mix(in srgb, var(--ic, currentColor) 45%, transparent));
            }
            #AF_Calendar .afc-i-close    { --ic: #fb7185; }
            #AF_Calendar .afc-i-edit     { --ic: #fb923c; fill: color-mix(in srgb, #fb923c 20%, transparent); }
            #AF_Calendar .afc-i-calendar { --ic: #818cf8; fill: color-mix(in srgb, #818cf8 20%, transparent); }
            #AF_Calendar .afc-i-eraser   { --ic: #fb923c; fill: color-mix(in srgb, #fb923c 20%, transparent); }
            #AF_Calendar .afc-i-refresh  { --ic: #34d399; }
            #AF_Calendar .afc-i-external { --ic: #7dd3fc; width: 13px; height: 13px; }
            #AF_Calendar .afc-i-prev,
            #AF_Calendar .afc-i-next     { --ic: #93c5fd; stroke-width: 2.2; }
            #AF_Calendar .afc-i-check    { --ic: #4ade80; stroke-width: 2.2; }
            #AF_Calendar .af-calendar-btn:disabled .afc-i { opacity: .4; filter: none; }
            #AF_Calendar .af-calendar-btn--icon { display: inline-grid; place-items: center; }
            #AF_Calendar .af-calendar-btn:has(.afc-i-external) { display: inline-flex; align-items: center; gap: 6px; }
            #AF_Calendar .afc-title-ico { display: inline-flex; vertical-align: -3px; margin-right: 7px; }
            #AF_Calendar .afc-title-ico .afc-i { width: 16px; height: 16px; }
            #AF_Calendar .afc-i-save { --ic: #4ade80; }
            #AF_Calendar input[type="date"]::-webkit-calendar-picker-indicator {
                width: 18px; height: 18px; padding: 0; cursor: pointer; opacity: .85;
                background: center / 16px 16px no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23818cf8' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='5' width='18' height='16' rx='2.5'/%3E%3Cpath d='M3 10h18M8 3v4M16 3v4'/%3E%3C/svg%3E");
            }
            #AF_Calendar input[type="date"]::-webkit-calendar-picker-indicator:hover { opacity: 1; }

            /* ===== Компоновка: редактор и «Мои слоты» в одной колонке сбоку ===== */
            #AF_Calendar { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
            #AF_Calendar .af-calendar-main { width: min(548px, calc(100vw - 24px)); }
            #AF_Calendar .af-calendar-sides { display: flex; flex: none; flex-direction: column; gap: 12px; width: 360px; max-height: calc(100dvh - 24px); }
            #AF_Calendar .af-calendar-sides:not(:has(> :not([style*="none"]))) { display: none; }
            #AF_Calendar .af-calendar-layout.is-left .af-calendar-sides { order: -1; }
            #AF_Calendar .af-calendar-side { flex: 0 1 auto; width: auto; min-height: 120px; padding: 16px; }
            #AF_Calendar .af-calendar-side-header .af-calendar-btn { flex: none; }

            /* ===== Дни и сводка ===== */
            #AF_Calendar .af-calendar-nav { justify-content: flex-start; padding: 12px 0 10px; }
            #AF_Calendar .af-calendar-updated { margin-left: auto; color: #94a3b8; font-size: 12px; font-weight: 500; white-space: nowrap; font-variant-numeric: tabular-nums; }
            #AF_Calendar .af-calendar-updated.is-stale { color: #fcd34d; }
            #AF_Calendar .af-calendar-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; margin-bottom: 12px; }
            #AF_Calendar .af-calendar-day { display: grid; gap: 1px; justify-items: center; padding: 6px 0 7px; color: #dce5f5; background: transparent; border: 1px solid #2f3c51; border-radius: 10px; font: inherit; cursor: pointer; transition: background-color .16s ease, border-color .16s ease; }
            #AF_Calendar .af-calendar-day span { color: #94a3b8; font-size: 12px; font-weight: 500; }
            #AF_Calendar .af-calendar-day b { font-size: 16px; font-weight: 700; line-height: 1.15; font-variant-numeric: tabular-nums; }
            #AF_Calendar .af-calendar-day.is-weekend span { color: #f3b4bf; }
            #AF_Calendar .af-calendar-day.is-today { border-color: #7293ed; }
            #AF_Calendar .af-calendar-day:hover { background: #1b283c; border-color: #7799e2; }
            #AF_Calendar .af-calendar-day.is-active { color: #fff; background: #4268c9; border-color: #7293ed; box-shadow: 0 5px 15px rgba(58, 96, 205, .25); }
            #AF_Calendar .af-calendar-day.is-active span { color: #dbe6ff; }

            #AF_Calendar .af-calendar-summary { display: flex; align-items: center; gap: 14px; min-height: 34px; margin-bottom: 10px; color: #a6b4cb; font-size: 13px; }
            #AF_Calendar .af-calendar-summary > span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
            #AF_Calendar .af-calendar-summary > span::before { content: ''; width: 9px; height: 9px; border-radius: 3px; background: var(--dot); }
            #AF_Calendar .af-calendar-summary b { color: #edf2fb; font-variant-numeric: tabular-nums; }
            #AF_Calendar .af-calendar-nearest { margin-left: auto; gap: 7px !important; color: #b9e8c8 !important; background: rgba(34, 197, 94, .12) !important; border-color: rgba(74, 222, 128, .36) !important; }
            #AF_Calendar .af-calendar-nearest:hover { background: rgba(34, 197, 94, .22) !important; border-color: rgba(134, 239, 172, .6) !important; }
            #AF_Calendar .af-calendar-nearest small { color: #94a3b8; font-size: 12px; font-weight: 500; }

            /* ===== Плитки времени ===== */
            #AF_Calendar .af-calendar-slots { transition: opacity .16s ease; }
            #AF_Calendar .af-calendar-slots.is-loading { opacity: .45; pointer-events: none; }
            #AF_Calendar .af-calendar-slot { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 36px; font: 700 15px Inter, "Segoe UI", sans-serif; font-variant-numeric: tabular-nums; }
            #AF_Calendar .af-slot-free { color: #b9e8c8; background: linear-gradient(135deg, rgba(34, 197, 94, .15), rgba(34, 197, 94, .05)), #172336; border-color: rgba(74, 222, 128, .28); }
            #AF_Calendar .af-slot-full { color: #f3b4bf; background: linear-gradient(135deg, rgba(244, 63, 94, .13), rgba(244, 63, 94, .04)), #1b2033; border-color: rgba(251, 113, 133, .24); }
            #AF_Calendar .af-slot-past { color: #7485a0; background: transparent; border-color: #263247; font-weight: 600; }
            #AF_Calendar .af-calendar-slot.is-booking-closed.af-slot-free { color: #8b9ab3; background: transparent; border-color: #2f3c51; }
            #AF_Calendar .af-calendar-slot.is-mine { color: #fff; background: linear-gradient(135deg, #3f63bd, #2f4b93); border-color: #829fff; outline: none; }
            #AF_Calendar .af-calendar-slot.is-mine.af-slot-past { color: #b9c9f5; background: rgba(66, 104, 201, .2); border-color: rgba(130, 159, 255, .35); }
            #AF_Calendar .af-calendar-slot.is-mine::after { content: none; }
            #AF_Calendar .af-calendar-slot.is-selected { border-color: #cfdcff; box-shadow: 0 0 0 2px #829fff; }
            #AF_Calendar .af-calendar-pips { display: inline-flex; gap: 3px; }
            #AF_Calendar .af-calendar-pips i { width: 7px; height: 7px; border: 1px solid currentColor; border-radius: 2px; opacity: .7; }
            #AF_Calendar .af-calendar-pips i.is-taken { background: currentColor; opacity: 1; }
            #AF_Calendar .af-calendar-pips small { font-size: 12px; font-weight: 600; opacity: .85; }
            #AF_Calendar .af-calendar-past-toggle { grid-column: 1 / -1; display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 30px; padding: 0 12px; color: #94a3b8; background: transparent; border: 1px dashed #344258; border-radius: 9px; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
            #AF_Calendar .af-calendar-past-toggle:hover { color: #edf2fb; border-color: #7799e2; }
            #AF_Calendar .af-calendar-past-toggle b { color: #a9c0ff; font-weight: 600; }
            #AF_Calendar .af-calendar-past-toggle .afc-i { width: 14px; height: 14px; transition: transform .16s ease; }
            #AF_Calendar .af-calendar-past-toggle[aria-expanded="true"] .afc-i { transform: rotate(180deg); }

            /* ===== Редактор ===== */
            #AF_Calendar .af-calendar-when { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; margin: 12px 0 4px; padding: 9px 13px; text-align: left; }
            #AF_Calendar .af-calendar-when b { font: 700 20px Inter, "Segoe UI", sans-serif; font-variant-numeric: tabular-nums; }
            #AF_Calendar .af-calendar-when span { color: #cfdcff; font: 500 13px Inter, "Segoe UI", sans-serif; }
            #AF_Calendar .af-calendar-slot-row { flex-wrap: wrap; }
            #AF_Calendar .af-calendar-slot-row:not(.is-occupied) { border-left-color: rgba(74, 222, 128, .5); }
            #AF_Calendar .af-calendar-slot-row.is-occupied { border-left-color: #fb7185; }
            #AF_Calendar .af-calendar-slot-row.is-mine { border-left-color: #829fff; }
            #AF_Calendar .af-calendar-slot-row.is-changed .af-calendar-input { border-color: #fbbf24; }
            #AF_Calendar .af-calendar-slot-num { flex-basis: 12px; font-family: inherit; font-size: 12px; }
            #AF_Calendar .af-calendar-row-meta { display: flex; flex: 1 0 100%; flex-wrap: wrap; align-items: center; gap: 4px 14px; min-width: 0; padding-left: 2px; color: #a6b4cb; font-size: 12px; }
            #AF_Calendar .af-calendar-row-meta > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
            #AF_Calendar .af-calendar-link { flex: none; padding: 0; color: #a9c0ff; background: none; border: 0; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
            #AF_Calendar .af-calendar-link:hover { color: #fff; text-decoration: underline; }

            /* ===== Мои слоты ===== */
            #AF_Calendar .af-calendar-my-row.is-past { opacity: .6; }
            #AF_Calendar .af-calendar-my-time { flex: 0 0 auto; width: auto !important; padding: 0 8px !important; color: #cfdcff; font: 700 14px Inter, "Segoe UI", sans-serif; font-variant-numeric: tabular-nums; }
            #AF_Calendar .af-calendar-my-text { flex: 1; min-width: 0; overflow: hidden; color: #edf2fb; font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
            #AF_Calendar .af-calendar-status { flex: none; }
            #AF_Calendar .af-calendar-status.is-hold { color: #fcd34d; background: rgba(245, 158, 11, .14); border-color: rgba(245, 158, 11, .36); }
            #AF_Calendar .af-calendar-my-row .af-calendar-btn--danger { margin-left: 0; }
            #AF_Calendar #availableActiveSlots { min-width: 20px; padding: 1px 6px; color: #fff; background: rgba(255, 255, 255, .2); border-radius: 6px; font-size: 12px; font-variant-numeric: tabular-nums; }
            #AF_Calendar .afc-i-down { --ic: currentColor; }
            #AF_Calendar .afc-i-copy { --ic: #a9c0ff; }

            @media (prefers-reduced-motion: reduce) {
                #AF_Calendar *,
                #AF_Calendar *::before,
                #AF_Calendar *::after {
                    animation: none !important;
                    transition: none !important;
                }
            }
        `;

        document.head.appendChild(style);
    }

    // ============================================================
    // SVG-ИКОНКИ (stroke = currentColor; цвет задаётся классом afc-i-<имя>)
    // ============================================================

    const ICON_PATHS = {
        close:    '<path d="M6 6l12 12M18 6L6 18"/>',
        edit:     '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1zM14 7l3 3"/>',
        calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
        eraser:   '<path d="M7 21h10M5.5 13.5l7-7a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L11 20H8l-2.5-2.5a2 2 0 010-4zM9 11l5 5"/>',
        refresh:  '<path d="M20 11a8 8 0 00-14.9-3M4 4v4h4M4 13a8 8 0 0014.9 3M20 20v-4h-4"/>',
        external: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4"/>',
        prev:     '<path d="M15 5l-7 7 7 7"/>',
        next:     '<path d="M9 5l7 7-7 7"/>',
        check:    '<path d="M5 12.5l4.5 4.5L19 7"/>',
        down:     '<path d="M6 9l6 6 6-6"/>',
        copy:     '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>'
    };

    const ICON = Object.fromEntries(Object.entries(ICON_PATHS).map(([name, body]) =>
        [name, `<svg class="afc-i afc-i-${name}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`]));

    // ============================================================
    // РАЗМЕТКА
    // ============================================================

    const markup = `
        <div class="af-calendar-layout">
            <section
                id="AF_Calendar_Container"
                class="af-calendar-main chmaf-drag-handle"
            >
                <div class="af-calendar-scroll">
                    <div
                        id="stataaf_header"
                        class="af-calendar-toolbar chmaf-drag-handle"
                    >
                        <button
                            id="hidecalendar"
                            type="button"
                            class="af-calendar-btn af-calendar-btn--danger af-calendar-btn--icon"
                            title="Скрыть окно"
                        >${ICON.close}</button>

                        <span class="af-calendar-title"><span class="afc-title-ico">${ICON.calendar}</span>Календарь</span>

                        <button
                            id="clearcalendar"
                            type="button"
                            class="af-calendar-btn af-calendar-btn--icon"
                            title="Очистить"
                        >${ICON.eraser}</button>

                        <button
                            id="refreshcalendar"
                            type="button"
                            class="af-calendar-btn af-calendar-btn--icon"
                            title="Обновить"
                        >${ICON.refresh}</button>

                        <button
                            id="opendatsy"
                            type="button"
                            class="af-calendar-btn"
                        >Datsy ${ICON.external}</button>

                        <label class="af-calendar-auto" title="Автообновление календаря">
                            <input
                                id="autorefreshswitcher"
                                type="checkbox"
                            >
                            Авто
                        </label>

                        <span class="af-calendar-spacer"></span>

                        <button
                            id="showOperActiveSlots"
                            type="button"
                            class="af-calendar-btn af-calendar-btn--primary"
                        >
                            Мои слоты
                            <span
                                id="availableActiveSlots"
                                style="display:none"
                            ></span>
                        </button>
                    </div>

                    <div class="af-calendar-nav">
                        <button
                            id="prevDay"
                            type="button"
                            class="af-calendar-btn af-calendar-btn--icon"
                            title="Предыдущий день"
                        >${ICON.prev}</button>

                        <input
                            id="eventDate"
                            type="date"
                            class="af-calendar-input af-calendar-date"
                            aria-label="Дата календаря"
                        >

                        <button
                            id="nextDay"
                            type="button"
                            class="af-calendar-btn af-calendar-btn--icon"
                            title="Следующий день"
                        >${ICON.next}</button>

                        <button
                            id="nowDay"
                            type="button"
                            class="af-calendar-btn"
                        >Сегодня</button>

                        <span
                            id="datenowtime"
                            class="af-calendar-updated"
                            title="Когда слоты обновлялись. Всё время в календаре московское"
                        ></span>
                    </div>

                    <div id="calendarWeek" class="af-calendar-week"></div>
                    <div id="calendarSummary" class="af-calendar-summary"></div>

                    <div
                        id="outputcalendarfield"
                        class="af-calendar-slots"
                    ></div>
                </div>
            </section>

            <div class="af-calendar-sides">
            <section
                id="slotList"
                class="af-calendar-side af-calendar-editor chmaf-drag-handle"
                style="display:none"
            >
                <div class="af-calendar-side-header chmaf-drag-handle">
                    <button
                        id="hideSlot"
                        type="button"
                        class="af-calendar-btn af-calendar-btn--danger af-calendar-btn--icon"
                        title="Закрыть редактор"
                    >${ICON.close}</button>

                    <span class="af-calendar-title">
                        <span class="afc-title-ico">${ICON.edit}</span>Запись на слот
                    </span>
                </div>

                <button
                    id="chosenSlot"
                    type="button"
                    class="af-calendar-badge af-calendar-when"
                    title="Скопировать дату и время"
                ></button>

                <div id="slotData"></div>
            </section>

            <section
                id="operatorActiveSlots"
                class="af-calendar-side chmaf-drag-handle"
                style="display:none"
            ></section>
            </div>
        </div>
    `;

    // Клик по полосе прокрутки панели — это прокрутка, а не перетаскивание окна
    function guardScrollbarDrag(event) {
        const el = event.currentTarget;
        const scrollbarWidth = el.offsetWidth - el.clientWidth;
        if (scrollbarWidth > 0 && event.offsetX >= el.clientWidth) {
            event.stopPropagation();
        }
    }

    const calendarWindow = createWindow(
        'AF_Calendar',
        'winTopCalendar',
        'winLeftCalendar',
        markup
    );

    if (!calendarWindow) {
        console.error('[Calendar] Не удалось создать окно');
        return;
    }

    calendarWindow
        .querySelectorAll('.af-calendar-scroll, .af-calendar-side')
        .forEach(panel => panel.addEventListener('mousedown', guardScrollbarDrag, true));

    const $ = id =>
        calendarWindow.querySelector(`#${id}`);

    const ui = {
        layout: calendarWindow.querySelector('.af-calendar-layout'),
        main: $('AF_Calendar_Container'),
        week: $('calendarWeek'),
        summary: $('calendarSummary'),

        slotList: $('slotList'),
        hideSlot: $('hideSlot'),
        chosenSlot: $('chosenSlot'),
        slotData: $('slotData'),

        date: $('eventDate'),
        updatedAt: $('datenowtime'),
        output: $('outputcalendarfield'),

        myPanel: $('operatorActiveSlots'),
        myBadge: $('availableActiveSlots'),
        myButton: $('showOperActiveSlots'),

        autoRefresh: $('autorefreshswitcher'),
        refresh: $('refreshcalendar'),

        previous: $('prevDay'),
        next: $('nextDay'),
        today: $('nowDay'),

        close: $('hidecalendar'),
        clear: $('clearcalendar'),
        openDatsy: $('opendatsy')
    };

    if (Object.values(ui).some(value => !value)) {
        console.error('[Calendar] Не найдены элементы окна');
        return;
    }

    // ============================================================
    // ОБЩИЕ ФУНКЦИИ
    // ============================================================

    function notify(message, type = 'message') {
        if (typeof createAndShowButton === 'function') {
            createAndShowButton(message, type);
        } else {
            window.showCustomAlert?.(message, type);
        }
    }

    function notifyError(error) {
        console.error('[Calendar]', error);

        notify(
            `Ошибка Datsy: ${error.message}`,
            'error'
        );
    }

    function dateIsValid(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) {
            return false;
        }

        const date = new Date(`${value}T00:00:00Z`);

        return (
            !Number.isNaN(date.getTime()) &&
            date.toISOString().slice(0, 10) === value
        );
    }

    function timeIsValid(value) {
        return /^([01]\d|2[0-3]):[0-5]\d$/.test(
            value || ''
        );
    }

    function moscowNow() {
        const parts = new Intl.DateTimeFormat(
            'en-GB',
            {
                timeZone: 'Europe/Moscow',
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23'
            }
        ).formatToParts(new Date());

        const data = Object.fromEntries(
            parts.map(part => [
                part.type,
                part.value
            ])
        );

        return {
            date:
                `${data.year}-${data.month}-${data.day}`,

            time:
                `${data.hour}:${data.minute}`
        };
    }

    function shiftDate(value, offset) {
        if (!dateIsValid(value)) {
            return moscowNow().date;
        }

        const date = new Date(`${value}T00:00:00Z`);

        date.setUTCDate(
            date.getUTCDate() + offset
        );

        return date.toISOString().slice(0, 10);
    }

    function formattedDate(value) {
        if (!dateIsValid(value)) return value;

        const [year, month, day] = value.split('-');

        return `${day}-${month}-${year}`;
    }

    /**
     * Дата и время слота приходят в московском времени.
     *
     * Например, 2026-09-29 17:40 МСК — это
     * 2026-09-29 14:40 UTC.
     */
    function slotStartTimestamp(date, time) {
        if (!dateIsValid(date) || !timeIsValid(time)) {
            return NaN;
        }

        const timestamp = Date.parse(
            `${date}T${time}:00+03:00`
        );

        return Number.isFinite(timestamp)
            ? timestamp
            : NaN;
    }

    /**
     * true, если новый слот уже нельзя занимать:
     * до начала осталось ровно 5 минут или меньше.
     */
    function bookingIsClosed(date, time) {
        const startsAt = slotStartTimestamp(
            date,
            time
        );

        if (!Number.isFinite(startsAt)) {
            return true;
        }

        return (
            startsAt - Date.now() <=
            BOOKING_CUTOFF_MS
        );
    }

    function isVisible() {
        return (
            calendarWindow.isConnected &&
            getComputedStyle(calendarWindow).display !==
            'none'
        );
    }

    function showMessage(
        container,
        message,
        error = false
    ) {
        container.replaceChildren();

        const element = document.createElement('div');

        element.className =
            'af-calendar-empty' +
            (error ? ' af-calendar-error' : '');

        element.textContent = message;

        container.appendChild(element);
    }

    function responseJson(response) {
        const raw =
            response?.fetchAnswer ??
            response?.fetchansver;

        if (raw == null) {
            throw new Error('Пустой ответ Datsy');
        }

        if (typeof raw === 'object') {
            return raw;
        }

        try {
            return JSON.parse(raw);
        } catch {
            throw new Error('Некорректный JSON Datsy');
        }
    }

    function sendMessage(message, timeoutMs = 10000) {
        return new Promise((resolve, reject) => {
            if (!globalThis.chrome?.runtime?.sendMessage) {
                reject(
                    new Error('API расширения недоступно')
                );
                return;
            }

            let completed = false;

            const timeoutId = setTimeout(() => {
                if (completed) return;

                completed = true;

                reject(
                    new Error('Нет ответа от расширения')
                );
            }, timeoutMs);

            try {
                chrome.runtime.sendMessage(
                    message,
                    response => {
                        if (completed) return;

                        completed = true;
                        clearTimeout(timeoutId);

                        const error = chrome.runtime.lastError;

                        if (error) {
                            reject(new Error(error.message));
                        } else if (!response?.success) {
                            reject(
                                new Error(
                                    response?.error ||
                                    'Запрос завершился с ошибкой'
                                )
                            );
                        } else {
                            resolve(response);
                        }
                    }
                );
            } catch (error) {
                if (completed) return;

                completed = true;
                clearTimeout(timeoutId);
                reject(error);
            }
        });
    }

    function request(path, options = { method: 'GET' }) {
        return sendMessage(
            {
                action: 'getFetchRequest',
                fetchURL: `https://datsy.ru${path}`,
                requestOptions: {
                    credentials: 'include',
                    ...options
                }
            },
            path === '/api/auth/check.php'
                ? 8000
                : 23000
        );
    }

    function openDatsyLoginTab() {
        return sendMessage(
            { action: 'openDatsyLoginTab' },
            8000
        );
    }

    function postForm(path, values) {
        return request(
            path,
            {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Content-Type':
                        'application/x-www-form-urlencoded'
                },
                body: new URLSearchParams(values).toString()
            }
        );
    }

    async function copyText(value) {
        if (typeof copyToClipboard === 'function') {
            await copyToClipboard(value);
            return;
        }

        if (!navigator.clipboard?.writeText) {
            throw new Error('Буфер обмена недоступен');
        }

        await navigator.clipboard.writeText(value);
    }

    function detectOperator() {
        state.operatorNames.clear();

        const raw = document
            .querySelector('.user_menu-dropdown-user_name')
            ?.textContent
            ?.trim() || '';

        const name = raw.includes('-')
            ? raw.split('-').slice(1).join('-').trim()
            : raw;

        if (!name) return;

        const normalized =
            name.replace(/\s+/g, ' ').trim();

        const reverse =
            normalized.split(' ').reverse().join(' ');

        state.operatorNames.add(
            normalized.toLocaleLowerCase('ru-RU')
        );

        state.operatorNames.add(
            reverse.toLocaleLowerCase('ru-RU')
        );
    }

    function isMyEvent(event) {
        const name = String(event?.createdBy || '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLocaleLowerCase('ru-RU');

        return Boolean(
            name &&
            state.operatorNames.has(name)
        );
    }

    function selectedSlot() {
        if (!state.selectedKey) return null;

        const [date, time] =
            state.selectedKey.split('|');

        return { date, time };
    }

    /**
     * Меняет боковые панели так, чтобы сама сетка осталась на месте.
     * Колонка встаёт справа, а если там не помещается — слева.
     */
    function keepMainInPlace(change) {
        const before = ui.main.getBoundingClientRect();

        change();

        const open = [ui.slotList, ui.myPanel].some(panel => panel.style.display !== 'none');
        const need = 372;
        ui.layout.classList.toggle(
            'is-left',
            open && before.right + need > innerWidth && before.left >= need
        );

        const after = ui.main.getBoundingClientRect();
        let left = parseFloat(calendarWindow.style.left) || 0;
        left += before.left - after.left;

        // Не помещается ни там, ни там — сдвигаем окно, чтобы колонку было видно
        if (open && !ui.layout.classList.contains('is-left')) {
            left -= Math.max(0, Math.min(after.left + (before.left - after.left) - 8, before.right + need - innerWidth));
        }

        calendarWindow.style.left = `${Math.round(left)}px`;
    }

    /** true — можно продолжать: правок нет или оператор согласился их потерять. */
    async function confirmDiscard() {
        if (!state.dirty) return true;

        return chmafDialog.confirm({
            title: 'Несохранённые изменения',
            message: 'Текст в слоте не сохранён. Продолжить без него?',
            okText: 'Не сохранять',
            danger: true
        });
    }

    function editorInputs() {
        return [...ui.slotData.querySelectorAll('input[name="slotInfo"]')];
    }

    const inputChanged = input => input.value !== input.dataset.original;

    /** Есть ли правки: вернули прежний текст — значит, сохранять уже нечего. */
    function updateDirty() {
        const inputs = editorInputs();

        for (const input of inputs) {
            input.closest('.af-calendar-slot-row').classList.toggle('is-changed', inputChanged(input));
        }

        state.dirty = inputs.some(inputChanged);
        updateBookingAvailability();
    }

    function minutesText(minutes) {
        if (minutes < 1) return 'меньше минуты';
        if (minutes < 60) return `${minutes} мин`;

        const rest = minutes % 60;
        return `${Math.floor(minutes / 60)} ч${rest ? ` ${rest} мин` : ''}`;
    }

    function longDate(value) {
        return dateIsValid(value)
            ? new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
                .format(new Date(`${value}T00:00:00Z`))
            : value;
    }

    function closeEditor() {
        if (ui.slotList.style.display !== 'none') {
            keepMainInPlace(() => { ui.slotList.style.display = 'none'; });
        }

        state.editorSignature = '';
        state.selectedKey = null;
        state.selectedElement = null;
        state.dirty = false;

        ui.slotData.replaceChildren();

        ui.output
            .querySelectorAll('.is-selected')
            .forEach(element => {
                element.classList.remove('is-selected');
            });
    }

    /**
     * Обновляет доступность создания без перерисовки
     * календаря и без потери текста в input.
     */
    function updateBookingAvailability() {
        if (!isVisible()) return;

        for (
            const slotButton of ui.output.querySelectorAll(
                'button[name="slotRow"]'
            )
        ) {
            const closed = bookingIsClosed(
                slotButton.dataset.date,
                slotButton.dataset.time
            );

            // Без запроса к Datsy: время идёт, и свободный слот становится прошедшим
            const past = slotStartTimestamp(slotButton.dataset.date, slotButton.dataset.time) <= Date.now();

            slotButton.classList.toggle('is-booking-closed', closed);
            slotButton.classList.toggle('af-slot-past', past);
            slotButton.classList.toggle('af-slot-free', !past && slotButton.dataset.free === '1');
            slotButton.classList.toggle('af-slot-full', !past && slotButton.dataset.free !== '1');
        }

        renderSummary();

        const slot = selectedSlot();

        if (!slot) return;

        const closed = bookingIsClosed(
            slot.date,
            slot.time
        );

        for (
            const row of ui.slotData.querySelectorAll(
                '.af-calendar-slot-row'
            )
        ) {
            const input = row.querySelector(
                'input[name="slotInfo"]'
            );

            const save = row.querySelector(
                'button[name="saveToCalend"]'
            );

            const remove = row.querySelector(
                'button[name="deleteFromCalend"]'
            );

            if (!input || !save) continue;

            const existingEvent =
                Boolean(input.dataset.eventId);

            // Редактирование существующего события
            // не блокируем по времени.
            save.disabled =
                state.mutationRunning ||
                !input.value.trim() ||
                !inputChanged(input) ||
                (!existingEvent && closed);

            save.title =
                !existingEvent && closed
                    ? 'Нельзя занять слот: до начала осталось 5 минут или меньше'
                    : 'Сохранить (Enter)';

            if (remove) {
                remove.disabled =
                    state.mutationRunning ||
                    !existingEvent;
            }
        }
    }

    function stopAutoRefresh() {
        if (state.refreshInterval != null) {
            clearInterval(state.refreshInterval);
            state.refreshInterval = null;
        }
    }

    function startAutoRefresh() {
        stopAutoRefresh();

        if (!isVisible() || !ui.autoRefresh.checked) {
            return;
        }

        state.refreshInterval = setInterval(() => {
            if (
                document.hidden ||
                !isVisible() ||
                state.dirty ||
                state.mutationRunning ||
                state.authRunning
            ) {
                return;
            }

            // Таймер не проверяет авторизацию
            // и не открывает вкладки.
            void loadSlots({ silent: true });
        }, 30000);
    }

    /** После полуночи открытый «сегодня» переходит на новый день. Несохранённый текст не трогаем — попробуем позже. */
    function followToday() {
        const { date } = moscowNow();
        if (!state.today || date === state.today) return;

        if (ui.date.value === state.today) {
            if (state.dirty || state.mutationRunning || state.authRunning) return;
            state.today = date;
            void goToDate(date);
        } else {
            state.today = date;
            renderWeek();
        }
    }

    function stopBookingTimer() {
        if (state.bookingInterval != null) {
            clearInterval(state.bookingInterval);
            state.bookingInterval = null;
        }
    }

    function startBookingTimer() {
        stopBookingTimer();

        if (!isVisible()) return;

        updateBookingAvailability();

        // Обновляем кнопки без запроса к Datsy.
        state.bookingInterval = setInterval(() => {
            followToday();
            updateBookingAvailability();
        }, 10000);
    }

    function hideCalendar() {
        closeEditor(); // пока окно видно: считает положение сетки
        calendarWindow.style.display = 'none';

        document
            .getElementById('datsyCalendar')
            ?.classList.remove('active');

        state.requestVersion++;

        stopAutoRefresh();
        stopBookingTimer();
        ui.output.classList.remove('is-loading');
        state.pending = [];
    }

    async function requestHide() {
        if (await confirmDiscard()) hideCalendar();
    }

    // ============================================================
    // АВТОРИЗАЦИЯ
    // ============================================================

    async function checkAuth() {
        try {
            const response = await request(
                '/api/auth/check.php'
            );

            const data = responseJson(response);

            const status = String(
                data?.['value-status'] ?? ''
            )
                .trim()
                .toLocaleLowerCase('ru-RU');

            console.log(
                '[Calendar] Статус Datsy:',
                status || '(пустой)'
            );

            if (status === 'не авторизован') {
                state.authenticated = false;
                return false;
            }

            if (!status) {
                throw new Error(
                    'Ответ проверки не содержит value-status'
                );
            }

            state.authenticated = true;
            return true;
        } catch (error) {
            state.authenticated = null;
            notifyError(error);
            return false;
        }
    }

    async function refreshWithAuth() {
        if (state.authRunning) return;

        if (state.dirty) {
            notify(
                'Сначала сохраните изменения в слоте.',
                'warning'
            );
            return;
        }

        state.authRunning = true;

        const version = state.requestVersion;

        try {
            const authorized = await checkAuth();

            if (
                !isVisible() ||
                version !== state.requestVersion
            ) {
                return;
            }

            if (authorized) {
                await loadSlots();
                return;
            }

            if (state.authenticated === false) {
                showMessage(
                    ui.output,
                    'Для загрузки календаря войдите на datsy.ru.',
                    true
                );

                notify(
                    'Вы не авторизованы на Datsy. Открываю сайт для входа.',
                    'warning'
                );
            } else {
                showMessage(
                    ui.output,
                    'Не удалось проверить доступ к Datsy.',
                    true
                );

                notify(
                    'Проверка Datsy завершилась ошибкой. Открываю сайт для проверки входа.',
                    'warning'
                );
            }

            // Только ручное открытие календаря или
            // ручное нажатие «Обновить».
            try {
                await openDatsyLoginTab();
            } catch (error) {
                console.error(
                    '[Calendar] Не удалось открыть вкладку:',
                    error
                );

                notify(
                    `Не удалось открыть Datsy: ${error.message}`,
                    'error'
                );
            }
        } finally {
            state.authRunning = false;
        }
    }

    // ============================================================
    // ЗАГРУЗКА И ОТРИСОВКА
    // ============================================================

    function readCalendar(data, date) {
        if (
            !data?.DataTimeSlot ||
            typeof data.DataTimeSlot !== 'object'
        ) {
            throw new Error('В ответе нет DataTimeSlot');
        }

        const events = [];
        const myEvents = [];
        const slots = [];

        const entries = Object.entries(
            data.DataTimeSlot
        )
            .filter(
                ([time]) =>
                    timeIsValid(time) &&
                    !HIDDEN_TIMES.has(time)
            )
            .sort(
                ([a], [b]) => a.localeCompare(b)
            );

        for (const [time, slotData] of entries) {
            if (
                !slotData ||
                typeof slotData !== 'object'
            ) {
                continue;
            }

            const countSlots = Math.max(
                0,
                Math.min(
                    100,
                    Number.parseInt(
                        slotData.CountSlot,
                        10
                    ) || 0
                )
            );

            const rawList = slotData.EventList;

            const list = Array.isArray(rawList)
                ? rawList
                : rawList &&
                    typeof rawList === 'object'
                    ? Object.values(rawList)
                    : [];

            let hasMyEvent = false;

            for (const item of list) {
                if (!item || typeof item !== 'object') {
                    continue;
                }

                const event = {
                    eventId: item.id == null
                        ? null
                        : String(item.id),

                    eventText: String(item.text ?? ''),

                    slotTime: timeIsValid(item.slot)
                        ? item.slot
                        : time,

                    slotDate: dateIsValid(
                        item.new_date_slot
                    )
                        ? item.new_date_slot
                        : date,

                    createdBy: String(
                        item.created_by_name ?? ''
                    )
                };

                events.push(event);

                if (isMyEvent(event)) {
                    hasMyEvent = true;
                    myEvents.push(event);
                }
            }

            slots.push({
                time,
                countSlots,

                countEvents: Math.max(
                    list.length,
                    Number.parseInt(
                        slotData.CountEvent,
                        10
                    ) || 0
                ),

                hasMyEvent
            });
        }

        return { events, myEvents, slots };
    }

    function slotEvents(date, time) {
        return state.events.filter(event => event.slotTime === time && event.slotDate === date);
    }

    /** Подсказка плитки: кто и чем занял слот, чтобы не открывать каждый. */
    function slotTitle(slot, date) {
        if (!slot.countSlots && !slot.countEvents) return 'Мест нет';

        const lines = slotEvents(date, slot.time).map(event =>
            `${isMyEvent(event) ? 'Вы' : event.createdBy || 'Без имени'}: ${event.eventText || 'без текста'}`
        );

        return [
            slot.countSlots > 1 || !lines.length
                ? `Занято ${slot.countEvents} из ${slot.countSlots}`
                : '',
            ...lines
        ].filter(Boolean).join('\n');
    }

    function slotButton(slot, date) {
        const button = document.createElement('button');

        button.type = 'button';
        button.name = 'slotRow';
        button.className = 'af-calendar-slot';
        button.classList.toggle('is-mine', slot.hasMyEvent);
        button.title = slotTitle(slot, date);

        button.dataset.time = slot.time;
        button.dataset.date = date;
        button.dataset.length = String(slot.countSlots);
        button.dataset.rawtext = `${slot.time} ${date}`;
        button.dataset.free = slot.countSlots > 0 && slot.countEvents < slot.countSlots ? '1' : '0';

        const time = document.createElement('span');
        time.textContent = slot.time;
        button.append(time);

        // Несколько мест на одно время — видно, сколько занято
        if (slot.countSlots > 1) {
            const pips = document.createElement('span');
            pips.className = 'af-calendar-pips';

            if (slot.countSlots <= 5) {
                for (let index = 0; index < slot.countSlots; index++) {
                    const pip = document.createElement('i');
                    if (index < slot.countEvents) pip.className = 'is-taken';
                    pips.append(pip);
                }
            } else {
                const text = document.createElement('small');
                text.textContent = `${slot.countEvents}/${slot.countSlots}`;
                pips.append(text);
            }

            button.append(pips);
        }

        return button;
    }

    function renderSlots(slots, date) {
        state.slots = slots;
        state.slotsDate = date;

        if (!slots.length) {
            closeEditor();
            renderSummary();

            showMessage(
                ui.output,
                'На выбранную дату слотов нет.'
            );

            return;
        }

        const now = moscowNow();
        const selected = selectedSlot();
        const fragment = document.createDocumentFragment();

        // Сегодня сворачиваем часы, которые прошли целиком: ряды по часам остаются ровными
        const past = date === now.date
            ? slots.filter(slot => slot.time.slice(0, 2) < now.time.slice(0, 2))
            : [];

        // Открыт прошедший слот — прятать его плитку нельзя
        const expanded = state.showPast || past.length === slots.length || (
            selected?.date === date && past.some(slot => slot.time === selected.time)
        );

        if (past.length && past.length < slots.length) {
            const toggle = document.createElement('button');
            const mine = past.filter(slot => slot.hasMyEvent).length;

            toggle.type = 'button';
            toggle.className = 'af-calendar-past-toggle';
            toggle.setAttribute('aria-expanded', String(expanded));
            toggle.textContent = `Прошедшие ${past[0].time}–${past.at(-1).time}`;

            if (mine) {
                const mark = document.createElement('b');
                mark.textContent = `моих ${mine}`;
                toggle.append(mark);
            }

            toggle.insertAdjacentHTML('beforeend', ICON.down);
            fragment.append(toggle);
        }

        for (const slot of expanded ? slots : slots.slice(past.length)) {
            fragment.append(slotButton(slot, date));
        }

        ui.output.replaceChildren(fragment);

        if (selected?.date === date) {
            const matching = [
                ...ui.output.querySelectorAll('[name="slotRow"]')
            ].find(button => button.dataset.time === selected.time);

            if (matching) showEditor(matching);
            else closeEditor();
        } else {
            closeEditor();
        }

        updateBookingAvailability();
    }

    /** Сколько свободно и ближайшее время, куда ещё можно записать. */
    function renderSummary() {
        const { slots, slotsDate: date } = state;

        if (!slots.length || date !== ui.date.value) {
            ui.summary.replaceChildren();
            return;
        }

        const isFree = slot => slot.countSlots > 0 && slot.countEvents < slot.countSlots;
        const ahead = slots.filter(slot => slotStartTimestamp(date, slot.time) > Date.now());
        const open = ahead.filter(slot => isFree(slot) && !bookingIsClosed(date, slot.time));

        const count = (label, value, color) => {
            const item = document.createElement('span');
            const number = document.createElement('b');
            number.textContent = String(value);
            item.style.setProperty('--dot', color);
            item.append(`${label} `, number);
            return item;
        };

        const parts = [
            count('Свободно', open.length, '#4ade80'),
            count('Занято', ahead.filter(slot => !isFree(slot)).length, '#fb7185'),
            count('Мои', slots.filter(slot => slot.hasMyEvent).length, '#829fff')
        ];

        const nearest = open[0];

        if (nearest) {
            const button = document.createElement('button');
            const minutes = Math.floor((slotStartTimestamp(date, nearest.time) - Date.now()) / 60_000);

            button.type = 'button';
            button.className = 'af-calendar-btn af-calendar-nearest';
            button.dataset.time = nearest.time;
            button.title = 'Открыть ближайший свободный слот';
            button.textContent = `Ближайший ${nearest.time}`;

            if (date === moscowNow().date) {
                const left = document.createElement('small');
                left.textContent = `через ${minutesText(minutes)}`;
                button.append(left);
            }

            parts.push(button);
        }

        // Раз в 10 секунд кнопку не пересоздаём, если ничего не изменилось: на ней может быть фокус
        const text = parts.map(part => part.textContent).join('|');
        if (ui.summary.childElementCount && ui.summary.dataset.text === text) return;

        ui.summary.dataset.text = text;
        ui.summary.replaceChildren(...parts);
    }

    /** Семь дней с сегодняшнего; если выбран другой период — неделя вокруг выбранного дня. */
    function renderWeek() {
        const today = moscowNow().date;
        const date = dateIsValid(ui.date.value) ? ui.date.value : today;
        const start = date >= today && date <= shiftDate(today, 6) ? today : shiftDate(date, -3);

        ui.today.style.display = start === today ? 'none' : '';

        ui.week.replaceChildren(
            ...Array.from({ length: 7 }, (_, index) => {
                const value = shiftDate(start, index);
                const day = new Date(`${value}T00:00:00Z`);
                const button = document.createElement('button');
                const name = document.createElement('span');
                const number = document.createElement('b');

                button.type = 'button';
                button.className = 'af-calendar-day';
                button.classList.toggle('is-active', value === date);
                button.classList.toggle('is-today', value === today);
                button.classList.toggle('is-weekend', [0, 6].includes(day.getUTCDay()));
                button.dataset.date = value;
                button.title = longDate(value) + (value === today ? ', сегодня' : '');
                button.setAttribute('aria-pressed', String(value === date));

                name.textContent = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', weekday: 'short' }).format(day);
                number.textContent = String(day.getUTCDate());
                button.append(name, number);
                return button;
            })
        );
    }

    async function loadSlots({
        silent = false,
        discardChanges = false
    } = {}) {
        if (!isVisible() || state.mutationRunning) {
            return;
        }

        if (state.dirty && !discardChanges) {
            if (!silent) {
                notify(
                    'Сначала сохраните изменения в слоте.',
                    'warning'
                );
            }

            return;
        }

        const date = ui.date.value;

        if (!dateIsValid(date)) {
            notify(
                'Выберите корректную дату.',
                'warning'
            );
            return;
        }

        const version = ++state.requestVersion;

        renderWeek();

        // Сетка остаётся на экране приглушённой: раньше она каждый раз моргала сообщением
        if (!silent) {
            if (ui.output.querySelector('[name="slotRow"]')) {
                ui.output.classList.add('is-loading');
            } else {
                showMessage(ui.output, 'Загрузка слотов…');
            }

            renderSummary();
        }

        try {
            const response = await request(
                `/api/main-events/?date=${encodeURIComponent(date)
                }`
            );

            if (
                version !== state.requestVersion ||
                !isVisible() ||
                ui.date.value !== date ||
                (state.dirty && !discardChanges)
            ) {
                return;
            }

            const parsed = readCalendar(
                responseJson(response),
                date
            );

            state.events = parsed.events;
            state.myEvents = parsed.myEvents;

            renderSlots(parsed.slots, date);
            renderMySlots();

            ui.updatedAt.textContent = `Обновлено ${moscowNow().time} МСК`;
            ui.updatedAt.classList.remove('is-stale');
            state.errorShown = false;
        } catch (error) {
            if (
                version !== state.requestVersion ||
                !isVisible()
            ) {
                return;
            }

            // Автообновление повторяется каждые 30 секунд: об одном и том же сбое говорим один раз
            if (!silent || !state.errorShown) notifyError(error);
            else console.warn('[Calendar] Автообновление:', error);
            state.errorShown = true;

            // Видно, что цифры на экране устарели. Чаще всего истёк вход в Datsy
            const login = linkButton('войти или повторить', 'calendarRetry', '');
            login.title = 'Проверить вход в Datsy и обновить';
            ui.updatedAt.replaceChildren('Не обновляется, ', login);
            ui.updatedAt.classList.add('is-stale');

            if (!silent) {
                state.slots = [];
                closeEditor();
                renderSummary();
                showMessage(
                    ui.output,
                    'Не удалось загрузить слоты. Нажмите «Обновить».',
                    true
                );
            }
        } finally {
            if (version === state.requestVersion) {
                ui.output.classList.remove('is-loading');
            }
        }
    }

    /** Открытие слота оператором. */
    async function openSlot(button) {
        if (state.selectedElement === button) {
            editorInputs().find(input => !input.value)?.focus();
            return;
        }

        if (!(await confirmDiscard())) return;

        // Пока висел вопрос, сетка могла обновиться
        const { date, time } = button.dataset;
        const current = button.isConnected
            ? button
            : ui.output.querySelector(`[name="slotRow"][data-date="${date}"][data-time="${time}"]`);

        if (!current) return;

        state.dirty = false;
        state.editorSignature = '';
        showEditor(current);

        if (!bookingIsClosed(date, time)) {
            editorInputs().find(input => !input.value)?.focus({ preventScroll: true });
        }
    }

    function openSlotByTime(time) {
        const find = () => ui.output.querySelector(`[name="slotRow"][data-time="${time}"]`);

        // Слот спрятан среди прошедших — сначала раскрываем их
        if (!find() && !state.dirty) {
            state.showPast = true;
            renderSlots(state.slots, state.slotsDate);
        }

        const button = find();
        if (button) void openSlot(button);
    }

    /**
     * Показывает слот в редакторе. При автообновлении с теми же данными поля не трогаем:
     * раньше они пересоздавались каждые 30 секунд и курсор пропадал.
     */
    function showEditor(button) {
        const { time, date } = button.dataset;
        const events = slotEvents(date, time);
        const count = Number.parseInt(button.dataset.length, 10) || 0;
        const rowCount = Math.max(count, events.length);
        const signature = JSON.stringify([date, time, rowCount, events]);

        ui.output.querySelectorAll('.is-selected').forEach(element => {
            element.classList.remove('is-selected');
        });
        button.classList.add('is-selected');

        state.selectedElement = button;
        state.selectedKey = `${date}|${time}`;

        if (signature === state.editorSignature) return;
        state.editorSignature = signature;

        const focused = editorInputs().indexOf(document.activeElement);

        const clock = document.createElement('b');
        const day = document.createElement('span');
        clock.textContent = time;
        day.textContent = longDate(date);
        ui.chosenSlot.replaceChildren(clock, day);
        ui.chosenSlot.dataset.copyValue = `${formattedDate(date)} ${time}`;

        if (rowCount) {
            ui.slotData.replaceChildren(
                ...Array.from({ length: rowCount }, (_, index) => editorRow(events[index] || null, index, rowCount))
            );
        } else {
            showMessage(ui.slotData, 'Для этого времени нет мест.');
        }

        if (ui.slotList.style.display === 'none') {
            keepMainInPlace(() => { ui.slotList.style.display = 'block'; });
        }

        // Возвращаем текст, который ещё не сохранён
        state.pending = state.pending.filter(({ eventId, text }) => {
            const target = editorInputs().find(input =>
                input.dataset.eventId === eventId && !inputChanged(input)
            );
            if (!target) return !eventId; // правка исчезнувшего события больше не нужна

            target.value = text;
            return false;
        });

        updateDirty();
        if (focused !== -1) editorInputs()[focused]?.focus({ preventScroll: true });
    }

    function editorRow(event, index, total) {
        const row = document.createElement('div');
        row.className = 'af-calendar-slot-row';
        row.classList.toggle('is-occupied', Boolean(event));
        row.classList.toggle('is-mine', Boolean(event) && isMyEvent(event));

        if (total > 1) {
            const number = document.createElement('span');
            number.className = 'af-calendar-slot-num';
            number.textContent = String(index + 1);
            row.append(number);
        }

        const input = document.createElement('input');
        input.type = 'text';
        input.name = 'slotInfo';
        input.className = 'af-calendar-input';
        input.placeholder = 'Свободно, введите текст';
        input.autocomplete = 'off';
        input.value = event?.eventText || '';
        input.dataset.original = input.value;
        input.dataset.eventId = event?.eventId || '';
        input.title = event?.eventText || '';

        const save = document.createElement('button');
        save.type = 'button';
        save.name = 'saveToCalend';
        save.className = 'af-calendar-btn';
        save.title = 'Сохранить (Enter)';
        save.innerHTML = ICON.check;

        row.append(input, save);

        if (event) {
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.name = 'deleteFromCalend';
            remove.className = 'af-calendar-btn af-calendar-btn--danger';
            remove.title = 'Удалить';
            remove.innerHTML = ICON.close;
            remove.disabled = !event.eventId;
            row.append(remove, eventMeta(event));
        }

        return row;
    }

    function linkButton(text, name, value) {
        const button = document.createElement('button');
        button.type = 'button';
        button.name = name;
        button.className = 'af-calendar-link';
        button.dataset.value = value;
        button.textContent = text;
        return button;
    }

    const eventUserId = event => event.eventText.match(/(?<!\d)\d{4,9}(?!\d)/)?.[0] || '';

    /** Кто занял слот, ID из текста и ссылка. */
    function eventMeta(event) {
        const meta = document.createElement('div');
        meta.className = 'af-calendar-row-meta';

        const author = document.createElement('span');
        author.textContent = isMyEvent(event) ? 'Автор: вы' : `Автор: ${event.createdBy || 'не указан'}`;
        author.title = event.createdBy;
        meta.append(author);

        const url = event.eventText.match(/https?:\/\/[^\s<>"']+/i)?.[0];
        const id = eventUserId({ eventText: event.eventText.replace(/https?:\/\/\S+/gi, '') });

        if (id) meta.append(linkButton(`Копировать ${id}`, 'copyEventId', id));
        if (url) meta.append(linkButton('Открыть ссылку', 'openEventLink', url));

        return meta;
    }

    function openEventUrl(value) {
        try {
            const url = new URL(value);

            if (url.protocol === 'https:' || url.protocol === 'http:') {
                window.open(url.href, '_blank', 'noopener,noreferrer');
            }
        } catch {
            // Некорректную ссылку не открываем.
        }
    }

    function renderMySlots() {
        const header = document.createElement('div');
        header.className = 'af-calendar-side-header';

        const title = document.createElement('span');
        title.className = 'af-calendar-title';
        title.textContent = 'Мои слоты';

        const day = document.createElement('span');
        day.className = 'af-calendar-muted';
        day.textContent = longDate(ui.date.value);

        header.append(title, day);
        ui.myPanel.replaceChildren(header);

        ui.myBadge.textContent = String(state.myEvents.length);
        ui.myBadge.style.display = state.myEvents.length ? '' : 'none';

        if (!state.myEvents.length) {
            const note = document.createElement('div');
            showMessage(note, 'За выбранный день занятых вами слотов нет.');
            note.style.marginTop = '12px';
            ui.myPanel.append(note);
            return;
        }

        for (const event of state.myEvents) {
            const row = document.createElement('div');
            row.className = 'af-calendar-my-row';
            row.classList.toggle('is-past', slotStartTimestamp(event.slotDate, event.slotTime) <= Date.now());

            const time = document.createElement('button');
            time.type = 'button';
            time.name = 'openMySlot';
            time.className = 'af-calendar-btn af-calendar-my-time';
            time.title = 'Открыть слот';
            time.dataset.time = event.slotTime;
            time.textContent = event.slotTime;

            const text = document.createElement('span');
            text.className = 'af-calendar-my-text';
            text.textContent = event.eventText || 'Без текста';
            text.title = event.eventText;

            row.append(time, text);

            if (/бронь/i.test(event.eventText)) {
                const status = document.createElement('span');
                status.className = 'af-calendar-status is-hold';
                status.textContent = 'Бронь';
                row.append(status);
            }

            const id = eventUserId(event);

            if (id) {
                const copy = document.createElement('button');
                copy.type = 'button';
                copy.name = 'copyEventId';
                copy.className = 'af-calendar-btn';
                copy.title = `Скопировать ${id}`;
                copy.dataset.value = id;
                copy.innerHTML = ICON.copy;
                row.append(copy);
            }

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.name = 'deleMySlot';
            remove.className = 'af-calendar-btn af-calendar-btn--danger';
            remove.innerHTML = ICON.close;
            remove.title = 'Удалить мой слот';
            remove.dataset.eventId = event.eventId || '';
            remove.disabled = !event.eventId;

            row.append(remove);
            ui.myPanel.append(row);
        }
    }

    // ============================================================
    // ИЗМЕНЕНИЕ ДАННЫХ
    // ============================================================

    async function mutate(action) {
        if (state.mutationRunning) return false;

        state.mutationRunning = true;
        state.requestVersion++;

        updateBookingAvailability();

        const mySlotButtons = [
            ...ui.myPanel.querySelectorAll(
                'button[name="deleMySlot"]'
            )
        ];

        mySlotButtons.forEach(button => {
            button.disabled = true;
        });

        try {
            await action();

            notify(
                'Изменения сохранены.',
                'message'
            );

            return true;
        } catch (error) {
            if (error?.code === 'KEPT') {
                // Оператор оставил текст коллеги — сообщать не о чем
            } else if (error?.code === 'NOT_SAVED') {
                notify(error.message, 'error');
            } else if (error?.code) {
                notify(error.message, 'warning');
            } else {
                console.error(
                    '[Calendar] Не удалось изменить слот:',
                    error
                );

                notify(
                    `Не удалось изменить слот: ${error.message}`,
                    'error'
                );
            }

            return false;
        } finally {
            state.mutationRunning = false;
            ui.output.classList.remove('is-loading');

            mySlotButtons.forEach(button => {
                if (button.isConnected) {
                    button.disabled = !button.dataset.eventId;
                }
            });

            updateBookingAvailability();
        }
    }

    const calendarError = (code, message) => Object.assign(new Error(message), { code });
    const plainEventText = value => String(value ?? '')
        .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ').trim();

    async function readDay(date) {
        const response = await request(`/api/main-events/?date=${encodeURIComponent(date)}`);
        return readCalendar(responseJson(response), date);
    }

    /** Перед записью: место могли занять после последнего обновления сетки. Возвращает события этого времени. */
    async function ensureSlotIsFree(date, time) {
        const { slots, events } = await readDay(date);
        const slot = slots.find(item => item.time === time);

        if (!slot || slot.countEvents >= slot.countSlots) {
            throw calendarError('SLOT_TAKEN', 'Это место только что заняли. Выберите другое время, текст подставится сам.');
        }

        return events.filter(event => event.slotTime === time);
    }

    /**
     * Отправляет изменение и перечитывает день: Datsy отвечает «успешно» и тогда, когда ничего не записал.
     * Нет ответа — тоже проверяем: запись могла пройти, и повтор создал бы вторую.
     */
    async function sendAndCheck(date, send, isDone, failText) {
        let sendError = null;

        try {
            await send();
        } catch (error) {
            sendError = error;
        }

        for (let attempt = 0; attempt < 2; attempt++) {
            if (attempt) await new Promise(resolve => setTimeout(resolve, 1000));

            let day;
            try {
                day = await readDay(date);
            } catch (error) {
                console.error('[Calendar] Проверка записи:', error);
                // Даже если отправка сорвалась: ответ мог потеряться, а запись — пройти
                throw calendarError('UNCHECKED', `Не удалось проверить, записал ли Datsy изменение${sendError ? ` (${sendError.message})` : ''}. Обновите календарь, прежде чем повторять, чтобы не было дубля.`);
            }

            if (isDone(day.events)) return;
        }

        throw sendError ?? calendarError('NOT_SAVED', failText);
    }

    /** Перечитывает день, не теряя текст в остальных строках редактора. */
    async function reloadKeeping(skip = null) {
        state.pending = editorInputs()
            .filter(input => input !== skip && inputChanged(input) && input.value.trim())
            .map(input => ({ eventId: input.dataset.eventId, text: input.value }));
        state.editorSignature = '';

        await loadSlots({ discardChanges: true });
    }

    async function saveSlot(input) {
        const slot = selectedSlot();

        if (!slot || state.mutationRunning) return;

        const text = input.value.trim();
        const eventId = input.dataset.eventId;

        if (!text) {
            notify('Введите текст слота.', 'warning');
            input.focus();
            return;
        }

        if (eventId && !/^\d+$/.test(eventId)) {
            notify(
                'Некорректный ID события.',
                'error'
            );
            return;
        }

        // Первая проверка сразу при нажатии.
        if (
            !eventId &&
            bookingIsClosed(slot.date, slot.time)
        ) {
            updateBookingAvailability();

            notify(
                'Нельзя занять слот: до начала осталось 5 минут или меньше.',
                'warning'
            );

            return;
        }

        let code = '';

        const success = await mutate(async () => {
            try {
                if (eventId) await updateEvent(slot, input, text);
                else await addEvent(slot, text);
            } catch (error) {
                code = error.code || '';
                throw error;
            }
        });

        // Место заняли или слот удалили — перечитываем день, набранный текст остаётся.
        // Datsy не записал — ничего не трогаем: текст так и стоит в поле.
        if (success || code === 'KEPT') await reloadKeeping(input);
        else if (code === 'SLOT_TAKEN' || code === 'SLOT_GONE') await reloadKeeping();
    }

    /** Редактировать занятый слот можно в любое время, но не поверх чужой правки. */
    async function updateEvent(slot, input, text) {
        const { eventId, original } = input.dataset;
        const find = events => events.find(event => event.eventId === eventId);
        const current = find((await readDay(slot.date)).events);

        if (!current) {
            throw calendarError('SLOT_GONE', 'Этот слот уже удалили. Если место свободно, сохраните текст как новый.');
        }

        const was = plainEventText(current.eventText);

        if (was !== plainEventText(original) && was !== plainEventText(text)) {
            const replace = await chmafDialog.confirm({
                title: 'Слот изменили, пока вы писали',
                message: `Сейчас в нём:\n${current.eventText || 'пусто'}\n\nВаш текст:\n${text}`,
                okText: 'Заменить моим',
                cancelText: 'Оставить как есть',
                danger: true,
                modal: true
            });

            if (!replace) throw calendarError('KEPT', '');
        }

        await sendAndCheck(
            slot.date,
            () => postForm('/api/slot-event/save.php', { 'event-text': text, 'save-slot': eventId }),
            events => {
                const now = plainEventText(find(events)?.eventText);
                // Datsy мог подрезать или поправить текст: важно, что прежнего уже нет
                return Boolean(find(events)) && (now === plainEventText(text) || now !== was);
            },
            'Datsy не сохранил изменение. Ваш текст остался в поле, попробуйте ещё раз.'
        );
    }

    async function addEvent(slot, text) {
        // Повторная проверка непосредственно перед вызовом API создания события
        if (bookingIsClosed(slot.date, slot.time)) {
            throw calendarError('BOOKING_CLOSED', 'Нельзя занять слот: до начала осталось 5 минут или меньше.');
        }

        const before = new Set((await ensureSlotIsFree(slot.date, slot.time)).map(event => event.eventId));

        await sendAndCheck(
            slot.date,
            () => postForm('/api/slot-event/add.php', { addinput: text, slotname: slot.time, date: slot.date }),
            events => events.some(event =>
                event.slotTime === slot.time && !before.has(event.eventId) &&
                (isMyEvent(event) || plainEventText(event.eventText) === plainEventText(text))
            ),
            'Datsy не записал слот. Ваш текст остался в поле, попробуйте ещё раз.'
        );
    }

    async function deleteSlot(eventId) {
        if (!/^\d+$/.test(String(eventId || ''))) {
            notify(
                'Некорректный ID события.',
                'error'
            );
            return;
        }

        if (state.mutationRunning) return;

        // Отдельного «Удалить этот слот?» нет: окно с причиной уже подтверждает удаление
        const rawReason = await chmafDialog.prompt({
            title: 'Удаление слота',
            label: 'Укажите причину удаления:',
            okText: 'Удалить',
            placeholder: 'Например: слот создан по ошибке'
        });

        if (rawReason === null) return;

        const reason = rawReason.trim();

        if (!reason) {
            notify(
                'Укажите причину удаления.',
                'warning'
            );
            return;
        }

        const date = ui.date.value;
        const success = await mutate(() => sendAndCheck(
            date,
            () => postForm('/api/slot-event/delete.php', { deleteslot: eventId, reason }),
            events => !events.some(event => event.eventId === String(eventId)),
            'Datsy не удалил слот. Попробуйте ещё раз.'
        ));

        if (success) {
            await reloadKeeping(
                editorInputs().find(input => input.dataset.eventId === String(eventId))
            );
        }
    }

    // ============================================================
    // ОТКРЫТИЕ И СОБЫТИЯ
    // ============================================================

    async function getdatsyCalendarButtonPress() {
        if (isVisible()) {
            await requestHide();
            return;
        }

        detectOperator();

        ui.date.value = state.today = moscowNow().date;
        state.errorShown = false;

        try {
            ui.autoRefresh.checked =
                localStorage.getItem(
                    'refreshCalend'
                ) !== '0';
        } catch {
            ui.autoRefresh.checked = true;
        }

        state.showPast = false;
        state.slots = [];
        ui.updatedAt.textContent = '';
        calendarWindow.style.display = 'block';
        renderWeek();
        renderSummary();

        document
            .getElementById('datsyCalendar')
            ?.classList.add('active');

        showMessage(
            ui.output,
            'Проверка доступа к Datsy…'
        );

        startBookingTimer();

        try {
            await refreshWithAuth();
        } catch (error) {
            notifyError(error);
        } finally {
            startAutoRefresh();
        }
    }

    window.getdatsyCalendarButtonPress =
        getdatsyCalendarButtonPress;

    ui.output.addEventListener('click', event => {
        if (event.target.closest('.af-calendar-past-toggle')) {
            state.showPast = event.target.closest('button').getAttribute('aria-expanded') !== 'true';
            renderSlots(state.slots, state.slotsDate);
            ui.output.querySelector('.af-calendar-past-toggle')?.focus({ preventScroll: true });
            return;
        }

        const button = event.target.closest(
            '[name="slotRow"]'
        );

        if (button && ui.output.contains(button)) {
            openSlot(button);
        }
    });

    ui.slotData.addEventListener('input', event => {
        if (
            event.target.matches(
                'input[name="slotInfo"]'
            )
        ) {
            updateDirty();
        }
    });

    ui.slotList.addEventListener('keydown', event => {
        if (event.key === 'Enter' && event.target.matches('input[name="slotInfo"]') && !event.isComposing) {
            event.preventDefault();
            if (inputChanged(event.target)) void saveSlot(event.target);
        } else if (event.key === 'Escape') {
            event.stopPropagation();
            ui.hideSlot.click();
        }
    });

    ui.summary.addEventListener('click', event => {
        const button = event.target.closest('.af-calendar-nearest');
        if (button) openSlotByTime(button.dataset.time);
    });

    ui.week.addEventListener('click', event => {
        const button = event.target.closest('.af-calendar-day');
        if (button && button.dataset.date !== ui.date.value) void goToDate(button.dataset.date);
    });

    calendarWindow.addEventListener('click', event => {
        const button = event.target.closest('button[name="copyEventId"], button[name="openEventLink"]');
        if (!button) return;

        if (button.name === 'openEventLink') {
            openEventUrl(button.dataset.value);
            return;
        }

        copyText(button.dataset.value).then(
            () => notify('ID скопирован.', 'message'),
            error => notify(`Не удалось скопировать: ${error.message}`, 'error')
        );
    });

    ui.slotData.addEventListener('dblclick', event => {
        const input = event.target.closest(
            'input[name="slotInfo"]'
        );

        if (!input) return;

        const match = input.value.match(
            /https?:\/\/[^\s<>"']+/i
        );

        if (!match) return;

        openEventUrl(match[0]);
    });

    ui.slotData.addEventListener('click', event => {
        const button = event.target.closest('button');

        const row = button?.closest(
            '.af-calendar-slot-row'
        );

        const input = row?.querySelector(
            'input[name="slotInfo"]'
        );

        if (!button || !input) return;

        if (button.name === 'saveToCalend') {
            void saveSlot(input);
        } else if (
            button.name === 'deleteFromCalend'
        ) {
            void deleteSlot(
                input.dataset.eventId
            );
        }
    });

    ui.myPanel.addEventListener('click', event => {
        const time = event.target.closest('button[name="openMySlot"]');
        if (time) openSlotByTime(time.dataset.time);

        const button = event.target.closest(
            'button[name="deleMySlot"]'
        );

        if (button) {
            void deleteSlot(
                button.dataset.eventId
            );
        }
    });

    ui.chosenSlot.addEventListener(
        'click',
        async () => {
            const value =
                ui.chosenSlot.dataset.copyValue;

            if (!value) return;

            try {
                await copyText(value);

                notify(
                    'Дата и время скопированы.',
                    'message'
                );
            } catch (error) {
                notify(
                    `Не удалось скопировать: ${error.message}`,
                    'error'
                );
            }
        }
    );

    ui.hideSlot.addEventListener('click', async () => {
        if (await confirmDiscard()) closeEditor();
    });

    async function goToDate(date) {
        // Во время сохранения день не меняем: загрузка всё равно не начнётся
        if (state.mutationRunning || !(await confirmDiscard())) {
            ui.date.value = selectedSlot()?.date || state.slotsDate || ui.date.value;
            return;
        }

        ui.date.value = date;
        state.showPast = false;
        closeEditor();
        state.requestVersion++;

        void loadSlots();
    }

    ui.date.addEventListener('change', () => {
        // Кнопка «Очистить» в системном календаре оставляет поле пустым
        void goToDate(dateIsValid(ui.date.value) ? ui.date.value : moscowNow().date);
    });

    ui.previous.addEventListener('click', () => goToDate(shiftDate(ui.date.value, -1)));
    ui.next.addEventListener('click', () => goToDate(shiftDate(ui.date.value, 1)));
    ui.today.addEventListener('click', () => goToDate(moscowNow().date));

    ui.autoRefresh.addEventListener(
        'change',
        () => {
            try {
                localStorage.setItem(
                    'refreshCalend',
                    ui.autoRefresh.checked
                        ? '1'
                        : '0'
                );
            } catch (error) {
                console.warn(
                    '[Calendar] Не сохранена настройка:',
                    error
                );
            }

            startAutoRefresh();
        }
    );

    ui.close.addEventListener('click', requestHide);

    ui.clear.addEventListener('click', async () => {
        if (!(await confirmDiscard())) return;

        state.requestVersion++;
        closeEditor();

        state.events = [];
        state.myEvents = [];

        state.slots = [];
        state.pending = [];

        ui.output.classList.remove('is-loading');
        showMessage(ui.output, 'Очищено. Нажмите «Обновить», чтобы загрузить слоты.');
        renderSummary();
        renderMySlots();
        ui.updatedAt.textContent = '';
    });

    ui.refresh.addEventListener('click', () => {
        void refreshWithAuth().catch(
            notifyError
        );
    });

    ui.updatedAt.addEventListener('click', event => {
        if (event.target.closest('[name="calendarRetry"]')) ui.refresh.click();
    });

    // Скрытую вкладку не обновляем, а при возвращении — сразу
    document.addEventListener('visibilitychange', () => {
        if (document.hidden || !isVisible()) return;
        followToday();
        updateBookingAvailability();

        if (ui.autoRefresh.checked && !state.dirty && !state.mutationRunning && !state.authRunning) {
            void loadSlots({ silent: true });
        }
    });

    ui.openDatsy.addEventListener('click', () => {
        window.open(
            DATSY_URL,
            '_blank',
            'noopener,noreferrer'
        );
    });

    ui.myButton.addEventListener('click', () => {
        const visible =
            getComputedStyle(ui.myPanel).display !==
            'none';

        keepMainInPlace(() => {
            ui.myPanel.style.display = visible ? 'none' : 'block';
        });

        ui.myButton.classList.toggle(
            'is-active',
            !visible
        );

        if (!visible) {
            renderMySlots();
        }
    });

    let wasVisible = isVisible();

    const observer = new MutationObserver(() => {
        const visible = isVisible();

        if (visible === wasVisible) return;

        wasVisible = visible;

        if (visible) {
            startBookingTimer();
            startAutoRefresh();
        } else {
            state.requestVersion++;

            stopAutoRefresh();
            stopBookingTimer();

            document
                .getElementById('datsyCalendar')
                ?.classList.remove('active');
        }
    });

    observer.observe(
        calendarWindow,
        {
            attributes: true,
            attributeFilter: ['style', 'class']
        }
    );

    window.addEventListener(
        'pagehide',
        event => {
            if (event.persisted) return;
            stopAutoRefresh();
            stopBookingTimer();
            observer.disconnect();
        }
    );

    window.__chmafCalendarInitialized = true;

    console.log('[Calendar] Модуль инициализирован');
})();