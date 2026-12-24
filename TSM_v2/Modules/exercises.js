/* =========================================================
   TSM Exercises — Smartroom, TTC, Комплектации
   ========================================================= */

const EMPHASIS_ICONS = { writing: tsmIcon("pencil", 12), pronunciation: tsmIcon("headphones", 12), speaking: tsmIcon("mic", 12) };

/* ---------- Разметка окон ---------- */

const identityStripHTML = (suffix) => `
<div class="tsm-id-panel">
    <div class="tsm-id-grid">
        <section class="tsm-id-card" aria-label="Ученик">
            <div class="tsm-id-top">
                <span class="tsm-ident-badge tsm-ident-badge-student">${tsmIcon("grad", 15)}Ученик</span>
                <span class="tsm-id-name" id="studname${suffix}"></span>
                <select class="tsm-select tsm-select-student tsm-hidden" id="studselect${suffix}" title="Выбор ученика"></select>
            </div>
            <div class="tsm-id-fields">
                <span class="tsm-id-field" id="studserviceid${suffix}" data-icon="package" title="ID услуги"></span>
                <span class="tsm-id-field" id="studid${suffix}" data-icon="hash" title="ID ученика"></span>
                ${suffix ? `<span class="tsm-id-field" id="groupid${suffix}" data-icon="users" title="ID группы"></span>` : ""}
            </div>
        </section>
        <section class="tsm-id-card tsm-id-card-teacher" aria-label="Преподаватель">
            <div class="tsm-id-top">
                <span class="tsm-ident-badge tsm-ident-badge-teacher">${tsmIcon("monitor", 15)}Преподаватель</span>
                <span class="tsm-id-name" id="teachname${suffix}"></span>
            </div>
            <div class="tsm-id-fields">
                <span class="tsm-id-field" id="teachdid${suffix}" data-icon="hash" title="ID преподавателя"></span>
            </div>
        </section>
    </div>
    ${suffix ? `<div class="tsm-id-meta">
        <span class="tsm-id-status" id="RoomStatus"></span>
        <span class="tsm-id-variant tsm-hidden" id="variantIdComplectChip" title="variantId комплекта">${tsmIcon("layers", 14)}<span class="tsm-chip-label">variantId</span><span id="variantIdValue"></span></span>
    </div>` : ""}
</div>`;

const win_kidsExercises = `
<div class="tsm-window-grab">
    <div class="tsm-window-header">
        <span class="tsm-window-title">${tsmIcon("monitor", 15)} Smartroom</span>
        <label class="tsm-checkbox-label" title="Не показывать темы без карточек">
            <input type="checkbox" id="hideNullCards">Скрыть пустые темы
        </label>
        <span class="tsm-toolbar-spacer"></span>
        <button type="button" class="tsm-btn tsm-btn-icon" id="RefreshInfoExerciseKids" title="Подставить ссылку текущей страницы" aria-label="Подставить ссылку текущей страницы">${tsmIcon("refresh")}</button>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" title="Скрыть" aria-label="Скрыть" id="hideExercisesSkysmartMenu">${tsmIcon("close")}</button>
    </div>
    <div class="tsm-input-group">
        <input id="roomhashhwkids" class="tsm-input" autocomplete="off" placeholder="Ссылка на комнату или домашку">
        <button type="button" class="tsm-btn" id="getroomdatakids">Загрузить</button>
    </div>
    <div id="identityKids" class="tsm-hidden">${identityStripHTML("")}</div>
    <div id="exercisebarskysmart" class="tsm-exercise-bar"></div>
</div>`;

const win_TTCExercises = `
<div class="tsm-window-grab">
    <div class="tsm-window-header">
        <span class="tsm-window-title">${tsmIcon("layers", 15)} TTC</span>
        <span class="tsm-toolbar-spacer"></span>
        <button type="button" class="tsm-btn tsm-btn-icon" id="RefreshInfoExerciseTTC" title="Подставить хеш текущей страницы" aria-label="Подставить хеш текущей страницы">${tsmIcon("refresh")}</button>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" title="Скрыть" aria-label="Скрыть" id="hideExercisesTTCMenu">${tsmIcon("close")}</button>
    </div>
    <div class="tsm-input-group">
        <input id="roomhashttc" class="tsm-input" autocomplete="off" placeholder="Хеш комнаты TTC">
        <button type="button" class="tsm-btn" id="getroomdatattc">Загрузить</button>
    </div>
    <div id="exercisebarttc" class="tsm-exercise-bar"></div>
</div>`;

const win_complectationExercises = `
<div class="tsm-window-grab">
    <div class="tsm-window-header">
        <span class="tsm-window-title">${tsmIcon("package", 15)} Комплектации</span>
        <span class="tsm-toolbar-spacer"></span>
        <button type="button" class="tsm-btn tsm-btn-icon" id="RefreshInfoExerciseComplect" title="Подставить ссылку текущей страницы" aria-label="Подставить ссылку текущей страницы">${tsmIcon("refresh")}</button>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" id="hideExercisesComplectMenu" title="Скрыть" aria-label="Скрыть">${tsmIcon("close")}</button>
    </div>
    <div class="tsm-input-group">
        <input id="roomhashhwComplect" class="tsm-input" autocomplete="off" placeholder="Ссылка на комнату">
        <button type="button" class="tsm-btn" id="getroomdataComplect">Загрузить</button>
    </div>
    <div id="identityComplect" class="tsm-hidden">${identityStripHTML("Complect")}</div>
    <div id="exercisebarComplect" class="tsm-exercise-bar"></div>
</div>`;

