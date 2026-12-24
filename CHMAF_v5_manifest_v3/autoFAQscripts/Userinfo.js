// --- ВНЕДРЕНИЕ ИЗОЛИРОВАННЫХ СТИЛЕЙ (CLEAN & READABLE v7) ---
let otpTimerInterval = null;
const injectGlassStyles = () => {
    if (document.getElementById('af-glass-styles')) return;
    const style = document.createElement('style');
    style.id = 'af-glass-styles';
    style.innerHTML = `
        /* Шрифты (Inter, JetBrains Mono) загружаются один раз в design-system.css */

        :root {
            /* «corporate graphite»: золотой акцент заменён на синий
               (визуальная копия окна очереди Queue.js, #AF_Queue) */
            --af-gold: 66, 104, 201;
            --af-gold-dim: rgba(var(--af-gold), 0.15);
            --af-gold-glow: rgba(var(--af-gold), 0.4);
            --af-bg-dark: #111827;
            --af-success: 34, 197, 94;
            --af-error: 239, 68, 68;
        }

        .af-gl-wrapper {
            font-family: 'Inter', system-ui, -apple-system, sans-serif;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            color: #f8fafc;
            text-shadow: 0 1px 2px rgba(0,0,0,0.5);
            font-size: 15px;
            box-sizing: border-box;
            width: 520px;
            line-height: 1.5;
            letter-spacing: 0.01em;
        }

        .af-gl-row-wrap {
            flex-wrap: wrap;
            gap: 8px;
        }

        .af-gl-panel {
            background:
                radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
                #111827;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            border: 1px solid #344258;
            border-top: 1px solid #344258;
            border-radius: 18px;
            box-shadow: 0 26px 70px rgba(3, 9, 22, .52), inset 0 1px rgba(255, 255, 255, .06);
            padding: 18px;
            display: flex;
            flex-direction: column;
            gap: 14px;
            position: relative;
            overflow: hidden;
        }

        .af-gl-panel::before {
            content: '';
            position: absolute;
            top: -50%;
            left: -50%;
            width: 200%;
            height: 200%;
            background: radial-gradient(circle at center, rgba(var(--af-gold), 0.03) 0%, transparent 60%);
            pointer-events: none;
            z-index: 0;
        }

        .af-gl-panel > * { position: relative; z-index: 1; }

        .af-gl-header {
            display: flex;
            gap: 8px;
            align-items: center;
            border-bottom: 1px solid rgba(var(--af-gold), 0.15);
            padding-bottom: 12px;
            position: relative;
        }

        .af-gl-header::after {
            content: '';
            position: absolute;
            bottom: -1px;
            left: 0;
            width: 40%;
            height: 1px;
            background: linear-gradient(90deg, rgba(var(--af-gold), 0.6), transparent);
        }

        .af-gl-row { display: flex; flex-wrap: nowrap; gap: 8px; align-items: center; }

        .af-gl-btn {
            background: #1b283c;
            border: 1px solid #3c4d68;
            border-radius: 9px;
            color: #dce5f5;
            cursor: pointer;
            transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 14px;
            font-weight: 600;
            padding: 0 14px;
            height: 34px;
            position: relative;
            overflow: hidden;
            box-shadow: none;
            flex-shrink: 0;
            white-space: nowrap;
        }

        .af-gl-btn:hover:not(:disabled) {
            background: #293b56;
            border-color: #7799e2;
            color: #fff;
            transform: translateY(-1px);
            box-shadow: none;
        }
        .af-gl-btn:active:not(:disabled) { transform: translateY(0) scale(0.98); }
        .af-gl-btn:disabled { opacity: 0.55; cursor: not-allowed; filter: none; }

        .af-gl-btn-icon { width: 34px; padding: 0; font-size: 16px !important; flex-shrink: 0; min-width: 34px; }

        .af-gl-key-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 28px;
            height: 28px;
            border-radius: 6px;
            background: rgba(var(--af-gold), 0.08);
            border: 1px solid rgba(var(--af-gold), 0.25);
            color: #a9c0ff;
            transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
            font-size: 14px;
            position: relative;
            overflow: hidden;
            flex-shrink: 0;
        }
        .af-gl-key-btn:hover {
            background: rgba(var(--af-gold), 0.2);
            border-color: rgba(var(--af-gold), 0.6);
            box-shadow: 0 0 12px rgba(var(--af-gold), 0.3);
            transform: scale(1.1) rotate(-8deg);
            cursor:pointer;
        }
        .af-gl-key-btn:active { transform: scale(0.9); }
        .af-gl-key-btn.is-loading { animation: keyPulse 1s ease-in-out infinite; color: #8ab4f8; border-color: #8ab4f8; }
        .af-gl-key-btn.is-success { background: rgba(var(--af-success), 0.2); border-color: rgba(var(--af-success), 0.6); color: #4ade80; box-shadow: 0 0 12px rgba(var(--af-success), 0.3); transform: scale(1.1); }
        .af-gl-key-btn.is-error { background: rgba(var(--af-error), 0.2); border-color: rgba(var(--af-error), 0.6); color: #f87171; box-shadow: 0 0 12px rgba(var(--af-error), 0.3); animation: shake 0.4s ease-in-out; }

        @keyframes keyPulse { 0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(var(--af-gold), 0.4); } 50% { transform: scale(1.05); box-shadow: 0 0 8px 2px rgba(var(--af-gold), 0.2); } }
        @keyframes shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }

        .af-gl-input {
            background: #0d1625;
            border: 1px solid #3a4961;
            border-radius: 9px;
            color: #edf2fb;
            padding: 0 14px;
            height: 34px;
            outline: none;
            text-align: center;
            transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
            flex: 1;
            min-width: 80px;
            font-weight: 600;
            font-size: 14px;
            letter-spacing: 0.02em;
            box-shadow: none;
        }
        .af-gl-input:focus {
            border-color: #829fff;
            background: #142034;
            box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
        }
        .af-gl-input::placeholder { color: #7d8ca6; font-weight: 500; }

        .af-gl-badge {
            padding: 4px 10px;
            border-radius: 6px;
            border: 1px solid rgba(var(--af-gold), 0.3);
            font-weight: 700;
            display: inline-flex;
            align-items: center;
            height: 28px;
            box-sizing: border-box;
            background: linear-gradient(135deg, rgba(var(--af-gold), 0.1), rgba(255, 255, 255, 0.05));
            backdrop-filter: blur(8px);
            box-shadow: 0 2px 6px rgba(0,0,0,0.2);
            letter-spacing: 0.02em;
            font-size: 12px;
        }

        .af-gl-info-compact {
            background: linear-gradient(145deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.01));
            border: 1px solid rgba(var(--af-gold), 0.15);
            border-radius: 12px;
            padding: 14px;
            display: flex;
            flex-direction: column;
            gap: 12px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255, 255, 255, 0.05);
        }

        /* Цвет карточки — по типу пользователя: ученик зелёный, преподаватель голубой */
        .af-gl-info-compact { --kind: 148, 163, 184; }
        .af-gl-info-compact[data-kind="student"] { --kind: 74, 222, 128; }
        .af-gl-info-compact[data-kind="teacher"] { --kind: 125, 211, 252; }
        .af-gl-info-compact[data-kind] {
            background:
                radial-gradient(420px 170px at 0% 0%, rgba(var(--kind), 0.17), transparent 70%),
                radial-gradient(320px 180px at 100% 0%, rgba(130, 159, 255, 0.13), transparent 70%),
                #162133;
            border-color: rgba(var(--kind), 0.28);
        }

        .af-gl-info-main { display: flex; align-items: center; gap: 14px; }
        .af-gl-avatar-wrapper-compact, .af-gl-wrapper, .af-gl-panel, .af-gl-info-compact, .af-gl-info-main { overflow: visible !important; }

        /* Фото или инициалы; рамка показывает статус учётной записи */
        .af-gl-avatar-wrapper-compact {
            --status: 148, 163, 184;
            position: relative;
            width: 62px;
            height: 62px;
            flex: 0 0 62px;
        }
        [data-status="active"] .af-gl-avatar-wrapper-compact { --status: 34, 197, 94; }
        [data-status="blocked"] .af-gl-avatar-wrapper-compact { --status: 239, 68, 68; }

        .af-gl-avatar-initials, .af-gl-avatar-compact {
            position: absolute;
            inset: 0;
            width: 62px;
            height: 62px;
            box-sizing: border-box;
            border: 2px solid rgba(var(--status), 0.85);
            border-radius: 17px;
        }
        .af-gl-avatar-initials {
            display: grid;
            place-items: center;
            background: linear-gradient(145deg, rgba(var(--kind), 0.4), rgba(var(--kind), 0.12));
            color: #fff;
            font-size: 21px;
            font-weight: 700;
            letter-spacing: 0.02em;
        }
        .af-gl-avatar-compact {
            object-fit: cover;
            transform-origin: 0 0;
            transition: transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), border-radius 0.3s, box-shadow 0.3s;
            cursor: zoom-in;
            z-index: 1;
            background: #162133;
        }
        .af-gl-avatar-compact:hover {
            transform: scale(3.2);
            z-index: 999999;
            border-width: 1px;
            border-radius: 7px;
            box-shadow: 0 6px 18px rgba(0,0,0,0.8);
        }

        .af-gl-info-core { display: flex; flex-direction: column; gap: 5px; flex: 1; min-width: 0; }
        .af-gl-user-tags { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
        .af-gl-user-type { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: rgba(255,255,255,0.6); }
        .af-gl-user-name-row { display: flex; align-items: center; gap: 10px; }
        .af-gl-user-name { font-weight: 800; font-size: 20px; line-height: 1.25; letter-spacing: -0.01em; color: #fff; overflow-wrap: anywhere; }

        .af-gl-age-badge { gap: 4px; font-size: 12px; font-weight: 600; color: #a6b4cb; }
        .af-gl-age-badge:empty { display: none; }
        .af-gl-age-badge[data-age="adult"] { color: #bbf7d0; }
        .af-gl-age-badge[data-age="minor"] {
            padding: 1px 8px;
            border-radius: 6px;
            background: rgba(239, 68, 68, 0.16);
            color: #fecaca;
        }

        /* Страна, язык, время — одна полоса из четырёх частей */
        .af-gl-facts {
            display: grid;
            grid-template-columns: 1.35fr 0.75fr 1fr 1.35fr;
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid rgba(var(--af-gold), 0.14);
            border-radius: 10px;
        }
        .af-gl-fact { display: flex; flex-direction: column; gap: 3px; min-width: 0; padding: 9px 12px; }
        .af-gl-fact + .af-gl-fact { border-left: 1px solid rgba(148, 163, 184, 0.13); }
        .af-gl-fact-label { display: flex; align-items: center; gap: 5px; min-height: 17px; color: #94a3b8; font-size: 11px; font-weight: 600; white-space: nowrap; }
        .af-gl-fact-value { color: #f1f5f9; font-size: 15px; font-weight: 700; line-height: 1.3; overflow-wrap: anywhere; }
        .af-gl-fact-num { color: #c3d2ff; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .af-gl-fact-num small { margin-left: 8px; color: #94a3b8; font-size: 11px; font-weight: 600; }
        .af-gl-day-icon { display: inline-flex; }

        .af-gl-contacts-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .af-gl-contact-cell {
            background: rgba(0, 0, 0, 0.25);
            border: 1px solid rgba(var(--af-gold), 0.1);
            border-radius: 10px;
            padding: 10px 12px;
            display: flex;
            flex-direction: column;
            gap: 6px;
            transition: all 0.25s ease;
        }
        .af-gl-contact-cell:hover { background: rgba(0, 0, 0, 0.35); border-color: rgba(var(--af-gold), 0.25); }
        .af-gl-contact-label { font-size: 11px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 700; display: flex; align-items: center; gap: 4px; }

        .af-gl-contact-value-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .af-gl-contact-value { font-size: 14px; color: #f1f5f9; font-weight: 600; overflow-wrap: anywhere; min-width: 0; flex: 1; }
        .af-gl-identity-status { font-size: 16px; flex-shrink: 0; line-height: 1; }

        .af-gl-icon-btn { cursor: pointer; opacity: 0.6; transition: all 0.25s ease; font-size: 14px; line-height: 1; flex-shrink: 0; }
        .af-gl-icon-btn:hover { opacity: 1; transform: scale(1.15); filter: drop-shadow(0 0 4px rgba(var(--af-gold), 0.6)); }

        .af-gl-section-title { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 12px; color: #fefefe; margin-top: 4px; letter-spacing: 0.06em; text-transform: uppercase; }
        .af-gl-section-line { flex: 1; height: 1px; background: linear-gradient(90deg, rgba(var(--af-gold), 0.4), transparent); }

        .af-gl-services-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .af-gl-service-card {
            background: #1a2536;
            border: 1px solid #344258;
            border-left: 3px solid #617fbd;
            border-radius: 10px;
            padding: 14px;
            position: relative;
            overflow: hidden;
            transition: background-color .16s ease, border-color .16s ease;
            display: flex;
            flex-direction: column;
            gap: 10px;
        }
        .af-gl-service-card::before { content: none; }
        .af-gl-service-card { background: linear-gradient(160deg, #1f2c42, #172234); }
        .af-gl-service-card:hover { transform: none; box-shadow: none; background: #23334b; border-color: #6685be; border-left-color: #92afff; }

        .af-gl-service-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; }
        .af-gl-service-status { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; }
        .af-gl-status-vu { background: rgba(245, 131, 32, 0.2); border: 1px solid rgba(245, 131, 32, 0.4); color: #fdba74; }
        .af-gl-status-regular { background: rgba(69, 199, 52, 0.15); border: 1px solid rgba(69, 199, 52, 0.4); color: #86efac; }
        .af-gl-status-lost { background: rgba(138, 28, 129, 0.25); border: 1px solid rgba(138, 28, 129, 0.5); color: #d8b4fe; }

        .af-gl-service-id { font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #cbd5e1; background: rgba(0,0,0,0.4); padding: 3px 8px; border-radius: 6px; border: 1px solid rgba(var(--af-gold), 0.15); display: inline-flex; align-items: center; gap: 6px; }
        /* Баланс — плашка той же формы, что и строка преподавателя */
        .af-gl-service-balance {
            display: flex;
            align-items: center;
            gap: 8px;
            box-sizing: border-box;
            width: 100%;
            max-width: 240px; /* на широкой карточке цифра не должна уезжать от подписи */
            padding: 6px 12px 6px 10px;
            border: 1px solid rgba(250, 204, 21, 0.3);
            border-radius: 8px;
            background: linear-gradient(90deg, rgba(250, 204, 21, 0.16), rgba(250, 204, 21, 0.04));
            color: #fde68a;
        }
        .af-gl-service-balance .gli { width: 20px; height: 20px; }
        .af-gl-service-balance span { font-size: 13px; font-weight: 600; }
        .af-gl-service-balance b { margin-left: auto; color: #fff7d6; font-size: 18px; font-weight: 800; line-height: 1.2; font-variant-numeric: tabular-nums; }
        .af-gl-service-balance.is-empty {
            border-color: rgba(248, 113, 113, 0.32);
            background: linear-gradient(90deg, rgba(248, 113, 113, 0.16), rgba(248, 113, 113, 0.04));
            color: #fca5a5;
        }
        .af-gl-service-balance.is-empty .gli { --ic: #f87171; }
        .af-gl-service-balance.is-empty b { color: #fecaca; }
        /* Одна услуга занимает всю ширину, а не половину с пустотой рядом */
        .af-gl-services-grid > .af-gl-service-card:first-child:last-child,
        .af-gl-services-grid > .af-gl-service-card:first-child:has(+ .af-gl-lost-group) { grid-column: 1 / -1; }
        .af-gl-count { padding: 0 8px; border-radius: 7px; background: rgba(var(--af-gold), 0.35); color: #dbe5ff; font-size: 11px; line-height: 18px; letter-spacing: 0; }
        .af-gl-count[hidden] { display: none; }
        .af-gl-empty-state.af-gl-empty-line { padding: 9px 12px; font-size: 13px; }

        .af-gl-service-type { font-size: 14px; color: #7dd3fc; font-weight: 600; line-height: 1.3; word-break: break-word; }
        .af-gl-service-teacher { font-size: 12px; color: #86efac; display: flex; align-items: center; gap: 6px; padding: 6px 10px; background: rgba(69, 199, 52, 0.08); border-radius: 8px; border: 1px solid rgba(69, 199, 52, 0.2); word-wrap: break-word; }
        .af-gl-service-teacher > span:first-child { min-width: 0; overflow-wrap: anywhere; }
        .af-gl-teacher-loginer { margin-left: auto; font-size: 13px; }
        .af-gl-teacher-loginer.is-loading { opacity: 1; pointer-events: none; }

        .af-gl-type-emoji { font-size: 14px; text-transform: none; vertical-align: -1px; }

        /* Потерянные услуги — свёрнутая группа под основными */
        .af-gl-lost-group {
            grid-column: 1 / -1;
            border: 1px dashed rgba(138, 28, 129, 0.45);
            border-radius: 10px;
            background: rgba(138, 28, 129, 0.06);
        }
        .af-gl-lost-group > summary {
            display: flex; align-items: center; gap: 8px;
            padding: 8px 12px;
            cursor: pointer;
            list-style: none;
            font-size: 12px; font-weight: 700;
            color: #d8b4fe;
            text-transform: uppercase; letter-spacing: 0.06em;
            user-select: none;
        }
        .af-gl-lost-group > summary::-webkit-details-marker { display: none; }
        .af-gl-lost-group > summary::after { content: '▸'; margin-left: auto; transition: transform .16s ease; }
        .af-gl-lost-group[open] > summary::after { transform: rotate(90deg); }
        .af-gl-lost-group > summary:hover { background: rgba(138, 28, 129, 0.12); border-radius: 10px; }
        .af-gl-lost-count {
            padding: 1px 8px; border-radius: 999px;
            background: rgba(138, 28, 129, 0.3); color: #f3e8ff; font-size: 11px;
        }
        .af-gl-lost-grid { padding: 0 10px 10px; }
        .af-gl-service-card-lost { opacity: 0.8; }

        .af-gl-service-teacher.missing { color: #fca5a5; background: rgba(220, 20, 60, 0.08); border-color: rgba(220, 20, 60, 0.2); }

        .af-gl-scrollable { max-height: 380px; overflow-y: auto; padding-right: 4px; display: flex; flex-direction: column; gap: 12px; }
        .af-gl-scrollable::-webkit-scrollbar { width: 4px; }
        .af-gl-scrollable::-webkit-scrollbar-track { background: transparent; }
        .af-gl-scrollable::-webkit-scrollbar-thumb { background: rgba(var(--af-gold), 0.3); border-radius: 8px; }
        .af-gl-scrollable::-webkit-scrollbar-thumb:hover { background: rgba(var(--af-gold), 0.6); }

        .af-gl-empty-state { grid-column: 1 / -1; text-align: center; padding: 20px; color: #94a3b8; font-size: 14px; background: rgba(255,255,255,0.02); border-radius: 12px; border: 1px dashed rgba(var(--af-gold), 0.2); }

        .af-gl-complect-card { background: #1a2536; border: 1px solid #344258; border-radius: 10px; padding: 12px; transition: background-color .16s ease, border-color .16s ease; }
        .af-gl-complect-card:hover { background: #23334b; border-color: #6685be; }
        .af-gl-complect-header { font-weight: 700; font-size: 12px; margin-bottom: 8px; padding: 8px 10px; border-radius: 8px; text-align: center; letter-spacing: 0.02em; }

        .af-gl-bg-regular { background: rgba(69, 199, 52, 0.15); border: 1px solid rgba(69, 199, 52, 0.3); color: #86efac; }
        .af-gl-bg-lost { background: rgba(138, 28, 129, 0.25); border: 1px solid rgba(138, 28, 129, 0.4); color: #d8b4fe; }
        .af-gl-bg-success { background: rgba(69, 199, 52, 0.15); border: 1px solid rgba(69, 199, 52, 0.3); color: #86efac; }
        .af-gl-bg-info { background: rgba(30, 144, 255, 0.15); border: 1px solid rgba(30, 144, 255, 0.3); color: #7dd3fc; }
        .af-gl-bg-danger { background: rgba(220, 20, 60, 0.15); border: 1px solid rgba(220, 20, 60, 0.3); color: #fca5a5; }

        .af-gl-complect-table { width: 100%; border-collapse: separate; border-spacing: 0 4px; font-size: 12px; }
        .af-gl-complect-table td { padding: 6px 8px; background: rgba(0,0,0,0.25); }
        .af-gl-complect-table td:first-child { border-radius: 8px 0 0 8px; font-family: 'JetBrains Mono', monospace; color: #7dd3fc; font-weight: 600; }
        .af-gl-complect-table td:last-child { border-radius: 0 8px 8px 0; text-align: right; width: 32px; }

        .af-gl-sync-btn { cursor: pointer; transition: all 0.3s; display: inline-block; font-size: 14px; }
        .af-gl-sync-btn:hover { transform: rotate(180deg); filter: drop-shadow(0 0 4px rgba(var(--af-gold), 0.6)); }

        .af-gl-otp-group { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
        .af-gl-input-otp { min-width: 80px; text-align: center; font-family: 'JetBrains Mono', monospace; font-size: 15px; font-weight: 700; letter-spacing: 3px; }

        .af-gl-otp-timer { display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .af-gl-otp-timer-ring { position: relative; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; }
        .af-gl-otp-timer-svg { position: absolute; top: 0; left: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
        .af-gl-otp-timer-bg { fill: none; stroke: rgba(255, 255, 255, 0.1); stroke-width: 2.5; }
        .af-gl-otp-timer-progress { fill: none; stroke: #a9c0ff; stroke-width: 2.5; stroke-linecap: round; stroke-dasharray: 62.83; stroke-dashoffset: 0; transition: stroke-dashoffset 0.1s linear; filter: drop-shadow(0 0 4px rgba(var(--af-gold), 0.5)); }
        .af-gl-otp-timer-text { font-size: 11px; font-weight: 800; color: #a9c0ff; z-index: 1; font-family: 'JetBrains Mono', monospace; }

        @keyframes otpUrgent { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.15); } }
        .af-gl-otp-timer.urgent .af-gl-otp-timer-ring { animation: otpUrgent 0.7s ease-in-out infinite; }
        .af-gl-otp-timer.urgent .af-gl-otp-timer-progress { stroke: #f87171; filter: drop-shadow(0 0 5px rgba(248, 113, 113, 0.6)); }
        .af-gl-otp-timer.urgent .af-gl-otp-timer-text { color: #f87171; }

        .cursor-pointer { cursor: pointer; transition: all 0.25s ease; }
        .cursor-pointer:hover { opacity: 0.9; transform: scale(1.02); }

        @keyframes afFadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .af-gl-panel { animation: afFadeIn 0.4s cubic-bezier(0.34, 1.56, 0.64, 1); }

        @media (max-width: 540px) {
            .af-gl-wrapper { width: 100%; max-width: 420px; }
            .af-gl-services-grid { grid-template-columns: 1fr; }
            .af-gl-facts { grid-template-columns: 1fr 1fr; }
        }
    `;
    document.head.appendChild(style);
};
injectGlassStyles();

