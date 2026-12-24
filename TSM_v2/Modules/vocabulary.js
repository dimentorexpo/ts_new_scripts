/* =========================================================
   TSM Vocabulary — словарь ученика
   ========================================================= */

let allWordSets = [];
/* Наборы, показанные сейчас: при поиске — только найденные слова */
let visibleWordSets = [];
let vocabSearchTimer = null;
let globalWordsCounter = 0;
let isTaskPaused = false;
let isTaskCancelled = false;
let isTaskRunning = false;
/* Операция над словами (её можно остановить с итогом), а не загрузка словаря */
let vocabTaskIsOperation = false;
/* Каждая операция получает свой номер: устаревший цикл видит, что его заменили, и завершается */
let vocabTaskId = 0;
let vocabStudentId = "";
/* Выбор слов хранится отдельно от DOM — живой поиск больше не сбрасывает галочки */
const selectedWordIds = new Set();
/* Режим окна: «student» — словарь ученика по ID, «mobile» — слова аккаунта мобильного приложения Skyeng Words */
let vocabMode = "student";
/* Исходные записи слов мобильного приложения (meaningId → запись). Нужны для выбора слов по статусу */
const mobileRecords = new Map();
const mobileLog = [];

/* ---------- Язык словаря ---------- */

/* Языки из переключателя словаря на vimbox. Ключ совпадает с предметом в адресе
   (/kids/portuguese/…) и с параметром subjectArea в API */
const VOCAB_LANGS = {
    english: "Английский", chinese: "Китайский", french: "Французский", german: "Немецкий",
    greek: "Греческий", italian: "Итальянский", japanese: "Японский", korean: "Корейский",
    portuguese: "Португальский", spanish: "Испанский", turkish: "Турецкий"
};
const VOCAB_DEFAULT_LANG = "english";
/* Язык загруженного словаря: все операции идут именно по нему */
let vocabSubject = VOCAB_DEFAULT_LANG;
let vocabPageLang = null;

/* Разделы сайта, которые в адресе стоят на месте языка: /student/vocabulary — это английский по умолчанию */
const VOCAB_NOT_LANGS = new Set(["kids", "student", "teacher"]);

/* Язык из адреса страницы. На самой странице словаря подходит любой предмет, даже новый для TSM;
   на остальных — только языки из списка: у математики и других предметов словаря нет */
function detectVocabLang(url = location.href) {
    let path;
    try { path = new URL(url).pathname; } catch { return ""; }
    const [, subject = "", rest = ""] = path.match(/^\/(?:kids\/)?([a-z][a-z-]*)(\/.*)?$/i) || [];
    const key = subject.toLowerCase();
    if (Object.hasOwn(VOCAB_LANGS, key)) return key;
    return /\/vocabulary(\/|$)/.test(rest) && !VOCAB_NOT_LANGS.has(key) ? key : "";
}

const vocabLangLabel = (key) => (Object.hasOwn(VOCAB_LANGS, key) ? VOCAB_LANGS[key] : key);

function setVocabLang(key) {
    const select = tsmById("vocabLang");
    if (![...select.options].some((o) => o.value === key)) addOption(select, vocabLangLabel(key), key);
    select.value = key;
}

/* Подставляет язык страницы, если он сменился с прошлой проверки. Язык, выбранный вручную,
   не сбрасывается, пока пользователь не перейдёт на страницу другого языка */
function syncVocabLang() {
    const lang = detectVocabLang() || VOCAB_DEFAULT_LANG;
    if (lang === vocabPageLang) return;
    vocabPageLang = lang;
    setVocabLang(lang);
}

/* Адреса повторяют сам сайт: для выбранного предмета он работает через *-gateway и добавляет
   subjectArea в каждый запрос. Английский оставлен на прежних адресах — они проверены годами */
function wordsApi(path, subject = vocabSubject) {
    if (subject === VOCAB_DEFAULT_LANG) return `https://api-words.skyeng.ru/api${path}`;
    return `https://words-gateway.skyeng.ru/api${path}${path.includes("?") ? "&" : "?"}subjectArea=${encodeURIComponent(subject)}`;
}

/* Все страницы списка. Обычно хватает первой; остальные запрашиваются, только если сервер
   сам сообщил о них (meta.lastPage) — например, ограничил размер страницы */
async function fetchWordPages(path, subject, isStale) {
    const items = [];
    let lastPage = 1;
    for (let page = 1; page <= lastPage && page <= 50 && !isStale(); page++) {
        const pagePath = page === 1 ? path : /[?&]page=\d+/.test(path) ? path.replace(/([?&]page=)\d+/, `$1${page}`) : `${path}&page=${page}`;
        const response = await fetch(wordsApi(pagePath, subject), { headers: WORDS_API_HEADERS() });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = await response.json();
        items.push(...(body?.data || []));
        lastPage = Number(body?.meta?.lastPage) || 1;
    }
    return items;
}

