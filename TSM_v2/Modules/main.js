/* =========================================================
   TSM Main Menu
   ========================================================= */

const win_addMenu = `
<div class="tsm-menu-container">
    <div class="tsm-menu-head">
        <div class="tsm-menu-brand">
            <span class="tsm-menu-logo">TSM</span>
            <span class="tsm-menu-hotkey" title="Открыть/закрыть меню">Alt + 0</span>
        </div>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" id="hidemainmenu" title="Скрыть меню" aria-label="Скрыть меню">${tsmIcon("close")}</button>
    </div>
    <div id="mainmenu" class="tsm-menu">
        <button type="button" id="openchataddmenu" class="tsm-menu-item">
            <span class="tsm-menu-icon">${tsmIcon("chat")}</span>
            <span class="tsm-menu-text">Меню чата</span>
        </button>
        <button type="button" id="openlesinfomenu" class="tsm-menu-item">
            <span class="tsm-menu-icon">${tsmIcon("info")}</span>
            <span class="tsm-menu-text">Инфо комнаты</span>
        </button>
        <button type="button" id="openstudentsmenu" class="tsm-menu-item">
            <span class="tsm-menu-icon">${tsmIcon("user")}</span>
            <span class="tsm-menu-text">Ученики (в ЛКП)</span>
        </button>
        <button type="button" id="openexercisesmenu" class="tsm-menu-item tsm-menu-item-sub">
            <span class="tsm-menu-icon">${tsmIcon("target")}</span>
            <span class="tsm-menu-text">Упражнения</span>
        </button>
        <button type="button" id="VocabularyMenu" class="tsm-menu-item" title="Работа со словарём ученика">
            <span class="tsm-menu-icon">${tsmIcon("book")}</span>
            <span class="tsm-menu-text">Словарь</span>
        </button>
        <button type="button" id="ErrorMonitorMenu" class="tsm-menu-item" title="Ошибки 4xx / 5xx и сетевые сбои этой вкладки с расшифровкой">
            <span class="tsm-menu-icon">${tsmIcon("alert")}</span>
            <span class="tsm-menu-text">Монитор ошибок</span>
            <span id="errMonMenuBadge" class="tsm-menu-badge tsm-hidden"></span>
        </button>
    </div>
    <div id="exercisesmenu" class="tsm-menu tsm-hidden">
        <button type="button" id="backmainmenufromexercises" class="tsm-menu-back">${tsmIcon("arrow-left", 13)} Упражнения</button>
        <button type="button" id="exercisekysmart" class="tsm-menu-item">
            <span class="tsm-menu-icon">${tsmIcon("monitor")}</span>
            <span class="tsm-menu-text">Smartroom</span>
        </button>
        <button type="button" id="exercisesttc" class="tsm-menu-item">
            <span class="tsm-menu-icon">${tsmIcon("layers")}</span>
            <span class="tsm-menu-text">TTC</span>
        </button>
        <button type="button" id="exercisesComplect" class="tsm-menu-item">
            <span class="tsm-menu-icon">${tsmIcon("package")}</span>
            <span class="tsm-menu-text">Комплектации</span>
        </button>
        <button type="button" id="exercisesRevisionFix" class="tsm-menu-item" title="Обновить ревизию слайдов сразу у списка учеников">
            <span class="tsm-menu-icon">${tsmIcon("tool")}</span>
            <span class="tsm-menu-text">Масс-фикс ревизий</span>
        </button>
    </div>
</div>`;

const wintAddMenu = createTSMWindow("AFMS_addMenu", "winTopAddMenu", "winLeftAddMenu", win_addMenu);
wintAddMenu.className = "tsm-window tsm-window-main";

function showMainMenuSection(sectionId) {
    document.getElementById("mainmenu").classList.toggle("tsm-hidden", sectionId !== "mainmenu");
    document.getElementById("exercisesmenu").classList.toggle("tsm-hidden", sectionId !== "exercisesmenu");
}

function openMainMenu(x, y) {
    showMainMenuSection("mainmenu");
    wintAddMenu.style.display = "block";
    if (x != null && y != null) {
        /* Меню открывается у курсора, но не вылезает за край экрана */
        const width = wintAddMenu.offsetWidth || 260;
        const height = wintAddMenu.offsetHeight || 340;
        wintAddMenu.style.left = `${tsmClamp(x - width / 2, 8, window.innerWidth - width - 8)}px`;
        wintAddMenu.style.top = `${tsmClamp(y + 8, 8, window.innerHeight - height - 8)}px`;
    }
    token = parsePageCookies();
}

