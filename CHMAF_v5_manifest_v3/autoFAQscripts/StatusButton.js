// Красивая кнопка статуса оператора (шапка AutoFAQ + новый фронт в iframe)
(() => {
	const MAP = { 'онлайн': 'online', 'занят': 'busy', 'перерыв': 'break', 'офлайн': 'offline' };
	const key = (t) => MAP[(t || '').trim().toLowerCase()];
	const BTN = '.user_menu-status button.ant-btn, button[class*="operator-status-switcher_currentOperatorStatus__"]';
	const TXT = '.user_menu-status-name, [class*="currentOperatorStatusText"]';
	const ITEM = '.ant-dropdown-menu-item, li[class*="operatorStatusListItem"]';
	const ic = (d) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23000' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E${d}%3C/svg%3E")`;
	const ST = {
		online:  ['#4ade80', '34,197,94',   '74,222,128',  '#15803d', ic("%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='m8 12.5 3 3 5-6'/%3E")],
		busy:    ['#fbbf24', '245,158,11',  '251,191,36',  '#b45309', ic("%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M12 7v5l3 2'/%3E")],
		break:   ['#f87171', '239,68,68',   '248,113,113', '#b91c1c', ic("%3Ccircle cx='12' cy='13' r='7.5'/%3E%3Cpath d='M12 9.5V13l2.2 1.5M4 5.5 7 3M20 5.5 17 3'/%3E")],
		offline: ['#c4b5fd', '139,92,246',  '167,139,250', '#6d28d9', ic("%3Cpath d='M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'/%3E")],
	};
	const sel = (list, suffix = '') => list.split(',').map((s) => s.trim() + suffix).join(',');
	let css = `
${sel(BTN, ':not(#chmaf-x)')}{display:inline-flex !important;align-items:center;gap:7px;height:32px;padding:0 12px 0 10px !important;border-radius:10px !important;font-weight:700 !important;letter-spacing:.2px;
 color:var(--st,#a5b4fc) !important;background:var(--stbg,rgba(129,140,248,.2)) !important;background-color:transparent;border:1px solid var(--stbd,rgba(129,140,248,.45)) !important;
 box-shadow:inset 0 1px 0 rgba(255,255,255,.07);transition:box-shadow .2s,transform .15s;cursor:pointer}
${sel(BTN, ':hover')}{box-shadow:0 0 14px -2px var(--stbd),inset 0 1px 0 rgba(255,255,255,.1);transform:translateY(-1px)}
${sel(BTN, '::before')}{content:"";width:16px;height:16px;flex:none;background:var(--st);-webkit-mask:var(--sticon) center/contain no-repeat;mask:var(--sticon) center/contain no-repeat}
${sel(BTN, ' *')}{color:inherit !important}
${sel(BTN, ' .user_menu-dropdown-icon')}{opacity:.6;font-size:10px}
${sel(ITEM, ':not(#chmaf-x)')}{font-weight:600;border:0 !important;border-bottom:0 !important;box-shadow:none;border-radius:8px;transition:background .15s,box-shadow .15s,transform .15s}

.ant-dropdown-menu-item[data-chmaf-st]{display:flex;align-items:center;gap:8px}
${sel(ITEM, '[data-chmaf-st]::before')}{content:"";display:inline-block;width:16px;height:16px;flex:none;margin-right:8px;vertical-align:middle;background:var(--c);-webkit-mask:var(--sticon) center/contain no-repeat;mask:var(--sticon) center/contain no-repeat;filter:drop-shadow(0 0 4px var(--c))}
${sel(ITEM, '[data-chmaf-st][aria-disabled="true"],')}.ant-dropdown-menu-item-disabled[data-chmaf-st]{opacity:.6}
`;
	for (const [k, [c, rgb, b, dark, i]] of Object.entries(ST)) {
		css += `${sel(BTN, `[data-chmaf-st="${k}"]`)}{--st:${c};--stbg:linear-gradient(180deg,rgba(${rgb},.38),rgba(${rgb},.20)),rgba(20,24,33,.85);--stbd:rgba(${b},.5);--sticon:${i}}
${sel(ITEM, `[data-chmaf-st="${k}"]`)}{--c:${c};--sticon:${i}}
${sel(ITEM, '[data-chmaf-st]:hover:not(.ant-dropdown-menu-item-disabled):not([aria-disabled="true"]):not([class*="ItemDisabled"])')}{background:linear-gradient(90deg,color-mix(in srgb,var(--c) 30%,transparent),color-mix(in srgb,var(--c) 8%,transparent)) !important;box-shadow:0 0 12px -4px var(--c);cursor:pointer}
ul:has(> li[class*="operatorStatusListItem"]),.ant-dropdown-menu{overflow-x:hidden !important}
html.chmaf-light ${sel(BTN, `[data-chmaf-st="${k}"]`).split(',').join(`,html.chmaf-light `)}{--st:${dark}}
`;
	}

	function tag(doc) {
		doc.querySelectorAll(BTN).forEach((btn) => {
			const k = key(btn.querySelector(TXT)?.textContent);
			if (k) { if (btn.dataset.chmafSt !== k) btn.dataset.chmafSt = k; }
			else if (btn.dataset.chmafSt) delete btn.dataset.chmafSt;
		});
		doc.querySelectorAll(ITEM).forEach((li) => {
			const k = key(li.textContent);
			if (k) { if (li.dataset.chmafSt !== k) li.dataset.chmafSt = k; }
			else if (li.dataset.chmafSt) delete li.dataset.chmafSt; // пункт заняли под другой текст
		});
	}

	const seen = new WeakSet();
	function hook(doc) {
		if (!doc || !doc.documentElement) return;
		if (!doc.getElementById('chmaf-status-css')) {
			const st = doc.createElement('style');
			st.id = 'chmaf-status-css';
			st.textContent = css;
			(doc.head || doc.documentElement).appendChild(st);
		}
		// Тему определяет NewYear.js по фону основной страницы; в iframe её сам он не отмечает
		doc.documentElement.classList.toggle('chmaf-light', document.documentElement.classList.contains('ny-light'));
		if (seen.has(doc)) return;
		seen.add(doc);
		// Первое изменение отрабатываем сразу, дальше не чаще 5 раз в секунду: при печати
		// и новых сообщениях страница меняется непрерывно
		let timer = 0, last = 0;
		const run = () => { timer = 0; last = Date.now(); tag(doc); };
		new MutationObserver(() => { if (!timer) timer = setTimeout(run, Math.max(0, 200 - (Date.now() - last))); })
			.observe(doc.documentElement, { childList: true, subtree: true, characterData: true });
		tag(doc);
	}

	function scan() {
		hook(document);
		document.querySelectorAll('iframe').forEach((f) => {
			try { hook(f.contentDocument); } catch { /* чужой origin */ }
		});
	}
	scan();
	setInterval(scan, 1500); // iframe может перезагрузиться
})();
