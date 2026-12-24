let tableth = [];
let KCThemesFlag = 0;

// ===== ОФОРМЛЕНИЕ КАК В QUEUE / CHATHISTORY =====
const themesCSS = document.createElement('style');
themesCSS.id = 'af-themes-premium-css';
themesCSS.textContent = `
#AF_Themes {
    /* Общий «графит» расширения (Queue / ChatHistory / Userinfo) */
    --line: #344258;
    --text: #edf2fb;
    --muted: #a6b4cb;
    --accent: 66, 104, 201;
    --good: 74, 222, 128;
    --bad: 248, 113, 113;

    /* Внешнюю рамку createWindow убираем: иначе за панелью виден второй прямоугольник */
    background: transparent !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    border: 0 !important;
    box-shadow: none !important;
    padding: 0 !important;
    width: auto !important;
    min-width: 0 !important;
    overflow: visible !important;

    color: var(--text) !important;
    font-family: 'Inter', system-ui, -apple-system, sans-serif !important;
    font-size: 14px;
    line-height: 1.4;
    -webkit-font-smoothing: antialiased !important;
}

#AF_Themes *, #AF_Themes *::before, #AF_Themes *::after { box-sizing: border-box; }
#AF_Themes button, #AF_Themes input { font-family: inherit; }
#AF_Themes [hidden] { display: none !important; }

#AF_Themes .af-theme-widget {
    width: 860px !important;
    padding: 0 !important;
    max-width: calc(100vw - 16px) !important;
    margin: 0 !important;
    background:
        radial-gradient(520px 240px at 0% 0%, rgba(116, 92, 235, .16), transparent 70%),
        radial-gradient(520px 260px at 100% 0%, rgba(80, 140, 255, .16), transparent 70%),
        #111827 !important;
    border: 1px solid var(--line) !important;
    border-radius: 18px !important;
    box-shadow: 0 26px 70px rgba(3, 9, 22, .52), inset 0 1px rgba(255, 255, 255, .08) !important;
    overflow: hidden !important;
}

/* === Шапка === */
#AF_Themes .af-theme-header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 16px 18px 14px;
    cursor: grab;
    user-select: none;
}
#AF_Themes .af-theme-header:active { cursor: grabbing; }

#AF_Themes .af-theme-title {
    flex: 1;
    min-width: 0;
    margin-left: 4px;
    color: #fff;
    font-size: 17px;
    font-weight: 700;
    letter-spacing: -.01em;
    white-space: nowrap;
}

#AF_Themes .af-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    flex: none;
    height: 34px;
    padding: 0 14px;
    color: #dce5f5;
    background: #1b283c;
    border: 1px solid #3c4d68;
    border-radius: 9px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color .16s ease, border-color .16s ease, color .16s ease;
}
#AF_Themes .af-btn--icon { width: 34px; padding: 0; }
#AF_Themes .af-btn svg { flex: none; width: 17px; height: 17px; }
#AF_Themes .af-btn:hover:not(:disabled) { color: #fff; background: #293b56; border-color: #7799e2; }
#AF_Themes .af-btn:active:not(:disabled) { transform: scale(.98); }
#AF_Themes .af-btn:disabled { cursor: default; opacity: .55; }
#AF_Themes #ClearSmartroomData svg { color: #fb923c; }
#AF_Themes #themesinstr svg { color: #a5b4fc; }
#AF_Themes #getnewthdata svg { color: #34d399; }
#AF_Themes #getnewthdata[data-state="busy"] svg { animation: afSpin .8s linear infinite; }
#AF_Themes .af-btn[data-state="done"] { border-color: rgba(var(--good), .6); background: rgba(var(--good), .16); }
#AF_Themes .af-btn[data-state="error"] { border-color: rgba(var(--bad), .6); background: rgba(var(--bad), .16); }

#AF_Themes #hideMeThemes { height: 34px !important; padding: 0 !important; }
#AF_Themes .buttonHide { color: #ffb0be; background: rgba(255, 116, 140, .08); border-color: rgba(255, 116, 140, .3); }

#AF_Themes .af-btn.primary {
    height: 40px;
    color: #fff;
    background: linear-gradient(180deg, #5b82e8, #4066cb);
    border-color: #86a4f5;
    box-shadow: 0 8px 20px rgba(58, 96, 205, .3), inset 0 1px rgba(255, 255, 255, .22);
}
#AF_Themes .af-btn.primary:hover:not(:disabled) { background: linear-gradient(180deg, #6b91f3, #4b73dc); }
#AF_Themes .af-btn.primary:disabled { background: #1b283c; border-color: #3c4d68; color: #a6b4cb; box-shadow: none; opacity: 1; }
#AF_Themes .af-btn.primary[data-state="done"] { background: #15803d; border-color: #4ade80; color: #fff; }

/* === Поиск и Jira === */
#AF_Themes .af-search-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px;
    margin: 0;
    padding: 0 18px 16px;
    border-bottom: 1px solid rgba(148, 163, 184, .14);
}
#AF_Themes .af-field { position: relative; }
#AF_Themes .af-field > svg {
    position: absolute;
    left: 12px;
    top: 50%;
    width: 16px;
    height: 16px;
    margin-top: -8px;
    color: #8fa3c4;
    pointer-events: none;
}
#AF_Themes .af-input {
    width: 100%;
    height: 40px;
    margin: 0;
    padding: 0 44px 0 37px;
    color: var(--text);
    background: rgba(8, 15, 28, .7);
    border: 1px solid #3a4961;
    border-radius: 11px;
    outline: none;
    font-size: 14px;
    font-weight: 500;
    transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
}
#AF_Themes .af-input::placeholder { color: #8b9ab5; }
#AF_Themes .af-input:focus { background: #142034; border-color: #829fff; box-shadow: 0 0 0 3px rgba(110, 152, 247, .16); }
#AF_Themes .af-field-btn {
    position: absolute;
    right: 5px;
    top: 5px;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    color: #a9c0ff;
    background: transparent;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
}
#AF_Themes .af-field-btn svg { width: 16px; height: 16px; }
#AF_Themes .af-field-btn:hover { color: #fff; background: rgba(var(--accent), .5); }
#AF_Themes .af-field-btn[data-state="done"] { color: #4ade80; }
#AF_Themes .af-field-btn[data-state="error"] { color: #f87171; }

/* === Колонки === */
#AF_Themes .af-main-layout {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 18px;
    margin: 0;
    padding: 14px 18px 18px;
}
/* Списки прокручиваются отдельно: заголовок и кнопка тегов всегда на виду */
#AF_Themes .af-column {
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-height: 68vh;
    padding: 0;
    overflow: hidden;
}
#AF_Themes :is(#themes_body, #foundSubthemes, #tags_body) {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: #536a8e transparent;
}
#AF_Themes .af-section-title {
    position: static;
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    height: 28px;
    margin: 0 0 8px;
    padding: 0;
    color: #fff;
    font-size: 15px;
    font-weight: 700;
    letter-spacing: 0;
    text-transform: none;
}
#AF_Themes .af-section-title > span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#AF_Themes .af-section-note { flex: none; margin-left: auto; color: var(--muted); font-size: 12px; font-weight: 500; white-space: nowrap; }
#AF_Themes #backtomenu { height: 28px; padding: 0 10px 0 7px; font-size: 13px; gap: 3px; }
#AF_Themes #backtomenu svg { width: 14px; height: 14px; }

/* === Часто ставите === */
#AF_Themes .af-recent { display: flex; flex: none; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
#AF_Themes .af-recent-label { width: 100%; color: var(--muted); font-size: 12px; }
#AF_Themes .af-recent button {
    max-width: 100%;
    padding: 5px 11px;
    overflow: hidden;
    color: #dbe5ff;
    background: rgba(var(--accent), .26);
    border: 1px solid rgba(130, 159, 255, .36);
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
}
#AF_Themes .af-recent button:hover { background: rgba(var(--accent), .6); border-color: #829fff; }

/* === Разделы === */
#AF_Themes #themes_body { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-content: start; }

#AF_Themes .theme-main-btn {
    --hue: 130, 159, 255;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 58px;
    padding: 8px 10px;
    color: #e6edfa;
    background: linear-gradient(135deg, rgba(var(--hue), .15), rgba(var(--hue), .03) 65%), #18233a;
    border: 1px solid rgba(var(--hue), .24);
    border-radius: 13px;
    text-align: left;
    cursor: pointer;
    transition: border-color .18s ease, background-color .18s ease, box-shadow .18s ease;
}
#AF_Themes .theme-main-btn:hover {
    background-color: #20304d;
    border-color: rgba(var(--hue), .7);
    box-shadow: 0 8px 22px rgba(0, 0, 0, .3), 0 0 18px rgba(var(--hue), .13);
}
#AF_Themes .af-theme-icon {
    display: grid;
    place-items: center;
    flex: 0 0 42px;
    height: 42px;
    background:
        radial-gradient(circle at 30% 15%, rgba(255, 255, 255, .28), transparent 55%),
        linear-gradient(150deg, rgba(var(--hue), .62), rgba(var(--hue), .2));
    border-radius: 12px;
    box-shadow: inset 0 1px rgba(255, 255, 255, .3), 0 5px 14px rgba(var(--hue), .2);
    font-size: 20px;
    line-height: 1;
    transition: box-shadow .2s ease;
}
#AF_Themes .theme-main-btn:hover .af-theme-icon { box-shadow: inset 0 1px rgba(255, 255, 255, .4), 0 5px 20px rgba(var(--hue), .5); }
#AF_Themes .af-theme-icon svg { width: 25px; height: 25px; filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, .45)); }

/* Двухцветный рисунок: белый контур, мягкая заливка и деталь цвета раздела */
#AF_Themes :is(.af-theme-icon, .af-recent-icon) svg { fill: none; stroke: #fff; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
#AF_Themes :is(.af-theme-icon, .af-recent-icon) .f { fill: rgba(255, 255, 255, .16); }
#AF_Themes :is(.af-theme-icon, .af-recent-icon) .s { stroke: color-mix(in srgb, rgb(var(--hue)) 45%, #fff); stroke-width: 1.9; }
#AF_Themes :is(.af-theme-icon, .af-recent-icon) .fill { fill: color-mix(in srgb, rgb(var(--hue)) 45%, #fff); stroke-width: .8; }
#AF_Themes .af-recent-icon { display: inline-grid; place-items: center; margin-right: 6px; vertical-align: -3px; }
#AF_Themes .af-recent-icon svg { width: 16px; height: 16px; }
#AF_Themes .af-theme-text { min-width: 0; font-size: 13px; font-weight: 600; line-height: 1.3; overflow-wrap: anywhere; }
#AF_Themes .af-theme-text small { display: block; margin-top: 2px; color: var(--muted); font-size: 11.5px; font-weight: 500; }

/* === Подтемы === */
#AF_Themes .theme-page { grid-column: 1 / -1; display: none; gap: 6px; }
#AF_Themes .theme-page.is-open { display: grid; animation: afFadeIn .2s ease; }
#AF_Themes #foundSubthemes { display: grid; gap: 6px; }
#AF_Themes .af-found-group { margin-top: 6px; color: var(--muted); font-size: 12px; }
#AF_Themes .af-found-group:first-child { margin-top: 0; }

#AF_Themes .searchSubthemes {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 38px;
    padding: 8px 12px;
    color: #e6edfa;
    background: #1a263b;
    border: 1px solid #32415a;
    border-radius: 10px;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.35;
    text-align: left;
    cursor: pointer;
    transition: background-color .16s ease, border-color .16s ease;
}
#AF_Themes .searchSubthemes:hover { color: #fff; background: rgba(var(--accent), .5); border-color: #829fff; }
/* Справа — что произойдёт и чем закончилось */
#AF_Themes .theme-page .searchSubthemes::after, #AF_Themes #foundSubthemes .searchSubthemes::after {
    content: 'Поставить';
    margin-left: auto;
    color: #c3d2ff;
    font-size: 12px;
    font-weight: 600;
    opacity: 0;
}
#AF_Themes .theme-page .searchSubthemes:hover::after, #AF_Themes #foundSubthemes .searchSubthemes:hover::after,
#AF_Themes .searchSubthemes[data-state]::after { opacity: 1; }
#AF_Themes .searchSubthemes[data-state="busy"]::after { content: 'Ставлю…' !important; }
#AF_Themes .searchSubthemes[data-state="done"]::after { content: 'Готово ✓' !important; color: #86efac !important; }
#AF_Themes .searchSubthemes[data-state="error"]::after { content: 'Ошибка' !important; color: #fca5a5 !important; }
#AF_Themes button[data-state="done"]:not(.af-btn, .af-field-btn), #AF_Themes .af-tag-row:has([data-state="done"]) {
    background: rgba(var(--good), .17);
    border-color: rgba(var(--good), .6);
}
#AF_Themes button[data-state="error"]:not(.af-btn, .af-field-btn), #AF_Themes .af-tag-row:has([data-state="error"]) {
    background: rgba(var(--bad), .17);
    border-color: rgba(var(--bad), .6);
}

/* === Уже стоит в чате === */
#AF_Themes :is(.theme-main-btn, .searchSubthemes, .af-recent button)[data-on], #AF_Themes .af-tag-row:has([data-on]) { border-color: rgba(var(--good), .65); }
#AF_Themes :is(.theme-page, #foundSubthemes) .searchSubthemes[data-on]:not([data-state]), #AF_Themes .af-tag-row:has([data-on]):not(:has([data-state], :checked)) { background: rgba(var(--good), .12); }
#AF_Themes :is(.theme-page, #foundSubthemes) .searchSubthemes[data-on]:not([data-state])::after { content: 'Стоит ✓'; color: #86efac; opacity: 1; }
#AF_Themes #tags_body .searchSubthemes[data-on]:not([data-state])::after { content: '✓'; margin-left: auto; color: #86efac; font-weight: 700; }
#AF_Themes #tags_body .searchSubthemes[data-on]:not([data-state]):hover::after { content: 'Снять'; color: #fca5a5; font-size: 12px; font-weight: 600; }
#AF_Themes .theme-main-btn[data-on]::after { content: '✓'; margin-left: auto; color: #86efac; font-weight: 700; }

#AF_Themes .af-empty { padding: 22px 12px; color: var(--muted); font-size: 13px; text-align: center; }

/* === Теги === */
#AF_Themes .af-grid-tags { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
#AF_Themes .af-tag-row {
    display: flex;
    align-items: stretch;
    min-height: 40px;
    padding: 0;
    background: #151f31;
    border: 1px solid #2c3a52;
    border-radius: 10px;
    transition: background-color .16s ease, border-color .16s ease;
}
#AF_Themes .af-tag-row:hover { background: #1c2940; border-color: #52688f; }

/* Подсветка берётся только из реального состояния чекбокса: при cb.checked = false
   событие change не приходит, и класс-флаг «залипал» бы */
#AF_Themes .af-tag-row:has(input[name="tagcheck"]:checked) {
    background: linear-gradient(135deg, rgba(var(--accent), .75), rgba(var(--accent), .4));
    border-color: #829fff;
}
#AF_Themes .af-check-hit { display: grid; place-items: center; flex: 0 0 38px; cursor: pointer; }
#AF_Themes .af-checkbox {
    appearance: none;
    -webkit-appearance: none;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    margin: 0;
    background: #0c1524;
    border: 1.5px solid #5b6f92;
    border-radius: 6px;
    cursor: pointer;
}
#AF_Themes .af-check-hit:hover .af-checkbox { border-color: #a9c0ff; }
#AF_Themes .af-checkbox:checked { background: #fff; border-color: #fff; }
#AF_Themes .af-checkbox:checked::before {
    content: '';
    width: 9px;
    height: 5px;
    margin-top: -3px;
    border-left: 2.2px solid #3558b8;
    border-bottom: 2.2px solid #3558b8;
    transform: rotate(-45deg);
}
#AF_Themes .af-tag-row .searchSubthemes, #AF_Themes .af-tag-row .searchSubthemes:hover {
    flex: 1;
    min-width: 0;
    min-height: 0;
    padding: 6px 10px 6px 0;
    overflow: visible;
    color: #edf2fb;
    background: transparent;
    border: 0;
    border-radius: 0 10px 10px 0;
    font-weight: 600;
    line-height: 1.25;
    white-space: normal;
}
#AF_Themes .af-tag-row .searchSubthemes[data-state]::after { content: '' !important; }
#AF_Themes #multitag_body { flex: none; }
#AF_Themes #multitag { width: 100%; margin-top: 12px; }

#AF_Themes :is(button, input):focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }
#AF_Themes .af-input:focus-visible { outline: none !important; }

@keyframes afFadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@keyframes afSpin { to { transform: rotate(360deg); } }
@media (max-width: 640px) {
    #AF_Themes .af-search-row, #AF_Themes .af-main-layout { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
    #AF_Themes * { animation: none !important; transition: none !important; }
}
`;
if (!document.getElementById('af-themes-premium-css')) {
    document.head.appendChild(themesCSS);
}

