// ============================================================
// ChMAF — Тестовый урок: создать комнату и сразу в неё войти
// ============================================================
(function () {
    'use strict';

    const TYPES = [['test', '1 на 1'], ['test-parallel', 'Паралл.'], ['test-group', 'Группа'], ['test-webinar', 'Вебинар']];
    const SUBJECTS = [
        ['api-english', 'Английский'], ['api-biology', 'Биология'], ['api-geography', 'География'],
        ['api-preschool', 'Дошкольная математика'], ['api-history', 'История'], ['api-computer-science', 'Компьютерные курсы'],
        ['api-literature', 'Литература'], ['api-math', 'Математика'], ['api-social-science', 'Обществознание'],
        ['api-russian', 'Русский язык'], ['api-physics', 'Физика'], ['api-chemistry', 'Химия'],
        ['api-chess', 'Шахматы'], ['api-turkish', 'Турецкий'], ['api-spanish', 'Испанский'],
        ['api-portuguese', 'Португальский'], ['api-korean', 'Корейский'], ['api-japanese', 'Японский'],
        ['api-italian', 'Итальянский'], ['api-greek', 'Греческий'], ['api-german', 'Немецкий'],
        ['api-french', 'Французский'], ['api-chinese', 'Китайский']
    ];

    createWindow('AF_testrooms', 'winToptestrooms', 'winLefttestrooms', `
        <div class="cx" style="--w:430px">
            ${cxHead('flask', 'Тестовый урок', [
        ['clrTestRooms', 'clear', 'Очистить'],
        ['confluenceTestRooms', 'file', 'Статья про тестовые уроки'],
        ['aboutTestRooms', 'book', 'Инструкция']], 'hideMetestrooms')}
            ${cxSeg('trm-type', TYPES, 'test')}
            <div class="cx-r nw"><label class="cx-f">${cxIcon('book')}<select id="subjecttypeselect" aria-label="Предмет"><option value="">Предмет</option></select></label></div>
            <div class="cx-r nw">
                ${cxField('alien', 'id="teachforroom" inputmode="numeric" placeholder="ID преподавателя"')}
                ${cxField('grad', 'id="studforroom" placeholder="ID ученика" title="Несколько учеников — через запятую"')}
            </div>
            <div class="cx-r">
                <button type="button" class="cx-b s" id="trm-tests" title="Подставить тестовых преподавателя и ученика из настроек">${cxIcon('flask')}Тестовые</button>
                <button type="button" class="cx-b s" id="userfromchatid" title="Клиент из открытого чата, второй участник тестовый">${cxIcon('chat')}Из чата</button>
                <button type="button" class="cx-b s" id="engfromchat" title="1 на 1, английский, клиент из открытого чата">${cxIcon('globe')}Англ. из чата</button>
            </div>
            <button type="button" class="cx-b p" id="starttestroom">${cxIcon('plus')}<span>Создать урок</span></button>
            <div class="cx-c" id="trm-done" hidden></div>
        </div>`);
    hideWindowOnDoubleClick('AF_testrooms');
    hideWindowOnClick('AF_testrooms', 'hideMetestrooms');

    const $ = (id) => document.getElementById(id);
    const [teacher, student, subject] = [$('teachforroom'), $('studforroom'), $('subjecttypeselect')];
    let type = 'test';
    let made = null; // { teacher, students } последнего созданного урока
    const setType = (value) => { type = cxSegSet($('trm-type'), value); };

    // Недавние предметы сверху: обычно нужны одни и те же
    function drawSubjects(selected = subject.value) {
        const recent = readJsonLocal('trm_recent', []);
        const top = (Array.isArray(recent) ? recent : []).map((v) => SUBJECTS.find(([s]) => s === v)).filter(Boolean);
        const options = (list) => list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
        subject.innerHTML = '<option value="">Предмет</option>' + (top.length
            ? `<optgroup label="Недавние">${options(top)}</optgroup><optgroup label="Все">${options(SUBJECTS.filter((s) => !top.includes(s)))}</optgroup>`
            : options(SUBJECTS));
        subject.value = selected;
    }

    function putTestId(key, field, who) {
        const id = readLocalStorage(key);
        if (id) field.value = id; else notify(`В настройках не указан тестовый ID ${who}`, 'warning');
    }

    function fromChat() {
        const user = cxChatUser();
        if (!user.id || !user.type) { notify('Чат не открыт или в нём нет ID', 'warning'); return; }
        if (user.type === 'teacher') { teacher.value = user.id; putTestId('test_stud', student, 'ученика'); }
        else { student.value = user.id; putTestId('test_teach', teacher, 'преподавателя'); }
    }

    /** «123, abc 456» → ['123', '456'] */
    const ids = (value) => value.split(/[\s,;]+/).filter((x) => /^\d{4,}$/.test(x));

    async function create() {
        const [t] = ids(teacher.value);
        const students = ids(student.value);
        const missing = [!subject.value && 'предмет', !t && 'ID преподавателя', !students.length && 'ID ученика'].filter(Boolean);
        if (missing.length) { notify(`Укажите: ${missing.join(', ')}`, 'warning'); return; }

        const hash = Array.from(crypto.getRandomValues(new Uint32Array(14)), (n) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[n % 62]).join('');
        const button = $('starttestroom');
        button.disabled = true;
        button.querySelector('span').textContent = 'Создаю…';
        $('trm-done').hidden = true;
        try {
            await chmafBgOk({
                action: 'getFetchRequest',
                fetchURL: `https://${subject.value}.skyeng.ru/admin/tech-support-room/create?uniqid=${hash}`,
                requestOptions: {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    credentials: 'include',
                    body: new URLSearchParams({
                        [`${hash}[type]`]: type,
                        [`${hash}[teacherId]`]: t,
                        [`${hash}[studentIds]`]: students.join(','),
                        [`${hash}[isOpenEntryEnabled]`]: 1,
                        btn_create_and_list: ''
                    }).toString()
                }
            }, 30_000);
            const recent = readJsonLocal('trm_recent', []);
            writeLocalStorage('trm_recent', JSON.stringify([subject.value, ...(Array.isArray(recent) ? recent : []).filter((s) => s !== subject.value)].slice(0, 4)));
            drawSubjects();
            showDone(t, students);
        } catch (error) {
            console.error('[Тестовый урок]', error);
            notify(error.isTimeout ? 'Сервер не ответил за 30 секунд. Проверьте список уроков, прежде чем создавать ещё раз' : `Урок не создан: ${error.message}`, 'error');
        } finally {
            button.disabled = false;
            button.querySelector('span').textContent = 'Создать урок';
        }
    }

    /** Кнопки копируют ссылку для входа: её удобнее открыть в режиме инкогнито. */
    function showDone(t, students) {
        made = [['teacher', t], ...students.map((id) => ['student', id])];
        $('trm-done').innerHTML = `<div class="cx-r"><span class="cx-t ok">${cxIcon('check')}Урок создан</span><span class="cx-m cx-sm">Приглашение есть в личных кабинетах</span></div>
            <div class="cx-r">${made.map(([who, id], i) => `<button type="button" class="cx-b s" data-login="${i}" title="Скопировать ссылку для входа. Откройте её в инкогнито">${cxWho(who)}Вход ${id}</button>`).join('')}</div>
            <div class="cx-r"><a class="cx-b s" href="https://${subject.value}.skyeng.ru/admin/tech-support-room/list" target="_blank" rel="noopener noreferrer">${cxIcon('open')}Список тестовых уроков</a></div>`;
        $('trm-done').hidden = false;
    }

    drawSubjects('');
    $('trm-type').addEventListener('click', (event) => { const v = event.target.closest('[data-v]')?.dataset.v; if (v) setType(v); });
    $('starttestroom').addEventListener('click', create);
    $('userfromchatid').addEventListener('click', fromChat);
    $('engfromchat').addEventListener('click', () => { setType('test'); subject.value = 'api-english'; fromChat(); });
    $('trm-tests').addEventListener('click', () => { putTestId('test_teach', teacher, 'преподавателя'); putTestId('test_stud', student, 'ученика'); });
    $('clrTestRooms').addEventListener('click', () => { teacher.value = student.value = subject.value = ''; setType('test'); $('trm-done').hidden = true; });
    $('trm-done').addEventListener('click', async (event) => {
        const button = event.target.closest('[data-login]');
        if (!button) return;
        button.disabled = true;
        try {
            await getLoginLink(made[button.dataset.login][1]);
            notify('Ссылка для входа скопирована. Откройте её в инкогнито', 'success');
        } catch (error) {
            notify(`Ссылка не получена: ${error?.message || 'ошибка'}. Проверьте вход в id.skyeng.ru`, 'error');
        } finally {
            button.disabled = false;
        }
    });
    $('aboutTestRooms').addEventListener('click', () => window.open('https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971', '_blank', 'noopener'));
    $('confluenceTestRooms').addEventListener('click', () => window.open('https://confluence.skyeng.tech/pages/viewpage.action?pageId=82244638', '_blank', 'noopener'));

    window.getTestRoomsButtonPress = () => cxToggle('AF_testrooms');
})();
