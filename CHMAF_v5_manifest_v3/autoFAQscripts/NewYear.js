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
    // ── Табло-«флип»: цифры переворачиваются как на старых часах ──────────────
    function flipDigit(initial) {
        const el = document.createElement('span');
        el.className = 'nyfc';
        el.innerHTML = '<i class="h t"><b></b></i><i class="h b"><b></b></i><i class="h lt"><b></b></i><i class="h lb"><b></b></i>';
        const [t, b, lt, lb] = Array.from(el.querySelectorAll('b'));
        let cur = initial, timer = 0;
        const setAll = (v) => { t.textContent = b.textContent = lt.textContent = lb.textContent = v; };
        setAll(initial);
        el.set = (v) => {
            if (v === cur) return;
            clearTimeout(timer);
            if (reduced) { cur = v; setAll(v); return; }
            t.textContent = v; lb.textContent = v;
            b.textContent = cur; lt.textContent = cur;
            el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip');
            cur = v;
            timer = setTimeout(() => { setAll(v); el.classList.remove('flip'); }, 640);
        };
        return el;
    }
    const FLIP_UNITS = [['d', 'дн', 'дни'], ['h', 'ч', 'часы'], ['m', 'мин', 'минуты'], ['s', 'с', 'секунды']];
    // Часы из четырёх групп (дни, часы, минуты, секунды); big — крупные подписи под цифрами
    function makeClock(big) {
        const root = document.createElement('div');
        root.className = 'nyclock' + (big ? ' big' : '');
        const groups = {};
        FLIP_UNITS.forEach(([key, short, long]) => {
            const g = document.createElement('div');
            g.className = 'nyg';
            const cards = document.createElement('div');
            cards.className = 'cards';
            const lab = document.createElement('span');
            lab.className = 'lab';
            lab.textContent = big ? long : short;
            g.append(cards, lab);
            root.append(g);
            groups[key] = { cards, digits: [] };
        });
        root.update = (vals) => {
            FLIP_UNITS.forEach(([key]) => {
                const g = groups[key];
                const str = String(vals[key]).padStart(2, '0');
                if (g.digits.length !== str.length) {
                    g.cards.textContent = '';
                    g.digits = Array.from(str, (ch) => { const d = flipDigit(ch); g.cards.append(d); return d; });
                } else g.digits.forEach((d, n) => d.set(str[n]));
            });
        };
        return root;
    }
    function clockVals(ms) {
        const sec = Math.max(0, Math.floor(ms / 1000));
        return { d: Math.floor(sec / 86400), h: Math.floor(sec % 86400 / 3600), m: Math.floor(sec % 3600 / 60), s: sec % 60 };
    }

    // ── Большое табло по клику ──────────────────────────────────────────────
    let pop = null, popClock = null;
    function closePop() { pop?.remove(); pop = popClock = null; document.removeEventListener('keydown', popKey, true); }
    function popKey(e) { if (e.key === 'Escape') closePop(); }
    function openPop() {
        if (pop) return closePop();
        pop = document.createElement('div');
        pop.id = 'chmaf-ny-pop';
        pop.innerHTML = '<div class="card"><div class="ttl">🎄 До Нового года</div><div class="hint">Клик — закрыть</div></div>';
        popClock = makeClock(true);
        pop.firstChild.insertBefore(popClock, pop.firstChild.lastChild);
        pop.addEventListener('click', closePop);
        document.addEventListener('keydown', popKey, true);
        document.body.appendChild(pop);
        confetti(window.innerWidth / 2, window.innerHeight / 2, 120);
        tickChip();
    }

    function tickChip() {
        if (!active('count')) { chip?.remove(); chip = null; closePop(); return; }
        const now = new Date(), s = nyState(now);
        if (!chip || !document.body.contains(chip)) {
            chip = document.createElement('div');
            chip.id = 'chmaf-ny-chip';
            chip.title = 'Клик — большое табло';
            chip.addEventListener('click', openPop);
            document.body.appendChild(chip);
        }
        if (s.after) {
            if (chip.dataset.m !== 'after') { chip.dataset.m = 'after'; chip.textContent = '🎉 С Новым годом!'; chip.className = 'after'; closePop(); }
        } else {
            if (chip.dataset.m !== 'clock') {
                chip.dataset.m = 'clock'; chip.className = ''; chip.textContent = '';
                const l = document.createElement('span'); l.className = 'l'; l.textContent = '🎄 До НГ';
                chip.append(l, makeClock(false));
            }
            const v = clockVals(s.ms);
            chip.lastChild.update(v);
            popClock?.update(v);
        }
        checkCelebrate();
    }
    setInterval(tickChip, 1000);

    // ── Дед Мороз на санях ──────────────────────────────────────────────────
    const deer = (cx, nose) => `<g transform="translate(${cx} 0)"><path d="M-11 34q-5-1-4-5" stroke="#fde68a" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse cx="0" cy="36" rx="11" ry="6" fill="#b45309"/><path d="M-6 41v9M-2 41v8M5 41v9M9 41v8" stroke="#78350f" stroke-width="2" stroke-linecap="round"/><path d="M7 32L13 24" stroke="#b45309" stroke-width="4" stroke-linecap="round"/><circle cx="15" cy="23" r="4.6" fill="#b45309"/><circle cx="19" cy="25" r="1.9" fill="${nose}"/><circle cx="16.5" cy="21.8" r=".8" fill="#1e293b"/><path d="M13 19L11 11M11 14L7 12M13.500 19L16 11M16 14L20 12" stroke="#e7c9a0" stroke-width="1.300" fill="none" stroke-linecap="round"/></g>`;
    const SANTA_SVG = `<svg viewBox="-220 0 400 60" width="400" height="60" aria-hidden="true"><g class="ny-sl">@@BANNER@@<path d="M66 33Q86 29 110 33M110 33Q130 29 150 33" stroke="#fbbf24" stroke-width="1" fill="none"/>${deer(110, '#451a03')}${deer(150, '#ef4444')}<path d="M6 30Q8 46 26 46L58 46Q68 46 68 30L62 33L14 33Z" fill="#dc2626"/><path d="M68 30q4-2 3-7" stroke="#fbbf24" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M2 52Q36 56 70 50q6-2 4-8" stroke="#fbbf24" stroke-width="2.400" fill="none" stroke-linecap="round"/><path d="M20 46v6M50 46v5" stroke="#fbbf24" stroke-width="1.600"/><rect x="6" y="23" width="15" height="11" rx="1" fill="#2563eb"/><rect x="12.3" y="23" width="2.4" height="11" fill="#fbbf24"/><rect x="6" y="27.62" width="15" height="2.2" fill="#fbbf24"/><rect x="20" y="26" width="13" height="8" rx="1" fill="#16a34a"/><rect x="25.3" y="26" width="2.4" height="8" fill="#f8fafc"/><rect x="20" y="29.36" width="13" height="2.2" fill="#f8fafc"/><rect x="9" y="13" width="12" height="10" rx="1" fill="#f59e0b"/><rect x="13.8" y="13" width="2.4" height="10" fill="#dc2626"/><rect x="9" y="17.2" width="12" height="2.2" fill="#dc2626"/><rect x="22" y="18" width="10" height="8" rx="1" fill="#a855f7"/><rect x="25.8" y="18" width="2.4" height="8" fill="#f8fafc"/><rect x="22" y="21.36" width="10" height="2.2" fill="#f8fafc"/><path d="M15 13q-5-6-7-2.5q1.5 3 7 2.5q5.5.5 7-2.5q-2-3.5-7 2.5z" fill="#dc2626"/><path d="M27 18q-5-6-7-2.5q1.5 3 7 2.5q5.5.5 7-2.5q-2-3.5-7 2.5z" fill="#f8fafc"/><path d="M13.5 23q-5-6-7-2.5q1.5 3 7 2.5q5.5.5 7-2.5q-2-3.5-7 2.5z" fill="#fbbf24"/><path d="M34 33q0-12 9-12q9 0 9 12z" fill="#ef4444"/><circle cx="44" cy="16" r="5" fill="#fde0c8"/><path d="M39 17q5 9 10 0z" fill="#f8fafc"/><path d="M38.500 14.500q6-11 13-2z" fill="#dc2626"/><rect x="38" y="13.500" width="12" height="3" rx="1.500" fill="#f8fafc"/><circle cx="52.500" cy="10" r="2.200" fill="#f8fafc"/><path d="M50 26L66 33" stroke="#ef4444" stroke-width="3" stroke-linecap="round"/></g></svg>`;
    const BANNER_SVG = `<path d="M6 36L-12 26M6 40L-12 44" stroke="#fbbf24" stroke-width="1" fill="none"/><path fill="#c81e1e" stroke="#fbbf24" stroke-width="1.2" stroke-linejoin="round" d="M-12 24C-45 18-75 30-110 24S-170 18-205 24L-205 46C-170 40-140 52-110 46S-45 40-12 46Z"><animate attributeName="d" dur="1.6s" repeatCount="indefinite" values="M-12 24C-45 18-75 30-110 24S-170 18-205 24L-205 46C-170 40-140 52-110 46S-45 40-12 46Z;M-12 24C-45 30-75 18-110 24S-170 30-205 24L-205 46C-170 52-140 40-110 46S-45 52-12 46Z;M-12 24C-45 18-75 30-110 24S-170 18-205 24L-205 46C-170 40-140 52-110 46S-45 40-12 46Z"/></path><g class="ny-bt"><text x="-108" y="39.500" text-anchor="middle" font-family="Segoe UI, system-ui, sans-serif" font-weight="700" font-size="12.5" fill="#fff8dc" textLength="168" lengthAdjust="spacingAndGlyphs">@@TXT@@</text></g>`;
    const santaSvg = () => {
        const d = new Date(), y = d.getFullYear();
        const txt = d.getMonth() === 0 ? `С Новым ${y} годом!` : `С наступающим ${y + 1} годом!`;
        return SANTA_SVG.replace('@@BANNER@@', BANNER_SVG.replace('@@TXT@@', txt));
    };
    let santaEl = null, santaTimer = 0;
    function santa() {
        if (santaEl || document.hidden || reduced) return;
        const W = window.innerWidth, H = window.innerHeight;
        const el = document.createElement('div');
        el.id = 'chmaf-ny-santa';
        el.title = 'Ho-ho-ho!';
        el.innerHTML = santaSvg();
        const right = Math.random() < 0.5;            // слева направо или справа налево
        const lo = 30, hi = Math.max(lo + 40, H - 100);
        const y0 = rnd(lo, hi);
        let y1 = y0;                                   // 40% — ровный пролёт, иначе по диагонали
        if (Math.random() > 0.4) {
            for (let t = 0; t < 8 && Math.abs(y1 - y0) < H * 0.25; t++) y1 = rnd(lo, hi);
        }
        const x0 = right ? -430 : W + 20, x1 = right ? W + 20 : -430;
        const dx = Math.abs(x1 - x0), dy = y1 - y0;
        const tilt = Math.max(-25, Math.min(25, (right ? 1 : -1) * Math.atan2(dy, dx) * 57.2958));
        const svg = el.firstElementChild;
        if (!right) {
            svg.style.transform = 'scaleX(-1)';
            // надпись на баннере не должна читаться зеркально
            svg.querySelector('.ny-bt')?.setAttribute('transform', 'translate(-108 0) scale(-1 1) translate(108 0)');
        }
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

    // ── Бегущий снеговик (с ёлкой или подарком) ─────────────────────────────
    const SM_SVG = (item) => `<svg viewBox="0 0 84 94" width="84" height="94" aria-hidden="true"><ellipse class="sm-sh" cx="40" cy="90" rx="17" ry="3" fill="#000" opacity=".25"/><g class="sm-hop"><g class="sm-tail"><path d="M30 57q-10 1-15 9q-2 4 2 4q3-6 13-8z" fill="#ef4444"/></g><circle cx="38" cy="72" r="15" fill="#f8fafc" stroke="#cbd5e1" stroke-width=".8"/><circle cx="42" cy="47" r="11.5" fill="#f8fafc" stroke="#cbd5e1" stroke-width=".8"/><rect x="34.5" y="30" width="15" height="9" rx="1" fill="#334155"/><rect x="34.5" y="35" width="15" height="2.2" fill="#ef4444"/><rect x="31.5" y="38" width="21" height="3" rx="1.5" fill="#475569"/><circle cx="46" cy="45" r="1.4" fill="#1e293b"/><path d="M52 48l11 2-11 2z" fill="#f97316"/><path d="M33 56q9 4 18 0l-1 5q-8 3-16 0z" fill="#ef4444"/><circle cx="38" cy="70" r="1.1" fill="#1e293b"/><circle cx="38" cy="75" r="1.1" fill="#1e293b"/><path d="M47 66L58 58M44 69L56 60" stroke="#92400e" stroke-width="2" stroke-linecap="round"/>@@ITEM@@</g></svg>`.replace('@@ITEM@@', item);
    const SM_TREE = `<rect x="60" y="50" width="4" height="6" fill="#92400e"/><path d="M62 26L72 40H52Z" fill="#16a34a"/><path d="M62 34L74 48H50Z" fill="#15803d"/><path d="M62 40L76 54H48Z" fill="#166534"/><circle cx="58" cy="44" r="1.4" fill="#ef4444"/><circle cx="66" cy="38" r="1.4" fill="#fbbf24"/><circle cx="62" cy="50" r="1.4" fill="#38bdf8"/><path d="M62 18l1.6 3.4 3.7.5-2.7 2.5.7 3.7-3.3-1.8-3.3 1.8.7-3.7-2.7-2.5 3.7-.5z" fill="#fbbf24"/>`;
    const SM_GIFT = `<rect x="50" y="38" width="26" height="20" rx="2" fill="#dc2626"/><rect x="61" y="38" width="4" height="20" fill="#fbbf24"/><rect x="50" y="46" width="26" height="4" fill="#fbbf24"/><path d="M63 38q-7-9-10-4q2 5 10 4q8 1 10-4q-3-5-10 4z" fill="#fbbf24"/>`;
    let smEl = null, smTimer = 0;
    function snowman(kind) {
        if (smEl || document.hidden || reduced) return;
        const W = window.innerWidth, H = window.innerHeight;
        const el = document.createElement('div');
        el.id = 'chmaf-ny-snowman';
        el.title = 'С Новым годом!';
        el.innerHTML = SM_SVG((kind || pick(['tree', 'gift'])) === 'tree' ? SM_TREE : SM_GIFT);
        const right = Math.random() < 0.5;
        const y = Math.max(40, H - rnd(110, 190));      // бежит по нижней части экрана
        const x0 = right ? -100 : W + 20, x1 = right ? W + 20 : -100;
        if (!right) el.firstElementChild.style.transform = 'scaleX(-1)';
        el.addEventListener('click', () => {
            const r = el.getBoundingClientRect();
            confetti(r.left + r.width / 2, r.top + r.height / 2, 70);
        });
        document.body.appendChild(el);
        smEl = el;
        const anim = el.animate(
            [{ transform: `translate(${x0}px, ${y}px)` }, { transform: `translate(${x1}px, ${y}px)` }],
            { duration: rnd(9000, 13000), easing: 'linear', fill: 'forwards' });
        anim.onfinish = () => { el.remove(); smEl = null; };
    }
    function scheduleSnowman(first) {
        clearTimeout(smTimer);
        const delay = first ? rnd(60000, 90000) : rnd(480000, 720000);
        smTimer = setTimeout(() => { if (active('santa')) snowman(); scheduleSnowman(false); }, delay);
    }
    scheduleSnowman(true);

    // ── Хаотичный снег в панели операторов ──────────────────────────────────
    // Каждая снежинка: своя скорость, размер и качание; общий «ветер» случайно меняет направление
    let opCv = null, opCtx = null, opRaf = 0, opLast = 0, opObs = null, opWind = 0;
    const opFl = [];
    function opSpawn(f, w, h, anywhere) {
        f.r = 0.8 + Math.random() * 2.2;
        f.vy = 0.12 + Math.random() * 0.4 + f.r * 0.06;
        f.bx = (Math.random() - 0.5) * 0.5;
        f.amp = 0.05 + Math.random() * 0.25;
        f.fq = 0.0006 + Math.random() * 0.0022;
        f.ph = Math.random() * 6.28;
        f.a = 0.35 + Math.random() * 0.55;
        f.x = Math.random() * w;
        f.y = anywhere ? Math.random() * h : -4 - Math.random() * 20;
        if (!anywhere && Math.abs(opWind) > 0.12 && Math.random() < 0.4) { // при сильном ветре часть летит сбоку
            f.x = opWind > 0 ? -4 : w + 4; f.y = Math.random() * h * 0.7;
        }
        return f;
    }
    function opSnowStop() {
        cancelAnimationFrame(opRaf); opRaf = 0;
        opObs?.disconnect(); opObs = null;
        opCv?.remove(); opCv = opCtx = null; opFl.length = 0;
    }
    function opTick(now) {
        const box = document.querySelector('.op-st-main-container');
        if (!opCv || !box || !active('ops')) { opSnowStop(); return; }
        if (!box.contains(opCv)) box.appendChild(opCv);
        const dt = Math.min(now - opLast, 50); opLast = now;
        const w = box.clientWidth, h = box.clientHeight;
        if (!w || !h) { opRaf = requestAnimationFrame(opTick); return; }
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (opCv.width !== Math.round(w * dpr) || opCv.height !== Math.round(h * dpr)) {
            opCv.width = Math.round(w * dpr); opCv.height = Math.round(h * dpr);
        }
        opCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        opCtx.clearRect(0, 0, w, h);
        const want = Math.max(14, Math.round(w * h / 1500));
        while (opFl.length < want) opFl.push(opSpawn({}, w, h, true));
        opFl.length = Math.min(opFl.length, want);
        // ветер: случайное блуждание с возвратом к нулю
        opWind += (Math.random() - 0.5) * 0.0035 * dt - opWind * 0.0004 * dt;
        opWind = Math.max(-0.4, Math.min(0.4, opWind));
        opCtx.shadowColor = 'rgba(186, 230, 253, .9)';
        opCtx.shadowBlur = 4;
        opCtx.fillStyle = '#fff';
        for (const f of opFl) {
            f.ph += dt * f.fq * 6.28;
            f.bx += (Math.random() - 0.5) * 0.004 * dt;
            f.bx = Math.max(-0.4, Math.min(0.4, f.bx));
            const vx = f.bx + Math.sin(f.ph) * f.amp + opWind * (1.4 - f.r * 0.25);
            f.x += vx * dt / 16; f.y += f.vy * dt / 16;
            if (f.y > h + 6 || f.x < -8 || f.x > w + 8) { opSpawn(f, w, h, false); continue; }
            opCtx.globalAlpha = f.a;
            opCtx.beginPath(); opCtx.arc(f.x, f.y, f.r, 0, 6.2832); opCtx.fill();
        }
        opCtx.globalAlpha = 1; opCtx.shadowBlur = 0;
        opRaf = requestAnimationFrame(opTick);
    }
    function opSnowEnsure() {
        const box = document.querySelector('.op-st-main-container');
        if (!box || !active('ops') || reduced) { if (opCv) opSnowStop(); return; }
        if (opCv && box.contains(opCv)) return;
        if (opCv) opSnowStop();
        opCv = document.createElement('canvas');
        opCv.className = 'ny-opsnow';
        opCtx = opCv.getContext('2d');
        box.appendChild(opCv);
        // виджет операторов перерисовывает содержимое через innerHTML — возвращаем холст на место сразу
        opObs = new MutationObserver(() => { if (opCv && !box.contains(opCv)) box.appendChild(opCv); });
        opObs.observe(box, { childList: true });
        opLast = performance.now();
        opRaf = requestAnimationFrame(opTick);
    }
    setInterval(opSnowEnsure, 2000);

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
        opSnowEnsure();
        decorate();
        applySnow();
        window.dispatchEvent(new CustomEvent('chmaf:ny-applied'));
    }
    window.addEventListener('chmaf:ny-mode', refresh);
    // Сезон может начаться/закончиться без перезагрузки страницы
    setInterval(refresh, 30 * 60 * 1000);

    window.chmafNY = { active, inSeason, refresh, santa, snowman, confetti, fireworks, celebrate };
    refresh();
})();
