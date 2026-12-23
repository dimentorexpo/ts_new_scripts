// ============================================================
// ChMAF — Очередь чатов: кто ждёт, с чем пришёл, забрать чат
// ============================================================
(function () {
    let dataChts = [];

    const esc = chmafEsc;

    const state = {
        refreshInterval: null,
        countdownInterval: null,
        globalTimerInterval: null,
        isRendering: false,
        renderAgain: false,
        selectedBadges: new Set(),
        topic: null,             // выбранная категория обращений или null
        error: '',               // последнее обновление не удалось — список остаётся на экране
        takingChats: new Set()   // conversationId чатов, которые сейчас «забирают» (защита от гонки с автообновлением)
    };

    const BADGE_CONFIG = [
        { type: "student", icon: "grad", cls: "cx-st", title: "Ученики" },
        { type: "teacher", icon: "alien", cls: "cx-te", title: "Преподаватели" },
        { type: "parent", icon: "parent", cls: "cx-pa", title: "Родители" },
        { type: "other", icon: "help", cls: "cx-m", title: "Остальные" }
    ];

    // ─── Категории обращений ───────────────────────────────────────
    // Считаем по словам клиента в чате: сами сообщения и так загружаются, чтобы узнать,
    // ответил ли оператор. Чтобы научить категорию новому слову, допишите его корень в words.
    const TOPICS = [
        { id: 'av', icon: 'mic', label: 'Звук и видео', words: /звук|микрофон|камер|наушник|(не|плохо|никто)[а-яё ]{0,12}(слыш|слышн)|(не|меня|друг друга)[а-яё ]{0,14}(видно|видит)|видеосвяз|эхо|связ[а-яё]*[а-яё ]{0,20}(пропа|прерв|прерыв|оборв|обрыв|плох|нестаб|потеря)|(пропа|прерв|прерыв|оборв|обрыв|плох|нестаб|потеря)[а-яё]*[а-яё ]{0,14}связ/g },
        { id: 'join', icon: 'door', label: 'Вход в урок', words: /(зайти|войти|попасть|подключ|вход)[а-яё]*[а-яё ]{0,14}(урок|заняти|класс|комнат)|(урок|заняти|класс)[а-яё]*[а-яё ]{0,10}не (откр|нач|груз|запуск)|не откр[а-яё]*[а-яё ]{0,10}(урок|заняти|класс)|ссылк[а-яё]* на (урок|заняти)/g },
        { id: 'hw', icon: 'book', label: 'Домашка и материалы', words: /домашн|домашк|(^|[^а-яё])дз([^а-яё]|$)|задани|упражнен|словар|тетрад|материал|слайд/g },
        { id: 'plan', icon: 'cal', label: 'Расписание и переносы', words: /перен[её]с|перенос|расписани|отмен(ит|ен|а|я)|замен[а-яё]* преподават|отпуск|заморо|на паузу|время (урок|заняти)/g },
        { id: 'pay', icon: 'pay', label: 'Оплата', words: /оплат|плат[её]ж|деньг|возврат|списал|баланс|рассрочк|промокод|подписк|стоимост|(^|[^а-яё])чек/g },
        { id: 'acc', icon: 'key', label: 'Вход в аккаунт', words: /парол|логин|аккаунт|личн[а-яё]+ кабинет|код[а-яё]* не при|смс|(номер|почт)[а-яё]*[а-яё ]{0,10}(смен|помен|измен)|(смен|помен|измен)[а-яё]*[а-яё ]{0,10}(номер|почт)/g },
        { id: 'teach', icon: 'alien', label: 'Преподаватель', words: /преподават[а-яё]*[а-яё ]{0,10}(не приш|нет|опазд|опозд|не отвеч|не подключ|отсутств)|нет преподават|смен[а-яё]* преподават|друг[а-яё]+ преподават/g },
        { id: 'site', icon: 'mobile', label: 'Сайт и приложение', words: /завис|тормоз|лага|вылета|не груз|не загруж|бел[а-яё]+ экран|ошибк|приложени|браузер|не работа|обновит/g },
        { id: 'other', icon: 'chat', label: 'Другое', words: null },
        { id: 'none', icon: 'pause', label: 'Не описали', words: null }
    ];
    const TOPIC_BY_ID = new Map(TOPICS.map((t) => [t.id, t]));
    const topicCache = new Map(); // conversationId → { id, text }

    const plainText = (html) => {
        const doc = new DOMParser().parseFromString(String(html ?? '').replace(/<br\s*\/?>|<\/p>/gi, ' '), 'text/html');
        return doc.body.textContent.replace(/\s+/g, ' ').trim();
    };
    const GREETING = /^(здравствуйте|добр(ый|ое|ого) (день|вечер|утро|дня)|привет|hello|hi|ау|алло)[\s!.,)]*$/i;

    /**
     * Разговор с ботом приходит одним сообщением: «Assistant: … User: … Assistant: …».
     * Возвращаем только реплики клиента; null — это обычное сообщение, не выгрузка.
     */
    const clientLines = (text) => {
        const parts = text.split(/(?:^|\s)(User|Assistant|System|Bot):\s*/);
        if (parts.length < 3) return null;
        const lines = parts[0].trim() ? [parts[0].trim()] : [];
        for (let i = 1; i < parts.length; i += 2) if (parts[i] === 'User') lines.push(parts[i + 1].trim());
        return lines.filter(Boolean);
    };
    // Нажатие кнопки в меню бота («Уроки / Расписание») — это выбор раздела, а не описание проблемы
    const isMenuChoice = (text) => /^[^/.!?,]{2,40}( \/ [^/.!?,]{2,40})+$/.test(text);
    const cleanLine = (text) => text.replace(/https?:\/\/\S+/g, ' ').replace(/\s+/g, ' ').trim();
    const useful = (text) => text && !GREETING.test(text);

    const topicOf = (texts) => {
        const all = texts.join(' . ').slice(0, 2000).toLowerCase();
        let best = { id: 'other', n: 0 };
        for (const topic of TOPICS) {
            const n = topic.words ? new Set(all.match(topic.words) || []).size : 0;
            if (n > best.n) best = { id: topic.id, n };
        }
        return best.id;
    };

    /** Категория — та, чьих слов в сообщениях клиента больше; при равенстве выше в списке. */
    function detectTopic(messages) {
        const typed = [], toBot = [], menu = [];
        for (const m of (messages || []).filter((m) => m?.tpe === 'Question').slice(-12).reverse()) {
            const text = plainText(m.txt);
            const lines = clientLines(text);
            for (const line of (lines || [text]).map(cleanLine).filter(useful)) {
                (isMenuChoice(line) ? menu : lines ? toBot : typed).push(line);
            }
        }
        // Верим сначала тому, что клиент написал оператору, потом — что писал боту.
        // Кнопки меню смотрим, только если своими словами он ничего не написал
        const written = [typed, toBot].filter((list) => list.length);
        const texts = written.find((list) => topicOf(list) !== 'other') || written[0] || menu;
        if (!texts.length) return { id: 'none', text: '' };
        // Для подписи берём самое содержательное из первых сообщений
        const text = texts.slice(0, 4).sort((a, b) => b.length - a.length)[0].slice(0, 220);
        return { id: topicOf(texts), text };
    }

    const normalizeUserType = (type) => {
        if (["teacher", "student", "parent"].includes(type)) return type;
        return "other";
    };

    const STYLES = `<style>
        #AF_Queue .qg5-item { cursor: pointer; transition: background-color .15s, border-color .15s; }
        #AF_Queue .qg5-item:hover { background: #17243b; border-color: #6685be; }
        #AF_Queue .qg5-usr-name { font-weight: 600; }
        #AF_Queue .qg5-item.fresh { border-color: rgba(52, 211, 153, .5); }
        #AF_Queue .qg5-part { padding: 4px 2px 0; color: #a9b8d0; font-size: 13px; font-weight: 600; }
        #AF_Queue .qg5-part.fresh { color: #6ee7b7; }
        #AF_Queue .qg5-timer { font-variant-numeric: tabular-nums; }
        #AF_Queue .qg5-quote { color: #c3cfe4; font-size: 13px; }
        #AF_Queue .qg5-topics { gap: 6px; }
        #AF_Queue .qg5-types { gap: 4px; }
        #AF_Queue .qg5-types button { --q: 56,189,248; padding: 0 10px; font-size: 18px; color: rgba(var(--q), .72); background: rgba(var(--q), .1); transition: background .15s, color .15s, box-shadow .15s; }
        #AF_Queue .qg5-types [data-badge="student"] { --q: 52,211,153; }
        #AF_Queue .qg5-types [data-badge="teacher"] { --q: 167,139,250; }
        #AF_Queue .qg5-types [data-badge="parent"] { --q: 251,191,36; }
        #AF_Queue .qg5-types button:hover { color: rgb(var(--q)); background: rgba(var(--q), .22); }
        #AF_Queue .qg5-types button[aria-pressed="true"] { color: #0b1322; background: linear-gradient(180deg, rgba(255,255,255,.28), rgba(255,255,255,0) 60%), rgb(var(--q)); box-shadow: 0 0 12px rgba(var(--q), .45); }
        #AF_Queue .qg5-types [aria-pressed="false"] .emo { opacity: .6; }
        #AF_Queue #qg5-interval { width: 38px; flex: none; text-align: center; }
        #AF_Queue .qg5-int { flex: none; min-height: 34px; }
        #AF_Queue .qg5-int input { height: 32px; }
        #AF_Queue #qg5-whoami.unknown { border-color: rgba(255, 116, 140, .5); color: #ffb0be; }
        #AF_Queue .qg5-picker { position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; background: rgba(8, 12, 22, .78); border-radius: inherit; }
        #AF_Queue .qg5-picker-box { width: min(380px, 92%); display: grid; gap: 10px; padding: 16px; background: #131c2d; border: 1px solid #3c4d68; border-radius: 14px; }
        #AF_Queue #qg5-picker-select { width: 100%; min-height: 170px; padding: 4px; color: #edf2fb; background: #0d1625; border: 1px solid #3a4961; border-radius: 10px; }
        #AF_Queue #qg5-picker-select option { padding: 5px 8px; border-radius: 6px; }
        #AF_Queue #qg5-picker-select option:checked { background: #395892; color: #fff; }
    </style>`;

    // Порция загрузки: 1 страница (100 чатов) — один запрос на обновление. «Загрузить ещё» добавляет порцию.
    const PAGES_PER_PORTION = 1;
    state.pageLimit = PAGES_PER_PORTION;

    async function fetchAllPages(url, initialBodyContent, maxPages = PAGES_PER_PORTION, keep = null, need = null) {
        let allData = [];
        const allFetchedStatuses = [];
        let page = 1;
        let totalFetched = 0;
        let totalAvailable;
        do {
            const bodyContent = { ...initialBodyContent, page, limit: 100 };
            const resp = await afApiFetch(url, {
                headers: { "content-type": "application/json" },
                referrer: "https://skyeng.autofaq.ai/logs",
                referrerPolicy: "strict-origin-when-cross-origin",
                body: JSON.stringify(bodyContent),
                method: "POST"
            });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = await resp.json();
            const got = data.items || [];
            got.forEach(x => allFetchedStatuses.push(x?.status));
            allData = allData.concat(keep ? got.filter(keep) : got);
            totalFetched += got.length; // считаем сырые строки: по ним работает постраничная загрузка
            if (page === 1) totalAvailable = data.total;
            page++;
        } while (totalFetched < totalAvailable && page <= maxPages && !(need !== null && allData.length >= need));
        // Сколько чатов всего: если загружено не всё, в шапке покажем «N (из M)»
        // Если часть чатов отфильтрована, «всего» уменьшаем на отброшенные — остаток (total − загружено) остаётся верным
        allData.total = need !== null
            ? Math.max(allData.length, need) // известно из currentState: «Загрузить ещё» не нужна
            : (Number(totalAvailable) || totalFetched) - (totalFetched - allData.length);
        if (keep && totalFetched > 0 && allData.length === 0) console.warn('[Queue] после фильтра по текущему статусу чатов не осталось; статусы в выдаче:', [...new Set(allFetchedStatuses)]);
        return allData;
    }

    /**
     * Очередь длиннее страницы: первой берём страницу с самыми свежими (успеть ответить за минуту),
     * дальше идём с конца — там те, кто ждёт дольше всех. «Загрузить ещё» закрывает середину.
     */
    async function fetchQueueEnds(url, body, portions) {
        const load = async (page) => {
            const resp = await afApiFetch(url, {
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ ...body, page, limit: 100 }),
                method: "POST"
            });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            return resp.json();
        };
        const first = await load(1);
        const total = Number(first.total) || (first.items || []).length;
        const last = Math.ceil(total / 100);
        const rest = [];
        for (let page = last; page > 1; page--) rest.push(page);
        // На последней странице может быть всего пара чатов — тогда сразу берём и соседнюю
        const count = portions + (total % 100 && total % 100 < 50 ? 1 : 0);
        const chosen = rest.slice(0, count);
        const pages = await Promise.all(chosen.map(load));
        const unique = new Map();
        for (const el of [first, ...pages].flatMap((d) => d.items || [])) unique.set(el.conversationId, el);
        const all = [...unique.values()];
        all.total = chosen.length === rest.length ? all.length : total;
        return all;
    }

    const getDates = () => {
        const now = new Date();
        const MSK_OFFSET = 3 * 60 * 60 * 1000;
        const msk = new Date(now.getTime() + MSK_OFFSET);
        const y = msk.getUTCFullYear();
        const m = msk.getUTCMonth();
        const d = msk.getUTCDate();
        return {
            tsFrom: new Date(Date.UTC(y, m, d - 2, 21, 0, 0, 0)).toISOString(),
            tsTo: new Date(Date.UTC(y, m, d, 20, 59, 59, 59)).toISOString()
        };
    };

    // Признак ответа оператора: [иконка, цвет, подпись]
    const FLAGS = {
        yes: ['check', 'ok', 'Оператор уже ответил'],
        no: ['close', 'bd', 'Оператор назначен, но ещё не ответил'],
        assigned: ['up', 'wr', 'Чат назначен, оператор ещё не заходил'],
        none: ['off', '', 'Ответа ещё не было'],
        wait: ['refresh', '', 'Проверяю, был ли ответ'],
        unknown: ['help', '', 'Ответ не проверялся']
    };

    const getFirstAnswerFlag = (stats) => {
        if (!stats) return "none";
        if (stats.firstOperatorAnswerTime) return "yes";
        const usedStatuses = stats.usedStatuses || [];
        const hasAssignedOnly = usedStatuses.length === 1 && usedStatuses[0] === "AssignedToOperator";
        const hasOperators = stats.participatingOperators && stats.participatingOperators.length > 0;
        if (hasAssignedOnly && !hasOperators) return "assigned";
        if (hasOperators) return "no";
        return "none";
    };

    // Признак «оператор ответил». В выдаче history поля firstOperatorAnswerTime больше нет (проверено по ответам API),
    // поэтому для чатов «в очереди / в работе» (их единицы) смотрим сообщения чата: есть ли AnswerOperator / AnswerOperatorWithBot.
    // Ответил — запоминаем навсегда; не ответил — перепроверяем: чат у оператора при каждом обновлении (первый ответ
    // дают в течение минуты, с редкой проверкой крестик висел после ответа), чат без оператора — раз в 30 с. Для закрытых лишних запросов не делаем.
    const answeredCache = new Map(); // conversationId → { v: boolean, at: ms }
    const ANSWER_RECHECK_MS = 30_000;
    const ASSIGNED_RECHECK_MS = 2_000; // защита от повторных запросов при частых перерисовках
    const isLiveStatus = (el) => el?.status === 'AssignedToOperator' || el?.status === 'OnOperator';
    async function loadAnswerFlags(items, everything = false) {
        const now = Date.now();
        const todo = items.filter(el => (everything || isLiveStatus(el)) && el.conversationId && (() => {
            // Категории ещё нет или клиент так и не описал вопрос — чат нужно прочитать
            const topic = topicCache.get(el.conversationId);
            if (!topic) return true;
            // Вопрос пока не описан: перечитываем, даже если оператор уже ответил
            if (topic.id === 'none' && isLiveStatus(el) && now - (answeredCache.get(el.conversationId)?.at || 0) > ANSWER_RECHECK_MS) return true;
            if (everything || el.stats?.firstOperatorAnswerTime) return false;
            const c = answeredCache.get(el.conversationId);
            return !c || (c.v === false && now - c.at > (el.status === 'AssignedToOperator' ? ASSIGNED_RECHECK_MS : ANSWER_RECHECK_MS));
        })());
        let changed = false;
        const queue = todo.slice();
        const worker = async () => {
            while (queue.length) {
                const el = queue.shift();
                try {
                    const resp = await afApiFetch(`https://skyeng.autofaq.ai/api/conversations/${el.conversationId}`, { method: 'GET' });
                    if (resp && resp.ok === false) continue;
                    const conv = await resp.json();
                    const topic = detectTopic(conv?.messages);
                    const known = topicCache.get(el.conversationId);
                    if (known?.id !== topic.id || known?.text !== topic.text) changed = true;
                    topicCache.set(el.conversationId, topic);
                    const v = (conv?.messages || []).some(chmafIsOperatorAnswer); // вручную, шаблоном или быстрым ответом
                    const prev = answeredCache.get(el.conversationId);
                    answeredCache.set(el.conversationId, { v, at: Date.now() });
                    if (!prev || prev.v !== v) changed = true;
                } catch { /* проверим при следующем обновлении */ }
            }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);
        return changed;
    }
    function getFlag(el) {
        if (el?.stats?.firstOperatorAnswerTime) return 'yes';
        const c = answeredCache.get(el?.conversationId);
        if (c?.v === true) return 'yes';
        if (c?.v === false) return getFirstAnswerFlag(el.stats);
        return isLiveStatus(el) ? 'wait' : 'unknown';
    }

    // ─── У кого чат ───────────────────────────────────────────────
    const operatorNames = new Map(); // ID → имя
    let namesAt = 0;
    const operatorIdOf = (el) => {
        const id = String(el?.operatorId ?? '');
        return ['autoFAQ', 'null'].includes(id) ? '' : id;
    };
    /** Имена берём из списка операторов; запрашиваем, только если встретился незнакомый ID, и не чаще раза в минуту. */
    async function loadOperatorNames(items) {
        const unknown = items.some((el) => el.status === 'AssignedToOperator' && operatorIdOf(el) && !operatorNames.has(operatorIdOf(el)));
        if (!unknown || Date.now() - namesAt < 60_000) return false;
        namesAt = Date.now();
        try {
            const before = operatorNames.size;
            (await fetchOnlineOperators()).forEach((op) => operatorNames.set(String(op.id), op.fullName));
            return operatorNames.size !== before;
        } catch { return false; }
    }
    const knownMyId = () => (typeof operatorId !== 'undefined' && operatorId ? String(operatorId) : String(readCachedOperator()?.id || ''));

    // ─── Определение своего ID оператора ───────────────────────────
    // Глобальный operatorId есть не всегда: например, у учётки без префикса
    // «ТП-» он не находится. Тогда ищем себя в списке операторов онлайн
    // по имени (с префиксом отдела и без), а если однозначно не вышло —
    // просим один раз выбрать себя из списка и запоминаем выбор.
    const OP_CACHE_KEY = 'qg5_myOperator';
    const DEPT_PREFIX = /^(ТП ОС|ТПPrem|Teachers Care|Prem|Sales|ТП|КЦ|КМ|ТС)\s*-\s*/i;

    const normName = (v) => String(v ?? '').trim()
        .replace(/\s*[-–—]\s*/g, '-')
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('ru-RU');
    const coreName = (v) => normName(v).replace(DEPT_PREFIX, '').trim();

    const myDisplayName = () =>
        document.querySelector('.user_menu-dropdown-user_name')?.textContent?.trim() || '';

    const readCachedOperator = () => {
        const c = readJsonLocal(OP_CACHE_KEY, null);
        // Кэш привязан к имени в профиле: на общем компьютере у другого
        // оператора чужой ID не подхватится
        if (c?.id && (!c.forName || !myDisplayName() || c.forName === myDisplayName())) return c;
        return null;
    };
    const saveCachedOperator = (id, fullName) => {
        try {
            localStorage.setItem(OP_CACHE_KEY, JSON.stringify({ id: String(id), fullName, forName: myDisplayName() }));
        } catch (_) { }
    };

    const fetchOnlineOperators = async () => {
        const resp = await afApiFetch('https://skyeng.autofaq.ai/api/operators/statistic/currentState', { method: 'GET' });
        if (resp && resp.ok === false) throw new Error(`HTTP ${resp.status}`);
        const data = await resp.json();
        // Один оператор приходит несколькими строками (по строке на каждую
        // группу/очередь, где он состоит) — оставляем по одному на ID.
        const unique = new Map();
        (Array.isArray(data?.onOperator) ? data.onOperator : [])
            .map(r => r?.operator)
            .filter(op => op?.id && op?.fullName)
            .forEach(op => { if (!unique.has(String(op.id))) unique.set(String(op.id), op); });
        return [...unique.values()];
    };

    // Насколько имя оператора похоже на имя в вашем профиле (0 — не похоже).
    // Сравниваем без префикса отдела: совпавшие слова (имя, фамилия) весят
    // больше всего, начало слова («Иван» ↔ «Ивано») — меньше, плюс общая
    // схожесть по парам букв, чтобы ловить опечатки и «ё/е».
    const nameSimilarity = (me, other) => {
        const prep = (v) => coreName(v).replace(/ё/g, 'е');
        const a = prep(me), b = prep(other);
        if (!a || !b) return 0;
        if (a === b) return 100;

        const ta = a.split(/[\s-]+/).filter(Boolean);
        const tb = b.split(/[\s-]+/).filter(Boolean);
        let score = 0;
        for (const x of ta) {
            if (tb.includes(x)) score += 30;
            else if (x.length >= 3 && tb.some(y => y.startsWith(x.slice(0, 4)) || x.startsWith(y.slice(0, 4)))) score += 10;
        }

        const bigrams = (t) => {
            const m = new Map();
            for (let i = 0; i < t.length - 1; i++) {
                const g = t.slice(i, i + 2);
                m.set(g, (m.get(g) || 0) + 1);
            }
            return m;
        };
        const ba = bigrams(a), bb = bigrams(b);
        let common = 0;
        ba.forEach((n, g) => { common += Math.min(n, bb.get(g) || 0); });
        const dice = (2 * common) / Math.max(1, (a.length - 1) + (b.length - 1));
        score += Math.round(dice * 20);

        return score;
    };

    const matchOperator = (operators) => {
        const me = myDisplayName();
        if (!me) return null;
        const exact = operators.filter(op => normName(op.fullName) === normName(me));
        if (exact.length === 1) return exact[0];
        // «ТП-Иван Иванов» ↔ «Иван Иванов»: сравниваем без префикса отдела
        const core = operators.filter(op => coreName(op.fullName) === coreName(me));
        return core.length === 1 ? core[0] : null;
    };

    async function resolveMyOperatorId({ interactive = true } = {}) {
        if (typeof operatorId !== 'undefined' && operatorId) return String(operatorId);

        const cached = readCachedOperator();
        if (cached) return cached.id;

        try {
            const found = matchOperator(await fetchOnlineOperators());
            if (found) {
                saveCachedOperator(found.id, found.fullName);
                refreshWhoAmI();
                return String(found.id);
            }
        } catch (e) {
            console.warn('[Queue] Не удалось получить список операторов:', e);
        }

        return interactive ? pickOperator() : null;
    }

    function refreshWhoAmI() {
        const btn = document.getElementById('qg5-whoami');
        if (!btn) return;
        const globalId = typeof operatorId !== 'undefined' && operatorId ? String(operatorId) : null;
        const cached = readCachedOperator();
        const known = globalId || cached?.id;
        btn.classList.toggle('unknown', !known);
        btn.title = globalId
            ? `Вы: ID ${globalId} (определён расширением)`
            : cached
                ? `Вы: ${cached.fullName || ''} · ID ${cached.id}. Нажмите, чтобы выбрать другого`
                : 'ID оператора не определён — нажмите, чтобы выбрать себя';
    }

    // Окно выбора себя из списка операторов онлайн. Возвращает ID или null.
    function pickOperator(manual = false) {
        return new Promise(async (resolve) => {
            const panel = document.getElementById('qg5-container');
            if (!panel) return resolve(null);
            panel.querySelector('.qg5-picker')?.remove();

            let operators = [];
            try {
                operators = await fetchOnlineOperators();
            } catch (e) {
                if (typeof createAndShowButton === 'function') createAndShowButton('Не удалось загрузить список операторов', 'error');
                return resolve(null);
            }
            operators.sort((a, b) => a.fullName.localeCompare(b.fullName, 'ru'));

            // Наверх — самые похожие на имя в вашем профиле
            const me = myDisplayName();
            const scored = operators
                .map(op => ({ op, score: me ? nameSimilarity(me, op.fullName) : 0 }))
                .filter(x => x.score >= 25)
                .sort((x, y) => y.score - x.score)
                .slice(0, 6);
            const suggestedIds = new Set(scored.map(x => String(x.op.id)));

            // Одинаковые имена у разных учёток (например, с префиксом и без) —
            // подписываем ID, чтобы их можно было различить
            const nameCount = new Map();
            operators.forEach(op => nameCount.set(normName(op.fullName), (nameCount.get(normName(op.fullName)) || 0) + 1));
            const labelOf = (op) => nameCount.get(normName(op.fullName)) > 1
                ? `${op.fullName} · ID ${op.id}`
                : op.fullName;

            const guess = matchOperator(operators);
            const cached = readCachedOperator();
            const preselect = String(cached?.id || guess?.id || scored[0]?.op.id || '');

            const overlay = document.createElement('div');
            overlay.className = 'qg5-picker';
            overlay.innerHTML = `
                <div class="qg5-picker-box">
                    <b>Кто вы в AutoFAQ?</b>
                    <span class="cx-m cx-sm">${manual
                    ? 'Выберите свою учётку: на неё будет назначаться чат по кнопке «Забрать».'
                    : 'Не удалось однозначно найти вашу учётку. Выберите себя один раз, расширение запомнит.'}</span>
                    ${cxField('search', 'id="qg5-picker-filter" type="text" placeholder="Начните вводить имя"')}
                    <select id="qg5-picker-select" size="8"></select>
                    <span class="cx-m cx-sm" id="qg5-picker-count"></span>
                    <div class="cx-r"><span class="cx-g"></span>
                        <button type="button" class="cx-b" data-act="cancel">Отмена</button>
                        <button type="button" class="cx-b p" data-act="ok">Это я</button>
                    </div>
                </div>`;
            const select = overlay.querySelector('#qg5-picker-select');
            const filterInput = overlay.querySelector('#qg5-picker-filter');
            const countEl = overlay.querySelector('#qg5-picker-count');

            const makeOption = (op) => {
                const opt = document.createElement('option');
                opt.value = String(op.id);
                opt.textContent = labelOf(op);
                return opt;
            };

            // Список: сначала «Похожие на вас», потом остальные по алфавиту.
            // Фильтр ищет по любой части имени, без учёта регистра и «ё».
            const renderOptions = (query = '') => {
                const q = normName(query).replace(/ё/g, 'е');
                const fits = (op) => !q || normName(op.fullName).replace(/ё/g, 'е').includes(q) || String(op.id).includes(q);
                const keep = select.value;
                select.replaceChildren();

                const top = scored.map(x => x.op).filter(fits);
                const rest = operators.filter(op => !suggestedIds.has(String(op.id)) && fits(op));

                if (top.length) {
                    const group = document.createElement('optgroup');
                    group.label = 'Похожие на вас';
                    top.forEach(op => group.appendChild(makeOption(op)));
                    select.appendChild(group);
                }
                if (rest.length) {
                    const group = document.createElement('optgroup');
                    group.label = top.length ? 'Остальные' : 'Операторы онлайн';
                    rest.forEach(op => group.appendChild(makeOption(op)));
                    select.appendChild(group);
                }

                const shown = top.length + rest.length;
                countEl.textContent = shown
                    ? `Показано ${shown} из ${operators.length} (уникальных)`
                    : 'Никого не нашли — попробуйте часть фамилии';

                if (keep && [...select.options].some(o => o.value === keep)) select.value = keep;
                else if (select.options.length) select.selectedIndex = 0;
            };

            renderOptions();
            if (preselect) select.value = preselect;

            filterInput.addEventListener('input', () => renderOptions(filterInput.value));
            filterInput.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); select.focus(); }
                if (e.key === 'Enter') { e.preventDefault(); overlay.querySelector('[data-act="ok"]').click(); }
            });
            select.addEventListener('dblclick', () => overlay.querySelector('[data-act="ok"]').click());
            select.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); overlay.querySelector('[data-act="ok"]').click(); }
            });

            const close = (id) => { overlay.remove(); refreshWhoAmI(); resolve(id); };
            overlay.addEventListener('click', (e) => {
                const act = e.target.closest('[data-act]')?.dataset.act;
                if (act === 'cancel') close(null);
                if (act === 'ok' && select.value) {
                    const op = operators.find(o => String(o.id) === select.value);
                    saveCachedOperator(select.value, op?.fullName || '');
                    close(select.value);
                }
            });
            // Двойной клик внутри окна выбора не должен закрывать окно очереди
            overlay.addEventListener('dblclick', (e) => e.stopPropagation());

            panel.style.position = panel.style.position || 'relative';
            panel.appendChild(overlay);
            filterInput.focus();
        });
    }

    const QUEUE_GROUPS = {
        TP: { label: 'ТП', ids: ['c7bbb211-a217-4ed3-8112-98728dc382d8'] },
        TPOS: { label: 'ТП ОС', ids: ['8266dbb1-db44-4910-8b5f-a140deeec5c0'] },
        KC: { label: 'КЦ', ids: ['b6f7f34d-2f08-fc19-3661-29ac00842898'] },
        Prem: { label: 'Prem', ids: ['c1262bdf-444a-41e1-974e-03d754dcff25'] }
    };

    const getDefaultGroupKey = () => {
        const sec = typeof getOpSection === 'function'
            ? getOpSection()
            : (typeof opsection !== 'undefined' ? String(opsection).trim() : '');
        if (sec === 'ТП ОС') return 'TPOS';
        if (sec.startsWith('ТП')) return 'TP';
        if (sec === 'Prem') return 'Prem';
        if (sec === 'КЦ') return 'KC';
        return 'KC';
    };

    const getSelectedGroupKey = () => {
        const saved = localStorage.getItem('qg5_group');
        return QUEUE_GROUPS[saved] ? saved : getDefaultGroupKey();
    };

    const parseTs = (el) => new Date(String(el?.ts ?? '').replace(/\[.*?\]/g, '').trim());
    const currentStatus = () => document.getElementById('qg5-status-type')?.value;

    // Закрытый чат переоткрыть нельзя, можно только начать новый диалог: «Забрать» для него не показываем
    const CLOSED_STATUSES = new Set(['ClosedByOperator', 'ClosedByOperatorWithBot', 'ClosedByBot']);
    // AFRT считается от начала чата: 60 секунд на первый ответ
    const AFRT_MS = 60_000;
    const isAfrtOpen = (el) => getFlag(el) !== 'yes' && Date.now() - parseTs(el).getTime() < AFRT_MS;
    const canTake = (el) => !CLOSED_STATUSES.has(currentStatus()) && !CLOSED_STATUSES.has(el?.status);

    /** Строка категорий: сколько чатов с каким вопросом. Самую частую подсвечиваем, если она заметно впереди. */
    const renderTopics = (items) => {
        const box = document.getElementById('qg5-topics');
        if (!box) return;
        const counts = new Map();
        for (const el of items) {
            const id = topicCache.get(el.conversationId)?.id;
            if (id) counts.set(id, (counts.get(id) || 0) + 1);
        }
        const known = [...counts.values()].reduce((a, b) => a + b, 0);
        if (state.topic && !counts.has(state.topic)) counts.set(state.topic, 0);
        const described = known - (counts.get('none') || 0);
        const chips = [...counts].sort((a, b) => b[1] - a[1]).map(([id, n]) => {
            const t = TOPIC_BY_ID.get(id);
            const mass = t.words && n >= 4 && n >= described * .4;
            return `<button type="button" class="cx-t cx-tb ${mass ? 'wr' : ''}" data-topic="${id}" aria-pressed="${state.topic === id}"
                title="${mass ? 'Массовое обращение: ' : ''}${t.label}, чатов: ${n}">${cxIcon(mass ? 'warn' : t.icon)}${t.label} <b>${n}</b></button>`;
        });
        const left = items.filter((el) => el.conversationId && !topicCache.has(el.conversationId)).length;
        if (left && !items.some(isLiveStatus)) {
            chips.push(`<button type="button" class="cx-b s" id="qg5-read-topics" ${state.readingTopics ? 'disabled' : ''}
                title="Прочитает эти чаты по одному и разложит по категориям">${cxIcon('list')}${state.readingTopics ? 'Читаю чаты…' : `Разобрать темы (${left})`}</button>`);
        }
        box.hidden = !chips.length;
        box.innerHTML = chips.join('');
    };

    const renderChatList = () => {
        const list = document.getElementById('qg5-data-list');
        const countEl = document.getElementById('qg5-count');
        if (!list) return;

        const byType = dataChts.map((el, originalIndex) => ({ el, originalIndex }))
            .filter(({ el }) => !state.selectedBadges.size || state.selectedBadges.has(normalizeUserType(el.channelUser?.payload?.userType)));
        renderTopics(byType.map((x) => x.el));
        const visibleItems = byType.filter(({ el }) => !state.topic || topicCache.get(el.conversationId)?.id === state.topic);

        const waiting = currentStatus() === 'OnOperator';
        const isFresh = ({ el }) => waiting && isAfrtOpen(el);
        if (waiting) {
            // Сверху чаты, где ещё можно успеть ответить за минуту, под ними — кто дольше ждёт
            visibleItems.sort((a, b) => isFresh(b) - isFresh(a) || parseTs(a.el) - parseTs(b.el));
        }
        const freshCount = visibleItems.filter(isFresh).length;
        const myId = knownMyId();

        if (countEl) {
            const truncated = dataChts.total > dataChts.length;
            countEl.textContent = (visibleItems.length !== dataChts.length
                ? `${visibleItems.length} из ${dataChts.length}`
                : `${dataChts.length}`) + (truncated ? ` (всего ${dataChts.total})` : '');
        }
        const warning = state.error ? `<div class="cx-c cx-note"><span>${cxIcon('warn')} ${esc(state.error)}</span></div>` : '';
        if (visibleItems.length === 0) {
            list.innerHTML = warning + (state.error && !dataChts.length ? '' : cxEmpty(dataChts.length ? 'По этому фильтру чатов нет' : waiting ? 'Очередь пуста' : 'Чатов нет'));
        } else {
            list.innerHTML = warning + visibleItems.map(({ el, originalIndex }, i) => {
                const fresh = i < freshCount;
                const head = !freshCount ? '' : i === 0 ? '<div class="qg5-part fresh">Успеть ответить за минуту</div>'
                    : i === freshCount ? '<div class="qg5-part">Ждут дольше</div>' : '';
                const mine = el.status === 'AssignedToOperator' && myId && operatorIdOf(el) === myId;
                const owner = el.status === 'AssignedToOperator' && !mine ? operatorNames.get(operatorIdOf(el)) : '';
                const ts = parseTs(el);
                const topic = topicCache.get(el.conversationId);
                const t = topic && TOPIC_BY_ID.get(topic.id);
                const [icon, tone, tip] = FLAGS[getFlag(el)];
                const country = el.channelUser?.payload?.country;
                return `${head}
                <div class="cx-c qg5-item${fresh ? ' fresh' : ''}" name="prosmChat" data-index="${originalIndex}" title="Открыть переписку">
                    <div class="cx-r nw">
                        ${cxWho(el.channelUser?.payload?.userType)}
                        <span class="qg5-usr-name cx-el">${esc(el.channelUser?.fullName || 'Без имени')}</span>
                        <span class="cx-t qg5-timer" data-start="${ts.getTime()}" data-wait="${waiting ? 1 : ''}" data-left="${fresh ? 1 : ''}" title="Начат в ${ts.toLocaleTimeString('ru-RU')}">—</span>
                        ${tone ? `<span class="cx-t ${tone}" title="${tip}">${cxIcon(icon)}</span>` : ''}
                        ${country ? `<span class="cx-m cx-sm cx-el" title="Страна">${esc(country)}</span>` : ''}
                        <span class="cx-g"></span>
                        ${owner ? `<span class="cx-m cx-sm cx-el" title="Чат у оператора ${esc(owner)}">${esc(owner)}</span>` : ''}
                        ${mine ? '<span class="cx-t ok">Ваш</span>' : ''}
                        ${canTake(el) && !mine ? `<button type="button" class="cx-b p s" name="assignToMe" ${state.takingChats.has(el.conversationId) ? 'disabled' : ''}
                            title="Вернуть чат в очередь и сразу назначить на себя">${state.takingChats.has(el.conversationId) ? 'Забираю…' : 'Забрать'}</button>` : ''}
                    </div>
                    ${t ? `<div class="cx-r nw"><span class="cx-t bl">${cxIcon(t.icon)}${t.label}</span><span class="qg5-quote cx-el cx-g" title="${esc(topic.text)}">${esc(topic.text)}</span></div>` : ''}
                </div>`;
            }).join('');
        }

        // Загружены не все чаты — кнопка следующей порции под списком
        const remaining = (dataChts.total || 0) - dataChts.length;
        if (remaining > 0) {
            const portion = Math.min(PAGES_PER_PORTION * 100, remaining);
            list.insertAdjacentHTML('beforeend', `
                <button type="button" class="cx-b w" id="qg5-load-more"
                        title="${waiting ? 'Остальные чаты очереди' : 'Следующие чаты (более старые)'}. Автообновление будет держать загруженный объём">
                    ${cxIcon('down')}Загрузить ещё ${portion}
                </button>`);
            document.getElementById('qg5-load-more').onclick = (e) => {
                e.currentTarget.disabled = true;
                e.currentTarget.textContent = 'Загружаю…';
                state.pageLimit += PAGES_PER_PORTION;
                window.QueueModule.render();
            };
        }
        window.QueueModule.attachItemHandlers();
        window.QueueModule.updateTimers();
    };

    window.QueueModule = {
        init: () => {
            if (document.getElementById('AF_Queue')) return;
            const types = BADGE_CONFIG.map((b) =>
                `<button type="button" class="${b.cls}" data-badge="${b.type}" aria-pressed="false" title="${b.title}" aria-label="${b.title}">${cxIcon(b.icon)}</button>`
            ).join('');

            createWindow('AF_Queue', 'winTopQueue', 'winLeftQueue', `${STYLES}
                <div class="cx" id="qg5-container" style="--w:620px">
                    ${cxHead('list', 'Очередь · <span id="qg5-count">0</span>', [
                        ['qg5-whoami', 'user', 'Ваша учётка для «Забрать»'],
                        ['qg5-manual-refresh', 'refresh', 'Обновить сейчас']], 'qg5-hide')}
                    <div class="cx-r">
                        ${cxSeg('qg5-group', Object.entries(QUEUE_GROUPS).map(([k, g]) => [k, g.label]), getSelectedGroupKey())}
                        <label class="cx-f"><select id="qg5-status-type" aria-label="Какие чаты показать">
                            <option value="OnOperator">В очереди</option>
                            <option value="AssignedToOperator">В работе</option>
                            <option value="ClosedByOperator">Закрытые</option>
                            <option value="ClosedByOperatorWithBot">Закрытые с ботом</option>
                            <option value="ClosedTemporary">На паузе</option>
                        </select></label>
                        <div class="cx-seg qg5-types" role="group" aria-label="Кто обратился">${types}</div>
                    </div>
                    <div class="cx-r qg5-topics" id="qg5-topics" hidden></div>
                    <div id="qg5-data-list" class="cx-li cx-scroll" style="--mh:min(520px, 55vh)"></div>
                    <div class="cx-r nw">
                        <span class="cx-bar cx-g"><i id="qg5-progress" style="width:0"></i></span>
                        <label class="cx-f qg5-int" title="Как часто обновлять список, секунд">${cxIcon('clock')}<input id="qg5-interval" type="number" min="3" max="999">с</label>
                    </div>
                </div>
            `);
            hideWindowOnDoubleClick('AF_Queue');
            this.QueueModule.attachEvents();
            state.globalTimerInterval = setInterval(this.QueueModule.updateTimers, 1000);
        },

        render: async () => {
            // Окно скрыли — автообновление больше не нужно.
            // Раньше очередь продолжала опрашивать AutoFAQ каждые N секунд в фоне.
            const queueWin = document.getElementById('AF_Queue');
            if (!queueWin || getComputedStyle(queueWin).display === 'none') {
                window.QueueModule.stopAutoRefresh();
                return;
            }
            if (state.isRendering) {
                state.renderAgain = true;
                return;
            }
            state.isRendering = true;
            const btn = document.getElementById('qg5-manual-refresh');
            if (btn) btn.disabled = true;
            if (!state.loaded) document.getElementById('qg5-data-list').innerHTML = chmafSkeletons(4, { dot: true });

            try {
                const statusToFetch = document.getElementById('qg5-status-type').value;
                const { tsFrom, tsTo } = getDates();
                const group = getSelectedGroupKey();
                const setgroupList = QUEUE_GROUPS[group].ids;

                const initialBodyContent = {
                    serviceId: "361c681b-340a-4e47-9342-c7309e27e7b5",
                    mode: "Json",
                    groupList: setgroupList,
                    tsFrom, tsTo,
                    conversationStatuses: [statusToFetch],
                    orderBy: "ts",
                    orderDirection: "Desc"
                };

                // history понимает фильтр conversationStatuses — это ТЕКУЩИЙ статус чата (проверено по ответам API).
                // Поле usedStatuses сервер игнорирует, из-за чего раньше приходили все чаты подряд.
                // «Закрытые с ботом» сервер отдаёт как просто закрытые, поэтому дополнительно отбираем по stats.usedStatuses
                const onlyBot = statusToFetch === 'ClosedByOperatorWithBot'
                    ? (it) => [].concat(it?.stats?.usedStatuses || []).includes('ClosedByOperatorWithBot') : null;
                const historyUrl = "https://skyeng.autofaq.ai/api/conversations/history";
                const fresh = statusToFetch === 'OnOperator'
                    ? await fetchQueueEnds(historyUrl, initialBodyContent, state.pageLimit)
                    : await fetchAllPages(historyUrl, initialBodyContent, state.pageLimit, onlyBot);
                if (currentStatus() !== statusToFetch || getSelectedGroupKey() !== group) return; // пока ждали, выбрали другое
                dataChts = fresh;
                state.loaded = true;
                state.error = '';
                renderChatList();
                // Флаги ответа дозагружаем после показа списка, чтобы он не ждал лишних запросов
                const [flags, names] = await Promise.all([loadAnswerFlags(dataChts), loadOperatorNames(dataChts)]);
                if (flags || names) renderChatList();
            } catch (e) {
                console.error('[Queue] Ошибка загрузки очереди:', e);
                state.error = `Не удалось обновить (${e.message || 'нет связи'})${dataChts.length ? ', показан прошлый список' : ''}`;
                renderChatList();
            } finally {
                state.isRendering = false;
                if (btn) btn.disabled = false;
                if (state.renderAgain) {
                    state.renderAgain = false;
                    queueMicrotask(() => window.QueueModule.render());
                }
            }
        },

        attachItemHandlers: () => {
            const allConvs = document.getElementsByName('prosmChat');
            for (let i = 0; i < allConvs.length; i++) {
                allConvs[i].onclick = () => {
                    const originalIdx = Number(allConvs[i].dataset.index);
                    cxOpenChat(dataChts[originalIdx]?.conversationId);
                };
            }
            const allAssignBtns = document.getElementsByName('assignToMe');
            for (let z = 0; z < allAssignBtns.length; z++) {
                allAssignBtns[z].onclick = (e) => {
                    e.stopPropagation();
                    const itemElem = allAssignBtns[z].closest('.qg5-item');
                    const originalIdx = Number(itemElem?.dataset.index);
                    window.QueueModule.takeChat(dataChts[originalIdx]?.conversationId, allAssignBtns[z]);
                };
            }
        },

        updateTimers: () => {
            const now = Date.now();
            let expired = false;
            document.querySelectorAll('#AF_Queue .qg5-timer').forEach((el) => {
                const start = Number(el.dataset.start);
                if (!Number.isFinite(start)) { el.textContent = '—'; return; }
                const sec = Math.max(0, Math.floor((now - start) / 1000));
                if (el.dataset.left) {
                    const left = AFRT_MS / 1000 - sec;
                    if (left <= 0) { expired = true; return; }
                    el.textContent = `ещё ${left} с`;
                    el.title = 'Сколько осталось до первого ответа по AFRT';
                    el.className = `cx-t qg5-timer ${left > 30 ? 'ok' : left > 15 ? 'wr' : 'bd'}`;
                    return;
                }
                const [h, m, s] = [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60];
                el.textContent = h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
                // Цвет ожидания нужен только тем, кто сейчас в очереди
                if (el.dataset.wait) el.className = `cx-t qg5-timer ${sec < 180 ? 'ok' : sec < 600 ? 'wr' : 'bd'}`;
            });
            if (expired) renderChatList(); // минута вышла — чат переходит в общий список
        },

        attachEvents: () => {
            document.getElementById('qg5-hide').onclick = () => {
                document.getElementById('AF_Queue').style.display = 'none';
                window.QueueModule.stopAutoRefresh();
            };
            document.getElementById('qg5-manual-refresh').onclick = () => this.QueueModule.render();
            document.getElementById('qg5-whoami').onclick = () => pickOperator(true);
            refreshWhoAmI();
            document.addEventListener('visibilitychange', () => {
                if (document.hidden || !state.missed || !state.refreshInterval) return;
                state.missed = false;
                window.QueueModule.render();
                window.QueueModule.startAutoRefresh();
            });

            const intervalInput = document.getElementById('qg5-interval');
            intervalInput.value = localStorage.getItem("RefreshTimerSeconds") || 10;
            intervalInput.onchange = () => {
                let val = Math.max(3, parseInt(intervalInput.value) || 10);
                intervalInput.value = val;
                localStorage.setItem("RefreshTimerSeconds", val);
                this.QueueModule.startAutoRefresh();
            };

            // Сменили статус или группу — начинаем снова с первой порции
            const restart = () => {
                state.pageLimit = PAGES_PER_PORTION;
                state.topic = null;
                state.loaded = false;
                state.error = '';
                dataChts = [];
                window.QueueModule.render();
            };
            document.getElementById('qg5-status-type').onchange = restart;
            const groups = document.getElementById('qg5-group');
            groups.onclick = (e) => {
                const button = e.target.closest('[data-v]');
                if (!button) return;
                localStorage.setItem('qg5_group', cxSegSet(groups, button.dataset.v));
                restart();
            };
            document.getElementById('qg5-topics').onclick = async (e) => {
                const chip = e.target.closest('[data-topic]');
                if (chip) {
                    state.topic = state.topic === chip.dataset.topic ? null : chip.dataset.topic;
                    renderChatList();
                } else if (e.target.closest('#qg5-read-topics')) {
                    state.readingTopics = true;
                    renderChatList();
                    try { await loadAnswerFlags(dataChts, true); } finally { state.readingTopics = false; }
                    renderChatList();
                }
            };

            document.querySelectorAll('#AF_Queue [data-badge]').forEach((btn) => {
                btn.onclick = () => {
                    const type = btn.dataset.badge;
                    const on = !state.selectedBadges.has(type);
                    if (on) state.selectedBadges.add(type); else state.selectedBadges.delete(type);
                    btn.setAttribute('aria-pressed', String(on));
                    renderChatList();
                };
            });
        },

        stopAutoRefresh: () => {
            clearInterval(state.refreshInterval);
            clearInterval(state.countdownInterval);
            state.refreshInterval = null;
            state.countdownInterval = null;
        },

        startAutoRefresh: () => {
            clearInterval(state.refreshInterval);
            clearInterval(state.countdownInterval);
            const sec = parseInt(localStorage.getItem("RefreshTimerSeconds")) || 10;
            let current = sec;
            const bar = document.getElementById('qg5-progress');
            state.countdownInterval = setInterval(() => {
                current--;
                if (current <= 0) current = sec;
                if (bar) bar.style.width = `${Math.round((1 - current / sec) * 100)}%`;
            }, 1000);
            state.refreshInterval = setInterval(() => {
                // Вкладка не на экране — не опрашиваем; обновим сразу, как вернётесь
                if (document.hidden) state.missed = true;
                else this.QueueModule.render();
            }, sec * 1000);
        },

        takeChat: async (cid, button) => {
            const notifyQ = (msg, type) => typeof createAndShowButton === 'function' && createAndShowButton(msg, type);

            if (!cid || button?.disabled || state.takingChats.has(cid)) return;
            state.takingChats.add(cid);

            // ID определяем ДО возврата чата в очередь: без него второй шаг
            // назначил бы чат «никому», и он ушёл бы в общую очередь.
            // Если автоматически не нашли — один раз выбираете себя из списка.
            const myId = await resolveMyOperatorId();
            if (!myId) {
                state.takingChats.delete(cid);
                notifyQ('ID оператора не выбран — чат не тронут', 'warning');
                return;
            }

            const assign = async (oid) => {
                const resp = await afApiFetch("https://skyeng.autofaq.ai/api/conversation/assign", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ command: "DO_ASSIGN_CONVERSATION", conversationId: cid, assignToOperatorId: oid })
                });
                if (resp && resp.ok === false) throw new Error(`HTTP ${resp.status}`);
            };
            // Свежее состояние чата; null — узнать не удалось
            const current = async () => {
                try {
                    const resp = await afApiFetch(`https://skyeng.autofaq.ai/api/conversations/${cid}`, { method: 'GET' });
                    if (resp?.ok === false) return null;
                    const conv = await resp.json();
                    return conv && 'operatorId' in conv ? conv : null;
                } catch { return null; }
            };

            if (button) { button.disabled = true; button.textContent = 'Забираю…'; }
            let returned = false;
            try {
                const before = await current();
                if (CLOSED_STATUSES.has(before?.status)) { notifyQ('Чат уже закрыт, забрать его нельзя', 'warning'); return; }
                if (before?.status === 'AssignedToOperator' && operatorIdOf(before) === myId) { notifyQ('Этот чат уже ваш', 'info'); return; }

                // Напрямую с оператора чат не перевести: сначала возвращаем его в очередь
                // (API ждёт строку "null"), затем сразу и часто пробуем назначить на себя.
                // Если его успел получить другой оператор, повторяем: раз нажали «Забрать», чат нужен вам.
                await assign("null");
                returned = true;
                let error = null;
                const pauses = [400, 500, 700, 900, 1200];
                for (const [attempt, pause] of pauses.entries()) {
                    await delayMs(pause);
                    try { await assign(myId); error = null; } catch (e) { error = e; }
                    const now = await current();
                    const owner = now && operatorIdOf(now);
                    if (owner === myId || (!now && !error)) { error = null; break; }
                    error = error || new Error(owner ? 'его успел взять другой оператор' : 'AutoFAQ не назначил чат на вас');
                    if (owner && attempt < pauses.length - 1) await assign("null");
                }
                if (error) throw error;
                notifyQ('Чат назначен вам', 'success');
            } catch (e) {
                console.error('[Queue] Не удалось забрать чат:', e);
                notifyQ(returned ? `Не получилось забрать чат: ${e.message || e}. Проверьте, у кого он сейчас` : `Не удалось забрать чат: ${e.message || e}`, 'error');
            } finally {
                state.takingChats.delete(cid);
                // Автообновление могло пересоздать список — старую кнопку не оживляем
                if (button && button.isConnected) { button.disabled = false; button.textContent = 'Забрать'; }
                window.QueueModule.render();
            }
        }
    };

    window.getQueuePress = () => {
        window.QueueModule.init();
        const win = document.getElementById('AF_Queue');
        // Реальная видимость: display === '' у открытого окна — это «видно»
        if (getComputedStyle(win).display === 'none') {
            win.style.display = 'block';
            window.QueueModule.render();
            window.QueueModule.startAutoRefresh();
        } else {
            win.style.display = 'none';
            window.QueueModule.stopAutoRefresh();
        }
    };
})();