function closeMainMenu() {
    wintAddMenu.style.display = "none";
}

/* Двойной клик открывает меню в любой точке страницы. Не срабатывает только там, где
   двойной клик нужен самой странице: внутри окон TSM и в полях ввода.
   Слушатели висят на window в фазе перехвата, поэтому их не глушит stopPropagation
   страницы, а клик по пустому месту вне <body> тоже ловится. */
const MENU_EDITABLE_SELECTOR = 'input, textarea, select, option, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]';

window.addEventListener("dblclick", (event) => {
    const path = event.composedPath();
    /* composedPath()[0] — настоящая цель внутри shadow DOM (event.target ретаргетится на хост) */
    if (path.includes(tsmShadowRoot.host)) return;
    const target = path[0];
    if (target instanceof Element && (target.isContentEditable || target.closest(MENU_EDITABLE_SELECTOR))) return;
    openMainMenu(event.clientX, event.clientY);
}, true);

window.addEventListener("click", (event) => {
    if (wintAddMenu.style.display !== "none" && !event.composedPath().includes(wintAddMenu)) closeMainMenu();
}, true);

document.addEventListener("keydown", (event) => {
    if (event.altKey && (event.code === "Numpad0" || event.code === "Digit0")) {
        event.preventDefault();
        if (wintAddMenu.style.display === "none") openMainMenu();
        else closeMainMenu();
    }
});

document.getElementById("hidemainmenu").onclick = closeMainMenu;
document.getElementById("openexercisesmenu").onclick = () => showMainMenuSection("exercisesmenu");
document.getElementById("backmainmenufromexercises").onclick = () => showMainMenuSection("mainmenu");

/* Обработчики из других модулей привязываем лениво: main.js грузится первым,
   и функции модулей объявляются позже. Если модуль не загрузился (упал при
   выполнении), клик не бросает ReferenceError, а показывает подсказку. */
function safeMenuCall(fnName) {
    return () => {
        if (typeof window[fnName] === "function") window[fnName]();
        else createNotify(`Модуль «${fnName}» не загрузился — обновите страницу (F5)`, "error");
    };
}

document.getElementById("openchataddmenu").onclick = safeMenuCall("OpenAddChatMenu");
document.getElementById("openlesinfomenu").onclick = safeMenuCall("OpenLessonInfoMenu");
document.getElementById("openstudentsmenu").onclick = safeMenuCall("OpenStudentsMenu");
document.getElementById("VocabularyMenu").onclick = safeMenuCall("OpenVocabularyMenu");
document.getElementById("ErrorMonitorMenu").onclick = safeMenuCall("OpenErrorMonitor");
document.getElementById("exercisekysmart").onclick = safeMenuCall("OpenExercisesSmartroom");
document.getElementById("exercisesttc").onclick = safeMenuCall("OpenExercisesTTC");
document.getElementById("exercisesComplect").onclick = safeMenuCall("OpenExercisesComplect");
document.getElementById("exercisesRevisionFix").onclick = safeMenuCall("OpenRevisionFix");

/* ID текущего пользователя (кэшируется на время жизни страницы) */
let tsmUserIdPromise = null;
function getUserId() {
    if (!tsmUserIdPromise) {
        tsmUserIdPromise = (async () => {
            try {
                /* Прямой запрос из контент-скрипта — работает, пока API отдаёт CORS-заголовки для origin страницы */
                const response = await fetch("https://rooms-vimbox.skyeng.ru/users/api/v2/auth/config", {
                    credentials: "include",
                    method: "POST"
                });
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return String((await response.json())?.user?.id || "");
            } catch (error) {
                console.error("[TSM] Не удалось получить ID пользователя:", error);
                tsmUserIdPromise = null;
                return "";
            }
        })();
    }
    return tsmUserIdPromise;
}

function addOption(oListbox, text, value) {
    const oOption = document.createElement("option");
    oOption.textContent = text;
    oOption.value = value;
    oListbox.appendChild(oOption);
}
