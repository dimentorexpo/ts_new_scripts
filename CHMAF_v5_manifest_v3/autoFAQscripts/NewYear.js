// ============================================================
// ChMAF — NewYear.js: новогоднее оформление
// Блоки (Настройки → «Новый год»), у каждого свой переключатель, по умолчанию всё включено:
//   nyOps — панель статусов операторов (иней, мягкий снегопад и свечение)
//   nyGarland — гирлянда сверху на всё окно AutoFAQ
//   nyWin   — окно шаблонов (праздничная рамка и кнопка «Send»)
//   nyMenu  — меню и кнопки расширения (правая панель: шапка Деда Мороза, снежинки, ёлочки)
//   nyPanel — панель «Вспомогательная информация по У»
//   nySet   — окно настроек
//   nySnow  — лёгкий снежный шлейф за курсором
//   nyCount — чип «До Нового года» (клик — конфетти, в полночь 1 января — салют)
//   nySanta — сани Деда Мороза пролетают раз в 10–15 минут
//   nyTab   — 🎄 в заголовке и значке вкладки
// Режим гирлянды (nyGarlandMode) переключается шнурком с шариком по центру гирлянды
// Главный переключатель nyMaster; nyAuto = 1 — только 1 декабря – 15 января.
// Другие модули спрашивают: window.chmafNY.active('panel')
// ============================================================
(function () {
    'use strict';
    if (window.chmafNY) return;

    const KEYS = { ops: 'nyOps', garland: 'nyGarland', win: 'nyWin', menu: 'nyMenu', panel: 'nyPanel', set: 'nySet', snow: 'nySnow', count: 'nyCount', santa: 'nySanta', tab: 'nyTab' };
    const ls = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
    const flag = (k) => ls(k) !== '0'; // по умолчанию включено

    function inSeason(d = new Date()) {
        const m = d.getMonth(), day = d.getDate();
        return m === 11 || (m === 0 && day <= 15);
    }
    function active(part) {
        if (!flag('nyMaster')) return false;
        if (flag('nyAuto') && !inSeason()) return false;
        return part ? flag(KEYS[part]) : true;
    }

    // ── Классы на <html> ────────────────────────────────────────────────────
    function applyClasses() {
        const root = document.documentElement;
        root.classList.toggle('ny-garland', active('garland'));
        root.classList.toggle('ny-ops', active('ops'));
        root.classList.toggle('ny-win', active('win'));
        root.classList.toggle('ny-menu', active('menu'));
        root.classList.toggle('ny-set', active('set'));
        root.classList.toggle('ny-panel', active('panel'));
    }

    // ── Снежный шлейф ───────────────────────────────────────────────────────
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let canvas = null, ctx = null, raf = 0, last = 0, lastSpawn = 0, frameTimer = 0;
    const flakes = [];
    const MAX_FLAKES = 70;
    const hooked = new WeakSet();

    function ensureCanvas() {
        if (canvas) return;
        canvas = document.createElement('canvas');
        canvas.id = 'chmaf-ny-snow';
        ctx = canvas.getContext('2d');
        document.documentElement.appendChild(canvas);
        resize();
    }
    function resize() {
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(innerWidth * dpr);
        canvas.height = Math.floor(innerHeight * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function spawn(x, y) {
        const n = 1 + (Math.random() < 0.45 ? 1 : 0);
        for (let i = 0; i < n && flakes.length < MAX_FLAKES; i++) {
            flakes.push({
                x: x + (Math.random() - 0.5) * 12, y: y + (Math.random() - 0.5) * 8,
                vy: 0.25 + Math.random() * 0.45, drift: (Math.random() - 0.5) * 0.25,
                r: 1.2 + Math.random() * 2.4, ph: Math.random() * 6.28, sw: 0.4 + Math.random() * 0.9,
                age: 0, life: 1400 + Math.random() * 1300
            });
        }
        if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }
    function tick(now) {
        const dt = Math.min(now - last, 50); last = now;
        ctx.clearRect(0, 0, innerWidth, innerHeight);
        const lt = document.documentElement.classList.contains('ny-light');
        ctx.fillStyle = lt ? '#38bdf8' : '#fff';
        ctx.shadowColor = lt ? 'rgba(14,116,184,.55)' : 'rgba(186,230,253,.9)';
        ctx.shadowBlur = 4;
        for (let i = flakes.length - 1; i >= 0; i--) {
            const f = flakes[i];
            f.age += dt;
            if (f.age >= f.life) { flakes.splice(i, 1); continue; }
            f.ph += dt * 0.004 * f.sw;
            f.x += f.drift + Math.sin(f.ph) * 0.35;
            f.y += f.vy * dt / 16;
            const t = f.age / f.life;
            const a = (t < 0.12 ? t / 0.12 : 1) * (1 - t) * 0.9;
            ctx.globalAlpha = a;
            ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832); ctx.fill();
        }
        ctx.globalAlpha = 1; ctx.shadowBlur = 0;
        raf = flakes.length ? requestAnimationFrame(tick) : 0;
        if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
    }
    function onMove(ev, dx = 0, dy = 0) {
        const now = performance.now();
        if (now - lastSpawn < 50) return;
        lastSpawn = now;
        spawn(ev.clientX + dx, ev.clientY + dy);
    }
    function hookDoc(doc, frameEl) {
        if (!doc || hooked.has(doc)) return;
        hooked.add(doc);
        doc.addEventListener('mousemove', (ev) => {
            if (!snowOn) return;
            if (!frameEl) return onMove(ev);
            const r = frameEl.getBoundingClientRect();
            onMove(ev, r.left, r.top);
        }, { passive: true });
    }
    function hookFrames() {
        document.querySelectorAll('iframe').forEach((fr) => {
            try { if (fr.contentDocument) hookDoc(fr.contentDocument, fr); } catch { /* чужой origin */ }
        });
    }
    let snowOn = false;
    function applySnow() {
        const want = active('snow') && !reduced;
        if (want === snowOn) return;
        snowOn = want;
        if (want) {
            ensureCanvas();
            hookDoc(document, null);
            hookFrames();
            frameTimer = setInterval(hookFrames, 3000);
        } else {
            clearInterval(frameTimer); frameTimer = 0;
            flakes.length = 0;
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            canvas?.remove(); canvas = ctx = null;
        }
    }
    window.addEventListener('resize', resize);


    // ── Снежинки и ёлочки рядом с кнопками правой панели ──────────────────
    // [номер кнопки сверху, тип, угол: tr / tl — сверху справа / слева, bl / br — снизу слева / справа]
    const DECOS = [[1, 'snowflake', 'tr'], [2, 'bauble-red', 'tl'], [3, 'fir', 'bl'], [4, 'snowman', 'br'], [5, 'candy', 'tl'], [6, 'bauble-blue', 'tl'], [7, 'gift', 'bl'], [0, 'bauble-gold', 'tr']];
    function decorate() {
        const panel = document.getElementById('rightPanel');
        document.querySelectorAll('.ny-deco').forEach((d) => { if (!panel || !active('menu') || d.parentElement !== panel) d.remove(); });
        if (!panel || !active('menu')) return;
        // Только видимые кнопки: скрытые (onlyfortp и т.п.) сбивают нумерацию и сдвигают украшения
        const btns = Array.from(panel.querySelectorAll('.fab-premium')).filter((el) => el.offsetParent !== null && el.offsetHeight > 0);
        DECOS.forEach(([idx, type, corner]) => {
            const b = btns[idx];
            if (!b) { panel.querySelector(`.ny-deco[data-i="${idx}"]`)?.remove(); return; }
            let d = panel.querySelector(`.ny-deco[data-i="${idx}"]`);
            if (!d) {
                d = document.createElement('span');
                d.className = `ny-deco ny-${type}${type.startsWith('bauble') ? ' ny-bauble' : ''}`;
                if (type.startsWith('bauble')) d.style.animationDelay = `-${(idx * 0.7).toFixed(1)}s`;
                if (type === 'fir') d.style.animationDelay = `-${(idx * 1.3).toFixed(1)}s`;
                d.dataset.i = String(idx);
                panel.appendChild(d);
            }
            const w = d.offsetWidth || 18, h = d.offsetHeight || 20;
            const P = {
                tr: [b.offsetLeft + b.offsetWidth - w * 0.55, b.offsetTop - h * 0.35],
                tl: [b.offsetLeft + 3, b.offsetTop - h * 0.42],
                bl: [b.offsetLeft - w * 0.35, b.offsetTop + b.offsetHeight - h * 0.8],
                br: [b.offsetLeft + b.offsetWidth - w * 0.55, b.offsetTop + b.offsetHeight - h * 0.75]
            }[corner];
            const [left, top] = P;
            d.style.left = `${Math.round(left)}px`;
            d.style.top = `${Math.round(top)}px`;
        });
    }
    setInterval(() => { try { decorate(); } catch { /* ignore */ } }, 2000);

    // ── Светлая тема: класс ny-light, чтобы снежинки на фоне были видны ──
    function detectLight() {
        try {
            const m = (getComputedStyle(document.body).backgroundColor || '').match(/\d+(\.\d+)?/g);
            if (!m) return;
            const lum = (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]);
            const a = m.length > 3 ? +m[3] : 1;
            if (a === 0) return;
            document.documentElement.classList.toggle('ny-light', lum > 150);
            const side = document.querySelector('.ant-layout-sider');
            const sw = side ? Math.round(side.getBoundingClientRect().right) : 0;
            if (sw > 0) document.documentElement.style.setProperty('--ny-side', sw + 'px');
        } catch (e) {}
    }
    detectLight();
    setInterval(detectLight, 2000);

    // ── Режимы гирлянды + кнопка-лампочка ───────────────────────────────────
    const GMODES = [
        ['classic', 'Классика: мерцание'],
        ['smooth', 'Плавная смена цветов'],
        ['rainbow', 'Радуга'],
        ['blink', 'Быстрое мигание'],
        ['steady', 'Ровное свечение'],
    ];
    let gIdx = Math.max(0, GMODES.findIndex((m) => m[0] === ls('nyGarlandMode')));
    let gBtn = null, gTip = null, gTipTimer = 0;
    function applyGMode() {
        const root = document.documentElement;
        GMODES.forEach((m) => root.classList.remove('ny-gm-' + m[0]));
        root.classList.add('ny-gm-' + GMODES[gIdx][0]);
    }
    function showTip(text) {
        if (!gTip) return;
        gTip.textContent = text;
        gTip.classList.add('show');
        clearTimeout(gTipTimer);
        gTipTimer = setTimeout(() => gTip.classList.remove('show'), 1800);
    }
    function ensureGarlandBtn() {
        const need = active('garland');
        if (!need) { gBtn?.remove(); gTip?.remove(); gBtn = gTip = null; return; }
        if (gBtn && document.body.contains(gBtn)) return;
        gBtn = document.createElement('button');
        gBtn.id = 'chmaf-ny-gbtn';
        gBtn.type = 'button';
        gBtn.title = 'Режим гирлянды (клик — следующий)';
        gBtn.innerHTML = '<svg viewBox="0 0 18 44" aria-hidden="true"><defs><radialGradient id="nyKnob" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#e0f2fe"/><stop offset=".55" stop-color="#7dd3fc"/><stop offset="1" stop-color="#2563eb"/></radialGradient></defs><line x1="9" y1="0" x2="9" y2="28" stroke="#cbd5e1" stroke-opacity=".8" stroke-width="1"/><g class="knob"><rect x="7" y="26" width="4" height="3" rx="1" fill="#94a3b8"/><circle cx="9" cy="35" r="6" fill="url(#nyKnob)" stroke="#f8fafc" stroke-opacity=".5" stroke-width=".6"/><path d="M9 31v8M5 35h8M6.200 32.200l5.600 5.600M11.800 32.200l-5.600 5.600" stroke="#fff" stroke-opacity=".75" stroke-width=".7" stroke-linecap="round"/></g></svg>';
        gTip = document.createElement('div');
        gTip.id = 'chmaf-ny-gtip';
        gBtn.addEventListener('click', () => {
            gIdx = (gIdx + 1) % GMODES.length;
            try { localStorage.setItem('nyGarlandMode', GMODES[gIdx][0]); } catch {}
            applyGMode();
            showTip('Гирлянда: ' + GMODES[gIdx][1]);
        });
        document.body.append(gBtn, gTip);
    }
    applyGMode();

    // ═══ Праздничные штучки: отсчёт до Нового года, Дед Мороз, конфетти и салют, 🎄 во вкладке ═══
    const FUN_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#38bdf8', '#a78bfa', '#f472b6', '#fde047'];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    let fxCanvas = null, fxCtx = null, fxRaf = 0;
    const fxParts = [];

    function fxResize() {
        if (!fxCanvas) return;
        fxCanvas.width = window.innerWidth;
        fxCanvas.height = window.innerHeight;
    }
    window.addEventListener('resize', fxResize);
    function fxStart() {
        if (!fxCanvas || !document.body.contains(fxCanvas)) {
            fxCanvas = document.createElement('canvas');
            fxCanvas.id = 'chmaf-ny-fx';
            document.body.appendChild(fxCanvas);
            fxCtx = fxCanvas.getContext('2d');
            fxResize();
        }
        if (!fxRaf) fxRaf = requestAnimationFrame(fxFrame);
    }
    function fxFrame() {
        fxRaf = 0;
        if (!fxCtx) return;
        const H = fxCanvas.height;
        fxCtx.clearRect(0, 0, fxCanvas.width, H);
        for (let i = fxParts.length - 1; i >= 0; i--) {
            const p = fxParts[i];
            p.life++;
            if (p.type === 'rocket') {
                p.x += p.vx; p.y += p.vy; p.vy += 0.14;
                fxCtx.globalCompositeOperation = 'lighter';
                fxCtx.globalAlpha = 1;
                fxCtx.fillStyle = '#fde68a';
                fxCtx.beginPath(); fxCtx.arc(p.x, p.y, 2, 0, 6.2832); fxCtx.fill();
                if (p.vy >= -1) { fxParts.splice(i, 1); fxBurst(p.x, p.y); }
            } else if (p.type === 'spark') {
                p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.05; p.x += p.vx; p.y += p.vy;
                const a = 1 - p.life / p.max;
                if (a <= 0) { fxParts.splice(i, 1); continue; }
                fxCtx.globalCompositeOperation = 'lighter';
                fxCtx.globalAlpha = a;
                fxCtx.fillStyle = p.color;
                fxCtx.beginPath(); fxCtx.arc(p.x, p.y, 1 + a * 1.4, 0, 6.2832); fxCtx.fill();
            } else {
                p.vx *= 0.99; p.vy += 0.26; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
                if (p.life >= p.max || p.y > H + 20) { fxParts.splice(i, 1); continue; }
                fxCtx.globalCompositeOperation = 'source-over';
                fxCtx.globalAlpha = p.life > p.max - 35 ? (p.max - p.life) / 35 : 1;
                fxCtx.save();
                fxCtx.translate(p.x, p.y); fxCtx.rotate(p.rot);
                fxCtx.fillStyle = p.color;
                fxCtx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                fxCtx.restore();
            }
        }
        fxCtx.globalAlpha = 1;
        fxCtx.globalCompositeOperation = 'source-over';
        if (fxParts.length) fxRaf = requestAnimationFrame(fxFrame);
        else { fxCanvas.remove(); fxCanvas = null; fxCtx = null; }
    }
    function confetti(x, y, n) {
        const cnt = reduced ? 30 : (n || 90);
        x = x ?? window.innerWidth / 2; y = y ?? window.innerHeight / 3;
        for (let i = 0; i < cnt; i++) {
            fxParts.push({
                type: 'c', x, y, vx: rnd(-5, 5), vy: rnd(-11, -3), w: rnd(5, 10), h: rnd(3, 7),
                rot: rnd(0, 6.28), vr: rnd(-0.3, 0.3), color: pick(FUN_COLORS), life: 0, max: rnd(120, 190),
            });
        }
        fxStart();
    }
    function fxBurst(x, y) {
        const c1 = pick(FUN_COLORS), c2 = Math.random() < 0.5 ? pick(FUN_COLORS) : c1;
        for (let i = 0; i < 80; i++) {
            const ang = rnd(0, 6.2832), sp = 4.4 * Math.sqrt(Math.random()) + 0.6;
            fxParts.push({ type: 'spark', x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0, max: rnd(55, 100), color: i % 2 ? c1 : c2 });
        }
        fxStart();
    }
    function fxRocket() {
        const W = window.innerWidth, H = window.innerHeight;
        const vy = -Math.sqrt(2 * 0.14 * H * rnd(0.5, 0.78));
        fxParts.push({ type: 'rocket', x: W * rnd(0.15, 0.85), y: H, vx: rnd(-0.8, 0.8), vy, life: 0 });
        fxStart();
    }
    function banner(text) {
        document.getElementById('chmaf-ny-banner')?.remove();
        const b = document.createElement('div');
        b.id = 'chmaf-ny-banner';
        b.textContent = text;
        document.body.appendChild(b);
        setTimeout(() => b.remove(), 9500);
    }
    function fireworks(ms) {
        if (reduced) return;
        const end = Date.now() + (ms || 60000);
        fxRocket();
        const id = setInterval(() => {
            if (Date.now() > end) { clearInterval(id); return; }
            if (!document.hidden) { fxRocket(); if (Math.random() < 0.4) setTimeout(fxRocket, 150); }
        }, 550);
    }
    function celebrate(text, key, val) {
        try { if (key) localStorage.setItem(key, val); } catch {}
        banner(text || 'С Новым годом! 🎉');
        confetti(undefined, undefined, 160);
        fireworks(60000);
    }
    // Салют по расписанию смен (московское время): 31 декабря — перед концом смены в 19:00,
    // 1 января — к началу смены в 12:00 (и в полночь, если кто-то на линии)
    function checkCelebrate() {
        const m = new Date(Date.now() + 3 * 3600e3); // «московские» поля читаем через getUTC*
        const mo = m.getUTCMonth(), d = m.getUTCDate(), h = m.getUTCHours(), mi = m.getUTCMinutes();
        const y = String(mo === 11 ? m.getUTCFullYear() + 1 : m.getUTCFullYear());
        if (mo === 11 && d === 31 && ((h === 18 && mi >= 55) || (h === 19 && mi < 30)) && ls('nyCelebratedEve') !== y)
            celebrate('С наступающим Новым годом! 🎉', 'nyCelebratedEve', y);
        else if (mo === 0 && d === 1 && (h === 0 && mi < 10 || h === 12) && ls('nyCelebrated') !== y)
            celebrate('С Новым годом! 🎉', 'nyCelebrated', y);
    }

    // ── Чип «До Нового года» ────────────────────────────────────────────────
    let chip = null;
    function nyState(now = new Date()) {
        if (now.getMonth() === 0 && now.getDate() <= 15) return { after: true };
        return { after: false, ms: new Date(now.getFullYear() + 1, 0, 1) - now };
    }
    function chipText(s) {
        if (s.after) return '🎉 С Новым годом!';
        const sec = Math.floor(s.ms / 1000), d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600);
        const m = Math.floor(sec % 3600 / 60), ss = sec % 60;
        const t = d > 0 ? `${d} д ${h} ч ${m} мин` : h > 0 ? `${h} ч ${m} мин ${ss} с` : `${m} мин ${ss} с`;
        return `🎄 До Нового года\n${t}`;
    }
    function tickChip() {
        if (!active('count')) { chip?.remove(); chip = null; return; }
        if (!chip || !document.body.contains(chip)) {
            chip = document.createElement('div');
            chip.id = 'chmaf-ny-chip';
            chip.title = 'Клик — конфетти';
            chip.addEventListener('click', () => {
                const r = chip.getBoundingClientRect();
                confetti(r.left + r.width / 2, r.top + r.height, 80);
            });
            document.body.appendChild(chip);
        }
        // Чип стоит в левой колонке, под панелью операторов («Сводка»)
        const box = document.querySelector('.op-st-main-container');
        const br = box ? box.getBoundingClientRect() : null;
        if (br && br.height > 0) {
            chip.style.left = Math.round(br.left) + 'px';
            chip.style.width = Math.round(br.width) + 'px';
            chip.style.top = Math.round(br.bottom + 10) + 'px';
            chip.style.bottom = 'auto';
        } else {
            chip.style.top = 'auto'; chip.style.bottom = '190px';
        }
        const now = new Date(), s = nyState(now);
        const txt = chipText(s);
        if (chip.textContent !== txt) chip.textContent = txt;
        checkCelebrate();
    }
    setInterval(tickChip, 1000);

    // ── Дед Мороз на санях ──────────────────────────────────────────────────
    const deer = (cx, nose) => `<g transform="translate(${cx} 0)"><path d="M-11 34q-5-1-4-5" stroke="#fde68a" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse cx="0" cy="36" rx="11" ry="6" fill="#b45309"/><path d="M-6 41v9M-2 41v8M5 41v9M9 41v8" stroke="#78350f" stroke-width="2" stroke-linecap="round"/><path d="M7 32L13 24" stroke="#b45309" stroke-width="4" stroke-linecap="round"/><circle cx="15" cy="23" r="4.6" fill="#b45309"/><circle cx="19" cy="25" r="1.9" fill="${nose}"/><circle cx="16.5" cy="21.8" r=".8" fill="#1e293b"/><path d="M13 19L11 11M11 14L7 12M13.500 19L16 11M16 14L20 12" stroke="#e7c9a0" stroke-width="1.300" fill="none" stroke-linecap="round"/></g>`;
    const SANTA_SVG = `<svg viewBox="0 0 180 60" width="180" height="60" aria-hidden="true"><g class="ny-sl"><path d="M66 33Q86 29 110 33M110 33Q130 29 150 33" stroke="#fbbf24" stroke-width="1" fill="none"/>${deer(110, '#451a03')}${deer(150, '#ef4444')}<path d="M6 30Q8 46 26 46L58 46Q68 46 68 30L62 33L14 33Z" fill="#dc2626"/><path d="M68 30q4-2 3-7" stroke="#fbbf24" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M2 52Q36 56 70 50q6-2 4-8" stroke="#fbbf24" stroke-width="2.400" fill="none" stroke-linecap="round"/><path d="M20 46v6M50 46v5" stroke="#fbbf24" stroke-width="1.600"/><path d="M10 33q-3-14 10-15q12 1 9 15z" fill="#a16207"/><path d="M16 19q4-5 8 0" fill="#ca8a04"/><path d="M34 33q0-12 9-12q9 0 9 12z" fill="#ef4444"/><circle cx="44" cy="16" r="5" fill="#fde0c8"/><path d="M39 17q5 9 10 0z" fill="#f8fafc"/><path d="M38.500 14.500q6-11 13-2z" fill="#dc2626"/><rect x="38" y="13.500" width="12" height="3" rx="1.500" fill="#f8fafc"/><circle cx="52.500" cy="10" r="2.200" fill="#f8fafc"/><path d="M50 26L66 33" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/></g></svg>`;
    let santaEl = null, santaTimer = 0;
    function santa() {
        if (santaEl || document.hidden || reduced) return;
        const W = window.innerWidth, H = window.innerHeight;
        const el = document.createElement('div');
        el.id = 'chmaf-ny-santa';
        el.title = 'Ho-ho-ho!';
        el.innerHTML = SANTA_SVG;
        const right = Math.random() < 0.5;            // слева направо или справа налево
        const lo = 30, hi = Math.max(lo + 40, H - 100);
        const y0 = rnd(lo, hi);
        let y1 = y0;                                   // 40% — ровный пролёт, иначе по диагонали
        if (Math.random() > 0.4) {
            for (let t = 0; t < 8 && Math.abs(y1 - y0) < H * 0.25; t++) y1 = rnd(lo, hi);
        }
        const x0 = right ? -200 : W + 20, x1 = right ? W + 20 : -200;
        const dx = Math.abs(x1 - x0), dy = y1 - y0;
        const tilt = Math.max(-25, Math.min(25, (right ? 1 : -1) * Math.atan2(dy, dx) * 57.2958));
        const svg = el.firstElementChild;
        if (!right) svg.style.transform = 'scaleX(-1)';
        el.addEventListener('click', () => {
            const r = el.getBoundingClientRect();
            confetti(r.left + r.width / 2, r.top + r.height / 2, 80);
        });
        document.body.appendChild(el);
        santaEl = el;
        const anim = el.animate(
            [{ transform: `translate(${x0}px, ${y0}px) rotate(${tilt}deg)` },
             { transform: `translate(${x1}px, ${y1}px) rotate(${tilt}deg)` }],
            { duration: rnd(14000, 22000), easing: 'linear', fill: 'forwards' });
        anim.onfinish = () => { el.remove(); santaEl = null; };
    }
    function scheduleSanta(first) {
        clearTimeout(santaTimer);
        const delay = first ? rnd(25000, 45000) : rnd(600000, 900000);
        santaTimer = setTimeout(() => { if (active('santa')) santa(); scheduleSanta(false); }, delay);
    }
    scheduleSanta(true);

    // ── Заголовок и иконка вкладки ──────────────────────────────────────────
    const TREE = '🎄 ';
    const FAV = 'data:image/svg+xml,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><text y='52' font-size='52'>🎄</text></svg>");
    function applyTitle() {
        const t = document.title;
        if (active('tab')) { if (!t.startsWith(TREE)) document.title = TREE + t; }
        else if (t.startsWith(TREE)) document.title = t.slice(TREE.length);
    }
    let favLost = false;
    function applyFav() {
        const mine = document.getElementById('chmaf-ny-fav');
        if (active('tab') && !favLost) {
            if (!mine) {
                const l = document.createElement('link');
                l.id = 'chmaf-ny-fav'; l.rel = 'icon'; l.href = FAV;
                document.head.appendChild(l);
            }
        } else mine?.remove();
    }
    try {
        new MutationObserver(applyTitle).observe(document.head, { subtree: true, childList: true, characterData: true });
        // Если сайт сам сменил значок (например, счётчик уведомлений), свой убираем — чтобы не мешать
        new MutationObserver((muts) => {
            for (const m of muts) {
                const nodes = [m.target, ...m.addedNodes];
                if (nodes.some((n) => n.nodeType === 1 && n.tagName === 'LINK' && /icon/.test(n.rel || '') && n.id !== 'chmaf-ny-fav')) {
                    favLost = true; document.getElementById('chmaf-ny-fav')?.remove(); return;
                }
            }
        }).observe(document.head, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] });
    } catch (e) {}

    function funRefresh() {
        favLost = false;
        tickChip();
        applyTitle();
        applyFav();
    }

    function refresh() {
        applyClasses();
        applyGMode();
        ensureGarlandBtn();
        funRefresh();
        decorate();
        applySnow();
        window.dispatchEvent(new CustomEvent('chmaf:ny-applied'));
    }
    window.addEventListener('chmaf:ny-mode', refresh);
    // Сезон может начаться/закончиться без перезагрузки страницы
    setInterval(refresh, 30 * 60 * 1000);

    window.chmafNY = { active, inSeason, refresh, santa, confetti, fireworks, celebrate };
    refresh();
})();
