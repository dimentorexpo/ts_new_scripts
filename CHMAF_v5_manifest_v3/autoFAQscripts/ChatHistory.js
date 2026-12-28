// ============================================================
// AFG CHAT HISTORY
//
// Требуется из остального расширения:
//   afApiFetch(url, options)
//   sendAnswersRequest(payload)
//
// Используется при наличии:
//   operatorsarray
//   operatorId
//   createAndShowButton(message, type)
//   copyToClipboard(text)
//   getLoginLink(id)          — ключик 🔑 «ссылка-логинер» у ID пользователя
// ============================================================

(() => {
  "use strict";

  const ROOT_ID = "AF_ChatHis";
  const STYLE_ID = "afg-chat-history-styles";
  const SERVICE_ID = "361c681b-340a-4e47-9342-c7309e27e7b5";
  const API = "https://skyeng.autofaq.ai/api";

  if (document.getElementById(ROOT_ID)) return;

  const state = {
    conversation: null,
    results: [],
    resultsTitle: "Результаты поиска",
    operatorRows: [],
    groupOperators: [],   // своя группа: { id, fullName, status, chats }
    groupTitle: "Операторы на линии",
    guest: null,          // оператор другой группы, открытый из панели операторов: { id, fullName, status, chats }
    selectedOperatorId: "",
    requestId: 0,
    busy: new Set(),
    gallery: null,
    query: null,          // последний поиск: параметры, страница, сколько всего
    resultsScroll: 0,     // где стоял список, когда открыли чат
    lastOpenedId: "",
    recent: [],           // недавно открытые чаты, до перезагрузки страницы
    drafts: readDrafts(), // черновики по чатам: { text, mode }, живут до закрытия вкладки
    fresh: null,          // более новая версия открытого чата: ждёт нажатия на плашку
    lastSearch: { user: "", chat: "", kind: "" },
    find: { ranges: [], index: -1 },
    theme:
      localStorage.getItem("afgChatHistoryTheme") === "light"
        ? "light"
        : "dark",
  };

  const $ = (id) => document.getElementById(id);

  function readDrafts() {
    try {
      return new Map(JSON.parse(sessionStorage.getItem("afgDrafts") || "[]"));
    } catch {
      return new Map();
    }
  }

  function storeDrafts() {
    try {
      sessionStorage.setItem("afgDrafts", JSON.stringify([...state.drafts].slice(-30)));
    } catch { /* хранилище недоступно: черновики останутся до перезагрузки страницы */ }
  }

  function escapeHtml(value) {
    return chmafEsc(value);
  }

  function notify(message, type = "message") {
    if (typeof createAndShowButton === "function") {
      createAndShowButton(message, type);
      return;
    }

    const toast = document.createElement("div");
    toast.className = "afg-toast";
    toast.textContent = message;

    document.body.append(toast);
    setTimeout(() => toast.remove(), 3500);
  }

  // === SVG-иконки (stroke = currentColor, поэтому сами подхватывают тему и состояние кнопки) ===
  const ICON_PATHS = {
    close:   '<path d="M6 6l12 12M18 6L6 18"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9a2 2 0 002 2h10a2 2 0 002-2V9M10 13h4"/>',
    back:    '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    refresh: '<path d="M20 11a8 8 0 00-14.9-3M4 4v4h4M4 13a8 8 0 0014.9 3M20 20v-4h-4"/>',
    sun:     '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon:    '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
    search:  '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    user:    '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
    chat:    '<path d="M4 6a2 2 0 012-2h12a2 2 0 012 2v9a2 2 0 01-2 2H10l-5 4v-4a2 2 0 01-1-2z"/>',
    book:    '<path d="M12 6c-1.5-1.3-3.5-2-6-2H3v14h3c2.5 0 4.5.7 6 2 1.5-1.3 3.5-2 6-2h3V4h-3c-2.5 0-4.5.7-6 2zM12 6v14"/>',
    eraser:  '<path d="M7 21h10M5.5 13.5l7-7a2 2 0 012.8 0l3.2 3.2a2 2 0 010 2.8L11 20H8l-2.5-2.5a2 2 0 010-4zM9 11l5 5"/>',
    key:     '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
    shuffle: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
    check:   '<path d="M5 12.5l4.5 4.5L19 7"/>',
    info:    '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    up:      '<path d="M6 15l6-6 6 6"/>',
    down:    '<path d="M6 9l6 6 6-6"/>',
    copy:    '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h9"/>',
    bot:     '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>',
    headset: '<path d="M4 14v-2a8 8 0 0116 0v2M4 14h3v5H5a1 1 0 01-1-1zM20 14h-3v5h2a1 1 0 001-1z"/>',
    dash:    '<path d="M8 12h8"/>',
    loader:  '<path d="M12 3a9 9 0 109 9"/>'
  };
  // Прежние эмодзи в списке чатов — для настройки «Новые иконки → История чатов» = выкл
  const ICON_EMOJI = { bot: '🤖', headset: '🛠️', dash: '⭕' };
  const ICON = Object.fromEntries(Object.entries(ICON_PATHS).map(([name, body]) =>
    [name, `<svg class="afg-i afg-i-${name}${name === 'loader' ? ' afg-i-spin' : ''}" viewBox="0 0 24 24" aria-hidden="true">${emojiMark('hist', ICON_EMOJI[name])}${body}</svg>`]));

  function setBusy(id, busy) {
    const button = $(id);
    if (!button) return;

    button.disabled = busy;

    if (busy) state.busy.add(id);
    else state.busy.delete(id);
  }

  function parseApiDate(value) {
    if (value === null || value === undefined || value === "") {
      return null;
    }

    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value;
    }

    // API истории иногда возвращает дату с суффиксом
    // вроде [Europe/Moscow], который Date не понимает.
    const normalized =
      typeof value === "string"
        ? value.replace(/\[[^\]]*]/g, "").trim()
        : value;

    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function dateMillis(value) {
    return parseApiDate(value)?.getTime() ?? null;
  }

  function readableDate(value) {
    const date = parseApiDate(value);
    if (!date) return "Дата неизвестна";

    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(date);
  }

  function readableTime(value) {
    const date = parseApiDate(value);
    if (!date) return "—";

    return new Intl.DateTimeFormat("ru-RU", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(date);
  }

  function readableDateTime(value) {
    return `${readableDate(value)} · ${readableTime(value)}`;
  }

  function dateValue(date) {
    const pad = (n) => String(n).padStart(2, "0");

    return [
      date.getFullYear(),
      pad(date.getMonth() + 1),
      pad(date.getDate()),
    ].join("-");
  }

  function setDefaultDates() {
    const today = new Date();
    const monthAgo = new Date(today);

    monthAgo.setMonth(monthAgo.getMonth() - 1);

    $("dateFromChHis").value = dateValue(monthAgo);
    $("dateToChHis").value = dateValue(today);
  }

  function dateRange() {
    const from = $("dateFromChHis").value;
    const to = $("dateToChHis").value;

    if (!from || !to) {
      throw new Error("Выберите обе даты");
    }

    if (from > to) {
      throw new Error("Дата начала позже даты окончания");
    }

    const start = new Date(`${from}T00:00:00`);
    const end = new Date(`${to}T00:00:00`);

    end.setDate(end.getDate() + 1);
    end.setMilliseconds(-1);

    return {
      tsFrom: start.toISOString(),
      tsTo: end.toISOString(),
    };
  }

  function duration(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    if (hours) {
      return `${hours} ч ${String(minutes).padStart(2, "0")} мин`;
    }

    if (minutes) {
      return `${minutes} мин ${seconds} сек`;
    }

    return `${seconds} сек`;
  }

  async function apiFetch(url, options) {
    if (typeof afApiFetch !== "function") {
      throw new Error("Функция afApiFetch недоступна");
    }

    const response = await afApiFetch(url, options);

    if (!response?.ok) {
      const error = new Error(`Ошибка API: HTTP ${response?.status ?? "?"}`);
      error.status = response?.status;
      throw error;
    }

    return response;
  }

  async function apiJson(url, options) {
    const response = await apiFetch(url, options);
    return response.json();
  }

  function safeUrl(raw) {
    try {
      const url = new URL(String(raw ?? ""), location.href);

      return ["http:", "https:"].includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }

  function mediaType(url) {
    try {
      const path = new URL(url).pathname.toLowerCase();

      if (/\.(png|jpe?g|gif|webp|avif|bmp)$/.test(path)) {
        return "image";
      }

      if (/\.(mp4|m4v|webm|mov|mkv)$/.test(path)) {
        return "video";
      }

      if (/\.(mp3|wav|ogg|oga|opus|m4a)$/.test(path)) {
        return "audio";
      }
    } catch {
      // Некорректный URL далее выводится обычным текстом.
    }

    return "file";
  }

  // Известные сервисы: хост → короткое название.
  // Функция получает URL и может дописать к названию полезную часть пути.
  const LINK_LABELS = [
    [/^video-trouble-shooter\.skyeng\.ru$/, () => "Trouble-Shooter"],
    [/^crm2\.skyeng\.ru$/, (u) => {
      const person = u.pathname.match(/\/persons\/(\d+)/);
      const task = u.pathname.match(/\/task\/(\d+)/);
      if (task) return `CRM · задача ${task[1]}`;
      return person ? `CRM · ${person[1]}` : "CRM";
    }],
    [/^id\.skyeng\.ru$/, (u) => {
      const user = u.pathname.match(/\/users\/(\d+)/);
      return user ? `ID Skyeng · ${user[1]}` : "ID Skyeng";
    }],
    [/^vimbox\.skyeng\.ru$/, () => "Vimbox"],
    [/(^|\.)autofaq\.ai$/, () => "AutoFAQ"],
    [/^jira\./, (u) => {
      const key = u.pathname.match(/\/browse\/([A-Z][A-Z0-9]+-\d+)/i);
      return key ? `Jira · ${key[1].toUpperCase()}` : "Jira";
    }],
    [/^confluence\./, () => "Confluence"],
    [/^mm-time\.skyeng\.tech$/, () => "Mattermost"],
    [/^docs\.google\.com$/, (u) => {
      if (u.pathname.startsWith("/spreadsheets")) return "Google Таблица";
      if (u.pathname.startsWith("/presentation")) return "Google Презентация";
      if (u.pathname.startsWith("/forms")) return "Google Форма";
      return "Google Документ";
    }],
    [/^drive\.google\.com$/, () => "Google Диск"],
    [/^(www\.)?(youtube\.com|youtu\.be)$/, () => "YouTube"],
    [/^(www\.)?loom\.com$/, () => "Loom"],
  ];

  // Подпись для ссылки вместо «Открыть файл»:
  // известный сервис → его название, файл → имя файла,
  // иначе → домен и первый раздел пути (video-trouble-shooter.skyeng.ru → Trouble-Shooter
  // задан выше, остальное — например «help.skyeng.ru › faq»).
  function linkLabel(url) {
    let u;
    try {
      u = new URL(url);
    } catch {
      return "Открыть ссылку";
    }

    const host = u.hostname.toLowerCase();

    for (const [pattern, label] of LINK_LABELS) {
      if (pattern.test(host)) return label(u);
    }

    const segments = u.pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1] || "";

    if (/\.[a-z0-9]{2,5}$/i.test(last)) {
      try {
        return `📄 ${decodeURIComponent(last)}`;
      } catch {
        return `📄 ${last}`;
      }
    }

    const shortHost = host.replace(/^www\./, "");
    const section = segments[0] && segments[0].length <= 30 ? ` › ${segments[0]}` : "";

    return shortHost + section;
  }

  const looksLikeUrl = (text) => /^(https?:\/\/|www\.)\S+$/i.test(String(text).trim());

  function fileLink(url, label) {
    const link = document.createElement("a");

    link.className = "afg-file-link";
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title = url;
    link.textContent = `↗ ${label}`;

    return link;
  }

  // Если картинка или видео не загрузились (нет доступа, кодек .mov/.mkv
  // не поддерживается браузером), вместо пустой рамки показываем ссылку.
  function fallbackToLink(element, url, label) {
    element.addEventListener(
      "error",
      () => element.replaceWith(fileLink(url, label)),
      { once: true }
    );
  }

  function mediaNode(rawUrl, label) {
    const url = safeUrl(rawUrl);

    if (!url) {
      return document.createTextNode(label || String(rawUrl ?? ""));
    }

    // Подпись, совпадающая с самой ссылкой, ничего не говорит — заменяем
    if (!label || looksLikeUrl(label)) {
      label = linkLabel(url);
    }

    const type = mediaType(url);

    if (type === "image") {
      const image = document.createElement("img");

      image.className = "afg-media-image";
      image.src = url;
      image.dataset.full = url;
      image.alt = label;
      image.loading = "lazy";
      fallbackToLink(image, url, label);

      return image;
    }

    if (type === "video") {
      const video = document.createElement("video");

      video.className = "afg-media";
      video.src = url;
      video.controls = true;
      video.preload = "metadata";
      video.playsInline = true;
      fallbackToLink(video, url, label);

      return video;
    }

    if (type === "audio") {
      const audio = document.createElement("audio");

      audio.className = "afg-media";
      audio.src = url;
      audio.controls = true;
      audio.preload = "none";
      fallbackToLink(audio, url, label);

      return audio;
    }

    return fileLink(url, label);
  }

  // Находит ссылки внутри обычного текста, а не только когда
  // строка целиком состоит из ссылки: «смотри https://… пожалуйста».
  const URL_IN_TEXT_RE = /https?:\/\/[^\s<>"']+/gi;
  const TRAILING_PUNCT_RE = /[.,;:!?»)\]]+$/;

  function linkifyText(text) {
    if (!/https?:\/\//i.test(text)) {
      return document.createTextNode(text);
    }

    const fragment = document.createDocumentFragment();
    let last = 0;

    for (const match of text.matchAll(URL_IN_TEXT_RE)) {
      let raw = match[0];
      const tail = raw.match(TRAILING_PUNCT_RE);

      // Точка или скобка в конце предложения — не часть ссылки.
      // Закрывающую скобку оставляем, если в ссылке есть открывающая.
      if (tail && !(tail[0] === ")" && raw.includes("("))) {
        raw = raw.slice(0, -tail[0].length);
      }

      const url = safeUrl(raw);
      if (!url) continue;

      fragment.append(document.createTextNode(text.slice(last, match.index)));
      fragment.append(mediaNode(raw));
      last = match.index + raw.length;
    }

    fragment.append(document.createTextNode(text.slice(last)));

    return fragment;
  }

  // Сообщения API очищаются при переносе в DOM:
  // исходный HTML сообщения никогда не вставляется напрямую.
  function messageContent(value) {
    const result = document.createElement("div");
    result.className = "afg-message-content";

    const parsed = new DOMParser().parseFromString(
      `<div>${String(value ?? "")}</div>`,
      "text/html"
    );

    const allowedTags = new Set([
      "P",
      "DIV",
      "SPAN",
      "BR",
      "B",
      "STRONG",
      "I",
      "EM",
      "U",
      "S",
      "UL",
      "OL",
      "LI",
      "BLOCKQUOTE",
      "PRE",
      "CODE",
    ]);

    const blockedTags = new Set([
      "SCRIPT",
      "STYLE",
      "IFRAME",
      "OBJECT",
      "EMBED",
      "SVG",
      "MATH",
      "FORM",
      "INPUT",
      "BUTTON",
      "META",
      "LINK",
    ]);

    function clean(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return linkifyText(node.textContent || "");
      }

      if (node.nodeType !== Node.ELEMENT_NODE) {
        return document.createDocumentFragment();
      }

      if (blockedTags.has(node.tagName)) {
        return document.createDocumentFragment();
      }

      if (node.tagName === "A") {
        const href = safeUrl(node.getAttribute("href"));
        const text = node.textContent?.trim() || "";

        return href ? mediaNode(href, text) : document.createTextNode(text);
      }

      if (node.tagName === "IMG") {
        const src = safeUrl(node.getAttribute("src"));

        return src
          ? mediaNode(src, node.getAttribute("alt") || "Изображение из диалога")
          : document.createDocumentFragment();
      }

      const output = allowedTags.has(node.tagName)
        ? document.createElement(node.tagName.toLowerCase())
        : document.createDocumentFragment();

      for (const child of node.childNodes) {
        output.append(clean(child));
      }

      return output;
    }

    const source = parsed.body.firstElementChild;

    if (source) {
      for (const child of source.childNodes) {
        result.append(clean(child));
      }
    }

    return result;
  }

  // Техническая информация содержит HTML. Преобразуем его в
  // обычный текст с переносами, не отображая теги и не выполняя HTML.
  function techInfoAsText(value) {
    if (value === null || value === undefined || value === "") {
      return "Нет данных";
    }

    if (typeof value !== "string") {
      return JSON.stringify(value, null, 2);
    }

    const doc = new DOMParser().parseFromString(value, "text/html");

    const parts = [];

    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push(node.textContent || "");
        return;
      }

      if (node.nodeType !== Node.ELEMENT_NODE) return;

      if (
        ["SCRIPT", "STYLE", "IFRAME", "OBJECT", "SVG", "MATH"].includes(
          node.tagName
        )
      ) {
        return;
      }

      if (node.tagName === "BR") {
        parts.push("\n");
        return;
      }

      const isBlock = ["P", "DIV", "LI"].includes(node.tagName);

      if (isBlock && parts.length) parts.push("\n");

      for (const child of node.childNodes) {
        walk(child);
      }

      if (isBlock) parts.push("\n");
    }

    for (const child of doc.body.childNodes) {
      walk(child);
    }

    return (
      parts
        .join("")
        .replace(/\u00a0/g, " ")
        .replace(/[ \t]+/g, " ")
        .replace(/ *\n */g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim() || "Нет данных"
    );
  }

  function normalizedOperatorName(value) {
    return String(value ?? "")
      .trim()
      .replace(/\s*[-–—]\s*/g, "-")
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("ru-RU");
  }

  function operatorGroup(fullName) {
    const name = String(fullName ?? "").trim();

    // Длинные префиксы должны проверяться раньше "ТП".
    const match = name.match(
      /^(ТП ОС|ТПPrem|Teachers Care|Prem|Sales|ТП|КЦ|КМ|ТС)\s*[-–—]/i
    );

    return match?.[1]?.toLocaleLowerCase("ru-RU") || null;
  }

  function currentOperatorName() {
    return (
      document
        .querySelector(".user_menu-dropdown-user_name")
        ?.textContent?.trim() || ""
    );
  }

  function currentOperatorId(rows = []) {
    // В зависимости от способа загрузки расширения operatorId
    // может быть доступен как обычная переменная, но не через
    // globalThis.
    if (typeof operatorId !== "undefined" && operatorId) {
      return String(operatorId);
    }

    if (globalThis.operatorId) {
      return String(globalThis.operatorId);
    }

    // Запасной путь — только точное совпадение полного имени.
    // Выбирать первого оператора группы небезопасно.
    const name = normalizedOperatorName(currentOperatorName());

    if (!name) return null;

    const matches = rows.filter(
      (row) => normalizedOperatorName(row?.operator?.fullName) === name
    );

    return matches.length === 1 ? String(matches[0].operator.id) : null;
  }

  function operatorName(id, fallback = "Оператор") {
    const sources = [];

    if (
      typeof operatorsarray !== "undefined" &&
      Array.isArray(operatorsarray)
    ) {
      sources.push(operatorsarray);
    }

    if (
      Array.isArray(globalThis.operatorsarray) &&
      !sources.includes(globalThis.operatorsarray)
    ) {
      sources.push(globalThis.operatorsarray);
    }

    sources.push(state.operatorRows);

    for (const rows of sources) {
      const found = rows.find(
        (row) => String(row?.operator?.id) === String(id)
      );

      if (found?.operator?.fullName) {
        return found.operator.fullName;
      }
    }

    return fallback;
  }

  function deptByOperator(id) {
    if (!id) return null;

    const name = operatorName(id, "");
    const match = name.match(
      /^(ТП ОС|ТПPrem|Teachers Care|Prem|Sales|ТП|КЦ|КМ|ТС)\s*[-–—]/i
    );

    return match?.[1] || null;
  }

  const techCommentPattern =
    /^\s*(?:routing[\s\d.:#-]*|final\s*:|итого на данном этапе|route(?:s)?\b[^\n]*(?:\bhdi\b|чатбота|кейс))/i;

  function isTechComment(message) {
    if (message.operatorId !== "autoFAQ") return false;

    const text = String(message.txt ?? "")
      .replace(/<[^>]*>/g, " ")
      .trim();

    return techCommentPattern.test(text);
  }

  function timeline(messages) {
    const markers = new Map();
    const segments = [];

    let current = null;
    let dialogStart = null;

    // Отдел — это группа, в которой лежит чат: он меняется в момент перевода, а не когда чат
    // наконец возьмёт оператор. По операторам считаем, только если событий о группах нет.
    const isGroupEvent = (m) => m.tpe === "Event" && m.eventTpe === "ChangeGroup" && m.payload?.group;
    const byGroups = messages.some(isGroupEvent);
    let waiting = null;   // перевод, после которого чат ещё никто не взял

    messages.forEach((message, index) => {
      const ts = dateMillis(message.ts);
      if (ts === null) return;

      if (
        waiting &&
        message.tpe === "Event" &&
        message.eventTpe === "AssignToOperator" &&
        message.payload?.oid &&
        message.payload.oid !== "null"
      ) {
        waiting.marker.wait = ts - waiting.since;
        waiting = null;
      }

      if (message.tpe === "Event" && message.eventTpe === "NewConversation") {
        dialogStart = ts;
      }

      if (message.tpe === "Event" && message.eventTpe === "CloseConversation") {
        if (current) {
          current.end = ts;
          current.active = false;
          segments.push(current);
          current = null;
        }

        return;
      }

      let nextDept = null;

      if (byGroups) {
        if (isGroupEvent(message)) {
          nextDept = GROUP_NAMES[message.payload.group] || "Другая группа";
        }
      } else if (
        message.tpe === "Event" &&
        ["AssignToOperator", "CreatedByOperator"].includes(message.eventTpe)
      ) {
        nextDept = deptByOperator(message.payload?.oid);
      }

      if (!byGroups && ["AnswerOperator", "OperatorComment"].includes(message.tpe)) {
        nextDept = deptByOperator(message.operatorId) || nextDept;
      }

      if (!nextDept) return;

      if (!current) {
        current = {
          dept: nextDept,
          start: ts,
          end: ts,
          active: true,
        };

        return;
      }

      if (current.dept === nextDept) return;

      current.end = ts;
      current.active = false;
      segments.push(current);

      const marker = {
        from: current.dept,
        to: nextDept,
        start: current.start,
        end: ts,
      };
      markers.set(index, marker);
      waiting = byGroups ? { marker, since: ts } : null;

      current = {
        dept: nextDept,
        start: ts,
        end: ts,
        active: true,
      };
    });

    if (current) {
      const lastTs = messages.length
        ? dateMillis(messages[messages.length - 1].ts)
        : null;

      current.end = Math.max(current.start, lastTs ?? current.start);

      segments.push(current);
    }

    // Если за весь диалог определён только один отдел,
    // считаем время с события начала диалога.
    if (segments.length === 1 && dialogStart !== null) {
      segments[0].start = Math.min(segments[0].start, dialogStart);
    }

    return {
      markers,
      last: segments.at(-1) || null,
    };
  }

  function deptLine(info, isFinal = false) {
    const row = document.createElement("div");
    row.className = "afg-dept-line";

    const caption = document.createElement("div");
    caption.className = "afg-dept-caption";
    caption.textContent = isFinal
      ? "ИТОГ ПО ПОСЛЕДНЕМУ ОТДЕЛУ"
      : "ВРЕМЯ ДО ПЕРЕДАЧИ";

    const main = document.createElement("div");
    main.className = "afg-dept-main";

    const from = document.createElement("span");
    from.className = "afg-dept-chip";
    from.textContent = isFinal ? info.dept : info.from;

    const elapsed = document.createElement("strong");
    elapsed.className = "afg-dept-duration";
    elapsed.textContent = duration(info.end - info.start);

    main.append(from, elapsed);

    if (!isFinal) {
      const arrow = document.createElement("span");
      arrow.className = "afg-dept-arrow";
      arrow.textContent = "→";

      const to = document.createElement("span");
      to.className = "afg-dept-chip";
      to.textContent = info.to;

      main.append(arrow, to);
    } else {
      const status = document.createElement("span");
      status.className = "afg-dept-status";
      status.textContent = info.active
        ? "последний этап истории"
        : "до закрытия";

      main.append(status);
    }

    const period = document.createElement("div");
    period.className = "afg-dept-period";
    period.textContent =
      `${readableDateTime(info.start)} → ` + readableDateTime(info.end);

    row.append(caption, main, period);

    if (!isFinal && info.wait > 0) {
      const wait = document.createElement("div");
      wait.className = "afg-dept-queue";
      const time = document.createElement("strong");
      time.textContent = duration(info.wait);
      wait.append(`Ожидание в очереди ${info.to} после перевода`, time);
      row.append(wait);
    }

    return row;
  }

  // "2026-10-22T07:27+03:00" → "22 октября 2026, 07:27" (МСК)
  function awakeDateText(value) {
    if (!value) return "";
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("ru-RU", {
      timeZone: "Europe/Moscow",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(date);
    const get = type => parts.find(p => p.type === type)?.value || "";
    return `${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")}`;
  }

  const GROUP_NAMES = {
    "c7bbb211-a217-4ed3-8112-98728dc382d8": "ТП",
    "8266dbb1-db44-4910-8b5f-a140deeec5c0": "ТП ОС",
    "b6f7f34d-2f08-fc19-3661-29ac00842898": "КЦ",
    "c1262bdf-444a-41e1-974e-03d754dcff25": "Prem",
  };

  function eventText(message) {
    const payload = message.payload || {};

    switch (message.eventTpe) {
      case "NewConversation":
        return "Начат новый диалог";

      case "FirstTimeInQueue":
        return "Диалог попал в очередь";

      case "RunScenario":
        return "Запущен сценарий";

      case "RunIntegration":
        return payload.name
          ? `Запущена интеграция ${payload.name}`
          : "Запущена интеграция";

      case "FinishIntegration":
        return "Интеграция завершена";

      case "CreatedByOperator":
        return `${operatorName(payload.oid)} открыл(а) диалог`;

      case "AssignToOperator":
        // Возврат в очередь приходит как назначение на оператора "null"
        if (payload.oid === "null") return "Диалог возвращён в очередь";
        if (!payload.oid) return "Назначение оператора изменено";

        // src: "operator" — действие самого оператора: взял чат в работу или передал другому
        if (payload.src === "operator") {
          if (payload.sender && payload.sender !== payload.oid) {
            return `${operatorName(payload.sender)} передал(а) диалог: ${operatorName(payload.oid)}`;
          }
          if (payload.status === "AssignedToOperator") {
            return `${operatorName(payload.oid)} взял(а) диалог в работу`;
          }
        }

        // src: "autoAssign" и прочее — автоматическое назначение из очереди
        return `Диалог назначен: ${operatorName(payload.oid)}`;

      case "ChangeGroup": {
        // Без prevGroup это стартовая группа, а не перевод
        if (!payload.prevGroup || !payload.group || payload.prevGroup === payload.group) return "";
        const group = (id) => GROUP_NAMES[id] || "другая группа";
        return `Переведён между группами: ${group(payload.prevGroup)} → ${group(payload.group)}`;
      }

      case "CloseConversation":
        if (payload.sender === "userAnswerTimer") {
          return "Автозакрытие: нет активности";
        }

        if (payload.src === "delivery") {
          return "Диалог закрыт рассылкой";
        }

        if (payload.src === "pause") {
          return "Автозакрытие после паузы";
        }

        // Пауза (status = ClosedTemporary): обычная или с автозакрытием после возврата (closeOnAwake)
        if (payload.status === "ClosedTemporary") {
          const who = payload.sender
            ? operatorName(payload.sender)
            : "Оператор";
          const until = awakeDateText(payload.awakeDt);
          const auto = String(payload.closeOnAwake) === "true";
          let text = `${who} поставил(а) диалог на паузу${auto ? " с автозакрытием" : ""}`;
          if (until) text += ` до ${until}`;
          const awakeText = String(payload.awakeText ?? "").replace(/<[^>]*>/g, " ").trim();
          if (awakeText) text += `. Сообщение после возврата: «${awakeText}»`;
          return text;
        }

        return payload.sender
          ? `${operatorName(payload.sender)} закрыл(а) диалог`
          : "Диалог закрыт";

      default:
        return "";
    }
  }

  function messageNode(message, userName) {
    let kind;
    let author;
    let tag = "";

    switch (message.tpe) {
      case "Question":
        kind = "user";
        author = userName;
        break;

      case "AnswerOperator":
        kind = "oper";
        author = operatorName(message.operatorId);
        break;

      case "OperatorComment":
        if (isTechComment(message)) return null;

        kind = "comment";
        author =
          message.operatorId === "autoFAQ"
            ? "autoFAQ"
            : operatorName(message.operatorId);
        break;

      case "AnswerOperatorWithBot":
      case "AnswerOperatorQuickReply":
      case "AnswerSystem":
      case "AnswerBot":
      case "AnswerChatterbox":
        kind = "bot";
        author = "AutoFAQ bot";

        // Шаблон отправляет оператор, хотя тип сообщения «с ботом»
        if (
          ["AnswerOperatorWithBot", "AnswerOperatorQuickReply"].includes(message.tpe) &&
          message.operatorId &&
          message.operatorId !== "autoFAQ"
        ) {
          author = operatorName(message.operatorId);
          tag = "шаблон";
        }
        break;

      default:
        return null;
    }

    const card = document.createElement("article");
    card.className = `afg-msg afg-msg-${kind}${tag ? " afg-msg-tpl" : ""}`;

    const header = document.createElement("div");
    header.className = "afg-msg-header";

    const name = document.createElement("span");
    name.className = "afg-msg-author";
    name.textContent = author;
    if (tag || kind === "comment") {
      const mark = document.createElement("span");
      mark.className = "afg-msg-tag";
      mark.textContent = tag || "заметка";
      name.append(mark);
    }

    const date = document.createElement("span");
    date.className = "afg-msg-date";
    // День указан разделителем, поэтому у сообщения — только время
    date.textContent = readableTime(message.ts);
    date.title = readableDateTime(message.ts);

    header.append(name, date);
    card.append(header, messageContent(message.txt));

    return card;
  }

  const styles = document.createElement("style");
  styles.id = STYLE_ID;

  styles.textContent = `
        .afg-panel,
        .afg-panel *,
        .afg-gallery,
        .afg-gallery * {
            box-sizing: border-box;
        }

        .afg-panel {
            /* Палитра «corporate graphite» — как в окне Userinfo (#af-glass-styles) */
            --bg: #111827;
            --surface: #1a2536;
            --surface-2: #162133;
            --surface-hover: #23334b;
            --line: #344258;
            --text: #f1f5f9;
            --muted: #94a3b8;
            --subtle: #7d8ca6;
            --accent: #a9c0ff;
            --accent-bg: rgba(66, 104, 201, .15);
            --green: #86efac;
            --amber: #fdba74;

            --btn-bg: #1b283c;
            --btn-line: #3c4d68;
            --btn-hover: #293b56;
            --btn-hover-line: #7799e2;
            --field: #0d1625;
            --field-line: #3a4961;
            --focus: #829fff;
            --primary: #4268c9;
            --primary-hover: #547ce1;
            --primary-line: #7293ed;
            --primary-text: #eef3ff;
            --close: #ffb0be;
            --close-bg: rgba(255, 116, 140, .08);
            --close-line: rgba(255, 116, 140, .3);

            position: fixed;
            top: 0;
            right: 0;
            z-index: var(--z-window, 1000000);
            display: none;
            flex-direction: column;
            width: min(480px, 100vw);
            height: 100vh;
            height: 100dvh;
            overflow: hidden;
            isolation: isolate;
            color: var(--text);
            background:
                radial-gradient(circle at 95% 0%, rgba(105, 137, 238, .13), transparent 40%),
                var(--bg);
            border-left: 1px solid var(--line);
            box-shadow: -20px 0 70px rgba(3, 9, 22, .52), inset 1px 0 rgba(255, 255, 255, .06);
            font: 14px/1.5 'Inter', system-ui, -apple-system, sans-serif;
            letter-spacing: .01em;
            -webkit-font-smoothing: antialiased;
        }

        /* Светлая тема — только область содержимого чата. Шапка, меню, подвал и окна остаются тёмными. */
        .afg-panel.afg-light .afg-chat-area {
            --bg: #eef2f8;
            --surface: #ffffff;
            --surface-2: #f6f8fc;
            --surface-hover: #e6ecf6;
            --line: rgba(30, 55, 100, .13);
            --text: #16233a;
            --muted: #475a76;
            --subtle: #6b7d98;
            --accent: #2f5fd0;
            --accent-bg: rgba(47, 95, 208, .10);
            --green: #0a7d5a;
            --amber: #b45f06;

            --btn-bg: #ffffff;
            --btn-line: rgba(30, 55, 100, .2);
            --btn-hover: #e6ecf6;
            --btn-hover-line: #5f7fc9;
            --field: #ffffff;
            --field-line: rgba(30, 55, 100, .2);
            --focus: #2f5fd0;

            color: var(--text);
            text-shadow: none;
            background:
                radial-gradient(circle at 100% 0%, rgba(47, 95, 208, .08), transparent 45%),
                var(--bg);
            scrollbar-color: rgba(47, 95, 208, .35) transparent;
        }
        .afg-panel.afg-light .afg-chat-area .afg-msg {
            box-shadow: 0 1px 2px rgba(22, 35, 58, .06), 0 6px 16px rgba(22, 35, 58, .06);
        }
        .afg-panel.afg-light .afg-chat-area .afg-msg-oper    { background: #fff8ec; }
        .afg-panel.afg-light .afg-chat-area .afg-msg-bot     { background: #eefaf4; }
        .afg-panel.afg-light .afg-chat-area .afg-msg-comment { background: #fffbe8; border-color: rgba(180, 95, 6, .35); }
        .afg-panel.afg-light .afg-chat-area .afg-message-content pre { background: rgba(22, 35, 58, .06); }

        .afg-panel button,
        .afg-panel input,
        .afg-panel select,
        .afg-panel textarea {
            font: inherit;
        }

        .afg-panel button {
            cursor: pointer;
        }

        .afg-panel button:disabled {
            opacity: .55;
            cursor: wait;
        }

        .afg-panel [hidden] {
            display: none !important;
        }

        .afg-panel :is(
            button, input, select, textarea, a
        ):focus-visible {
            outline: 2px solid var(--accent);
            outline-offset: 2px;
        }

        .afg-top {
            flex: none;
            padding: max(17px, env(safe-area-inset-top))
                18px 15px;
            border-bottom: 1px solid var(--line);
        }

        .afg-heading,
        .afg-brand,
        .afg-heading-actions,
        .afg-inline-actions {
            display: flex;
            align-items: center;
        }

        .afg-heading {
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 16px;
        }

        .afg-brand {
            min-width: 0;
            gap: 11px;
        }

        .afg-brand-mark {
            display: grid;
            place-items: center;
            flex: 0 0 36px;
            width: 36px;
            height: 36px;
            border-radius: 12px;
            color: #b9f5ff;
            background: linear-gradient(
                145deg,
                #155b75,
                #17334d
            );
            border: 1px solid rgba(103, 224, 245, .3);
            font-size: 18px;
        }

        .afg-title {
            font-size: 17px;
            font-weight: 750;
            line-height: 1.2;
            letter-spacing: -.02em;
        }

        .afg-subtitle {
            margin-top: 3px;
            color: var(--muted);
            font-size: 12px;
        }

        .afg-heading-actions,
        .afg-inline-actions {
            gap: 7px;
        }

        .afg-icon-btn {
            display: inline-grid;
            place-items: center;
            flex: none;
            width: 34px;
            height: 34px;
            padding: 0;
            color: var(--muted);
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 10px;
            transition:
                color .16s,
                background .16s,
                border-color .16s;
        }

        .afg-icon-btn:hover,
        .afg-secondary:hover {
            color: var(--text);
            background: var(--surface-hover);
            border-color: rgba(105, 204, 229, .3);
        }

        .afg-search-row {
            display: grid;
            grid-template-columns:
                minmax(0, 1fr)
                minmax(0, 1fr)
                40px;
            gap: 8px;
        }

        .afg-input {
            width: 100%;
            min-width: 0;
            height: 40px;
            padding: 0 11px;
            color: var(--text);
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 10px;
            outline: none;
        }

        .afg-input::placeholder {
            color: var(--subtle);
        }

        .afg-input:focus {
            border-color: rgba(77, 204, 229, .65);
            box-shadow: 0 0 0 3px var(--accent-bg);
        }

        .afg-input[type="date"] {
            color-scheme: dark;
        }


        /* === SVG-иконки панели === */
        .afg-i {
            width: 18px; height: 18px; display: block;
            fill: none; stroke: currentColor; stroke-width: 1.8;
            stroke-linecap: round; stroke-linejoin: round;
        }
        .afg-i-spin { animation: afgIconSpin .8s linear infinite; }
        @keyframes afgIconSpin { to { transform: rotate(360deg); } }
        .afg-title-ico, .afg-modal-title { display: inline-flex; align-items: center; }
        .afg-title-ico { margin-right: 8px; color: var(--accent, #4dcce5); }
        .afg-title-ico .afg-i { width: 17px; height: 17px; }
        .afg-icon-btn .afg-i, .afg-primary .afg-i { margin: auto; }
        .afg-key-btn { display: inline-grid; place-items: center; }
        .afg-key-btn .afg-i { width: 16px; height: 16px; }
        .afg-primary { display: inline-grid; place-items: center; }

        /* Цветные иконки: свой оттенок + лёгкая заливка замкнутых контуров */
        .afg-i-archive { --ic: #4dcce5; } .afg-i-back    { --ic: #60a5fa; }
        .afg-i-refresh { --ic: #34d399; } .afg-i-sun     { --ic: #fbbf24; }
        .afg-i-moon    { --ic: #a5b4fc; } .afg-i-user    { --ic: #c084fc; }
        .afg-i-book    { --ic: #38bdf8; } .afg-i-eraser  { --ic: #fb923c; }
        .afg-i-key     { --ic: #fbbf24; } .afg-i-shuffle { --ic: #22d3ee; }
        .afg-i-check   { --ic: #22c55e; } .afg-i-close   { --ic: #f87171; }
        .afg-i[class*="afg-i-"]:not(.afg-i-search):not(.afg-i-loader) {
            stroke: var(--ic, currentColor);
            fill: color-mix(in srgb, var(--ic, currentColor) 20%, transparent);
            filter: drop-shadow(0 0 3px color-mix(in srgb, var(--ic, currentColor) 45%, transparent));
        }
        .afg-i-sun, .afg-i-refresh, .afg-i-back, .afg-i-key, .afg-i-shuffle, .afg-i-check, .afg-i-close { fill: none !important; }
        /* Кнопка закрытия сохраняет свой красный из темы */
        .afg-icon-btn--close .afg-i-close { stroke: var(--close, #f87171); }

        /* Календарь в полях даты — свой значок вместо системного */
        .afg-input[type="date"]::-webkit-calendar-picker-indicator {
            width: 18px; height: 18px; padding: 0; margin-left: 4px; cursor: pointer; opacity: .8;
            background: center / 16px 16px no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2360a5fa' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='5' width='18' height='16' rx='2.5'/%3E%3Cpath d='M3 10h18M8 3v4M16 3v4'/%3E%3C/svg%3E");
        }
        .afg-input[type="date"]::-webkit-calendar-picker-indicator:hover { opacity: 1; }

        .afg-primary {
            display: inline-grid;
            place-items: center;
            min-height: 40px;
            color: #08202c;
            background: linear-gradient(
                145deg,
                #8ae9f2,
                #4ac9df
            );
            border: 1px solid rgba(180, 250, 255, .35);
            border-radius: 10px;
            font-weight: 750 !important;
            text-decoration: none;
            box-shadow: 0 5px 16px rgba(31, 179, 210, .16);
            transition: filter .16s, transform .16s;
        }

        .afg-primary:hover {
            filter: brightness(1.07);
            transform: translateY(-1px);
        }

        .afg-primary:active {
            transform: translateY(0);
        }

        .afg-filters {
            display: grid;
            grid-template-columns: 1fr auto 1fr;
            align-items: center;
            gap: 9px;
            margin-top: 12px;
        }

        .afg-filters .afg-input {
            height: 36px;
            padding: 0 8px;
            font-size: 13px;
        }

        .afg-date-separator {
            color: var(--subtle);
        }

        .afg-utility {
            display: grid;
            grid-template-columns: minmax(0, 1fr) auto;
            align-items: center;
            gap: 10px;
            flex: none;
            padding: 11px 18px;
            border-bottom: 1px solid var(--line);
            background: rgba(255, 255, 255, .015);
        }

        .afg-utility .afg-input {
            height: 35px;
            font-size: 14px;
        }

        .afg-utility .afg-icon-btn {
            width: 32px;
            height: 32px;
        }

        .afg-section-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            flex: none;
            min-height: 49px;
            padding: 9px 18px;
            border-bottom: 1px solid var(--line);
        }

        .afg-section-title {
            overflow: hidden;
            color: var(--muted);
            font-size: 12px;
            font-weight: 750;
            letter-spacing: .06em;
            text-overflow: ellipsis;
            text-transform: uppercase;
            white-space: nowrap;
        }

        .afg-secondary {
            min-height: 32px;
            padding: 0 10px;
            color: var(--muted);
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 8px;
            font-size: 13px !important;
            font-weight: 650 !important;
            white-space: nowrap;
        }

        .afg-chat-info {
            display: none;
            flex: none;
            padding: 12px 18px;
            border-bottom: 1px solid var(--line);
            background: var(--surface);
        }

        .afg-identifiers {
            display: grid;
            grid-template-columns: auto minmax(0, 1fr);
            gap: 32px;
        }

        .afg-identifier {
            display: flex;
            align-items: center;
            gap: 7px;
            min-width: 0;
        }

        .afg-identifier > :not(.afg-identifier-label) {
            flex: 1;
            min-width: 0;
        }

        .afg-identifier-label {
            display: flex;
            flex: none;
            color: var(--subtle);
        }

        .afg-identifier-label svg {
            width: 17px;
            height: 17px;
        }

        .afg-copy {
            display: block;
            width: 100%;
            overflow: hidden;
            padding: 0;
            color: var(--accent);
            background: none;
            border: 0;
            text-align: left;
            text-overflow: ellipsis;
            white-space: nowrap;
            font-size: 13px !important;
            font-weight: 650 !important;
        }

        .afg-copy:hover {
            text-decoration: underline;
        }

        .afg-chat-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 7px;
            margin-top: 11px;
        }

        .afg-chat-area {
            display: flex;
            flex: 1;
            flex-direction: column;
            min-height: 0;
            gap: 12px;
            overflow: auto;
            padding: 18px;
            overscroll-behavior: contain;
            overflow-anchor: none;
            scroll-behavior: auto;
            scrollbar-color:
                rgba(66, 104, 201, .4)
                transparent;
            scrollbar-width: thin;
        }

        .afg-empty {
            display: flex;
            flex: 1;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            min-height: 240px;
            padding: 24px;
            text-align: center;
        }

        .afg-empty-icon {
            display: grid;
            place-items: center;
            width: 66px;
            height: 66px;
            margin-bottom: 18px;
            color: var(--accent);
            background: var(--accent-bg);
            border: 1px solid rgba(66, 104, 201, .25);
            border-radius: 21px;
            font-size: 27px;
        }

        /* === Анимация загрузки === */
        .afg-spinner { position: relative; display: block; width: 38px; height: 38px; }
        .afg-spinner-ring {
            position: absolute; inset: 0; border-radius: 50%;
            border: 3px solid transparent;
            border-top-color: var(--accent);
            border-right-color: color-mix(in srgb, var(--accent) 40%, transparent);
            animation: afgSpin 1s cubic-bezier(.5, .1, .5, .9) infinite;
            filter: drop-shadow(0 0 4px color-mix(in srgb, var(--accent) 60%, transparent));
        }
        .afg-spinner-ring--2 {
            inset: 7px; border-width: 2px;
            border-top-color: #34d399;
            border-right-color: transparent;
            border-left-color: color-mix(in srgb, #34d399 40%, transparent);
            animation-duration: 1.4s; animation-direction: reverse;
            filter: drop-shadow(0 0 4px rgba(52, 211, 153, .5));
        }
        .afg-spinner-dot {
            position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px 0 0 -3px;
            border-radius: 50%; background: var(--accent);
            animation: afgPulse 1.2s ease-in-out infinite;
        }
        .afg-empty-icon--loading { animation: afgBreath 2s ease-in-out infinite; }
        .afg-loading-text::after {
            content: ""; display: inline-block; width: 1.2em; text-align: left;
            animation: afgDots 1.4s steps(4, end) infinite;
        }
        @keyframes afgSpin { to { transform: rotate(360deg); } }
        @keyframes afgPulse { 0%, 100% { transform: scale(.6); opacity: .5; } 50% { transform: scale(1.3); opacity: 1; } }
        @keyframes afgBreath { 0%, 100% { box-shadow: 0 0 0 0 rgba(66, 104, 201, .0); } 50% { box-shadow: 0 0 22px 2px rgba(66, 104, 201, .28); } }
        @keyframes afgDots { 0% { content: ""; } 25% { content: "."; } 50% { content: ".."; } 75%, 100% { content: "..."; } }
        @media (prefers-reduced-motion: reduce) {
            .afg-spinner-ring, .afg-spinner-dot, .afg-empty-icon--loading, .afg-loading-text::after { animation-duration: 3s; }
        }

        .afg-empty-title {
            margin-bottom: 7px;
            font-size: 18px;
            font-weight: 750;
        }

        .afg-empty-text {
            max-width: 280px;
            color: var(--muted);
            font-size: 14px;
            line-height: 1.6;
        }

        .chatlist {
            display: block;
            flex: none;
            width: 100%;
            padding: 13px 14px;
            color: var(--text);
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 13px;
            text-align: left;
            transition:
                background .16s,
                border-color .16s,
                transform .16s;
        }

        .chatlist:hover {
            background: var(--surface-hover);
            border-color: var(--btn-hover-line);
            transform: translateY(-1px);
        }

        .afg-list-top,
        .afg-list-bottom {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
        }

        .afg-list-top {
            margin-bottom: 7px;
            color: var(--muted);
            font-size: 12px;
        }

        .afg-list-name {
            overflow: hidden;
            font-size: 14px;
            font-weight: 700;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .afg-list-tag {
            flex: none;
            color: var(--accent);
            font-size: 12px;
        }

        .afg-list-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
}

.afg-rate-badge {
    display: inline-grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    font-size: 11px;
    font-weight: 700;
    line-height: 1;
    background: var(--surface-2);
    border: 1px solid var(--line);
    color: var(--text);
    flex-shrink: 0;
}

/* Цветовые акценты под оценку (если это число от 1 до 5) */
.afg-rate-badge[data-rate="5"] {
    background: rgba(109, 217, 173, 0.2);
    border-color: rgba(109, 217, 173, 0.4);
    color: var(--green);
}

.afg-rate-badge[data-rate="4"] {
    background: rgba(66, 104, 201, 0.2);
    border-color: rgba(66, 104, 201, 0.45);
    color: var(--accent);
}

.afg-rate-badge[data-rate="1"],
.afg-rate-badge[data-rate="2"],
.afg-rate-badge[data-rate="3"] {
    background: rgba(242, 199, 119, 0.2);
    border-color: rgba(242, 199, 119, 0.4);
    color: var(--amber);
}

.afg-rate-badge--icon {
    font-size: 13px;
}

        .afg-msg {
            flex: none;
            width: fit-content;
            max-width: min(88%, 390px);
            padding: 11px 13px;
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 15px;
            box-shadow: 0 6px 19px rgba(0, 0, 0, .07);
            overflow-wrap: anywhere;
        }

        .afg-msg-user {
            align-self: flex-start;
            border-left: 2px solid var(--accent);
            border-top-left-radius: 5px;
        }

        .afg-msg-oper {
            align-self: flex-end;
            border-right: 2px solid var(--amber);
            border-top-right-radius: 5px;
        }

        .afg-msg-bot {
            align-self: flex-end;
            border-right: 2px solid var(--green);
            border-top-right-radius: 5px;
        }

        .afg-msg-comment {
            align-self: center;
            width: min(94%, 420px);
            max-width: 94%;
            background: var(--surface-2);
            border-style: dashed;
        }

        .afg-msg-header {
            display: flex;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 8px;
            padding-bottom: 7px;
            border-bottom: 1px solid var(--line);
        }

        .afg-msg-author {
            min-width: 0;
            overflow-wrap: anywhere;
            font-size: 13px;
            font-weight: 750;
        }

        .afg-msg-user .afg-msg-author {
            color: var(--accent);
        }

        .afg-msg-oper .afg-msg-author {
            color: var(--amber);
        }

        .afg-msg-bot .afg-msg-author {
            color: var(--green);
        }

        .afg-msg-date {
            flex: none;
            color: var(--subtle);
            font-size: 11px;
            text-align: right;
        }

        .afg-message-content {
            font-size: 15px;
            line-height: 1.65;
        }

        .afg-message-content :first-child {
            margin-top: 0;
        }

        .afg-message-content :last-child {
            margin-bottom: 0;
        }

        .afg-message-content p {
            margin: 0 0 8px;
        }

        .afg-message-content pre {
            max-width: 100%;
            overflow: auto;
            padding: 10px;
            background: rgba(0, 0, 0, .17);
            border-radius: 8px;
        }

        .afg-message-content a {
            color: var(--accent);
        }

        .afg-media-image,
        .afg-media {
            display: block;
            max-width: 100%;
            max-height: 320px;
            margin: 7px 0;
            border-radius: 10px;
        }

        .afg-media-image {
            cursor: zoom-in;
        }

        .afg-file-link {
            display: inline-block;
            max-width: 100%;
            overflow-wrap: anywhere;
            margin: 5px 0;
            padding: 6px 9px;
            color: var(--accent);
            background: var(--accent-bg);
            border-radius: 7px;
            text-decoration: none;
        }

        .afg-event {
            align-self: center;
            flex: none;
            max-width: 95%;
            padding: 5px 10px;
            color: var(--muted);
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 20px;
            font-size: 12px;
            text-align: center;
        }

        .afg-dept-line {
            align-self: center;
            display: flex;
            flex: none;
            flex-direction: column;
            align-items: center;
            gap: 7px;
            width: min(96%, 410px);
            padding: 11px 14px;
            background: var(--surface-2);
            border: 1px solid var(--line);
            border-radius: 13px;
            text-align: center;
        }

        .afg-dept-caption {
            color: var(--subtle);
            font-size: 11px;
            font-weight: 750;
            letter-spacing: .08em;
        }

        .afg-dept-main {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: center;
            gap: 7px;
        }

        .afg-dept-chip {
            padding: 4px 9px;
            color: var(--accent);
            background: var(--accent-bg);
            border-radius: 7px;
            font-size: 13px;
            font-weight: 750;
        }

        .afg-dept-duration {
            color: var(--text);
            font-size: 17px;
            font-weight: 800;
            font-variant-numeric: tabular-nums;
        }

        .afg-dept-arrow,
        .afg-dept-status {
            color: var(--muted);
            font-size: 13px;
        }

        .afg-dept-queue {
          display: inline-flex;
          flex-wrap: wrap;
          justify-content: center;
          align-items: center;
          gap: 4px 8px;
          margin-top: 8px;
          padding: 5px 14px;
          border: 1px solid #f59e0b;
          border-radius: 999px;
          background: rgba(245, 158, 11, .16);
          color: #fbbf24;
          font-size: 13px;
          font-weight: 600;
        }

        .afg-dept-queue strong {
          font-size: 14px;
        }

        .afg-dept-period {
            color: var(--muted);
            font-size: 12px;
            font-variant-numeric: tabular-nums;
        }

        .afg-footer {
            display: none;
            flex: none;
            padding:
                12px 18px
                max(14px, env(safe-area-inset-bottom));
            background: var(--surface);
            border-top: 1px solid var(--line);
        }

        .afg-footer textarea {
            display: block;
            height: 68px;
            min-height: 54px;
            max-height: 180px;
            padding: 10px 12px;
            resize: vertical;
        }

        .afg-compose-actions {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 9px;
            margin-top: 9px;
        }

        .afg-compose-options {
            display: flex;
            align-items: center;
            gap: 14px;
            color: var(--muted);
            font-size: 13px;
        }

        .afg-compose-options label {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            cursor: pointer;
        }

        .afg-compose-options input {
            accent-color: var(--primary);
        }

        .afg-modal-layer {
            position: absolute;
            inset: 0;
            z-index: 5;
            display: none;
            align-items: center;
            justify-content: center;
            padding: 14px;
            background: rgba(3, 9, 19, .73);
            backdrop-filter: blur(8px);
        }

        .afg-modal-layer.afg-open {
            display: flex;
        }

        .afg-modal {
            display: flex;
            flex-direction: column;
            width: min(100%, 410px);
            max-height: min(740px, calc(100dvh - 28px));
            overflow: hidden;
            padding: 18px;
            color: var(--text);
            background: var(--surface);
            border: 1px solid var(--line);
            border-radius: 17px;
            box-shadow: 0 25px 75px rgba(0, 0, 0, .35);
        }

        .afg-modal-head {
            display: flex;
            flex: none;
            justify-content: space-between;
            align-items: center;
            gap: 10px;
            margin-bottom: 15px;
            font-size: 16px;
            font-weight: 750;
        }

        #AF_ChatHis #datafield {
            min-height: 0;
            overflow-y: auto;
            overscroll-behavior: contain;
            padding-right: 4px;
        }

        .afg-data-row {
            padding: 10px 0;
            border-bottom: 1px solid var(--line);
        }

        .afg-data-label {
            margin-bottom: 4px;
            color: var(--subtle);
            font-size: 11px;
            font-weight: 750;
            letter-spacing: .07em;
            text-transform: uppercase;
        }

        .afg-data-value {
            overflow-wrap: anywhere;
            white-space: pre-wrap;
            font-size: 14px;
            line-height: 1.55;
        }

        .afg-modal-actions {
            display: flex;
            flex: none;
            justify-content: flex-end;
            margin-top: 15px;
            padding-top: 15px;
            border-top: 1px solid var(--line);
        }

        .afg-modal-actions .afg-primary:not([href]) {
            opacity: .5;
            pointer-events: none;
        }

        .afg-gallery {
            position: fixed;
            inset: 0;
            z-index: var(--z-popout, 1001000);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 55px 65px;
            background: rgba(2, 7, 16, .94);
            backdrop-filter: blur(14px);
        }

        .afg-gallery img {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
            border-radius: 8px;
        }

        .afg-gallery button {
            position: absolute;
            display: grid;
            place-items: center;
            width: 40px;
            height: 40px;
            color: #fff;
            background: rgba(255, 255, 255, .13);
            border: 1px solid rgba(255, 255, 255, .17);
            border-radius: 12px;
            font-size: 20px;
        }

        .afg-gallery-prev {
            left: 12px;
            top: 50%;
        }

        .afg-gallery-next {
            right: 12px;
            top: 50%;
        }

        .afg-gallery-close {
            right: 14px;
            top: 14px;
        }

        .afg-gallery-counter {
            position: absolute;
            top: 22px;
            left: 50%;
            transform: translateX(-50%);
            color: #fff;
            font-size: 13px;
        }

        .afg-toast {
            position: fixed;
            right: 18px;
            bottom: 18px;
            z-index: var(--z-popout, 1001000);
            max-width: 340px;
            padding: 11px 15px;
            color: #fff;
            background: #1b283c;
            border: 1px solid #7799e2;
            border-radius: 11px;
            box-shadow: 0 12px 35px rgba(0, 0, 0, .3);
            font: 13px Inter, sans-serif;
        }

        @media (max-width: 460px) {
            .afg-top {
                padding-left: 13px;
                padding-right: 13px;
            }

            .afg-utility,
            .afg-section-bar,
            .afg-chat-info,
            .afg-chat-area,
            .afg-footer {
                padding-left: 13px;
                padding-right: 13px;
            }

            .afg-search-row {
                grid-template-columns:
                    minmax(0, 1fr)
                    minmax(0, 1fr)
                    38px;
                gap: 6px;
            }

            .afg-search-row .afg-input {
                padding: 0 8px;
                font-size: 12px;
            }

            .afg-utility {
                gap: 6px;
            }

            .afg-inline-actions {
                gap: 4px;
            }

            .afg-utility .afg-icon-btn {
                width: 29px;
                height: 32px;
            }

            .afg-msg {
                max-width: 94%;
            }

            .afg-gallery {
                padding: 55px 48px;
            }


.afg-panel.afg-light .afg-chat-area .afg-user-type--unknown {
    color: #485a70;
    background: #e0e7ee;
    border-color: #b6c4d2;
}
        }

        @media (prefers-reduced-motion: reduce) {
            .afg-panel *,
            .afg-gallery * {
                animation: none !important;
                transition: none !important;
                scroll-behavior: auto !important;
            }
        }

		/* Тип пользователя рядом с именем */
.afg-panel .afg-user-subtitle {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
}

.afg-panel .afg-subtitle-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 800;
    color: var(--text);
}

.afg-panel .afg-user-type {
    flex: none;
    padding: 2px 7px;
    color: var(--accent);
    background: var(--accent-bg);
    border: 1px solid var(--line);
    border-radius: 6px;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.3;
    white-space: nowrap;
}

/* Цвета — именно здесь, вне @media и после базового правила */

.afg-panel .afg-user-type--student {
    color: #f3a5aa;
    background: rgba(218, 100, 113, .13);
    border-color: rgba(218, 100, 113, .32);
}

.afg-panel .afg-user-type--teacher {
    color: #7dd3fc;
    background: rgba(30, 144, 255, .15);
    border-color: rgba(30, 144, 255, .3);
}

.afg-panel .afg-user-type--parent {
    color: #9bdfb5;
    background: rgba(94, 185, 133, .13);
    border-color: rgba(94, 185, 133, .32);
}

.afg-panel .afg-user-type--unknown {
    color: #bac6d7;
    background: rgba(148, 163, 184, .12);
    border-color: rgba(148, 163, 184, .29);
}

.afg-panel.afg-light .afg-chat-area .afg-user-type--student {
    color: #9b3f4b;
    background: #f4dfe1;
    border-color: #dcadb3;
}

.afg-panel.afg-light .afg-chat-area .afg-user-type--teacher {
    color: #176a71;
    background: #d7eff0;
    border-color: #a2d2d4;
}

.afg-panel.afg-light .afg-chat-area .afg-user-type--parent {
    color: #316b48;
    background: #dcefe3;
    border-color: #acd3ba;
}

.afg-panel.afg-light .afg-chat-area .afg-user-type--unknown {
    color: #485a70;
    background: #e0e7ee;
    border-color: #b6c4d2;
}

/* Статус остаётся доступным скринридеру, но не занимает место */
.afg-panel .afg-visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
}

/* Четыре компактные кнопки в шапке */
.afg-panel .afg-heading-actions {
    flex: none;
}

.afg-panel .afg-brand > div:last-child {
    min-width: 0;
}

/* Кнопка сворачивания/разворачивания */
.afg-footer-toggle {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 100%;
    padding: 4px 10px;
    margin-bottom: 8px;
    background: transparent;
    border: none;
    color: var(--muted);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    border-radius: 6px;
    transition: background 0.16s, color 0.16s;
}

.afg-footer-toggle:hover {
    background: var(--surface-hover);
    color: var(--text);
}

.afg-footer-toggle-icon {
    font-size: 10px;
    transition: transform 0.2s ease;
}

/* Свёрнутое состояние */
.afg-footer.afg-footer--collapsed {
    padding-top: 6px;
    padding-bottom: max(6px, env(safe-area-inset-bottom));
}

.afg-footer.afg-footer--collapsed .afg-footer-toggle {
    margin-bottom: 0;
}

.afg-footer.afg-footer--collapsed .afg-footer-body {
    display: none;
}

/* Развёрнутое состояние: переворачиваем стрелку */
.afg-footer:not(.afg-footer--collapsed) .afg-footer-toggle-icon {
    transform: rotate(180deg);
}

/* ===== Оформление как в Userinfo ===== */
.afg-panel {
    text-shadow: 0 1px 2px rgba(0, 0, 0, .5);
}

.afg-panel .afg-heading {
    position: relative;
    justify-content: flex-start;
    gap: 8px;
    margin-bottom: 14px;
    padding-bottom: 12px;
    border-bottom: 1px solid rgba(66, 104, 201, .15);
}

.afg-panel .afg-heading::after {
    content: '';
    position: absolute;
    bottom: -1px;
    left: 0;
    width: 40%;
    height: 1px;
    background: linear-gradient(90deg, rgba(66, 104, 201, .6), transparent);
}

.afg-panel .afg-brand {
    flex: 1;
}

.afg-panel .afg-title {
    color: var(--text);
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0;
}

.afg-panel .afg-icon-btn,
.afg-panel .afg-secondary {
    color: var(--text);
    background: var(--btn-bg);
    border: 1px solid var(--btn-line);
    border-radius: 9px;
    transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
}

.afg-panel .afg-icon-btn {
    width: 34px;
    height: 34px;
    font-size: 16px;
}

.afg-panel .afg-secondary {
    min-height: 34px;
    padding: 0 14px;
    font-size: 13px !important;
    font-weight: 600 !important;
}

.afg-panel .afg-icon-btn:hover:not(:disabled),
.afg-panel .afg-secondary:hover:not(:disabled) {
    color: var(--text);
    background: var(--btn-hover);
    border-color: var(--btn-hover-line);
    transform: translateY(-1px);
}

.afg-panel .afg-icon-btn:active:not(:disabled),
.afg-panel .afg-secondary:active:not(:disabled) {
    transform: translateY(0) scale(.98);
}

.afg-panel .afg-icon-btn--close {
    color: var(--close);
    background: var(--close-bg);
    border-color: var(--close-line);
}

.afg-panel .afg-icon-btn--close:hover:not(:disabled) {
    color: var(--close);
    background: var(--close-bg);
    border-color: var(--close);
}

.afg-panel .afg-input {
    color: var(--text);
    background: var(--field);
    border: 1px solid var(--field-line);
    border-radius: 9px;
    font-weight: 500;
    transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease;
}

.afg-panel .afg-input::placeholder {
    color: var(--subtle);
    font-weight: 500;
}

.afg-panel .afg-input:focus {
    border-color: var(--focus);
    box-shadow: 0 0 0 3px rgba(110, 152, 247, .16);
}

.afg-panel .afg-input:focus {
    background: #142034;
}

.afg-panel .afg-search-row {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 36px;
}

.afg-panel .afg-search-row .afg-input {
    height: 36px;
    text-align: center;
    font-weight: 600;
}

.afg-panel .afg-primary {
    min-height: 36px;
    color: var(--primary-text);
    background: var(--primary);
    border: 1px solid var(--primary-line);
    border-radius: 9px;
    font-weight: 600 !important;
    text-shadow: none;
    box-shadow: 0 5px 15px rgba(58, 96, 205, .22);
    transition: background-color .16s ease, border-color .16s ease, transform .16s ease;
}

.afg-panel .afg-primary:hover {
    filter: none;
    background: var(--primary-hover);
    transform: translateY(-1px);
}

.afg-panel #sendmsgtochatornotes {
    padding: 0 16px;
}

.afg-panel .afg-section-title,
.afg-panel .afg-identifier-label,
.afg-panel .afg-data-label {
    color: var(--muted);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: .08em;
}

.afg-panel .afg-utility {
    background: transparent;
}

.afg-panel .afg-chat-info {
    background: var(--surface-2);
}

/* ID пользователя + ключик логинера */
.afg-panel .afg-id-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.afg-panel .afg-id-row .afg-copy {
    flex: 0 1 auto;
    width: auto;
    min-width: 0;
}

.afg-panel .afg-copy {
    font-family: 'JetBrains Mono', monospace;
    font-size: 14px !important;
    font-weight: 700 !important;
}

.afg-panel .afg-key-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 28px;
    height: 28px;
    padding: 0;
    color: var(--accent);
    background: rgba(66, 104, 201, .08);
    border: 1px solid rgba(66, 104, 201, .25);
    border-radius: 6px;
    font-size: 14px;
    transition: all .3s cubic-bezier(.34, 1.56, .64, 1);
}

.afg-panel .afg-key-btn:hover:not(:disabled) {
    background: rgba(66, 104, 201, .2);
    border-color: rgba(66, 104, 201, .6);
    box-shadow: 0 0 12px rgba(66, 104, 201, .3);
    transform: scale(1.1) rotate(-8deg);
}

.afg-panel .afg-key-btn:active { transform: scale(.9); }
.afg-panel .afg-key-btn.is-loading { opacity: 1; cursor: wait; animation: afgKeyPulse 1s ease-in-out infinite; }
.afg-panel .afg-key-btn.is-success { background: rgba(34, 197, 94, .2); border-color: rgba(34, 197, 94, .6); }
.afg-panel .afg-key-btn.is-error { background: rgba(239, 68, 68, .2); border-color: rgba(239, 68, 68, .6); }

@keyframes afgKeyPulse {
    0%, 100% { transform: scale(1); }
    50% { transform: scale(1.06); }
}

/* Карточки результатов — как карточки услуг в Userinfo */
.afg-panel .chatlist {
    border-left: 3px solid #617fbd;
    border-radius: 10px;
}

.afg-panel .chatlist:hover {
    border-left-color: #92afff;
}

.afg-panel .afg-msg {
    border-radius: 12px;
}

.afg-panel .afg-empty-icon {
    border-radius: 16px;
}

.afg-panel .afg-modal {
    background: var(--bg);
    border-radius: 18px;
}

/* ===== Перевод чата: выбор оператора ТП ===== */
.afg-panel .afg-rp-chat {
    margin: -6px 0 12px;
    color: var(--muted);
    font-size: 12px;
}

.afg-panel .afg-rp-chat b {
    color: var(--text);
    font-family: 'JetBrains Mono', monospace;
    font-weight: 600;
}

.afg-panel .afg-rp-filter {
    height: 36px;
    padding: 0 12px;
    flex: none;
}

.afg-panel .afg-rp-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 120px;
    max-height: 340px;
    margin-top: 10px;
    padding-right: 4px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: rgba(66, 104, 201, .4) transparent;
}

.afg-panel .afg-rp-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 8px 12px;
    color: var(--text);
    background: var(--btn-bg);
    border: 1px solid var(--btn-line);
    border-left: 3px solid var(--btn-line);
    border-radius: 9px;
    text-align: left;
    transition: background-color .16s ease, border-color .16s ease;
}

.afg-panel .afg-rp-item:hover {
    background: var(--btn-hover);
    border-color: var(--btn-hover-line);
}

.afg-panel .afg-rp-item[aria-selected="true"] {
    background: var(--accent-bg);
    border-color: var(--primary-line);
    border-left-color: var(--primary-line);
}

.afg-panel .afg-rp-dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: #94a3b8;
}

.afg-panel .afg-rp-dot--Online { background: #22c55e; box-shadow: 0 0 6px rgba(34, 197, 94, .6); }
.afg-panel .afg-rp-dot--Busy { background: #f59e0b; }
.afg-panel .afg-rp-dot--Pause { background: #94a3b8; }

.afg-panel .afg-rp-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 14px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.afg-panel .afg-rp-meta {
    flex: none;
    color: var(--muted);
    font-size: 12px;
    white-space: nowrap;
}

.afg-panel .afg-rp-info {
    margin-top: 8px;
    color: var(--muted);
    font-size: 12px;
}

.afg-panel .afg-rp-empty {
    padding: 22px 10px;
    color: var(--muted);
    font-size: 13px;
    text-align: center;
}

.afg-panel .afg-rp-error {
    margin-top: 12px;
    padding: 10px 12px;
    color: #fca5a5;
    background: rgba(220, 20, 60, .1);
    border: 1px solid rgba(220, 20, 60, .3);
    border-radius: 9px;
    font-size: 13px;
    line-height: 1.5;
}

.afg-panel.afg-light .afg-chat-area .afg-rp-error {
    color: #9b2335;
    background: #fbe9ec;
    border-color: #f1b9c3;
}

.afg-panel .afg-rp-confirm {
    padding: 14px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-left: 3px solid #fdba74;
    border-radius: 10px;
    font-size: 14px;
    line-height: 1.55;
}

.afg-panel .afg-rp-confirm b {
    color: var(--text);
}

.afg-panel .afg-rp-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex: none;
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
}

.afg-panel .afg-rp-actions .afg-primary {
    padding: 0 16px;
}

.afg-panel .afg-rp-actions .afg-primary:disabled {
    opacity: .5;
    cursor: not-allowed;
    transform: none;
}

        /* ===== Быстрый период ===== */
        .afg-panel .afg-presets { display: flex; gap: 6px; margin-top: 8px; }
        .afg-panel .afg-presets button { flex: 1; padding: 4px 6px; color: var(--muted); background: transparent; border: 1px solid var(--line); border-radius: 8px; font-size: 12px; font-weight: 600; transition: color .16s, background-color .16s, border-color .16s; }
        .afg-panel .afg-presets button:hover { color: var(--text); border-color: var(--btn-hover-line); }
        .afg-panel .afg-presets button[aria-pressed="true"] { color: #fff; background: rgba(66, 104, 201, .45); border-color: var(--primary-line); }
        /* В открытом чате даты не нужны: прячем, чтобы переписке досталось больше места.
           Поставили курсор в поиск — период появляется снова */
        .afg-panel.afg-in-chat .afg-top:not(:has(:is(input, .afg-presets button):focus)) :is(.afg-filters, .afg-presets) { display: none; }

        /* ===== Сводка по чату ===== */
        .afg-panel .afg-chat-info { padding: 11px 18px; }
        .afg-panel .afg-identifiers > div { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .afg-panel .afg-identifiers .afg-identifier-label { flex: none; margin: 0; }
        .afg-panel .afg-identifiers .afg-copy { min-width: 0; margin: 0; }
        .afg-panel .afg-empty-icon > .afg-i { --ic: currentColor; width: 28px; height: 28px; }
        .afg-panel .afg-summary { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
        .afg-panel .afg-chip { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; padding: 3px 9px; color: #d5e0f3; background: rgba(148, 163, 184, .12); border: 1px solid rgba(148, 163, 184, .22); border-radius: 8px; font-size: 12px; font-weight: 600; text-shadow: none; }
        .afg-panel .afg-chip small { color: var(--muted); font-size: 12px; font-weight: 500; }
        .afg-panel .afg-chip[data-tone="good"] { color: #a7f3c9; background: rgba(34, 197, 94, .14); border-color: rgba(34, 197, 94, .34); }
        .afg-panel .afg-chip[data-tone="warn"] { color: #fde08a; background: rgba(245, 158, 11, .14); border-color: rgba(245, 158, 11, .34); }
        .afg-panel .afg-chip[data-tone="bad"] { color: #ffb4bf; background: rgba(239, 68, 68, .15); border-color: rgba(239, 68, 68, .36); }
        .afg-panel .afg-chip[data-tone="accent"] { color: #cfdcff; background: rgba(66, 104, 201, .26); border-color: rgba(130, 159, 255, .36); }
        .afg-panel .afg-chat-actions { flex-wrap: nowrap; }
        .afg-panel .afg-chat-actions .afg-secondary { flex: 1 1 auto; padding: 0 10px; }

        /* ===== Поиск и фильтр внутри чата ===== */
        .afg-panel .afg-tools { display: none; flex: none; padding: 9px 18px; border-bottom: 1px solid var(--line); }
        .afg-panel.afg-in-chat.afg-find-open .afg-tools { display: block; }
        .afg-panel:not(.afg-info-open) .afg-summary { display: none; }
        .afg-panel .afg-chat-actions { margin-top: 8px; }
        .afg-panel .afg-chat-actions .afg-icon-btn { flex: none; }
        .afg-panel .afg-chat-actions .afg-icon-btn[aria-expanded="true"] { background: rgba(66, 104, 201, .45); border-color: var(--primary-line); }
        .afg-panel .afg-find { position: relative; display: flex; align-items: center; gap: 6px; }
        .afg-panel .afg-find > .afg-i { position: absolute; left: 10px; width: 15px; height: 15px; color: var(--subtle); pointer-events: none; }
        .afg-panel .afg-find .afg-input { height: 34px; padding: 0 10px 0 32px; font-size: 13px; }
        .afg-panel .afg-find-count { flex: none; min-width: 46px; color: var(--muted); font-size: 12px; text-align: center; font-variant-numeric: tabular-nums; }
        .afg-panel .afg-find .afg-icon-btn { width: 30px; height: 34px; }
        .afg-panel .afg-find .afg-i-up, .afg-panel .afg-find .afg-i-down { --ic: var(--accent); fill: none !important; }
        .afg-panel .afg-kinds { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
        .afg-panel .afg-kinds button { padding: 3px 9px; color: var(--muted); background: transparent; border: 1px solid transparent; border-radius: 8px; font-size: 12px; font-weight: 600; }
        .afg-panel .afg-kinds button:hover { color: var(--text); background: var(--surface-hover); }
        .afg-panel .afg-kinds button[aria-pressed="true"] { color: #fff; background: rgba(66, 104, 201, .45); border-color: var(--primary-line); }
        .afg-panel .afg-kinds b { margin-left: 3px; font-weight: 600; opacity: .7; }

        .afg-chat-area[data-kind="user"] > :not(.afg-msg-user, .afg-day),
        .afg-chat-area[data-kind="oper"] > :not(.afg-msg-oper, .afg-msg-tpl, .afg-day),
        .afg-chat-area[data-kind="notes"] > :not(.afg-msg-comment, .afg-day),
        .afg-chat-area[data-kind="media"] > :not(:has(.afg-media-image, .afg-media, .afg-file-link), .afg-day) { display: none; }
        ::highlight(afg-find) { color: #1b1300; background: #ffd54a; }
        ::highlight(afg-find-now) { color: #fff; background: #e8590c; }

        /* ===== Переписка ===== */
        .afg-panel .afg-day { align-self: center; flex: none; padding: 3px 12px; color: var(--text); background: var(--surface); border: 1px solid var(--line); border-radius: 9px; font-size: 12px; font-weight: 700; }
        .afg-panel .afg-msg { padding: 10px 13px; }
        .afg-panel .afg-msg-header { margin-bottom: 5px; padding-bottom: 0; border-bottom: 0; }
        .afg-panel .afg-msg-date { font-variant-numeric: tabular-nums; }
        .afg-panel:not(.afg-light) .afg-msg-user { background: linear-gradient(135deg, rgba(90, 130, 235, .2), rgba(90, 130, 235, .07)), var(--surface-2); border-color: rgba(130, 159, 255, .26); }
        .afg-panel:not(.afg-light) .afg-msg-oper { background: linear-gradient(225deg, rgba(251, 146, 60, .17), rgba(251, 146, 60, .05)), var(--surface-2); border-color: rgba(253, 186, 116, .24); }
        .afg-panel:not(.afg-light) .afg-msg-bot { background: linear-gradient(225deg, rgba(74, 222, 128, .13), rgba(74, 222, 128, .04)), var(--surface-2); border-color: rgba(134, 239, 172, .2); }
        .afg-panel:not(.afg-light) .afg-msg-comment { background: rgba(250, 204, 21, .07); border-color: rgba(250, 204, 21, .3); }
        .afg-panel .afg-msg-tag { margin-left: 6px; padding: 1px 6px; color: var(--muted); background: rgba(148, 163, 184, .16); border-radius: 5px; font-size: 11px; font-weight: 600; }
        .afg-panel .afg-event--transfer { color: var(--text); background: rgba(66, 104, 201, .22); border-color: rgba(130, 159, 255, .4); font-weight: 600; }

        .afg-panel .afg-jump { position: absolute; right: 18px; z-index: 3; display: none; gap: 6px; }
        .afg-panel.afg-in-chat .afg-jump { display: flex; }
        .afg-panel .afg-jump button[hidden] { display: none; }
        .afg-panel .afg-jump button { display: grid; place-items: center; width: 34px; height: 34px; padding: 0; color: #dbe6ff; background: rgba(27, 40, 60, .94); border: 1px solid var(--btn-hover-line); border-radius: 50%; box-shadow: 0 6px 18px rgba(0, 0, 0, .35); }
        .afg-panel .afg-jump button:hover { background: var(--primary); }
        .afg-panel .afg-jump .afg-i { --ic: currentColor; fill: none !important; }

        /* ===== Результаты ===== */
        .afg-panel .chatlist { --rate: #617fbd; padding: 11px 13px; border-left-color: var(--rate); }
        .afg-panel .chatlist[data-rate="5"], .afg-panel .chatlist[data-rate="4"] { --rate: #34d399; }
        .afg-panel .chatlist[data-rate="3"] { --rate: #fbbf24; }
        .afg-panel .chatlist[data-rate="1"], .afg-panel .chatlist[data-rate="2"] { --rate: #f87171; }
        .afg-panel .chatlist:hover { border-left-color: var(--rate); }
        .afg-panel .chatlist.is-last { background: var(--surface-hover); border-color: var(--btn-hover-line); border-left-color: var(--rate); }
        .afg-panel .afg-rate-badge { width: 26px; height: 26px; font-size: 13px; }
        .afg-panel .afg-rate-badge[data-rate="4"] { background: rgba(109, 217, 173, .14); border-color: rgba(109, 217, 173, .34); color: var(--green); }
        .afg-panel .afg-rate-badge[data-rate="1"], .afg-panel .afg-rate-badge[data-rate="2"] { background: rgba(239, 68, 68, .18); border-color: rgba(239, 68, 68, .42); color: #ff9aa8; }
        .afg-panel.afg-light .afg-chat-area .afg-rate-badge[data-rate="1"], .afg-panel.afg-light .afg-chat-area .afg-rate-badge[data-rate="2"] { color: #b4232f; }
        .afg-panel .afg-rate-badge--icon { color: var(--muted); }
        .afg-panel .afg-rate-badge--icon .afg-i { --ic: currentColor; width: 15px; height: 15px; }
        .afg-panel .afg-live { padding: 2px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; }
        .afg-panel .afg-live--work { color: #86efac; background: rgba(34, 197, 94, .16); }
        .afg-panel .afg-live--queue { color: #fcd34d; background: rgba(245, 158, 11, .17); }
        .afg-panel .afg-live--pause { color: #c4b5fd; background: rgba(139, 92, 246, .2); }
        .afg-panel.afg-light .afg-live--work { color: #166534; }
        .afg-panel.afg-light .afg-live--queue { color: #92400e; }
        .afg-panel.afg-light .afg-live--pause { color: #5b21b6; }
        .afg-panel [hidden]:is(.afg-secondary, .afg-closed, .afg-fresh) { display: none !important; }
        .afg-panel .afg-closed { display: inline-flex; flex: 1 1 auto; align-items: center; gap: 7px; min-height: 34px; color: var(--muted); font-size: 13px; font-weight: 600; }
        .afg-panel .afg-closed .afg-i { --ic: currentColor; width: 16px; height: 16px; }
        .afg-panel .afg-jump .afg-fresh { width: auto; padding: 0 14px; color: #fff; background: var(--primary); border-radius: 999px; font-size: 13px; font-weight: 600; white-space: nowrap; }
        .afg-panel .afg-footer-toggle:disabled { cursor: default; opacity: .65; }
        .afg-panel .afg-footer--closed .afg-footer-toggle:disabled .afg-footer-toggle-icon { display: none; }
        .afg-panel .afg-msg--new { animation: afgNew 2.4s ease-out; }
        @keyframes afgNew { from { background-color: rgba(96, 165, 250, .3); } }
        .afg-panel .afg-list-top { margin-bottom: 5px; font-variant-numeric: tabular-nums; }
        .afg-panel .afg-list-foot { margin-top: 4px; color: var(--muted); font-size: 12px; }
        .afg-panel .afg-list-foot:empty { display: none; }
        .afg-panel .afg-more { flex: none; width: 100%; min-height: 38px; }
        .afg-panel .afg-recent { flex: none; display: flex; flex-direction: column; gap: 8px; width: 100%; text-align: left; }
        .afg-panel .afg-recent > span { color: var(--muted); font-size: 12px; font-weight: 600; }
        .afg-panel .afg-chat-area:has(.afg-recent) .afg-empty { flex: none; min-height: 200px; }

        /* ===== Отправка: клиенту и заметка не должны путаться ===== */
        .afg-panel #sendmsgtochatornotes[data-mode="Chat"] { background: #c2570c; border-color: #fb923c; box-shadow: 0 5px 15px rgba(194, 87, 12, .3); }
        .afg-panel #sendmsgtochatornotes[data-mode="Chat"]:hover { background: #dd6b17; }
        .afg-panel .afg-footer-toggle.has-draft { color: #fde08a; }

        /* ===== Выбор оператора ===== */
        .afg-panel .afg-op { position: relative; min-width: 0; }
        .afg-panel #operatorstp { display: none; }
        .afg-panel .afg-op-btn { display: flex; align-items: center; gap: 8px; width: 100%; height: 35px; padding: 0 10px 0 12px; color: var(--text); background: #0f1724; border: 1px solid var(--line); border-radius: 10px; font-size: 14px; font-weight: 600; text-align: left; transition: border-color .16s, background-color .16s; }
        .afg-panel .afg-op-btn:hover { border-color: var(--btn-hover-line); }
        .afg-panel .afg-op-btn[aria-expanded="true"] { border-color: var(--primary-line); background: #142036; }
        .afg-panel .afg-op-btn > .afg-i { --ic: var(--muted); flex: none; width: 15px; height: 15px; margin-left: auto; fill: none !important; transition: transform .16s; }
        .afg-panel .afg-op-btn[aria-expanded="true"] > .afg-i { transform: rotate(180deg); }
        .afg-panel .afg-op-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .afg-panel .afg-op-totals { display: flex; flex: none; gap: 9px; margin-left: 4px; color: var(--muted); font-size: 12px; font-variant-numeric: tabular-nums; }
        .afg-panel .afg-op-totals span { display: inline-flex; align-items: center; gap: 4px; }
        .afg-panel .afg-op-totals .afg-rp-dot { width: 7px; height: 7px; }
        .afg-panel .afg-op-menu { position: absolute; top: calc(100% + 6px); left: 0; z-index: 6; width: 350px; max-width: calc(100vw - 48px); max-height: 330px; overflow-y: auto; padding: 6px; background: #162133; border: 1px solid var(--btn-hover-line); border-radius: 12px; box-shadow: 0 18px 44px rgba(0, 0, 0, .5); }
        .afg-panel .afg-op-menu[hidden] { display: none; }
        .afg-panel .afg-op-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 9px; color: var(--text); background: transparent; border: 0; border-radius: 8px; text-align: left; }
        .afg-panel .afg-op-item:is(:hover, :focus-visible) { background: var(--surface-hover); outline: none; }
        .afg-panel .afg-op-item[aria-selected="true"] { background: rgba(66, 104, 201, .38); }
        .afg-panel .afg-op-item .afg-rp-name { font-size: 14px; }
        .afg-panel .afg-op-status { flex: none; font-size: 12px; font-weight: 600; }
        .afg-panel .afg-op-status[data-status="Online"] { color: #86efac; }
        .afg-panel .afg-op-status[data-status="Busy"] { color: #fcd34d; }
        .afg-panel .afg-op-status[data-status="Pause"] { color: #fca5a5; }
        .afg-panel .afg-op-count { flex: none; min-width: 26px; padding: 2px 7px; color: #dbe6ff; background: rgba(130, 159, 255, .2); border-radius: 7px; font-size: 13px; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; }
        .afg-panel .afg-op-count[data-zero] { color: var(--subtle); background: rgba(148, 163, 184, .1); }
        .afg-panel .afg-op-empty { padding: 14px 10px; color: var(--muted); font-size: 13px; text-align: center; }
        .afg-panel .afg-rp-dot--Pause { background: #ef4444; }
    `;

  document.head.append(styles);

  const panel = document.createElement("aside");
  panel.id = ROOT_ID;
  panel.className = "afg-panel";
  panel.setAttribute("aria-label", "История диалогов");

  panel.innerHTML = `
        <div class="afg-top">
            <div class="afg-heading">
                <button
                    class="afg-icon-btn afg-icon-btn--close"
                    id="hideMeChHis"
                    type="button"
                    title="Закрыть панель"
                    aria-label="Закрыть панель"
                >${ICON.close}</button>

                <div class="afg-brand">
                    <div>
                        <div class="afg-title"><span class="afg-title-ico">${ICON.archive}</span>История диалогов</div>
                        <div class="afg-subtitle" id="afgSubtitle">
                            Поиск и работа с чатами
                        </div>
                    </div>
                </div>

                <span
                    class="afg-visually-hidden"
                    id="afgSectionTitle"
                    aria-live="polite"
                >Начало работы</span>

                <div class="afg-heading-actions">
                    <button
                        class="afg-icon-btn"
                        id="back_to_chat_his"
                        type="button"
                        title="Вернуться к результатам"
                        aria-label="Вернуться к результатам"
                        hidden
                    >${ICON.back}</button>

                    <button
                        class="afg-icon-btn"
                        id="refreshchat"
                        type="button"
                        title="Обновить чат"
                        aria-label="Обновить чат"
                        hidden
                    >${ICON.refresh}</button>

                    <button
                        class="afg-icon-btn"
                        id="chagetheme"
                        type="button"
                        title="Сменить тему"
                        aria-label="Сменить тему"
                    >${ICON.sun}</button>
                </div>
            </div>

            <div class="afg-search-row">
                <input
                    class="afg-input"
                    id="chatuserhis"
                    inputmode="numeric"
                    autocomplete="off"
                    placeholder="ID пользователя"
                    aria-label="ID пользователя"
                >

                <input
                    class="afg-input"
                    id="hashchathis"
                    autocomplete="off"
                    placeholder="ID чата"
                    aria-label="ID чата"
                >

                <button
                    class="afg-primary"
                    id="btn_search_history"
                    type="button"
                    title="Найти"
                    aria-label="Найти"
                >${ICON.search}</button>
            </div>

            <div class="afg-filters">
                <input
                    class="afg-input"
                    type="date"
                    id="dateFromChHis"
                    aria-label="Дата начала"
                >

                <span class="afg-date-separator">—</span>

                <input
                    class="afg-input"
                    type="date"
                    id="dateToChHis"
                    aria-label="Дата окончания"
                >
            </div>

            <div class="afg-presets" id="afgPresets" role="group" aria-label="Быстрый выбор периода">
                <button type="button" data-days="7">Неделя</button>
                <button type="button" data-months="1">Месяц</button>
                <button type="button" data-months="3">3 месяца</button>
                <button type="button" data-months="12">Год</button>
            </div>
        </div>

        <div class="afg-utility">
            <div class="afg-op">
                <!-- Список скрыт, но остаётся: панель операторов выбирает через него -->
                <select id="operatorstp" aria-hidden="true" tabindex="-1">
                    <option value="">Операторы на линии</option>
                </select>
                <button class="afg-op-btn" id="afgOpBtn" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="afgOpMenu"></button>
                <div class="afg-op-menu" id="afgOpMenu" role="listbox" aria-label="Операторы на линии" hidden></div>
            </div>

            <div class="afg-inline-actions">
                <button
                    class="afg-icon-btn"
                    id="RefrehOperators"
                    type="button"
                    title="Обновить операторов"
                    aria-label="Обновить операторов"
                >${ICON.refresh}</button>

                <button
                    class="afg-icon-btn"
                    id="getdatafrchat"
                    type="button"
                    title="Данные пользователя"
                    aria-label="Данные пользователя"
                >${ICON.user}</button>

                <button
                    class="afg-icon-btn"
                    id="chhisinstr"
                    type="button"
                    title="Инструкция"
                    aria-label="Инструкция"
                >${ICON.book}</button>

                <button
                    class="afg-icon-btn"
                    id="clearallinfo"
                    type="button"
                    title="Очистить"
                    aria-label="Очистить"
                >${ICON.eraser}</button>
            </div>
        </div>

          <div class="afg-chat-info" id="somechatinfo">
            <div class="afg-identifiers">
                <div class="afg-identifier">
                    <span class="afg-identifier-label" title="Пользователь" role="img" aria-label="Пользователь">${ICON.user}</span>
                    <div class="afg-id-row">
                        <button
                            class="afg-copy"
                            id="placeusid"
                            type="button"
                            title="Копировать ID"
                        ></button>
                        <button
                            class="afg-key-btn"
                            id="afgLoginerBtn"
                            type="button"
                            title="Ссылка-логинер"
                            aria-label="Скопировать ссылку-логинер"
                            hidden
                        >${ICON.key}</button>
                    </div>
                </div>

                <div class="afg-identifier">
                    <span class="afg-identifier-label" title="Диалог" role="img" aria-label="Диалог">${ICON.chat}</span>
                    <button
                        class="afg-copy"
                        id="placechatid"
                        type="button"
                        title="Копировать ссылку"
                    ></button>
                </div>
            </div>

            <div class="afg-chat-actions">
                <button
                    class="afg-secondary"
                    id="takechat"
                    type="button"
                >Забрать чат</button>

                <button
                    class="afg-secondary"
                    id="reassign"
                    type="button"
                >Перевести оператору</button>

                <span class="afg-closed" id="afgClosed" hidden>${ICON.check}Чат закрыт</span>

                <button
                    class="afg-icon-btn"
                    id="afgInfoToggle"
                    type="button"
                    aria-label="Сводка по чату"
                    aria-controls="afgSummary"
                    aria-expanded="false"
                >${ICON.info}</button>

                <button
                    class="afg-icon-btn"
                    id="afgFindToggle"
                    type="button"
                    title="Поиск и фильтр по переписке (Ctrl+F)"
                    aria-label="Поиск и фильтр по переписке"
                    aria-controls="afgTools"
                    aria-expanded="false"
                >${ICON.search}</button>

                <button
                    class="afg-icon-btn"
                    id="afgCopyChat"
                    type="button"
                    title="Скопировать переписку текстом"
                    aria-label="Скопировать переписку текстом"
                >${ICON.copy}</button>
            </div>

            <div class="afg-summary" id="afgSummary"></div>
        </div>

        <div class="afg-tools" id="afgTools">
            <div class="afg-find">
                ${ICON.search}
                <input class="afg-input" id="afgFind" type="text" autocomplete="off" placeholder="Найти в переписке" aria-label="Найти в переписке">
                <span class="afg-find-count" id="afgFindCount" aria-live="polite"></span>
                <button class="afg-icon-btn" id="afgFindPrev" type="button" title="Предыдущее совпадение (Shift+Enter)" aria-label="Предыдущее совпадение" disabled>${ICON.up}</button>
                <button class="afg-icon-btn" id="afgFindNext" type="button" title="Следующее совпадение (Enter)" aria-label="Следующее совпадение" disabled>${ICON.down}</button>
            </div>
            <div class="afg-kinds" id="afgKinds" role="group" aria-label="Какие сообщения показать"></div>
        </div>

        <div
            class="afg-chat-area"
            id="infofield"
            role="region"
            aria-label="Результаты поиска и сообщения"
        ></div>

        <div class="afg-jump" id="afgJump">
            <button type="button" class="afg-fresh" id="afgFresh" hidden></button>
            <button type="button" data-to="start" title="К началу переписки" aria-label="К началу переписки">${ICON.up}</button>
            <button type="button" data-to="end" title="К последнему сообщению" aria-label="К последнему сообщению">${ICON.down}</button>
        </div>

        <div class="afg-footer afg-footer--collapsed" id="bottommenuchhis" style="display: none;">
        <button class="afg-footer-toggle" id="toggleFooterBtn" type="button" title="Развернуть панель ввода">
            <span class="afg-footer-toggle-icon">▲</span>
            <span class="afg-footer-toggle-label">Написать сообщение / заметку</span>
        </button>

        <div class="afg-footer-body" id="footerBody">
            <textarea class="afg-input" id="msgftochatornotes" placeholder="Напишите сообщение или заметку…" aria-label="Сообщение или заметка"></textarea>

            <div class="afg-compose-actions">
                <div class="afg-compose-options">
                    <label>
                        <input type="radio" name="chatornotes" value="Notes" checked="">
                        Заметка
                    </label>

                    <label>
                        <input type="radio" name="chatornotes" value="Chat">
                        Сообщение
                    </label>
                </div>

                <button class="afg-primary" id="sendmsgtochatornotes" type="button" title="Ctrl+Enter">Сохранить заметку</button>
            </div>
        </div>
    </div>

        <div
            class="afg-modal-layer"
            id="userchatdata"
            role="dialog"
            aria-modal="true"
            aria-label="Данные пользователя"
        >
            <div class="afg-modal">
                <div class="afg-modal-head">
                    <span>Данные пользователя</span>

                    <button
                        class="afg-icon-btn"
                        id="hideuserdatainfo"
                        type="button"
                        aria-label="Закрыть"
                    >×</button>
                </div>

                <div id="datafield"></div>

                <div class="afg-modal-actions">
                    <a
                        class="afg-primary"
                        id="gotocrmhis"
                        target="_blank"
                        rel="noopener noreferrer"
                    >Открыть CRM ↗</a>
                </div>
            </div>
        </div>

        <div
            class="afg-modal-layer"
            id="reassignpicker"
            role="dialog"
            aria-modal="true"
            aria-label="Перевод чата оператору"
        >
            <div class="afg-modal">
                <div class="afg-modal-head">
                    <span class="afg-modal-title"><span class="afg-title-ico">${ICON.shuffle}</span>Перевести чат</span>

                    <button
                        class="afg-icon-btn afg-icon-btn--close"
                        id="hidereassignpicker"
                        type="button"
                        aria-label="Закрыть"
                    >${ICON.close}</button>
                </div>

                <div class="afg-rp-chat" id="afgRpChat"></div>

                <div id="afgRpChoose">
                    <input
                        class="afg-input afg-rp-filter"
                        id="afgRpFilter"
                        type="text"
                        autocomplete="off"
                        placeholder="Начните вводить имя…"
                        aria-label="Поиск оператора"
                    >
                    <div class="afg-rp-list" id="afgRpList" role="listbox" aria-label="Операторы ТП"></div>
                    <div class="afg-rp-info" id="afgRpInfo"></div>
                </div>

                <div class="afg-rp-confirm" id="afgRpConfirm" hidden></div>

                <div class="afg-rp-error" id="afgRpError" role="alert" hidden></div>

                <div class="afg-rp-actions">
                    <button class="afg-secondary" id="afgRpBack" type="button">Отмена</button>
                    <button class="afg-primary" id="afgRpNext" type="button" disabled>Выберите оператора</button>
                </div>
            </div>
        </div>
    `;

  document.body.append(panel);

  function applyTheme() {
    panel.classList.toggle("afg-light", state.theme === "light");

    $("chagetheme").innerHTML = state.theme === "light" ? ICON.moon : ICON.sun;

    $("chagetheme").title =
      state.theme === "light"
        ? "Включить тёмную тему"
        : "Включить светлую тему";

    $("chagetheme").setAttribute("aria-label", $("chagetheme").title);

    localStorage.setItem("afgChatHistoryTheme", state.theme);
  }

  function empty(title, text, icon = "⌕") {
    const area = $("infofield");
    area.replaceChildren();

    const container = document.createElement("div");
    container.className = "afg-empty";

    const symbol = document.createElement("div");
    symbol.className = "afg-empty-icon";
    if (icon instanceof Node) symbol.append(icon);
    else if (icon === "⌕") symbol.innerHTML = ICON.search;
    else symbol.textContent = icon;

    const heading = document.createElement("div");
    heading.className = "afg-empty-title";
    heading.textContent = title;

    const description = document.createElement("div");
    description.className = "afg-empty-text";
    description.textContent = text;

    container.append(symbol, heading, description);
    area.append(container);
    area.scrollTop = 0;
  }

  function loading(text) {
    $("afgSectionTitle").textContent = "Загрузка";
    const spinner = document.createElement("span");
    spinner.className = "afg-spinner";
    spinner.setAttribute("role", "status");
    spinner.setAttribute("aria-label", "Загрузка");
    spinner.innerHTML = '<i class="afg-spinner-ring"></i><i class="afg-spinner-ring afg-spinner-ring--2"></i><i class="afg-spinner-dot"></i>';
    empty("Немного подождите", String(text).replace(/[….]+$/, ""), spinner);
    const icon = $("infofield").querySelector(".afg-empty-icon");
    icon?.classList.add("afg-empty-icon--loading");
    $("infofield").querySelector(".afg-empty-text")?.classList.add("afg-loading-text");
  }

  function closeModal() {
    $("userchatdata").classList.remove("afg-open");
    $("reassignpicker")?.classList.remove("afg-open");
  }

  const sendMode = () => panel.querySelector('input[name="chatornotes"]:checked')?.value || "Notes";

  function updateSendButton() {
    const button = $("sendmsgtochatornotes");
    button.dataset.mode = sendMode();
    button.textContent = sendMode() === "Chat" ? "Отправить клиенту" : "Сохранить заметку";
  }

  /** Черновик остаётся за своим чатом: раньше текст переезжал в следующий открытый и мог уйти не тому. */
  function saveDraft() {
    const id = state.conversation?.id;
    if (!id) return;

    const text = $("msgftochatornotes").value;
    if (text.trim()) state.drafts.set(id, { text, mode: sendMode() });
    else state.drafts.delete(id);
    storeDrafts();
  }

  function restoreDraft(id) {
    const draft = state.drafts.get(id);
    $("msgftochatornotes").value = draft?.text || "";
    // В новом чате всегда «Заметка»: сообщение клиенту должно быть осознанным выбором
    panel.querySelector(`input[name="chatornotes"][value="${draft?.mode || "Notes"}"]`).checked = true;
    updateSendButton();
    updateFooterLabel();
  }

  /** Закрытый чат переоткрыть нельзя: ни забрать, ни перевести, ни написать. Пауза закрытием не считается. */
  const isClosedChat = (status) => status !== "ClosedTemporary" && Boolean(closedReason(status));

  function applyAccess(status) {
    const closed = isClosedChat(status);

    $("takechat").hidden = $("reassign").hidden = closed;
    $("afgClosed").hidden = !closed;
    $("afgClosed").title = closed ? `Чат ${closedReason(status)}` : "";

    const field = $("msgftochatornotes");
    const draft = Boolean(field.value.trim());

    // Набранный текст можно прочитать и скопировать, но не отправить
    field.readOnly = closed;
    $("toggleFooterBtn").disabled = closed && !draft;
    for (const input of panel.querySelectorAll('input[name="chatornotes"]')) input.disabled = closed;
    if (!state.busy.has("sendmsgtochatornotes")) $("sendmsgtochatornotes").disabled = closed;
    if (closed) $("bottommenuchhis").classList.add("afg-footer--collapsed");
    $("bottommenuchhis").classList.toggle("afg-footer--closed", closed);
    updateFooterLabel();
  }

  function updateFooterLabel() {
    const closed = $("bottommenuchhis").classList.contains("afg-footer--closed");
    const collapsed = $("bottommenuchhis").classList.contains("afg-footer--collapsed");
    const draft = Boolean($("msgftochatornotes").value.trim());
    const toggle = $("toggleFooterBtn");

    toggle.classList.toggle("has-draft", collapsed && draft);
    toggle.title = collapsed ? "Развернуть панель ввода" : "Свернуть панель ввода";
    if (closed) toggle.title = "Писать можно только в активный чат";
    toggle.querySelector(".afg-footer-toggle-label").textContent = !collapsed
      ? "Свернуть"
      : closed
        ? draft ? "Чат закрыт, черновик не отправлен" : "Чат закрыт, писать нельзя"
      : draft
        ? "Есть неотправленный черновик"
        : "Написать сообщение / заметку";
  }

  function resetConversation() {
    saveDraft();
    state.conversation = null;
    hideFresh();
    panel.classList.remove("afg-in-chat");
    toggleFind(false);
    $("afgSubtitle").classList.remove("afg-user-subtitle");

    $("somechatinfo").style.display = "none";
    $("bottommenuchhis").style.display = "none";
    $("refreshchat").hidden = true;
    $("back_to_chat_his").hidden = true;

    $("infofield").removeAttribute("opsetction");
    $("infofield").removeAttribute("openhistorytime");

    closeModal();
  }

  function clearAll() {
    state.requestId++;
    const openedId = state.conversation?.id;

    state.results = [];
    state.query = null;
    state.resultsTitle = "Результаты поиска";
    state.lastSearch = { user: "", chat: "", kind: "" };

    resetConversation();
    state.drafts.delete(openedId); // «Очистить» стирает и набранный текст
    storeDrafts();
    // Прерванный поиск сам кнопку уже не освободит
    setBusy("btn_search_history", false);

    $("chatuserhis").value = "";
    $("hashchathis").value = "";
    $("msgftochatornotes").value = "";
    $("operatorstp").value = "";
    state.selectedOperatorId = "";
    renderOperators();
    $("afgSubtitle").textContent = "Поиск и работа с чатами";
    $("afgSectionTitle").textContent = "Начало работы";

    empty(
      "Найдите нужный диалог",
      "Введите ID пользователя или ID чата. " +
      "Также можно выбрать оператора на линии.",
      "⌕"
    );
    renderRecent();
  }

  function renderConversation(conversation) {
    const sameChat = state.conversation?.id === conversation.id;
    state.conversation = conversation;
    hideFresh();
    panel.classList.add("afg-in-chat");

    const user = conversation.channelUser || {};
    const payload = user.payload || {};
    const area = $("infofield");

    const messages = Array.isArray(conversation.messages)
      ? [...conversation.messages].sort(
        (a, b) => (dateMillis(a.ts) ?? 0) - (dateMillis(b.ts) ?? 0)
      )
      : [];

    const userId = payload.id || user.id || user.channelTpe || "Неизвестен";

    const userName = payload.userFullName || user.fullName || "Пользователь";

    $("placeusid").textContent = String(userId);
    $("afgLoginerBtn").hidden = !/^\d+$/.test(String(userId));
    $("placechatid").textContent = String(conversation.id || "");

    $("somechatinfo").style.display = "block";
    $("bottommenuchhis").style.display = "block";
    $("refreshchat").hidden = false;
    $("back_to_chat_his").hidden = state.results.length === 0;

    $("afgSectionTitle").textContent = "Переписка";
    const subtitle = $("afgSubtitle");
    const userType = String(payload.userType ?? "")
      .trim()
      .toLowerCase();

    const typeLabels = {
      student: "ученик",
      teacher: "преподаватель",
      parent: "родитель",
    };

    const nameNode = document.createElement("span");
    nameNode.className = "afg-subtitle-name";
    nameNode.textContent = String(userName);

    const typeNode = document.createElement("span");

    const typeKey = Object.hasOwn(typeLabels, userType) ? userType : "unknown";

    typeNode.className = `afg-user-type afg-user-type--${typeKey}`;
    typeNode.textContent = typeLabels[userType] || "неизвестный";

    subtitle.classList.add("afg-user-subtitle");
    subtitle.replaceChildren(nameNode, typeNode);

    area.setAttribute("openhistorytime", new Date().toISOString());
    area.removeAttribute("opsetction");

    if (GROUP_NAMES[conversation.groupId]) {
      area.setAttribute("opsetction", GROUP_NAMES[conversation.groupId]);
    }

    globalThis.isChatOnOperator = conversation.status === "AssignedToOperator";

    area.replaceChildren();

    const { markers, last } = timeline(messages);

    let lastDay = "";

    messages.forEach((message, index) => {
      const day = parseApiDate(message.ts) ? readableDate(message.ts) : lastDay;
      const visible = message.tpe === "Event" ? eventText(message) : true;

      if (day !== lastDay && visible) {
        lastDay = day;
        const separator = document.createElement("div");
        separator.className = "afg-day";
        separator.textContent = dayLabel(message.ts);
        area.append(separator);
      }

      if (markers.has(index)) {
        area.append(deptLine(markers.get(index)));
      }

      if (message.tpe === "Event") {
        const text = eventText(message);
        if (!text) return;

        const event = document.createElement("div");
        event.className = `afg-event${message.eventTpe === "ChangeGroup" ? " afg-event--transfer" : ""}`;
        event.textContent = `${text} · ${readableTime(message.ts)}`;

        area.append(event);
        return;
      }

      const node = messageNode(message, userName);
      if (node) area.append(node);
    });

    if (last) {
      area.append(deptLine(last, true));
    }

    if (!area.childElementCount) {
      empty(
        "Сообщений пока нет",
        "Диалог найден, но история сообщений пуста.",
        "◇"
      );
    }

    // Открываем переписку с НАЧАЛА, не с последнего сообщения.
    area.scrollTop = 0;

    renderSummary(conversation, messages);
    renderKinds();
    updateJump();
    if (!sameChat) restoreDraft(conversation.id);
    applyAccess(conversation.status);
    rememberChat(conversation, userName, typeLabels[userType] || "");
  }

  function dayLabel(value) {
    const date = parseApiDate(value);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (dateValue(date) === dateValue(today)) return "Сегодня";
    if (dateValue(date) === dateValue(yesterday)) return "Вчера";

    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long",
      weekday: "short",
      ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
    }).format(date);
  }

  // ------------------------------------------------------------
  // Сводка по чату: статус, тема, первый ответ, длительность, оценка, теги
  // ------------------------------------------------------------

  /** Название темы или тега из таблицы окна «Темы и теги» (Themes.js). */
  function tableName(id, wantTag) {
    if (typeof tableth === "undefined" || !Array.isArray(tableth)) return "";
    let inTags = false;

    for (const [name, value] of tableth) {
      if (name === "Темы") inTags = false;
      else if (name === "Тэги") inTags = true;
      else if (inTags === wantTag && String(value) === String(id)) return String(name);
    }

    return "";
  }

  function chatTags(raw) {
    if (Array.isArray(raw)) return raw.map(String);
    if (typeof raw !== "string" || !raw.trim()) return [];

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      // Обычный список через запятую
    }

    return raw.split(",").map((tag) => tag.trim()).filter(Boolean);
  }

  function renderSummary(conversation, messages) {
    const chips = [];
    const add = (value, { label = "", tone = "", title = "" } = {}) => {
      const chip = document.createElement("span");
      chip.className = "afg-chip";
      if (tone) chip.dataset.tone = tone;
      if (title) chip.title = title;

      if (label) {
        const caption = document.createElement("small");
        caption.textContent = label;
        chip.append(caption);
      }

      chip.append(value);
      chips.push(chip);
    };

    const closed = closedReason(conversation.status);
    if (closed) add(closed.charAt(0).toUpperCase() + closed.slice(1));
    else if (conversation.status === "AssignedToOperator") {
      const name = operatorName(conversation.operatorId, "");
      add(name ? `В работе: ${name}` : "В работе у оператора", { tone: "accent" });
    }

    const topicId = conversation.payload?.topicId?.value;
    if (topicId) add(tableName(topicId, false) || `ID ${topicId}`, { label: "Тема" });
    else add("Без темы", { tone: "warn" });

    // То же правило, что в «Статистике» и Grabber
    if (typeof chmafCalcAfrt === "function") {
      const { afrt, seconds, reason } = chmafCalcAfrt(conversation.messages);
      if (afrt !== null) {
        add(duration(seconds * 1000), {
          label: "Первый ответ",
          tone: afrt ? "good" : "bad",
          title: afrt ? "AFRT в таргете: ответ за 60 секунд" : "AFRT вне таргета: ответ дольше 60 секунд",
        });
      } else if (reason === "transfer-in" || reason === "transfer-out") {
        add("не считается, перевод", { label: "AFRT", title: "Чат переведён между группами до первого ответа" });
      } else if (reason === "off-hours") {
        const { from, to } = chmafWorkTime();
        add("не считается, вне раб. времени", { label: "AFRT", title: `Рабочее время: ${from}–${to} МСК` });
      }
    }

    const start = dateMillis(messages[0]?.ts);
    const end = dateMillis(messages.at(-1)?.ts);
    if (start !== null && end !== null && end > start) add(duration(end - start), { label: "Длился" });

    const rate = conversation.stats?.rate?.rate
      ?? state.results.find((item) => String(item.conversationId) === String(conversation.id))?.stats?.rate?.rate;
    if (rate) add(String(rate), { label: "Оценка", tone: rate >= 4 ? "good" : rate >= 3 ? "warn" : "bad" });

    for (const tag of chatTags(conversation.payload?.tags?.value)) {
      add(tableName(tag, true) || tag, { label: "#" });
    }

    $("afgSummary").replaceChildren(...chips);
    // Сводка свёрнута, но по наведению на кнопку читается и так
    $("afgInfoToggle").title = chips
      .map((chip) => [...chip.childNodes].map((node) => node.textContent).join(" "))
      .join("\n");
  }

  // ------------------------------------------------------------
  // Фильтр и поиск внутри переписки
  // ------------------------------------------------------------

  const KINDS = [
    ["", "Всё", ""],
    ["user", "Клиент", ".afg-msg-user"],
    ["oper", "Оператор", ".afg-msg-oper, .afg-msg-tpl"],
    ["notes", "Заметки", ".afg-msg-comment"],
    ["media", "Файлы и ссылки", ".afg-msg:has(.afg-media-image, .afg-media, .afg-file-link)"],
  ];

  function renderKinds() {
    const area = $("infofield");
    const count = (selector) => area.querySelectorAll(selector).length;

    // После обновления чата выбранный вид мог опустеть
    const chosen = KINDS.find(([kind]) => kind === area.dataset.kind);
    if (chosen?.[2] && !count(chosen[2])) delete area.dataset.kind;

    $("afgKinds").replaceChildren(
      ...KINDS.filter(([, , selector]) => !selector || count(selector)).map(([kind, label, selector]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.kind = kind;
        button.setAttribute("aria-pressed", String((area.dataset.kind || "") === kind));
        button.textContent = label;

        if (selector) {
          const number = document.createElement("b");
          number.textContent = String(count(selector));
          button.append(number);
        }

        return button;
      })
    );
    runFind();
  }

  function toggleInfo(open) {
    panel.classList.toggle("afg-info-open", open);
    $("afgInfoToggle").setAttribute("aria-expanded", String(open));
    updateJump();
  }

  /** Закрытие снимает и запрос, и фильтр: иначе часть переписки была бы скрыта незаметно. */
  function toggleFind(open) {
    const area = $("infofield");
    panel.classList.toggle("afg-find-open", open);
    $("afgFindToggle").setAttribute("aria-expanded", String(open));

    if (open) {
      $("afgFind").focus();
      $("afgFind").select();
    } else {
      $("afgFind").value = "";
      clearFind();
      if (area.dataset.kind) {
        delete area.dataset.kind;
        area.scrollTop = 0;
        renderKinds();
      }
    }
    updateJump();
  }

  function clearFind() {
    state.find = { ranges: [], index: -1 };
    globalThis.CSS?.highlights?.delete("afg-find");
    globalThis.CSS?.highlights?.delete("afg-find-now");
    $("afgFindCount").textContent = "";
    $("afgFindPrev").disabled = $("afgFindNext").disabled = true;
  }

  /** Подсветка через CSS Highlight API: сами сообщения не меняются, ссылки и картинки целы. */
  function runFind() {
    clearFind();

    const query = $("afgFind").value.trim().toLocaleLowerCase("ru-RU");
    if (!query || !globalThis.CSS?.highlights) return;

    const area = $("infofield");
    const ranges = [];

    for (const content of area.querySelectorAll(".afg-message-content")) {
      if (!content.offsetParent) continue; // скрыто фильтром

      const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const text = walker.currentNode.textContent.toLocaleLowerCase("ru-RU");

        for (let at = text.indexOf(query); at !== -1; at = text.indexOf(query, at + query.length)) {
          const range = new Range();
          range.setStart(walker.currentNode, at);
          range.setEnd(walker.currentNode, at + query.length);
          ranges.push(range);
        }
      }
    }

    state.find.ranges = ranges;

    if (!ranges.length) {
      $("afgFindCount").textContent = "нет";
      return;
    }

    CSS.highlights.set("afg-find", new Highlight(...ranges));
    $("afgFindPrev").disabled = $("afgFindNext").disabled = false;
    stepFind(1);
  }

  function stepFind(step) {
    const { ranges } = state.find;
    if (!ranges.length) return;

    const index = state.find.index === -1 ? 0 : (state.find.index + step + ranges.length) % ranges.length;
    state.find.index = index;

    const current = new Highlight(ranges[index]);
    current.priority = 1;
    CSS.highlights.set("afg-find-now", current);
    $("afgFindCount").textContent = `${index + 1} из ${ranges.length}`;

    const area = $("infofield");
    const box = ranges[index].getBoundingClientRect();
    const view = area.getBoundingClientRect();
    if (box.top < view.top + 40 || box.bottom > view.bottom - 40) {
      area.scrollTop += box.top - view.top - view.height / 2;
    }
  }

  // ------------------------------------------------------------
  // Переписка текстом и недавние чаты
  // ------------------------------------------------------------

  function chatAsText() {
    const { conversation } = state;
    const lines = [
      `Чат: https://skyeng.autofaq.ai/logs/${conversation.id}`,
      `Пользователь: ${$("placeusid").textContent}`,
      "",
    ];

    for (const node of $("infofield").children) {
      if (getComputedStyle(node).display === "none") continue; // учитываем выбранный фильтр

      if (node.classList.contains("afg-day")) lines.push(`— ${node.textContent} —`);
      if (!node.classList.contains("afg-msg")) continue;

      const author = node.querySelector(".afg-msg-author");
      const tag = author.querySelector(".afg-msg-tag")?.textContent || "";
      const name = author.firstChild.textContent + (tag ? ` (${tag})` : "");
      const content = node.querySelector(".afg-message-content");
      const media = [...content.querySelectorAll("img, video, audio, a")]
        .map((item) => item.dataset.full || item.href || item.src)
        .filter((url) => url && !content.innerText.includes(url));

      lines.push(
        `[${node.querySelector(".afg-msg-date").textContent}] ${name}: ` +
        [content.innerText.trim(), ...media].filter(Boolean).join("\n")
      );
    }

    return lines.join("\n");
  }

  function rememberChat(conversation, name, type) {
    const id = String(conversation.id || "");
    if (!id) return;

    state.recent = [
      { id, name: String(name), type },
      ...state.recent.filter((item) => item.id !== id),
    ].slice(0, 5);
  }

  function renderRecent() {
    if (!state.recent.length) return;

    const box = document.createElement("div");
    box.className = "afg-recent";

    const title = document.createElement("span");
    title.textContent = "Недавно открытые";
    box.append(title);

    for (const { id, name, type } of state.recent) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chatlist";
      button.dataset.id = id;

      const row = document.createElement("div");
      row.className = "afg-list-bottom";
      const label = document.createElement("span");
      label.className = "afg-list-name";
      label.textContent = name;
      const note = document.createElement("span");
      note.className = "afg-list-tag";
      note.textContent = type;
      row.append(label, note);
      button.append(row);
      box.append(button);
    }

    $("infofield").append(box);
  }

  function resultTimestamp(item) {
    return item.ts || item.createdAt || item.updatedAt || null;
  }

  function resultStatus(item) {
    if (item.status === "ClosedByBot") {
      return "Закрыт ботом";
    }

    const usedStatuses = item.stats?.usedStatuses;

    const hadOperator =
      item.status === "AssignedToOperator" ||
      usedStatuses === "AssignedToOperator" ||
      (Array.isArray(usedStatuses) &&
        usedStatuses.includes("AssignedToOperator"));

    return hadOperator ? "Был оператор" : "";
  }

  // Чаты, с которыми ещё можно работать. У закрытых метки нет
  const LIVE_STATUS = {
    AssignedToOperator: ["В работе", "work"],
    OnOperator: ["В очереди", "queue"],
    ClosedTemporary: ["На паузе", "pause"],
  };

  function resultRatingBadge(item) {
    // Проверяем статус закрытия ботом или наличие оператора, если оценки нет
    const rateValue = item.stats?.rate?.rate;

    if (rateValue !== undefined && rateValue !== null && rateValue !== "") {
      const badge = document.createElement("span");
      badge.className = "afg-rate-badge";
      badge.dataset.rate = String(rateValue);
      badge.title = `Оценка: ${rateValue}`;
      badge.textContent = String(rateValue);
      return badge;
    }

    // Если оценки нет, определяем индикатор как в старой логике
    let mark = "";
    let markTitle = "Без оценки";

    if (item.status === "ClosedByBot") {
      mark = ICON.bot;
      markTitle = "Закрыт ботом";
    } else if (
      item.stats?.usedStatuses === "AssignedToOperator" ||
      (Array.isArray(item.stats?.usedStatuses) &&
        item.stats.usedStatuses.includes("AssignedToOperator"))
    ) {
      mark = ICON.headset;
      markTitle = "Был на операторе, без оценки";
    } else {
      mark = ICON.dash;
    }

    const badge = document.createElement("span");
    badge.className = "afg-rate-badge afg-rate-badge--icon";
    badge.title = markTitle;
    badge.innerHTML = mark;
    return badge;
  }

  function userTypeBadge(value) {
    const type = String(value ?? "").trim();

    if (/^teacher$/i.test(type)) {
      return "Преподаватель";
    }

    if (/^student$/i.test(type)) {
      return "Ученик";
    }

    if (/^parent$/i.test(type)) {
      return "Родитель";
    }

    return type;
  }

  function renderResults(items, title = "Результаты поиска", restore = false) {
    state.results = Array.isArray(items) ? items : [];
    state.resultsTitle = title;

    resetConversation();

    const total = Math.max(state.query?.total || 0, state.results.length);

    $("afgSectionTitle").textContent = `${title} · ${state.results.length}`;

    $("afgSubtitle").textContent = !state.results.length
      ? title
      : total > state.results.length
        ? `${title}: ${state.results.length} из ${total}`
        : `${title}: ${total}`;

    const area = $("infofield");
    area.replaceChildren();

    if (!state.results.length) {
      empty(
        "Ничего не найдено",
        "Попробуйте другой ID или расширьте диапазон дат.",
        "◇"
      );
      return;
    }

    const fragment = document.createDocumentFragment();

    for (const item of state.results) {
      const user = item.channelUser || {};
      const payload = user.payload || {};

      const button = document.createElement("button");
      button.type = "button";
      button.className = "chatlist";
      button.dataset.id = String(item.conversationId || "");
      button.title = "Правый клик копирует ID чата";
      button.classList.toggle("is-last", button.dataset.id === state.lastOpenedId);

      const rate = item.stats?.rate?.rate;
      if (rate) button.dataset.rate = String(rate);

      const top = document.createElement("div");
      top.className = "afg-list-top";

      const date = document.createElement("span");
      date.textContent = readableDateTime(resultTimestamp(item));

      const status = document.createElement("span");
      // Если имя оператора есть строкой ниже, «Был оператор» не повторяем
      status.textContent = item.status !== "ClosedByBot" && operatorName(item.operatorId, "") ? "" : resultStatus(item);

      const live = LIVE_STATUS[item.status];
      if (live) {
        status.textContent = live[0];
        status.className = `afg-live afg-live--${live[1]}`;
      }

      top.append(date, status);

      const bottom = document.createElement("div");
      bottom.className = "afg-list-bottom";

      const name = document.createElement("span");
      name.className = "afg-list-name";
      name.textContent =
        payload.userFullName || user.fullName || "Пользователь";

      // Контейнер под бейджи: тип пользователя (Teacher/Student/etc.) + круглая оценка
      const badgesWrapper = document.createElement("div");
      badgesWrapper.className = "afg-list-badges";

      const type = document.createElement("span");
      type.className = "afg-list-tag";
      type.textContent = userTypeBadge(payload.userType);

      badgesWrapper.append(type, resultRatingBadge(item));

      bottom.append(name, badgesWrapper);
      const foot = document.createElement("div");
      foot.className = "afg-list-foot";
      const length = Number(item.stats?.conversationDuration);
      foot.textContent = [
        operatorName(item.operatorId, ""),
        length > 0 ? duration(length) : "",
      ].filter(Boolean).join(" · ");

      button.append(top, bottom, foot);
      fragment.append(button);
    }

    area.append(fragment);

    if (state.query && total > state.results.length) {
      const more = document.createElement("button");
      more.type = "button";
      more.id = "afgMore";
      more.className = "afg-secondary afg-more";
      more.textContent = `Показать ещё, осталось ${total - state.results.length}`;
      more.addEventListener("click", loadMore);
      area.append(more);
    }

    area.scrollTop = restore ? state.resultsScroll : 0;
  }

  /**
   * keep — обновление открытого чата: переписка остаётся на экране, пока грузится новая.
   * scroll — куда встать после загрузки: "keep" (где были) или "end" (в конец).
   */
  async function openConversation(chatId, { keep = false, scroll = "" } = {}) {
    if (!chatId) return;

    const requestId = ++state.requestId;
    const area = $("infofield");
    keep = keep && state.conversation?.id === chatId;

    if (!keep) {
      resetConversation();
      loading("Открываем переписку…");
    }

    try {
      const conversation = await apiJson(
        `${API}/conversations/` + encodeURIComponent(chatId)
      );

      if (requestId !== state.requestId) return;

      const top = area.scrollTop;
      renderConversation(conversation);

      if (scroll === "end") area.scrollTop = area.scrollHeight;
      else if (scroll === "keep") area.scrollTop = top;
    } catch (error) {
      if (requestId !== state.requestId) return;

      console.error(error);
      notify(error.message, "error");
      if (keep) return; // старая переписка остаётся на экране

      $("afgSectionTitle").textContent = "Ошибка";

      empty(
        "Не удалось открыть диалог",
        "Проверьте ID чата и попробуйте ещё раз.",
        "!"
      );
    }
  }

  // ------------------------------------------------------------
  // Новые сообщения в открытом чате
  // ------------------------------------------------------------

  const messagesCount = (conversation) =>
    (conversation?.messages || []).filter((message) => message.tpe !== "Event").length;

  function hideFresh() {
    state.fresh = null;
    $("afgFresh").hidden = true;
  }

  /** Перерисовать чат новой версией и подсветить добавленное. */
  function showFresh() {
    const { fresh, conversation } = state;
    if (!fresh || fresh.id !== conversation?.id) return;

    const added = messagesCount(fresh) - messagesCount(conversation);
    renderConversation(fresh);

    const area = $("infofield");
    if (added > 0) {
      for (const node of [...area.querySelectorAll(".afg-msg")].slice(-added)) node.classList.add("afg-msg--new");
    }
    area.scrollTop = area.scrollHeight;
  }

  /** Человек читает, слушает, выделяет или ищет — переписку под ним не перерисовываем. */
  function isReading(area) {
    const selection = document.getSelection();
    return (
      area.scrollHeight - area.clientHeight - area.scrollTop > 60 ||
      Boolean(state.gallery) ||
      Boolean(area.dataset.kind) ||
      panel.classList.contains("afg-find-open") ||
      [...area.querySelectorAll("audio, video")].some((media) => !media.paused) ||
      Boolean(selection && !selection.isCollapsed && area.contains(selection.anchorNode))
    );
  }

  const CHAT_ACTIONS = ["takechat", "reassign", "sendmsgtochatornotes", "refreshchat"];
  let checkingFresh = false;

  async function checkFresh() {
    const { conversation, requestId } = state;

    if (
      checkingFresh || !conversation?.id || document.hidden || panel.style.display !== "flex" ||
      isClosedChat(conversation.status) || CHAT_ACTIONS.some((id) => state.busy.has(id))
    ) return;

    checkingFresh = true;

    try {
      const fresh = await apiJson(`${API}/conversations/` + encodeURIComponent(conversation.id));

      // Пока ждали, открыли другой чат, обновили этот или начали действие
      if (
        requestId !== state.requestId || state.conversation !== conversation ||
        CHAT_ACTIONS.some((id) => state.busy.has(id))
      ) return;

      const shown = state.fresh || conversation;
      const added = messagesCount(fresh) - messagesCount(conversation);
      const changed =
        messagesCount(fresh) !== messagesCount(shown) ||
        fresh.status !== shown.status ||
        String(fresh.operatorId ?? "") !== String(shown.operatorId ?? "");

      if (!changed) return;

      state.fresh = fresh;

      if (!isReading($("infofield"))) {
        showFresh();
        return;
      }

      applyAccess(fresh.status);
      const button = $("afgFresh");
      button.textContent = added > 0 ? `Новых сообщений: ${added}` : "Чат изменился, обновить";
      button.hidden = false;
    } catch (error) {
      console.warn("[ChatHistory] Проверка новых сообщений:", error); // не мешаем: проверим через 15 секунд
    } finally {
      checkingFresh = false;
    }
  }

  setInterval(checkFresh, 15_000);

  function requestHistory(body, page) {
    return apiJson(`${API}/conversations/history`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        serviceId: SERVICE_ID,
        mode: "Json",
        orderBy: "ts",
        orderDirection: "Desc",
        page,
        limit: 20,
        ...body,
      }),
    });
  }

  /** Следующая страница поиска. Раньше после первых 20 диалогов остальные было не увидеть. */
  async function loadMore() {
    const { query } = state;
    const button = $("afgMore");
    if (!query || !button || button.disabled) return;

    const requestId = state.requestId;
    button.disabled = true;
    button.textContent = "Загружаем…";

    try {
      const data = await requestHistory(query.body, query.page + 1);
      if (requestId !== state.requestId || state.query !== query) return;

      const items = Array.isArray(data.items) ? data.items : [];
      const known = new Set(state.results.map((item) => String(item.conversationId)));

      query.page++;
      // Пустая страница — дальше ничего нет, даже если сервер назвал больше
      query.total = items.length ? Number(data.total) || 0 : 0;
      state.resultsScroll = $("infofield").scrollTop;

      renderResults(
        [...state.results, ...items.filter((item) => !known.has(String(item.conversationId)))],
        state.resultsTitle,
        true
      );
    } catch (error) {
      console.error(error);
      notify(error.message, "error");
      if (button.isConnected) {
        button.disabled = false;
        button.textContent = "Не загрузилось, повторить";
      }
    }
  }

  async function searchHistory(body, title) {
    const requestId = ++state.requestId;

    resetConversation();
    loading("Ищем диалоги…");
    setBusy("btn_search_history", true);

    try {
      const data = await requestHistory(body, 1);

      if (requestId !== state.requestId) return;

      state.query = { body, page: 1, total: Number(data.total) || 0 };
      state.lastOpenedId = "";
      renderResults(data.items, title);
    } catch (error) {
      if (requestId !== state.requestId) return;

      console.error(error);

      $("afgSectionTitle").textContent = "Ошибка поиска";

      empty(
        "Не удалось выполнить поиск",
        "Проверьте соединение и параметры поиска.",
        "!"
      );

      notify(error.message, "error");
    } finally {
      // Кнопку освобождает последний запрос, а не опоздавший предыдущий
      if (requestId === state.requestId) setBusy("btn_search_history", false);
    }
  }

  async function search() {
    let userId = $("chatuserhis").value.trim();
    // Можно вставить и ссылку на чат: берём из неё ID
    const rawChat = $("hashchathis").value.trim();
    let chatId = rawChat.match(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i)?.[0] || rawChat;

    if (!userId && !chatId) {
      notify("Введите ID пользователя или ID чата", "warning");
      return;
    }

    // Заполнены оба поля: Grabber, «Статистика» и карточка пользователя подставляют
    // своё поле, не трогая второе. Ищем по тому, которое изменилось.
    if (userId && chatId) {
      const last = state.lastSearch;
      const byUser = chatId === last.chat && (userId !== last.user || last.kind === "user");
      if (byUser) chatId = "";
      else userId = "";
    }

    $("chatuserhis").value = userId;
    $("hashchathis").value = chatId;
    state.lastSearch = { user: userId, chat: chatId, kind: chatId ? "chat" : "user" };

    if (chatId) {
      state.results = [];
      state.query = null;
      setBusy("btn_search_history", false); // прошлый поиск мог ещё идти
      await openConversation(chatId);
      return;
    }

    try {
      await searchHistory(
        {
          channelUserFullTextLike: userId,
          ...dateRange(),
        },
        "Диалоги пользователя"
      );
    } catch (error) {
      notify(error.message, "warning");
    }
  }

  /** Оператор другой группы остаётся выбранным, пока смотрят его чаты. В общий список он не попадает. */
  function keepGuest(rows, chosenId) {
    const select = $("operatorstp");
    const { guest } = state;
    if (!guest) return;
    if (guest.id !== chosenId || [...select.options].some((option) => option.value === guest.id)) {
      state.guest = null;
      return;
    }

    const own = rows.filter((row) => String(row?.operator?.id) === guest.id);
    if (own.length) {
      guest.fullName = own[0].operator.fullName;
      guest.status = own[0].operator.status;
      guest.chats = own.reduce((sum, row) => sum + (Number(row.aCnt) || 0), 0);
    }
    select.add(new Option(guest.fullName, guest.id));
  }

  /** silent — фоновое обновление статусов: без крутилки и без уведомлений. */
  async function refreshOperators({ silent = false } = {}) {
    const button = $("RefrehOperators");
    if (button.disabled) return;

    setBusy("RefrehOperators", true);
    if (!silent) button.innerHTML = ICON.loader;

    try {
      const data = await apiJson(`${API}/operators/statistic/currentState`);

      const rows = Array.isArray(data.onOperator) ? data.onOperator : [];

      state.operatorRows = rows;

      const select = $("operatorstp");
      const previous = select.value;
      const ownId = currentOperatorId(rows);

      const ownRow = rows.find((row) => String(row?.operator?.id) === ownId);

      const group =
        operatorGroup(currentOperatorName()) ||
        operatorGroup(ownRow?.operator?.fullName);

      select.replaceChildren();

      if (!group) {
        select.add(new Option("Не удалось определить вашу группу", ""));

        state.selectedOperatorId = "";

        state.groupOperators = [];
        state.groupTitle = "Не удалось определить вашу группу";

        if (!silent) notify("Не удалось определить группу по имени профиля", "warning");

        return;
      }

      const groupLabel =
        {
          "тп ос": "ТП ОС",
          тпprem: "ТПPrem",
          "teachers care": "Teachers Care",
          prem: "Prem",
          sales: "Sales",
          тп: "ТП",
          кц: "КЦ",
          км: "КМ",
          тс: "ТС",
        }[group] || group;

      select.add(new Option(`Операторы группы ${groupLabel}`, ""));

      // Строго своя группа. Если она пуста, чужих
      // операторов в качестве запасного списка не показываем.
      // Оператор бывает в ответе несколько раз (по строке на группу) — складываем его чаты.
      const merged = new Map();

      for (const { operator, aCnt = 0 } of rows) {
        if (!operator || operator.status === "Offline" || operatorGroup(operator.fullName) !== group) continue;

        const id = String(operator.id);
        const known = merged.get(id);
        if (known) known.chats += Number(aCnt) || 0;
        else merged.set(id, { id, fullName: operator.fullName, status: operator.status, chats: Number(aCnt) || 0 });
      }

      // Сначала онлайн, потом занятые и на перерыве
      const groupRows = [...merged.values()].sort(
        (a, b) =>
          (OPERATOR_STATUS_ORDER[a.status] ?? 9) - (OPERATOR_STATUS_ORDER[b.status] ?? 9) ||
          a.fullName.localeCompare(b.fullName, "ru")
      );

      for (const { id, fullName } of groupRows) select.add(new Option(fullName, id));
      keepGuest(rows, previous);

      state.groupOperators = groupRows;
      state.groupTitle = groupRows.length
        ? `Операторы ${groupLabel}`
        : `В группе ${groupLabel} никого на линии`;

      select.value =
        previous &&
          [...select.options].some((option) => option.value === previous)
          ? previous
          : "";

      state.selectedOperatorId = select.value;
    } catch (error) {
      console.error(error);
      if (!silent) notify("Не удалось обновить операторов", "error");
    } finally {
      button.innerHTML = ICON.refresh;
      setBusy("RefrehOperators", false);
      renderOperators();
    }
  }

  // ------------------------------------------------------------
  // Список операторов: статус, число чатов, выбор
  // ------------------------------------------------------------

  function statusDot(status) {
    const dot = document.createElement("span");
    dot.className = `afg-rp-dot afg-rp-dot--${status}`;
    return dot;
  }

  function renderOperators() {
    const button = $("afgOpBtn");
    const menu = $("afgOpMenu");
    const chosenId = $("operatorstp").value;
    const selected = state.groupOperators.find((op) => op.id === chosenId) ||
      (state.guest?.id === chosenId ? state.guest : undefined);

    // Кнопка: выбранный оператор либо название группы и сколько человек в каждом статусе
    const label = document.createElement("span");
    label.className = "afg-op-label";
    label.textContent = selected?.fullName || state.groupTitle;

    const parts = selected ? [statusDot(selected.status), label] : [label];

    if (!selected && state.groupOperators.length) {
      const totals = document.createElement("span");
      totals.className = "afg-op-totals";

      for (const status of Object.keys(OPERATOR_STATUS_TEXT)) {
        const count = state.groupOperators.filter((op) => op.status === status).length;
        if (!count) continue;
        const item = document.createElement("span");
        item.title = `${OPERATOR_STATUS_TEXT[status]}: ${count}`;
        item.append(statusDot(status), String(count));
        totals.append(item);
      }

      parts.push(totals);
    }

    button.replaceChildren(...parts);
    button.insertAdjacentHTML("beforeend", ICON.down);
    button.title = selected
      ? `${selected.fullName}: ${OPERATOR_STATUS_TEXT[selected.status] || selected.status}, ${chatsCount(selected.chats)}`
      : "";

    // Меню может обновиться открытым: возвращаем фокус и прокрутку на место
    const focusedId = menu.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const top = menu.scrollTop;

    menu.replaceChildren(
      ...state.groupOperators.map((op) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "afg-op-item";
        item.dataset.id = op.id;
        item.setAttribute("role", "option");
        item.setAttribute("aria-selected", String(op === selected));

        const name = document.createElement("span");
        name.className = "afg-rp-name";
        name.textContent = op.fullName;

        const status = document.createElement("span");
        status.className = "afg-op-status";
        status.dataset.status = op.status;
        status.textContent = OPERATOR_STATUS_TEXT[op.status] || op.status;

        const count = document.createElement("span");
        count.className = "afg-op-count";
        count.title = `Активных чатов: ${op.chats}`;
        count.textContent = String(op.chats);
        if (!op.chats) count.dataset.zero = "";

        item.append(statusDot(op.status), name, status, count);
        return item;
      })
    );

    if (!state.groupOperators.length) {
      const note = document.createElement("div");
      note.className = "afg-op-empty";
      note.textContent = state.groupTitle;
      menu.append(note);
    }

    menu.scrollTop = top;
    if (focusedId !== null) {
      const items = [...menu.querySelectorAll(".afg-op-item")];
      (items.find((item) => item.dataset.id === focusedId) || items[0] || button).focus({ preventScroll: true });
    }
  }

  function toggleOperators(open) {
    const menu = $("afgOpMenu");
    if (menu.hidden === !open) return;

    menu.hidden = !open;
    $("afgOpBtn").setAttribute("aria-expanded", String(open));

    if (open) {
      (menu.querySelector('[aria-selected="true"]') || menu.querySelector(".afg-op-item"))?.focus();
      refreshOperators({ silent: true });
    }
  }

  // Статусы не должны устаревать: раз в 30 секунд, а с раскрытым списком — раз в 10
  let operatorTick = 0;
  setInterval(() => {
    if (panel.style.display !== "flex" || document.hidden) return;
    operatorTick++;
    if (!$("afgOpMenu").hidden || operatorTick % 3 === 0) refreshOperators({ silent: true });
  }, 10_000);

  async function searchByOperator() {
    const id = $("operatorstp").value;

    state.selectedOperatorId = id;
    renderOperators();
    if (!id) return;

    const today = dateValue(new Date());
    // Нужны только активные чаты оператора. Фильтр — conversationStatuses (текущий статус чата);
    // usedStatuses сервер игнорирует, из-за этого приходили все чаты, где оператор когда-либо участвовал.
    // Смотрим 3 суток назад: активный чат мог быть открыт до полуночи.
    const from = new Date(`${today}T00:00:00`);
    from.setDate(from.getDate() - 2);

    await searchHistory(
      {
        participatingOperatorsIds: [id],
        tsFrom: from.toISOString(),
        tsTo: new Date(`${today}T23:59:59.999`).toISOString(),
        conversationStatuses: ["AssignedToOperator"],
      },
      "Чаты оператора"
    );
  }

  async function assignTo(targetId, conversationId = state.conversation?.id) {
    if (!conversationId) {
      throw new Error("Сначала откройте чат");
    }

    // У этого API успешный ответ может не иметь JSON-тела.
    await apiFetch(`${API}/conversation/assign`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        command: "DO_ASSIGN_CONVERSATION",
        conversationId,
        assignToOperatorId: targetId,
      }),
    });
  }

  /** Чей чат сейчас: ID оператора, "" — ничей, null — узнать не удалось. */
  function ownerOf(conversation) {
    if (!conversation || !("operatorId" in conversation)) return null;
    const id = String(conversation.operatorId ?? "");
    return ["autoFAQ", "null"].includes(id) ? "" : id;
  }

  async function chatOwner(conversationId) {
    try {
      return ownerOf(await apiJson(`${API}/conversations/` + encodeURIComponent(conversationId)));
    } catch {
      return null;
    }
  }

  /** Закрытый чат не переоткрыть, а свой забирать незачем: он только зря уйдёт в очередь. */
  async function canTakeNow(conversationId, ownId) {
    const fresh = await apiJson(`${API}/conversations/` + encodeURIComponent(conversationId));

    if (isClosedChat(fresh.status)) {
      if (state.conversation?.id === conversationId) applyAccess(fresh.status);
      notify("Чат уже закрыт, забрать его нельзя", "warning");
      return false;
    }

    if (fresh.status === "AssignedToOperator" && ownerOf(fresh) === ownId) {
      notify("Этот чат уже ваш");
      return false;
    }

    return true;
  }

  async function takeChat() {
    if (state.busy.has("takechat")) return;

    const conversationId = state.conversation?.id;

    if (!conversationId) {
      notify("Сначала откройте чат", "warning");
      return;
    }

    const button = $("takechat");
    const originalText = button.textContent;
    let returnedToQueue = false;

    setBusy("takechat", true);

    try {
      let ownId = currentOperatorId(state.operatorRows);

      if (!ownId) {
        button.textContent = "Определяем оператора…";

        const data = await apiJson(`${API}/operators/statistic/currentState`);

        state.operatorRows = Array.isArray(data.onOperator)
          ? data.onOperator
          : [];

        ownId = currentOperatorId(state.operatorRows);
      }

      if (!ownId) {
        notify(
          "Не удалось определить ваш ID оператора. " +
          "Проверьте совпадение имени профиля " +
          "с именем в списке операторов.",
          "error"
        );
        return;
      }

      // Берём свежее состояние чата, а не то, что было при открытии
      if (!(await canTakeNow(conversationId, ownId))) return;

      if (
        !(await chmafDialog.confirm({
          title: "Возврат в очередь",
          message: "Вернуть чат в очередь и забрать его на себя?",
          okText: "Вернуть и забрать",
        }))
      ) {
        return;
      }

      // Пока думали над вопросом, чат могли закрыть
      button.textContent = "Проверяем чат…";
      if (!(await canTakeNow(conversationId, ownId))) return;

      button.textContent = "Возврат в очередь…";

      // Шаг 1: вернуть чат в очередь.
      // API ожидает строку "null".
      await assignTo("null", conversationId);
      returnedToQueue = true;

      button.textContent = "Забираем из очереди…";

      // Шаг 2: досрочно забрать чат себе. Пробуем сразу и часто. Если чат
      // успел упасть на другого оператора, снова возвращаем его и забираем:
      // раз нажали «Забрать», он нужен именно вам.
      let failure = null;

      const pauses = [400, 500, 700, 900, 1200];
      for (const [attempt, pause] of pauses.entries()) {
        await new Promise((resolve) => setTimeout(resolve, pause));

        try {
          await assignTo(ownId, conversationId);
          failure = null;
        } catch (error) {
          failure = error;
        }

        const owner = await chatOwner(conversationId);
        if (owner === ownId || (owner === null && !failure)) break;

        failure ||= new Error(owner ? "его успел взять другой оператор" : "AutoFAQ не назначил чат на вас");
        if (owner && attempt < pauses.length - 1) await assignTo("null", conversationId);
      }

      if (failure) throw failure;

      notify("Чат назначен вам");
      await openConversation(conversationId);
    } catch (error) {
      console.error(error);

      notify(
        returnedToQueue
          ? "Не получилось забрать чат: " + error.message + ". Проверьте, у кого он сейчас"
          : "Не удалось забрать чат: " + error.message,
        "error"
      );
    } finally {
      button.textContent = originalText;
      setBusy("takechat", false);
    }
  }

  // ------------------------------------------------------------
  // Перевод чата оператору ТП
  // ------------------------------------------------------------

  // Статусы закрытого диалога в AutoFAQ. Всё, где есть «Closed»,
  // тоже считаем закрытым — на случай новых вариантов автозакрытия.
  const CLOSED_STATUS_TEXT = {
    ClosedByOperator: "закрыт оператором",
    ClosedByBot: "закрыт ботом",
    ClosedTemporary: "отложен (на паузе)",
    ClosedByUser: "закрыт пользователем",
    ClosedByClient: "закрыт пользователем",
    AutoClosed: "закрыт автоматически (автозакрытие)",
    ClosedAutomatically: "закрыт автоматически (автозакрытие)",
    ClosedByTimeout: "закрыт автоматически (автозакрытие)",
    ClosedByTimer: "закрыт автоматически (автозакрытие)",
    ClosedBySystem: "закрыт автоматически (автозакрытие)",
  };

  function closedReason(status) {
    const value = String(status ?? "");

    if (CLOSED_STATUS_TEXT[value]) return CLOSED_STATUS_TEXT[value];
    if (/auto.?clos|timeout/i.test(value)) return "закрыт автоматически (автозакрытие)";
    if (/clos|finish|archiv/i.test(value)) return `закрыт (статус ${value})`;

    return null;
  }

  // Понятный сотруднику текст вместо «HTTP 409».
  function transferErrorText(error) {
    const status = error?.status;

    if (!status) {
      if (/afApiFetch/.test(error?.message || "")) {
        return "Расширение загрузилось не полностью. Перезагрузите страницу AutoFAQ и попробуйте снова.";
      }

      return "Нет связи с AutoFAQ. Проверьте интернет или VPN и попробуйте ещё раз.";
    }

    if (status === 401) {
      return "Сессия AutoFAQ истекла. Обновите страницу AutoFAQ, войдите заново и повторите перевод.";
    }

    if (status === 403) {
      return "У вашей учётки нет прав переводить этот чат. Обратитесь к старшему смены.";
    }

    if (status === 404) {
      return "Чат не найден в AutoFAQ — возможно, его удалили или ID указан неверно.";
    }

    if (status === 400 || status === 409 || status === 422) {
      return "AutoFAQ отклонил перевод: чат уже закрыт, переведён или выбранный оператор не может его принять. Обновите чат и проверьте его статус.";
    }

    if (status === 429) {
      return "Слишком много запросов к AutoFAQ. Подождите полминуты и попробуйте снова.";
    }

    if (status >= 500) {
      return `Сервер AutoFAQ сейчас не отвечает (ошибка ${status}). Попробуйте через минуту.`;
    }

    return `Не удалось перевести чат (ошибка ${status}).`;
  }

  // ТП — строго префикс «ТП-», без «ТП ОС-» и «ТПPrem-».
  const isTpOperator = (fullName) => operatorGroup(fullName) === "тп";

  const OPERATOR_STATUS_TEXT = { Online: "онлайн", Busy: "занят", Pause: "перерыв" };
  const OPERATOR_STATUS_ORDER = { Online: 0, Busy: 1, Pause: 2 };

  function chatsCount(n) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word = mod10 === 1 && mod100 !== 11
      ? "чат"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? "чата" : "чатов";
    return `${n} ${word}`;
  }

  const picker = {
    chatId: null,
    operators: [],
    selectedId: "",
    step: "choose",
    busy: false,
  };

  function pickerError(text) {
    const box = $("afgRpError");
    box.textContent = text || "";
    box.hidden = !text;
  }

  function closeReassignPicker() {
    if (picker.busy) return;
    $("reassignpicker").classList.remove("afg-open");
  }

  function pickerSelected() {
    return picker.operators.find((op) => op.id === picker.selectedId) || null;
  }

  function updatePickerButtons() {
    const next = $("afgRpNext");
    const back = $("afgRpBack");
    const selected = pickerSelected();

    back.textContent = picker.step === "confirm" ? "← Назад" : "Отмена";

    if (picker.step === "confirm") {
      next.textContent = picker.busy ? "Переводим…" : "Да, перевести";
      next.disabled = picker.busy;
      back.disabled = picker.busy;
      return;
    }

    back.disabled = false;
    next.disabled = !selected;
    next.textContent = selected ? "Далее →" : "Выберите оператора";
  }

  function renderPickerList() {
    const list = $("afgRpList");
    const query = $("afgRpFilter").value.trim().toLocaleLowerCase("ru-RU").replace(/ё/g, "е");

    const shown = picker.operators.filter((op) =>
      !query || op.search.includes(query)
    );

    list.replaceChildren();

    if (!shown.length) {
      const emptyNode = document.createElement("div");
      emptyNode.className = "afg-rp-empty";
      emptyNode.textContent = picker.operators.length
        ? "Никого не нашли — попробуйте часть фамилии"
        : "Сейчас нет операторов ТП на линии";
      list.append(emptyNode);
    }

    for (const op of shown) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "afg-rp-item";
      item.dataset.id = op.id;
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(op.id === picker.selectedId));
      item.title = `ID ${op.id}`;

      const dot = document.createElement("span");
      dot.className = `afg-rp-dot afg-rp-dot--${op.status}`;

      const name = document.createElement("span");
      name.className = "afg-rp-name";
      name.textContent = op.fullName;

      const meta = document.createElement("span");
      meta.className = "afg-rp-meta";
      meta.textContent = `${OPERATOR_STATUS_TEXT[op.status] || op.status} · чатов: ${op.chats}`;

      item.append(dot, name, meta);
      list.append(item);
    }

    $("afgRpInfo").textContent = picker.operators.length
      ? `Показано ${shown.length} из ${picker.operators.length} операторов ТП на линии`
      : "";

    updatePickerButtons();
  }

  function showPickerStep(step) {
    picker.step = step;
    $("afgRpChoose").hidden = step !== "choose";
    $("afgRpConfirm").hidden = step !== "confirm";

    if (step === "confirm") {
      const op = pickerSelected();
      const box = $("afgRpConfirm");
      const name = document.createElement("b");
      name.textContent = op.fullName;

      box.replaceChildren(
        "Перевести чат оператору ",
        name,
        `? Сейчас у оператора ${chatsCount(op.chats)}, статус — ${OPERATOR_STATUS_TEXT[op.status] || op.status}.`
      );
    } else {
      $("afgRpFilter").focus();
    }

    updatePickerButtons();
  }

  // Свежий статус чата прямо с сервера: пока оператор выбирал,
  // чат мог закрыться (в том числе автозакрытием).
  async function checkChatIsActive(chatId) {
    const conversation = await apiJson(`${API}/conversations/` + encodeURIComponent(chatId));
    const reason = closedReason(conversation?.status);

    if (reason) {
      return `Чат ${reason} — переводить можно только активные чаты.`;
    }

    return null;
  }

  async function reassignChat() {
    if (state.busy.has("reassign")) return;

    const chatId = state.conversation?.id;

    if (!chatId) {
      notify("Сначала откройте чат", "warning");
      return;
    }

    // Быстрая проверка по уже открытому чату — без лишних запросов.
    const knownReason = closedReason(state.conversation?.status);

    if (knownReason) {
      notify(`Нельзя перевести: чат ${knownReason}. Переводить можно только активные чаты.`, "warning");
      return;
    }

    const button = $("reassign");
    const originalText = button.textContent;

    setBusy("reassign", true);
    button.textContent = "Загружаем операторов…";

    try {
      const closedText = await checkChatIsActive(chatId);

      if (closedText) {
        notify("Нельзя перевести: " + closedText.charAt(0).toLowerCase() + closedText.slice(1), "warning");
        return;
      }

      const data = await apiJson(`${API}/operators/statistic/currentState`);
      const rows = Array.isArray(data?.onOperator) ? data.onOperator : [];
      state.operatorRows = rows;

      const ownId = currentOperatorId(rows);
      const unique = new Map();

      for (const { operator, aCnt = 0 } of rows) {
        if (!operator?.id || !operator.fullName) continue;
        if (operator.status === "Offline" || !isTpOperator(operator.fullName)) continue;
        if (ownId && String(operator.id) === ownId) continue; // себе — через «Забрать чат»

        const id = String(operator.id);
        const known = unique.get(id);

        // Оператор приходит отдельной строкой на каждую группу — складываем его чаты
        if (known) known.chats += Number(aCnt) || 0;
        else {
          unique.set(id, {
            id,
            fullName: operator.fullName,
            status: operator.status,
            chats: Number(aCnt) || 0,
            search: operator.fullName.toLocaleLowerCase("ru-RU").replace(/ё/g, "е") + " " + id,
          });
        }
      }

      picker.operators = [...unique.values()].sort(
        (a, b) =>
          (OPERATOR_STATUS_ORDER[a.status] ?? 9) - (OPERATOR_STATUS_ORDER[b.status] ?? 9) ||
          a.fullName.localeCompare(b.fullName, "ru")
      );
      picker.chatId = chatId;
      picker.selectedId = "";
      picker.busy = false;

      const chatNode = document.createElement("b");
      chatNode.textContent = chatId;
      $("afgRpChat").replaceChildren("Чат ", chatNode);
      $("afgRpFilter").value = "";
      pickerError("");

      $("reassignpicker").classList.add("afg-open");
      renderPickerList();
      showPickerStep("choose");
    } catch (error) {
      console.error(error);
      notify("Не удалось открыть список операторов. " + transferErrorText(error), "error");
    } finally {
      button.textContent = originalText;
      setBusy("reassign", false);
    }
  }

  async function confirmReassign() {
    const op = pickerSelected();
    const chatId = picker.chatId;

    if (!op || !chatId || picker.busy) return;

    picker.busy = true;
    pickerError("");
    updatePickerButtons();

    try {
      const closedText = await checkChatIsActive(chatId);

      if (closedText) {
        pickerError(closedText);
        return;
      }

      await assignTo(op.id, chatId);

      picker.busy = false;
      closeReassignPicker();
      notify(`Чат переведён оператору ${op.fullName}`);

      if (state.conversation?.id === chatId) {
        await openConversation(chatId);
      }
    } catch (error) {
      console.error("[ChatHistory] Перевод чата:", error);
      pickerError(transferErrorText(error));
    } finally {
      picker.busy = false;
      updatePickerButtons();
    }
  }

  async function sendMessage() {
    // Кнопка в это время выключена, но Ctrl+Enter срабатывал и отправлял второй раз
    if (state.busy.has("sendmsgtochatornotes")) return;

    const conversation = state.conversation;
    const field = $("msgftochatornotes");
    const text = field.value.trim();

    const mode = panel.querySelector(
      'input[name="chatornotes"]:checked'
    )?.value;

    if (!conversation?.id || !text || !mode) {
      notify("Откройте чат и введите текст", "warning");
      return;
    }

    if (typeof sendAnswersRequest !== "function") {
      notify("Функция отправки недоступна", "error");
      return;
    }

    setBusy("sendmsgtochatornotes", true);

    try {
      const current = await apiJson(
        `${API}/conversations/` + encodeURIComponent(conversation.id)
      );

      if (isClosedChat(current.status)) {
        if (state.conversation?.id === conversation.id) applyAccess(current.status);
        notify("Чат уже закрыт, отправить нельзя. Текст остался в поле", "warning");
        return;
      }

      const safeText = escapeHtml(text).replace(/\r?\n/g, "<br>");

      const payload = {
        sessionId: current.sessionId,
        conversationId: conversation.id,
        text: `<p>${safeText}</p>`,
      };

      if (mode === "Notes") {
        payload.isComment = true;
      }

      const response = await sendAnswersRequest(payload);

      if (!response?.ok) {
        throw new Error(
          `Ошибка отправки: HTTP ` + `${response?.status ?? "?"}`
        );
      }

      state.drafts.delete(conversation.id);
      storeDrafts();
      notify(mode === "Notes" ? "Заметка добавлена" : "Сообщение отправлено");

      // Пока отправляли, могли открыть другой чат — его не трогаем
      if (state.conversation?.id === conversation.id) {
        if (field.value.trim() === text) field.value = "";
        updateFooterLabel();
        await openConversation(conversation.id, { keep: true, scroll: "end" });
      }
    } catch (error) {
      console.error(error);
      if (!error.toasted) notify(error.message, "error");

      // При ошибке текст остаётся в поле.
    } finally {
      setBusy("sendmsgtochatornotes", false);
      if (field.readOnly) $("sendmsgtochatornotes").disabled = true;
    }
  }

  function dataRow(label, value) {
    const row = document.createElement("div");
    row.className = "afg-data-row";

    const heading = document.createElement("div");
    heading.className = "afg-data-label";
    heading.textContent = label;

    const content = document.createElement("div");
    content.className = "afg-data-value";

    content.textContent =
      typeof value === "object" && value !== null
        ? JSON.stringify(value, null, 2)
        : String(value || "Нет данных");

    row.append(heading, content);
    return row;
  }

  function openModal() {
    if (!state.conversation) {
      notify("Сначала откройте диалог", "warning");
      return;
    }

    const user = state.conversation.channelUser || {};

    const payload = user.payload || {};

    const techInfo =
      payload.techScreeningData || payload["Тех.инфа об устройствах"];

    $("datafield").replaceChildren(
      dataRow("Имя", payload.userFullName || user.fullName),
      dataRow("Тип пользователя", payload.userType),
      dataRow("User ID", payload.id || user.id),
      dataRow("Email", payload.email),
      dataRow("Телефон", payload.phone),
      dataRow("Техническая информация", techInfoAsText(techInfo))
    );

    const crmLink = $("gotocrmhis");
    const userId = String(payload.id || user.id || "").trim();

    if (userId) {
      crmLink.href =
        "https://crm2.skyeng.ru/persons/" + encodeURIComponent(userId);

      crmLink.title = "Открыть пользователя в CRM";
    } else {
      crmLink.removeAttribute("href");
      crmLink.title = "ID пользователя для CRM не найден";
    }

    $("datafield").scrollTop = 0;
    $("userchatdata").classList.add("afg-open");
    $("hideuserdatainfo").focus();
  }

  async function copy(text) {
    if (!text) return;

    try {
      if (typeof copyToClipboard === "function") {
        await copyToClipboard(text);
      } else {
        await navigator.clipboard.writeText(text);
      }

      notify("Скопировано");
    } catch (error) {
      console.error(error);
      notify("Не удалось скопировать", "error");
    }
  }

  function closeGallery() {
    if (!state.gallery) return;

    state.gallery.element.remove();
    state.gallery = null;
  }

  function openGallery(clicked) {
    closeGallery();

    const images = [...$("infofield").querySelectorAll(".afg-media-image")].map(
      (image) => image.dataset.full || image.src
    );

    if (!images.length) return;

    let index = images.indexOf(clicked.dataset.full || clicked.src);

    if (index < 0) index = 0;

    const overlay = document.createElement("div");

    overlay.className = "afg-gallery";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Просмотр изображений");

    const image = document.createElement("img");

    image.alt = "Изображение из диалога";

    const counter = document.createElement("div");

    counter.className = "afg-gallery-counter";

    function button(className, text, title, action) {
      const element = document.createElement("button");

      element.type = "button";
      element.className = className;
      element.textContent = text;
      element.title = title;

      element.addEventListener("click", (event) => {
        event.stopPropagation();
        action();
      });

      return element;
    }

    function update() {
      image.src = images[index];

      counter.textContent = `${index + 1} / ${images.length}`;
    }

    function previous() {
      index = (index - 1 + images.length) % images.length;

      update();
    }

    function next() {
      index = (index + 1) % images.length;

      update();
    }

    overlay.append(
      image,
      counter,
      button("afg-gallery-prev", "‹", "Предыдущее изображение", previous),
      button("afg-gallery-next", "›", "Следующее изображение", next),
      button("afg-gallery-close", "×", "Закрыть", closeGallery)
    );

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) {
        closeGallery();
      }
    });

    document.body.append(overlay);

    state.gallery = {
      element: overlay,
      previous,
      next,
    };

    update();
  }

  function updateHostPosition(open) {
    const rightPanel = $("rightPanel");
    const openButton = $("opennewcat");

    if (rightPanel) {
      rightPanel.style.right = open
        ? `${Math.min(480, window.innerWidth) + 2}px`
        : "22px";
    }

    openButton?.classList.toggle("active", open);
  }

  function togglePanel(force) {
    const currentlyOpen = panel.style.display === "flex";

    const open = typeof force === "boolean" ? force : !currentlyOpen;

    panel.style.display = open ? "flex" : "none";

    updateHostPosition(open);

    if (open) {
      applyTheme();
      refreshOperators();
    } else {
      toggleOperators(false);
      closeModal();
      closeGallery();
      // Загрузку не отменяем: раньше после закрытия окна в нём навсегда оставался спиннер
    }
  }

  /** Панель операторов слева: открыть чаты любого оператора, даже из другой группы. */
  globalThis.chmafOpenOperatorChats = (id, fullName = "Оператор") => {
    const operatorIdValue = String(id || "");
    if (!operatorIdValue) return;
    if (panel.style.display !== "flex") togglePanel(true);

    const select = $("operatorstp");
    if (![...select.options].some((option) => option.value === operatorIdValue)) {
      state.guest = { id: operatorIdValue, fullName, status: "Online", chats: 0 };
      keepGuest(state.operatorRows, operatorIdValue);
    }
    select.value = operatorIdValue;
    searchByOperator();
  };

  // Совместимость с существующей кнопкой открытия панели.
  globalThis.getopennewcatButtonPress = () => togglePanel();

  $("hideMeChHis").addEventListener("click", () => togglePanel(false));

  $("chagetheme").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";

    applyTheme();
  });

  $("btn_search_history").addEventListener("click", search);

  $("RefrehOperators").addEventListener("click", () => refreshOperators());

  $("operatorstp").addEventListener("change", searchByOperator);

  $("afgOpBtn").addEventListener("click", () => toggleOperators($("afgOpMenu").hidden));

  $("afgOpBtn").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      toggleOperators(true);
    }
  });

  $("afgOpMenu").addEventListener("click", (event) => {
    const item = event.target.closest(".afg-op-item");
    if (!item) return;

    // Повторный выбор того же оператора обновляет его чаты
    $("operatorstp").value = item.dataset.id;
    toggleOperators(false);
    $("afgOpBtn").focus();
    searchByOperator();
  });

  $("afgOpMenu").addEventListener("keydown", (event) => {
    const items = [...$("afgOpMenu").querySelectorAll(".afg-op-item")];
    const index = items.indexOf(document.activeElement);
    const next = {
      ArrowDown: index + 1,
      ArrowUp: index - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];

    if (next !== undefined && items.length) {
      event.preventDefault();
      items[(next + items.length) % items.length].focus();
    } else if (event.key === "Escape") {
      event.stopPropagation(); // закрываем список, а не окно поверх
      toggleOperators(false);
      $("afgOpBtn").focus();
    } else if (event.key === "Tab") {
      toggleOperators(false);
    }
  });

  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest?.(".afg-op")) toggleOperators(false);
  });

  $("clearallinfo").addEventListener("click", clearAll);

  $("getdatafrchat").addEventListener("click", openModal);

  $("hideuserdatainfo").addEventListener("click", closeModal);

  $("userchatdata").addEventListener("click", (event) => {
    if (event.target === $("userchatdata")) {
      closeModal();
    }
  });

  $("back_to_chat_his").addEventListener("click", () => {
    if (state.results.length) {
      renderResults(state.results, state.resultsTitle, true);
    }
  });

  $("refreshchat").addEventListener("click", async () => {
    const button = $("refreshchat");
    if (!state.conversation?.id || button.disabled) return;

    setBusy("refreshchat", true);
    button.innerHTML = ICON.loader;
    await openConversation(state.conversation.id, { keep: true, scroll: "keep" });
    button.innerHTML = ICON.refresh;
    setBusy("refreshchat", false);
  });

  $("afgPresets").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    const from = new Date();
    if (button.dataset.days) from.setDate(from.getDate() - Number(button.dataset.days));
    else from.setMonth(from.getMonth() - Number(button.dataset.months));

    $("dateFromChHis").value = dateValue(from);
    $("dateToChHis").value = dateValue(new Date());
    markPreset(button);

    // Пользователь уже найден — сразу показываем за новый период
    if ($("chatuserhis").value.trim() && !$("hashchathis").value.trim()) search();
  });

  function markPreset(active) {
    for (const button of $("afgPresets").children) {
      button.setAttribute("aria-pressed", String(button === active));
    }
  }

  for (const id of ["dateFromChHis", "dateToChHis"]) {
    $(id).addEventListener("change", () => markPreset(null));
  }

  $("afgKinds").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    const area = $("infofield");
    if (button.dataset.kind) area.dataset.kind = button.dataset.kind;
    else delete area.dataset.kind;
    area.scrollTop = 0;
    renderKinds();
    updateJump();
  });

  $("afgInfoToggle").addEventListener("click", () => toggleInfo(!panel.classList.contains("afg-info-open")));
  $("afgFindToggle").addEventListener("click", () => toggleFind(!panel.classList.contains("afg-find-open")));

  $("afgFind").addEventListener("input", runFind);
  $("afgFind").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      stepFind(event.shiftKey ? -1 : 1);
    } else if (event.key === "Escape") {
      // Первый Esc стирает запрос, второй сворачивает поиск
      event.stopPropagation();
      if (event.target.value) {
        event.target.value = "";
        clearFind();
      } else {
        toggleFind(false);
        $("afgFindToggle").focus();
      }
    }
  });
  $("afgFindPrev").addEventListener("click", () => stepFind(-1));
  $("afgFindNext").addEventListener("click", () => stepFind(1));

  $("afgJump").addEventListener("click", (event) => {
    const area = $("infofield");
    if (event.target.closest("#afgFresh")) {
      showFresh();
      return;
    }
    const to = event.target.closest("button")?.dataset.to;
    if (to) area.scrollTo({ top: to === "end" ? area.scrollHeight : 0, behavior: "smooth" });
  });

  // Показываем только ту стрелку, которая нужна: на первом экране — вниз, у конца — вверх
  function updateJump() {
    const area = $("infofield");
    const rest = area.scrollHeight - area.clientHeight - area.scrollTop;
    const [up, down] = $("afgJump").querySelectorAll("[data-to]");
    down.hidden = rest < 60;
    up.hidden = area.scrollTop < 60 || !down.hidden && area.scrollTop < rest;
    if (!up.hidden) down.hidden = true;
  }
  $("infofield").addEventListener("scroll", updateJump, { passive: true });

  // Стрелки держатся над полем ввода, какой бы высоты оно ни было
  new ResizeObserver(() => {
    $("afgJump").style.bottom = `${$("bottommenuchhis").offsetHeight + 12}px`;
    updateJump();
  }).observe($("bottommenuchhis"));

  $("afgCopyChat").addEventListener("click", () => {
    if (state.conversation) copy(chatAsText());
  });

  $("msgftochatornotes").addEventListener("input", () => {
    updateFooterLabel();
    saveDraft();
  });
  for (const input of panel.querySelectorAll('input[name="chatornotes"]')) {
    input.addEventListener("change", () => {
      updateSendButton();
      saveDraft();
    });
  }

  // Ctrl+F внутри окна — поиск по переписке, а не по странице
  panel.addEventListener("keydown", (event) => {
    if (event.code === "KeyF" && (event.ctrlKey || event.metaKey) && state.conversation) {
      event.preventDefault();
      toggleFind(true);
    }
  });

  $("takechat").addEventListener("click", takeChat);

  $("reassign").addEventListener("click", reassignChat);

  $("hidereassignpicker").addEventListener("click", closeReassignPicker);

  $("reassignpicker").addEventListener("click", (event) => {
    if (event.target === $("reassignpicker")) closeReassignPicker();
  });

  $("afgRpList").addEventListener("click", (event) => {
    const item = event.target.closest(".afg-rp-item");
    if (!item) return;

    picker.selectedId = item.dataset.id;
    pickerError("");
    renderPickerList();
  });

  // Двойной клик по оператору — сразу к подтверждению
  $("afgRpList").addEventListener("dblclick", (event) => {
    if (event.target.closest(".afg-rp-item") && pickerSelected()) {
      showPickerStep("confirm");
    }
  });

  $("afgRpFilter").addEventListener("input", renderPickerList);

  // Стрелки — по списку, Enter — дальше / подтвердить
  $("afgRpFilter").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();

      const ids = [...$("afgRpList").querySelectorAll(".afg-rp-item")].map((item) => item.dataset.id);
      if (!ids.length) return;

      const index = ids.indexOf(picker.selectedId);
      const nextIndex = event.key === "ArrowDown"
        ? Math.min(index + 1, ids.length - 1)
        : Math.max(index - 1, 0);

      picker.selectedId = ids[index === -1 ? 0 : nextIndex];
      renderPickerList();
      $("afgRpList").querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    }

    if (event.key === "Enter" && pickerSelected()) {
      event.preventDefault();
      showPickerStep("confirm");
    }
  });

  $("afgRpBack").addEventListener("click", () => {
    if (picker.step === "confirm") {
      pickerError("");
      showPickerStep("choose");
    } else {
      closeReassignPicker();
    }
  });

  $("afgRpNext").addEventListener("click", () => {
    if (picker.step === "choose") {
      if (pickerSelected()) showPickerStep("confirm");
    } else {
      confirmReassign();
    }
  });

  $("sendmsgtochatornotes").addEventListener("click", sendMessage);

  $("chatuserhis").addEventListener("input", (event) => {
    event.target.value = event.target.value.replace(/\D/g, "");
    // Начали вводить одно — второе больше не нужно
    $("hashchathis").value = "";
    state.lastSearch.chat = "";
  });

  $("hashchathis").addEventListener("input", () => {
    $("chatuserhis").value = "";
    state.lastSearch.user = "";
  });

  for (const id of ["chatuserhis", "hashchathis"]) {
    $(id).addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        search();
      }
    });
  }

  $("msgftochatornotes").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      sendMessage();
    }
  });

  $("infofield").addEventListener("click", (event) => {
    const image = event.target.closest(".afg-media-image");

    if (image) {
      openGallery(image);
      return;
    }

    const item = event.target.closest(".chatlist");

    if (item?.dataset.id) {
      state.resultsScroll = $("infofield").scrollTop;
      state.lastOpenedId = item.dataset.id;
      openConversation(item.dataset.id);
    }
  });

  $("infofield").addEventListener("contextmenu", (event) => {
    const item = event.target.closest(".chatlist");

    if (!item?.dataset.id) return;

    event.preventDefault();
    copy(item.dataset.id);
  });

  $("placeusid").addEventListener("click", () => {
    copy($("placeusid").textContent);
  });

  // 🔑 Ссылка-логинер — та же логика, что у ключика в Userinfo.
  // getLoginLink(id) — общая функция расширения: получает и копирует ссылку.
  $("afgLoginerBtn").addEventListener("click", async () => {
    const btn = $("afgLoginerBtn");
    const id = $("placeusid").textContent.trim();

    if (!/^\d+$/.test(id) || btn.classList.contains("is-loading")) return;

    btn.classList.remove("is-success", "is-error");
    btn.classList.add("is-loading");
    btn.innerHTML = ICON.loader;

    try {
      if (typeof getLoginLink !== "function") {
        throw new Error("функция getLoginLink не загружена");
      }

      await getLoginLink(id);

      btn.classList.add("is-success");
      btn.innerHTML = ICON.check;
      notify("Ссылка-логинер скопирована", "message");
    } catch (error) {
      btn.classList.add("is-error");
      btn.innerHTML = ICON.close;
      notify("Не удалось получить логинер: " + (error?.message || "ошибка"), "error");
    } finally {
      btn.classList.remove("is-loading");
      setTimeout(() => {
        btn.classList.remove("is-success", "is-error");
        btn.innerHTML = ICON.key;
      }, 2000);
    }
  });

  $("placechatid").addEventListener("click", () => {
    const id = $("placechatid").textContent;

    if (id) {
      copy("https://skyeng.autofaq.ai/logs/" + id);
    }
  });

  $("chhisinstr").addEventListener("click", () => {
    window.open(
      "https://confluence.skyeng.tech/pages/viewpage.action?pageId=140564971",
      "_blank",
      "noopener,noreferrer"
    );
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (state.gallery) {
        closeGallery();
      } else if ($("reassignpicker").classList.contains("afg-open")) {
        closeReassignPicker();
      } else {
        closeModal();
      }
    }

    if (state.gallery && event.key === "ArrowLeft") {
      state.gallery.previous();
    }

    if (state.gallery && event.key === "ArrowRight") {
      state.gallery.next();
    }
  });

  const footerEl = $("bottommenuchhis");
  const toggleBtn = $("toggleFooterBtn");

  toggleBtn.addEventListener("click", () => {
    const isCollapsed = footerEl.classList.toggle("afg-footer--collapsed");

    updateFooterLabel();

    // Если развернули — сразу ставим фокус в поле ввода
    if (!isCollapsed) {
      $("msgftochatornotes").focus();
    }
  });

  window.addEventListener("resize", () => {
    if (panel.style.display === "flex") {
      updateHostPosition(true);
    }
  });

  setDefaultDates();
  markPreset($("afgPresets").querySelector('[data-months="1"]'));
  updateSendButton();
  renderOperators();
  applyTheme();
  clearAll();
})();