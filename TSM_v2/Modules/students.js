/* =========================================================
   TSM Students — ученики преподавателя (ЛКП)
   ========================================================= */

const win_studentsSkysmart = `
<div class="tsm-window-grab">
    <div class="tsm-window-header">
        <span class="tsm-window-title">${tsmIcon("user", 15)} Ученики</span>
        <span id="studentsCounter" class="tsm-counter"></span>
        <span class="tsm-toolbar-spacer"></span>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" title="Скрыть" aria-label="Скрыть" id="hidestudentsSkysmartMenu">${tsmIcon("close")}</button>
    </div>
    <div class="tsm-toolbar">
        <input id="usersearchskysmart" class="tsm-input" autocomplete="off" placeholder="Поиск по имени или ID">
        <select id="listofsubjects" class="tsm-select" title="Раздел"><option value="all">Все разделы</option></select>
        <button type="button" class="tsm-btn" id="actualizestudreportkids" title="Заполняет отчёт каждого показанного ученика символами «--»">${tsmIcon("clipboard", 14)} Актуализировать отчёты</button>
    </div>
    <div id="reportProgressBox" class="tsm-flex-row tsm-mb-8 tsm-hidden">
        <div class="tsm-progress-wrapper" id="reportProgressWrap">
            <div id="reportProgressBar" class="tsm-progress-base" style="width:0%;"></div>
            <span id="reportProgressLabel" class="tsm-progress-label"></span>
        </div>
        <button type="button" class="tsm-btn tsm-hidden" id="reportRetry">Повторить ошибки</button>
    </div>
    <div id="infobarskysmart" class="tsm-info-bar-kids"></div>
</div>`;

const wintStudSkysmart = createTSMWindow("AFMS_SkysmartStudInfo", "winTopstudentsSkysmart", "winLeftstudentsSkysmart", win_studentsSkysmart);
wintStudSkysmart.className = "tsm-window tsm-window-students-kids";

const SUBJECT_MAP = {
    math: "Математика",
    english: "Английский язык",
    russian: "Русский язык",
    "social-science": "Обществознание",
    preschool: "Дошколка",
    chess: "Шахматы",
    "computer-science": "Компьютерные курсы",
    chemistry: "Химия",
    physics: "Физика",
    history: "История",
    biology: "Биология",
    geography: "География",
    literature: "Литература"
};

const KID_STATUS = {
    sleep: { icon: "moon", title: "Ученик уснул" },
    vacation: { icon: "sun", title: "Ученик в отпуске" }
};

const KID_CARD_LINKS = {
    mvurkidseport: (id) => "https://overbooking.skyeng.ru/html/report?student_id=" + id,
    openkidsprofile: (id) => "https://vimbox.skyeng.ru/profile/" + id,
    openpaymentkidsshistory: (id) => "https://vimbox.skyeng.ru/profile/student/" + id + "/last-classes"
};

const studentsState = { data: {}, loaded: false };

function closeStudentsWindow() {
    wintStudSkysmart.style.display = "none";
}

/* API может завернуть данные в обёртку ({data: {...}} / {result: {...}}) */
function pickKidData(raw) {
    if (!raw || typeof raw !== "object") return {};
    const hasSections = (obj) => Object.values(obj).some(Array.isArray);
    if (hasSections(raw)) return raw;
    for (const wrapKey of ["data", "result", "payload"]) {
        const inner = raw[wrapKey];
        if (inner && typeof inner === "object" && !Array.isArray(inner) && hasSections(inner)) return inner;
    }
    return raw;
}

