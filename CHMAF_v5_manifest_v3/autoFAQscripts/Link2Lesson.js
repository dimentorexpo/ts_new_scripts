// ============================================================
// ChMAF — Ссылка на урок по хешу комнаты
// ============================================================
(function () {
    'use strict';

    const SUBJECTS = [
        ['english', 'Английский'], ['math', 'Математика'], ['russian', 'Русский язык'], ['physics', 'Физика'], ['chemistry', 'Химия'],
        ['biology', 'Биология'], ['history', 'История'], ['computer-science', 'Информатика'], ['literature', 'Литература'],
        ['social-science', 'Обществознание'], ['geography', 'География'], ['chess', 'Шахматы'], ['spanish', 'Испанский'],
        ['french', 'Французский'], ['german', 'Немецкий'], ['italian', 'Итальянский'], ['chinese', 'Китайский'], ['japanese', 'Японский'],
        ['turkish', 'Турецкий'], ['portuguese', 'Португальский'], ['korean', 'Корейский'], ['greek', 'Греческий'], ['preschool', 'Дошколка']
    ];
    const MODES = { lesson: '', webinar: '?player=true', homework: '?homework=true' };
    const $ = (id) => document.getElementById(`l2l-${id}`);
    let mode = 'lesson';
    let subjectFor = ''; // для какого хеша выбран предмет: к следующему уроку он не относится
    const setMode = (value) => { mode = cxSegSet($('mode'), value); preview(); };

    /** { link } или { error } — чего не хватает. */
    function build() {
        const subject = $('subject').value;
        const hash = $('hash').value.trim();
        if (!/^[a-zA-Z0-9]{12,}$/.test(hash)) return { error: 'Вставьте ссылку на урок или хеш комнаты (от 12 знаков)' };
        if (!subject) return { error: 'Выберите предмет' };
        return { link: `https://vimbox.skyeng.ru/kids/${subject}/room/${hash}${MODES[mode]}` };
    }

    function preview() {
        const { link } = build();
        $('ready').hidden = !link;
        $('ready').href = $('ready').textContent = $('ready').title = link || '';
        if (!link) $('ready').removeAttribute('href');
    }

    /** Готовая ссылка или null; причину говорим сразу. */
    function ready() {
        const { link, error } = build();
        if (error) notify(error, 'warning');
        return link || null;
    }

    /** Из вставленного текста берём хеш, предмет и вид урока. */
    function parseInput() {
        const text = $('hash').value;
        const room = text.match(/\/room\/([a-zA-Z0-9]+)/)?.[1];
        // Не ссылка, а фраза: хеш в ней — единственное длинное слово с цифрой
        const words = /\s/.test(text.trim()) && !text.includes('://') ? (text.match(/[a-zA-Z0-9]{12,}/g) || []).filter((w) => /\d/.test(w)) : [];
        const hash = room || (words.length === 1 ? words[0] : '');
        if (!hash) return;
        const subject = text.match(/\/kids\/([a-z-]+)\/room\//)?.[1];
        if (subject) {
            // Нового предмета ещё нет в списке — добавляем как есть
            if (![...$('subject').options].some((o) => o.value === subject)) $('subject').add(new Option(subject, subject));
            $('subject').value = subject;
        } else if (subjectFor && subjectFor !== hash) $('subject').value = ''; // это предмет прошлого урока
        subjectFor = $('subject').value ? hash : '';
        if (room) setMode(/[?&]player=true/.test(text) ? 'webinar' : /[?&]homework=true/.test(text) ? 'homework' : 'lesson');
        $('hash').value = hash;
    }

    function create() {
        createWindow('AF_link2less', 'winToplink2less', 'winLeftlink2less', `
            <div class="cx" style="--w:390px">
                ${cxHead('link', 'Ссылка на урок', [['l2l-clear', 'clear', 'Очистить'], ['l2l-help', 'book', 'Инструкция']], 'l2l-hide')}
                <div class="cx-r">${cxField('link', 'id="l2l-hash" placeholder="Ссылка на урок или хеш комнаты"')}</div>
                <div class="cx-r"><label class="cx-f">${cxIcon('book')}<select id="l2l-subject" aria-label="Предмет"><option value="">Предмет</option>${SUBJECTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label></div>
                ${cxSeg('l2l-mode', [['lesson', 'Урок'], ['webinar', 'Вебинар'], ['homework', 'ДЗ']], 'lesson')}
                <a class="cx-m cx-sm" id="l2l-ready" target="_blank" rel="noopener noreferrer" style="overflow-wrap:anywhere;color:#a9c0ff" hidden></a>
                <div class="cx-r nw"><button type="button" class="cx-b" id="l2l-open">${cxIcon('open')}Открыть</button><button type="button" class="cx-b p cx-g" id="l2l-create">${cxIcon('copy')}Скопировать</button></div>
            </div>`);
        hideWindowOnDoubleClick('AF_link2less');
        hideWindowOnClick('AF_link2less', 'l2l-hide');

        $('hash').addEventListener('input', () => { parseInput(); preview(); });
        $('hash').addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); $('create').click(); } });
        $('subject').addEventListener('change', () => { subjectFor = $('hash').value.trim(); preview(); });
        $('mode').addEventListener('click', (event) => { const v = event.target.closest('[data-v]')?.dataset.v; if (v) setMode(v); });
        $('create').addEventListener('click', () => { const link = ready(); if (link) cxCopy(link, 'Ссылка скопирована'); });
        $('open').addEventListener('click', () => { const link = ready(); if (link) window.open(link, '_blank', 'noopener'); });
        $('clear').addEventListener('click', () => { $('hash').value = $('subject').value = subjectFor = ''; setMode('lesson'); });
        $('help').addEventListener('click', () => window.open('https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971', '_blank', 'noopener,noreferrer'));
    }

    // Вызывается из TestUsers.js
    window.getlink2lessButtonPress = () => {
        if (!document.getElementById('AF_link2less')) create();
        if (cxToggle('AF_link2less')) $('hash').focus();
    };
})();