// ===== WINDOW HTML =====
const themesSvg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const win_Themes = `
<div class="af-theme-widget" id="themes_widget_container">
    <div class="af-theme-header chmaf-drag-handle">
        <button type="button" class="buttonHide af-btn af-btn--icon" id="hideMeThemes" title="Скрыть" aria-label="Скрыть">${themesSvg('<path d="M6 6l12 12M18 6L6 18"/>')}</button>
        <div class="af-theme-title">Темы и теги</div>
        <button type="button" class="af-btn af-btn--icon" id="ClearSmartroomData" title="Снять выбор тегов и очистить поиск" aria-label="Снять выбор тегов и очистить поиск">${themesSvg('<path d="M8 21h12M5.6 13.4l7.8-7.8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8L11 20H8l-2.4-2.4a3 3 0 0 1 0-4.2zM9.5 9.5l6 6"/>')}</button>
        <button type="button" class="af-btn af-btn--icon" id="themesinstr" title="Инструкция" aria-label="Инструкция">${themesSvg('<path d="M12 6.5C10 5 7 4.5 3 4.5v13.5c4 0 7 .5 9 2 2-1.5 5-2 9-2V4.5c-4 0-7 .5-9 2zM12 6.5V20"/>')}</button>
        <button type="button" class="af-btn af-btn--icon" id="getnewthdata" title="Обновить темы и теги" aria-label="Обновить темы и теги">${themesSvg('<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>')}</button>
    </div>

    <div class="af-search-row">
        <div class="af-field">
            ${themesSvg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>')}
            <input class="af-input" id="search4Theme" placeholder="Найти тему" aria-label="Найти тему" autocomplete="off">
            <button type="button" class="af-field-btn" id="clearThemeSearch" title="Очистить поиск" aria-label="Очистить поиск" hidden>${themesSvg('<path d="M7 7l10 10M17 7L7 17"/>')}</button>
        </div>
        <div class="af-field">
            ${themesSvg('<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>')}
            <input class="af-input" id="linktojiracoment" placeholder="Ссылка на Jira" aria-label="Ссылка на Jira" autocomplete="off">
            <button type="button" class="af-field-btn" id="linktojirasend" title="Записать ссылку в чат" aria-label="Записать ссылку в чат">${themesSvg('<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z"/>')}</button>
        </div>
    </div>

    <div class="af-main-layout">
        <div class="af-column">
            <div class="af-section-title">
                <button type="button" class="af-btn" id="backtomenu" style="display:none">${themesSvg('<path d="m15 5-7 7 7 7"/>')}Назад</button>
                <span id="themesHeading">Темы</span>
                <span class="af-section-note" id="themesNote"></span>
            </div>
            <div class="af-recent" id="themesRecent" hidden></div>
            <div id="foundSubthemes" hidden></div>
            <div id="themes_body"></div>
        </div>

        <div class="af-column">
            <div class="af-section-title">
                <span>Теги</span>
                <span class="af-section-note thonlyfortp">название ставит и снимает, галочка отмечает</span>
            </div>
            <div id="tags_body" class="af-grid-tags"></div>
            <div id="multitag_body" class="thonlyfortp">
                <button type="button" class="af-btn primary" id="multitag" disabled>Отметьте теги галочками</button>
            </div>
        </div>
    </div>
</div>`;