function labelForSubject(key) {
    return SUBJECT_MAP[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

/* Непустые разделы: [key, kids[]] */
function kidSections(data) {
    return Object.entries(data || {})
        .filter(([, list]) => Array.isArray(list))
        .map(([key, list]) => [key, list.filter((kid) => kid && typeof kid === "object")])
        .filter(([, list]) => list.length > 0);
}

function buildKidCardHTML(kid, subject) {
    const status = KID_STATUS[kid.status];
    const statusMark = status ? `<span class="tsm-kid-status" title="${status.title}">${tsmIcon(status.icon, 15)}</span>` : "";
    const segmentBadge = kid.segmentBadge ? `<span class="tsm-badge">${escapeHTML(kid.segmentBadge)}</span>` : "";
    const safeId = escapeHTML(kid.id);
    const roomHash = kid.roomInfo?.hash || kid.roomHash || kid.hash || "";
    let chips = "";
    if (roomHash) chips += `<span class="tsm-id-badge" data-copy="${escapeHTML(roomHash)}" title="Скопировать хеш комнаты">Хеш ${escapeHTML(roomHash)}</span>`;
    if (kid.contentLessonId != null) {
        chips += `<span class="tsm-id-badge" data-copy="${escapeHTML(studCmsUrl(detectTeacherSubject(subject), kid.contentLessonId))}" title="Скопировать ссылку на урок в CMS">CMS ${escapeHTML(kid.contentLessonId)}</span>`;
    }

    return `<div class="tsm-kid-card ${status ? escapeHTML(kid.status) : ""}" data-kid-id="${safeId}" data-subject="${escapeHTML(subject)}">
        <div class="tsm-student-name-kid">${statusMark}<span class="tsm-kid-name">${escapeHTML(kid.name)}</span></div>
        <div class="tsm-kid-meta">
            <span class="tsm-id-badge" data-copy="${safeId}">ID ${safeId}</span>
            ${segmentBadge}
            <span class="tsm-lang-badge" title="Язык обслуживания">${kid.serviceLocale ? escapeHTML(kid.serviceLocale) : "язык не указан"}</span>
            ${chips}
        </div>
        <div class="tsm-kid-actions">
            <button type="button" data-link="mvurkidseport" class="tsm-btn-report" title="Отчёт МВУ" aria-label="Отчёт МВУ">${tsmIcon("file-text", 14)}</button>
            <button type="button" data-link="openkidsprofile" class="tsm-btn-profile" title="Полный профиль ученика" aria-label="Полный профиль ученика">${tsmIcon("eye", 14)}</button>
            <button type="button" data-link="openpaymentkidsshistory" class="tsm-btn-payment" title="История оплат и занятий" aria-label="История оплат и занятий">${tsmIcon("credit-card", 14)}</button>
            <button type="button" data-hw="1" class="tsm-btn-homework" title="Домашние задания и тесты — откроются в новой вкладке" aria-label="Домашние задания">${tsmIcon("book", 14)} ДЗ</button>
        </div>
    </div>`;
}

function buildSectionHTML(key, kids) {
    return `<div class="tsm-subj-title">${escapeHTML(labelForSubject(key))}<span class="tsm-subj-count">${kids.length}</span></div>`
        + kids.map((kid) => buildKidCardHTML(kid, key)).join("");
}

function renderKids(html, animate = false) {
    const container = tsmById("infobarskysmart");
    container.innerHTML = html;
    container.classList.toggle("tsm-cards-enter", animate);
    container.querySelectorAll(".tsm-id-badge[data-copy]").forEach((badge) => {
        markCopyable(badge, badge.dataset.copy);
    });
    const shown = container.querySelectorAll(".tsm-kid-card").length;
    tsmById("studentsCounter").textContent = shown ? String(shown) : "";
}

/* Один делегированный обработчик вместо обработчика на каждую кнопку */
tsmById("infobarskysmart").addEventListener("click", (event) => {
    const hwButton = event.target.closest("[data-hw]");
    if (hwButton) {
        const card = hwButton.closest(".tsm-kid-card");
        const kid = findKid(card?.dataset.subject, card?.dataset.kidId);
        if (kid) openStudentHomework(kid, card.dataset.subject);
        return;
    }
    const button = event.target.closest("[data-link]");
    if (!button) return;
    const kidId = button.closest(".tsm-kid-card")?.dataset.kidId;
    const builder = KID_CARD_LINKS[button.dataset.link];
    if (kidId && builder) window.open(builder(kidId), "_blank", "noopener");
});

function renderStudentsView(animate = false) {
    const query = tsmById("usersearchskysmart").value.toLowerCase().trim();
    const selected = tsmById("listofsubjects").value;
    const sections = kidSections(studentsState.data)
        .filter(([key]) => selected === "all" || key === selected)
        .map(([key, kids]) => [key, query
            ? kids.filter((kid) => String(kid.name || "").toLowerCase().includes(query) || String(kid.id ?? "").includes(query))
            : kids])
        .filter(([, kids]) => kids.length > 0);

    if (sections.length) {
        renderKids(sections.map(([key, kids]) => buildSectionHTML(key, kids)).join(""), animate);
    } else if (query) {
        renderKids(tsmEmptyState("user", `По запросу «${query}» никого не найдено`, "Измените запрос или раздел"));
    } else {
        renderKids(tsmEmptyState("user", "В этом разделе учеников нет"));
    }
}

/* Номер загрузки: ответ на устаревший запрос отбрасывается */
let studentsLoadId = 0;

async function loadStudents() {
    const loadId = ++studentsLoadId;
    renderKids(tsmSkeleton(8));
    const select = tsmById("listofsubjects");
    select.length = 1;
    select.value = "all";

    try {
        /* Запрос идёт напрямую из контент-скрипта — работает, пока API отдаёт CORS-заголовки для origin страницы */
        const response = await fetch("https://academic-gateway.skyeng.ru/academic/api/teacher-classroom/get-data/personal", {
            method: "POST",
            credentials: "include",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ teacherId: null })
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const raw = await response.json();
        if (loadId !== studentsLoadId) return;
        studentsState.data = pickKidData(raw);
        studentsState.loaded = true;

        const sections = kidSections(studentsState.data);
        sections.forEach(([key, kids]) => addOption(select, `${labelForSubject(key)} (${kids.length})`, key));

        if (sections.length) {
            renderStudentsView(true);
        } else {
            const keys = raw && typeof raw === "object" ? Object.keys(raw).join(", ") : typeof raw;
            console.log("[TSM Ученики] ответ API без учеников:", raw);
            renderKids(tsmEmptyState("user", "Учеников не найдено", `Ключи ответа API: ${keys}`));
        }
    } catch (err) {
        if (loadId !== studentsLoadId) return;
        console.error("[TSM Ученики] ошибка загрузки:", err);
        renderKids(tsmEmptyState("alert", "Не удалось загрузить учеников", `Проверьте, что вы вошли в ЛКП (${err.message})`, tsmRetryButton()));
        tsmQuery("#infobarskysmart .tsm-empty-retry")?.addEventListener("click", loadStudents);
    }
}

const REPORT_BUTTON_HTML = `${tsmIcon("clipboard", 14)} Актуализировать отчёты`;
const reportState = { running: false, stopRequested: false, failedIds: [] };

function renderReportProgress(done, total, failed, label = "") {
    const bar = tsmById("reportProgressBar");
    bar.style.width = `${total ? Math.round((done / total) * 100) : 0}%`;
    bar.dataset.tone = failed ? "warn" : (done === total ? "ok" : "");
    tsmById("reportProgressLabel").textContent = label || `${done} / ${total}${failed ? ` — ошибок: ${failed}` : ""}`;
}

async function actualizeReports() {
    if (reportState.running) {
        reportState.stopRequested = true;
        return;
    }
    /* Один ученик может быть сразу в двух разделах — отчёт у него общий */
    const studentIds = [...new Set(Array.from(tsmQueryAll("#infobarskysmart .tsm-kid-card"))
        .map((card) => card.dataset.kidId)
        .filter((id) => /^\d+$/.test(id || "")))];

    if (!studentIds.length) {
        createNotify("Нет учеников для актуализации отчётов", "error");
        return;
    }

    /* FIX: массовая перезапись отчётов раньше запускалась без подтверждения */
    const count = studentIds.length;
    const confirmed = await tsmConfirm({
        title: "Актуализировать отчёты",
        message: `Поля школьного отчёта будут перезаписаны символами «--» у ${count} ${tsmPlural(count, "ученика", "учеников", "учеников")} из показанного списка.\n\nПрежний текст отчётов восстановить нельзя.`,
        okText: "Перезаписать",
        danger: true
    });
    if (confirmed) await runReports(studentIds);
}

async function runReports(studentIds) {
    if (reportState.running) return;
    const button = tsmById("actualizestudreportkids");
    const total = studentIds.length;
    reportState.running = true;
    reportState.stopRequested = false;
    reportState.failedIds = [];
    button.textContent = "Остановить";
    tsmById("reportRetry").classList.add("tsm-hidden");
    tsmById("reportProgressBox").classList.remove("tsm-hidden");
    tsmById("reportProgressWrap").classList.add("is-running");
    renderReportProgress(0, total, 0);

    let done = 0;
    const BATCH_SIZE = 5;
    const reportBody = JSON.stringify({
        student_level: "--", materials_used: "--", endurance: "--", distraction: "--", difficulties: "--",
        activities: "--", skills_to_develop: "--", technical_problems: "--", homework: "--"
    });

    for (let i = 0; i < total && !reportState.stopRequested; i += BATCH_SIZE) {
        const batch = studentIds.slice(i, i + BATCH_SIZE);
        const results = await Promise.all(batch.map((studentId) =>
            fetch(`https://api-profile.skyeng.ru/api/v1/students/${studentId}/school-report`, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: reportBody
            }).then((res) => res.ok).catch(() => false)
        ));
        reportState.failedIds.push(...batch.filter((id, k) => !results[k]));
        done += batch.length;
        renderReportProgress(done, total, reportState.failedIds.length);
        if (i + BATCH_SIZE < total) await new Promise((r) => setTimeout(r, 150));
    }

    const failed = reportState.failedIds.length;
    const stopped = done < total;
    reportState.running = false;
    button.innerHTML = REPORT_BUTTON_HTML;
    tsmById("reportProgressWrap").classList.remove("is-running");
    tsmById("reportRetry").classList.toggle("tsm-hidden", !failed);
    if (stopped) {
        renderReportProgress(done, total, failed, `Остановлено: ${done} из ${total}${failed ? ` — ошибок: ${failed}` : ""}`);
        createNotify(`Остановлено: обработано отчётов ${done} из ${total}`, "error");
    } else if (failed) {
        console.warn("[TSM Ученики] Отчёт не обновлён у учеников:", reportState.failedIds.join(", "));
        createNotify(`Отчёты обновлены: ${total - failed} из ${total}. Ошибок: ${failed}`, "error");
    } else {
        createNotify(`Отчёты актуализированы у ${total} ${tsmPlural(total, "ученика", "учеников", "учеников")}`);
    }
}

tsmById("reportRetry").onclick = () => runReports(reportState.failedIds);
tsmById("hidestudentsSkysmartMenu").onclick = closeStudentsWindow;
tsmById("usersearchskysmart").addEventListener("input", () => renderStudentsView());
tsmById("listofsubjects").addEventListener("change", () => renderStudentsView());
tsmById("actualizestudreportkids").addEventListener("click", actualizeReports);

/* =========================================================
   Домашние задания ученика — открываются в новой вкладке
   ========================================================= */

const STUD_HW_PATH = "/api/v2/rooms/history/by-stk";
const STUD_SUBJECT_RE = /\/kids\/([a-z][a-z-]*)\//i;

/* Предмет ученика: 1) раздел списка, в котором он находится (если это предмет);
   2) адрес vimbox.skyeng.ru/kids/<предмет>/...; 3) ссылка «Уроки» в левом меню teacher.skyeng.ru;
   4) любая ссылка на /kids/<предмет>/ на странице; 5) английский. */
function detectTeacherSubject(section) {
    if (SUBJECT_MAP[section] || SUBJECTS.has(section)) return section;
    const fromUrl = location.href.match(STUD_SUBJECT_RE);
    if (fromUrl) return fromUrl[1].toLowerCase();
    const link = document.querySelector('a[data-qa-id="left-menu-item:Уроки"][href*="/kids/"]')
        || document.querySelector('a[href*="vimbox.skyeng.ru/kids/"]');
    const fromLink = link?.href.match(STUD_SUBJECT_RE);
    if (fromLink) return fromLink[1].toLowerCase();
    return "english";
}
const STUD_HW_TYPES = {
    homework: "Домашняя работа",
    writingHomework: "Письменная работа",
    diagnostics: "Диагностика",
    tests: "Тест"
};

function findKid(subject, kidId) {
    const list = studentsState.data?.[subject];
    return Array.isArray(list) ? list.find((kid) => kid && String(kid.id) === String(kidId)) : null;
}

function studCmsUrl(subject, lessonId) {
    return `https://cms.skyeng.ru/${encodeURIComponent(subject || "english")}/cms/lesson/${encodeURIComponent(lessonId)}`;
}

/* homework / writingHomework → «ДЗ», tests / diagnostics → «Тесты» */
function studHwGroup(type) {
    return type === "tests" || type === "diagnostics" ? "tests" : "hw";
}

/* Выполнено, если completeness ≥ 100 или пройдены все карточки; нет данных — не выполнено */
function studHwDone(item) {
    if (item.completeness != null) return Number(item.completeness) >= 100;
    if (Number(item.cardsCount) > 0) return Number(item.completedCardsCount || 0) >= Number(item.cardsCount);
    return false;
}

function studFmtRange(start, end) {
    const d1 = new Date(start);
    if (!start || isNaN(d1)) return "";
    const day = d1.toLocaleDateString("ru-RU", { day: "2-digit", month: "long", year: "numeric" });
    const time = (d) => d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    const d2 = end ? new Date(end) : null;
    if (!d2 || isNaN(d2)) return `${day}, ${time(d1)}`;
    return d1.toDateString() === d2.toDateString() ? `${day}, ${time(d1)}–${time(d2)}` : `${day} ${time(d1)} — ${d2.toLocaleDateString("ru-RU")} ${time(d2)}`;
}

/* Без предела зависший запрос крутил бы загрузку бесконечно */
const STUD_HW_TIMEOUT_MS = 60000;

async function fetchStudentHomework(kid, subject) {
    const userId = kid.userId ?? kid.user_id ?? kid.id;
    const params = new URLSearchParams({
        serviceTypeKey: kid.serviceTypeKey || "english_adult_not_native_speaker",
        userId: String(userId),
        page: "1",
        limit: "1000",
        roomTypes: "personal",
        nodeTypes: "homework,writingHomework,diagnostics,tests",
        onlyWithTeacherParticipant: "true"
    });
    const response = await fetch(`https://api-${encodeURIComponent(subject)}.skyeng.ru${STUD_HW_PATH}?${params}`, {
        credentials: "include",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(STUD_HW_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const json = await response.json();
    return Array.isArray(json?.results) ? json.results : [];
}

/* Стили вкладки ДЗ: та же палитра Graphite & Ice, страница своя — :root здесь безопасен */
const STUD_HW_CSS = `
:root{color-scheme:dark;--bg:#0e131c;--surface:#121722;--raised:rgba(255,255,255,.035);--sunken:rgba(0,0,0,.28);--line:rgba(148,163,184,.14);--line2:rgba(148,163,184,.28);--text:#e7ecf3;--text2:#9ba7b9;--text3:#8a95a8;--accent:#7cc4ff;--accent-soft:rgba(124,196,255,.12);--accent-line:rgba(124,196,255,.45);--ok:#62d29d;--warn:#f1b84f;--bad:#f07a7e;}
*{box-sizing:border-box}
html{scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.3) transparent}
::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-track{background:transparent}
::-webkit-scrollbar-thumb{background:rgba(148,163,184,.25);border-radius:6px;border:2px solid transparent;background-clip:padding-box}
::-webkit-scrollbar-thumb:hover{background-color:rgba(148,163,184,.45)}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
.wrap{max-width:960px;margin:0 auto;padding:0 20px 64px}
header{position:sticky;top:0;z-index:20;display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;background:rgba(14,19,28,.88);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border-bottom:1px solid var(--line);padding:18px 0 14px;margin-bottom:14px}
h1{display:flex;align-items:center;gap:10px;font-size:22px;font-weight:700;margin:0 0 4px}
svg{flex:0 0 auto;display:block}
.sub{color:var(--text2);font-size:13px}
input[type=text],select{background:var(--surface);border:1px solid var(--line2);color:var(--text);border-radius:9px;height:34px;padding:0 12px;outline:none;font-size:13px;max-width:100%}
input[type=text]{width:300px}
input:focus,select:focus{border-color:var(--accent-line)}
select:disabled{opacity:.45}
.filters{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-bottom:12px}
.f{display:inline-flex;align-items:center;gap:8px;color:var(--text2);font-size:13px;user-select:none}
.f input[type=checkbox]{accent-color:var(--accent);width:15px;height:15px;margin:0}
.count{color:var(--text3);font-size:12px;margin:0 0 12px 2px}
.hw-group{margin-bottom:20px}
.hw-group-head{display:flex;align-items:center;gap:8px;margin:0 2px 9px;font-size:13px;font-weight:700;color:var(--text2);letter-spacing:.02em}
.hw-group-count{font-size:11px;font-weight:600;color:var(--text3);border:1px solid var(--line2);border-radius:999px;padding:1px 8px}
.hw{display:flex;gap:16px;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:14px;margin-bottom:10px;transition:border-color .15s ease}
.hw:hover{border-color:var(--line2)}
.cover{width:104px;height:74px;border-radius:9px;object-fit:cover;background:var(--raised);flex:none}
.hbody{flex:1;min-width:0}
.top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.name{font-size:15px;font-weight:700;word-break:break-word}
.tag{font-size:11.5px;padding:2px 9px;border-radius:999px;border:1px solid var(--line2);color:var(--text2);white-space:nowrap}
.tag.ok{color:var(--ok);border-color:rgba(98,210,157,.4)}
.tag.bad{color:var(--bad);border-color:rgba(240,122,126,.4)}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.chip{display:inline-flex;gap:6px;align-items:center;height:24px;padding:0 10px;border-radius:7px;background:var(--sunken);border:1px solid var(--line);color:var(--text);font:11.5px/1 "SF Mono",Consolas,monospace;cursor:pointer}
.chip b{color:var(--accent);font-weight:600}
.chip:hover{border-color:var(--accent-line)}
.chip.copied{border-color:var(--ok);color:var(--ok)}.chip.failed{border-color:var(--bad);color:var(--bad)}
.dates{color:var(--text2);font-size:12.5px;margin-top:6px}
.metrics{display:flex;gap:18px;margin-top:10px;align-items:center;flex-wrap:wrap;font-size:12.5px;color:var(--text2)}
.metrics b{color:var(--text)}
.good{color:var(--ok)!important}.mid{color:var(--warn)!important}.low{color:var(--bad)!important}
.bar{width:150px;height:6px;background:var(--sunken);border-radius:3px;overflow:hidden}
.bar i{display:block;height:100%;background:var(--accent)}
.bar i.full{background:var(--ok)}
.actions{margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.btn{display:inline-flex;align-items:center;height:30px;padding:0 14px;border-radius:8px;border:1px solid var(--line2);color:var(--text);text-decoration:none;font-size:12.5px}
.btn:hover{border-color:var(--accent-line);color:var(--accent);background:var(--accent-soft)}
.btn.primary{background:linear-gradient(180deg,#96cfff,var(--accent));border-color:var(--accent);color:#0b1220;font-weight:600;box-shadow:0 2px 10px -3px rgba(124,196,255,.5),inset 0 1px 0 rgba(255,255,255,.35)}
.btn.primary:hover{filter:brightness(1.08);color:#0b1220}
.records{display:flex;flex-direction:column;gap:6px;margin-top:10px}.rec{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--text3)}.rec span{width:64px;flex:none}audio{height:32px;width:320px;max-width:100%}
.empty{text-align:center;color:var(--text3);padding:70px 0}
.spin{width:26px;height:26px;margin:60px auto;border:3px solid var(--line);border-top-color:var(--accent);border-radius:50%;animation:s 1s linear infinite}
@keyframes s{to{transform:rotate(360deg)}}
@media (max-width:640px){header{padding:12px 0 10px}h1{font-size:18px}input[type=text]{width:100%}.hw{flex-direction:column}.cover{width:100%;height:120px}}
@media (prefers-reduced-motion:reduce){*{animation-duration:1ms!important;transition-duration:1ms!important}}`;

function studHwShell(name) {
    return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ДЗ — ${escapeHTML(name)}</title><style>${STUD_HW_CSS}</style></head><body>
<div class="wrap">
  <header><div><h1>${tsmIcon("library", 22)} Домашние задания</h1><div class="sub">${escapeHTML(name)}</div></div>
  <input id="q" type="text" placeholder="Поиск по названию урока"></header>
  <div class="filters">
    <label class="f">Тип <select id="typef"><option value="">все</option><option value="hw">Домашние задания</option><option value="tests">Тесты</option></select></label>
    <label class="f">Комната <select id="hashf"><option value="">все</option></select></label>
    <label class="f">Группировка <select id="groupf"><option value="month">по месяцу</option><option value="type">по типу</option><option value="">без группировки</option></select></label>
    <label class="f"><input type="checkbox" id="undonef"> только невыполненные</label>
  </div>
  <div class="count" id="count"></div>
  <div id="list"><div class="spin"></div></div>
</div></body></html>`;
}

function studHwRowHTML(item, subject) {
    const done = studHwDone(item);
    const room = item.roomInfo || {};
    const percent = (value) => Math.max(0, Math.min(100, Number(value) || 0));
    const scoreCls = (v) => (v >= 85 ? "good" : v >= 50 ? "mid" : "low");

    let teacher = "";
    if (room.teacherName || room.teacherUserId != null) {
        teacher = " · преподаватель: " + [room.teacherName, room.teacherUserId != null ? `(ID ${room.teacherUserId})` : ""].filter(Boolean).join(" ");
    }

    let chips = "";
    if (room.hash) chips += `<span class="chip" data-copy="${escapeHTML(room.hash)}" title="Скопировать хеш"><b>Хеш</b>${escapeHTML(room.hash)}</span>`;
    if (item.contentLessonId != null) chips += `<span class="chip" data-copy="${escapeHTML(studCmsUrl(subject, item.contentLessonId))}" title="Скопировать ссылку на CMS"><b>CMS</b>${escapeHTML(item.contentLessonId)}</span>`;

    let metrics = "";
    if (item.score != null) metrics += `<span>Балл: <b class="${scoreCls(item.score)}">${escapeHTML(item.score)}</b></span>`;
    if (item.completeness != null) {
        metrics += `<span>Выполнено: <b>${escapeHTML(item.completeness)}%</b></span><span class="bar"><i class="${done ? "full" : ""}" style="width:${percent(item.completeness)}%"></i></span>`;
    }
    if (item.cardsCount != null) metrics += `<span>Карточки: <b>${escapeHTML(item.completedCardsCount ?? 0)}</b> / ${escapeHTML(item.cardsCount)}</span>`;
    if (item.type === "tests" && item.remainingTimeMinutes != null) {
        const rem = Number(item.remainingTimeMinutes);
        metrics += `<span>Осталось: <b class="${rem <= 15 ? "low" : rem <= 45 ? "mid" : ""}">${escapeHTML(rem)} мин</b></span>`;
    }

    /* API может вернуть одну и ту же запись несколько раз — оставляем уникальные URL */
    const audioUrls = [...new Set((Array.isArray(room.records) ? room.records : [])
        .filter((rec) => rec?.type === "audio" && rec.recordUrl)
        .map((rec) => rec.recordUrl))];
    const audio = audioUrls.length
        ? `<div class="records">${audioUrls.map((url, i) => `<div class="rec"><span>${audioUrls.length > 1 ? `Запись ${i + 1}` : "Запись"}</span><audio controls preload="none" src="${escapeHTML(url)}"></audio></div>`).join("")}</div>`
        : "";

    return `<div class="hw">
  ${item.lessonImageUrl ? `<img class="cover" src="${escapeHTML(item.lessonImageUrl)}" alt="" loading="lazy">` : ""}
  <div class="hbody">
    <div class="top"><span class="name">${escapeHTML(item.name || "Без названия")}</span>
      ${STUD_HW_TYPES[item.type] || item.type ? `<span class="tag">${escapeHTML(STUD_HW_TYPES[item.type] || item.type)}</span>` : ""}
      <span class="tag ${done ? "ok" : "bad"}">${done ? "выполнено" : "не выполнено"}</span></div>
    ${chips ? `<div class="chips">${chips}</div>` : ""}
    ${item.startingAt ? `<div class="dates">${escapeHTML(studFmtRange(item.startingAt, item.endAt) + teacher)}</div>` : ""}
    ${metrics ? `<div class="metrics">${metrics}</div>` : ""}
    <div class="actions">
      ${/^https?:\/\//i.test(room.link || "") ? `<a class="btn primary" href="${escapeHTML(room.link)}" target="_blank" rel="noopener">Открыть комнату</a>` : ""}
    </div>
    ${audio}
  </div></div>`;
}

/* Копирование внутри вкладки ДЗ. navigator.clipboard страницы-родителя здесь не годится:
   фокус во вкладке ДЗ, и браузер отклоняет запись («Document is not focused»).
   Поэтому берём clipboard самой вкладки, а при отказе — execCommand в её документе. */
function studCopyInDoc(doc, text) {
    const fallback = () => {
        const area = doc.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
        doc.body.appendChild(area);
        area.select();
        let ok = false;
        try { ok = doc.execCommand("copy"); } catch (e) { ok = false; }
        area.remove();
        return ok;
    };
    const clip = doc.defaultView?.navigator?.clipboard;
    if (!clip?.writeText) return Promise.resolve(fallback());
    return clip.writeText(text).then(() => true, () => fallback());
}

/* Фильтры вкладки ДЗ живут в localStorage её origin (наследуется от страницы-родителя)
   и переживают закрытие вкладки — у всех учеников общие настройки.
   Поиск не запоминаем: запрос от прошлого ученика выглядел бы как пустой список. */
const STUD_HW_FILTERS_KEY = "tsm_hw_filters_v1";

function studHwMonthLabel(iso) {
    const d = new Date(iso || "");
    if (!iso || Number.isNaN(d.getTime())) return "Без даты";
    const label = d.toLocaleDateString("ru-RU", { month: "long", year: "numeric" });
    return label.charAt(0).toUpperCase() + label.slice(1);
}

function setupStudentHomework(doc, items, subject) {
    const sorted = items.filter((item) => item && typeof item === "object")
        .sort((a, b) => new Date(b.startingAt || 0) - new Date(a.startingAt || 0));
    const $ = (id) => doc.getElementById(id);
    const hashes = [...new Set(sorted.map((item) => item.roomInfo?.hash).filter(Boolean))].sort();

    if (hashes.length) {
        $("hashf").innerHTML = `<option value="">все (${hashes.length})</option>`
            + hashes.map((hash) => `<option value="${escapeHTML(hash)}">${escapeHTML(hash)}</option>`).join("");
    } else {
        $("hashf").disabled = true;
    }

    let saved = {};
    try { saved = JSON.parse(doc.defaultView.localStorage.getItem(STUD_HW_FILTERS_KEY)) || {}; } catch {}
    const saveFilters = () => {
        try {
            doc.defaultView.localStorage.setItem(STUD_HW_FILTERS_KEY, JSON.stringify({
                type: $("typef").value, hash: $("hashf").value,
                undone: $("undonef").checked, group: $("groupf").value
            }));
        } catch {}
    };
    if (saved.type === "hw" || saved.type === "tests") $("typef").value = saved.type;
    if (saved.hash && hashes.includes(saved.hash)) $("hashf").value = saved.hash;
    $("undonef").checked = saved.undone === true;
    if (["month", "type", ""].includes(saved.group)) $("groupf").value = saved.group;

    const undoneTotal = sorted.filter((item) => !studHwDone(item)).length;

    function render() {
        const query = $("q").value.trim().toLowerCase();
        const hash = $("hashf").value;
        const type = $("typef").value;
        const onlyUndone = $("undonef").checked;
        const groupBy = $("groupf").value;
        const rows = sorted.filter((item) => (!query || String(item.name || "").toLowerCase().includes(query))
            && (!hash || item.roomInfo?.hash === hash)
            && (!type || studHwGroup(item.type) === type)
            && (!onlyUndone || !studHwDone(item)));
        $("count").textContent = `Показано ${rows.length} из ${sorted.length} · не выполнено всего: ${undoneTotal}`;

        let html;
        if (!rows.length) {
            html = `<div class="empty">${sorted.length ? "Ничего не найдено — измените фильтры" : "У ученика нет домашних заданий и тестов"}</div>`;
        } else if (!groupBy) {
            html = rows.map((item) => studHwRowHTML(item, subject)).join("");
        } else {
            /* Список уже отсортирован по дате убывания — группы идут в том же порядке */
            const groups = new Map();
            for (const item of rows) {
                const key = groupBy === "month" ? studHwMonthLabel(item.startingAt) : (STUD_HW_TYPES[item.type] || item.type || "Другое");
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push(item);
            }
            html = [...groups.entries()].map(([title, groupItems]) =>
                `<div class="hw-group"><div class="hw-group-head">${escapeHTML(title)}<span class="hw-group-count">${groupItems.length}</span></div>${groupItems.map((item) => studHwRowHTML(item, subject)).join("")}</div>`
            ).join("");
        }
        $("list").innerHTML = html;
    }

    ["q", "hashf", "typef", "groupf", "undonef"].forEach((id) => $(id).addEventListener(id === "q" ? "input" : "change", () => { render(); saveFilters(); }));
    $("list").addEventListener("click", (event) => {
        const chip = event.target.closest(".chip[data-copy]");
        if (!chip) return;
        studCopyInDoc(doc, chip.dataset.copy).then((ok) => {
            chip.classList.add(ok ? "copied" : "failed");
            setTimeout(() => chip.classList.remove("copied", "failed"), 1200);
        });
    });
    /* Битые обложки прячем без inline-обработчиков */
    $("list").addEventListener("error", (event) => {
        if (event.target.classList?.contains("cover")) event.target.remove();
    }, true);

    render();
}

async function openStudentHomework(kid, sectionKey) {
    const subject = detectTeacherSubject(sectionKey);
    const name = kid.name || [kid.surname, kid.firstName].filter(Boolean).join(" ") || `ID ${kid.id}`;
    const tab = window.open("", "_blank");
    if (!tab) {
        createNotify("Браузер заблокировал новую вкладку — разрешите всплывающие окна для этого сайта", "error");
        return;
    }
    tab.document.open();
    tab.document.write(studHwShell(name));
    tab.document.close();
    try {
        const items = await fetchStudentHomework(kid, subject);
        if (tab.closed) return;
        setupStudentHomework(tab.document, items, subject);
    } catch (error) {
        const err = error.name === "TimeoutError" ? new Error("сервер не ответил за минуту — попробуйте ещё раз") : error;
        console.error("[TSM Ученики] ошибка загрузки ДЗ:", error);
        if (tab.closed) return;
        const list = tab.document.getElementById("list");
        if (list) list.innerHTML = `<div class="empty">Не удалось загрузить ДЗ: ${escapeHTML(err.message)}</div>`;
        createNotify(`ДЗ ученика ${name}: ${err.message}`, "error");
    }
}

function OpenStudentsMenu() {
    if (!toggleTSMWindow(wintStudSkysmart)) return;
    /* Главное меню скрываем целиком — окно учеников занимает его место */
    const mainWin = tsmById("AFMS_addMenu");
    if (mainWin) mainWin.style.display = "none";
    tsmById("usersearchskysmart").value = "";
    loadStudents();
}
