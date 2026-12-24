// ============================================================
// CRM: кнопки «Открыть задачу» в списке обращений
// ============================================================
(function initCrmTaskButtons() {
	'use strict';

	if (window.__chmafCrmTaskBtnsInitialized) return;
	window.__chmafCrmTaskBtnsInitialized = true;

	const LIST_RE = /\/persons\/(\d+)\/customer-support\/list\/?$/;
	// Короткие ID не ищем в тексте строки: «12» найдётся и в дате, и в сумме
	const MIN_ID_LENGTH_FOR_TEXT_MATCH = 5;

	let tasksUserId = null;   // для кого загружены задачи
	let tasksData = null;     // массив задач или null, пока не загружено
	let tasksErrorAt = 0;     // когда была ошибка загрузки (кэш ошибки на 60с)
	let loadingFor = null;    // ID пользователя, для которого идёт запрос
	let tasksLoadedAt = 0;
	let strangeRows = '';     // строки без задачи, из-за которых уже перезапрашивали список
	const RELOAD_MS = 30000;  // не чаще

	async function loadTasks(userId) {
		loadingFor = userId;
		try {
			const response = await fetch(`https://customer-support.skyeng.ru/task/user/${userId}`, {
				method: 'GET',
				headers: { accept: 'application/json' },
				credentials: 'include'
			});
			if (!response.ok) throw new Error(`HTTP ${response.status}`);

			const json = await response.json();
			if (loadingFor !== userId) return; // пока ждали ответ, открыли другого пользователя

			if (!Array.isArray(json?.data)) throw new Error(json?.error?.message || 'сервер не прислал список задач');
			tasksData = json.data;
			tasksLoadedAt = Date.now();
			tasksUserId = userId;
			tasksErrorAt = 0;
		} catch (error) {
			console.error('[ChMAF:CRM] Не удалось загрузить задачи:', error);
			if (loadingFor === userId) {
				// Пустой список, чтобы не долбить сервер каждую секунду;
				// через 60с попробуем снова (раньше кэш ошибки жил вечно).
				// Если список этого пользователя уже был — остаёмся с ним.
				tasksLoadedAt = Date.now();
				if (tasksUserId !== userId) {
					tasksData = [];
					tasksUserId = userId;
					tasksErrorAt = Date.now();
				}
			}
		} finally {
			if (loadingFor === userId) loadingFor = null;
		}
	}

	function isGroupGrid(grid) {
		const target = grid.children[0]?.lastElementChild?.children[1];
		return Boolean(target && target.textContent.includes('Группа'));
	}

	function taskUrl(userId, taskId) {
		return `https://crm2.skyeng.ru/persons/${userId}/customer-support/task/${taskId}`;
	}

	// Эмодзи вместо SVG: Настройки ChMAF → «Новые иконки → Страницы CRM»
	const crmEmoji = (emoji) => `<text class="chmaf-emo" display="none" x="12" y="12.500" text-anchor="middle" dominant-baseline="central" font-size="19" stroke="none">${emoji}</text>`;
	(() => {
		const style = document.createElement('style');
		style.textContent = '.chmaf-emo{display:none}html.chmaf-emo-on .chmaf-emo{display:inline}html.chmaf-emo-on .chmaf-emo~*{display:none}';
		document.documentElement.append(style);
		const apply = (on) => document.documentElement.classList.toggle('chmaf-emo-on', !!on);
		try {
			chrome.storage.local.get('chmafCrmEmoji', (data) => apply(data?.chmafCrmEmoji));
			chrome.storage.onChanged.addListener((changes) => { if (changes.chmafCrmEmoji) apply(changes.chmafCrmEmoji.newValue); });
		} catch { /* контекст расширения потерян */ }
	})();

	function createTaskButton(userId, task) {
		const btn = document.createElement('a');
		btn.className = 'crm-task-btn';
		btn.dataset.taskId = String(task.id);
		btn.href = taskUrl(userId, task.id);
		btn.title = 'Открыть задачу для просмотра (Ctrl/колесо мыши — в новой вкладке)';
		btn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + crmEmoji('👁️') + '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6"/></svg>';
		btn.style.textDecoration = 'none';
		btn.addEventListener('click', (e) => e.stopPropagation()); // строка на клик по кнопке не реагирует
		return btn;
	}

	/** Задача, номер которой стоит в строке. Номер ищем целиком: «1000001» внутри «91000001» — не он. */
	function taskByText(text) {
		let found = null, at = Infinity;
		for (const task of tasksData) {
			const id = String(task.id);
			if (id.length < MIN_ID_LENGTH_FOR_TEXT_MATCH) continue;
			const index = text.search(new RegExp(`(?<!\\d)${id}(?!\\d)`));
			if (index >= 0 && index < at) { found = task; at = index; }
		}
		return found;
	}

	const groupOf = (task) => String(task?.operatorGroup?.title || '').trim().toLowerCase();

	/**
	 * Сопоставляет задачи со строками и заново сверяет уже стоящие кнопки:
	 * при сортировке и фильтре CRM меняет текст в строке, а кнопка остаётся от прежней задачи.
	 * 1) Номер задачи виден в строке — точное совпадение.
	 * 2) Номера нет — по порядку, но только если строк столько же, сколько задач,
	 *    и в каждой строке та же группа, что у задачи на этом месте.
	 * Иначе кнопки нет: это лучше, чем открыть чужую задачу.
	 */
	function decorate(userId) {
		const grids = Array.from(document.getElementsByTagName('crm-grid')).filter(isGroupGrid);
		if (!grids.length) return;

		const texts = grids.map((grid) => grid.textContent);
		const byText = texts.map(taskByText);
		const inOrder = grids.length === tasksData.length && texts.every((text, i) => {
			const group = groupOf(tasksData[i]);
			return group && text.toLowerCase().includes(group) && (!byText[i] || byText[i] === tasksData[i]);
		});

		const strange = [];
		grids.forEach((grid, i) => {
			const task = byText[i] || (inOrder ? tasksData[i] : null);
			const btn = grid.querySelector('.crm-task-btn');
			if (!task) strange.push(texts[i]);
			if (btn && btn.dataset.taskId === String(task?.id) && btn.href === taskUrl(userId, task.id)) return;
			btn?.remove();
			if (task) grid.append(createTaskButton(userId, task));
		});

		// Незнакомая строка — возможно, задачу создали после загрузки списка
		const key = strange.join('\n');
		if (key && key !== strangeRows && loadingFor !== userId && !document.hidden && Date.now() - tasksLoadedAt > RELOAD_MS) {
			strangeRows = key;
			loadTasks(userId);
		}
	}

	function tick() {
		const match = location.pathname.match(LIST_RE);
		if (!match) return;

		const userId = match[1];

		// Кэш ошибки протух — повторяем запрос к тому же пользователю
		if (tasksUserId === userId && tasksErrorAt && Date.now() - tasksErrorAt > 60000) {
			tasksData = null;
			tasksUserId = null;
			tasksErrorAt = 0;
		}

		if (tasksUserId !== userId) {
			if (loadingFor !== userId) {
				tasksData = null;
				tasksUserId = null;
				strangeRows = '';
				loadTasks(userId);
			}
			return;
		}

		// Список мог перерисоваться (Angular) — кнопки вернутся на место
		if (tasksData) decorate(userId);
	}

	// Раньше интервал отключался после первой загрузки, и при переходе
	// к другому пользователю (без перезагрузки страницы) кнопок не было.
	// Если таблица ещё не отрисовалась к приходу ответа — кнопки не появлялись никогда.
	setInterval(tick, 1000);
	tick();
})();