// --- SVG-ИКОНКИ (stroke = currentColor; цвет задаётся классом gli-<имя>) ---
const GLI_PATHS = {
    close:   '<path d="M6 6l12 12M18 6L6 18"/>',
    refresh: '<path d="M20 11a8 8 0 00-14.9-3M4 4v4h4M4 13a8 8 0 0014.9 3M20 20v-4h-4"/>',
    eye:     '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    circle:  '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/>',
    search:  '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    clipboard:'<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>',
    copy:    '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
    cube:    '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
    mask:    '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M14 9h4M14 13h4M6 16c1.5 1.5 4.5 1.5 6 0"/>',
    globe:   '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    pin:     '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    coin:    '<circle cx="12" cy="12" r="9"/><path d="M14.8 9.2c-.5-.8-1.5-1.2-2.8-1.2-1.7 0-2.8.8-2.8 2 0 3 5.6 1.4 5.6 4.2 0 1.2-1.1 2-2.8 2-1.3 0-2.4-.5-3-1.4M12 6v2M12 16v2"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    eraser:  '<path d="M7 21h10M5.5 13.5l7-7a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L11 20H8l-2.5-2.5a2 2 0 010-4zM9 11l5 5"/>',
    phone:   '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    phoneoff:'<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2M3 3l18 18"/>',
    call:    '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
    edit:    '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1zM14 7l3 3"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 002 2h10a2 2 0 002-2V9M10 13h4"/>',
    userx:   '<circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0111-5.7M16 16l5 5M21 16l-5 5"/>',
    coins:   '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7M15 11c3.3 0 6 1.3 6 3v3c0 1.7-2.7 3-6 3-1.2 0-2.3-.2-3.2-.5"/>',
    banknote:'<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/>',
    play:    '<path d="M7 4.5v15l12-7.5-12-7.5z"/>',
    key:     '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
    mail:    '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 7l9 6 9-6"/>',
    sparkles:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>',
    check:   '<path d="M5 12.5l4.5 4.5L19 7"/>',
    loader:  '<path d="M12 3a9 9 0 109 9"/>',
    student: '<path d="M2 9l10-5 10 5-10 5L2 9zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6"/>',
    alien:   '<path d="M12 3c-5 0-8 3.5-8 7.5 0 4.5 3.5 9.5 8 10.5 4.5-1 8-6 8-10.5C20 6.5 17 3 12 3zM7.5 10.5c1.5 0 3 1 3.5 2.5-2.5.2-4-.8-3.5-2.5zM16.5 10.5c-1.5 0-3 1-3.5 2.5 2.5.2 4-.8 3.5-2.5z"/>',
    books:   '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16.5 5.5l3.8-1 3 15.5-3.8 1z"/>',
    bulb:    '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z"/>',
    skull:   '<path d="M12 3c-4.4 0-8 3-8 7.2 0 2.4 1.1 4.2 3 5.3V19h10v-3.5c1.9-1.1 3-2.9 3-5.3C20 6 16.4 3 12 3zM9 18v3M12 18v3M15 18v3"/><circle cx="9" cy="11" r="1.4"/><circle cx="15" cy="11" r="1.4"/>',
    bolt:    '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
    alert:   '<path d="M12 3L2 20h20L12 3zM12 10v4.5M12 17.5v.5"/>',
    inbox:   '<path d="M3 13l3-8h12l3 8v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6zM3 13h5l1 3h6l1-3h5"/>',
    wrench:  '<path d="M14.5 6.5a4 4 0 005 5L21 13l-8 8a2.1 2.1 0 01-3-3l8-8-1.5-1.5a4 4 0 00-2-.9zM5 19l2-2"/>',
    burst:   '<path d="M12 2l2 6 6-2-3 5.5L22 14l-6 1 1 6-5-3.5L7 21l1-6-6-1 5-2.5L4 6l6 2 2-6z"/>',
    hourglass:'<path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
    question:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.6 2.6 0 015 .8c0 1.7-2.5 2-2.5 3.7M12 17v.5"/>',
    adult:   '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M8 15l2.2-6 2.2 6M8.8 13h3M16 9v6"/>',
    sun:     '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
    moon:    '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/>',
    clock:   '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    minor:   '<circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M8 16l8-8"/>'
};
const GLI = Object.fromEntries(Object.entries(GLI_PATHS).map(([n, b]) =>
    [n, `<svg class="gli gli-${n}${n === 'loader' ? ' gli-spin' : ''}" viewBox="0 0 24 24" aria-hidden="true">${b}</svg>`]));
