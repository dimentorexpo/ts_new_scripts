/**
 * Troubleshooter.js — video-trouble-shooter.skyeng.ru: кнопка «Диагностика WebRTC» с разбором журнала комнаты и сессий устройств.
 * Остальное — в TroubleshooterUsers.js, TroubleshooterTheme.js и TroubleshooterStats.js.
 */

// ==========================================
// Кнопка диагностики
// ==========================================

if (window.location.href.includes('video-trouble-shooter.skyeng.ru')) {
  // Стили кнопки живут в <style>, а не в inline: hover/focus/active — чистым CSS
  if (!document.getElementById('chmaf-ts-fab-style')) {
    const fabStyle = document.createElement('style');
    fabStyle.id = 'chmaf-ts-fab-style';
    fabStyle.textContent = `
      #webrtc-diag-floating-btn {
        all: initial;
        position: fixed;
        right: 28px;
        bottom: 28px;
        z-index: 999999;
        box-sizing: border-box;
        width: 56px;
        height: 56px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #dbe7ff;
        background: radial-gradient(circle at 30% 22%, #3a5788 0%, #1b283c 68%);
        border: 1px solid #3c4d68;
        border-radius: 50%;
        box-shadow: 0 10px 28px rgba(3, 9, 22, .45), inset 0 1px rgba(255, 255, 255, .12);
        cursor: pointer;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        animation: chmaf-ts-fab-in .35s cubic-bezier(.2, .8, .2, 1) backwards;
        transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease, color .2s ease;
      }
      #webrtc-diag-floating-btn:hover,
      #webrtc-diag-floating-btn:focus-visible {
        color: #fff;
        border-color: #7799e2;
        transform: translateY(-2px) scale(1.05);
        box-shadow: 0 14px 34px rgba(3, 9, 22, .55), 0 0 0 6px rgba(119, 153, 226, .14), inset 0 1px rgba(255, 255, 255, .16);
      }
      #webrtc-diag-floating-btn:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 3px; }
      #webrtc-diag-floating-btn:active { transform: scale(.96); }
      #webrtc-diag-floating-btn svg { width: 26px; height: 26px; pointer-events: none; }
      @keyframes chmaf-ts-fab-in { from { opacity: 0; transform: translateY(14px) scale(.85); } }
      @media (prefers-reduced-motion: reduce) {
        #webrtc-diag-floating-btn { animation: none; transition: none; }
      }
    `;
    (document.head || document.documentElement).appendChild(fabStyle);
  }

  const diagBtn = document.createElement('button');
  diagBtn.type = 'button';
  diagBtn.id = 'webrtc-diag-floating-btn';
  diagBtn.title = 'Диагностика WebRTC';
  diagBtn.setAttribute('aria-label', 'Открыть диагностику WebRTC');
  {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', 'M3 12h4l3-8 4 16 3-8h4'); // «пульс» вместо эмодзи 🔍
    svg.appendChild(path);
    diagBtn.appendChild(svg);
  }

  diagBtn.addEventListener('click', () => {
    runDiagnostics().catch((error) => console.error('[CRMHelper:TS] Диагностика:', error));
  });

  document.body.appendChild(diagBtn);
}