const wintExercSkysmart = createTSMWindow("AFMS_SkysmartExercInfo", "winTopexercisesSkysmart", "winLeftexercisesSkysmart", win_kidsExercises);
wintExercSkysmart.className = "tsm-window tsm-window-exercises";

const wintExercTTC = createTSMWindow("AFMS_TTCExercInfo", "winTopexercisesTTC", "winLeftexercisesTTC", win_TTCExercises);
wintExercTTC.className = "tsm-window tsm-window-exercises";

const wintComplect = createTSMWindow("AFMS_Complect", "winTopComplect", "winLeftComplect", win_complectationExercises);
wintComplect.className = "tsm-window tsm-window-exercises";

/* ---------- Общие помощники ---------- */

const EMPTY_ROOM_HINT = tsmEmptyState("monitor", "Комната не открыта", "Откройте комнату ученика или вставьте ссылку на неё и нажмите «Загрузить»");

/* Разбор ссылки вида https://vimbox.skyeng.ru/kids/<subject>/room/<hash>
   (и /kids/<subject>/room/test/<hash> для тестовых комнат) */
function parseKidsRoomLink(raw) {
    const value = String(raw || "").trim();
    if (!value) throw new Error("Вставьте ссылку на комнату");
    let url;
    try {
        url = new URL(value, location.origin);
    } catch {
        throw new Error("Некорректная ссылка на комнату");
    }
    const parts = url.pathname.split("/").filter(Boolean);
    const subject = parts[1];
    const isTest = parts[3] === "test";
    const hash = isTest ? parts[4] : parts[3];
    if (!subject || !hash || parts[0] !== "kids") throw new Error("Ссылка не похожа на ссылку комнаты /kids/…/room/…");
    return { subject, hash, isTest };
}

/* Ссылка ведёт на уже загруженную комнату — повторно грузить её при открытии окна не нужно */
function isSameKidsRoom(link, room) {
    if (!room) return false;
    try {
        const parsed = parseKidsRoomLink(link);
        return parsed.subject === room.subject && parsed.hash === room.hash;
    } catch { return false; }
}

/* План нужного ученика. Порядок учеников в lessonCards и homeworkCards может не совпадать,
   поэтому ищем по userId; номер строки — запасной вариант, если API не вернул userId. */
function planForStudent(blocks, userId, fallbackIndex = -1) {
    const list = Array.isArray(blocks) ? blocks : [];
    const own = list.find((block) => block?.userId != null && String(block.userId) === String(userId));
    if (own) return own;
    return list.some((block) => block?.userId != null) ? null : list[fallbackIndex] ?? null;
}

function looksLikeKidsRoom(link) {
    try { parseKidsRoomLink(link); return true; } catch { return false; }
}

function cmsLessonLink(subject, lessonId, stepId) {
    const base = `https://cms.skyeng.ru/${subject}/cms/lesson/${lessonId}`;
    return stepId ? `${base}/cards/${stepId}/edit` : base;
}

function normalizeCard(card) {
    let completeness = card.completeness;
    let score = card.score;
    if (completeness === 100 && score == null) score = 100;
    if (completeness == null) return { completeness: "—", score: "—", done: false, empty: true };
    return { completeness, score: score ?? "—", done: completeness >= 100, empty: false };
}

function cardDisplayName(card) {
    const icon = EMPHASIS_ICONS[card.emphasis];
    return escapeHTML(card.name) + (icon ? ` <span class="tsm-emphasis" title="${escapeHTML(card.emphasis)}">${icon}</span>` : "");
}

/* Заголовок колонки с цветной иконкой; без подписи — только иконка (с подсказкой) */
function thHTML(icon, label, title = "") {
    const tip = title || label;
    return `<th title="${escapeHTML(tip)}"><span class="tsm-th">${tsmIcon(icon, 14)}${label ? `<span>${escapeHTML(label)}</span>` : ""}</span></th>`;
}

function categoryStatsHTML(block) {
    if (!block) return "";
    return `<div class="tsm-stats">
        <div class="tsm-stat"><span class="tsm-stat-icon tsm-stat-icon-ok">${tsmIcon("cards-done", 20)}</span><span class="tsm-stat-text"><span class="tsm-stat-value">${escapeHTML(block.completedCardsCount ?? 0)}<span class="tsm-stat-of">/${escapeHTML(block.cardsCount ?? 0)}</span></span><span class="tsm-stat-label">карточек завершено</span></span></div>
        <div class="tsm-stat"><span class="tsm-stat-icon tsm-stat-icon-accent">${tsmIcon("gauge", 20)}</span><span class="tsm-stat-text"><span class="tsm-stat-value">${escapeHTML(block.completeness ?? 0)}%</span><span class="tsm-stat-label">выполнено</span></span></div>
        <div class="tsm-stat"><span class="tsm-stat-icon tsm-stat-icon-warn">${tsmIcon("trophy", 20)}</span><span class="tsm-stat-text"><span class="tsm-stat-value">${escapeHTML(block.score ?? "—")}</span><span class="tsm-stat-label">баллов из 100</span></span></div>
    </div>`;
}