function meaningsApi(idsParam, subject = vocabSubject) {
    const query = `/for-services/v2/meanings?ids=${idsParam}&acceptLanguage=ru`;
    if (subject === VOCAB_DEFAULT_LANG) return `https://dictionary.skyeng.ru/api${query}`;
    return `https://dictionary-gateway.skyeng.ru/api${query}&subjectArea=${encodeURIComponent(subject)}`;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function WORDS_API_HEADERS() {
    const currentToken = getGlobalToken() || token?.token_global || "";
    return {
        "accept": "application/json, text/plain, */*",
        "authorization": `Bearer ${currentToken}`
    };
}

const win_Vocabulary = `
<div class="tsm-window-grab">
    <div class="tsm-window-header">
        <span class="tsm-window-title">${tsmIcon("book", 15)} Словарь <span id="vocabModeBadge" class="tsm-mobile-badge tsm-hidden" title="Режим мобильного приложения Skyeng Words">${tsmIcon("phone", 12)} Моб.</span></span>
        <span class="tsm-toolbar-spacer"></span>
        <button type="button" class="tsm-btn tsm-btn-icon" id="ClearVocabulary" title="Очистить окно (слова ученика не удаляются)" aria-label="Очистить окно">${tsmIcon("eraser")}</button>
        <button type="button" class="tsm-btn tsm-btn-hide tsm-btn-icon" title="Скрыть" aria-label="Скрыть" id="hideVocabularyMenu">${tsmIcon("close")}</button>
    </div>
    <div class="tsm-mode-switch" id="vocabModeSwitch" role="tablist" aria-label="Источник словаря">
        <button type="button" class="tsm-mode-btn is-active" data-mode="student" role="tab" aria-selected="true">${tsmIcon("user", 14)} Ученик</button>
        <button type="button" class="tsm-mode-btn" data-mode="mobile" role="tab" aria-selected="false">${tsmIcon("phone", 14)} Моб. приложение</button>
    </div>
    <div id="vocabMobileBanner" class="tsm-mobile-banner tsm-hidden">
        <div class="tsm-mobile-banner-head">${tsmIcon("phone", 15)} Мобильное приложение Skyeng Words</div>
        <div class="tsm-mobile-banner-text">Слова аккаунта, под которым вы сейчас вошли на сайте, а не ученика. Сброс, «выучено» и скрытие меняют словарь в приложении.</div>
        <div id="vocabMobileLog" class="tsm-mobile-log"></div>
    </div>
    <div id="vocabularbar">
        <div id="searchtoolswords" class="tsm-input-group">
            <input id="iduserwords" class="tsm-input" inputmode="numeric" autocomplete="off" placeholder="ID ученика">
            <select id="vocabLang" class="tsm-select tsm-vocab-lang" title="Язык словаря — подставляется из адреса страницы" aria-label="Язык словаря">${Object.entries(VOCAB_LANGS).map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select>
            <button type="button" id="findwords" class="tsm-btn">Загрузить</button>
        </div>
        <div class="tsm-flex-row tsm-mb-8">
            <div class="tsm-progress-wrapper" id="tsm-progress-container">
                <div id="dynamicProgressBar" class="tsm-progress-base" style="width:0%;"></div>
                <span id="tsm-progress-label" class="tsm-progress-label">Введите ID ученика</span>
            </div>
            <button type="button" class="tsm-btn-pause tsm-hidden" id="btnPause" title="Пауза" aria-label="Пауза">${tsmIcon("pause", 13)}</button>
            <button type="button" class="tsm-btn-resume tsm-hidden" id="btnResume" title="Продолжить" aria-label="Продолжить">${tsmIcon("play", 13)}</button>
            <button type="button" class="tsm-btn-pause tsm-btn-task-stop tsm-hidden" id="btnStopTask" title="Остановить операцию" aria-label="Остановить операцию">${tsmIcon("stop", 13)}</button>
        </div>
        <div class="tsm-vocab-tools">
            <button type="button" class="tsm-btn-vertical" id="selectallwords" title="Выделить / снять выделение со всех слов">
                <span class="tsm-btn-vertical-icon">${tsmIcon("check-square", 18)}</span><span class="label" data-vocab-label="select">Выбрать все</span>
            </button>
            <button type="button" class="tsm-btn-vertical tsm-tone-ok" id="learncheckedwords" title="Отметить выбранные слова выученными">
                <span class="tsm-btn-vertical-icon">${tsmIcon("check-circle", 18)}</span><span class="label" data-vocab-label="learn">Выучить</span>
            </button>
            <button type="button" class="tsm-btn-vertical tsm-tone-warn" id="unlearnallwords" title="Сбросить прогресс выбранных (или всех) слов">
                <span class="tsm-btn-vertical-icon">${tsmIcon("reset", 18)}</span><span class="label" data-vocab-label="reset">Сброс прогресса</span>
            </button>
            <button type="button" class="tsm-btn-vertical tsm-tone-bad" id="delunlearnallwords" title="Удалить все выученные слова">
                <span class="tsm-btn-vertical-icon">${tsmIcon("trash", 18)}</span><span class="label" data-vocab-label="delLearned">Удалить выученные</span>
            </button>
            <button type="button" class="tsm-btn-vertical tsm-tone-bad" id="deleteallwords" title="Удалить выбранные слова (если ничего не выбрано — все)">
                <span class="tsm-btn-vertical-icon">${tsmIcon("x-circle", 18)}</span><span class="label" data-vocab-label="del">Удалить</span>
            </button>
        </div>
        <input id="searchwordinput" class="tsm-input tsm-hidden" autocomplete="off" placeholder="Поиск по слову">
        <div id="vocabSelectionInfo" class="tsm-selection-info"></div>
    </div>
    <div id="wordsout" class="tsm-words-out"></div>
</div>`;

const wintVocabulary = createTSMWindow("AFMS_Vocabulary", "winTopVocabulary", "winLeftVocabulary", win_Vocabulary);
wintVocabulary.className = "tsm-window tsm-window-vocabulary";

/* ---------- Прогресс-бар ---------- */

function setProgress(percent, label, tone) {
    const bar = tsmById("dynamicProgressBar");
    bar.style.width = `${percent}%`;
    /* Тон не передан — цвет операции сохраняется; пустая строка — сбрасывается */
    if (tone) bar.dataset.tone = tone;
    else if (tone === "") delete bar.dataset.tone;
    tsmById("tsm-progress-label").textContent = label;
}

function setPauseControls(running) {
    tsmById("btnPause").classList.toggle("tsm-hidden", !(running && !isTaskPaused));
    tsmById("btnResume").classList.toggle("tsm-hidden", !(running && isTaskPaused));
    tsmById("btnStopTask").classList.toggle("tsm-hidden", !(running && vocabTaskIsOperation));
    const wrapper = tsmById("tsm-progress-container");
    wrapper.classList.toggle("is-running", running);
    wrapper.classList.toggle("is-paused", running && isTaskPaused);
}

function startTask(tone, label) {
    isTaskPaused = false;
    isTaskCancelled = false;
    isTaskRunning = true;
    vocabTaskIsOperation = tone !== "search";
    setProgress(0, label, tone);
    setPauseControls(true);
    updateVocabButtons();
    return ++vocabTaskId;
}

const isTaskStale = (taskId) => isTaskCancelled || taskId !== vocabTaskId;

function finishTask(label, tone = "ok") {
    isTaskRunning = false;
    setPauseControls(false);
    updateVocabButtons();
    if (!isTaskCancelled) setProgress(100, label, tone);
}

/* Итог остановленной операции: сколько слов уже изменено */
function reportStoppedTask(taskId, completed, total, failed = 0) {
    const text = `Остановлено: обработано ${completed} из ${total}${failed ? `, ошибок: ${failed}` : ""}`;
    createNotify(text, "error");
    /* Окно могли очистить или занять новой задачей — тогда прогресс уже не наш */
    if (taskId !== vocabTaskId) return false;
    isTaskRunning = false;
    setPauseControls(false);
    updateVocabButtons();
    setProgress(total ? Math.round((completed / total) * 100) : 0, text, "warn");
    return true;
}

const vocabIdleLabel = () => (vocabMode === "mobile" ? `${MOBILE_TAG}: нажмите «Загрузить мои слова»` : "Введите ID ученика");

function resetVocabularyState() {
    vocabTaskId++;
    isTaskCancelled = true;
    isTaskPaused = false;
    isTaskRunning = false;
    clearTimeout(vocabSearchTimer);
    allWordSets = [];
    visibleWordSets = [];
    mobileRecords.clear();
    selectedWordIds.clear();
    tsmById("wordsout").innerHTML = "";
    tsmById("iduserwords").value = "";
    const search = tsmById("searchwordinput");
    search.value = "";
    search.classList.add("tsm-hidden");
    setProgress(0, vocabIdleLabel(), "");
    setPauseControls(false);
    updateSelectionInfo();
}

/* ---------- Пул конкурентных задач ---------- */

async function runConcurrentPool({ items, limit = 6, taskId, worker }) {
    if (!items.length) return;
    let nextIndex = 0;
    const workerCount = Math.min(limit, items.length);

    const workers = Array.from({ length: workerCount }, async () => {
        while (nextIndex < items.length) {
            while (isTaskPaused && !isTaskStale(taskId)) await sleep(200);
            if (isTaskStale(taskId)) return;

            const currentIndex = nextIndex++;
            await worker(items[currentIndex], currentIndex);
        }
    });

    await Promise.all(workers);
}

/* ---------- Универсальный батч-раннер ---------- */

async function runBatchOperation({ title, targetIds, confirmMessage, tone, doneLabel, successMessage, request }) {
    if (isTaskRunning) {
        createNotify("Дождитесь окончания текущей операции", "error");
        return false;
    }
    if (!vocabStudentId) {
        createNotify("Сначала загрузите словарь ученика", "error");
        return false;
    }
    /* В поле уже другой ID или язык — на экране слова не того ученика, которого имеют в виду */
    const fieldId = tsmById("iduserwords").value.replace(/\D/g, "");
    if (fieldId !== vocabStudentId || tsmById("vocabLang").value !== vocabSubject) {
        createNotify(`Загружен словарь ученика ${vocabStudentId} (${vocabLangLabel(vocabSubject)}), а в поле указано другое. Нажмите «Загрузить» и повторите`, "error");
        return false;
    }
    if (!targetIds.length) {
        createNotify("Нет слов для операции", "error");
        return false;
    }

    const confirmed = await tsmConfirm({
        title,
        message: `Ученик: ${vocabStudentId}\nСловарь: ${vocabLangLabel(vocabSubject)}\n\n${confirmMessage}`,
        okText: "Выполнить",
        danger: true
    });
    if (!confirmed) return false;

    const studentId = vocabStudentId;
    let failed = 0;
    let completed = 0;
    const total = targetIds.length;
    const taskId = startTask(tone, `0 / ${total}`);

    await runConcurrentPool({
        items: targetIds,
        limit: 6,
        taskId,
        worker: async (wordId) => {
            try {
                let res = await request(wordId, studentId);
                // Если сервер вернул 429 (Too Many Requests), делаем короткую паузу и одну повторную попытку
                if (res.status === 429) {
                    await sleep(600);
                    if (isTaskStale(taskId)) return;
                    res = await request(wordId, studentId);
                }
                if (!res.ok) failed++;
            } catch (err) {
                failed++;
                console.error(`[TSM Словарь] Ошибка операции над словом ${wordId}:`, err);
            }

            completed++;
            if (!isTaskStale(taskId)) {
                const percent = Math.round((completed / total) * 100);
                setProgress(percent, `${completed} / ${total}${failed ? ` · ошибок: ${failed}` : ""}`);
            }
        }
    });

    if (isTaskStale(taskId)) {
        /* Остановили кнопкой — показываем итог и обновляем список; очистили окно — только итог */
        if (reportStoppedTask(taskId, completed, total, failed)) await getwordsets(studentId);
        return false;
    }

    finishTask(failed ? `${doneLabel}, ошибок: ${failed}` : doneLabel, failed ? "warn" : "ok");
    const message = failed ? `${successMessage}, но ${failed} из ${total} не обработаны` : successMessage;
    createNotify(message, failed ? "error" : "message");
    selectedWordIds.clear();
    await getwordsets(studentId);
    return true;
}

const WORD_OPERATIONS = {
    delete: (wordId, studentId) =>
        fetch(wordsApi(`/v2/words/${wordId}.json?studentId=${studentId}`), { headers: WORDS_API_HEADERS(), method: "DELETE" }),
    learn: (wordId, studentId) =>
        fetch(wordsApi(`/for-vimbox/v1/words/${wordId}/skip.json?studentId=${studentId}`), { headers: WORDS_API_HEADERS(), method: "PUT" }),
    resetProgress: (wordId, studentId) =>
        fetch(wordsApi(`/trainings/v1/users/${studentId}/meanings/${wordId}/progress`), { headers: WORDS_API_HEADERS(), method: "DELETE" })
};

function allWordIds() {
    return [...new Set(allWordSets.flatMap((set) => set.words.map((w) => String(w.meaningId))))];
}

/* ---------- Публичные операции ---------- */

function deleteLearnedWords() {
    const learnedIds = [...new Set(allWordSets.flatMap((set) => set.words.filter((w) => w.isLearned).map((w) => String(w.meaningId))))];
    if (!learnedIds.length && allWordSets.length) {
        createNotify("Выученных слов в словаре нет", "error");
        return;
    }
    return runBatchOperation({
        title: "Удалить выученные слова",
        targetIds: learnedIds,
        confirmMessage: `Будут удалены все выученные слова: ${learnedIds.length} шт.`,
        tone: "bad",
        doneLabel: "Удалено",
        successMessage: "Выученные слова удалены",
        request: WORD_OPERATIONS.delete
    });
}

function learnSelectedWords() {
    const targetIds = [...selectedWordIds];
    if (!targetIds.length) {
        createNotify("Отметьте слова, которые нужно сделать выученными", "error");
        return;
    }
    return runBatchOperation({
        title: "Отметить выученными",
        targetIds,
        confirmMessage: `Отметить выученными выбранные слова: ${targetIds.length} шт.`,
        tone: "ok",
        doneLabel: "Выучено",
        successMessage: "Выбранные слова отмечены выученными",
        request: WORD_OPERATIONS.learn
    });
}

/* При активном поиске «ничего не выбрано» не значит «все слова»: на экране видна только часть */
function needsSelectionInSearch() {
    if (selectedWordIds.size || !isVocabSearchActive()) return false;
    createNotify("Включён поиск — отметьте слова или очистите поиск, чтобы затронуть весь словарь", "error");
    return true;
}

function resetProgressForSelectedWords() {
    if (needsSelectionInSearch()) return;
    const hasSelection = selectedWordIds.size > 0;
    const targetIds = hasSelection ? [...selectedWordIds] : allWordIds();
    return runBatchOperation({
        title: "Сбросить прогресс",
        targetIds,
        confirmMessage: hasSelection
            ? `Сбросить прогресс у выбранных слов: ${targetIds.length} шт.`
            : `Ничего не выбрано — прогресс будет сброшен у ВСЕХ слов словаря (${targetIds.length} шт.).`,
        tone: "warn",
        doneLabel: "Прогресс сброшен",
        successMessage: "Прогресс слов сброшен",
        request: WORD_OPERATIONS.resetProgress
    });
}

function deleteSelectedWords() {
    if (needsSelectionInSearch()) return;
    const hasSelection = selectedWordIds.size > 0;
    const targetIds = hasSelection ? [...selectedWordIds] : allWordIds();
    return runBatchOperation({
        title: "Удалить слова",
        targetIds,
        confirmMessage: hasSelection
            ? `Удалить выбранные слова: ${targetIds.length} шт.`
            : `Ничего не выбрано — будут удалены ВСЕ слова из словаря (${targetIds.length} шт.).`,
        tone: "bad",
        doneLabel: "Удалено",
        successMessage: "Слова удалены",
        request: WORD_OPERATIONS.delete
    });
}

/* ---------- Загрузка словаря ---------- */

async function getwordsets(studentId) {
    const parsed = parseSingleId(studentId);
    if (parsed.several) {
        createNotify("В поле несколько ID или лишние цифры — оставьте один ID ученика", "error");
        return;
    }
    studentId = parsed.id;
    if (!studentId) {
        createNotify("Введите ID ученика", "error");
        return;
    }
    vocabStudentId = studentId;
    const subject = tsmById("vocabLang").value || VOCAB_DEFAULT_LANG;
    vocabSubject = subject;
    if (!tsmById("iduserwords").value.trim()) tsmById("iduserwords").value = studentId;
    allWordSets = [];
    visibleWordSets = [];
    globalWordsCounter = 0;
    const out = tsmById("wordsout");
    out.innerHTML = "";
    tsmById("searchwordinput").classList.add("tsm-hidden");
    const taskId = startTask("search", `${vocabLangLabel(subject)}: загружаем наборы слов…`);
    out.innerHTML = tsmSkeleton(6);

    let sets;
    try {
        sets = await fetchWordPages(`/for-vimbox/v1/wordsets.json?studentId=${studentId}&pageSize=500`, subject, () => isTaskStale(taskId));
    } catch (err) {
        if (isTaskStale(taskId)) return;
        console.error("[TSM Словарь] Ошибка загрузки:", err);
        finishTask("Ошибка загрузки", "warn");
        out.innerHTML = tsmEmptyState("alert", "Не удалось загрузить словарь", `Проверьте ID ученика и авторизацию (${err.message})`, tsmRetryButton());
        tsmQuery("#wordsout .tsm-empty-retry")?.addEventListener("click", () => getwordsets(studentId));
        return;
    }

    if (isTaskStale(taskId)) return;
    if (!sets.length) {
        finishTask("Словарь пуст", "");
        out.innerHTML = tsmEmptyState("book", "У ученика нет слов в словаре", `Язык: ${vocabLangLabel(subject)}. Другой язык можно выбрать рядом с ID`);
        return;
    }

    const loadedSets = new Array(sets.length);
    const meaningsCache = new Map();
    let completedSets = 0;
    let loadedWordsCount = 0;
    let failedSets = 0;

    await runConcurrentPool({
        items: sets,
        limit: 4,
        taskId,
        worker: async (wordset, index) => {
            try {
                const words = await fetchWordPages(
                    `/v1/wordsets/${wordset.id}/words.json?wordsetId=${wordset.id}&studentId=${studentId}&page=1&pageSize=500`,
                    subject, () => isTaskStale(taskId)
                );

                if (words.length) {
                    const missingIds = words
                        .map((w) => String(w.meaningId))
                        .filter((id) => id && !meaningsCache.has(id));

                    if (missingIds.length) {
                        const CHUNK_SIZE = 60;
                        const chunks = [];
                        for (let i = 0; i < missingIds.length; i += CHUNK_SIZE) {
                            chunks.push(missingIds.slice(i, i + CHUNK_SIZE));
                        }
                        await Promise.all(chunks.map(async (chunk) => {
                            try {
                                const idsParam = chunk.join(",");
                                const meanings = await fetch(meaningsApi(idsParam, subject), {
                                    headers: WORDS_API_HEADERS()
                                }).then((r) => (r.ok ? r.json() : []));

                                if (Array.isArray(meanings)) {
                                    for (const m of meanings) {
                                        if (m && m.id) meaningsCache.set(String(m.id), m);
                                    }
                                }
                            } catch (mErr) {
                                console.warn("[TSM Словарь] Не удалось получить перевод части слов:", mErr);
                            }
                        }));
                    }
                }

                if (isTaskStale(taskId)) return;

                const wordSetData = {
                    title: wordset.title,
                    words: words.map((w) => ({
                        text: meaningsCache.get(String(w.meaningId))?.text || `#${w.meaningId}`,
                        isLearned: w.isLearned,
                        progress: w.progress ?? 0,
                        meaningId: w.meaningId
                    }))
                };

                loadedSets[index] = wordSetData;
                loadedWordsCount += wordSetData.words.length;
            } catch (err) {
                failedSets++;
                console.error("[TSM Словарь] Ошибка загрузки набора " + wordset.title, err);
            }

            completedSets++;
            if (!isTaskStale(taskId)) {
                setProgress(
                    Math.round((completedSets / sets.length) * 100),
                    `Наборы ${completedSets}/${sets.length} · слов: ${loadedWordsCount}`
                );
            }
        }
    });

    if (isTaskStale(taskId)) return;

    allWordSets = loadedSets.filter(Boolean);
    globalWordsCounter = allWordSets.reduce((acc, s) => acc + s.words.length, 0);
    if (!allWordSets.length) {
        showAllSetsFailed(sets.length, () => getwordsets(studentId));
        return;
    }
    dropMissingSelection();
    /* После операции список перечитан — применяем поиск, который остался в поле */
    liveSearch(tsmById("searchwordinput").value);
    tsmById("searchwordinput").classList.remove("tsm-hidden");
    finishTask(`${vocabLangLabel(subject)} · слов: ${globalWordsCounter}, наборов: ${allWordSets.length}${failedSets ? `, не загружено: ${failedSets}` : ""}`, failedSets ? "warn" : "search");
    if (failedSets) createNotify(`Не удалось загрузить наборов: ${failedSets} из ${sets.length}. Список слов неполный — нажмите «Загрузить» ещё раз`, "error");
}

/* Ни один набор не загрузился: без этого на экране навсегда оставалась заглушка загрузки */
function showAllSetsFailed(total, retry) {
    finishTask("Ошибка загрузки", "warn");
    tsmById("wordsout").innerHTML = tsmEmptyState("alert", "Не удалось загрузить слова", `Не загрузился ни один набор из ${total}. Повторите через минуту`, tsmRetryButton());
    tsmQuery("#wordsout .tsm-empty-retry")?.addEventListener("click", retry);
}

/* Удалённые слова не должны оставаться в выборе после остановленной операции */
function dropMissingSelection() {
    const present = new Set(allWordIds());
    selectedWordIds.forEach((id) => { if (!present.has(id)) selectedWordIds.delete(id); });
}

/* ---------- Рендер ---------- */

function renderWordSets(wordSets, isSearch = false) {
    visibleWordSets = wordSets;
    const html = wordSets.map((wordSet) => {
        const learned = wordSet.words.filter((w) => w.isLearned).length;
        const rows = wordSet.words.map((word) => {
            const id = escapeHTML(word.meaningId);
            return `<div class="tsm-word-row${word.isLearned ? " is-learned" : ""}${word.isHidden ? " is-hidden-word" : ""}" data-word-id="${id}">
                <label class="tsm-custom-checkbox">
                    <input type="checkbox" name="checkfordel" class="tsm-checkbox" ${selectedWordIds.has(String(word.meaningId)) ? "checked" : ""}>
                    <span class="tsm-checkmark"></span>
                </label>
                <div class="tsm-word-text" title="${escapeHTML(word.text + (word.translation ? " — " + word.translation : ""))}">${escapeHTML(word.text)}${word.translation ? `<span class="tsm-word-tr"> — ${escapeHTML(word.translation)}</span>` : ""}</div>
                <button type="button" class="tsm-btn-save-word" data-action="copy-word" title="Скопировать ссылку в CMS" aria-label="Скопировать ссылку в CMS">${tsmIcon("link", 14)}</button>
                <div class="tsm-word-id tsm-word-stat">${id}</div>
                ${word.mobile ? `<div class="tsm-word-stat tsm-word-progress" title="${escapeHTML(mobileProgressHint(word))}"><span>${Math.min(word.correct, MOBILE_LEARNED_ANSWERS)}/${MOBILE_LEARNED_ANSWERS}</span><span class="tsm-word-progress-track"><i style="width:${Math.min(100, Math.round((word.correct / MOBILE_LEARNED_ANSWERS) * 100))}%"></i></span></div>` : `<div class="tsm-word-stat tsm-word-progress" title="Прогресс заучивания"><span>${escapeHTML(word.progress)}%</span><span class="tsm-word-progress-track"><i style="width:${Math.max(0, Math.min(100, Number(word.progress) || 0))}%"></i></span></div>`}
                <div class="tsm-learned-status" title="${word.isHidden ? "Убрано из изучения (скрыто)" : word.isLearned ? "Выучено" : "Не выучено"}">${word.isHidden ? tsmIcon("x-circle", 14) : word.isLearned ? tsmIcon("check", 14) : "·"}</div>
            </div>`;
        }).join("");

        return `<div class="tsm-wordset">
            <div class="tsm-wordset-title${isSearch ? " active" : ""}" role="button" tabindex="0" aria-expanded="${isSearch}">
                <span class="tsm-wordset-name">${escapeHTML(wordSet.title)}</span>
                <span class="tsm-wordset-count" title="Выучено / всего">${learned}/${wordSet.words.length}</span>
            </div>
            <div class="tsm-words-box${isSearch ? "" : " tsm-hidden"}">
                <div class="tsm-word-row tsm-word-row-header">
                    <label class="tsm-custom-checkbox" title="Выбрать весь набор">
                        <input type="checkbox" name="selectwordsinonelesson" class="tsm-checkbox-all">
                        <span class="tsm-checkmark"></span>
                    </label>
                    <div>Слово / фраза</div><div></div><div class="tsm-text-right">ID</div><div class="tsm-text-right">${vocabMode === "mobile" ? "Отв." : "%"}</div><div class="tsm-text-center">${tsmIcon("check", 13)}</div>
                </div>
                <div>${rows}</div>
            </div>
        </div>`;
    }).join("");

    tsmById("wordsout").innerHTML = html || tsmEmptyState("book", "Ничего не найдено", "Измените поисковый запрос");
    tsmQueryAll("#wordsout .tsm-words-box").forEach(syncGroupToggle);
    updateSelectionInfo();
}

function syncGroupToggle(box) {
    const toggle = box.querySelector(".tsm-checkbox-all");
    const boxes = Array.from(box.querySelectorAll('[name="checkfordel"]'));
    if (toggle) toggle.checked = boxes.length > 0 && boxes.every((chk) => chk.checked);
}

const isVocabSearchActive = () => Boolean(tsmById("searchwordinput").value.trim()) && allWordSets.length > 0;
const visibleWordIds = () => [...new Set(visibleWordSets.flatMap((set) => set.words.map((w) => String(w.meaningId))))];

function updateSelectionInfo() {
    const info = tsmById("vocabSelectionInfo");
    const visible = new Set(visibleWordIds());
    const hidden = [...selectedWordIds].filter((id) => !visible.has(id)).length;
    info.textContent = selectedWordIds.size
        ? `Выбрано слов: ${selectedWordIds.size}${hidden ? ` (из них не видно из-за поиска: ${hidden})` : ""}` : "";
    updateVocabButtons();
}

/* Подписи сразу говорят, что будет затронуто: выбранные слова или весь словарь */
function updateVocabButtons() {
    const count = selectedWordIds.size;
    const searching = isVocabSearchActive();
    const mobile = vocabMode === "mobile";
    const setLabel = (key, text) => { tsmQuery(`#vocabularbar [data-vocab-label="${key}"]`).textContent = text; };

    setLabel("select", searching ? `Выбрать найденные (${visibleWordIds().length})` : "Выбрать все");
    setLabel("learn", `${VOCAB_LABELS[vocabMode].learn[0]}${count ? ` (${count})` : ""}`);
    setLabel("reset", count ? `Сбросить прогресс (${count})` : "Сбросить весь прогресс");
    setLabel("del", mobile
        ? (count ? `Убрать из изучения (${count})` : "Убрать все из изучения")
        : (count ? `Удалить (${count})` : "Удалить все"));

    const idle = !isTaskRunning && allWordSets.length > 0;
    ["selectallwords", "delunlearnallwords"].forEach((id) => { tsmById(id).disabled = !idle; });
    tsmById("learncheckedwords").disabled = !idle || !count;
    ["unlearnallwords", "deleteallwords"].forEach((id) => { tsmById(id).disabled = !idle || (searching && !count); });
}

/* «Выбрать все» при поиске отмечает только найденные слова; прежний выбор сохраняется */
function toggleAllWordSelection() {
    const ids = visibleWordIds();
    const selectAll = ids.some((id) => !selectedWordIds.has(id));
    ids.forEach((id) => (selectAll ? selectedWordIds.add(id) : selectedWordIds.delete(id)));
    tsmQueryAll('#wordsout [name="checkfordel"]').forEach((chk) => { chk.checked = selectAll; });
    tsmQueryAll("#wordsout .tsm-words-box").forEach(syncGroupToggle);
    updateSelectionInfo();
}

function liveSearch(query) {
    clearTimeout(vocabSearchTimer);
    if (!allWordSets.length) return;
    const q = query.toLowerCase().trim();
    if (!q) {
        renderWordSets(allWordSets, false);
        return;
    }
    const filtered = allWordSets
        .map((set) => ({ title: set.title, words: set.words.filter((w) => w.text.toLowerCase().includes(q)) }))
        .filter((set) => set.words.length > 0);
    renderWordSets(filtered, true);
}

/* =========================================================
   Режим «Мобильное приложение Skyeng Words»
   Работает со словарём аккаунта, под которым вы вошли на сайте
   (токен token_global), через words-gateway — тот же API, что у приложения.
   Запросы идут через фоновый скрипт (CORS-прокси TSM).
   ========================================================= */

const MOBILE_API = "https://words-gateway.skyeng.ru/api";
const MOBILE_BATCH_SIZE = 50;
const MOBILE_BATCH_PAUSE_MS = 1000;
const MOBILE_TAG = "Моб. приложение";

/* Алгоритм тренажёра: слово выучено при 6 и более верных ответах (correctAnswersNumber),
   trainingIntervalsNumber — номер интервала повторения (1–14), длительности в секундах ниже */
const MOBILE_LEARNED_ANSWERS = 6;
const MOBILE_INTERVAL_SECONDS = [1, 3, 25, 60, 150, 360, 1800, 7200, 86400, 432000, 2160000, 5184000, 15552000, 31536000];

function formatInterval(seconds) {
    if (seconds < 60) return `${seconds} с`;
    if (seconds < 3600) return `${Math.round(seconds / 60)} мин`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)} ч`;
    return `${Math.round(seconds / 86400)} дн`;
}

function mobileProgressHint(word) {
    const interval = MOBILE_INTERVAL_SECONDS[word.intervals - 1];
    return `Верных ответов: ${word.correct} из ${MOBILE_LEARNED_ANSWERS} (выучено при ${MOBILE_LEARNED_ANSWERS}+)\nИнтервал повторения №${word.intervals}${interval ? ` — ${formatInterval(interval)}` : ""}`;
}

const VOCAB_LABELS = {
    student: {
        learn: ["Выучить", "Отметить выбранные слова выученными"],
        reset: ["Сброс прогресса", "Сбросить прогресс выбранных (или всех) слов"],
        delLearned: ["Удалить выученные", "Удалить все выученные слова"],
        del: ["Удалить", "Удалить выбранные слова (если ничего не выбрано — все)"]
    },
    mobile: {
        learn: ["Выучено", `${MOBILE_TAG}: отметить выбранные слова выученными`],
        reset: ["Сброс прогресса", `${MOBILE_TAG}: сбросить прогресс выбранных (или всех) слов`],
        delLearned: ["Убрать выученные", `${MOBILE_TAG}: убрать из изучения все выученные слова`],
        del: ["Убрать из изучения", `${MOBILE_TAG}: убрать из изучения выбранные слова (если ничего не выбрано — все)`]
    }
};
const VOCAB_BUTTON_IDS = { learn: "learncheckedwords", reset: "unlearnallwords", delLearned: "delunlearnallwords", del: "deleteallwords" };

function setVocabMode(mode) {
    if (mode === vocabMode) return;
    if (isTaskRunning) {
        createNotify("Дождитесь окончания текущей операции или нажмите «Очистить»", "error");
        return;
    }
    /* resetVocabularyState очищает поле ID — при переключении вкладок оставляем введённое значение */
    const idField = tsmById("iduserwords");
    const savedStudentId = idField.value;
    resetVocabularyState();
    idField.value = savedStudentId;
    vocabMode = mode;
    const mobile = mode === "mobile";
    wintVocabulary.classList.toggle("tsm-vocab-mobile", mobile);
    tsmQueryAll("#vocabModeSwitch [data-mode]").forEach((btn) => {
        const active = btn.dataset.mode === mode;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
    });
    tsmById("vocabMobileBanner").classList.toggle("tsm-hidden", !mobile);
    tsmById("vocabModeBadge").classList.toggle("tsm-hidden", !mobile);
    tsmById("findwords").textContent = mobile ? "Загрузить мои слова" : "Загрузить";
    for (const [key, id] of Object.entries(VOCAB_BUTTON_IDS)) {
        const btn = tsmById(id);
        const [label, title] = VOCAB_LABELS[mode][key];
        btn.querySelector(".label").textContent = label;
        btn.title = title;
    }
    setProgress(0, vocabIdleLabel(), "");
    updateVocabButtons();
    renderMobileLog();
}

function renderMobileLog() {
    const box = tsmById("vocabMobileLog");
    box.innerHTML = mobileLog.slice(-5).map((e) => `<div>${escapeHTML(e.time)} · ${escapeHTML(e.text)}</div>`).join("");
}

function addMobileLog(text) {
    mobileLog.push({ time: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }), text });
    renderMobileLog();
}

function mobileHeaders(withBody) {
    const accessToken = getGlobalToken() || token?.token_global || "";
    if (!accessToken) throw new Error("не найден токен token_global — войдите на сайт Skyeng");
    const headers = {
        "Authorization": `Bearer ${accessToken}`,
        "Accept": "application/json",
        "Accept-Language": "ru",
        "appId": "skyeng.words.prod",
        "Skyeng-Mobile-App-Id": "skyeng.words.prod",
        "Skyeng-Mobile-App-Version": "10.15",
        "User-Agent": "Skyeng/10.15 (7621) Android/16"
    };
    if (withBody) headers["Content-Type"] = "application/json; charset=utf-8";
    return headers;
}

async function mobileFetch(path, { method = "GET", body = null } = {}) {
    const requestOptions = { method, headers: mobileHeaders(body !== null) };
    if (body !== null) requestOptions.body = JSON.stringify(body);
    for (let attempt = 0; attempt < 2; attempt++) {
        const response = await sendRuntimeMessage({ action: "getOvercomeCORS", fetchURL: `${MOBILE_API}${path}`, requestOptions });
        if (response?.success) return response.fetchAnswer ? JSON.parse(response.fetchAnswer) : null;
        const error = response?.error || "нет ответа от расширения";
        if (attempt === 0 && /HTTP 429/.test(error)) {
            await sleep(1500);
            continue;
        }
        throw new Error(error);
    }
}

async function mobileFetchAllPages(buildPath, taskId) {
    const items = [];
    let page = 1;
    let lastPage = 1;
    do {
        if (isTaskStale(taskId)) return items;
        const response = await mobileFetch(buildPath(page));
        items.push(...(response?.data || []));
        lastPage = Number(response?.meta?.lastPage) || 1;
        page++;
    } while (page <= lastPage);
    return items;
}

async function loadMobileWords() {
    const out = tsmById("wordsout");
    out.innerHTML = tsmSkeleton(6);
    tsmById("searchwordinput").classList.add("tsm-hidden");
    allWordSets = [];
    visibleWordSets = [];
    mobileRecords.clear();
    const subject = tsmById("vocabLang").value || VOCAB_DEFAULT_LANG;
    vocabSubject = subject;
    const taskId = startTask("search", `${MOBILE_TAG} · ${vocabLangLabel(subject)}: загружаем наборы…`);

    let sets;
    try {
        sets = await mobileFetchAllPages((page) => `/for-mobile/v2/wordsets.json?pageSize=200&page=${page}&imageWidths=315&subjectArea=${encodeURIComponent(subject)}`, taskId);
    } catch (err) {
        if (isTaskStale(taskId)) return;
        console.error("[TSM Словарь/Моб.] Ошибка загрузки наборов:", err);
        finishTask("Ошибка загрузки", "warn");
        out.innerHTML = tsmEmptyState("alert", `${MOBILE_TAG}: не удалось загрузить словарь`, `Проверьте, что вы вошли на сайт Skyeng (${err.message})`, tsmRetryButton());
        tsmQuery("#wordsout .tsm-empty-retry")?.addEventListener("click", loadMobileWords);
        createNotify(`${MOBILE_TAG}: не удалось загрузить словарь — ${err.message}`, "error");
        return;
    }
    if (isTaskStale(taskId)) return;
    if (!sets.length) {
        finishTask("Словарь пуст", "");
        out.innerHTML = tsmEmptyState("book", "В мобильном приложении нет наборов слов", `Язык: ${vocabLangLabel(subject)}. Другой язык можно выбрать рядом с кнопкой загрузки`);
        return;
    }

    const records = new Map();
    const loadedSets = new Array(sets.length);
    let done = 0;
    let failedSets = 0;

    await runConcurrentPool({
        items: sets,
        limit: 4,
        taskId,
        worker: async (wordset, index) => {
            try {
                const words = await mobileFetchAllPages((page) => `/for-training/v1/wordsets/${wordset.id}/words.json?pageSize=300&page=${page}&subjectArea=${encodeURIComponent(subject)}`, taskId);
                words.forEach((w) => { if (!records.has(String(w.meaningId))) records.set(String(w.meaningId), w); });
                loadedSets[index] = { title: wordset.title, words };
            } catch (err) {
                failedSets++;
                console.error(`[TSM Словарь/Моб.] Ошибка набора ${wordset.title}:`, err);
            }
            done++;
            if (!isTaskStale(taskId)) setProgress(Math.round((done / sets.length) * 100), `${MOBILE_TAG}: наборы ${done}/${sets.length} · слов: ${records.size}`);
        }
    });
    if (isTaskStale(taskId)) return;

    /* Тексты и переводы — публичный словарь, токен не нужен */
    const meanings = new Map();
    const ids = [...records.keys()];
    for (let i = 0; i < ids.length; i += 60) {
        if (isTaskStale(taskId)) return;
        try {
            const chunk = ids.slice(i, i + 60).join(",");
            const list = await (subject === VOCAB_DEFAULT_LANG
                ? fetch(`https://dictionary.skyeng.ru/api/public/v1/meanings?ids=${chunk}`)
                : fetch(meaningsApi(chunk, subject), { headers: WORDS_API_HEADERS() })
            ).then((r) => (r.ok ? r.json() : []));
            if (Array.isArray(list)) list.forEach((m) => { if (m?.id) meanings.set(String(m.id), m); });
        } catch (mErr) {
            console.warn("[TSM Словарь/Моб.] Не удалось получить тексты слов:", mErr);
        }
    }

    mobileRecords.clear();
    records.forEach((rec, id) => mobileRecords.set(id, rec));
    allWordSets = loadedSets.filter(Boolean).map((set) => ({
        title: set.title,
        words: set.words.map((w) => {
            const m = meanings.get(String(w.meaningId));
            return {
                text: m?.text || `#${w.meaningId}`,
                translation: m?.translation?.text || "",
                isLearned: w.status === "known",
                isHidden: w.status === "hidden",
                progress: null,
                intervals: w.trainingIntervalsNumber ?? 0,
                correct: w.correctAnswersNumber ?? 0,
                mobile: true,
                meaningId: w.meaningId
            };
        })
    }));
    globalWordsCounter = records.size;
    if (!allWordSets.length) {
        showAllSetsFailed(sets.length, loadMobileWords);
        return;
    }
    dropMissingSelection();
    /* После операции список перечитан — применяем поиск, который остался в поле */
    liveSearch(tsmById("searchwordinput").value);
    tsmById("searchwordinput").classList.remove("tsm-hidden");

    const counts = { "in progress": 0, known: 0, hidden: 0 };
    records.forEach((r) => { if (r.status in counts) counts[r.status]++; });
    finishTask(`${vocabLangLabel(subject)} · слов ${records.size}: учится ${counts["in progress"]} · выучено ${counts.known} · скрыто ${counts.hidden}`, failedSets ? "warn" : "search");
    if (failedSets) createNotify(`${MOBILE_TAG}: не загружено наборов ${failedSets} из ${sets.length}. Список неполный — нажмите «Загрузить мои слова» ещё раз`, "error");
}

