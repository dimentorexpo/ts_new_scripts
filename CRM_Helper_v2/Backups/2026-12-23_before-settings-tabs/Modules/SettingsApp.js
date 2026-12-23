/**
 * SettingsApp.js — окно «Настройки»: звук новой задачи, SkyAuto,
 * тема TroubleShooter, тестовые аккаунты, экспорт и импорт настроек.
 * Плеер (audioCRM, crmSetSound, crmPlaySound) живёт в content.js.
 */
(function () {
    'use strict';

    // Значения по умолчанию.
    const DEFAULTS = { splinterCRM: '3', audioCRMvol: '1', audioCRM: '1', repeatsound: '0', skyauto_enabled: '0', crmsth_enabled: '1' };
    Object.entries(DEFAULTS).forEach(([key, value]) => {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    });

    const html = `
        ${crmWinHeader({ icon: '⚙️', title: 'Настройки', closeId: 'hideSettingsApp' })}

        <div class="crm-section">
            <div class="crm-section-title">Звук новой задачи</div>
            <div class="crm-row">
                <label class="crm-switch" title="Звук, когда в пуле появляется задача">
                    <input type="checkbox" id="audioCRMswitcher"><span class="crm-switch-track"></span><span>Включён</span>
                </label>
                <span class="crm-grow"></span>
                <label class="crm-switch" title="Повторять звук, пока задачу не возьмут">
                    <input type="checkbox" id="repeatsoundselectCRM"><span class="crm-switch-track"></span><span>Повторять каждые</span>
                </label>
                <input class="crm-input is-center" id="soundplayintervalCRM" type="number" min="1" max="59" style="width:52px" title="Интервал повтора, секунд">
                <span class="crm-label">с</span>
            </div>
            <div class="crm-row">
                <select class="crm-select crm-grow" id="soundlistaddrCRM" title="Звук уведомления">
                    <option value="${CRM_DEFAULT_SOUND}">Стандартный</option>
                    <option value="othersound">Свой звук по ссылке…</option>
                </select>
                <button type="button" class="crm-icon-btn is-boxed" id="sound_testCRM" title="Прослушать" aria-label="Прослушать">${crmIcon('play', 14)}</button>
            </div>
            <div class="crm-row crm-hidden" id="sound_custom_row">
                <input class="crm-input crm-grow" id="sound_adrCRM" placeholder="https://…/sound.mp3" autocomplete="off">
                <button type="button" class="crm-btn" id="sound_saveCRM">Сохранить</button>
            </div>
            <div class="crm-row">
                <span class="crm-label" style="width:72px">Громкость</span>
                <input class="crm-range" id="rangeCRM" type="range" min="0" max="1" step="0.05">
                <span class="crm-label crm-mono" id="rangeCRMvalue" style="width:40px;text-align:right"></span>
            </div>
            <label class="crm-switch" style="margin-top:8px" title="Действует в Vimbox и личных кабинетах, остальные звуки не меняются">
                <input type="checkbox" id="muteLessonCRM"><span class="crm-switch-track"></span>
                <span>Без звука начала урока</span>
            </label>
        </div>

        <div class="crm-section">
            <div class="crm-section-title">Автоматизация</div>
            <label class="crm-switch">
                <input type="checkbox" id="skyautoEnabledCRM"><span class="crm-switch-track"></span>
                <span>Автовзятие задач (SkyAuto)</span>
            </label>
            <div class="crm-hint" style="margin-top:6px">Работает на странице /customer-support/start в статусе «В работе». Выключить можно и на самой панели SkyAuto. Если открыто несколько вкладок, задачу берёт одна.</div>
        </div>

        <div class="crm-section">
            <div class="crm-section-title">Отдел и данные по ученику</div>
            <div class="crm-row">
                <span class="crm-label" style="width:110px">Мой отдел</span>
                <select class="crm-select crm-grow" id="crmDeptSelectCRM" title="От отдела зависит вид полосы на странице пользователя">
                    <option value="" disabled hidden>Не выбран</option>
                    ${Object.entries(CRM_DEPARTMENTS).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}
                </select>
            </div>
            <label class="crm-switch" style="margin-top:8px" title="Полоса под верхним меню на странице ученика или родителя">
                <input type="checkbox" id="crmSthEnabledCRM"><span class="crm-switch-track"></span>
                <span>Полоса «Вспомогательная информация по У»</span>
            </label>
            <div class="crm-row" style="margin-top:8px">
                <span class="crm-label" style="width:110px">Тема полосы</span>
                <select class="crm-select crm-grow" id="crmSthThemeCRM" title="Оформление полосы «Вспомогательная информация по У»">
                    <option value="dark">Тёмная</option>
                    <option value="light">Светлая</option>
                </select>
            </div>
            <div class="crm-hint" style="margin-top:6px">ТП — компактный вид: КМ, рассрочка, задачи, уроки сегодня. Другие отделы — подробный: услуги, баланс, преподаватель, последний урок.</div>
        </div>

        <div class="crm-section">
            <div class="crm-section-title">Внешний вид</div>
            <label class="crm-switch" title="Тема страницы video-trouble-shooter.skyeng.ru. Применяется сразу, без перезагрузки">
                <input type="checkbox" id="tsDarkThemeCRM"><span class="crm-switch-track"></span>
                <span id="tsDarkThemeTextCRM">TroubleShooter: тёмная тема</span>
            </label>
            <label class="crm-switch" style="display:flex; margin-top:8px" title="Гирлянда вверху страницы и на окнах, шапка на кнопке «Меню», снежинки, ёлка и снеговик в меню">
                <input type="checkbox" id="crmNyCRM"><span class="crm-switch-track"></span>
                <span id="crmNyTextCRM">Новогоднее оформление</span>
            </label>
        </div>

        <div class="crm-section">
            <div class="crm-section-title">Тестовые аккаунты</div>
            <div class="crm-row">
                <span class="crm-label" style="width:110px">Ученик</span>
                <input class="crm-input crm-mono crm-grow" id="test_stdCRM" placeholder="ID тестового У" autocomplete="off" inputmode="numeric">
                <button type="button" class="crm-icon-btn is-boxed" id="setteststdCRM" title="Сохранить ID тестового ученика" aria-label="Сохранить">${crmIcon('save', 15)}</button>
            </div>
            <div class="crm-row">
                <span class="crm-label" style="width:110px">Преподаватель</span>
                <input class="crm-input crm-mono crm-grow" id="test_teachCRM" placeholder="ID тестового П" autocomplete="off" inputmode="numeric">
                <button type="button" class="crm-icon-btn is-boxed" id="settestteachCRM" title="Сохранить ID тестового преподавателя" aria-label="Сохранить">${crmIcon('save', 15)}</button>
            </div>
        </div>

        <div class="crm-section">
            <div class="crm-section-title">Резервная копия</div>
            <div class="crm-row">
                <button type="button" class="crm-btn crm-grow" id="savesettingstofileCRM" title="Скачать настройки расширения в .json">${crmIcon('download', 15)} Экспорт</button>
                <button type="button" class="crm-btn crm-grow" id="loadsettingsCRM" title="Загрузить настройки из ранее сохранённого .json">${crmIcon('upload', 15)} Импорт</button>
                <input type="file" id="fileinputCRM" accept=".json,application/json" hidden>
            </div>
        </div>

        <div class="crm-section">
            <div class="crm-section-title">Обновления</div>
            <div class="crm-row">
                <span class="crm-label">Версия</span>
                <span class="crm-label crm-mono" id="crmVersionLabel"></span>
                <span class="crm-grow"></span>
                <button type="button" class="crm-btn" id="checkUpdateCRM" title="Проверить, есть ли новая версия в Chrome Web Store">Проверить обновления</button>
            </div>
            <div class="crm-hint" id="updateStatusCRM" style="margin-top:6px; min-height:16px"></div>
        </div>`;

    createWindowCRM('winSettingsApp', 'winTopSettingsApp', 'winLeftSettingsApp', html);
    const win = document.getElementById('winSettingsApp');
    win.style.width = '440px';
    hideWindowOnDoubleClick('winSettingsApp');
    hideWindowOnClick('winSettingsApp', 'hideSettingsApp');

    const $ = (id) => document.getElementById(id);
    const soundList = $('soundlistaddrCRM');

    /* ---------- Список звуков ---------- */

    let soundsRequested = false;
    let customEditing = false; // оператор вводит ссылку — поле не трогаем

    /** Список нужен только здесь, поэтому грузим его при первом открытии окна; после сбоя — при следующем. */
    async function loadSoundList() {
        if (soundsRequested) return;
        soundsRequested = true;
        try {
            const r = await fetch('https://script.google.com/macros/s/AKfycbyD1l-oLcE-BBmyN1QmcHKoi0rwVfCwWjE6cfTqw6Y9QQGAju-9inKbwSOfHCI6qBEjtg/exec');
            const data = await r.json();
            const sounds = (data && data.result) || []; // [название, ссылка]
            sounds.forEach(([name, url]) => {
                if (name) addOptionCRM(soundList, name, url);
            });
        } catch (err) {
            console.warn('[Settings] список звуков не загружен:', err);
            soundsRequested = false;
        }
        if (!customEditing) syncSoundSelect();
    }

    /** Выбирает в списке текущий звук; неизвестный адрес — «свой звук». */
    function syncSoundSelect() {
        const current = crmSoundUrl();
        const match = Array.from(soundList.options).find((o) => o.value && o.value === current);
        if (match) {
            soundList.value = match.value;
            $('sound_custom_row').classList.add('crm-hidden');
        } else {
            soundList.value = 'othersound';
            $('sound_adrCRM').value = localStorage.getItem('sound_strCRM') || '';
            $('sound_custom_row').classList.remove('crm-hidden');
        }
    }

    function applySound(url) {
        // Стандартный звук лежит в расширении, его адрес у каждого свой — храним пустую строку.
        localStorage.setItem('sound_strCRM', url === CRM_DEFAULT_SOUND ? '' : url);
        crmSetSound(url);
        stopSoundInterval();
        resetTestButton();
    }

    soundList.addEventListener('change', () => {
        customEditing = soundList.value === 'othersound';
        if (customEditing) {
            $('sound_custom_row').classList.remove('crm-hidden');
            $('sound_adrCRM').focus();
            return;
        }
        $('sound_custom_row').classList.add('crm-hidden');
        applySound(soundList.value);
    });

    $('sound_adrCRM').addEventListener('input', () => { customEditing = true; });

    /** Загружается ли по ссылке звук. Промис без ошибки — да. */
    function checkSound(url) {
        return new Promise((resolve, reject) => {
            const probe = new Audio();
            const timer = setTimeout(() => finish(new Error('файл не загрузился за 8 с')), 8000);
            const finish = (error) => {
                clearTimeout(timer);
                probe.oncanplay = probe.onerror = null;
                probe.removeAttribute('src');
                if (error) reject(error);
                else resolve();
            };
            probe.oncanplay = () => finish();
            probe.onerror = () => finish(new Error('по ссылке нет звукового файла'));
            probe.preload = 'auto';
            probe.src = url;
            probe.load();
        });
    }

    $('sound_saveCRM').onclick = async () => {
        const raw = $('sound_adrCRM').value.trim();
        let ok = false;
        try { ok = /^https?:$/.test(new URL(raw).protocol); } catch (_) { ok = false; }
        if (!ok) {
            $('sound_adrCRM').classList.add('is-invalid');
            crmToast('Нужна ссылка на звуковой файл, начинающаяся с http:// или https://', 'warning');
            return;
        }
        $('sound_adrCRM').classList.remove('is-invalid');
        crmSetBusy($('sound_saveCRM'), true);
        try {
            await checkSound(raw);
        } catch (e) {
            $('sound_adrCRM').classList.add('is-invalid');
            crmToast(`Звук не сохранён: ${e.message}. Нужна прямая ссылка на mp3 или другой звуковой файл.`, 'error');
            return;
        } finally {
            crmSetBusy($('sound_saveCRM'), false);
        }
        customEditing = false;
        applySound(raw);
        crmToast('Свой звук сохранён', 'success', { duration: 2000 });
    };

    /* ---------- Проверка звука ---------- */

    const testBtn = $('sound_testCRM');
    let testing = false;

    function resetTestButton() {
        testing = false;
        testBtn.innerHTML = crmIcon('play', 14);
        testBtn.title = 'Прослушать';
    }

    testBtn.onclick = () => {
        if (testing) {
            audioCRM.pause();
            audioCRM.currentTime = 0;
            resetTestButton();
            return;
        }
        testing = true;
        testBtn.innerHTML = crmIcon('stop', 14);
        testBtn.title = 'Остановить';
        audioCRM.currentTime = 0;
        audioCRM.onended = resetTestButton;
        const p = audioCRM.play();
        if (p && p.catch) {
            p.catch((e) => {
                resetTestButton();
                crmToast(`Звук не воспроизводится (${e.name}). Проверьте ссылку на файл.`, 'error');
            });
        }
    };

    /* ---------- Переключатели и громкость ---------- */

    function syncRepeatControls() {
        const repeat = $('repeatsoundselectCRM').checked;
        $('soundplayintervalCRM').disabled = !repeat;
    }

    $('audioCRMswitcher').addEventListener('change', (e) => {
        localStorage.setItem('audioCRM', e.target.checked ? '1' : '0');
        if (!e.target.checked) stopSoundInterval();
    });

    $('repeatsoundselectCRM').addEventListener('change', (e) => {
        localStorage.setItem('repeatsound', e.target.checked ? '1' : '0');
        stopSoundInterval();
        syncRepeatControls();
    });

    $('soundplayintervalCRM').addEventListener('change', (e) => {
        const seconds = Math.min(59, Math.max(1, parseInt(e.target.value, 10) || 3));
        e.target.value = seconds;
        localStorage.setItem('splinterCRM', String(seconds));
        stopSoundInterval(); // новый интервал применится при следующем звуке
    });

    $('rangeCRM').addEventListener('input', (e) => {
        const volume = parseFloat(e.target.value);
        audioCRM.volume = volume;
        localStorage.setItem('audioCRMvol', String(volume));
        $('rangeCRMvalue').textContent = `${Math.round(volume * 100)}%`;
    });

    $('skyautoEnabledCRM').addEventListener('change', (e) => {
        localStorage.setItem('skyauto_enabled', e.target.checked ? '1' : '0');
    });

    // Настройки звука сменили в другой вкладке — применяем и здесь.
    window.addEventListener('storage', (e) => {
        if (e.key === 'audioCRMvol') audioCRM.volume = Math.min(1, Math.max(0, parseFloat(e.newValue) || 0));
        else if (e.key === 'sound_strCRM') { crmSetSound(crmSoundUrl()); stopSoundInterval(); resetTestButton(); }
        else if (['audioCRM', 'repeatsound', 'splinterCRM'].includes(e.key)) stopSoundInterval();
        else return;
        if (win.style.display !== 'none' && !document.hasFocus()) fillForm();
    });

    /* ---------- Отдел и полоса по ученику ---------- */

    function syncDepartment() {
        $('crmDeptSelectCRM').value = crmGetDepartment() || '';
    }

    $('crmDeptSelectCRM').addEventListener('change', async (e) => {
        const dept = e.target.value;
        const saved = await crmSetDepartment(dept);
        if (saved) crmToast(CRM_DEPARTMENTS[dept], 'success', { title: 'Отдел сохранён' });
        else crmToast('Отдел запомнен только в этом браузере: хранилище расширения не отвечает', 'warning');
    });

    // Отдел могли выбрать или сменить в другой вкладке.
    crmOnDepartmentChange(syncDepartment);

    $('crmSthThemeCRM').addEventListener('change', (e) => {
        localStorage.setItem('crmsth_theme', e.target.value === 'light' ? 'light' : 'dark');
    });

    $('crmSthEnabledCRM').addEventListener('change', (e) => {
        localStorage.setItem('crmsth_enabled', e.target.checked ? '1' : '0');
    });

    /* ---------- Новогоднее оформление ---------- */

    function syncNewYear() {
        const season = !!window.crmNyInSeason?.();
        $('crmNyCRM').checked = !!window.crmNyEnabled?.();
        $('crmNyCRM').disabled = !season;
        $('crmNyTextCRM').textContent = `Новогоднее оформление${season ? '' : ' (с 1 декабря по 15 января)'}`;
    }
    $('crmNyCRM').addEventListener('change', (e) => { window.crmNySet?.(e.target.checked); });

    /* ---------- Звук начала урока ---------- */

    // Vimbox и личные кабинеты — другие домены, поэтому chrome.storage. Читает MuteLessonSoundSetting.js.
    const MUTE_LESSON_KEY = 'muteLessonSound';

    function syncMuteLesson() {
        try {
            chrome.storage.local.get(MUTE_LESSON_KEY, (res) => { $('muteLessonCRM').checked = res?.[MUTE_LESSON_KEY] !== false; });
        } catch (_) { /* контекст расширения недоступен */ }
    }

    $('muteLessonCRM').addEventListener('change', (e) => {
        try {
            chrome.storage.local.set({ [MUTE_LESSON_KEY]: e.target.checked });
        } catch (_) {
            crmToast('Расширение обновилось — перезагрузите страницу', 'warning');
        }
    });

    /* ---------- Тема TroubleShooter ---------- */

    // Хранится в chrome.storage.local: страница TroubleShooter — другой домен,
    // localStorage CRM ей недоступен. По умолчанию — тёмная.
    const TS_THEME_KEY = 'tsDarkTheme';

    function setThemeLabel(dark) {
        $('tsDarkThemeTextCRM').textContent = `TroubleShooter: ${dark ? 'тёмная' : 'светлая'} тема`;
    }

    function syncTsTheme() {
        try {
            chrome.storage.local.get(TS_THEME_KEY, (res) => {
                const dark = res?.[TS_THEME_KEY] !== false;
                $('tsDarkThemeCRM').checked = dark;
                setThemeLabel(dark);
            });
        } catch (_) { /* контекст расширения недоступен */ }
    }

    $('tsDarkThemeCRM').addEventListener('change', (e) => {
        const dark = e.target.checked;
        setThemeLabel(dark);
        try {
            chrome.storage.local.set({ [TS_THEME_KEY]: dark });
        } catch (_) {
            crmToast('Расширение обновилось — перезагрузите страницу', 'warning');
        }
    });

    /* ---------- Тестовые аккаунты ---------- */

    function bindTestAccount(inputId, buttonId, storageKey, who) {
        const input = $(inputId);
        input.addEventListener('input', () => onlyNumbers(input));
        let savedAt = 0;
        const save = () => {
            const value = input.value.trim();
            const same = value === (localStorage.getItem(storageKey) || '');
            // Клик по кнопке приходит сразу после выхода из поля — второе сообщение не нужно
            if (same && Date.now() - savedAt < 1000) return;
            savedAt = Date.now();
            if (!value) {
                localStorage.removeItem(storageKey);
                crmToast(`ID тестового ${who} очищен`, 'info', { duration: 2000 });
                return;
            }
            localStorage.setItem(storageKey, value);
            crmToast(`ID тестового ${who}: ${value}`, 'success', { title: 'Сохранено', duration: 2000 });
        };
        $(buttonId).onclick = save;
        const saveChanged = () => { if (input.value.trim() !== (localStorage.getItem(storageKey) || '')) save(); };
        input.addEventListener('change', saveChanged);      // вышли из поля или нажали Enter
        win.addEventListener('crm:hidden', saveChanged);    // закрыли окно, не выходя из поля
    }

    bindTestAccount('test_stdCRM', 'setteststdCRM', 'test_studCRM', 'ученика');
    bindTestAccount('test_teachCRM', 'settestteachCRM', 'test_teachCRM', 'преподавателя');

    /* ---------- Экспорт / импорт ---------- */

    // В файл попадают только настройки расширения: служебные ключи самой CRM
    // (токены, кэш интерфейса) не выгружаются и при импорте не перезаписываются.
    // Старые ключи remindertextCRM* и т. п. оставлены: резервные копии, сделанные
    // до перехода на crm_reminders_v2, при импорте всё ещё восстанавливаются
    // (AlarmClock мигрирует их в новый формат).
    const EXPORT_KEYS = /^(audioCRM|audioCRMvol|splinterCRM|repeatsound|sound_strCRM|skyauto_enabled|crm_department|crm_ny|crmsth_enabled|crmsth_theme|crmStudentHelperExpanded|skyauto_ui_pos|test_studCRM|test_teachCRM|CRM_LinksCustom|customquery|bugsarray|jiraFavsV2|jiraRecentQueries|mmsRecentQueries|mms_(?!cache).*|cfs_.*|kbFavorites|kbRecent|crm_reminders_v2|tplWidgetCyberV3\.(?!cache$).*|winTop.*|winLeft.*|remindertextCRM1?|setchasCRM1?|setminutaCRM1?|chronostamp1?)$/;

    /** Проверка значений из файла: переключатели — только 0/1, звук — только http(s). Списки проверяют сами модули. */
    const FLAG_KEYS = new Set(['audioCRM', 'repeatsound', 'skyauto_enabled', 'crm_ny', 'crmsth_enabled']);
    function isValidSetting(key, value) {
        if (value.length > 500000) return false;
        if (FLAG_KEYS.has(key)) return /^[01]$/.test(value);
        if (key === 'sound_strCRM') return !value || /^https?:\/\//i.test(value);
        return true;
    }

    /** Тема TroubleShooter лежит в chrome.storage; в файле — ключ tsDarkTheme со значением '1' или '0'. */
    const readTsTheme = () => new Promise((resolve) => {
        try {
            chrome.storage.local.get(TS_THEME_KEY, (res) => {
                const failed = chrome.runtime.lastError || typeof res?.[TS_THEME_KEY] !== 'boolean';
                resolve(failed ? null : res[TS_THEME_KEY]);
            });
        } catch (_) { resolve(null); }
    });

    $('savesettingstofileCRM').onclick = async () => {
        const data = {};
        const tsDark = await readTsTheme();
        if (tsDark !== null) data[TS_THEME_KEY] = tsDark ? '1' : '0';
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (EXPORT_KEYS.test(key)) data[key] = localStorage.getItem(key);
        }
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `crmhelper-settings-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        crmToast(`Сохранено настроек: ${Object.keys(data).length}`, 'success', { title: 'Экспорт' });
    };

    /* Как показать изменения в окне импорта: [ключи, название, значение (если его стоит показать)] */
    const onOff = (v) => (v === '1' ? 'да' : 'нет');
    const plain = (v) => v || 'пусто';
    const SETTING_LABELS = [
        [/^crm_department$/, 'Отдел', (v) => CRM_DEPARTMENTS[v] || 'не выбран'],
        [/^test_studCRM$/, 'Тестовый ученик', plain],
        [/^test_teachCRM$/, 'Тестовый преподаватель', plain],
        [/^skyauto_enabled$/, 'Автовзятие задач', onOff],
        [/^audioCRM$/, 'Звук новой задачи', onOff],
        [/^repeatsound$/, 'Повтор звука', onOff],
        [/^splinterCRM$/, 'Интервал повтора, с', plain],
        [/^audioCRMvol$/, 'Громкость', (v) => `${Math.round((parseFloat(v) || 0) * 100)}%`],
        [/^sound_strCRM$/, 'Мелодия', (v) => (v ? 'другая' : 'стандартная')],
        [/^crmsth_enabled$/, 'Полоса по ученику', onOff],
        [/^crmsth_theme$/, 'Тема полосы', (v) => (v === 'light' ? 'светлая' : 'тёмная')],
        [/^crm_ny$/, 'Новогоднее оформление', onOff],
        [/^CRM_LinksCustom$/, 'Свои кнопки-ссылки'],
        [/^tplWidgetCyberV3\.drafts/, 'Правки шаблонов'],
        [/^(jiraFavsV2|bugsarray|kbFavorites)$/, 'Избранное'],
        [/^(jiraRecentQueries|mmsRecentQueries|cfs_recent|kbRecent)$/, 'История поиска'],
        [/^(mms_|cfs_|customquery$)/, 'Настройки поиска'],
        [/^(remindertextCRM|setchasCRM|setminutaCRM|chronostamp)/, 'Напоминания из старой версии'],
        [/./, 'Положение окон']
    ];

    /** Что изменится, по-человечески. Несколько ключей одной группы — одна строка. */
    function describeChanges(entries) {
        const lines = new Set();
        for (const [key, value] of entries) {
            const [, label, show] = SETTING_LABELS.find(([re]) => re.test(key));
            lines.add(show ? `${label}: ${show(value)}` : label);
        }
        return [...lines];
    }

    /** Напоминания из файла, которых ещё нет. Разовые с прошедшим временем пропускаем, ежедневные переносим вперёд. */
    function remindersToAdd(raw) {
        const parse = (text) => {
            try { const v = JSON.parse(text || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; }
        };
        const same = (a, b) => a.id === b.id || (a.text === b.text && a.time === b.time && !!a.daily === !!b.daily);
        const mine = parse(localStorage.getItem('crm_reminders_v2')); // копия списка, её ведёт AlarmClock.js
        return parse(raw)
            .filter((x) => x && typeof x.id === 'string' && !mine.some((m) => m && same(m, x)))
            .map((x) => {
                if (!x.next || x.next > Date.now()) return x;
                if (!x.daily || !/^\d\d:\d\d$/.test(x.time || '')) return null;
                const [h, m] = x.time.split(':').map(Number);
                const next = new Date();
                next.setHours(h, m, 0, 0);
                if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
                return { ...x, next: next.getTime() };
            })
            .filter(Boolean);
    }

    const sendReminder = (reminder) => new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage({ action: 'reminder', op: 'add', reminder }, (resp) => resolve(!chrome.runtime.lastError && !!resp?.success));
        } catch (_) { resolve(false); }
    });

    $('loadsettingsCRM').onclick = () => $('fileinputCRM').click();

    $('fileinputCRM').addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = ''; // чтобы тот же файл можно было выбрать снова
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async () => {
            let parsed;
            try {
                parsed = JSON.parse(reader.result);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('формат');
            } catch (_) {
                crmToast('Файл повреждён или это не файл настроек CRMHelper', 'error', { title: 'Импорт' });
                return;
            }

            const all = Object.entries(parsed)
                .filter(([k]) => EXPORT_KEYS.test(k) || k === TS_THEME_KEY)
                .map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])
                .filter(([k, v]) => (k === TS_THEME_KEY ? /^[01]$/.test(v) : isValidSetting(k, v)));
            if (!all.length) {
                crmToast('В файле нет настроек расширения', 'warning', { title: 'Импорт' });
                return;
            }

            const file = Object.fromEntries(all);
            const reminders = remindersToAdd(file.crm_reminders_v2);
            const tsDark = file[TS_THEME_KEY] === undefined ? null : file[TS_THEME_KEY] === '1';
            const tsChanged = tsDark !== null && tsDark !== ((await readTsTheme()) !== false);
            // Автовзятие включают только вручную; напоминаниями владеет bg.js.
            const autoSkipped = file.skyauto_enabled === '1' && localStorage.getItem('skyauto_enabled') !== '1';
            const entries = all.filter(([k, v]) => k !== TS_THEME_KEY && k !== 'crm_reminders_v2' &&
                !(k === 'skyauto_enabled' && v === '1') && localStorage.getItem(k) !== v);

            const lines = describeChanges(entries);
            if (tsChanged) lines.push(`Тема TroubleShooter: ${tsDark ? 'тёмная' : 'светлая'}`);
            if (reminders.length) lines.push(`Напоминания: добавятся к вашим — ${reminders.length}`);
            if (!lines.length) {
                crmToast(autoSkipped ? 'Всё остальное уже совпадает. Автовзятие включается только вручную.' : 'Настройки уже совпадают с файлом', 'info', { title: 'Импорт' });
                return;
            }

            const ok = await crmConfirm({
                title: 'Загрузить настройки?',
                message: `Изменится:\n${lines.map((l) => `• ${l}`).join('\n')}` +
                    (autoSkipped ? '\n\nАвтовзятие задач в файле включено, но здесь останется выключенным: его включают вручную.' : '') +
                    '\n\nПосле загрузки страница перезагрузится.',
                okText: 'Загрузить'
            });
            if (!ok) return;

            let failed = 0;
            for (const [k, v] of entries) {
                try { localStorage.setItem(k, v); } catch (_) { failed++; } // хранилище переполнено
            }
            if (tsChanged) {
                try { chrome.storage.local.set({ [TS_THEME_KEY]: tsDark }, () => { if (chrome.runtime.lastError) console.warn('[Settings] тема не сохранена'); }); } catch (_) { failed++; }
            }
            for (const reminder of reminders) if (!(await sendReminder(reminder))) failed++;
            // Отдел живёт ещё и в chrome.storage — переносим туда восстановленное значение.
            if (entries.some(([k]) => k === 'crm_department')) await crmSetDepartment(localStorage.getItem('crm_department'));

            if (failed) crmToast(`Не удалось загрузить: ${failed}. Перезагружаю страницу…`, 'warning', { title: 'Импорт' });
            else crmToast('Настройки загружены. Перезагружаю страницу…', 'success', { title: 'Импорт' });
            setTimeout(() => location.reload(), failed ? 4000 : 1200);
        };
        reader.readAsText(file);
    });

    /* ---------- Обновления ---------- */

    // Расширение ставится из Chrome Web Store: новую версию скачивает и устанавливает сам Chrome.
    // Кнопка просит его проверить магазин прямо сейчас, не дожидаясь очередной проверки по расписанию.
    const MANIFEST = chrome.runtime.getManifest();
    const FROM_STORE = !!MANIFEST.update_url; // это поле Chrome добавляет при установке из магазина

    $('crmVersionLabel').textContent = `v${MANIFEST.version}`;

    /** Ответ Chrome: { status: 'update_available' | 'no_update' | 'throttled', version }. */
    function requestUpdateCheck() {
        return new Promise((resolve, reject) => {
            if (!chrome.runtime?.id) throw new Error('расширение обновилось, перезагрузите страницу');
            chrome.runtime.sendMessage({ action: 'checkUpdate' }, (resp) => {
                if (chrome.runtime.lastError) reject(new Error(crmBridgeError(chrome.runtime.lastError.message)));
                else if (!resp || !resp.success) reject(new Error((resp && resp.error) || 'нет ответа от расширения'));
                else resolve(resp);
            });
        });
    }

    $('checkUpdateCRM').onclick = async () => {
        const btn = $('checkUpdateCRM');
        const status = $('updateStatusCRM');
        if (!FROM_STORE) {
            status.textContent = 'Расширение загружено из папки, а не из магазина: замените файлы и нажмите «Обновить» на странице chrome://extensions.';
            return;
        }
        crmSetBusy(btn, true);
        status.textContent = 'Проверяю Chrome Web Store…';
        try {
            const result = await requestUpdateCheck();
            if (result.status === 'update_available') {
                status.textContent = `Найдена v${result.version || ''}. Chrome установит её сам, обычно в течение пары минут. Когда всё будет готово, появится сообщение.`;
            } else if (result.status === 'throttled') {
                status.textContent = 'Chrome ограничил частоту проверок. Попробуйте позже: обновления всё равно ставятся автоматически.';
            } else {
                status.textContent = `У вас последняя версия из магазина (v${MANIFEST.version}).`;
            }
        } catch (e) {
            status.textContent = `Не удалось проверить обновления: ${e.message}`;
        } finally {
            crmSetBusy(btn, false);
        }
    };

    // После обновления открытая вкладка теряет связь с расширением, и запросы в ней перестают работать.
    const updateWatch = setInterval(() => {
        if (chrome.runtime?.id) return;
        clearInterval(updateWatch);
        $('updateStatusCRM').textContent = 'Расширение обновлено. Перезагрузите страницу (Ctrl+R).';
        crmToast('Сохраните введённый текст и перезагрузите страницу (Ctrl+R): до этого функции CRMHelper здесь не работают.',
            'warning', { title: 'CRMHelper обновился', sticky: true });
    }, 3000);

    /* ---------- Открытие окна ---------- */

    function fillForm() {
        $('audioCRMswitcher').checked = localStorage.getItem('audioCRM') !== '0';
        $('repeatsoundselectCRM').checked = localStorage.getItem('repeatsound') === '1';
        $('soundplayintervalCRM').value = localStorage.getItem('splinterCRM') || '3';
        $('skyautoEnabledCRM').checked = localStorage.getItem('skyauto_enabled') === '1';
        $('crmSthEnabledCRM').checked = localStorage.getItem('crmsth_enabled') !== '0';
        syncNewYear();
        syncMuteLesson();
        $('crmSthThemeCRM').value = localStorage.getItem('crmsth_theme') === 'light' ? 'light' : 'dark';
        syncDepartment();
        $('test_stdCRM').value = localStorage.getItem('test_studCRM') || '';
        $('test_teachCRM').value = localStorage.getItem('test_teachCRM') || '';
        $('rangeCRM').value = audioCRM.volume;
        $('rangeCRMvalue').textContent = `${Math.round(audioCRM.volume * 100)}%`;
        syncRepeatControls();
        if (!customEditing) syncSoundSelect();
        syncTsTheme();
    }

    win.addEventListener('crm:hidden', () => {
        if (testing) { audioCRM.pause(); resetTestButton(); }
    });

    $('btnSettingsApp').onclick = () => {
        if (!crmToggleWindow('winSettingsApp')) return;
        customEditing = false;
        fillForm();
        loadSoundList();
    };
})();