function collapsibleHTML(title, count, inner, open = false) {
    return `<div class="tsm-collapsible${open ? " active" : ""}" role="button" tabindex="0" aria-expanded="${open}">
        <span class="tsm-collapsible-title">${tsmTitleHTML(title)}</span>${count != null ? `<span class="tsm-collapsible-count">${count}</span>` : ""}
    </div>
    <div class="tsm-slide-box${open ? "" : " tsm-hidden"}">${inner}</div>`;
}

/* Перерисовка с сохранением раскрытых секций */
function renderKeepingSections(container, html) {
    const title = (head) => head.querySelector(".tsm-collapsible-title").textContent;
    const open = new Set(Array.from(container.querySelectorAll(".tsm-collapsible.active"), title));
    container.innerHTML = html;
    container.querySelectorAll(".tsm-collapsible").forEach((head) => {
        if (!open.has(title(head))) return;
        head.classList.add("active");
        head.setAttribute("aria-expanded", "true");
        head.nextElementSibling.classList.remove("tsm-hidden");
    });
}

/* Один обработчик на контейнер: раскрытие секций + действия по data-action */
function bindExerciseContainer(container, actions) {
    const toggle = (head) => {
        const box = head.nextElementSibling;
        const open = box.classList.contains("tsm-hidden");
        box.classList.toggle("tsm-hidden", !open);
        head.classList.toggle("active", open);
        head.setAttribute("aria-expanded", String(open));
    };
    container.addEventListener("click", (event) => {
        const head = event.target.closest(".tsm-collapsible");
        if (head && container.contains(head)) {
            toggle(head);
            return;
        }
        const actionEl = event.target.closest("[data-action]");
        if (actionEl && actions[actionEl.dataset.action]) actions[actionEl.dataset.action](actionEl);
    });
    container.addEventListener("keydown", (event) => {
        const head = event.target.closest(".tsm-collapsible");
        if (head && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            toggle(head);
        }
    });
}

function setChip(elementId, label, value, copyable = true) {
    const el = tsmById(elementId);
    if (!el) return;
    if (value == null || value === "") {
        el.classList.add("tsm-hidden");
        return;
    }
    el.classList.remove("tsm-hidden");
    const icon = el.dataset.icon ? tsmIcon(el.dataset.icon, 14) : "";
    el.innerHTML = `${icon}<span class="tsm-chip-label">${escapeHTML(label)}</span>${escapeHTML(value)}`;
    if (copyable) markCopyable(el, String(value));
}

function renderIdentity(suffix, student, teacher, extra = {}, students = [], onSelectStudent = null) {
    const nameChip = tsmById(`studname${suffix}`);
    const select = tsmById(`studselect${suffix}`);

    if (students && students.length > 1) {
        nameChip?.classList.add("tsm-hidden");
        select?.classList.remove("tsm-hidden");
        if (select) {
            select.innerHTML = students.map((s) =>
                `<option value="${escapeHTML(s.userId)}" ${String(s.userId) === String(student?.userId) ? "selected" : ""}>${escapeHTML(s.name || s.userId)}</option>`
            ).join("");
            select.onchange = (e) => {
                onSelectStudent?.(e.target.value);
            };
        }
    } else {
        select?.classList.add("tsm-hidden");
        nameChip?.classList.remove("tsm-hidden");
        setChip(`studname${suffix}`, "ученик", student?.name, false);
    }

    setChip(`studserviceid${suffix}`, "услуга", student?.educationServiceId);
    setChip(`studid${suffix}`, "ID", student?.userId);
    setChip(`teachname${suffix}`, "преподаватель", teacher?.name, false);
    setChip(`teachdid${suffix}`, "ID", teacher?.userId);
    if (suffix) setChip(`groupid${suffix}`, "группа", extra.groupId);
}

function splitParticipants(participants = []) {
    const students = participants.filter((p) => p.role === "student");
    const teacher = participants.find((p) => p.role !== "student") || null;
    return { students, student: students[0] || null, teacher };
}

async function fetchJson(url, options = {}) {
    const response = await fetch(url, { credentials: "include", ...options });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

/* =========================================================
   Smartroom
   ========================================================= */

const smartroomState = { data: null, room: null, selectedStudentId: null };

const hideNullCardsCheckbox = tsmById("hideNullCards");
hideNullCardsCheckbox.checked = tsmGetSetting("Nullcards") !== "0";
tsmSettingsReady.then(() => { hideNullCardsCheckbox.checked = tsmGetSetting("Nullcards") !== "0"; });
hideNullCardsCheckbox.addEventListener("change", function () {
    tsmSetSetting("Nullcards", this.checked ? "1" : "0");
    /* Перерисовываем из уже загруженных данных — без повторного запроса */
    if (smartroomState.data) renderSmartroom();
});

/* Шаг запрашивается у API предмета комнаты, как в «Комплектациях» и «Масс-фиксе».
   variantId есть не у всех комнат: без него contentGroupId — просто id шага */
async function LoadStep(apiName, stepUuid, variantId) {
    const payload = { stepUuid, last: true, language: "ru", baseDomain: "skyeng.ru" };
    if (variantId) payload.variantId = variantId;
    const data = await fetchJson(`https://api-${apiName}.skyeng.ru/api/student-cabinet/v1/step-store/load-step`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload)
    });
    if (data?.id == null) throw new Error("load-step не вернул id шага");
    return variantId ? `${data.id}_${variantId}` : String(data.id);
}