const mobileNow = () => `${new Date().toISOString().slice(0, 19)}+0000`;
const mobileBase = (r) => ({
    id: String(r.id),
    meaningId: r.meaningId,
    trainingIntervalsNumber: r.trainingIntervalsNumber ?? 0,
    correctAnswersNumber: r.correctAnswersNumber ?? 0,
    status: r.status
});

const MOBILE_OPS = {
    reset: {
        title: "Сброс прогресса",
        what: "Будет сброшен прогресс (ступень и счётчик ответов обнулятся, слово вернётся в изучение)",
        skipNote: "скрытые слова не трогаем, иначе они вернулись бы в изучение",
        tone: "warn",
        doneLabel: "Прогресс сброшен",
        pick: (r) => r.status !== "hidden",
        apply: (r, now) => ({ ...mobileBase(r), trainingIntervalsNumber: 0, correctAnswersNumber: 0, status: "in progress", updatedAt: now })
    },
    learn: {
        title: "Отметить выученными",
        what: "Слова будут отмечены выученными (status = known)",
        skipNote: "слова уже выучены",
        tone: "ok",
        doneLabel: "Выучено",
        pick: (r) => r.status !== "known",
        apply: (r, now) => ({ ...mobileBase(r), status: "known", updatedAt: now })
    },
    hide: {
        title: "Убрать из изучения",
        what: "Слова будут убраны из изучения (status = hidden) и пропадут из приложения",
        skipNote: "слова уже скрыты",
        tone: "bad",
        doneLabel: "Убрано из изучения",
        pick: (r) => r.status !== "hidden",
        apply: (r, now) => ({ ...mobileBase(r), status: "hidden", updatedAt: now })
    }
};