const wintThemes = createWindow('AF_Themes', 'winTopThemes', 'winLeftThemes', win_Themes);
hideWindowOnDoubleClick('AF_Themes');

// ===== DRAG HANDLED BY utils.js enableDrag =====
// Кастомный drag удалён — используется universal enableDrag из createWindow

// ===== LOGIC (unchanged) =====
async function startThemes() {
    const data = await getStorageData(['KC_addr', 'TP_addr', 'KC_addrRzrv', 'TP_addrRzrv', 'TP_addrth', 'KC_addrth']);

    // Адрес тем всегда выводим из ТЕКУЩЕГО chrome.storage по активному отделу —
    // сохранённый в localStorage scriptAdrTH мог остаться от старого деплоя
    const scriptAdrChek = localStorage.getItem('scriptAdr');
    let scriptAdrTH;
    KCThemesFlag = 0; // сбрасываем, иначе после смены отдела флаг КЦ «залипает»

    if (scriptAdrChek === data.KC_addr || scriptAdrChek === data.KC_addrRzrv) {
        scriptAdrTH = data.KC_addrth;
        KCThemesFlag = 1;
    } else {
        scriptAdrTH = data.TP_addrth;
    }

    localStorage.setItem('scriptAdrTH', scriptAdrTH);
    return await getTextThemes(scriptAdrTH);
}