// ============================================================
// CRM: бейдж «активный / временно отключен» у ID пользователя
// ============================================================
(function () {
	'use strict';

	if (window.__skyUserBlockerInitialized) return;
	window.__skyUserBlockerInitialized = true;

	const ERROR_RETRY_MS = 30000;
	const STATUS_FRESH_MS = 5 * 60 * 1000; // статус могли изменить — проверяем заново
	const STATUS_CACHE_MAX = 200;

	// sid → { status, at, isError }. Angular перерисовывает карточку и стирает
	// бейдж — раньше каждое такое стирание означало новый запрос в id.skyeng.ru.
	const statusCache = new Map();

	let isLoading = false;

	const getUserIdFromUrl = () => {
		const match = location.pathname.match(/\/persons\/(\d+)/);
		return match ? match[1] : null;
	};

	function parseStatus(html) {
		const tableMatch = html.match(/<th[^>]*>\s*Статус\s*<\/th>\s*<td>([^<]+)<\/td>/i);
		const divMatch = html.match(/статус:\s*<strong>([^<]+)<\/strong>/i);
		const looseMatch = html.match(/статус[:\s]*<strong>([^<]+)<\/strong>/i);
		const m = tableMatch || divMatch || looseMatch;
		return m ? m[1].trim() : null;
	}

	// Пилюля: насыщенная заливка, белый текст, лёгкая тень
	const BADGE_STYLES = {
		'активный': { bg: '#1f9d55', shadow: 'rgba(31,157,85,.35)' },
		'временно отключен': { bg: '#d6334f', shadow: 'rgba(214,51,79,.35)' },
		'Загрузка…': { bg: '#1495b0', shadow: 'rgba(20,149,176,.35)' }
	};
	const BADGE_DEFAULT = { bg: '#6c757d', shadow: 'rgba(108,117,125,.3)' };

	// Точку рисует ::before из чужого CSS — инлайн-стилем псевдоэлемент не убрать
	function injectBadgeCss() {
		if (document.getElementById('isUserBlockedCss')) return;
		const style = document.createElement('style');
		style.id = 'isUserBlockedCss';
		style.textContent = '#isUserBlocked::before, #isUserBlocked::after { content: none !important; display: none !important; }';
		(document.head || document.documentElement).appendChild(style);
	}

	function renderBadge(status, sid, title = '') {
		const field = document.querySelector('[data-qa="person-id-field"]');
		if (!field) return;

		injectBadgeCss();
		const container = field.closest('.data-container') || field.parentElement;
		let badge = document.getElementById('isUserBlocked');

		if (!badge) {
			badge = document.createElement('div');
			badge.id = 'isUserBlocked';
			badge.style.cssText = 'display:flex; align-items:center; width:fit-content; margin:4px 0; padding:3px 12px; ' +
				'border:0; border-radius:999px; color:#fff; font-size:12px; font-weight:700; line-height:16px; ' +
				'letter-spacing:.2px; white-space:nowrap;';

			const badges = container.querySelector('.badges');
			if (badges) {
				container.insertBefore(badge, badges);
			} else {
				container.appendChild(badge);
			}
		}

		badge.textContent = status || 'неизвестно';
		badge.title = title;
		badge.dataset.pid = sid;
		const look = BADGE_STYLES[status] || BADGE_DEFAULT;
		badge.style.setProperty('background', look.bg, 'important');
		badge.style.setProperty('color', '#fff', 'important');
		badge.style.setProperty('box-shadow', `0 1px 3px ${look.shadow}`, 'important');
	}

	function rememberStatus(sid, entry) {
		if (statusCache.size >= STATUS_CACHE_MAX && !statusCache.has(sid)) {
			statusCache.delete(statusCache.keys().next().value);
		}
		statusCache.set(sid, { ...entry, at: Date.now() });
	}

	/** Не прочитали. Прежний статус, если был, оставляем: он полезнее слова «ошибка». */
	function rememberFailure(sid, status, title) {
		const before = statusCache.get(sid)?.known;
		rememberStatus(sid, before
			? { status: before, known: before, isError: true, title: `Обновить статус не удалось: ${title}` }
			: { status, isError: true, title });
	}

	function finishRequest(sid, response) {
		isLoading = false;

		if (!response || response.success !== true) {
			const reason = response?.error || 'нет ответа от расширения';
			console.error('[UserBlock] Ошибка:', reason);
			rememberFailure(sid, 'ошибка', `${reason}. Повтор через 30 с.`);
		} else {
			const html = response.fetchAnswer || response.fetchansver || '';
			const status = parseStatus(html);

			if (status) {
				rememberStatus(sid, { status, known: status, isError: false });
			} else {
				console.warn('[UserBlock] Статус не спарсился для', sid);
				rememberFailure(sid, 'статус не найден', 'Страница id.skyeng.ru не содержит статуса — возможно, нужно войти в админку.');
			}
		}

		// Если, пока шёл запрос, открыли другого пользователя — бейдж не трогаем
		if (getUserIdFromUrl() !== sid) return;
		const cached = statusCache.get(sid);
		renderBadge(cached.status, sid, cached.title);
	}

	function checkAndFetch() {
		const sid = getUserIdFromUrl();

		if (!sid) {
			document.getElementById('isUserBlocked')?.remove();
			return;
		}

		const field = document.querySelector('[data-qa="person-id-field"]');
		if (!field) return; // ждём, пока DOM карточки подгрузится

		const badge = document.getElementById('isUserBlocked');
		const cached = statusCache.get(sid);
		const stale = cached && !document.hidden && Date.now() - cached.at > (cached.isError ? ERROR_RETRY_MS : STATUS_FRESH_MS);

		if (cached) {
			// Бейдж стёрт перерисовкой или остался от прошлого пользователя — рисуем из кэша
			if (!badge || badge.dataset.pid !== sid) renderBadge(cached.status, sid, cached.title);
			if (!stale) return; // устаревший показываем, пока не придёт новый
		}

		if (isLoading) return;

		if (!cached) renderBadge('Загрузка…', sid);
		isLoading = true;

		// Заголовки вроде sec-ch-ua / sec-fetch-* браузер выставляет сам и
		// подменить их из fetch нельзя, поэтому их здесь нет.
		const fetchURL = `https://id.skyeng.ru/admin/users/${encodeURIComponent(sid)}`;
		const requestOptions = {
			method: 'GET',
			headers: { accept: 'text/html,application/xhtml+xml' },
			credentials: 'include'
		};

		try {
			chrome.runtime.sendMessage(
				{ action: 'getFetchRequest', fetchURL, requestOptions },
				(response) => {
					const lastError = chrome.runtime.lastError;
					finishRequest(sid, lastError ? { success: false, error: lastError.message } : response);
				}
			);
		} catch (error) {
			// Расширение обновили, а страница старая: без этого isLoading
			// навсегда оставался true и бейдж больше не обновлялся
			finishRequest(sid, { success: false, error: 'расширение обновлено — перезагрузите страницу' });
		}
	}

	// Перехват history.pushState из контент-скрипта не работает: скрипт живёт
	// в изолированном мире и не видит вызовы роутера страницы. Смену адреса
	// ловят popstate (кнопки «назад/вперёд») и интервал.
	window.addEventListener('popstate', checkAndFetch);
	setInterval(checkAndFetch, 800);
	checkAndFetch();
})();