(function injectGliStyles() {
    if (document.getElementById('af-gli-styles')) return;
    const st = document.createElement('style');
    st.id = 'af-gli-styles';
    const colors = {
        close: '#fb7185', refresh: '#34d399', eye: '#7dd3fc', circle: '#94a3b8', search: '#60a5fa', clipboard: '#fbbf24', copy: '#fbbf24',
        cube: '#fb923c', mask: '#f472b6', globe: '#38bdf8', pin: '#f87171', coin: '#facc15', calendar: '#818cf8',
        eraser: '#fb923c', phone: '#a78bfa', phoneoff: '#94a3b8', call: '#4ade80', edit: '#fb923c', archive: '#4dcce5',
        userx: '#f87171', coins: '#f59e0b', banknote: '#34d399', play: '#34d399',
        key: '#fbbf24', mail: '#60a5fa', sparkles: '#fde047', check: '#4ade80', loader: '#94a3b8', student: '#86efac',
        alien: '#7dd3fc', books: '#a5b4fc', bulb: '#fde047', skull: '#cbd5e1', bolt: '#fbbf24', alert: '#fb923c',
        inbox: '#94a3b8', wrench: '#fbbf24', burst: '#f87171', hourglass: '#fbbf24', question: '#94a3b8',
        adult: '#4ade80', minor: '#f87171', sun: '#fcd34d', moon: '#a5b4fc', clock: '#a9c0ff'
    };
    const fills = ['calendar','cube','eraser','edit','archive','mask','coin','phone','mail','clipboard','copy','student','books','bulb','skull','alien','alert','inbox','banknote','coins','circle','globe','pin','sparkles','burst','adult'];
    st.textContent =
        `.gli{width:1.2em;height:1.2em;display:inline-block;vertical-align:-.22em;flex:none;fill:none;stroke:var(--ic,currentColor);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;filter:drop-shadow(0 0 3px color-mix(in srgb,var(--ic,currentColor) 40%,transparent))}` +
        `.gli-spin{animation:gliSpin .8s linear infinite}@keyframes gliSpin{to{transform:rotate(360deg)}}` +
        `.af-gl-btn-icon .gli{width:18px;height:18px;vertical-align:middle}` +
        `.af-gl-btn-icon,.af-gl-key-btn,.af-gl-icon-btn,.af-gl-sync-btn,.af-gl-identity-status,.af-gl-age-badge{display:inline-flex;align-items:center;justify-content:center}` +
        Object.entries(colors).map(([n, c]) => `.gli-${n}{--ic:${c}}`).join('') +
        fills.map(n => `.gli-${n}{fill:color-mix(in srgb,var(--ic) 18%,transparent)}`).join('');
    document.head.appendChild(st);
})();

// --- КОНФИГУРАЦИЯ И ГЛОБАЛЬНЫЕ СОСТОЯНИЯ ---
let servicecontainer = null;
let stid = null;

const STATUS_ICONS = { VALID: GLI.check, INVALID: GLI.close, EMAIL: GLI.mail, PHONE: GLI.call };
const API_BASE_URL = 'https://backend.skyeng.ru/api/persons';

const LINK_CONFIG = {
    checkBalance: { url: (id) => `https://billing-api.skyeng.ru/operations/user/${id}/info` },
    GotoCRM: { url: (id) => `https://crm2.skyeng.ru/persons/${id}` },
    partialPaymentinfo: { url: (id) => `https://billing-api.skyeng.ru/installments?ownerId=${id}&state=&perPage=50&currentPage=1` },
    subscriptioninfo: { url: (id) => `https://billing-api.skyeng.ru/subscriptions/user/${id}/info` },
    editadmbtn: { url: (id) => `https://id.skyeng.ru/admin/users/${id}/update-contacts` }
};

const PAST_LESSONS_CONFIG = {
    buttonId: 'getlessonpast',
    outputElementId: 'timetabledata',
    apiUrl: (id) => `https://backend.skyeng.ru/api/students/${id}/timetable/lessons-history/?page=0`,
    STATUS_MAP: { "missed_by_student": "Пропущен учеником", "canceled_by_student": "Отменен учеником", "success": "Прошел", "moved_by_student": "Перенесен учеником", "canceled_by_teacher": "Отменен учителем", "student_refused_to_study": "Отказался от обучения", "interrupted": "Прерван", "did_not_get_through_student": "Не смогли связаться с У", "canceled_not_marked": "Не отмечен учителем вовремя" },
    LESSON_TYPE_MAP: { "regular": "Регулярный", "single": "Одиночный", "trial": "Пробный" }
};

const LESSONS_CONFIG = {
    buttonId: 'getlessonfuture',
    outputElementId: 'timetabledata',
    apiUrls: {
        future: (id) => `https://backend.skyeng.ru/api/students/${id}/timetable/future-lessons/`,
        past: (id) => `https://backend.skyeng.ru/api/students/${id}/timetable/lessons-history/?page=0`,
    },
    LESSON_TYPE_MAP: PAST_LESSONS_CONFIG.LESSON_TYPE_MAP
};

