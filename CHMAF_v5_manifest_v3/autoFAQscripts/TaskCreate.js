// --- Оформление «corporate graphite», как AF_helper / Userinfo / ChatHistory ---
const glassStylesTask = `
<style>
    /* Токены — только на панелях модуля */
    .glass-panel-task {
        --glass-bg-primary: #111827;
        --glass-bg-secondary: #1b283c;
        --glass-border: #344258;
        --glass-border-hover: #7799e2;
        --accent-cyan: #a9c0ff;
        --accent-violet: #a9c0ff;
        --accent-emerald: #86efac;
        --accent-rose: #fca5a5;
        --text-primary: #f1f5f9;
        --text-secondary: #cbd5e1;
        --text-muted: #94a3b8;
        --shadow-sm: none;
        --shadow-md: 0 4px 12px rgba(3, 9, 22, .35);
        --shadow-lg: 0 26px 70px rgba(3, 9, 22, .52);
        --shadow-glow-cyan: none;
        --shadow-glow-violet: none;
        --shadow-glow-rose: none;
    }

    #AF_Createtask, #AF_SpecCommWindow {
        background: transparent !important;
        border: 0 !important;
        box-shadow: none !important;
    }

    .glass-panel-task {
        position: relative;
        box-sizing: border-box;
        padding: 18px;
        overflow: hidden;
        color: var(--text-primary);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
        font-size: 13.5px;
        -webkit-font-smoothing: antialiased;
        background:
            radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
            var(--glass-bg-primary);
        border: 1px solid var(--glass-border);
        border-radius: 18px;
        box-shadow: var(--shadow-lg), inset 0 1px rgba(255, 255, 255, .06);
    }

    .glass-panel-task * { box-sizing: border-box; }

    /* Кнопки */
    .glass-btn-task {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 34px;
        padding: 0 12px;
        color: #dce5f5;
        background: var(--glass-bg-secondary);
        border: 1px solid #3c4d68;
        border-radius: 9px;
        font: inherit;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: .01em;
        text-shadow: 0 1px 2px rgba(0, 0, 0, .45);
        white-space: nowrap;
        cursor: pointer;
        outline: none;
        transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
    }

    .glass-btn-task:hover {
        color: #fff;
        background: #293b56;
        border-color: var(--glass-border-hover);
        box-shadow: var(--shadow-md);
        transform: translateY(-1px);
    }

    .glass-btn-task:active { transform: translateY(0) scale(.98); box-shadow: none; }
    .glass-btn-task:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }

    /* Поля */
    .glass-input-task,
    .glass-select-task,
    .glass-textarea-task {
        width: 100%;
        height: 36px;
        padding: 0 12px;
        color: #edf2fb;
        color-scheme: dark;
        background: #0d1625;
        border: 1px solid #3a4961;
        border-radius: 10px;
        outline: none;
        font: inherit;
        font-size: 13.5px;
        font-weight: 500;
        transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
    }

    .glass-input-task::placeholder,
    .glass-textarea-task::placeholder { color: #7d8ca6; font-weight: 400; }

    .glass-input-task:focus,
    .glass-select-task:focus,
    .glass-textarea-task:focus {
        background: #142034;
        border-color: #829fff;
        box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
    }

    .glass-input-task:disabled { color: #a9c0ff; opacity: 1; cursor: default; }

    .glass-textarea-task {
        height: auto;
        min-height: 90px;
        padding: 10px 12px;
        resize: vertical;
        line-height: 1.5;
    }

    .err-shake-task {
        animation: shake .5s cubic-bezier(.36, .07, .19, .97);
        border-color: #e5484d !important;
        background: rgba(220, 20, 60, .1) !important;
        box-shadow: 0 0 0 3px rgba(229, 72, 77, .22) !important;
    }

    @keyframes shake {
        0%, 100% { transform: translateX(0); }
        10%, 30%, 50%, 70%, 90% { transform: translateX(-4px); }
        20%, 40%, 60%, 80% { transform: translateX(4px); }
    }

    /* Скроллбары — тонкие, только внутри панелей модуля */
    .glass-panel-task { scrollbar-width: thin; scrollbar-color: rgba(66, 104, 201, .4) transparent; }
    .glass-panel-task ::-webkit-scrollbar { width: 4px; height: 4px; }
    .glass-panel-task ::-webkit-scrollbar-track { background: transparent; }
    .glass-panel-task ::-webkit-scrollbar-thumb { background: rgba(66, 104, 201, .3); border-radius: 8px; }
    .glass-panel-task ::-webkit-scrollbar-thumb:hover { background: rgba(66, 104, 201, .6); }

    /* Бейдж статуса урока */
    .status-badge-task {
        display: inline-flex;
        align-items: center;
        height: 26px;
        padding: 0 10px;
        color: #cbd5e1;
        background: rgba(148, 163, 184, .12);
        border: 1px solid rgba(148, 163, 184, .3);
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: .05em;
        text-transform: uppercase;
        white-space: nowrap;
    }

    .btn-row-task {
        display: flex;
        gap: 8px;
        margin-bottom: 8px;
    }

    .btn-row-task .glass-btn-task {
        flex: 1;
        min-width: 0;
        padding: 0 8px;
        overflow: hidden;
        text-overflow: ellipsis;
        font-size: 12.5px;
    }

    /* Карточки внутри панели (услуги, комплектации) — без второй «стеклянной» панели */
    .glass-panel-task .glass-panel-task,
    #cmplData .glass-panel-task {
        padding: 10px 12px;
        background: #1a2536;
        border: 1px solid #344258;
        border-radius: 12px;
        box-shadow: none;
    }
</style>
`;

// Прежние эмодзи окна задачи — для настройки «Новые иконки → Окно задачи» = выкл
const TASK_EMOJI = {
    close: '❌', task: '📝', refresh: '♻️', broom: '🧹', chat: '💬', team: '🏢', ticket: '🎫', user: '👤', search: '🔍',
    send: '🚀', loader: '⏳', teacher: '👽', student: '👨‍🎓', callOut: '📞', calendar: '📅', crisis: '🤬', bug: '🥈',
    low: '🟢', high: '🟣', highest: '🔴', take: '➡️', check: '✅', box: '📦', phone: '📞', phoneOff: '📵'
};
const TASK_DEPT_EMOJI = {
    tech_support_outgoing_crm2: '🛠️', teachers_care_crm: '👽', content_management: '📄',
    outgoing_calls_crm2: '📞', tech_support_second_line_crm2: '🥈', crisis_manager: '🤬'
};

// Иконки окна задачи (stroke = currentColor)
const TASK_ICON = Object.fromEntries(Object.entries({
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    task: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.500V3h6v1.500M9 11l2 2 4-4M9 17h6"/>',
    refresh: '<path d="M20 11a8 8 0 00-14.900-3M4 4v4h4M4 13a8 8 0 0014.900 3M20 20v-4h-4"/>',
    broom: '<path d="M7 21h10M5.500 13.500l7-7a2 2 0 012.800 0l3.200 3.200a2 2 0 010 2.800L11 20H8l-2.500-2.500a2 2 0 010-4zM9 11l5 5"/>',
    chat: '<path d="M4 5h16v11H11l-4.500 4V16H4z"/>',
    team: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0113 0M16 4.800a3.500 3.500 0 010 6.400M18 14a6.500 6.500 0 013.500 6"/>',
    ticket: '<path d="M4 7h16v3.500a1.500 1.500 0 000 3V17H4v-3.500a1.500 1.500 0 000-3zM14 7v10"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.500 21a7.500 7.500 0 0115 0"/>',
    search: '<circle cx="11" cy="11" r="6.500"/><path d="M20 20l-4.200-4.200"/>',
    send: '<path d="M21 3L10.500 13.500M21 3l-6.500 18-4-7.500L3 9.500z"/>',
    loader: '<path d="M12 3a9 9 0 109 9"/>',
    teacher: '<path d="M12 2.500c-5 0-8.300 3.400-8.300 7.800 0 4.700 3.900 9.600 8.300 11.200 4.400-1.600 8.300-6.500 8.300-11.200 0-4.400-3.300-7.800-8.300-7.800z"/><path fill="currentColor" stroke-width="1.200" d="M6.600 10.300c2.300-.2 4.100 1.300 4.100 3.700-2.300.3-4.200-1.200-4.100-3.700zM17.400 10.300c-2.300-.2-4.100 1.300-4.100 3.700 2.300.3 4.200-1.200 4.100-3.700z"/><path d="M10.700 17.700h2.600"/>',
    student: '<path fill="currentColor" fill-opacity=".28" d="M12 1.800L2.500 5.800 12 9.800l9.500-4z"/><path d="M7 8v3.200a5 5 0 0010 0V8M4 6.600v5.200M3 22c.5-3.600 3-5.300 5.600-5.600L12 19l3.400-2.600c2.600.3 5.100 2 5.600 5.600"/>',
    arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    silent: '<path d="M4 5h16v11H11l-4.500 4V16H4zM9.500 8l5 5M14.500 8l-5 5"/>',
    callOut: '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A15 15 0 013 6a2 2 0 012-2zM15 9l6-6M16 3h5v5"/>',
    calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 3v4M16 3v4M8 14h3M8 17h6"/>',
    crisis: '<path d="M12 3.500L22 20.500H2zM12 10v5M12 17.800h.01"/>',
    bug: '<rect x="7.500" y="8" width="9" height="12" rx="4.500"/><path d="M9 8a3 3 0 016 0M12 12v8M3.500 9.500l4 2M20.500 9.500l-4 2M3 15h4.500M21 15h-4.500M4 20.500l4-2.500M20 20.500l-4-2.500"/>',
    low: '<path d="M6 9l6 6 6-6"/>',
    high: '<path d="M6 15l6-6 6 6"/>',
    highest: '<path d="M6 12l6-6 6 6M6 19l6-6 6 6"/>',
    take: '<path d="M4 12h12M11 7l5 5-5 5M20 5v14"/>',
    check: '<path d="M5 12.500l4.500 4.500L19 7"/>',
    box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
    phone: '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A15 15 0 013 6a2 2 0 012-2z"/>',
    phoneOff: '<path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A15 15 0 013 6a2 2 0 012-2zM15 4l5 5M20 4l-5 5"/>'
}).map(([name, body]) => [name, `<svg class="task-i" viewBox="0 0 24 24" aria-hidden="true">${emojiMark('task', TASK_EMOJI[name])}${body}</svg>`]));
// Кто обратился и кому звонить: преподаватель — фиолетовый инопланетянин, ученик — зелёный в шапочке — одинаково во всём окне
const TASK_WHO = { t: `<i class="who-t">${TASK_ICON.teacher}</i>`, s: `<i class="who-s">${TASK_ICON.student}</i>`, to: `<i class="who-to">${TASK_ICON.arrow}</i>`, no: `<i class="who-no">${TASK_ICON.silent}</i>` };