window.getThemesButtonPress = function () {
    const afThemes = document.getElementById('AF_Themes');
    const themesBtn = document.getElementById('themes');

    if (!afThemes) return;

    if (afThemes.style.display !== 'none') {
        afThemes.style.display = 'none';
        if (themesBtn) themesBtn.classList.remove('active');
    } else {
        afThemes.style.display = '';
        if (themesBtn) themesBtn.classList.add('active');
        themesSyncChat(true);
    }
};

function getThemesButtonPress() {
    window.getThemesButtonPress();
}

document.getElementById('AF_Themes').addEventListener('dblclick', e => {
    if (checkelementtype(e) && readLocalStorage('dblhidewindow', '0') === '0') document.getElementById('hideMeThemes').click();
});

document.getElementById('hideMeThemes').addEventListener('click', () => {
    const afThemes = document.getElementById('AF_Themes');

    if (afThemes.style.display !== 'none') {
        afThemes.style.display = 'none';
        document.getElementById('themes')?.classList.remove('active');
    }

    // При следующем открытии — снова список разделов
    resetSearch();
    openThemePage(null);
});

document.getElementById('themesinstr').addEventListener('click', () => {
    window.open('https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971#id-%F0%9F%A7%A9%D0%A0%D0%B0%D1%81%D1%88%D0%B8%D1%80%D0%B5%D0%BD%D0%B8%D0%B5ChatMasterAutoFaq-themes');
});

const THEMES_CACHE_KEY = 'chmafThemesCache:';

async function getTextThemes(appThemes) {
    const cacheKey = THEMES_CACHE_KEY + appThemes;
    let cached = null;
    try {
        cached = (await chrome.storage.local.get(cacheKey))?.[cacheKey]?.rows || null;
    } catch { /* нет доступа к storage — работаем без кэша */ }

    // Есть кэш — показываем сразу, свежие данные подтягиваем в фоне
    if (Array.isArray(cached) && cached.length) {
        tableth = cached;
        refreshThemesBtns();
    }

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const rth = await fetchGasJson(appThemes, 20_000);
            if (!rth || !Array.isArray(rth.result) || !rth.result.length) throw new Error('В ответе GAS нет массива result — проверь адрес деплоя: ' + appThemes);
            const changed = JSON.stringify(rth.result) !== JSON.stringify(cached);
            tableth = rth.result;
            console.log(`[ChMAF] Темы загружены: ${tableth.length} строк`);
            if (changed) {
                refreshThemesBtns();
                try { await chrome.storage.local.set({ [cacheKey]: { ts: Date.now(), rows: tableth } }); } catch { /* ignore */ }
            }
            return true;
        } catch (e) {
            console.warn(`[ChMAF] Темы: попытка ${attempt}/3 не удалась:`, e);
            if (attempt < 3) await new Promise(r => setTimeout(r, 1500 * attempt));
        }
    }
    console.error('[ChMAF] Failed to fetch themes' + (cached ? ' — используется кэш' : ''));
    if (!cached) {
        const empty = document.createElement('div');
        empty.className = 'af-empty';
        empty.style.gridColumn = '1 / -1';
        empty.textContent = 'Темы не загрузились. Нажмите «Обновить» вверху окна.';
        document.getElementById('themes_body').replaceChildren(empty);
    }
    return false; // показан кэш или пусто: кнопка «Обновить» честно скажет, что не вышло
}