// --- HTML ШАБЛОНЫ ---
const win_serviceinfo = `
<div class="af-gl-wrapper">
    <div class="af-gl-panel">
        <div class="af-gl-header chmaf-drag-handle" id="servicehead" style="cursor: grab;">
            <button title="Скрыть меню" id="hideMeservice" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px; background: rgba(255, 116, 140, .08); border-color: rgba(255, 116, 140, .3); color: #ffb0be;">${GLI.close}</button>
            <button title="CRM" id="GotoCRM" class="af-gl-btn" style="min-width: 50px;">CRM</button>
            <button title="Показать контакты" id="dounhidemailandphone" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.eye}</button>
            <button title="Статус CRM" id="CrmStatus" class="af-gl-btn af-gl-btn-icon" style="display:none; min-width: 34px;">${GLI.circle}</button>
            <span id="getcurrentstatus" class="af-gl-badge af-gl-bg-info" style="display:none;"></span>
        </div>

        <div class="af-gl-row af-gl-row-wrap">
            <input id="idstudent" class="af-gl-input" placeholder="ID У/П" autocomplete="off" style="min-width: 90px;">
            <button title="Поиск" id="getidstudent" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.search}</button>
            <button title="Все задачи" id="crmactivetasks" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.clipboard}</button>
            <button title="TRM 2.0" id="newTrm" class="af-gl-btn af-gl-btn-icon" style="display:none; min-width: 34px;">${GLI.cube}</button>
            <button title="Стран. учителя" id="personalteacherpage" class="af-gl-btn af-gl-btn-icon" style="display:none; min-width: 34px;">${GLI.mask}</button>
            <button title="Сменить язык на русский" id="changeLocaleLng" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.globe}</button>
            <button title="Баланс" id="checkBalance" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.coin}</button>
            <button title="Уроки" id="getPastAndFutureLessons" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.calendar}</button>
            <button title="Очистить" id="clearservinfo" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.eraser}</button>
        </div>

        <div class="af-gl-row af-gl-row-wrap">
            <div class="af-gl-otp-group">
                <input id="onetimepassout" class="af-gl-input af-gl-input-otp" readonly placeholder="OTP код">
                <div id="otpTimer" class="af-gl-otp-timer" style="display: none;">
                    <span class="af-gl-otp-timer-ring">
                        <svg viewBox="0 0 24 24" class="af-gl-otp-timer-svg">
                            <circle cx="12" cy="12" r="10" class="af-gl-otp-timer-bg"/>
                            <circle cx="12" cy="12" r="10" class="af-gl-otp-timer-progress" id="otpTimerCircle"/>
                        </svg>
                        <span id="otpTimerText" class="af-gl-otp-timer-text">15</span>
                    </span>
                </div>
            </div>
            <button title="Сген. код (МП)" id="getonetimepass" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.phone}</button>
            <button title="Админка" id="editadmbtn" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.edit}</button>
            <button title="История чатов" id="catchathistory" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.archive}</button>
            <button title="Набор" id="butTeacherNabor" class="af-gl-btn af-gl-btn-icon" style="display:none; min-width: 34px;">${GLI.userx}</button>
            <button title="Рассрочка" id="partialPaymentinfo" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.coins}</button>
            <button title="Подписка" id="subscriptioninfo" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.banknote}</button>
            <button title="Vimbot" id="openVimbotWindowsUserinfo" class="af-gl-btn af-gl-btn-icon" style="min-width: 34px;">${GLI.play}</button>
        </div>

        <button type="button" id="cardOtherId" hidden title="Загрузить набранный ID" style="width:100%; margin-bottom:8px; padding:7px 10px; border:1px solid rgba(253,224,71,.4); border-radius:9px; background:rgba(253,224,71,.1); color:#fde047; font:600 12.5px/1.35 inherit; font-family:inherit; cursor:pointer;"></button>
        <div id="basicInfo" class="af-gl-info-container af-gl-info-compact">
            <div class="af-gl-info-main">
                <div id="avatarWrapper" class="af-gl-avatar-wrapper-compact" style="display:none;">
                    <span id="userInitials" class="af-gl-avatar-initials" aria-hidden="true"></span>
                    <img id="useravatar" class="af-gl-avatar-compact" alt="Фото пользователя" style="display:none;">
                </div>
                <div class="af-gl-info-core">
                    <div class="af-gl-user-tags">
                        <div id="usrType" class="af-gl-user-type"></div>
                        <span id="usrAge" class="af-gl-age-badge"></span>
                    </div>
                    <div class="af-gl-user-name-row">
                        <span id="usrName" class="af-gl-user-name"></span>
                        <span id="getloginer" class="af-gl-key-btn" title="Ссылка-логинер">${GLI.key}</span>
                    </div>
                </div>
            </div>

            <!-- Контакты с интегрированным статусом Identity -->
            <div class="af-gl-contacts-row">
                <div class="af-gl-contact-cell">
                    <span class="af-gl-contact-label">${GLI.mail} Почта</span>
                    <div class="af-gl-contact-value-row">
                        <span id="mailunhidden" class="af-gl-contact-value">скрыто</span>
                        <span id="mailIdentityStatus" class="af-gl-identity-status"></span>
                        <span class="af-gl-icon-btn" id="getusremail" title="Скопировать">${GLI.copy}</span>
                    </div>
                </div>
                <div class="af-gl-contact-cell">
                    <span class="af-gl-contact-label">${GLI.call} Телефон</span>
                    <div class="af-gl-contact-value-row">
                        <span id="phoneunhidden" class="af-gl-contact-value">скрыто</span>
                        <span id="phoneIdentityStatus" class="af-gl-identity-status"></span>
                        <span class="af-gl-icon-btn" id="getusrphone" title="Скопировать">${GLI.copy}</span>
                    </div>
                </div>
            </div>

            <!-- Страна, язык, местное время, разница с Москвой -->
            <div class="af-gl-facts">
                <div class="af-gl-fact">
                    <span class="af-gl-fact-label">${GLI.pin} Страна</span>
                    <span id="usrCountry" class="af-gl-fact-value">—</span>
                </div>
                <div class="af-gl-fact">
                    <span class="af-gl-fact-label">${GLI.globe} Язык</span>
                    <span id="usrServLang" class="af-gl-fact-value">—</span>
                </div>
                <div class="af-gl-fact">
                    <span class="af-gl-fact-label"><span id="dayIcon" class="af-gl-day-icon">${GLI.clock}</span> Местное</span>
                    <span id="localTime" class="af-gl-fact-value af-gl-fact-num">—</span>
                </div>
                <div class="af-gl-fact">
                    <span class="af-gl-fact-label">К Москве</span>
                    <span class="af-gl-fact-value af-gl-fact-num"><span id="UTCtoMSK">—</span><small>UTC <span id="utcOffset">—</span></small></span>
                </div>
            </div>
        </div>

        <div id="serviceSectionTitle" class="af-gl-section-title">
            <span>${GLI.sparkles} Услуги</span><span id="serviceCount" class="af-gl-count" hidden></span>
            <div class="af-gl-section-line"></div>
        </div>
        <div id="serviceList" class="af-gl-scrollable">
            <div id="servicetable" class="af-gl-services-grid"></div>
        </div>

        <div id="complektSectionTitle" class="af-gl-section-title" style="margin-top: 4px;">
            <span>${GLI.cube} Комплектации</span>
            <div class="af-gl-section-line"></div>
        </div>
        <div id="complektList" class="af-gl-scrollable">
            <div id="complekttable"></div>
        </div>
    </div>
</div>`;

const win_Timetable = `
<div class="af-gl-wrapper" style="width: 440px;">
    <div class="af-gl-panel">
        <div class="af-gl-header chmaf-drag-handle" id="HeadTimetable" style="cursor: grab; justify-content: space-between;">
            <span style="font-weight: 700; font-size: 15px;">${GLI.calendar} Расписание<span id="timetableOwner" style="display:block; margin-top:2px; color:#94a3b8; font-size:12px; font-weight:500;"></span></span>
            <button class="af-gl-btn af-gl-btn-icon" id="hideMeTT" style="color: #ef4444; min-width: 34px;">${GLI.close}</button>
        </div>
        <div class="af-gl-row" style="justify-content: center; gap: 10px;">
            <button class="af-gl-btn" id="getlessonpast" style="flex:1;">Прошедшие</button>
            <button class="af-gl-btn" id="getlessonfuture" style="flex:1;">Предстоящие</button>
        </div>
        <div id="timetableinfo" class="af-gl-scrollable" style="margin-top: 10px;">
            <div id="timetabledata" style="text-align: center;"></div>
        </div>
    </div>
</div>`;

const win_Complectations = `
<div class="af-gl-wrapper" style="width: 480px;">
    <div class="af-gl-panel">
        <div class="af-gl-header chmaf-drag-handle" id="headComplectations" style="cursor: grab; justify-content: space-between;">
            <span style="font-weight: 700; font-size: 15px;">${GLI.cube} Комплектации</span>
            <button class="af-gl-btn af-gl-btn-icon" id="hideComplecations" style="color: #ef4444; min-width: 34px;">${GLI.close}</button>
        </div>
        <div id="cmplInfo" class="af-gl-scrollable">
            <div id="cmplData"></div>
        </div>
    </div>
</div>`;

// --- ИНИЦИАЛИЗАЦИЯ ОКОН ---
const wintServices = typeof createWindow === 'function' ? createWindow('AF_Service', 'winTopService', 'winLeftService', win_serviceinfo) : null;
const wintTimetable = typeof createWindow === 'function' ? createWindow('AF_Timetable', 'winTopTimetable', 'winLeftTimetable', win_Timetable) : null;
const wintComplectations = typeof createWindow === 'function' ? createWindow('AF_Complectations', 'winTopComplectations', 'winLeftComplectations', win_Complectations) : null;

// --- УТИЛИТЫ И ХЕЛПЕРЫ ---
const userinfoNotify = (text, type = 'message') => {
    if (typeof createAndShowButton === 'function') createAndShowButton(text, type);
};

const getStudentId = () => {
    const userId = document.getElementById('idstudent')?.value.trim() || '';
    if (/^\d+$/.test(userId)) return userId;
    userinfoNotify(userId ? 'ID должен состоять из цифр' : 'Введите ID ученика или преподавателя', 'warning');
    return null;
};

/**
 * Чей профиль сейчас в карточке. Кнопки внутри карточки (контакты, логинер) работают
 * с ним, а не с полем ввода: там уже может быть набран следующий ID.
 */
const getCardUserId = () => stid || getStudentId();

/** В поле набран другой ID, а карточка ещё от прежнего: приглушаем её и говорим, чья она. */
function syncCardOwner() {
    const typed = document.getElementById('idstudent')?.value.trim() || '';
    const other = Boolean(stid && typed && typed !== stid);
    const note = document.getElementById('cardOtherId');
    note.hidden = !other;
    note.textContent = other ? `Открыт ${stid}, нажмите поиск, чтобы открыть ${typed}` : '';
    ['basicInfo', 'serviceList', 'complektList'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.style.opacity = other ? '.45' : '';
    });
}

/**
 * Номер текущей загрузки. Новый поиск и «Очистить» его увеличивают, и ответы
 * по прошлому пользователю отбрасываются, а не попадают в чужую карточку.
 */
let userLoadSeq = 0;
const isCurrentLoad = (seq) => seq === userLoadSeq;

const CONTACT_HIDDEN = 'скрыто';
function setContact(elementId, text, value = '') {
    const el = document.getElementById(elementId);
    if (!el) return;
    // Длинная почта переносится после «@», а не посреди слова
    const at = text.indexOf('@') + 1;
    el.replaceChildren(...(at ? [text.slice(0, at), document.createElement('wbr'), text.slice(at)] : [text]));
    el.dataset.value = value; // копируем только настоящее значение, а не «скрыто» или «Не заполнен»
}

// Местное время пересчитывается, пока карточка открыта
let userUtcOffset = null;
function renderUserTime() {
    const signed = (n) => `${n > 0 ? '+' : ''}${String(n).replace('.', ',')}`;
    const known = Number.isFinite(userUtcOffset);
    document.getElementById('utcOffset').textContent = known ? signed(userUtcOffset) : '—';
    document.getElementById('UTCtoMSK').textContent = known ? signed(userUtcOffset - 3) : '—';
    document.getElementById('localTime').textContent = known
        ? new Date(Date.now() + userUtcOffset * 3600000).toISOString().slice(11, 16)
        : '—';

    // Ночью звонить не стоит: показываем это луной вместо солнца
    const hour = known ? Number(document.getElementById('localTime').textContent.slice(0, 2)) : null;
    const isDay = hour >= 9 && hour < 21;
    const icon = document.getElementById('dayIcon');
    icon.innerHTML = !known ? GLI.clock : isDay ? GLI.sun : GLI.moon;
    icon.title = !known ? '' : isDay ? 'У пользователя день' : 'У пользователя ночь или раннее утро';
}
setInterval(() => { if (userUtcOffset !== null) renderUserTime(); }, 10_000);

/** Убирает одноразовый код: он относится к прошлому пользователю. */
let otpSeq = 0;
function resetOtp() {
    otpSeq++;
    clearInterval(otpTimerInterval);
    otpTimerInterval = null;
    document.getElementById('onetimepassout').value = '';
    document.getElementById('otpTimer').style.display = 'none';
}