async function ResetStepProgress(apiName, userId, contentGroupId, roomHash) {
    try {
        const response = await fetch(`https://api-${apiName}.skyeng.ru/api/v1/store-blocks/delete`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json", "Accept": "application/json" },
            body: JSON.stringify({ userId, contentGroupId, roomHash })
        });
        if (!response.ok) console.error("[TSM] store-blocks/delete:", response.status, response.statusText);
        return response.ok;
    } catch (err) {
        console.error("[TSM] Сбой store-blocks/delete:", err);
        return false;
    }
}

function smartroomCategoryHTML(title, block, subject, isHomework) {
    if (!block) return "";
    const hideEmpty = tsmGetSetting("Nullcards") !== "0";
    let rows = "";

    (block.themes || []).forEach((theme) => {
        const cards = theme.cards || [];
        if (hideEmpty && cards.length === 0) return;
        const lessonId = escapeHTML(theme.meta?.contentLessonId);
        rows += `<tr class="tsm-theme-row"><td colspan="${isHomework ? 8 : 7}">
            <div class="tsm-theme-title">
                <button type="button" class="tsm-btn-save" data-action="copy-cms" data-subtype="${escapeHTML(subject)}" data-lessonid="${lessonId}" title="Скопировать ссылку на урок в CMS" aria-label="Скопировать ссылку на урок в CMS">${tsmIcon("link", 14)}</button>
                <span class="tsm-theme-name" title="${escapeHTML(theme.name)}">${escapeHTML(theme.name)}</span>
            </div>
        </td></tr>`;

        cards.forEach((card, idx) => {
            const { completeness, score, done, empty } = normalizeCard(card);
            const cellClass = empty ? "" : (done ? "tsm-cell-success" : "tsm-cell-warn");
            rows += `<tr class="tsm-card-row">
                <td class="tsm-table-cell-center tsm-cell-num">${idx + 1}</td>
                <td class="tsm-card-name">${cardDisplayName(card)}</td>
                <td class="tsm-table-cell-center">${escapeHTML(score)}</td>
                <td class="tsm-table-cell-center ${cellClass}">${escapeHTML(completeness)}</td>
                <td class="tsm-table-cell-center"><button type="button" class="tsm-btn-save" data-action="copy-cms" data-subtype="${escapeHTML(subject)}" data-lessonid="${lessonId}" data-stepid="${escapeHTML(card.id)}" title="Скопировать ссылку на слайд в CMS" aria-label="Скопировать ссылку на слайд в CMS">${tsmIcon("link", 14)}</button></td>
                <td class="tsm-table-cell-center tsm-text-xs">${toMoscowTime(card.sentAt)}</td>
                <td class="tsm-table-cell-center tsm-text-xs">${toMoscowTime(card.scoreUpdatedAt)}</td>
                ${isHomework ? `<td class="tsm-table-cell-center"><button type="button" class="tsm-btn-reset" data-action="reset-progress" data-stepuuid="${escapeHTML(card.stepUuid)}" data-variantid="${escapeHTML(card.variantId ?? theme.variantId ?? block.variantId ?? "")}" data-cardname="${escapeHTML(card.name)}" title="Сбросить прогресс ученика по слайду" aria-label="Сбросить прогресс ученика по слайду">${tsmIcon("reset", 14)}</button></td>` : ""}
            </tr>`;
        });
    });

    const table = `<div class="tsm-table-scroll"><table class="tsm-slide-table">
        <thead><tr class="tsm-table-header">
            ${thHTML("hash", "", "Номер")}${thHTML("slide", "Слайд")}${thHTML("star", "Балл")}${thHTML("percent", "", "Процент выполнения")}${thHTML("link", "CMS")}${thHTML("calendar-check", "Задано")}${thHTML("clock-refresh", "Скор обновлён")}
            ${isHomework ? thHTML("reset", "Сброс") : ""}
        </tr></thead>
        <tbody>${rows || `<tr><td colspan="8" class="tsm-table-empty">Нет карточек</td></tr>`}</tbody>
    </table></div>`;

    return collapsibleHTML(title, block.cardsCount, categoryStatsHTML(block) + table);
}

function renderSmartroom() {
    const { data, room } = smartroomState;
    const container = tsmById("exercisebarskysmart");
    const { students, teacher } = splitParticipants(data.participants);
    const activeStudent = students.find((s) => String(s.userId) === String(smartroomState.selectedStudentId)) || students[0] || null;
    if (activeStudent) smartroomState.selectedStudentId = String(activeStudent.userId);

    const studentIndex = students.indexOf(activeStudent);
    const lesson = activeStudent ? planForStudent(data.lessonCards, activeStudent.userId, studentIndex) : null;
    const homework = activeStudent ? planForStudent(data.homeworkCards, activeStudent.userId, studentIndex) : null;

    renderIdentity("", activeStudent, teacher, {}, students, (newStudentId) => {
        smartroomState.selectedStudentId = newStudentId;
        renderSmartroom();
    });
    tsmById("identityKids").classList.remove("tsm-hidden");

    if (!lesson && !homework) {
        container.innerHTML = tsmEmptyState("monitor", "В комнате не найден план ученика");
        return;
    }
    renderKeepingSections(container,
        smartroomCategoryHTML("🎓 План урока", lesson, room.subject, false) +
        smartroomCategoryHTML("💼 План домашки", homework, room.subject, true));
}

/* Номер загрузки: ответ на устаревший запрос отбрасывается, показывается последняя комната */
let smartroomLoadId = 0;

