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
//   nySanta — сани Деда Мороза: пролетают раз в 10–15 минут
//   nySnowman — бегущий снеговик: раз в 8–12 минут
//   nyFight — битва снеговиков: раз в 20–30 минут, последние снежки летят в экран (Esc — прекратить)
//   nyTab   — 🎄 в заголовке и значке вкладки
// Режим гирлянды (nyGarlandMode) переключается шнурком с шариком по центру гирлянды
// Главный переключатель nyMaster; nyAuto = 1 — только 1 декабря – 15 января.
// Другие модули спрашивают: window.chmafNY.active('panel')
// ============================================================
(function () {
    'use strict';
    if (window.chmafNY) return;

    const KEYS = { ops: 'nyOps', garland: 'nyGarland', win: 'nyWin', menu: 'nyMenu', panel: 'nyPanel', set: 'nySet', snow: 'nySnow', count: 'nyCount', santa: 'nySanta', snowman: 'nySnowman', fight: 'nyFight', tab: 'nyTab' };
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
    const SANTA_DEFS = `<defs>
        <linearGradient id="htRed" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ef3b36"/><stop offset=".6" stop-color="#cc1717"/><stop offset="1" stop-color="#8e0d0d"/></linearGradient><linearGradient id="htRed2" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#ff5148"/><stop offset="1" stop-color="#c21313"/></linearGradient><linearGradient id="htGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b8"/><stop offset=".55" stop-color="#f5c84c"/><stop offset="1" stop-color="#d59a1c"/></linearGradient><radialGradient id="htFur" cx=".4" cy=".25" r=".9"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f1f6fc"/><stop offset="1" stop-color="#bccde1"/></radialGradient>
        <linearGradient id="stCoat" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5a55"/><stop offset=".55" stop-color="#dc2626"/><stop offset="1" stop-color="#991b1b"/></linearGradient>
        <linearGradient id="stSled" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e23b3b"/><stop offset="1" stop-color="#8f1414"/></linearGradient>
        <linearGradient id="stGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe89a"/><stop offset=".5" stop-color="#fbbf24"/><stop offset="1" stop-color="#c77f0a"/></linearGradient>
        <radialGradient id="stSkin" cx=".45" cy=".35" r=".8"><stop offset="0" stop-color="#ffe4cf"/><stop offset="1" stop-color="#f2b48d"/></radialGradient>
        <linearGradient id="stBeard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#cfdded"/></linearGradient>
        <radialGradient id="stSack" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="#b9824e"/><stop offset="1" stop-color="#6b4220"/></radialGradient>
        <linearGradient id="stDeer" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c98d57"/><stop offset="1" stop-color="#84501f"/></linearGradient>
        <linearGradient id="stDeerFar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a06c3e"/><stop offset="1" stop-color="#5f3815"/></linearGradient>
        <radialGradient id="stGlow"><stop offset="0" stop-color="#ff6b6b" stop-opacity=".9"/><stop offset="1" stop-color="#ff2d2d" stop-opacity="0"/></radialGradient>
    </defs>`;

    /** Олень головой вправо; (0, 0) — середина туловища. n — номер, чтобы бежали не в ногу. */
    function deer(x, y, n, far, red) {
        const coat = far ? 'url(#stDeerFar)' : 'url(#stDeer)', leg = far ? '#6a4119' : '#8f5a28', horn = far ? '#c2a67c' : '#ecd3a4';
        const legs = (px, cls) => `<g class="dl ${cls}" style="transform-origin:${px}px 6px"><path d="M${px} 5 ${px + 2} 17 ${px - 1} 28" stroke="${leg}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M${px - 1} 27.500v3.500h3.500" stroke="#2b1a0c" stroke-width="3.400" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
        return `<g transform="translate(${x} ${y})"><g class="ny-dr" style="--d:-${(n * 0.17).toFixed(2)}s">
            ${legs(-11, 'b')}${legs(12, 'a')}
            <path d="M-18-5q-7-3-8 2 3 3 8 2z" fill="#fff"/>
            <path d="M-19-1q0-9 12-9.500 9 .5 16-1.500Q15-15 20-27l9 5Q25-9 21 0q-3 8-12 9-8-2-17 0-11 0-11-10z" fill="${coat}"/><path d="M-13 7q10-3 21 1.500-8 2-14 .5-5 0-7-2z" fill="#f3dcc0" opacity=".75"/>
            ${legs(-14, 'a')}${legs(9, 'b')}
            <path d="M22-34Q17-41 20-50M19.500-43l-6-4M27-35q-1-8 5-14M28.500-43l-3.500-6M31-47.500l5-1" stroke="${horn}" stroke-width="2.200" fill="none" stroke-linecap="round"/>
            <path d="M19-31q-7-3-8 1 4 4 9 2z" fill="${coat}"/><path d="M19-27q1-9 10-8.500 6 1 11 6 4 3 2 6-3 3-9 2-6 3-10 1z" fill="${coat}"/><path d="M34-30.500q5 .5 7.500 3.500 1.500 3-1.500 4-5 1-8-1.500 0-4 2-6z" fill="#f3dcc0" opacity=".85"/>
            <circle cx="29.500" cy="-30.500" r="1.700" fill="#1c1208"/><circle cx="30.100" cy="-31.100" r=".55" fill="#fff"/><path d="M36-24.300q2.500 1 4.200-.8" stroke="#5b3310" stroke-width=".9" fill="none" stroke-linecap="round"/>
            ${red ? '<circle class="ny-glow" cx="42.500" cy="-28.500" r="11" fill="url(#stGlow)"/><circle cx="42.500" cy="-28.500" r="3.500" fill="#ff2d2d"/><circle cx="41.500" cy="-29.700" r="1.100" fill="#fff" opacity=".85"/>' : '<ellipse cx="42" cy="-28" rx="2.300" ry="1.900" fill="#1c1208"/>'}
            <path d="M17-21.500 27.500-15.500" stroke="#dc2626" stroke-width="4.600" stroke-linecap="round"/><path d="M17-21.500 27.500-15.500" stroke="#fde68a" stroke-width="1" stroke-dasharray="1.500 2.500"/><circle cx="25" cy="-12.500" r="2.500" fill="url(#stGold)"/>
            <path d="M-1-10.500Q2 0-1 8.500" stroke="#dc2626" stroke-width="4" fill="none"/><circle cx=".5" cy="-3" r="1.500" fill="url(#stGold)"/><circle cx=".3" cy="3" r="1.500" fill="url(#stGold)"/>
        </g></g>`;
    }

    const SANTA_CANE = (x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r})" fill="none" stroke-linecap="round"><path d="M0 14V-6a5 5 0 0 1 10 0v2" stroke="#fff" stroke-width="4"/><path d="M0 14V-6a5 5 0 0 1 10 0v2" stroke="#ef4444" stroke-width="4" stroke-dasharray="3 4.500" stroke-linecap="butt"/></g>`;
    // Бархатный колпак с золотыми звёздами, месяцами и завитками; кончик покачивается отдельно.
    // Такая же шапка, но с узором покрупнее, лежит на кнопке меню: --ny-hat в newyear.css
    const SANTA_HAT = `<g transform="translate(95 -5.5) scale(-.4 .4)"><path d="M12 76Q17 46 34 31Q58 25 80 33L100 76Z" fill="url(#htRed)"/><path d="M33 33Q56 44 82 37L84 42Q56 50 30 38Z" fill="#5f0b0b" opacity=".45"/><g fill="url(#htGold)"><path d="M28.0 51.1L30.2 54.6L34.3 54.2L31.7 57.4L33.3 61.2L29.5 59.7L26.4 62.4L26.6 58.3L23.1 56.2L27.1 55.1ZM54.0 50.1L55.2 54.7L59.9 55.8L55.8 58.4L56.3 63.2L52.6 60.1L48.1 62.0L49.9 57.5L46.7 53.9L51.5 54.2ZM76.3 50.5L78.5 54.5L82.9 54.4L79.9 57.6L81.3 61.8L77.3 59.9L73.8 62.6L74.3 58.2L70.6 55.6L75.0 54.8ZM42.6 62.7L43.1 64.9L45.4 65.5L43.4 66.7L43.5 69.1L41.7 67.5L39.6 68.4L40.5 66.2L39.0 64.4L41.3 64.6ZM66.0 64.0L66.8 65.9L68.9 66.1L67.3 67.4L67.8 69.4L66.0 68.3L64.2 69.4L64.7 67.4L63.1 66.1L65.2 65.9ZM90.7 64.5L91.2 66.9L93.6 67.6L91.4 68.8L91.5 71.3L89.7 69.6L87.3 70.4L88.4 68.2L86.9 66.2L89.3 66.5ZM36.3 39.4L37.1 41.8L39.5 42.2L37.5 43.6L37.9 46.1L35.9 44.6L33.6 45.7L34.4 43.4L32.7 41.6L35.2 41.6ZM67.5 41.6L68.7 43.6L71.1 43.5L69.5 45.3L70.4 47.4L68.2 46.5L66.4 48.0L66.6 45.7L64.7 44.4L66.9 43.9ZM20.0 63.2L20.7 65.0L22.7 65.1L21.2 66.4L21.6 68.3L20.0 67.3L18.4 68.3L18.8 66.4L17.3 65.1L19.3 65.0Z"/><path transform="translate(41 51) rotate(20)" d="M2.0-5.6A5.6 5.6 0 1 0 2.0 5.6 7.3 7.3 0 0 1 2.0-5.6Z"/><path transform="translate(66 55) rotate(-25)" d="M1.6-4.6A4.6 4.6 0 1 0 1.6 4.6 6.0 6.0 0 0 1 1.6-4.6Z"/></g><path transform="translate(88 62) scale(0.7)" d="M0 0q2-1 2 1t-3 2-3.5-3.5 5-4.5 6 1.5-3.5 7-7 5" fill="none" stroke="url(#htGold)" stroke-width="1.3" stroke-linecap="round"/><path transform="translate(25 46) scale(0.0001)" d="M0 0q2-1 2 1t-3 2-3.5-3.5 5-4.5 6 1.5-3.5 7-7 5" fill="none" stroke="url(#htGold)" stroke-width="1.3" stroke-linecap="round"/><path d="M37 51h.01M47 60h.01M60 48h.01M70 53h.01M84 55h.01M52 66h.01M33 67h.01M74 69h.01M58 42h.01M27 51h.01" stroke="#f3cf6a" stroke-width="1.6" stroke-linecap="round"/><g class="ny-tip"><path d="M27 38Q34 25 58 14Q76 5 86 2Q93 2 98 13L110 39Q88 36 64 38Q44 41 27 38Z" fill="url(#htRed2)"/><path d="M36 30Q58 17 84 7" stroke="#ff8d85" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".55"/><g fill="url(#htGold)"><path d="M52.9 20.9L53.7 24.4L57.1 25.3L54.1 27.1L54.3 30.7L51.6 28.3L48.3 29.6L49.7 26.3L47.4 23.6L51.0 23.9ZM73.8 14.3L76.3 18.2L81.0 17.8L78.0 21.4L79.9 25.7L75.5 24.0L72.0 27.1L72.3 22.4L68.3 20.1L72.8 18.9ZM94.6 25.0L95.3 27.7L97.9 28.3L95.6 29.8L95.9 32.5L93.7 30.8L91.2 31.9L92.2 29.3L90.4 27.2L93.2 27.4ZM63.0 15.2L63.7 17.0L65.7 17.1L64.2 18.4L64.6 20.3L63.0 19.3L61.4 20.3L61.8 18.4L60.3 17.1L62.3 17.0ZM88.3 8.0L88.9 10.0L90.9 10.3L89.2 11.5L89.5 13.6L87.9 12.3L86.0 13.3L86.7 11.3L85.2 9.8L87.3 9.8Z"/><path transform="translate(64 27) rotate(15)" d="M1.8-5A5 5 0 1 0 1.8 5 6.5 6.5 0 0 1 1.8-5Z"/><path transform="translate(87 26) rotate(-20)" d="M1.5-4.2A4.2 4.2 0 1 0 1.5 4.2 5.5 5.5 0 0 1 1.5-4.2Z"/></g><path d="M44 29h.01M58 31h.01M69 13h.01M82 14h.01M80 31h.01M98 22h.01M70 30h.01" stroke="#f3cf6a" stroke-width="1.6" stroke-linecap="round"/><g fill="url(#htFur)"><circle cx="116.5" cy="41.0" r="4.2"/><circle cx="114.6" cy="45.6" r="4.2"/><circle cx="110.0" cy="47.5" r="4.2"/><circle cx="105.4" cy="45.6" r="4.2"/><circle cx="103.5" cy="41.0" r="4.2"/><circle cx="105.4" cy="36.4" r="4.2"/><circle cx="110.0" cy="34.5" r="4.2"/><circle cx="114.6" cy="36.4" r="4.2"/><circle cx="110" cy="41" r="8"/></g><circle cx="107" cy="37.5" r="3.2" fill="#fff" opacity=".9"/></g><path d="M8 71q-5 2-5 7t4 7q0 5 6 5 4 4 9 1 5 4 11 1 6 3 12 0 6 3 12 0 6 3 12 0 6 2 11-1 6 2 10-2 6 1 8-4 5-2 4-7 3-6-3-9-2-5-7-4-5-4-10-1-6-3-11 0-6-3-12 0-6-3-12 0-6-3-11 0-6-3-11 0-6-2-10 1-5-1-7 6z" fill="url(#htFur)"/><path d="M12 77q12 4 24 1M44 82q14 3 26-1M76 77q12 3 22-1M22 85q8 2 14 0" stroke="#b9cbe0" stroke-width="1.3" fill="none" stroke-linecap="round" opacity=".75"/></g>`;
    const SANTA_MAN = `<g transform="translate(2 -11)"><g class="ny-man">
        <path d="M50 88Q46 56 62 51h22q15 6 13 37z" fill="url(#stCoat)"/><path d="M69 58h8v30h-8z" fill="#fff"/><path d="M48 77q25 7 49 0v6.500q-24 7-49.500 0z" fill="#1f2937"/><rect x="66" y="76.500" width="14" height="9.500" rx="2" fill="none" stroke="url(#stGold)" stroke-width="2.600"/>
        <circle cx="73" cy="36" r="15.500" fill="url(#stSkin)"/>
        <ellipse cx="63.500" cy="40" rx="4" ry="2.700" fill="#fb7185" opacity=".7"/><ellipse cx="83" cy="40" rx="4" ry="2.700" fill="#fb7185" opacity=".7"/>
        <path d="M57 39q-3 19 6 26 5 5 10.500 6 6-1 11-6 8-8 5-26-3 5-7 5-9-4-18 0-4 0-7.500-5z" fill="url(#stBeard)"/><path d="M63 55q2 6 6 8M73 57v9M83 55q-2 6-6 8" stroke="#a9bfd8" stroke-width="1.100" fill="none" stroke-linecap="round" opacity=".8"/>
        <path d="M66 47.500q7.500 11 15 0-7.500 2.500-15 0z" fill="#8b1e1e"/><path d="M68.500 50.800q5 4 10 0-5-1.200-10 0z" fill="#ff8a8a"/>
        <path d="M73.500 43.500q-7-3-12 3 6 3.500 12-.3 6 3.800 12 .3-5-6-12-3z" fill="#fff" stroke="#c3d4e6" stroke-width=".7"/>
        <circle cx="73.500" cy="41" r="3.500" fill="#f29b7a"/><circle cx="72.600" cy="40" r="1.100" fill="#fff" opacity=".6"/>
        <g class="ny-eyes"><ellipse cx="67" cy="34.500" rx="1.900" ry="2.500" fill="#1c2a44"/><ellipse cx="80" cy="34.500" rx="1.900" ry="2.500" fill="#1c2a44"/><circle cx="67.700" cy="33.600" r=".7" fill="#fff"/><circle cx="80.700" cy="33.600" r=".7" fill="#fff"/></g>
        <path d="M63 30.500q3.500-3 7-.8M77 29.700q3.500-2.200 7 .8" stroke="#fff" stroke-width="2.600" fill="none" stroke-linecap="round"/>
        ${SANTA_HAT}
        <g class="ny-wave"><g transform="translate(146 0) scale(-1 1)"><path d="M55 60Q43 52 38 36" stroke="url(#stCoat)" stroke-width="11.500" fill="none" stroke-linecap="round"/><path d="M32.500 34.500 43 31.500" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M32 29q-3-9 1.500-13.500 5-2.500 8 1.500 2 5 .3 10.500zM41 23q5-4 6 0-.5 4-6 5.500z" fill="#16803c"/></g></g>
    </g></g>`;
    const SANTA_SLEIGH = `
        <path d="M-2 121h128q24 0 22-23-2-10-11-7" stroke="url(#stGold)" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M-2 121q-11-1-10-9" stroke="url(#stGold)" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M24 104v16M62 107v13M100 104v16" stroke="url(#stGold)" stroke-width="4.500"/>
        <path d="M4 56Q2 34 20 30l4-5q4-3 8 0l3 5q16 5 15 27l-6 24H8z" fill="url(#stSack)"/><path d="M19 32q9 4 18 0" stroke="#fbbf24" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M13 48q-3 14 1 26M41 46q3 12-1 24" stroke="#4a2c12" stroke-width="1.300" fill="none" opacity=".55"/>
        @@STUFF@@@@MAN@@
        <path d="M-10 54q-9-7-2-13 8-3 10 5 2 18 16 20h72q17 0 25-15 4-9 13-7 8 4 3 12-4 6-6 16-5 32-34 33H26Q-6 104-10 54z" fill="url(#stSled)"/>
        <path d="M-10 54q-9-7-2-13 8-3 10 5 2 18 16 20h72q17 0 25-15 4-9 13-7 8 4 3 12" stroke="url(#stGold)" stroke-width="3.600" fill="none" stroke-linecap="round"/><path d="M-4 78Q8 98 28 98h60q22-1 27-23" stroke="#fbbf24" stroke-width="1.600" fill="none" opacity=".85"/>
        <path d="M30 84q8-11 16-2t-6 9q-5-3 0-6M94 84q-8-11-16-2t6 9q5-3 0-6" stroke="url(#stGold)" stroke-width="2.200" fill="none" stroke-linecap="round"/><path d="M62 74l2.300 5.500 5.700.7-4.200 4 1 5.800-4.800-3-4.800 3 1-5.800-4.200-4 5.700-.7z" fill="url(#stGold)"/>
        <path d="M-1 63q8 7 16 5 6 3 14 0 8 3 16 0 9 3 18 0 8 3 17 0 9 2 15-2 8-4 13-11" stroke="#fff" stroke-width="4.500" fill="none" stroke-linecap="round" opacity=".95"/>`;
    // Номера: задние пары рисуются раньше передних, дальний олень в паре чуть выше и темнее
    const SANTA_TEAM = [[186, 73, 1, true], [180, 82, 2], [254, 71, 3, true], [248, 80, 4], [322, 69, 5, true], [316, 78, 6], [388, 74, 7, false, true]];
    const SANTA_VIEW = { x: -256, y: -10, w: 700, h: 146 };
    const BANNER_SVG = `<g transform="translate(4 42) scale(1.22)"><path d="M-6 32L-12 26M-6 38L-12 44" stroke="#fbbf24" stroke-width="1" fill="none"/><path fill="#c81e1e" stroke="#fbbf24" stroke-width="1.2" stroke-linejoin="round" d="M-12 24C-45 18-75 30-110 24S-170 18-205 24L-205 46C-170 40-140 52-110 46S-45 40-12 46Z"><animate attributeName="d" dur="1.6s" repeatCount="indefinite" values="M-12 24C-45 18-75 30-110 24S-170 18-205 24L-205 46C-170 40-140 52-110 46S-45 40-12 46Z;M-12 24C-45 30-75 18-110 24S-170 30-205 24L-205 46C-170 52-140 40-110 46S-45 52-12 46Z;M-12 24C-45 18-75 30-110 24S-170 18-205 24L-205 46C-170 40-140 52-110 46S-45 40-12 46Z"/></path><g class="ny-bt"><text x="-108" y="39.5" text-anchor="middle" font-family="Segoe UI, system-ui, sans-serif" font-weight="700" font-size="12.5" fill="#fff8dc" textLength="168" lengthAdjust="spacingAndGlyphs">@@TXT@@</text></g></g>`;
    function santaSvg(width) {
        const d = new Date(), y = d.getFullYear();
        const txt = d.getMonth() === 0 ? `С Новым ${y} годом!` : `С наступающим ${y + 1} годом!`;
        const stuff = `${SANTA_CANE(9, 34, -18)}${smGift(24, 14, 21, 19, '#2563eb', '#fde68a')}${smGift(4, 44, 22, 21, '#9333ea', '#fff')}${smGift(29, 40, 24, 26, '#16a34a', '#fbbf24')}`;
        const v = SANTA_VIEW;
        // Искры за полозьями: звёздная пыль
        const dust = Array.from({ length: 12 }, (_, i) => `<g class="ny-dust" style="--d:-${(i * 0.19).toFixed(2)}s">${smStar(-14 - (i * 37) % 120, 112 + (i * 23) % 20, 2 + i % 3)}</g>`).join('');
        return `<svg viewBox="${v.x} ${v.y} ${v.w} ${v.h}" width="${width}" height="${Math.round(width * v.h / v.w)}" aria-hidden="true">${SANTA_DEFS}${dust}
            <g class="ny-team"><path d="M112 74Q150 62 184 72T252 70T320 68T392 62" stroke="#7f1d1d" stroke-width="2" fill="none"/>${SANTA_TEAM.map((a) => deer(...a)).join('')}<path d="M112 75Q148 88 180 80T248 78T316 76T388 72" stroke="#b91c1c" stroke-width="2.200" fill="none"/></g>
            <g class="ny-sl">${BANNER_SVG.replace('@@TXT@@', txt)}${SANTA_SLEIGH.replace('@@STUFF@@', stuff).replace('@@MAN@@', SANTA_MAN)}</g></svg>`;
    }
    let santaEl = null, santaTimer = 0;
    function santa() {
        if (santaEl || document.hidden || reduced) return;
        const W = window.innerWidth, H = window.innerHeight;
        const width = Math.round(Math.min(660, Math.max(420, W * 0.48))), height = Math.round(width * SANTA_VIEW.h / SANTA_VIEW.w);
        const el = document.createElement('div');
        el.id = 'chmaf-ny-santa';
        el.title = 'Ho-ho-ho!';
        el.innerHTML = santaSvg(width);
        const right = Math.random() < 0.5;            // слева направо или справа налево
        const x0 = right ? -width - 30 : W + 30, x1 = right ? W + 30 : -width - 30;
        const dx = Math.abs(x1 - x0);
        const lo = 40, hi = Math.max(lo + 40, H - height - 60);
        const y0 = rnd(lo, hi);
        // 40% — ровный пролёт, иначе по диагонали, но полого: упряжка длинная и на крутом курсе встаёт дыбом
        const slope = Math.random() > 0.4 ? rnd(0.1, 0.2) * (y0 > (lo + hi) / 2 ? -1 : 1) : 0;
        const y1 = Math.max(lo, Math.min(hi, y0 + slope * dx));
        const tilt = (right ? 1 : -1) * Math.atan2(y1 - y0, dx) * 57.2958;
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
            { duration: rnd(16000, 23000), easing: 'linear', fill: 'forwards' });
        anim.onfinish = () => { el.remove(); if (santaEl === el) santaEl = null; };
    }
    function scheduleSanta(first) {
        clearTimeout(santaTimer);
        const delay = first ? rnd(25000, 45000) : rnd(600000, 900000);
        santaTimer = setTimeout(() => { if (active('santa')) santa(); scheduleSanta(false); }, delay);
    }
    scheduleSanta(true);

    // ── Снеговик ────────────────────────────────────────────────────────────
    // Один рисунок для пробежки и битвы. Сбоку — .sm-side, лицом к пользователю — .sm-front.
    // Цвет шарфа и ленты шляпы — переменная --sc. Опорная точка по горизонтали: x = 66.
    const SM_DEFS = `<defs>
        <radialGradient id="smSnow" cx=".36" cy=".28" r=".85"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#eaf2fb"/><stop offset="1" stop-color="#a9c0dc"/></radialGradient>
        <linearGradient id="smHat" x1="0" x2="1"><stop offset="0" stop-color="#4b5b74"/><stop offset=".45" stop-color="#27344a"/><stop offset="1" stop-color="#0f172a"/></linearGradient>
        <linearGradient id="smNose" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffb25e"/><stop offset="1" stop-color="#e8590c"/></linearGradient>
        <linearGradient id="smFir" x1="0" x2="1"><stop offset="0" stop-color="#34c76a"/><stop offset="1" stop-color="#0f6b35"/></linearGradient>
        <linearGradient id="smBoot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d99ab"/><stop offset="1" stop-color="#4b5768"/></linearGradient>
    </defs>`;
    const smStar = (x, y, r) => `<path d="${Array.from({ length: 10 }, (_, i) => {
        const a = -Math.PI / 2 + i * Math.PI / 5, k = i % 2 ? r * 0.45 : r;
        return `${i ? 'L' : 'M'}${(x + Math.cos(a) * k).toFixed(1)} ${(y + Math.sin(a) * k).toFixed(1)}`;
    }).join('')}Z" fill="#ffd84d" stroke="#f59e0b" stroke-width=".6"/>`;
    const smGift = (x, y, w, h, box, tape) => `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${box}"/><path d="M${x + w * 0.62} ${y}h${w * 0.38 - 2}a2 2 0 0 1 2 2v${h - 4}a2 2 0 0 1-2 2h-${w * 0.38 - 2}z" fill="#000" opacity=".16"/><rect x="${x - 1}" y="${y}" width="${w + 2}" height="${h * 0.24}" rx="1.4" fill="${box}"/><rect x="${x - 1}" y="${y}" width="${w + 2}" height="${h * 0.24}" rx="1.4" fill="#fff" opacity=".2"/><rect x="${x + w / 2 - 2}" y="${y}" width="4" height="${h}" fill="${tape}"/><path d="M${x + w / 2} ${y}c-3-8-11-8-10-3c.6 3 6 3.500 10 3c4 .5 9.400 0 10-3c1-5-7-5-10 3z" fill="${tape}" stroke="#000" stroke-opacity=".15" stroke-width=".6"/></g>`;
    const smFir = (x, y, k = 1) => `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-3" y="-7" width="6" height="19" rx="1.500" fill="#7c4a24"/>
        <path d="M0-34 24-5q-6 3.500-12 1.200Q6 1 0-2q-6 3-12-1.800Q-18-1.500-24-5z" fill="url(#smFir)"/><path d="M0-46 19-20q-5 3-9.500.8Q5-15.500 0-18q-5 2.500-9.500-1.200Q-14-17-19-20z" fill="url(#smFir)"/><path d="M0-58 14-34q-3.500 2.600-7 .6Q3.500-30.500 0-32.500q-3.500 2-7-.9Q-10.500-31.400-14-34z" fill="url(#smFir)"/>
        <path d="M-14-34q3.500 2.600 7 .6l2-3.400zM19-20q-5 3-9.500.8l-1-4.200zM-24-5q6 3.500 12 1.200l1-4.400z" fill="#fff" opacity=".9"/>
        <path d="M-9-38Q2-30 11-37M-14-25Q0-14 15-24M-18-10Q0 2 19-10" stroke="#fde68a" stroke-width="1.100" fill="none" opacity=".9"/>
        <g class="sm-lights"><circle cx="-5" cy="-35" r="2" fill="#f43f5e"/><circle cx="6" cy="-27" r="2.200" fill="#38bdf8"/><circle cx="-8" cy="-21" r="2.200" fill="#fbbf24"/><circle cx="11" cy="-13" r="2.400" fill="#f43f5e"/><circle cx="-1" cy="-10" r="2.300" fill="#c084fc"/><circle cx="-14" cy="-8" r="2.300" fill="#38bdf8"/></g>
        <g class="sm-star">${smStar(0, -60, 6.5)}</g></g>`;
    const SM_MITT = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-6" y="-4.500" width="4" height="9" rx="1.500" fill="#fff"/><path d="M-3-4.500h5a4.500 4.500 0 0 1 0 9h-5zM-1-4q1-4 4-3.500t1.500 4z" fill="var(--sc)" stroke="#000" stroke-opacity=".15" stroke-width=".6"/></g>`;
    const SM_SLED = `<g class="sm-sled"><ellipse cx="-86" cy="143" rx="58" ry="4" fill="#000" opacity=".22"/><path d="M-20 116Q4 106 27 86" stroke="#d6a75a" stroke-width="1.600" fill="none"/>
        ${smFir(-112, 106, 1.05)}${smGift(-104, 80, 34, 34, '#dc2626', '#fbbf24')}${smGift(-68, 90, 27, 24, '#2563eb', '#e0f2fe')}${smGift(-93, 58, 23, 21, '#9333ea', '#fde68a')}${smGift(-64, 71, 19, 18, '#16a34a', '#fff')}
        <path d="M-134 113h98q10 0 14-9" stroke="#92400e" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M-134 111h98" stroke="#d08a4a" stroke-width="2" stroke-linecap="round"/>
        <path d="M-118 117v18M-52 117v18" stroke="#b45309" stroke-width="4"/><path d="M-140 138h112q17 0 15-18-1-8-9-6" stroke="#fbbf24" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M-138 136.800h108" stroke="#fff3c4" stroke-width="1.100" stroke-linecap="round"/></g>`;
    function smArt({ tree = false, gift = false, sled = false } = {}) {
        return `<svg viewBox="${sled ? '-150 0 300 150' : '0 0 150 150'}" width="${sled ? 280 : 140}" height="140" aria-hidden="true">${SM_DEFS}
        <ellipse class="sm-sh" cx="66" cy="144" rx="30" ry="4" fill="#000" opacity=".25"/>${sled ? SM_SLED : ''}
        <g class="sm-hop">
            <g class="sm-leg a"><path d="M49 124h12v11q9 0 9 5 0 3-3 3H51q-3 0-3-4z" fill="url(#smBoot)"/><rect x="47.500" y="123" width="14.500" height="4" rx="2" fill="#fff"/></g>
            <g class="sm-leg b"><path d="M70 124h12v11q9 0 9 5 0 3-3 3H72q-3 0-3-4z" fill="url(#smBoot)"/><rect x="68.500" y="123" width="14.500" height="4" rx="2" fill="#fff"/></g>
            <g class="sm-tail sm-side"><path d="M52 60Q38 58 27 66q-5 4-10 2 0 8 9 8 8 0 15-6 6-4 13-3z" fill="var(--sc)"/><path d="M52 62Q40 64 32 74q-4 5-9 5 2 7 9 5 7-3 11-9 5-6 11-6z" fill="var(--sc)"/><path d="M52 62Q40 64 32 74q-4 5-9 5 2 7 9 5 7-3 11-9 5-6 11-6z" fill="#000" opacity=".2"/></g>
            <g class="sm-back"><path d="M50 82 30 87M38 85l-4-6" stroke="#8a5a34" stroke-width="3.200" stroke-linecap="round"/>${SM_MITT(28, 87, 165)}</g>
            <circle cx="66" cy="107" r="27" fill="url(#smSnow)"/><circle cx="66" cy="77" r="20" fill="url(#smSnow)"/>
            <path d="M46 119q20 13 40 0" stroke="#fff" stroke-width="2" fill="none" opacity=".55" stroke-linecap="round"/>
            <g class="sm-side" fill="#1f2937"><circle cx="73" cy="77" r="2"/><circle cx="75" cy="97" r="2.300"/><circle cx="76" cy="108" r="2.300"/></g><g class="sm-front" fill="#1f2937"><circle cx="66" cy="79" r="2"/><circle cx="66" cy="97" r="2.300"/><circle cx="66" cy="108" r="2.300"/></g>
            <circle cx="67" cy="46" r="17.500" fill="url(#smSnow)"/>
            <g class="sm-side"><path d="M77 42.500a2.800 3.600 0 1 1-5.600 0 2.800 3.600 0 1 1 5.600 0zM66.600 42.500a2.500 3.400 0 1 1-5 0 2.500 3.400 0 1 1 5 0z" fill="#111827"/><circle cx="75.200" cy="41.200" r="1" fill="#fff"/><circle cx="65" cy="41.200" r=".9" fill="#fff"/><path d="M71 37q3-2.500 6-.8M60.500 37q2.500-2 5-.8" stroke="#374151" stroke-width="1.300" fill="none" stroke-linecap="round"/>
                <ellipse cx="62" cy="50" rx="3.200" ry="2" fill="#fb7185" opacity=".5"/><path d="M78 46.500 98 50.500Q87 53 77 51q-3-2.500 1-4.500z" fill="url(#smNose)"/><path d="M83 48v2.500M88 49v2" stroke="#c2410c" stroke-width=".8"/><path d="M64.500 54q6 5 12 .8" stroke="#1f2937" stroke-width="1.700" fill="none" stroke-linecap="round"/></g>
            <g class="sm-front"><ellipse cx="60" cy="43" rx="3" ry="3.900" fill="#111827"/><ellipse cx="74" cy="43" rx="3" ry="3.900" fill="#111827"/><circle cx="61" cy="41.500" r="1.100" fill="#fff"/><circle cx="75" cy="41.500" r="1.100" fill="#fff"/><path d="M55.500 38.500l6.500-2M78.500 38.500l-6.500-2" stroke="#374151" stroke-width="1.500" stroke-linecap="round"/><ellipse cx="55.500" cy="50" rx="3.400" ry="2.200" fill="#fb7185" opacity=".55"/><ellipse cx="78.500" cy="50" rx="3.400" ry="2.200" fill="#fb7185" opacity=".55"/><path d="M58.500 53.500q8.500 9 17 0-8.500 3-17 0z" fill="#7f1d1d" stroke="#1f2937" stroke-width="1.200" stroke-linejoin="round"/><circle cx="67" cy="48.500" r="4.200" fill="url(#smNose)"/><circle cx="68" cy="49.300" r="1.700" fill="#ffd0a1"/></g>
            <path d="M50 58q17 9 34 0l1.500 6.500q-18 9.500-37 0z" fill="var(--sc)"/><path d="M50 58q17 9 34 0l.6 2.600q-17.500 8.600-35.200 0z" fill="#fff" opacity=".22"/><path d="M57 62.500l1 4.500M66 64.500v4.500M75 62.500l-1 4.500" stroke="#fff" stroke-opacity=".55" stroke-width="1.500"/>
            <g class="sm-front"><path d="M73 64l9 1-1 18-8-1z" fill="var(--sc)"/><path d="M73 78l8.300.6" stroke="#fff" stroke-opacity=".6" stroke-width="1.800"/></g>
            <g class="sm-cap"><path d="M52.500 31 51 8.500Q51 5 67 5t16 3.500L81.500 31z" fill="url(#smHat)"/><path d="M52 23.500q15 4 30 0l-.4 6.500q-14.600 4-29.200 0z" fill="var(--sc)"/><ellipse cx="67" cy="31.500" rx="23" ry="4.600" fill="url(#smHat)"/><path d="M51.200 9Q53 3 67 3t15.800 6q-3 2.600-6 .8-3 3-6.500.4-4 3-7.500 0-3 2.600-6 .2-3 1.400-5.600-1.400z" fill="#fff"/><path d="M75 26q5-7 9-4-1 5-9 4zM75 26q-1-8-6-7-1 5 6 7z" fill="#22a052"/><circle cx="75" cy="25.500" r="2" fill="#ef4444"/><circle cx="78" cy="27.500" r="1.800" fill="#dc2626"/></g>
            <g class="sm-snowy" fill="#fff"><path d="M55 70q6-6 11-1 6-1 5 5-3 6-9 3-8 1-7-7z"/><path d="M74 88q5-4 9 0 4 4-1 7-8 2-8-7z"/><path d="M54 24q4-6 9-2 4 4-1 8-7 3-8-6z"/></g>
            <g class="sm-arm"><path d="M80 80 ${tree ? 116 : gift ? 112 : 103} ${tree ? 73 : gift ? 79 : 71}M94 ${gift ? 79 : 75}l2-7" stroke="#9a673d" stroke-width="3.400" stroke-linecap="round"/>${tree ? smFir(121, 74) : ''}${gift ? smGift(103, 43, 35, 33, '#dc2626', '#fbbf24') : ''}${SM_MITT(tree ? 119 : gift ? 116 : 105, tree ? 73 : gift ? 77 : 70, gift ? -8 : -20)}<circle class="sm-ball" cx="112" cy="63" r="8" fill="url(#smSnow)"/></g>
        </g></svg>`;
    }
    const SM_SCARVES = ['#ef4444', '#2563eb', '#16a34a', '#a855f7', '#f59e0b', '#ec4899'];

    let smEl = null, smTimer = 0, smLast = '';
    // kind: 'tree' — несёт ёлку, 'gift' — несёт подарок, 'sled' — с ёлкой в руке везёт санки с подарками
    function snowman(kind) {
        if (smEl || fight || document.hidden || reduced) return;
        const W = window.innerWidth, H = window.innerHeight;
        const what = kind || pick(['tree', 'gift', 'sled'].filter((k) => k !== smLast)); // подряд не повторяется
        smLast = what;
        const sled = what === 'sled';
        const el = document.createElement('div');
        el.id = 'chmaf-ny-snowman';
        el.className = 'ny-sm run';
        el.title = 'С Новым годом!';
        el.style.setProperty('--sc', pick(SM_SCARVES));
        el.innerHTML = smArt({ tree: what !== 'gift', gift: what === 'gift', sled });
        const width = sled ? 280 : 140;
        const right = Math.random() < 0.5;
        const y = Math.max(40, H - rnd(155, 235));      // бежит по нижней части экрана
        const x0 = right ? -width - 20 : W + 20, x1 = right ? W + 20 : -width - 20;
        if (!right) el.firstElementChild.style.transform = 'scaleX(-1)';
        el.addEventListener('click', () => {
            const r = el.getBoundingClientRect();
            confetti(r.left + r.width / 2, r.top + r.height / 2, 70);
        });
        document.body.appendChild(el);
        smEl = el;
        const anim = el.animate(
            [{ transform: `translate(${x0}px, ${y}px)` }, { transform: `translate(${x1}px, ${y}px)` }],
            { duration: rnd(11000, 15000), easing: 'linear', fill: 'forwards' });
        anim.onfinish = () => { el.remove(); if (smEl === el) smEl = null; };
    }
    function scheduleSnowman(first) {
        clearTimeout(smTimer);
        const delay = first ? rnd(60000, 90000) : rnd(480000, 720000);
        smTimer = setTimeout(() => { if (active('snowman')) snowman(); scheduleSnowman(false); }, delay);
    }

    // ── Битва снежками ──────────────────────────────────────────────────────
    // Две команды сбегаются, перекидываются снежками, замечают пользователя, кидают в экран и убегают.
    // Вся сцена прозрачна для мыши: кликать и печатать можно как обычно. Esc — прекратить.
    let fight = null, fightTimer = 0;

    /** Клякса снега на «стекле»: рисуется один раз, дальше только сползает и тает. */
    function makeSplat(R) {
        const c = document.createElement('canvas'), S = Math.ceil(R * 3.4);
        c.width = c.height = S;
        const g = c.getContext('2d'), m = S / 2;
        const blob = (x, y, r, n, rough) => {
            const pts = Array.from({ length: n }, (_, i) => {
                const a = (i + rnd(-0.35, 0.35)) / n * 6.2832, k = r * (1 + (i % 2 ? rnd(-0.1, 1) ** 2 * rough * 1.7 : -rnd(0, rough * 0.45)));
                return [x + Math.cos(a) * k, y + Math.sin(a) * k];
            });
            g.beginPath();
            pts.forEach((p, i) => {
                const q = pts[(i + 1) % n], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
                if (!i) g.moveTo((pts[n - 1][0] + p[0]) / 2, (pts[n - 1][1] + p[1]) / 2);
                g.quadraticCurveTo(p[0], p[1], mx, my);
            });
            g.closePath(); g.fill();
        };
        // Голубая тень делает снег видимым и на белом фоне
        g.shadowColor = 'rgba(40, 90, 150, .5)'; g.shadowBlur = R * 0.16; g.shadowOffsetY = R * 0.05;
        const fill = g.createRadialGradient(m - R * 0.25, m - R * 0.3, R * 0.1, m, m, R * 1.25);
        fill.addColorStop(0, '#fff'); fill.addColorStop(0.6, '#eef5fd'); fill.addColorStop(1, '#bfd4ec');
        g.fillStyle = fill;
        blob(m, m, R * 0.84, 26, 0.42);
        blob(m + R * rnd(-0.3, 0.3), m + R * rnd(-0.2, 0.3), R * 0.6, 16, 0.4);
        for (let i = 0; i < 16; i++) {
            const a = rnd(0, 6.2832), d = R * rnd(1.1, 1.5);
            blob(m + Math.cos(a) * d, m + Math.sin(a) * d, R * rnd(0.03, 0.12), 8, 0.2);
        }
        g.shadowColor = 'transparent';
        for (let i = 0; i < 26; i++) { // рыхлые комки: свет сверху, мягкая тень снизу
            const a = rnd(0, 6.2832), d = R * rnd(0, 0.66), r = R * rnd(0.07, 0.2), x = m + Math.cos(a) * d, y = m + Math.sin(a) * d;
            const dark = i % 2, s = g.createRadialGradient(x, y, 0, x, y, r);
            s.addColorStop(0, dark ? 'rgba(148,180,216,.34)' : 'rgba(255,255,255,1)'); s.addColorStop(1, dark ? 'rgba(148,180,216,0)' : 'rgba(255,255,255,0)');
            g.fillStyle = s; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
        }
        return c;
    }

    function stopFight() {
        if (!fight) return;
        cancelAnimationFrame(fight.raf);
        document.removeEventListener('keydown', fight.onKey, true);
        fight.root.remove();
        fight = null;
    }

    function snowballFight() {
        if (fight || reduced || document.hidden || window.innerWidth < 640) return false;
        if (smEl) { smEl.remove(); smEl = null; }

        const W = window.innerWidth, H = window.innerHeight, SIZE = 140, AX = 66 / 150 * SIZE;
        const root = document.createElement('div');
        root.id = 'chmaf-ny-fight';
        const cv = document.createElement('canvas');
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        cv.width = W * dpr; cv.height = H * dpr;
        const g = cv.getContext('2d');
        g.scale(dpr, dpr);

        const team = W < 1000 ? 2 : 3;
        const spots = [0.31, 0.2, 0.09];
        const men = [];
        for (const side of [1, -1]) {
            for (let i = 0; i < team; i++) {
                const el = document.createElement('div');
                el.className = 'ny-sm run';
                el.style.setProperty('--sc', side > 0 ? ['#ef4444', '#f97316', '#db2777'][i] : ['#2563eb', '#0d9488', '#7c3aed'][i]);
                el.style.zIndex = String(3 - i);
                el.innerHTML = smArt();
                root.append(el);
                const share = spots[i] + rnd(-0.015, 0.015);
                men.push({
                    el, svg: el.firstElementChild, side, dir: side, kick: 0,
                    home: side > 0 ? -SIZE - i * 90 : W + SIZE + i * 90,
                    spot: side > 0 ? W * share : W * (1 - share),
                    x: 0, y: H - SIZE - 14 - i * 24
                });
            }
        }
        root.append(cv);
        document.body.append(root);

        const queue = [], balls = [], puffs = [], splats = [];
        const at = (time, run) => queue.push({ time, run });
        const chest = (m) => [m.x, m.y + 78];
        const hand = (m) => [m.x + m.dir * 40, m.y + 48];
        const puff = (x, y, n, power) => {
            for (let i = 0; i < n; i++) puffs.push({ x, y, vx: rnd(-1, 1) * power, vy: rnd(-1.2, 0.4) * power, r: rnd(1.2, 4), age: 0, life: rnd(350, 750) });
        };
        const pose = (m, name, ms, now) => {
            m.el.classList.remove(name); void m.el.offsetWidth; m.el.classList.add(name);
            at(now + ms, () => m.el.classList.remove(name));
        };

        // Сценарий, мс от начала
        const RUN_IN = 2600, LOOK = 9300, SHOOT = 10700, LAUGH = 13300, LEAVE = 14500, END = 17600;
        men.forEach((m, i) => at(RUN_IN + i * 40, () => m.el.classList.remove('run')));

        let time = 3000, turn = 0;
        while (time < LOOK - 1100) {
            const from = pick(men.filter((m) => m.side === (turn % 2 ? -1 : 1)));
            const to = pick(men.filter((m) => m.side !== from.side));
            const t = time;
            at(t, () => pose(from, 'throw', 520, t));
            at(t + 260, () => {
                const [x0, y0] = hand(from), miss = Math.random() < 0.18, [cx, cy] = chest(to);
                balls.push({
                    x0, y0, x1: miss ? cx - from.dir * rnd(50, 90) : cx, y1: miss ? H - 14 : cy + rnd(-28, 14),
                    age: 0, life: rnd(560, 720), arc: rnd(70, 150), r0: 8.5, r1: 8.5, spin: rnd(-1, 1),
                    done(now) {
                        puff(this.x1, this.y1, miss ? 9 : 18, miss ? 1.6 : 2.6);
                        if (miss) return;
                        to.kick = from.dir * 16;
                        to.el.classList.add('snowy');
                        pose(to, 'hit', 420, now);
                    }
                });
            });
            time += rnd(230, 420);
            turn++;
        }

        // Заметили пользователя
        men.forEach((m, i) => {
            const t = LOOK + i * 110;
            at(t, () => { m.el.classList.add('front'); m.dir = 1; pose(m, 'spot', 900, t); });
        });
        // …и кидают в экран: снежок растёт, будто летит прямо в лицо
        men.concat(men.slice(0, 2)).forEach((m, i) => {
            const t = SHOOT + i * 270 + rnd(0, 80);
            at(t, () => pose(m, 'throwf', 560, t));
            at(t + 280, () => {
                const R = rnd(62, 112), [x0, y0] = [m.x + 30, m.y + 20];
                balls.push({
                    x0, y0, x1: W * rnd(0.16, 0.84), y1: H * rnd(0.16, 0.6), age: 0, life: 620, arc: 60, r0: 7, r1: R * 0.8, spin: rnd(-1, 1), near: true,
                    done() {
                        splats.push({ img: makeSplat(R), x: this.x1, y: this.y1, R, rot: rnd(-0.4, 0.4), age: 0, life: rnd(2300, 3000),
                            drips: Array.from({ length: 4 }, () => ({ dx: rnd(-0.6, 0.6) * R, w: rnd(5, 11), len: rnd(0.3, 1.1) * R })) });
                        puff(this.x1, this.y1, 20, 6);
                    }
                });
            });
        });
        men.forEach((m, i) => at(LAUGH + i * 60, () => m.el.classList.add('laugh')));
        men.forEach((m, i) => at(LEAVE + i * 70, () => {
            m.el.classList.remove('laugh', 'front');
            m.el.classList.add('run');
            m.dir = -m.side;
        }));

        const easeOut = (v) => 1 - (1 - v) ** 2, easeIn = (v) => v * v;
        const clamp = (v) => Math.max(0, Math.min(1, v));
        let now = 0, prev = performance.now();

        function frame(stamp) {
            if (!fight) return;
            const dt = Math.min(stamp - prev, 50); // вкладку свернули — сцена ждёт, а не проскакивает
            prev = stamp; now += dt;
            const due = queue.filter((e) => e.time <= now).sort((a, b) => a.time - b.time);
            for (const e of due) { queue.splice(queue.indexOf(e), 1); e.run(); }

            for (const m of men) {
                const x = now < LEAVE
                    ? m.home + (m.spot - m.home) * easeOut(clamp(now / RUN_IN))
                    : m.spot + (m.home - m.spot) * easeIn(clamp((now - LEAVE) / 2300));
                m.kick *= 0.9 ** (dt / 16);
                m.x = x + m.kick;
                m.el.style.transform = `translate(${(m.x - AX).toFixed(1)}px, ${m.y}px)`;
                m.svg.style.transform = `scaleX(${m.dir})`;
            }

            g.clearRect(0, 0, W, H);
            for (let i = splats.length - 1; i >= 0; i--) {
                const s = splats[i];
                s.age += dt;
                const t = s.age / s.life;
                if (t >= 1) { splats.splice(i, 1); continue; }
                const slide = easeIn(clamp((t - 0.25) / 0.75)) * s.R * 0.9, size = s.img.width * (0.65 + 0.35 * easeOut(clamp(s.age / 110)));
                g.globalAlpha = 1 - clamp((t - 0.5) / 0.5);
                g.lineCap = 'round'; g.strokeStyle = '#dfebf8';
                for (const d of s.drips) {
                    g.lineWidth = d.w;
                    g.beginPath(); g.moveTo(s.x + d.dx, s.y + slide); g.lineTo(s.x + d.dx, s.y + slide + s.R * 0.6 + d.len * clamp((t - 0.1) / 0.7)); g.stroke();
                }
                g.save(); g.translate(s.x, s.y + slide); g.rotate(s.rot);
                g.drawImage(s.img, -size / 2, -size / 2, size, size);
                g.restore();
            }
            for (let i = balls.length - 1; i >= 0; i--) {
                const b = balls[i];
                b.age += dt;
                const t = clamp(b.age / b.life), k = b.near ? t ** 2.4 : t;
                const x = b.x0 + (b.x1 - b.x0) * t, y = b.y0 + (b.y1 - b.y0) * t - Math.sin(t * Math.PI) * b.arc, r = b.r0 + (b.r1 - b.r0) * k;
                const c = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
                c.addColorStop(0, '#fff'); c.addColorStop(0.6, '#e6eff9'); c.addColorStop(1, '#9fb9d6');
                g.globalAlpha = 1; g.fillStyle = c;
                g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
                if (!b.near && Math.random() < 0.4) puff(x, y, 1, 0.4);
                if (t >= 1) { balls.splice(i, 1); b.done(now); }
            }
            for (let i = puffs.length - 1; i >= 0; i--) {
                const p = puffs[i];
                p.age += dt;
                if (p.age >= p.life) { puffs.splice(i, 1); continue; }
                p.vy += 0.09 * dt / 16; p.x += p.vx * dt / 16; p.y += p.vy * dt / 16;
                g.globalAlpha = 1 - p.age / p.life;
                g.fillStyle = '#fff'; g.strokeStyle = 'rgba(120, 160, 205, .55)'; g.lineWidth = 0.7;
                g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill(); g.stroke();
            }
            g.globalAlpha = 1;

            if (now >= END && !splats.length) { stopFight(); return; }
            fight.raf = requestAnimationFrame(frame);
        }

        const onKey = (e) => { if (e.key === 'Escape') stopFight(); };
        document.addEventListener('keydown', onKey, true);
        fight = { root, onKey, raf: requestAnimationFrame(frame) };
        return true;
    }
    function scheduleFight(first) {
        clearTimeout(fightTimer);
        const delay = first ? rnd(240000, 360000) : rnd(1200000, 1800000);
        fightTimer = setTimeout(() => { if (active('fight')) snowballFight(); scheduleFight(false); }, delay);
    }
    window.addEventListener('resize', stopFight);
    scheduleSnowman(true);
    scheduleFight(true);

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

    // Выключили в настройках — убираем сразу и того, кто уже на экране
    function stopDisabled() {
        if (santaEl && !active('santa')) { santaEl.remove(); santaEl = null; }
        if (smEl && !active('snowman')) { smEl.remove(); smEl = null; }
        if (fight && !active('fight')) stopFight();
    }

    function refresh() {
        applyClasses();
        stopDisabled();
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

    window.chmafNY = { active, inSeason, refresh, santa, snowman, snowballFight, confetti, fireworks, celebrate };
    refresh();
})();