/** Полностью очищает карточку, чтобы от прошлого пользователя ничего не осталось. */
function resetUserCard() {
    userLoadSeq++;
    stid = null;
    window.flagusertype = '';
    ['usrType', 'usrAge', 'usrName', 'getcurrentstatus', 'mailIdentityStatus', 'phoneIdentityStatus',
        'servicetable', 'complekttable', 'cmplData'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = '';
        });
    ['usrCountry', 'usrServLang'].forEach(id => {
        const el = document.getElementById(id);
        el.textContent = '—';
        el.title = '';
    });
    const card = document.getElementById('basicInfo');
    delete card.dataset.kind;
    delete card.dataset.status;
    document.getElementById('serviceCount').hidden = true;
    ['CrmStatus', 'getcurrentstatus', 'avatarWrapper', 'AF_Timetable', 'AF_Complectations'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    setContact('mailunhidden', CONTACT_HIDDEN);
    setContact('phoneunhidden', CONTACT_HIDDEN);
    lessonsSeq++;
    document.getElementById('timetabledata').innerHTML = '';
    userUtcOffset = null;
    renderUserTime();
    resetOtp();
    syncCardOwner();
}

const openLinkInNewTab = (userId, url) => {
    if (!userId) return;
    window.open(url, '_blank', 'noopener,noreferrer');
};

// 20 с: если service worker «умер», колбэк не придёт, и кнопка осталась бы в состоянии загрузки
const sendMessageAsync = (message) => chmafBgOk(message, 20_000);

// --- ИНИЦИАЛИЗАЦИЯ ОБРАБОТЧИКОВ КНОПОК КОПИРОВАНИЯ (ОДИН РАЗ!) ---
const initCopyButtons = () => {
    const bind = (buttonId, valueId, doneText) => {
        document.getElementById(buttonId)?.addEventListener('click', async () => {
            const value = document.getElementById(valueId)?.dataset.value;
            if (!value) {
                userinfoNotify('Копировать нечего. Чтобы показать контакты, нажмите кнопку с глазом', 'warning');
                return;
            }
            try {
                await copyToClipboard(value);
                userinfoNotify(doneText);
            } catch (e) {
                userinfoNotify('Не удалось скопировать', 'error');
            }
        });
    };
    bind('getusremail', 'mailunhidden', 'Почта скопирована');
    bind('getusrphone', 'phoneunhidden', 'Телефон скопирован');
};
setTimeout(initCopyButtons, 100);

// --- ОСНОВНЫЕ ОБРАБОТЧИКИ СОБЫТИЙ ---
document.getElementById('servicehead')?.addEventListener('dblclick', (a) => {
    if (typeof checkelementtype === 'function' && checkelementtype(a) && localStorage.getItem('dblhidewindow') == '0') {
        document.getElementById('AF_Service').style.display = 'none';
        document.getElementById('butServ')?.classList.remove('active');
    }
});
document.getElementById('hideMeservice')?.addEventListener('click', () => {
    document.getElementById('AF_Service').style.display = 'none';
    document.getElementById('butServ')?.classList.remove('active');
});

document.getElementById('dounhidemailandphone')?.addEventListener('click', async function () {
    this.disabled = true;
    const originalHtml = this.innerHTML;
    this.innerHTML = GLI.loader;
    try {
        const userId = getCardUserId();
        if (!userId) return;
        const seq = userLoadSeq;
        await Promise.all([getUnhideEmail(userId, seq), getUnhidePhone(userId, seq)]);
        await checkEmailAndPhoneIdentity(userId, seq);
    } finally {
        this.disabled = false;
        this.innerHTML = originalHtml;
    }
});

const idstudentField = document.getElementById('idstudent');
if (idstudentField) {
    for (const buttonId in LINK_CONFIG) {
        document.getElementById(buttonId)?.addEventListener('click', () => {
            const userId = getStudentId();
            if (userId) openLinkInNewTab(userId, LINK_CONFIG[buttonId].url(userId));
        });
    }
}

document.getElementById('getonetimepass')?.addEventListener('click', async function () {
    const userId = getStudentId();
    if (!userId) return;
    const outputField = document.getElementById('onetimepassout');
    const timerContainer = document.getElementById('otpTimer');
    const timerText = document.getElementById('otpTimerText');
    const timerCircle = document.getElementById('otpTimerCircle');

    resetOtp();
    const seq = otpSeq;

    this.disabled = true;
    this.innerHTML = GLI.loader;

    try {
        const reqOpts = {
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: `user_id_or_identity_for_one_time_password_form%5BuserIdOrIdentity%5D=${userId}&user_id_or_identity_for_one_time_password_form%5Bgenerate%5D=&user_id_or_identity_for_one_time_password_form%5B_token%5D=null`,
            method: 'POST'
        };
        const response = await sendMessageAsync({
            action: 'getFetchRequest',
            fetchURL: 'https://id.skyeng.ru/admin/auth/one-time-password',
            requestOptions: reqOpts
        });
        if (seq !== otpSeq) return; // пока ждали код, открыли другого пользователя
        const otpMatch = response.fetchansver.match(/Одноразовый пароль: (\d+)\./);
        const otpCode = otpMatch ? otpMatch[1] : 'Не найден';
        outputField.value = otpCode;

        if (otpMatch && typeof startOtpTimer === 'function') {
            startOtpTimer(15, timerContainer, timerText, timerCircle, outputField);
        }
    } catch (e) {
        userinfoNotify(`Код не получен: ${e.message}`, 'error');
    } finally {
        this.disabled = false;
        this.innerHTML = GLI.phone;
    }
});

function startOtpTimer(duration, container, textEl, circleEl, inputEl) {
    const totalDuration = duration;
    let remaining = duration;
    const circumference = 62.83;

    container.style.display = 'flex';
    container.classList.remove('urgent');
    textEl.textContent = remaining;
    circleEl.style.strokeDashoffset = 0;

    otpTimerInterval = setInterval(() => {
        remaining--;
        textEl.textContent = remaining;
        const offset = circumference - (remaining / totalDuration) * circumference;
        circleEl.style.strokeDashoffset = offset;

        if (remaining <= 5) container.classList.add('urgent');

        if (remaining <= 0) {
            clearInterval(otpTimerInterval);
            otpTimerInterval = null;
            container.style.display = 'none';
            inputEl.value = '';
        }
    }, 1000);
}

document.getElementById('AF_Timetable')?.addEventListener('dblclick', (a) => {
    if (typeof checkelementtype === 'function' && checkelementtype(a) && localStorage.getItem('dblhidewindow') == '0') {
        document.getElementById('AF_Timetable').style.display = 'none';
        document.getElementById('timetabledata').innerHTML = "";
    }
});
document.getElementById('hideMeTT')?.addEventListener('click', () => {
    document.getElementById('AF_Timetable').style.display = 'none';
    document.getElementById('timetabledata').innerHTML = "";
});
document.getElementById('hideComplecations')?.addEventListener('click', () => {
    document.getElementById('AF_Complectations').style.display = 'none';
    if (document.getElementById('AF_SpecCommWindow')?.style.display == '') {
        document.getElementById('hideMeSpecComm')?.click();
    }
});

// --- ЛОГИКА ДАННЫХ ПОЛЬЗОВАТЕЛЯ ---
function getUserStatus(sid, seq) {
    return new Promise((resolve, reject) => {
        const fetchURL = `https://id.skyeng.ru/admin/users/${encodeURIComponent(sid)}`;
        const requestOptions = { method: 'GET', headers: { "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" }, credentials: 'include' };

        chrome.runtime.sendMessage({ action: 'getFetchRequest', fetchURL, requestOptions }, (response) => {
            if (!isCurrentLoad(seq)) return resolve(null);
            if (!response || response.success !== true) {
                return reject(new Error(response?.error || "Неизвестная ошибка"));
            }
            const html = response.fetchAnswer || response.fetchansver || '';
            const tableMatch = html.match(/<th[^>]*>\s*Статус\s*<\/th>\s*<td>([^<]+)<\/td>/i);
            const divMatch = html.match(/статус:\s*<strong>([^<]+)<\/strong>/i);
            const looseMatch = html.match(/статус[:\s]*<strong>([^<]+)<\/strong>/i);
            const match = tableMatch || divMatch || looseMatch;

            if (match && match[1]) {
                const status = match[1].trim();
                let lnkToAddStatus = document.getElementById('usrType');
                if (!lnkToAddStatus) return reject(new Error('Элемент #usrType не найден'));

                let lnkForStatus = document.getElementById('userStatusBadge');
                if (lnkForStatus?.matches('button')) { lnkForStatus.remove(); lnkForStatus = null; } // была кнопка «статус ?»
                if (!lnkForStatus) {
                    lnkForStatus = document.createElement('span');
                    lnkForStatus.id = 'userStatusBadge';
                    lnkForStatus.style.cssText = "font-weight: 700; padding: 2px 8px; margin-left: 8px; border-radius: 6px; color: #fff; display: inline-block; font-size: 11px; letter-spacing: 0.05em;";
                    lnkToAddStatus.appendChild(lnkForStatus);
                }

                if (status === 'активный') lnkForStatus.style.backgroundColor = '#22c55e';
                else if (status === 'временно отключен') lnkForStatus.style.backgroundColor = '#ef4444';
                else lnkForStatus.style.backgroundColor = '#64748b';

                lnkForStatus.textContent = status;
                document.getElementById('basicInfo').dataset.status =
                    status === 'активный' ? 'active' : status === 'временно отключен' ? 'blocked' : 'other';
                resolve(status);
            } else {
                reject(new Error('Статус не найден в ответе'));
            }
        });
    });
}

/** Статус аккаунта не прочитался — говорим об этом и даём повторить. */
function showUnknownStatus(userId, seq) {
    if (!isCurrentLoad(seq)) return;
    document.getElementById('userStatusBadge')?.remove();
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.id = 'userStatusBadge';
    badge.textContent = 'статус ?';
    badge.title = 'Не удалось узнать статус аккаунта. Нажмите, чтобы проверить ещё раз';
    badge.style.cssText = 'margin-left:8px; padding:2px 8px; border:0; border-radius:6px; background:#64748b; color:#fff; font:700 11px/1.4 inherit; font-family:inherit; cursor:pointer;';
    badge.onclick = () => {
        badge.disabled = true;
        badge.textContent = 'проверяем…';
        getUserStatus(userId, seq).catch(() => showUnknownStatus(userId, seq));
    };
    document.getElementById('usrType').append(badge);
}

async function checkEmailAndPhoneIdentity(userId, seq) {
    if (!userId || !isCurrentLoad(seq) || window.flagusertype !== "student") return;
    try {
        const response = await sendMessageAsync({ action: 'getFetchRequest', fetchURL: `https://id.skyeng.ru/admin/users/${userId}/update-contacts`, requestOptions: { method: 'GET' } });
        const html = response.fetchansver;
        // Вместо формы могла прийти страница входа: раньше тогда обе галочки были зелёными
        if (!html.includes('identityEmail')) throw new Error('форма контактов не найдена в ответе');
        if (!isCurrentLoad(seq)) return;
        const hasEmail = !html.includes('"identityEmail" disabled data-value=""');
        const hasPhone = !html.includes('"identityPhone" disabled data-value=""');

        // Обновляем статусы прямо в блоках контактов
        const mailStatusEl = document.getElementById('mailIdentityStatus');
        const phoneStatusEl = document.getElementById('phoneIdentityStatus');

        if (mailStatusEl) mailStatusEl.innerHTML = hasEmail ? STATUS_ICONS.VALID : STATUS_ICONS.INVALID;
        if (phoneStatusEl) phoneStatusEl.innerHTML = hasPhone ? STATUS_ICONS.VALID : STATUS_ICONS.INVALID;
    } catch (error) {
        console.error("Не удалось проверить статус identity:", error);
    }
}