async function loadSmartroom() {
    const loadId = ++smartroomLoadId;
    const button = tsmById("getroomdatakids");
    const container = tsmById("exercisebarskysmart");
    /* Имя и ID прошлого ученика не должны висеть над новой комнатой или над ошибкой */
    tsmById("identityKids").classList.add("tsm-hidden");
    smartroomState.data = null;
    smartroomState.room = null;
    let room;
    try {
        room = parseKidsRoomLink(tsmById("roomhashhwkids").value);
    } catch (err) {
        container.innerHTML = `<div class="tsm-empty">${escapeHTML(err.message)}</div>`;
        setBusy(button, false);
        return;
    }

    container.innerHTML = tsmSkeleton(6);
    setBusy(button, true);
    try {
        const data = await fetchJson(`https://api-${room.subject}.skyeng.ru/api/v2/rooms/${room.hash}`);
        if (loadId !== smartroomLoadId) return;
        smartroomState.data = data;
        smartroomState.room = room;
        smartroomState.selectedStudentId = null;
        renderSmartroom();
    } catch (err) {
        if (loadId !== smartroomLoadId) return;
        console.error("[TSM Smartroom]", err);
        smartroomState.data = null;
        smartroomState.room = null;
        container.innerHTML = tsmEmptyState("alert", "Не удалось загрузить комнату", `Проверьте ссылку и авторизацию (${err.message})`, tsmRetryButton());
        container.querySelector(".tsm-empty-retry")?.addEventListener("click", loadSmartroom);
    } finally {
        if (loadId === smartroomLoadId) setBusy(button, false);
    }
}

bindExerciseContainer(tsmById("exercisebarskysmart"), {
    "copy-cms": async (el) => {
        const link = cmsLessonLink(el.dataset.subtype, el.dataset.lessonid, el.dataset.stepid);
        if (await copyWithNotify(link, el.dataset.stepid ? "Ссылка на слайд в CMS скопирована" : "Ссылка на урок в CMS скопирована")) flashButton(el, "✓");
    },
    "reset-progress": async (el) => {
        const { room, data, selectedStudentId } = smartroomState;
        const { students } = splitParticipants(data?.participants);
        const student = students.find((s) => String(s.userId) === String(selectedStudentId)) || students[0] || null;
        if (!room || !student) return;

        const confirmed = await tsmConfirm({
            title: "Сброс прогресса",
            message: `Ответы ученика ${student.name} на слайде «${el.dataset.cardname}» будут удалены без возможности восстановления.`,
            okText: "Сбросить",
            danger: true
        });
        if (!confirmed) return;

        el.disabled = true;
        try {
            const contentGroupId = await LoadStep(room.subject, el.dataset.stepuuid, el.dataset.variantid);
            /* FIX: хеш комнаты берётся из загруженной ссылки, а не из адреса страницы */
            const ok = await ResetStepProgress(room.subject, Number(student.userId), contentGroupId, room.hash);
            flashButton(el, ok ? "✓" : "✕", 3000);
            createNotify(ok ? "Прогресс по слайду сброшен" : "Сервер не принял сброс прогресса", ok ? "message" : "error");
        } catch (err) {
            flashButton(el, "✕", 3000);
            createNotify(`Не удалось сбросить прогресс: ${err.message}`, "error");
        } finally {
            el.disabled = false;
        }
    }
});

tsmById("getroomdatakids").onclick = loadSmartroom;
tsmById("roomhashhwkids").addEventListener("keydown", (e) => { if (e.key === "Enter") loadSmartroom(); });
tsmById("RefreshInfoExerciseKids").onclick = () => {
    tsmById("roomhashhwkids").value = document.URL;
    loadSmartroom();
};
tsmById("hideExercisesSkysmartMenu").onclick = () => { wintExercSkysmart.style.display = "none"; };

function OpenExercisesSmartroom() {
    if (!toggleTSMWindow(wintExercSkysmart)) return;
    wintExercTTC.style.display = "none";
    wintComplect.style.display = "none";
    const input = tsmById("roomhashhwkids");
    if (isSameKidsRoom(document.URL, smartroomState.room) && isSameKidsRoom(input.value, smartroomState.room)) return;
    if (looksLikeKidsRoom(document.URL)) {
        input.value = document.URL;
        loadSmartroom();
    } else if (!smartroomState.data) {
        tsmById("exercisebarskysmart").innerHTML = EMPTY_ROOM_HINT;
        input.focus();
    }
}

/* =========================================================
   TTC
   ========================================================= */

function currentTTCHash() {
    return location.host === "ttc.skyeng.ru" ? (document.URL.split("/")[5] || "").split("?")[0] : "";
}

/* Номер загрузки: ответ на устаревший запрос отбрасывается, показывается последняя комната */
let ttcLoadId = 0;

