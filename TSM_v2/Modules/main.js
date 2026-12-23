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
        <button type="button" id="ErrorMonitorMenu" class="tsm-menu-item" title="Ошибки 4xx / 5xx (кроме 400 и 404) и сетевые сбои этой вкладки с расшифровкой">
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
    tsmById("mainmenu").classList.toggle("tsm-hidden", sectionId !== "mainmenu");
    tsmById("exercisesmenu").classList.toggle("tsm-hidden", sectionId !== "exercisesmenu");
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

/* Двойной клик открывает меню в любой точке страницы, в том числе в полях ввода и на выделенном
   тексте. Исключение одно — окна самого TSM, чтобы меню не переоткрывалось поверх них.
   Слушатели висят на window в фазе перехвата, поэтому их не глушит stopPropagation
   страницы, а клик по пустому месту вне <body> тоже ловится. */
window.addEventListener("dblclick", (event) => {
    if (event.composedPath().includes(tsmShadowRoot.host)) return;
    openMainMenu(event.clientX, event.clientY);
}, true);

window.addEventListener("click", (event) => {
    if (wintAddMenu.style.display !== "none" && !event.composedPath().includes(wintAddMenu)) closeMainMenu();
}, true);

/* Фаза перехвата — чтобы сочетание работало и там, где страница сама останавливает событие */
window.addEventListener("keydown", (event) => {
    if (event.altKey && (event.code === "Numpad0" || event.code === "Digit0")) {
        event.preventDefault();
        if (wintAddMenu.style.display === "none") {
            openMainMenu();
            focusMenuItem(0);
        } else closeMainMenu();
    }
}, true);

/* Клавиатура: Alt+0 ставит фокус на первый пункт, дальше — стрелки, Home и End */
function visibleMenuItems() {
    return Array.from(wintAddMenu.querySelectorAll(".tsm-menu:not(.tsm-hidden) button"));
}

function focusMenuItem(index) {
    const items = visibleMenuItems();
    if (items.length) items[(index + items.length) % items.length].focus();
}

wintAddMenu.addEventListener("keydown", (event) => {
    const index = visibleMenuItems().indexOf(tsmShadowRoot.activeElement);
    const next = { ArrowDown: index + 1, ArrowUp: index < 0 ? -1 : index - 1, Home: 0, End: -1 }[event.key];
    if (next === undefined || event.altKey) return;
    event.preventDefault();
    focusMenuItem(next);
});

tsmById("hidemainmenu").onclick = closeMainMenu;
tsmById("openexercisesmenu").onclick = (event) => {
    showMainMenuSection("exercisesmenu");
    if (event.detail === 0) focusMenuItem(1);
};
tsmById("backmainmenufromexercises").onclick = (event) => {
    showMainMenuSection("mainmenu");
    if (event.detail === 0) focusMenuItem(0);
};

/* Обработчики из других модулей привязываем лениво: main.js грузится первым,
   и функции модулей объявляются позже. Если модуль не загрузился (упал при
   выполнении), клик не бросает ReferenceError, а показывает подсказку. */
function safeMenuCall(fnName) {
    return () => {
        /* Инструмент выбран — меню больше не нужно и не должно торчать из-под окна */
        closeMainMenu();
        if (typeof window[fnName] === "function") window[fnName]();
        else createNotify(`Модуль «${fnName}» не загрузился — обновите страницу (F5)`, "error");
    };
}

tsmById("openchataddmenu").onclick = safeMenuCall("OpenAddChatMenu");
tsmById("openlesinfomenu").onclick = safeMenuCall("OpenLessonInfoMenu");
tsmById("openstudentsmenu").onclick = safeMenuCall("OpenStudentsMenu");
tsmById("VocabularyMenu").onclick = safeMenuCall("OpenVocabularyMenu");
tsmById("ErrorMonitorMenu").onclick = safeMenuCall("OpenErrorMonitor");
tsmById("exercisekysmart").onclick = safeMenuCall("OpenExercisesSmartroom");
tsmById("exercisesttc").onclick = safeMenuCall("OpenExercisesTTC");
tsmById("exercisesComplect").onclick = safeMenuCall("OpenExercisesComplect");
tsmById("exercisesRevisionFix").onclick = safeMenuCall("OpenRevisionFix");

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
