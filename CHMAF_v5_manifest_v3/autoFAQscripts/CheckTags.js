/**
 * Module: CheckTags & Drag-and-Drop (SPA Bulletproof & Smart Order)
 * Filename: pipa.js
 */

// Оборачиваем весь код в IIFE (самовызывающуюся функцию), чтобы изолировать переменные
(function () {
    // ЗАЩИТА №1: Предотвращаем повторный запуск скрипта, если он уже работает
    if (window.__skyengModInitialized) return;
    window.__skyengModInitialized = true;

    // Глобальное состояние
    const STORAGE_KEY = 'chmaf_pinned_dialogs_ordered';
    let pinnedOrder = [];
    let isDragging = false;
    let draggedItem = null;
    let hasReordered = false;
    let listObserver = null;
    let activeContainer = null;
    let blockedCloseBtn = null; // кнопка «Закрыть», которую заблокировали МЫ

    // Блокируем/разблокируем кнопку закрытия чата. Разблокируем только ту,
    // которую блокировали сами: раньше при переходе в чат без полей формы,
    // в список /assigned или в архив кнопка оставалась заблокированной.
    const setCloseBlocked = (btn, blocked) => {
        if (blocked && btn) {
            if (blockedCloseBtn && blockedCloseBtn !== btn) blockedCloseBtn.disabled = false;
            btn.disabled = true;
            blockedCloseBtn = btn;
            return;
        }
        if (blockedCloseBtn) {
            blockedCloseBtn.disabled = false;
            blockedCloseBtn = null;
        }
    };

    // ─── Утилиты для настраиваемого цвета «Нет тега/темы» ───
    const getMissingTagColor = () => {
        // Пробуем сначала Settings (если объект доступен глобально)
        if (typeof Settings !== 'undefined' && Settings.get) {
            return Settings.get('missingTagColor') || '#ff1744';
        }
        // Fallback — читаем напрямую из localStorage (ключ как в Settings.js)
        try { return localStorage.getItem('missingTagColor') || '#ff1744'; }
        catch (e) { return '#ff1744'; }
    };

    // Цвет из настроек может прийти как #f00 или с мусором — приводим к #rrggbb,
    // иначе hexToRgba/darkenHex давали NaN и подсветка пропадала.
    const normalizeHex = (hex) => {
        let h = String(hex || '').trim().replace('#', '');
        if (/^[0-9a-f]{3}$/i.test(h)) h = h.split('').map(c => c + c).join('');
        return /^[0-9a-f]{6}$/i.test(h) ? `#${h.toLowerCase()}` : '#ff1744';
    };

    const hexToRgba = (hex, alpha) => {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    // Затемняем HEX на N процентов для второго цвета градиента
    const darkenHex = (hex, percent) => {
        const num = parseInt(hex.replace('#', ''), 16);
        const amt = Math.round(2.55 * percent);
        const R = Math.max((num >> 16) - amt, 0);
        const G = Math.max((num >> 8 & 0x00FF) - amt, 0);
        const B = Math.max((num & 0x0000FF) - amt, 0);
        return '#' + (0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1);
    };

    // Универсальные селекторы (защита от смены хешей в классах)
    const SELECTORS = {
        container: '[class*="Operator_DialogsList"]',
        card: '[class*="DialogsCard_Card"]',
        timers: '[class*="DialogsCard_Timers"]'
    };

    // Вспомогательная функция для получения текущего "живого" iframe
    function getActiveIframeDoc() {
        const iframeNew = document.querySelector('[class^="NEW_FRONTEND__frame"]');
        if (iframeNew) {
            return iframeNew.contentDocument || iframeNew.contentWindow?.document;
        }
        return null;
    }

    // Отдел определяет whoAmI() (content.js) — он проверяет все подписи, а не первую попавшуюся.
    // true — ТП, для него и работает модуль; для остальных отделов ожидание сразу заканчивается.
    async function waitForOpSection() {
        for (;;) {
            if (window.cleanupRegistry?.signal?.aborted) return false;
            try { if (location.pathname !== '/login') await window.whoAmI?.(); } catch (e) { /* повторим */ }
            const section = getOpSection();
            if (section) return section === 'ТП';
            await new Promise(r => setTimeout(r, 1000));
        }
    }

    function loadPinned() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);
            if (saved) {
                const ids = JSON.parse(saved);
                if (Array.isArray(ids)) pinnedOrder = ids;
            }
        } catch (e) { console.error("ChMAF: LS Load Error", e); }
    }

    function savePinned() {
        // Лишними считаем давно закрытые чаты: тот, что на экране, из списка не выпадает
        if (pinnedOrder.length > 100) {
            const onScreen = new Set([...(activeContainer?.querySelectorAll(SELECTORS.card) || [])].map((card) => card.dataset.convId));
            let extra = pinnedOrder.length - 100;
            pinnedOrder = pinnedOrder.filter((id) => onScreen.has(id) || extra-- <= 0);
        }
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(pinnedOrder)); } catch (e) { console.error('ChMAF: LS Save Error', e); }
    }

    // Закрепили чат в другой вкладке AutoFAQ — показываем и здесь
    window.addEventListener('storage', (event) => {
        if (event.key !== STORAGE_KEY) return;
        pinnedOrder = [];
        loadPinned();
        if (activeContainer) sortDialogs(activeContainer);
    });

    // ─── Порядок чатов ───
    // Таймеры карточки: [0] общее время диалога, растёт; [1] ожидание ответа; [2] до автозакрытия, убывает.
    const toSeconds = (text) => {
        const time = String(text || '').match(/\d{1,3}(?::\d{2}){1,2}/)?.[0];
        return time ? time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : null;
    };

    // Растёт таймер ответа или убывает, AutoFAQ нигде не говорит — узнаём сами, сравнивая соседние проверки
    const TIMER_KEY = 'chmafAnswerTimerDir';
    let answerDir = 0; // 1 — растёт, -1 — убывает, 0 — ещё не знаем
    try { answerDir = Math.sign(Number(localStorage.getItem(TIMER_KEY))) || 0; } catch (e) { /* узнаем заново */ }
    let dirVotes = 0;
    const lastAnswer = new Map(); // чат → прошлое значение
    function learnAnswerDir(id, value) {
        const step = value - lastAnswer.get(id);
        lastAnswer.set(id, value);
        if (!step || Math.abs(step) > 10) return; // NaN, без изменений или таймер начался заново
        dirVotes = Math.max(-5, Math.min(5, dirVotes + Math.sign(step)));
        if (Math.abs(dirVotes) < 3 || Math.sign(dirVotes) === answerDir) return;
        answerDir = Math.sign(dirVotes);
        try { localStorage.setItem(TIMER_KEY, String(answerDir)); } catch (e) { /* узнаем заново */ }
    }

    /** [очередь, время]: меньше — выше. Новые → ждут нашего ответа → ждём клиента. */
    function cardRank(card) {
        const [total, answer, close] = [...(card.querySelector(SELECTORS.timers)?.children || [])].map((node) => toSeconds(node.textContent));
        const id = card.dataset.convId;
        if (id && answer != null) learnAnswerDir(id, answer);

        if (close != null) return [2, close];                         // ближайшие к автозакрытию выше
        if (answer == null) return [0, -(total ?? 0)];                // ещё не отвечали: дольше ждущие выше
        return [1, answerDir > 0 ? -answer : answerDir < 0 ? answer : -(total ?? 0)];
    }

    /** Курсор над списком и недавно двигался: сейчас кликнут, карточки из-под него не убираем. */
    let pointerAt = 0;
    const isPointing = () => Date.now() - pointerAt < 5000;

    const PIN_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6zM12 15v6"/></svg>';

    /** Закрепляет или открепляет один чат, остальные не трогает. */
    function togglePin(card) {
        const id = card.dataset.convId;
        if (!id) return;
        pinnedOrder = pinnedOrder.includes(id) ? pinnedOrder.filter((x) => x !== id) : [...pinnedOrder, id];
        savePinned();
        const container = card.closest(SELECTORS.container);
        if (container) sortDialogs(container, true);
    }

    /** Булавка на карточке: у закреплённых видна всегда, у остальных — при наведении. */
    function drawPin(card, pinned) {
        card.classList.toggle('skyeng-mod-pinned', pinned);
        let pin = card.querySelector(':scope > .skyeng-mod-pin');
        if (!pin) {
            pin = card.ownerDocument.createElement('span');
            pin.className = 'skyeng-mod-pin';
            pin.setAttribute('role', 'button');
            pin.addEventListener('click', (e) => {
                // Клик по булавке не должен открывать чат
                e.preventDefault();
                e.stopPropagation();
                togglePin(card);
            });
            ['mousedown', 'dblclick'].forEach((type) => pin.addEventListener(type, (e) => e.stopPropagation()));
            card.append(pin);
        }
        // Список чатов может жить в iframe без наших стилей, поэтому вид выбираем здесь
        const look = localStorage.getItem('newIconsWin') === '0' ? 'emoji' : 'svg';
        if (pin.dataset.look !== look) { pin.dataset.look = look; pin.innerHTML = look === 'emoji' ? '📌' : PIN_SVG; }
        const title = pinned ? 'Открепить чат' : 'Закрепить чат сверху';
        if (pin.title !== title) { pin.title = title; pin.setAttribute('aria-label', title); }
    }

    /** force — порядок меняет сам оператор: курсор над списком не мешает. */
    function sortDialogs(container, force = false) {
        if (isDragging || !container || !container.parentNode) return;

        // ИСПРАВЛЕНО: querySelectorAll вместо querySelector для получения всех карточек
        const dialogs = Array.from(container.querySelectorAll(SELECTORS.card));
        if (dialogs.length === 0) return;

        const pinnedElements = [];
        const autoDialogs = [];

        dialogs.forEach((dialog) => {
            const convId = dialog.dataset.convId;
            if (convId && pinnedOrder.includes(convId)) {
                pinnedElements.push(dialog);
                drawPin(dialog, true);
            } else {
                autoDialogs.push(dialog);
                drawPin(dialog, false);
            }
        });

        pinnedElements.sort((a, b) => pinnedOrder.indexOf(a.dataset.convId) - pinnedOrder.indexOf(b.dataset.convId));
        const ranks = new Map(autoDialogs.map((card) => [card, cardRank(card)]));
        autoDialogs.sort((a, b) => ranks.get(a)[0] - ranks.get(b)[0] || ranks.get(a)[1] - ranks.get(b)[1]);
        if (!force && isPointing()) return;

        const finalOrder = [...pinnedElements, ...autoDialogs];
        let orderChanged = false;
        const currentNodes = Array.from(container.children);

        for (let i = 0; i < finalOrder.length; i++) {
            if (currentNodes[i] !== finalOrder[i]) {
                orderChanged = true;
                break;
            }
        }

        if (orderChanged) {
            if (listObserver) listObserver.disconnect();

            finalOrder.forEach(dialog => {
                if (container && dialog) {
                    container.appendChild(dialog);
                }
            });

            if (listObserver) {
                listObserver.observe(container, { childList: true, subtree: true });
            }
        }
    }

    function initDraggable(card) {
        if (card.dataset.dndInit) return;
        card.dataset.dndInit = "true";

        card.setAttribute('draggable', 'true');
        card.style.cursor = 'grab';
        card.style.position = 'relative'; // от карточки отсчитывается место булавки

        card.addEventListener('dragstart', function (e) {
            isDragging = true;
            draggedItem = this;
            hasReordered = false;
            this.style.opacity = '0.4';
            e.dataTransfer.effectAllowed = 'move';
        });

        card.addEventListener('dragend', function () {
            this.style.opacity = '1';
            isDragging = false;
            draggedItem = null;

            // Используем универсальный селектор
            const currentContainer = this.closest(SELECTORS.container);
            if (!currentContainer) return;

            if (hasReordered) {
                const targetId = this.dataset.convId;
                // Закрепляем только тот чат, который перетащили. Порядок — как на экране
                const keep = new Set([...pinnedOrder, targetId]);
                const onScreen = Array.from(currentContainer.children).map((node) => node.dataset.convId).filter((id) => id && keep.has(id));
                pinnedOrder = [...new Set([...onScreen, ...pinnedOrder])];
                savePinned();
            }

            sortDialogs(currentContainer, true);
        });

        card.addEventListener('dragover', function (e) {
            e.preventDefault();
            if (this === draggedItem || !draggedItem) return;
            const bounding = this.getBoundingClientRect();
            const offset = bounding.y + (bounding.height / 2);
            if (e.clientY - offset > 0) {
                if (this.nextSibling !== draggedItem) {
                    this.after(draggedItem);
                    hasReordered = true;
                }
            } else {
                if (this.previousSibling !== draggedItem) {
                    this.before(draggedItem);
                    hasReordered = true;
                }
            }
        });
    }

    // === ЦЕНТРАЛЬНЫЙ МОДУЛЬ НАБЛЮДЕНИЯ ===
    function setupSPA() {
        setInterval(() => {
            const doc = getActiveIframeDoc();
            if (!doc) return;

            // Внедряем стили
            if (!doc.getElementById('skyeng-mod-styles')) {
                const style = doc.createElement('style');
                style.id = 'skyeng-mod-styles';
                style.textContent = `

	.skyeng-mod-pinned {
    border-left: 6px solid #ff9800 !important;
    transition: all 0.3s ease;
}

    .skyeng-mod-pin {
        position: absolute;
        top: 5px;
        right: 5px;
        z-index: 10;
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        border-radius: 7px;
        color: #64748b;
        background: rgba(255, 255, 255, .92);
        box-shadow: 0 1px 4px rgba(0, 0, 0, .2);
        cursor: pointer;
        opacity: 0;
        transition: opacity .15s, color .15s;
    }
    [class*="DialogsCard_Card"]:hover > .skyeng-mod-pin, .skyeng-mod-pinned > .skyeng-mod-pin { opacity: 1; }
    .skyeng-mod-pinned > .skyeng-mod-pin { color: #e07b00; }
    .skyeng-mod-pinned > .skyeng-mod-pin svg { fill: rgba(255, 152, 0, .35); }
    .skyeng-mod-pin:hover { color: #2563eb; }

    .skyeng-mod-tag {
        display: inline-flex;
        align-items: center;
        max-width: 100%;
        padding: 4px 9px;
        border: 1px solid rgba(255, 255, 255, .18);
        border-radius: 8px;
        color: #fff;
        font-size: 11px;
        font-weight: 700;
        line-height: 1.3;
        text-align: center;
        text-shadow: none;
        box-shadow: 0 3px 10px rgba(0, 0, 0, .18);
    }

    .skyeng-mod-pulse {
        animation: skyeng-mod-empty-pulse 2s ease-in-out infinite !important;
    }

    @keyframes skyeng-mod-empty-pulse {
        0%, 100% {
            box-shadow: 0 0 0 0 rgba(255, 120, 143, 0);
        }
        50% {
            box-shadow: 0 0 0 3px rgba(255, 120, 143, .18);
        }
    }

    @media (prefers-reduced-motion: reduce) {
        .skyeng-mod-pulse {
            animation: none !important;
        }
    }
`;
                const target = doc.head || doc.getElementsByTagName('head')[0] || doc.documentElement;
                if (target) {
                    target.appendChild(style);
                }
            }

            // Используем универсальный селектор
            const container = doc.querySelector(SELECTORS.container);

            // ЗАЩИТА №2: Обработка ухода со страницы /assigned на страницу /archive
            if (!container) {
                if (activeContainer) {
                    activeContainer = null;
                    if (listObserver) {
                        listObserver.disconnect();
                        listObserver = null;
                    }
                    isDragging = false;
                    draggedItem = null;
                }
                return;
            }

            if (isDragging && draggedItem && !doc.contains(draggedItem)) {
                isDragging = false;
                draggedItem = null;
                hasReordered = false;
            }

            // Если вернулись на /assigned и фреймворк создал новый контейнер
            if (container !== activeContainer) {
                activeContainer = container;
                container.addEventListener('pointermove', () => { pointerAt = Date.now(); }, { passive: true });
                container.addEventListener('pointerleave', () => { pointerAt = 0; });
                if (listObserver) listObserver.disconnect();

                // Универсальный поиск карточек
                container.querySelectorAll(SELECTORS.card).forEach(card => initDraggable(card));

                listObserver = new MutationObserver((mutations) => {
                    let hasNew = false;
                    mutations.forEach(m => {
                        m.addedNodes.forEach(node => {
                            // Проверяем совпадение части класса через matches()
                            if (node.nodeType === 1 && node.matches(SELECTORS.card)) {
                                initDraggable(node);
                                hasNew = true;
                            }
                        });
                    });
                    if (hasNew && !isDragging) {
                        setTimeout(() => sortDialogs(activeContainer), 100);
                    }
                });

                listObserver.observe(container, { childList: true, subtree: true });
                sortDialogs(container);
            } else if (!isDragging) {
                // Подстраховка для карточек, добавленных внутри новых обёрток.
                // Повторные слушатели не создаются: initDraggable проверяет data-dnd-init.
                container.querySelectorAll(SELECTORS.card).forEach(initDraggable);
                sortDialogs(container);
            }
        }, 1500);
    }

    // === МОДУЛЬ 2: ПРОВЕРКА ТЕГОВ ===
    // === МОДУЛЬ 2: ПРОВЕРКА ТЕГОВ И ТЕМЫ/ПОДТЕМЫ ===
    function initTagChecker() {
        setInterval(() => {
            try {
                const missingColor = normalizeHex(getMissingTagColor());          // ← выбранный цвет
                const missingColorDark = darkenHex(missingColor, 40);   // ← авто-темнее для градиента
                const missingRgbaBg = hexToRgba(missingColor, 0.06); // ← фон подсветки поля
                const missingRgbaGlow = hexToRgba(missingColor, 0.5);  // ← тень бейджа

                const doc = getActiveIframeDoc();
                if (!doc) return setCloseBlocked(null, false);

                // AutoFAQ может отдать карточку другому чату — отметка прежнего на ней не нужна
                doc.querySelectorAll('[data-my-tag="no-tag"]').forEach((mark) => {
                    if (mark.dataset.conv !== mark.closest('[data-conv-id]')?.dataset.convId) mark.remove();
                });
                const currentUrl = doc.location ? doc.location.pathname : window.location.pathname;
                const urlParts = currentUrl.split('/').filter(Boolean);
                const currentConvId = urlParts[urlParts.length - 1];
                if (!currentConvId || currentConvId === 'assigned' || currentConvId === 'archive') return setCloseBlocked(null, false);
                const convElement = doc.querySelector(`[data-conv-id="${CSS.escape(currentConvId)}"]`);
                if (!convElement) return setCloseBlocked(null, false);

                // Берём только листовые обёртки (одна на поле) внутри списка полей формы.
                // Общая обёртка всей формы тоже имеет класс List_ListWrapper — её текст
                // содержит «Пусто» от необязательной «Ссылки на Jira», что ложно блокировало кнопку.
                const wrappers = Array.from(doc.querySelectorAll('#__next div[class*="List_ListWrapper"]'))
                    .filter(w => !w.querySelector('div[class*="List_ListWrapper"]'))
                    .filter(w => w.closest('[class*="conversation-payload-form_fieldsList"]'));

                let serviceBlock = null, tagBlock = null, topicBlock = null;
                wrappers.forEach(wrap => {
                    // innerText вызывает reflow — читаем один раз и переиспользуем
                    const txt = wrap.innerText;
                    if (!serviceBlock && txt.includes("Выбор услуги")) { serviceBlock = wrap; }
                    else if (!tagBlock && txt.includes("Выбор тегов")) { tagBlock = wrap; }
                    else if (!topicBlock && txt.includes("Выбор темы/подтемы")) { topicBlock = wrap; }
                });

                if (!serviceBlock && !tagBlock && !topicBlock) return setCloseBlocked(null, false);

                const btn = doc.querySelector('button[title="Закрыть"]');

                let existing = convElement.querySelector('[data-my-tag="no-tag"]');
                if (!existing) {
                    existing = doc.createElement('span');
                    existing.setAttribute("data-my-tag", "no-tag");
                    existing.dataset.conv = convElement.dataset.convId;
                    existing.classList.add('skyeng-mod-tag');
                    convElement.append(existing);
                }

                // Пусто = в поле висит плейсхолдер (data-is-placeholder) либо текст «Пусто»
                const isFieldEmpty = (block) => {
                    if (!block) return false;
                    return !!block.querySelector('[data-is-placeholder="true"]') || block.innerText.includes('Пусто');
                };

                const serviceEmpty = isFieldEmpty(serviceBlock);
                const tagEmpty = isFieldEmpty(tagBlock);
                const topicEmpty = isFieldEmpty(topicBlock);
                const hasEmpty = serviceEmpty || tagEmpty || topicEmpty;

                // ─── Универсальная стилизация пустого поля ───
                const styleEmptyBlock = (block, isEmpty) => {
                    if (!block) return;
                    const target = block.closest('[class*="List_ScrollArea"]') || block.children[0]?.children[0];
                    if (!target) return;

                    if (isEmpty) {
                        target.style.border = `2px solid ${missingColor}`;
                        target.style.background = missingRgbaBg;
                        target.style.borderRadius = "8px";
                        target.classList.add('skyeng-mod-pulse');
                    } else {
                        target.style.border = "";
                        target.style.background = "";
                        target.style.borderRadius = "";
                        target.classList.remove('skyeng-mod-pulse');
                    }
                };

                styleEmptyBlock(serviceBlock, serviceEmpty);
                styleEmptyBlock(tagBlock, tagEmpty);
                styleEmptyBlock(topicBlock, topicEmpty);

                setCloseBlocked(btn, hasEmpty);

                // Пишем в DOM только при смене состояния (тик каждые 1.5 c)
                const nextState = hasEmpty
                    ? `no:${serviceEmpty}:${tagEmpty}:${topicEmpty}:${missingColor}`
                    : 'ok';
                if (existing.dataset.lastState === nextState) return;

                existing.dataset.lastState = nextState;

                if (hasEmpty) {
                    const missing = [];
                    if (serviceEmpty) missing.push("услуги");
                    if (tagEmpty) missing.push("тега");
                    if (topicEmpty) missing.push("темы");

                    existing.textContent = `Нет ${missing.join(' и ')}`;
                    existing.style.background = `linear-gradient(135deg, ${missingColor}, ${missingColorDark})`;
                    existing.style.boxShadow = `0 0 12px ${missingRgbaGlow}`;
                } else {
                    existing.textContent = "Всё заполнено";
                    existing.style.background = "linear-gradient(135deg, #4caf50, #087f23)";
                    existing.style.boxShadow = "0 2px 5px rgba(0,0,0,0.2)";
                }
            } catch (e) {
                // молчим
            }
        }, 1500);
    }

    // === ТОЧКА ВХОДА ===
    (async function startWhenReady() {
        if (!(await waitForOpSection())) return;
        loadPinned();
        setupSPA();
        initTagChecker();
    })();

})(); // Конец IIFE