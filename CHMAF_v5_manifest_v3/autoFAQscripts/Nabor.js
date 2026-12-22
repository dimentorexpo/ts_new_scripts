// ============================================================
// ChMAF — Статус набора: берёт ли преподаватель учеников
// ============================================================
(function () {
    'use strict';

    const API = {
        changelog: 'https://trm-api.skyeng.ru/api/v1/actionLog/getTeacherChangelog',
        users: 'https://teachers-conductor.skyeng.ru/api/v1/getIdUsersData'
    };

    createWindow('AF_NaborStatus', 'winTopNaborStatus', 'winLeftNaborStatus', `
        <div class="cx" style="--w:560px">
            ${cxHead('cal', 'Статус набора', [['af-ns-trm', 'open', 'Открыть преподавателя в TRM']], 'af-ns-hide')}
            <div class="cx-r nw">
                ${cxField('alien', 'id="af-ns-input" inputmode="numeric" placeholder="ID преподавателя"')}
                <button type="button" class="cx-b" id="af-ns-from-chat" title="Взять преподавателя из открытого чата">${cxIcon('user')}Из чата</button>
                <button type="button" class="cx-b p" id="af-ns-search">Найти</button>
            </div>
            <div id="af-ns-table-root" class="cx-li" style="gap:10px"></div>
        </div>`);
    hideWindowOnClick('AF_NaborStatus', 'af-ns-hide');
    hideWindowOnDoubleClick('AF_NaborStatus');

    const $ = (id) => document.getElementById(id);
    const guard = cxGuard();

    const post = async (url, payload) => JSON.parse((await chmafBgOk({
        action: 'getFetchRequest',
        fetchURL: url,
        requestOptions: { method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8' }, body: JSON.stringify(payload) }
    })).fetchansver);

    const when = (value) => new Date(value).toLocaleString('ru-RU', {
        timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    /** Хеши авторов → имена. API отвечает либо с хешами, либо просто в порядке запроса. */
    async function loadAuthors(hashes) {
        const names = {};
        const { data } = await post(API.users, { hashes });
        const entries = Array.isArray(data) ? data : [];
        const byHash = new Map(entries.map((e) => [String(e?.hash ?? e?.data?.hash ?? ''), e?.data]));
        const keyed = [...byHash.keys()].some(Boolean);
        hashes.forEach((hash, i) => {
            const user = keyed ? byHash.get(String(hash)) : entries[i]?.data;
            if (user) names[hash] = `${user.firstName || ''} ${user.lastName || ''}`.trim();
        });
        return names;
    }

    async function load() {
        const root = $('af-ns-table-root');
        const id = $('af-ns-input').value.trim();
        const isMine = guard.next();
        if (!/^\d{3,}$/.test(id)) {
            root.innerHTML = cxEmpty('Введите числовой ID преподавателя', 'bad');
            return;
        }
        root.innerHTML = chmafSkeletons(4);
        try {
            const log = await post(API.changelog, {
                teacherId: Number(id), property: '_common.isScheduleClosedByTeacher', until: null, lastPreviousRecordId: null
            });
            if (!isMine()) return; // уже ищут другого преподавателя
            const list = (log?.data?.changelog || []).slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
            if (!list.length) {
                root.innerHTML = cxEmpty('Набор ни разу не открывали и не закрывали');
                return;
            }
            // Имена не обязательны: без них история всё равно полезна
            const [authors, teacher] = await Promise.all([
                loadAuthors([...new Set(list.map((i) => i.hash).filter(Boolean))]).catch(() => ({})),
                cxPerson(id).catch(() => null)
            ]);
            if (!isMine()) return;

            const last = list[0];
            const author = (item) => authors[item.hash] || 'автоматически';
            root.innerHTML = `
                <div class="cx-c">
                    <div class="cx-r"><span class="cx-big ${last.valueAfter ? '' : 'cx-st'}" ${last.valueAfter ? 'style="color:#fca5a5"' : ''}>Набор ${last.valueAfter ? 'закрыт' : 'открыт'}</span>
                        <span class="cx-g"></span>${teacher ? `${cxWho('teacher')}<b>${chmafEsc(teacher.name)}</b>` : `<span class="cx-m">${id}</span>`}</div>
                    <span class="cx-m cx-sm">с ${when(last.createdAt)} (МСК), ${chmafEsc(author(last))}</span>
                </div>
                <div class="cx-li cx-scroll" style="--mh:min(320px, 42vh)">${list.map((i) => `
                    <div class="cx-row"><span class="cx-t ${i.valueAfter ? 'bd' : 'ok'}">${i.valueAfter ? 'Закрыт' : 'Открыт'}</span>
                        <span class="cx-g"><span>${chmafEsc(author(i))}</span>${i.context ? `<br><span class="cx-m cx-sm">${chmafEsc(i.context)}</span>` : ''}</span>
                        <span class="cx-m cx-sm">${when(i.createdAt)}</span></div>`).join('')}</div>`;
        } catch (error) {
            if (!isMine()) return;
            console.error('[Статус набора]', error);
            root.innerHTML = cxEmpty(`Не удалось загрузить: ${error.message}`, 'bad');
        }
    }

    $('af-ns-search').addEventListener('click', load);
    $('af-ns-input').addEventListener('keydown', (event) => { if (event.key === 'Enter') load(); });
    $('af-ns-from-chat').addEventListener('click', () => {
        const { teacherId } = cxChatUser();
        if (!teacherId) return notify('В открытом чате нет ID преподавателя', 'warning');
        $('af-ns-input').value = teacherId;
        load();
    });
    $('af-ns-trm').addEventListener('click', () => {
        const id = $('af-ns-input').value.trim();
        if (/^\d+$/.test(id)) window.open(`https://trm.skyeng.ru/teacher/${id}`, '_blank', 'noopener');
        else notify('Введите ID преподавателя', 'warning');
    });

    // Кнопка «Набор» в карточке пользователя: сразу ищем того, кто в ней открыт
    document.addEventListener('click', (event) => {
        if (!event.target.closest('#butTeacherNabor') || !cxToggle('AF_NaborStatus')) return;
        const id = $('idstudent')?.value.trim();
        if (id) $('af-ns-input').value = id;
        load();
    });
})();