/* Отправка записей пачками: синхронизация одним запросом на пачку, пауза между пачками */
async function postMobileBatches(words, taskId, label) {
    const okIds = [];
    let failed = 0;
    for (let i = 0; i < words.length; i += MOBILE_BATCH_SIZE) {
        while (isTaskPaused && !isTaskStale(taskId)) await sleep(200);
        if (isTaskStale(taskId)) return { okIds, failed, stopped: true };
        const batch = words.slice(i, i + MOBILE_BATCH_SIZE);
        try {
            await mobileFetch(`/v1/words/synchronize.json?subjectArea=${encodeURIComponent(vocabSubject)}`, { method: "POST", body: { currentDateTime: mobileNow(), words: batch } });
            batch.forEach((w) => okIds.push(String(w.meaningId)));
        } catch (err) {
            failed += batch.length;
            console.error("[TSM Словарь/Моб.] Ошибка пачки:", err);
            createNotify(`${MOBILE_TAG}: пачка из ${batch.length} слов не записана — ${err.message}`, "error");
        }
        const handled = Math.min(i + MOBILE_BATCH_SIZE, words.length);
        if (!isTaskStale(taskId)) setProgress(Math.round((handled / words.length) * 100), `${label}: ${handled} / ${words.length}${failed ? ` · ошибок: ${failed}` : ""}`);
        if (handled < words.length) await sleep(MOBILE_BATCH_PAUSE_MS);
    }
    return { okIds, failed, stopped: false };
}