var win_taskform = `
    ${glassStylesTask}
    <style>
        #AF_Createtask .chmaf-drag-handle { cursor: grab; user-select: none; }
        #AF_Createtask .chmaf-drag-handle:active { cursor: grabbing; }

        /* Шапка как у остальных окон: ❌ слева, линия-акцент снизу */
        #create_form_header {
            position: relative;
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 14px;
            padding-bottom: 12px;
            border-bottom: 1px solid rgba(66, 104, 201, .15);
        }
        #create_form_header::after {
            content: '';
            position: absolute;
            bottom: -1px;
            left: 0;
            width: 40%;
            height: 1px;
            background: linear-gradient(90deg, rgba(66, 104, 201, .6), transparent);
        }

        #AF_Createtask .task-header-btn { width: 34px; padding: 0 !important; font-size: 15px; }

        #hideMeCreateForm {
            color: #ffb0be;
            background: rgba(255, 116, 140, .08);
            border-color: rgba(255, 116, 140, .3);
        }
        #hideMeCreateForm:hover {
            background: rgba(255, 116, 140, .16);
            border-color: rgba(255, 116, 140, .55);
        }

        #AF_Createtask .task-title {
            color: #fefefe;
            font-size: 15px;
            font-weight: 700;
            text-shadow: 0 1px 2px rgba(0, 0, 0, .5);
            white-space: nowrap;
        }

        #AF_Createtask .task-status-label {
            margin-right: 6px;
            color: var(--text-muted);
            font-size: 11px;
            font-weight: 700;
            letter-spacing: .08em;
            text-transform: uppercase;
        }

        /* Быстрые пресеты: цвет — только полоса слева по приоритету */
        #addcreateformbtns { margin-bottom: 14px; }
        #AF_Createtask .preset-btn-critical { border-left: 3px solid #fca5a5; }
        #AF_Createtask .preset-btn-high     { border-left: 3px solid #92afff; }
        #AF_Createtask .preset-btn-low      { border-left: 3px solid #86efac; }

        #AF_Createtask .glass-btn-task.submit-btn {
            width: 100%;
            min-height: 40px;
            margin-top: 6px;
            color: #fff;
            background: #4268c9;
            border-color: #7293ed;
            box-shadow: 0 6px 18px rgba(58, 96, 205, .32);
            font-size: 14px;
            font-weight: 700;
            letter-spacing: .02em;
        }
        #AF_Createtask .glass-btn-task.submit-btn:hover {
            background: #547ce1;
            border-color: #a2b9fa;
            box-shadow: 0 8px 22px rgba(58, 96, 205, .42);
        }

        #AF_Createtask .note-notice {
            padding: 9px 12px;
            font-size: 12.5px;
            line-height: 1.45;
            background: rgba(66, 104, 201, .12);
            border: 1px solid rgba(119, 153, 226, .35);
            border-left: 3px solid #92afff;
            border-radius: 10px;
        }
        #AF_Createtask .note-notice-label { color: var(--text-secondary); font-weight: 600; }
        #AF_Createtask .note-notice-text {
            color: #fff;
            cursor: pointer;
            text-decoration: underline dotted;
            text-underline-offset: 2px;
        }

        #AF_Createtask .search-btn { width: 36px; min-height: 36px; padding: 0 !important; flex: none; }

        /* Помощник по услугам */
        #servicehelper { padding: 14px; }
        #servicehelper .srv-hidden-note {
            padding: 6px 2px 0;
            color: var(--text-muted);
            font-size: 12px;
            text-align: center;
        }
        #servicehelper .srv-empty {
            padding: 18px 10px;
            color: var(--text-muted);
            font-size: 12.5px;
            text-align: center;
            border: 1px dashed rgba(66, 104, 201, .3);
            border-radius: 12px;
        }
        #AF_Createtask .srv-card { border-left: 3px solid var(--srv-tone, #86efac) !important; font-size: 13px; }
        #AF_Createtask .srv-card-head {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-bottom: 6px;
            color: var(--srv-tone, #86efac);
            font-size: 12px;
            font-weight: 700;
            letter-spacing: .02em;
        }
        #AF_Createtask .srv-card-head .srv-balance { margin-left: auto; color: var(--text-secondary); font-weight: 600; }
        #AF_Createtask .srv-card .specomment-btn,
        #AF_Createtask .srv-card .movetoservid-btn { cursor: pointer; opacity: .8; transition: opacity .15s ease, transform .15s ease; }
        #AF_Createtask .srv-card .specomment-btn:hover,
        #AF_Createtask .srv-card .movetoservid-btn:hover { opacity: 1; transform: scale(1.1); }
        #AF_Createtask .srv-card-body { line-height: 1.55; color: var(--text-secondary); }
        #AF_Createtask .srv-card-body b { color: #fff; font-family: 'JetBrains Mono', ui-monospace, monospace; }
        /* ===== Компоновка ===== */
        .task-layout { position: relative; width: 440px; }
        .glass-panel-task { font-family: Inter, "Segoe UI", Roboto, Arial, sans-serif; }
        #AF_Createtask .task-i { flex: none; width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
        #AF_Createtask .task-main { position: relative; z-index: 2; width: 100%; max-height: calc(100dvh - 16px); overflow: auto; }
        #AF_Createtask [hidden] { display: none !important; }
        #AF_Createtask .task-title { display: inline-flex; align-items: center; gap: 8px; margin-right: auto; }
        #AF_Createtask .task-title .task-i { color: #a9c0ff; }
        #AF_Createtask #refreshhashcreateform { color: #34d399; }
        #AF_Createtask #clearcreateform { color: #fb923c; }
        #AF_Createtask #clearcreateform.is-armed { width: auto; padding: 0 10px !important; color: #ffc6d0; background: rgba(255, 116, 140, .16); border-color: rgba(255, 116, 140, .55); font-size: 12.5px; }
        #AF_Createtask .status-badge-task { font-size: 12px; font-weight: 600; letter-spacing: 0; text-transform: none; }
        #AF_Createtask .status-badge-task[data-state="on"] { color: #fca5a5; background: rgba(220, 20, 60, .15); border-color: rgba(220, 20, 60, .45); }
        #AF_Createtask .status-badge-task[data-state="off"] { color: #86efac; background: rgba(69, 199, 52, .12); border-color: rgba(69, 199, 52, .35); }

        #AF_Createtask .task-banner { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; padding: 8px 8px 8px 12px; color: #fde08a; background: rgba(245, 158, 11, .12); border: 1px solid rgba(245, 158, 11, .34); border-radius: 10px; font-size: 13px; line-height: 1.4; }
        #AF_Createtask .task-banner .glass-btn-task { flex: none; margin-left: auto; min-height: 30px; }

        /* ===== Пресеты: цвет — приоритет ===== */
        #AF_Createtask .task-presets { display: grid; grid-template-columns: repeat(12, 1fr); gap: 7px; margin-bottom: 14px; }
        #AF_Createtask .task-presets .glass-btn-task { --p: 146, 175, 255; grid-column: span 3; min-width: 0; padding: 0 6px; color: rgb(var(--p)); background: rgba(var(--p), .1); border: 1px solid rgba(var(--p), .3); font-size: 13px; }
        #AF_Createtask .task-presets .is-wide { grid-column: span 6; }
        #AF_Createtask .task-presets .is-third { grid-column: span 4; }
        #AF_Createtask .task-presets .preset-btn-critical { --p: 252, 165, 165; min-height: 40px; font-size: 14px; font-weight: 700; }
        #AF_Createtask .task-presets .preset-btn-low { --p: 134, 239, 172; }
        #AF_Createtask .task-presets .glass-btn-task:hover { background: rgba(var(--p), .2); border-color: rgba(var(--p), .6); }
        #AF_Createtask .task-presets .glass-btn-task.is-active { color: #fff; background: rgba(var(--p), .34); border-color: rgb(var(--p)); }

        #AF_Createtask .task-presets .preset-btn-critical { flex-direction: column; gap: 3px; min-height: 56px; line-height: 1.15; }
        #AF_Createtask .who { display: inline-flex; align-items: center; gap: 4px; }
        #AF_Createtask .who i { display: flex; font-style: normal; }
        #AF_Createtask .who .task-i { width: 23px; height: 23px; }
        #AF_Createtask #highteachertc .task-i { width: 19px; height: 19px; color: #a78bfa; }
        #AF_Createtask .who-t { color: #a78bfa; }
        #AF_Createtask .who-s { color: #34d399; }
        #AF_Createtask .who-no { color: #fb7185; }
        #AF_Createtask .who-to { color: #a6b4cb; }
        #AF_Createtask .who .who-to .task-i { width: 14px; height: 14px; stroke-width: 2.2; }
        #AF_Createtask .task-presets :is(.is-wide, .is-third) .task-i { width: 16px; height: 16px; }
        #AF_Createtask .task-prio button { display: flex; align-items: center; justify-content: center; gap: 5px; }
        #AF_Createtask .task-prio .task-i { width: 15px; height: 15px; color: rgb(var(--p)); stroke-width: 2.4; }
        #AF_Createtask .task-prio [aria-pressed="true"] .task-i { color: #fff; }
        #AF_Createtask .srv-actions .task-i { width: 15px; height: 15px; }

        /* ===== Поля ===== */
        #AF_Createtask .task-form { display: flex; flex-direction: column; gap: 8px; }
        #AF_Createtask .task-field { position: relative; display: block; flex: 1; min-width: 0; }
        #AF_Createtask .task-field > .task-i { position: absolute; left: 11px; top: 50%; color: #7d8ca6; transform: translateY(-50%); pointer-events: none; }
        #AF_Createtask .task-field > :is(input, select) { padding-left: 36px; text-overflow: ellipsis; }
        #AF_Createtask .task-ids { display: flex; gap: 8px; }
        #AF_Createtask #chathashlnk { height: 30px; color: #a6b4cb; background: transparent; border-color: transparent; font-size: 12.5px; }
        #AF_Createtask .task-field:has(#chathashlnk) { margin: -6px 0 -4px; }
        #AF_Createtask .is-missing { border-color: #fb7185 !important; background: rgba(251, 113, 133, .09) !important; }

        #AF_Createtask .task-prio { display: flex; gap: 4px; padding: 4px; background: #0d1625; border: 1px solid #3a4961; border-radius: 10px; }
        #AF_Createtask .task-prio button { flex: 1; height: 28px; padding: 0; color: #a6b4cb; background: transparent; border: 1px solid transparent; border-radius: 7px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: background-color .16s, color .16s; }
        #AF_Createtask .task-prio button:hover { color: #fff; background: #1b283c; }
        #AF_Createtask .task-prio button[aria-pressed="true"] { color: #fff; background: rgba(var(--p), .32); border-color: rgba(var(--p), .7); }
        #AF_Createtask .task-prio [data-prio="low"] { --p: 74, 222, 128; }
        #AF_Createtask .task-prio [data-prio="high"] { --p: 130, 159, 255; }
        #AF_Createtask .task-prio [data-prio="highest"] { --p: 248, 113, 113; }

        #AF_Createtask .glass-textarea-task { min-height: 104px; font-size: 14px; }
        #AF_Createtask .task-status { padding: 9px 12px; color: #fecaca; background: rgba(220, 20, 60, .12); border: 1px solid rgba(248, 113, 113, .4); border-radius: 10px; font-size: 13px; line-height: 1.5; }
        #AF_Createtask .submit-btn { gap: 9px; margin-top: 0 !important; }
        #AF_Createtask .submit-btn:disabled { opacity: .65; cursor: wait; }
        #AF_Createtask .is-busy .task-i, #AF_Createtask .task-spin { animation: taskSpin 1s linear infinite; }
        @keyframes taskSpin { to { transform: rotate(360deg); } }

        #AF_Createtask .task-notes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; margin-top: 4px; padding-top: 10px; border-top: 1px solid #263349; }
        #AF_Createtask .task-notes > span { grid-column: 1 / -1; color: #94a3b8; font-size: 12.5px; }
        #AF_Createtask .task-notes .glass-btn-task { min-width: 0; min-height: 32px; padding: 0 6px; }

        /* ===== Услуги ===== */
        #AF_Createtask #servicehelper { position: absolute; top: 0; left: -330px; z-index: 1; display: flex; flex-direction: column; gap: 10px; width: 320px; max-height: min(640px, calc(100dvh - 24px)); overflow-y: auto; padding: 14px; }
        #AF_Createtask .task-layout.is-right #servicehelper { left: auto; right: -330px; }
        #AF_Createtask .task-call { display: flex; align-items: center; gap: 9px; padding: 9px 12px; color: #a6b4cb; background: rgba(148, 163, 184, .08); border: 1px solid #344258; border-radius: 10px; font-size: 13.5px; font-weight: 500; }
        #AF_Createtask .task-call > span:first-child { display: flex; }
        #AF_Createtask .task-call[data-state="no"] { color: #ffb4bf; background: rgba(239, 68, 68, .16); border-color: rgba(248, 113, 113, .6); font-weight: 700; }
        #AF_Createtask .task-call[data-state="yes"] { color: #a7f3c9; background: rgba(34, 197, 94, .12); border-color: rgba(74, 222, 128, .36); font-weight: 600; }
        #AF_Createtask .task-call[data-state="error"] { color: #fde08a; background: rgba(245, 158, 11, .12); border-color: rgba(245, 158, 11, .36); }
        #AF_Createtask .task-services { display: flex; flex-direction: column; gap: 8px; }
        #AF_Createtask .task-services:empty, #AF_Createtask #serviceComplinf:empty { display: none; }
        #AF_Createtask .srv-card { padding: 11px 12px !important; border-left-width: 1px !important; transition: border-color .16s, background-color .16s; }
        #AF_Createtask .srv-card.is-picked { background: rgba(66, 104, 201, .26); border-color: #829fff !important; }
        #AF_Createtask .srv-card-head { gap: 7px; font-size: 12.5px; }
        #AF_Createtask .srv-card-head::before { content: ''; width: 8px; height: 8px; border-radius: 50%; background: var(--srv-tone); }
        #AF_Createtask .srv-card-head .srv-balance { font-size: 12.5px; }
        #AF_Createtask .srv-name { margin-bottom: 6px; color: #edf2fb; font-size: 14px; font-weight: 600; line-height: 1.35; }
        #AF_Createtask .srv-person { display: flex; gap: 6px; color: #a6b4cb; font-size: 13px; line-height: 1.5; }
        #AF_Createtask .srv-person { align-items: center; gap: 8px; }
        #AF_Createtask .srv-person b { display: flex; flex: none; }
        #AF_Createtask .srv-person b.who-s { color: #34d399; }
        #AF_Createtask .srv-person b.who-t { color: #a78bfa; }
        #AF_Createtask .srv-actions { display: flex; gap: 7px; margin-top: 9px; }
        #AF_Createtask .srv-actions .glass-btn-task { min-height: 30px; padding: 0 10px; font-size: 12.5px; }
        #AF_Createtask .srv-actions .movetoservid-btn { flex: 1; opacity: 1 !important; transform: none !important; }
        #AF_Createtask .srv-actions .specomment-btn { opacity: 1 !important; transform: none !important; }
        #AF_Createtask .srv-actions .specomment-btn.is-warn { color: #fde08a; border-color: rgba(245, 158, 11, .5); }
        #AF_Createtask .srv-card.is-picked .movetoservid-btn { color: #fff; background: #4268c9; border-color: #7293ed; }
        #AF_Createtask .srv-hidden-note, #AF_Createtask .srv-empty { font-size: 13px; }
        @media (prefers-reduced-motion: reduce) { #AF_Createtask * { animation: none !important; transition: none !important; } }
    </style>
    <div class="task-layout">
        <div class="glass-panel-task chmaf-drag-handle task-main">
            <div id="create_form_header" class="chmaf-drag-handle">
                <button class="glass-btn-task task-header-btn" title="Скрыть окно" id="hideMeCreateForm" type="button">${TASK_ICON.close}</button>
                <span class="task-title">${TASK_ICON.task}Задача</span>
                <span id="statusuroka" class="status-badge-task" title="Урок по данным открытого чата">Урок: нет данных</span>
                <button class="glass-btn-task task-header-btn" title="Взять чат, который открыт сейчас" id="refreshhashcreateform" type="button">${TASK_ICON.refresh}</button>
                <button class="glass-btn-task task-header-btn" title="Очистить форму" id="clearcreateform" type="button">${TASK_ICON.broom}</button>
            </div>

            <div id="taskOtherChat" class="task-banner" hidden>
                <span>Открыт другой чат, а задача заполняется для прежнего.</span>
                <button class="glass-btn-task" id="taskSwitchChat" type="button">Перейти</button>
            </div>

            <div id="addcreateformbtns" class="task-presets">
                <button class="glass-btn-task preset-btn-critical" id="critteachertostudent" type="button" title="Критический: обратился П, связаться с У"><span class="who">${TASK_WHO.t}${TASK_WHO.to}${TASK_WHO.s}</span><span>П → У</span></button>
                <button class="glass-btn-task preset-btn-critical" id="critstudenttoteacher" type="button" title="Критический: обратился У, связаться с П"><span class="who">${TASK_WHO.s}${TASK_WHO.to}${TASK_WHO.t}</span><span>У → П</span></button>
                <button class="glass-btn-task preset-btn-critical" id="critteacherno" type="button" title="Критический: преподаватель не отвечает"><span class="who">${TASK_WHO.t}${TASK_WHO.no}</span><span>П Н.О.</span></button>
                <button class="glass-btn-task preset-btn-critical" id="critstudentno" type="button" title="Критический: ученик не отвечает"><span class="who">${TASK_WHO.s}${TASK_WHO.no}</span><span>У Н.О.</span></button>
                <button class="glass-btn-task preset-btn-high is-wide" id="highteachersc" type="button" title="Высокий: исходящие звонки КЦ ученикам">${TASK_ICON.callOut}КЦ Исход</button>
                <button class="glass-btn-task preset-btn-high is-wide" id="highteachertc" type="button" title="Высокий: Teachers Care">${TASK_ICON.teacher}Teachers Care</button>
                <button class="glass-btn-task preset-btn-high is-third" id="highsecondline" type="button" title="Высокий: 2Л, календарь У/П">${TASK_ICON.calendar}Календарь</button>
                <button class="glass-btn-task preset-btn-low is-third" id="lowkm" type="button" title="Низкий: кризис-менеджеры">${TASK_ICON.crisis}Кризис-мен.</button>
                <button class="glass-btn-task preset-btn-low is-third" id="low2lvimbug" type="button" title="Низкий: баг Vimbox на 2Л">${TASK_ICON.bug}2ЛТП</button>
            </div>

            <div id="create_form_menu" class="task-form">
                <label class="task-field">${TASK_ICON.chat}<input class="glass-input-task" disabled id="chathashlnk" placeholder="Чат не выбран" title="Чат, для которого создаётся задача" autocomplete="off"></label>

                <div class="task-prio" id="taskPrio" role="group" aria-label="Приоритет">
                    <button type="button" data-prio="low">${TASK_ICON.low}Низкий</button>
                    <button type="button" data-prio="high">${TASK_ICON.high}Высокий</button>
                    <button type="button" data-prio="highest">${TASK_ICON.highest}Критический</button>
                </div>
                <select id="priority" hidden aria-hidden="true">
                    <option disabled selected value="">Приоритет</option>
                    <option value="low">Низкий</option>
                    <option value="high">Высокий</option>
                    <option value="highest">Критический</option>
                </select>

                <label class="task-field">${TASK_ICON.team}<select class="glass-select-task" id="customerservice" aria-label="Отдел">
                    <option disabled selected value="">Выберите отдел</option>
                    <option value="tech_support_outgoing_crm2">Техподдержка 1Л CRM (исход)</option>
                    <option value="teachers_care_crm">Teachers Care</option>
                    <option value="content_management">Контент</option>
                    <option value="outgoing_calls_crm2">Исходящие звонки (КЦ исход)</option>
                    <option value="tech_support_second_line_crm2">Техподдержка 2Л CRM</option>
                    <option value="crisis_manager">Кризис менеджеры</option>
                </select></label>

                <div class="task-ids">
                    <label class="task-field">${TASK_ICON.ticket}<input class="glass-input-task" id="taskserviceid" inputmode="numeric" autocomplete="off" placeholder="ID услуги"></label>
                    <label class="task-field">${TASK_ICON.user}<input class="glass-input-task" id="taskuserid" inputmode="numeric" autocomplete="off" placeholder="ID пользователя"></label>
                    <button class="glass-btn-task search-btn" id="searchuserservices" type="button" title="Найти услуги этого пользователя">${TASK_ICON.search}</button>
                </div>

                <div id="NoteNoticeWrap" class="note-notice" style="display: none;">
                    <span class="note-notice-label">Вместе с задачей уйдёт заметка:</span>
                    <span id="NoteNoticeText" class="note-notice-text" title="Нажмите, чтобы не отправлять заметку"></span>
                </div>
                <button class="glass-btn-task preset-btn-high" style="display:none;" id="taskcreate2linecrm">Создать задачу на 2ЛТП по календарю</button>
                <textarea class="glass-textarea-task" id="taskcomment" placeholder="Комментарий к задаче" aria-label="Комментарий к задаче" autocomplete="off"></textarea>

                <div id="taskSubmitStatus" class="task-status" role="alert" style="display: none;"></div>
                <button class="glass-btn-task submit-btn" id="createtask" type="button">${TASK_ICON.send}<span>Отправить задачу</span></button>

                <div class="task-notes">
                    <span>Сразу отправить заметку в чат</span>
                    <button class="glass-btn-task" id="studcontact" type="button" title="Заметка: обратился П, связаться с У"><span class="who">${TASK_WHO.t}${TASK_WHO.to}${TASK_WHO.s}</span></button>
                    <button class="glass-btn-task" id="teachcontact" type="button" title="Заметка: обратился У, связаться с П"><span class="who">${TASK_WHO.s}${TASK_WHO.to}${TASK_WHO.t}</span></button>
                    <button class="glass-btn-task" id="nrteacher" type="button" title="Заметка: крит, П не отвечает"><span class="who">${TASK_WHO.t}</span>Н.О.</button>
                    <button class="glass-btn-task" id="nrstudent" type="button" title="Заметка: крит, У не отвечает"><span class="who">${TASK_WHO.s}</span>Н.О.</button>
                </div>
            </div>
        </div>

        <div id="servicehelper" class="glass-panel-task srvhhelpnomove">
            <div class="task-ids">
                <label class="task-field">${TASK_ICON.user}<input class="glass-input-task" id="useriddata" inputmode="numeric" autocomplete="off" placeholder="ID ученика"></label>
                <button class="glass-btn-task search-btn" id="getuserservices" type="button" title="Найти услуги">${TASK_ICON.search}</button>
            </div>
            <div id="noCallWrap" class="task-call" data-state="idle">
                <span id="noCallIcon"></span>
                <span id="noCallLabel"></span>
            </div>
            <div id="serviceinf" class="task-services"></div>
            <div id="serviceComplinf"></div>
        </div>
    </div>`;

