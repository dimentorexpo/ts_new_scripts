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
    const setMode = (value) => { mode = cxSegSet($('mode'), value); };

    /** Готовая ссылка или null; причину говорим сразу. */
    function build() {
        const subject = $('subject').value;
        const hash = $('hash').value.trim();
        if (!/^[a-zA-Z0-9]{12,}$/.test(hash)) { notify('Вставьте ссылку на урок или хеш комнаты (от 12 знаков)', 'warning'); return null; }
        if (!subject) { notify('Выберите предмет', 'warning'); return null; }
        return `https://vimbox.skyeng.ru/kids/${subject}/room/${hash}${MODES[mode]}`;
    }

    function create() {
        createWindow('AF_link2less', 'winToplink2less', 'winLeftlink2less', `
            <div class="cx" style="--w:390px">
                ${cxHead('link', 'Ссылка на урок', [['l2l-clear', 'clear', 'Очистить'], ['l2l-help', 'book', 'Инструкция']], 'l2l-hide')}
                <div class="cx-r">${cxField('link', 'id="l2l-hash" placeholder="Ссылка на урок или хеш комнаты"')}</div>
                <div class="cx-r"><label class="cx-f">${cxIcon('book')}<select id="l2l-subject" aria-label="Предмет"><option value="">Предмет</option>${SUBJECTS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label></div>
                ${cxSeg('l2l-mode', [['lesson', 'Урок'], ['webinar', 'Вебинар'], ['homework', 'ДЗ']], 'lesson')}
                <div class="cx-r nw"><button type="button" class="cx-b" id="l2l-open">${cxIcon('open')}Открыть</button><button type="button" class="cx-b p cx-g" id="l2l-create">${cxIcon('copy')}Скопировать</button></div>
            </div>`);
        hideWindowOnDoubleClick('AF_link2less');
        hideWindowOnClick('AF_link2less', 'l2l-hide');

        // Из вставленной ссылки берём хеш, предмет и вид урока
        $('hash').addEventListener('input', () => {
            const link = $('hash').value;
            const hash = link.match(/\/room\/([a-zA-Z0-9]+)/)?.[1];
            if (!hash) return;
            const subject = link.match(/\/kids\/([a-z-]+)\/room\//)?.[1];
            if (SUBJECTS.some(([v]) => v === subject)) $('subject').value = subject;
            setMode(/[?&]player=true/.test(link) ? 'webinar' : /[?&]homework=true/.test(link) ? 'homework' : 'lesson');
            $('hash').value = hash;
        });
        $('mode').addEventListener('click', (event) => { const v = event.target.closest('[data-v]')?.dataset.v; if (v) setMode(v); });
        $('create').addEventListener('click', () => { const link = build(); if (link) cxCopy(link, 'Ссылка скопирована'); });
        $('open').addEventListener('click', () => { const link = build(); if (link) window.open(link, '_blank', 'noopener'); });
        $('clear').addEventListener('click', () => { $('hash').value = $('subject').value = ''; setMode('lesson'); });
        $('help').addEventListener('click', () => window.open('https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971', '_blank', 'noopener,noreferrer'));
    }

    // Вызывается из TestUsers.js
    window.getlink2lessButtonPress = () => {
        if (!document.getElementById('AF_link2less')) create();
        if (cxToggle('AF_link2less')) $('hash').focus();
    };
})();