async function runMobileOperation(opKey, requestedIds, scopeNote) {
    if (isTaskRunning) {
        createNotify("Дождитесь окончания текущей операции", "error");
        return false;
    }
    if (!mobileRecords.size) {
        createNotify(`${MOBILE_TAG}: сначала нажмите «Загрузить мои слова»`, "error");
        return false;
    }
    if (tsmById("vocabLang").value !== vocabSubject) {
        createNotify(`Загружен словарь «${vocabLangLabel(vocabSubject)}», а выбран другой язык. Загрузите слова заново`, "error");
        return false;
    }
    const op = MOBILE_OPS[opKey];
    const targets = requestedIds.map((id) => mobileRecords.get(String(id))).filter(Boolean).filter(op.pick);
    const skipped = requestedIds.length - targets.length;
    if (!targets.length) {
        createNotify(`${MOBILE_TAG}: нет слов для операции — ${op.skipNote}`, "error");
        return false;
    }

    const confirmed = await tsmConfirm({
        title: `📱 ${MOBILE_TAG}: ${op.title}`,
        message: `Это словарь мобильного приложения Skyeng Words — аккаунта, под которым вы вошли на сайте, а не ученика.\nСловарь: ${vocabLangLabel(vocabSubject)}\n\n${op.what}: ${targets.length} шт.${skipped ? `\nПропущено: ${skipped} (${op.skipNote}).` : ""}\n${scopeNote}`,
        okText: "Выполнить",
        danger: true
    });
    if (!confirmed) return false;

    const now = mobileNow();
    const taskId = startTask(op.tone, `${MOBILE_TAG}: 0 / ${targets.length}`);
    const { okIds, failed, stopped } = await postMobileBatches(targets.map((r) => op.apply(r, now)), taskId, MOBILE_TAG);
    if (stopped) {
        addMobileLog(`${op.title}: остановлено, записано ${okIds.length} из ${targets.length}`);
        if (reportStoppedTask(taskId, okIds.length + failed, targets.length, failed)) await loadMobileWords();
        return false;
    }

    finishTask(failed ? `${op.doneLabel}, ошибок: ${failed}` : op.doneLabel, failed ? "warn" : "ok");
    addMobileLog(`${op.title}: ${okIds.length} слов${failed ? `, ошибок ${failed}` : ""}`);
    const summary = `${MOBILE_TAG}: ${op.doneLabel.toLowerCase()} — ${okIds.length} слов${failed ? `, не обработано ${failed}` : ""}`;
    createNotify(summary, failed ? "error" : "message");
    selectedWordIds.clear();
    await loadMobileWords();
    return true;
}