var win_speccommwindow = `
    ${glassStylesTask}
    <style>
        .spec-comm-header {
            position: relative;
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 12px;
            padding-bottom: 10px;
            border-bottom: 1px solid rgba(66, 104, 201, .15);
            cursor: grab;
        }
        .spec-comm-title { color: #fefefe; font-size: 14px; font-weight: 700; }
        #AF_SpecCommWindow .spec-comm-close { width: 34px; padding: 0 !important; font-size: 14px; }
        #AF_SpecCommWindow #hideMeSpecComm { color: #ffb0be; background: rgba(255, 116, 140, .08); border-color: rgba(255, 116, 140, .3); }
        #AF_SpecCommWindow #hideMeSpecComm:hover { background: rgba(255, 116, 140, .16); border-color: rgba(255, 116, 140, .55); }
        .spec-comm-content {
            max-height: 320px;
            padding: 10px 12px;
            overflow-y: auto;
            font-size: 13px;
            line-height: 1.6;
            word-wrap: break-word;
            background: #0d1625;
            border: 1px solid #344258;
            border-radius: 10px;
        }
    </style>
    <div class="glass-panel-task" style="width: 360px;">
        <div class="spec-comm-header chmaf-drag-handle">
            <button title="Скрыть окно" id="hideMeSpecComm" class="glass-btn-task spec-comm-close">✕</button>
            <span class="spec-comm-title">Спец. комментарий</span>
        </div>
        <div id="speccommtext" class="spec-comm-content"></div>
    </div>`;