const themesEl = (id) => document.getElementById(id);
const themesNotify = (text, type = 'message') => {
    if (typeof createAndShowButton === 'function') createAndShowButton(text, type);
};

/**
 * Действие с чатом по кнопке: проверяет, что чат открыт, и показывает настоящий результат.
 * Раньше «Отправлено» появлялось, даже если сервер отказал или чат не был выбран.
 */
async function runThemeAction(btn, action) {
    if (btn.dataset.state) return false;
    const chatId = getChatId();
    if (!chatId) {
        themesNotify('Сначала откройте чат', 'warning');
        return false;
    }

    btn.dataset.state = 'busy';
    let ok = false;
    try {
        ok = Boolean(await action(chatId)); // об ошибке сервера скажет setChatPayload
    } catch (error) {
        console.error('[ChMAF] Темы и теги:', error);
        themesNotify('Не получилось, попробуйте ещё раз', 'error');
    }
    btn.dataset.state = ok ? 'done' : 'error';
    setTimeout(() => { delete btn.dataset.state; }, 1500);
    return ok;
}

// ===== ЧТО УЖЕ СТОИТ В ЧАТЕ =====
let themesChat = '';                 // чат, к которому относятся отмеченные галочки
let chatMarks = null;                // { chatId, theme, tags: Set } — тема и теги этого чата
let marksLoading = '';

/** Сменился чат — снимаем галочки, чтобы не поставить их другому клиенту, и узнаём, что в нём стоит. */
async function themesSyncChat(reload = false) {
    let chatId = '';
    try { chatId = getChatId() || ''; } catch { /* чат не выбран */ }
    if (chatId && chatId !== themesChat) {
        if (themesChat) clearTagSelection();
        themesChat = chatId;
    }
    if (chatMarks && chatMarks.chatId !== chatId) { chatMarks = null; paintChatMarks(); }
    if (!chatId || themesEl('AF_Themes').style.display === 'none') return;
    if (marksLoading === chatId || (chatMarks && !reload)) return;

    marksLoading = chatId;
    try {
        const payload = (await doOperationsWithConversations(chatId))?.payload;
        if (marksLoading !== chatId || getChatId() !== chatId) return; // пока ждали, открыли другой чат
        chatMarks = { chatId, theme: String(payload?.topicId?.value ?? ''), tags: new Set(parseChatTags(payload).map((tag) => tag.trim())) };
        paintChatMarks();
    } catch (error) {
        console.warn('[ChMAF] Темы и теги чата не прочитаны:', error);
        chatMarks ??= { chatId, theme: '', tags: new Set() }; // не повторяем запрос каждую секунду
    } finally {
        if (marksLoading === chatId) marksLoading = '';
    }
}
window.themesSyncChat = themesSyncChat;

function setMark(btn, on) {
    if (on) btn.dataset.on = ''; else delete btn.dataset.on;
}

function paintChatMarks() {
    const theme = chatMarks?.theme || '';
    let section = null;
    document.querySelectorAll('#themes_body .searchSubthemes, #foundSubthemes .searchSubthemes, #themesRecent button').forEach((btn) => {
        const on = Boolean(theme) && btn.value === theme;
        setMark(btn, on);
        if (on && btn.dataset.theme) section = btn.dataset.theme;
    });
    document.querySelectorAll('.theme-main-btn').forEach((btn) => setMark(btn, btn.dataset.pageId === section));
    document.querySelectorAll('#tags_body .searchSubthemes').forEach((btn) => {
        const on = Boolean(chatMarks?.tags.has(btn.value.trim()));
        setMark(btn, on);
        btn.setAttribute('aria-pressed', String(on));
        btn.title = `${btn.dataset.hint ? `${btn.dataset.hint}. ` : ''}${on ? 'Стоит в чате, нажмите, чтобы снять' : 'Нажмите, чтобы добавить к тегам чата'}`;
    });
}

// Тему или теги поставили отсюда, шаблоном или быстрой кнопкой
window.addEventListener('chmafPayloadSaved', ({ detail: { chatId, elements } }) => {
    if (chatMarks?.chatId !== chatId) return;
    for (const { name, value } of elements) {
        if (name === 'topicId') chatMarks.theme = String(value);
        if (name === 'tags') chatMarks.tags = new Set([].concat(value).map((tag) => String(tag).trim()));
    }
    paintChatMarks();
});

// Чат могли сменить только что: сверяемся до того, как сработает нажатие
['pointerdown', 'keydown'].forEach((type) => themesEl('AF_Themes').addEventListener(type, () => themesSyncChat(), true));

// ===== ЧАСТЫЕ ТЕМЫ =====
// Свой счётчик у каждого отдела: ID тем у ТП и КЦ разные
const themesUsageKey = () => `chmafThemeUsage:${KCThemesFlag ? 'KC' : 'TP'}`;
function readThemesUsage() {
    try { return JSON.parse(localStorage.getItem(themesUsageKey())) || {}; } catch { return {}; }
}
function countThemeUse(id) {
    const usage = readThemesUsage();
    usage[id] = (usage[id] || 0) + 1;
    try { localStorage.setItem(themesUsageKey(), JSON.stringify(usage)); } catch { /* хранилище переполнено */ }
}

async function applyThemeFrom(btn) {
    const id = btn.value;
    if (!await runThemeAction(btn, (chatId) => setTheme(id, chatId))) return;
    countThemeUse(id);
    // Перерисовываем позже, чтобы нажатая кнопка успела показать результат
    setTimeout(renderRecentThemes, 1600);
}

