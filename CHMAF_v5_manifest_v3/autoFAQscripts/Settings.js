/**
 * Инициализация настроек расширения: дефолтные значения, окно настроек,
 * применение цветовых тем (основной чат, архив тикетов, premium-бейджи)
 * и все обработчики UI. Вызывается один раз при загрузке страницы.
 */

async function init_settings() {
    // --- Constants & Configuration ---
    const DEFAULTS = {
        defaclschatcolor: '#FF47CA',
        answchatcolor: '#A0522D',
        responschatcolor: '#DDA0DD',
        splinter: 3,
        audio: 1,
        audiovol: 1,
        hideTaskWindow: 1,
        showquicktags: 0,
        dblhidewindow: 0,
        brnotificatios: 0,
        clearlessoninfo: 0,
        disablelpmwindow: 0,
        AF_windowScale: 100,
        defaultStatusAfterLogin: 'Online',
        sound_str: 'https://grumstv.github.io/Sounds/msg.mp3',
        appBgColor: '#FFFFFF', // Дефолтный белый цвет фона
        missingTagColor: '#ff1744', // Дефолтный цвет окна "Нет темы и тега"
        enLangHue: 265, // Оттенок EN-режима шаблонов (0–360)
        // Новые SVG-иконки (1) или прежние эмодзи (0)
        newIconsFab: 1,
        newIconsTabs: 1,
        newIconsTestUser: 1,
        newIconsLinks: 1,
        newIconsMenu: 1, newIconsTask: 1, newIconsWin: 1, newIconsThemes: 1, newIconsKnowledge: 1, newIconsHistory: 1, newIconsCrm: 1,
        chmafUnifiedUi: 1, // Единый вид окон (CSS/unified.css); 0 — прежний вид
        // Новогоднее оформление (NewYear.js): главный переключатель, «только 1 дек – 15 янв» и отдельные блоки
        nyMaster: 1, nyAuto: 1, nyGarland: 1, nyOps: 1, nyWin: 1, nyMenu: 1, nyPanel: 1, nySet: 1, nySnow: 1, nyCount: 1, nySanta: 1, nySnowman: 1, nyFight: 1, nyTab: 1,
        // Тестовые ID (блок «Тестовые ID»): без ключей в DEFAULTS поля
        // показывали строку "undefined" (Settings.get возвращал undefined)
        test_stud: '',
        test_teach: ''
    };

    const data = await getStorageData(['KC_addr', 'TP_addr', 'KC_addrRzrv', 'TP_addrRzrv']);
    const ADDR = {
        KC: data.KC_addr,
        TP: data.TP_addr,
        KC_Rzrv: data.KC_addrRzrv,
        TP_Rzrv: data.TP_addrRzrv
    };

    // Кнопку #setting создаёт AFhelper.js, он подключён позже: на медленном старте её может ещё не быть
    for (let i = 0; i < 100 && !document.getElementById('setting'); i++) {
        await new Promise((r) => setTimeout(r, 100));
    }

    // --- Core Logic & State Management ---
    const Settings = {
        get: (key) => localStorage.getItem(key) ?? DEFAULTS[key],
        set: (key, val) => localStorage.setItem(key, val),

        initDefaults() {
            Object.entries(DEFAULTS).forEach(([key, val]) => {
                if (localStorage.getItem(key) === null) this.set(key, val);
            });
            const savedVol = parseFloat(this.get('audiovol'));
            if (typeof audio === 'undefined' || audio === null) {
                audio = new Audio(this.get('sound_str'));
            }
            audio.volume = savedVol;
        },
    };

    // Раньше Дед Мороз и снеговик выключались вместе: кто их выключил, у того оба останутся выключены
    if (localStorage.getItem('nySnowman') === null && localStorage.getItem('nySanta') === '0') Settings.set('nySnowman', 0);

    Settings.initDefaults();

    // Helper: проверяем, что оператор из ТП
    const isTP = () => opsection === "ТП" || opsection === "ТП ОС";

    // --- Цветовые хелперы (общие для всех тем ниже) ---

    /** Переводит HEX-цвет (#RRGGBB) в rgba-строку с заданной прозрачностью. */
    const hexToRgba = (hex, alpha) => {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    /** Яркость HEX-цвета по формуле восприятия (0–255). */
    const hexBrightness = (hex) => {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return ((r * 299) + (g * 587) + (b * 114)) / 1000;
    };

    /** Инжектит/обновляет <style> с заданным ID в указанном документе.
     *  Повторная запись того же CSS не выполняется — иначе каждый тик
     *  вызывает полный пересчёт стилей всего документа. */
    const injectStyleInto = (targetDoc, styleId, cssText) => {
        if (!targetDoc || !targetDoc.head) return;
        let styleEl = targetDoc.getElementById(styleId);
        if (!styleEl) {
            styleEl = targetDoc.createElement('style');
            styleEl.id = styleId;
            targetDoc.head.appendChild(styleEl);
        }
        if (styleEl.__chmafCss === cssText) return;
        styleEl.__chmafCss = cssText;
        styleEl.textContent = cssText;
    };

    /** Рекурсивно обходит главный документ и все same-origin iframe'ы
     *  (включая вложенные: страницы настроек вроде «Группы» живут во фрейме
     *  внутри фрейма NEW_FRONTEND). */
    const forEachSameOriginDoc = (cb) => {
        const walk = (doc) => {
            try { cb(doc); } catch (e) { /* ignore */ }
            let frames;
            try { frames = doc.querySelectorAll('iframe'); } catch (e) { return; }
            frames.forEach(fr => {
                try {
                    const d = fr.contentDocument || (fr.contentWindow && fr.contentWindow.document);
                    if (d) walk(d);
                } catch (e) { /* cross-origin — пропускаем */ }
            });
        };
        walk(document);
    };

    /** Перебивает фон кастомных панелей Collapse ИНЛАЙНОМ с !important.
     *  Сайт задаёт фон .site-collapse-custom-panel так, что CSS из <style>
     *  его не перебивает (инлайн/важность у сайта выше), поэтому красим
     *  напрямую через style.setProperty(..., 'important').
     *  ВНИМАНИЕ: внутри панелей лежит Ant Table — непрозрачный белый фон
     *  на самих ячейках (.ant-table-cell / sc-*), поэтому патчим и их.
     *  Контент рендерится лениво при раскрытии, поэтому метка о патче
     *  ставится на КАЖДЫЙ внутренний элемент отдельно.
     *  panelBg === null → снять наши инлайн-стили (возврат к дефолту сайта). */
    const patchCustomCollapsePanels = (targetDoc, panelBg, borderCol, textCol) => {
        if (!targetDoc || !targetDoc.querySelectorAll) return;
        const PANEL_MARK = 'data-chmaf-panel-patched';
        const INNER_MARK = 'data-chmaf-inner-patched';
        const TABLE_MARK = 'data-chmaf-table-patched';
        const innerSel = '.ant-collapse-header, .ant-collapse-content, .ant-collapse-content-box, ' +
            '.ant-table, .ant-table-container, .ant-table-content, .ant-table-thead, .ant-table-tbody, .ant-table-row, .ant-table-cell, ' +
            '[draggable="true"]';
        try {
            targetDoc.querySelectorAll('.ant-collapse-item.site-collapse-custom-panel').forEach(panel => {
                if (panelBg) {
                    const patchKey = `${panelBg}|${borderCol}|${textCol}`;
                    if (panel.getAttribute(PANEL_MARK) !== patchKey) {
                        panel.style.setProperty('background', panelBg, 'important');
                        panel.style.setProperty('border-color', borderCol, 'important');
                        panel.setAttribute(PANEL_MARK, patchKey);
                    }
                    // внутренности (в т.ч. ячейки таблицы с белым фоном) —
                    // патчим каждый элемент с собственной меткой, т.к. контент
                    // панели дорендеривается при раскрытии
                    panel.querySelectorAll(innerSel).forEach(el => {
                        if (el.getAttribute(INNER_MARK) === patchKey) return;
                        el.style.setProperty('background-color', 'transparent', 'important');
                        el.style.setProperty('color', textCol, 'important');
                        el.setAttribute(INNER_MARK, patchKey);
                    });
                    // кнопки внутри панелей (напр. "Удалить") — дефолтно белые
                    panel.querySelectorAll('.ant-btn').forEach(el => {
                        if (el.getAttribute(INNER_MARK) === patchKey) return;
                        el.style.setProperty('background-color', 'transparent', 'important');
                        el.style.setProperty('color', textCol, 'important');
                        el.style.setProperty('border-color', borderCol, 'important');
                        el.setAttribute(INNER_MARK, patchKey);
                    });
                    // КЛЮЧЕВОЕ: на странице «Группы» collapse лежит ВНУТРИ .ant-table,
                    // а у самой таблицы дефолтный белый фон — он и «светит» из-под
                    // полупрозрачной заливки панели. Патчим и этого предка.
                    const table = panel.closest('.ant-table');
                    if (table && table.getAttribute(TABLE_MARK) !== patchKey) {
                        table.style.setProperty('background-color', 'transparent', 'important');
                        table.style.setProperty('color', textCol, 'important');
                        table.setAttribute(TABLE_MARK, patchKey);
                    }
                } else {
                    if (panel.hasAttribute(PANEL_MARK)) {
                        panel.style.removeProperty('background');
                        panel.style.removeProperty('border-color');
                        panel.removeAttribute(PANEL_MARK);
                    }
                    panel.querySelectorAll(`[${INNER_MARK}]`).forEach(el => {
                        el.style.removeProperty('background-color');
                        el.style.removeProperty('color');
                        el.style.removeProperty('border-color');
                        el.removeAttribute(INNER_MARK);
                    });
                    const table = panel.closest('.ant-table');
                    if (table && table.hasAttribute(TABLE_MARK)) {
                        table.style.removeProperty('background-color');
                        table.style.removeProperty('color');
                        table.removeAttribute(TABLE_MARK);
                    }
                }
            });
        } catch (e) { /* cross-origin iframe и т.п. — игнорируем */ }
    };

    // ====================================================================================
    // Универсальная функция для цвета с учетом IFRAME и динамических хэшей классов
    // ====================================================================================
    const applyAppBgColor = () => {
        // ⛔ Не применять стили на странице авторизации
        if (window.location.href === 'https://skyeng.autofaq.ai/login') {
            return;
        }

        const color = Settings.get('appBgColor') || '#FFFFFF';
        const isWhite = color.toUpperCase() === '#FFFFFF';
        const textColor = hexBrightness(color) >= 128 ? '#1A1A1A' : '#E0E0E0';
        const getRgba = hexToRgba;

        // ─── Удаление стилей при белом фоне (возврат к дефолту) ───
        const removeStyle = (targetDoc, styleId) => {
            if (!targetDoc || !targetDoc.head) return;
            const el = targetDoc.getElementById(styleId);
            if (el) el.remove();
        };

        if (isWhite) {
            removeStyle(document, 'chmaf-bg-main');
            // снимаем наши инлайн-стили с кастомных панелей Collapse (возврат к дефолту сайта)
            forEachSameOriginDoc(doc => patchCustomCollapsePanels(doc, null, null, null));
            // снимаем <style> из всех same-origin iframe'ов
            forEachSameOriginDoc(doc => { if (doc !== document) removeStyle(doc, 'chmaf-bg-iframe'); });
            return; // дефолт — не инжектим кастом
        }

        let cssRules = `
    .usinf-glass-panel {
        background: ${getRgba(color, 0.7)} !important;
        backdrop-filter: blur(20px) saturate(160%) !important;
        -webkit-backdrop-filter: blur(20px) saturate(160%) !important;
        border: 1px solid rgba(255,255,255,0.12) !important;
        color: ${textColor} !important;
    }
.usinf-btn-glass {
    background: rgba(255,255,255,0.1) !important;
    color: ${textColor} !important;
    border: 1px solid rgba(255,255,255,0.15) !important;
}
`;

        if (!isWhite) {
            cssRules += `
            /* ═══ 1. КАРТОЧКИ ДИАЛОГОВ ═══ */
            [class*="DialogsCard_Card"] {
                background-color: var(--chat-card-bg, ${getRgba(textColor, 0.05)}) !important;
                color: ${textColor} !important;
                border: 1px solid ${getRgba(textColor, 0.1)} !important;
                transition: background-color 0.3s ease;
            }

            /* ═══ 2. ТАБЫ ═══ */
            [class*="mantine-Tabs-tabsList"] [class*="mantine-Tabs-tab"],
            [class*="mantine-Tabs-tabsList"] [class*="ConversationScreen_Tab__"] {
                color: ${textColor} !important;
                background-color: transparent !important;
            }
            [class*="mantine-Tabs-tabsList"] [class*="mantine-Tabs-tab"]:hover,
            [class*="mantine-Tabs-tabsList"] [class*="ConversationScreen_Tab__"]:hover {
                background-color: ${getRgba(textColor, 0.08)} !important;
            }
            [class*="mantine-Tabs-tabsList"] [class*="mantine-Tabs-tab"][data-active="true"],
            [class*="mantine-Tabs-tabsList"] [class*="ConversationScreen_Tab__"][data-active="true"] {
                background-color: ${getRgba(textColor, 0.15)} !important;
                border-bottom-color: #7c4dff !important;
            }

            /* ═══ 3. ОСНОВНЫЕ КОНТЕЙНЕРЫ + МОДАЛКИ ═══ */
            [class*="Operator_Root"], [class*="Layout_Header"], [class*="Layout_Body"], [class*="ChatMessages_Root"],
            [class*="ConversationScreen_Messages"], [class*="ConversationScreen_Header"],
            [class*="text-editor_Toolbar"],
            [class*="mantine-Modal-modal"],
            [class*="mantine-Paper-root"][class*="Modal_"] {
                background-color: ${color} !important;
            }

            /* ═══ 4. РЕДАКТОР ═══ */
            [class*="mantine-RichTextEditor"],
            [class*="text-editor_Content"],
            .ProseMirror {
                background-color: ${color} !important;
                color: ${textColor} !important;
            }
            [data-rich-text-editor-control="true"],
            [class*="mantine-RichTextEditor-control"] {
                background: transparent !important;
                border: none !important;
            }

            /* ═══ 5. ТЕКСТ В МОДАЛКАХ ═══ */
            [class*="mantine-Modal-modal"] [class*="mantine-Text-root"],
            [class*="mantine-Modal-modal"] [class*="mantine-Modal-title"],
            [class*="mantine-Modal-modal"] [class*="mantine-Input-input"] {
                color: ${textColor} !important;
            }

            /* ═══ 6. КНОПКИ ═══ */
            [class*="Buttons_SharedButton"],
            [class*="Operator_TakeRequestButton"] {
                background-color: ${getRgba(textColor, 0.05)} !important;
                color: ${textColor} !important;
                border: 1px solid ${getRgba(textColor, 0.1)} !important;
            }

            [class*="Operator_TakeRequestButton"] {
    transition: filter 0.2s ease, transform 0.1s ease;
}
[class*="Operator_TakeRequestButton"]:hover {
    filter: brightness(1.15);
}

            /* ═══ 7. ОБЩАЯ ТИПОГРАФИКА ═══ */
            [class*="Typography_Typography"],
            [class*="ChatMessages_Author"],
            [class*="ChatMessages_Date"],
            [id*="mantine-"][id*="-target"] {
                background: transparent !important;
                background-color: transparent !important;
                color: ${textColor} !important;
            }

            /* ═══ 8. ФИКСЫ ═══ */
            [class*="UserInfo_UserIdContainer"] {
                color: #ffffff !important;
                opacity: 1 !important;
            }

            /* ═══ 8b. КАРТОЧКА ПОЛЬЗОВАТЕЛЯ (детали: ID, почта, телефон) ═══ */
            /* Повышенная специфичность (body + класс), т.к. CSS-in-JS сайта
               вставляется в <head> позже нашего <style> и перебивает
               простые правила при равной специфичности. */
            body [class*="user-card-details_detailsItemKey"],
            body [class*="user-card-details_detailsItemKey"] span,
            body [class*="user-card-details_detailsItemKey"] svg {
                color: ${getRgba(textColor, 0.65)} !important;
                fill: currentColor !important;
            }
            body [class*="user-card-details_detailsItemValue"],
            body [class*="user-card-details_detailsItemValue"] span,
            body [class*="user-card-details-id_userId"] {
                color: ${textColor} !important;
            }

                       /* ═══ 9. ОБЩИЙ ФОН ДЛЯ ОБЫЧНЫХ СООБЩЕНИЙ (серый) ═══ */
            [class*="ChatMessages_RegularMessage__"]:not([data-author-type="bot"]):not([data-author-type="user"]):not([data-author-type="user-with-bot"]):not([data-operator-comment="true"]) {
                background-color: rgba(255, 255, 255, 0.05) !important;
                border-radius: 8px !important;
                padding: 3px 6px !important;
                margin: 2px 0 !important;
            }
            [class*="ChatMessages_RegularMessageHeader"] {
                background: transparent !important;
                padding: 2px 4px !important;
            }
            [class*="ChatMessages_HtmlContent__"] {
                background-color: rgba(255, 255, 255, 0.04) !important;
                color: ${textColor} !important;
                border-radius: 0 0 6px 6px;
                padding: 4px 6px !important;
                display: block !important;
            }

            /* ═══ 10. БОТ — зелёный ═══ */
            [class*="ChatMessages_RegularMessage__"][data-author-type="bot"] {
                background-color: rgba(46, 125, 50, 0.22) !important;
                border: 1px solid rgba(76, 175, 80, 0.35) !important;
                border-radius: 8px !important;
                padding: 3px 6px !important;
                margin: 2px 0 !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-author-type="bot"] [class*="ChatMessages_Author__"],
            [class*="ChatMessages_RegularMessage__"][data-author-type="bot"] [class*="ChatMessages_Date__"],
            [class*="ChatMessages_RegularMessage__"][data-author-type="bot"] [class*="ChatMessages_HtmlContent__"] {
                color: #e8f5e9 !important;
                background: transparent !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-author-type="bot"] [class*="Buttons_SharedButton__"] {
                background-color: rgba(255, 255, 255, 0.08) !important;
                color: #c8e6c9 !important;
                border-color: rgba(76, 175, 80, 0.4) !important;
            }

            /* ═══ 11. USER-WITH-BOT — тоже зелёный ═══ */
            [class*="ChatMessages_RegularMessage__"][data-author-type="user-with-bot"] {
                background-color: rgba(46, 125, 50, 0.22) !important;
                border: 1px solid rgba(76, 175, 80, 0.35) !important;
                border-radius: 8px !important;
                padding: 3px 6px !important;
                margin: 2px 0 !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-author-type="user-with-bot"] [class*="ChatMessages_Author__"],
            [class*="ChatMessages_RegularMessage__"][data-author-type="user-with-bot"] [class*="ChatMessages_Date__"],
            [class*="ChatMessages_RegularMessage__"][data-author-type="user-with-bot"] [class*="ChatMessages_HtmlContent__"] {
                color: #e8f5e9 !important;
                background: transparent !important;
            }

            /* ═══ 12. USER (receiver) — приятный синий ═══ */
            [class*="ChatMessages_RegularMessage__"][data-orientation="receiver"][data-author-type="user"] {
                background-color: rgba(66, 133, 244, 0.18) !important;
                border: 1px solid rgba(66, 133, 244, 0.35) !important;
                border-radius: 8px !important;
                padding: 3px 6px !important;
                margin: 2px 0 !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-orientation="receiver"][data-author-type="user"] [class*="ChatMessages_Author__"],
            [class*="ChatMessages_RegularMessage__"][data-orientation="receiver"][data-author-type="user"] [class*="ChatMessages_Date__"],
            [class*="ChatMessages_RegularMessage__"][data-orientation="receiver"][data-author-type="user"] [class*="ChatMessages_HtmlContent__"] {
                color: #e3f2fd !important;
                background: transparent !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-orientation="receiver"][data-author-type="user"] [class*="ChatMessages_Author__"] {
                font-weight: 600 !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-orientation="receiver"][data-author-type="user"] [class*="Buttons_SharedButton__"] {
                background-color: rgba(255, 255, 255, 0.08) !important;
                color: #bbdefb !important;
                border-color: rgba(66, 133, 244, 0.4) !important;
            }

            /* ═══ 12.5. USER (sender) — премиальный золотой ═══ */
            [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-operator-comment="true"]) {
                background-color: rgba(255, 193, 7, 0.18) !important;
                border: 1px solid rgba(255, 193, 7, 0.4) !important;
                border-radius: 8px !important;
                padding: 3px 6px !important;
                margin: 2px 0 !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-operator-comment="true"]) [class*="ChatMessages_Author__"],
            [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-operator-comment="true"]) [class*="ChatMessages_Date__"],
            [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-operator-comment="true"]) [class*="ChatMessages_HtmlContent__"] {
                color: #fff8e1 !important;
                background: transparent !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-operator-comment="true"]) [class*="ChatMessages_Author__"] {
                font-weight: 600 !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-operator-comment="true"]) [class*="Buttons_SharedButton__"] {
                background-color: rgba(255, 255, 255, 0.08) !important;
                color: #ffecb3 !important;
                border-color: rgba(255, 193, 7, 0.45) !important;
            }

            /* ═══ 12.6. OperatorComment — СЕРЫЙ (перекрывает золотой sender/user) ═══ */
            [class*="ChatMessages_RegularMessage__"][data-operator-comment="true"] {
                background-color: rgba(96, 125, 139, 0.25) !important;
                border: 1px solid rgba(96, 125, 139, 0.4) !important;
                border-radius: 8px !important;
                padding: 3px 6px !important;
                margin: 2px 0 !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-operator-comment="true"] [class*="ChatMessages_Author__"],
            [class*="ChatMessages_RegularMessage__"][data-operator-comment="true"] [class*="ChatMessages_Date__"],
            [class*="ChatMessages_RegularMessage__"][data-operator-comment="true"] [class*="ChatMessages_HtmlContent__"] {
                color: #eceff1 !important;
                background: transparent !important;
            }
            [class*="ChatMessages_RegularMessage__"][data-operator-comment="true"] [class*="Buttons_SharedButton__"] {
                background-color: rgba(255, 255, 255, 0.08) !important;
                color: #b0bec5 !important;
                border-color: rgba(96, 125, 139, 0.45) !important;
            }

            /* ═══ 13. ЗАМЕТКИ (CommentMessagesGroup) — серый ═══ */
            [class*="ChatMessages_CommentMessagesGroup__"] {
                background-color: rgba(96, 125, 139, 0.25) !important;
                border: 1px solid rgba(96, 125, 139, 0.4) !important;
                border-radius: 8px !important;
                padding: 4px 8px !important;
                margin: 3px 0 !important;
            }
            /* Сбрасываем ЛЮБЫЕ цветные фоны сообщений внутри группы комментариев */
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_RegularMessage__"] {
                background: transparent !important;
                background-color: transparent !important;
                border: none !important;
                padding: 0 !important;
                margin: 0 !important;
            }
            /* Явно перебиваем цветные селекторы (bot, receiver, sender, user-with-bot) внутри группы */
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_RegularMessage__"][data-author-type="bot"],
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_RegularMessage__"][data-author-type="user-with-bot"],
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_RegularMessage__"][data-orientation="receiver"][data-author-type="user"],
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"] {
                background: transparent !important;
                background-color: transparent !important;
                border: none !important;
                padding: 0 !important;
                margin: 0 !important;
            }
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_Author__"],
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_Date__"],
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_HtmlContent__"] {
                color: #eceff1 !important;
                background: transparent !important;
            }
            /* ССЫЛКИ В ЗАМЕТКАХ */
            [class*="ChatMessages_CommentMessagesGroup__"] a,
            [class*="ChatMessages_CommentMessagesGroup__"] [class*="ChatMessages_HtmlContent__"] a {
                color: #81d4fa !important;
                text-decoration: underline !important;
                text-underline-offset: 2px !important;
            }
            [class*="ChatMessages_CommentMessagesGroup__"] a:hover {
                color: #b3e5fc !important;
            }

            /* ═══ 14. QUICK TAGS ═══ */
            #quickTagsdiv {
                background-color: ${getRgba(color, 0.85)} !important;
                border: 1px solid ${getRgba(textColor, 0.15)} !important;
                border-radius: 10px !important;
                padding: 8px !important;
                backdrop-filter: blur(10px) !important;
            }
            #quickTagsdiv a {
                color: ${textColor} !important;
                text-decoration: none !important;
                transition: all 0.15s ease !important;
            }
            #quickTagsdiv a:hover {
                color: #ffffff !important;
                text-decoration: underline !important;
                text-underline-offset: 2px !important;
            }
            #quickTagsdiv #svyazsU a,
            #quickTagsdiv #PNO a {
                color: #4fc3f7 !important;
            }
            #quickTagsdiv #svyazsP a,
            #quickTagsdiv #UNO a {
                color: #ff6b81 !important;
            }

            /* ═══ 15. POPOVER / DROPDOWN ═══ */
            [class*="mantine-Popover-dropdown"],
            [class*="Autocomplete_Dropdown__"] {
                background-color: ${color} !important;
                border: 1px solid ${getRgba(textColor, 0.15)} !important;
                box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
            }
            [class*="mantine-Popover-dropdown"] label,
            [class*="mantine-Popover-dropdown"] [class*="Typography_Type_label__"] {
                color: ${textColor} !important;
            }
            [class*="mantine-Popover-dropdown"] input,
            [class*="mantine-Select-input"],
            [class*="mantine-Input-input"] {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: ${textColor} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            [class*="mantine-Select-item"] {
                color: ${textColor} !important;
                background-color: transparent !important;
            }
            [class*="mantine-Select-item"]:hover,
            [class*="mantine-Select-item"][data-selected="true"],
            [class*="mantine-Select-item"][aria-selected="true"] {
                background-color: ${getRgba(textColor, 0.12)} !important;
            }
            [class*="mantine-Select-rightSection"] svg {
                color: ${textColor} !important;
            }

            [class*="mantine-Switch-track"] {
                background-color: ${getRgba(textColor, 0.2)} !important;
                border-color: ${getRgba(textColor, 0.3)} !important;
            }
            [class*="mantine-Switch-input"]:checked + [class*="mantine-Switch-track"] {
                background-color: #4caf50 !important;
            }
            [class*="mantine-Switch-thumb"] {
                background-color: ${textColor} !important;
            }

            /* ═══ 16. DROPDOWN ДЕЙСТВИЙ ═══ */
            [class*="ConversationActions_ActionDropdown__"],
            [class*="Popover_Dropdown__"] {
                background-color: ${color} !important;
                border: 1px solid ${getRgba(textColor, 0.15)} !important;
            }
            [class*="ConversationActions_ActionDropdown__"] [class*="List_List__"],
            [class*="Popover_Dropdown__"] [class*="List_List__"] {
                background-color: transparent !important;
            }
            [class*="ConversationActions_ActionDropdown__"] [class*="List_Item__"],
            [class*="Popover_Dropdown__"] [class*="List_Item__"] {
                background-color: transparent !important;
            }
            [class*="ConversationActions_ActionDropdown__"] [class*="mantine-NavLink-root"],
            [class*="Popover_Dropdown__"] [class*="mantine-NavLink-root"] {
                background-color: transparent !important;
                color: ${textColor} !important;
            }
            [class*="ConversationActions_ActionDropdown__"] [class*="mantine-NavLink-label"],
            [class*="Popover_Dropdown__"] [class*="mantine-NavLink-label"],
            [class*="ConversationActions_ActionDropdown__"] [class*="mantine-NavLink-description"],
            [class*="Popover_Dropdown__"] [class*="mantine-NavLink-description"] {
                color: ${textColor} !important;
            }
            [class*="ConversationActions_ActionDropdown__"] [class*="List_Item__"]:hover [class*="mantine-NavLink-root"],
            [class*="Popover_Dropdown__"] [class*="List_Item__"]:hover [class*="mantine-NavLink-root"] {
                background-color: ${getRgba(textColor, 0.1)} !important;
            }
            [class*="mantine-Popover-arrow"] {
                background-color: ${color} !important;
                border-color: ${getRgba(textColor, 0.15)} !important;
            }

            /* ═══ 17. SELECT DROPDOWN ═══ */
            [class*="mantine-Select-dropdown"] {
                background-color: ${color} !important;
                border: 1px solid ${getRgba(textColor, 0.15)} !important;
            }
            [class*="mantine-Select-dropdown"] [class*="mantine-ScrollArea-viewport"],
            [class*="mantine-Select-dropdown"] [class*="mantine-Select-itemsWrapper"] {
                background-color: transparent !important;
            }
            [class*="Combobox_Item__"],
            [class*="mantine-Select-item"] {
                color: ${textColor} !important;
                background-color: transparent !important;
            }
            [class*="Combobox_Item__"][data-hovered="true"],
            [class*="mantine-Select-item"][data-hovered="true"],
            [class*="Combobox_Item__"]:hover,
            [class*="mantine-Select-item"]:hover {
                background-color: ${getRgba(textColor, 0.12)} !important;
            }
            [class*="Combobox_Item__"][data-selected="true"],
            [class*="mantine-Select-item"][data-selected="true"] {
                background-color: ${getRgba(textColor, 0.18)} !important;
            }
            [class*="Combobox_Item__"] svg path {
                fill: ${textColor} !important;
            }
            [class*="mantine-Select-dropdown"] [class*="mantine-ScrollArea-thumb"] {
                background-color: ${getRgba(textColor, 0.25)} !important;
            }

            /* ═══ 18. TEXTAREA ═══ */
            [class*="Inputs_TextArea__"] {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: ${textColor} !important;
                border: 1px solid ${getRgba(textColor, 0.2)} !important;
                border-radius: 8px !important;
                padding: 8px 12px !important;
            }
            [class*="Inputs_TextArea__"]::placeholder {
                color: ${getRgba(textColor, 0.4)} !important;
            }
            [class*="Inputs_TextArea__"]:focus {
                border-color: #7c4dff !important;
                background-color: ${getRgba(textColor, 0.12)} !important;
                outline: none !important;
            }

            /* ═══ 19. CHECKBOX LABEL ═══ */
            [class*="mantine-Checkbox-label"],
            label[class*="mantine-"][for*="mantine-"] {
                color: ${textColor} !important;
            }
            [class*="mantine-Checkbox-input"] {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.3)} !important;
            }
            [class*="mantine-Checkbox-input"]:checked {
                background-color: #7c4dff !important;
                border-color: #7c4dff !important;
            }

            /* ═══ 20. EMPTY STATE ═══ */
            [class*="Empty_EmptyCard__"] {
                background-color: ${getRgba(textColor, 0.06)} !important;
                border: 1px solid ${getRgba(textColor, 0.1)} !important;
                border-radius: 10px !important;
                padding: 16px !important;
            }
            [class*="Empty_Label__"],
            [class*="Empty_Description__"],
            [class*="Suggestions_EmptyPossibleAnswersLabel__"],
            [class*="Suggestions_EmptyPossibleAnswers__"] [class*="Typography_Type_body-description__"] {
                color: ${textColor} !important;
                background: transparent !important;
            }

            /* ═══ 21. CHIPS / MULTISELECT ═══ */
            [class*="Chips_Chip__"],
            [class*="mantine-MultiSelect-value"] {
                background-color: ${getRgba(textColor, 0.1)} !important;
                border: 1px solid ${getRgba(textColor, 0.2)} !important;
                color: ${textColor} !important;
            }
            [class*="Chips_Chip__"] [class*="Chips_Label__"],
            [class*="mantine-MultiSelect-value"] [class*="Typography_Type_body-description__"] {
                color: ${textColor} !important;
            }
            [class*="Chips_Chip__"] [class*="Chips_CloseIcon__"] {
                color: ${textColor} !important;
            }
            [class*="Chips_Chip__"] [class*="Chips_CloseIcon__"]:hover {
                color: #ffffff !important;
                background-color: rgba(255, 255, 255, 0.1) !important;
                border-radius: 50% !important;
            }

            /* ═══ 22. INPUT ═══ */
            [class*="Inputs_Input__"],
            input[class*="Inputs_"] {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: ${textColor} !important;
                border: 1px solid ${getRgba(textColor, 0.2)} !important;
                border-radius: 8px !important;
                padding: 8px 12px !important;
            }
            [class*="Inputs_Input__"]::placeholder,
            input[class*="Inputs_"]::placeholder {
                color: ${getRgba(textColor, 0.4)} !important;
            }
            [class*="Inputs_Input__"]:focus,
            input[class*="Inputs_"]:focus {
                border-color: #7c4dff !important;
                background-color: ${getRgba(textColor, 0.12)} !important;
                outline: none !important;
            }
            [class*="Inputs_WithIcon__"] svg,
            [class*="Inputs_WithIcon__"] [class*="mantine-Input-icon"] {
                color: ${getRgba(textColor, 0.5)} !important;
            }

            /* ═══ 23. HISTORY ═══ */
            [class*="History_ListItem__"],
            [class*="History_ConversationHeader__"],
            [class*="History_ConversationBody__"] {
                background-color: transparent !important;
                color: ${textColor} !important;
            }
            [class*="History_ListItem__"] {
                border-bottom: 1px solid ${getRgba(textColor, 0.08)} !important;
            }
            [class*="History_ListItem__"] [class*="Typography_Type_body__"],
            [class*="History_InitMessage__"],
            [class*="History_ConversationBody__"] span {
                color: ${textColor} !important;
                background: transparent !important;
            }
            [class*="History_Arrow__"] path {
                fill: ${getRgba(textColor, 0.5)} !important;
            }
            [class*="History_ConversationHeader__"] button svg {
                color: ${textColor} !important;
            }
            [class*="History_ConversationHeader__"] button:hover svg {
                color: #ffffff !important;
            }

            /* ═══ 25. ACCORDION / SUGGESTIONS ═══ */
            [class*="mantine-Accordion-control"],
            [class*="Suggestions_SuggestionPreviewWrapper__"] {
                background-color: transparent !important;
                color: ${textColor} !important;
            }
            [class*="mantine-Accordion-control"]:hover,
            [class*="Suggestions_SuggestionPreviewWrapper__"]:hover {
                background-color: ${getRgba(textColor, 0.08)} !important;
            }
            [class*="mantine-Accordion-control"][data-active="true"],
            [class*="Suggestions_SuggestionPreviewWrapper__"][data-active="true"] {
                background-color: ${getRgba(textColor, 0.12)} !important;
            }

            [class*="mantine-Accordion-chevron"] svg {
                color: ${textColor} !important;
            }

                        /* ═══ 26. ТАБЛИЦЫ (Table) ═══ */
            [class*="Table_GlobalTableContainer__"],
            [class*="Table_AreaContainer__"],
            [class*="Table_ScrollContainer__"] {
                background-color: ${color} !important;
            }

            [class*="Table_Table__"] {
                background-color: transparent !important;
                color: ${textColor} !important;
            }

            /* Шапка таблицы */
            [class*="Table_TableHeadCell__"] {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: ${textColor} !important;
                border-bottom: 1px solid ${getRgba(textColor, 0.15)} !important;
            }
            [class*="Table_TableHeadCellContent__"] {
                background: transparent !important;
                color: ${textColor} !important;
            }
            [class*="Table_TableHeadCellText__"] {
                color: ${textColor} !important;
            }
            [class*="Table_SortIconContainer__"][data-active="true"] {
                filter: brightness(1.5) !important;
            }

            /* Строки таблицы */
            [class*="Table_Row__"] {
                background-color: transparent !important;
                color: ${textColor} !important;
                border-bottom: 1px solid ${getRgba(textColor, 0.06)} !important;
                transition: background-color 0.15s ease;
            }
            [class*="Table_Row__"]:hover {
                background-color: ${getRgba(textColor, 0.06)} !important;
            }
            /* Ховер: сайт красит ЯЧЕЙКИ в светлый palette-blue-50 — перебиваем
               на уровне td (атрибуты поднимают специфичность выше сайта) */
            tr[class*="Table_Row__"][data-row-id]:hover > td[class*="Table_Cell__"][role] {
                background-color: rgba(124, 77, 255, 0.16) !important;
                color: #ffffff !important;
            }
            tr[class*="Table_Row__"][data-row-id]:hover > td[class*="Table_Cell__"][role] * {
                color: #ffffff !important;
            }

            /* Фильтры-чипы («В работе у бота», «В очереди»…) на /active-tickets */
            div[class*="inline-filter-button-base_label"][data-active] {
                background-color: rgba(255, 255, 255, 0.06) !important;
                border: 1px solid rgba(255, 255, 255, 0.14) !important;
                color: #cfd6e4 !important;
                transition: background-color .15s ease, border-color .15s ease;
            }
            div[class*="inline-filter-button-base_label"][data-active] * {
                color: inherit !important;
            }
            div[class*="inline-filter-button-base_label"][data-active] [data-always-dashed] {
                background: transparent !important;
            }
            div[class*="inline-filter-button-base_label"][data-active]:hover {
                background-color: rgba(124, 77, 255, 0.18) !important;
                border-color: rgba(124, 77, 255, 0.5) !important;
            }
            div[class*="inline-filter-button-base_label"][data-active="true"] {
                background-color: rgba(124, 77, 255, 0.25) !important;
                border-color: rgba(124, 77, 255, 0.6) !important;
                color: #ffffff !important;
            }

            /* Zebra mode — чётные строки */
            [class*="Table_ZebraMode__"] [class*="Table_Row__"]:nth-child(even) {
                background-color: ${getRgba(textColor, 0.04)} !important;
            }
            [class*="Table_ZebraMode__"] [class*="Table_Row__"]:nth-child(even):hover {
                background-color: ${getRgba(textColor, 0.1)} !important;
            }

           /* Активная строка таблицы Ant Design */
            .ant-table-row.active,
            .ant-table-row.active td,
            .ant-table-row.active [class*="Table_Cell__"] {
                background-color: rgba(124, 77, 255, 0.22) !important;
                border-color: rgba(124, 77, 255, 0.45) !important;
                color: ${textColor} !important;
            }
            .ant-table-row.active:hover,
            .ant-table-row.active:hover td,
            .ant-table-row.active:hover [class*="Table_Cell__"] {
                background-color: rgba(124, 77, 255, 0.32) !important;
            }
                            /* ═══ Активная строка таблицы (aria-selected) — перебивает Zebra ═══ */
            [class*="Table_ZebraMode__"] [class*="Table_Row__"][aria-selected="true"],
            [class*="Table_Row__"][aria-selected="true"] {
                background-color: rgba(124, 77, 255, 0.22) !important;
                border: 1px solid rgba(124, 77, 255, 0.45) !important;
                box-shadow: inset 0 0 0 1px rgba(124, 77, 255, 0.3) !important;
            }
            [class*="Table_ZebraMode__"] [class*="Table_Row__"][aria-selected="true"]:hover,
            [class*="Table_Row__"][aria-selected="true"]:hover {
                background-color: rgba(124, 77, 255, 0.32) !important;
            }
            [class*="Table_ZebraMode__"] [class*="Table_Row__"][aria-selected="true"] [class*="Table_Cell__"],
            [class*="Table_Row__"][aria-selected="true"] [class*="Table_Cell__"] {
                background-color: transparent !important;
                color: ${textColor} !important;
            }

            /* Ячейки */
            [class*="Table_Cell__"] {
                background: transparent !important;
                color: ${textColor} !important;
                border-color: ${getRgba(textColor, 0.08)} !important;
            }
            [class*="Table_ContentWrapper__"] {
                background: transparent !important;
                color: ${textColor} !important;
            }
            [class*="Table_Centered__"] {
                color: ${textColor} !important;
            }

            /* ═══ 27. КНОПКИ В ТАБЛИЦЕ ═══ */
            /* Primary / Contained */
            [class*="Buttons_Color_primary__"][class*="Buttons_Appearance_contained__"] {
                background-color: #7c4dff !important;
                color: #ffffff !important;
                border-color: #7c4dff !important;
            }
            [class*="Buttons_Color_primary__"][class*="Buttons_Appearance_contained__"]:hover {
                background-color: #9575ff !important;
                border-color: #9575ff !important;
            }

            /* Secondary / Outlined */
            [class*="Buttons_Color_secondary__"][class*="Buttons_Appearance_outlined__"] {
                background-color: transparent !important;
                color: ${textColor} !important;
                border: 1px solid ${getRgba(textColor, 0.25)} !important;
            }
            [class*="Buttons_Color_secondary__"][class*="Buttons_Appearance_outlined__"]:hover {
                background-color: ${getRgba(textColor, 0.1)} !important;
                border-color: ${getRgba(textColor, 0.4)} !important;
            }

            /* SVG иконки в кнопках */
            [class*="Buttons_SharedButton__"] svg,
            [class*="Buttons_Button__"] svg {
                color: currentColor !important;
            }

            /* ═══ 28. ФУТЕР ТАБЛИЦЫ + ПАГИНАЦИЯ ═══ */
            [class*="Table_FooterContainer__"],
            [class*="Table_PaginationContainer__"],
            [class*="Table_ActionsContainer__"] {
                background-color: ${getRgba(textColor, 0.04)} !important;
                color: ${textColor} !important;
                border-top: 1px solid ${getRgba(textColor, 0.1)} !important;
            }
            [class*="Pagination_Count__"] {
                color: ${textColor} !important;
            }
            [class*="Pagination_Count__"] strong {
                color: #ffffff !important;
            }

            /* ═══ 29. ТЕНИ И СКРОЛЛБАРЫ ТАБЛИЦЫ ═══ */
            [class*="Table_OverflowShadowRight__"],
            [class*="Table_OverflowShadowBottom__"] {
                background: linear-gradient(to right, transparent, ${color}) !important;
            }
            [class*="Table_OverflowShadowBottom__"] {
                background: linear-gradient(to bottom, transparent, ${color}) !important;
            }

            /* ═══ 30. ВСПЛЫВАЮЩИЕ ПОДСКАЗКИ/ДРОПДАУНЫ В ТАБЛИЦЕ ═══ */
            [class*="Table_TableHeadCell__"] [id*="mantine-"][id*="-target"] {
                color: ${textColor} !important;
            }

            /* ═══ СТАТУС ДИАЛОГА (SVG) ═══ */
            [class*="DialogsCard_PayloadStatus__"] svg {
                color: #ff9800 !important;
                filter: drop-shadow(0 0 3px rgba(255, 152, 0, 0.6)) !important;
                width: 22px !important;
                height: 22px !important;
                transition: filter 0.2s ease;
            }
            [class*="DialogsCard_Card"]:hover [class*="DialogsCard_PayloadStatus__"] svg {
                filter: drop-shadow(0 0 6px rgba(255, 152, 0, 0.9)) !important;
                color: #ffb74d !important;
            }

            /* ═══ INLINE FILTER BUTTON ═══ */
            [class*="inline-filter-button_label__"] {
                background-color: transparent !important;
                color: ${textColor} !important;
            }

            /* ═══ DATA-ALWAYS-DASHED ═══ */
            [data-always-dashed="true"] {
                background-color: rgba(66, 133, 244, 0.2) !important;
                color: #e3f2fd !important;
                padding: 2px 8px !important;
                border-radius: 4px !important;
                border: 1px solid rgba(66, 133, 244, 0.4) !important;
                font-weight: 500 !important;
            }

            /* ═══ 31. СТРАНИЦА НАСТРОЕК (AutoFAQ Settings / Ant Design) ═══ */
            .autofaq-settings-label-desc,
            .autofaq-settings-label-inner,
            .ant-form-item-label,
            .ant-tabs-tab-btn,
            .ant-collapse-header,
            .ant-collapse-content-box,
            .ant-collapse-content-box .ant-row,
            .ant-collapse-content-box .ant-form-item {
                color: ${textColor} !important;
            }
            .ant-tabs-tab-active .ant-tabs-tab-btn {
                color: #7c4dff !important;
                font-weight: 600 !important;
            }
            .ant-tabs-ink-bar {
                background-color: #7c4dff !important;
            }
            .ant-input,
            .ant-input-number-input,
            textarea.ant-input {
                color: ${textColor} !important;
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            .ant-input::placeholder,
            .ant-input-number-input::placeholder,
            textarea.ant-input::placeholder {
                color: ${getRgba(textColor, 0.4)} !important;
            }
            .ant-input-affix-wrapper {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            .ant-input-suffix .anticon,
            .ant-input-number-handler-wrap .anticon,
            .ant-collapse-header .anticon {
                color: ${textColor} !important;
                fill: currentColor !important;
            }
            .ant-switch-checked {
                background-color: #7c4dff !important;
            }
            /* ═══ 31.1 ФОН СТРАНИЦ (Layout / Content / Header) ═══
               Селекторы с body + двойными классами — перебивают CSS сайта,
               который грузится позже и тоже использует !important */
            body,
            body .ant-layout,
            body .ant-layout-content.app-body-content,
            body .app-body-content,
            body .app-body-content-header,
            body .app-body-content-inner {
                background-color: ${color} !important;
            }
            body .ant-layout-header.ant-layout-header {
                background-color: ${color} !important;
            }
            body .app-body-content-header {
                border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
            }
            /* Базовый цвет текста — наследуется всеми вложенными элементами
               (в т.ч. подсказками styled-components вида sc-fznJRM bTIjTR) */
            body .app-body-content {
                color: ${textColor} !important;
            }
            body .app-body-content h3,
            body .app-body-content-desc,
            body ${window.CHMAF_SELECTORS?.operatorName || '.user_menu-dropdown-user_name'},
            body .user_menu-language_switcher .user_menu-status-name {
                color: ${textColor} !important;
            }

            /* Кнопки */
            body .ant-btn.ant-btn {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: ${textColor} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            body .ant-btn-primary.ant-btn-primary {
                background-color: #7c4dff !important;
                border-color: #7c4dff !important;
                color: #ffffff !important;
            }
            body .ant-btn-primary.ant-btn-primary:hover,
            body .ant-btn-primary.ant-btn-primary:focus {
                background-color: #9575ff !important;
                border-color: #9575ff !important;
                color: #ffffff !important;
            }

            /* Инпуты */
            body input.ant-input.ant-input,
            body textarea.ant-input.ant-input {
                color: ${textColor} !important;
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            body input.ant-input.ant-input::placeholder,
            body textarea.ant-input.ant-input::placeholder {
                color: ${getRgba(textColor, 0.4)} !important;
            }
            body .ant-input-affix-wrapper.ant-input-affix-wrapper {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            body .ant-input-suffix .anticon.anticon,
            body .ant-input-number-handler-wrap .anticon.anticon {
                color: ${textColor} !important;
            }

            /* Числовые инпуты (обёртка) */
            body .ant-input-number.ant-input-number {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            body .ant-input-number-input {
                background-color: transparent !important;
            }
            body .ant-input-number-handler-up-inner,
            body .ant-input-number-handler-down-inner {
                color: ${textColor} !important;
            }

            /* Сайдбар сайта НЕ трогаем — у него свой дизайн.
               Красим только всплывающие подменю */
            body .ant-menu-submenu-popup,
            body .ant-menu-submenu-popup .ant-menu.ant-menu {
                background-color: ${color} !important;
            }
            body .ant-menu-submenu-popup .ant-menu-item,
            body .ant-menu-submenu-popup .ant-menu-submenu-title {
                color: ${textColor} !important;
            }
            body .ant-menu-submenu-popup .ant-menu-item:hover,
            body .ant-menu-submenu-popup .ant-menu-submenu-title:hover {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: #ffffff !important;
            }

            /* Коллапс — лёгкая заливка строк (аналог #fafafa на светлом) */
            body .ant-collapse.ant-collapse,
            body .ant-collapse .ant-collapse-item {
                background-color: ${getRgba(textColor, 0.04)} !important;
            }
            body .ant-collapse .ant-collapse-content {
                background-color: transparent !important;
            }
            body .ant-collapse.ant-collapse {
                border-color: ${getRgba(textColor, 0.15)} !important;
            }
            body .ant-collapse .ant-collapse-item {
                border-color: ${getRgba(textColor, 0.12)} !important;
            }
            body .ant-collapse .ant-collapse-content {
                border-top-color: ${getRgba(textColor, 0.1)} !important;
            }

            /* ═══ КАСТОМНЫЕ ПАНЕЛИ COLLAPSE (site-collapse-custom-panel) ═══ */
            /* Сайт красит такие панели в светлый #f7f7f7. CSS ниже — базовая страховка;
               гарантированно фон перебивает инлайн-патч patchCustomCollapsePanels()
               (style.setProperty с !important) в конце applyAppBgColor, т.к. у сайта
               фон задан с приоритетом, который CSS из <style> не побеждает. */
            body .ant-collapse-item.site-collapse-custom-panel {
                background: ${getRgba(textColor, 0.06)} !important;
                border-color: ${getRgba(textColor, 0.12)} !important;
            }
            body .ant-collapse .ant-collapse-header,
            body .ant-collapse-item.site-collapse-custom-panel > .ant-collapse-header {
                background-color: transparent !important;
                color: ${textColor} !important;
            }
            body .ant-collapse .ant-collapse-header:hover {
                background-color: ${getRgba(textColor, 0.06)} !important;
            }
            body .ant-collapse-content.ant-collapse-content,
            body .ant-collapse-content.ant-collapse-content-active,
            body .ant-collapse-content.ant-collapse-content-inactive,
            body .ant-collapse-item.site-collapse-custom-panel > .ant-collapse-content {
                background-color: transparent !important;
                color: ${textColor} !important;
            }
            body .ant-collapse .ant-collapse-expand-icon,
            body .ant-collapse .ant-collapse-expand-icon .anticon {
                color: ${textColor} !important;
                fill: currentColor !important;
            }

            /* Свитч в выключенном состоянии */
            body .ant-switch.ant-switch:not(.ant-switch-checked) {
                background-color: ${getRgba(textColor, 0.25)} !important;
            }

            /* Разделитель под табами */
            body .ant-tabs-nav::before {
                border-bottom-color: ${getRgba(textColor, 0.15)} !important;
            }

            /* Заблокированные поля (textarea disabled) */
            body textarea.ant-input.ant-input[disabled],
            body .ant-input.ant-input-disabled {
                background-color: ${getRgba(textColor, 0.06)} !important;
                color: ${getRgba(textColor, 0.45)} !important;
                border-color: ${getRgba(textColor, 0.12)} !important;
            }

            /* Аватар пользователя */
            body .ant-avatar-string {
                color: #ffffff !important;
            }

            /* ═══ 31b. ТАБЛИЦЫ НА СТРАНИЦАХ НАСТРОЕК (напр. «Оценки») ═══ */
            /* У .ant-table дефолтный белый фон, у th — #fafafa */
            body .ant-table,
            body .ant-table-container,
            body .ant-table-content,
            body .ant-table-content table {
                background-color: transparent !important;
                color: ${textColor} !important;
            }
            body .ant-table-thead > tr > th.ant-table-cell,
            body .ant-table-tbody > tr > td.ant-table-cell {
                background-color: transparent !important;
                color: ${textColor} !important;
                border-bottom-color: ${getRgba(textColor, 0.12)} !important;
            }
            body .ant-table-tbody > tr.ant-table-row:hover > td.ant-table-cell {
                background-color: ${getRgba(textColor, 0.06)} !important;
            }

            /* Описания полей форм (у сайта чёрный текст → не виден на тёмном) */
            body .field-text-label {
                color: ${textColor} !important;
            }
            body .field-text-description {
                color: ${getRgba(textColor, 0.65)} !important;
            }

            /* Селекты на страницах настроек (дефолтно белые) */
            body .ant-select:not(.ant-select-customize-input) .ant-select-selector {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
                color: ${textColor} !important;
            }
            body .ant-select-selection-item,
            body .ant-select-selection-placeholder,
            body .ant-select-arrow {
                color: ${textColor} !important;
            }

            /* Обычные/иконочные кнопки внутри таблиц (дефолтно белые) */
            body .ant-table .ant-btn:not(.ant-btn-primary):not(.ant-btn-link) {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
                color: ${textColor} !important;
            }

            /* ═══ 32. АРХИВ ТИКЕТОВ (Tickets Archive) ═══ */
            .expert-user_details-dt,
            .expert-user_details-dd {
                color: ${textColor} !important;
            }

            /* ═══ 33. ANT DESIGN MODAL / FILTER DIALOG ═══ */
            /* Само окно, шапка, подвал */
            .ant-modal-content,
            .ant-modal-header,
            .ant-modal-footer {
                background-color: ${color} !important;
                border-color: ${getRgba(textColor, 0.15)} !important;
            }
            .ant-modal-title,
            .ant-modal-close-x,
            .ant-modal-body,
            .ant-modal-body label,
            .ant-modal-body .autofaq-settings-label-inner,
            .ant-modal-body .autofaq-settings-label-desc,
            .ant-modal-body .ant-form-item-label {
                color: ${textColor} !important;
            }
            .ant-modal-close-x .anticon {
                color: ${textColor} !important;
                fill: currentColor !important;
            }

            /* DatePicker в модалке */
            .ant-modal-body .ant-picker {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            .ant-modal-body .ant-picker-input > input {
                color: ${textColor} !important;
            }
            .ant-modal-body .ant-picker-suffix .anticon {
                color: ${textColor} !important;
            }

            /* Select в модалке */
            .ant-modal-body .ant-select-selector {
                background-color: ${getRgba(textColor, 0.08)} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            .ant-modal-body .ant-select-selection-placeholder,
            .ant-modal-body .ant-select-selection-search-input {
                color: ${getRgba(textColor, 0.5)} !important;
            }
            .ant-modal-body .ant-select-arrow .anticon {
                color: ${textColor} !important;
            }

            /* Input / Affix в модалке */
            .ant-modal-body .ant-input,
            .ant-modal-body .ant-input-affix-wrapper {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: ${textColor} !important;
                border-color: ${getRgba(textColor, 0.2)} !important;
            }
            .ant-modal-body .ant-input::placeholder {
                color: ${getRgba(textColor, 0.4)} !important;
            }
            .ant-modal-body .ant-input-suffix .anticon-close-circle {
                color: ${textColor} !important;
            }

            /* Кнопки футера модалки */
            .ant-modal-footer .ant-btn {
                background-color: ${getRgba(textColor, 0.08)} !important;
                color: ${textColor} !important;
                border-color: ${getRgba(textColor, 0.25)} !important;
            }
            .ant-modal-footer .ant-btn-primary {
                background-color: #7c4dff !important;
                border-color: #7c4dff !important;
                color: #ffffff !important;
            }

            /* Выпадающие списки Ant Design (портал) */
            .ant-select-dropdown,
            .ant-picker-dropdown .ant-picker-panel-container {
                background-color: ${color} !important;
                border: 1px solid ${getRgba(textColor, 0.15)} !important;
                box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
            }
            .ant-select-item,
            .ant-picker-content th,
            .ant-picker-cell,
            .ant-picker-header-view,
            .ant-picker-header button {
                color: ${textColor} !important;
            }
            .ant-select-item-option-selected,
            .ant-select-item-option-active,
            .ant-picker-cell:hover:not(.ant-picker-cell-selected):not(.ant-picker-cell-range-start):not(.ant-picker-cell-range-end) .ant-picker-cell-inner {
                background-color: ${getRgba(textColor, 0.12)} !important;
            }
            .ant-picker-cell-selected .ant-picker-cell-inner,
            .ant-picker-cell-range-start .ant-picker-cell-inner,
            .ant-picker-cell-range-end .ant-picker-cell-inner {
                background-color: #7c4dff !important;
                color: #ffffff !important;
            }
            .ant-picker-today-btn {
                color: #7c4dff !important;
            }
            .ant-picker-header {
                border-bottom-color: ${getRgba(textColor, 0.15)} !important;
            }
            .ant-picker-time-panel-column > li.ant-picker-time-panel-cell .ant-picker-time-panel-cell-inner {
                color: ${textColor} !important;
            }
            .ant-picker-time-panel-column > li.ant-picker-time-panel-cell-selected .ant-picker-time-panel-cell-inner {
                background-color: #7c4dff !important;
                color: #ffffff !important;
            }
        `;
        }

        // PREMIUM BADGE — только для ТП
        if (isTP()) {
            cssRules += `
            /* ═══ PREMIUM BADGE ═══
               Стилизуется только «чистый» бейдж (span с текстом). Внешняя обёртка с вложенным
               бейджем нейтрализуется — раньше рамка и звезда рисовались дважды. */
            span[data-premium-badge="true"],
            span[data-premium-badge="true"][id*="mantine-"] {
                background: linear-gradient(135deg, rgba(30, 58, 138, 0.96) 0%, rgba(55, 48, 163, 0.96) 100%) !important;
                color: #eaf2ff !important;
                border: 1px solid rgba(250, 204, 21, 0.55) !important;
                border-radius: 999px !important;
                padding: 1px 8px 1px 9px !important;
                font-weight: 700 !important;
                font-size: 0.82em !important;
                letter-spacing: 0.05em !important;
                box-shadow: 0 0 10px rgba(250, 204, 21, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;
                display: inline-flex !important;
                align-items: center !important;
                gap: 5px !important;
                white-space: nowrap !important;
                text-transform: uppercase !important;
                text-shadow: 0 1px 2px rgba(0,0,0,0.35) !important;
                vertical-align: middle !important;
                word-break: keep-all !important;
                overflow-wrap: normal !important;
                line-break: strict !important;
                transition: box-shadow .2s ease, border-color .2s ease !important;
            }
            span[data-premium-badge="true"]::after,
            span[data-premium-badge="true"][id*="mantine-"]::after {
                content: "" !important;
                flex: none !important;
                width: 11px !important;
                height: 11px !important;
                background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9L12 2.5z' fill='%23fde047' stroke='%23f59e0b' stroke-width='1.2' stroke-linejoin='round'/%3E%3C/svg%3E") center / contain no-repeat !important;
                filter: drop-shadow(0 0 3px rgba(253, 224, 71, 0.7)) !important;
            }
            span[data-premium-badge="true"]:hover,
            span[data-premium-badge="true"][id*="mantine-"]:hover {
                box-shadow: 0 0 14px rgba(250, 204, 21, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.2) !important;
                border-color: rgba(253, 224, 71, 0.95) !important;
            }
            /* Внешняя обёртка вокруг бейджа — без собственного оформления */
            span[data-premium-badge="true"]:has(span[data-premium-badge="true"]) {
                background: none !important;
                border: 0 !important;
                box-shadow: none !important;
                padding: 0 !important;
                border-radius: 0 !important;
                display: inline-block !important;
            }
            span[data-premium-badge="true"]:has(span[data-premium-badge="true"])::after { content: none !important; display: none !important; }
            `;
        }

        // ─── Просроченный SLA в таблицах (тёмный фон) ───
        // Классы вида table_row__CbLFN / table_cell__3zHhG генерируются сборкой
        // и меняются, поэтому цепляемся за стабильный data-атрибут и начало имени класса.
        if (hexBrightness(color) < 128) {
            cssRules += `
    /* Атрибуты повышают специфичность выше правила сайта (0,3,0) */
    tr[data-is-sla-expired="true"][data-row-id] > td[class*="table_cell"][role],
    tr[data-is-sla-expired="true"][data-row-id] > td[role] {
        background-color: #33326b !important;
    }
    tr[data-is-sla-expired="true"][data-row-id][aria-disabled]:hover > td[class*="table_cell"][role] {
        background-color: #45438f !important;
    }

    /* ═══ Новый фронтенд: /settings/*, архив, логи ═══ */
    /* Карточки (Группы, Спам-фильтр и др.) */
    [class*="card_card__"] {
        background-color: rgba(255, 255, 255, 0.04) !important;
        border-color: rgba(255, 255, 255, 0.12) !important;
        color: #e3e8f0 !important;
    }
    [class*="card_card__"]:hover {
        background-color: rgba(124, 77, 255, 0.10) !important;
        border-color: rgba(124, 77, 255, 0.45) !important;
    }
    /* Текст (сайт красит в rgba(0,0,0,.85) — не виден на тёмном) */
    [class*="typography_typography__"] {
        color: #e3e8f0 !important;
    }
    /* Номер правила в спам-фильтре */
    [class*="rule-item-header_number__"] {
        background-color: rgba(255, 255, 255, 0.08) !important;
        color: #e3e8f0 !important;
    }
    /* Карточки выбора группы (Приветствие, Автоответы) */
    [class*="group-option-card_card__"] {
        background-color: rgba(255, 255, 255, 0.04) !important;
        border-color: rgba(255, 255, 255, 0.12) !important;
        color: #e3e8f0 !important;
    }
    [class*="group-option-card_card__"]:hover {
        border-color: rgba(124, 77, 255, 0.45) !important;
    }
    [class*="group-option-card_selected__"] {
        background-color: rgba(124, 77, 255, 0.18) !important;
        border-color: rgba(124, 77, 255, 0.6) !important;
    }
    /* Заголовок таблицы пар (Идентификация) */
    [class*="pair-row_rowTableHeading__"] {
        background-color: rgba(255, 255, 255, 0.06) !important;
        color: #e3e8f0 !important;
    }
    /* Поля ввода текста */
    textarea:not([class*="glass"]):not(:is([id^="AF_"], .extwindows, #rightPanel) textarea) {
        background-color: rgba(255, 255, 255, 0.04) !important;
        color: #e3e8f0 !important;
        border-color: rgba(255, 255, 255, 0.14) !important;
    }
    .cm-comment {
        color: #8b95a7 !important;
    }
    /* Белые outlined-кнопки («Сохранить», «Сбросить» в архиве/логах и т.п.) */
    button[class*="Buttons_Appearance_outlined__"] {
        background-color: rgba(255, 255, 255, 0.06) !important;
        color: #cfd6e4 !important;
        border-color: rgba(255, 255, 255, 0.18) !important;
    }
    button[class*="Buttons_Appearance_outlined__"]:hover:not(:disabled) {
        background-color: rgba(124, 77, 255, 0.18) !important;
        border-color: rgba(124, 77, 255, 0.5) !important;
        color: #ffffff !important;
    }
    button[class*="Buttons_Appearance_outlined__"]:disabled {
        opacity: 0.45 !important;
    }

    /* Кнопки «Сохранить» / «Сбросить» у панели фильтров (архив, логи) —
       это div.inline-filter-label без data-active (у чипов фильтров он есть) */
    div[class*="inline-filter-label_label__"]:not([data-active]) {
        background-color: rgba(255, 255, 255, 0.06) !important;
        border: 1px solid rgba(255, 255, 255, 0.18) !important;
        color: #cfd6e4 !important;
        cursor: pointer;
    }
    div[class*="inline-filter-label_label__"]:not([data-active]) * {
        color: inherit !important;
    }
    div[class*="inline-filter-label_label__"]:not([data-active]):hover {
        background-color: rgba(124, 77, 255, 0.18) !important;
        border-color: rgba(124, 77, 255, 0.5) !important;
        color: #ffffff !important;
    }

    /* Псевдо-селекты на /settings/applications/.../operators:
       в input лежит служебное значение (close, LessPayload…), а подпись
       рисуется отдельным div поверх. Скрываем значение, пока поле не в фокусе. */
    .ant-input-affix-wrapper:has(+ div[class]) > input.ant-input:not(:focus) {
        color: transparent !important;
    }
    .ant-input-affix-wrapper + div[class] {
        color: #e3e8f0 !important;
        background: transparent !important;
    }

    /* ═══ Старые (Ant Design) страницы настроек ═══ */
    /* Теги в мультиселектах (Оценка: «Входящий», «Исходящий»…) */
    body .ant-select-multiple .ant-select-selection-item {
        background: rgba(124, 77, 255, 0.18) !important;
        border: 1px solid rgba(124, 77, 255, 0.45) !important;
        color: #e3e8f0 !important;
    }
    body .ant-select-multiple .ant-select-selection-item-remove,
    body .ant-select-multiple .ant-select-selection-item-remove * {
        color: #cfd6e4 !important;
    }
    body .ant-select-clear {
        background: transparent !important;
        color: #9aa4b5 !important;
    }
    /* Стрелки числовых полей */
    body .ant-input-number-handler-wrap {
        background: rgba(255, 255, 255, 0.06) !important;
        border-left-color: rgba(255, 255, 255, 0.14) !important;
    }
    body .ant-input-number-handler {
        border-color: rgba(255, 255, 255, 0.14) !important;
    }
    body .ant-input-number-handler * {
        color: #cfd6e4 !important;
    }
    /* Общие: футер и даты */
    body .ant-layout-footer {
        background: transparent !important;
        color: #9aa4b5 !important;
    }
    body .ant-layout-content time,
    body .ant-layout-content span:has(> time) {
        color: #cfd6e4 !important;
    }
    /* Чекбоксы и пагинация (Пользователи) */
    body .ant-checkbox-wrapper .ant-checkbox-inner,
    body .ant-checkbox .ant-checkbox-inner {
        background-color: rgba(255, 255, 255, 0.06) !important;
        border-color: rgba(255, 255, 255, 0.3) !important;
    }
    body .ant-checkbox-checked .ant-checkbox-inner {
        background-color: #7c4dff !important;
        border-color: #7c4dff !important;
    }
    body .ant-pagination .ant-pagination-item,
    body .ant-pagination .ant-pagination-item-link {
        background: rgba(255, 255, 255, 0.06) !important;
        border-color: rgba(255, 255, 255, 0.14) !important;
        color: #cfd6e4 !important;
    }
    body .ant-pagination .ant-pagination-item a {
        color: #cfd6e4 !important;
    }
    body .ant-pagination .ant-pagination-item-active {
        background: rgba(124, 77, 255, 0.25) !important;
        border-color: #7c4dff !important;
    }
    body .ant-pagination .ant-pagination-item-active a {
        color: #ffffff !important;
    }

    /* Бейдж статуса «Все изменения опубликованы» (база знаний) */
    [class*="status-badge-container_root"][data-status="success"] {
        background: linear-gradient(135deg, #1f5f17 0%, #2e8b20 100%) !important;
        border: 1px solid #3fae2c !important;
        color: #eaffe3 !important;
        box-shadow: 0 0 0 1px rgba(63, 174, 44, .15), 0 2px 10px rgba(46, 139, 32, .35) !important;
        text-shadow: 0 1px 1px rgba(0, 0, 0, .3) !important;
    }
    [class*="status-badge-container_root"][data-status="success"] * {
        color: inherit !important;
    }
`;
        }

        injectStyleInto(document, 'chmaf-bg-main', cssRules);
        // инжектим во ВСЕ same-origin iframe'ы (в т.ч. вложенные): страницы
        // настроек вроде «Группы» живут в отдельных фреймах, не только NEW_FRONTEND
        forEachSameOriginDoc(doc => {
            if (doc !== document) injectStyleInto(doc, 'chmaf-bg-iframe', cssRules);
        });

        // ─── Инлайн-патч кастомных панелей Collapse (их фон CSS не перебивается) ───
        forEachSameOriginDoc(doc => patchCustomCollapsePanels(doc, getRgba(textColor, 0.06), getRgba(textColor, 0.12), textColor));
    };

    // ─── Помечаем комментарии оператора (OperatorComment) ───
    const markOperatorComments = () => {
        document.querySelectorAll(
            '[class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-comment-checked])'
        ).forEach(msg => {
            const hasActionButtons = msg.querySelector('[class*="Buttons_SharedButton"]');
            const hasForwarded = msg.querySelector('[class*="ChatMessages_RegularMessageForwardedMessagesContainer__"] > *');
            if (!hasActionButtons && !hasForwarded) {
                msg.setAttribute('data-operator-comment', 'true');
            }
            msg.setAttribute('data-comment-checked', 'true');
        });
    };

    // ─── Подсветка PREMIUM-элементов ───
    const highlightPremiumBadges = () => {
        const processDoc = (doc) => {
            if (!doc || !doc.body) return;
            // Только span'ы с id вида mantine-*-target и содержащие "Premium"
            const spans = doc.querySelectorAll('span[id*="mantine-"][id*="-target"]');
            spans.forEach(span => {
                if (!/premium/i.test(span.textContent)) return;
                // Бейдж ставим на самый вложенный span, который владеет текстом,
                // чтобы внешняя обёртка не получала рамку/звезду второй раз.
                let owner = span;
                const walker = doc.createTreeWalker(span, NodeFilter.SHOW_TEXT);
                let node;
                while ((node = walker.nextNode())) {
                    if (/premium/i.test(node.nodeValue)) {
                        owner = node.parentElement?.closest('span') || span;
                        break;
                    }
                }
                if (owner !== span) span.removeAttribute('data-premium-badge');
                if (!owner.hasAttribute('data-premium-badge')) owner.setAttribute('data-premium-badge', 'true');
            });
        };
        processDoc(document);
        const iframe = document.querySelector(window.CHMAF_SELECTORS?.iframeBroad || '[class^="NEW_FRONTEND"]');
        if (iframe) {
            const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
            if (iframeDoc) processDoc(iframeDoc);
        }
    };

    // ═══════════════════════════════════════════════════════
    // ═══ PREMIUM BADGE — УНИВЕРСАЛЬНЫЙ (светлая тема) ═══
    // ═══════════════════════════════════════════════════════
    const applyPremiumBadgeStyles = () => {
        const isDark = (Settings.get('appBgColor') || '#FFFFFF').toUpperCase() !== '#FFFFFF';

        // Если тёмный фон — пропускаем, там уже есть свой блок внутри cssRules
        if (isDark) {
            const el = document.getElementById('chmaf-premium-light');
            const iframe = document.querySelector(window.CHMAF_SELECTORS?.iframeBroad || '[class^="NEW_FRONTEND"]');
            const iframeDoc = iframe?.contentDocument || iframe?.contentWindow?.document;
            if (el) el.remove();
            if (iframeDoc) {
                const elIf = iframeDoc.getElementById('chmaf-premium-light');
                if (elIf) elIf.remove();
            }
            return;
        }

        const lightCss = `
        span[data-premium-badge="true"][class*="Typography"],
        span[data-premium-badge="true"][id*="mantine-"] {
            background: linear-gradient(135deg, #4c1d95 0%, #ea580c 100%) !important;
            color: #ffffff !important;
            border: 1px solid rgba(255, 255, 255, 0.45) !important;
            border-radius: 999px !important;
            padding: 2px 9px 2px 10px !important;
            font-weight: 800 !important;
            font-size: 0.8em !important;
            letter-spacing: 0.05em !important;
            box-shadow: 0 2px 8px rgba(234, 88, 12, 0.35), inset 0 1px 0 rgba(255,255,255,0.28) !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 5px !important;
            white-space: nowrap !important;
            text-transform: uppercase !important;
            text-shadow: 0 1px 2px rgba(0,0,0,0.3) !important;
            vertical-align: middle !important;
            word-break: keep-all !important;
            overflow-wrap: normal !important;
            line-break: strict !important;
            transition: box-shadow .2s ease, transform .2s ease !important;
        }

        span[data-premium-badge="true"][class*="Typography"]::after,
        span[data-premium-badge="true"][id*="mantine-"]::after {
            content: "" !important;
            flex: none !important;
            width: 11px !important;
            height: 11px !important;
            background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M12 2.5l2.9 6.1 6.6.9-4.8 4.6 1.2 6.6L12 17.5l-5.9 3.2 1.2-6.6L2.5 9.5l6.6-.9L12 2.5z' fill='%23fde047' stroke='%23f59e0b' stroke-width='1.2' stroke-linejoin='round'/%3E%3C/svg%3E") center / contain no-repeat !important;
            filter: drop-shadow(0 1px 1px rgba(0,0,0,0.35)) !important;
        }

        span[data-premium-badge="true"][class*="Typography"]:hover,
        span[data-premium-badge="true"][id*="mantine-"]:hover {
            box-shadow: 0 4px 14px rgba(234, 88, 12, 0.5), inset 0 1px 0 rgba(255,255,255,0.35) !important;
            transform: translateY(-1px) !important;
        }

        /* Внешняя обёртка вокруг бейджа — без собственного оформления */
        span[data-premium-badge="true"]:has(span[data-premium-badge="true"]) {
            background: none !important;
            border: 0 !important;
            box-shadow: none !important;
            padding: 0 !important;
            border-radius: 0 !important;
            transform: none !important;
            display: inline-block !important;
        }
        span[data-premium-badge="true"]:has(span[data-premium-badge="true"])::after { content: none !important; display: none !important; }
    `;

        const inject = (targetDoc) => injectStyleInto(targetDoc, 'chmaf-premium-light', lightCss);

        inject(document);
        const iframe = document.querySelector(window.CHMAF_SELECTORS?.iframeBroad || '[class^="NEW_FRONTEND"]');
        if (iframe) {
            const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
            if (iframeDoc) inject(iframeDoc);
        }
    };




    // Применяем темы при запуске и по интервалу —
    // iframe нового фронта подгружается с задержкой и может пересоздаваться SPA-роутером.
    applyAppBgColor();
    if (isTP()) {
        applyPremiumBadgeStyles();
        markOperatorComments();
        highlightPremiumBadges();
    }

    // Пометки сообщений/бейджей гоняем не по таймеру, а по факту изменений DOM
    let marksTimer = null;
    const scheduleDynamicMarks = () => {
        if (!isTP()) return;
        if (marksTimer) return;
        marksTimer = setTimeout(() => {
            marksTimer = null;
            markOperatorComments();
            highlightPremiumBadges();
        }, 500);
    };

    // Страховочный тик темы: поздняя загрузка/пересоздание iframe нового фронта,
    // SPA-редиректы через /login и т.п. Дедуп в injectStyleInto делает повторный
    // прогон того же CSS практически бесплатным, поэтому держим прежние 2 сек.
    setInterval(() => {
        applyAppBgColor();
        if (isTP()) applyPremiumBadgeStyles();
    }, 2000);





    /* ============================================================
       DARK THEME for /tickets/archive
       Target: .ant-layout.app-body
       ============================================================ */

    const applyTicketsArchiveDarkTheme = () => {
        // ⛔ Только для страниц архива тикетов и логов
        if (!window.location.href.includes('/tickets/archive') && !window.location.href.includes('/logs')) {
            return;
        }

        const color = Settings.get('appBgColor') || '#FFFFFF';
        const isWhite = color.toUpperCase() === '#FFFFFF';

        // ─── Белый фон = удаляем кастом и выходим (дефолт) ───
        if (isWhite) {
            const el = document.getElementById('chmaf-tickets-archive-dark');
            if (el) el.remove();
            return;
        }

        const brightness = hexBrightness(color);
        const textColor = brightness >= 128 ? '#1A1A1A' : '#E0E0E0';
        const isDarkBg = brightness < 128;
        const getRgba = hexToRgba;

        let cssRules = `
    /* ═══ 0. ОСНОВНОЙ КОНТЕЙНЕР — .ant-layout.app-body + .app-body-content-inner ═══ */
    .ant-layout.app-body,
    .app-body-content-inner,
    .app-body-content-inner-plain-deep {
        background-color: ${color} !important;
        color: ${textColor} !important;
    }

    /* ═══ 1. ШАПКА (Header) ═══ */
    .ant-layout.app-body .ant-layout-header,
    .ant-layout.app-body [class*="Header"] {
        background-color: ${getRgba(color, 0.95)} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
        color: ${textColor} !important;
        backdrop-filter: blur(10px) !important;
    }
    .ant-layout.app-body .ant-layout-header * {
        color: ${textColor} !important;
    }

    /* ═══ 2. БОКОВОЕ МЕНЮ (Sider) ═══ */
    .ant-layout.app-body .ant-layout-sider,
    .ant-layout.app-body [class*="Sider"] {
        background-color: ${getRgba(color, 0.98)} !important;
        border-right: 1px solid ${getRgba(textColor, 0.08)} !important;
    }
    .ant-layout.app-body .ant-layout-sider .ant-menu,
    .ant-layout.app-body [class*="Sider"] [class*="menu"] {
        background-color: transparent !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-layout-sider .ant-menu-item,
    .ant-layout.app-body .ant-layout-sider .ant-menu-submenu-title {
        color: ${textColor} !important;
        background: transparent !important;
    }
    .ant-layout.app-body .ant-layout-sider .ant-menu-item:hover,
    .ant-layout.app-body .ant-layout-sider .ant-menu-submenu-title:hover {
        background-color: ${getRgba(textColor, 0.08)} !important;
        color: #ffffff !important;
    }
    .ant-layout.app-body .ant-layout-sider .ant-menu-item-selected,
    .ant-layout.app-body .ant-layout-sider .ant-menu-item-active {
        background-color: ${getRgba(textColor, 0.15)} !important;
        color: #ffffff !important;
        border-right: 3px solid #7c4dff !important;
    }
    .ant-layout.app-body .ant-layout-sider .ant-menu-item-selected a,
    .ant-layout.app-body .ant-layout-sider .ant-menu-item a {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-layout-sider .ant-menu-item-selected a {
        color: #ffffff !important;
    }

    /* ═══ 3. КОНТЕНТ (Content) ═══ */
    .ant-layout.app-body .ant-layout-content,
    .ant-layout.app-body [class*="Content"] {
        background-color: ${color} !important;
        color: ${textColor} !important;
    }

    /* ═══ 4. ТАБЛИЦЫ (Table) ═══ */
    .ant-layout.app-body .ant-table {
        background-color: transparent !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-table-thead > tr > th {
        background-color: ${getRgba(textColor, 0.08)} !important;
        color: ${textColor} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.15)} !important;
        font-weight: 600 !important;
    }
    .ant-layout.app-body .ant-table-tbody > tr > td {
        background-color: transparent !important;
        color: ${textColor} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.06)} !important;
    }
    .ant-layout.app-body .ant-table-tbody > tr:hover > td {
        background-color: ${getRgba(textColor, 0.06)} !important;
    }
    .ant-layout.app-body .ant-table-tbody > tr.ant-table-row-selected > td {
        background-color: ${getRgba('#7c4dff', 0.15)} !important;
    }
    .ant-layout.app-body .ant-table-cell-row-hover {
        background-color: ${getRgba(textColor, 0.08)} !important;
    }
    .ant-layout.app-body .ant-table-empty .ant-table-cell {
        background-color: ${getRgba(textColor, 0.03)} !important;
    }
    .ant-layout.app-body .ant-empty-description {
        color: ${getRgba(textColor, 0.5)} !important;
    }

    /* ═══ 5. ПАГИНАЦИЯ (Pagination) ═══ */
    .ant-layout.app-body .ant-pagination {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-pagination-item {
        background-color: ${getRgba(textColor, 0.08)} !important;
        border-color: ${getRgba(textColor, 0.15)} !important;
    }
    .ant-layout.app-body .ant-pagination-item a {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-pagination-item:hover {
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-pagination-item-active {
        background-color: #7c4dff !important;
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-pagination-item-active a {
        color: #ffffff !important;
    }
    .ant-layout.app-body .ant-pagination-prev .ant-pagination-item-link,
    .ant-layout.app-body .ant-pagination-next .ant-pagination-item-link {
        background-color: ${getRgba(textColor, 0.08)} !important;
        border-color: ${getRgba(textColor, 0.15)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-pagination-disabled .ant-pagination-item-link {
        color: ${getRgba(textColor, 0.3)} !important;
    }
    .ant-layout.app-body .ant-pagination-options-quick-jumper input {
        background-color: ${getRgba(textColor, 0.08)} !important;
        color: ${textColor} !important;
        border-color: ${getRgba(textColor, 0.2)} !important;
    }

    /* ═══ 6. ИНПУТЫ, СЕЛЕКТЫ, ДАТАПИКЕРЫ ═══ */
    .ant-layout.app-body .ant-input,
    .ant-layout.app-body .ant-input-affix-wrapper,
    .ant-layout.app-body .ant-select-selector,
    .ant-layout.app-body .ant-picker {
        background-color: ${getRgba(textColor, 0.08)} !important;
        color: ${textColor} !important;
        border-color: ${getRgba(textColor, 0.2)} !important;
        border-radius: 6px !important;
    }
    .ant-layout.app-body .ant-input::placeholder,
    .ant-layout.app-body .ant-input-affix-wrapper input::placeholder {
        color: ${getRgba(textColor, 0.4)} !important;
    }
    .ant-layout.app-body .ant-input:hover,
    .ant-layout.app-body .ant-input-affix-wrapper:hover,
    .ant-layout.app-body .ant-select-selector:hover,
    .ant-layout.app-body .ant-picker:hover {
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-input:focus,
    .ant-layout.app-body .ant-input-affix-wrapper:focus,
    .ant-layout.app-body .ant-input-focused,
    .ant-layout.app-body .ant-select-focused .ant-select-selector,
    .ant-layout.app-body .ant-picker-focused {
        border-color: #7c4dff !important;
        box-shadow: 0 0 0 2px ${getRgba('#7c4dff', 0.2)} !important;
    }
    .ant-layout.app-body .ant-input-prefix,
    .ant-layout.app-body .ant-input-suffix,
    .ant-layout.app-body .ant-select-arrow,
    .ant-layout.app-body .ant-picker-suffix {
        color: ${getRgba(textColor, 0.5)} !important;
    }
    .ant-layout.app-body .ant-select-dropdown {
        background-color: ${color} !important;
        border: 1px solid ${getRgba(textColor, 0.15)} !important;
        box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
    }
    .ant-layout.app-body .ant-select-item {
        color: ${textColor} !important;
        background: transparent !important;
    }
    .ant-layout.app-body .ant-select-item-option-active,
    .ant-layout.app-body .ant-select-item-option:hover {
        background-color: ${getRgba(textColor, 0.12)} !important;
    }
    .ant-layout.app-body .ant-select-item-option-selected {
        background-color: ${getRgba(textColor, 0.18)} !important;
        color: #ffffff !important;
        font-weight: 600 !important;
    }
    .ant-layout.app-body .ant-picker-panel,
    .ant-layout.app-body .ant-picker-dropdown {
        background-color: ${color} !important;
        border-color: ${getRgba(textColor, 0.15)} !important;
    }
    .ant-layout.app-body .ant-picker-cell {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-picker-cell-in-view {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-picker-cell:hover:not(.ant-picker-cell-selected):not(.ant-picker-cell-range-start):not(.ant-picker-cell-range-end) .ant-picker-cell-inner {
        background-color: ${getRgba(textColor, 0.12)} !important;
    }
    .ant-layout.app-body .ant-picker-cell-selected .ant-picker-cell-inner,
    .ant-layout.app-body .ant-picker-cell-range-start .ant-picker-cell-inner,
    .ant-layout.app-body .ant-picker-cell-range-end .ant-picker-cell-inner {
        background-color: #7c4dff !important;
        color: #ffffff !important;
    }
    .ant-layout.app-body .ant-picker-header {
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-picker-header button {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-picker-content th {
        color: ${getRgba(textColor, 0.6)} !important;
    }

    /* ═══ 7. КНОПКИ (Buttons) ═══ */
    .ant-layout.app-body .ant-btn {
        background-color: ${getRgba(textColor, 0.08)} !important;
        color: ${textColor} !important;
        border-color: ${getRgba(textColor, 0.2)} !important;
        border-radius: 6px !important;
        transition: all 0.2s ease !important;
    }
    .ant-layout.app-body .ant-btn:hover {
        border-color: #7c4dff !important;
        color: #ffffff !important;
        background-color: ${getRgba(textColor, 0.15)} !important;
    }
    .ant-layout.app-body .ant-btn-primary {
        background-color: #7c4dff !important;
        border-color: #7c4dff !important;
        color: #ffffff !important;
    }
    .ant-layout.app-body .ant-btn-primary:hover {
        background-color: #9575ff !important;
        border-color: #9575ff !important;
    }
    .ant-layout.app-body .ant-btn-dangerous {
        background-color: ${getRgba('#ff4d4f', 0.15)} !important;
        border-color: #ff4d4f !important;
        color: #ff4d4f !important;
    }
    .ant-layout.app-body .ant-btn-dangerous:hover {
        background-color: #ff4d4f !important;
        color: #ffffff !important;
    }
    .ant-layout.app-body .ant-btn-link {
        background: transparent !important;
        border: none !important;
        color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-btn-link:hover {
        color: #9575ff !important;
        background: ${getRgba('#7c4dff', 0.1)} !important;
    }

    /* ═══ 8. ТЕГИ / БЕЙДЖИ (Tags) ═══ */
    .ant-layout.app-body .ant-tag {
        background-color: ${getRgba(textColor, 0.08)} !important;
        color: ${textColor} !important;
        border-color: ${getRgba(textColor, 0.15)} !important;
    }
    .ant-layout.app-body .ant-tag-blue {
        background-color: ${getRgba('#1890ff', 0.15)} !important;
        color: #69c0ff !important;
        border-color: ${getRgba('#1890ff', 0.3)} !important;
    }
    .ant-layout.app-body .ant-tag-green {
        background-color: ${getRgba('#52c41a', 0.15)} !important;
        color: #95de64 !important;
        border-color: ${getRgba('#52c41a', 0.3)} !important;
    }
    .ant-layout.app-body .ant-tag-red {
        background-color: ${getRgba('#ff4d4f', 0.15)} !important;
        color: #ff7875 !important;
        border-color: ${getRgba('#ff4d4f', 0.3)} !important;
    }
    .ant-layout.app-body .ant-tag-orange {
        background-color: ${getRgba('#fa8c16', 0.15)} !important;
        color: #ffc069 !important;
        border-color: ${getRgba('#fa8c16', 0.3)} !important;
    }
    .ant-layout.app-body .ant-tag-purple {
        background-color: ${getRgba('#722ed1', 0.15)} !important;
        color: #b37feb !important;
        border-color: ${getRgba('#722ed1', 0.3)} !important;
    }

    /* ═══ 9. МОДАЛЬНЫЕ ОКНА (Modal) ═══ */
    .ant-layout.app-body .ant-modal-content,
    .ant-layout.app-body .ant-modal-header {
        background-color: ${color} !important;
        color: ${textColor} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-modal-title {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-modal-close {
        color: ${getRgba(textColor, 0.5)} !important;
    }
    .ant-layout.app-body .ant-modal-close:hover {
        color: ${textColor} !important;
        background-color: ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-modal-body {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-modal-footer {
        border-top: 1px solid ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body ~ .ant-modal-mask,
    .ant-modal-mask {
        background-color: rgba(0, 0, 0, 0.7) !important;
    }

    /* ═══ 10. ДРОПДАУНЫ / МЕНЮ (Dropdown) ═══ */
    .ant-layout.app-body .ant-dropdown-menu,
    .ant-dropdown-menu {
        background-color: ${color} !important;
        border: 1px solid ${getRgba(textColor, 0.15)} !important;
        box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
    }
    .ant-layout.app-body .ant-dropdown-menu-item,
    .ant-dropdown-menu-item {
        color: ${textColor} !important;
        background: transparent !important;
    }
    .ant-layout.app-body .ant-dropdown-menu-item:hover,
    .ant-dropdown-menu-item:hover {
        background-color: ${getRgba(textColor, 0.12)} !important;
        color: #ffffff !important;
    }
    .ant-layout.app-body .ant-dropdown-menu-item-danger,
    .ant-dropdown-menu-item-danger {
        color: #ff7875 !important;
    }
    .ant-layout.app-body .ant-dropdown-menu-item-danger:hover,
    .ant-dropdown-menu-item-danger:hover {
        background-color: ${getRgba('#ff4d4f', 0.15)} !important;
    }
    .ant-layout.app-body .ant-dropdown-menu-item-divider,
    .ant-dropdown-menu-item-divider {
        background-color: ${getRgba(textColor, 0.1)} !important;
    }

    /* ═══ 11. ЧЕКБОКСЫ И РАДИО ═══ */
    .ant-layout.app-body .ant-checkbox-wrapper {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-checkbox-inner {
        background-color: ${getRgba(textColor, 0.08)} !important;
        border-color: ${getRgba(textColor, 0.3)} !important;
    }
    .ant-layout.app-body .ant-checkbox-checked .ant-checkbox-inner {
        background-color: #7c4dff !important;
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-checkbox-indeterminate .ant-checkbox-inner::after {
        background-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-radio-wrapper {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-radio-inner {
        background-color: ${getRgba(textColor, 0.08)} !important;
        border-color: ${getRgba(textColor, 0.3)} !important;
    }
    .ant-layout.app-body .ant-radio-checked .ant-radio-inner {
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-radio-checked .ant-radio-inner::after {
        background-color: #7c4dff !important;
    }

    /* ═══ 12. ТАБЫ (Tabs) ═══ */
    .ant-layout.app-body .ant-tabs {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-tabs-tab {
        color: ${getRgba(textColor, 0.6)} !important;
        background: transparent !important;
    }
    .ant-layout.app-body .ant-tabs-tab:hover {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-tabs-tab-active .ant-tabs-tab-btn {
        color: #7c4dff !important;
        font-weight: 600 !important;
    }
    .ant-layout.app-body .ant-tabs-ink-bar {
        background-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-tabs-nav::before {
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
    }

    /* ═══ 13. КАРТОЧКИ (Card) ═══ */
    .ant-layout.app-body .ant-card {
        background-color: ${getRgba(textColor, 0.04)} !important;
        border-color: ${getRgba(textColor, 0.1)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-card-head {
        background-color: transparent !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-card-body {
        color: ${textColor} !important;
    }

    /* ═══ 14. СКРОЛЛБАРЫ ═══ */
    .ant-layout.app-body ::-webkit-scrollbar {
        width: 8px !important;
        height: 8px !important;
    }
    .ant-layout.app-body ::-webkit-scrollbar-track {
        background: ${getRgba(textColor, 0.03)} !important;
    }
    .ant-layout.app-body ::-webkit-scrollbar-thumb {
        background: ${getRgba(textColor, 0.2)} !important;
        border-radius: 4px !important;
    }
    .ant-layout.app-body ::-webkit-scrollbar-thumb:hover {
        background: ${getRgba(textColor, 0.35)} !important;
    }

    /* ═══ 15. ТУЛТИПЫ (Tooltip) ═══ */
    .ant-layout.app-body .ant-tooltip-inner,
    .ant-tooltip-inner {
        background-color: ${getRgba(color, 0.95)} !important;
        color: ${textColor} !important;
        border: 1px solid ${getRgba(textColor, 0.15)} !important;
        box-shadow: 0 4px 12px rgba(0,0,0,0.4) !important;
    }
    .ant-layout.app-body .ant-tooltip-arrow-content,
    .ant-tooltip-arrow-content {
        background-color: ${color} !important;
    }

    /* ═══ 16. ДРОВЕР / САЙДБАР (Drawer) ═══ */
    .ant-layout.app-body .ant-drawer-content,
    .ant-drawer-content {
        background-color: ${color} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-drawer-header,
    .ant-drawer-header {
        background-color: ${getRgba(color, 0.95)} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-drawer-title,
    .ant-drawer-title {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-drawer-close,
    .ant-drawer-close {
        color: ${getRgba(textColor, 0.5)} !important;
    }
    .ant-layout.app-body .ant-drawer-close:hover,
    .ant-drawer-close:hover {
        color: ${textColor} !important;
        background-color: ${getRgba(textColor, 0.1)} !important;
    }

    /* ═══ 17. БРЕДКРАМБЫ ═══ */
    .ant-layout.app-body .ant-breadcrumb {
        color: ${getRgba(textColor, 0.6)} !important;
    }
    .ant-layout.app-body .ant-breadcrumb a {
        color: ${getRgba(textColor, 0.6)} !important;
    }
    .ant-layout.app-body .ant-breadcrumb a:hover {
        color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-breadcrumb-separator {
        color: ${getRgba(textColor, 0.3)} !important;
    }
    .ant-layout.app-body .ant-breadcrumb > span:last-child {
        color: ${textColor} !important;
        font-weight: 600 !important;
    }

    /* ═══ 18. СТАТУСЫ / БЕЙДЖИ (Badge) ═══ */
    .ant-layout.app-body .ant-badge-status-text {
        color: ${textColor} !important;
    }

    /* ═══ 19. СВИТЧ (Switch) ═══ */
    .ant-layout.app-body .ant-switch {
        background-color: ${getRgba(textColor, 0.2)} !important;
    }
    .ant-layout.app-body .ant-switch-checked {
        background-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-switch-inner {
        color: ${textColor} !important;
    }

    /* ═══ 20. СЛАЙДЕР / ПРОГРЕСС ═══ */
    .ant-layout.app-body .ant-slider-rail {
        background-color: ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-slider-track {
        background-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-slider-handle {
        background-color: #7c4dff !important;
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-progress-text {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-progress-bg {
        background-color: #7c4dff !important;
    }

    /* ═══ 21. АЛЕРТЫ / НОТИФИКАЦИИ ═══ */
    .ant-layout.app-body .ant-alert,
    .ant-alert {
        background-color: ${getRgba(textColor, 0.06)} !important;
        border: 1px solid ${getRgba(textColor, 0.1)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-alert-message,
    .ant-alert-message {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-alert-description,
    .ant-alert-description {
        color: ${getRgba(textColor, 0.7)} !important;
    }
    .ant-layout.app-body .ant-alert-success {
        background-color: ${getRgba('#52c41a', 0.1)} !important;
        border-color: ${getRgba('#52c41a', 0.3)} !important;
    }
    .ant-layout.app-body .ant-alert-error {
        background-color: ${getRgba('#ff4d4f', 0.1)} !important;
        border-color: ${getRgba('#ff4d4f', 0.3)} !important;
    }
    .ant-layout.app-body .ant-alert-warning {
        background-color: ${getRgba('#fa8c16', 0.1)} !important;
        border-color: ${getRgba('#fa8c16', 0.3)} !important;
    }
    .ant-layout.app-body .ant-alert-info {
        background-color: ${getRgba('#1890ff', 0.1)} !important;
        border-color: ${getRgba('#1890ff', 0.3)} !important;
    }
    .ant-message-notice-content,
    .ant-notification-notice {
        background-color: ${color} !important;
        color: ${textColor} !important;
        border: 1px solid ${getRgba(textColor, 0.15)} !important;
        box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
    }
    .ant-message-notice-content *,
    .ant-notification-notice * {
        color: ${textColor} !important;
    }
    .ant-notification-notice-close {
        color: ${getRgba(textColor, 0.5)} !important;
    }

    /* ═══ 22. КОЛЛАПС / АККОРДЕОН ═══ */
    .ant-layout.app-body .ant-collapse {
        background-color: ${getRgba(textColor, 0.04)} !important;
        border-color: ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-collapse > .ant-collapse-item {
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-collapse-header {
        color: ${textColor} !important;
        background: transparent !important;
    }
    .ant-layout.app-body .ant-collapse-content {
        background-color: transparent !important;
        color: ${textColor} !important;
        border-top: 1px solid ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-collapse-content-box {
        color: ${textColor} !important;
    }

    /* ═══ 23. СПИН / ЛОАДЕР ═══ */
    .ant-layout.app-body .ant-spin-dot-item {
        background-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-spin-text {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-skeleton-title,
    .ant-layout.app-body .ant-skeleton-paragraph > li {
        background: linear-gradient(90deg, ${getRgba(textColor, 0.06)} 25%, ${getRgba(textColor, 0.12)} 37%, ${getRgba(textColor, 0.06)} 63%) !important;
    }
    .ant-layout.app-body .ant-skeleton-avatar,
    .ant-layout.app-body .ant-skeleton-button,
    .ant-layout.app-body .ant-skeleton-input {
        background: linear-gradient(90deg, ${getRgba(textColor, 0.06)} 25%, ${getRgba(textColor, 0.12)} 37%, ${getRgba(textColor, 0.06)} 63%) !important;
    }

    /* ═══ 24. ПОПОВЕР (Popover) ═══ */
    .ant-layout.app-body .ant-popover-inner,
    .ant-popover-inner {
        background-color: ${color} !important;
        border: 1px solid ${getRgba(textColor, 0.15)} !important;
        box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
    }
    .ant-layout.app-body .ant-popover-title,
    .ant-popover-title {
        color: ${textColor} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-popover-inner-content,
    .ant-popover-inner-content {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-popover-arrow-content,
    .ant-popover-arrow-content {
        background-color: ${color} !important;
        border-color: ${getRgba(textColor, 0.15)} !important;
    }

    /* ═══ 25. СТЕППЕР / ТАЙМЛАЙН ═══ */
    .ant-layout.app-body .ant-steps-item-title {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-steps-item-description {
        color: ${getRgba(textColor, 0.6)} !important;
    }
    .ant-layout.app-body .ant-steps-item-wait .ant-steps-item-icon {
        background-color: ${getRgba(textColor, 0.1)} !important;
        border-color: ${getRgba(textColor, 0.2)} !important;
    }
    .ant-layout.app-body .ant-steps-item-wait .ant-steps-item-icon > .ant-steps-icon {
        color: ${getRgba(textColor, 0.5)} !important;
    }
    .ant-layout.app-body .ant-steps-item-finish .ant-steps-item-icon {
        background-color: ${getRgba('#7c4dff', 0.15)} !important;
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-steps-item-finish .ant-steps-item-icon > .ant-steps-icon {
        color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-steps-item-process .ant-steps-item-icon {
        background-color: #7c4dff !important;
        border-color: #7c4dff !important;
    }
    .ant-layout.app-body .ant-timeline-item-content {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-timeline-item-tail {
        border-left-color: ${getRgba(textColor, 0.15)} !important;
    }

    /* ═══ 26. ТРЕЕ (Tree) ═══ */
    .ant-layout.app-body .ant-tree {
        background: transparent !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-tree-treenode {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-tree-treenode:hover {
        background-color: ${getRgba(textColor, 0.08)} !important;
    }
    .ant-layout.app-body .ant-tree-node-selected {
        background-color: ${getRgba('#7c4dff', 0.15)} !important;
        color: #ffffff !important;
    }
    .ant-layout.app-body .ant-tree-switcher {
        color: ${getRgba(textColor, 0.5)} !important;
    }

    /* ═══ 27. ТРАНСФЕР (Transfer) ═══ */
    .ant-layout.app-body .ant-transfer-list {
        background-color: ${getRgba(textColor, 0.04)} !important;
        border-color: ${getRgba(textColor, 0.1)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-transfer-list-header {
        background-color: ${getRgba(textColor, 0.08)} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-transfer-list-content-item {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-transfer-list-content-item:hover {
        background-color: ${getRgba(textColor, 0.08)} !important;
    }
    .ant-layout.app-body .ant-transfer-list-content-item-checked {
        background-color: ${getRgba('#7c4dff', 0.15)} !important;
    }

    /* ═══ 28. ДИВАЙДЕР (Divider) ═══ */
    .ant-layout.app-body .ant-divider {
        border-top-color: ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-divider-vertical {
        border-left-color: ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-divider-inner-text {
        color: ${getRgba(textColor, 0.5)} !important;
        background-color: ${color} !important;
    }

    /* ═══ 29. СТАТИСТИКА ═══ */
    .ant-layout.app-body .ant-statistic-title {
        color: ${getRgba(textColor, 0.6)} !important;
    }
    .ant-layout.app-body .ant-statistic-content {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-statistic-content-value {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-statistic-content-suffix {
        color: ${getRgba(textColor, 0.6)} !important;
    }

    /* ═══ 30. ДЕСКРИПШН (Descriptions) ═══ */
    .ant-layout.app-body .ant-descriptions-title {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-descriptions-item-label {
        color: ${getRgba(textColor, 0.7)} !important;
        background-color: ${getRgba(textColor, 0.04)} !important;
    }
    .ant-layout.app-body .ant-descriptions-item-content {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-descriptions-bordered .ant-descriptions-item-label,
    .ant-layout.app-body .ant-descriptions-bordered .ant-descriptions-item-content {
        border-color: ${getRgba(textColor, 0.1)} !important;
    }

    /* ═══ 31. ЛИСТ (List) ═══ */
    .ant-layout.app-body .ant-list {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-list-item {
        border-bottom: 1px solid ${getRgba(textColor, 0.08)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-list-item-meta-title {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-list-item-meta-description {
        color: ${getRgba(textColor, 0.6)} !important;
    }
    .ant-layout.app-body .ant-list-empty-text {
        color: ${getRgba(textColor, 0.4)} !important;
    }

    /* ═══ 32. СЕГМЕНТ (Segmented) ═══ */
    .ant-layout.app-body .ant-segmented {
        background-color: ${getRgba(textColor, 0.08)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-segmented-item {
        color: ${getRgba(textColor, 0.7)} !important;
    }
    .ant-layout.app-body .ant-segmented-item-selected {
        background-color: ${getRgba(textColor, 0.15)} !important;
        color: ${textColor} !important;
        box-shadow: 0 2px 4px rgba(0,0,0,0.2) !important;
    }
    .ant-layout.app-body .ant-segmented-item:hover:not(.ant-segmented-item-selected) {
        color: ${textColor} !important;
    }

    /* ═══ 33. РЕЙТИНГ (Rate) ═══ */
    .ant-layout.app-body .ant-rate-star-zero .ant-rate-star-second {
        color: ${getRgba(textColor, 0.15)} !important;
    }
    .ant-layout.app-body .ant-rate-star-full .ant-rate-star-second,
    .ant-layout.app-body .ant-rate-star-half .ant-rate-star-first {
        color: #faad14 !important;
    }

    /* ═══ 34. АВАТАР ═══ */
    .ant-layout.app-body .ant-avatar-string {
        color: #ffffff !important;
    }

    /* ═══ 35. BACKTOP ═══ */
    .ant-layout.app-body .ant-back-top-content {
        background-color: ${getRgba(textColor, 0.15)} !important;
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-back-top-content:hover {
        background-color: #7c4dff !important;
        color: #ffffff !important;
    }

    /* ═══ 36. AFFIX ═══ */
    .ant-layout.app-body .ant-affix {
        background-color: ${getRgba(color, 0.95)} !important;
        backdrop-filter: blur(10px) !important;
    }

    /* ═══ 37. ФИКС: svg иконки ═══ */
    .ant-layout.app-body svg {
        fill: currentColor !important;
    }
    .ant-layout.app-body .anticon {
        color: ${getRgba(textColor, 0.7)} !important;
    }
    .ant-layout.app-body .anticon:hover {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-btn-primary .anticon,
    .ant-layout.app-body .ant-btn:hover .anticon {
        color: currentColor !important;
    }

    /* ═══ 38. ФИКС: ссылки ═══ */
    .ant-layout.app-body a {
        color: #7c4dff !important;
        transition: color 0.2s ease !important;
    }
    .ant-layout.app-body a:hover {
        color: #b39dff !important;
        text-decoration: underline !important;
    }

    /* ═══ 39. ФИКС: текстовые элементы ═══ */
    .ant-layout.app-body h1,
    .ant-layout.app-body h2,
    .ant-layout.app-body h3,
    .ant-layout.app-body h4,
    .ant-layout.app-body h5,
    .ant-layout.app-body h6,
    .ant-layout.app-body p,
    .ant-layout.app-body span,
    .ant-layout.app-body div {
        background-color: transparent !important;
    }

    /* ═══ 40. ФИКС: подменю в сайдбаре ═══ */
    .ant-layout.app-body .ant-menu-submenu-popup {
        background-color: ${color} !important;
        border: 1px solid ${getRgba(textColor, 0.15)} !important;
        box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
    }
    .ant-layout.app-body .ant-menu-submenu-popup .ant-menu-item {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-menu-submenu-popup .ant-menu-item:hover {
        background-color: ${getRgba(textColor, 0.12)} !important;
        color: #ffffff !important;
    }

    /* ═══ 41. ФИКС: фильтры в шапке таблицы ═══ */
    .ant-layout.app-body .ant-table-filter-trigger {
        color: ${getRgba(textColor, 0.5)} !important;
        background: transparent !important;
    }
    .ant-layout.app-body .ant-table-filter-trigger:hover {
        color: ${textColor} !important;
        background-color: ${getRgba(textColor, 0.08)} !important;
    }
    .ant-layout.app-body .ant-table-filter-dropdown {
        background-color: ${color} !important;
        border: 1px solid ${getRgba(textColor, 0.15)} !important;
    }
    .ant-layout.app-body .ant-table-filter-dropdown-tree {
        color: ${textColor} !important;
    }
    .ant-layout.app-body .ant-table-filter-dropdown-search {
        background-color: ${getRgba(textColor, 0.06)} !important;
        border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
    }
    .ant-layout.app-body .ant-table-filter-dropdown-btns {
        border-top: 1px solid ${getRgba(textColor, 0.1)} !important;
    }

    /* ═══ 42. ФИКС: сортировка в таблице ═══ */
    .ant-layout.app-body .ant-table-column-sorter {
        color: ${getRgba(textColor, 0.3)} !important;
    }
    .ant-layout.app-body .ant-table-column-sorter-up.active,
    .ant-layout.app-body .ant-table-column-sorter-down.active {
        color: #7c4dff !important;
    }

    /* ═══ 43. ФИКС: резайз колонок ═══ */
    .ant-layout.app-body .ant-table-cell-fix-left,
    .ant-layout.app-body .ant-table-cell-fix-right {
        background-color: ${getRgba(color, 0.98)} !important;
    }
    .ant-layout.app-body .ant-table-cell-fix-left::after,
    .ant-layout.app-body .ant-table-cell-fix-right::after {
        box-shadow: inset 10px 0 8px -8px ${getRgba(textColor, 0.1)} !important;
    }

    /* ═══ 44. ФИКС: выделение текста ═══ */
    .ant-layout.app-body ::selection {
        background-color: ${getRgba('#7c4dff', 0.3)} !important;
        color: #ffffff !important;
    }

    /* ═══ 45. ФИКС: фокус-ринг ═══ */
    .ant-layout.app-body *:focus-visible {
        outline: 2px solid #7c4dff !important;
        outline-offset: 2px !important;
    }

    /* ═══════════════════════════════════════════════════════
       ═══ БЛОК СООБЩЕНИЙ АРХИВА (классическая структура HTML) ═══
       ═══════════════════════════════════════════════════════ */

    /* ─── 0. БАЗОВЫЙ СБРОС: внешние обёртки прозрачны, фон только у внутреннего блока ─── */
    .ant-layout.app-body .chat-message {
        background: transparent !important;
        border: none !important;
        padding: 0 !important;
    }
    .ant-layout.app-body .chat-message-block {
        background: transparent !important;
        border: none !important;
        padding: 0 !important;
    }

    /* ─── 1. ВОПРОС ПОЛЬЗОВАТЕЛЯ (chat-question) — СИНИЙ ═══ */
    .ant-layout.app-body .chat-message.chat-question .chat-message-block--text,
    .ant-layout.app-body .chat-message.chat-question .chat-message-block--html {
        background-color: rgba(66, 133, 244, 0.18) !important;
        border: 1px solid rgba(66, 133, 244, 0.35) !important;
        border-radius: 8px !important;
        padding: 6px 10px !important;
    }
    .ant-layout.app-body .chat-message.chat-question .chat-message-sender {
        color: #e3f2fd !important;
        font-weight: 600 !important;
    }
    .ant-layout.app-body .chat-message.chat-question .chat-message-time {
        color: #bbdefb !important;
    }
    .ant-layout.app-body .chat-message.chat-question .chat-message-text-wrapper {
        color: #e3f2fd !important;
    }

    /* ─── 2. КОММЕНТАРИЙ (chat-comment) — СЕРЫЙ ═══ */
    .ant-layout.app-body .chat-message.chat-comment .chat-message-block--text,
    .ant-layout.app-body .chat-message.chat-comment .chat-message-block--html {
        background-color: rgba(96, 125, 139, 0.25) !important;
        border: 1px solid rgba(96, 125, 139, 0.4) !important;
        border-radius: 8px !important;
        padding: 6px 10px !important;
    }
    .ant-layout.app-body .chat-message.chat-comment .chat-message-sender {
        color: #eceff1 !important;
        font-weight: 600 !important;
    }
    .ant-layout.app-body .chat-message.chat-comment .chat-message-time {
        color: #b0bec5 !important;
    }
    .ant-layout.app-body .chat-message.chat-comment .chat-message-text-wrapper {
        color: #eceff1 !important;
    }

    /* ─── 3. БОТ (chat-answer-from_bot) — ЗЕЛЁНЫЙ ═══ */
    .ant-layout.app-body .chat-message.chat-answer-from_bot .chat-message-block--html,
    .ant-layout.app-body .chat-message.chat-answer-from_bot .chat-message-block--text,
    .ant-layout.app-body .chat-message[data-is-bot="true"] .chat-message-block--html,
    .ant-layout.app-body .chat-message[data-is-bot="true"] .chat-message-block--text {
        background-color: rgba(46, 125, 50, 0.22) !important;
        border: 1px solid rgba(76, 175, 80, 0.35) !important;
        border-radius: 8px !important;
        padding: 6px 10px !important;
    }
    .ant-layout.app-body .chat-message.chat-answer-from_bot .chat-message-sender,
    .ant-layout.app-body .chat-message[data-is-bot="true"] .chat-message-sender {
        color: #e8f5e9 !important;
        font-weight: 600 !important;
    }
    .ant-layout.app-body .chat-message.chat-answer-from_bot .chat-message-time,
    .ant-layout.app-body .chat-message[data-is-bot="true"] .chat-message-time {
        color: #c8e6c9 !important;
    }
    .ant-layout.app-body .chat-message.chat-answer-from_bot .chat-message-text-wrapper,
    .ant-layout.app-body .chat-message[data-is-bot="true"] .chat-message-text-wrapper {
        color: #e8f5e9 !important;
    }

    /* ─── 4. ОПЕРАТОР (chat-answer-from_operator) — ЯНТАРНЫЙ ═══ */
    .ant-layout.app-body .chat-message.chat-answer-from_operator .chat-message-block--html,
    .ant-layout.app-body .chat-message.chat-answer-from_operator .chat-message-block--text {
        background-color: rgba(255, 193, 7, 0.18) !important;
        border: 1px solid rgba(255, 193, 7, 0.4) !important;
        border-radius: 8px !important;
        padding: 6px 10px !important;
    }
    .ant-layout.app-body .chat-message.chat-answer-from_operator .chat-message-sender {
        color: #fff8e1 !important;
        font-weight: 600 !important;
    }
    .ant-layout.app-body .chat-message.chat-answer-from_operator .chat-message-time {
        color: #ffecb3 !important;
    }
    .ant-layout.app-body .chat-message.chat-answer-from_operator .chat-message-text-wrapper {
        color: #fff8e1 !important;
    }
`;

        if (isDarkBg) {
            cssRules += `
        .ant-layout.app-body .ant-table-tbody > tr > td {
            border-bottom: 1px solid ${getRgba(textColor, 0.1)} !important;
        }
        .ant-layout.app-body .ant-input,
        .ant-layout.app-body .ant-select-selector,
        .ant-layout.app-body .ant-picker {
            box-shadow: inset 0 1px 2px rgba(0,0,0,0.2) !important;
        }
        .ant-layout.app-body .ant-table-tbody > tr:hover > td {
            background-color: ${getRgba(textColor, 0.1)} !important;
        }
    `;
        }

        injectStyleInto(document, 'chmaf-tickets-archive-dark', cssRules);

        // ─── Помечаем комментарии оператора и в архиве ───
        const markOperatorCommentsArchive = () => {
            document.querySelectorAll(
                '.ant-layout.app-body [class*="ChatMessages_RegularMessage__"][data-orientation="sender"][data-author-type="user"]:not([data-comment-checked])'
            ).forEach(msg => {
                const hasActionButtons = msg.querySelector('[class*="Buttons_SharedButton"]');
                const hasForwarded = msg.querySelector('[class*="ChatMessages_RegularMessageForwardedMessagesContainer__"] > *');
                if (!hasActionButtons && !hasForwarded) {
                    msg.setAttribute('data-operator-comment', 'true');
                }
                msg.setAttribute('data-comment-checked', 'true');
            });
        };
        markOperatorCommentsArchive();
    };

    // Запускаем сразу
    applyTicketsArchiveDarkTheme();

    // И наблюдаем за изменениями URL (SPA-навигация)
    let lastUrl = location.href;
    new MutationObserver(() => {
        scheduleDynamicMarks();
        const url = location.href;
        if (url !== lastUrl) {
            lastUrl = url;
            // При любом SPA-переходе заново применяем темы —
            // важно для возврата с /login и переходов между разделами
            setTimeout(() => {
                applyAppBgColor();
                if (isTP()) applyPremiumBadgeStyles();
                applyTicketsArchiveDarkTheme();
            }, 300);
        }
    }).observe(document, { subtree: true, childList: true });
    // ====================================================================================


    // --- UI Component (Scoped Glassmorphism Styles) ---
    const injectStyles = () => {
        if (document.getElementById('chmaf-settings-styles')) return;
        const style = document.createElement('style');
        style.id = 'chmaf-settings-styles';
        style.textContent = `
            /* ============================================================
               Настройки ChMAF — «corporate graphite», как Userinfo / AF_helper.
               Все правила внутри #AF_Settings.
               ============================================================ */
            #AF_Settings { background: transparent !important; border: 0 !important; box-shadow: none !important; }
            #AF_Settings .set-glass-panel, #AF_Settings .set-glass-panel * { box-sizing: border-box; }

            #AF_Settings .set-glass-panel {
                width: min(680px, calc(100vw - 16px));
                padding: 0 !important;
                overflow: hidden;
                color: #e2e8f0;
                /* Тот же системный шрифт, что у окна шаблонов (AF_helper) */
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                font-size: 13.5px;
                line-height: 1.45;
                -webkit-font-smoothing: antialiased;
                background: radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%), #111827 !important;
                border: 1px solid #344258 !important;
                border-radius: 18px;
                box-shadow: 0 26px 70px rgba(3, 9, 22, .52), inset 0 1px rgba(255, 255, 255, .06);
                z-index: var(--z-window-raised, 1000100);
            }

            /* Шапка */
            #AF_Settings .set-glass-header {
                position: relative;
                display: flex;
                align-items: center;
                gap: 8px;
                margin: 0 18px;
                padding: 18px 0 12px;
                border-bottom: 1px solid rgba(66, 104, 201, .15);
                cursor: grab;
                user-select: none;
            }
            #AF_Settings .set-glass-header:active { cursor: grabbing; }
            #AF_Settings .set-glass-header::after {
                content: ''; position: absolute; bottom: -1px; left: 0; width: 40%; height: 1px;
                background: linear-gradient(90deg, rgba(66, 104, 201, .6), transparent);
            }
            #AF_Settings .set-title { flex: 1; color: #fefefe; font-size: 15px; font-weight: 700; letter-spacing: .01em; text-shadow: 0 1px 2px rgba(0, 0, 0, .5); }

#AF_Settings .set-glass-content { display: grid; grid-template-columns: 158px minmax(0, 1fr); gap: 14px; padding: 14px 18px 0; }
            #AF_Settings .set-nav { display: grid; gap: 3px; align-content: start; }
            #AF_Settings .set-nav-btn { display: flex; align-items: center; gap: 9px; min-height: 38px; padding: 0 11px; border: 0; border-radius: 10px; background: none; color: #a6b4cb; font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
            #AF_Settings .set-nav-btn:hover { background: #17233a; color: #fff; }
            #AF_Settings .set-nav-btn.active { background: #263b70; color: #fff; }
            #AF_Settings .cx-i { width: 1.15em; height: 1.15em; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
            #AF_Settings .set-pages { height: min(430px, 60vh); overflow: hidden auto; padding-right: 4px; scrollbar-width: thin; scrollbar-color: #536a8e transparent; }
            #AF_Settings .set-page:not(.active) { display: none; }
            #AF_Settings .set-page .set-section-title { display: none; }
            #AF_Settings .searching .set-page { display: block; }
            #AF_Settings .searching .set-page .set-section-title { display: flex; }
            #AF_Settings .set-miss, #AF_Settings .searching .set-page.set-miss { display: none !important; }
            #AF_Settings .set-none { display: none; padding: 22px; border: 1px dashed #3a4961; border-radius: 13px; text-align: center; color: #a6b4cb; }
            #AF_Settings .set-logo { width: 34px; height: 34px; border-radius: 10px; background: #263b70; color: #c4d2ff; display: grid; place-items: center; font-size: 17px; }
            #AF_Settings .set-find { display: flex; align-items: center; gap: 8px; width: 210px; height: 34px; padding: 0 10px; background: #0d1625; border: 1px solid #3a4961; border-radius: 9px; color: #a6b4cb; }
            #AF_Settings .set-find:focus-within { border-color: #829fff; }
            #AF_Settings .set-find input { flex: 1; min-width: 0; border: 0; outline: 0 !important; background: none; color: #edf2fb; font: inherit; }
            #AF_Settings .set-with-play { display: flex; align-items: center; gap: 6px; }
            #AF_Settings .set-with-play .set-toggle { flex: 1; min-width: 0; }
            #AF_Settings .set-play { width: 26px; height: 26px; flex: none; display: grid; place-items: center; padding: 0; border: 1px solid #3c4d68; border-radius: 8px; background: #1b283c; color: #c9d5ea; font-size: 12px; cursor: pointer; }
            #AF_Settings .set-play:hover { background: #293b56; border-color: #7799e2; color: #fff; }
            @media (max-width: 560px) { #AF_Settings .set-glass-content { grid-template-columns: minmax(0, 1fr); } #AF_Settings .set-nav { display: flex; flex-wrap: wrap; } #AF_Settings .set-find { width: 130px; } }

            /* Секции */
            #AF_Settings .set-section-title {
                display: flex; align-items: center; gap: 8px;
                margin: 10px 0 6px;
                color: #fefefe;
                font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase;
            }
            #AF_Settings .set-section-title:first-child { margin-top: 2px; }
            #AF_Settings .set-section-title::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, rgba(66, 104, 201, .4), transparent); }

            #AF_Settings .set-group {
                padding: 4px 12px;
                margin: 0 0 4px;
                background: rgba(13, 22, 37, .65);
                border: 1px solid #344258;
                border-radius: 14px;
                box-shadow: inset 0 1px 3px rgba(0, 0, 0, .35);
            }

            /* Строка: подпись слева, управление справа */
            #AF_Settings .set-row {
                display: flex;
                align-items: center;
                gap: 8px;
                min-height: 46px;
                padding: 5px 0;
                margin: 0;
            }
            #AF_Settings .set-row + .set-row { border-top: 1px solid rgba(52, 66, 88, .6); }
            #AF_Settings .set-row[style*="display: none"] + .set-row { border-top: 1px solid rgba(52, 66, 88, .6); }

            #AF_Settings .set-label {
                flex: none;
                width: 128px;
                min-width: 0;
                white-space: nowrap;
                color: #94a3b8;
                font-size: 13px;
                font-weight: 600;
            }
            #AF_Settings .set-fill { flex: 1; min-width: 0; }
            #AF_Settings .set-hint { color: #7d8ca6; font-size: 11.5px; font-family: 'JetBrains Mono', ui-monospace, monospace; white-space: nowrap; }

            /* Кнопки */
            #AF_Settings .set-btn {
                display: inline-flex; align-items: center; justify-content: center; gap: 6px;
                flex: none;
                height: 34px; min-width: 34px; padding: 0 12px;
                color: #dce5f5;
                background: #1b283c;
                border: 1px solid #3c4d68;
                border-radius: 9px;
                font: inherit; font-size: 13.5px; font-weight: 600;
                letter-spacing: .01em;
                text-shadow: 0 1px 2px rgba(0, 0, 0, .45);
                white-space: nowrap;
                cursor: pointer;
                transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
            }
            #AF_Settings .set-btn:hover { color: #fff; background: #293b56; border-color: #7799e2; box-shadow: 0 4px 12px rgba(3, 9, 22, .35); transform: translateY(-1px); }
            #AF_Settings .set-btn:active { transform: translateY(0) scale(.98); }
            #AF_Settings .set-btn:focus-visible,
            #AF_Settings .set-input:focus-visible,
            #AF_Settings .set-select:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }
            #AF_Settings .set-btn.set-icon { width: 34px; padding: 0; font-size: 15px; }

            #AF_Settings .buttonHide {
                display: inline-flex; align-items: center; justify-content: center;
                width: 34px; height: 34px; padding: 0;
                color: #ffb0be; background: rgba(255, 116, 140, .08);
                border: 1px solid rgba(255, 116, 140, .3); border-radius: 9px;
                font-size: 15px; cursor: pointer; opacity: 1;
                text-transform: none; letter-spacing: 0;
            }
            #AF_Settings .buttonHide:hover { background: rgba(255, 116, 140, .16); border-color: rgba(255, 116, 140, .55); }

            /* Поля */
            #AF_Settings .set-input,
            #AF_Settings .set-select {
                height: 36px;
                padding: 0 12px;
                color: #edf2fb;
                color-scheme: dark;
                background: #0d1625;
                border: 1px solid #3a4961;
                border-radius: 10px;
                outline: none;
                font: inherit; font-size: 13.5px; font-weight: 500;
                transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
            }
            #AF_Settings .set-input:focus,
            #AF_Settings .set-select:focus { background: #142034; border-color: #829fff; box-shadow: 0 0 0 3px rgba(110, 152, 247, .16); }
            #AF_Settings .set-input::placeholder { color: #7d8ca6; }
            #AF_Settings .set-num { width: 70px; text-align: center; }

            /* «Статус при входе» — цветная точка-полоса вместо заливки всего списка */
            #AF_Settings #defaultStatusAfterLogin { border-left-width: 4px; }
            #AF_Settings #defaultStatusAfterLogin[data-status="Online"]  { border-left-color: #86efac; }
            #AF_Settings #defaultStatusAfterLogin[data-status="Busy"]    { border-left-color: #fcd34d; }
            #AF_Settings #defaultStatusAfterLogin[data-status="Offline"] { border-left-color: #fca5a5; }

            /* Ползунки */
            #AF_Settings .set-slider { flex: 1; min-width: 0; height: 4px; accent-color: #4268c9; cursor: pointer; }

            /* Выбор цвета — аккуратные квадраты */
            #AF_Settings input[type="color"] {
                flex: none;
                width: 34px; height: 34px; padding: 2px;
                background: #0d1625;
                border: 1px solid #3a4961;
                border-radius: 9px;
                cursor: pointer;
            }
            #AF_Settings input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; }
            #AF_Settings input[type="color"]::-webkit-color-swatch { border: 0; border-radius: 6px; }

            /* Пресеты фона — маленькие кружки */
            #AF_Settings .set-presets { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
            #AF_Settings .bg-preset,
            #AF_Settings .hue-preset {
                width: 22px !important; height: 22px !important; min-width: 0 !important; padding: 0 !important;
                border-radius: 50% !important;
                border: 2px solid rgba(255, 255, 255, .18) !important;
                font-size: 0;
                transform: none;
            }
            #AF_Settings .bg-preset:hover,
            #AF_Settings .hue-preset:hover { border-color: #7799e2 !important; transform: scale(1.12); }
            #AF_Settings .bg-preset.active { border-color: #fff !important; box-shadow: 0 0 0 2px #4268c9 !important; transform: scale(1.1) !important; }
            #AF_Settings .set-divider { width: 1px; height: 22px; background: #344258; margin: 0 2px; }

            /* EN-оттенок: радужная шкала — это сам инструмент выбора, её оставляем */
            #AF_Settings #enLangHueSlider {
                flex: 1; min-width: 0; height: 10px; padding: 0;
                -webkit-appearance: none; appearance: none;
                border: 1px solid #344258; border-radius: 999px; cursor: pointer;
                background: linear-gradient(90deg, hsl(0,70%,58%), hsl(60,70%,55%), hsl(120,60%,50%), hsl(180,65%,52%), hsl(240,70%,64%), hsl(300,65%,60%), hsl(360,70%,58%));
            }
            #AF_Settings #enLangHueSlider::-webkit-slider-thumb {
                -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%;
                background: #fff; border: 2px solid #111827; box-shadow: 0 1px 4px rgba(0, 0, 0, .5);
            }
            #AF_Settings #enLangHueSwatch { flex: none; width: 22px; height: 22px; border-radius: 6px; border: 1px solid rgba(255, 255, 255, .2); }

            /* Цвета таймеров — три подписанных квадрата в строку */
            #AF_Settings .set-timer-colors { display: flex; gap: 14px; flex: 1; }
            #AF_Settings .set-color-wrap { display: flex; align-items: center; gap: 6px; color: #94a3b8; font-size: 12px; }

            /* Аудио-переключатель (глобальный .checkbox-audio из style.css) — компактный */
            #AF_Settings .checkbox-audio { height: 22px; line-height: 22px; margin: 0 0 0 auto; }
            #AF_Settings .checkbox-audio .checkbox-audio-switch {
                width: 42px; height: 22px;
                background: #0d1625; border: 1px solid #3c4d68; border-radius: 999px;
            }
            #AF_Settings .checkbox-audio .checkbox-audio-switch:before {
                top: 2px; left: 2px; width: 16px; height: 16px; line-height: 16px;
                font-size: 10px; background: #7d8ca6; box-shadow: none;
            }
            #AF_Settings .checkbox-audio input[type=checkbox]:checked + .checkbox-audio-switch { background: #4268c9; border-color: #7293ed; }
            #AF_Settings .checkbox-audio input[type=checkbox]:checked + .checkbox-audio-switch:before { background: #fff; transform: translateX(20px); }

            /* Галочки поведения — маленькие переключатели */
            #AF_Settings .set-worktime { display: flex; align-items: center; gap: 6px; }
            #AF_Settings .set-worktime .set-input { width: 110px; flex: none; color-scheme: dark; }
            #AF_Settings .set-worktime .set-input:disabled { opacity: .5; }
            #AF_Settings .set-toggles { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 14px; padding: 6px 0; }
            #AF_Settings .set-toggle {
                display: flex; align-items: center; gap: 8px;
                min-height: 34px;
                color: #dce5f5; font-size: 13px;
                cursor: pointer; user-select: none;
            }
            #AF_Settings .set-toggle input[type="checkbox"] {
                -webkit-appearance: none; appearance: none;
                position: relative; flex: none;
                width: 30px; height: 18px; margin: 0;
                background: #0d1625; border: 1px solid #3c4d68; border-radius: 999px;
                cursor: pointer; transition: background-color .16s ease, border-color .16s ease;
            }
            #AF_Settings .set-toggle input[type="checkbox"]::after {
                content: ''; position: absolute; top: 2px; left: 2px;
                width: 12px; height: 12px; border-radius: 50%;
                background: #7d8ca6; transition: transform .18s ease, background-color .16s ease;
            }
            #AF_Settings .set-toggle input[type="checkbox"]:checked { background: #4268c9; border-color: #7293ed; }
            #AF_Settings .set-toggle input[type="checkbox"]:checked::after { background: #fff; transform: translateX(12px); }
            #AF_Settings .set-toggle input[type="checkbox"]:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }

            /* Отдел — сегментированный переключатель */
            #AF_Settings .set-segment {
                display: flex; gap: 4px; flex: 1;
                padding: 4px;
                background: #0d1625; border: 1px solid #344258; border-radius: 12px;
                box-shadow: inset 0 1px 3px rgba(0, 0, 0, .35);
            }
            #AF_Settings .set-dept-badge {
                flex: 1; height: 32px;
                color: #94a3b8; background: transparent; border-color: transparent;
                border-radius: 8px; font-size: 13px; font-weight: 600;
            }
            #AF_Settings .set-dept-badge:hover { color: #fff; background: rgba(66, 104, 201, .16); border-color: transparent; transform: none; }
            #AF_Settings .set-dept-badge.active { color: #fff; background: #4268c9; border-color: #7293ed; box-shadow: 0 4px 12px rgba(58, 96, 205, .3); }

            /* Тестовые ID */
            #AF_Settings .set-test-ids { display: grid; grid-template-columns: 1fr 34px 1fr 34px; gap: 6px; flex: 1; }
            #AF_Settings .set-test-ids .set-input { width: 100%; text-align: center; font-family: 'JetBrains Mono', ui-monospace, monospace; }

            /* Подвал */
            #AF_Settings .set-footer {
                display: flex; gap: 8px;
                margin: 12px 18px 0; padding: 12px 0 18px;
                border-top: 1px solid rgba(66, 104, 201, .15);
            }
            #AF_Settings .set-footer .set-btn { flex: 1; }

            @media (prefers-reduced-motion: reduce) { #AF_Settings * { transition: none !important; } }
        `;
        document.head.appendChild(style);
    };
    // HTML-разметка окна настроек (Glassmorphism)

    const win_Settings = `
        <div class="set-glass-panel" id="settings_container">
            <div class="set-glass-header chmaf-drag-handle" id="settings_head">
                <span class="set-logo">${cxIcon('gear')}</span>
                <span class="set-title">Настройки</span>
                <label class="set-find">${cxIcon('search')}<input id="set-search" type="search" placeholder="Найти настройку" autocomplete="off"></label>
                <button id="hideMeSettings" class="buttonHide" title="Скрыть окно" aria-label="Скрыть окно">${cxIcon('close')}</button>
            </div>

            <div class="set-glass-content">

                <!-- Звук и окно -->
                <div class="set-section-title" data-section="sound" data-icon="bell">Звук и окно</div>
                <div class="set-group">
                    <div class="set-row">
                        <span class="set-label">Звук</span>
                        <select id="soundlistaddr" class="set-select set-fill">
                            <option selected disabled>Выберите звук</option>
                            <option value="othersound">Свой звук...</option>
                        </select>
                        <button class="set-btn set-icon" id="sound_test" title="Проверить звук">${cxIcon('play')}</button>
                        <label class="checkbox-audio" title="Звук включён / выключен">
                            <input id="audioswitcher" type="checkbox">
                            <span class="checkbox-audio-switch"></span>
                        </label>
                    </div>

                    <div class="set-row" id="custom_sound_row" style="display: none;">
                        <span class="set-label">Ссылка на звук</span>
                        <input class="set-input set-fill" id="sound_adr" placeholder="https://…/sound.mp3">
                        <button class="set-btn set-icon" id="sound_save" title="Сохранить">${cxIcon('save')}</button>
                    </div>

                    <div class="set-row">
                        <span class="set-label">Громкость</span>
                        <input id="range" type="range" class="set-slider" min="0" max="1" step="0.05">
                    </div>

                    <div class="set-row">
                        <span class="set-label" title="Через сколько секунд повторять звук уведомления">Повтор, сек</span>
                        <input class="set-input set-num" id="soundplayinterval" type="number" min="1">
                    </div>

                    <div class="set-row">
                        <span class="set-label">Масштаб окна</span>
                        <input id="scaleSliderAF" type="range" class="set-slider" min="50" max="100" step="1">
                        <span id="scale_val" class="set-hint" style="min-width: 40px; text-align: right;">100%</span>
                    </div>
                </div>

                <!-- Новый год -->
                <div class="set-section-title" data-section="ny" data-icon="snow">Новый год</div>
                <div class="set-group">
                    <div class="set-toggles">
                        <label class="set-toggle" title="Главный переключатель новогоднего оформления"><input type="checkbox" id="nyMaster"> Новогоднее оформление</label>
                        <label class="set-toggle" title="Включено — оформление работает только с 1 декабря по 15 января, потом само отключается"><input type="checkbox" id="nyAuto"> Только 1 дек – 15 янв</label>
                    </div>
                    <div class="set-toggles" id="nyParts">
                        <label class="set-toggle" title="Мигающая гирлянда сверху на всё окно AutoFAQ"><input type="checkbox" id="nyGarland"> Гирлянда сверху</label>
                        <label class="set-toggle" title="Иней, мягкий снегопад и свечение у панели статусов операторов слева"><input type="checkbox" id="nyOps"> Панель операторов</label>
                        <label class="set-toggle" title="Сугроб, снеговик с подарками, ёлка и праздничная рамка в окне шаблонов, кнопка «Отправить»"><input type="checkbox" id="nyWin"> Окно шаблонов</label>
                        <label class="set-toggle" title="Шапка Деда Мороза, снежинки и ёлочки у кнопок справа"><input type="checkbox" id="nyMenu"> Меню и кнопки</label>
                        <label class="set-toggle" title="Праздничная полоска на панели «Вспомогательная информация по У»"><input type="checkbox" id="nyPanel"> Панель по ученику</label>
                        <label class="set-toggle" title="Снежинки у заголовков и праздничная рамка в окне настроек"><input type="checkbox" id="nySet"> Окно настроек</label>
                        <label class="set-toggle" title="Лёгкие снежинки тянутся за курсором"><input type="checkbox" id="nySnow"> Снег за курсором</label>
                        <label class="set-toggle" title="Чип «До Нового года» в шапке; клик — большое табло и конфетти"><input type="checkbox" id="nyCount"> Отсчёт до Нового года</label>
                        <div class="set-with-play"><label class="set-toggle" title="Раз в 10–15 минут пролетают сани Деда Мороза с оленями. Кликать и печатать не мешают"><input type="checkbox" id="nySanta"> Дед Мороз на санях</label><button class="set-play" id="nyShowSanta" type="button" title="Посмотреть сейчас" aria-label="Посмотреть сейчас">${cxIcon('play')}</button></div>
                        <div class="set-with-play"><label class="set-toggle" title="Раз в 8–12 минут по экрану пробегает снеговик с ёлкой, подарком или санками. Кликать и печатать не мешает"><input type="checkbox" id="nySnowman"> Бегущий снеговик</label><button class="set-play" id="nyShowSnowman" type="button" title="Посмотреть сейчас" aria-label="Посмотреть сейчас">${cxIcon('play')}</button></div>
                        <div class="set-with-play"><label class="set-toggle" title="Раз в 20–30 минут снеговики сбегаются, кидаются снежками, а потом и в экран. Кликать и печатать не мешают, Esc — прекратить"><input type="checkbox" id="nyFight"> Битва снеговиков</label><button class="set-play" id="nyShowFight" type="button" title="Посмотреть сейчас" aria-label="Посмотреть сейчас">${cxIcon('play')}</button></div>
                        <label class="set-toggle" title="🎄 перед названием вкладки и ёлочка вместо значка"><input type="checkbox" id="nyTab"> Заголовок и значок вкладки</label>
                    </div>
                </div>

                <!-- Оформление -->
                <div class="set-section-title" data-section="look" data-icon="palette">Оформление</div>
                <div class="set-group">
                    <div class="set-row">
                        <span class="set-label" title="Выключите, чтобы вернуть прежние эмодзи">Новые иконки</span>
                        <div class="set-presets">
                            <button type="button" class="set-btn" data-icons-all="1" title="Включить новые иконки везде">Все SVG</button>
                            <button type="button" class="set-btn" data-icons-all="0" title="Вернуть эмодзи везде">Все эмодзи</button>
                        </div>
                    </div>
                    <div class="set-toggles">
                        <label class="set-toggle" title="Кнопки справа: шаблоны, темы, меню, история…"><input type="checkbox" id="newIconsFab"> Правая панель</label>
                        <label class="set-toggle" title="Вкладки Шаб / Win / Mac / iOS / Android…"><input type="checkbox" id="newIconsTabs"> Вкладки шаблонов</label>
                        <label class="set-toggle" title="Окно логинера с тестовыми У/П"><input type="checkbox" id="newIconsTestUser"> Окно У/П</label>
                        <label class="set-toggle" title="Окно «Ссылки и инструменты»: SVG-иконки вместо эмодзи"><input type="checkbox" id="newIconsLinks"> Ссылки и инструменты</label>
                        <label class="set-toggle" title="Список, который открывает кнопка «Меню» справа"><input type="checkbox" id="newIconsMenu"> Меню модулей</label>
                        <label class="set-toggle" title="Окно создания задачи: шапка, приоритеты, отделы, У/П"><input type="checkbox" id="newIconsTask"> Окно задачи</label>
                        <label class="set-toggle" title="Очередь, Оценки, Расписание, Будильник, Smartroom, комментарии, настройки и остальные окна"><input type="checkbox" id="newIconsWin"> Окна модулей</label>
                        <label class="set-toggle" title="Значки на карточках тем"><input type="checkbox" id="newIconsThemes"> Темы и теги</label>
                        <label class="set-toggle" title="Разделы, избранное, недавние"><input type="checkbox" id="newIconsKnowledge"> База знаний</label>
                        <label class="set-toggle" title="Кто вёл чат: бот, оператор"><input type="checkbox" id="newIconsHistory"> История чатов</label>
                        <label class="set-toggle" title="Кнопка просмотра задачи и анализ платежей"><input type="checkbox" id="newIconsCrm"> Страницы CRM</label>
                    </div>
                    <div class="set-row">
                        <span class="set-label" title="Одинаковые шапки, кнопки, поля и размер текста во всех окнах">Единый вид окон</span>
                        <label class="set-toggle" style="min-height: 0;" title="Выключите, чтобы сразу вернуть прежний вид окон"><input type="checkbox" id="chmafUnifiedUi"> Включён</label>
                    </div>
                    <div class="set-row">
                        <span class="set-label">Фон диалогов</span>
                        <div class="set-presets">
                            <input type="color" id="appBgColorPicker" title="Свой цвет">
                            <span class="set-divider"></span>
                            <button class="set-btn bg-preset" data-color="#FFFFFF" title="Белый (по умолчанию)" style="background:#FFFFFF;"></button>
                            <button class="set-btn bg-preset" data-color="#2B2D30" title="Darcula (JetBrains)" style="background:#2B2D30;"></button>
                            <button class="set-btn bg-preset" data-color="#282C34" title="One Dark" style="background:#282C34;"></button>
                            <button class="set-btn bg-preset" data-color="#22272e" title="GitHub Dark" style="background:#22272e;"></button>
                            <button class="set-btn bg-preset" data-color="#1A1B26" title="Tokyo Night" style="background:#1A1B26;"></button>
                            <button class="set-btn bg-preset" data-color="#1E1E2E" title="Catppuccin" style="background:#1E1E2E;"></button>
                            <button class="set-btn bg-preset" data-color="#2E3440" title="Nord" style="background:#2E3440;"></button>
                        </div>
                    </div>

                    <div class="set-row">
                        <span class="set-label">Метка «Нет тега»</span>
                        <input type="color" id="missingTagColorPicker" title="Цвет бейджа, когда у чата нет тега/темы">
                        <span id="missingTagColorLabel" class="set-hint">#ff1744</span>
                    </div>

                    <div class="set-row">
                        <span class="set-label">Цвет EN-режима</span>
                        <input type="range" id="enLangHueSlider" min="0" max="360" step="1" value="265"
                               title="Цвет окна шаблонов в английском режиме — меняется вживую">
                        <span id="enLangHueSwatch" title="Текущий оттенок" style="background:hsl(265,85%,62%);"></span>
                        <span id="enLangHueVal" class="set-hint">265°</span>
                    </div>
                    <div class="set-row" style="min-height: 36px; padding-top: 0; border-top: 0;">
                        <span class="set-label"></span>
                        <div class="set-presets">
                            <button type="button" class="set-btn hue-preset" data-hue="265" title="Фиолетовый" style="background:hsl(265,70%,60%);">Фиолет</button>
                            <button type="button" class="set-btn hue-preset" data-hue="152" title="Изумрудный" style="background:hsl(152,60%,45%);">Изумруд</button>
                            <button type="button" class="set-btn hue-preset" data-hue="210" title="Голубой" style="background:hsl(210,70%,55%);">Циан</button>
                            <button type="button" class="set-btn hue-preset" data-hue="330" title="Розовый" style="background:hsl(330,65%,58%);">Розовый</button>
                            <button type="button" class="set-btn hue-preset" data-hue="30" title="Янтарный" style="background:hsl(30,80%,55%);">Янтарный</button>
                        </div>
                    </div>

                    <div class="set-row">
                        <span class="set-label">Цвета таймеров</span>
                        <div class="set-timer-colors">
                            <label class="set-color-wrap"><input type="color" id="aclstimepicker"><span>Закрытие</span></label>
                            <label class="set-color-wrap"><input type="color" id="answtimepicker"><span>Новый</span></label>
                            <label class="set-color-wrap"><input type="color" id="responstimepicker"><span>Ожидание</span></label>
                        </div>
                    </div>

                    <div class="set-row">
                        <span class="set-label" title="Тёмное оформление страницы video-trouble-shooter.skyeng.ru">TroubleShooter</span>
                        <label class="set-toggle" style="min-height: 0;">
                            <input type="checkbox" id="tsDarkThemeToggle">
                            <span id="tsDarkThemeText">Тёмная тема</span>
                        </label>
                    </div>

                    <div class="set-row">
                        <span class="set-label">Статус при входе</span>
                        <select id="defaultStatusAfterLogin" class="set-select set-fill">
                            <option value="Online">Онлайн</option>
                            <option value="Busy">Занят</option>
                            <option value="Offline">Офлайн</option>
                        </select>
                    </div>
                </div>

                <!-- Поведение (только ТП) -->
                <div class="set-section-title onlyfortp" data-section="behave" data-icon="list">Поведение</div>
                <div class="set-group onlyfortp">
                    <div class="set-toggles">
                        <label class="set-toggle"><input type="checkbox" id="hidelpmwindow"> Скрыть окно У/П</label>
                        <label class="set-toggle"><input type="checkbox" id="showquicktags"> Быстрые тэги в меню</label>
                        <label class="set-toggle"><input type="checkbox" id="hideInnerTaskCreate"> Скрыть окно задач</label>
                        <label class="set-toggle"><input type="checkbox" id="dblhidewindow"> Без скрытия по dblclick</label>
                        <label class="set-toggle"><input type="checkbox" id="brnotificatios"> Без push-уведомлений</label>
                        <label class="set-toggle"><input type="checkbox" id="clearlessoninfo"> Не очищать LessonInfo</label>
                    </div>
                </div>

                <!-- Отдел -->
                <div class="set-section-title" data-section="dept" data-icon="users">Отдел</div>
                <div class="set-group">
                    <div class="set-row">
                        <span class="set-label" style="white-space:normal;line-height:1.25" title="Панель под кнопками тикета и полоса на странице пользователя в CRM. Краткая: КМ, рассрочка, уроки сегодня, задачи Исход / 2ЛТП">Панель ученика: ТП</span>
                        <select class="set-input" id="afSthModeTP">
                            <option value="tp">Краткая</option>
                            <option value="full">Полная</option>
                            <option value="off">Не показывать</option>
                        </select>
                    </div>
                    <div class="set-row">
                        <span class="set-label" style="white-space:normal;line-height:1.25" title="Для КЦ, Prem, Sales. Teachers Care панель не видит">Панель ученика: КЦ / Prem / Sales</span>
                        <select class="set-input" id="afSthModeOther">
                            <option value="full">Полная</option>
                            <option value="tp">Краткая</option>
                            <option value="off">Не показывать</option>
                        </select>
                    </div>
                    <div class="set-row">
                        <span class="set-label" style="white-space:normal;line-height:1.25" title="Оформление панели «Вспомогательная информация по У» в AutoFAQ и в CRM">Тема панели ученика</span>
                        <select class="set-input" id="afSthTheme">
                            <option value="dark">Тёмная</option>
                            <option value="light">Светлая</option>
                        </select>
                    </div>
                    <div class="set-row onlyfortp" title="Чаты ТП, пришедшие в другое время, не считаются в AFRT и SLA: «Статистика», Grabber и «История чатов»">
                        <label class="set-toggle"><input type="checkbox" id="workTimeOn"> Рабочее время, МСК</label>
                        <span class="set-worktime">
                            <input class="set-input" type="time" id="workTimeFrom" aria-label="Начало рабочего времени">
                            <span>–</span>
                            <input class="set-input" type="time" id="workTimeTo" aria-label="Конец рабочего времени">
                        </span>
                    </div>
                    <div class="set-row">
                        <span class="set-label">Шаблоны отдела</span>
                        <div class="set-segment">
                            <button class="set-btn set-dept-badge" id="set_TP">ТП</button>
                            <button class="set-btn set-dept-badge" id="set_TPrezerv">ТП рез</button>
                            <button class="set-btn set-dept-badge" id="set_KC">КЦ</button>
                            <button class="set-btn set-dept-badge" id="set_KCrezerv">КЦ рез</button>
                        </div>
                    </div>
                    <div class="set-row onlyfortp">
                        <span class="set-label">Тестовые ID</span>
                        <div class="set-test-ids">
                            <input class="set-input" id="test_std" placeholder="Ученик">
                            <button class="set-btn set-icon" id="setteststd" title="Сохранить ID ученика">${cxIcon('save')}</button>
                            <input class="set-input" id="test_teach" placeholder="Препод">
                            <button class="set-btn set-icon" id="settestteach" title="Сохранить ID преподавателя">${cxIcon('save')}</button>
                        </div>
                    </div>
                </div>

                <!-- Резервная копия -->
                <div class="set-footer">
                    <button class="set-btn" id="savesettingstofile" title="Сохранить все настройки в файл">${cxIcon('export')} В файл</button>
                    <label class="set-btn" for="fileinput" title="Загрузить настройки из файла">${cxIcon('import')} Из файла</label>
                    <input type="file" id="fileinput" style="display:none;">
                    <button class="set-btn" id="resetsettings" title="Вернуть стандартные цвета, звук, масштаб и переключатели">${cxIcon('refresh')} Сбросить</button>
                    <button class="set-btn" id="chmaf_copy_diag_btn" title="Скопировать диагностический отчёт для поддержки">${cxIcon('help')} Диагностика</button>
                </div>
            </div>
        </div>
    `;



    injectStyles();
    createWindow('AF_Settings', 'winTopSettings', 'winLeftSettings', win_Settings);
    hideWindowOnDoubleClick('AF_Settings');
    hideWindowOnClick('AF_Settings', 'hideMeSettings');

    // Разделы слева, на экране — один. Поиск показывает совпадения сразу из всех разделов
    (function buildSettingsNav() {
        const content = document.querySelector('#AF_Settings .set-glass-content');
        const footer = content.querySelector('.set-footer');
        const nav = document.createElement('nav');
        nav.className = 'set-nav';
        const pages = document.createElement('div');
        pages.className = 'set-pages';

        content.querySelectorAll('[data-section]').forEach((title) => {
            const tp = title.classList.contains('onlyfortp') ? ' onlyfortp' : '';
            const page = document.createElement('section');
            page.className = `set-page${tp}`;
            page.dataset.page = title.dataset.section;
            const group = title.nextElementSibling;
            page.append(title, group);
            pages.append(page);
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `set-nav-btn${tp}`;
            button.dataset.go = title.dataset.section;
            button.innerHTML = `${cxIcon(title.dataset.icon)}<span>${title.textContent}</span>`;
            nav.append(button);
        });
        content.prepend(nav, pages);
        content.after(footer);

        const search = document.getElementById('set-search');
        const none = document.createElement('div');
        none.className = 'cx-empty set-none';
        none.textContent = 'Такой настройки нет';
        pages.append(none);

        const show = (key) => {
            search.value = '';
            filter();
            nav.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.go === key));
            pages.querySelectorAll('.set-page').forEach((p) => p.classList.toggle('active', p.dataset.page === key));
            pages.scrollTop = 0;
        };
        const textOf = (el) => `${el.textContent} ${[el, ...el.querySelectorAll('[title]')].map((x) => x.title || '').join(' ')}`.toLowerCase();
        function filter() {
            const query = search.value.trim().toLowerCase();
            pages.classList.toggle('searching', Boolean(query));
            let found = 0;
            pages.querySelectorAll('.set-page').forEach((page) => {
                const whole = query && page.querySelector('.set-section-title').textContent.toLowerCase().includes(query);
                let here = 0;
                page.querySelectorAll('.set-row, .set-toggles > *').forEach((el) => {
                    const hit = !query || whole || textOf(el).includes(query);
                    el.classList.toggle('set-miss', !hit);
                    if (hit) here++;
                });
                page.classList.toggle('set-miss', Boolean(query) && !here);
                if (here && getComputedStyle(page).display !== 'none') found++;
            });
            none.style.display = query && !found ? 'block' : 'none';
        }
        search.addEventListener('input', filter);
        nav.addEventListener('click', (e) => { const key = e.target.closest('[data-go]')?.dataset.go; if (key) show(key); });
        show('sound');
    })();

    // Тёмная тема TroubleShooter. Хранится в chrome.storage (а не в localStorage),
    // потому что TroubleShooter — другой сайт и localStorage AutoFAQ ему не виден.
    // Открытые вкладки TroubleShooter переключаются сразу (Troubleshooter.js слушает изменения).
    (function initTsDarkThemeToggle() {
        const TS_THEME_KEY = 'tsDarkTheme';
        const toggle = document.getElementById('tsDarkThemeToggle');
        const text = document.getElementById('tsDarkThemeText');
        if (!toggle || !globalThis.chrome?.storage?.local) return;

        const paint = (dark) => {
            toggle.checked = dark;
            if (text) text.textContent = dark ? 'Тёмная тема' : 'Светлая тема';
        };

        try {
            chrome.storage.local.get(TS_THEME_KEY, (res) => {
                if (chrome.runtime?.lastError) return;
                paint(res?.[TS_THEME_KEY] !== false); // по умолчанию — тёмная
            });
        } catch (e) { /* расширение перезагружено — оставляем как есть */ }

        toggle.addEventListener('change', () => {
            const dark = toggle.checked;
            paint(dark);
            try {
                chrome.storage.local.set({ [TS_THEME_KEY]: dark });
            } catch (e) {
                console.warn('[ChMAF] Не удалось сохранить тему TroubleShooter:', e);
            }
        });
    })();

    // --- Helpers ---
    const bindToggle = (id, key, cb) => {
        const el = document.getElementById(id);
        el.checked = Settings.get(key) == 1;
        el.onclick = () => {
            const val = el.checked ? 1 : 0;
            Settings.set(key, val);
            cb?.(val);
        };
    };

    const bindInput = (id, key) => {
        const el = document.getElementById(id);
        el.value = Settings.get(key) ?? ''; // неизвестный ключ не должен показывать "undefined"
        el.onchange = () => Settings.set(key, el.value);
    };

    // --- Initialization & Event Listeners ---
    const ui = {
        btnSetting: document.getElementById('setting'),
        win: document.getElementById('AF_Settings'),
        soundList: document.getElementById('soundlistaddr'),
        statusList: document.getElementById('defaultStatusAfterLogin'),
        scaleSlider: document.getElementById('scaleSliderAF'),
        scaleVal: document.getElementById('scale_val'),
    };

    const applyScale = (val, isInit = false) => {
        const target = document.getElementById('AF_helper') || document.getElementById('addTmpWrapper');
        if (target) {
            target.style.transformOrigin = 'top left';
            target.style.transform = `scale(${val / 100})`;
            if (!isInit) target.style.transition = 'transform 0.15s ease-out';
        }
        const scaleValEl = document.getElementById('scale_val');
        if (scaleValEl) scaleValEl.innerText = `${val}%`;
    };

    setTimeout(() => applyScale(Settings.get('AF_windowScale'), true), 100);

    ui.btnSetting.onclick = () => {
        ui.win.style.display = ui.win.style.display === 'none' ? '' : 'none';
        if (ui.win.style.display === 'none') return;

        bindInput('aclstimepicker', 'defaclschatcolor');
        bindInput('answtimepicker', 'answchatcolor');
        bindInput('responstimepicker', 'responschatcolor');
        bindInput('test_std', 'test_stud');
        bindInput('test_teach', 'test_teach');
        const repeat = document.getElementById('soundplayinterval');
        const seconds = (value) => { const n = parseInt(value, 10); return n >= 1 ? n : DEFAULTS.splinter; };
        repeat.value = seconds(Settings.get('splinter'));
        repeat.onchange = () => {
            repeat.value = seconds(repeat.value);
            Settings.set('splinter', repeat.value);
        };
        if (ui.soundList.length < 3) loadSounds(); else syncSoundList();

        bindToggle('hideInnerTaskCreate', 'hideTaskWindow');
        bindToggle('showquicktags', 'showquicktags');
        bindToggle('dblhidewindow', 'dblhidewindow');
        bindToggle('brnotificatios', 'brnotificatios');
        bindToggle('clearlessoninfo', 'clearlessoninfo');
        // Панель по ученику: режим по отделам (читается AFStudentHelper.js и, через chrome.storage, модулем на странице CRM)
        [['afSthModeTP', 'tp'], ['afSthModeOther', 'full'], ['afSthTheme', 'dark']].forEach(([id, def]) => {
            const el = document.getElementById(id);
            if (!el) return;
            let cur = localStorage.getItem(id);
            if (!cur && id === 'afSthModeTP' && localStorage.getItem('afStudentHelperTP') === '1') cur = 'full';
            el.value = cur || def;
            el.onchange = () => localStorage.setItem(id, el.value);
        });
        // Рабочее время ТП (читают chmafCalcAfrt и chmafIsOffHoursChat в utils.js)
        {
            const [on, from, to] = ['workTimeOn', 'workTimeFrom', 'workTimeTo'].map((id) => document.getElementById(id));
            const show = () => {
                const time = chmafWorkTime();
                on.checked = time.on;
                from.value = time.from;
                to.value = time.to;
                from.disabled = to.disabled = !time.on;
            };
            const save = () => {
                // Пустое время или одинаковые начало и конец не сохраняем
                if (from.value && to.value && from.value !== to.value) {
                    localStorage.setItem(CHMAF_WORK_TIME_KEY, JSON.stringify({ on: on.checked, from: from.value, to: to.value }));
                }
                show();
            };
            on.onchange = save;
            // Пока время набирают с клавиатуры, оно меняется по цифрам: сохраняем, когда закончили
            for (const input of [from, to]) input.onblur = save;
            show();
        }
        try { localStorage.removeItem('afStudentHelperDebugMode'); } catch { /* ignore */ } // отладочный режим панели убран

        const iconsChanged = () => window.dispatchEvent(new CustomEvent('chmaf:icons-mode'));
        const iconKeys = Object.keys(DEFAULTS).filter((key) => key.startsWith('newIcons'));
        // Страницы CRM не видят localStorage AutoFAQ, для них — chrome.storage
        const shareCrmIcons = () => { try { chrome.storage.local.set({ chmafCrmEmoji: Settings.get('newIconsCrm') == 0 }); } catch { /* расширение обновили, вкладку — нет */ } };
        iconKeys.forEach((key) => bindToggle(key, key, key === 'newIconsCrm' ? shareCrmIcons : iconsChanged));
        shareCrmIcons();
        ui.win.querySelectorAll('[data-icons-all]').forEach((button) => {
            button.onclick = () => {
                iconKeys.forEach((key) => {
                    Settings.set(key, button.dataset.iconsAll);
                    document.getElementById(key).checked = button.dataset.iconsAll === '1';
                });
                iconsChanged();
                shareCrmIcons();
            };
        });
        bindToggle('chmafUnifiedUi', 'chmafUnifiedUi', () => window.applyUnifiedUi?.());

        // Новогоднее оформление: любое изменение сразу применяется (NewYear.js слушает chmaf:ny-mode)
        const lockNyParts = () => {
            const off = Settings.get('nyMaster') != 1;
            document.querySelectorAll('#nyParts input, #nyAuto').forEach((el) => { el.disabled = off; });
        };
        const nyChanged = () => {
            lockNyParts();
            window.dispatchEvent(new CustomEvent('chmaf:ny-mode'));
        };
        ['nyMaster', 'nyAuto', 'nyGarland', 'nyOps', 'nyWin', 'nyMenu', 'nyPanel', 'nySet', 'nySnow', 'nyCount', 'nySanta', 'nySnowman', 'nyFight', 'nyTab'].forEach((k) => bindToggle(k, k, nyChanged));
        lockNyParts();

        // Просмотр сразу: ждать битву по расписанию — до получаса
        document.getElementById('nyShowSanta').onclick = () => window.chmafNY?.santa();
        document.getElementById('nyShowSnowman').onclick = () => window.chmafNY?.snowman();
        document.getElementById('nyShowFight').onclick = () => {
            if (window.chmafNY?.snowballFight() === false && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                window.showCustomAlert?.('В системе включено «уменьшить движение», поэтому анимации отключены', 'info');
            }
        };

        bindToggle('hidelpmwindow', 'disablelpmwindow', (v) => {
            const lpm = document.getElementById('TestUsers');
            if (lpm) lpm.style.display = v == 1 ? 'none' : '';
        });

        bindToggle('audioswitcher', 'audio', (v) => {
            if (v == 0 && typeof soundintervalset !== 'undefined') {
                clearInterval(soundintervalset);
                soundintervalset = null;
            }
        });

        // --- Логика выбора цвета фона ---
        const bgPicker = document.getElementById('appBgColorPicker');

        const updateActivePreset = (currentColor) => {
            const normalized = currentColor.toUpperCase();
            document.querySelectorAll('.bg-preset').forEach(btn => {
                if (btn.getAttribute('data-color').toUpperCase() === normalized) {
                    btn.classList.add('active');
                } else {
                    btn.classList.remove('active');
                }
            });
        };

        bgPicker.value = Settings.get('appBgColor');
        updateActivePreset(Settings.get('appBgColor'));

        bgPicker.oninput = (e) => {
            Settings.set('appBgColor', e.target.value);
            updateActivePreset(e.target.value);
            applyAppBgColor();           // мгновенно: основной чат
            applyTicketsArchiveDarkTheme(); // мгновенно: архив (если мы там)
        };

        document.querySelectorAll('.bg-preset').forEach(btn => {
            btn.onclick = () => {
                const color = btn.getAttribute('data-color');
                bgPicker.value = color;
                Settings.set('appBgColor', color);
                updateActivePreset(color);
                applyAppBgColor();
                applyTicketsArchiveDarkTheme();
            };
        });

        // --- Логика для Цвета индикатора «Нет тега/темы» ---
        const missingTagPicker = document.getElementById('missingTagColorPicker');
        const missingTagLabel = document.getElementById('missingTagColorLabel');

        missingTagPicker.value = Settings.get('missingTagColor');
        missingTagLabel.textContent = Settings.get('missingTagColor');

        missingTagPicker.oninput = (e) => {
            const val = e.target.value;
            Settings.set('missingTagColor', val);
            missingTagLabel.textContent = val;
        };

        // --- Оттенок EN-режима шаблонов ---
        const enHueSlider = document.getElementById('enLangHueSlider');
        const enHueValEl = document.getElementById('enLangHueVal');
        const enHueSwatch = document.getElementById('enLangHueSwatch');

        const applyEnHueUi = (h) => {
            enHueValEl.textContent = `${h}°`;
            enHueSwatch.style.background = `hsl(${h}, 85%, 62%)`;
            enHueSwatch.style.boxShadow = `0 0 10px hsla(${h}, 85%, 55%, 0.45)`;
        };

        let savedEnHue = parseInt(Settings.get('enLangHue'), 10);
        if (Number.isNaN(savedEnHue)) { savedEnHue = 265; Settings.set('enLangHue', savedEnHue); }

        enHueSlider.value = savedEnHue;
        applyEnHueUi(savedEnHue);

        const commitEnHue = (h) => {
            Settings.set('enLangHue', h);
            applyEnHueUi(h);
            // Живой предпросмотр: панель перекрашивается сразу, даже если скрыта
            if (typeof window.applyEnLangHue === 'function') window.applyEnLangHue(h);
        };

        enHueSlider.oninput = (e) => commitEnHue(parseInt(e.target.value, 10));

        document.querySelectorAll('.hue-preset').forEach(btn => {
            btn.onclick = () => {
                enHueSlider.value = btn.getAttribute('data-hue');
                commitEnHue(parseInt(enHueSlider.value, 10));
            };
        });

        // Volume
        const range = document.getElementById('range');
        range.value = Settings.get('audiovol');
        range.oninput = () => {
            Settings.set('audiovol', range.value);
            if (typeof audio !== 'undefined' && audio) audio.volume = range.value;
        };

        // Scale
        const scaleVal = Settings.get('AF_windowScale');
        ui.scaleSlider.value = scaleVal;
        ui.scaleVal.innerText = `${scaleVal}%`;
        ui.scaleSlider.oninput = () => applyScale(ui.scaleSlider.value);
        ui.scaleSlider.onchange = () => Settings.set('AF_windowScale', ui.scaleSlider.value);

        // Status
        ui.statusList.value = Settings.get('defaultStatusAfterLogin') || 'Online';
        ui.statusList.onchange = () => {
            Settings.set('defaultStatusAfterLogin', ui.statusList.value);
            // Цвет статуса — полосой слева (CSS по data-status), а не заливкой всего списка
            ui.statusList.dataset.status = ui.statusList.value;
        };
        ui.statusList.dispatchEvent(new Event('change'));

        // ⚡ нормализованное сравнение: покрывает 'ТП ОС' и лишний whitespace в opsection
        const isTP = (opsection || '').trim().startsWith('ТП');
        ui.win.querySelectorAll('.onlyfortp').forEach(el => {
            if (el.id === 'TestUsers' || el.closest('#TestUsers')) return;
            if (isTP) el.style.removeProperty('display');
            else el.style.setProperty('display', 'none', 'important');
        });

        const activeAddr = localStorage.getItem('scriptAdr');
        const deptMap = { [ADDR.TP]: 'set_TP', [ADDR.TP_Rzrv]: 'set_TPrezerv', [ADDR.KC]: 'set_KC', [ADDR.KC_Rzrv]: 'set_KCrezerv' };
        if (deptMap[activeAddr]) document.getElementById(deptMap[activeAddr]).classList.add('active');
    };

    // --- Audio Logic ---
    ui.soundList.onchange = () => {
        const val = ui.soundList.value;
        const row = document.getElementById('custom_sound_row');
        if (val === 'othersound') {
            row.style.display = 'flex';
        } else {
            row.style.display = 'none';
            Settings.set('sound_str', val);
            audio = new Audio(val);
            audio.volume = parseFloat(Settings.get('audiovol'));
        }
    };

    /** Галочка на кнопке «Сохранить» на две секунды. */
    const flashSaved = (id) => {
        const button = document.getElementById(id);
        button.innerHTML = cxIcon('check');
        setTimeout(() => { button.innerHTML = cxIcon('save'); }, 2000);
    };

    document.getElementById('sound_test').onclick = function () {
        if (typeof audio === 'undefined' || !audio) return;
        const stop = () => { this.dataset.playing = ''; this.innerHTML = cxIcon('play'); };
        if (this.dataset.playing) {
            audio.pause();
            audio.currentTime = 0;
            stop();
            return;
        }
        this.dataset.playing = '1';
        this.innerHTML = cxIcon('pause');
        audio.play().catch((e) => { console.error('Audio play error:', e); stop(); });
        setTimeout(stop, (audio.duration || 2) * 1000);
    };

    document.getElementById('sound_save').onclick = () => {
        const url = document.getElementById('sound_adr').value;
        if (!url) return;
        Settings.set('sound_str', url);
        audio = new Audio(url);
        audio.volume = parseFloat(Settings.get('audiovol'));
        flashSaved('sound_save');
    };

    /** Что выбрано сейчас: звук из списка или свой, с адресом. */
    function syncSoundList() {
        const current = Settings.get('sound_str');
        const option = [...ui.soundList.options].find((item) => !item.disabled && item.value === current);
        const custom = !option && current !== DEFAULTS.sound_str;
        if (option) option.selected = true;
        else ui.soundList.value = custom ? 'othersound' : ui.soundList.options[0].value;
        document.getElementById('custom_sound_row').style.display = custom ? 'flex' : 'none';
        if (custom) document.getElementById('sound_adr').value = current;
    }

    // Список звуков грузится сам по себе: раньше, пока Google не ответил, не работали остальные кнопки окна
    let soundsLoading = false;
    async function loadSounds() {
        if (soundsLoading) return;
        soundsLoading = true;
        try {
            const resp = await fetch('https://script.google.com/macros/s/AKfycbyD1l-oLcE-BBmyN1QmcHKoi0rwVfCwWjE6cfTqw6Y9QQGAju-9inKbwSOfHCI6qBEjtg/exec',
                { signal: AbortSignal.timeout(20_000) });
            const data = await resp.json();
            data.result.forEach((sound) => { if (sound[0]) ui.soundList.add(new Option(sound[0], sound[1])); });
        } catch (e) {
            console.error('Failed to load sounds', e); // повторим, когда откроют настройки
        } finally {
            soundsLoading = false;
            syncSoundList();
        }
    }
    loadSounds();

    // --- Save IDs ---
    document.getElementById('setteststd').onclick = () => {
        Settings.set('test_stud', document.getElementById('test_std').value);
        flashSaved('setteststd');
    };
    document.getElementById('settestteach').onclick = () => {
        Settings.set('test_teach', document.getElementById('test_teach').value);
        flashSaved('settestteach');
    };

    // --- Department Switchers ---
    const setDept = (addr, isTP) => {
        // Адреса читаются из chrome.storage; если их там нет (свежий профиль,
        // сбой загрузки), раньше в scriptAdr записывалась строка "undefined"
        // и после перезагрузки шаблоны переставали грузиться вовсе.
        if (!addr || typeof addr !== 'string' || !/^https:\/\//.test(addr)) {
            createAndShowButton?.('⚠️ Адрес отдела не загружен — перезагрузите страницу и попробуйте снова', 'error');
            console.warn('[ChMAF] setDept: пустой адрес отдела', { addr, isTP });
            return;
        }
        localStorage.setItem('scriptAdr', addr);
        if (isTP) localStorage.setItem('tpflag', 'ТП');
        else localStorage.removeItem('tpflag');
        location.reload();
    };

    document.getElementById('set_KC').onclick = () => setDept(ADDR.KC, false);
    document.getElementById('set_KCrezerv').onclick = () => setDept(ADDR.KC_Rzrv, false);
    document.getElementById('set_TP').onclick = () => setDept(ADDR.TP, true);
    document.getElementById('set_TPrezerv').onclick = () => setDept(ADDR.TP_Rzrv, true);

    // --- Backup Logic ---
    // localStorage общий для ChMAF и самого AutoFAQ. Раньше экспорт выгружал его
    // ЦЕЛИКОМ — вместе с токеном CRM (token_global) и служебными данными сайта.
    // Отправленный коллеге файл давал доступ к CRM от имени автора, а импорт
    // чужого файла подменял токен и ID расширения у получателя.
    const BACKUP_META_KEY = '__chmafExport';
    // Рабочие данные, а не настройки: черновики задач о клиентах, таймеры автоответов, отметки о компенсациях, «кто я», кэши
    const WORK_DATA_KEYS = new Set([
        'AF_taskDrafts', 'AF_smartroomDrafts', 'AF_autoRespondTimers', 'chmafCompSent', 'chmafManualStatusAt',
        // Напоминания с именами клиентов и заведённые будильники
        'alc_reminders', 'alc_daily', 'chronostamp', 'chronostamp1', 'alc_ls_h1', 'alc_ls_m1', 'alc_ls_h2', 'alc_ls_m2',
        'qg5_myOperator', 'mms_cache_v1', 'mms_direct_broken', 'mms_direct_broken_at'
    ]);
    const isPrivateBackupKey = (key) =>
        key === 'token_global' ||
        key === 'ext_id' ||
        key === 'ipGeoKey' || key === 'ipHistory' || // ключ сервиса и IP клиентов
        WORK_DATA_KEYS.has(key) ||
        key === BACKUP_META_KEY ||
        /token|csrf|session|auth|jwt|passw|secret|cookie/i.test(key) ||
        /^(persist:|SMART_TABLE\.|messageContent\.)/.test(key);

    // Ключи-адреса Google Apps Script. localStorage доступен странице, поэтому
    // импорт не должен подменять адрес GAS чужим сервером. Проверка та же, что
    // в fetchGasJson (utils.js): только HTTPS и хосты script.google.com /
    // script.googleusercontent.com. Легитимные адреса отделов все на script.google.com.
    const GAS_ADDR_KEYS = new Set([
        'scriptAdr', 'scriptAdrTH',
        'KC_addr', 'TP_addr', 'KC_addrRzrv', 'TP_addrRzrv', 'KC_addrth', 'TP_addrth'
    ]);
    const isAllowedGasAddr = (value) => {
        try {
            const u = new URL(String(value));
            return u.protocol === 'https:' &&
                ['script.google.com', 'script.googleusercontent.com'].includes(u.hostname);
        } catch { return false; }
    };

    document.getElementById('savesettingstofile').onclick = () => {
        const data = {};
        let skipped = 0;
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (isPrivateBackupKey(k)) { skipped++; continue; }
            data[k] = localStorage.getItem(k);
        }
        data[BACKUP_META_KEY] = JSON.stringify({
            date: new Date().toISOString(),
            version: (() => { try { return chrome.runtime.getManifest().version; } catch { return '?'; } })()
        });

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `chmaf_settings_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);

        if (skipped) console.info(`[ChMAF] Экспорт: пропущено служебных/секретных ключей — ${skipped}`);
        createAndShowButton?.('💾 Настройки сохранены (токены, черновики и служебные данные не включены)', 'message');
    };

    const fileInput = document.getElementById('fileinput');
    fileInput.accept = '.json,application/json';
    fileInput.onchange = (e) => {
        const file = e.target.files[0];
        // Сбрасываем, чтобы повторный выбор того же файла снова вызывал onchange
        e.target.value = '';
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (ev) => {
            let json;
            try {
                json = JSON.parse(ev.target.result);
            } catch (err) {
                createAndShowButton?.('Ошибка формата файла: это не JSON', 'error');
                return;
            }

            if (!json || typeof json !== 'object' || Array.isArray(json)) {
                createAndShowButton?.('Ошибка формата файла: ожидался объект настроек', 'error');
                return;
            }

            const entries = Object.entries(json).filter(([k, v]) =>
                !isPrivateBackupKey(k) &&
                ['string', 'number', 'boolean'].includes(typeof v) &&
                (!GAS_ADDR_KEYS.has(k) || isAllowedGasAddr(v))
            );
            // Невалидные адреса пропускаем поштучно (весь импорт не роняем) и предупреждаем
            const badAddrKeys = Object.keys(json).filter(k => GAS_ADDR_KEYS.has(k) && !isAllowedGasAddr(json[k]));
            if (badAddrKeys.length) console.warn('[ChMAF] Импорт: пропущены некорректные адреса GAS:', badAddrKeys);
            const skipped = Object.keys(json).length - entries.length - (BACKUP_META_KEY in json ? 1 : 0);

            if (!entries.length) {
                createAndShowButton?.('В файле нет настроек ChMAF', 'error');
                return;
            }

            if (
                !(await chmafDialog.confirm({
                    title: 'Импорт настроек',
                    message: `Загрузить ${entries.length} настроек из файла «${file.name}»?\n` +
                        'Текущие значения этих настроек будут заменены, страница перезагрузится.' +
                        (skipped > 0 ? `\n\nПропущено служебных/секретных/некорректных значений: ${skipped}.` : '') +
                        (badAddrKeys.length ? `\n\nПропущены некорректные адреса GAS: ${badAddrKeys.join(', ')}. Разрешены только https://script.google.com / https://script.googleusercontent.com.` : ''),
                    okText: 'Загрузить',
                    danger: true,
                    modal: true
                }))
            ) {
                return;
            }

            try {
                entries.forEach(([k, v]) => localStorage.setItem(k, String(v)));
            } catch (err) {
                console.error('[ChMAF] Импорт настроек:', err);
                createAndShowButton?.('Не удалось сохранить настройки (переполнено хранилище?)', 'error');
                return;
            }

            createAndShowButton?.('Настройки загружены! Перезагрузка...', 'message');
            setTimeout(() => location.reload(), 1500);
        };
        reader.onerror = () => createAndShowButton?.('Не удалось прочитать файл', 'error');
        reader.readAsText(file);
    };

    // --- Сброс ---
    document.getElementById('resetsettings').onclick = async () => {
        const ok = await chmafDialog.confirm({
            title: 'Сбросить настройки?',
            message: 'Цвета, звук, масштаб и переключатели станут стандартными, страница перезагрузится.\n\n' +
                'Отдел, тестовые ID, шаблоны, избранное и черновики останутся.',
            okText: 'Сбросить',
            danger: true,
            modal: true
        });
        if (!ok) return;

        for (const [key, value] of Object.entries(DEFAULTS)) {
            if (!['test_stud', 'test_teach'].includes(key)) Settings.set(key, value);
        }
        ['afSthModeTP', 'afSthModeOther', 'afSthTheme', 'afStudentHelperTP', CHMAF_WORK_TIME_KEY].forEach((key) => localStorage.removeItem(key));
        try {
            await chrome.storage.local.set({ tsDarkTheme: true, chmafCrmEmoji: false });
        } catch (e) {
            console.warn('[ChMAF] Сброс: chrome.storage недоступен', e);
        }
        location.reload();
    };

    // --- Диагностика для поддержки ---
    const diagBtn = document.getElementById('chmaf_copy_diag_btn');
    if (diagBtn) {
        diagBtn.onclick = async () => {
            if (typeof window.chmafCopyDiagnostics === 'function') {
                await window.chmafCopyDiagnostics();
            } else if (typeof copyToClipboard === 'function' && typeof window.chmafTemplatesDiag === 'function') {
                await copyToClipboard(JSON.stringify(window.chmafTemplatesDiag(), null, 2));
                createAndShowButton?.('🩺 Диагностика скопирована в буфер обмена!', 'message');
            } else {
                createAndShowButton?.('Диагностика пока не инициализирована', 'warning');
            }
        };
    }

    // Статус в шапке красит StatusButton.js
}

// Global initialization
// Без catch ошибка (например, расширение обновили, и chrome.storage недоступен)
// уходила в «тихий» unhandled rejection, а окно настроек просто не появлялось.
init_settings().catch((error) => {
    console.error('[ChMAF] Не удалось инициализировать настройки:', error);
});