async function _fetchAndDisplayPersonalData(pdType, targetElementId, userId, seq) {
    try {
        const response = await sendMessageAsync({ action: 'getFetchRequest', fetchURL: `${API_BASE_URL}/${userId}/personal-data/?pdType=${pdType}&source=persons.profile`, requestOptions: { method: 'GET' } });
        const value = JSON.parse(response.fetchansver)?.data?.value || '';
        if (isCurrentLoad(seq)) setContact(targetElementId, value || 'Не заполнен', value);
    } catch (e) {
        console.error(`Контакт ${pdType} не загрузился:`, e);
        if (isCurrentLoad(seq)) setContact(targetElementId, 'Не загрузилось');
    }
}

const getUnhideEmail = (userId, seq) => _fetchAndDisplayPersonalData('email', 'mailunhidden', userId, seq);
const getUnhidePhone = (userId, seq) => _fetchAndDisplayPersonalData('phone', 'phoneunhidden', userId, seq);

async function fetchServiceConfiguration() {
    try {
        const response = await sendMessageAsync({ action: 'getFetchRequest', fetchURL: 'https://backend.skyeng.ru/api/products/configurations/', requestOptions: { method: 'GET' } });
        servicecontainer = JSON.parse(response.fetchansver);
    } catch (e) {
        console.error('Ошибка конфигурации сервиса:', e.message);
    }
}
fetchServiceConfiguration();

function formatLessonDate(dateString) {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '—';
    // Показываем по МСК независимо от часового пояса оператора (как в TaskCreate)
    const parts = new Intl.DateTimeFormat('ru-RU', {
        timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(date);
    const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${p.day}-${p.month}-${p.year} ${p.hour}:${p.minute}`;
}

const teacherLoginerBtn = (teacherId) => teacherId
    ? `<span class="af-gl-icon-btn af-gl-teacher-loginer" data-loginer-id="${escapeUserinfoHtml(teacherId)}" title="Ссылка-логинер преподавателя">${GLI.key}</span>`
    : '';

const escapeUserinfoHtml = chmafEsc;

function createFutureLessonHTML(lesson, type) {
    const { startedAt, lessonType, educationService = {}, teacher } = lesson;
    const translatedType = LESSONS_CONFIG.LESSON_TYPE_MAP[lessonType] || lessonType;
    const srvTitle = (servicecontainer?.data || []).find(i => i.serviceTypeKey === educationService.serviceTypeKey)?.shortTitle || educationService.serviceTypeKey;
    const tg = teacher?.general;
    const teacherInfo = tg ? `<div style="font-size:12px; color:#86efac; margin-top:6px;">${GLI.alien} ${escapeUserinfoHtml(tg.id)} ${escapeUserinfoHtml(tg.name)} ${escapeUserinfoHtml(tg.surname)}</div>` : '';

    // Раньше у всех прошедших уроков был зашит статус «Прошел»,
    // а STATUS_MAP не использовался. Берём реальный статус из ответа.
    const rawStatus = lesson.status ?? lesson.lessonStatus ?? lesson.classStatus?.status;
    const statusText = rawStatus ? (PAST_LESSONS_CONFIG.STATUS_MAP[rawStatus] || rawStatus) : '';
    const statusColor = rawStatus === 'success' ? '#86efac' : '#fca5a5';
    const statusHTML = type === 'past' && statusText ? `<div style="font-size:12px; margin-top:6px;">Статус: <span style="color:${statusColor}; font-weight:600;">${escapeUserinfoHtml(statusText)}</span></div>` : '';

    return `
        <div style="background: linear-gradient(145deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02)); border: 1px solid rgba(255,215,0,0.15); border-radius: 12px; padding: 12px; margin-bottom: 8px;">
            <div style="margin-bottom:4px; font-size:12px;"><span style="color:#fde047;">${GLI.calendar}</span> ${formatLessonDate(startedAt)} <span style="opacity:.6; font-size:10px;" title="Московское время">МСК</span></div>
            <div style="margin-bottom:4px; font-size:12px;"><span style="color:#7dd3fc;">${GLI.student}</span> ${translatedType}</div>
            <div style="margin-bottom:4px; font-size:12px;"><span style="color:#94a3b8;">${GLI.books}</span> ${escapeUserinfoHtml(educationService.id)} ${escapeUserinfoHtml(srvTitle)}</div>
            ${statusHTML}
            ${teacherInfo}
        </div>`;
}

let lessonsSeq = 0; // показываем только последний запрос: «Прошедшие» и «Предстоящие» могли прийти наоборот
async function fetchAndDisplayLessons(type) {
    const btn = document.getElementById(type === 'future' ? 'getlessonfuture' : 'getlessonpast');
    const out = document.getElementById('timetabledata');
    const userId = getStudentId();
    if (!userId || !btn || !out) return;
    const seq = ++lessonsSeq;
    const name = userId === stid ? document.getElementById('usrName').textContent.trim() : '';
    document.getElementById('timetableOwner').textContent = [name, userId].filter(Boolean).join(' · ');

    btn.disabled = true;
    out.innerHTML = '<div style="padding:20px; color:#94a3b8;">Загрузка...</div>';
    try {
        const response = await sendMessageAsync({ action: 'getFetchRequest', fetchURL: LESSONS_CONFIG.apiUrls[type](userId), requestOptions: { method: 'GET' } });
        const data = cxParse(response.fetchansver, 'crm2.skyeng.ru');
        if (seq !== lessonsSeq) return;
        // Отказ сервера — не «уроков нет»
        cxRefusal(data);
        if (data?.data === undefined) throw new Error('сервер ответил непонятно');
        if (!data.data?.length) {
            out.innerHTML = `<div class="af-gl-empty-state">${type === 'future' ? 'Уроки не запланированы' : 'Уроков еще не было'}</div>`;
            return;
        }
        out.innerHTML = data.data.map(l => createFutureLessonHTML(l, type)).join('');
    } catch (e) {
        if (seq === lessonsSeq) out.innerHTML = `<div class="af-gl-empty-state" style="color:#fca5a5;">Уроки не загрузились: ${chmafEsc(e?.message || 'сбой связи')}</div>`;
    } finally {
        btn.disabled = false;
    }
}

document.getElementById('getlessonfuture')?.addEventListener('click', () => fetchAndDisplayLessons('future'));
document.getElementById('getlessonpast')?.addEventListener('click', () => fetchAndDisplayLessons('past'));

document.getElementById('changeLocaleLng')?.addEventListener('click', async function () {
    // Только открытая карточка: в поле уже может быть набран другой человек
    const userId = stid;
    if (!userId) {
        userinfoNotify('Сначала откройте карточку: введите ID и нажмите поиск', 'warning');
        return;
    }
    this.disabled = true; this.innerHTML = GLI.loader;
    try {
        await sendMessageAsync({
            action: 'getFetchRequest',
            fetchURL: `https://backend.skyeng.ru/api/persons/general/${userId}`,
            requestOptions: { method: 'PUT', body: JSON.stringify({ serviceLocale: 'ru' }), headers: { 'Content-Type': 'application/json' } }
        });
        userinfoNotify(`Язык изменён на русский: ${userId}`, 'success');
        this.innerHTML = GLI.check;
        if (stid === userId) document.getElementById('usrServLang').textContent = 'ru';
    } catch (e) {
        this.innerHTML = GLI.close;
        userinfoNotify(`Язык не изменён: ${e.message}`, 'error');
    } finally {
        setTimeout(() => {
            this.innerHTML = GLI.globe;
            this.disabled = false;
            // Язык уже русский — кнопка не нужна, как и при открытии карточки
            if (document.getElementById('usrServLang').textContent === 'ru') this.style.display = 'none';
        }, 2000);
    }
});

/** «RU» → «Россия». Незнакомый код показываем как есть. */
function countryName(code) {
    if (!code) return '—';
    try {
        return new Intl.DisplayNames(['ru'], { type: 'region' }).of(String(code).toUpperCase()) || code;
    } catch (_) {
        return code;
    }
}

const yearsWord = (n) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return 'год';
    return m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'года' : 'лет';
};

async function getusernamecrm(sid, seq) {
    const res = await sendMessageAsync({
        action: 'getFetchRequest',
        fetchURL: `https://backend.skyeng.ru/api/persons/${sid}?crm2=true&debugParam=person-page`,
        requestOptions: { method: 'GET' }
    });

    const data = JSON.parse(res.fetchansver).data;
    if (!isCurrentLoad(seq)) return null;
    if (!data) throw new Error('Пользователь не найден');
    window.flagusertype = data.type;
    const isStudent = data.type === "student";

    document.getElementById('usrName').textContent = [data.name, data.surname].filter(Boolean).join(' ');
    const typeEl = document.getElementById('usrType');
    typeEl.innerHTML = isStudent
        ? `<span style="color:#86efac;"><span class="af-gl-type-emoji">${GLI.student}</span> Ученик</span>`
        : `<span style="color:#7dd3fc;"><span class="af-gl-type-emoji">${GLI.alien}</span> Преподаватель</span>`;

    document.getElementById('basicInfo').dataset.kind = isStudent ? 'student' : 'teacher';

    const countryEl = document.getElementById('usrCountry');
    countryEl.textContent = countryName(data.country);
    countryEl.title = data.country || '';

    const avatarWrapper = document.getElementById('avatarWrapper');
    const avatarEl = document.getElementById('useravatar');
    // Раньше URL проверялся жёстким шаблоном «/<цифры>/<hex>» до конца строки:
    // стоило CDN добавить расширение (.jpg/.webp), параметры (?v=…) или поменять
    // формат имени — аватар молча пропадал. Теперь принимаем любой https-адрес
    // на домене skyeng, а если картинка не загрузилась — просто прячем блок.
    // Пока фото не загрузилось (или его нет) — инициалы
    avatarWrapper.style.display = 'flex';
    avatarEl.style.display = 'none';
    document.getElementById('userInitials').textContent =
        [data.name, data.surname].map(part => [...String(part || '').trim()][0] || '').join('').toUpperCase() || '?';
    avatarEl.onload = null;
    avatarEl.onerror = null;

    let avatarSrc = null;
    try {
        const u = new URL(String(data.avatarUrl || ''));
        if (u.protocol === 'https:' && /(^|\.)skyeng\.ru$/.test(u.hostname)) avatarSrc = u.href;
    } catch (_) { /* пустой или кривой URL — аватара нет */ }

    if (avatarSrc) {
        avatarEl.onload = () => { avatarEl.style.display = ''; };
        avatarEl.onerror = () => {
            avatarEl.style.display = 'none';
            console.warn('[Userinfo] Аватар не загрузился:', avatarSrc);
        };
        avatarEl.src = avatarSrc;
    } else if (data.avatarUrl) {
        console.warn('[Userinfo] Неожиданный адрес аватара:', data.avatarUrl);
    }

    let ageText = 'возраст не указан';
    let ageKind = 'unknown';
    if (data.birthday) {
        // Полный возраст с учётом месяца и дня: раньше считалась только разница
        // годов, и 17-летний ученик с ДР в конце года показывался совершеннолетним.
        const [by, bm, bd] = String(data.birthday).split('-').map(Number);
        const now = new Date();
        let age = now.getFullYear() - by;
        if (now.getMonth() + 1 < bm || (now.getMonth() + 1 === bm && now.getDate() < bd)) age--;
        if (age >= 0 && age < 99) {
            ageText = `${age} ${yearsWord(age)}`;
            ageKind = age < 18 ? 'minor' : 'adult';
        }
    }
    const ageEl = document.getElementById('usrAge');
    ageEl.textContent = ageText;
    ageEl.dataset.age = ageKind;
    ageEl.title = ageKind === 'minor' ? 'Несовершеннолетний' : '';

    const elsToHide = ['checkBalance', 'partialPaymentinfo', 'subscriptioninfo', 'getPastAndFutureLessons', 'complekttable', 'newTrm', 'butTeacherNabor', 'personalteacherpage', 'serviceList', 'complektList', 'serviceSectionTitle', 'complektSectionTitle'];
    elsToHide.forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });

    if (isStudent) {
        ['checkBalance', 'partialPaymentinfo', 'subscriptioninfo', 'getPastAndFutureLessons', 'complekttable', 'serviceList', 'complektList', 'serviceSectionTitle', 'complektSectionTitle'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = '';
        });
        document.getElementById('usrAge').style.display = '';
    } else {
        ['newTrm', 'butTeacherNabor', 'personalteacherpage'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = '';
        });
        document.getElementById('usrAge').style.display = 'none';
        document.getElementById('servicetable').innerHTML = '';
    }

    const locale = data.serviceLocale || "";
    document.getElementById('usrServLang').textContent = locale || "—";
    document.getElementById('changeLocaleLng').style.display = locale === "ru" ? "none" : "";

    // Без часового пояса раньше падала вся загрузка: услуги не открывались из-за одного поля
    const offset = data.utcOffset;
    userUtcOffset = offset === null || offset === undefined || offset === '' || !Number.isFinite(Number(offset))
        ? null
        : Number(offset);
    renderUserTime();

    return data;
}

