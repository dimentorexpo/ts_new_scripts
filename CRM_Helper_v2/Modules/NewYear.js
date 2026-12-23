/**
 * NewYear.js — новогоднее оформление: гирлянда отдельной полосой над шапкой CRM и на окнах, шапка Деда Мороза
 * на кнопке «Меню», в открытом меню — мягкие снежинки. Включается в «Настройках».
 * Работает только в сезон, с 1 декабря по 15 января: тогда включено, если его не выключили.
 * Хранение: localStorage `crm_ny` ('1' / '0'). Стили — в CSS/styles.css (.crm-ny, .crm-ny-*).
 */
(function () {
    'use strict';

    const KEY = 'crm_ny';
    const GARLAND_ID = 'crm-ny-garland';

    /** Сезон: 1 декабря — 15 января. */
    function inSeason() {
        const d = new Date();
        return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 15);
    }
    window.crmNyInSeason = inSeason;
    window.crmNyEnabled = () => {
        if (!inSeason()) return false;
        try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; }
    };
    window.crmNySet = (on) => {
        try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) { /* нет доступа */ }
        window.crmApplyNewYear();
    };

    /* ---------- Снежинки разных форм ---------- */

    const SNOW = '#e8f4ff';
    const polar = (r, deg) => [(12 + r * Math.cos(deg * Math.PI / 180)).toFixed(2), (12 - r * Math.sin(deg * Math.PI / 180)).toFixed(2)];
    const ARMS = [90, 30, -30, -90, -150, 150];

    /** Четыре формы: ветвистая, с шариками, ромбовая звезда, простая звёздочка. */
    function flake(kind) {
        let g = '';
        if (kind === 0) {            // ветвистая
            for (const a of ARMS) {
                const [x, y] = polar(10, a), [bx, by] = polar(6, a);
                g += `<path d="M12 12L${x} ${y}"/>`;
                for (const d of [-50, 50]) { const [ex, ey] = polar(3.2, a + d); g += `<path d="M${bx} ${by}l${(ex - 12).toFixed(2)} ${(ey - 12).toFixed(2)}"/>`; }
            }
            return `<g fill="none" stroke="${SNOW}" stroke-width="1.5" stroke-linecap="round">${g}</g>`;
        }
        if (kind === 1) {            // с шариками на концах
            for (const a of ARMS) { const [x, y] = polar(7.6, a), [dx, dy] = polar(10, a); g += `<path d="M12 12L${x} ${y}"/><circle cx="${dx}" cy="${dy}" r="1.7" fill="${SNOW}" stroke="none"/>`; }
            return `<g fill="none" stroke="${SNOW}" stroke-width="1.6" stroke-linecap="round">${g}</g><circle cx="12" cy="12" r="1.8" fill="${SNOW}"/>`;
        }
        if (kind === 2) {            // ромбовые лучи
            for (const a of ARMS) { const [x, y] = polar(10.5, a), [l1x, l1y] = polar(4, a + 24), [l2x, l2y] = polar(4, a - 24); g += `<path d="M12 12L${l1x} ${l1y}L${x} ${y}L${l2x} ${l2y}z"/>`; }
            return `<g fill="${SNOW}" stroke="none">${g}</g>`;
        }
        for (const a of [90, 45, 0, -45]) { const [x, y] = polar(9, a), [x2, y2] = polar(9, a + 180); g += `<path d="M${x} ${y}L${x2} ${y2}"/>`; }
        return `<g fill="none" stroke="${SNOW}" stroke-width="1.7" stroke-linecap="round">${g}</g>`;
    }
    const flakeSvg = (kind) => `<svg viewBox="0 0 24 24" aria-hidden="true">${flake(kind)}</svg>`;

    /** Декор в открытом меню: медленно падающие полупрозрачные снежинки. */
    function decorateMenu() {
        const menu = document.getElementById('idmymenucrm');
        if (!menu || menu.querySelector('.crm-ny-deco')) return;
        const deco = document.createElement('div');
        deco.className = 'crm-ny-deco';
        deco.setAttribute('aria-hidden', 'true');
        const rnd = (a, b) => a + Math.random() * (b - a);
        let html = '';
        for (let i = 0; i < 16; i++) {
            const size = Math.round(rnd(9, 26));
            html += `<i class="crm-ny-flake" style="--x:${Math.round(rnd(2, 94))}%;--s:${size}px;--o:${rnd(0.25, 0.6).toFixed(2)};--d:${rnd(9, 20).toFixed(1)}s;--t:${(-rnd(0, 18)).toFixed(1)}s;--r:${Math.round(rnd(-90, 90))}deg">${flakeSvg(i % 4)}</i>`;
        }
        deco.innerHTML = html;
        menu.prepend(deco);
    }

    /* ---------- Гирлянда по верхнему краю страницы ---------- */

    function garlandOn() {
        if (document.getElementById(GARLAND_ID)) return;
        const g = document.createElement('div');
        g.id = GARLAND_ID;
        g.setAttribute('aria-hidden', 'true');
        g.innerHTML = '<i></i><i></i>';
        document.body.appendChild(g);
    }
    const garlandOff = () => document.getElementById(GARLAND_ID)?.remove();

    /** Применить настройку: класс на <html>, гирлянда страницы и декор меню. */
    window.crmApplyNewYear = function () {
        const on = window.crmNyEnabled();
        document.documentElement.classList.toggle('crm-ny', on);
        if (on) { garlandOn(); decorateMenu(); } else garlandOff();
    };

    // Настройку могли переключить в другой вкладке CRM
    window.addEventListener('storage', (e) => { if (e.key === KEY) window.crmApplyNewYear(); });

    window.crmApplyNewYear();
    setInterval(window.crmApplyNewYear, 60 * 60 * 1000); // вкладка открыта сутками — сезон мог начаться или закончиться
})();