// Глобальные переменные
var NoteFlag = 0;
var NoteText = '';
var srvcont = null;

// Инициализация окон (внешняя функция createWindow из utils.js)
createWindow('AF_Createtask', 'winTopTaskCreate', 'winLeftTaskCreate', win_taskform);
createWindow('AF_SpecCommWindow', 'winTopSpecCommWindow', 'winLeftSpecCommWindow', win_speccommwindow);

// Обработчики двойного клика для скрытия
document.getElementById('AF_SpecCommWindow').ondblclick = (a) => {
    if (checkelementtype(a) && localStorage.getItem('dblhidewindow') == '0') document.getElementById('hideMeSpecComm').click();
};
document.getElementById('AF_Createtask').ondblclick = (a) => {
    if (checkelementtype(a) && localStorage.getItem('dblhidewindow') == '0') document.getElementById('hideMeCreateForm').click();
};

document.getElementById('hideMeSpecComm').onclick = () => {
    document.getElementById('AF_SpecCommWindow').style.display = 'none';
    document.getElementById('speccommtext').innerHTML = '';
};

function handleSpecCommentClick(text) {
    const box = document.getElementById('speccommtext');
    box.style.whiteSpace = 'pre-wrap';
    box.innerHTML = text;
    document.getElementById('AF_SpecCommWindow').style.display = '';
}

// Защита от ввода не-цифр (твоя функция onlyNumber)
['taskserviceid', 'taskuserid', 'useriddata'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', (e) => onlyNumber(e.target));
});
// Утилита для выполнения API запросов с Promise (избавляет от вложенностей)
const sendBgRequest = async (url, options = { method: 'GET' }) => {
    const response = await chmafBgOk({ action: 'getFetchRequest', fetchURL: url, requestOptions: options }, 20_000);
    try {
        return JSON.parse(response.fetchansver);
    } catch (e) {
        throw new Error('Некорректный JSON в ответе: ' + e.message);
    }
};

// ============================================================
// ЗАЩИТА ДАННЫХ ФОРМЫ ЗАДАЧИ
// Черновики в localStorage (по хешу чата) + санитизация полей.
// Цель: при любом сбое отправки оператор ничего не набирает заново.
// ============================================================
const TASK_DRAFT_KEY = 'AF_taskDrafts';
const TASK_SUBMIT_TIMEOUT_MS = 30000;

// Экранирование для вставки в innerHTML (тексты ошибок от сервера)
const taskEsc = chmafEsc;

/**
 * Чистит текст от символов, которые невидимы оператору, но ломают
 * JSON-парсеры/бэкенды: CR/CRLF, zero-width (U+200B–D), BOM (U+FEFF),
 * Line/Paragraph Separator (U+2028/U+2029).
 * Кавычки, бэкслеши, эмодзи и переносы строк безопасны — их экранирует JSON.stringify.
 */
function sanitizeTaskText(str) {
    return String(str ?? '')
        .replace(/\r\n?/g, '\n')
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\u2028|\u2029/g, '\n');
}

function loadTaskDrafts() {
    return readJsonLocal(TASK_DRAFT_KEY, {});
}

/** Сохраняет текущее состояние формы в черновик, привязанный к хешу чата.
 *  Если хеш ещё не подхватился (форму открыли раньше чата) — сохраняем
 *  под служебным ключом __nochat__, чтобы текст не терялся в любом случае. */
function saveTaskDraft() {
    const conversid = (document.getElementById('chathashlnk')?.value || '').trim();
    const draftKey = conversid || '__nochat__';

    const val = (id) => (document.getElementById(id)?.value || '');
    const draft = {
        priority: val('priority'),
        cs: val('customerservice'),
        serviceId: val('taskserviceid'),
        userId: val('taskuserid'),
        comment: val('taskcomment'),
        userSearchId: val('useriddata'),
        noteFlag: NoteFlag,
        noteText: NoteText,
        ts: Date.now()
    };

    const drafts = loadTaskDrafts();
    const isEmpty = !draft.priority && !draft.cs && !draft.serviceId && !draft.userId
        && !draft.comment.trim() && !draft.userSearchId && draft.noteFlag !== 1;
    if (isEmpty) delete drafts[draftKey];
    else drafts[draftKey] = draft;

    // Храним не более 10 самых свежих черновиков
    const keys = Object.keys(drafts).sort((a, b) => (drafts[b]?.ts || 0) - (drafts[a]?.ts || 0));
    while (keys.length > 10) delete drafts[keys.pop()];

    try {
        localStorage.setItem(TASK_DRAFT_KEY, JSON.stringify(drafts));
    } catch (_) { /* переполнение квоты localStorage — не критично */ }
}

function clearTaskDraft(conversid) {
    if (!conversid) return;
    const drafts = loadTaskDrafts();
    if (!drafts[conversid]) return;
    delete drafts[conversid];
    try {
        localStorage.setItem(TASK_DRAFT_KEY, JSON.stringify(drafts));
    } catch (_) { }
}

/** Восстанавливает поля формы из черновика этого же чата. true — если восстановлено */
function restoreTaskDraft(conversid) {
    if (!conversid) return false;
    const draft = loadTaskDrafts()[conversid];
    if (!draft) return false;

    const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el && v != null && v !== '') el.value = v;
    };
    setVal('priority', draft.priority);
    setVal('customerservice', draft.cs);
    setVal('taskserviceid', draft.serviceId);
    setVal('taskuserid', draft.userId);
    setVal('taskcomment', draft.comment);
    setVal('useriddata', draft.userSearchId);

    if (draft.noteFlag === 1 && draft.noteText) {
        NoteFlag = 1;
        NoteText = draft.noteText;
        document.getElementById('NoteNoticeText').innerText = NoteText;
        document.getElementById('NoteNoticeWrap').style.display = 'block';
    }
    return true;
}

/** Ручное восстановление черновика из консоли (F12):
 *  afRestoreDraft()            — показать таблицу всех черновиков;
 *  afRestoreDraft('<хеш чата>')— залить черновик в открытую форму задачи;
 *  afRestoreDraft('__nochat__')— залить последний черновик, набранный без хеша. */
window.afRestoreDraft = (hash) => {
    const drafts = loadTaskDrafts();
    if (!hash) {
        console.table(Object.entries(drafts).map(([k, v]) => ({
            key: k, приоритет: v.priority, отдел: v.cs,
            услуга: v.serviceId, юзер: v.userId,
            обновлён: v.ts ? new Date(v.ts).toLocaleTimeString('ru-RU') : '?',
            коммент: (v.comment || '').slice(0, 60)
        })));
        return;
    }
    const d = drafts[hash];
    if (!d) { console.warn('[ChMAF] Черновик не найден:', hash); return; }

    const setVal = (id, v) => {
        const el = document.getElementById(id);
        if (el && v != null && v !== '') el.value = v;
    };
    setVal('priority', d.priority);
    setVal('customerservice', d.cs);
    setVal('taskserviceid', d.serviceId);
    setVal('taskuserid', d.userId);
    setVal('taskcomment', d.comment);
    setVal('useriddata', d.userSearchId);
    setVal('chathashlnk', hash !== '__nochat__' ? hash : null);

    if (d.noteFlag === 1 && d.noteText) {
        NoteFlag = 1;
        NoteText = d.noteText;
        const noteEl = document.getElementById('NoteNoticeText');
        if (noteEl) noteEl.innerText = NoteText;
        const wrapEl = document.getElementById('NoteNoticeWrap');
        if (wrapEl) wrapEl.style.display = 'block';
    }
    saveTaskDraft();
    console.log('[ChMAF] Черновик восстановлен в форму задачи');
};

/** Достаёт человекочитаемый текст ошибки из тела ответа AutoFAQ (если есть) */
function extractServerError(body) {
    if (!body || typeof body !== 'object') return null;
    let msg = null;
    if (typeof body.errorMessage === 'string' && body.errorMessage) msg = body.errorMessage;
    else if (typeof body.error === 'string' && body.error) msg = body.error;
    else if (body.error && typeof body.error === 'object') msg = JSON.stringify(body.error);
    else if (body.status === 'error' && body.message) msg = String(body.message);
    else if (body.success === false && body.message) msg = String(body.message);
    else if (body.errors) {
        if (typeof body.errors === 'string' && body.errors) msg = body.errors;
        else if (typeof body.errors === 'object') {
            const first = Object.values(body.errors)[0];
            if (first) msg = Array.isArray(first) ? String(first[0]) : String(first);
        }
    }
    return msg ? String(msg).slice(0, 160) : null;
}