function renderRecentThemes() {
    const box = themesEl('themesRecent');
    const usage = readThemesUsage();
    const buttons = [...document.querySelectorAll('#themes_body .searchSubthemes')];
    const top = buttons
        .filter((btn) => usage[btn.value])
        .sort((a, b) => usage[b.value] - usage[a.value])
        .slice(0, 4);

    const label = document.createElement('div');
    label.className = 'af-recent-label';
    label.textContent = 'Вы часто ставите';

    box.replaceChildren(label, ...top.map((source) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.value = source.value;
        // Одинаковые названия есть в разных разделах («Чат»), их различает значок
        const section = document.querySelector(`.theme-main-btn[data-page-id="${source.dataset.theme}"]`);
        const icon = document.createElement('span');
        icon.className = 'af-recent-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.append(...[...(section?.querySelector('.af-theme-icon').childNodes || [])].map((node) => node.cloneNode(true)));
        btn.style.setProperty('--hue', section?.style.getPropertyValue('--hue') || '130, 159, 255');
        btn.append(icon, document.createTextNode(source.textContent));
        btn.title = `${sectionNameOf(source)}: ${source.textContent}`;
        btn.addEventListener('click', () => applyThemeFrom(btn));
        return btn;
    }));
    box.dataset.count = String(top.length);
    paintChatMarks();
    syncThemesView();
}

// ===== ОТРИСОВКА =====
const THEME_SECTION_HUES = ['130, 159, 255', '244, 114, 182', '251, 146, 60', '52, 211, 153', '167, 139, 250',
    '250, 204, 21', '56, 189, 248', '248, 113, 113', '45, 212, 191', '192, 132, 252', '148, 163, 184'];

/**
 * Рисунки разделов: [что искать в названии, рисунок]. Берётся первое совпадение, поэтому
 * частное стоит выше общего («Вход… к уроку» — раньше «урок»). Нет совпадения — эмодзи из таблицы.
 * class="f" — мягкая заливка, class="s" — яркая деталь, остальное — контур.
 */
const THEME_PHONE = '<rect class="f" x="6" y="2" width="12" height="20" rx="3"/><path d="M10.5 19h3"/>';
const THEME_ICONS = [
    [/связ|звук|видео/i, '<path class="f" d="M4 13.5h2.2a1.3 1.3 0 0 1 1.3 1.3v3.4a1.3 1.3 0 0 1-1.3 1.3H6a2 2 0 0 1-2-2zM20 13.5h-2.2a1.3 1.3 0 0 0-1.3 1.3v3.4a1.3 1.3 0 0 0 1.3 1.3H18a2 2 0 0 0 2-2z"/><path d="M4 14v-2.5a8 8 0 0 1 16 0V14"/><path class="s" d="M9.5 9.8v2.4M12 8v6M14.5 9.8v2.4"/>'],
    [/вход|авториз|логин/i, '<path class="f" d="M11 3.5h6.5a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H11"/><path class="s" d="M3.5 12h10M9.8 8.2l3.8 3.8-3.8 3.8"/>'],
    [/parents|родител/i, `${THEME_PHONE}<path class="s fill" d="M12 14.2c-2.6-1.6-3.5-2.9-3.5-4.2a1.8 1.8 0 0 1 3.5-.7A1.8 1.8 0 0 1 15.5 10c0 1.3-.9 2.6-3.5 4.2z"/>`],
    [/teachers|преподав|учител/i, `${THEME_PHONE}<path class="s fill" d="M12 7.2 7.9 9.2 12 11.2l4.1-2z"/><path class="s" d="M9.7 10.6v2.3c1.3 1 3.3 1 4.6 0v-2.3"/>`],
    [/приложени|app/i, `${THEME_PHONE}<path class="s fill" d="M12 6.3l1.15 2.95 2.95 1.15-2.95 1.15L12 14.5l-1.15-2.95L7.9 10.4l2.95-1.15z"/>`],
    [/кабинет|лк|профил/i, '<path class="f" d="M3.5 10.8 12 3.5l8.5 7.3v7.7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><circle class="s" cx="12" cy="11.7" r="2.1"/><path class="s" d="M8.3 17.5a3.8 3.8 0 0 1 7.4 0"/>'],
    [/дз|домашн|вимбокс/i, '<path class="f" d="M6 3h9.5L19 6.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1z"/><path d="M8.5 8h4M8.5 11.5h2.5"/><path class="s" d="m9.5 16 2 2 4.2-4.6"/>'],
    [/оплат|финанс|баланс|рассроч/i, '<rect class="f" x="2.5" y="5" width="19" height="14" rx="3"/><path class="s" d="M2.5 9.7h19"/><path d="M6.5 15h3.5"/><circle class="s fill" cx="16.7" cy="14.8" r="1.2"/>'],
    [/отзыв|пожелан|предложен/i, '<path class="f" d="M6 3.5h12a3 3 0 0 1 3 3v7.5a3 3 0 0 1-3 3h-5.5L8 21v-4H6a3 3 0 0 1-3-3V6.5a3 3 0 0 1 3-3z"/><path class="s fill" d="m12 6.3 1.25 2.55 2.8.4-2.03 1.98.48 2.8L12 12.7l-2.5 1.33.48-2.8L7.95 9.25l2.8-.4z"/>'],
    [/урок|функционал/i, '<rect class="f" x="2.5" y="3.5" width="19" height="13" rx="2.5"/><path d="M12 16.5v2M8 21l4-2.5 4 2.5"/><path class="s fill" d="M10.2 7.2v5.6l4.6-2.8z"/>'],
    [/внутр|проч|друг/i, '<path class="f" d="M3 7a2 2 0 0 1 2-2h4.2l2.3 2.5H19a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle class="s fill" cx="8" cy="13.2" r="1"/><circle class="s fill" cx="12" cy="13.2" r="1"/><circle class="s fill" cx="16" cy="13.2" r="1"/>']
];

