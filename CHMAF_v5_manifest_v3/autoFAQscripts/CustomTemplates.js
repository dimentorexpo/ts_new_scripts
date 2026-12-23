// ============================================================
// ChMAF — Личные шаблоны
// Данные лежат в localStorage: cntTmplts[en_], template_[en_]N,
// tmp_name_[en_]N, checkbox_[en_]N (с единицы).
// tmp_raw_[en_]N = длина текста — он записан как есть. Без этой метки
// (или длина не та: загрузили старый файл настроек) формат прежний,
// с переносами «\n»: в нём портились пути вида C:\new.
// ============================================================
(function () {
    'use strict';

    const languageButton = document.getElementById('languageAF');
    if (!languageButton) {
        console.error('[CustomTemplates] Не найден #languageAF: главное окно должно создаваться раньше этого файла');
    }

    createWindow('AF_CustomTemplates', 'winTopCustomTemplates', 'winLeftCustomTemplates', `
        <style>
            body.chmaf-en-lang #custom_templates_window { border-color: hsla(var(--en-h), 85%, 60%, .6); }
            #AF_CustomTemplates .ct-cols { display: grid; grid-template-columns: 230px minmax(0, 1fr); gap: 12px; }
            #AF_CustomTemplates .ct-item { cursor: pointer; border: 1px solid transparent; }
            #AF_CustomTemplates .ct-item:hover { background: #17243b; }
            #AF_CustomTemplates .ct-item.on { background: #263b70; }
            #AF_CustomTemplates .ct-item.over { border-color: #829fff; }
            #AF_CustomTemplates .ct-item.drag { opacity: .4; }
            #AF_CustomTemplates .ct-grip { color: #7d8ca6; cursor: grab; }
            #AF_CustomTemplates .ct-text { min-height: 190px; flex: 1; }
            #AF_CustomTemplates .ct-edit { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
            @media (max-width: 640px) { #AF_CustomTemplates .ct-cols { grid-template-columns: minmax(0, 1fr); } }
        </style>
        <div class="cx" id="custom_templates_window" style="--w:700px">
            ${cxHead('book', 'Личные шаблоны <span class="cx-m" id="ct-lang"></span>', [
        ['ct-import', 'import', 'Добавить шаблоны из файла'],
        ['ct-export', 'export', 'Сохранить шаблоны в файл'],
        ['addTemplate', 'plus', 'Новый шаблон']], 'hideCustomTemplates')}
            <div class="ct-cols">
                <div class="cx-li" style="gap:8px">
                    <div class="cx-r">${cxField('search', 'id="ct-search" placeholder="Найти"')}</div>
                    <div class="cx-li cx-scroll" id="cstmTmplates" style="--mh:min(330px, 45vh); gap:3px"></div>
                </div>
                <div class="ct-edit" id="ct-edit"></div>
            </div>
            <div class="cx-c" id="ct-undo" hidden></div>
            <input type="file" id="ct-file" accept=".json,application/json" hidden>
        </div>`);
    hideWindowOnDoubleClick('AF_CustomTemplates');
    hideWindowOnClick('AF_CustomTemplates', 'hideCustomTemplates');

    const $ = (id) => document.getElementById(id);
    const win = $('AF_CustomTemplates');
    let lang = languageButton?.textContent?.trim() === 'Русский' ? '' : 'en_';
    let list = [];          // [{ name, text, menu }]
    let current = -1;       // открытый в редакторе
    let saveTimer = 0;      // не 0 — есть правка, которую ещё не записали
    let undo = null;        // { lang, index, item, timer }

    // ── Хранение ────────────────────────────────────────────
    const key = (prefix, n) => `${prefix}${lang}${n}`;
    const FIELDS = ['tmp_name_', 'template_', 'checkbox_', 'tmp_raw_'];
    let stored = []; // список, каким он записан: по нему узнаём свой шаблон, если список изменила другая вкладка

    function readText(n) {
        const text = localStorage.getItem(key('template_', n)) || '';
        return localStorage.getItem(key('tmp_raw_', n)) === String(text.length) ? text : text.replace(/\\n/g, '\n');
    }
    const remember = () => { stored = list.map((t) => ({ ...t })); };

    function read() {
        const count = Number.parseInt(localStorage.getItem('cntTmplts' + lang), 10) || 0;
        return Array.from({ length: Math.max(0, count) }, (_, i) => ({
            name: localStorage.getItem(key('tmp_name_', i + 1)) || '',
            text: readText(i + 1),
            menu: localStorage.getItem(key('checkbox_', i + 1)) === 'true'
        }));
    }

    function save() {
        clearTimeout(saveTimer);
        saveTimer = 0;
        const before = Number.parseInt(localStorage.getItem('cntTmplts' + lang), 10) || 0;
        try {
            list.forEach((t, i) => {
                localStorage.setItem(key('tmp_name_', i + 1), t.name);
                localStorage.setItem(key('template_', i + 1), t.text);
                localStorage.setItem(key('tmp_raw_', i + 1), String(t.text.length));
                localStorage.setItem(key('checkbox_', i + 1), String(t.menu));
            });
            localStorage.setItem('cntTmplts' + lang, String(list.length));
        } catch (error) {
            console.error('[CustomTemplates] Не сохранено:', error);
            notify('Шаблоны не сохранились: в браузере закончилось место', 'error');
            return;
        }
        for (let n = list.length + 1; n <= before; n++) {
            FIELDS.forEach((p) => localStorage.removeItem(key(p, n)));
        }
        remember();
        drawMenu();
    }

    /**
     * Берёт список, который записала другая вкладка AutoFAQ. Правку, которую здесь ещё не успели
     * сохранить, переносит в него: раньше последняя закрытая вкладка записывала свой старый список целиком.
     */
    function mergeFromDisk() {
        const fresh = read();
        const same = (a, b) => a && b && a.name === b.name && a.text === b.text && a.menu === b.menu;
        const mine = list[current];
        const was = stored[current];
        let at = fresh.findIndex((t) => same(t, was));

        if (mine && saveTimer) {
            if (at < 0) at = fresh.push(mine) - 1; // шаблон там удалили или изменили — свою правку не теряем
            else fresh[at] = mine;
        }
        list = fresh;
        current = at >= 0 ? at : Math.min(Math.max(current, 0), list.length - 1);
        stored = read();
        if (mine && saveTimer) stored[current] ??= { ...mine };
    }

    let mergeTimer = 0;
    window.addEventListener('storage', (event) => {
        if (!event.key?.startsWith('cntTmplts') && !FIELDS.some((p) => event.key?.startsWith(p))) return;
        clearTimeout(mergeTimer);
        mergeTimer = setTimeout(() => { // запись идёт по одному полю, ждём конца
            const open = list[current];
            mergeFromDisk();
            drawList();
            if (list[current] !== open) drawEditor(); // текст, который сейчас правят, не перерисовываем
            drawMenu();
        }, 150);
    });

    // ── Вставка в ответ ─────────────────────────────────────
    let lastInserted = ''; // что вставили последним: если текст не правили, следующий шаблон его заменяет

    function insert(template) {
        const field = $('inp');
        if (!field) return;
        window.afSyncDraft?.(); // чат только что сменили — поле должно быть уже от нового
        let name = '';
        try { name = pickGreetingName(getActiveConvUserName()); } catch { /* чат не выбран */ }
        // {имя} без известного имени убираем вместе с запятой: «Анна, проверьте» → «Проверьте»
        const text = name
            ? template.text.replace(/\{имя\}/gi, name)
            : template.text.replace(/\{имя\}[ \t]*,[ \t]*(\S)/gi, (_, ch) => ch.toUpperCase()).replace(/[ \t]*,[ \t]*\{имя\}/gi, '').replace(/\{имя\}/gi, '');

        if (!field.value.trim() || field.value === lastInserted) {
            field.value = text;
            lastInserted = text;
        } else {
            const { selectionStart: a, selectionEnd: b, value } = field;
            field.value = value.slice(0, a) + text + value.slice(b);
            field.setSelectionRange(a + text.length, a + text.length);
        }
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.focus();
    }

    /** Кнопки шаблонов в главном окне — только отмеченные «Кнопка в окне ответа». */
    function drawMenu() {
        const box = document.getElementById('6str');
        if (!box) return;
        box.replaceChildren(...list.filter((t) => t.menu && t.name.trim()).map((t) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'glass-btn mainButton chmaf-custom-tmp-btn';
            button.textContent = t.name;
            button.addEventListener('click', () => insert(t));
            return button;
        }));
    }

    // ── Окно ────────────────────────────────────────────────
    function drawList() {
        const query = $('ct-search').value.trim().toLowerCase();
        const rows = list.map((t, i) => ({ t, i })).filter(({ t }) => !query || `${t.name} ${t.text}`.toLowerCase().includes(query));
        $('cstmTmplates').innerHTML = rows.length ? rows.map(({ t, i }) => `
            <div class="cx-row ct-item ${i === current ? 'on' : ''}" data-i="${i}" draggable="${!query}" title="${chmafEsc(t.text.slice(0, 200))}">
                <span class="ct-grip">${cxIcon('grip')}</span><span class="cx-g cx-el">${chmafEsc(t.name || 'Без названия')}</span>
                ${t.menu ? `<span class="cx-m" title="Есть кнопка в окне ответа">${cxIcon('eye')}</span>` : ''}</div>`).join('')
            : cxEmpty(list.length ? 'Ничего не нашлось' : 'Шаблонов пока нет');
        $('ct-lang').textContent = lang ? '· EN' : '';
    }

    function drawEditor() {
        const t = list[current];
        $('ct-edit').innerHTML = t ? `
            <div class="cx-r">${cxField('edit', 'id="ct-name" placeholder="Название"')}</div>
            <textarea class="cx-ta ct-text" id="ct-text" placeholder="Текст шаблона. {имя} заменится именем клиента"></textarea>
            <div class="cx-r"><label class="cx-swl"><input type="checkbox" class="cx-sw" id="ct-menu" ${t.menu ? 'checked' : ''}>Кнопка в окне ответа</label>
                <span class="cx-g"></span><button type="button" class="cx-b s" id="ct-var" title="Вставить имя клиента">${cxIcon('user')}{имя}</button></div>
            <div class="cx-m" id="ct-noname" style="color:#fcd34d">Дайте шаблону название, иначе кнопки не будет</div>
            <div class="cx-r"><button type="button" class="cx-b" id="ct-del">${cxIcon('clear')}Удалить</button><span class="cx-g"></span>
                <button type="button" class="cx-b p" id="ct-send">${cxIcon('send')}Вставить в ответ</button></div>`
            : cxEmpty(list.length ? 'Выберите шаблон слева' : 'Создайте первый шаблон кнопкой «+» или сохраните текст ответа кнопкой «В шаблоны»');
        if (!t) return;
        $('ct-name').value = t.name;
        $('ct-text').value = t.text;
        drawNameHint();
    }

    function drawNameHint() {
        const t = list[current];
        $('ct-noname').style.display = t?.menu && !t.name.trim() ? '' : 'none';
    }

    function select(i) {
        current = i;
        drawList();
        drawEditor();
    }

    function reload() {
        list = read();
        remember();
        select(list.length ? 0 : -1);
        drawMenu();
    }

    function add(text = '') {
        list.push({ name: '', text, menu: false });
        save();
        $('ct-search').value = '';
        select(list.length - 1);
        $('cstmTmplates').lastElementChild?.scrollIntoView({ block: 'nearest' });
        $('ct-name').focus();
    }

    function closeUndo() {
        clearTimeout(undo?.timer);
        undo = null;
        $('ct-undo').hidden = true;
    }

    function remove(i) {
        const [item] = list.splice(i, 1);
        save();
        select(Math.min(i, list.length - 1));
        closeUndo();
        undo = { lang, index: i, item, timer: setTimeout(closeUndo, 15_000) };
        $('ct-undo').innerHTML = `<div class="cx-r"><span class="cx-g cx-el">Шаблон «${chmafEsc(item.name || 'Без названия')}» удалён</span><button type="button" class="cx-b s" id="ct-back">${cxIcon('undo')}Вернуть</button></div>`;
        $('ct-undo').hidden = false;
    }

    function restore() {
        const { index, item } = undo;
        list.splice(index, 0, item);
        save();
        select(index);
        closeUndo();
    }

    function exportFile() {
        if (!list.length) return notify('Сохранять нечего: шаблонов нет', 'info');
        const url = URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `ChMAF_шаблоны${lang ? '_EN' : ''}.json` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    async function importFile(file) {
        try {
            const data = JSON.parse(await file.text());
            const items = (Array.isArray(data) ? data : []).filter((t) => t && typeof t.text === 'string')
                .map((t) => ({ name: String(t.name || ''), text: t.text, menu: Boolean(t.menu) }));
            // Уже имеющиеся точные копии не дублируем
            const fresh = items.filter((t) => !list.some((x) => x.name === t.name && x.text === t.text));
            if (!items.length) throw new Error('в файле нет шаблонов');
            list.push(...fresh);
            save();
            select(list.length - 1);
            notify(`Добавлено шаблонов: ${fresh.length}`, 'success');
        } catch (error) {
            notify(`Файл не подошёл: ${error.message}`, 'error');
        }
    }

    // ── События ─────────────────────────────────────────────
    win.addEventListener('click', (event) => {
        const row = event.target.closest('.ct-item');
        if (row) return select(Number(row.dataset.i));
        switch (event.target.closest('button')?.id) {
            case 'addTemplate': return add();
            case 'ct-export': return exportFile();
            case 'ct-import': return $('ct-file').click();
            case 'ct-del': return remove(current);
            case 'ct-back': return restore();
            case 'ct-send': insert(list[current]); win.style.display = 'none'; return;
            case 'ct-var': {
                const field = $('ct-text');
                field.setRangeText('{имя}', field.selectionStart, field.selectionEnd, 'end');
                field.dispatchEvent(new Event('input', { bubbles: true }));
                field.focus();
            }
        }
    });

    // Правки сохраняются сами: сразу в память, на диск — через полсекунды после паузы
    win.addEventListener('input', (event) => {
        if (event.target.id === 'ct-search') return drawList();
        const t = list[current];
        if (!t) return;
        if (event.target.id === 'ct-name') t.name = event.target.value;
        else if (event.target.id === 'ct-text') t.text = event.target.value;
        else if (event.target.id === 'ct-menu') t.menu = event.target.checked;
        else return;
        clearTimeout(saveTimer);
        saveTimer = setTimeout(save, 500);
        if (event.target.id !== 'ct-text') { drawList(); drawNameHint(); }
    });
    const flush = () => {
        if (!saveTimer) return;
        mergeFromDisk();
        save();
    };
    window.addEventListener('pagehide', flush);

    $('ct-file').addEventListener('change', (event) => {
        const [file] = event.target.files;
        event.target.value = '';
        if (file) importFile(file);
    });

    // Порядок перетаскиванием
    let dragged = -1;
    const rows = $('cstmTmplates');
    const clearDrag = () => rows.querySelectorAll('.over, .drag').forEach((x) => x.classList.remove('over', 'drag'));
    rows.addEventListener('dragstart', (event) => {
        const row = event.target.closest('.ct-item');
        if (!row) return;
        dragged = Number(row.dataset.i);
        row.classList.add('drag');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', '');
    });
    rows.addEventListener('dragover', (event) => {
        const row = event.target.closest('.ct-item');
        if (dragged < 0 || !row) return;
        event.preventDefault();
        rows.querySelectorAll('.over').forEach((x) => x.classList.remove('over'));
        row.classList.add('over');
    });
    rows.addEventListener('drop', (event) => {
        const row = event.target.closest('.ct-item');
        if (dragged < 0 || !row) return;
        event.preventDefault();
        const to = Number(row.dataset.i);
        const open = list[current];
        list.splice(to, 0, ...list.splice(dragged, 1));
        save();
        select(list.indexOf(open));
    });
    rows.addEventListener('dragend', () => { dragged = -1; clearDrag(); });

    $('testCustTMPL')?.addEventListener('click', () => cxToggle('AF_CustomTemplates'));

    // «В шаблоны» в главном окне: текст ответа становится новым шаблоном
    $('addtocusttmplt')?.addEventListener('click', () => {
        const text = $('inp')?.value;
        if (!text?.trim()) return notify('Поле ответа пустое, сохранять нечего', 'info');
        win.style.display = 'block';
        add(text);
    });

    languageButton?.addEventListener('click', () => {
        flush();
        closeUndo();
        const toEnglish = languageButton.textContent.trim() === 'Русский';
        languageButton.textContent = toEnglish ? 'Английский' : 'Русский';
        lang = toEnglish ? 'en_' : '';
        document.body.classList.toggle('chmaf-en-lang', toEnglish);
        reload();
    });

    reload();
})();