const mobileScope = () => (selectedWordIds.size ? `Затронуты выбранные слова (${selectedWordIds.size}).` : "Ничего не выбрано — затронуты ВСЕ слова словаря.");
const mobileTargets = () => (selectedWordIds.size ? [...selectedWordIds] : allWordIds());

function mobileResetSelected() { return needsSelectionInSearch() ? undefined : runMobileOperation("reset", mobileTargets(), mobileScope()); }
function mobileHideSelected() { return needsSelectionInSearch() ? undefined : runMobileOperation("hide", mobileTargets(), mobileScope()); }
function mobileLearnSelected() {
    if (!selectedWordIds.size) {
        createNotify("Отметьте слова, которые нужно сделать выученными", "error");
        return;
    }
    return runMobileOperation("learn", [...selectedWordIds], mobileScope());
}
function mobileHideLearned() {
    const learned = [...mobileRecords.values()].filter((r) => r.status === "known").map((r) => String(r.meaningId));
    if (!learned.length) {
        createNotify(`${MOBILE_TAG}: выученных слов нет`, "error");
        return;
    }
    return runMobileOperation("hide", learned, "Затронуты все выученные слова.");
}

/* ---------- Делегированные обработчики ---------- */

const wordsOut = tsmById("wordsout");

wordsOut.addEventListener("click", async (event) => {
    const title = event.target.closest(".tsm-wordset-title");
    if (title) {
        const box = title.nextElementSibling;
        const open = !box.classList.toggle("tsm-hidden");
        title.classList.toggle("active", open);
        title.setAttribute("aria-expanded", String(open));
        return;
    }
    const copyBtn = event.target.closest('[data-action="copy-word"]');
    if (copyBtn) {
        const id = copyBtn.closest(".tsm-word-row").dataset.wordId;
        if (await copyWithNotify(`https://dictionary.skyeng.ru/cms/meaning/${id}`, "Ссылка на слово в CMS скопирована")) flashButton(copyBtn, "✓");
    }
});