async function crmstatus(userId, seq) {
    const statusEl = document.getElementById('getcurrentstatus');
    const crmEl = document.getElementById('CrmStatus');
    statusEl.style.display = 'none';
    statusEl.title = '';
    crmEl.style.display = 'none';
    crmEl.onclick = null;

    try {
        const res = await sendMessageAsync({
            action: 'getFetchRequest',
            fetchURL: `https://customer-support.skyeng.ru/task/user/${userId}`,
            requestOptions: { method: 'GET' }
        });
        const answer = cxParse(res.fetchansver, 'crm2.skyeng.ru');
        cxRefusal(answer);
        if (answer?.data === undefined) throw new Error('сервер ответил непонятно');
        const tasks = answer.data;
        if (!isCurrentLoad(seq)) return;
        let flags = { tpOut: false, tp: false, notTp: false, wait: false, processing: false, operator: '' };

        (Array.isArray(tasks) ? tasks : []).forEach(task => {
            const group = task?.operatorGroup?.name;
            if (group === 'technical_support_outgoing') {
                flags.tpOut = true;
                if (task.status === 'waiting') flags.wait = true;
                // operator бывает null (задача ещё не взята) — раньше это роняло весь статус.
                if (task.status === 'processing') { flags.processing = true; flags.operator = task.operator?.name || ''; }
            } else if (group === 'technical_support_first_line') {
                flags.tp = true;
            } else { flags.notTp = true; }
        });

        if (flags.wait) {
            statusEl.style.display = '';
            statusEl.innerText = 'В ожидании';
            statusEl.className = 'af-gl-badge af-gl-bg-info';
        } else if (flags.processing) {
            statusEl.style.display = '';
            statusEl.innerText = 'Решается';
            statusEl.className = 'af-gl-badge af-gl-bg-danger';
            statusEl.title = flags.operator;
        }

        // Раньше задача исходящей линии терялась, если рядом была задача другого отдела
        let icon = GLI.phoneoff;
        let title = 'Задач техподдержки нет';
        if (flags.tpOut) { icon = GLI.burst; title = 'Есть задача на исходящей линии ТП'; }
        else if (flags.tp) { icon = GLI.wrench; title = 'Есть задача на первой линии ТП'; }

        crmEl.title = title;
        crmEl.style.display = '';
        crmEl.innerHTML = icon;
    } catch (e) {
        console.error('crmstatus error:', e);
        if (!isCurrentLoad(seq)) return;
        // Пропавший значок было не отличить от «ещё грузится»
        crmEl.title = 'Не удалось узнать о задачах. Нажмите, чтобы проверить ещё раз';
        crmEl.style.display = '';
        crmEl.innerHTML = GLI.question;
        crmEl.onclick = () => {
            crmEl.innerHTML = GLI.loader;
            crmEl.onclick = null;
            crmstatus(userId, seq);
        };
    }
}

async function getservices(stidNew, seq) {
    const servTable = document.getElementById('servicetable');
    const compTable = document.getElementById('cmplData');
    const linkTable = document.getElementById('complekttable');

    servTable.innerHTML = '<div class="af-gl-empty-state">Загрузка услуг...</div>';
    compTable.innerHTML = "";
    linkTable.innerHTML = "";

    try {
        // Названия услуг могли не загрузиться при старте — пробуем ещё раз
        if (!servicecontainer) await fetchServiceConfiguration();

        // allSettled: ошибка комплектаций не должна прятать услуги, и наоборот
        const [complectResult, servicesResult] = await Promise.allSettled([
            sendMessageAsync({ action: 'getFetchRequest', fetchURL: `https://backend.skyeng.ru/api/v1/students/${stidNew}/education-service-kits/`, requestOptions: { method: 'GET' } }),
            sendMessageAsync({ action: 'getFetchRequest', fetchURL: `https://backend.skyeng.ru/api/persons/${stidNew}/education-services/`, requestOptions: { method: 'GET' } })
        ]);

        if (!isCurrentLoad(seq)) return;

        try {
        if (complectResult.status === 'rejected') throw complectResult.reason;
        const complectData = JSON.parse(complectResult.value.fetchansver);
        if (complectData.data.length > 0) {
            linkTable.innerHTML += `<div id="openOneComplectation" class="af-gl-card cursor-pointer af-gl-bg-success" style="text-align:center; margin-bottom: 8px; padding: 10px; border-radius:10px;">${GLI.check} Есть комплектации <span style="font-size: 11px; opacity: 0.8;">(кликни)</span></div>`;
            document.getElementById('openOneComplectation')?.addEventListener('click', () => {
                const w = document.getElementById('AF_Complectations');
                w.style.display = w.style.display === "none" ? "" : "none";
            });

            complectData.data.forEach(service => {
                // Данные об ученике или наборе бывают пустыми: из-за одной такой раньше не показывались все
                const kitTitle = escapeUserinfoHtml(service.productKit?.title || 'Без названия');
                const ownerId = service.student?.general?.id ?? stidNew;
                if (service.incorrectnessReason == null) {
                    let sHtml = `<table class="af-gl-complect-table">`;
                    (service.educationServices || []).forEach(el => {
                        let formattedText = typeof formatServiceType === 'function' ? formatServiceType(String(el.serviceTypeKey || '')).formattedText : el.serviceTypeKey;
                        sHtml += `<tr>
                            <td><a href="https://crm2.skyeng.ru/persons/${ownerId}/services/${el.id}" target="_blank" style="color:inherit; text-decoration:none;">${el.id}</a></td>
                            <td>${formattedText}</td>
                            <td style="color: #fde047; font-weight: 700;">${el.balance ?? '—'}</td>
                            <td><span class="af-gl-sync-btn" data-srvid="${el.id}" title="Синхронизировать">${GLI.refresh}</span></td>
                        </tr>`;
                    });
                    sHtml += `</table>`;

                    let opNote = service.operatorNote ? `title="${String(service.operatorNote).replace(/"/g, '&quot;')}"` : "";
                    const stageClass = service.stage === "regular_lessons" ? "af-gl-bg-regular" : service.stage === "lost" ? "af-gl-bg-lost" : "af-gl-bg-success";

                    compTable.innerHTML += `<div class="af-gl-complect-card" style="margin-bottom:10px;">
                        <div class="af-gl-complect-header ${stageClass}" ${opNote}>
                            ${GLI.cube} [${service.id}] ${kitTitle}
                            <div style="font-size: 11px; opacity: 0.8; margin-top: 4px; font-weight: 500;">
                                ${service.stage === "regular_lessons" ? "Регулярные занятия" : service.stage === "lost" ? "Потерянная" : service.stage}
                            </div>
                        </div>
                        ${sHtml}
                    </div>`;
                } else {
                    compTable.innerHTML += `<div class="af-gl-complect-card" style="margin-bottom:10px; text-align:center; border: 1px solid rgba(220, 20, 60, 0.3); background: linear-gradient(145deg, rgba(220, 20, 60, 0.1), rgba(220, 20, 60, 0.05));">
                        <div style="color: #fca5a5; font-weight: 600; font-size: 13px;">${GLI.alert} [${service.id}] '${kitTitle}' — некорректна</div>
                    </div>`;
                }
            });

            document.querySelectorAll('.af-gl-sync-btn').forEach(btn => {
                btn.onclick = async function () {
                    const srvId = this.getAttribute('data-srvid');
                    this.innerHTML = GLI.loader;
                    try {
                        const gToken = await getToken();
                        if (!gToken) throw new Error('нет токена CRM — откройте любую страницу CRM и повторите');
                        await sendMessageAsync({
                            action: 'getFetchRequest',
                            fetchURL: `https://skysmart-core.skyeng.ru/api/v1/academic-activity/upsert-education-service-history/${srvId}`,
                            requestOptions: { headers: { "accept": "application/json, text/plain, */*", "authorization": `Bearer ${gToken}` }, method: "POST", mode: "cors" }
                        });
                        this.innerHTML = GLI.check;
                        setTimeout(() => this.innerHTML = GLI.refresh, 3000);
                    } catch (response) {
                        if (typeof createAndShowButton === 'function') createAndShowButton('Не удалось выполнить запрос: ' + (/HTTP 401/.test(response?.message || '')
                            ? 'токен CRM устарел — обновите страницу CRM и повторите'
                            : (response?.error || response.message)), 'error');
                        this.innerHTML = GLI.close;
                        setTimeout(() => this.innerHTML = GLI.refresh, 3000);
                    }
                };
            });
        } else {
            linkTable.innerHTML += `<div class="af-gl-empty-state af-gl-empty-line" style="border-color: rgba(220, 20, 60, 0.3); color: #fca5a5;">${GLI.close} Нет комплектаций</div>`;
        }

        } catch (e) {
            console.error('Комплектации не загрузились:', e);
            linkTable.innerHTML = `<div class="af-gl-empty-state" style="color: #fca5a5;">${GLI.close} Комплектации не загрузились</div>`;
        }

        if (servicesResult.status === 'rejected') throw servicesResult.reason;
        const data = JSON.parse(servicesResult.value.fetchansver);
        if (data.data.length > 0) {
            let htmlStr = '';
            let lostHtml = '';
            let lostCount = 0;
            let srvKeyMap = new Map((servicecontainer?.data || []).map(d => [d.serviceTypeKey, d.shortTitle]));

            data.data.forEach((service) => {
                if (srvKeyMap.has(service.serviceTypeKey)) service.serviceTypeKey = srvKeyMap.get(service.serviceTypeKey);
                if (service.student?.general?.id != stidNew || service.incorrectnessReason != null) return;

                const sType = service.serviceTypeKey;
                const ignoreTypes = ["Англ Talks 15 min", "Skyeng Space", "Групповые онлайн-мероприятия Life", "Скрининг", "Англ adult АЯ Даунсейл"];
                if (ignoreTypes.includes(sType)) return;

                let statusClass, statusText, statusIcon;
                const balanceHtml = `<div class="af-gl-service-balance${Number(service.balance) > 0 ? '' : ' is-empty'}">${GLI.coin}<span>Баланс</span><b>${escapeUserinfoHtml(service.balance)}</b></div>`;

                if (service.stage === "after_trial" || service.stage === "before_call") {
                    statusClass = 'af-gl-status-vu'; statusText = 'Этап ВУ'; statusIcon = GLI.bolt;
                    htmlStr += `<div class="af-gl-service-card">
                        <div class="af-gl-service-header">
                            <span class="af-gl-service-status ${statusClass}">${statusIcon} ${statusText}</span>
                            <span class="af-gl-service-id">#${service.id} <span class="af-gl-icon-btn af-gl-copy-sid" data-sid="${service.id}" title="Копировать ID">${GLI.copy}</span></span>
                        </div>
                        <div class="af-gl-service-type">${GLI.bulb} ${escapeUserinfoHtml(sType)}</div>
                        ${balanceHtml}
                    </div>`;
                } else if (service.stage === "regular_lessons") {
                    statusClass = 'af-gl-status-regular'; statusText = 'Регулярные'; statusIcon = '';
                    const tg = service.teacher?.general;
                    const ttg = service.temporaryTeacher?.general;
                    const t = tg
                        ? `<div class="af-gl-service-teacher"><span>${GLI.alien} ${escapeUserinfoHtml(tg.id)}, ${escapeUserinfoHtml(tg.name)} ${escapeUserinfoHtml(tg.surname)}</span>${teacherLoginerBtn(tg.id)}</div>`
                        : `<div class="af-gl-service-teacher missing">${GLI.alien} Не закреплен!</div>`;
                    const tmp = ttg
                        ? `<div class="af-gl-service-teacher" style="margin-top:6px; background: rgba(253, 224, 71, 0.08); border-color: rgba(253, 224, 71, 0.2); color: #fde047;"><span>${GLI.hourglass} ${escapeUserinfoHtml(ttg.id)}, ${escapeUserinfoHtml(ttg.name)}</span>${teacherLoginerBtn(ttg.id)}</div>`
                        : '';
                    htmlStr += `<div class="af-gl-service-card">
                        <div class="af-gl-service-header">
                            <span class="af-gl-service-status ${statusClass}">${statusIcon} ${statusText}</span>
                            <span class="af-gl-service-id">#${service.id} <span class="af-gl-icon-btn af-gl-copy-sid" data-sid="${service.id}" title="Копировать ID">${GLI.copy}</span></span>
                        </div>
                        <div class="af-gl-service-type">${GLI.bulb} ${escapeUserinfoHtml(sType)}</div>
                        ${balanceHtml}
                        ${t}${tmp}
                    </div>`;
                } else if (service.stage === "lost") {
                    statusClass = 'af-gl-status-lost'; statusText = 'Потерянная'; statusIcon = GLI.skull;
                    lostCount++;
                    // Потерянные копим отдельно и показываем свёрнутыми под основными
                    lostHtml += `<div class="af-gl-service-card af-gl-service-card-lost">
                        <div class="af-gl-service-header">
                            <span class="af-gl-service-status ${statusClass}">${statusIcon} ${statusText}</span>
                            <span class="af-gl-service-id">#${service.id} <span class="af-gl-icon-btn af-gl-copy-sid" data-sid="${service.id}" title="Копировать ID">${GLI.copy}</span></span>
                        </div>
                        <div class="af-gl-service-type">${GLI.bulb} ${escapeUserinfoHtml(sType)}</div>
                    </div>`;
                }
            });

            if (lostCount > 0) {
                htmlStr += `<details class="af-gl-lost-group">
                    <summary>
                        <span>${GLI.skull} Потерянные услуги</span>
                        <span class="af-gl-lost-count">${lostCount}</span>
                    </summary>
                    <div class="af-gl-services-grid af-gl-lost-grid">${lostHtml}</div>
                </details>`;
            }

            const activeCount = (htmlStr.match(/class="af-gl-service-card"/g) || []).length;
            const countEl = document.getElementById('serviceCount');
            countEl.textContent = String(activeCount);
            countEl.hidden = !activeCount;

            servTable.innerHTML = htmlStr || '<div class="af-gl-empty-state">Нет отображаемых услуг</div>';

            document.querySelectorAll('.af-gl-copy-sid').forEach(btn => {
                btn.onclick = function (e) {
                    e.stopPropagation();
                    const sid = this.dataset.sid;
                    if (typeof copyToClipboard === 'function') copyToClipboard(sid);
                    if (typeof createAndShowButton === 'function') createAndShowButton(`ID услуги ${sid} скопирован`, 'message');
                    this.innerHTML = GLI.check;
                    setTimeout(() => this.innerHTML = GLI.copy, 1200);
                };
            });
        } else {
            servTable.innerHTML = `<div class="af-gl-empty-state" style="border-color: rgba(220, 20, 60, 0.3);"><div style="font-size: 24px; margin-bottom: 8px;">${GLI.inbox}</div><div style="color: #fca5a5; font-weight: 600;">Услуг не найдено</div></div>`;
        }
    } catch (e) {
        console.error('getservices error:', e);
        if (!isCurrentLoad(seq)) return;
        servTable.innerHTML = `<div class="af-gl-empty-state" style="color: #fca5a5;">${GLI.close} Ошибка загрузки услуг</div>`;
    }
}