async function getTTCData() {
    const loadId = ++ttcLoadId;
    const button = tsmById("getroomdatattc");
    const container = tsmById("exercisebarttc");
    const rhash = tsmById("roomhashttc").value.trim();
    if (!rhash) {
        container.innerHTML = '<div class="tsm-empty">Откройте курс TTC или введите хеш комнаты</div>';
        setBusy(button, false);
        return;
    }

    container.innerHTML = tsmSkeleton(6);
    setBusy(button, true);
    try {
        /* FIX: тело запроса собиралось конкатенацией строк — кавычка в хеше ломала JSON */
        const data = await fetchJson("https://ttc-api.skyeng.ru/api/v1/lesson/join", {
            method: "POST",
            mode: "cors",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ roomHash: rhash })
        });
        if (loadId !== ttcLoadId) return;
        const node = data?.participants?.[0]?.nodes?.[0];
        if (!node) throw new Error("в ответе нет данных урока");

        const steps = node.steps || [];
        const items = steps.map((step, i) => `<div class="tsm-ttc-slide-item">
            <span class="tsm-cell-num">${i + 1}</span>
            <span class="tsm-ttc-title" title="${escapeHTML(step.title)}">${escapeHTML(step.title)}</span>
            <span class="tsm-ttc-step-id">${escapeHTML(step.stepId)}</span>
            <button type="button" class="tsm-btn-save-ttc" data-action="copy-ttc" data-stepid="${escapeHTML(step.stepId)}" title="Скопировать ссылку на слайд в CMS" aria-label="Скопировать ссылку на слайд в CMS">${tsmIcon("link", 14)}</button>
            <span class="tsm-ttc-num ${(step.completeness ?? 0) >= 100 ? "tsm-text-ok" : ""}">${escapeHTML(step.completeness ?? 0)}%</span>
            <span class="tsm-ttc-num">${escapeHTML((step.score ?? 0) / 10)}</span>
        </div>`).join("");

        /* FIX: название урока выводилось без экранирования */
        container.innerHTML = `<div class="tsm-ttc-summary">
                <div class="tsm-ttc-summary-title">${escapeHTML(node.title)}</div>
                <div class="tsm-stats">
                    <div class="tsm-stat"><span class="tsm-stat-value">${escapeHTML(node.completeness ?? 0)}%</span><span class="tsm-stat-label">выполнено</span></div>
                    <div class="tsm-stat"><span class="tsm-stat-value">${escapeHTML((node.score ?? 0) / 10)}</span><span class="tsm-stat-label">оценка</span></div>
                    <div class="tsm-stat"><span class="tsm-stat-value">${steps.length}</span><span class="tsm-stat-label">слайдов</span></div>
                </div>
            </div>
            <div class="tsm-ttc-header-row"><span>#</span><span>Слайд</span><span>ID</span><span>CMS</span><span>%</span><span>Балл</span></div>
            ${items || tsmEmptyState("layers", "В уроке нет слайдов")}`;
    } catch (err) {
        if (loadId !== ttcLoadId) return;
        console.error("[TSM TTC]", err);
        container.innerHTML = tsmEmptyState("alert", "Не удалось загрузить курс", err.message, tsmRetryButton());
        container.querySelector(".tsm-empty-retry")?.addEventListener("click", () => getTTCData());
    } finally {
        if (loadId === ttcLoadId) setBusy(button, false);
    }
}

bindExerciseContainer(tsmById("exercisebarttc"), {
    "copy-ttc": async (el) => {
        if (await copyWithNotify(`https://content-vimbox.skyeng.ru/cms/stepStore/update/stepId/${el.dataset.stepid}`, "Ссылка на слайд в CMS скопирована")) flashButton(el, "✓");
    }
});

tsmById("getroomdatattc").onclick = getTTCData;
tsmById("roomhashttc").addEventListener("keydown", (e) => { if (e.key === "Enter") getTTCData(); });
tsmById("hideExercisesTTCMenu").onclick = () => { wintExercTTC.style.display = "none"; };
tsmById("RefreshInfoExerciseTTC").onclick = () => {
    const hash = currentTTCHash();
    if (!hash) {
        createNotify("Текущая страница — не курс TTC. Введите хеш вручную", "error");
        return;
    }
    tsmById("roomhashttc").value = hash;
    getTTCData();
};

function OpenExercisesTTC() {
    if (!toggleTSMWindow(wintExercTTC)) return;
    wintExercSkysmart.style.display = "none";
    wintComplect.style.display = "none";
    const hash = currentTTCHash();
    const input = tsmById("roomhashttc");
    if (hash) {
        input.value = hash;
        getTTCData();
    } else {
        /* FIX: подсказка раньше записывалась в value поля и уходила в запрос как хеш */
        tsmById("exercisebarttc").innerHTML = tsmEmptyState("layers", "Курс не открыт", "Откройте курс TTC или введите хеш комнаты");
        input.focus();
    }
}

/* =========================================================
   Комплектации
   ========================================================= */

const complectState = { room: null, studentId: "", data: null, selectedStudentId: null };