wordsOut.addEventListener("keydown", (event) => {
    const title = event.target.closest(".tsm-wordset-title");
    if (title && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        title.click();
    }
});

wordsOut.addEventListener("change", (event) => {
    const box = event.target.closest(".tsm-words-box");
    if (!box) return;
    if (event.target.classList.contains("tsm-checkbox-all")) {
        box.querySelectorAll('[name="checkfordel"]').forEach((chk) => {
            chk.checked = event.target.checked;
            const id = chk.closest(".tsm-word-row").dataset.wordId;
            if (chk.checked) selectedWordIds.add(id);
            else selectedWordIds.delete(id);
        });
    } else if (event.target.name === "checkfordel") {
        const id = event.target.closest(".tsm-word-row").dataset.wordId;
        if (event.target.checked) selectedWordIds.add(id);
        else selectedWordIds.delete(id);
    }
    /* Одно слово бывает в нескольких наборах — его галочки меняются вместе */
    tsmQueryAll('#wordsout [name="checkfordel"]').forEach((chk) => {
        chk.checked = selectedWordIds.has(chk.closest(".tsm-word-row").dataset.wordId);
    });
    tsmQueryAll("#wordsout .tsm-words-box").forEach(syncGroupToggle);
    updateSelectionInfo();
});

tsmById("searchwordinput").addEventListener("input", function () {
    clearTimeout(vocabSearchTimer);
    vocabSearchTimer = setTimeout(() => liveSearch(this.value), 150);
});