async function getuserinfo() {
    const userId = getStudentId();
    if (!userId) return;

    resetUserCard();
    stid = userId;
    syncCardOwner();
    const seq = userLoadSeq;
    const servTable = document.getElementById('servicetable');
    servTable.innerHTML = '<div class="af-gl-empty-state">Загрузка...</div>';

    try {
        const user = await getusernamecrm(userId, seq);
        if (!user) return; // уже открыли другого пользователя

        if (window.flagusertype === "teacher") servTable.innerHTML = '';

        // Всё сразу, а не по очереди: услуги больше не ждут ответа id.skyeng и CRM.
        // allSettled: ошибка статуса не мешает показать остальное.
        const [statusResult] = await Promise.allSettled([
            getUserStatus(userId, seq),
            crmstatus(userId, seq),
            window.flagusertype === "teacher" ? null : getservices(userId, seq)
        ]);
        if (statusResult.status === 'rejected') {
            console.warn('Статус пользователя не получен:', statusResult.reason);
            showUnknownStatus(userId, seq);
        }
    } catch (err) {
        console.error('Ошибка загрузки данных пользователя:', err);
        if (!isCurrentLoad(seq)) return;
        servTable.innerHTML = `<div class="af-gl-empty-state" style="color: #fca5a5;">${GLI.close} ${escapeUserinfoHtml(err.message)}</div>`;
        // После преподавателя блок услуг скрыт — без этого ошибку не было видно
        document.getElementById('serviceList').style.display = '';
    }
}

document.getElementById('getidstudent')?.addEventListener('click', () => getuserinfo());
document.getElementById('cardOtherId')?.addEventListener('click', () => getuserinfo());

idstudentField?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    getuserinfo();
});

idstudentField?.addEventListener('paste', (e) => {
    const text = e.clipboardData?.getData('text')?.trim() || '';
    // Как в окне «ID У/П»: достаём ID из «ID: 123456» или ссылки, если число там одно
    const numbers = text.match(/\d{4,}/g) || [];
    const id = /^\d+$/.test(text) ? text : (numbers.length === 1 ? numbers[0] : null);

    e.preventDefault();
    if (!id) {
        userinfoNotify('В буфере обмена нет ID', 'warning');
        return;
    }
    idstudentField.value = id;
    getuserinfo();
});
idstudentField?.addEventListener('input', () => {
    const digits = idstudentField.value.replace(/\D/g, '');
    if (digits !== idstudentField.value) idstudentField.value = digits;
    syncCardOwner();
});

document.getElementById('clearservinfo')?.addEventListener('click', () => {
    if (idstudentField) idstudentField.value = '';
    resetUserCard();
});

document.getElementById('catchathistory')?.addEventListener('click', () => {
    const userId = getStudentId();
    if (!userId) return;

    // Кнопка истории работает как переключатель: открытое окно она закрывала
    const history = document.getElementById('AF_ChatHis');
    if (!history || getComputedStyle(history).display === 'none') {
        if (typeof getopennewcatButtonPress === 'function') getopennewcatButtonPress();
        else document.getElementById('opennewcat')?.click();
    }
    const cInput = document.getElementById('chatuserhis');
    if (cInput) cInput.value = userId;
    document.getElementById('btn_search_history')?.click();
});

// Без ID раньше открывалась битая страница
const openForUser = (buttonId, makeUrl) => document.getElementById(buttonId)?.addEventListener('click', () => {
    const userId = getStudentId();
    if (userId) openLinkInNewTab(userId, makeUrl(userId));
});
openForUser('crmactivetasks', (id) => `https://crm2.skyeng.ru/persons/${id}/customer-support/list`);
openForUser('newTrm', (id) => `https://trm.skyeng.ru/teacher/${id}`);
openForUser('personalteacherpage', (id) => `https://skyeng.ru/teachers/id/${id}`);

document.getElementById('getPastAndFutureLessons')?.addEventListener('click', () => {
    const tt = document.getElementById('AF_Timetable');
    if (!tt) return;

    const opening = getComputedStyle(tt).display === 'none';
    tt.style.display = opening ? '' : 'none';

    // Уроки грузим только при открытии, а не при закрытии окна.
    if (opening) document.getElementById('getlessonfuture')?.click();
});

// =====================================================================
// 🔑 ОБРАБОТЧИК КНОПКИ "ССЫЛКА-ЛОГИНЕР"
// =====================================================================
// Общая логика ключика: и для пользователя в шапке, и для преподавателей в услугах.
async function runLoginerButton(btn, id) {
    if (!id) {
        if (typeof createAndShowButton === 'function') createAndShowButton('Введите ID для получения ссылки', 'warning');
        return;
    }
    if (btn.classList.contains('is-loading')) return;

    const idleIcon = GLI.key;
    btn.classList.remove('is-success', 'is-error');
    btn.classList.add('is-loading');
    btn.innerHTML = GLI.loader;

    try {
        // Раньше при отсутствии getLoginLink показывалось «скопирована», хотя ничего не произошло.
        if (typeof getLoginLink !== 'function') throw new Error('функция getLoginLink не загружена');
        await getLoginLink(id);

        btn.classList.remove('is-loading');
        btn.classList.add('is-success');
        btn.innerHTML = GLI.check;
        if (typeof createAndShowButton === 'function') createAndShowButton('Ссылка-логинер скопирована', 'message');

    } catch (e) {
        btn.classList.remove('is-loading');
        btn.classList.add('is-error');
        btn.innerHTML = GLI.close;
        if (typeof createAndShowButton === 'function') createAndShowButton('Не удалось получить логинер: ' + (e.message || 'Ошибка'), 'error');

    } finally {
        setTimeout(() => {
            btn.classList.remove('is-success', 'is-error', 'is-loading');
            btn.innerHTML = idleIcon;
        }, 2000);
    }
}

document.getElementById('getloginer')?.addEventListener('click', function () {
    runLoginerButton(this, getCardUserId());
});

// Ключики преподавателей в карточках услуг. Делегирование: карточки
// перерисовываются при каждой загрузке, а обработчик вешается один раз.
document.getElementById('servicetable')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.af-gl-teacher-loginer');
    if (!btn) return;
    e.stopPropagation();
    runLoginerButton(btn, btn.dataset.loginerId);
});