function complectTableHTML(themes, subject, variantId) {
    let rows = "";
    (themes || []).forEach((theme) => {
        const lessonId = escapeHTML(theme.meta?.contentLessonId);
        rows += `<tr class="tsm-theme-row"><td colspan="7">
            <div class="tsm-theme-title">
                <button type="button" class="tsm-btn-save" data-action="copy-cms" data-subtype="${escapeHTML(subject)}" data-lessonid="${lessonId}" title="Скопировать ссылку на урок в CMS" aria-label="Скопировать ссылку на урок в CMS">${tsmIcon("link", 14)}</button>
                <span class="tsm-theme-name" title="${escapeHTML(theme.name)}">${escapeHTML(theme.name)}</span>
            </div>
        </td></tr>`;

        (theme.cards || []).forEach((card, j) => {
            const { completeness, score, done, empty } = normalizeCard(card);
            const uuid = escapeHTML(card.stepUuid || "");
            rows += `<tr class="tsm-card-row">
                <td class="tsm-table-cell-center tsm-cell-num">${j + 1}</td>
                <td class="tsm-card-name">${cardDisplayName(card)}</td>
                <td class="tsm-table-cell-center">${escapeHTML(score)}</td>
                <td class="tsm-table-cell-center ${empty ? "" : (done ? "tsm-cell-success" : "tsm-cell-warn")}">${escapeHTML(completeness)}</td>
                <td class="tsm-table-cell-center"><button type="button" class="tsm-btn-save" data-action="copy-cms" data-subtype="${escapeHTML(subject)}" data-lessonid="${lessonId}" data-stepid="${escapeHTML(card.id)}" title="Скопировать ссылку на слайд в CMS" aria-label="Скопировать ссылку на слайд в CMS">${tsmIcon("link", 14)}</button></td>
                <td class="tsm-table-cell-center"><button type="button" class="tsm-btn-step" data-action="copy-uuid" data-stepuuid="${uuid}" title="Скопировать stepUuid" aria-label="Скопировать stepUuid">${tsmIcon("copy", 14)}</button></td>
                <td class="tsm-table-cell-center"><button type="button" class="tsm-btn-save-revision" data-action="reset-revision" data-stepuuid="${uuid}" data-variantid="${escapeHTML(variantId || "")}" data-cardname="${escapeHTML(card.name)}" ${variantId ? "" : "disabled"} title="${variantId ? "Сбросить ревизию слайда" : "Сброс недоступен: у комплекта нет variantId"}" aria-label="Сбросить ревизию слайда">${tsmIcon("reset", 14)}</button></td>
            </tr>`;
        });
    });

    return `<div class="tsm-table-scroll"><table class="tsm-exercise-table">
        <thead><tr class="tsm-table-header">${thHTML("hash", "", "Номер")}${thHTML("slide", "Слайд")}${thHTML("star", "Балл")}${thHTML("percent", "", "Процент выполнения")}${thHTML("link", "CMS")}${thHTML("steps", "Степ")}${thHTML("reset", "Сброс")}</tr></thead>
        <tbody>${rows || '<tr><td colspan="7" class="tsm-table-empty">Нет карточек</td></tr>'}</tbody>
    </table></div>`;
}

function blockVariantId(block) {
    return block?.themes?.[0]?.variantId || block?.variantId || "";
}

function renderComplect() {
    const { data, room } = complectState;
    const container = tsmById("exercisebarComplect");
    const { students, teacher } = splitParticipants(data.participants);
    const activeStudent = students.find((s) => String(s.userId) === String(complectState.selectedStudentId)) || students[0] || null;
    if (activeStudent) complectState.selectedStudentId = String(activeStudent.userId);

    const studentIndex = students.indexOf(activeStudent);
    const lesson = activeStudent ? planForStudent(data.lessonCards, activeStudent.userId, studentIndex) : null;
    const homework = activeStudent ? planForStudent(data.homeworkCards, activeStudent.userId, studentIndex) : null;

    renderIdentity("Complect", activeStudent, teacher, { groupId: data.groupInfo?.externalGroupId }, students, (newStudentId) => {
        complectState.selectedStudentId = newStudentId;
        renderComplect();
    });
    renderComplectStatus(data.status, blockVariantId(homework));
    tsmById("identityComplect").classList.remove("tsm-hidden");

    complectState.studentId = String(activeStudent?.userId ?? "");

    const diagnostic = activeStudent ? planForStudent(data.diagnosticsCards, activeStudent.userId, studentIndex) : null;

    if (!lesson && !homework && !diagnostic) {
        container.innerHTML = tsmEmptyState("package", "В комнате не найден план ученика");
        return;
    }

    const hasDiagnostic = Array.isArray(diagnostic?.themes) && diagnostic.themes.some((t) => (t.cards || []).length > 0);

    renderKeepingSections(container,
        (lesson ? collapsibleHTML("🎓 План урока", lesson.cardsCount, categoryStatsHTML(lesson) + complectTableHTML(lesson.themes, room.subject, blockVariantId(lesson))) : "") +
        (homework ? collapsibleHTML("💼 План домашки", homework.cardsCount, categoryStatsHTML(homework) + complectTableHTML(homework.themes, room.subject, blockVariantId(homework))) : "") +
        (hasDiagnostic ? collapsibleHTML("🧪 Diagnostic", diagnostic.cardsCount, categoryStatsHTML(diagnostic) + complectTableHTML(diagnostic.themes, room.subject, "")) : ""));
}

/* Номер загрузки: ответ на устаревший запрос отбрасывается, показывается последняя комната */
let complectLoadId = 0;

async function loadComplect() {
    const loadId = ++complectLoadId;
    const button = tsmById("getroomdataComplect");
    const container = tsmById("exercisebarComplect");
    const rawLink = tsmById("roomhashhwComplect").value.trim();
    tsmById("identityComplect").classList.add("tsm-hidden");
    complectState.data = null;
    complectState.room = null;
    let room;
    try {
        room = parseKidsRoomLink(rawLink);
    } catch (err) {
        container.innerHTML = `<div class="tsm-empty">${escapeHTML(err.message)}</div>`;
        setBusy(button, false);
        return;
    }

    container.innerHTML = tsmSkeleton(6);
    setBusy(button, true);
    try {
        const url = `https://api-${room.subject}.skyeng.ru/api/v2/rooms/${room.hash}${room.isTest ? "" : "?verbosity=only_mine_participants"}`;
        const data = await fetchJson(url, {
            method: room.isTest ? "GET" : "POST",
            mode: "cors",
            headers: { "content-type": "application/json" },
            body: room.isTest ? null : JSON.stringify({ roomHash: rawLink })
        });

        if (loadId !== complectLoadId) return;
        complectState.data = data;
        complectState.room = room;
        complectState.selectedStudentId = null;
        renderComplect();
    } catch (err) {
        if (loadId !== complectLoadId) return;
        console.error("[TSM Комплектации]", err);
        complectState.data = null;
        complectState.room = null;
        container.innerHTML = tsmEmptyState("alert", "Не удалось загрузить комнату", `Проверьте ссылку и авторизацию (${err.message})`, tsmRetryButton());
        container.querySelector(".tsm-empty-retry")?.addEventListener("click", loadComplect);
    } finally {
        if (loadId === complectLoadId) setBusy(button, false);
    }
}