/** Понятное оператору описание того, почему задача не ушла */
function describeSubmitError(result) {
    if (result.error === 'csrf') return 'Нет токена AutoFAQ. Обновите страницу (F5), поля сохранятся';
    if (result.error === 'timeout') return `AutoFAQ не ответил за ${TASK_SUBMIT_TIMEOUT_MS / 1000} секунд. Задача могла создаться: проверьте в чате, прежде чем повторять, чтобы не было дубля`;
    if (result.error === 'no-conversation') return 'Не выбран чат. Откройте чат и нажмите «Обновить» в шапке формы';
    if (result.status === 401 || result.status === 403) return `Сессия устарела (${result.status}). Обновите страницу (F5), поля сохранятся`;
    if (result.status === 429) return 'Слишком много запросов (429). Подождите немного и повторите, поля сохранены';
    if (result.status >= 500) return `AutoFAQ ответил ошибкой (${result.status}). Задача могла создаться: проверьте в чате, прежде чем повторять, чтобы не было дубля. Поля сохранены`;
    if (result.status) return `Сервер отклонил форму (${result.status})${result.serverError ? ': ' + result.serverError : ''}`+'. Поля сохранены, исправьте и повторите';
    return 'Связь с AutoFAQ прервалась. Задача могла создаться: проверьте в чате, прежде чем повторять, чтобы не было дубля. Поля сохранены';
}

// === НАБЛЮДАТЕЛЬ: полностью скрываем нативное окно "Создать задачу" внутри iframe ===
//
// Почему окно раньше «мигало» примерно на секунду:
//  1) скрытие шло через setTimeout(50 мс) — браузер успевал нарисовать модалку;
//  2) наблюдатель цеплялся к документу iframe один раз. Когда iframe перезагружался
//     (или первым находился не тот iframe), наблюдатель оставался на старом документе,
//     и модалку ловила только страховочная проверка раз в 1000 мс — отсюда «секунда».
// Теперь: скрываем синхронно прямо в колбэке MutationObserver (он выполняется ДО
// отрисовки кадра), а сторожевая проверка раз в секунду переподключает наблюдатель,
// если документ iframe сменился.

const TASK_MODAL_TITLE = 'Создать задачу';
const TASK_MODAL_SELECTOR = '[role="dialog"], .mantine-Modal-root, .mantine-Modal-content, .mantine-Modal-inner, [class*="Modal_"]';
const TASK_HIDDEN_ATTR = 'data-af-hidden-task';

let _nativeModalObserver = null;
let _observedDoc = null;
let _suppressTimer = null;
let _lastModalState = null; // 'hidden' — что-то скрыто нами и может потребовать восстановления

function isHideTaskSettingOn() {
    return localStorage.getItem('hideTaskWindow') === '1';
}

/** Документ iframe нового интерфейса AutoFAQ (а не первого попавшегося iframe на странице) */
function getTaskIframeDoc() {
    const preferred = document.querySelector('iframe[class^="NEW_FRONTEND"]');
    const frames = preferred ? [preferred] : Array.from(document.querySelectorAll('iframe'));
    for (const frame of frames) {
        try {
            const doc = frame.contentDocument;
            if (doc?.documentElement) return doc;
        } catch (_) { /* чужой origin — пропускаем */ }
    }
    return null;
}

function hideTaskEl(el) {
    // Уже скрыт нами — не трогаем повторно: лишняя запись style породила бы
    // новую мутацию и бесконечный цикл наблюдателя.
    if (!el || el.hasAttribute(TASK_HIDDEN_ATTR)) return;
    el.style.setProperty('display', 'none', 'important');
    el.style.setProperty('visibility', 'hidden', 'important');
    el.style.setProperty('pointer-events', 'none', 'important');
    el.setAttribute(TASK_HIDDEN_ATTR, '1');
}

function unhideTaskEl(el) {
    el.style.removeProperty('display');
    el.style.removeProperty('visibility');
    el.style.removeProperty('pointer-events');
    el.removeAttribute(TASK_HIDDEN_ATTR);
}

function findOverlayFor(iframeDoc, modalRoot) {
    return modalRoot?.querySelector('.mantine-Overlay-root, [class*="Overlay_"], .mantine-Modal-overlay')
        || iframeDoc.querySelector('.mantine-Overlay-root, [class*="Overlay_"], .mantine-Modal-overlay');
}

function unlockIframeScroll(iframeDoc) {
    if (iframeDoc.body) {
        iframeDoc.body.style.overflow = '';
        iframeDoc.body.style.paddingRight = ''; // компенсация скроллбара от Mantine
    }
    if (iframeDoc.documentElement) iframeDoc.documentElement.style.overflow = '';
}

/** Синхронно находит и прячет модалку «Создать задачу». true — если что-то скрыто */
function suppressNativeTaskModalNow(iframeDoc) {
    if (!iframeDoc) return false;

    if (!isHideTaskSettingOn()) {
        restoreNativeTaskModal(iframeDoc);
        return false;
    }
    if (!location.href.includes('skyeng.autofaq.ai/tickets/assigned')) return false;

    // === Способ 1: Mantine (role="dialog") ===
    for (const dialog of iframeDoc.querySelectorAll('[role="dialog"]')) {
        if (dialog.closest(`[${TASK_HIDDEN_ATTR}]`)) continue;

        const title = dialog.querySelector('.mantine-Modal-title, [id$="-title"], .mantine-Text-root');
        if (!title || title.textContent.trim() !== TASK_MODAL_TITLE) continue;

        const modalRoot = dialog.closest('.mantine-Modal-root')
            || dialog.closest('[class*="Modal_"]')
            || dialog.parentElement?.parentElement;

        hideTaskEl(modalRoot || dialog);
        hideTaskEl(findOverlayFor(iframeDoc, modalRoot));
        unlockIframeScroll(iframeDoc);

        // Mantine вешает aria-hidden на основной контент, пока модалка открыта
        iframeDoc.querySelector('[aria-hidden="true"]:not([role="dialog"])')?.removeAttribute('aria-hidden');

        _lastModalState = 'hidden';
        return true;
    }

    // === Способ 2: запасной — по тексту заголовка (если Mantine обновился) ===
    const snapshot = iframeDoc.evaluate(
        `//*[not(*) and normalize-space(.)='${TASK_MODAL_TITLE}']`,
        iframeDoc, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null
    );
    for (let i = 0; i < snapshot.snapshotLength; i++) {
        const el = snapshot.snapshotItem(i);
        // Надпись на кнопке «Создать задачу» — не модалка, её не трогаем
        if (el.closest('button, a, [role="button"]')) continue;
        if (el.closest(`[${TASK_HIDDEN_ATTR}]`)) continue;

        const modal = el.closest('[role="dialog"]')
            || el.closest('.mantine-Modal-modal')
            || el.closest('.mantine-Paper-root')
            || el.closest('[class*="Modal_"]');
        if (!modal) continue;

        const parent = modal.parentElement;
        const overlay = parent?.querySelector('.mantine-Overlay-root, [class*="Overlay_"]');

        hideTaskEl(modal);
        hideTaskEl(overlay);
        unlockIframeScroll(iframeDoc);

        _lastModalState = 'hidden';
        return true;
    }

    return false;
}

/** Отложенная (страховочная) проверка — для интервала и ручных вызовов */
function suppressNativeTaskModal() {
    clearTimeout(_suppressTimer);
    _suppressTimer = setTimeout(() => suppressNativeTaskModalNow(getTaskIframeDoc()), 0);
}

/** Возвращает всё, что мы скрыли (когда настройку hideTaskWindow выключили) */
function restoreNativeTaskModal(iframeDoc = getTaskIframeDoc()) {
    if (_lastModalState !== 'hidden' || !iframeDoc) return;
    iframeDoc.querySelectorAll(`[${TASK_HIDDEN_ATTR}]`).forEach(unhideTaskEl);
    _lastModalState = 'visible';
}

/** Затрагивает ли пачка мутаций модальные окна */
function mutationsTouchModal(mutations) {
    for (const m of mutations) {
        if (m.type === 'childList') {
            for (const node of m.addedNodes) {
                const el = node.nodeType === 1 ? node : node.parentElement;
                if (!el) continue;
                if (el.closest?.(TASK_MODAL_SELECTOR) || el.querySelector?.(TASK_MODAL_SELECTOR)) return true;
            }
        } else if (m.target?.nodeType === 1 && m.target.closest?.(TASK_MODAL_SELECTOR)) {
            return true;
        }
    }
    return false;
}

/** Подключает наблюдатель к ТЕКУЩЕМУ документу iframe; переподключает, если документ сменился */
function ensureNativeModalObserver() {
    const doc = getTaskIframeDoc();
    if (!doc) return;
    if (doc === _observedDoc && _nativeModalObserver) return;

    _nativeModalObserver?.disconnect();
    _observedDoc = doc;

    _nativeModalObserver = new MutationObserver((mutations) => {
        if (!isHideTaskSettingOn()) return;
        // Синхронно: колбэк наблюдателя выполняется до отрисовки кадра,
        // поэтому модалка скрывается раньше, чем пользователь её увидит.
        if (mutationsTouchModal(mutations)) suppressNativeTaskModalNow(doc);
    });

    // documentElement, а не body: React/Mantine может пересоздать body
    _nativeModalObserver.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'class', 'role', 'data-opened', 'data-mounted']
    });

    suppressNativeTaskModalNow(doc);
    console.log('[AF] Modal observer attached to iframe');
}

// Совместимость со старым именем
function initNativeModalObserver() {
    ensureNativeModalObserver();
}

// === ЗАПУСК ===
initNativeModalObserver();

// Сторож: раз в секунду проверяем, что наблюдатель висит на актуальном документе
// iframe (после перезагрузки iframe старый наблюдатель «глохнет»), и подстраховываемся.
const nativeModalWatchdogId = setInterval(() => {
    ensureNativeModalObserver();
    suppressNativeTaskModal();
}, 1000);
// Регистрируем в общем реестре очистки (utils.js), если он доступен; иначе таймер живёт как раньше
if (typeof window.cleanupRegistry?.registerInterval === 'function') {
    window.cleanupRegistry.registerInterval(nativeModalWatchdogId);
}

