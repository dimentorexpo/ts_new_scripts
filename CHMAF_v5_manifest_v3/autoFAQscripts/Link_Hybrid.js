/**
 * Link_Hybrid.js — окно «Ссылки и инструменты» (ТП / КЦ)
 * Visual Style: Corporate Graphite Dark (как Queue.js)
 * Unique Prefix: lkg-
 *
 * Быстрые ссылки, переход по ID, свои кнопки (ПКМ — изменить), версии МП.
 * Структура — по образцу CRM_Helper_v2/Modules/Link.js: справочники данных + рендер.
 */
(function () {
    'use strict';

    const STORAGE_KEY = 'AF_LinksHybrid'; // ключ прежний — свои кнопки пользователей сохраняются

    const esc = chmafEsc;

    const notify = (msg, type) => {
        showCustomAlert?.(msg, type);
    };

    const open = (url) => window.open(url, '_blank', 'noopener');

    /** Только http(s): в свою кнопку нельзя положить javascript:… */
    function normalizeUrl(raw) {
        try {
            const url = new URL(String(raw).trim());
            return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
        } catch (_) {
            return null;
        }
    }

    /** Адрес из диалога: «skyeng.ru/x» дополняем до https://. */
    const completeUrl = (raw) => {
        const text = String(raw).trim();
        return normalizeUrl(/^[\wа-яё-]+(\.[\wа-яё-]+)+([:/?#]|$)/i.test(text) ? `https://${text}` : text);
    };

    /** Flex-админка за ТЕКУЩИЕ сутки по МСК (URL считается в момент клика). */
    function flexAdminTodayUrl() {
        const DAY = 86400;
        const MSK = 3 * 3600;
        const nowSec = Math.floor(Date.now() / 1000);
        const dayStart = Math.floor((nowSec + MSK) / DAY) * DAY - MSK;
        return `https://public-seminars-admin.skyeng.ru/english?dateFrom=${dayStart}&dateTo=${dayStart + DAY - 1}`;
    }

    /* ---------- Иконки (inline SVG, наследуют currentColor) ---------- */

    const svg = (path, size = 15) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

    const ICONS = {
        external: svg('<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>'),
        copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/>'),
        plus: svg('<path d="M12 5v14M5 12h14"/>', 16),
        close: svg('<path d="M6 6l12 12M18 6L6 18"/>', 16),
        link: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
        chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
        edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
        trash: svg('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>')
    };

    /* ---------- Справочник: ТП ---------- */

    // action — вызывает внешнюю функцию ChMAF вместо ссылки
    const TP_LINKS = [
        { id: 'deleteaclnk', top: true, icon: '🗑', label: 'ПД', title: 'Заявка на удаление персональных данных', url: 'https://infra.skyeng.ru/request/create/166' },
        { id: 'knoweledgebase', top: true, icon: '📚', label: 'БЗ', title: 'База знаний в Confluence', url: 'https://confluence.skyeng.tech/pages/viewpage.action?pageId=25407293' },
        { id: 'essayadmin', top: true, icon: '📝', label: 'Эссе', title: 'Админка эссе', url: 'https://api-english.skyeng.ru/admin/platform/openanswer/list' },
        { id: 'resetMMPassword', top: true, icon: '🔐', label: 'MM пароль', title: 'Infra: сброс пароля Mattermost', url: 'https://infra.skyeng.ru/request/create/233' },
        { id: 'GrListData', top: true, icon: '👥', label: 'Список гр.', title: 'Состав группы по ID', action: 'getGrListDataButtonPress' },
        { id: 'minecraftAccs', top: true, icon: '⛏️', label: 'Minecraft', title: 'УЗ Minecraft', url: 'https://disk.yandex.ru/edit/d/ARTwOEreBvxL1L4cDRCvEyPegnqahzm72s0qoIz-cKg6al9hdmhpLVFTZw' },
        { id: 'openIPCheck', top: true, icon: '🌐', label: 'IP инфо', title: 'Окно проверки IP', action: 'toggleIpCheck' },
        { id: 'confbugs', top: true, icon: '🐞', label: 'Баги', title: 'Известные баги на платформе', url: 'https://confluence.skyeng.tech/pages/viewpage.action?pageId=96042583' },
        { id: 'timetable', icon: '📅', label: 'TimeTable', title: 'Timetable', url: 'https://timetable.skyeng.ru/' },
        { id: 'talksadm', icon: '🗣', label: 'Talks', title: 'Talks Admin', url: 'https://vimbox.skyeng.ru/talks/admin/statistics' },
        { id: 'compensNotFairPayments', icon: '🚫', label: 'Честн. оплат', title: 'Форма: нет честных оплат', url: 'https://forms.yandex.ru/cloud/6876066349363940156734b8/?page=1' },
        { id: 'compens', icon: '💸', label: 'Компенсации', title: 'Создание операции компенсации', url: 'https://billing-marketing.skyeng.ru/accrual-operations/create' },
        { id: 'CMS', icon: '🌀', label: 'CMS', title: 'CMS хранилище материалов уроков', url: 'https://cms-vimbox.skyeng.ru/vim' },
        { id: 'kidscms', icon: '🌀', label: 'Kids CMS', title: 'CMS детских предметов', url: 'https://vimbox.skyeng.ru/kids/math/cms/lessons/1' },
        { id: 'useradm', icon: '🛠️', label: 'Админка', title: 'Админка пользователей', url: 'https://id.skyeng.ru/admin/users' },
        { id: 'transactions', icon: '💳', label: 'Поиск платежа', title: 'Поиск транзакций', url: 'https://accounting.skyeng.ru/userpayment/search/transaction' },
        { id: 'billingadm', icon: '🧮', label: 'Начислятор', title: 'Начислятор биллинга', url: 'https://billing-api.skyeng.ru/operations' },
        { id: 'subscribebilling', icon: '🔁', label: 'Подписки', title: 'Биллинг подписок', url: 'https://billing-api.skyeng.ru/subscriptions' },
        { id: 'userfeatures', icon: '🏡', label: 'Фичи', title: 'Фичи (круги) пользователя', url: 'https://vimbox.skyeng.ru/circles/editor' },
        { id: 'testroom', icon: 'ℹ️', label: 'TestRooms', title: 'Тестовые комнаты', url: 'https://confluence.skyeng.tech/pages/viewpage.action?pageId=82244638' },
        { id: 'apelation', icon: '💫', label: 'Апелляции', title: 'Форма апелляций', url: 'https://docs.google.com/forms/d/e/1FAIpQLSdgsb6pte1H1dz15Eb5NjDe0gj3kEnh0hTe6Cgy8d81mT7NUA/viewform' },
        { id: 'browserstack', icon: '🌐', label: 'BrowserStack', title: 'BrowserStack', url: 'https://www.browserstack.com/users/sign_in' },
        { id: 'certificates', icon: '📜', label: 'Сертификаты', title: 'Проверка сертификатов', url: 'https://billing-marketing.skyeng.ru/certificate/certSearch' },
        { id: 'promocodes', icon: '🏷', label: 'Промокоды', title: 'Проверка промокодов', url: 'https://billing-marketing.skyeng.ru/promocode/list' },
        { id: 'helpocentrstud', icon: '📔', label: 'БЗ У', title: 'Help Center для учеников', url: 'https://helpcenter.skyeng.ru/students' },
        { id: 'helpocentrteach', icon: '📗', label: 'БЗ П', title: 'Help Center для преподавателей', url: 'https://helpcenter.skyeng.ru/teachers' },
        { id: 'trshoothing', icon: '🔨', label: 'Траблшутер', title: 'Траблшутер', url: 'https://video-trouble-shooter.skyeng.ru/' },
        { id: 'Synchronizer', icon: '♻️', label: 'Синхрон ДЗ', title: 'Синхронизация ДЗ', url: 'https://learning.skyeng.ru/upsert-history' },
        { id: 'AddRemoveChat', icon: '💬', label: 'Чаты', title: 'Добавить / удалить чат', url: 'https://communications.skyeng.ru/gateway/support/chat-management' },
        { id: 'CheckPrices', icon: '🏷', label: 'Цены', title: 'Check Price — наборы цен', url: 'https://billing-marketing.skyeng.ru/priceSet/list' },
        { id: 'CheckVidConnection', icon: '📹', label: 'Видео', title: 'Проверка видеосервера', url: 'https://video-check.skyeng.ru/' },
        { id: 'goProcash', icon: '💳', label: 'BIN', title: 'Check BIN банка', url: 'https://procash.app/tools/bin-lookup' },
        { id: 'rkKidsTP', icon: '🧒', label: 'РК Kids', title: 'Админка Kids РК (встречи клубов)', url: 'https://group.skyeng.ru/admin/?crudAction=index&crudControllerFqcn=App%5CController%5CAdmin%5CClubKidMeetingCrudController&entityFqcn=App%5CEntity%5CClubMeeting' },
        { id: 'rkAdultsTP', icon: '👥', label: 'РК Adults', title: 'Админка Adults РК (расписание клубов)', url: 'https://skyeng.ru/clubs/admin/schedule' },
        { id: 'flexAdminTP', icon: '🎓', label: 'Flex', title: 'Админка Flex (семинары за сегодня)', url: flexAdminTodayUrl }
    ];

    /* ---------- Справочник: КЦ ---------- */

    const KC_LINKS = [
        { id: 'knoweledgebaseKC', top: true, icon: '📚', label: 'БЗ', title: 'База знаний', url: 'https://confluence.skyeng.tech/display/CSW/Customer+Service+WIKI' },
        { id: 'lessonrecordKC', top: true, icon: '👩‍🏫', label: 'Запись урока', title: 'Запись урока', url: 'https://tramway.skyeng.ru/record' },
        { id: 'skyhomeKC', top: true, icon: '💼', label: 'Skyeng Home', title: 'Skyeng Home', url: 'https://home.skyeng.ru/dashboard' },
        { id: 'timetableKC', icon: '📅', label: 'TimeTable', title: 'Timetable', url: 'https://timetable.skyeng.ru/' },
        { id: 'CalcKC', icon: '🧮', label: 'Калькулятор', title: 'Операции биллинга', url: 'https://billing-api.skyeng.ru/operations' },
        { id: 'nachislyatorKC', icon: '💸', label: 'Начислятор', title: 'Создание операции начисления', url: 'https://billing-marketing.skyeng.ru/accrual-operations/create' },
        { id: 'rassrochKC', icon: '💳', label: 'Рассрочка', title: 'Список рассрочек', url: 'https://accounting.skyeng.ru/credit/list' },
        { id: 'pondpisKC', icon: '🔁', label: 'Подписки', title: 'Биллинг подписок', url: 'https://billing-api.skyeng.ru/subscriptions' },
        { id: 'omniKC', icon: '📩', label: 'Omni', title: 'Omnidesk', url: 'https://skyeng.omnidesk.ru/' },
        { id: 'RKKC', icon: '👥', label: 'РК', title: 'Участники РК', url: 'https://group.skyeng.ru/admin/?crudAction=index&crudControllerFqcn=App%5CController%5CAdmin%5CClubMemberCrudController&signature=V8w5PW8LT3GcoYMoSYzprG1lCW8F5sb5y7Bdrxh08pc' },
        { id: 'rkKidsKC', icon: '🧒', label: 'РК Kids', title: 'Админка Kids РК (встречи клубов)', url: 'https://group.skyeng.ru/admin/?crudAction=index&crudControllerFqcn=App%5CController%5CAdmin%5CClubKidMeetingCrudController&entityFqcn=App%5CEntity%5CClubMeeting' },
        { id: 'rkAdultsKC', icon: '👥', label: 'РК Adults', title: 'Админка Adults РК (расписание клубов)', url: 'https://skyeng.ru/clubs/admin/schedule' },
        { id: 'flexAdminKC', icon: '🎓', label: 'Flex', title: 'Админка Flex (семинары за сегодня)', url: flexAdminTodayUrl },
        { id: 'shablKC', icon: '📝', label: 'Шаблоны', title: 'Таблица шаблонов', url: 'https://docs.google.com/spreadsheets/d/14paTabjaJcRIvlpTQzdGePltiN0bsPaFjFEbn4DD3Ho/edit#gid=410124091' },
        { id: 'narushKC', icon: '⚠️', label: 'Нарушение БП', title: 'Форма нарушения БП', url: 'https://docs.google.com/forms/d/e/1FAIpQLSeAxtdad9yc5iLo-7v4rqMj5M2wdaJKOpzy5X_eWkHqHWY9sg/viewform' },
        { id: 'grafKC', icon: '🗓', label: 'График', title: 'График смен', url: 'https://docs.google.com/spreadsheets/d/1SiD1yfpzIEF8ZafVXnq0Z-hyF0b45aAQ8s6BWgy-s0c/edit#gid=1933422994' }
    ];

    /* ---------- Поля «Переход по ID» (только ТП) ---------- */

    // kind: open — открыть ссылку, copy — скопировать; num — только цифры; from — чей ID взять из открытого чата, если поле пустое
    const TP_FIELDS = [
        { btn: 'benchmark', input: 'cpuname', ph: 'Процессор', kind: 'open', url: 'https://www.cpubenchmark.net/cpu_lookup.php?cpu=', title: 'Название CPU → рейтинг на cpubenchmark' },
        { btn: 'credits', num: true, from: 'studentId', input: 'creditstatus', ph: 'ID У: рассрочки', kind: 'open', url: 'https://billing-api.skyeng.ru/installments?perPage=10&ownerId=', title: 'ID ученика → рассрочки' },
        { btn: 'gotolookip', input: 'iplookup', ph: 'IP адрес', kind: 'open', url: 'https://check-host.net/ip-info?host=', title: 'IP → гео и хостинг' },
        { btn: 'getlgsinfo', num: true, input: 'lgssearch', ph: 'ID группы LGS', kind: 'open', url: 'https://learning-groups-storage.skyeng.ru/group/', suffix: '?cp=(section:participants)', title: 'ID группы → админка LGS' },
        { btn: 'cmsid', input: 'cmsstepid', ph: 'stepUUID в CMS', kind: 'open', url: 'https://content.vimbox.skyeng.ru/cms/step-store/update/id/', title: 'stepUUID → шаг в CMS' },
        { btn: 'getschemes', num: true, from: 'teacherId', input: 'schemesteacher', ph: 'ID П: схемы оплаты', kind: 'open', url: 'https://teacher-incentive.skyeng.ru/incentive/teacher/', title: 'ID преподавателя → схемы вознаграждения' },
        { btn: 'getpushes', num: true, from: 'studentId', input: 'pushes', ph: 'ID У: пуши', kind: 'open', url: 'https://push-notifications.skyeng.ru/cms/logs?page=1&paginateBy=100&userId=', title: 'ID ученика → отправленные пуши' },
        { btn: 'gettrshinfo', input: 'trshooterhash', ph: 'Хеш комнаты', kind: 'open', url: 'https://video-trouble-shooter.skyeng.ru/?hash=', title: 'Хеш комнаты → траблшутер' },
        { btn: 'getenablerAP', num: true, input: 'enablerAP', ph: 'ID услуги: включить АП', kind: 'copy', build: v => `https://pcs.skyeng.ru/cabinet/teacher-selection?educationServiceId=${v}`, msg: 'Ссылка АП скопирована', title: 'Копирует ссылку активации АП' },
    ];

    const FIELD_ICONS = { open: ICONS.external, copy: ICONS.copy };

    /* ---------- Конфиг (свои кнопки + отдел) ---------- */

    function checkIsTP() {
        const data = readJsonLocal('AF_storage_data', {});
        if (typeof scriptAdr !== 'undefined') {
            return ![data.KC_addr, data.KC_addrRzrv].includes(scriptAdr);
        }
        return true;
    }

    function loadConfig() {
        const parsed = readJsonLocal(STORAGE_KEY, null);
        if (parsed && Array.isArray(parsed.customButtons)) return parsed;
        return { version: '1.0', customButtons: [] };
    }

    const config = loadConfig();
    // Отдел всегда актуализируем: оператор мог перейти из ТП в КЦ
    config.isTP = checkIsTP();
    const saveConfig = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    saveConfig();
    /** Берёт свежие настройки: их могла изменить соседняя вкладка. Вызываем перед каждым изменением. */
    const refreshConfig = () => Object.assign(config, { quick: undefined }, loadConfig(), { isTP: config.isTP });

    const isTP = config.isTP;
    const LINKS = isTP ? TP_LINKS : KC_LINKS;
    const linkById = new Map(LINKS.map(b => [b.id, b]));

    /* ---------- Стили ---------- */

    function injectStyles() {
        if (document.getElementById('lkg-styles')) return;
        const style = document.createElement('style');
        style.id = 'lkg-styles';
        style.textContent = `
            #AF_Links .lkg-panel {
                box-sizing: border-box;
                width: ${isTP ? 'min(790px, calc(100vw - 24px))' : 'min(560px, calc(100vw - 24px))'};
                max-width: 100%;
                max-height: calc(100vh - 40px);
                overflow-y: auto;
                padding: 18px !important;
                color: #edf2fb;
                background:
                    radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
                    #111827 !important;
                border: 1px solid #344258 !important;
                border-radius: 18px;
                box-shadow:
                    0 26px 70px rgba(3, 9, 22, .52),
                    inset 0 1px rgba(255, 255, 255, .06) !important;
                font-family: 'Inter', 'SF Pro Display', 'Segoe UI', system-ui, -apple-system, sans-serif;
                position: relative;
                scrollbar-width: thin;
                scrollbar-color: #536a8e transparent;
            }
            #AF_Links .lkg-panel, #AF_Links .lkg-panel * { box-sizing: border-box; }

            /* Шапка */
            #AF_Links .lkg-header {
                display: flex;
                align-items: center;
                gap: 10px;
                margin-bottom: 14px;
                padding-bottom: 14px;
                border-bottom: 1px solid #344258;
                cursor: move;
            }
            #AF_Links .lkg-title {
                display: flex;
                align-items: center;
                gap: 10px;
                padding: 7px 12px;
                color: #a6b4cb;
                background: #182335;
                border: 1px solid #364660;
                border-radius: 10px;
                letter-spacing: .03em;
                font-size: 11px;
                font-weight: 700;
                text-transform: uppercase;
            }
            #AF_Links .lkg-title b { color: #a9c0ff; font-family: 'JetBrains Mono', 'SF Mono', monospace; }
            #AF_Links .lkg-grow { flex: 1 1 auto; }

            /* Кнопки */
            #AF_Links .lkg-btn {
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
                font-family: inherit;
                white-space: nowrap;
                transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
            }
            #AF_Links .lkg-btn:hover:not(:disabled) {
                color: #fff;
                background: #293b56;
                border-color: #7799e2;
                transform: translateY(-1px);
            }
            #AF_Links .lkg-btn:disabled { opacity: .45; cursor: not-allowed; }
            #AF_Links .lkg-btn:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }
            #AF_Links .lkg-btn-sm { min-height: 30px; padding: 5px 10px; font-size: 12px; }

            #AF_Links .lkg-btn-primary {
                color: #eef3ff;
                background: #4268c9;
                border-color: #7293ed;
                box-shadow: 0 5px 15px rgba(58, 96, 205, .22);
            }
            #AF_Links .lkg-btn-primary:hover:not(:disabled) {
                background: #547ce1;
                border-color: #a2b9fa;
                box-shadow: 0 6px 19px rgba(58, 96, 205, .3);
            }
            #AF_Links .lkg-btn-accent {
                color: #cfe0ff;
                background: #293e67;
                border-color: #536fa7;
            }
            #AF_Links .lkg-btn-accent:hover:not(:disabled) {
                background: #395892;
                border-color: #87a9ed;
            }
            /* !important — перебить глобальный #hideMe из CSS/style.css */
            #AF_Links #hideMe {
                min-height: 36px !important;
                width: auto !important;
                padding: 8px 12px !important;
                margin: 0 !important;
                background: rgba(255, 116, 140, .08) !important;
                border: 1px solid rgba(255, 116, 140, .3) !important;
                border-radius: 9px !important;
                color: #ffb0be !important;
            }
            #AF_Links #hideMe:hover { background: rgba(255, 116, 140, .2) !important; }

            /* Секции */
            #AF_Links .lkg-section + .lkg-section {
                margin-top: 14px;
                padding-top: 14px;
                border-top: 1px solid #263349;
            }
            #AF_Links .lkg-section-title {
                margin-bottom: 9px;
                color: #8d9cb6;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: .06em;
                text-transform: uppercase;
            }

            /* Сетка ссылок */
            #AF_Links .lkg-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(118px, 1fr));
                gap: 6px;
            }
            #AF_Links .lkg-link {
                display: flex;
                align-items: center;
                gap: 7px;
                min-width: 0;
                min-height: 34px;
                padding: 6px 9px;
                color: #dce5f5;
                background: #1a2536;
                border: 1px solid #344258;
                border-left: 3px solid #617fbd;
                border-radius: 9px;
                cursor: pointer;
                font-size: 12px; font-weight: 600; line-height: 1.2;
                font-family: inherit;
                text-align: left;
                transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
            }
            #AF_Links .lkg-link:hover {
                color: #fff;
                background: #23334b;
                border-color: #6685be;
                border-left-color: #92afff;
                transform: translateY(-1px);
            }
            #AF_Links .lkg-link.is-action { border-left-color: #c49a4a; }
            #AF_Links .lkg-link.is-action:hover { border-left-color: #f0c674; }
            #AF_Links .lkg-link.is-custom { border-left-color: #4fae8c; border-style: dashed; border-left-style: solid; }
            #AF_Links .lkg-link.is-custom:hover { border-left-color: #7fe0bb; }
            #AF_Links .lkg-link-ico { flex: 0 0 auto; font-size: 15px; line-height: 1; }
            #AF_Links .lkg-svg, .lkg-picker .lkg-svg { width: 1em; height: 1em; display: block; overflow: visible; filter: drop-shadow(0 0 3px currentColor); }
            #AF_Links .lkg-link-ico { display: inline-flex; align-items: center; justify-content: center; }
            .lkg-picker .lkg-link-ico { font-size: 16px; display: inline-flex; align-items: center; flex: 0 0 auto; }
            #AF_Links .lkg-link-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

            /* Строка быстрого доступа (только значки) */
            #AF_Links .lkg-quick {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(66px, 1fr));
                gap: 6px;
            }
            #AF_Links .lkg-link.lkg-quick-btn,
            #AF_Links .lkg-link.lkg-quick-btn:hover {
                border: 1px solid #344258;
            }
            #AF_Links .lkg-link.lkg-quick-btn:hover { border-color: #6685be; }
            #AF_Links .lkg-quick-btn {
                flex-direction: column;
                justify-content: center;
                gap: 4px;
                min-height: 58px;
                padding: 7px 4px;
                text-align: center;
            }
            #AF_Links .lkg-quick-btn .lkg-link-ico { font-size: 19px; }
            #AF_Links .lkg-quick-btn .lkg-link-text { max-width: 100%; font-size: 11px; color: #b9c6dc; }
            #AF_Links .lkg-quick-btn:hover .lkg-link-text { color: #fff; }

            /* Поля «Переход по ID» */
            #AF_Links .lkg-fields {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 6px;
            }
            #AF_Links .lkg-field { display: flex; min-width: 0; }
            #AF_Links .lkg-input {
                flex: 1 1 auto;
                min-width: 0;
                height: 34px;
                padding: 0 10px;
                color: #edf2fb;
                background: #0d1625;
                border: 1px solid #3a4961;
                border-right: none;
                border-radius: 9px 0 0 9px;
                outline: none;
                font-size: 12px;
                font-family: inherit;
                transition: background .2s, border-color .2s, box-shadow .2s;
            }
            #AF_Links .lkg-input:hover:not(:disabled) { background: #142034; border-color: #657caa; }
            #AF_Links .lkg-input:focus {
                background: #142034;
                border-color: #829fff;
                box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
            }
            #AF_Links .lkg-input::placeholder { color: #7d8ca6; }
            #AF_Links .lkg-input:disabled { opacity: .45; cursor: not-allowed; }
            #AF_Links .lkg-input.is-invalid { border-color: #ff748c; box-shadow: 0 0 0 3px rgba(255, 116, 140, .16); }
            #AF_Links .lkg-field-btn {
                flex: 0 0 36px;
                height: 34px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                color: #cfe0ff;
                background: #293e67;
                border: 1px solid #536fa7;
                border-radius: 0 9px 9px 0;
                cursor: pointer;
                transition: background-color .16s ease, border-color .16s ease;
            }
            #AF_Links .lkg-field-btn:hover:not(:disabled) { color: #fff; background: #395892; border-color: #87a9ed; }
            #AF_Links .lkg-field-btn:disabled { opacity: .45; cursor: not-allowed; }

            /* Подвал */
            #AF_Links .lkg-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
            #AF_Links .lkg-label { color: #8d9cb6; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
            #AF_Links .lkg-version { font-family: 'JetBrains Mono', 'SF Mono', monospace; font-size: 11px; color: #b6c9f5; }

            #AF_Links .lkg-panel::-webkit-scrollbar { width: 6px; }
            #AF_Links .lkg-panel::-webkit-scrollbar-thumb { background: #536a8e; border-radius: 4px; }

            /* Редактирование быстрого доступа */
            #AF_Links .lkg-search { flex: 1; max-width: 260px; height: 30px; padding: 0 10px; color: #edf2fb; background: #0d1625; border: 1px solid #3a4961; border-radius: 9px; outline: none; font: 500 12px/1 inherit; font-family: inherit; }
            #AF_Links .lkg-search:focus { border-color: #829fff; }
            #AF_Links .lkg-none { padding: 14px; text-align: center; color: #8d9cb6; font-size: 13px; }
            #AF_Links .lkg-title-row { display: flex; align-items: center; gap: 10px; }
            #AF_Links .lkg-hint { flex: 1; min-width: 0; color: #66748c; font-size: 10px; font-weight: 500; letter-spacing: 0; text-transform: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            #AF_Links .lkg-reset { padding: 2px 8px; color: #8d9cb6; background: transparent; border: 1px solid #344258; border-radius: 7px; cursor: pointer; font: inherit; font-size: 10px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
            #AF_Links .lkg-reset:hover { color: #fff; border-color: #7799e2; }
            #AF_Links .lkg-quick-add { display: flex; align-items: center; justify-content: center; min-height: 58px; color: #6b7c99; background: transparent; border: 1px dashed #3c4d68; border-radius: 9px; cursor: pointer; transition: background-color .16s ease, border-color .16s ease, color .16s ease; }
            #AF_Links .lkg-quick-add:hover { color: #cfe0ff; background: rgba(66, 104, 201, .12); border-color: #7799e2; }
            #AF_Links .lkg-link.is-dragging { opacity: .35; transform: scale(.96); }
            #AF_Links.lkg-dragging .lkg-quick { outline: 1px dashed rgba(119, 153, 226, .5); outline-offset: 4px; border-radius: 11px; }
            #AF_Links .lkg-quick.drop-over { outline: 1px solid #7799e2 !important; background: rgba(66, 104, 201, .08); }
            #AF_Links .lkg-link.drop-target { border-color: #7799e2 !important; background: #2a3f66; box-shadow: 0 0 0 2px rgba(119, 153, 226, .35); transform: scale(1.04); }
            #AF_Links.lkg-dragging #lkg-grid-holder { border-radius: 11px; }
            #AF_Links #lkg-grid-holder.drop-over { outline: 1px dashed #c49a4a; outline-offset: 4px; background: rgba(196, 154, 74, .06); }
            #AF_Links .lkg-help { gap: 5px; }
            .lkg-ctx, .lkg-picker { position: fixed; z-index: var(--z-popover, 2147483000); min-width: 200px; padding: 5px; color: #edf2fb; background: #111827; border: 1px solid #344258; border-radius: 12px; box-shadow: 0 18px 50px rgba(3, 9, 22, .6); font-family: 'Inter', 'SF Pro Display', 'Segoe UI', system-ui, sans-serif; font-size: 12px; }
            .lkg-ctx *, .lkg-picker * { box-sizing: border-box; }
            .lkg-ctx button, .lkg-picker-list button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 10px; color: #dce5f5; background: transparent; border: 0; border-radius: 8px; cursor: pointer; font: inherit; text-align: left; }
            .lkg-ctx button:hover, .lkg-picker-list button:hover { color: #fff; background: #23334b; }
            .lkg-picker { width: 260px; }
            .lkg-picker input { width: 100%; height: 32px; margin-bottom: 5px; padding: 0 10px; color: #edf2fb; background: #0d1625; border: 1px solid #3a4961; border-radius: 8px; outline: none; font: inherit; }
            .lkg-picker input:focus { border-color: #829fff; }
            .lkg-picker-list { max-height: 260px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #536a8e transparent; }
            .lkg-picker-empty { padding: 12px; text-align: center; color: #66748c; }
            .lkg-dialog label.lkg-check { display: flex; align-items: center; gap: 8px; margin-top: 4px; cursor: pointer; }
            .lkg-dialog label.lkg-check input { width: 16px; height: 16px; padding: 0; margin: 0; }
            .lkg-dialog label.lkg-check span { display: inline; margin: 0; color: #cdd8ec; font-size: 12px; font-weight: 500; letter-spacing: 0; text-transform: none; }

            /* Диалог своей кнопки */
            .lkg-dialog-overlay {
                position: fixed;
                inset: 0;
                z-index: var(--z-popover, 2147483000);
                display: flex;
                align-items: center;
                justify-content: center;
                background: rgba(3, 9, 22, .62);
                font-family: 'Inter', 'SF Pro Display', 'Segoe UI', system-ui, -apple-system, sans-serif;
            }
            .lkg-dialog {
                width: min(400px, calc(100vw - 32px));
                color: #edf2fb;
                background:
                    radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
                    #111827;
                border: 1px solid #344258;
                border-radius: 16px;
                box-shadow: 0 26px 70px rgba(3, 9, 22, .52), inset 0 1px rgba(255, 255, 255, .06);
            }
            .lkg-dialog * { box-sizing: border-box; }
            .lkg-dialog-body { padding: 18px 18px 6px; }
            .lkg-dialog-title { font-size: 15px; font-weight: 700; color: #f0f4fb; margin-bottom: 4px; }
            .lkg-dialog-msg { font-size: 12px; color: #8d9cb6; margin-bottom: 14px; }
            .lkg-dialog label { display: block; margin-bottom: 10px; }
            .lkg-dialog label span { display: block; margin-bottom: 4px; color: #8d9cb6; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
            .lkg-dialog input {
                width: 100%;
                height: 36px;
                padding: 0 10px;
                color: #edf2fb;
                background: #0d1625;
                border: 1px solid #3a4961;
                border-radius: 9px;
                outline: none;
                font-size: 13px;
                font-family: inherit;
            }
            .lkg-dialog input:focus { background: #142034; border-color: #829fff; box-shadow: 0 0 0 3px rgba(110, 152, 247, .16); }
            .lkg-dialog input.is-invalid { border-color: #ff748c; }
            .lkg-dialog-foot { display: flex; gap: 8px; justify-content: flex-end; padding: 12px 18px 18px; }
            .lkg-dialog-foot button {
                min-height: 34px;
                padding: 7px 14px;
                color: #dce5f5;
                background: #1b283c;
                border: 1px solid #3c4d68;
                border-radius: 9px;
                cursor: pointer;
                font-size: 13px; font-weight: 600;
                font-family: inherit;
            }
            .lkg-dialog-foot button:hover { color: #fff; background: #293b56; border-color: #7799e2; }
            .lkg-dialog-foot .is-primary { color: #eef3ff; background: #4268c9; border-color: #7293ed; }
            .lkg-dialog-foot .is-primary:hover { background: #547ce1; border-color: #a2b9fa; }
            .lkg-dialog-foot .is-danger { margin-right: auto; color: #ffb0be; background: rgba(255, 116, 140, .08); border-color: rgba(255, 116, 140, .3); }
            .lkg-dialog-foot .is-danger:hover { background: rgba(255, 116, 140, .2); border-color: rgba(255, 116, 140, .55); }
        `;
        document.head.appendChild(style);
    }

    /* ---------- Разметка ---------- */

    /* ---------- Быстрый доступ: состав и порядок настраивает сам оператор ---------- */

    const DEPT = isTP ? 'tp' : 'kc';
    const defaultQuickIds = () => LINKS.filter(b => b.top).map(b => b.id);

    /** Кнопка по id: встроенная или своя (в быстром доступе может быть любая). */
    function itemById(id) {
        const builtin = linkById.get(id);
        if (builtin) return { ...builtin, kind: 'builtin' };
        const c = config.customButtons.find(b => b.id === id);
        return c ? { id: c.id, icon: c.icon, label: c.title, title: c.title, url: c.url, kind: 'custom' } : null;
    }

    function getQuickIds() {
        const saved = config.quick && Array.isArray(config.quick[DEPT]) ? config.quick[DEPT] : null;
        return (saved || defaultQuickIds()).filter((id, i, arr) => itemById(id) && arr.indexOf(id) === i);
    }

    function setQuickIds(ids) {
        config.quick = { ...(config.quick || {}), [DEPT]: ids };
        saveConfig();
        renderAll();
    }

    /* ---------- SVG-иконки встроенных кнопок (стиль Lucide, ISC); пользовательские кнопки остаются с эмодзи ---------- */
    const ICON_SHAPES = {"trash": "<path d=\"M3 6h18\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/><path d=\"M10 11v6\"/><path d=\"M14 11v6\"/>","books": "<path d=\"M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z\"/><path d=\"M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z\"/>","pen": "<path d=\"M12 20h9\"/><path d=\"M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z\"/>","lock": "<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\"/><path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/><path d=\"M12 15v2\"/>","users": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.87\"/><path d=\"M16 3.13a4 4 0 0 1 0 7.75\"/>","cube": "<path d=\"M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z\"/><path d=\"m3.3 7 8.7 5 8.7-5\"/><path d=\"M12 22V12\"/>","globe": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/><path d=\"M2 12h20\"/>","bug": "<path d=\"m8 2 1.88 1.88\"/><path d=\"M14.12 3.88 16 2\"/><path d=\"M9 7.13v-1a3.003 3.003 0 1 1 6 0v1\"/><path d=\"M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6\"/><path d=\"M12 20v-9\"/><path d=\"M6.53 9C4.6 8.8 3 7.1 3 5\"/><path d=\"M6 13H2\"/><path d=\"M3 21c0-2.1 1.7-3.9 3.8-4\"/><path d=\"M20.97 5c0 2.1-1.6 3.8-3.5 4\"/><path d=\"M22 13h-4\"/><path d=\"M17.2 17c2.1.1 3.8 1.9 3.8 4\"/>","calendar": "<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/><path d=\"M8 14h.01\"/><path d=\"M12 14h.01\"/><path d=\"M16 14h.01\"/><path d=\"M8 18h.01\"/><path d=\"M12 18h.01\"/>","chat": "<path d=\"M7.9 20A9 9 0 1 0 4 16.1L2 22Z\"/><path d=\"M8 11h8\"/><path d=\"M8 15h5\"/>","ban": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m4.9 4.9 14.2 14.2\"/>","cash": "<rect width=\"20\" height=\"12\" x=\"2\" y=\"6\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/><path d=\"M6 12h.01M18 12h.01\"/>","layers": "<path d=\"m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z\"/><path d=\"m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65\"/><path d=\"m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65\"/>","wrench": "<path d=\"M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z\"/>","card": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"5\" rx=\"2\"/><path d=\"M2 10h20\"/><path d=\"M6 15h4\"/>","calc": "<rect width=\"16\" height=\"20\" x=\"4\" y=\"2\" rx=\"2\"/><path d=\"M8 6h8\"/><path d=\"M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M16 14v4M12 18h.01M8 18h.01\"/>","repeat": "<path d=\"m17 2 4 4-4 4\"/><path d=\"M3 11v-1a4 4 0 0 1 4-4h14\"/><path d=\"m7 22-4-4 4-4\"/><path d=\"M21 13v1a4 4 0 0 1-4 4H3\"/>","toggle": "<rect width=\"20\" height=\"12\" x=\"2\" y=\"6\" rx=\"6\"/><circle cx=\"16\" cy=\"12\" r=\"2.5\"/>","info": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4\"/><path d=\"M12 8h.01\"/>","scale": "<path d=\"m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z\"/><path d=\"m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z\"/><path d=\"M7 21h10\"/><path d=\"M12 3v18\"/><path d=\"M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2\"/>","monitor": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><path d=\"M8 21h8\"/><path d=\"M12 17v4\"/>","award": "<path d=\"m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526\"/><circle cx=\"12\" cy=\"8\" r=\"6\"/>","tag": "<path d=\"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z\"/><circle cx=\"7.5\" cy=\"7.5\" r=\".6\" fill=\"currentColor\"/>","cap": "<path d=\"M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z\"/><path d=\"M22 10v6\"/><path d=\"M6 12.5V16a6 3 0 0 0 12 0v-3.5\"/>","hammer": "<path d=\"m15 12-8.373 8.373a1 1 0 1 1-3-3L12 9\"/><path d=\"m18 15 4-4\"/><path d=\"m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172V7l-2.26-2.26a6 6 0 0 0-4.202-1.756L9 2.96l.92.82A6.18 6.18 0 0 1 12 8.4V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5\"/>","sync": "<path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"/><path d=\"M21 3v5h-5\"/><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"/><path d=\"M8 16H3v5\"/>","video": "<path d=\"m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5\"/><rect x=\"2\" y=\"6\" width=\"14\" height=\"12\" rx=\"2\"/>","smile": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M8 14s1.5 2 4 2 4-2 4-2\"/><path d=\"M9 9h.01\"/><path d=\"M15 9h.01\"/>","present": "<path d=\"M2 3h20\"/><path d=\"M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3\"/><path d=\"m7 21 5-5 5 5\"/>","brief": "<path d=\"M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16\"/><rect width=\"20\" height=\"14\" x=\"2\" y=\"6\" rx=\"2\"/>","mail": "<rect width=\"20\" height=\"16\" x=\"2\" y=\"4\" rx=\"2\"/><path d=\"m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7\"/>","doc": "<path d=\"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z\"/><path d=\"M14 2v4a2 2 0 0 0 2 2h4\"/><path d=\"M10 9H8\"/><path d=\"M16 13H8\"/><path d=\"M16 17H8\"/>","alert": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>"};
    const ICON_BY_ID = {"deleteaclnk": ["trash", "#fb7185"], "knoweledgebase": ["books", "#7dd3fc"], "essayadmin": ["pen", "#fdba74"], "resetMMPassword": ["lock", "#fbbf24"], "GrListData": ["users", "#c4b5fd"], "minecraftAccs": ["cube", "#86efac"], "openIPCheck": ["globe", "#38bdf8"], "confbugs": ["bug", "#f472b6"], "timetable": ["calendar", "#7dd3fc"], "talksadm": ["chat", "#5eead4"], "compensNotFairPayments": ["ban", "#fb7185"], "compens": ["cash", "#86efac"], "CMS": ["layers", "#a78bfa"], "kidscms": ["layers", "#c4b5fd"], "useradm": ["wrench", "#fdba74"], "transactions": ["card", "#38bdf8"], "billingadm": ["calc", "#fbbf24"], "subscribebilling": ["repeat", "#5eead4"], "userfeatures": ["toggle", "#86efac"], "testroom": ["info", "#7dd3fc"], "apelation": ["scale", "#fbbf24"], "browserstack": ["monitor", "#fb923c"], "certificates": ["award", "#fcd34d"], "promocodes": ["tag", "#f9a8d4"], "helpocentrstud": ["books", "#c4b5fd"], "helpocentrteach": ["books", "#86efac"], "trshoothing": ["hammer", "#fdba74"], "Synchronizer": ["sync", "#86efac"], "AddRemoveChat": ["chat", "#7dd3fc"], "CheckPrices": ["tag", "#fbbf24"], "CheckVidConnection": ["video", "#f472b6"], "goProcash": ["card", "#5eead4"], "rkKidsTP": ["smile", "#fbbf24"], "rkAdultsTP": ["users", "#c4b5fd"], "flexAdminTP": ["present", "#fb7185"], "knoweledgebaseKC": ["books", "#7dd3fc"], "lessonrecordKC": ["video", "#f472b6"], "skyhomeKC": ["brief", "#fdba74"], "timetableKC": ["calendar", "#7dd3fc"], "CalcKC": ["calc", "#fbbf24"], "nachislyatorKC": ["cash", "#86efac"], "rassrochKC": ["card", "#38bdf8"], "pondpisKC": ["repeat", "#5eead4"], "omniKC": ["mail", "#7dd3fc"], "RKKC": ["users", "#c4b5fd"], "rkKidsKC": ["smile", "#fbbf24"], "rkAdultsKC": ["users", "#c4b5fd"], "flexAdminKC": ["present", "#fb7185"], "shablKC": ["doc", "#fdba74"], "narushKC": ["alert", "#fbbf24"], "grafKC": ["calendar", "#86efac"]};
    function iconHtml(item) {
        if (item.kind === 'custom') return esc(item.icon);
        if (localStorage.getItem('newIconsLinks') === '0') return item.icon; // переключатель в настройках: прежние эмодзи
        const d = ICON_BY_ID[item.id];
        if (!d || !ICON_SHAPES[d[0]]) return item.icon; // нет SVG — прежний эмодзи
        return `<svg class="lkg-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="color:${d[1]}" aria-hidden="true">${ICON_SHAPES[d[0]]}</svg>`;
    }

    function linkBtnHtml(item, quick) {
        const custom = item.kind === 'custom';
        const idAttr = custom ? `data-custom-id="${esc(item.id)}"` : `id="${esc(item.id)}"`;
        const cls = `lkg-link${quick ? ' lkg-quick-btn' : ''}${item.action ? ' is-action' : ''}${custom ? ' is-custom' : ''}`;
        const tip = `${item.title} — правый клик: меню, можно перетащить`;
        return `<button type="button" class="${cls}" ${idAttr} data-lid="${esc(item.id)}" draggable="true" title="${esc(tip)}">` +
            `<span class="lkg-link-ico">${iconHtml(item)}</span><span class="lkg-link-text">${esc(item.label)}</span></button>`;
    }

    let query = ''; // поиск по всем кнопкам, вместе с быстрым доступом и своими

    function linksGridHtml() {
        if (query) {
            const all = [...LINKS, ...config.customButtons].map(b => itemById(b.id));
            const found = all.filter(b => query.split(/\s+/).every(word => `${b.label} ${b.title}`.toLowerCase().includes(word)));
            return found.length ? `<div class="lkg-grid">${found.map(b => linkBtnHtml(b, false)).join('')}</div>` : '<div class="lkg-none">Ничего не найдено</div>';
        }
        const inQuick = new Set(getQuickIds());
        const base = LINKS.filter(b => !inQuick.has(b.id)).map(b => linkBtnHtml({ ...b, kind: 'builtin' }, false));
        const own = config.customButtons.filter(b => !inQuick.has(b.id)).map(b => linkBtnHtml(itemById(b.id), false));
        return `<div class="lkg-grid">${base.concat(own).join('')}</div>`;
    }

    const quickHtml = () => `<div class="lkg-quick" id="lkg-quick">${getQuickIds().map(id => linkBtnHtml(itemById(id), true)).join('')}` +
        `<button type="button" class="lkg-quick-add" id="lkg-quick-add" title="Добавить в быстрый доступ (или перетащите сюда кнопку)">${ICONS.plus}</button></div>`;

    const fieldsHtml = () => `<div class="lkg-fields">${TP_FIELDS.map(f => `
        <div class="lkg-field">
            <input class="lkg-input" id="${f.input}" placeholder="${esc(f.ph)}" title="${esc(f.title)}${f.from ? '. Пустое поле — ID из открытого чата' : ''}" autocomplete="off"${f.num ? ' inputmode="numeric"' : ''}>
            <button type="button" class="lkg-field-btn" id="${f.btn}" title="${esc(f.title)}" aria-label="${esc(f.title)}">${FIELD_ICONS[f.kind]}</button>
        </div>`).join('')}</div>`;

    function panelHtml() {
        const tpExtra = isTP ? `
            <div class="lkg-section">
                <div class="lkg-section-title">Переход по ID</div>
                ${fieldsHtml()}
            </div>
            <div class="lkg-section lkg-foot">
                <button type="button" class="lkg-btn lkg-btn-sm lkg-btn-accent" id="restartlesson" title="Скопировать setStatus('classwork')">${ICONS.copy} Classwork</button>
                <button type="button" class="lkg-btn lkg-btn-sm lkg-btn-primary" id="openGrabber" title="Открыть Grabber">${ICONS.chart} Grabber</button>
                <span class="lkg-grow"></span>
                <span class="lkg-label">Версии МП</span>
                <button type="button" class="lkg-btn lkg-btn-sm lkg-version" id="curVeriOS" title="Актуальная версия iOS. Клик — App Store">iOS: …</button>
                <button type="button" class="lkg-btn lkg-btn-sm lkg-version" id="curVerAndroid" title="Актуальная версия Android. Клик — Google Play">Android: …</button>
                <button type="button" class="lkg-btn lkg-btn-sm lkg-help" id="faqext" title="Инструкция по ChMAF">${svg('<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4.5"/><path d="M12 17.5h.01"/>')} Инструкция</button>
            </div>` : '';

        return `
            <div class="lkg-panel" id="lkg-container">
                <div class="lkg-header chmaf-drag-handle" id="lkg-drag-handle">
                    <button type="button" class="lkg-btn buttonHide" id="hideMe" title="Скрыть окно" aria-label="Скрыть окно">${ICONS.close}</button>
                    <div class="lkg-title">${ICONS.link} Ссылки и инструменты <b>${isTP ? 'ТП' : 'КЦ'}</b></div>
                    <span class="lkg-grow"></span>
                    <button type="button" class="lkg-btn lkg-btn-accent" id="add-custom-btn" title="Добавить свою кнопку-ссылку">${ICONS.plus} Кнопка</button>
                </div>
                <div class="lkg-section">
                    <div class="lkg-section-title lkg-title-row">
                        <span>Быстрый доступ</span>
                        <span class="lkg-hint">перетащите кнопку на другую — они поменяются местами · правый клик — меню</span>
                        <button type="button" class="lkg-reset" id="lkg-quick-reset" title="Вернуть набор кнопок по умолчанию">Сбросить</button>
                    </div>
                    <div id="lkg-quick-holder">${quickHtml()}</div>
                </div>
                <div class="lkg-section">
                    <div class="lkg-section-title lkg-title-row"><span>Ссылки</span>
                        <input class="lkg-search" id="lkg-search" placeholder="Найти ссылку…" title="Enter — открыть первую, Esc — очистить" autocomplete="off"></div>
                    <div id="lkg-grid-holder">${linksGridHtml()}</div>
                </div>
                ${tpExtra}
            </div>`;
    }

    /* ---------- Действия ---------- */

    const ACTIONS = {
        getGrListDataButtonPress: () => typeof getGrListDataButtonPress === 'function' && getGrListDataButtonPress(),
        toggleIpCheck: () => {
            const panel = document.getElementById('AF_IpCheck');
            if (panel) panel.style.display = panel.style.display === '' ? 'none' : '';
        }
    };

    async function copyText(text) {
        if (typeof copyToClipboard === 'function') {
            try { await copyToClipboard(text); return true; } catch (_) { return false; }
        }
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch (_) {
            return false;
        }
    }

    function renderGrid() {
        const holder = document.getElementById('lkg-grid-holder');
        if (holder) holder.innerHTML = linksGridHtml();
    }

    function renderAll() {
        const quick = document.getElementById('lkg-quick-holder');
        if (quick) quick.innerHTML = quickHtml();
        renderGrid();
    }

    window.addEventListener('storage', (e) => { // изменили в другой вкладке
        if (e.key !== STORAGE_KEY) return;
        refreshConfig();
        renderAll();
    });

    // Переключатель «Новые иконки → Ссылки и инструменты» (Settings.js) — перерисовать без перезагрузки
    window.addEventListener('chmaf:icons-mode', () => { try { renderAll(); } catch { /* окно ещё не создано */ } });

    /* ---------- Диалог своей кнопки ---------- */

    function editCustomButton(existing) {
        const overlay = document.createElement('div');
        overlay.className = 'lkg-dialog-overlay';
        overlay.innerHTML = `
            <div class="lkg-dialog" role="dialog" aria-modal="true">
                <div class="lkg-dialog-body">
                    <div class="lkg-dialog-title">${existing ? `${ICONS.edit} Изменить кнопку` : `${ICONS.plus} Новая кнопка`}</div>
                    <div class="lkg-dialog-msg">Кнопка появится в разделе «Ссылки» или в быстром доступе. Правый клик по ней — меню.</div>
                    <label><span>Название</span><input id="lkg-btn-title" maxlength="40" placeholder="Моя ссылка"></label>
                    <label><span>Значок (эмодзи)</span><input id="lkg-btn-icon" maxlength="8" placeholder="🔗"></label>
                    <label><span>Адрес</span><input id="lkg-btn-url" placeholder="https://…"></label>
                    <label class="lkg-check"><input type="checkbox" id="lkg-btn-quick"><span>Показывать в быстром доступе</span></label>
                </div>
                <div class="lkg-dialog-foot">
                    ${existing ? '<button type="button" class="is-danger" id="lkg-btn-delete">Удалить</button>' : ''}
                    <button type="button" id="lkg-btn-cancel">Отмена</button>
                    <button type="button" class="is-primary" id="lkg-btn-save">Сохранить</button>
                </div>
            </div>`;

        const $ = sel => overlay.querySelector(sel);
        $('#lkg-btn-title').value = existing ? existing.title : '';
        $('#lkg-btn-icon').value = existing ? existing.icon : '';
        $('#lkg-btn-url').value = existing ? existing.url : '';
        $('#lkg-btn-quick').checked = !!existing && getQuickIds().includes(existing.id);

        const close = () => overlay.remove();
        $('#lkg-btn-cancel').onclick = close;
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
        overlay.addEventListener('keydown', e => {
            if (e.key === 'Escape') close();
            // Enter на «Отмена» и «Удалить» нажимает саму кнопку
            if (e.key === 'Enter' && e.target.matches('input:not([type="checkbox"])')) { e.preventDefault(); $('#lkg-btn-save').click(); }
        });

        $('#lkg-btn-save').onclick = () => {
            const title = $('#lkg-btn-title').value.trim();
            const icon = $('#lkg-btn-icon').value.trim() || '🔗';
            const url = completeUrl($('#lkg-btn-url').value);
            $('#lkg-btn-title').classList.toggle('is-invalid', !title);
            $('#lkg-btn-url').classList.toggle('is-invalid', !url);
            if (!title || !url) {
                notify('Нужны название и адрес сайта, например skyeng.ru/page', 'warning');
                return;
            }
            refreshConfig();
            const current = existing && config.customButtons.find(b => b.id === existing.id);
            let id;
            if (current) { Object.assign(current, { title, icon, url }); id = current.id; }
            else { id = `custom-${Date.now()}`; config.customButtons.push({ id, title, icon, url }); }
            const ids = getQuickIds();
            const wantQuick = $('#lkg-btn-quick').checked;
            if (wantQuick && !ids.includes(id)) ids.push(id);
            const next = wantQuick ? ids : ids.filter(x => x !== id);
            setQuickIds(next); // сохраняет конфиг и перерисовывает быстрый доступ и «Ссылки»
            close();
        };

        if (existing) {
            const delBtn = $('#lkg-btn-delete');
            let armed = false;
            delBtn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                // Подтверждение прямо в диалоге: 1-й клик — вопрос, 2-й — удаление.
                if (!armed) {
                    armed = true;
                    delBtn.textContent = 'Точно удалить?';
                    setTimeout(() => {
                        armed = false;
                        if (delBtn.isConnected) delBtn.textContent = 'Удалить';
                    }, 4000);
                    return;
                }
                refreshConfig();
                config.customButtons = config.customButtons.filter(b => b.id !== existing.id);
                setQuickIds(getQuickIds().filter(x => x !== existing.id));
                close();
                notify?.('Кнопка удалена');
            });
        }

        document.body.appendChild(overlay);
        $('#lkg-btn-title').focus();
    }

    /* ---------- Версии мобильных приложений ---------- */

    let versionsPromise = null;

    function loadVersions() {
        if (versionsPromise) return versionsPromise;
        const iosEl = document.getElementById('curVeriOS');
        const andEl = document.getElementById('curVerAndroid');
        if (!iosEl || !andEl) return Promise.resolve();

        versionsPromise = fetch('https://script.google.com/macros/s/AKfycbwgym7WoXavCcMa7mpzlA4GHGncpWixKwyxhSJT1TU8tZg4KmRemyZqyQ3c5G2cKTxDrQ/exec')
            .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
            .then(data => {
                const v = data && data.result;
                if (!v || !v[0] || !v[1]) throw new Error('пустой ответ');
                iosEl.textContent = `${v[1][0]} (${v[1][1]})`;
                andEl.textContent = `${v[0][0]} (${v[0][1]})`;
            })
            .catch(err => {
                console.warn('[Link_Hybrid] версии приложений не загружены:', err);
                iosEl.textContent = 'iOS: нет данных';
                andEl.textContent = 'Android: нет данных';
                versionsPromise = null; // повторим при следующем открытии
            });
        return versionsPromise;
    }

    /* ---------- Редактирование быстрого доступа: drag&drop, меню, выбор из списка ---------- */

    let ctxMenu = null;
    let picker = null;
    const closeCtx = () => { if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; } };
    const closePicker = () => { if (picker) { picker.remove(); picker = null; } };

    function placePopup(el, x, y) {
        document.body.appendChild(el);
        const r = el.getBoundingClientRect();
        el.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
        el.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
    }

    function resetQuick(btn) {
        // Два клика: первый спрашивает, второй сбрасывает
        if (!btn.dataset.armed) {
            btn.dataset.armed = '1';
            btn.textContent = 'Точно?';
            setTimeout(() => { delete btn.dataset.armed; if (btn.isConnected) btn.textContent = 'Сбросить'; }, 3000);
            return;
        }
        refreshConfig();
        config.quick = { ...(config.quick || {}), [DEPT]: null };
        saveConfig();
        renderAll();
        notify('Быстрый доступ сброшен');
    }

    function openCtx(btn, x, y) {
        closeCtx(); closePicker();
        const id = btn.dataset.lid;
        const item = itemById(id);
        if (!item) return;
        const ids = getQuickIds();
        const idx = ids.indexOf(id);
        const rows = [idx >= 0 ? ['rm', 'Убрать из быстрого доступа'] : ['add', 'Добавить в быстрый доступ']];
        if (idx > 0) rows.push(['left', '← Сдвинуть влево']);
        if (idx >= 0 && idx < ids.length - 1) rows.push(['right', 'Сдвинуть вправо →']);
        if (item.kind === 'custom') rows.push(['edit', 'Изменить…']);

        ctxMenu = document.createElement('div');
        ctxMenu.className = 'lkg-ctx';
        ctxMenu.innerHTML = rows.map(([act, text]) => `<button type="button" data-act="${act}">${esc(text)}</button>`).join('');
        ctxMenu.addEventListener('click', ev => {
            const act = ev.target.closest('[data-act]')?.dataset.act;
            if (!act) return;
            closeCtx();
            refreshConfig();
            const list = getQuickIds();
            const i = list.indexOf(id);
            if (act === 'add') list.push(id);
            else if (act === 'rm') list.splice(i, 1);
            else if (act === 'left') [list[i - 1], list[i]] = [list[i], list[i - 1]];
            else if (act === 'right') [list[i + 1], list[i]] = [list[i], list[i + 1]];
            else if (act === 'edit') { editCustomButton(config.customButtons.find(b => b.id === id)); return; }
            setQuickIds(list);
        });
        placePopup(ctxMenu, x, y);
    }

    function openPicker(anchor) {
        closeCtx(); closePicker();
        const inQuick = new Set(getQuickIds());
        const pool = [
            ...LINKS.filter(b => !inQuick.has(b.id)).map(b => ({ ...b, kind: 'builtin' })),
            ...config.customButtons.filter(b => !inQuick.has(b.id)).map(b => itemById(b.id))
        ];
        picker = document.createElement('div');
        picker.className = 'lkg-picker';
        picker.innerHTML = '<input placeholder="Найти кнопку…" autocomplete="off"><div class="lkg-picker-list"></div>';
        const list = picker.querySelector('.lkg-picker-list');
        const fill = () => {
            const q = picker.querySelector('input').value.trim().toLowerCase();
            const rows = pool.filter(it => !q || it.label.toLowerCase().includes(q) || String(it.title).toLowerCase().includes(q));
            list.innerHTML = rows.length
                ? rows.map(it => `<button type="button" data-pick="${esc(it.id)}"><span class="lkg-link-ico">${iconHtml(it)}</span><span>${esc(it.label)}</span></button>`).join('')
                : '<div class="lkg-picker-empty">Все кнопки уже в быстром доступе</div>';
        };
        fill();
        picker.querySelector('input').addEventListener('input', fill);
        list.addEventListener('click', ev => {
            const id = ev.target.closest('[data-pick]')?.dataset.pick;
            if (!id) return;
            closePicker();
            refreshConfig();
            setQuickIds([...getQuickIds(), id]);
        });
        const r = anchor.getBoundingClientRect();
        placePopup(picker, r.left, r.bottom + 6);
        picker.querySelector('input').focus();
    }

    function setupQuickEditing(win) {
        let drag = null; // { id, from: 'quick' | 'grid' }
        const targets = e => ({
            slot: e.target.closest('#lkg-quick .lkg-link[data-lid]'),
            quick: e.target.closest('#lkg-quick'),
            grid: e.target.closest('#lkg-grid-holder')
        });
        const clearDnd = () => {
            win.classList.remove('lkg-dragging');
            win.querySelectorAll('.is-dragging, .drop-target, .drop-over').forEach(el => el.classList.remove('is-dragging', 'drop-target', 'drop-over'));
        };

        win.addEventListener('dragstart', e => {
            const btn = e.target.closest('.lkg-link[data-lid]');
            if (!btn) return;
            drag = { id: btn.dataset.lid, from: btn.closest('#lkg-quick') ? 'quick' : 'grid' };
            e.dataTransfer.effectAllowed = 'move';
            try { e.dataTransfer.setData('text/plain', drag.id); } catch (_) { /* не критично */ }
            closeCtx(); closePicker();
            btn.classList.add('is-dragging');
            win.classList.add('lkg-dragging');
        });
        win.addEventListener('dragend', () => { drag = null; clearDnd(); });

        win.addEventListener('dragover', e => {
            if (!drag) return;
            const { slot, quick, grid } = targets(e);
            const canDrop = quick || (grid && drag.from === 'quick');
            if (!canDrop) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            win.querySelectorAll('.drop-target, .drop-over').forEach(el => el.classList.remove('drop-target', 'drop-over'));
            if (slot && slot.dataset.lid !== drag.id) slot.classList.add('drop-target');
            else if (quick && !slot) quick.classList.add('drop-over');
            else if (grid) grid.classList.add('drop-over');
        });

        win.addEventListener('drop', e => {
            if (!drag) return;
            const { slot, quick, grid } = targets(e);
            refreshConfig();
            const ids = getQuickIds();
            const from = ids.indexOf(drag.id);
            if (slot && slot.dataset.lid !== drag.id) {
                const to = ids.indexOf(slot.dataset.lid);
                if (from >= 0) [ids[from], ids[to]] = [ids[to], ids[from]]; // две кнопки быстрого доступа меняются местами
                else ids[to] = drag.id; // кнопка из «Ссылок» занимает место, а прежняя уходит в «Ссылки»
            } else if (quick && !slot) {
                if (from >= 0) ids.push(ids.splice(from, 1)[0]); else ids.push(drag.id);
            } else if (grid && from >= 0) {
                ids.splice(from, 1); // перетащили из быстрого доступа обратно в «Ссылки»
            } else {
                return;
            }
            e.preventDefault();
            drag = null;
            clearDnd();
            setQuickIds(ids);
        });

        win.addEventListener('contextmenu', e => {
            const btn = e.target.closest('.lkg-link[data-lid]');
            if (!btn) return;
            e.preventDefault();
            openCtx(btn, e.clientX, e.clientY);
        });

        document.addEventListener('mousedown', e => {
            if (ctxMenu && !e.target.closest('.lkg-ctx')) closeCtx();
            if (picker && !e.target.closest('.lkg-picker') && !e.target.closest('#lkg-quick-add')) closePicker();
        }, true);
        document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeCtx(); closePicker(); } });
    }

    /* ---------- События ---------- */

    function attachEvents(win) {
        // Делегирование: переживает перерисовку сетки
        win.addEventListener('click', e => {
            if (e.target.closest('#lkg-quick-add')) { openPicker(e.target.closest('#lkg-quick-add')); return; }
            const resetBtn = e.target.closest('#lkg-quick-reset');
            if (resetBtn) { resetQuick(resetBtn); return; }
            const btn = e.target.closest('.lkg-link');
            if (!btn) return;
            if (btn.dataset.customId) {
                const item = config.customButtons.find(b => b.id === btn.dataset.customId);
                const url = item && normalizeUrl(item.url);
                if (url) open(url);
                return;
            }
            const item = linkById.get(btn.id);
            if (!item) return;
            if (item.action) ACTIONS[item.action]?.();
            else if (item.url) open(typeof item.url === 'function' ? item.url() : item.url);
        });

        setupQuickEditing(win);

        const search = document.getElementById('lkg-search');
        const find = (value) => { search.value = value; query = value.trim().toLowerCase(); renderGrid(); };
        search.addEventListener('input', () => find(search.value));
        search.addEventListener('keydown', e => {
            if (e.key === 'Escape' && search.value) { e.stopPropagation(); find(''); }
            if (e.key !== 'Enter' || !query) return;
            const first = document.querySelector('#lkg-grid-holder .lkg-link');
            if (first) { first.click(); find(''); }
        });

        document.getElementById('add-custom-btn').onclick = () => editCustomButton(null);

        if (!isTP) return;

        document.getElementById('faqext').onclick = () => open('https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971');

        TP_FIELDS.forEach(f => {
            const buttonEl = document.getElementById(f.btn);
            const inputEl = document.getElementById(f.input);
            if (!buttonEl || !inputEl) return;

            const run = async () => {
                const value = inputEl.value.trim() || (f.from && cxChatUser()[f.from]) || '';
                if (!value) {
                    inputEl.classList.add('is-invalid');
                    inputEl.focus();
                    setTimeout(() => inputEl.classList.remove('is-invalid'), 1200);
                    return;
                }
                const encoded = encodeURIComponent(value);
                if (f.kind === 'copy') {
                    if (await copyText(f.build(encoded))) notify(f.msg);
                    else notify('Не удалось скопировать ссылку', 'error');
                } else {
                    open(`${f.url}${encoded}${f.suffix || ''}`);
                }
                inputEl.value = '';
            };

            buttonEl.onclick = run;
            if (f.num) inputEl.addEventListener('input', () => {
                const clean = inputEl.value.replace(/\D/g, '');
                if (clean !== inputEl.value) inputEl.value = clean;
            });
            inputEl.addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
        });

        document.getElementById('restartlesson').onclick = async () => {
            if (await copyText("setStatus('classwork')")) notify('Команда скопирована');
            else notify('Не удалось скопировать команду', 'error');
        };
        document.getElementById('openGrabber').onclick = () => {
            if (typeof getopenGrabberButtonPress === 'function') getopenGrabberButtonPress();
        };
        document.getElementById('curVeriOS').onclick = () =>
            open('https://apps.apple.com/ru/app/skyeng-%D0%B0%D0%BD%D0%B3%D0%BB%D0%B8%D0%B9%D1%81%D0%BA%D0%B8%D0%B9-%D1%8F%D0%B7%D1%8B%D0%BA-%D0%BE%D0%BD%D0%BB%D0%B0%D0%B9%D0%BD/id1065290732');
        document.getElementById('curVerAndroid').onclick = () =>
            open('https://play.google.com/store/apps/details?id=skyeng.words.prod');
    }

    /* ---------- Запуск ---------- */

    function init() {
        if (document.getElementById('AF_Links')) return;
        if (typeof createWindow !== 'function') {
            console.warn('[Link_Hybrid] createWindow не найдена');
            return;
        }

        injectStyles();
        createWindow('AF_Links', 'winTopLinks', 'winLeftLinks', panelHtml());

        const win = document.getElementById('AF_Links');
        if (!win) {
            console.error('[Link_Hybrid] Панель AF_Links не найдена!');
            return;
        }
        win.style.display = 'none';

        if (typeof hideWindowOnDoubleClick === 'function') hideWindowOnDoubleClick('AF_Links');
        if (typeof hideWindowOnClick === 'function') hideWindowOnClick('AF_Links', 'hideMe');

        attachEvents(win);

        const btnL = document.getElementById('links');
        if (btnL) {
            btnL.onclick = () => {
                const hidden = win.style.display === 'none';
                win.style.display = hidden ? '' : 'none';
                if (hidden && isTP) loadVersions();
            };
        } else {
            console.warn('[Link_Hybrid] Кнопка links не найдена');
        }
    }

    if (typeof createWindow === 'function') init();
    else setTimeout(init, 1000);
})();