function renderComplectStatus(status, variantId) {
    const statusEl = tsmById("RoomStatus");
    statusEl.innerHTML = `<span class="tsm-chip-label">статус</span>${escapeHTML(status || "—")}`;
    statusEl.dataset.state = status === "success" ? "ok" : "warn";

    const variantChip = tsmById("variantIdComplectChip");
    const variantValue = tsmById("variantIdValue");
    if (variantId) {
        variantValue.textContent = variantId;
        variantChip.classList.remove("tsm-hidden");
        markCopyable(variantChip, String(variantId));
    } else {
        variantChip.classList.add("tsm-hidden");
    }
}

async function resetRevision(el) {
    const { room, studentId } = complectState;
    const stepUuid = el.dataset.stepuuid;
    const variantId = el.dataset.variantid;
    if (!room || !stepUuid) {
        createNotify("У слайда нет stepUuid", "error");
        return;
    }
    /* Без variantId сервер не соберёт contentGroupId — сброс не сработает или заденет чужую группу */
    if (!variantId) {
        createNotify("У слайда нет variantId — сброс ответов недоступен", "error");
        return;
    }

    const confirmed = await tsmConfirm({
        title: "Сброс ревизии",
        message: `Сохранённые ответы на слайде «${el.dataset.cardname}» будут удалены, слайд загрузится в последней ревизии.`,
        okText: "Сбросить ревизию",
        danger: true
    });
    if (!confirmed) return;

    el.disabled = true;
    try {
        const loaded = await fetchJson(`https://api-${room.subject}.skyeng.ru/api/student-cabinet/v1/step-store/load-step`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ stepUuid, variantId, last: true })
        });
        if (!loaded?.id) throw new Error("load-step не вернул id");

        /* FIX: roomHash раньше брался из адреса страницы (для тестовых комнат там «test») */
        const delRes = await fetch(`https://api-${room.subject}.skyeng.ru/api/v1/store-blocks/delete`, {
            method: "POST",
            mode: "cors",
            credentials: "include",
            headers: { "accept": "application/json", "content-type": "application/json" },
            body: JSON.stringify({ userId: studentId, contentGroupId: `${loaded.id}_${variantId}`, roomHash: room.hash })
        });

        if (delRes.ok) {
            flashButton(el, "✓", 2500);
            createNotify("Ревизия сброшена");
        } else {
            flashButton(el, "✕", 2500);
            createNotify(`Ревизия обновлена, но сервер не удалил ответы: HTTP ${delRes.status}`, "error");
        }
    } catch (err) {
        flashButton(el, "✕", 2500);
        createNotify(`Не удалось сбросить ревизию: ${err.message}`, "error");
    } finally {
        el.disabled = false;
    }
}

bindExerciseContainer(tsmById("exercisebarComplect"), {
    "copy-cms": async (el) => {
        const link = cmsLessonLink(el.dataset.subtype, el.dataset.lessonid, el.dataset.stepid);
        if (await copyWithNotify(link, el.dataset.stepid ? "Ссылка на слайд в CMS скопирована" : "Ссылка на урок в CMS скопирована")) flashButton(el, "✓");
    },
    "copy-uuid": async (el) => {
        if (!el.dataset.stepuuid) {
            createNotify("У слайда нет stepUuid", "error");
            return;
        }
        if (await copyWithNotify(el.dataset.stepuuid, "stepUuid скопирован")) flashButton(el, "✓");
    },
    "reset-revision": resetRevision
});

tsmById("getroomdataComplect").onclick = loadComplect;
tsmById("roomhashhwComplect").addEventListener("keydown", (e) => { if (e.key === "Enter") loadComplect(); });
tsmById("hideExercisesComplectMenu").onclick = () => { wintComplect.style.display = "none"; };
tsmById("RefreshInfoExerciseComplect").onclick = () => {
    tsmById("roomhashhwComplect").value = document.URL;
    loadComplect();
};

function OpenExercisesComplect() {
    if (!toggleTSMWindow(wintComplect)) return;
    wintExercSkysmart.style.display = "none";
    wintExercTTC.style.display = "none";
    tsmById("AFMS_addMenu").style.display = "none";
    const input = tsmById("roomhashhwComplect");
    if (isSameKidsRoom(document.URL, complectState.room) && isSameKidsRoom(input.value, complectState.room)) return;
    if (looksLikeKidsRoom(document.URL)) {
        input.value = document.URL;
        loadComplect();
    } else if (!complectState.room) {
        tsmById("exercisebarComplect").innerHTML = EMPTY_ROOM_HINT;
        input.focus();
    }
}