// ============================================================
// ФОРМА ЗАДАЧИ
// Обработчики вешаются один раз при загрузке, а не при каждом открытии окна:
// раньше до ответа backend.skyeng.ru (до 20 секунд) кнопки формы не работали.
// ============================================================
(() => {
    const $ = (id) => document.getElementById(id);
    const FIELDS = ['priority', 'customerservice', 'taskserviceid', 'taskuserid', 'taskcomment', 'useriddata'];
    const el = {
        win: $('AF_Createtask'), layout: $('AF_Createtask').querySelector('.task-layout'),
        hash: $('chathashlnk'), prio: $('priority'), dept: $('customerservice'), service: $('taskserviceid'),
        user: $('taskuserid'), comment: $('taskcomment'), status: $('taskSubmitStatus'), submit: $('createtask'),
        find: $('useriddata'), list: $('serviceinf'), kits: $('serviceComplinf'), lesson: $('statusuroka'), banner: $('taskOtherChat')
    };

    const form = {
        nativeChat: '',     // чат, для которого в AutoFAQ открыта форма задачи
        hasUserType: null,  // есть ли в чате поле userType; запоминаем, пока чат открыт
        sending: false,
        search: 0,          // номер последнего поиска услуг: опоздавшие ответы не показываем
        preset: '',
        config: null
    };

    const toast = (text, type = 'message') => typeof createAndShowButton === 'function' && createAndShowButton(text, type);
    const isOpen = () => el.win.style.display !== 'none';
    const hasContent = () => FIELDS.some((id) => $(id).value.trim()) || NoteFlag === 1;

    // ---------- Пресеты ----------
    // student: откуда брать ID ученика ('nextClass-studentId' — обратился П, 'id' — обратился сам У)
    const PRESETS = {
        critteachertostudent: { prio: 'highest', dept: 'tech_support_outgoing_crm2', note: 'Обратился П. Связаться с У.', text: '✅ Проверил связь с П, все ок, свяжитесь с У! КРИТ', service: true, student: 'nextClass-studentId', check: true },
        critstudenttoteacher: { prio: 'highest', dept: 'tech_support_outgoing_crm2', note: 'Обратился У. Связаться с П.', text: '✅Проверил связь с У, все ок, свяжитесь с П! КРИТ', service: true, student: 'id', check: true },
        critteacherno: { prio: 'highest', dept: 'tech_support_outgoing_crm2', note: '🔴 Крит Н.О. П', text: '⚠️ Неполадка со стороны П. в чате н.о. Пожалуйста, свяжитесь с П КРИТ', service: true, student: 'nextClass-studentId', check: true },
        critstudentno: { prio: 'highest', dept: 'tech_support_outgoing_crm2', note: '🔴 Крит Н.О. У', text: '⚠️ Неполадка со стороны У. в чате н.о. Пожалуйста, свяжитесь с У КРИТ', service: true, student: 'id', check: true },
        highsecondline: { prio: 'high', dept: 'tech_support_second_line_crm2', text: 'Дата и время календаря:\nПриоритетный способ связи:\nОписание неполадки:\nЧто было сделано:', student: 'id' },
        highteachertc: { prio: 'high', dept: 'teachers_care_crm', student: 'id' },
        highteachersc: { prio: 'high', dept: 'outgoing_calls_crm2', student: 'id' },
        lowkm: { prio: 'low', dept: 'crisis_manager', service: true, student: 'id' },
        low2lvimbug: { prio: 'low', dept: 'tech_support_second_line_crm2', text: 'Краткое описание:\nШаги воспроизведения:\nОП:\nФП:\nСсылки на скриншоты:\nНужна ли ОС:', student: 'id' }
    };

    /** Текст пресета в комментарии: нетронутый текст прежнего пресета заменяем, набранное оператором не трогаем. */
    function presetComment(current, text) {
        let value = current;
        for (const { text: old } of Object.values(PRESETS)) {
            if (old && old !== text && value.includes(old)) value = value.replace(old, '').replace(/\n{2,}/g, '\n').trim();
        }
        if (!text || value.includes(text.split('\n')[0])) return value;
        return value ? `${value}\n${text}` : text;
    }

    function applyPreset(key) {
        if (form.sending) return;

        // ID берутся из открытого чата — значит, и задача должна быть для него
        const current = getChatId();
        if (current && current !== el.hash.value) {
            const had = Boolean(el.hash.value) && hasContent();
            switchChat(current);
            if (had) toast('Форма переключена на открытый чат. Прежняя сохранена в черновике того чата');
        }

        const preset = PRESETS[key];
        el.prio.value = preset.prio;
        el.dept.value = preset.dept;
        el.user.value = SearchinAFnewUI(preset.student) || '';
        el.service.value = preset.service ? SearchinAFnewUI('nextClass-educationServiceId') || '' : '';
        el.comment.value = presetComment(el.comment.value, preset.text);
        form.preset = key;

        if (preset.note) setNote(preset.note);
        else clearNote();

        clearErrors();
        saveTaskDraft();
        syncForm();

        if (preset.check) {
            if (/^\d+$/.test(el.user.value)) {
                el.find.value = el.user.value;
                saveTaskDraft();
                findServices();
            } else {
                resetServices('ID ученика в чате не нашёлся. Введите его выше и нажмите поиск.');
            }
        }
    }

    // ---------- Заметка вместе с задачей ----------
    function setNote(text) {
        NoteFlag = 1;
        NoteText = text;
        $('NoteNoticeText').innerText = text;
        $('NoteNoticeWrap').style.display = 'block';
        saveTaskDraft();
    }
    function clearNote() {
        NoteFlag = 0;
        NoteText = '';
        $('NoteNoticeText').innerText = '';
        $('NoteNoticeWrap').style.display = 'none';
        saveTaskDraft();
    }

    // ---------- Вид формы ----------
    // ID услуги обязателен для кризис-менеджеров и для критических задач на 1Л
    const serviceRequired = () => el.dept.value === 'crisis_manager' ||
        (el.dept.value === 'tech_support_outgoing_crm2' && el.prio.value === 'highest');

    function syncForm() {
        for (const button of $('taskPrio').children) {
            button.setAttribute('aria-pressed', String(button.dataset.prio === el.prio.value));
        }
        const preset = PRESETS[form.preset];
        if (preset && (preset.prio !== el.prio.value || preset.dept !== el.dept.value)) form.preset = '';
        for (const key of Object.keys(PRESETS)) $(key).classList.toggle('is-active', key === form.preset);

        el.service.placeholder = serviceRequired() ? 'ID услуги, нужен' : 'ID услуги';
        for (const card of el.list.querySelectorAll('.srv-card')) {
            const picked = card.dataset.id === el.service.value;
            card.classList.toggle('is-picked', picked);
            card.querySelector('.movetoservid-btn').innerHTML = picked ? `${TASK_ICON.check}Выбрана` : `${TASK_ICON.take}В задачу`;
        }
    }

    function clearErrors() {
        el.win.querySelectorAll('.is-missing').forEach((node) => node.classList.remove('is-missing'));
        el.status.style.display = 'none';
        el.submit.querySelector('span').textContent = 'Отправить задачу';
    }

    function clearFields() {
        el.hash.value = ''; // первым: пустая форма не должна затереть черновик своего чата
        for (const id of FIELDS) $(id).value = '';
        form.preset = '';
        clearNote();
        clearErrors();
        resetServices();
        syncForm();
    }

    // ---------- Чат формы ----------
    function openNative(chatId) {
        form.nativeChat = chatId;
        sendAutofaqAction(chatId, [{ name: 'buttonId', isFile: false, value: 'b49609f3-9ff7-4ba5-a8a8-f2cef770bf19' }], true);
    }
    function closeNative() {
        if (form.nativeChat) sendAutofaqAction(form.nativeChat);
        form.nativeChat = '';
    }

    /**
     * Переводит форму на другой чат. Поля прежнего уходят в его черновик, у нового восстанавливаются свои.
     * Раньше менялся только хеш: ID ученика и комментарий из прошлого чата оставались в задаче для нового.
     */
    function switchChat(chatId) {
        const previous = el.hash.value.trim();
        if (!chatId || chatId === previous) return;

        const typedWithoutChat = !previous && hasContent();
        if (previous) {
            saveTaskDraft();
            clearFields();
        }
        closeNative();

        form.hasUserType = null;
        el.hash.value = chatId;

        if (typedWithoutChat) {
            // Форму начали заполнять до выбора чата — текст остаётся и закрепляется за этим чатом
            clearTaskDraft('__nochat__');
            saveTaskDraft();
        } else if (restoreTaskDraft(chatId)) {
            toast('Черновик этой задачи восстановлен');
        }

        openNative(chatId);
        syncForm();
        watch();
    }

    /** Раз в 2 секунды, пока окно открыто: идёт ли урок и не открыт ли другой чат. */
    function watch() {
        if (!isOpen()) return;
        const current = getChatId();
        const same = !current || current === el.hash.value;

        el.banner.hidden = same || !el.hash.value;
        if (current && same) form.hasUserType = Boolean(SearchinAFnewUI('userType'));
        if (current && !el.hash.value && !form.sending) switchChat(current);

        const lesson = String(SearchinAFnewUI('nextClass-statusHTML') || '').toLowerCase().replace(/ё/g, 'е');
        // «не идет» тоже содержит «идет», поэтому отрицание проверяем первым
        const state = !lesson ? '' : lesson.includes('идет') && !/не\s+идет/.test(lesson) ? 'on' : 'off';
        el.lesson.dataset.state = state;
        el.lesson.textContent = { '': 'Урок: нет данных', on: 'Урок идёт', off: 'Урок не идёт' }[state];

        placeHelper();
        syncForm();
    }

    /** Панель услуг слева, а если там не помещается — справа. */
    function placeHelper() {
        const box = el.layout.getBoundingClientRect();
        el.layout.classList.toggle('is-right', box.left < 334 && innerWidth - box.right > box.left);
    }

    // В списке отделов SVG невозможен: эмодзи добавляем прямо в название
    function syncDeptEmoji() {
        const on = localStorage.getItem('newIconsTask') === '0';
        for (const option of $('customerservice').options) {
            option.dataset.name ??= option.textContent;
            const emoji = on ? TASK_DEPT_EMOJI[option.value] : '';
            option.textContent = emoji ? `${emoji} ${option.dataset.name}` : option.dataset.name;
        }
    }
    window.addEventListener('chmaf:icons-mode', syncDeptEmoji);
    syncDeptEmoji();

    // ---------- Услуги ученика ----------
    function setCallState(state) {
        const icon = { idle: 'phone', load: 'loader', yes: 'phone', no: 'phoneOff', error: 'phone' }[state];
        $('noCallWrap').dataset.state = state;
        $('noCallIcon').innerHTML = TASK_ICON[icon];
        $('noCallIcon').classList.toggle('task-spin', state === 'load');
        $('noCallLabel').textContent = {
            idle: 'Можно ли звонить, покажет поиск',
            load: 'Проверяем, можно ли звонить',
            yes: 'Можно звонить ученику',
            no: 'Не звонить ученику',
            error: 'Не удалось узнать, можно ли звонить'
        }[state];
    }
    window.setNoCallState = (forbidden) => setCallState(forbidden ? 'no' : 'yes');

    const emptyNote = (text) => `<div class="srv-empty">${taskEsc(text)}</div>`;

    /** Чужие услуги и «можно звонить» от прошлого ученика оставаться не должны. */
    function resetServices(text = '') {
        form.search++;
        el.list.innerHTML = text ? emptyNote(text) : '';
        el.kits.innerHTML = '';
        setCallState('idle');
    }

    function loadConfig() {
        form.config ??= sendBgRequest('https://backend.skyeng.ru/api/products/configurations/')
            .then((data) => (srvcont = data))
            .catch((error) => {
                console.error('Ошибка загрузки конфигураций:', error);
                form.config = null; // попробуем ещё раз при следующем поиске
            });
        return form.config;
    }

    const personText = (person) => {
        const { id = '', name = '', surname = '' } = person?.general || {};
        return [id, name, surname].filter(Boolean).join(' ');
    };

    async function findServices() {
        const studentId = el.find.value.trim();
        if (!studentId) { el.find.focus(); return; }

        const search = ++form.search;
        const cmplData = $('cmplData'); // таблицы комплектаций живут в окне AF_Complectations (Userinfo.js)

        setCallState('load');
        el.list.innerHTML = emptyNote('Ищем услуги…');
        el.kits.innerHTML = '';
        if (cmplData) cmplData.innerHTML = '';

        const base = 'https://backend.skyeng.ru/api';
        const person = sendBgRequest(`${base}/persons/${studentId}`);

        // Можно ли звонить, показываем сразу и отдельно: сбой этой проверки не прячет услуги
        person.then(
            (data) => { if (search === form.search) setCallState(!data?.data ? 'error' : data.data.isForbiddenToCall ? 'no' : 'yes'); },
            () => { if (search === form.search) setCallState('error'); }
        );

        const [services, kits] = await Promise.allSettled([
            sendBgRequest(`${base}/persons/${studentId}/education-services/`),
            sendBgRequest(`${base}/v1/students/${studentId}/education-service-kits/`),
            loadConfig()
        ]);
        if (search !== form.search) return; // уже ищут другого ученика

        el.list.innerHTML = '';
        let lost = 0;
        let shown = 0;

        // Потерянные услуги (stage === 'lost') не показываем: задачи ставим только по живым
        for (const service of services.value?.data || []) {
            if (service.incorrectnessReason != null) continue;
            if (service.stage === 'lost') { lost++; continue; }
            el.list.append(serviceCard(service, studentId));
            shown++;
        }

        const kitResult = renderKits(kits.value?.data || [], cmplData, studentId);
        lost += kitResult.lost;

        const failed = [services, kits].find((item) => item.status === 'rejected');
        if (failed) {
            el.list.insertAdjacentHTML('beforeend', emptyNote(`${services.status === 'rejected' ? 'Услуги' : 'Комплектации'} не загрузились: ${failed.reason?.message || 'ошибка'}`));
        } else if (!shown && !kitResult.shown) {
            el.list.insertAdjacentHTML('beforeend', emptyNote(lost ? 'Живых услуг нет, есть только потерянные.' : 'Услуг не найдено.'));
        }
        if (lost) {
            el.list.insertAdjacentHTML('beforeend',
                `<div class="srv-hidden-note" title="Задачи ставим только по живым услугам">Скрыто потерянных: ${lost}</div>`);
        }
        syncForm();
    }

    function pickService(id, studentId) {
        el.service.value = id;
        el.service.classList.remove('is-missing');
        if (!el.user.value) el.user.value = studentId;
        saveTaskDraft();
        syncForm();
    }

    function serviceCard(service, studentId) {
        const config = srvcont?.data?.find((item) => item.serviceTypeKey === service.serviceTypeKey);
        const trial = ['after_trial', 'before_call'].includes(service.stage);

        const card = document.createElement('div');
        card.className = 'glass-panel-task srvhhelpnomove outservfield-item srv-card';
        card.dataset.id = String(service.id);
        card.style.setProperty('--srv-tone', trial ? '#fdba74' : '#86efac');
        card.innerHTML = `
            <div class="srv-card-head">${trial ? 'Этап ВУ' : 'Регулярные занятия'}<span class="srv-balance">Баланс ${taskEsc(service.balance ?? 0)}</span></div>
            <div class="srv-name">${taskEsc(service.id)} · ${taskEsc(config?.shortTitle || service.serviceTypeKey || 'Услуга')}</div>
            <div class="srv-person" title="Ученик"><b class="who-s">${TASK_ICON.student}</b><span>${taskEsc(personText(service.student) || '—')}</span></div>
            <div class="srv-person" title="Преподаватель"><b class="who-t">${TASK_ICON.teacher}</b><span>${taskEsc(personText(service.teacher) || '—')}</span></div>
            <div class="srv-actions">
                <button type="button" class="glass-btn-task movetoservid-btn">В задачу</button>
                <button type="button" class="glass-btn-task specomment-btn" data-id="${taskEsc(service.id)}" title="Спец. комментарий по услуге">${TASK_ICON.chat}Комментарий</button>
            </div>`;
        card.querySelector('.movetoservid-btn').onclick = () => pickService(String(service.id), studentId);
        card.querySelector('.specomment-btn').onclick = (event) => showSpecComment(event.currentTarget, studentId, service.id);
        return card;
    }

    async function showSpecComment(button, studentId, serviceId) {
        const cell = button.matches('td');
        const label = (text) => { if (cell) button.textContent = text; else button.textContent = text; };
        try {
            const data = await sendBgRequest(`https://backend.skyeng.ru/api/students/${studentId}/education-services/${serviceId}/general/`);
            const note = data?.data?.operatorNote;
            if (!note) {
                label(cell ? 'нет' : 'Комментария нет');
                return;
            }
            // Экранируем ровно один раз; переносы строк показывает white-space: pre-wrap у окна
            const aboutCalls = note.toLowerCase().includes('звон');
            button.classList.toggle('is-warn', aboutCalls);
            if (aboutCalls) button.title = 'В комментарии есть про звонки';
            handleSpecCommentClick(aboutCalls ? highlightSearchText(note, 'звон') : chmafEsc(note));
        } catch (error) {
            console.error('Спец. комментарий:', error);
            label(cell ? 'сбой' : 'Не загрузился');
        }
    }

    function renderKits(kits, cmplData, studentId) {
        let lost = 0;
        const live = kits.filter((kit) => {
            if (kit.incorrectnessReason != null) return false;
            if (kit.stage === 'lost') { lost++; return false; }
            return true;
        });
        if (!live.length) return { lost, shown: 0 };

        el.kits.innerHTML = `<button type="button" id="openComplectationTaskCreate" class="glass-btn-task" style="width: 100%;">${TASK_ICON.box}Открыть комплектации (${live.length})</button>`;
        $('openComplectationTaskCreate').onclick = () => {
            const win = $('AF_Complectations');
            if (win) win.style.display = win.style.display === 'none' ? '' : 'none';
        };
        if (!cmplData) return { lost, shown: live.length };

        const th = (text, align = 'left') => `<th style="padding: 6px; font-weight: 600; text-align: ${align}; color: #94a3b8;">${text}</th>`;

        for (const kit of live) {
            const services = (kit.educationServices || []).filter((item) => {
                if (item.stage === 'lost') { lost++; return false; }
                return true;
            });
            if (!services.length) continue;

            const rows = services.map((item) => {
                const { formattedText, lessontype } = formatServiceType(String(item.serviceTypeKey || ''));
                const id = taskEsc(item.id);
                return `<tr style="border-bottom: 1px solid rgba(52, 66, 88, 0.6);">
                    <td style="padding: 6px;"><a href="https://crm2.skyeng.ru/persons/${taskEsc(kit.student?.general?.id ?? studentId)}/services/${id}" target="_blank" rel="noopener noreferrer" style="color: #a9c0ff; text-decoration: none; font-weight: 600;">${id}</a></td>
                    <td style="padding: 6px;">${formattedText}</td>
                    <td data-id="${id}" data-lesson="${lessontype}" class="complect-nextlesson" style="padding: 6px;">…</td>
                    <td class="specomment-compl" data-id="${id}" title="Спец. комментарий" style="padding: 6px; cursor: pointer; color: #a9c0ff;">показать</td>
                    <td class="insert-complect-id" data-id="${id}" title="Взять услугу в задачу" style="padding: 6px; cursor: pointer; color: #a9c0ff; font-weight: 600;">взять</td>
                </tr>`;
            }).join('');

            cmplData.insertAdjacentHTML('beforeend',
                `<div class="glass-panel-task" style="margin-bottom: 10px; padding: 12px;">
                    <div style="font-weight: 700; margin-bottom: 6px; font-size: 13px;">${taskEsc(kit.productKit?.title || 'Комплектация')} <span style="color: #94a3b8; font-weight: 600;">· ${taskEsc(kit.stage)}</span></div>
                    <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 8px;">
                        <tr style="background: #162133; border-bottom: 1px solid #344258;">${th('ID')}${th('STK')}${th('Урок')}${th('СК')}<th></th></tr>${rows}
                    </table>
                </div>`);
        }

        cmplData.querySelectorAll('.insert-complect-id').forEach((cell) => {
            cell.onclick = () => {
                pickService(cell.dataset.id, studentId);
                toast(`Услуга ${cell.dataset.id} взята в задачу`);
            };
        });
        cmplData.querySelectorAll('.specomment-compl').forEach((cell) => {
            cell.onclick = () => showSpecComment(cell, studentId, cell.dataset.id);
        });
        cmplData.querySelectorAll('.complect-nextlesson').forEach(loadNextLesson);
        return { lost, shown: live.length };
    }

    async function loadNextLesson(cell) {
        const group = cell.dataset.lesson === 'f2f' ? '' : 'group/';
        try {
            const data = await sendBgRequest(`https://backend.skyeng.ru/api/students/education-services/${cell.dataset.id}/timetable/${group}future-lessons/`);
            const startedAt = data?.data?.[0]?.startedAt;
            if (!startedAt) { cell.textContent = '—'; return; }

            const lesson = new Date(startedAt);
            cell.textContent = new Intl.DateTimeFormat('ru-RU', {
                timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
            }).format(lesson);

            const minutes = (Date.now() - lesson) / 60_000;
            if (minutes >= -50 && minutes <= 10) {
                cell.style.color = '#fca5a5';
                cell.style.fontWeight = '700';
            }
        } catch {
            cell.textContent = '—';
        }
    }

    // ---------- Отправка ----------
    /** Чего не хватает: поле остаётся подсвеченным, пока его не заполнят. */
    function validate() {
        const checks = [
            [el.hash, el.hash.value.length >= 3, 'чат'],
            [$('taskPrio'), Boolean(el.prio.value), 'приоритет'],
            [el.dept, Boolean(el.dept.value), 'отдел'],
            [el.service, !serviceRequired() || el.service.value.length >= 3, 'ID услуги'],
            [el.user, el.user.value.length >= 3, 'ID пользователя'],
            [el.comment, el.comment.value.trim().length >= 3, 'комментарий']
        ];
        for (const [node, ok] of checks) node.classList.toggle('is-missing', !ok);
        return checks.filter(([, ok]) => !ok);
    }

    function showStatus(html) {
        el.status.innerHTML = html;
        el.status.style.display = 'block';
        el.status.scrollIntoView({ block: 'nearest' });
    }

    // При любой ошибке ничего не очищается: поля, заметка и черновик остаются на месте
    async function submit() {
        if (form.sending) return;

        // В поля возвращается ровно то, что уйдёт на сервер
        el.comment.value = sanitizeTaskText(el.comment.value);
        el.user.value = el.user.value.replace(/\D/g, '');
        el.service.value = el.service.value.replace(/\D/g, '');
        el.hash.value = el.hash.value.trim();
        clearErrors();

        const missing = validate();
        if (missing.length) {
            showStatus(`Не хватает: ${missing.map(([, , name]) => name).join(', ')}.`);
            const first = missing.find(([node]) => !node.disabled)?.[0];
            (first?.id === 'taskPrio' ? first.firstElementChild : first)?.focus();
            return;
        }

        const chatId = el.hash.value;
        const label = el.submit.querySelector('span');
        form.sending = true;
        el.submit.disabled = true;
        el.submit.classList.add('is-busy');
        el.submit.querySelector('.task-i').outerHTML = TASK_ICON.loader;
        label.textContent = 'Отправляем…';

        let failure = '';
        try {
            const elements = [
                { name: 'priority', isFile: false, value: el.prio.value },
                { name: 'category', isFile: false, value: el.dept.value },
                // Сервер ожидает строку "null" (не пустую строку), когда услуга не указана
                { name: 'educationServiceIdInput', isFile: false, value: el.service.value || 'null' },
                { name: 'userId', isFile: false, value: el.user.value },
                { name: 'comment', isFile: false, value: el.comment.value }
            ];

            // Поле userType смотрим у чата задачи, а не у того, который открыт сейчас
            const current = getChatId();
            const hasUserType = !current || current === chatId || form.hasUserType === null
                ? Boolean(SearchinAFnewUI('userType'))
                : form.hasUserType;
            if (!hasUserType) elements.push({ name: 'initiatorId', isFile: false, value: parseInt(el.user.value, 10) || 0 });

            const result = await sendAutofaqActionDetailed(chatId, elements);

            if (result.ok) {
                const note = NoteFlag === 1 ? NoteText : '';
                form.nativeChat = ''; // форма в AutoFAQ закрылась вместе с отправкой
                clearFields();
                clearTaskDraft(chatId);
                hideWindow();

                // Заметка только после подтверждения задачи. Не ушла — текст в буфере, чтобы вставить вручную
                if (note) {
                    try {
                        await sendComment(note, chatId);
                    } catch (error) {
                        console.error('Note send error:', error);
                        copyToClipboard(note);
                        toast('Задача создана, но заметка не отправилась. Её текст скопирован, вставьте в чат вручную', 'error');
                        return;
                    }
                }
                toast('✅ Задача создана');
                return;
            }
            failure = describeSubmitError(result);
        } catch (error) {
            console.error('Task submit fatal:', error);
            failure = 'Непредвиденная ошибка отправки. Поля сохранены, попробуйте ещё раз';
        } finally {
            form.sending = false;
            el.submit.disabled = false;
            el.submit.classList.remove('is-busy');
            el.submit.querySelector('.task-i').outerHTML = TASK_ICON.send;
            label.textContent = failure ? 'Повторить отправку' : 'Отправить задачу';
        }
        showStatus(taskEsc(failure));
        toast(failure, 'error');
    }

    // ---------- Окно ----------
    function hideWindow() {
        el.win.style.display = 'none';
        // 'activeScriptBtn' — класс из прежних версий
        if (typeof taskBut !== 'undefined') taskBut.classList.remove('active', 'activeScriptBtn');
        if ($('AF_Complectations')) $('AF_Complectations').style.display = 'none';
        $('hideMeSpecComm').click();
        disarmClear();
        closeNative();
    }

    window.gettaskButButtonPress = () => {
        if (isOpen()) { hideWindow(); return; }

        el.win.style.display = '';
        if (typeof taskBut !== 'undefined') taskBut.classList.add('active');
        loadConfig();

        const current = getChatId();
        if (current && current !== el.hash.value) switchChat(current);
        else if (el.hash.value) openNative(el.hash.value); // то же самое окно: поля на месте
        watch();
    };

    setInterval(watch, 2000);
    document.addEventListener('pointerup', () => isOpen() && placeHelper());
    window.addEventListener('resize', () => isOpen() && placeHelper());

    // ---------- Очистка: второй клик в течение 3 секунд подтверждает ----------
    const clearBtn = $('clearcreateform');
    let armTimer = 0;
    function disarmClear() {
        clearTimeout(armTimer);
        clearBtn.classList.remove('is-armed');
        clearBtn.innerHTML = TASK_ICON.broom;
    }
    clearBtn.onclick = () => {
        if (form.sending) return;
        if (hasContent() && !clearBtn.classList.contains('is-armed')) {
            clearBtn.classList.add('is-armed');
            clearBtn.textContent = 'Очистить?';
            armTimer = setTimeout(disarmClear, 3000);
            return;
        }
        const chatId = el.hash.value;
        disarmClear();
        clearFields();
        clearTaskDraft(chatId);
        el.hash.value = chatId; // чат остаётся: раньше после очистки задачу было не отправить
    };

    // ---------- Обработчики ----------
    $('hideMeCreateForm').onclick = hideWindow;
    el.submit.onclick = submit;
    $('NoteNoticeText').onclick = clearNote;
    $('getuserservices').onclick = findServices;
    $('taskSwitchChat').onclick = () => { if (!form.sending) switchChat(getChatId()); };
    $('refreshhashcreateform').onclick = () => {
        if (form.sending) return;
        const current = getChatId();
        if (!current) toast('Чат не открыт', 'warning');
        else if (current !== el.hash.value) switchChat(current);
        watch();
    };
    for (const key of Object.keys(PRESETS)) $(key).onclick = () => applyPreset(key);

    $('taskPrio').addEventListener('click', (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        el.prio.value = button.dataset.prio;
        el.prio.dispatchEvent(new Event('change'));
    });

    $('searchuserservices').onclick = () => {
        const id = el.user.value.replace(/\D/g, '');
        if (id.length < 3) { el.user.focus(); return; }
        el.find.value = id;
        saveTaskDraft();
        findServices();
    };
    el.find.addEventListener('keydown', (event) => { if (event.key === 'Enter') findServices(); });
    el.user.addEventListener('keydown', (event) => { if (event.key === 'Enter') $('searchuserservices').click(); });

    // Из вставленной ссылки берём ID, а не все цифры подряд: «crm2.skyeng.ru/persons/123» давало 2123
    for (const input of [el.service, el.user, el.find]) {
        input.addEventListener('paste', (event) => {
            const text = event.clipboardData?.getData('text') || '';
            const found = text.match(input === el.service ? /services\/(\d+)/ : /persons\/(\d+)/)?.[1];
            if (!found) return;
            event.preventDefault();
            input.value = found;
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
    }

    for (const id of FIELDS) {
        const onEdit = () => {
            saveTaskDraft();
            (id === 'priority' ? $('taskPrio') : $(id)).classList.remove('is-missing');
            if (!el.win.querySelector('.is-missing') && !form.sending) el.status.style.display = 'none';
            if (!serviceRequired()) el.service.classList.remove('is-missing');
            syncForm();
        };
        $(id).addEventListener('input', onEdit);
        $(id).addEventListener('change', onEdit);
    }

    const fastNotes = {
        studcontact: '👽 Обратился П. Связаться с 👨‍🎓 У',
        teachcontact: '👨‍🎓 Обратился У. Связаться с 👽 П',
        nrstudent: '🔴 Крит Н.О. 👨‍🎓 У',
        nrteacher: '🔴 Крит Н.О. 👽 П'
    };
    for (const [id, text] of Object.entries(fastNotes)) {
        $(id).onclick = async () => {
            const button = $(id);
            if (button.disabled) return; // двойной клик отправлял заметку дважды
            button.disabled = true;
            copyToClipboard(text);
            await sendCommentQuiet(text);
            button.disabled = false;
        };
    }

    setCallState('idle');
    syncForm();
})();

// Отправка запросов на AutoFAQ с детальным результатом.
// Транспорт безопасен для любых спецсимволов: FormData + JSON.stringify — браузер сам
// ставит multipart-заголовок с boundary, а stringify экранирует кавычки, бэкслеши,
// переносы строк и эмодзи. Сверху добавлены: таймаут (AbortController), чтение тела
// ответа и распознавание ошибок, которые сервер возвращает с кодом 200.
async function sendAutofaqActionDetailed(conversationId, elements = null, isClickMode = false) {
    if (!conversationId) return { ok: false, error: 'no-conversation' };
    if (typeof aftoken === 'undefined' || !aftoken) return { ok: false, error: 'csrf' };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TASK_SUBMIT_TIMEOUT_MS);

    try {
        let endpoint = isClickMode ? "click" : "form";
        // Базовые заголовки. ВАЖНО: Мы НЕ прописываем здесь content-type!
        let headers = {
            "accept": "application/json, text/plain, */*",
            "x-csrf-token": aftoken
        };

        let config = {
            method: "POST",
            credentials: "include",
            mode: "cors"
        };

        if (isClickMode) {
            // Если это просто клик (смена статуса чата и тд), отправляем как JSON
            headers["content-type"] = "application/json";
            config.body = JSON.stringify({ buttonId: elements[0].value, conversationId: conversationId });
        } else {
            // Если это отправка формы (создание задачи) - используем FormData.
            // Браузер САМ поставит заголовок "multipart/form-data" и сгенерирует правильный boundary!
            const fd = new FormData();
            let payload = { conversationId: conversationId };
            if (elements) payload.elements = elements;

            // JSON.stringify безопасно упакует все кавычки и переносы строк внутри комментария
            fd.append("payload", JSON.stringify(payload));
            config.body = fd;
        }

        config.headers = headers;
        config.signal = controller.signal;

        const response = await fetch(`https://skyeng.autofaq.ai/api/reason8/operator/customButtons/${endpoint}`, config);

        // Читаем тело как текст — даже при ошибке парсинга это не уронит отправку
        const rawText = await response.text();
        let body = null;
        try { body = rawText ? JSON.parse(rawText) : null; } catch (_) { body = null; }

        if (!response.ok) {
            return { ok: false, status: response.status, body, serverError: extractServerError(body) };
        }

        // 2xx ещё не гарантия: сервер может вернуть ошибку в теле — проверяем
        const serverError = extractServerError(body);
        if (serverError) {
            return { ok: false, status: response.status, body, serverError };
        }

        return { ok: true, status: response.status, body };
    } catch (err) {
        if (err?.name === 'AbortError') return { ok: false, error: 'timeout' };
        console.error("Autofaq submit error:", err);
        return { ok: false, error: err?.message || 'network' };
    } finally {
        clearTimeout(timeoutId);
    }
}

// Обратная совместимость: старый вызов возвращает просто true/false
async function sendAutofaqAction(conversationId, elements = null, isClickMode = false) {
    const result = await sendAutofaqActionDetailed(conversationId, elements, isClickMode);
    return result.ok;
}