/** Значок раздела: рисунок по названию, иначе эмодзи из таблицы, иначе первая буква. */
function fillThemeIcon(el, name, emoji) {
    const art = THEME_ICONS.find(([pattern]) => pattern.test(name))?.[1];
    if (art) el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${emojiMark('themes', chmafEsc(emoji || ''))}${art}</svg>`; // своя разметка; эмодзи из таблицы экранирован
    else el.textContent = emoji || [...name][0].toUpperCase();
}

/** «📱Приложение Skyeng 👩‍💻» → значок и чистое название. Конечный значок точнее: начальные повторяются. */
function splitThemeLabel(label) {
    const emoji = '(?:\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier}|\\u200D\\p{Extended_Pictographic})*)';
    const text = String(label ?? '').trim();
    const start = text.match(new RegExp(`^${emoji}+`, 'u'))?.[0] || '';
    const rest = text.slice(start.length).trim();
    const end = rest.match(new RegExp(`${emoji}+$`, 'u'))?.[0] || '';
    const name = rest.slice(0, rest.length - end.length).trim().replace(/(\S)\(/g, '$1 (');
    return name ? { icon: end || start, name } : { icon: '', name: text };
}

const sectionNameOf = (btn) =>
    document.querySelector(`.theme-main-btn[data-page-id="${btn.dataset.theme}"]`)?.dataset.name || 'Тема';

const themesCountText = (n) => {
    const m10 = n % 10, m100 = n % 100;
    const word = m10 === 1 && m100 !== 11 ? 'тема' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'темы' : 'тем';
    return `${n} ${word}`;
};

/** Что видно в колонке тем: разделы, один открытый раздел или результаты поиска. */
function syncThemesView() {
    const searching = Boolean(themesEl('search4Theme').value.trim());
    const open = document.querySelector('.theme-page.is-open');

    themesEl('foundSubthemes').hidden = !searching;
    themesEl('themes_body').hidden = searching;
    themesEl('clearThemeSearch').hidden = !searching;
    themesEl('themesRecent').hidden = searching || Boolean(open) || !Number(themesEl('themesRecent').dataset.count);
    themesEl('backtomenu').style.display = open && !searching ? '' : 'none';
    document.querySelectorAll('.theme-main-btn').forEach((btn) => { btn.hidden = Boolean(open); });

    const section = open && document.querySelector(`.theme-main-btn[data-page-id="${open.id.slice(5)}"]`);
    themesEl('themesHeading').textContent = searching ? 'Найдено' : section ? section.dataset.name : 'Темы';
    themesEl('themesNote').textContent = searching
        ? String(themesEl('foundSubthemes').querySelectorAll('button').length)
        : open ? themesCountText(open.children.length) : '';
}

function openThemePage(pageId) {
    document.querySelectorAll('.theme-page').forEach((page) =>
        page.classList.toggle('is-open', page.id === `page_${pageId}`));
    syncThemesView();
    themesEl('themes_body').scrollTop = 0;
}

/** Размер шрифта из таблицы. Мельче 12 px не ставим: такие подписи не прочитать, текст теперь переносится. */
function applyTableFont(el, fontSize) {
    if (Number(fontSize) > 0) el.style.fontSize = `${Math.max(12, Number(fontSize))}px`;
}

function openSmartroomForm() {
    const form = document.getElementById('AF_Smartroomform');
    if (form && getComputedStyle(form).display === 'none') document.getElementById('smartroomform')?.click();
}

function createTagButton(name, value, hint) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.name = 'tagssbtn';
    btn.className = 'searchSubthemes';
    btn.textContent = name;
    btn.value = value;
    btn.dataset.hint = hint || '';
    btn.addEventListener('click', async () => {
        const shown = 'on' in btn.dataset;
        let added = false;
        await runThemeAction(btn, async (chatId) => {
            const tags = await currentChatTags(chatId);
            if (!tags) {
                themesNotify('Не удалось прочитать теги чата, попробуйте ещё раз', 'error');
                return false;
            }
            const fresh = new Set(tags.map((tag) => tag.trim()));
            const on = fresh.has(String(value).trim());
            if (on !== shown) {
                // Тег сменили в самом AutoFAQ: показываем как есть, а не делаем обратное тому, что ждут
                if (chatMarks?.chatId === chatId) { chatMarks.tags = fresh; paintChatMarks(); }
                themesNotify(on ? `Тег «${name}» уже стоит в чате` : `Тега «${name}» в чате уже нет. Нажмите ещё раз, чтобы поставить`, 'warning');
                return on;
            }
            added = !on;
            return changeChatTags(chatId, { [on ? 'remove' : 'add']: [String(value)] }).then((ok) => { added &&= Boolean(ok); return ok; });
        });
        if (added && value === 'smartroom') openSmartroomForm();
    });
    return btn;
}

function refreshThemesBtns() {
    const themesBody = themesEl('themes_body');
    const tagsBody = themesEl('tags_body');

    // Таблица обновляется в фоне: отмеченные теги и открытый раздел при этом не сбрасываем
    const checked = new Set([...document.querySelectorAll('input[name="tagcheck"]:checked')].map((cb) => cb.value));
    const openName = document.querySelector('.theme-page.is-open')
        && themesEl('themesHeading').textContent;

    themesBody.replaceChildren();
    tagsBody.replaceChildren();

    let pageId = -1;
    let page = null;
    let inTags = false;

    tableth.forEach((row) => {
        const [type, label, title, fontSize] = row;

        if (type === '') { inTags = false; return; }
        if (type === 'Тэги') { inTags = true; return; }

        if (type === 'Темы') {
            pageId++;
            inTags = false;
            const { icon, name } = splitThemeLabel(label);

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'theme-main-btn';
            btn.dataset.pageId = pageId;
            btn.dataset.name = name;
            btn.style.setProperty('--hue', THEME_SECTION_HUES[pageId % THEME_SECTION_HUES.length]);
            if (title) btn.title = title;

            const iconEl = document.createElement('span');
            iconEl.className = 'af-theme-icon';
            iconEl.setAttribute('aria-hidden', 'true');
            fillThemeIcon(iconEl, name, icon);
            const text = document.createElement('span');
            text.className = 'af-theme-text';
            text.textContent = name;
            applyTableFont(text, fontSize);
            text.append(document.createElement('small'));
            btn.append(iconEl, text);

            const id = pageId;
            btn.addEventListener('click', () => openThemePage(id));

            page = document.createElement('div');
            page.id = `page_${pageId}`;
            page.className = 'theme-page';
            themesBody.append(btn, page);
            return;
        }

        if (!inTags && page) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'searchSubthemes';
            btn.dataset.theme = pageId;
            btn.textContent = type;
            btn.value = label;
            if (title) btn.title = title;
            applyTableFont(btn, fontSize);
            btn.addEventListener('click', () => applyThemeFrom(btn));
            page.append(btn);
            return;
        }

        const tagBtn = createTagButton(type, label, title);
        applyTableFont(tagBtn, fontSize);
        if (KCThemesFlag !== 0) {
            tagsBody.append(tagBtn);
            return;
        }

        const wrapper = document.createElement('div');
        wrapper.className = 'af-tag-row';
        // Нажимать можно на всю область вокруг галочки, а не только на неё
        const hit = document.createElement('label');
        hit.className = 'af-check-hit';
        hit.title = 'Отметить, чтобы поставить несколько тегов вместе';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.name = 'tagcheck';
        checkbox.className = 'af-checkbox';
        checkbox.value = label;
        checkbox.checked = checked.has(String(label));
        checkbox.setAttribute('aria-label', `Отметить тег «${type}»`);
        hit.append(checkbox);
        wrapper.append(hit, tagBtn);
        tagsBody.append(wrapper);
    });

    document.querySelectorAll('.theme-main-btn').forEach((btn) => {
        const count = themesEl(`page_${btn.dataset.pageId}`).children.length;
        btn.querySelector('small').textContent = themesCountText(count);
        if (openName && btn.dataset.name === openName) themesEl(`page_${btn.dataset.pageId}`).classList.add('is-open');
    });

    document.querySelectorAll('.thonlyfortp').forEach((el) => {
        el.style.display = KCThemesFlag === 1 ? 'none' : '';
    });

    updateMultitagButton();
    renderFoundThemes();
    renderRecentThemes();
}

// ===== ТЕГИ =====
const checkedTags = () => [...document.querySelectorAll('input[name="tagcheck"]:checked')].map((cb) => cb.value);

function updateMultitagButton() {
    const btn = themesEl('multitag');
    if (btn.dataset.state) return; // сейчас показан результат отправки
    const count = checkedTags().length;
    btn.disabled = !count;
    btn.textContent = count ? `Поставить теги: ${count}` : 'Отметьте теги галочками';
}

function clearTagSelection() {
    document.querySelectorAll('input[name="tagcheck"]').forEach((cb) => { cb.checked = false; });
    updateMultitagButton();
}

themesEl('tags_body').addEventListener('change', updateMultitagButton);

themesEl('multitag').addEventListener('click', async (e) => {
    themesSyncChat(); // чат сменился — галочки уже не для него
    const btn = e.currentTarget;
    const tags = checkedTags();
    if (!tags.length || btn.dataset.state) return;

    btn.textContent = 'Ставлю теги…';
    const ok = await runThemeAction(btn, (chatId) =>
        changeChatTags(chatId, { add: tags }));

    if (ok) {
        if (tags.includes('smartroom')) openSmartroomForm();
        clearTagSelection();
        btn.textContent = `Готово, тегов: ${tags.length}`;
    }
    setTimeout(updateMultitagButton, ok ? 1600 : 0);
    if (!ok) setTimeout(updateMultitagButton, 1600);
});

// ===== ПОИСК =====
const searchForm = (text) => text.toLowerCase().replace(/ё/g, 'е');

function renderFoundThemes() {
    const words = searchForm(themesEl('search4Theme').value).split(/\s+/).filter(Boolean);
    const found = themesEl('foundSubthemes');
    found.replaceChildren();
    if (!words.length) return;

    let lastSection = null;
    document.querySelectorAll('#themes_body .searchSubthemes').forEach((source) => {
        const section = sectionNameOf(source);
        // Слова в любом порядке, ищем и по разделу: «оплата» покажет все темы оплаты
        const text = searchForm(`${section} ${source.textContent}`);
        if (!words.every((word) => text.includes(word))) return;

        if (section !== lastSection) {
            const group = document.createElement('div');
            group.className = 'af-found-group';
            group.textContent = section;
            found.append(group);
            lastSection = section;
        }
        const btn = source.cloneNode(true);
        delete btn.dataset.state;
        btn.addEventListener('click', () => applyThemeFrom(btn));
        found.append(btn);
    });

    if (!found.children.length) {
        const empty = document.createElement('div');
        empty.className = 'af-empty';
        empty.textContent = 'Такой темы нет. Попробуйте другое слово.';
        found.append(empty);
    }
}

function resetSearch() {
    themesEl('search4Theme').value = '';
    renderFoundThemes();
    syncThemesView();
}

themesEl('search4Theme').addEventListener('input', () => { renderFoundThemes(); syncThemesView(); });
themesEl('clearThemeSearch').addEventListener('click', () => { resetSearch(); themesEl('search4Theme').focus(); });
themesEl('ClearSmartroomData').addEventListener('click', () => { clearTagSelection(); resetSearch(); });
themesEl('backtomenu').addEventListener('click', () => openThemePage(null));

// ===== JIRA =====
async function sendJiraLink() {
    const input = themesEl('linktojiracoment');
    const link = input.value.trim();
    if (!link) {
        input.focus();
        return;
    }
    const ok = await runThemeAction(themesEl('linktojirasend'), async (chatId) => {
        const withNote = window.location.href.includes('tickets/assigned');
        // Заметка — только после записи ссылки, иначе повтор после сбоя создаёт вторую такую же
        if (!await setChatPayload(chatId, [{ name: 'taskUrl', value: link }], 'Ссылка на задачу не записана в чат')) return false;
        return withNote ? sendCommentQuiet(link, chatId) : true;
    });
    if (ok) input.value = '';
}
themesEl('linktojirasend').addEventListener('click', sendJiraLink);
themesEl('linktojiracoment').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendJiraLink(); });

// ===== ОБНОВЛЕНИЕ ИЗ ТАБЛИЦЫ =====
themesEl('getnewthdata').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (btn.dataset.state) return;
    btn.dataset.state = 'busy';
    const ok = await startThemes().catch(() => false);
    btn.dataset.state = ok ? 'done' : 'error';
    if (!ok) themesNotify('Темы не обновились, показан прошлый список', 'error');
    setTimeout(() => { delete btn.dataset.state; }, 1500);
});

// Загрузка — после объявления всего, что нужно для отрисовки
startThemes();