// Функция с длинным кодом диагностики
async function runDiagnostics() {
  const KEY = "__webrtcPremiumDiagnostics";
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  window[KEY]?.destroy();

  // Откуда открыли окно (кнопка 🔍): после закрытия возвращаем туда фокус
  const opener = document.activeElement;

  const controller = new AbortController();
  const { signal } = controller;

  let host;
  let users = [];
  let searchQuery = "";
  let activeTab = "diagnostics";
  let eventsNewestFirst = true;
  let activeHistory = null;

  const NOISE = [
    "зафиксированы проблемы webrtc",
    "plugin handle subscriber'a отсоединен",
    "plugin handle publisher'a отсоединен",
    "состояние dtls подключения изменено",
    "вкладка скрыта",
    "вкладка видима"
  ];

  const ISSUE_RE =
    /таймаут|connectionstatefailed|connectionfailed|janussessioncreatetimeout|переподключается|ошибк[аиуеой]\s*:|ошибка подключения|показано уведомление\s*:\s*hardwareerror|не удалось установить видеосвязь\s*\(камера\)|показано уведомление\s*:\s*(?:не выдан доступ к камере\s*\/\s*микрофону|партн[её]р не выдал доступ к камере\s*\/\s*микрофону)/i;

  const WEBRTC_PROBLEM_RE = /зафиксированы проблемы webrtc/i;

  const VIDEO_ISSUE_RE =
    /не удалось установить видеосвязь\s*\(камера\)|таймаут при установке видеосвязи\s*\(камера партн[её]ра\)/i;

  const PLATFORM_RE =
    /\bandroid\b|\bios\b|\bipados\b|\biphone\b|\bipad\b|\btablet\s+[a-zа-яё0-9]/i;

  const ACCESS_GRANTED_RE =
    /доступ к устройствам получен/i;

  const ROLE_NAME = {
    teacher: "Преподаватель",
    student: "Ученик",
    unknown: "Участник"
  };

  const ROLE_ORDER = {
    teacher: 0,
    student: 1,
    unknown: 2
  };

  const clean = value =>
    String(value ?? "").replace(/\s+/g, " ").trim();

  const unknown = value =>
    !value ||
    /^(undefined|null|n\/a|unknown|неизвестно)$/i.test(clean(value));

  function el(tag, className = "", text) {
    const result = document.createElement(tag);

    if (className) result.className = className;
    if (text !== undefined) result.textContent = text;

    return result;
  }

  function destroy() {
    controller.abort();
    activeHistory?.remove();
    host?.remove();
    if (opener?.isConnected) opener.focus?.({ preventScroll: true });

    if (window[KEY]?.destroy === destroy) {
      delete window[KEY];
    }
  }

  window[KEY] = { destroy };

  async function expandPanels() {
    let expanded = false;

    for (const header of document.querySelectorAll(
      "mat-expansion-panel-header"
    )) {
      if (signal.aborted) return;

      if (header.getAttribute("aria-expanded") !== "true") {
        header.click();
        expanded = true;
        await wait(20);
      }
    }

    if (expanded) await wait(300);
  }

  function findUsers() {
    const marked = [
      ...document.querySelectorAll('th[info-added="true"]')
    ];

    const headers = marked.length
      ? marked
      : [...document.querySelectorAll("th")].filter(th =>
        /\((П|У)\)/i.test(th.innerText || th.textContent || "")
      );

    const result = new Map();

    for (const th of headers) {
      const column = [...th.classList].find(name =>
        name.startsWith("cdk-column-")
      );

      if (!column) continue;

      const id = column.slice("cdk-column-".length);

      if (!id || id === "time" || result.has(id)) continue;

      const title = th.innerText || th.textContent || "";

      result.set(id, {
        id,

        role: /\(П\)/i.test(title)
          ? "teacher"
          : /\(У\)/i.test(title)
            ? "student"
            : "unknown",

        devices: {
          camera: null,
          mic: null,
          cameraStatus: null,
          micStatus: null,

          // Считываем, но нигде визуально не показываем.
          access: null
        },

        codecs: {
          audio: null,
          video: null
        },

        errors: [],
        platforms: [],
        bannedServers: [],

        history: {
          microphone: [],
          codecs: [],
          camera: []
        },

        seenErrors: new Set(),
        seenPlatforms: new Set(),
        seenBannedServers: new Set(),

        // «Зафиксированы проблемы WebRTC» — в список событий не попадают
        // (их слишком много), но общее количество показываем.
        webrtcProblems: [],
        seenWebrtcProblems: new Set(),

        // Периоды подключения с полосы «Устройства пользователя»
        sessions: [],

        lastMicState: null,
        lastMicSource: null,

        // История камеры: имя + статус на момент каждой записи журнала.
        lastCameraKey: null,
        cameraLogSeen: false,

        lastCodecState: {
          audio: null,
          video: null
        }
      });
    }

    return result;
  }

  function parseTime(value) {
    const text = clean(value);

    const date =
      /(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(text);

    const time =
      /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(text);

    if (!time) return null;

    const hours = Number(time[1]);
    const minutes = Number(time[2]);
    const seconds = Number(time[3] || 0);

    if (
      hours > 23 ||
      minutes > 59 ||
      seconds > 59
    ) {
      return null;
    }

    if (!date) {
      return hours * 3600 + minutes * 60 + seconds;
    }

    const day = Number(date[1]);
    const month = Number(date[2]);
    const year = Number(date[3]);

    const parsed = new Date(
      year,
      month - 1,
      day,
      hours,
      minutes,
      seconds
    );

    if (
      parsed.getFullYear() !== year ||
      parsed.getMonth() !== month - 1 ||
      parsed.getDate() !== day
    ) {
      return null;
    }

    return parsed.getTime();
  }

  function compareByTime(a, b, newestFirst = true) {
    const direction = newestFirst ? -1 : 1;

    if (a.sortTime != null && b.sortTime != null) {
      const difference = a.sortTime - b.sortTime;

      if (difference) {
        return difference * direction;
      }
    } else if (a.sortTime != null) {
      return -1;
    } else if (b.sortTime != null) {
      return 1;
    }

    return (a.sequence - b.sequence) * direction;
  }

  /*
   * Получаем логические блоки ячейки без повторного чтения вложенных div.
   * Сохраняем переносы строк: они нужны для записи «Видеосервер: ...».
   */
  function getFragments(cell) {
    const logBlocks = [
      ...cell.querySelectorAll("div.ng-star-inserted")
    ];

    const deepestLogs = logBlocks.filter(block =>
      !block.querySelector("div.ng-star-inserted")
    );

    const leafDivs = [
      ...cell.querySelectorAll("div")
    ].filter(div =>
      !div.querySelector("div") &&
      !deepestLogs.some(block => block.contains(div))
    );

    const elements = [...deepestLogs, ...leafDivs]
      .sort((a, b) => {
        const position = a.compareDocumentPosition(b);

        if (position & Node.DOCUMENT_POSITION_FOLLOWING) {
          return -1;
        }

        if (position & Node.DOCUMENT_POSITION_PRECEDING) {
          return 1;
        }

        return 0;
      });

    if (elements.length) {
      return elements
        .map(element => ({
          element,
          raw: element.innerText || element.textContent || ""
        }))
        .filter(item => clean(item.raw));
    }

    return [{
      element: cell,
      raw: cell.innerText || cell.textContent || ""
    }];
  }

  function readAccess(user, text) {
    const matches = [
      ...text.matchAll(
        /доступ к устройствам (получен|не получен|запрещ[её]н|отклон[её]н)/gi
      )
    ];

    const last = matches.at(-1)?.[1]?.toLowerCase();

    if (last) {
      user.devices.access =
        last === "получен" ? "granted" : "denied";
    }
  }

  function readCameraState(user, text) {
    const matches = [
      ...text.matchAll(
        /камера\s+(включена|выключена|отключена)/gi
      )
    ];

    const last = matches.at(-1)?.[1]?.toLowerCase();

    if (last) {
      user.cameraLogSeen = true;
      user.devices.cameraStatus =
        last.startsWith("включ") ? "on" : "off";
    }
  }

  function readDeviceName(user, line) {
    const match =
      /^(camera|mic)\s*:\s*(.*)$/i.exec(line);

    if (!match) return;

    const key = match[1].toLowerCase();
    const value = clean(match[2]);

    if (key === "camera") {
      // Для камеры пустое значение и "undefined"/"null"
      // означают, что в журнале она сейчас не определена —
      // сбрасываем имя, чтобы история видела переход.
      user.cameraLogSeen = true;
      user.devices.camera = value || null;
      return;
    }

    if (value) {
      user.devices.mic = value;
    }
  }

  /*
   * История камеры: одно состояние (имя + вкл/выкл) = одна запись.
   * Ловим переходы вида «камера была → undefined → снова камера»,
   * а не только последнее значение из журнала.
   */
  function trackCameraHistory(user, context, source) {
    if (!user.cameraLogSeen) return;

    const rawName = user.devices.camera;
    const name = unknown(rawName) ? null : rawName;
    const status = user.devices.cameraStatus;

    const key = `${name ?? "~"}|${status ?? "~"}`;

    if (user.lastCameraKey === key) return;
    user.lastCameraKey = key;

    const label = !name
      ? "Камера: не определена"
      : `Камера: ${name}${status === "on"
        ? " · включена"
        : status === "off"
          ? " · выключена"
          : ""
      }`;

    user.history.camera.push({
      ...context,
      source,
      name,
      // Оригинальное «неправильное» значение журнала (undefined/null/пусто).
      rawName: name ? null : (rawName || ""),
      status,
      isUndefined: !name,
      label
    });
  }

  function readCodec(user, line, context) {
    const match =
      /^(audio|video)\s*:\s*(.*)$/i.exec(line);

    if (!match) return false;

    const type = match[1].toLowerCase();
    const value = clean(match[2]);

    if (!value) return true;

    user.codecs[type] = value;

    const normalized = unknown(value)
      ? "__undefined__"
      : value.toLowerCase();

    if (user.lastCodecState[type] !== normalized) {
      user.lastCodecState[type] = normalized;

      user.history.codecs.push({
        ...context,
        codecType: type,
        value,
        isUndefined: unknown(value),
        label: `${type === "audio" ? "Аудио" : "Видео"
          }: ${unknown(value) ? "не определён" : value
          }`
      });
    }

    return true;
  }

  function readMicrophoneState(
    user,
    text,
    context,
    source
  ) {
    const expression =
      /микрофон\s+(включен|включён|выключен|выключён|отключен|отключён)/gi;

    for (const match of text.matchAll(expression)) {
      const word = match[1].toLowerCase();

      const state =
        word.startsWith("включ") ? "on" : "off";

      user.devices.micStatus = state;

      if (
        user.lastMicState === state &&
        user.lastMicSource === source
      ) {
        continue;
      }

      user.lastMicState = state;
      user.lastMicSource = source;

      user.history.microphone.push({
        ...context,
        state,
        source,
        label: state === "on"
          ? "Микрофон включён"
          : "Микрофон отключён"
      });
    }
  }

  function readBannedServers(user, cell, context) {
    const text =
      cell.innerText || cell.textContent || "";

    const pattern =
      /Бан серверов\s*:\s*(\[[\s\S]*?\])/gi;

    for (const match of text.matchAll(pattern)) {
      let parsed;

      try {
        parsed = JSON.parse(match[1]);
      } catch {
        continue;
      }

      if (!Array.isArray(parsed)) continue;

      const servers = [
        ...new Set(
          parsed
            .filter(item => typeof item === "string")
            .map(item => item.trim())
            .filter(Boolean)
        )
      ];

      // [] и [""] не создают вкладку.
      if (!servers.length) continue;

      const key =
        `${context.time}\u0000${JSON.stringify(servers)}`;

      if (user.seenBannedServers.has(key)) continue;

      user.seenBannedServers.add(key);

      user.bannedServers.push({
        ...context,
        servers
      });
    }
  }

  function readEvents(user, text, context) {
    const entry = `[${context.time}] ${text}`;

    if (
      PLATFORM_RE.test(text) &&
      !user.seenPlatforms.has(entry)
    ) {
      user.seenPlatforms.add(entry);

      user.platforms.push({
        ...context,
        text: entry
      });
    }

    if (text.length < 6) return;

    if (WEBRTC_PROBLEM_RE.test(text)) {
      if (!user.seenWebrtcProblems.has(entry)) {
        user.seenWebrtcProblems.add(entry);
        user.webrtcProblems.push({ ...context });
      }
      return;
    }

    if (
      NOISE.some(phrase =>
        text.toLowerCase().includes(phrase)
      )
    ) {
      return;
    }

    if (
      /call-check/i.test(text) &&
      !/ошибк|failed/i.test(text)
    ) {
      return;
    }

    const isIssue =
      ISSUE_RE.test(text) ||
      (
        /call-check/i.test(text) &&
        /ошибк|failed/i.test(text)
      );

    if (
      isIssue &&
      !user.seenErrors.has(entry)
    ) {
      user.seenErrors.add(entry);

      user.errors.push({
        ...context,
        text: entry
      });
    }
  }

  /*
   * Добавляем видеосервер только из того же блока журнала
   * или непосредственно соседнего элемента того же родителя.
   * Не берём первый попавшийся сервер из всей ячейки.
   */
  function videoEventText(fragments, index) {
    const fragment = fragments[index];
    const text = clean(fragment.raw);

    if (!VIDEO_ISSUE_RE.test(text)) {
      return text;
    }

    const ownServer =
      /видеосервер\s*:\s*([^\n\r]+)/i.exec(fragment.raw);

    if (ownServer) {
      const server = clean(ownServer[1]);

      if (server) {
        const withoutDuplicate =
          text.replace(
            /\s*видеосервер\s*:\s*.+$/i,
            ""
          ).trim();

        return `${withoutDuplicate} · Видеосервер: ${server}`;
      }
    }

    const next = fragments[index + 1];

    if (
      next &&
      fragment.element.parentElement ===
      next.element.parentElement
    ) {
      const match =
        /^\s*видеосервер\s*:\s*(.+?)\s*$/i.exec(
          next.raw
        );

      if (match) {
        return `${text} · Видеосервер: ${clean(match[1])}`;
      }
    }

    return text;
  }

  function microphoneSource(fragments, index) {
    const current = fragments[index];
    const element = current?.element;

    if (!element) return "regular";

    // Если фраза о доступе находится прямо в текущем блоке.
    if (ACCESS_GRANTED_RE.test(current.raw)) {
      return "access";
    }

    // Главное исправление: ищем заголовок именно той раскрывающейся
    // панели, внутри которой находится запись о микрофоне.
    const panel = element.closest("mat-expansion-panel");

    if (panel) {
      const header = panel.querySelector(
        "mat-expansion-panel-header"
      );

      const headerText =
        header?.innerText ||
        header?.textContent ||
        "";

      if (ACCESS_GRANTED_RE.test(headerText)) {
        return "access";
      }
    }

    // Запасной вариант: Angular связывает содержимое панели
    // с заголовком через aria-labelledby.
    const region = element.closest(
      '.mat-expansion-panel-content[role="region"]'
    );

    if (region) {
      const headerId = region.getAttribute("aria-labelledby");
      const header = headerId
        ? document.getElementById(headerId)
        : null;

      const headerText =
        header?.innerText ||
        header?.textContent ||
        "";

      if (ACCESS_GRANTED_RE.test(headerText)) {
        return "access";
      }
    }

    // Для других вариантов разметки оставляем прежнюю
    // осторожную проверку соседнего фрагмента.
    const previous = fragments[index - 1];

    if (
      previous &&
      previous.element.parentElement === element.parentElement &&
      ACCESS_GRANTED_RE.test(previous.raw)
    ) {
      return "access";
    }

    return "regular";
  }

  // ------------------------------------------------------------
  // Периоды подключения с разных устройств — из полосы
  // «Устройства пользователя» над таблицей логов (app-user-agent-timeline).
  // ------------------------------------------------------------
  const TIME_ONLY_RE = /^\d{1,2}:\d{2}(?::\d{2})?$/;

  function ownText(element) {
    let text = "";
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
    }
    return clean(text);
  }

  function minutesOf(time) {
    const [h, m] = String(time).split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
  }

  // Подсказка ds-tooltip создаётся только при наведении (в .cdk-overlay-pane).
  // Имитируем наведение, ждём её и читаем «браузер <br> ОС».
  async function hoverTooltipLines(bar) {
    const label = clean(bar.textContent);
    bar.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
    bar.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));

    let lines = [];
    const started = performance.now();
    while (performance.now() - started < 1200 && !signal.aborted) {
      const tip = [...document.querySelectorAll("ds-tooltip")].pop();
      const content = tip?.querySelector(".content") || tip;
      if (content && clean(content.textContent)) {
        lines = content.innerHTML
          .split(/<br\b[^>]*>/i)
          .map(part => {
            const div = document.createElement("div");
            div.innerHTML = part;
            return clean(div.textContent);
          })
          .filter(Boolean);
        if (!label || lines.some(line => line.toLowerCase().includes(label.toLowerCase()))) break;
      }
      await wait(30);
    }

    bar.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    bar.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    await wait(60);
    return lines;
  }

  async function readDeviceSessions(found) {
    // Разметка страницы (проверено в Chrome):
    // app-user-agent-timeline
    //   .display-inline-f            — ряд пользователя
    //     .p-10.w-85                 — ID
    //     app-timelines .mw-browser-line
    //       [dstooltip].browser      — «Chrome», «Yandex»… (подсказка: версия + ОС)
    //       .justify-between p, p    — время начала и конца
    const timeline = document.querySelector("app-user-agent-timeline");
    if (!timeline) return;

    const rows = [...timeline.querySelectorAll(".display-inline-f")]
      .filter(row => row.querySelector(".p-10") && row.querySelector(".mw-browser-line"));
    if (!rows.length) return;

    // Пока перебираем подсказки — прячем их, чтобы ничего не мигало
    const hideTips = el("style");
    hideTips.textContent = "ds-tooltip{visibility:hidden!important}";
    document.head.append(hideTips);

    try {
      for (const row of rows) {
        if (signal.aborted) return;

        const idNode = row.querySelector(".p-10");
        const id = idNode.dataset.chmafUid || (/(\d{5,})/.exec(idNode.textContent) || [])[1];
        const user = id && found.get(id);
        if (!user) continue;

        const sessions = [];
        for (const line of row.querySelectorAll(".mw-browser-line")) {
          const bar = line.querySelector("[dstooltip], .browser");
          const times = [...line.querySelectorAll(".justify-between p, .justify-between span")]
            .map(node => clean(node.textContent))
            .filter(text => TIME_ONLY_RE.test(text));
          const label = clean(bar?.textContent) || "Браузер";

          let browser = label;
          let os = "";
          if (bar) {
            const lines = await hoverTooltipLines(bar);
            if (lines.length) {
              browser = lines[0];
              os = lines.slice(1).join(" ");
            }
          }

          sessions.push({ label, browser, os, start: times[0] || null, end: times[1] || null });
        }

        user.sessions = sessions;
      }
    } finally {
      hideTips.remove();
    }
  }

  async function collect() {
    await expandPanels();

    // Роли (П)/(У) приходят из CRM асинхронно: если 🔍 нажали сразу
    // после открытия страницы, дожидаемся ответов (не дольше 3 с),
    // иначе участники попадут в «Участник» без роли.
    if (typeof waitForUserBadges === "function") {
      if (typeof addusersinfo === "function") addusersinfo();
      await waitForUserBadges();
    }

    if (signal.aborted) return [];

    const found = findUsers();

    // Новые полосы браузеров (другой урок без перезагрузки) — сразу пометить для тёмной темы
    try { tagBrowserBars(); } catch (error) { /* не критично */ }

    try {
      await readDeviceSessions(found);
    } catch (error) {
      console.warn("[CRMHelper:TS] Не удалось прочитать полосу устройств:", error);
    }

    const rowData = [
      ...document.querySelectorAll("tr.mat-mdc-row")
    ].map((row, index) => {
      const time =
        clean(
          row.querySelector(
            ".cdk-column-time"
          )?.textContent
        ) || "время неизвестно";

      return {
        row,
        time,
        sortTime: parseTime(time),
        originalIndex: index
      };
    });

    const known = rowData.filter(item =>
      item.sortTime != null
    );

    // Хронологию состояний собираем от ранних строк к поздним.
    if (
      known.length > 1 &&
      known[0].sortTime >
      known.at(-1).sortTime
    ) {
      rowData.reverse();
    }

    let sequence = 0;

    for (const item of rowData) {
      if (signal.aborted) return [];

      const cells = [
        ...item.row.querySelectorAll("td")
      ];

      for (const user of found.values()) {
        const cell = cells.find(td =>
          td.classList.contains(
            `cdk-column-${user.id}`
          )
        );

        if (!cell) continue;

        readBannedServers(user, cell, {
          time: item.time,
          sortTime: item.sortTime,
          sequence: sequence++
        });

        const fragments = getFragments(cell);

        for (
          let index = 0;
          index < fragments.length;
          index++
        ) {
          const fragment = fragments[index];

          const context = {
            time: item.time,
            sortTime: item.sortTime,
            sequence: sequence++
          };

          const raw = fragment.raw;
          const text = clean(raw);

          const source = microphoneSource(fragments, index);

          readAccess(user, raw);
          readCameraState(user, raw);

          readMicrophoneState(
            user,
            raw,
            context,
            source
          );

          // Значения устройств и кодеков могут быть
          // отдельными строками одного блока.
          let containsCodec = false;

          for (const line of raw.split(/\r?\n/)) {
            const normalized = clean(line);

            if (
              readCodec(
                user,
                normalized,
                context
              )
            ) {
              containsCodec = true;
            }

            readDeviceName(
              user,
              normalized
            );
          }

          // Фиксируем переходы камеры (имя → undefined → имя,
          // включена/выключена) после разбора всех строк блока.
          trackCameraHistory(user, context, source);

          // Чистые блоки audio:/video: не добавляем в события.
          if (
            !containsCodec ||
            VIDEO_ISSUE_RE.test(text) ||
            ISSUE_RE.test(text)
          ) {
            readEvents(
              user,
              videoEventText(
                fragments,
                index
              ),
              context
            );
          }
        }
      }
    }

    return [...found.values()].sort(
      (a, b) =>
        ROLE_ORDER[a.role] -
        ROLE_ORDER[b.role]
    );
  }

  function microphoneIcon(status) {
    const ns =
      "http://www.w3.org/2000/svg";

    const svg =
      document.createElementNS(ns, "svg");

    svg.setAttribute(
      "viewBox",
      "0 0 24 24"
    );
    svg.setAttribute("width", "22");
    svg.setAttribute("height", "22");
    svg.setAttribute("fill", "none");
    svg.setAttribute(
      "stroke",
      "currentColor"
    );
    svg.setAttribute(
      "stroke-width",
      "1.8"
    );
    svg.setAttribute(
      "stroke-linecap",
      "round"
    );
    svg.setAttribute(
      "stroke-linejoin",
      "round"
    );
    svg.setAttribute(
      "aria-hidden",
      "true"
    );
    svg.classList.add("mic-icon");

    function add(tag, attributes) {
      const element =
        document.createElementNS(ns, tag);

      for (
        const [name, value] of
        Object.entries(attributes)
      ) {
        element.setAttribute(
          name,
          value
        );
      }

      svg.append(element);
    }

    add("rect", {
      x: "9",
      y: "2.5",
      width: "6",
      height: "12",
      rx: "3"
    });

    add("path", {
      d: "M5 10.5a7 7 0 0 0 14 0M12 17.5V21M8.5 21h7"
    });

    if (status === "off") {
      add("path", {
        d: "M3 3l18 18"
      });
    }

    return svg;
  }

  // ─────────────────────────────────────────────
  // Интерфейс
  // ─────────────────────────────────────────────

  // Единый набор контурных иконок вместо эмодзи (❌ ♻️ 🔍)
  const UI_ICONS = {
    close: ["M6 6l12 12", "M18 6L6 18"],
    refresh: ["M20 11a8 8 0 0 0-14.9-3", "M4 4v4h4", "M4 13a8 8 0 0 0 14.9 3", "M20 20v-4h-4"],
    copy: ["M9 9h11v11H9z", "M5 15V5h10"],
    check: ["M5 12.5l4.5 4.5L19 7.5"],
    pulse: ["M3 12h4l3-8 4 16 3-8h4"],
    alert: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 7.5v5", "M12 16h.01"],
    warn: ["M10.3 4.3L2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z", "M12 9.5v4", "M12 17h.01"],
    switch: ["M17 3l4 4-4 4", "M3 7h18", "M7 21l-4-4 4-4", "M21 17H3"],
    repeat: ["M17 2l4 4-4 4", "M3 11V9a4 4 0 0 1 4-4h14", "M7 22l-4-4 4-4", "M21 13v2a4 4 0 0 1-4 4H3"],
    "check-circle": ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M8.5 12.5l2.5 2.5 4.5-5"],
    microphone: ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M19 11a7 7 0 0 1-14 0", "M12 18v3", "M8.5 21h7"],
    "microphone-off": ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M19 11a7 7 0 0 1-14 0", "M12 18v3", "M8.5 21h7", "M3 3l18 18"],
    camera: ["M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z", "M16 10.5l5-3v9l-5-3"],
    "camera-off": ["M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z", "M16 10.5l5-3v9l-5-3", "M3 3l18 18"],
    codecs: ["M4 6h9", "M17 6h3", "M15 4v4", "M4 12h3", "M11 12h9", "M9 10v4", "M4 18h11", "M19 18h1", "M17 16v4"],
    smartphone: ["M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z", "M11 18h2"],
    monitor: ["M4 5h16v11H4z", "M2 20h20"],
    pause: ["M8 5v14", "M16 5v14"]
  };

  function svgIcon(name, size = 16) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of UI_ICONS[name] || []) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  // Иконка + подпись одним элементом
  function iconLabel(icon, text, className = "", size = 14) {
    const node = el("span", className);
    node.append(svgIcon(icon, size), document.createTextNode(text));
    return node;
  }

  host = el("div");
  host.classList.add("chmaf-ts-keep"); // тёмная тема страницы не должна перекрашивать окно диагностики
  host.id =
    "webrtc-premium-diagnostics";

  Object.assign(host.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    pointerEvents: "none"
  });

  const shadow =
    host.attachShadow({
      mode: "open"
    });

  const style = el("style");

  style.textContent = `
    /* Оформление «corporate graphite» — как окна CRM Helper */
    :host {
      color-scheme: dark;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI",
        Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 13.5px;
      color: #e2e8f0;
      -webkit-font-smoothing: antialiased;
    }

    * { box-sizing: border-box; }

    button,
    input { font: inherit; }

    .backdrop {
      position: fixed;
      inset: 0;
      background: rgba(3, 9, 22, .6);
      backdrop-filter: blur(6px);
      pointer-events: auto;
    }

    /* --- Окно --- */
    .panel {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: min(1180px, calc(100vw - 28px));
      max-height: min(88vh, 900px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background:
        radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
        #111827;
      border: 1px solid #344258;
      border-radius: 18px;
      box-shadow: 0 26px 70px rgba(3, 9, 22, .6), inset 0 1px rgba(255, 255, 255, .06);
      pointer-events: auto;
    }

    /* --- Шапка: ❌ слева, заголовок, «Обновить» справа --- */
    .header {
      position: relative;
      margin: 0 20px;
      padding: 16px 0 12px;
      border-bottom: 1px solid rgba(66, 104, 201, .15);
      cursor: grab;
      touch-action: none;
      user-select: none;
    }

    .header::after {
      content: '';
      position: absolute;
      bottom: -1px;
      left: 0;
      width: 40%;
      height: 1px;
      background: linear-gradient(90deg, rgba(66, 104, 201, .6), transparent);
    }

    .header:active { cursor: grabbing; }

    .topline,
    .actions,
    .summary,
    .card-head,
    .card-tools,
    .section-heading,
    .history-head {
      display: flex;
      align-items: center;
    }

    .topline { gap: 8px; }
    .heading { flex: 1; min-width: 0; }

    .card-head,
    .section-heading,
    .history-head {
      justify-content: space-between;
      gap: 12px;
    }

    h1 {
      margin: 0;
      color: #fefefe;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: .01em;
      text-shadow: 0 1px 2px rgba(0, 0, 0, .5);
    }

    .actions { gap: 8px; flex-shrink: 0; }

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 0 12px;
      color: #dce5f5;
      background: #1b283c;
      border: 1px solid #3c4d68;
      border-radius: 9px;
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
      text-shadow: 0 1px 2px rgba(0, 0, 0, .45);
      transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
    }

    .btn:hover:not(:disabled) {
      color: #fff;
      background: #293b56;
      border-color: #7799e2;
      transform: translateY(-1px);
    }

    .btn:disabled { opacity: .55; cursor: wait; }

    .btn-close {
      justify-content: center;
      width: 34px;
      padding: 0;
      font-size: 15px;
      line-height: 1;
      background: rgba(255, 116, 140, .08);
      border-color: rgba(255, 116, 140, .3);
    }

    .btn-close:hover:not(:disabled) {
      background: rgba(255, 116, 140, .16);
      border-color: rgba(255, 116, 140, .55);
    }

    /* --- Содержимое --- */
    .content {
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 14px 20px 18px;
      scrollbar-width: thin;
      scrollbar-color: rgba(66, 104, 201, .4) transparent;
    }

    .content::-webkit-scrollbar,
    .logs::-webkit-scrollbar,
    .history-body::-webkit-scrollbar { width: 4px; }

    .content::-webkit-scrollbar-thumb,
    .logs::-webkit-scrollbar-thumb,
    .history-body::-webkit-scrollbar-thumb { background: rgba(66, 104, 201, .3); border-radius: 8px; }

    /* Вкладки — сегментированный переключатель */
    .tabs {
      display: flex;
      gap: 4px;
      width: fit-content;
      margin-bottom: 12px;
      padding: 4px;
      background: #0d1625;
      border: 1px solid #344258;
      border-radius: 12px;
    }

    .tab {
      height: 32px;
      padding: 0 14px;
      color: #94a3b8;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 8px;
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
      transition: background-color .16s ease, color .16s ease;
    }

    .tab:hover { color: #fff; background: rgba(66, 104, 201, .16); }

    .tab.active {
      color: #fff;
      background: #4268c9;
      border-color: #7293ed;
      box-shadow: 0 4px 12px rgba(58, 96, 205, .3);
    }

    .tab[hidden],
    .tabs[hidden] { display: none; }

    /* Иконки историй в шапке карточки */
    .card-icons { display: flex; gap: 6px; flex: none; }

    .icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      padding: 0;
      color: #a9c0ff;
      background: #1b283c;
      border: 1px solid #3c4d68;
      border-radius: 9px;
      cursor: pointer;
      font-size: 15px;
      line-height: 1;
      transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
    }

    .icon-btn:hover { color: #fff; background: #293b56; border-color: #7799e2; transform: translateY(-1px); }
    .icon-btn:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }

    /* Итог по участнику */
    .verdict {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 12px 16px 0;
    }

    .verdict-chip {
      padding: 4px 10px;
      border: 1px solid;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1.35;
    }

    .verdict-chip.ok    { color: #86efac; background: rgba(69, 199, 52, .12);  border-color: rgba(69, 199, 52, .35); }
    .verdict-chip.bad   { color: #fca5a5; background: rgba(220, 20, 60, .12);  border-color: rgba(220, 20, 60, .38); }
    .verdict-chip.warn  { color: #fdba74; background: rgba(255, 140, 0, .12);  border-color: rgba(255, 140, 0, .38); }
    .verdict-chip.info  { color: #a9c0ff; background: rgba(66, 104, 201, .16); border-color: rgba(119, 153, 226, .45); }
    .verdict-chip.muted { color: #cbd5e1; background: rgba(148, 163, 184, .1); border-color: rgba(148, 163, 184, .28); font-weight: 600; }

    /* Оборудование одной строкой */
    .hw-row { display: flex; flex-wrap: wrap; gap: 6px; }

    .hw-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      min-width: 0;
      padding: 5px 10px;
      color: #e2e8f0;
      background: rgba(0, 0, 0, .22);
      border: 1px solid rgba(66, 104, 201, .18);
      border-radius: 9px;
      font-size: 12.5px;
      cursor: default;
    }

    .hw-chip .hw-name { min-width: 0; max-width: 210px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 600; }
    .hw-chip .hw-status { flex: none; padding: 0 6px; border-radius: 6px; font-size: 11px; font-weight: 800; color: #cbd5e1; background: rgba(148, 163, 184, .15); }
    .hw-chip.good .hw-status { color: #86efac; background: rgba(69, 199, 52, .15); }
    .hw-chip.bad { border-color: rgba(220, 20, 60, .4); }
    .hw-chip.bad .hw-status { color: #fca5a5; background: rgba(220, 20, 60, .18); }
    .hw-chip.warn { border-color: rgba(255, 140, 0, .38); }
    .hw-chip.warn .hw-name { color: #fdba74; }

    .hw-details { margin-top: 8px; }

    /* Итоги сверху */
    .summary {
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 14px;
    }

    .metric {
      display: inline-flex;
      align-items: baseline;
      padding: 7px 12px;
      color: #94a3b8;
      background: #1a2536;
      border: 1px solid #344258;
      border-radius: 10px;
      font-size: 12.5px;
    }

    .metric strong {
      margin-right: 6px;
      color: #fff;
      font-size: 15px;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }

    .search {
      width: min(280px, 100%);
      min-height: 36px;
      margin-left: auto;
      padding: 0 12px;
      color: #edf2fb;
      background: #0d1625;
      border: 1px solid #3a4961;
      border-radius: 10px;
      outline: none;
      transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
    }

    .search::placeholder { color: #7d8ca6; }

    .search:focus {
      background: #142034;
      border-color: #829fff;
      box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
    }

    /* --- Карточки участников --- */
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 365px), 1fr));
      align-items: start;
      gap: 14px;
    }

    .card {
      min-width: 0;
      overflow: hidden;
      background: #1a2536;
      border: 1px solid #344258;
      border-radius: 14px;
    }

    .card-head {
      flex-wrap: wrap;
      padding: 14px 16px;
      background: #162133;
      border-bottom: 1px solid #344258;
    }

    .role {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      width: fit-content;
      margin: 0;
      padding: 3px 11px;
      border: 1px solid;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 700;
    }

    /* Ученик — красный, преподаватель — синий: как подписи (У)/(П) в журнале */
    .role.role-student { color: #fca5a5; background: rgba(220, 20, 60, .12); border-color: rgba(220, 20, 60, .35); }
    .role.role-student::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #fca5a5; }
    .role.role-teacher { color: #a9c0ff; background: rgba(66, 104, 201, .16); border-color: rgba(119, 153, 226, .45); }
    .role.role-teacher::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: #a9c0ff; }
    .role.role-unknown { color: #cbd5e1; background: rgba(148, 163, 184, .12); border-color: rgba(148, 163, 184, .3); }

    .id {
      display: block;
      max-width: 100%;
      margin-top: 5px;
      overflow-wrap: anywhere;
      color: #94a3b8;
      font: 600 12px 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .badges { display: flex; flex-wrap: wrap; gap: 6px; }

    .badge {
      padding: 4px 10px;
      border: 1px solid;
      border-radius: 999px;
      white-space: nowrap;
      font-size: 11.5px;
      font-weight: 700;
    }

    .badge.ok { color: #86efac; background: rgba(69, 199, 52, .12); border-color: rgba(69, 199, 52, .35); }
    .badge.bad { color: #fca5a5; background: rgba(220, 20, 60, .12); border-color: rgba(220, 20, 60, .35); }
    .badge.warn { color: #fdba74; background: rgba(255, 140, 0, .12); border-color: rgba(255, 140, 0, .38); cursor: help; }

    .section { padding: 14px 16px 0; }
    .last-section { padding-bottom: 16px; }

    .section-title {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      margin: 0 0 8px;
      color: #fefefe;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .section-title::after {
      content: '';
      flex: 1;
      height: 1px;
      background: linear-gradient(90deg, rgba(66, 104, 201, .4), transparent);
    }

    .facts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .fact {
      min-width: 0;
      padding: 9px 11px;
      background: rgba(0, 0, 0, .22);
      border: 1px solid rgba(66, 104, 201, .15);
      border-left: 3px solid #3c4d68;
      border-radius: 10px;
    }

    .fact.good { border-left-color: #86efac; }
    .fact.warn { border-left-color: #fca5a5; background: rgba(220, 20, 60, .07); }
    .fact.missing { border-left-color: #fdba74; background: rgba(255, 140, 0, .07); }
    .fact.missing .fact-label { color: #fdba74; }
    .fact.missing .fact-value { color: #fed7aa; font-weight: 700; }

    .fact-label {
      margin-bottom: 4px;
      color: #94a3b8;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .04em;
    }

    .fact-value {
      overflow-wrap: anywhere;
      color: #f1f5f9;
      font-size: 12.5px;
      font-weight: 600;
      line-height: 1.45;
    }

    .device-line { display: flex; align-items: flex-start; gap: 8px; }
    .mic-icon { flex: none; color: #7d8ca6; }
    .good .mic-icon { color: #86efac; }
    .warn .mic-icon { color: #fca5a5; }

    .device-hint {
      display: block;
      margin-top: 6px;
      color: #fca5a5;
      font-size: 11.5px;
      font-weight: 500;
      line-height: 1.45;
    }

    .card-tools { flex-wrap: wrap; gap: 6px; padding: 12px 16px 0; }

    .tool-btn,
    .sort-btn {
      color: #dce5f5;
      background: #1b283c;
      border: 1px solid #3c4d68;
      border-radius: 9px;
      cursor: pointer;
      font-size: 12px;
      font-weight: 600;
      transition: background-color .16s ease, border-color .16s ease;
    }

    .tool-btn { min-height: 30px; padding: 0 10px; }
    .sort-btn { min-height: 26px; padding: 0 8px; white-space: nowrap; font-size: 11.5px; }

    .tool-btn:hover,
    .sort-btn:hover { color: #fff; background: #293b56; border-color: #7799e2; }

    .badge.info { color: #a9c0ff; background: rgba(66, 104, 201, .16); border-color: rgba(119, 153, 226, .45); cursor: help; }

    /* Периоды подключения с разных устройств */
    .sessions { margin: 0; padding: 0; list-style: none; }

    .session {
      padding: 7px 10px;
      background: rgba(0, 0, 0, .22);
      border: 1px solid rgba(66, 104, 201, .15);
      border-left: 3px solid #617fbd;
      border-radius: 10px;
    }

    .session + .session { margin-top: 6px; }

    .session-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .session-device { color: #f1f5f9; font-size: 13px; font-weight: 700; overflow-wrap: anywhere; }
    .session-time { flex: none; color: #a9c0ff; font: 700 12.5px 'JetBrains Mono', ui-monospace, Consolas, monospace; }
    .session-os { margin-top: 2px; color: #94a3b8; font-size: 12px; }

    .session-gap {
      margin: 4px 0 4px 12px;
      padding-left: 10px;
      color: #fdba74;
      border-left: 2px dashed rgba(253, 186, 116, .5);
      font-size: 12px;
      font-weight: 600;
    }

    /* Строка «Зафиксированы проблемы WebRTC: N» над событиями */
    .webrtc-line {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 10px;
      margin-bottom: 6px;
      padding: 7px 10px;
      border: 1px solid;
      border-left-width: 3px;
      border-radius: 9px;
      font-size: 12.5px;
      cursor: help;
    }

    .webrtc-line.has { color: #fed7aa; background: rgba(255, 140, 0, .08); border-color: rgba(255, 140, 0, .3); border-left-color: #fdba74; }
    .webrtc-line.none { color: #94a3b8; background: rgba(0, 0, 0, .18); border-color: rgba(66, 104, 201, .15); border-left-color: #3c4d68; }
    .webrtc-line { flex-wrap: nowrap; white-space: nowrap; }
    .webrtc-line-label { flex: none; }
    .webrtc-line-count { color: #fff; font-weight: 800; font-variant-numeric: tabular-nums; }
    .webrtc-line.none .webrtc-line-count { color: #94a3b8; font-weight: 600; }
    .webrtc-line-range { min-width: 0; overflow: hidden; text-overflow: ellipsis; color: #94a3b8; font: 600 11.5px 'JetBrains Mono', ui-monospace, Consolas, monospace; }

    /* Журнал событий */
    .logs {
      max-height: 210px;
      overflow: auto;
      margin: 0;
      padding: 0 4px 0 0;
      list-style: none;
      scrollbar-width: thin;
      scrollbar-color: rgba(66, 104, 201, .4) transparent;
    }

    .log {
      margin-top: 6px;
      padding: 7px 10px;
      color: #fecdd3;
      background: rgba(220, 20, 60, .07);
      border-left: 3px solid #fca5a5;
      border-radius: 0 8px 8px 0;
      overflow-wrap: anywhere;
      font: 12.5px/1.5 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .log.platform {
      color: #c7d6ff;
      background: rgba(66, 104, 201, .1);
      border-left-color: #92afff;
    }

    .empty {
      padding: 12px;
      color: #94a3b8;
      border: 1px dashed rgba(66, 104, 201, .3);
      border-radius: 10px;
      font-size: 12.5px;
      line-height: 1.5;
    }

    .notice { min-height: 17px; margin: 12px 0 0; color: #7d8ca6; font-size: 11.5px; }

    /* --- Бан серверов --- */
    .ban-list { margin: 0; padding: 0; list-style: none; }
    .ban-entry { padding: 12px 16px; border-bottom: 1px solid rgba(52, 66, 88, .6); }
    .ban-entry:last-child { border-bottom: 0; }

    .ban-time {
      display: block;
      margin-bottom: 6px;
      color: #94a3b8;
      font: 700 11.5px 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .ban-server {
      display: block;
      margin-top: 6px;
      padding: 8px 10px;
      color: #fca5a5;
      background: rgba(220, 20, 60, .08);
      border: 1px solid rgba(220, 20, 60, .3);
      border-radius: 9px;
      overflow-wrap: anywhere;
      font: 12px/1.5 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    /* --- Окно истории (микрофон / камера / кодеки) --- */
    .history-overlay {
      position: fixed;
      inset: 0;
      z-index: 3;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 18px;
      background: rgba(3, 9, 22, .6);
      backdrop-filter: blur(4px);
      pointer-events: auto;
    }

    .history-window {
      width: min(620px, 100%);
      max-height: min(78vh, 760px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background: #111827;
      border: 1px solid #344258;
      border-radius: 18px;
      box-shadow: 0 26px 70px rgba(3, 9, 22, .6);
    }

    .history-head {
      flex-direction: row-reverse;
      justify-content: flex-end;
      position: relative;
      margin: 0 18px;
      padding: 16px 0 12px;
      border-bottom: 1px solid rgba(66, 104, 201, .15);
    }

    .history-title { margin: 0; color: #fefefe; font-size: 15px; font-weight: 700; }
    .history-subtitle { margin: 4px 0 0; color: #94a3b8; font-size: 11.5px; overflow-wrap: anywhere; }

    .history-close {
      flex: none;
      width: 34px;
      height: 34px;
      color: #ffb0be;
      background: rgba(255, 116, 140, .08);
      border: 1px solid rgba(255, 116, 140, .3);
      border-radius: 9px;
      cursor: pointer;
      font-size: 15px;
    }

    .history-close:hover { background: rgba(255, 116, 140, .16); border-color: rgba(255, 116, 140, .55); }

    .history-body {
      min-height: 0;
      overflow: auto;
      padding: 14px 18px 18px;
      scrollbar-width: thin;
      scrollbar-color: rgba(66, 104, 201, .4) transparent;
    }

    .history-group-title {
      margin: 4px 0 12px;
      color: #fefefe;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: .08em;
      text-transform: uppercase;
    }

    .history-group-title:not(:first-child) { margin-top: 22px; }

    .timeline {
      margin: 0;
      padding: 0 0 0 20px;
      list-style: none;
      border-left: 2px solid #344258;
    }

    .timeline-item { position: relative; margin: 0 0 14px; padding: 0 0 0 12px; }

    .timeline-item::before {
      content: "";
      position: absolute;
      top: 5px;
      left: -26px;
      width: 10px;
      height: 10px;
      background: #7799e2;
      border: 2px solid #111827;
      border-radius: 50%;
      box-shadow: 0 0 0 1px #344258;
    }

    .timeline-item.good::before { background: #86efac; }
    .timeline-item.warn::before { background: #fca5a5; }

    .timeline-time {
      display: block;
      margin-bottom: 3px;
      color: #94a3b8;
      font: 700 11.5px 'JetBrains Mono', ui-monospace, Consolas, monospace;
    }

    .timeline-label { color: #f1f5f9; font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
    .timeline-note { margin-top: 4px; color: #94a3b8; font-size: 11.5px; line-height: 1.4; }

    button:focus-visible,
    input:focus-visible { outline: 2px solid #9ab5ff; outline-offset: 2px; }

    @media (max-width: 650px) {
      .panel { max-height: calc(100vh - 20px); border-radius: 16px; }
      .header { margin: 0 12px; }
      .btn-label { display: none; }
      .btn { padding: 0 9px; }
      .content { padding: 11px 12px 14px; }
      .search { width: 100%; margin-left: 0; }
      .section-heading { align-items: flex-start; }
    }

    @media (prefers-reduced-motion: reduce) {
      * { transition: none !important; }
    }
  `;

  // Во время перетаскивания окна размытие всей страницы под подложкой
  // пересчитывалось бы на каждом кадре — на время drag его выключаем.
  style.textContent += `
    .backdrop.is-dragging {
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }
  `;

  // Премиум-слой: появление окна, иконки, состояния загрузки, акценты карточек
  style.textContent += `
    @keyframes ts-fade { from { opacity: 0; } }
    @keyframes ts-panel-in { from { opacity: 0; transform: translate(-50%, calc(-50% + 12px)) scale(.985); } }
    @keyframes ts-card-in { from { opacity: 0; transform: translateY(10px); } }
    @keyframes ts-spin { to { transform: rotate(360deg); } }
    @keyframes ts-shimmer { from { background-position: 100% 50%; } to { background-position: 0 50%; } }

    .backdrop { animation: ts-fade .2s ease backwards; }
    .panel { animation: ts-panel-in .26s cubic-bezier(.2, .8, .2, 1) backwards; }
    .panel:focus { outline: none; }

    h1 { display: flex; align-items: center; gap: 9px; }
    h1 svg { flex: none; color: #9ab5ff; }
    .subtitle { margin: 3px 0 0; color: #7d8ca6; font-size: 11.5px; font-variant-numeric: tabular-nums; }

    .btn svg { flex: none; }
    .btn-close { color: #ffb0be; }
    .btn-copy:disabled { cursor: not-allowed; }
    .btn.is-loading svg { animation: ts-spin .9s linear infinite; }
    .btn.is-done { color: #86efac; background: rgba(69, 199, 52, .12); border-color: rgba(69, 199, 52, .45); }
    .history-close { display: inline-flex; align-items: center; justify-content: center; padding: 0; }

    /* Карточки: цветная кромка по тяжести, подъём при наведении */
    .card {
      --sev: transparent;
      position: relative;
      transition: border-color .18s ease, box-shadow .18s ease;
    }
    /* Кромка — псевдоэлемент поверх шапки карточки (inset-тень шапка бы перекрыла) */
    .card::before {
      content: "";
      position: absolute;
      inset: 0 0 auto 0;
      height: 3px;
      background: var(--sev);
      pointer-events: none;
      z-index: 1;
    }
    .card.sev-bad { --sev: linear-gradient(90deg, #f87171, rgba(248, 113, 113, .15)); }
    .card.sev-warn { --sev: linear-gradient(90deg, #fbbf24, rgba(251, 191, 36, .15)); }
    .card.sev-ok { --sev: linear-gradient(90deg, #4ade80, rgba(74, 222, 128, .15)); }
    .card:hover { border-color: #4a5d7c; box-shadow: 0 12px 30px rgba(3, 9, 22, .38); }

    .grid.enter > .card { animation: ts-card-in .32s cubic-bezier(.2, .8, .2, 1) backwards; }
    .grid.enter > .card:nth-child(2) { animation-delay: .05s; }
    .grid.enter > .card:nth-child(3) { animation-delay: .1s; }
    .grid.enter > .card:nth-child(4) { animation-delay: .15s; }
    .grid.enter > .card:nth-child(n+5) { animation-delay: .2s; }

    .metric.bad { background: rgba(220, 20, 60, .08); border-color: rgba(220, 20, 60, .35); }
    .metric.bad strong { color: #fca5a5; }
    .metric.warn { background: rgba(255, 140, 0, .08); border-color: rgba(255, 140, 0, .38); }
    .metric.warn strong { color: #fdba74; }

    /* Чипы итога и иконки вместо эмодзи */
    .verdict-chip { display: inline-flex; align-items: center; gap: 6px; }
    .verdict-chip svg { flex: none; }
    .hw-chip .hw-icon { display: inline-flex; flex: none; color: #94a3b8; }
    .hw-chip.good .hw-icon { color: #86efac; }
    .hw-chip.bad .hw-icon { color: #fca5a5; }
    .hw-chip.warn .hw-icon { color: #fdba74; }
    .session-device { display: inline-flex; align-items: center; gap: 7px; }
    .session-device svg { flex: none; color: #a9c0ff; }
    .session-gap { display: flex; align-items: center; gap: 6px; }
    .session-gap svg { flex: none; }
    .webrtc-line-label { display: inline-flex; align-items: center; gap: 6px; }
    .webrtc-line.has .webrtc-line-label svg { color: #fdba74; }

    /* Скелетон на время первого чтения журнала */
    .skeleton { padding: 16px; pointer-events: none; }
    .sk {
      border-radius: 8px;
      background: linear-gradient(90deg, rgba(148, 163, 184, .08) 25%, rgba(148, 163, 184, .18) 37%, rgba(148, 163, 184, .08) 63%);
      background-size: 400% 100%;
      animation: ts-shimmer 1.4s ease infinite;
    }
    .sk-title { width: 42%; height: 22px; margin-bottom: 14px; border-radius: 999px; }
    .sk-line { height: 12px; margin-bottom: 10px; }
    .sk-line.short { width: 60%; }
    .sk-block { height: 64px; margin-top: 14px; }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; }
    }
  `;

  const backdrop = el("div", "backdrop");
  const panel = el("section", "panel");

  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Диагностика WebRTC");

  const header = el("header", "header");
  const topline = el("div", "topline");
  const heading = el("div");

  heading.className = "heading";
  const title = el("h1");
  title.append(svgIcon("pulse", 18), document.createTextNode("Диагностика WebRTC"));
  const subtitle = el("p", "subtitle", "Читаю журнал…");
  heading.append(title, subtitle);

  const actions = el("div", "actions");
  const refreshButton = el("button", "btn");

  refreshButton.type = "button";
  refreshButton.title = "Обновить данные";
  refreshButton.setAttribute("aria-label", "Обновить данные");
  refreshButton.append(svgIcon("refresh"), el("span", "btn-label", "Обновить"));

  const closeButton = el("button", "btn btn-close");
  closeButton.append(svgIcon("close"));
  closeButton.type = "button";
  closeButton.title = "Закрыть";
  closeButton.setAttribute("aria-label", "Закрыть");

  const copyButton = el("button", "btn btn-copy");
  copyButton.type = "button";
  copyButton.title = "Скопировать краткий отчёт по участникам (для чата или Jira)";
  copyButton.setAttribute("aria-label", "Скопировать отчёт");
  copyButton.append(svgIcon("copy"), el("span", "btn-label", "Копировать"));
  copyButton.disabled = true;

  actions.append(copyButton, refreshButton);
  topline.append(closeButton, heading, actions);
  header.append(topline);

  const content = el("div", "content");
  const tabs = el("div", "tabs");
  const diagnosticsTab = el("button", "tab active", "Диагностика");
  diagnosticsTab.type = "button";

  const bannedTab = el("button", "tab", "Бан серверов");
  bannedTab.type = "button";
  bannedTab.hidden = true;

  tabs.append(diagnosticsTab, bannedTab);

  const summary = el("div", "summary");
  const grid = el("div", "grid");
  const notice = el("p", "notice");
  const search = el("input", "search");

  search.type = "search";
  search.placeholder = "Поиск по ID и логам";
  search.setAttribute("aria-label", "Поиск участников");

  content.append(tabs, summary, grid, notice);
  panel.append(header, content);
  shadow.append(style, backdrop, panel);
  document.body.append(host);
  panel.tabIndex = -1;
  panel.focus({ preventScroll: true }); // клавиатура сразу работает внутри окна

  const expandedHardware = new Set();

  function addFact(parent, label, value, tone = "") {
    const fact = el("div", `fact ${tone}`.trim());
    fact.append(el("div", "fact-label", label), el("div", "fact-value", value));
    parent.append(fact);
  }

  function addMicrophoneFact(parent, user) {
    const { mic, micStatus } = user.devices;
    const hasDevice = !unknown(mic);
    const stereoMixer = hasDevice && /стерео|stereo|mixer|микшер/i.test(mic);
    const tone =
      !hasDevice
        ? "missing"
        : micStatus === "off"
          ? "warn"
          : micStatus === "on"
            ? "good"
            : "";
    const fact = el("div", `fact ${tone}`.trim());
    const label = el("div", "fact-label", "Микрофон");
    const value = el("div", "fact-value");
    const line = el("div", "device-line");
    const deviceName =
      hasDevice
        ? mic
        : "Микрофон";
    const description =
      micStatus === "on"
        ? `${deviceName} · включён`
        : micStatus === "off"
          ? `${deviceName} · отключён`
          : hasDevice
            ? `${mic} · статус неизвестен`
            : "не определён";

    line.append(microphoneIcon(micStatus), el("span", "", description));
    value.append(line);

    if (micStatus === "off") {
      value.append(
        el("span", "device-hint", "Если вы не отключали микрофон, проверьте доступ к нему в настройках операционной системы.")
      );
    } else if (stereoMixer) {
      value.append(el("span", "device-hint", "Выбран стереомикшер — НУЖНО изменить на микрофон."));
    }

    fact.append(label, value);
    parent.append(fact);
  }

  function cameraDescription(user) {
    const { camera, cameraStatus } = user.devices;
    if (unknown(camera)) {
      return {
        text: "не определена",
        tone: "missing"
      };
    }
    if (cameraStatus === "on") return { text: `${camera} · включена`, tone: "good" };
    if (cameraStatus === "off") return { text: `${camera} · выключена`, tone: "" };
    return { text: `${camera} · статус неизвестен`, tone: "" };
  }

  // «2026.10.15 17:38:24» → дата и «17:38»
  function splitStamp(stamp) {
    const text = String(stamp || "");
    const time = /(\d{1,2}:\d{2})(?::\d{2})?\s*$/.exec(text);
    return { date: clean(text.slice(0, time ? time.index : text.length)), hm: time ? time[1] : text };
  }

  function webrtcProblemsSummary(user) {
    const list = [...user.webrtcProblems].sort((a, b) => compareByTime(a, b, false));
    const count = list.length;
    if (!count) return { count, range: "" };

    const first = splitStamp(list[0].time);
    const last = splitStamp(list[count - 1].time);
    const sameDay = first.date === last.date;
    const range = count === 1
      ? first.hm
      : sameDay
        ? `${first.hm} → ${last.hm}`
        : `${list[0].time} → ${list[count - 1].time}`;
    return { count, range };
  }

  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  const shortBrowser = (session) => clean(String(session.browser || session.label || "").split(/\s+/)[0]) || "браузер";

  function verdictItems(user) {
    const items = [];
    const errors = user.errors.length;
    const webrtc = user.webrtcProblems.length;
    const sessions = user.sessions || [];
    const { mic, micStatus, camera, cameraStatus } = user.devices;

    if (errors) items.push({ tone: "bad", icon: "alert", text: `${errors} ${plural(errors, "событие", "события", "событий")} подключения` });
    if (webrtc) items.push({ tone: "warn", icon: "warn", text: `${webrtc} ${plural(webrtc, "сбой", "сбоя", "сбоев")} WebRTC` });

    if (sessions.length > 1) {
      const devices = new Set(sessions.map(item => `${item.browser}|${item.os}`.toLowerCase()));
      items.push(devices.size > 1
        ? { tone: "info", icon: "switch", text: `сменил устройство (${sessions.map(shortBrowser).join(" → ")})` }
        : { tone: "info", icon: "repeat", text: `переподключался ${sessions.length - 1} ${plural(sessions.length - 1, "раз", "раза", "раз")}` });
    }

    if (!unknown(mic) && /стерео|stereo|mixer|микшер/i.test(mic)) items.push({ tone: "bad", icon: "microphone", text: "стереомикшер вместо микрофона" });
    else if (micStatus === "off") items.push({ tone: "bad", icon: "microphone-off", text: "микрофон отключён" });
    else if (unknown(mic)) items.push({ tone: "warn", icon: "microphone", text: "микрофон не определён" });

    if (unknown(camera)) items.push({ tone: "warn", icon: "camera", text: "камера не определена" });
    else if (cameraStatus === "off") items.push({ tone: "muted", icon: "camera-off", text: "камера выключена" });

    if (!items.some(item => item.tone === "bad" || item.tone === "warn")) {
      items.unshift({ tone: "ok", icon: "check-circle", text: "Проблем не найдено" });
    }
    return items;
  }

  function deviceIcon(session) {
    return /android|ios|iphone|ipad/i.test(`${session.os} ${session.browser}`) ? "smartphone" : "monitor";
  }

  function addSessionsSection(card, user) {
    const sessions = user.sessions || [];
    if (!sessions.length) return;

    const section = el("section", "section");
    const devices = new Set(sessions.map(s => `${s.browser}|${s.os}`.toLowerCase()));
    const title = sessions.length > 1
      ? `Подключения: ${sessions.length} · ${devices.size > 1 ? "разные устройства" : "одно устройство"}`
      : "Подключение";
    section.append(el("h3", "section-title", title));

    const list = el("ol", "sessions");

    sessions.forEach((session, index) => {
      if (index > 0) {
        const prev = sessions[index - 1];
        const gap = minutesOf(session.start) - minutesOf(prev.end);
        const changed = `${prev.browser}|${prev.os}` !== `${session.browser}|${session.os}`;
        if (Number.isFinite(gap) || changed) {
          const parts = [];
          if (Number.isFinite(gap) && gap > 0) parts.push(`перерыв ${gap} мин`);
          if (Number.isFinite(gap) && gap <= 0) parts.push("переподключение без перерыва");
          if (changed) parts.push("смена устройства/браузера");
          const gapItem = el("li", "session-gap");
          gapItem.append(svgIcon("pause", 13), document.createTextNode(parts.join(" · ")));
          list.append(gapItem);
        }
      }

      const item = el("li", "session");
      const head = el("div", "session-head");
      head.append(
        iconLabel(deviceIcon(session), session.browser, "session-device", 15),
        el("span", "session-time", `${session.start || "?"} → ${session.end || "?"}`)
      );
      item.append(head);
      if (session.os) item.append(el("div", "session-os", session.os));
      list.append(item);
    });

    section.append(list);
    card.append(section);
  }

  function addLogSection(card, user, type) {
    const isError = type === "error";
    const section = el("section", `section ${isError ? "last-section" : ""}`.trim());
    const sectionHeading = el("div", "section-heading");
    sectionHeading.append(el("h3", "section-title", isError ? "События подключения" : "Платформа и приложение"));

    if (isError && user.errors.length > 1) {
      const sortButton = el("button", "sort-btn", eventsNewestFirst ? "↓ Сначала поздние" : "↑ Сначала ранние");
      sortButton.type = "button";
      sortButton.title = "Переключить порядок событий";
      sortButton.addEventListener("click", () => {
        eventsNewestFirst = !eventsNewestFirst;
        renderGrid();
      });
      sectionHeading.append(sortButton);
    }
    section.append(sectionHeading);

    // Общее число записей «Зафиксированы проблемы WebRTC» — одной строкой над событиями
    if (isError) {
      const { count, range } = webrtcProblemsSummary(user);
      if (count) {
        const line = el("div", "webrtc-line has");
        line.append(
          iconLabel("warn", "Проблемы WebRTC:", "webrtc-line-label", 14),
          el("strong", "webrtc-line-count", String(count))
        );
        if (range) line.append(el("span", "webrtc-line-range", `· ${range}`));
        line.title = "Сколько раз в журнале встретилась запись «Зафиксированы проблемы WebRTC». " +
          "Сами записи в список событий не выводятся — их обычно очень много.";
        section.append(line);
      }
    }

    const entries = isError
      ? [...user.errors].sort((a, b) => compareByTime(a, b, eventsNewestFirst))
      : [...user.platforms].sort((a, b) => compareByTime(a, b, true));

    if (!entries.length) {
      // Пустые списки не показываем — «ничего нет» уже видно по строке-итогу карточки
    } else {
      const list = el("ul", "logs");
      for (const entry of entries) {
        list.append(el("li", isError ? "log" : "log platform", entry.text));
      }
      section.append(list);
    }
    card.append(section);
  }

  function appendTimeline(container, entries, type) {
    const timeline = el("ol", "timeline");
    for (const entry of entries) {
      const tone =
        type === "microphone"
          ? entry.state === "on" ? "good" : "warn"
          : type === "camera"
            ? entry.isUndefined || entry.status === "off" ? "warn" : "good"
            : entry.isUndefined ? "warn" : "good";
      const item = el("li", `timeline-item ${tone}`);
      item.append(el("time", "timeline-time", entry.time), el("div", "timeline-label", entry.label));
      if (type === "codecs" && entry.isUndefined) {
        item.append(el("div", "timeline-note", `В журнале явно указано: ${entry.value}`));
      }
      if (type === "camera" && entry.isUndefined) {
        item.append(el("div", "timeline-note", entry.rawName
          ? `В журнале явно указано: camera: ${entry.rawName}`
          : "В журнале имя камеры отсутствует."));
      }
      timeline.append(item);
    }
    container.append(timeline);
  }

  function openHistory(userId, type) {
    const user = users.find(item => item.id === userId);
    if (!user) return;
    activeHistory?.remove();

    const overlay = el("div", "history-overlay");
    const windowElement = el("section", "history-window");
    windowElement.setAttribute("role", "dialog");
    windowElement.setAttribute("aria-modal", "true");

    const titleText =
      type === "microphone"
        ? "История микрофона"
        : type === "camera"
          ? "История камеры"
          : "История кодеков";
    windowElement.setAttribute("aria-label", `${titleText}: ${ROLE_NAME[user.role]}`);

    const historyHead = el("div", "history-head");
    const historyHeading = el("div");
    historyHeading.append(el("h2", "history-title", titleText), el("p", "history-subtitle", `${ROLE_NAME[user.role]} · ID: ${user.id}`));

    const close = el("button", "history-close");
    close.append(svgIcon("close"));
    close.type = "button";
    close.title = "Закрыть историю";
    close.setAttribute("aria-label", "Закрыть историю");
    historyHead.append(historyHeading, close);

    const body = el("div", "history-body");
    const entries = [...user.history[type]].sort((a, b) => compareByTime(a, b, false));

    if (type === "microphone" || type === "camera") {
      const isCamera = type === "camera";
      const accessEntries = entries.filter(item => item.source === "access");
      const regularEntries = entries.filter(item => item.source !== "access");

      body.append(el("h3", "history-group-title", "При получении доступа к устройствам"));
      if (accessEntries.length) appendTimeline(body, accessEntries, type);
      else body.append(el("div", "empty", isCamera
        ? "Состояния камеры в момент получения доступа к устройствам в журнале не найдены."
        : "В журнале не найдено состояния микрофона, связанного с получением доступа."));

      body.append(el("h3", "history-group-title", isCamera ? "Остальные изменения камеры" : "Остальные включения и отключения"));
      if (regularEntries.length) appendTimeline(body, regularEntries, type);
      else body.append(el("div", "empty", isCamera
        ? "Других изменений камеры в журнале не найдено."
        : "Других переключений микрофона не найдено."));
    } else if (!entries.length) {
      body.append(el("div", "empty", "Явные записи audio: или video: в журнале не найдены."));
    } else {
      appendTimeline(body, entries, type);
    }

    windowElement.append(historyHead, body);
    overlay.append(windowElement);
    shadow.append(overlay);
    activeHistory = overlay;

    function closeHistory() {
      overlay.remove();
      if (activeHistory === overlay) activeHistory = null;
    }

    close.addEventListener("click", closeHistory);
    overlay.addEventListener("click", event => {
      if (event.target === overlay) closeHistory();
    });
    close.focus();
  }

  // Контурные SVG-иконки для кнопок историй — читаются на тёмном фоне лучше эмодзи
  const HISTORY_ICON_PATHS = {
    microphone: [
      "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z",
      "M19 11a7 7 0 0 1-14 0",
      "M12 18v3",
      "M8.5 21h7"
    ],
    camera: [
      "M4 7h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z",
      "M16 10.5l5-3v9l-5-3"
    ],
    codecs: [
      "M4 6h9", "M17 6h3", "M15 4v4",
      "M4 12h3", "M11 12h9", "M9 10v4",
      "M4 18h11", "M19 18h1", "M17 16v4"
    ]
  };

  function historyIcon(type) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    for (const d of HISTORY_ICON_PATHS[type] || []) {
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  function historyButton(user, type, icon, title) {
    const button = el("button", "icon-btn");
    button.append(HISTORY_ICON_PATHS[type] ? historyIcon(type) : document.createTextNode(icon));
    button.type = "button";
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("click", () => openHistory(user.id, type));
    return button;
  }

  // Короткое имя устройства для строки «Оборудование»
  function shortDevice(name) {
    return clean(String(name || "")
      .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*/gi, " ")
      .replace(/^по умолчанию\s*-\s*/i, ""));
  }

  function hardwareChip(icon, name, status, tone, title) {
    const chip = el("span", `hw-chip ${tone}`.trim());
    chip.title = title;
    const iconBox = el("span", "hw-icon");
    iconBox.append(UI_ICONS[icon] ? svgIcon(icon, 15) : document.createTextNode(icon));
    chip.append(iconBox, el("span", "hw-name", name));
    if (status) chip.append(el("span", "hw-status", status));
    return chip;
  }

  function renderCard(user) {
    const items = verdictItems(user);
    const severity = items.some(item => item.tone === "bad") ? "bad"
      : items.some(item => item.tone === "warn") ? "warn" : "ok";
    const card = el("article", `card sev-${severity}`);

    // Шапка: роль + ID слева, истории иконками справа (п. 6)
    const cardHead = el("div", "card-head");
    const identity = el("div");
    identity.append(el("h2", `role role-${user.role}`, ROLE_NAME[user.role]), el("span", "id", `ID: ${user.id}`));
    const tools = el("div", "card-icons");
    tools.append(
      historyButton(user, "microphone", "🎤", "История микрофона"),
      historyButton(user, "camera", "🎥", "История камеры"),
      historyButton(user, "codecs", "🎛", "История кодеков")
    );
    cardHead.append(identity, tools);
    card.append(cardHead);

    // Итог одной строкой (п. 1)
    const verdict = el("div", "verdict");
    for (const item of items) verdict.append(iconLabel(item.icon, item.text, `verdict-chip ${item.tone}`, 14));
    card.append(verdict);

    addSessionsSection(card, user);

    // Оборудование: одна строка, подробности по клику (п. 5)
    const { mic, micStatus } = user.devices;
    const camera = cameraDescription(user);
    const cameraName = unknown(user.devices.camera) ? "не определена" : shortDevice(user.devices.camera);
    const cameraStatus = user.devices.cameraStatus === "on" ? "вкл" : user.devices.cameraStatus === "off" ? "выкл" : "";
    const micName = unknown(mic) ? "не определён" : shortDevice(mic);
    const micState = micStatus === "on" ? "вкл" : micStatus === "off" ? "выкл" : "";
    const micTone = unknown(mic) ? "warn" : micStatus === "off" ? "bad" : micStatus === "on" ? "good" : "";
    const audio = unknown(user.codecs.audio) ? "—" : user.codecs.audio;
    const video = unknown(user.codecs.video) ? "—" : user.codecs.video;

    const hw = el("section", "section");
    const hwHead = el("div", "section-heading");
    hwHead.append(el("h3", "section-title", "Оборудование"));
    const expanded = expandedHardware.has(user.id);
    const toggle = el("button", "sort-btn", expanded ? "Свернуть ▴" : "Подробнее ▾");
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      if (expandedHardware.has(user.id)) expandedHardware.delete(user.id);
      else expandedHardware.add(user.id);
      renderGrid();
    });
    hwHead.append(toggle);
    hw.append(hwHead);

    const hwRow = el("div", "hw-row");
    hwRow.append(
      hardwareChip(user.devices.cameraStatus === "off" ? "camera-off" : "camera", cameraName, cameraStatus, unknown(user.devices.camera) ? "warn" : user.devices.cameraStatus === "on" ? "good" : "", camera.text),
      hardwareChip(micStatus === "off" ? "microphone-off" : "microphone", micName, micState, micTone, micName),
      hardwareChip("codecs", audio === "—" && video === "—" ? "кодеки не определены" : `${audio} / ${video}`, "", "",
        `Последние кодеки — аудио: ${audio}, видео: ${video}`)
    );
    hw.append(hwRow);

    if (expanded) {
      const deviceFacts = el("div", "facts hw-details");
      addFact(deviceFacts, "Камера", camera.text, camera.tone);
      addMicrophoneFact(deviceFacts, user);
      addFact(deviceFacts, "Аудиокодек", unknown(user.codecs.audio) ? "Нет определённого кодека" : user.codecs.audio);
      addFact(deviceFacts, "Видеокодек", unknown(user.codecs.video) ? "Нет определённого кодека" : user.codecs.video);
      hw.append(deviceFacts);
    }
    card.append(hw);

    // Пустые разделы не показываем (п. 2)
    if (user.role === "student" && user.platforms.length) {
      addLogSection(card, user, "platform");
    }
    if (user.errors.length || user.webrtcProblems.length) {
      addLogSection(card, user, "error");
    }

    card.lastElementChild?.classList.add("last-section");
    return card;
  }

  function renderBannedServers() {
    const query = searchQuery.toLowerCase();
    const visible = users.filter(user =>
      user.bannedServers.length &&
      (!query ||
        user.id.toLowerCase().includes(query) ||
        ROLE_NAME[user.role].toLowerCase().includes(query) ||
        user.bannedServers.some(entry => entry.servers.some(server => server.toLowerCase().includes(query))))
    );

    if (!visible.length) {
      grid.replaceChildren(el("div", "empty", "По вашему запросу серверов не найдено."));
      return;
    }

    grid.replaceChildren(
      ...visible.map(user => {
        const card = el("article", "card");
        const head = el("div", "card-head");
        const identity = el("div");
        identity.append(el("h2", `role role-${user.role}`, ROLE_NAME[user.role]), el("span", "id", `ID: ${user.id}`));
        head.append(identity, el("span", "badge bad", `Записей: ${user.bannedServers.length}`));

        const list = el("ul", "ban-list");
        const entries = [...user.bannedServers].sort((a, b) => compareByTime(a, b, true));
        for (const entry of entries) {
          const item = el("li", "ban-entry");
          item.append(el("time", "ban-time", entry.time));
          for (const server of entry.servers) {
            item.append(el("span", "ban-server", server));
          }
          list.append(item);
        }
        card.append(head, list);
        return card;
      })
    );
  }

  function renderGrid() {
    if (activeTab === "bans") {
      renderBannedServers();
      return;
    }

    const query = searchQuery.toLowerCase();
    const visible = users.filter(user =>
      !query ||
      [user.id, ROLE_NAME[user.role], ...user.errors.map(item => item.text), ...user.platforms.map(item => item.text)].some(value =>
        value.toLowerCase().includes(query)
      )
    );

    if (!users.length) {
      grid.replaceChildren(el("div", "empty", "Участники не найдены. Проверьте, что открыт журнал WebRTC с таблицей участников."));
      return;
    }
    if (!visible.length) {
      grid.replaceChildren(el("div", "empty", "По вашему запросу ничего не найдено."));
      return;
    }
    grid.replaceChildren(...visible.map(renderCard));
  }

  function metric(label, value, title = "", tone = "") {
    const result = el("div", `metric ${tone}`.trim());
    if (title) result.title = title;
    result.append(el("strong", "", String(value)), document.createTextNode(label));
    return result;
  }

  function render() {
    const hasBans = users.some(user => user.bannedServers.length);
    bannedTab.hidden = !hasBans;
    if (!hasBans && activeTab === "bans") activeTab = "diagnostics";

    diagnosticsTab.classList.toggle("active", activeTab === "diagnostics");
    bannedTab.classList.toggle("active", activeTab === "bans");

    tabs.hidden = !hasBans; // одна вкладка — переключатель не нужен

    const events = users.reduce((sum, user) => sum + user.errors.length, 0);
    const webrtc = users.reduce((sum, user) => sum + user.webrtcProblems.length, 0);
    const platforms = users.reduce((sum, user) => sum + user.platforms.length, 0);

    summary.replaceChildren(
      metric(plural(users.length, "участник", "участника", "участников"), users.length),
      ...(events ? [metric(plural(events, "событие", "события", "событий"), events, "", "bad")] : []),
      ...(webrtc ? [metric(`${plural(webrtc, "сбой", "сбоя", "сбоев")} WebRTC`, webrtc,
        "Записей «Зафиксированы проблемы WebRTC» у всех участников", "warn")] : []),
      ...(platforms ? [metric(plural(platforms, "запись о платформе", "записи о платформе", "записей о платформе"), platforms)] : []),
      search
    );
    renderGrid();
    notice.textContent = "История показывает записи журнала, а не причину изменения состояния устройства.";
  }

  function skeletonCards(count = 2) {
    return Array.from({ length: count }, () => {
      const card = el("div", "card skeleton");
      card.setAttribute("aria-hidden", "true");
      card.append(el("div", "sk sk-title"), el("div", "sk sk-line"), el("div", "sk sk-line short"), el("div", "sk sk-block"));
      return card;
    });
  }

  // Краткий текстовый отчёт: удобно вставить в чат или Jira
  function reportText() {
    const bare = text => clean(String(text ?? "").replace(/^[^\p{L}\p{N}]+/u, ""));
    const cut = (text, max = 220) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
    const state = { on: "включена", off: "выключена" };
    const lines = [`Диагностика WebRTC · ${new Date().toLocaleString("ru-RU")}`];

    for (const user of users) {
      const { mic, micStatus, camera, cameraStatus } = user.devices;
      lines.push("", `${ROLE_NAME[user.role]} · ID ${user.id}`);
      lines.push(`  Итог: ${verdictItems(user).map(item => bare(item.text)).join("; ")}`);

      for (const session of user.sessions || []) {
        lines.push(`  Подключение: ${session.browser || "браузер"}${session.os ? ` (${session.os})` : ""} · ${session.start || "?"} → ${session.end || "?"}`);
      }

      lines.push(`  Камера: ${unknown(camera) ? "не определена" : `${shortDevice(camera)} · ${state[cameraStatus] || "статус неизвестен"}`}`);
      lines.push(`  Микрофон: ${unknown(mic) ? "не определён" : `${shortDevice(mic)} · ${micStatus === "on" ? "включён" : micStatus === "off" ? "отключён" : "статус неизвестен"}`}`);
      lines.push(`  Кодеки: аудио ${unknown(user.codecs.audio) ? "—" : user.codecs.audio}, видео ${unknown(user.codecs.video) ? "—" : user.codecs.video}`);

      const problems = webrtcProblemsSummary(user);
      if (problems.count) lines.push(`  Проблемы WebRTC: ${problems.count}${problems.range ? ` (${problems.range})` : ""}`);

      if (user.errors.length) {
        lines.push(`  События подключения (${user.errors.length}):`);
        const sorted = [...user.errors].sort((a, b) => compareByTime(a, b, false));
        for (const entry of sorted.slice(0, 15)) lines.push(`    • ${cut(clean(entry.text))}`);
        if (sorted.length > 15) lines.push(`    … и ещё ${sorted.length - 15}`);
      }

      for (const entry of user.bannedServers || []) {
        lines.push(`  Заблокированные серверы (${entry.time}): ${entry.servers.join(", ")}`);
      }
    }
    return lines.join("\n");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.append(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch { /* буфер недоступен */ }
      area.remove();
      return ok;
    }
  }

  let copyTimer = 0;
  copyButton.addEventListener("click", async () => {
    if (!users.length) return;
    const ok = await copyText(reportText());
    if (signal.aborted) return;
    const label = copyButton.querySelector(".btn-label");
    copyButton.replaceChildren(svgIcon(ok ? "check" : "copy"), label);
    label.textContent = ok ? "Скопировано" : "Не удалось";
    copyButton.classList.toggle("is-done", ok);
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      label.textContent = "Копировать";
      copyButton.replaceChildren(svgIcon("copy"), label);
      copyButton.classList.remove("is-done");
    }, 1800);
  }, { signal });
  signal.addEventListener("abort", () => clearTimeout(copyTimer));

  async function refresh() {
    refreshButton.disabled = true;
    refreshButton.classList.add("is-loading");
    notice.textContent = "Считываем журнал…";
    // Пока данных нет вообще — вместо пустоты показываем скелетон карточек
    if (!users.length) grid.replaceChildren(...skeletonCards());
    try {
      const result = await collect();
      if (signal.aborted) return;
      users = result;
      activeHistory?.remove();
      activeHistory = null;
      render();
      copyButton.disabled = !users.length;
      subtitle.textContent = `Обновлено в ${new Date().toLocaleTimeString("ru-RU")}`;
      // Анимация появления — только при чтении журнала, не при поиске и сортировке
      grid.classList.add("enter");
      setTimeout(() => grid.classList.remove("enter"), 700);
    } catch (error) {
      if (!signal.aborted) {
        notice.textContent = `Не удалось прочитать журнал: ${error.message}`;
        subtitle.textContent = "Не удалось прочитать журнал";
        if (!users.length) renderGrid();
        console.error("Диагностика WebRTC:", error);
      }
    } finally {
      if (!signal.aborted) {
        refreshButton.disabled = false;
        refreshButton.classList.remove("is-loading");
      }
    }
  }

  function switchTab(tab) {
    if (tab === "bans" && bannedTab.hidden) return;
    activeTab = tab;
    diagnosticsTab.classList.toggle("active", tab === "diagnostics");
    bannedTab.classList.toggle("active", tab === "bans");
    renderGrid();
  }

  diagnosticsTab.addEventListener("click", () => switchTab("diagnostics"), { signal });
  bannedTab.addEventListener("click", () => switchTab("bans"), { signal });
  refreshButton.addEventListener("click", refresh, { signal });
  closeButton.addEventListener("click", destroy, { signal });
  backdrop.addEventListener("click", destroy, { signal });
  // Карточки перестраиваются целиком, поэтому не на каждую букву,
  // а после короткой паузы в наборе
  let searchTimer = 0;
  search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = search.value.trim();
      renderGrid();
    }, 150);
  }, { signal });
  signal.addEventListener("abort", () => clearTimeout(searchTimer));

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;

    // Первый Esc в непустом поиске очищает поиск, а не закрывает окно
    if (shadow.activeElement === search && search.value) {
      clearTimeout(searchTimer);
      search.value = "";
      searchQuery = "";
      renderGrid();
      return;
    }

    if (activeHistory) {
      activeHistory.remove();
      activeHistory = null;
    } else {
      destroy();
    }
  }, { signal });

  // Tab/Shift+Tab ходят по кругу внутри окна (или окна истории поверх него)
  document.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const scope = activeHistory || panel;
    const focusable = [...scope.querySelectorAll("button, input")]
      .filter(node => !node.disabled && !node.hidden && node.getClientRects().length);
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const current = shadow.activeElement;

    if (!current || !scope.contains(current) || current === panel) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    } else if (event.shiftKey && current === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }, { signal });

  // Перемещение основного окна.
  // Размеры окна считываем один раз в начале (а не на каждом движении),
  // позицию применяем не чаще одного раза за кадр.
  let drag = null;
  let dragFrame = 0;

  function applyDrag() {
    dragFrame = 0;
    if (!drag) return;
    const left = Math.min(drag.maxLeft, Math.max(0, drag.left + drag.x - drag.startX));
    const top = Math.min(drag.maxTop, Math.max(0, drag.top + drag.y - drag.startY));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }

  header.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target.closest("button, input")) return;
    const rect = panel.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
      maxLeft: Math.max(0, innerWidth - rect.width),
      maxTop: Math.max(0, innerHeight - rect.height)
    };
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
    panel.style.transform = "none";
    panel.style.willChange = "left, top";
    backdrop.classList.add("is-dragging");
    header.style.cursor = "grabbing";
    header.setPointerCapture(event.pointerId);
  }, { signal });

  header.addEventListener("pointermove", event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (!dragFrame) dragFrame = requestAnimationFrame(applyDrag);
  }, { signal });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    header.addEventListener(type, () => {
      if (!drag) return;
      if (dragFrame) {
        cancelAnimationFrame(dragFrame);
        applyDrag();
      }
      drag = null;
      panel.style.willChange = "";
      backdrop.classList.remove("is-dragging");
      header.style.cursor = "";
    }, { signal });
  }

  await refresh();
}