tsmById("btnPause").onclick = () => {
    isTaskPaused = true;
    setPauseControls(true);
};
tsmById("btnResume").onclick = () => {
    isTaskPaused = false;
    setPauseControls(true);
};

tsmById("btnStopTask").onclick = () => {
    isTaskCancelled = true;
    isTaskPaused = false;
};

/* Сменили язык вручную: сразу показываем словарь на нём, чтобы список и подпись не расходились */
tsmById("vocabLang").addEventListener("change", function () {
    if (isTaskRunning) {
        this.value = vocabSubject;
        createNotify("Дождитесь окончания текущей операции", "error");
        return;
    }
    if (vocabMode === "mobile" ? allWordSets.length : tsmById("iduserwords").value.trim()) startWordSearch();
});

function startWordSearch() {
    if (isTaskRunning) {
        createNotify("Дождитесь окончания текущей операции или нажмите «Очистить»", "error");
        return;
    }
    if (vocabMode !== "mobile" && parseSingleId(tsmById("iduserwords").value).several) {
        /* Уже загруженный словарь и выбор не трогаем — только сообщаем об ошибке в поле */
        createNotify("В поле несколько ID или лишние цифры — оставьте один ID ученика", "error");
        return;
    }
    clearTimeout(vocabSearchTimer);
    tsmById("searchwordinput").value = "";
    selectedWordIds.clear();
    if (vocabMode === "mobile") {
        loadMobileWords();
        return;
    }
    getwordsets(tsmById("iduserwords").value.trim());
}

/* Язык на сайте переключается без перезагрузки — сверяемся с адресом перед каждой загрузкой */
function searchFromPage() {
    if (!isTaskRunning) syncVocabLang();
    startWordSearch();
}

tsmById("findwords").onclick = searchFromPage;
tsmById("iduserwords").addEventListener("keydown", (e) => { if (e.key === "Enter") searchFromPage(); });
tsmById("ClearVocabulary").onclick = resetVocabularyState;
tsmById("hideVocabularyMenu").onclick = () => {
    wintVocabulary.style.display = "none";
    /* Идущую операцию скрытие окна (в том числе по Escape) не прерывает: итог придёт уведомлением */
    if (isTaskRunning && vocabTaskIsOperation) {
        createNotify("Операция продолжается в фоне. Откройте словарь, чтобы увидеть ход или остановить её");
    }
    /* Загруженные слова и отмеченные галочки сохраняются: очищает их только кнопка «Очистить окно» */
};
tsmById("selectallwords").onclick = toggleAllWordSelection;
tsmById("delunlearnallwords").onclick = () => (vocabMode === "mobile" ? mobileHideLearned() : deleteLearnedWords());
tsmById("learncheckedwords").onclick = () => (vocabMode === "mobile" ? mobileLearnSelected() : learnSelectedWords());
tsmById("unlearnallwords").onclick = () => (vocabMode === "mobile" ? mobileResetSelected() : resetProgressForSelectedWords());
tsmById("deleteallwords").onclick = () => (vocabMode === "mobile" ? mobileHideSelected() : deleteSelectedWords());
tsmById("vocabModeSwitch").addEventListener("click", (event) => {
    const btn = event.target.closest("[data-mode]");
    if (btn) setVocabMode(btn.dataset.mode);
});

async function OpenVocabularyMenu() {
    if (!toggleTSMWindow(wintVocabulary)) return;
    if (isTaskRunning) return;
    syncVocabLang();
    updateVocabButtons();
    if (vocabMode === "mobile") return;
    const idField = tsmById("iduserwords");
    if (idField.value.trim()) {
        /* Словарь загружен на другом языке, чем открытая сейчас страница, — перечитываем */
        if (allWordSets.length && tsmById("vocabLang").value !== vocabSubject) startWordSearch();
        return;
    }
    const userId = await getUserId();
    /* Пока ждали ответа, окно могли закрыть, переключить режим или ввести другой ID */
    if (wintVocabulary.style.display === "none" || vocabMode === "mobile" || idField.value.trim()) return;
    if (userId) {
        idField.value = userId;
        startWordSearch();
    } else {
        idField.focus();
    }
}
