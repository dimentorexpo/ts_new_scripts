/* ============================================================
   AF Grabber — compact edition
   Зависимости проекта: createWindow(), afApiFetch()
   Публичная функция открытия: getopenGrabberButtonPress()
   ============================================================ */

(() => {
    'use strict';

    const API = 'https://skyeng.autofaq.ai/api';
    const SERVICE_ID = '361c681b-340a-4e47-9342-c7309e27e7b5';

    // Таргеты — те же, что в «Статистике»
    const SLA_TARGET = 81;
    const AFRT_TARGET = 86;

    // Почему у чата нет AFRT (см. chmafCalcAfrt в utils.js)
    const AFRT_SKIP_REASONS = {
        'transfer-in': 'AFRT не считается: чат переведён в ТП из другой группы',
        'transfer-out': 'AFRT не считается: чат ушёл из ТП в другую группу до первого ответа',
        'not-tp': 'AFRT не считается: чат не был в группе ТП',
        'no-reply': 'AFRT не считается: оператор не ответил',
        'no-question': 'AFRT не считается: чат начал не клиент',
        'off-hours': 'AFRT не считается: чат пришёл вне рабочего времени',
        'other-operator': 'AFRT не считается: первым ответил оператор, которого нет среди выбранных',
        'bad-time': 'AFRT не посчитан: не удалось прочитать время сообщений'
    };

    const OFF_HOURS_TEXT = 'Вне раб. времени';

    const DEPARTMENTS = [
        ['Техподдержка 2-я линия crm2', '2ЛТП'],
        ['Техподдержка исход crm2', 'ТП исход'],
        ['Teachers Care crm2', 'Teachers Care'],
        ['Исходящие звонки (crm2)', 'Исходящие звонки'],
        ['Кризис менеджеры', 'Кризис менеджеры']
    ];

    const TAGS = [
        ['server_issues', 'Сервер'],
        ['untargeted', 'Нецелевой'],
        ['request_forwarded_to_tc', 'Передано TC'],
        ['request_forwarded_to_channel_qa', 'Передано QA'],
        ['request_forwarded_to_development', 'Передано разработке'],
        ['refusal_of_help', 'Отказ от помощи'],
        ['request_forwarded_to_outgoing_tp_crm2', 'Передано ТП исход'],
        ['queue', 'Очередь'],
        ['oo', 'Ошибка КЦ']
    ];

    /*
     * Полный каталог тем. Строка: ID|Название.
     * Группы используются только как заголовки списка.
     */
    const THEME_GROUPS = [
        {
            name: 'Skyeng · мобильное приложение',
            data: `
1804|Авторизация
1805|Домашка
1806|Оплата
1807|Профиль
1808|Тренажёр слов
1809|Уроки
1810|Чат`
        },
        {
            name: 'Teachers · мобильное приложение',
            data: `
1833|Авторизация
1836|Виджет расписания
1839|Чат
1835|Виджет финансов
1838|Профиль
1840|Сторис
1837|Страница расписания
1834|Страница финансов`
        },
        {
            name: 'Skysmart · приложение родителя',
            data: `
1884|Другое
1883|Материалы
1880|Предметы и баланс
1881|Профиль родителя
1879|Расписание
1882|Чат`
        },
        {
            name: 'Skypro',
            data: `
1904|Skypro App — виджет входа на урок`
        },
        {
            name: 'Разное',
            data: `
2034|Прочее
2030|Slack — проблемы со входом
69|Проблемы с телефонией`
        },
        {
            name: 'Проблемы с оплатой',
            data: `
1077|Вина школы
1658|Консультация
1661|Карта У
1662|Сбой оплаты
1660|Подписки`
        },
        {
            name: 'Проблемы с ДЗ',
            data: `
1744|Контент
1745|Оценка
1746|Словарь
1747|Упражнение`
        },
        {
            name: 'Проблемы со связью',
            data: `
1581|ОС/браузер ниже минимальных требований
1589|Консультация по работе связи
1582|Корпоративная сеть/устройство
1583|ОС/браузер
1586|ПК
1584|Гарнитура
1585|Камера
1580|Блокировка ПО
1594|Неподдерживаемый браузер
1595|Неподдерживаемое оборудование
1593|Сбой платформы
1592|Задержка камеры
1587|Интернет ниже минимума
1590|Блокировка/прерывание связи
1588|Характеристики ниже минимума
1591|Задержка звука`
        },
        {
            name: 'Проблемы ЛКП',
            data: `
1721|Группа
1714|Чат
1719|Финансы
1717|Упражнения
1712|Карта роста
1716|Настройки
1718|Перерыв
1715|Профиль
1720|Работы на проверку
1713|Расписание`
        },
        {
            name: 'Проблемы ЛКУ',
            data: `
1708|Чат
1710|Профиль
1706|Виджет прогресса
1707|История занятий/портфолио
1709|Семья
1711|Настройки
1705|Навыки
1704|Грамматика`
        },
        {
            name: 'Проблемы со входом',
            data: `
1632|Не привязаны почта/телефон
1635|Данные для входа
1634|Сброс пароля
1631|Консультация по авторизации
1633|Сбой авторизации`
        },
        {
            name: 'Проблемы с подключением',
            data: `
1624|Истекла подписка
1627|Консультация по входу на урок
1629|Нет кнопки входа
1628|Ученик не в ГУ
1625|Урок в другое время
1626|Ученик в отпуске
1630|Неактивна кнопка входа`
        },
        {
            name: 'Функционал урока',
            data: `
1772|STT
1773|TTT
1767|Вложения
1771|Демонстрация экрана
1768|Доска
2037|Заметки
1775|Отправка ДЗ на уроке
1770|Переключение материалов
1776|Аудио/видеоплеер
1769|Словарь на уроке
1774|Упражнения на уроке`
        },
        {
            name: 'Отзывы и пожелания',
            data: `
1970|Vim — контент
1971|Vim — оценка
1972|Vim — словарь
1973|Vim — упражнения
1966|ЛК — ОС родителя
1965|ЛК — перенос/отмена урока
1967|ЛК — профиль
1968|ЛК — семья
1969|ЛК — чат
1974|Skyeng App
1975|Teachers App
1979|Skypro App
1976|Приложение «Класс»
1977|Приложение «Решения»
1978|Skysmart для родителей
1980|Прочее`
        },
        {
            name: 'Тематики КЦ',
            data: `
479|Проблемы с оплатой
63|Нет видео или звука
68|Другие технические проблемы
66|ДЗ и виртуальный класс
109|Сброс
73|Отпуск ученика
107|Skyeng App — прочее
1249|Talks
2426|Запланирована связь с пользователем`
        }
    ];

    const themeNames = new Map();

    for (const group of THEME_GROUPS) {
        group.items = group.data.trim().split('\n').map(line => {
            const separator = line.indexOf('|');
            const id = line.slice(0, separator);
            const name = line.slice(separator + 1);

            themeNames.set(id, `${group.name} · ${name}`);

            return { id, name };
        });

        delete group.data;
    }

    const UNKNOWN_THEME = 'Неизвестная тематика';

    /** Название по ID. Неизвестные показываем с ID, чтобы разные темы не сливались в одну. */
    function themeTitle(topicId) {
        if (!topicId) return 'Без тематики';
        return themeNames.get(String(topicId)) ?? `${UNKNOWN_THEME} · ID ${topicId}`;
    }

    /** Строки таблицы «Тематики»: ['Темы', раздел] открывает раздел, дальше [название, ID]. */
    function addThemeRows(rows) {
        let section = '';

        for (const row of Array.isArray(rows) ? rows : []) {
            const [name, value] = row;

            if (name === 'Темы') {
                section = String(value ?? '').trim();
                continue;
            }
            if (name === 'Тэги' || name === '') {
                section = '';
                continue;
            }

            const id = String(value ?? '').trim();
            if (section && /^\d+$/.test(id) && !themeNames.has(id)) {
                themeNames.set(id, `${section} · ${String(name).trim()}`);
            }
        }
    }

    let extraThemesLoaded = false;

    /**
     * Темы, которых нет в списке выше, ищем там, откуда их ставят операторы:
     * в таблицах «Тематики» (ТП и КЦ) и в списке серверных тематик.
     * Ошибка здесь не мешает поиску: у темы просто останется ID.
     */
    async function loadExtraThemes() {
        if (extraThemesLoaded) return;
        let complete = true;

        // Таблица текущего отдела уже загружена модулем Themes.js
        if (typeof tableth !== 'undefined') addThemeRows(tableth);

        try {
            const addresses = await chrome.storage.local.get(['TP_addrth', 'KC_addrth']);

            await Promise.all(Object.values(addresses).filter(Boolean).map(async address => {
                const key = `chmafThemesCache:${address}`; // тот же кэш, что у Themes.js
                const cached = (await chrome.storage.local.get(key))[key]?.rows;

                try {
                    addThemeRows(cached?.length
                        ? cached
                        : (await fetchGasJson(address, 10_000))?.result);
                } catch (error) {
                    complete = false;
                    console.warn('[AF Grabber] Таблица тематик не загрузилась:', error);
                }
            }));
        } catch (error) {
            complete = false;
            console.warn('[AF Grabber] Адреса таблиц тематик недоступны:', error);
        }

        if (typeof loadServerThemes === 'function') {
            const rows = await Promise.race([
                loadServerThemes(),
                new Promise(resolve => setTimeout(resolve, 10_000, []))
            ]);

            if (!rows.length) complete = false;
            for (const row of rows) {
                const id = String(row?.[4] ?? '').trim();
                const name = String(row?.[3] ?? '').trim();
                if (/^\d+$/.test(id) && name && !themeNames.has(id)) {
                    themeNames.set(id, `Серверные · ${name}`);
                }
            }
        }

        extraThemesLoaded = complete; // не загрузилось — попробуем при следующем поиске
    }

    const state = {
        operators: [],
        records: [],
        columnFilters: new Map(),
        sort: { field: 'date', dir: -1 },
        busy: false,
        stop: false,            // нажали «Остановить»
        period: '',             // период загруженной таблицы, для имени CSV
        autoDate: '',           // сегодняшняя дата, которую окно поставило само
        operatorsLoadedAt: 0,
        operatorsFor: '',       // период, за который собран список операторов
        uncheckedOperators: new Set(),

        analytics: {
            group: 'theme',
            mode: 'timeline',
            view: 'chart',
            step: 2, // получасов в делении: 2 — час, 1 — 30 минут
            sort: { field: 'count', dir: -1 },
            selected: new Set(),
            initializedFor: ''
        }
    };

    const template = `
<style>
/* ============================================================
   AF Grabber — Visual Style: Corporate Graphite Dark (Queue.js style)
   ============================================================ */

#AF_Grabber .ag,
#ag-analytics,
#ag-column-popover {
    --ag-bg: #111827;
    --ag-panel: #182335;
    --ag-panel-2: #1b283c;
    --ag-border: #344258;
    --ag-border-focus: #3a4961;
    --ag-text: #edf2fb;
    --ag-muted: #a6b4cb;
    --ag-accent: #829fff;
    --ag-accent-2: #a9c0ff;
    --ag-error: #ffb0be;

    box-sizing: border-box;
    color: var(--ag-text);
    font: 12px/1.45 'Inter', 'SF Pro Display', 'Segoe UI', system-ui, -apple-system, sans-serif;
    color-scheme: dark;
}

#AF_Grabber .ag *,
#ag-analytics *,
#ag-column-popover * {
    box-sizing: border-box;
}

#AF_Grabber .ag {
    width: min(1120px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
    overflow-y: auto;
    overflow-x: hidden;
    padding: 18px !important;
    color: #edf2fb;
    background:
        radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
        #111827 !important;
    border: 1px solid #344258 !important;
    border-radius: 18px !important;
    box-shadow:
        0 26px 70px rgba(3, 9, 22, .52),
        inset 0 1px rgba(255, 255, 255, .06) !important;
    position: relative;
    z-index: var(--z-window-raised, 1000100);
}

#AF_Grabber .ag button,
#AF_Grabber .ag input,
#AF_Grabber .ag select,
#ag-analytics button,
#ag-column-popover button {
    font-family: inherit;
}

/* Кнопки в стиле Queue.js (.qg5-btn) */
#AF_Grabber .ag button,
#ag-analytics button,
#ag-column-popover button {
    min-height: 36px;
    padding: 8px 14px;
    color: #dce5f5;
    background: #1b283c;
    border: 1px solid #3c4d68;
    border-radius: 9px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: background-color .16s ease, border-color .16s ease, transform .16s ease, box-shadow .16s ease;
}

#AF_Grabber .ag button:hover:not(:disabled),
#ag-analytics button:hover:not(:disabled),
#ag-column-popover button:hover:not(:disabled) {
    color: #fff;
    background: #293b56;
    border-color: #7799e2;
    transform: translateY(-1px);
}

#AF_Grabber .ag button:disabled,
#ag-analytics button:disabled {
    opacity: .5;
    cursor: not-allowed;
    transform: none;
}

/* Основная акцентная кнопка (аналог #qg5-manual-refresh) */
#AF_Grabber .ag .ag-primary {
    color: #eef3ff !important;
    background: #4268c9 !important;
    border-color: #7293ed !important;
    box-shadow: 0 5px 15px rgba(58, 96, 205, .22) !important;
    font-weight: 600;
}

#AF_Grabber .ag .ag-primary:hover:not(:disabled) {
    background: #547ce1 !important;
    border-color: #a2b9fa !important;
    box-shadow: 0 6px 19px rgba(58, 96, 205, .3) !important;
    color: #fff !important;
    transform: translateY(-1px);
}

/* Кнопка закрытия (аналог #qg5-hide) */
#AF_Grabber [data-action="close"],
#ag-analytics [data-a-action="close"] {
    background: rgba(255, 116, 140, .08) !important;
    border-color: rgba(255, 116, 140, .3) !important;
    color: #ffb0be !important;
    padding: 8px 12px !important;
    min-height: 36px;
    border-radius: 9px;
    font-weight: 600;
}

#AF_Grabber [data-action="close"]:hover,
#ag-analytics [data-a-action="close"]:hover {
    background: rgba(255, 116, 140, .16) !important;
    border-color: rgba(255, 116, 140, .5) !important;
    color: #fff !important;
    transform: translateY(-1px);
}

/* Поля ввода (аналог .qg5-input) */
#AF_Grabber .ag input[type="date"],
#AF_Grabber .ag input[type="search"],
#AF_Grabber .ag select,
#ag-analytics input[type="search"] {
    min-height: 36px;
    height: 36px;
    color: #edf2fb;
    background: #0d1625;
    border: 1px solid #3a4961;
    border-radius: 9px;
    padding: 0 10px;
    outline: none;
    font-size: 13px;
    transition: background 0.2s, border-color 0.2s, box-shadow 0.2s;
}

#AF_Grabber .ag input[type="date"]:hover,
#AF_Grabber .ag input[type="search"]:hover,
#AF_Grabber .ag select:hover,
#ag-analytics input[type="search"]:hover {
    background: #142034;
    border-color: #657caa;
}

#AF_Grabber .ag input[type="date"]:focus,
#AF_Grabber .ag input[type="search"]:focus,
#AF_Grabber .ag select:focus,
#ag-analytics input[type="search"]:focus {
    background: #142034;
    border-color: #829fff;
    box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
}

#AF_Grabber .ag select option {
    background: #111827;
    color: #edf2fb;
}

#AF_Grabber .ag :focus-visible,
#ag-analytics :focus-visible,
#ag-column-popover :focus-visible {
    outline: 2px solid var(--ag-accent);
    outline-offset: 2px;
}

/* Шапка окна (аналог .qg5-header) */
#AF_Grabber .ag-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 14px;
    padding-bottom: 14px;
    border-bottom: 1px solid #344258;
    cursor: move;
}

#AF_Grabber .ag-title {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
}

#AF_Grabber .ag-mark {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    flex: 0 0 36px;
    border: 1px solid #364660;
    border-radius: 10px;
    background: #182335;
    color: #a9c0ff;
}

#AF_Grabber .ag-mark svg {
    width: 18px;
    height: 18px;
}

#AF_Grabber .ag-head h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: #fff;
    letter-spacing: -.01em;
}

#AF_Grabber .ag-caption {
    color: #a6b4cb;
    font-size: 11px;
}

#AF_Grabber .ag-row,
#AF_Grabber .ag-period,
#AF_Grabber .ag-result-head,
#ag-analytics .ag-analytics-head,
#ag-analytics .ag-analytics-controls {
    display: flex;
    align-items: center;
    gap: 8px;
}

#AF_Grabber .ag-controls {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 10px;
}

#AF_Grabber .ag-period {
    flex-wrap: wrap;
    gap: 8px;
}

#AF_Grabber .ag-period input[type="date"] {
    width: 135px;
    font-family: 'JetBrains Mono', 'SF Mono', monospace;
    font-size: 12px;
}

#AF_Grabber .ag-period .ag-caption {
    white-space: nowrap;
    font-weight: 600;
    color: #8e96b8;
}

#AF_Grabber .ag-theme-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: 8px;
    margin-top: 10px;
}

#AF_Grabber .ag-theme-row .ag-theme-dropdown {
    width: 100%;
    min-width: 0;
}

#AF_Grabber .ag-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 14px 0;
}

/* Блоки details / фильтры */
#AF_Grabber .ag details {
    border: 1px solid #344258;
    border-radius: 10px;
    background: #182335;
    transition: border-color .16s ease;
}

#AF_Grabber .ag details:hover {
    border-color: #435b80;
}

#AF_Grabber .ag details[open] {
    flex: 1 1 100%;
    order: 1;
    border-color: #435b80;
}

#AF_Grabber .ag summary {
    padding: 8px 12px;
    color: #b6c9f5;
    font-weight: 600;
    font-size: 12px;
    cursor: pointer;
    user-select: none;
    transition: color .15s;
}

#AF_Grabber .ag summary:hover {
    color: #fff;
}

#AF_Grabber .ag-detail-body {
    padding: 12px;
    border-top: 1px solid #344258;
    background: #0d1625;
    border-bottom-left-radius: 9px;
    border-bottom-right-radius: 9px;
}

#AF_Grabber .ag-checkgrid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    max-height: 160px;
    overflow: auto;
}

#AF_Grabber .ag-check {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 5px 8px;
    border: 1px solid transparent;
    border-radius: 7px;
    cursor: pointer;
    color: #dce5f5;
    font-size: 12px;
    transition: background-color .15s ease, border-color .15s ease;
}

#AF_Grabber .ag-check:hover {
    background: #1e2c40;
    border-color: #3b4e6d;
}

#AF_Grabber .ag-check input {
    flex: 0 0 auto;
    margin: 0;
    accent-color: #7293ed;
    width: 14px;
    height: 14px;
    cursor: pointer;
}

#AF_Grabber .ag-check span {
    overflow-wrap: anywhere;
}

#AF_Grabber .ag-filter-columns,
#AF_Grabber .ag-search-columns {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
}

#AF_Grabber .ag-search-columns {
    grid-template-columns: 1fr 1fr;
    margin-top: 10px;
}

#AF_Grabber .ag-search-columns input {
    width: 100%;
}

#AF_Grabber .ag-textmode {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin-top: 8px;
}

#AF_Grabber .ag-textmode label {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
}

#AF_Grabber .ag-filter-section {
    padding: 10px;
    border: 1px solid #344258;
    border-radius: 9px;
    background: #151e2d;
}

#AF_Grabber .ag-filter-section strong {
    display: block;
    margin-bottom: 6px;
    color: #a9c0ff;
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: .04em;
    font-weight: 700;
}

/* Статус и прогресс-бар */
#AF_Grabber .ag-status {
    min-height: 18px;
    margin: 6px 0;
    color: #a6b4cb;
    font-size: 12px;
    font-weight: 500;
}

#AF_Grabber .ag-status[data-error="true"] {
    color: #ffb0be;
}

#AF_Grabber .ag-progress {
    height: 4px;
    overflow: hidden;
    border-radius: 4px;
    background: #1e293b;
    margin: 8px 0;
    opacity: 0;
    transition: opacity .3s ease;
}

#AF_Grabber .ag-progress[data-active="true"] {
    opacity: 1;
}

#AF_Grabber .ag-progress > span {
    display: block;
    width: 0;
    height: 100%;
    background: #7293ed;
    border-radius: inherit;
    transition: width .2s ease;
}

#AF_Grabber .ag [hidden] {
    display: none !important;
}

/* Быстрый выбор периода — слитная группа кнопок */
#AF_Grabber .ag-presets {
    display: inline-flex;
}

#AF_Grabber .ag .ag-presets button,
#AF_Grabber .ag .ag-presets button:hover:not(:disabled) {
    padding: 8px 12px;
    border-radius: 0;
    margin-left: -1px;
    transform: none;
}

#AF_Grabber .ag .ag-presets button:first-child {
    margin-left: 0;
    border-radius: 9px 0 0 9px;
}

#AF_Grabber .ag .ag-presets button:last-child {
    border-radius: 0 9px 9px 0;
}

#AF_Grabber .ag-badge,
#ag-analytics .ag-badge {
    margin-left: 8px;
    padding: 1px 7px;
    border-radius: 7px;
    background: #2b4372;
    color: #dbe5ff;
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
}

/* Показатели */
#AF_Grabber .ag-metrics {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 8px;
}

#AF_Grabber .ag-metric {
    min-width: 0;
    padding: 10px 12px;
    background: #182335;
    border: 1px solid #344258;
    border-radius: 11px;
}

#AF_Grabber .ag-metric-label {
    color: #a6b4cb;
    font-size: 12px;
    font-weight: 600;
}

#AF_Grabber .ag-metric b {
    display: block;
    margin: 1px 0;
    color: #fff;
    font-size: 21px;
    line-height: 1.25;
    font-weight: 700;
    letter-spacing: -.02em;
    font-variant-numeric: tabular-nums;
}

#AF_Grabber .ag-metric[data-tone="good"] b { color: #86e0ae; }
#AF_Grabber .ag-metric[data-tone="bad"] b { color: #ff9aac; }

#AF_Grabber .ag-metric-note {
    color: #a6b4cb;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
}

/* Полоска процента; риска — таргет */
#AF_Grabber .ag-meter {
    position: relative;
    height: 4px;
    margin: 6px 0;
    border-radius: 2px;
    background: #2a3850;
}

#AF_Grabber .ag-meter > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: #7293ed;
}

#AF_Grabber .ag-metric[data-tone="good"] .ag-meter > span { background: #5cc48c; }
#AF_Grabber .ag-metric[data-tone="bad"] .ag-meter > span { background: #ef7288; }

#AF_Grabber .ag-meter > i {
    position: absolute;
    top: -3px;
    width: 2px;
    height: 10px;
    border-radius: 1px;
    background: #edf2fb;
}

#AF_Grabber .ag-result-head {
    justify-content: space-between;
    flex-wrap: wrap;
    min-height: 36px;
    margin: 12px 0 8px;
    gap: 10px;
}

/* Таблицы */
#AF_Grabber .ag-table-wrap,
#ag-analytics .ag-analytics-table {
    max-height: min(48vh, 460px);
    overflow: auto;
    border: 1px solid #344258;
    border-radius: 12px;
    background: #0d1625;
}

#AF_Grabber .ag table,
#ag-analytics table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 12px;
}

#AF_Grabber .ag th,
#ag-analytics th {
    position: sticky;
    top: 0;
    z-index: 2;
    padding: 9px 10px;
    border-bottom: 1px solid #344258;
    background: #182335;
    color: #b6c6e6;
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
}

#AF_Grabber .ag td,
#ag-analytics td {
    max-width: 230px;
    padding: 7px 10px;
    border-bottom: 1px solid #1f2b3f;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #edf2fb;
    font-variant-numeric: tabular-nums;
}

#AF_Grabber .ag tbody tr {
    cursor: pointer;
    background: #111827;
    transition: background-color .15s ease;
}

#AF_Grabber .ag tbody tr:hover td {
    background: #1e2c42;
}

#AF_Grabber .ag tbody tr:focus-visible {
    outline-offset: -2px;
}

#AF_Grabber .ag tbody tr[data-opened="true"] td {
    background: #22345a;
}

/* Заголовок столбца: клик по названию сортирует, воронка фильтрует */
#AF_Grabber .ag .ag-th {
    display: flex;
    align-items: center;
    gap: 3px;
}

#AF_Grabber .ag .ag-table-wrap th button {
    min-height: 0;
    padding: 2px 3px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: inherit;
    font-size: 12px;
    font-weight: 600;
    gap: 4px;
    transform: none;
}

#AF_Grabber .ag .ag-table-wrap th button:hover:not(:disabled) {
    background: #2a3b57;
    color: #fff;
    transform: none;
}

#AF_Grabber .ag .ag-table-wrap th .ag-filter-btn {
    padding: 4px;
    color: #7486a6;
}

#AF_Grabber .ag .ag-table-wrap th .ag-filter-btn[data-active="true"] {
    background: #4268c9;
    color: #fff;
}

#AF_Grabber .ag-filter-btn svg {
    display: block;
    width: 11px;
    height: 11px;
}

#AF_Grabber .ag .ag-dim {
    color: #7d8ca8;
}

#AF_Grabber .ag .ag-sub {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    color: #93a2bd;
    font-size: 11px;
    line-height: 1.3;
}

#AF_Grabber .ag .ag-chat-id {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: 'JetBrains Mono', 'SF Mono', monospace;
    color: #a9c0ff;
}

#AF_Grabber .ag .ag-table-wrap td .ag-copy {
    min-height: 0;
    padding: 4px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: #7486a6;
    transform: none;
}

#AF_Grabber .ag .ag-table-wrap td .ag-copy:hover:not(:disabled) {
    background: #2f4364;
    color: #fff;
    transform: none;
}

#AF_Grabber .ag .ag-table-wrap td .ag-copy[data-done="true"] {
    color: #86e0ae;
}

#AF_Grabber .ag-copy svg {
    display: block;
    width: 13px;
    height: 13px;
}

/* Значения-метки */
#AF_Grabber .ag .ag-pill {
    display: inline-block;
    min-width: 26px;
    padding: 2px 8px;
    border-radius: 6px;
    background: #22304a;
    color: #c6d3ec;
    font-weight: 600;
    text-align: center;
}

#AF_Grabber .ag .ag-pill[data-tone="good"] { background: rgba(72, 187, 128, .16); color: #8fe3b4; }
#AF_Grabber .ag .ag-pill[data-tone="warn"] { background: rgba(236, 190, 90, .16); color: #f3d38a; }
#AF_Grabber .ag .ag-pill[data-tone="bad"] { background: rgba(255, 105, 130, .16); color: #ffa9b8; }

#AF_Grabber .ag-empty,
#ag-analytics .ag-empty {
    padding: 36px 28px;
    color: var(--ag-muted);
    text-align: center;
    font-size: 13px;
}

#ag-column-popover[data-wide="true"] {
    width: min(380px, calc(100vw - 20px));
}

#ag-column-popover .ag-unknown-note {
    margin: 4px 0 0;
    color: var(--ag-muted);
}

#ag-column-popover .ag-unknown-controls {
    display: flex;
    gap: 6px;
    margin-top: 10px;
}

#ag-column-popover .ag-unknown {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid #344258;
}

#ag-column-popover .ag-unknown .ag-unknown-chat {
    display: block;
    width: 100%;
    min-height: 0;
    margin-top: 3px;
    padding: 4px 8px;
    border-color: transparent;
    border-radius: 6px;
    color: #a9c0ff;
    font: 12px/1.4 'JetBrains Mono', 'SF Mono', monospace;
    text-align: left;
    transform: none;
}

#ag-column-popover .ag-popover-search {
    width: 100%;
    min-height: 34px;
    margin-top: 8px;
    padding: 0 10px;
    border: 1px solid #3a4961;
    border-radius: 9px;
    background: #0d1625;
    color: #edf2fb;
    font: inherit;
}

#ag-column-popover label[hidden] {
    display: none;
}

#ag-column-popover .ag-popover-count {
    margin-left: auto;
    padding-left: 8px;
    color: var(--ag-muted);
    font-variant-numeric: tabular-nums;
}

/* Выпадающие списки и поповеры колонок */
#ag-column-popover {
    position: fixed;
    z-index: calc(var(--z-popover, 2147483000) + 2);
    width: min(300px, calc(100vw - 20px));
    max-height: 380px;
    overflow: auto;
    padding: 14px;
    border: 1px solid #3c4d68;
    border-radius: 14px;
    background: #111827;
    box-shadow: 0 20px 60px rgba(0, 0, 0, .6);
    color: #edf2fb;
}

#ag-column-popover[hidden],
#ag-analytics[hidden],
#ag-tooltip[hidden] {
    display: none !important;
}

#ag-column-popover .ag-popover-list {
    max-height: 240px;
    overflow: auto;
    margin-top: 8px;
}

#ag-column-popover label {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 5px 6px;
    border-radius: 6px;
    cursor: pointer;
    overflow-wrap: anywhere;
    transition: background-color .15s;
}

#ag-column-popover label:hover {
    background: #1e2c40;
}

#ag-column-popover input {
    accent-color: #7293ed;
    width: 14px;
    height: 14px;
}

/* Стили выпадающего списка тематик */
#AF_Grabber .ag .ag-theme-row .ag-theme-dropdown {
    position: relative;
    border: 0;
    background: none;
    min-width: 0;
    width: 100%;
}

#AF_Grabber .ag .ag-theme-row .ag-theme-dropdown[open] {
    flex: none;
    order: 0;
}

#AF_Grabber .ag .ag-theme-row .ag-theme-dropdown > summary {
    min-height: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    padding: 0 12px;
    background: #0d1625;
    border: 1px solid #3a4961;
    border-radius: 9px;
    color: #edf2fb;
    font-size: 13px;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

#AF_Grabber .ag .ag-theme-row .ag-theme-dropdown > summary:hover {
    background: #142034;
    border-color: #657caa;
}

#AF_Grabber .ag .ag-theme-menu {
    position: absolute;
    top: calc(100% + 5px);
    left: 0;
    z-index: 30;
    width: min(420px, calc(100vw - 45px));
    max-height: 340px;
    overflow-y: auto;
    padding: 10px;
    border: 1px solid #3c4d68;
    border-radius: 12px;
    background: #111827;
    box-shadow: 0 18px 50px rgba(0, 0, 0, .6);
}

#AF_Grabber .ag .ag-theme-group {
    padding: 8px 6px 4px;
    color: #a9c0ff;
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: .03em;
}

#AF_Grabber .ag .ag-theme-group {
    display: flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;
    user-select: none;
}

#AF_Grabber .ag .ag-theme-group:hover {
    color: #d3e0ff;
}

#AF_Grabber .ag .ag-theme-group input {
    margin: 0;
    cursor: pointer;
}

#AF_Grabber .ag .ag-theme-group:not(:first-child) {
    margin-top: 6px;
    border-top: 1px solid #344258;
}

#AF_Grabber .ag .ag-theme-menu .ag-check {
    padding: 5px 8px;
}

/* Окно аналитики */
#ag-analytics {
    position: fixed;
    top: 45px;
    left: max(12px, calc((100vw - 1040px) / 2));
    z-index: var(--z-popover, 2147483000);
    width: min(1040px, calc(100vw - 24px));
    max-height: calc(100vh - 24px);
    overflow: hidden;
    border: 1px solid #344258;
    border-radius: 18px;
    background:
        radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
        #111827;
    box-shadow:
        0 26px 70px rgba(3, 9, 22, .52),
        inset 0 1px rgba(255, 255, 255, .06);
}

#ag-analytics .ag-analytics-head {
    justify-content: space-between;
    padding: 14px 18px;
    border-bottom: 1px solid #344258;
    cursor: grab;
    touch-action: none;
}

#ag-analytics .ag-analytics-head strong {
    font-size: 15px;
    font-weight: 700;
    color: #fff;
}

#ag-analytics .ag-analytics-body {
    max-height: calc(100vh - 90px);
    overflow: auto;
    padding: 16px;
}

#ag-analytics .ag-analytics-controls {
    flex-wrap: wrap;
    margin-bottom: 12px;
    gap: 8px;
}

#AF_Grabber .ag .ag-presets button[aria-pressed="true"],
#ag-analytics button[aria-pressed="true"] {
    background: #2b4372;
    border-color: #7093e6;
    color: #fff;
}

#ag-analytics [hidden] {
    display: none !important;
}

#ag-analytics .ag-seg {
    display: inline-flex;
}

#ag-analytics .ag-seg button,
#ag-analytics .ag-seg button:hover:not(:disabled) {
    padding: 7px 12px;
    border-radius: 0;
    margin-left: -1px;
    transform: none;
}

#ag-analytics .ag-seg button:first-child {
    margin-left: 0;
    border-radius: 9px 0 0 9px;
}

#ag-analytics .ag-seg button:last-child {
    border-radius: 0 9px 9px 0;
}

#ag-analytics .ag-seg button[aria-pressed="true"] {
    position: relative;
    z-index: 1;
}

#ag-analytics .ag-export {
    margin-left: auto;
}

/* Выводы над графиком */
#ag-analytics .ag-insights {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: 8px;
}

#ag-analytics .ag-insight {
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid #344258;
    border-radius: 11px;
    background: #182335;
}

#ag-analytics .ag-insight > * {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

#ag-analytics .ag-insight span,
#ag-analytics .ag-insight small {
    color: #a6b4cb;
    font-size: 11px;
}

#ag-analytics .ag-insight b {
    margin: 2px 0;
    color: #fff;
    font-size: 15px;
}

/* Выбор категорий */
#ag-analytics .ag-picker {
    margin: 10px 0;
    border: 1px solid #344258;
    border-radius: 10px;
    background: #151e2d;
}

#ag-analytics .ag-picker summary {
    padding: 8px 12px;
    color: #b6c9f5;
    font-weight: 600;
    cursor: pointer;
    user-select: none;
}

#ag-analytics .ag-series-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 4px 12px 10px;
}

#ag-analytics .ag-series-toolbar input {
    flex: 1 1 180px;
    max-width: 280px;
}

#ag-analytics .ag-series-list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
    gap: 2px 10px;
    max-height: 190px;
    overflow: auto;
    padding: 0 12px 10px;
}

#ag-analytics .ag-series {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    padding: 4px 6px;
    border-radius: 7px;
    cursor: pointer;
}

#ag-analytics .ag-series:hover {
    background: #1e2c40;
}

#ag-analytics .ag-series input {
    flex: 0 0 auto;
    margin: 0;
    accent-color: #7293ed;
}

#ag-analytics .ag-series .ag-name {
    flex: 1 1 auto;
}

#ag-analytics .ag-series b {
    font-variant-numeric: tabular-nums;
}

#ag-analytics .ag-series .ag-only {
    min-height: 0;
    padding: 2px 6px;
    border-radius: 5px;
    background: transparent;
    color: var(--ag-muted);
    font-size: 11px;
}

#ag-analytics .ag-name {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

#ag-analytics .ag-name small {
    margin-left: 6px;
    color: #93a2bd;
    font-size: 11px;
}

/* Столбцы */
#ag-analytics .ag-graph-scroll {
    overflow-x: auto;
    border: 1px solid #344258;
    border-radius: 12px;
    background: #0d1625;
}

#ag-analytics svg {
    display: block;
    width: 100%;
    height: auto;
    font-family: inherit;
}

#ag-analytics .ag-column-hit {
    fill: transparent;
}

#ag-analytics .ag-column:hover .ag-column-hit {
    fill: rgba(130, 159, 255, .1);
}

.ag-swatch {
    display: inline-block;
    flex: 0 0 10px;
    width: 10px;
    height: 10px;
    border-radius: 3px;
}

#ag-analytics .ag-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    margin-top: 10px;
}

#ag-analytics .ag-legend > span {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
}

/* Тепловая карта */
#ag-analytics .ag-heat-wrap {
    max-height: 52vh;
    overflow: auto;
}

#ag-analytics .ag-heat th,
#ag-analytics .ag-heat td {
    padding: 2px;
    border: 0;
    text-align: center;
}

#ag-analytics .ag-heat th {
    padding: 8px 2px;
    font-size: 11px;
}

#ag-analytics .ag-heat th:first-child,
#ag-analytics .ag-heat td:first-child {
    position: sticky;
    left: 0;
    z-index: 1;
    width: 250px;
    max-width: 250px;
    padding: 2px 12px;
    background: #0d1625;
    text-align: left;
}

#ag-analytics .ag-heat th:first-child {
    z-index: 3;
    background: #182335;
}

#ag-analytics .ag-heat td > span:not(.ag-name) {
    display: grid;
    place-items: center;
    min-width: 32px;
    height: 26px;
    border-radius: 5px;
    background: #141f31;
    font-weight: 600;
}

#ag-analytics .ag-heat .ag-heat-total,
#ag-analytics .ag-heat tfoot td {
    padding: 7px 8px;
    font-weight: 700;
}

#ag-analytics .ag-heat tfoot td {
    position: sticky;
    bottom: 0;
    z-index: 2;
    background: #182335;
}

#ag-analytics .ag-heat tfoot td:first-child {
    z-index: 3;
    padding-left: 12px;
    background: #182335;
}

/* Сводка */
#ag-analytics .ag-summary td {
    max-width: 330px;
}

#ag-analytics .ag-summary th button {
    min-height: 0;
    padding: 2px 3px;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: 12px;
    transform: none;
}

#ag-analytics .ag-summary td:nth-child(2) {
    width: 210px;
}

#ag-analytics .ag-summary td b {
    display: inline-block;
    width: 38px;
}

#ag-analytics .ag-count-bar {
    display: inline-block;
    width: 140px;
    height: 8px;
    border-radius: 3px;
    background: #1b283c;
    overflow: hidden;
}

#ag-analytics .ag-count-bar i {
    display: block;
    height: 100%;
    background: #7293ed;
}

#ag-analytics td[data-tone="good"] { color: #86e0ae; }
#ag-analytics td[data-tone="bad"] { color: #ff9aac; }
#ag-analytics td[data-tone="dim"] { color: #7d8ca8; }

#ag-analytics .ag-hint {
    margin: 10px 0 0;
    color: var(--ag-muted);
    font-size: 11px;
}

#ag-tooltip strong {
    display: block;
    margin-bottom: 3px;
    font-size: 12px;
}

#ag-tooltip .ag-tip-row {
    display: flex;
    align-items: center;
    gap: 7px;
}

#ag-tooltip .ag-tip-row b {
    margin-left: auto;
    padding-left: 12px;
}

#ag-tooltip {
    position: fixed;
    z-index: calc(var(--z-popover, 2147483000) + 1);
    max-width: min(330px, calc(100vw - 20px));
    padding: 9px 12px;
    border: 1px solid #3c4d68;
    border-radius: 10px;
    background: #182335;
    box-shadow: 0 14px 40px rgba(0, 0, 0, .5);
    color: #edf2fb;
    font: 11px/1.5 'Inter', system-ui, sans-serif;
    pointer-events: none;
    white-space: pre-line;
}

/* Скроллбары в стиле Queue.js */
#AF_Grabber .ag::-webkit-scrollbar,
#AF_Grabber .ag-table-wrap::-webkit-scrollbar,
#AF_Grabber .ag-checkgrid::-webkit-scrollbar,
#AF_Grabber .ag .ag-theme-menu::-webkit-scrollbar,
#ag-column-popover::-webkit-scrollbar,
#ag-column-popover .ag-popover-list::-webkit-scrollbar,
#ag-analytics .ag-analytics-body::-webkit-scrollbar,
#ag-analytics .ag-analytics-table::-webkit-scrollbar,
#ag-analytics .ag-series-list::-webkit-scrollbar,
#ag-analytics .ag-graph-scroll::-webkit-scrollbar {
    width: 6px;
    height: 6px;
}

#AF_Grabber .ag::-webkit-scrollbar-track,
#AF_Grabber .ag-table-wrap::-webkit-scrollbar-track,
#AF_Grabber .ag-checkgrid::-webkit-scrollbar-track,
#AF_Grabber .ag .ag-theme-menu::-webkit-scrollbar-track,
#ag-column-popover::-webkit-scrollbar-track,
#ag-column-popover .ag-popover-list::-webkit-scrollbar-track,
#ag-analytics .ag-analytics-body::-webkit-scrollbar-track,
#ag-analytics .ag-analytics-table::-webkit-scrollbar-track,
#ag-analytics .ag-series-list::-webkit-scrollbar-track,
#ag-analytics .ag-graph-scroll::-webkit-scrollbar-track {
    background: transparent;
}

#AF_Grabber .ag::-webkit-scrollbar-thumb,
#AF_Grabber .ag-table-wrap::-webkit-scrollbar-thumb,
#AF_Grabber .ag-checkgrid::-webkit-scrollbar-thumb,
#AF_Grabber .ag .ag-theme-menu::-webkit-scrollbar-thumb,
#ag-column-popover::-webkit-scrollbar-thumb,
#ag-column-popover .ag-popover-list::-webkit-scrollbar-thumb,
#ag-analytics .ag-analytics-body::-webkit-scrollbar-thumb,
#ag-analytics .ag-analytics-table::-webkit-scrollbar-thumb,
#ag-analytics .ag-series-list::-webkit-scrollbar-thumb,
#ag-analytics .ag-graph-scroll::-webkit-scrollbar-thumb {
    background: #536a8e;
    border-radius: 4px;
}

#AF_Grabber .ag,
#AF_Grabber .ag-table-wrap,
#AF_Grabber .ag-checkgrid,
#AF_Grabber .ag .ag-theme-menu,
#ag-column-popover,
#ag-column-popover .ag-popover-list,
#ag-analytics .ag-analytics-body,
#ag-analytics .ag-analytics-table,
#ag-analytics .ag-series-list,
#ag-analytics .ag-graph-scroll {
    scrollbar-width: thin;
    scrollbar-color: #536a8e transparent;
}

@media (max-width: 690px) {
    #AF_Grabber .ag-controls {
        grid-template-columns: 1fr;
    }

    #AF_Grabber .ag-checkgrid,
    #AF_Grabber .ag-filter-columns {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    #ag-analytics {
        left: 12px;
        top: 12px;
    }
}

@media (max-width: 440px) {
    #AF_Grabber .ag-theme-row {
        grid-template-columns: 1fr 1fr;
    }

    #AF_Grabber .ag-theme-row .ag-theme-dropdown {
        grid-column: 1 / -1;
    }

    #AF_Grabber .ag-checkgrid,
    #AF_Grabber .ag-filter-columns,
    #AF_Grabber .ag-search-columns {
        grid-template-columns: 1fr;
    }
}

@media (prefers-reduced-motion: reduce) {
    #AF_Grabber .ag *,
    #ag-analytics * {
        transition: none !important;
    }
}
</style>

<div class="ag">
    <div class="ag-head chmaf-drag-handle">
        <div class="ag-title">
            <div class="ag-mark"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 15V9M9 15V3M15 15v-4"/></svg></div>
            <div>
                <h2>Аналитика обращений</h2>
                <div class="ag-caption">Чаты · фильтры · динамика</div>
            </div>
        </div>
        <button type="button" class="buttonHide" data-action="close" title="Закрыть" aria-label="Закрыть">✕</button>
    </div>

    <div class="ag-controls">
        <div class="ag-period">
            <span class="ag-caption">Период</span>
            <input type="date" data-id="from" aria-label="Начало периода">
            <span class="ag-caption">—</span>
            <input type="date" data-id="to" aria-label="Конец периода">
        </div>

        <div class="ag-row">
            <div class="ag-presets" data-id="presets" role="group" aria-label="Быстрый выбор периода">
                <button type="button" data-preset="today">Сегодня</button>
                <button type="button" data-preset="yesterday">Вчера</button>
                <button type="button" data-preset="week">7 дней</button>
                <button type="button" data-preset="month">Месяц</button>
            </div>
            <button type="button" data-action="previous"
                    title="Сдвинуть обе даты на день назад">← День</button>
            <button type="button" data-action="next"
                    title="Сдвинуть обе даты на день вперёд">День →</button>
        </div>
    </div>

    <div class="ag-theme-row">
        <details class="ag-theme-dropdown">
            <summary data-id="theme-label">Все тематики</summary>
            <div class="ag-theme-menu">
                <div data-id="theme-list"></div>
            </div>
        </details>
        <button type="button" class="ag-primary"
                data-action="search">Найти</button>
        <button type="button" data-action="analytics"
                disabled>Графики</button>
    </div>

    <div class="ag-filters">
        <details>
            <summary>Операторы<span class="ag-badge" data-id="badge-operators" hidden></span></summary>
            <div class="ag-detail-body">
                <button type="button" data-action="toggle-operators">
                    Выбрать всех / снять выбор
                </button>
                <div class="ag-checkgrid" data-id="operators"
                     style="margin-top:7px"></div>
            </div>
        </details>

        <details>
            <summary>Оценки и теги<span class="ag-badge" data-id="badge-marks" hidden></span></summary>
            <div class="ag-detail-body">
                <strong>Оценки</strong>
                <div class="ag-checkgrid" data-id="marks"></div>

                <strong style="display:block;margin-top:9px">Теги</strong>
                <div class="ag-checkgrid" data-id="tags"></div>
            </div>
        </details>

        <details>
            <summary>Дополнительные фильтры<span class="ag-badge" data-id="badge-extra" hidden></span></summary>
            <div class="ag-detail-body">
                <div class="ag-filter-columns">
                    <div class="ag-filter-section">
                        <strong>Приоритет</strong>
                        <div data-id="priorities"></div>
                    </div>
                    <div class="ag-filter-section">
                        <strong>Отдел</strong>
                        <div data-id="departments"></div>
                    </div>
                    <div class="ag-filter-section">
                        <strong>Тип пользователя</strong>
                        <div data-id="user-types"></div>
                    </div>
                </div>
                <div class="ag-search-columns">
                    <input type="search" data-id="comment"
                           placeholder="Поиск в комментариях: закреплен; перенос" title="Несколько вариантов — через запятую или «;»">
                    <input type="search" data-id="message"
                           placeholder="Поиск в сообщениях: закреплен; перенос" title="Несколько вариантов — через запятую или «;»">
                </div>
                <div class="ag-textmode" role="radiogroup" aria-label="Как искать по тексту">
                    <label><input type="radio" name="ag-textmode" data-id="textmode-both" checked>
                        Строго: каждое заполненное поле — в своём месте</label>
                    <label><input type="radio" name="ag-textmode" data-id="textmode-any">
                        Либо в комментарии, либо в сообщении (можно заполнить одно поле)</label>
                </div>
            </div>
        </details>
    </div>

    <div class="ag-status" data-id="status"
         role="status" aria-live="polite"></div>

    <div class="ag-progress"><span data-id="progress"></span></div>

    <div class="ag-metrics" data-id="metrics"></div>

    <div class="ag-result-head">
        <span class="ag-caption" data-id="shown"></span>
        <div class="ag-row">
            <button type="button" data-action="unknown-themes" hidden></button>
            <button type="button" data-action="reset-columns" hidden>Сбросить фильтры столбцов</button>
            <button type="button" data-action="export" disabled>Скачать CSV</button>
        </div>
    </div>

    <div class="ag-table-wrap" data-id="table">
        <div class="ag-empty">Выберите период и запустите поиск.</div>
    </div>
</div>
`;

    createWindow(
        'AF_Grabber',
        'winTopGrabber',
        'winLeftGrabber',
        template
    );

    const windowElement = document.getElementById('AF_Grabber');
    const app = windowElement?.querySelector('.ag');

    if (!windowElement || !app) {
        throw new Error('Не удалось создать окно AF_Grabber.');
    }

    const $ = id => app.querySelector(`[data-id="${id}"]`);
    const action = name => app.querySelector(`[data-action="${name}"]`);

    const analytics = document.createElement('section');
    analytics.id = 'ag-analytics';
    analytics.hidden = true;

    analytics.innerHTML = `
        <div class="ag-analytics-head">
            <div>
                <strong>Аналитика</strong>
                <div style="color:#a6b4cb;font-size:11px">
                    Когда, с чем и насколько хорошо помогаем
                </div>
            </div>
            <button type="button" class="buttonHide" data-a-action="close" title="Закрыть" aria-label="Закрыть">✕</button>
        </div>

        <div class="ag-analytics-body">
            <div class="ag-analytics-controls">
                <div class="ag-seg" role="group" aria-label="Разрез">
                    <button type="button" data-group="theme">Тематики</button>
                    <button type="button" data-group="section">Разделы</button>
                    <button type="button" data-group="country">Страны</button>
                </div>
                <div class="ag-seg" role="group" aria-label="Что показать">
                    <button type="button" data-mode="timeline">По часам</button>
                    <button type="button" data-mode="days">По дням</button>
                    <button type="button" data-mode="summary">Сводка</button>
                </div>
                <div class="ag-seg" role="group" aria-label="Вид" data-a-id="views">
                    <button type="button" data-view="chart">Столбцы</button>
                    <button type="button" data-view="heat">Карта</button>
                    <button type="button" data-view="table">Таблица</button>
                </div>
                <div class="ag-seg" role="group" aria-label="Шаг" data-a-id="steps">
                    <button type="button" data-step="2">1 час</button>
                    <button type="button" data-step="1">30 мин</button>
                </div>
                <button type="button" class="ag-export" data-a-action="export">Скачать CSV</button>
            </div>

            <div class="ag-insights" data-a-id="insights"></div>

            <details class="ag-picker">
                <summary>Категории<span class="ag-badge" data-a-id="selected-count"></span></summary>
                <div class="ag-series-toolbar">
                    <input type="search" data-a-id="series-search"
                           placeholder="Найти категорию" aria-label="Найти категорию">
                    <button type="button" data-a-action="top"
                            title="Оставить 8 самых частых категорий">Топ-8</button>
                    <button type="button" data-a-action="select-all">Выбрать всё</button>
                    <button type="button" data-a-action="clear">Снять всё</button>
                </div>
                <div class="ag-series-list" data-a-id="series"></div>
            </details>

            <div data-a-id="content"></div>
        </div>
    `;

    document.body.appendChild(analytics);

    const popover = document.createElement('div');
    popover.id = 'ag-column-popover';
    popover.hidden = true;
    document.body.appendChild(popover);

    const tooltip = document.createElement('div');
    tooltip.id = 'ag-tooltip';
    tooltip.hidden = true;
    document.body.appendChild(tooltip);

    const a$ = id => analytics.querySelector(`[data-a-id="${id}"]`);

    const COLUMNS = [
        ['date', 'Дата'],
        ['operator', 'Оператор'],
        ['id', 'Chat ID'],
        ['csat', 'CSAT'],
        ['theme', 'Тематика'],
        ['sla', 'SLA'],
        ['country', 'Страна'],
        ['afrt', 'AFRT'],
        ['queue', 'Очередь'],
        ['autoClose', 'Автозакрытие'],
        ['userType', 'Тип пользователя'],
        ['department', 'Отдел'],
        ['text', 'Комментарий / сообщение']
    ];

    // Всё, что не ученик, преподаватель или родитель (в том числе пустой тип), — «Остальные»
    const USER_TYPE_NAMES = { student: 'Ученик', teacher: 'Преподаватель', parent: 'Родитель' };

    const CHART_COLORS = [
        '#829fff',
        '#f0a35e',
        '#5fd0b5',
        '#e58bb8',
        '#e6cf6a',
        '#7cc4f2',
        '#e8766d',
        '#a98bf0'
    ];
    const CHART_COLOR_REST = '#53627c';

    /**
     * Цвет закреплён за категорией по её месту в общем списке и не меняется,
     * когда другие линии включают и выключают. Восемь цветов — самым частым,
     * остальные серые; если выбрано не больше восьми линий, цветные все.
     */
    function chartColors(groups, names) {
        const colors = new Map();
        const chosen = new Set(names);

        groups.forEach((group, index) => {
            if (chosen.has(group.name) && index < CHART_COLORS.length) {
                colors.set(group.name, CHART_COLORS[index]);
            }
        });

        const free = names.length <= CHART_COLORS.length
            ? CHART_COLORS.filter(color => ![...colors.values()].includes(color))
            : [];

        for (const name of names) {
            if (!colors.has(name)) {
                colors.set(name, free.shift() ?? CHART_COLOR_REST);
            }
        }

        return colors;
    }

    function checkbox(value, label, name, checked = false) {
        const wrapper = document.createElement('label');
        wrapper.className = 'ag-check';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.name = name;
        input.value = String(value);
        input.checked = checked;

        const text = document.createElement('span');
        text.textContent = label;

        wrapper.append(input, text);
        return wrapper;
    }

    function setOptions(container, name, entries) {
        container.replaceChildren(
            ...entries.map(([value, label]) =>
                checkbox(value, label, name, value === 'Any')
            )
        );
    }

    function selected(container) {
        return [
            ...container.querySelectorAll('input:checked')
        ].map(input => input.value);
    }

    function selectedOrAny(container) {
        const values = selected(container);
        return values.length ? values : ['Any'];
    }

    function setStatus(text, error = false) {
        $('status').textContent = text;
        $('status').dataset.error = String(error);
    }

    function setProgress(percent) {
        $('progress').style.width =
            `${Math.max(0, Math.min(100, percent))}%`;
    }

    // Общий разбор дат AutoFAQ — в utils.js
    const parseAfTs = chmafParseTs;

    function formatMoscowDate(date = new Date()) {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Moscow',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(date);

        const part = type =>
            parts.find(item => item.type === type)?.value;

        return `${part('year')}-${part('month')}-${part('day')}`;
    }

    function shiftDate(value, amount) {
        const date = new Date(`${value}T12:00:00Z`);

        if (!Number.isFinite(date.getTime())) {
            return value;
        }

        date.setUTCDate(date.getUTCDate() + amount);
        return date.toISOString().slice(0, 10);
    }

    function dateRange() {
        const from = $('from').value;
        const to = $('to').value;

        if (!/^\d{4}-\d{2}-\d{2}$/.test(from) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
            from > to) {
            throw new Error('Проверьте даты начала и конца периода.');
        }

        const start = new Date(`${from}T00:00:00+03:00`);
        const end = new Date(`${to}T00:00:00+03:00`);

        if (!Number.isFinite(start.getTime()) ||
            !Number.isFinite(end.getTime())) {
            throw new Error('Не удалось прочитать выбранные даты.');
        }

        end.setUTCDate(end.getUTCDate() + 1);
        end.setUTCMilliseconds(end.getUTCMilliseconds() - 1);

        return {
            from: start.toISOString(),
            to: end.toISOString()
        };
    }

    function formatMoscow(timestamp) {
        return new Intl.DateTimeFormat('ru-RU', {
            timeZone: 'Europe/Moscow',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }).format(timestamp);
    }

    function timeSlot(timestamp) {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Moscow',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23'
        }).formatToParts(timestamp);

        const value = type =>
            Number(parts.find(item => item.type === type)?.value);

        const hour = value('hour');
        const minute = value('minute');

        return Number.isFinite(hour) && Number.isFinite(minute)
            ? hour * 2 + (minute >= 30 ? 1 : 0)
            : null;
    }

    async function apiJson(url, options) {
        const response = await afApiFetch(url, options);

        if (!response?.ok) {
            throw new Error(
                `API вернул HTTP ${response?.status ?? 'unknown'}`
            );
        }

        return response.json();
    }

    function initialize() {
        const themeList = $('theme-list');

        themeList.append(
            checkbox('parseallthemes', 'Все тематики', 'theme', true),
            checkbox('parsenothemes', 'Без тематики', 'theme')
        );

        THEME_GROUPS.forEach((group, index) => {
            // Заголовок группы — чекбокс «выбрать все подтемы группы».
            // name="theme-group", чтобы не попадать в selected(theme-list).
            const heading = document.createElement('label');
            heading.className = 'ag-theme-group';
            heading.title = 'Выбрать / снять все подтемы группы';

            const groupInput = document.createElement('input');
            groupInput.type = 'checkbox';
            groupInput.name = 'theme-group';
            groupInput.dataset.group = String(index);

            const groupText = document.createElement('span');
            groupText.textContent = group.name;

            heading.append(groupInput, groupText);
            themeList.appendChild(heading);

            for (const item of group.items) {
                const row = checkbox(item.id, item.name, 'theme');
                row.querySelector('input').dataset.group = String(index);
                themeList.appendChild(row);
            }
        });

        $('marks').replaceChildren(
            ...[
                ['5', '5 · Отлично'],
                ['4', '4 · Хорошо'],
                ['3', '3 · Нейтрально'],
                ['2', '2 · Плохо'],
                ['1', '1 · Очень плохо'],
                ['none', 'Без оценки']
            ].map(([value, label]) =>
                checkbox(value, label, 'mark', true)
            )
        );

        $('tags').replaceChildren(
            ...TAGS.map(([value, label]) =>
                checkbox(value, label, 'tag')
            )
        );

        setOptions($('priorities'), 'priority', [
            ['Any', 'Любой'],
            ['Низкий', 'Низкий'],
            ['Высокий', 'Высокий'],
            ['Критический', 'Критический']
        ]);

        setOptions($('departments'), 'department', [
            ['Any', 'Любой'],
            ...DEPARTMENTS
        ]);

        setOptions($('user-types'), 'user-type', [
            ['Any', 'Любой'],
            ['student', 'Ученик'],
            ['parent', 'Родитель'],
            ['teacher', 'Преподаватель'],
            ['null', 'Остальные']
        ]);

        const today = formatMoscowDate();
        $('from').value = today;
        $('to').value = today;
        state.autoDate = today;
    }

    const periodKey = () => `${$('from').value}_${$('to').value}`;

    /** Во время поиска та же кнопка его останавливает. */
    function syncSearchButton() {
        const button = action('search');
        button.textContent = !state.busy ? 'Найти' : state.stop ? 'Останавливаем…' : 'Остановить';
        button.disabled = state.busy ? state.stop : !state.operators.length;
    }

    /** Операторы из отчёта за период: там есть и те, кого сегодня нет в смене. */
    async function loadPeriodOperators() {
        const { from, to } = dateRange();
        const data = await apiJson(`${API}/reason8/reports/operatorActivityTable?dateFrom=${from}&dateTo=${to}`);
        const rows = data?.rows ?? data?.data?.rows ?? data?.result?.rows ?? [];
        return rows.map(row => ({ id: row.operatorId ?? row.id, fullName: row.operator }));
    }

    let operatorsRun = 0;

    async function loadOperators(quiet = false) {
        const run = ++operatorsRun;
        const period = periodKey();

        // Сохраняем выбор: при обновлении списка снятые галочки остаются снятыми
        for (const input of $('operators').querySelectorAll('input')) {
            if (input.checked) state.uncheckedOperators.delete(input.value);
            else state.uncheckedOperators.add(input.value);
        }

        $('operators').textContent = 'Загрузка…';
        state.operators = [];
        syncSearchButton();

        try {
            const [current, report] = await Promise.allSettled([
                apiJson(`${API}/operators/statistic/currentState`),
                loadPeriodOperators()
            ]);
            if (run !== operatorsRun) return; // период сменили ещё раз
            if (current.status === 'rejected') throw current.reason;
            const data = current.value;

            const entries = data?.onOperator ?? [];
            const TARGET_GROUP_ID = 'c7bbb211-a217-4ed3-8112-98728dc382d8';
            // Проверяем, что имя начинается строго с "ТП-" или "ТП ОС-" (без учета регистра)
            const PREFIX_REGEX = /^(?:ТП-|ТП ОС-)/i;

            // Подробный разбор фильтрации — только в режиме отладки
            const debug = (() => { try { return localStorage.getItem('chmafDebug') === '1'; } catch { return false; } })();
            if (debug) {
                console.group('🔍 [AF Grabber] Анализ операторов и фильтрация');
                console.log(`Всего записей в ответе API: ${entries.length}`);
            }

            const tableLog = [];
            const unique = new Map();

            for (const entry of entries) {
                const operator = entry.operator;
                const name = String(operator?.fullName ?? '').trim();
                const id = operator?.id ? String(operator.id) : null;
                const groupId = entry.groupId;

                const matchGroup = groupId === TARGET_GROUP_ID;
                const matchPrefix = PREFIX_REGEX.test(name);
                const isPassed = matchGroup && matchPrefix && Boolean(id);

                // Собираем данные для наглядной таблицы в консоли
                let rejectReason = 'OK';
                if (!matchGroup) rejectReason = 'Чужой groupId';
                else if (!matchPrefix) rejectReason = 'Нет префикса ТП- / ТП ОС- (Sales/Prem/без префикса)';
                else if (!id) rejectReason = 'Нет ID';

                tableLog.push({
                    'Имя': name || '—',
                    'groupId': groupId || '—',
                    'Статус': isPassed ? '✅ Прошел' : '❌ Отсеян',
                    'Причина отсева': rejectReason
                });

                if (!isPassed) {
                    continue;
                }

                unique.set(id, {
                    id,
                    name
                });
            }

            // Группы в отчёте нет, отбираем по имени
            for (const { id, fullName } of report.value ?? []) {
                const name = String(fullName ?? '').trim();
                if (id && PREFIX_REGEX.test(name) && !unique.has(String(id))) unique.set(String(id), { id: String(id), name });
            }

            state.operators = [...unique.values()].sort(
                (a, b) => a.name.localeCompare(b.name, 'ru')
            );
            state.operatorsLoadedAt = Date.now();
            state.operatorsFor = period;

            if (debug) {
                console.table(tableLog);
                console.log(`✅ Итого допущено операторов: ${state.operators.length}`, state.operators);
                console.groupEnd();
            }

            $('operators').replaceChildren(
                ...state.operators.map(operator =>
                    checkbox(
                        operator.id,
                        operator.name,
                        'operator',
                        !state.uncheckedOperators.has(operator.id)
                    )
                )
            );

            if (!state.operators.length) {
                $('operators').textContent =
                    'Операторы в выбранных группах не найдены.';
                setStatus('Операторы не найдены.', true);
                return;
            }

            updateBadges();
            syncSearchButton();
            if (report.status === 'rejected') {
                console.warn('[AF Grabber] Отчёт за период:', report.reason);
                setStatus('Отчёт за период не загрузился: в списке только те, кто есть в AutoFAQ сейчас.', true);
            } else if (!quiet) {
                setStatus(`Доступно операторов: ${state.operators.length}.`);
            }
        } catch (error) {
            if (run !== operatorsRun) return;

            console.error('Загрузка операторов:', error);
            $('operators').textContent =
                'Не удалось загрузить операторов.';
            setStatus(
                'Не удалось загрузить операторов. Повторно откройте окно.',
                true
            );
        }
    }

    /** Период изменился — и состав операторов тоже. Во время поиска ждём его конца. */
    function periodChanged() {
        syncPresets();
        if (state.busy || state.operatorsFor === periodKey()) return;
        try { dateRange(); } catch { return; } // дату ещё вводят
        loadOperators();
    }

    /** Текст, каким его видят в чате: без тегов и неразрывных пробелов. */
    const decoder = document.createElement('textarea');
    function plainText(html) {
        const text = String(html ?? '')
            .replace(/<(?:br|\/?(?:p|div|li|ul|ol|tr|td|h[1-6]|blockquote))\b[^>]*>/gi, ' ')
            .replace(/<\/?[a-z][^>]*>/gi, '');
        if (text.includes('&')) decoder.innerHTML = text.replace(/</g, '&lt;');
        return (text.includes('&') ? decoder.value : text).replace(/\s+/g, ' ').trim();
    }

    const searchText = value => plainText(value).toLocaleLowerCase('ru');
    // Несколько вариантов через запятую или «;»: чат подходит, если найден любой из них
    const searchQueries = value => value.split(/[,;]/)
        .map(part => part.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru'))
        .filter(Boolean);
    const hasAnyText = (message, queries) => {
        const text = searchText(message.txt);
        return queries.some(query => text.includes(query));
    };

    function readFilters() {
        return {
            themes: new Set(selectedThemes()),
            marks: new Set(selected($('marks'))),
            tags: new Set(selected($('tags'))),
            priorities: selectedOrAny($('priorities')),
            departments: selectedOrAny($('departments')),
            userTypes: selectedOrAny($('user-types')),
            comment: searchQueries($('comment').value),
            message: searchQueries($('message').value),
            textAnywhere: $('textmode-any').checked,
            // Сняты ли какие-то оценки (по умолчанию выбраны все 6 вариантов)
            marksNarrowed: selected($('marks')).length < $('marks').querySelectorAll('input').length
        };
    }

    /**
     * Фильтры, которые нельзя проверить у переведённого чата (оценка, комментарий
     * оператора, критичность, отдел, текст, теги, тип пользователя). Если хоть один
     * задан, переведённые чаты в выборку не попадают: раньше они показывались
     * при любых фильтрах и «засоряли» результат строками без оценки.
     */
    function hasNarrowingFilters(filters) {
        return filters.marksNarrowed ||
            filters.comment.length > 0 ||
            filters.message.length > 0 ||
            filters.tags.size > 0 ||
            !filters.priorities.includes('Any') ||
            !filters.departments.includes('Any') ||
            !filters.userTypes.includes('Any');
    }

    function parseRate(item) {
        const raw = item?.stats?.rate?.rate;

        if (raw === null || raw === undefined || raw === '') {
            return null;
        }

        const value = Number(raw);
        return Number.isFinite(value) ? value : null;
    }

    async function loadHistory(operator, range, filters) {
        const chats = [];
        const limit = 100;
        const maxPages = 500;

        for (let page = 1; page <= maxPages && !state.stop; page++) {
            const body = {
                serviceId: SERVICE_ID,
                mode: 'Json',
                participatingOperatorsIds: [operator.id],
                tsFrom: range.from,
                tsTo: range.to,
                orderBy: 'ts',
                orderDirection: 'Asc',
                page,
                limit
            };

            const data = await apiJson(
                `${API}/conversations/history`,
                {
                    method: 'POST',
                    headers: {
                        'content-type': 'application/json'
                    },
                    body: JSON.stringify(body)
                }
            );

            const items = Array.isArray(data?.items)
                ? data.items
                : [];

            for (const item of items) {
                if (!item.conversationId) {
                    continue;
                }

                // Чат закреплён за этим оператором: закрыт им или ещё у него в работе
                const isClosedByOperator = String(item.operatorId) === operator.id;
                const rate = parseRate(item);
                const rateKey = rate === null
                    ? 'none'
                    : String(rate);

                // Если чат закрыт нашим оператором — проверяем фильтр оценок.
                // Если чат переведен — берем его всегда для проверки AFRT (оценку все равно скроем).
                if (isClosedByOperator && !filters.marks.has(rateKey)) {
                    continue;
                }

                const duration = Number(item.stats?.conversationDuration);

                chats.push({
                    id: String(item.conversationId),
                    operator: operator.name,
                    rate: isClosedByOperator ? rate : null,
                    isClosedByOperator,
                    open: !chmafIsClosedChat(item),
                    // Длительность из истории — та же, по которой считает «Статистика»
                    duration: Number.isFinite(duration) ? duration : null
                });
            }

            const total = Number(data?.total);

            if (items.length < limit ||
                (Number.isFinite(total) &&
                    page * limit >= total)) {
                break;
            }

            if (page === maxPages) {
                console.warn(
                    `Достигнут лимит страниц истории: ${operator.name}`
                );
            }
        }

        return chats;
    }

    function parseTags(raw) {
        if (Array.isArray(raw)) {
            return raw.map(String);
        }

        if (typeof raw !== 'string' || !raw.trim()) {
            return [];
        }

        try {
            const parsed = JSON.parse(raw);

            if (Array.isArray(parsed)) {
                return parsed.map(String);
            }
        } catch {
            // Обычный список тегов через запятую.
        }

        return raw
            .split(',')
            .map(tag => tag.trim())
            .filter(Boolean);
    }

    function themeMatches(topicId, selectedThemes) {
        if (selectedThemes.has('parseallthemes')) {
            return true;
        }

        if (!topicId && selectedThemes.has('parsenothemes')) {
            return true;
        }

        return topicId != null &&
            selectedThemes.has(String(topicId));
    }

    function commentHasAny(text, values, prefix) {
        return values.includes('Any') ||
            values.some(value =>
                text.includes(
                    `${prefix}${value.toLocaleLowerCase('ru')}`
                )
            );
    }

    function extractComment(text) {
        const match = String(text ?? '').match(
            /комментарий:\s*([\s\S]*)/i
        );

        if (!match) return '';

        return match[1]
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]*>/g, '')
            .replace(/&nbsp;/g, ' ')
            .trim();
    }

    function isQueueAutoReply(msg) {
        if (!msg) return false;
        const txt = String(msg.txt ?? msg.text ?? '').toLowerCase();
        const hasApology = txt.includes('приносим извинения за ожидание');
        const hasBusy = txt.includes('специалисты заняты') || txt.includes('в первую очередь');

        if (msg.tpe === 'AnswerSystem' && (hasApology || hasBusy)) {
            return true;
        }
        return hasApology && hasBusy;
    }

    function calculateAFRT(messages, operatorIds) {
        // Правило общее со «Статистикой»: переведённые до первого ответа чаты не считаются никому
        const { afrt, seconds, reason, operatorId } = chmafCalcAfrt(messages);

        // AFRT идёт тому, кто ответил первым. Его не выбирали — чужое опоздание или успех не приписываем
        if (afrt !== null && operatorIds && !operatorIds.has(operatorId)) {
            return { afrt: null, seconds, reason: 'other-operator', queue: false };
        }

        if (afrt === null) {
            return { afrt, seconds, reason, queue: false };
        }

        let queue = false;

        // «Очередь» проверяется и может быть выставлена только при AFRT == 0
        if (afrt === 0) {
            let queueMsgIndex = -1;

            // Ищем автоотбивку очереди (начиная с первых сообщений)
            for (let i = messages.length - 1; i >= 0; i--) {
                if (isQueueAutoReply(messages[i])) {
                    queueMsgIndex = i;
                    break;
                }
            }

            if (queueMsgIndex !== -1) {
                const queueTime = parseAfTs(messages[queueMsgIndex].ts);

                let assignMsg = null;
                let firstOperatorMsg = null;

                // Двигаемся хронологически вперед от момента автоотбивки (индекс уменьшается)
                for (let i = queueMsgIndex - 1; i >= 0; i--) {
                    const m = messages[i];
                    if (
                        !assignMsg &&
                        m.eventTpe === 'AssignToOperator' &&
                        m.payload?.oid &&
                        m.payload.oid !== 'null'
                    ) {
                        assignMsg = m;
                    }
                    if (
                        !firstOperatorMsg &&
                        chmafIsOperatorAnswer(m)
                    ) {
                        firstOperatorMsg = m;
                    }
                    if (assignMsg && firstOperatorMsg) {
                        break;
                    }
                }

                // Приоритет — время назначения на оператора, запасной вариант — первый ответ оператора
                const targetAssign = assignMsg ?? firstOperatorMsg;

                if (targetAssign) {
                    const assignTime = parseAfTs(targetAssign.ts);
                    if (Number.isFinite(queueTime) && Number.isFinite(assignTime)) {
                        const diffSec = (assignTime - queueTime) / 1000;
                        if (diffSec > 60) {
                            queue = true;
                        }
                    }
                }
            }
        }

        return { afrt, seconds, reason, queue };
    }

    /*
     * Автозакрытие чата:
     *  - 'inactivity' — CloseConversation с payload.src === 'inactivity_timer'
     *  - 'pause'      — CloseConversation с payload.src === 'pause' (после отложенного)
     */
    function detectAutoClose(messages) {
        const src = chmafAutoCloseSrc(messages);
        return src === 'inactivity_timer' ? 'inactivity' : src || null;
    }

    async function loadChat(chat, filters) {
        const data = await apiJson(
            `${API}/conversations/${encodeURIComponent(chat.id)}`
        );

        const messages = Array.isArray(data.messages)
            ? data.messages
            : [];

        const {
            afrt,
            queue,
            seconds: afrtSeconds,
            reason: afrtReason
        } = calculateAFRT(messages, filters.operatorIds);
        const autoClose = chat.open ? null : detectAutoClose(messages);

        // Если чат был переведен (закрыт не этим оператором):
        if (!chat.isClosedByOperator) {
            // Если в нем нет AFRT — он нам вообще не нужен
            if (afrt === null) {
                return null;
            }

            if (hasNarrowingFilters(filters)) {
                return null;
            }

            const topicId = data.payload?.topicId?.value;

            // Тематику у переведённого чата проверить можно — проверяем
            if (!themeMatches(topicId, filters.themes)) {
                return null;
            }
            const timestamp = parseAfTs(data.tsCreate);

            // Возвращаем запись ТОЛЬКО с данными для AFRT (CSAT, SLA и текст обнулены)
            return {
                id: String(data.id ?? chat.id),
                timestamp: Number.isFinite(timestamp) ? timestamp : null,
                slot: Number.isFinite(timestamp) ? timeSlot(timestamp) : null,
                date: Number.isFinite(timestamp) ? formatMoscow(timestamp) : '—',
                operator: chat.operator,
                csat: null,
                topicId: topicId ? String(topicId) : null,
                theme: themeTitle(topicId),
                sla: null,
                afrt,
                afrtSeconds,
                afrtReason,
                closed: false,
                queue,
                autoClose,
                country: String(data.channelUser?.payload?.country ?? '—'),
                department: '—',
                userType: String(data.channelUser?.payload?.userType ?? 'null'),
                tags: [],
                text: ''
            };
        }

        // --- Стандартная логика для чатов, закрытых самим оператором ---
        const topicId = data.payload?.topicId?.value;

        if (!themeMatches(topicId, filters.themes)) {
            return null;
        }

        const comments = messages.filter(
            message => message.tpe === 'OperatorComment'
        );

        const allCommentText = comments
            .map(message => searchText(message.txt))
            .join('\n');

        if (!commentHasAny(
            allCommentText,
            filters.priorities,
            'критичность: '
        )) {
            return null;
        }

        if (!commentHasAny(
            allCommentText,
            filters.departments,
            'категория: '
        )) {
            return null;
        }

        const rawUserType =
            data.channelUser?.payload?.userType;

        const userType =
            rawUserType === null ||
                rawUserType === undefined ||
                rawUserType === ''
                ? 'null'
                : String(rawUserType);

        if (!filters.userTypes.includes('Any') &&
            !filters.userTypes.includes(userType) &&
            // «Остальные» — и пустой тип, и любой незнакомый
            !(filters.userTypes.includes('null') && !USER_TYPE_NAMES[userType])) {
            return null;
        }

        // «Либо — либо»: заполненное одно поле ищется и в комментариях, и в сообщениях
        const anywhere = filters.textAnywhere;
        const commentQueries = anywhere && !filters.comment.length ? filters.message : filters.comment;
        const messageQueries = anywhere && !filters.message.length ? filters.comment : filters.message;

        const matchedComment = commentQueries.length
            ? comments.find(message => hasAnyText(message, commentQueries))
            : null;

        const userMessages = messages.filter(message =>
            message.tpe === 'Question' || chmafIsOperatorAnswer(message)
        );

        const matchedMessage = messageQueries.length
            ? userMessages.find(message => hasAnyText(message, messageQueries))
            : null;

        const textMissed = anywhere
            ? (commentQueries.length || messageQueries.length) && !matchedComment && !matchedMessage
            : (commentQueries.length && !matchedComment) || (messageQueries.length && !matchedMessage);

        if (textMissed) {
            return null;
        }

        const tags = parseTags(data.payload?.tags?.value);

        if (filters.tags.size &&
            !tags.some(tag => filters.tags.has(tag))) {
            return null;
        }

        const department = DEPARTMENTS.find(
            ([fullName]) =>
                allCommentText.includes(
                    `категория: ${fullName.toLocaleLowerCase('ru')}`
                )
        )?.[1] ?? '—';

        const commentBlock = comments.find(message =>
            /критичность:|категория:/i.test(
                String(message.txt ?? '')
            )
        );

        const text = [
            extractComment(
                commentBlock?.txt ??
                matchedComment?.txt ??
                ''
            ),
            matchedMessage
                ? plainText(matchedMessage.txt)
                : ''
        ].filter(Boolean).join('\n\n');

        const timestamp = parseAfTs(data.tsCreate);
        const modified = parseAfTs(data.tsMod);

        // SLA считаем по длительности разговора из истории (как в «Статистике»).
        // tsMod — время ПОСЛЕДНЕГО изменения чата: оно сдвигается, когда после
        // закрытия приходит оценка или меняются теги, и SLA ложно становился «Нет».
        // tsMod остаётся запасным вариантом, если длительности в истории нет.
        // У открытого чата SLA закрытия ещё нет.
        const duration = chat.open
            ? null
            : chat.duration !== null && chat.duration !== undefined
            ? chat.duration
            : data.tsMod != null &&
                Number.isFinite(timestamp) &&
                Number.isFinite(modified) &&
                modified >= timestamp
                ? modified - timestamp
                : null;

        const slaOffHours = duration !== null && chmafIsOffHoursChat(data);

        return {
            id: String(data.id ?? chat.id),
            timestamp: Number.isFinite(timestamp)
                ? timestamp
                : null,
            slot: Number.isFinite(timestamp)
                ? timeSlot(timestamp)
                : null,
            date: Number.isFinite(timestamp)
                ? formatMoscow(timestamp)
                : '—',
            operator: chat.operator,
            // Оценка и SLA — только по закрытым чатам, как в «Статистике»
            csat: chat.open ? null : chat.rate,
            topicId: topicId ? String(topicId) : null,
            theme: themeTitle(topicId),
            sla: chat.open || duration === null || slaOffHours
                ? null
                : duration <= 25 * 60 * 1000,
            afrt,
            afrtSeconds,
            afrtReason,
            slaOffHours,
            closed: !chat.open,
            queue,
            autoClose,
            country: String(
                data.channelUser?.payload?.country ?? '—'
            ),
            department,
            userType,
            tags,
            text
        };
    }

    async function parallel(items, concurrency, handler, onProgress) {
        let cursor = 0;
        let completed = 0;

        async function worker() {
            while (cursor < items.length && !state.stop) {
                const item = items[cursor++];

                try {
                    await handler(item);
                } finally {
                    completed++;
                    onProgress(completed, items.length);
                }
            }
        }

        await Promise.all(
            Array.from(
                {
                    length: Math.min(concurrency, items.length)
                },
                () => worker()
            )
        );
    }

    function cellValue(record, field) {
        if (field === 'csat') {
            return record.csat ?? '—';
        }

        if (field === 'afrt') {
            return record.afrt === null || record.afrt === undefined
                ? record.afrtReason === 'off-hours' ? OFF_HOURS_TEXT : '—'
                : record.afrt;
        }

        if (field === 'queue') {
            return record.queue ? 'Очередь' : '—';
        }

        if (field === 'autoClose') {
            if (record.autoClose === 'inactivity') return 'Неактивность';
            if (record.autoClose === 'pause') return 'После отложенного';
            return '—';
        }

        if (field === 'sla') {
            return record.sla === null
                ? record.slaOffHours ? OFF_HOURS_TEXT : '—'
                : record.sla
                    ? 'Да'
                    : 'Нет';
        }

        if (field === 'userType') {
            return USER_TYPE_NAMES[record.userType] ?? 'Остальные';
        }

        return record[field] ?? '—';
    }

    const AFRT_LABELS = {
        0: '0 · дольше 60 с',
        1: '1 · за 60 с'
    };

    function visibleRecords() {
        return state.records.filter(record => {
            for (const [field, accepted] of state.columnFilters) {
                if (!accepted.has(
                    String(cellValue(record, field))
                )) {
                    return false;
                }
            }

            return true;
        });
    }

    /** Значение для сортировки; null (нет данных) всегда уходит в конец. */
    function sortValue(record, field) {
        if (field === 'date') return record.timestamp;
        if (field === 'csat') return record.csat;
        if (field === 'afrt') return record.afrt === null ? null : record.afrtSeconds;
        if (field === 'sla') return record.sla === null ? null : Number(record.sla);

        const value = String(cellValue(record, field));
        return value === '—' || value === '' ? null : value;
    }

    function sortRecords(records) {
        const { field, dir } = state.sort;

        return [...records].sort((first, second) => {
            const a = sortValue(first, field);
            const b = sortValue(second, field);

            if (a === null || b === null) {
                return (a === null) - (b === null);
            }

            return dir * (typeof a === 'number'
                ? a - b
                : a.localeCompare(b, 'ru', { numeric: true }));
        });
    }

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function renderMetrics(records) {
        const share = (list, test) => list.length
            ? list.filter(test).length / list.length * 100
            : null;
        const percent = value => value === null ? '—' : `${value.toFixed(1)}%`;

        const rated = records.filter(record => record.csat !== null);
        const knownSla = records.filter(record => record.sla !== null);
        const knownAfrt = records.filter(record => record.afrt !== null);
        const closed = records.filter(record => record.closed);

        const average = rated.length
            ? rated.reduce((sum, record) => sum + record.csat, 0) / rated.length
            : null;

        const sla = share(knownSla, record => record.sla);
        const afrt = share(knownAfrt, record => record.afrt === 1);
        const autoClosed = share(closed, record => record.autoClose);

        const metrics = [
            {
                label: 'Чаты',
                value: String(records.length),
                note: records.length === state.records.length
                    ? `закрыто операторами: ${closed.length}`
                    : `из ${state.records.length} найденных`
            },
            {
                label: 'CSAT',
                value: average === null ? '—' : average.toFixed(2),
                note: `оценок: ${rated.length}`
            },
            {
                label: 'SLA',
                value: percent(sla),
                share: sla,
                target: SLA_TARGET,
                note: `чатов: ${knownSla.length}, таргет ${SLA_TARGET}%`
            },
            {
                label: 'AFRT',
                value: percent(afrt),
                share: afrt,
                target: AFRT_TARGET,
                note: `чатов: ${knownAfrt.length}, таргет ${AFRT_TARGET}%`,
                title: 'Чаты, переведённые между группами до первого ответа, и чаты вне рабочего времени не учитываются'
            },
            {
                label: 'Автозакрытие',
                value: percent(autoClosed),
                note: `чатов: ${closed.filter(record => record.autoClose).length} из ${closed.length}`
            },
            {
                label: 'Очередь',
                value: String(records.filter(record => record.queue).length),
                note: 'сорвали AFRT',
                title: 'Поздний первый ответ из-за ожидания в очереди'
            }
        ];

        $('metrics').replaceChildren(
            ...metrics.map(metric => {
                const item = element('div', 'ag-metric');
                if (metric.title) item.title = metric.title;

                item.append(
                    element('div', 'ag-metric-label', metric.label),
                    element('b', '', metric.value)
                );

                if (metric.share !== undefined && metric.share !== null) {
                    item.dataset.tone =
                        metric.share >= metric.target ? 'good' : 'bad';

                    const meter = element('div', 'ag-meter');
                    const fill = element('span');
                    const mark = element('i');

                    fill.style.width = `${metric.share}%`;
                    mark.style.left = `${metric.target}%`;
                    meter.append(fill, mark);
                    item.append(meter);
                }

                item.append(element('div', 'ag-metric-note', metric.note));
                return item;
            })
        );
    }

    const FILTER_ICON =
        '<svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M1 1.5h10L7.2 6.2v3.6L4.8 11V6.2z"/></svg>';
    const COPY_ICON =
        '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="4.7" y="4.7" width="7.6" height="7.6" rx="1.6"/><path d="M9.3 2.9A1.2 1.2 0 0 0 8.1 1.7H2.9a1.2 1.2 0 0 0-1.2 1.2v5.2a1.2 1.2 0 0 0 1.2 1.2"/></svg>';

    function pill(text, tone) {
        const node = element('span', 'ag-pill', text);
        if (tone) node.dataset.tone = tone;
        return node;
    }

    function formatSeconds(value) {
        const total = Math.round(value);
        if (total < 60) return `${total} с`;
        if (total < 3600) return `${Math.floor(total / 60)} мин ${total % 60} с`;
        return `${Math.floor(total / 3600)} ч ${Math.floor(total % 3600 / 60)} мин`;
    }

    function copyButton(id) {
        const button = element('button', 'ag-copy');
        button.type = 'button';
        button.title = 'Скопировать Chat ID';
        button.setAttribute('aria-label', 'Скопировать Chat ID');
        button.innerHTML = COPY_ICON;

        button.addEventListener('click', async event => {
            event.stopPropagation(); // клик по строке открывает историю чата

            try {
                await navigator.clipboard.writeText(id);
                button.dataset.done = 'true';
                setTimeout(() => delete button.dataset.done, 1200);
            } catch {
                setStatus(`Не удалось скопировать. Chat ID: ${id}`, true);
            }
        });

        return button;
    }

    /** Содержимое ячейки. Для фильтров и CSV по-прежнему используется cellValue(). */
    function fillCell(td, record, field) {
        const value = String(cellValue(record, field));
        td.title = value;

        if (value === OFF_HOURS_TEXT) {
            const { from, to } = chmafWorkTime();
            td.title = `Чат пришёл ${record.date}, вне рабочего времени (${from}–${to} МСК). ` +
                `В ${field === 'sla' ? 'SLA' : 'AFRT'} не считается`;
            td.append(element('span', 'ag-dim', '— вне раб. времени'));
            return;
        }

        if (field === 'id') {
            const wrap = element('span', 'ag-chat-id');
            wrap.append(
                document.createTextNode(record.id.slice(0, 8)),
                copyButton(record.id)
            );
            td.append(wrap);
            return;
        }

        if (field === 'afrt') {
            if (record.afrt !== null) {
                td.title = `Первый ответ через ${formatSeconds(record.afrtSeconds)}`;
                td.append(pill(
                    formatSeconds(record.afrtSeconds),
                    record.afrt === 1 ? 'good' : 'bad'
                ));
                return;
            }

            const transferred = ['transfer-in', 'transfer-out'].includes(record.afrtReason);
            td.title = AFRT_SKIP_REASONS[record.afrtReason] ?? '';
            td.append(transferred
                ? pill('перевод')
                : element('span', 'ag-dim', '—'));
            return;
        }

        if (value === '—' || value === '') {
            td.append(element('span', 'ag-dim', '—'));
            return;
        }

        if (field === 'date') {
            const [day, time] = value.split(', ');
            td.append(document.createTextNode(`${day} `));
            if (time) td.append(element('span', 'ag-dim', time));
        } else if (field === 'csat') {
            td.append(pill(
                value,
                record.csat >= 4 ? 'good' : record.csat === 3 ? 'warn' : 'bad'
            ));
        } else if (field === 'sla') {
            td.append(pill(value, record.sla ? 'good' : 'bad'));
        } else if (field === 'queue') {
            td.append(pill(value, 'warn'));
        } else if (field === 'autoClose') {
            td.append(pill(value));
        } else if (field === 'theme' && value.includes(' · ')) {
            // Сама тематика важнее группы: раньше при обрезке терялась именно она
            const split = value.lastIndexOf(' · ');
            td.append(
                document.createTextNode(value.slice(split + 3)),
                element('span', 'ag-sub', value.slice(0, split))
            );
        } else {
            td.textContent = value;
        }
    }

    function isColumnFiltered(field) {
        const accepted = state.columnFilters.get(field);

        return Boolean(accepted) && state.records.some(
            record => !accepted.has(String(cellValue(record, field)))
        );
    }

    function renderTable() {
        const container = $('table');
        const records = sortRecords(visibleRecords());
        const { scrollLeft } = container;

        renderMetrics(records);
        container.replaceChildren();

        action('reset-columns').hidden =
            !COLUMNS.some(([field]) => isColumnFiltered(field));

        const unknown = unknownThemes();
        action('unknown-themes').hidden = !unknown.length;
        action('unknown-themes').textContent = `Неизвестные тематики: ${unknown.length}`;

        $('shown').textContent = state.records.length
            ? `Показано чатов: ${records.length} из ${state.records.length}. Клик по строке открывает историю.`
            : '';

        if (!records.length) {
            container.appendChild(element(
                'div',
                'ag-empty',
                state.records.length
                    ? 'По фильтрам столбцов ничего не подходит. Нажмите «Сбросить фильтры столбцов».'
                    : 'Чаты не найдены. Измените период или фильтры.'
            ));
            return;
        }

        const table = document.createElement('table');
        const header = table.createTHead().insertRow();

        for (const [field, title] of COLUMNS) {
            const th = document.createElement('th');
            const wrap = element('div', 'ag-th');
            const sorted = state.sort.field === field;

            const sort = element(
                'button',
                '',
                sorted ? `${title} ${state.sort.dir > 0 ? '↑' : '↓'}` : title
            );
            sort.type = 'button';
            sort.title = `Сортировать по столбцу «${title}»`;

            if (sorted) {
                th.setAttribute(
                    'aria-sort',
                    state.sort.dir > 0 ? 'ascending' : 'descending'
                );
            }

            sort.addEventListener('click', () => {
                state.sort = {
                    field,
                    dir: sorted ? -state.sort.dir : field === 'date' ? -1 : 1
                };
                popover.hidden = true;
                renderTable();
            });

            const filter = element('button', 'ag-filter-btn');
            filter.type = 'button';
            filter.innerHTML = FILTER_ICON;
            filter.title = `Фильтр столбца «${title}»`;
            filter.setAttribute('aria-label', filter.title);
            filter.dataset.active = String(isColumnFiltered(field));

            filter.addEventListener('click', event =>
                openColumnFilter(
                    field,
                    title,
                    event.currentTarget
                )
            );

            wrap.append(sort, filter);
            th.appendChild(wrap);
            header.appendChild(th);
        }

        const body = table.createTBody();

        for (const record of records) {
            const row = body.insertRow();
            row.tabIndex = 0;

            for (const [field] of COLUMNS) {
                fillCell(row.insertCell(), record, field);
            }

            const open = () => {
                body.querySelector('[data-opened]')
                    ?.removeAttribute('data-opened');
                row.dataset.opened = 'true';
                openHistory(record.id);
            };

            row.addEventListener('click', open);
            row.addEventListener('keydown', event => {
                if (event.key === 'Enter' && event.target === row) open();
            });
        }

        container.appendChild(table);
        container.scrollLeft = scrollLeft;
    }

    /** Темы без названия: [{ id, chats }], частые сверху. */
    function unknownThemes() {
        const found = new Map();

        for (const record of state.records) {
            if (!record.topicId || themeNames.has(record.topicId)) continue;
            if (!found.has(record.topicId)) found.set(record.topicId, []);
            found.get(record.topicId).push(record.id);
        }

        return [...found]
            .map(([id, chats]) => ({ id, chats }))
            .sort((a, b) => b.chats.length - a.chats.length);
    }

    /** Список неизвестных тематик с хешами чатов: открыть чат или скопировать всё сразу. */
    function openUnknownThemes(anchor) {
        const EXAMPLES = 5; // чтобы узнать тему, нескольких чатов достаточно
        const themes = unknownThemes();

        const copy = element('button', '', 'Скопировать список');
        copy.type = 'button';
        copy.addEventListener('click', async () => {
            const text = themes.map(({ id, chats }) => [
                `ID ${id}, чатов: ${chats.length}, название: `,
                ...chats.slice(0, EXAMPLES)
            ].join('\n')).join('\n\n');

            try {
                await navigator.clipboard.writeText(text);
                copy.textContent = 'Скопировано';
            } catch {
                copy.textContent = 'Не удалось скопировать';
            }
            setTimeout(() => copy.textContent = 'Скопировать список', 1500);
        });

        const close = element('button', '', 'Закрыть');
        close.type = 'button';
        close.addEventListener('click', () => popover.hidden = true);

        const controls = element('div', 'ag-unknown-controls');
        controls.append(copy, close);

        popover.replaceChildren(
            element('strong', '', 'Неизвестные тематики'),
            element('p', 'ag-unknown-note',
                'Нажмите на хеш, чтобы открыть чат и посмотреть его тематику.'),
            controls,
            ...themes.map(({ id, chats }) => {
                const block = element('div', 'ag-unknown');
                block.append(element('b', '', `ID ${id}, чатов: ${chats.length}`));

                for (const chat of chats.slice(0, EXAMPLES)) {
                    const link = element('button', 'ag-unknown-chat', chat);
                    link.type = 'button';
                    link.title = 'Открыть историю чата';
                    link.addEventListener('click', () => openHistory(chat));
                    block.append(link);
                }

                if (chats.length > EXAMPLES) {
                    block.append(element('span', 'ag-unknown-note',
                        `и ещё ${chats.length - EXAMPLES}`));
                }
                return block;
            })
        );

        popover.dataset.wide = 'true';
        popover.hidden = false;

        const rect = anchor.getBoundingClientRect();
        popover.style.left = `${Math.max(10, Math.min(
            rect.right - popover.offsetWidth,
            window.innerWidth - popover.offsetWidth - 10
        ))}px`;
        popover.style.top = `${Math.max(10, Math.min(
            rect.bottom + 5,
            window.innerHeight - popover.offsetHeight - 10
        ))}px`;
    }

    function openHistory(id) {
        const input = document.getElementById('hashchathis');

        const searchButton =
            document.getElementById('btn_search_history') ??
            window.btn_search_history;

        if (!input || !searchButton) {
            setStatus(
                `Chat ID: ${id}. Окно истории недоступно.`,
                true
            );
            return;
        }

        input.value = id;

        const historyWindow =
            document.getElementById('AF_ChatHis');

        if (historyWindow &&
            getComputedStyle(historyWindow).display === 'none') {
            document.getElementById('opennewcat')?.click();
        }

        searchButton.click();
    }

    function openColumnFilter(field, title, anchor) {
        const counts = new Map();

        for (const record of state.records) {
            const value = String(cellValue(record, field));
            counts.set(value, (counts.get(value) ?? 0) + 1);
        }

        const values = [...counts.keys()].sort((a, b) =>
            a.localeCompare(b, 'ru', { numeric: true })
        );

        if (!state.columnFilters.has(field)) {
            state.columnFilters.set(field, new Set(values));
        }

        const accepted = state.columnFilters.get(field);

        popover.replaceChildren();

        const heading = document.createElement('strong');
        heading.textContent = title;

        const controls = document.createElement('div');
        controls.style.cssText =
            'display:flex;gap:5px;margin-top:8px';

        const all = document.createElement('button');
        all.textContent = 'Все';

        const none = document.createElement('button');
        none.textContent = 'Ничего';

        const close = document.createElement('button');
        close.textContent = 'Закрыть';

        controls.append(all, none, close);

        const list = document.createElement('div');
        list.className = 'ag-popover-list';

        for (const value of values) {
            const label = document.createElement('label');

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.value = value;
            input.checked = accepted.has(value);

            const text = document.createElement('span');
            text.textContent = field === 'afrt' && AFRT_LABELS[value]
                ? AFRT_LABELS[value]
                : value || '(Пусто)';

            const count = document.createElement('span');
            count.className = 'ag-popover-count';
            count.textContent = String(counts.get(value));

            input.addEventListener('change', () => {
                if (input.checked) accepted.add(value);
                else accepted.delete(value);

                renderTable();

                if (!analytics.hidden) {
                    renderAnalytics();
                }
            });

            label.append(input, text, count);
            list.appendChild(label);
        }

        all.addEventListener('click', () => {
            accepted.clear();
            values.forEach(value => accepted.add(value));

            list.querySelectorAll('input').forEach(input => {
                input.checked = true;
            });

            renderTable();

            if (!analytics.hidden) renderAnalytics();
        });

        none.addEventListener('click', () => {
            accepted.clear();

            list.querySelectorAll('input').forEach(input => {
                input.checked = false;
            });

            renderTable();

            if (!analytics.hidden) renderAnalytics();
        });

        close.addEventListener(
            'click',
            () => popover.hidden = true
        );

        popover.append(heading, controls);
        delete popover.dataset.wide;

        // Длинный список (Chat ID, тематики, даты) без поиска не пролистать
        if (values.length > 10) {
            const search = document.createElement('input');
            search.type = 'search';
            search.className = 'ag-popover-search';
            search.placeholder = 'Найти значение';
            search.setAttribute('aria-label', 'Найти значение');

            search.addEventListener('input', () => {
                const query = search.value.trim().toLocaleLowerCase('ru');

                for (const label of list.children) {
                    label.hidden = !label.textContent
                        .toLocaleLowerCase('ru')
                        .includes(query);
                }
            });

            popover.append(search);
        }

        popover.append(list);
        popover.hidden = false;

        const rect = anchor.getBoundingClientRect();

        popover.style.left = `${Math.max(
            10,
            Math.min(rect.left, window.innerWidth - 300)
        )}px`;

        popover.style.top = `${Math.max(
            10,
            Math.min(rect.bottom + 5, window.innerHeight - 250)
        )}px`;
    }

    /** Загружает всё параллельно, а то, что не загрузилось, запрашивает ещё раз. Возвращает число неудач. */
    async function loadAll(items, concurrency, load, label, onProgress) {
        let left = items;

        for (let attempt = 1; attempt <= 2 && left.length && !state.stop; attempt++) {
            const failed = [];
            if (attempt > 1) await new Promise(resolve => setTimeout(resolve, 1000));

            await parallel(left, concurrency, async item => {
                try {
                    await load(item);
                } catch (error) {
                    failed.push(item);
                    console.warn(`${label(item)}, попытка ${attempt}:`, error);
                }
            }, attempt === 1 ? onProgress : (done, total) => setStatus(`Повтор: ${done} / ${total}`));

            left = failed;
        }

        return left.length;
    }

    async function runSearch() {
        if (state.busy) {
            state.stop = true;
            syncSearchButton();
            return;
        }

        try {
            const range = dateRange();
            const filters = readFilters();
            const selectedIds = new Set(
                selected($('operators'))
            );

            const operators = state.operators.filter(
                operator => selectedIds.has(operator.id)
            );

            filters.operatorIds = new Set(operators.map(operator => String(operator.id)));

            if (!operators.length) {
                throw new Error(
                    'Выберите хотя бы одного оператора.'
                );
            }

            if (!filters.marks.size) {
                throw new Error(
                    'Выберите хотя бы одну оценку.'
                );
            }

            state.busy = true;
            state.stop = false;
            state.period = $('from').value === $('to').value ? $('from').value : periodKey();
            syncSearchButton();
            state.records = [];
            state.columnFilters.clear();

            action('analytics').disabled = true;
            action('export').disabled = true;

            analytics.hidden = true;
            tooltip.hidden = true;
            popover.hidden = true;

            $('table').innerHTML =
                '<div class="ag-empty">Загружаем чаты…</div>';
            $('progress').parentElement.dataset.active = 'true';
            $('shown').textContent = '';
            action('reset-columns').hidden = true;
            action('unknown-themes').hidden = true;

            $('metrics').replaceChildren();
            setProgress(0);

            const uniqueChats = new Map();

            // История операторов грузится параллельно (раньше — по одному),
            // а объединяется строго в порядке списка, чтобы результат не зависел
            // от того, чей ответ пришёл первым.
            const historyByOperator = new Array(operators.length).fill(null);

            const failedOperators = await loadAll(
                operators.map((operator, index) => ({ operator, index })),
                4,
                async ({ operator, index }) => {
                    historyByOperator[index] = await loadHistory(operator, range, filters);
                },
                ({ operator }) => `История оператора ${operator.name}`,
                (done, total) => {
                    setProgress(done / Math.max(total, 1) * 35);
                    setStatus(`История: ${done} / ${total}`);
                }
            );

            for (const chats of historyByOperator) {
                for (const chat of chats || []) {
                    const existing = uniqueChats.get(chat.id);
                    // Сохраняем чат, если его еще нет, ИЛИ если новая запись — от оператора, который его закрыл
                    if (!existing || (!existing.isClosedByOperator && chat.isClosedByOperator)) {
                        uniqueChats.set(chat.id, chat);
                    }
                }
            }

            const chats = [...uniqueChats.values()];

            const failedChats = await loadAll(
                chats,
                5,
                async chat => {
                    const record = await loadChat(chat, filters);
                    if (record) state.records.push(record);
                },
                chat => `Чат ${chat.id}`,
                (done, total) => {
                    setProgress(35 + done / Math.max(total, 1) * 65);
                    setStatus(`Чаты: ${done} / ${total}`);
                }
            );
            const stopped = state.stop;

            if (!stopped && unknownThemes().length) {
                setStatus('Уточняем названия тематик…');
                await loadExtraThemes();

                for (const record of state.records) {
                    record.theme = themeTitle(record.topicId);
                }
            }

            state.records.sort(
                (a, b) =>
                    (b.timestamp ?? 0) -
                    (a.timestamp ?? 0)
            );

            state.analytics.selected.clear();
            state.analytics.initializedFor = '';

            renderTable();
            setProgress(100);

            action('analytics').disabled =
                !state.records.length;

            action('export').disabled =
                !state.records.length;

            const errorCount =
                failedOperators + failedChats;

            setStatus(
                (stopped
                    ? `Остановлено. Загружено чатов: ${state.records.length}, это не вся выборка.`
                    : `Готово: ${state.records.length} чатов.`) +
                (errorCount
                    ? ` Ошибок: ${errorCount}; выборка может быть неполной.`
                    : ''),
                errorCount > 0
            );
        } catch (error) {
            console.error('Поиск:', error);

            setStatus(
                error.message ??
                'Не удалось выполнить поиск.',
                true
            );
        } finally {
            state.busy = false;
            $('progress').parentElement.dataset.active = 'false';
            state.stop = false;
            syncSearchButton();
            // Даты сменили во время поиска
            if (state.operatorsFor !== periodKey()) loadOperators(true);
        }
    }

    /* ==================== Аналитика ==================== */

    function groupName(record) {
        const { group } = state.analytics;

        if (group === 'country') return record.country;
        if (group === 'section') {
            const split = record.theme.lastIndexOf(' · ');
            return split < 0 ? record.theme : record.theme.slice(0, split);
        }
        return record.theme;
    }

    function availableGroups() {
        const counts = new Map();

        for (const record of visibleRecords()) {
            const name = groupName(record);
            counts.set(name, (counts.get(name) ?? 0) + 1);
        }

        return [...counts]
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) =>
                b.count - a.count ||
                a.name.localeCompare(b.name, 'ru')
            );
    }

    function synchronizeSelection(groups) {
        const key = state.analytics.group;
        const available = new Set(groups.map(group => group.name));

        if (state.analytics.initializedFor !== key) {
            state.analytics.selected = new Set(available);
            state.analytics.initializedFor = key;
        } else {
            for (const name of [...state.analytics.selected]) {
                if (!available.has(name)) {
                    state.analytics.selected.delete(name);
                }
            }
        }
    }

    /** Показатели набора чатов. n* — сколько чатов стоит за процентом. */
    function groupStats(records) {
        const share = (list, test) => list.length
            ? list.filter(test).length / list.length * 100
            : null;
        const rated = records.filter(record => record.csat !== null);
        const sla = records.filter(record => record.sla !== null);
        const afrt = records.filter(record => record.afrt !== null);
        const closed = records.filter(record => record.closed);

        return {
            count: records.length,
            csat: rated.length
                ? rated.reduce((sum, record) => sum + record.csat, 0) / rated.length
                : null,
            nCsat: rated.length,
            sla: share(sla, record => record.sla),
            nSla: sla.length,
            afrt: share(afrt, record => record.afrt === 1),
            nAfrt: afrt.length,
            auto: share(closed, record => record.autoClose),
            nAuto: closed.length
        };
    }

    const recordDay = record => formatMoscowDate(new Date(record.timestamp));

    /** Деления оси времени: часы, получасы или дни. Пустые края обрезаются. */
    function timeBuckets(records) {
        const { mode, step } = state.analytics;
        const dated = records.filter(record => record.timestamp !== null);
        if (!dated.length) return { buckets: [], indexOf: () => -1 };

        if (mode === 'days') {
            const days = dated.map(recordDay).sort();
            const buckets = [];
            const last = days[days.length - 1];

            for (let day = days[0]; day <= last; day = shiftDate(day, 1)) {
                const weekday = new Intl.DateTimeFormat('ru-RU', {
                    timeZone: 'UTC',
                    weekday: 'short'
                }).format(new Date(`${day}T12:00:00Z`));

                buckets.push({
                    key: day,
                    label: `${day.slice(8)}.${day.slice(5, 7)}`,
                    title: `${day.slice(8)}.${day.slice(5, 7)}.${day.slice(0, 4)}, ${weekday}`
                });
            }

            const index = new Map(buckets.map((bucket, i) => [bucket.key, i]));
            return { buckets, indexOf: record => index.get(recordDay(record)) ?? -1 };
        }

        const size = 48 / step;
        const slots = dated.map(record => Math.floor(record.slot / step));
        const minimum = 16 / step;
        let first = Math.min(...slots);
        let last = Math.max(...slots);

        // Не меньше восьми часов, чтобы пара чатов не растягивалась на весь график
        while (last - first + 1 < minimum) {
            if (last < size - 1) last++;
            if (last - first + 1 < minimum && first > 0) first--;
        }

        const clock = slot =>
            `${String(Math.floor(slot / 2) % 24).padStart(2, '0')}:${slot % 2 ? '30' : '00'}`;

        const buckets = [];
        for (let i = first; i <= last; i++) {
            buckets.push({
                key: i,
                label: clock(i * step),
                title: `${clock(i * step)}–${clock((i + 1) * step)}`
            });
        }

        return {
            buckets,
            indexOf: record => record.slot === null
                ? -1
                : Math.floor(record.slot / step) - first
        };
    }

    function analyticsData() {
        const groups = availableGroups();
        synchronizeSelection(groups);

        const names = groups
            .map(group => group.name)
            .filter(name => state.analytics.selected.has(name));
        const chosen = new Set(names);
        const records = visibleRecords().filter(
            record => chosen.has(groupName(record))
        );

        const byName = new Map(names.map(name => [name, []]));
        for (const record of records) {
            byName.get(groupName(record)).push(record);
        }

        const { buckets, indexOf } = timeBuckets(records);
        const series = new Map(
            names.map(name => [name, Array(buckets.length).fill(0)])
        );
        for (const record of records) {
            const index = indexOf(record);
            if (index >= 0) series.get(groupName(record))[index]++;
        }

        const totals = buckets.map((_, index) =>
            names.reduce((sum, name) => sum + series.get(name)[index], 0)
        );

        const rows = buckets.flatMap((bucket, index) =>
            names
                .filter(name => series.get(name)[index])
                .map(name => ({
                    interval: bucket.title,
                    name,
                    count: series.get(name)[index]
                }))
        );

        const summary = names.map(name => ({
            name,
            share: byName.get(name).length / records.length * 100,
            ...groupStats(byName.get(name))
        }));

        const days = new Set(
            records
                .filter(record => record.timestamp !== null)
                .map(recordDay)
        ).size;

        return { groups, names, records, buckets, series, totals, rows, summary, days };
    }

    /** Короткое имя и раздел: «Контент» + «Проблемы с ДЗ». */
    function splitName(name) {
        const split = state.analytics.group === 'theme'
            ? name.lastIndexOf(' · ')
            : -1;

        return split < 0
            ? [name, '']
            : [name.slice(split + 3), name.slice(0, split)];
    }

    function nameNode(name) {
        const [main, section] = splitName(name);
        const node = element('span', 'ag-name');
        node.title = name;
        node.append(document.createTextNode(main));
        if (section) node.append(element('small', '', section));
        return node;
    }

    function swatch(color) {
        const node = element('i', 'ag-swatch');
        node.style.background = color;
        return node;
    }

    function renderSeriesControls(groups) {
        const search = a$('series-search').value.trim().toLocaleLowerCase('ru');
        const filtered = groups.filter(group =>
            group.name.toLocaleLowerCase('ru').includes(search)
        );

        a$('series').replaceChildren(...filtered.map(group => {
            const item = element('label', 'ag-series');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = state.analytics.selected.has(group.name);

            input.addEventListener('change', () => {
                if (input.checked) state.analytics.selected.add(group.name);
                else state.analytics.selected.delete(group.name);
                renderAnalytics();
            });

            const only = element('button', 'ag-only', 'Только');
            only.type = 'button';
            only.title = `Оставить только «${group.name}»`;
            only.addEventListener('click', event => {
                event.preventDefault();
                state.analytics.selected = new Set([group.name]);
                renderAnalytics();
            });

            item.append(
                input,
                nameNode(group.name),
                element('b', '', String(group.count)),
                only
            );
            return item;
        }));

        a$('selected-count').textContent =
            `${state.analytics.selected.size} из ${groups.length}`;

        if (!filtered.length) {
            a$('series').textContent = 'Ничего не найдено.';
        }
    }

    function createSvg(tag, attributes = {}, text) {
        const node = document.createElementNS('http://www.w3.org/2000/svg', tag);

        for (const [key, value] of Object.entries(attributes)) {
            node.setAttribute(key, String(value));
        }
        if (text !== undefined) node.textContent = text;

        return node;
    }

    /** rows: [{ name, value, color? }] */
    function showTooltip(event, title, rows = []) {
        tooltip.replaceChildren(
            element('strong', '', title),
            ...rows.map(row => {
                const line = element('div', 'ag-tip-row');
                if (row.color) line.append(swatch(row.color));
                line.append(
                    element('span', '', row.name),
                    element('b', '', String(row.value))
                );
                return line;
            })
        );
        tooltip.hidden = false;

        const { offsetWidth: width, offsetHeight: height } = tooltip;

        tooltip.style.left = `${Math.max(10, Math.min(
            event.clientX + 14,
            window.innerWidth - width - 10
        ))}px`;
        tooltip.style.top = `${Math.max(10, Math.min(
            event.clientY + 14,
            window.innerHeight - height - 10
        ))}px`;
    }

    // С меньшим числом чатов процент и средняя оценка случайны
    const MIN_SAMPLE = 5;

    function renderInsights(data) {
        const { mode } = state.analytics;
        const top = data.summary[0];
        const cards = [];

        const peak = Math.max(0, ...data.totals);
        if (peak && mode !== 'summary') {
            const index = data.totals.indexOf(peak);
            cards.push([
                mode === 'days' ? 'Самый загруженный день' : 'Пик обращений',
                data.buckets[index].title,
                `чатов: ${peak}, это ${(peak / data.records.length * 100).toFixed(0)}% выборки`
            ]);
        }

        if (top) {
            cards.push([
                'Чаще всего обращаются',
                splitName(top.name)[0],
                `чатов: ${top.count}, это ${top.share.toFixed(0)}% выборки`,
                top.name
            ]);
        }

        const worst = (field, sample) => data.summary
            .filter(item => item[sample] >= MIN_SAMPLE)
            .sort((a, b) => a[field] - b[field])[0];

        const csat = worst('csat', 'nCsat');
        cards.push(csat
            ? ['Самый низкий CSAT', splitName(csat.name)[0], `${csat.csat.toFixed(2)}, оценок: ${csat.nCsat}`, csat.name]
            : ['Самый низкий CSAT', 'Мало оценок', `нужно от ${MIN_SAMPLE} в одной категории`]);

        const afrt = worst('afrt', 'nAfrt');
        cards.push(afrt
            ? ['Самый низкий AFRT', splitName(afrt.name)[0], `${afrt.afrt.toFixed(0)}%, чатов: ${afrt.nAfrt}`, afrt.name]
            : ['Самый низкий AFRT', 'Мало чатов', `нужно от ${MIN_SAMPLE} в одной категории`]);

        a$('insights').replaceChildren(...cards.map(([label, value, note, title]) => {
            const card = element('div', 'ag-insight');
            card.title = title ?? value;
            card.append(
                element('span', '', label),
                element('b', '', value),
                element('small', '', note)
            );
            return card;
        }));
    }

    function timelineHint(data) {
        return state.analytics.mode === 'timeline' && data.days > 1
            ? `Время московское. Чаты за ${data.days} дн. сложены по времени суток.`
            : 'Время московское.';
    }

    /** Столбцы с накоплением: высота — все чаты, цвет — категория. */
    function renderColumns(data) {
        const { names, series, buckets, totals } = data;
        const colors = chartColors(data.groups, names);
        const layers = names
            .filter(name => colors.get(name) !== CHART_COLOR_REST)
            .map(name => ({
                name,
                color: colors.get(name),
                values: series.get(name)
            }));
        const rest = names.filter(name => colors.get(name) === CHART_COLOR_REST);

        if (rest.length) {
            layers.push({
                name: `Остальные (${rest.length})`,
                color: CHART_COLOR_REST,
                values: buckets.map((_, index) =>
                    rest.reduce((sum, name) => sum + series.get(name)[index], 0)
                )
            });
        }

        const width = Math.max(940, buckets.length * 26 + 60);
        const height = 300;
        const left = 40;
        const top = 24;
        const chartWidth = width - left - 12;
        const chartHeight = height - top - 30;
        const base = top + chartHeight;
        const maximum = Math.ceil(Math.max(1, ...totals) / 4) * 4;
        const slotWidth = chartWidth / buckets.length;
        const barWidth = Math.min(46, slotWidth * .74);

        const svg = createSvg('svg', {
            viewBox: `0 0 ${width} ${height}`,
            role: 'img',
            'aria-label': 'Количество чатов по времени с разбивкой по категориям'
        });
        svg.style.minWidth = `${Math.min(width, 760)}px`;
        if (width > 940) svg.style.width = `${width}px`;

        for (let line = 0; line <= 4; line++) {
            const y = top + chartHeight * line / 4;
            svg.append(
                createSvg('line', {
                    x1: left, x2: width - 12, y1: y, y2: y,
                    stroke: line === 4 ? '#435370' : '#1f2b3f'
                }),
                createSvg('text', {
                    x: left - 9, y: y + 4,
                    fill: '#a6b4cb', 'text-anchor': 'end', 'font-size': 11
                }, String(maximum * (4 - line) / 4))
            );
        }

        const labelEvery = Math.ceil(46 / slotWidth);

        buckets.forEach((bucket, index) => {
            const center = left + slotWidth * (index + .5);
            const column = createSvg('g', { class: 'ag-column' });
            let bottom = base;

            column.append(createSvg('rect', {
                class: 'ag-column-hit',
                x: left + slotWidth * index, y: top,
                width: slotWidth, height: chartHeight
            }));

            for (const layer of layers) {
                const value = layer.values[index];
                if (!value) continue;

                const size = value / maximum * chartHeight;
                bottom -= size;
                column.append(createSvg('rect', {
                    x: center - barWidth / 2,
                    y: bottom + 1,
                    width: barWidth,
                    height: Math.max(1, size - 2),
                    rx: 2,
                    fill: layer.color
                }));
            }

            if (totals[index] && slotWidth >= 20) {
                column.append(createSvg('text', {
                    x: center, y: bottom - 6,
                    fill: '#edf2fb', 'text-anchor': 'middle',
                    'font-size': 12, 'font-weight': 600
                }, String(totals[index])));
            }

            if (index % labelEvery === 0) {
                column.append(createSvg('text', {
                    x: center, y: height - 10,
                    fill: '#a6b4cb', 'text-anchor': 'middle', 'font-size': 11
                }, bucket.label));
            }

            column.addEventListener('pointermove', event => showTooltip(
                event,
                `${bucket.title}, чатов: ${totals[index]}`,
                layers
                    .map(layer => ({
                        name: layer.name,
                        value: layer.values[index],
                        color: layer.color
                    }))
                    .filter(row => row.value)
                    .sort((a, b) => b.value - a.value)
            ));
            column.addEventListener('pointerleave', () => tooltip.hidden = true);
            svg.append(column);
        });

        const scroll = element('div', 'ag-graph-scroll');
        scroll.append(svg);

        const legend = element('div', 'ag-legend');
        for (const layer of layers) {
            const item = element('span');
            item.append(swatch(layer.color), nameNode(layer.name));
            legend.append(item);
        }

        a$('content').replaceChildren(
            scroll,
            legend,
            element('p', 'ag-hint', timelineHint(data))
        );
    }

    /** Тепловая карта: строка — категория, столбец — время, чем ярче, тем больше чатов. */
    function renderHeatmap(data) {
        const { names, series, buckets, totals } = data;
        const maximum = Math.max(1, ...names.flatMap(name => series.get(name)));

        const wrap = element('div', 'ag-graph-scroll ag-heat-wrap');
        const table = element('table', 'ag-heat');
        const header = table.createTHead().insertRow();
        header.append(element('th', '', 'Категория'));
        for (const bucket of buckets) {
            const th = element('th', '', bucket.label);
            th.title = bucket.title;
            header.append(th);
        }
        header.append(element('th', '', 'Всего'));

        const body = table.createTBody();
        for (const name of names) {
            const row = body.insertRow();
            const values = series.get(name);
            row.insertCell().append(nameNode(name));

            values.forEach((value, index) => {
                const cell = row.insertCell();
                const box = element('span', '', value ? String(value) : '');
                if (value) {
                    const level = value / maximum;
                    box.style.background = `rgba(130, 159, 255, ${(.14 + level * .86).toFixed(2)})`;
                    if (level > .5) box.style.color = '#0b1322';
                }
                cell.append(box);
                cell.addEventListener('pointermove', event =>
                    showTooltip(event, buckets[index].title, [{ name, value }])
                );
                cell.addEventListener('pointerleave', () => tooltip.hidden = true);
            });

            row.append(element('td', 'ag-heat-total', String(
                values.reduce((sum, value) => sum + value, 0)
            )));
        }

        const footer = table.createTFoot().insertRow();
        for (const value of ['Всего', ...totals, totals.reduce((a, b) => a + b, 0)]) {
            footer.append(element('td', '', String(value)));
        }

        wrap.append(table);
        a$('content').replaceChildren(
            wrap,
            element('p', 'ag-hint', `Чем ярче ячейка, тем больше чатов. ${timelineHint(data)}`)
        );
    }

    const SUMMARY_COLUMNS = [
        ['name', 'Категория'],
        ['count', 'Чатов'],
        ['share', 'Доля'],
        ['csat', 'CSAT', 'nCsat'],
        ['sla', 'SLA', 'nSla', SLA_TARGET],
        ['afrt', 'AFRT', 'nAfrt', AFRT_TARGET],
        ['auto', 'Автозакрытие', 'nAuto']
    ];

    function summaryText(item, field) {
        const value = item[field];
        if (value === null) return '—';
        if (field === 'csat') return value.toFixed(2);
        return ['share', 'sla', 'afrt', 'auto'].includes(field)
            ? `${value.toFixed(1)}%`
            : String(value);
    }

    function sortedSummary(data) {
        const { field, dir } = state.analytics.sort;

        return [...data.summary].sort((a, b) => {
            if (a[field] === null || b[field] === null) {
                return (a[field] === null) - (b[field] === null);
            }
            return dir * (field === 'name'
                ? a.name.localeCompare(b.name, 'ru')
                : a[field] - b[field]);
        });
    }

    /** Сводка: объём и качество каждой категории в одной строке. */
    function renderSummary(data) {
        const maximum = Math.max(1, ...data.summary.map(item => item.count));
        const wrap = element('div', 'ag-analytics-table ag-summary');
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();
        const { sort } = state.analytics;

        for (const [field, title] of SUMMARY_COLUMNS) {
            const th = document.createElement('th');
            const active = sort.field === field;
            const button = element(
                'button',
                '',
                active ? `${title} ${sort.dir > 0 ? '↑' : '↓'}` : title
            );
            button.type = 'button';
            button.title = `Сортировать по столбцу «${title}»`;
            button.addEventListener('click', event => {
                event.stopPropagation();
                // У качества первым интереснее худшее, у объёма — наибольшее
                state.analytics.sort = {
                    field,
                    dir: active
                        ? -sort.dir
                        : ['count', 'share', 'auto'].includes(field) ? -1 : 1
                };
                renderAnalytics();
            });
            if (active) {
                th.setAttribute('aria-sort', sort.dir > 0 ? 'ascending' : 'descending');
            }
            th.append(button);
            header.append(th);
        }

        const body = table.createTBody();
        for (const item of sortedSummary(data)) {
            const row = body.insertRow();

            for (const [field, , sample, target] of SUMMARY_COLUMNS) {
                const cell = row.insertCell();

                if (field === 'name') {
                    cell.append(nameNode(item.name));
                    continue;
                }

                if (field === 'count') {
                    const bar = element('span', 'ag-count-bar');
                    const fill = element('i');
                    fill.style.width = `${item.count / maximum * 100}%`;
                    bar.append(fill);
                    cell.append(element('b', '', String(item.count)), bar);
                    continue;
                }

                cell.textContent = summaryText(item, field);
                if (!sample) continue;

                cell.title = `Чатов в расчёте: ${item[sample]}`;
                if (item[sample] < MIN_SAMPLE) {
                    cell.dataset.tone = 'dim';
                } else if (target) {
                    cell.dataset.tone = item[field] >= target ? 'good' : 'bad';
                }
            }
        }

        wrap.append(table);
        a$('content').replaceChildren(
            wrap,
            element('p', 'ag-hint',
                `Цвет SLA и AFRT — относительно таргета (${SLA_TARGET}% и ${AFRT_TARGET}%). ` +
                `Приглушены значения, посчитанные меньше чем по ${MIN_SAMPLE} чатам.`)
        );
    }

    function renderAnalyticsTable(data) {
        const wrap = element('div', 'ag-analytics-table');
        const table = document.createElement('table');
        const header = table.createTHead().insertRow();

        for (const heading of ['Интервал', 'Категория', 'Чатов']) {
            header.append(element('th', '', heading));
        }

        const body = table.createTBody();
        for (const item of data.rows) {
            const row = body.insertRow();
            for (const value of [item.interval, item.name, item.count]) {
                row.insertCell().textContent = String(value);
            }
        }

        wrap.append(table);
        a$('content').replaceChildren(wrap);
    }

    function renderAnalytics() {
        const current = state.analytics;
        tooltip.hidden = true;

        for (const key of ['group', 'mode', 'view', 'step']) {
            for (const button of analytics.querySelectorAll(`[data-${key}]`)) {
                button.setAttribute(
                    'aria-pressed',
                    String(button.dataset[key] === String(current[key]))
                );
            }
        }

        // Вид и шаг не относятся к сводке, шаг — только к часам
        a$('views').hidden = current.mode === 'summary';
        a$('steps').hidden = current.mode !== 'timeline';

        const data = analyticsData();
        renderSeriesControls(data.groups);
        renderInsights(data);

        if (!data.names.length) {
            a$('insights').replaceChildren();
            a$('content').replaceChildren(element(
                'div',
                'ag-empty',
                'Выберите хотя бы одну категорию для отображения.'
            ));
            return;
        }

        if (current.mode === 'summary') renderSummary(data);
        else if (!data.buckets.length) {
            a$('content').replaceChildren(
                element('div', 'ag-empty', 'У выбранных чатов нет времени создания.')
            );
        } else if (current.view === 'table') renderAnalyticsTable(data);
        else if (current.view === 'heat') renderHeatmap(data);
        else renderColumns(data);
    }

    // Excel в русской локали делит столбцы по «;» — с «,» всё открывалось одной колонкой
    const CSV_SEPARATOR = ';';

    function csvCell(value) {
        let text = String(value ?? '');

        // Защита от CSV-инъекции: в выгрузку попадают тексты пользователей,
        // и строка, начинающаяся с = + - @, в Excel выполнится как формула.
        if (/^[=+\-@\t\r]/.test(text)) {
            text = `'${text}`;
        }

        return `"${text.replace(/"/g, '""')}"`;
    }

    function downloadCsv(
        filename,
        headers,
        rows
    ) {
        if (!rows.length) {
            setStatus(
                'Нет данных для экспорта.',
                true
            );

            return;
        }

        const content =
            '\uFEFF' +
            [
                headers
                    .map(csvCell)
                    .join(CSV_SEPARATOR),

                ...rows.map(row =>
                    row
                        .map(csvCell)
                        .join(CSV_SEPARATOR)
                )
            ].join('\r\n');

        const url =
            URL.createObjectURL(
                new Blob(
                    [content],
                    {
                        type:
                            'text/csv;charset=utf-8'
                    }
                )
            );

        const link =
            document.createElement('a');

        link.href = url;
        link.download = filename;

        document.body.appendChild(
            link
        );

        link.click();
        link.remove();

        setTimeout(
            () =>
                URL.revokeObjectURL(
                    url
                ),
            60_000
        );
    }

    function exportVisible() {
        const records =
            sortRecords(visibleRecords());

        downloadCsv(
            `autofaq_chats_${state.period}.csv`,

            [
                ...COLUMNS.map(
                    ([, title]) => title
                ),
                'Теги'
            ],

            records.map(record => [
                ...COLUMNS.map(
                    ([field]) =>
                        cellValue(
                            record,
                            field
                        )
                ),
                record.tags.join('; ')
            ])
        );
    }

    function exportAnalytics() {
        const data = analyticsData();
        const { group, mode } = state.analytics;

        if (mode === 'summary') {
            // Рядом с каждым показателем — сколько чатов за ним стоит
            const number = value => value === null
                ? '—'
                : value.toFixed(2).replace('.', ',');

            downloadCsv(
                `autofaq_${group}_summary_${state.period}.csv`,
                [
                    'Категория', 'Чатов', 'Доля, %',
                    'CSAT', 'Оценок',
                    'SLA, %', 'Чатов в SLA',
                    'AFRT, %', 'Чатов в AFRT',
                    'Автозакрытие, %', 'Закрыто операторами'
                ],
                sortedSummary(data).map(item => [
                    item.name, item.count, number(item.share),
                    number(item.csat), item.nCsat,
                    number(item.sla), item.nSla,
                    number(item.afrt), item.nAfrt,
                    number(item.auto), item.nAuto
                ])
            );
            return;
        }

        downloadCsv(
            `autofaq_${group}_${mode}_${state.period}.csv`,
            ['Интервал', 'Категория', 'Чатов'],
            data.rows.map(item => [item.interval, item.name, item.count])
        );
    }

    /* ==================== События ==================== */

    app.addEventListener(
        'change',
        event => {
            const input =
                event.target;

            if (!input.matches(
                'input[name="priority"],' +
                'input[name="department"],' +
                'input[name="user-type"]'
            )) {
                return;
            }

            const group = [
                ...app.querySelectorAll(
                    `input[name="${input.name}"]`
                )
            ];

            const any =
                group.find(item =>
                    item.value === 'Any'
                );

            if (
                input.checked &&
                input.value === 'Any'
            ) {
                group.forEach(item => {
                    if (item !== input) {
                        item.checked = false;
                    }
                });
            } else if (
                input.checked
            ) {
                any.checked = false;
            }

            if (!group.some(
                item => item.checked
            )) {
                any.checked = true;
            }
        }
    );

    // Сколько выбрано в свёрнутых фильтрах — видно, не раскрывая их
    function updateBadges() {
        const show = (id, text) => {
            $(id).textContent = text;
            $(id).hidden = !text;
        };
        const count = id => selected($(id)).length;
        const total = id => $(id).querySelectorAll('input').length;

        show('badge-operators', total('operators')
            ? `${count('operators')} из ${total('operators')}`
            : '');

        show('badge-marks', [
            count('marks') < total('marks')
                ? `оценки: ${count('marks')} из ${total('marks')}`
                : '',
            count('tags') ? `теги: ${count('tags')}` : ''
        ].filter(Boolean).join(' · '));

        const extra = ['priorities', 'departments', 'user-types']
            .filter(id => !selectedOrAny($(id)).includes('Any')).length +
            ['comment', 'message'].filter(id => $(id).value.trim()).length;

        show('badge-extra', extra ? String(extra) : '');
    }

    app.addEventListener('change', updateBadges);
    app.addEventListener('input', updateBadges);

    function presetRange(name) {
        const today = formatMoscowDate();

        if (name === 'yesterday') {
            const day = shiftDate(today, -1);
            return [day, day];
        }
        if (name === 'week') return [shiftDate(today, -6), today];
        if (name === 'month') return [`${today.slice(0, 8)}01`, today];
        return [today, today];
    }

    /** Подсвечивает быстрый период, если даты ему соответствуют. */
    function syncPresets() {
        let found = false;

        for (const button of $('presets').children) {
            const [from, to] = presetRange(button.dataset.preset);
            const active = !found &&
                $('from').value === from &&
                $('to').value === to;

            found ||= active;
            button.setAttribute('aria-pressed', String(active));
        }
    }

    $('presets').addEventListener('click', event => {
        const name = event.target.closest('button')?.dataset.preset;
        if (!name) return;

        [$('from').value, $('to').value] = presetRange(name);
        periodChanged();
    });

    $('from').addEventListener('change', periodChanged);
    $('to').addEventListener('change', periodChanged);

    action('unknown-themes').addEventListener('click', event =>
        openUnknownThemes(event.currentTarget)
    );

    action('reset-columns').addEventListener('click', () => {
        state.columnFilters.clear();
        popover.hidden = true;
        renderTable();

        if (!analytics.hidden) renderAnalytics();
    });

    action('close').addEventListener(
        'click',
        () => {
            windowElement.style.display =
                'none';

            analytics.hidden = true;
            popover.hidden = true;
            tooltip.hidden = true;
        }
    );

    action('previous').addEventListener(
        'click',
        () => {
            $('from').value = shiftDate(
                $('from').value,
                -1
            );

            $('to').value = shiftDate(
                $('to').value,
                -1
            );

            periodChanged();
        }
    );

    action('next').addEventListener(
        'click',
        () => {
            $('from').value = shiftDate(
                $('from').value,
                1
            );

            $('to').value = shiftDate(
                $('to').value,
                1
            );

            periodChanged();
        }
    );

    action('toggle-operators')
        .addEventListener(
            'click',
            () => {
                const inputs = [
                    ...$('operators')
                        .querySelectorAll(
                            'input'
                        )
                ];

                const choose =
                    inputs.some(
                        input =>
                            !input.checked
                    );

                inputs.forEach(
                    input =>
                        input.checked =
                        choose
                );

                updateBadges();
            }
        );

    action('search')
        .addEventListener(
            'click',
            runSearch
        );

    action('export')
        .addEventListener(
            'click',
            exportVisible
        );

    action('analytics')
        .addEventListener(
            'click',
            () => {
                analytics.hidden =
                    !analytics.hidden;

                if (!analytics.hidden) {
                    renderAnalytics();
                }
            }
        );

    analytics.addEventListener(
        'click',
        event => {
            const control =
                event.target.closest(
                    'button'
                );

            if (!control) return;

            const special =
                control.dataset.aAction;

            if (special === 'close') {
                analytics.hidden = true;
                tooltip.hidden = true;
                return;
            }

            if (special === 'export') {
                exportAnalytics();
                return;
            }

            if (
                special ===
                'select-all'
            ) {
                state.analytics.selected =
                    new Set(
                        availableGroups()
                            .map(group =>
                                group.name
                            )
                    );

                renderAnalytics();
                return;
            }

            if (special === 'top') {
                state.analytics.selected =
                    new Set(
                        availableGroups()
                            .slice(0, CHART_COLORS.length)
                            .map(group => group.name)
                    );

                renderAnalytics();
                return;
            }

            if (special === 'clear') {
                state.analytics.selected
                    .clear();

                renderAnalytics();
                return;
            }

            if (
                control.dataset.group
            ) {
                state.analytics.group =
                    control.dataset.group;

                state.analytics.initializedFor =
                    '';
            }

            if (
                control.dataset.mode
            ) {
                state.analytics.mode =
                    control.dataset.mode;
            }

            if (
                control.dataset.view
            ) {
                state.analytics.view =
                    control.dataset.view;
            }

            if (control.dataset.step) {
                state.analytics.step = Number(control.dataset.step);
            }

            renderAnalytics();
        }
    );

    a$('series-search')
        .addEventListener(
            'input',
            () => {
                renderSeriesControls(
                    availableGroups()
                );
            }
        );

    document.addEventListener(
        'pointerdown',
        event => {
            if (
                !popover.hidden &&
                !popover.contains(
                    event.target
                ) &&
                !event.target.closest(
                    '#AF_Grabber th'
                )
            ) {
                popover.hidden = true;
            }
        }
    );

    document.addEventListener(
        'keydown',
        event => {
            if (
                event.key ===
                'Escape'
            ) {
                popover.hidden = true;
                tooltip.hidden = true;
            }
        }
    );

    /* Перетаскивается только окно аналитики. */
    const handle =
        analytics.querySelector(
            '.ag-analytics-head'
        );

    let drag = null;

    handle.addEventListener(
        'pointerdown',
        event => {
            if (
                event.target.closest(
                    'button'
                )
            ) {
                return;
            }

            const rect =
                analytics
                    .getBoundingClientRect();

            drag = {
                id: event.pointerId,
                x:
                    event.clientX -
                    rect.left,
                y:
                    event.clientY -
                    rect.top
            };

            handle.setPointerCapture(
                event.pointerId
            );

            event.stopPropagation();
        }
    );

    handle.addEventListener(
        'pointermove',
        event => {
            if (
                !drag ||
                drag.id !==
                event.pointerId
            ) {
                return;
            }

            const x = Math.max(
                0,
                Math.min(
                    event.clientX -
                    drag.x,
                    window.innerWidth -
                    analytics.offsetWidth
                )
            );

            const y = Math.max(
                0,
                Math.min(
                    event.clientY -
                    drag.y,
                    window.innerHeight -
                    55
                )
            );

            analytics.style.left =
                `${x}px`;

            analytics.style.top =
                `${y}px`;

            event.stopPropagation();
        }
    );

    handle.addEventListener(
        'pointerup',
        () => drag = null
    );

    handle.addEventListener(
        'pointercancel',
        () => drag = null
    );

    initialize();
    syncPresets();
    updateBadges();

    function selectedThemes() {
        return [
            ...$('theme-list').querySelectorAll(
                'input[name="theme"]:checked'
            )
        ].map(input => input.value);
    }

    // Синхронизирует чекбоксы групп: все подтемы — checked, часть — indeterminate.
    function syncThemeGroups() {
        $('theme-list')
            .querySelectorAll('input[name="theme-group"]')
            .forEach(groupInput => {
                const items = [
                    ...$('theme-list').querySelectorAll(
                        `input[name="theme"][data-group="${groupInput.dataset.group}"]`
                    )
                ];
                const count = items.filter(i => i.checked).length;

                groupInput.checked = count > 0 && count === items.length;
                groupInput.indeterminate = count > 0 && count < items.length;
            });
    }

    function updateThemeLabel() {
        const values = selectedThemes();

        if (values.includes('parseallthemes')) {
            $('theme-label').textContent = 'Все тематики';
            return;
        }

        if (values.length === 1) {
            $('theme-label').textContent =
                values[0] === 'parsenothemes'
                    ? 'Без тематики'
                    : themeNames.get(values[0]) ?? 'Выбрана тематика';
            return;
        }

        $('theme-label').textContent =
            `Выбрано тематик: ${values.length}`;
    }

    $('theme-list').addEventListener('change', event => {
        const changed = event.target;

        const all = $('theme-list').querySelector(
            'input[value="parseallthemes"]'
        );

        // Клик по заголовку группы — выбрать/снять все её подтемы.
        if (changed.matches('input[name="theme-group"]')) {
            $('theme-list')
                .querySelectorAll(
                    `input[name="theme"][data-group="${changed.dataset.group}"]`
                )
                .forEach(input => {
                    input.checked = changed.checked;
                });

            if (changed.checked) all.checked = false;
            if (!selectedThemes().length) all.checked = true;

            syncThemeGroups();
            updateThemeLabel();
            return;
        }

        if (!changed.matches('input[name="theme"]')) {
            return;
        }

        if (changed.value === 'parseallthemes' && changed.checked) {
            $('theme-list')
                .querySelectorAll('input[name="theme"]')
                .forEach(input => {
                    if (input !== all) input.checked = false;
                });
        } else if (changed.checked) {
            all.checked = false;
        }

        // Если пользователь снял все галочки — возвращаем «Все тематики».
        if (!selectedThemes().length) {
            all.checked = true;
        }

        syncThemeGroups();
        updateThemeLabel();
    });

    syncThemeGroups();
    updateThemeLabel();

    // Закрываем список тематик при клике вне него.
    const themeDropdown = app.querySelector('.ag-theme-dropdown');

    document.addEventListener(
        'pointerdown',
        event => {
            if (
                themeDropdown?.open &&
                !themeDropdown.contains(event.target)
            ) {
                themeDropdown.open = false;
            }
        },
        true
    );

    /*
     * Существующая внешняя кнопка может продолжать
     * вызывать getopenGrabberButtonPress().
     */
    window.getopenGrabberButtonPress =
        function () {
            const isVisible =
                getComputedStyle(
                    windowElement
                ).display !== 'none';

            windowElement.style.display =
                isVisible
                    ? 'none'
                    : '';

            if (isVisible) {
                analytics.hidden = true;
                popover.hidden = true;
                tooltip.hidden = true;
                return;
            }

            // Окно стало шире: сохранённое раньше место могло оказаться за краем экрана
            const rect = windowElement.getBoundingClientRect();
            const overflow = rect.right - (window.innerWidth - 12);

            if (overflow > 0) {
                windowElement.style.left =
                    `${Math.max(12, rect.left - overflow)}px`;
            }

            // Список берётся из текущего состояния (кто сейчас в смене).
            // Раньше он грузился один раз и не обновлялся до перезагрузки страницы:
            // вышедшие позже операторы в нём не появлялись.
            const OPERATORS_TTL_MS = 5 * 60 * 1000;
            const stale = !state.operatorsLoadedAt ||
                Date.now() - state.operatorsLoadedAt > OPERATORS_TTL_MS;

            // Страница открыта со вчера, а даты не меняли — ставим сегодня
            const today = formatMoscowDate();
            if (!state.busy && $('from').value === state.autoDate && $('to').value === state.autoDate) {
                $('from').value = $('to').value = state.autoDate = today;
                syncPresets();
            } else if ($('from').value === today && $('to').value === today) {
                state.autoDate = today;
            }

            if (!state.busy && (!state.operators.length || stale || state.operatorsFor !== periodKey())) {
                loadOperators();
            }
        };
})();