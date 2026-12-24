// ═══════════════════════════════════════════════════════════════
//  NEON GLASS ULTRA — TestUsers Module
//  Исходный дизайн + исправленная логика
// ═══════════════════════════════════════════════════════════════

(() => {
    if (window.__testUsersModuleInitialized) return;


    // Старые сохранённые координаты могли содержать "px".
    // Исправляем их ДО вызова createWindow.
    for (const key of ['winTopTestUsers', 'winLeftTestUsers']) {
        const value = localStorage.getItem(key);

        if (value && /^-?\d+(?:\.\d+)?px$/.test(value.trim())) {
            localStorage.setItem(key, String(parseFloat(value)));
        }
    }

    const styleId = 'neon-glass-testusers-styles';

    if (!document.getElementById(styleId)) {
        const cyberStyles = document.createElement('style');
        cyberStyles.id = styleId;

        cyberStyles.textContent = `
:root {
    --nu-bg: rgba(18, 18, 32, 0.85);
    --nu-border: rgba(255, 255, 255, 0.1);
    --nu-text: #e2e8f0;
    --nu-text2: #94a3b8;
    --nu-cyan: #22d3ee;
    --nu-green: #34d399;
    --nu-red: #f87171;
    --nu-purple: #a78bfa;
    --nu-orange: #fb923c;
}

/* === MAIN GLASS PANEL === */
.glass-panel-testuser {
    width: 176px;
    padding: 10px;
    background:
        linear-gradient(135deg, rgba(22, 22, 38, 0.9) 0%, rgba(14, 14, 28, 0.92) 100%),
        url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23202040' fill-opacity='0.3'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E");
    backdrop-filter: blur(20px) saturate(1.3);
    -webkit-backdrop-filter: blur(20px) saturate(1.3);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
    box-shadow:
        0 0 0 1px rgba(0,0,0,0.4),
        0 16px 40px rgba(0,0,0,0.5),
        0 0 25px rgba(139, 92, 246, 0.06),
        inset 0 1px 0 rgba(255,255,255,0.06);
    position: relative;
    overflow: hidden;
    animation: nuIn 0.5s cubic-bezier(0.16,1,0.3,1);
    transition: box-shadow 0.2s ease, transform 0.2s ease;
}

.glass-panel-testuser:active {
    box-shadow:
        0 0 0 1px rgba(0,0,0,0.4),
        0 8px 20px rgba(0,0,0,0.6),
        0 0 30px rgba(139, 92, 246, 0.1),
        inset 0 1px 0 rgba(255,255,255,0.06);
}

/* Inner radial glow */
.glass-panel-testuser::after {
    content: '';
    position: absolute;
    top: -50%;
    left: -50%;
    width: 200%;
    height: 200%;
    background: radial-gradient(circle at 50% 0%, rgba(139, 92, 246, 0.06) 0%, transparent 50%);
    pointer-events: none;
    z-index: 0;
}

@keyframes nuIn {
    from { opacity:0; transform: translateY(10px) scale(0.98); }
    to   { opacity:1; transform: translateY(0) scale(1); }
}

@keyframes nuBorderFlow {
    0% { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
}

/* === ROWS === */
.glass-row-testuser {
    display: flex;
    gap: 4px;
    align-items: center;
    position: relative;
    z-index: 1;
}

/* === INPUT === */
.glass-input-testuser {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 8px;
    background: rgba(255,255,255,0.04);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 8px;
    color: var(--nu-text);
    font: 11px/1 'JetBrains Mono', 'Fira Code', monospace;
    outline: none;
    transition: all 0.25s ease;
    position: relative;
    z-index: 1;
}

.glass-input-testuser::placeholder {
    color: #6b7280;
    font-size: 11px;
    opacity: 0.9;
}

.glass-input-testuser:hover {
    border-color: rgba(34, 211, 238, 0.25);
    background: rgba(255,255,255,0.06);
}

.glass-input-testuser:focus {
    border-color: rgba(34, 211, 238, 0.55);
    box-shadow:
        0 0 0 2px rgba(34, 211, 238, 0.07),
        0 0 12px rgba(34, 211, 238, 0.12);
}

/* === BUTTONS === */
.glass-btn-testuser {
    height: 28px;
    padding: 0 8px;
    background: rgba(255,255,255,0.03);
    border: 1px solid rgba(255,255,255,0.06);
    border-radius: 8px;
    color: var(--nu-text2);
    font: 10px/1 'Inter', sans-serif;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    user-select: none;
    position: relative;
    overflow: hidden;
    z-index: 1;
}

.glass-btn-testuser::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 45%;
    background: linear-gradient(180deg, rgba(255,255,255,0.06) 0%, transparent 100%);
    border-radius: 8px 8px 0 0;
    pointer-events: none;
}

.glass-btn-testuser:hover {
    color: #fff;
    transform: translateY(-1px) scale(1.02);
    box-shadow: 0 4px 12px rgba(0,0,0,0.4);
}

.glass-btn-testuser:active {
    transform: translateY(0) scale(0.97);
}

.glass-btn-testuser:disabled {
    cursor: wait;
}

/* Search button */
#openuserinfo {
    width: 28px;
    flex: 0 0 28px;
    padding: 0;
    font-size: 12px;
}

#openuserinfo:hover {
    color: var(--nu-cyan);
    border-color: rgba(34, 211, 238, 0.4);
    box-shadow: 0 0 12px rgba(34, 211, 238, 0.15), inset 0 0 8px rgba(34, 211, 238, 0.05);
}

/* Icon buttons row */
.glass-row-testuser:nth-of-type(3) .glass-btn-testuser {
    flex: 1;
    font-size: 14px;
    padding: 0;
    height: 30px;
}

#sidcode:hover {
    color: var(--nu-green);
    border-color: rgba(52, 211, 153, 0.4);
    box-shadow: 0 0 12px rgba(52, 211, 153, 0.15), inset 0 0 8px rgba(52, 211, 153, 0.05);
}

#tidcode:hover {
    color: var(--nu-purple);
    border-color: rgba(167, 139, 250, 0.4);
    box-shadow: 0 0 12px rgba(167, 139, 250, 0.15), inset 0 0 8px rgba(167, 139, 250, 0.05);
}

#TestRooms:hover {
    color: var(--nu-orange);
    border-color: rgba(251, 146, 60, 0.4);
    box-shadow: 0 0 12px rgba(251, 146, 60, 0.15), inset 0 0 8px rgba(251, 146, 60, 0.05);
}

#link2lessbtn:hover {
    color: var(--nu-cyan);
    border-color: rgba(34, 211, 238, 0.4);
    box-shadow: 0 0 12px rgba(34, 211, 238, 0.15), inset 0 0 8px rgba(34, 211, 238, 0.05);
}

/* === SVG-иконки кнопок === */
.glass-btn-testuser .tu-ico {
    width: 17px;
    height: 17px;
    display: block;
    pointer-events: none;
    transition: transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.25s;
}
#openuserinfo .tu-ico { width: 14px; height: 14px; }
/* style.css задаёт кнопкам color: #fff !important — красим саму иконку */
#openuserinfo .tu-ico { color: var(--nu-cyan, #22d3ee) !important; }
#sidcode .tu-ico { color: var(--nu-green, #34d399) !important; }
#tidcode .tu-ico { color: var(--nu-purple, #a78bfa) !important; }
#TestRooms .tu-ico { color: var(--nu-orange, #fb923c) !important; }
#link2lessbtn .tu-ico { color: var(--nu-cyan, #22d3ee) !important; }
#sidcode.successbtn .tu-ico, #tidcode.successbtn .tu-ico,
#sidcode.errorbtn .tu-ico, #tidcode.errorbtn .tu-ico { color: #fff !important; }
.glass-btn-testuser:hover .tu-ico {
    transform: scale(1.12);
    filter: drop-shadow(0 0 5px currentColor);
}
#tidcode:hover .tu-ico { transform: scale(1.12) rotate(-8deg); }
#TestRooms:hover .tu-ico { transform: scale(1.12) rotate(18deg); }

/* === DIVIDER === */
.glass-divider-horizontal-testuser {
    height: 1.5px;
    margin: 8px 0;
    background: linear-gradient(90deg,
        transparent,
        rgba(255,255,255,0.08) 15%,
        rgba(139, 92, 246, 0.2) 50%,
        rgba(255,255,255,0.08) 85%,
        transparent);
    position: relative;
    z-index: 1;
    opacity: 0.8;
}

/* === STATES === */
.glass-btn-testuser.active {
    animation: nuPulse 1.2s ease-in-out infinite;
}

@keyframes nuPulse {
    0%,100% { box-shadow: 0 0 0 0 rgba(34, 211, 238, 0.12); }
    50%     { box-shadow: 0 0 0 4px rgba(34, 211, 238, 0); }
}

.glass-btn-testuser.successbtn {
    background: rgba(52, 211, 153, 0.1) !important;
    border-color: rgba(52, 211, 153, 0.4) !important;
    color: var(--nu-green) !important;
    box-shadow: 0 0 12px rgba(52, 211, 153, 0.15), inset 0 0 8px rgba(52, 211, 153, 0.05) !important;
}

.glass-btn-testuser.errorbtn {
    background: rgba(248, 113, 113, 0.1) !important;
    border-color: rgba(248, 113, 113, 0.4) !important;
    color: var(--nu-red) !important;
    box-shadow: 0 0 12px rgba(248, 113, 113, 0.15), inset 0 0 8px rgba(248, 113, 113, 0.05) !important;
}

/* === INFO BLOCK === */
#addInfoUser {
    margin-top: 8px;
    padding: 8px;
    background: rgba(255,255,255,0.02);
    border: 1px solid rgba(255,255,255,0.05);
    border-radius: 8px;
    font-size: 10px;
    color: var(--nu-text2);
    line-height: 1.4;
    position: relative;
    z-index: 1;
}

/* Без изменения внешнего вида для остальных пользователей */
@media (prefers-reduced-motion: reduce) {
    .glass-panel-testuser,
    .glass-btn-testuser,
    .glass-input-testuser {
        animation: none;
        transition: none;
    }
}
`;

        document.head.appendChild(cyberStyles);
    }

    // Исходная разметка и класс перетаскивания на прежнем месте.
    const win_TestUsers = `
<div class="glass-panel-testuser chmaf-drag-handle">
    <div class="glass-row-testuser">
        <input
            id="iduserinfo"
            placeholder="ID У/П"
            title="Введите ID У/П"
            class="teststudteachinp glass-input-testuser"
            autocomplete="off"
            inputmode="numeric"
            type="text"
        >
        <button
            id="openuserinfo"
            type="button"
            title="Поиск"
            aria-label="Поиск пользователя"
            class="glass-btn-testuser"
        ><svg class="tu-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
    </div>

    <div class="glass-divider-horizontal-testuser"></div>

    <div class="glass-row-testuser">
        <button
            id="sidcode"
            type="button"
            title="Ученик (ЛКМ: логин, ПКМ: ID)"
            aria-label="Ученик: получить ссылку; правый клик — копировать ID"
            class="glass-btn-testuser"
        ><svg class="tu-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5 3 6.5l9 4 9-4Z"/><path d="M21 6.5v4"/><path d="M7.5 8.6v2.4a4.5 4.5 0 0 0 9 0V8.6"/><path d="M5.5 21.5a6.5 6.5 0 0 1 13 0"/></svg></button>
        <button
            id="tidcode"
            type="button"
            title="Преподаватель (ЛКМ: логин, ПКМ: ID)"
            aria-label="Преподаватель: получить ссылку; правый клик — копировать ID"
            class="glass-btn-testuser"
        ><svg class="tu-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3C7.6 3 4.5 6.4 4.5 10.5c0 4.6 4.2 9.5 7.5 10.5 3.3-1 7.5-5.9 7.5-10.5C19.5 6.4 16.4 3 12 3Z"/><path d="M7.4 10.4c1.7-.2 3.1.8 3.4 2.4-1.7.3-3.1-.7-3.4-2.4Z" fill="currentColor"/><path d="M16.6 10.4c-1.7-.2-3.1.8-3.4 2.4 1.7.3 3.1-.7 3.4-2.4Z" fill="currentColor"/><path d="M10.6 17.2h2.8"/></svg></button>
        <button
            id="TestRooms"
            type="button"
            title="Тестовые комнаты"
            aria-label="Тестовые комнаты"
            class="glass-btn-testuser"
        ><svg class="tu-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="3.5"/><path d="M16 8h.01"/><path d="M8 8h.01"/><path d="M12 12h.01"/><path d="M8 16h.01"/><path d="M16 16h.01"/></svg></button>
        <button
            id="link2lessbtn"
            type="button"
            title="Ссылка на урок"
            aria-label="Ссылка на урок"
            class="glass-btn-testuser"
        ><svg class="tu-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>
    </div>

    <div id="addInfoUser" style="display: none;"></div>
</div>
`;

    if (typeof createWindow !== 'function') {
        console.error('[TestUsers] Функция createWindow не найдена');
        return;
    }

    const TestUsersdiv = createWindow(
        'TestUsers',
        'winTopTestUsers',
        'winLeftTestUsers',
        win_TestUsers
    );

    if (!TestUsersdiv) {
        return;
    }

    const root = TestUsersdiv.querySelector?.('.glass-panel-testuser')
        ?? TestUsersdiv;

    const UI = {
        input: root.querySelector('#iduserinfo'),
        searchBtn: root.querySelector('#openuserinfo'),
        studentBtn: root.querySelector('#sidcode'),
        teacherBtn: root.querySelector('#tidcode'),
        testRoomsBtn: root.querySelector('#TestRooms'),
        linkToLessonBtn: root.querySelector('#link2lessbtn')
    };

    if (Object.values(UI).some(element => !element)) {
        console.error('[TestUsers] Не найдены элементы интерфейса');
        return;
    }

    // Настройка «Новые иконки → Окно У/П»: SVG (по умолчанию) или прежние эмодзи
    const LEGACY_EMOJI = { openuserinfo: '🔍', sidcode: '👨‍🎓', tidcode: '👽', TestRooms: '🎲', link2lessbtn: '📟' };
    const iconButtons = [UI.searchBtn, UI.studentBtn, UI.teacherBtn, UI.testRoomsBtn, UI.linkToLessonBtn];
    iconButtons.forEach(btn => { btn.dataset.svgIcon = btn.innerHTML; });
    const applyTestUserIcons = () => {
        const useNew = localStorage.getItem('newIconsTestUser') !== '0';
        iconButtons.forEach(btn => {
            if (useNew) btn.innerHTML = btn.dataset.svgIcon;
            else btn.textContent = LEGACY_EMOJI[btn.id] || '';
        });
    };
    applyTestUserIcons();
    window.addEventListener('chmaf:icons-mode', applyTestUserIcons);

    window.__testUsersModuleInitialized = true;

    const notify = (message, type = 'message') => createAndShowButton(message, type);

    /** Тестовый ID из настроек. Не указан — говорим, чей и где задать. */
    function testId(storageKey, button) {
        const userId = localStorage.getItem(storageKey)?.trim();
        if (/^\d+$/.test(userId || '')) return userId;

        const who = storageKey === 'test_teach' ? 'преподавателя' : 'ученика';
        notify(`${userId ? 'Неверный' : 'Не указан'} ID тестового ${who}. Задайте его в настройках ChMAF`, 'error');
        showButtonState(button, 'errorbtn');
        return '';
    }

    // Отдельный таймер на каждую кнопку: быстрые клики больше
    // не сбивают визуальное состояние другой операции.
    const feedbackTimers = new WeakMap();

    function showButtonState(button, state, duration = 1000) {
        clearTimeout(feedbackTimers.get(button));

        button.classList.remove('successbtn', 'errorbtn');

        if (!state) return;

        button.classList.add(state);

        feedbackTimers.set(button, setTimeout(() => {
            button.classList.remove(state);
        }, duration));
    }

    async function handleButtonClick(button, storageKey) {
        if (button.disabled) return;

        const userId = testId(storageKey, button);
        if (!userId) return;

        if (typeof getLoginLink !== 'function') {
            notify('Функция получения ссылки недоступна', 'error');
            showButtonState(button, 'errorbtn');
            return;
        }

        button.disabled = true;
        button.classList.remove('successbtn', 'errorbtn');
        button.classList.add('active');

        try {
            await getLoginLink(userId);
            showButtonState(button, 'successbtn');
            const who = storageKey === 'test_teach' ? 'преподавателя' : 'ученика';
            notify(`Ссылка для входа ${who} скопирована. Откройте её в инкогнито`, 'message');
        } catch (error) {
            console.error('[TestUsers] Ошибка получения ссылки:', error);
            showButtonState(button, 'errorbtn');
            const needLogin = /HTTP 40[13]|не найдена/.test(error?.message || ''); // вместо ссылки пришла страница входа
            notify(needLogin
                ? 'Ссылка не получена. Войдите в id.skyeng.ru и попробуйте снова'
                : `Ссылка не получена: ${error?.message || 'неизвестная ошибка'}`, 'error');
        } finally {
            button.classList.remove('active');
            button.disabled = false;
        }
    }

    async function handleContextMenu(event, storageKey, button) {
        event.preventDefault();

        const userId = testId(storageKey, button);
        if (!userId) return;

        try {
            await copyToClipboard(userId);
            showButtonState(button, 'successbtn');
            notify(`ID скопирован: ${userId}`, 'message');
        } catch (error) {
            console.error('[TestUsers] Ошибка копирования ID:', error);
            showButtonState(button, 'errorbtn');
            notify('Ошибка копирования ID', 'error');
        }
    }

    function handleSearch() {
        const value = UI.input.value.trim();

        if (!/^\d+$/.test(value)) {
            notify('Введите числовой ID', 'error');
            UI.input.focus();
            return false;
        }

        const studentInput = document.getElementById('idstudent');
        const studentBtn = document.getElementById('getidstudent');
        const serviceWindow = document.getElementById('AF_Service');

        if (!studentInput || !studentBtn || !serviceWindow) {
            notify('Сервис поиска недоступен', 'error');
            return false;
        }

        // Предыдущее окно могло быть скрыто самим модулем услуг.
        if (getComputedStyle(serviceWindow).display === 'none') {
            serviceWindow.style.display = 'block';
        }

        const serviceToggle = document.getElementById('butServ');

        // В разных частях проекта используются оба класса.
        serviceToggle?.classList.add('active', 'activeScriptBtn');

        studentInput.value = value;
        studentInput.dispatchEvent(
            new Event('input', { bubbles: true })
        );

        // Сохраняем существующий механизм запуска модуля услуг.
        studentBtn.click();

        UI.input.value = '';
        return true;
    }
    UI.studentBtn.addEventListener('click', () => {
        void handleButtonClick(UI.studentBtn, 'test_stud');
    });

    UI.studentBtn.addEventListener('contextmenu', event => {
        void handleContextMenu(event, 'test_stud', UI.studentBtn);
    });

    UI.teacherBtn.addEventListener('click', () => {
        void handleButtonClick(UI.teacherBtn, 'test_teach');
    });

    UI.teacherBtn.addEventListener('contextmenu', event => {
        void handleContextMenu(event, 'test_teach', UI.teacherBtn);
    });

    UI.testRoomsBtn.addEventListener('click', () => {
        if (typeof getTestRoomsButtonPress === 'function') {
            getTestRoomsButtonPress();
        } else {
            notify('Тестовые комнаты недоступны', 'error');
        }
    });

    UI.linkToLessonBtn.addEventListener('click', () => {
        if (typeof getlink2lessButtonPress === 'function') {
            getlink2lessButtonPress();
        } else {
            notify('Функция ссылки на урок недоступна', 'error');
        }
    });

    UI.searchBtn.addEventListener('click', () => {
        handleSearch();
    });

    UI.input.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;

        event.preventDefault();
        handleSearch();
    });

    UI.input.addEventListener('input', () => {
        if (typeof onlyNumber === 'function') {
            onlyNumber(UI.input);
        } else {
            UI.input.value = UI.input.value.replace(/\D/g, '');
        }
    });

    UI.input.addEventListener('paste', event => {
        const pastedText = event.clipboardData
            ?.getData('text')
            ?.trim();

        // Если браузер не предоставил содержимое буфера,
        // не ломаем стандартную вставку.
        if (pastedText == null) {
            // Даём браузеру выполнить обычную вставку,
            // затем запускаем поиск по получившемуся значению.
            setTimeout(() => {
                if (UI.input.value.trim()) {
                    handleSearch();
                }
            }, 0);
            return;
        }

        // Из «ID: 123456», «id 123456» или ссылки на CRM достаём единственное число.
        const numbers = pastedText.match(/\d{4,}/g) || [];
        const idFromText = /^\d+$/.test(pastedText)
            ? pastedText
            : (numbers.length === 1 ? numbers[0] : null);

        if (!idFromText) {
            event.preventDefault();
            notify('В буфере обмена должен быть числовой ID', 'warning');
            return;
        }

        event.preventDefault();

        UI.input.value = idFromText;
        UI.input.dispatchEvent(
            new Event('input', { bubbles: true })
        );

        // Важно: вызываем один раз. Не нужно одновременно
        // нажимать кнопку и вручную запускать getuserinfo().
        handleSearch();
    });

    /**
     * Не даёт панели уйти за край. Место не сохраняем: его запоминает только перетаскивание.
     * restore — окно браузера изменилось, возвращаем панель туда, где её оставил оператор.
     */
    function validatePosition(restore = false) {
        if (getComputedStyle(TestUsersdiv).display === 'none') return;

        const rect = TestUsersdiv.getBoundingClientRect();

        if (!rect.width || !rect.height) return;

        const margin = 8;

        const maxLeft = Math.max(
            margin,
            window.innerWidth - rect.width - margin
        );

        const maxTop = Math.max(
            margin,
            window.innerHeight - rect.height - margin
        );

        const saved = (key, current) => {
            const value = parseFloat(localStorage.getItem(key));
            return restore && Number.isFinite(value) ? value : current;
        };

        const nextLeft = Math.min(
            Math.max(saved('winLeftTestUsers', rect.left), margin),
            maxLeft
        );

        const nextTop = Math.min(
            Math.max(saved('winTopTestUsers', rect.top), margin),
            maxTop
        );

        if (
            Math.abs(nextLeft - rect.left) < 1 &&
            Math.abs(nextTop - rect.top) < 1
        ) {
            return;
        }

        TestUsersdiv.style.left = `${nextLeft}px`;
        TestUsersdiv.style.top = `${nextTop}px`;
    }

    function updateVisibility() {
        const shouldShow =
            window.location.host === 'skyeng.autofaq.ai' &&
            window.location.pathname !== '/login' &&
            localStorage.getItem('disablelpmwindow') !== '1';

        // Пишем в style только при изменении — раньше запись шла каждые 1.2 с
        const nextDisplay = shouldShow ? 'block' : 'none';
        if (TestUsersdiv.style.display !== nextDisplay) {
            TestUsersdiv.style.display = nextDisplay;
        }

        if (shouldShow) {
            requestAnimationFrame(() => validatePosition());
        }
    }

    window.addEventListener('resize', () => validatePosition(true));

    if (document.readyState === 'complete') {
        requestAnimationFrame(() => validatePosition());
    } else {
        window.addEventListener(
            'load',
            () => validatePosition(),
            { once: true }
        );
    }

    if ('ResizeObserver' in window) {
        new ResizeObserver(() => validatePosition()).observe(TestUsersdiv);
    }

    // Сохраняем проверку для страниц, где URL меняется без перезагрузки.
    setInterval(updateVisibility, 1200);

    updateVisibility();
})();