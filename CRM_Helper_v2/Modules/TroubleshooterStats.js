/**
 * TroubleshooterStats.js — video-trouble-shooter.skyeng.ru: связь участников с видеосервером (RTT и потери) для вкладки «Связь» окна диагностики.
 * Источник — тот же API Elasticsearch, что и у самой страницы.
 */

// ==========================================
// Связь участников с видеосервером (RTT, lost, lost-by-remote): вкладка «Связь» в окне диагностики.
// Данные берём там же, где страница: API video.skyeng.ru (Elasticsearch),
// с тем же токеном token_global из localStorage страницы.
//   1) logs_videocall (по хэшу урока) → какие janus-сессии у какого userId;
//   2) logs_janus_events (type 32 / subtype 3) → значения метрик по сессиям.
// На вкладке «Статистика» самой страницы только оформляем описание поля — графиков там не рисуем.
// ==========================================
const TS_STATS = (() => {
  const API = 'https://video.skyeng.ru/api/analytics/logs/elasticsearch?options=';
  const STYLE_ID = 'chmaf-ts-stats-style';

  // skipZero: 0 = «замера не было» (RTT без трафика не считается), в расчёт не берём.
  // Счётчики накопительные; total — счётчик всех пакетов того же направления
  const FIELDS = {
    'rtt': { good: 150, bad: 300, skipZero: true },
    'lost': { total: 'packets-received' },
    'lost-by-remote': { total: 'packets-sent' }
  };

  const MEDIA = [
    { key: 'video', label: 'Видео' },
    { key: 'audio', label: 'Аудио' }
  ];

  let cacheKey = '';
  let cachePromise = null;
  // После ошибки API кэш сбрасывается, и тик раз в секунду снова дёргал ES.
  // Backoff: следующая попытка не раньше чем через 30 с (частоту нормального
  // режима не меняем — успешные данные по-прежнему кэшируются по ключу).
  let failedAt = 0;
  let failedKey = ''; // к какому уроку относится ошибка: другому её не показываем
  let good = null;    // последние удачные замеры { key, data, at }: сбой обновления их не стирает
  const ERROR_RETRY_MS = 30000;
  const ES_TIMEOUT_MS = 30000;

  const token = () => {
    try { return localStorage.getItem('token_global') || ''; } catch (e) { return ''; }
  };

  async function es(options) {
    // Ограничение общее на ответ и на чтение его тела
    const readable = (error) => new Error(error?.name === 'TimeoutError' ? 'сервер не ответил за 30 секунд'
      : error?.name === 'SyntaxError' ? 'сервер прислал непонятный ответ' : 'нет связи с сервером');
    const response = await fetch(API + encodeURIComponent(JSON.stringify(options)), {
      credentials: 'include',
      headers: { Authorization: 'Bearer ' + token() },
      signal: AbortSignal.timeout(ES_TIMEOUT_MS)
    }).catch(error => { throw readable(error); });
    if (response.status === 401) throw new Error('нет доступа к API (обновите страницу TroubleShooter и войдите заново)');
    if (!response.ok) throw new Error(`API ответил ${response.status}`);
    return response.json().catch(error => { throw readable(error); });
  }

  function pageParams() {
    const params = new URLSearchParams(location.search);
    return { hash: params.get('hash') || '', from: params.get('from') || '', to: params.get('to') || '' };
  }

  // Локальное время из адреса страницы → ISO (как делает сама страница)
  const toIso = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };

  // userId → janus-сессии урока
  async function loadUserSessions({ hash, from, to }) {
    const range = {};
    if (toIso(from)) range.gte = toIso(from);
    if (toIso(to)) range.lte = toIso(to);

    const result = await es({
      index: 'logs_videocall',
      from: 0,
      size: 3000,
      body: {
        query: {
          bool: {
            filter: [
              { match: { appSessionId: hash } },
              {
                bool: {
                  should: [
                    { match_phrase: { event: 'tech-summary-minute' } },
                    { match_phrase: { event: 'vimbox.video.client.partner.joined' } },
                    { match_phrase: { event: 'connect' } }
                  ], minimum_should_match: 1
                }
              },
              ...(Object.keys(range).length ? [{ range: { '@timestamp': { format: 'strict_date_optional_time', ...range } } }] : [])
            ]
          }
        },
        sort: [{ '@timestamp': { order: 'asc', unmapped_type: 'boolean' } }]
      }
    });

    const map = new Map();
    let start = null; // самое раннее событие урока — нужно, чтобы объяснить отсутствие замеров
    for (const hit of result?.hits?.hits || []) {
      const source = hit._source || {};
      const t = Date.parse(source['@timestamp']);
      if (!Number.isNaN(t) && (start == null || t < start)) start = t;
      if (source.userId == null || source.sessionId == null) continue;
      const user = String(source.userId);
      if (!map.has(user)) map.set(user, new Set());
      map.get(user).add(String(source.sessionId));
    }
    return { map, start };
  }

  // За один запрос сервер отдаёт не больше 10 000 замеров, на долгий или групповой урок
  // этого не хватает: конец урока молча пропадал. Дочитываем страницами по времени.
  const PAGE = 10000;
  const MAX_PAGES = 8;

  async function loadStats(sessionIds) {
    const samples = [];
    if (!sessionIds.length) return { samples, truncated: false };
    const seen = new Set();
    let since = null;

    for (let page = 0; page < MAX_PAGES; page++) {
      let hits;
      try {
        const result = await es({
          index: 'logs_janus_events*',
          from: 0,
          size: PAGE,
          body: {
            query: {
              bool: {
                filter: [
                  { match: { type: 32 } },
                  { match: { subtype: 3 } },
                  { bool: { should: sessionIds.map(id => ({ match: { session_id: id } })), minimum_should_match: 1 } },
                  ...(since == null ? [] : [{ range: { '@timestamp': { format: 'strict_date_optional_time', gte: new Date(since).toISOString() } } }])
                ]
              }
            },
            sort: [{ [page ? '@timestamp' : 'timestamp']: { order: 'asc', unmapped_type: 'boolean' } }]
          }
        });
        hits = result?.hits?.hits || [];
      } catch (error) {
        if (!page) throw error;
        return { samples, truncated: true }; // начало урока есть — показываем его и говорим, что не всё
      }

      let added = 0;
      for (const { _source: item } of hits) {
        if (!item || !(timeOf(item) > 0)) continue; // замер без времени на график не поставить
        const key = `${item.session_id}|${item.handle_id}|${item.event?.media}|${item.event?.mid ?? ''}|${item.timestamp ?? item['@timestamp']}`;
        if (seen.has(key)) continue;
        seen.add(key);
        samples.push(item);
        added++;
      }
      if (hits.length < PAGE) return { samples, truncated: false };
      if (!added) return { samples, truncated: true };
      since = timeOf(samples[samples.length - 1]) - 5000; // нахлёст: записи могли прийти не по порядку
    }
    return { samples, truncated: true };
  }

  // Урок ещё идёт (конец периода не задан или впереди) — данные раз в минуту обновляем
  const LIVE_REFRESH_MS = 60 * 1000;
  let loadedAt = 0;
  let lastError = null;
  const isLive = () => {
    const to = Date.parse(pageParams().to);
    return Number.isNaN(to) || to > Date.now();
  };
  const isStale = () => loadedAt && isLive() && Date.now() - loadedAt > LIVE_REFRESH_MS && !document.hidden;

  const lessonKey = ({ hash, from, to }) => `${hash}|${from}|${to}`;

  function loadAll(force = false) {
    const params = pageParams();
    const key = lessonKey(params);
    if (key === cacheKey && cachePromise && !force && !isStale()) return cachePromise;

    // Пауза после ошибки: запросы в ES не отправляем, пока не прошло 30 с.
    // Показываем саму ошибку: по ней понятно, что делать.
    if (!force && failedKey === key && Date.now() - failedAt < ERROR_RETRY_MS) return Promise.reject(lastError);

    cacheKey = key;
    loadedAt = Date.now();
    const promise = cachePromise = (async () => {
      if (!params.hash) return { users: new Map(), samples: [], start: null, truncated: false }; // урок не выбран — спрашивать не о чем
      const { map: users, start } = await loadUserSessions(params);
      const all = [...new Set([...users.values()].flatMap(set => [...set]))];
      const { samples, truncated } = await loadStats(all);
      if (failedKey === key) failedKey = '';
      const data = { users, samples, start, truncated };
      if (samples.length) good = { key, data, at: Date.now() };
      return data;
    })();
    promise.catch((error) => {
      if (cachePromise !== promise) return;
      failedAt = Date.now(); failedKey = key; lastError = error; cacheKey = ''; cachePromise = null; loadedAt = 0;
    });
    return promise;
  }

  // ---------- расчёты ----------
  // Пороги потерь, %: до 1 — норма, 1–3 — заметно, от 3 — качество страдает
  const LOSS = { good: 1, bad: 3 };
  const levelOf = (value, limits) => value < limits.good ? 'good' : value < limits.bad ? 'warn' : 'bad';
  const LONG_BAD_MS = 60 * 1000; // минута плохой связи — уже проблема, даже если за весь урок её «не видно»

  const timeOf = (s) => {
    const t = Date.parse(s['@timestamp']);
    if (!Number.isNaN(t)) return t;
    const raw = Number(s.timestamp);
    return raw > 1e15 ? raw / 1000 : raw; // timestamp janus — в микросекундах
  };

  const median = (sorted) => {
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  const percentile = (sorted, p) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(p / 100 * sorted.length) - 1)] : null;

  // Урок по отрезкам: сколько времени связь была плохой и когда хуже всего.
  // Долгая пауза в замерах (перерыв, урок в другой день) — не связь: части до и после неё делим отдельно,
  // иначе отрезок растягивался бы на часы и короткий сбой считался бы многими минутами.
  const PAUSE_MS = 5 * 60 * 1000;
  function timeBins(points, minWidth, describe) {
    const parts = [];
    for (const point of points) {
      const part = parts[parts.length - 1];
      if (part && point[0] - part[part.length - 1][0] <= PAUSE_MS) part.push(point);
      else parts.push([point]);
    }
    return parts.flatMap(part => {
      const from = part[0][0];
      const span = Math.max(1, part[part.length - 1][0] - from);
      const count = Math.max(1, Math.min(100, Math.floor(span / minWidth)));
      const width = span / count;
      const lists = Array.from({ length: count }, () => []);
      for (const point of part) lists[Math.min(count - 1, Math.floor((point[0] - from) / width))].push(point);
      return lists.map((list, i) => ({
        from: from + i * width, to: from + (i + 1) * width,
        ...(list.length ? describe(list) : { value: 0, level: '' })
      }));
    });
  }

  function worstOf(bins) {
    if (!bins) return { bins: null, badTime: 0, worst: null };
    const known = bins.filter(bin => bin.level);
    return {
      bins,
      badTime: known.filter(bin => bin.level === 'bad').reduce((sum, bin) => sum + bin.to - bin.from, 0),
      worst: known.reduce((worst, bin) => !worst || bin.value > worst.value ? bin : worst, null)
    };
  }

  function analyse(samples, field, mediaKey) {
    const meta = FIELDS[field];
    const ofMedia = samples.filter(s => s.event && s.event.media === mediaKey);

    // Момент переподключения = первый замер каждой следующей сессии
    const firstSeen = new Map();
    for (const s of ofMedia) {
      const id = String(s.session_id);
      const t = timeOf(s);
      if (!firstSeen.has(id) || t < firstSeen.get(id)) firstSeen.set(id, t);
    }
    const reconnects = [...firstSeen.values()].sort((a, b) => a - b).slice(1);

    const rows = ofMedia
      .filter(s => typeof s.event[field] === 'number' && !(meta.skipZero && s.event[field] === 0))
      .map(s => ({ t: timeOf(s), v: s.event[field], stream: `${s.session_id}|${s.handle_id}|${s.event.mid ?? ''}`, ev: s.event }))
      .sort((a, b) => a.t - b.t);
    if (!rows.length) return null;

    if (!meta.total) {
      const values = rows.map(r => r.v).sort((a, b) => a - b);
      // Отрезок судим по медиане: одиночный всплеск не делает плохой всю четверть минуты
      const bins = timeBins(rows.map(r => [r.t, r.v]), 15000, list => {
        const value = median(list.map(point => point[1]).sort((a, b) => a - b));
        return { value, level: levelOf(value, meta) };
      });
      return {
        reconnects, limits: meta, points: rows.map(r => [r.t, r.v]), ...worstOf(bins),
        value: median(values),     // обычное значение — его показываем
        judged: percentile(values, 95) // почти худший случай — по нему итог
      };
    }

    // Накопительный счётчик: считаем прирост внутри каждого потока.
    // Счётчик потерь умеет откатываться назад (опоздавший пакет всё-таки дошёл) или обнуляться
    // в конце потока. Новый отсчёт — только когда обнулился и счётчик всех пакетов того же потока.
    const last = new Map();
    const deltas = [];
    let total = 0, packets = 0;
    for (const r of rows) {
      const all = typeof r.ev[meta.total] === 'number' ? r.ev[meta.total] : null;
      const prev = last.get(r.stream);
      const restarted = prev && r.v < prev.v && (all != null && prev.all != null ? all < prev.all : r.v < prev.v / 2);
      // Первый замер потока тоже считаем: счётчик начинается с нуля
      const start = !prev || restarted ? { v: 0, all: 0 } : prev;
      const delta = Math.max(0, r.v - start.v);
      const deltaAll = all == null ? 0 : Math.max(0, all - (start.all ?? 0));
      last.set(r.stream, { v: restarted ? r.v : Math.max(r.v, prev?.v ?? 0), all: all ?? prev?.all ?? null });
      deltas.push([r.t, delta, deltaAll]);
      total += delta;
      packets += deltaAll;
    }

    // lost: принятые + потерянные = всё, что отправил пользователь;
    // lost-by-remote: потерянные уже входят в «отправлено»
    const shareOf = (lost, sum) => {
      const sent = field === 'lost' ? sum + lost : Math.max(sum, lost);
      return sent > 0 ? lost / sent * 100 : 0;
    };
    const share = shareOf(total, packets);
    const bins = timeBins(deltas, 30000, list => {
      const lost = list.reduce((sum, d) => sum + d[1], 0);
      const value = shareOf(lost, list.reduce((sum, d) => sum + d[2], 0));
      return { value, level: lost < 3 ? 'good' : levelOf(value, LOSS) };
    });
    // Счётчики как есть, по потокам. Потоки другого направления (в них пакетов нет) не нужны
    const raw = new Map();
    for (const r of rows) {
      if (!raw.has(r.stream)) raw.set(r.stream, { values: [], packets: 0 });
      const stream = raw.get(r.stream);
      stream.values.push([r.t, r.v]);
      stream.packets = Math.max(stream.packets, r.ev[meta.total] || 0);
    }
    const counters = [...raw.values()].filter(stream => stream.packets > 0).map(stream => stream.values);
    return { reconnects, limits: LOSS, points: deltas, counters, total, shareOf, ...worstOf(bins), value: share, judged: share };
  }

  // ---------- вывод ----------
  const fmt = (v, digits = 0) => v == null ? '—'
    : Number(v).toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

  const fmtDuration = (ms) => {
    const sec = Math.round(ms / 1000);
    if (sec < 60) return `${sec} с`;
    const min = Math.floor(sec / 60);
    return sec % 60 ? `${min} мин ${sec % 60} с` : `${min} мин`;
  };

  const fmtClock = (t) => new Date(t).toLocaleTimeString('ru-RU');
  const fmtHm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

  // Итог: в целом за урок (доля потерь или 95-й перцентиль RTT) плюс сколько времени было
  // плохо — короткий провал в среднем за час не виден, а люди его слышали
  function resultTone({ limits, judged, badTime }) {
    const average = levelOf(judged, limits);
    if (average === 'bad' || badTime >= LONG_BAD_MS) return 'bad';
    return average === 'warn' || badTime > 0 ? 'warn' : 'good';
  }

  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  // ---------- сводка по участникам ----------
  const OVERVIEW = [
    { field: 'rtt', title: 'RTT', about: 'задержка до сервера и обратно', unit: 'мс', limits: FIELDS.rtt, min: 350 },
    { field: 'lost', title: 'Lost', about: 'не дошло от него до сервера', unit: '%', limits: LOSS, min: 5 },
    { field: 'lost-by-remote', title: 'Lost-by-remote', about: 'не дошло от сервера до него', unit: '%', limits: LOSS, min: 5 }
  ];
  const TONE_RANK = { bad: 3, warn: 2, good: 1, '': 0 };

  // Роль: сначала из CRM (её спрашивает модуль подписей), иначе — подпись (П)/(У) в таблице логов.
  // На вкладке «Статистика» таблицы нет, поэтому ID запрашиваем сами
  const roleOf = (id) => {
    const type = processedUserIds.get(id)?.flagusertype;
    if (type) return type === 'teacher' || type === 'student' ? type : '';
    getUserInfo(id).catch(() => {});
    const text = [...document.querySelectorAll(`th[class~="cdk-column-${CSS.escape(id)}"]`)].map(th => th.textContent).join(' ');
    return /\(П\)/.test(text) ? 'teacher' : /\(У\)/.test(text) ? 'student' : '';
  };
  const ROLE_TEXT = { teacher: 'Преподаватель', student: 'Ученик', '': 'Участник' };
  const ROLE_OF = { teacher: 'преподавателя', student: 'ученика', '': 'участника' };
  const ROLE_LETTER = { teacher: 'П', student: 'У', '': '?' };
  const fmtBy = (col, v) => `${fmt(v, col.unit === '%' && v < 10 ? 1 : 0)} ${col.unit}`;

  // Линия для графика: на каждом шаге — худшее из аудио и видео, без сглаживания,
  // чтобы было видно настоящую глубину провала
  function lineOf(results, col, from, to) {
    const span = Math.max(1, to - from);
    const count = Math.max(1, Math.min(360, Math.floor(span / 10000)));
    const width = span / count;
    const slots = Array.from({ length: count }, () => ({}));
    for (const [key, result] of results) {
      const lists = new Map();
      for (const point of result.points) {
        const i = Math.min(count - 1, Math.floor((point[0] - from) / width));
        if (!lists.has(i)) lists.set(i, []);
        lists.get(i).push(point);
      }
      for (const [i, list] of lists) {
        if (col.unit === 'мс') { slots[i][key] = Math.max(...list.map(p => p[1])); continue; }
        const lost = list.reduce((sum, p) => sum + p[1], 0);
        const all = list.reduce((sum, p) => sum + p[2], 0);
        if (lost + all >= 50) slots[i][key] = result.shareOf(lost, all); // по паре пакетов процент не считаем
      }
    }
    return slots.flatMap((media, i) => {
      const values = Object.values(media).filter(v => v != null);
      return values.length ? [{ t: from + (i + .5) * width, v: Math.max(...values), media }] : [];
    });
  }

  // Потери в пакетах — счётчик ровно таким, каким его прислал сервер: у каждого потока свой,
  // новый поток начинается с нуля. Ничего не склеиваем, чтобы сброс был виден
  function packetsOf(results) {
    const line = [];
    for (const [i, values] of results.flatMap(([, result]) => result.counters).entries()) {
      // Закрывая поток, сервер последним замером присылает ноль — это не новый отсчёт
      const closed = values.length > 1 && values[values.length - 1][1] === 0 && values[values.length - 2][1] > 0;
      const points = closed ? values.slice(0, -1) : values;
      points.forEach(([t, v], k) => line.push({ t, v, seg: i, added: k ? v - points[k - 1][1] : v, last: k === points.length - 1 }));
    }
    return { line, total: results.reduce((sum, [, result]) => sum + result.total, 0) };
  }

  // В чём был провал: в звуке или в картинке. Почти поровну — в обоих
  function mediaOf({ media, v }) {
    const high = Object.keys(media).filter(key => media[key] >= v * .8);
    return high.length > 1 ? 'аудио и видео' : high[0] === 'audio' ? 'аудио' : 'видео';
  }

  // Провалы: подряд идущие «плохие» точки, перерыв до минуты не разделяет
  function dipsOf(line, col) {
    const dips = [];
    for (const point of line) {
      const { t, v } = point;
      if (v < col.limits.bad) continue;
      const last = dips[dips.length - 1];
      if (last && t - last.to <= 60000) { last.to = t; if (v > last.peak) { last.peak = v; last.media = mediaOf(point); } }
      else dips.push({ from: t, to: t, peak: v, media: mediaOf(point) });
    }
    return dips.map(dip => ({ ...dip, weight: dip.peak / col.limits.bad * Math.sqrt(10000 + dip.to - dip.from) }));
  }

  function cellOf(own, col, from, to) {
    const results = MEDIA.map(m => [m.key, analyse(own, col.field, m.key)]).filter(([, r]) => r);
    if (!results.length) return null;
    return { ...buildCell(results, col, from, to), byMedia: Object.fromEntries(results.map(pair => [pair[0], buildCell([pair], col, from, to)])) };
  }

  function buildCell(results, col, from, to) {
    // Итог — по худшему из аудио и видео
    const worst = results.map(([, r]) => r)
      .sort((a, b) => TONE_RANK[resultTone(b)] - TONE_RANK[resultTone(a)] || (b.worst?.value ?? 0) - (a.worst?.value ?? 0))[0];
    const line = lineOf(results, col, from, to);
    const top = line.reduce((max, point) => !max || point.v > max.v ? point : max, null);
    return {
      line, top,
      packets: col.unit === '%' ? packetsOf(results) : null,
      dips: dipsOf(line, col),
      reconnects: worst.reconnects,
      tone: resultTone(worst),
      badTime: worst.badTime,
      value: fmtBy(col, worst.value),
      peak: top && top.v >= col.limits.good ? `до ${fmtBy(col, top.v)} в ${fmtHm(top.t)}` : ''
    };
  }

  /** Все участники урока: задержка и потери в обе стороны. null — замеров нет. */
  function summarise({ users, samples }) {
    if (!samples.length) return null;
    const bySession = new Map();
    let from = Infinity, to = -Infinity;
    for (const item of samples) {
      const id = String(item.session_id);
      if (!bySession.has(id)) bySession.set(id, []);
      bySession.get(id).push(item);
      const t = timeOf(item);
      from = Math.min(from, t); to = Math.max(to, t);
    }
    const everyone = [...users].map(([id, sessions]) => {
      const own = [...sessions].flatMap(session => bySession.get(session) || []);
      return { id, role: roleOf(id), cells: Object.fromEntries(OVERVIEW.map(col => [col.field, own.length ? cellOf(own, col, from, to) : null])) };
    });
    const measured = (person) => OVERVIEW.some(({ field }) => person.cells[field]);
    const missing = everyone.filter(person => !measured(person)).map(person => person.id);
    const people = everyone.filter(measured)
      .sort((a, b) => 'teacher student'.indexOf(a.role || 'zz') - 'teacher student'.indexOf(b.role || 'zz'));
    const letters = {};
    for (const person of people) letters[person.role] = (letters[person.role] || 0) + 1;
    const seen = {};
    for (const person of people) {
      seen[person.role] = (seen[person.role] || 0) + 1;
      person.letter = ROLE_LETTER[person.role] + (letters[person.role] > 1 ? seen[person.role] : ''); // У1, У2… в группе
    }
    return people.length ? { people, from, to, ...conclusion(people, missing) } : null;
  }

  // Роли приходят из CRM с задержкой: узнали — сводку пересобираем
  function summaryOf(data) {
    if (data.summary === undefined || data.summary?.people.some(person => person.role !== roleOf(person.id))) data.summary = summarise(data);
    return data.summary;
  }

  // Вывод словами: у кого слабая связь, в какую сторону и что из-за этого было
  function conclusion(people, missing = []) {
    const notes = people.flatMap(person => {
      const { id, role, cells } = person;
      const who = `У ${ROLE_OF[role]}${people.filter(p => p.role === role).length > 1 ? ` ${id}` : ''}`;
      const [rtt, up, down] = OVERVIEW.map(({ field }) => cells[field]);
      const weak = (cell) => cell && (cell.tone === 'bad' || cell.tone === 'warn');
      const peak = (cell) => cell.peak ? ` (${cell.peak})` : '';
      const often = (cell) => cell.tone === 'bad' ? '' : 'местами ';
      const facts = [], short = [];
      if (weak(up)) { facts.push([up, `теряется то, что он отправляет${peak(up)}: собеседнику его ${often(up)}плохо слышно и видно`]); short.push(`собеседник ${often(up)}плохо его слышит и видит`); }
      if (weak(down)) { facts.push([down, `теряется то, что он получает${peak(down)}: он сам ${often(down)}плохо слышит и видит`]); short.push(`сам ${often(down)}плохо слышит и видит`); }
      if (weak(rtt)) { facts.push([rtt, `${rtt.tone === 'bad' ? 'высокая' : 'повышенная'} задержка${peak(rtt)}: ответы ${rtt.tone === 'bad' ? 'приходят с опозданием' : 'немного запаздывают'}`]); short.push(rtt.tone === 'bad' ? 'ответы с опозданием' : 'ответы немного запаздывают'); }
      person.tone = facts.some(([cell]) => cell.tone === 'bad') ? 'bad' : facts.length ? 'warn' : 'good';
      person.note = short.length ? short.join('; ').replace(/^./, ch => ch.toUpperCase()) : 'Связь в норме';
      return facts.length ? [{ tone: person.tone, text: `${who} ${facts.map(([, text]) => text).join('; ')}.` }] : [];
    });
    // Замеров нет — о связи этого человека ничего не известно, «в норме» про него не говорим
    if (missing.length) {
      if (!notes.length) notes.push({ tone: 'good', text: 'У тех, по кому есть замеры, задержка и потери в норме.' });
      notes.push({ tone: 'warn', text: `Нет замеров связи по ${missing.join(', ')}: о сети этого участника судить нельзя.`.replace('этого участника', missing.length > 1 ? 'этих участников' : 'этого участника') });
    }
    if (!notes.length) return { tone: 'good', notes: [{ tone: 'good', text: 'Задержка и потери у всех в норме: сеть до сервера на качество не влияла.' }] };
    return { tone: notes.some(note => note.tone === 'bad') ? 'bad' : 'warn', notes };
  }

  // ---------- сравнение: переключатели и общий график ----------
  // Блок для вкладки «Связь» в окне диагностики
  const PALETTE = { teacher: ['#6cb2ff', '#66d9e8'], other: ['#ff7d96', '#ffb066', '#b197fc', '#69db7c', '#f783ac', '#91a7ff'] };
  // Выключенные линии помним по роли и метрике, поэтому выбор переходит и на следующий урок
  const OFF_KEY = 'chmafTsOffLines';
  let offLines = new Set();
  try { offLines = new Set(JSON.parse(localStorage.getItem(OFF_KEY) || '[]')); } catch { /* по умолчанию включено всё */ }
  // Звук и видео — двумя соседними графиками, либо что-то одно на всю ширину
  const MEDIA_KEY = 'chmafTsMedia';
  const MEDIA_MODES = [['both', 'Аудио и видео рядом'], ['audio', 'Только аудио'], ['video', 'Только видео']];
  const MEDIA_TITLE = { audio: 'Аудио', video: 'Видео' };
  let mediaMode = 'both';
  try { mediaMode = MEDIA_MODES.find(([key]) => key === localStorage.getItem(MEDIA_KEY))?.[0] || 'both'; } catch { /* по умолчанию */ }
  // Потери: доля или накопленное число пакетов
  const UNIT_KEY = 'chmafTsLossUnit';
  let lossUnit = '%';
  try { lossUnit = localStorage.getItem(UNIT_KEY) === 'пак.' ? 'пак.' : '%'; } catch { /* по умолчанию */ }
  const saveOff = () => { try { localStorage.setItem(OFF_KEY, JSON.stringify([...offLines])); } catch { /* не критично */ } };

  function compare(summary) {
    const palette = PALETTE;
    const count = { teacher: 0, other: 0 };
    const { from, to } = summary;
    const span = Math.max(1, to - from);
    const xPct = (t) => (t - from) / span * 100;
    const all = [];
    const people = summary.people.map(person => {
      const kind = person.role === 'teacher' ? 'teacher' : 'other';
      const color = palette[kind][count[kind]++ % palette[kind].length];
      for (const col of OVERVIEW) if (person.cells[col.field]) all.push({ key: `${person.letter}|${col.field}`, person, col, color, cell: person.cells[col.field] });
      return { ...person, color };
    });

    const root = el('div', 'ts-cmp');
    const isOn = (item) => !offLines.has(item.key);
    // Замеры линии с учётом «Аудио / Видео»
    const cellNow = (item) => mediaMode === 'both' ? item.cell : item.cell.byMedia[mediaMode] || null;
    // В режиме «Пакеты» у потерь вместо процентов — растущий счётчик
    const inPackets = (col) => col.unit === '%' && lossUnit === 'пак.';
    const viewOf = (cell, col) => cell && inPackets(col) ? { ...cell, line: cell.packets.line, top: cell.packets.line.reduce((max, p) => !max || p.v > max.v ? p : max, null) } : cell;
    const show = (col, v) => inPackets(col) ? `${fmt(v)} пак.` : fmtBy(col, v);
    const setOnly = (test) => {
      for (const item of all) { if (test(item)) offLines.delete(item.key); else offLines.add(item.key); }
      saveOff(); draw();
    };
    const button = (cls, text, title, onClick) => {
      const b = node('button', cls, text);
      b.type = 'button'; if (title) b.title = title;
      b.addEventListener('click', onClick);
      return b;
    };

    // ---- переключатели
    const quick = el('div', 'ts-cmp-quick');
    quick.append(button('ts-cmp-q', 'Включить всё', '', () => setOnly(() => true)));
    for (const person of people.length <= 4 ? people : []) {
      quick.append(button('ts-cmp-q', `Только ${person.letter}`, `${ROLE_TEXT[person.role]} ${person.id}`, () => setOnly(item => item.person.id === person.id)));
    }
    const table = el('div', 'ts-cmp-table');
    table.append(quick);
    for (const col of OVERVIEW) {
      const head = button('ts-cmp-col', '', `Показать только ${col.title} у всех`, () => setOnly(item => item.col === col));
      head.append(node('b', '', col.title), node('small', '', col.about));
      table.append(head);
    }
    const toggles = [];
    for (const person of people) {
      const who = el('div', 'ts-cmp-who', { borderColor: person.color });
      const name = el('p');
      const letter = node('b', 'ts-cmp-letter', person.letter);
      letter.style.background = person.color;
      name.append(letter, node('b', '', ROLE_TEXT[person.role]), node('small', '', person.id));
      who.append(name, node('small', `ts-cmp-note ${person.tone}`, person.note));
      table.append(who);
      for (const col of OVERVIEW) {
        const item = all.find(i => i.person.id === person.id && i.col === col);
        if (!item) { table.append(node('small', 'ts-cmp-none', 'нет замеров')); continue; }
        const toggle = button('ts-cmp-toggle', '', 'Показать или скрыть линию на графике', () => {
          if (isOn(item)) offLines.add(item.key); else offLines.delete(item.key);
          saveOff(); draw();
        });
        toggle.style.setProperty('--c', person.color);
        toggle.setAttribute('role', 'switch');
        toggle.setAttribute('aria-label', `${ROLE_TEXT[person.role]}: ${col.title}`);
        toggles.push([toggle, item]);
        table.append(toggle);
        toggle.addEventListener('mouseenter', () => root.querySelectorAll('.ts-cmp-line').forEach(l => l.classList.toggle('is-dim', l.dataset.key !== item.key)));
        toggle.addEventListener('mouseleave', () => root.querySelectorAll('.is-dim').forEach(l => l.classList.remove('is-dim')));
      }
    }
    const plot = el('div', 'ts-cmp-plot');
    const dips = el('div', 'ts-cmp-dips');
    // ---- аудио / видео
    const media = el('div', 'ts-cmp-media');
    media.setAttribute('role', 'group');
    media.setAttribute('aria-label', 'Звук или видео');
    const seg = el('div', 'ts-cmp-seg');
    const modes = MEDIA_MODES.map(([key, text]) => {
      const b = button('ts-cmp-mode', text, '', () => {
        mediaMode = key;
        try { localStorage.setItem(MEDIA_KEY, key); } catch { /* не критично */ }
        draw();
      });
      b.dataset.mode = key;
      return b;
    });
    seg.append(...modes);
    const unitLabel = node('small', 'ts-cmp-unit', 'Потери:');
    const unitSeg = el('div', 'ts-cmp-seg');
    unitSeg.setAttribute('role', 'group');
    unitSeg.setAttribute('aria-label', 'Единицы для Lost и Lost-by-remote');
    const units = [['%', '%', 'Доля потерянных за каждые 10 секунд: видно, когда и насколько было плохо'],
      ['пак.', 'Пакеты', 'Счётчик сервера: растёт с момента подключения, новое подключение — снова с нуля']].map(([key, text, title]) => {
      const b = button('ts-cmp-mode', text, title, () => {
        lossUnit = key;
        try { localStorage.setItem(UNIT_KEY, key); } catch { /* не критично */ }
        draw();
      });
      b.dataset.unit = key;
      return b;
    });
    unitSeg.append(...units);
    media.append(seg, unitLabel, unitSeg);
    const help = node('details', 'ts-cmp-help');
    help.append(node('summary', '', 'Как читать'));
    const list = node('ul');
    for (const [term, text] of [
      ['RTT', 'сколько пакет идёт от сервера до человека и обратно. До 150 мс — норма, от 300 мс собеседники начинают перебивать друг друга.'],
      ['Lost', 'что человек отправил, а сервер не получил. Страдает собеседник: рвётся голос и картинка этого человека.'],
      ['Lost-by-remote', 'что сервер отправил, а человек не получил. Страдает он сам: рвётся то, что он слышит и видит.'],
      ['Линия', 'значение примерно за каждые 10 секунд, без сглаживания. Потери до 1 % — норма, от 3 % — плохо. Разрыв линии — замеров не было.'],
      ['Пакеты', 'счётчик сервера как есть: растёт с момента подключения. Круче подъём — сильнее потери. Сброс в ноль — новый поток. Lost начинается заново, когда переподключился сам человек, Lost-by-remote — ещё и когда переподключился собеседник: его звук и видео приходят уже новым потоком. В переключателе — сумма за весь урок.'],
      ['Числа в переключателях', 'крупно — обычный RTT или доля потерь за весь урок, мелко — самый глубокий провал и сколько всего было плохо. Если звук и видео показаны рядом, берётся худшее из них.'],
      ['Вертикальная черта с флажком', 'человек переподключился. ×2 — два раза почти подряд, точное время видно при наведении.']
    ]) { const li = node('li'); li.append(node('b', '', `${term}: `), document.createTextNode(text)); list.append(li); }
    help.append(list);
    root.append(table, media, plot, dips, help);

    // ---- график: по дорожке на метрику, время общее
    function draw() {
      for (const [toggle, item] of toggles) {
        const cell = cellNow(item);
        toggle.setAttribute('aria-checked', String(isOn(item)));
        toggle.replaceChildren(node('i', 'ts-cmp-sw'), node('b', cell?.tone || '', !cell ? '—' : inPackets(item.col) ? `${fmt(cell.packets.total)} пак.` : cell.value),
          node('small', '', !cell ? 'нет замеров' : [inPackets(item.col) ? `${cell.value} за урок` : cell.peak || 'в норме', cell.badTime >= 15000 ? `плохо ≈ ${fmtDuration(cell.badTime < 150000 ? Math.round(cell.badTime / 15000) * 15000 : Math.round(cell.badTime / 60000) * 60000)}` : ''].filter(Boolean).join(', ')));
      }
      for (const b of units) b.setAttribute('aria-pressed', String(b.dataset.unit === lossUnit));
      for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.mode === mediaMode));
      const shown = all.filter(isOn).map(item => ({ ...item, base: item.cell, cell: cellNow(item) })).filter(item => item.cell);
      const lanes = OVERVIEW.map(col => ({ col, items: shown.filter(item => item.col === col) })).filter(lane => lane.items.length);
      plot.replaceChildren();
      if (!lanes.length) {
        plot.append(node('p', 'ts-cmp-empty', 'Здесь пусто: линии выключены или таких замеров нет. Включите нужные кнопками выше.'));
        dips.replaceChildren();
        return;
      }
      const height = lanes.length === 1 ? 260 : lanes.length === 2 ? 175 : 135;
      const maxGap = Math.max(30000, span / 360 * 3);
      const half = mediaMode === 'both';
      const areas = (half ? ['audio', 'video'] : [mediaMode]).map(key => {
        const column = el('div', 'ts-cmp-column');
        column.append(node('b', 'ts-cmp-media-title', MEDIA_TITLE[key]));
        const area = el('div', 'ts-cmp-area');
        const cellOfMedia = (item) => viewOf(item.base.byMedia[key], item.col);

        for (const { col, items } of lanes) {
          // Шкала общая для звука и видео: одинаковая высота — одинаковая беда
          const packets = inPackets(col);
          const hi = Math.max(packets ? 20 : col.min, ...items.flatMap(({ base }) => Object.entries(base.byMedia)
            .filter(([name]) => half || name === key).map(([, cell]) => viewOf(cell, col).top?.v ?? 0))) * 1.12;
          const y = (v) => (1 - v / hi) * height;
          const lane = el('div', 'ts-cmp-lane', { height: `${height}px` });
          const svg = svgEl('svg', { viewBox: `0 0 1000 ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
          const { ticks } = niceTicks(0, hi, 3);
          for (const v of ticks) {
            svg.append(svgEl('line', { class: 'ts-cmp-grid', x1: 0, x2: 1000, y1: y(v), y2: y(v) }));
            const label = node('small', 'ts-cmp-y', v ? fmt(v) : '0');
            label.style.top = `${y(v)}px`;
            lane.append(label);
          }
          if (!packets) svg.append(svgEl('line', { class: 'ts-cmp-limit', x1: 0, x2: 1000, y1: y(col.limits.bad), y2: y(col.limits.bad) }));
          const drawn = items.map(item => ({ ...item, cell: cellOfMedia(item) })).filter(item => item.cell);
          for (const item of drawn) {
            const parts = [];
            item.cell.line.forEach((point, i, line) => {
              if (!i || point.seg !== line[i - 1].seg || point.t - line[i - 1].t > maxGap) parts.push([]);
              parts[parts.length - 1].push(`${(xPct(point.t) * 10).toFixed(1)} ${y(point.v).toFixed(1)}`);
            });
            const group = svgEl('g', { class: 'ts-cmp-line', 'data-key': item.key });
            for (const part of parts) {
              const line = part.length > 1 ? part : [part[0], part[0]];
              group.append(
                svgEl('path', { d: `M${line.join('L')}L${line[line.length - 1].split(' ')[0]} ${height}L${line[0].split(' ')[0]} ${height}Z`, fill: item.color, 'fill-opacity': .2 }),
                svgEl('path', { d: `M${line.join('L')}`, stroke: item.color, class: 'ts-cmp-stroke' })
              );
            }
            svg.append(group);
          }
          lane.append(svg);
          const title = node('b', 'ts-cmp-lane-title', `${col.title}, ${packets ? 'пакетов с момента подключения' : col.unit}`);
          const limit = node('small', 'ts-cmp-limit-label', `плохо от ${fmtBy(col, col.limits.bad)}`);
          limit.style.top = `${y(col.limits.bad)}px`;
          lane.append(title, ...(packets ? [] : [limit]));

          // Подпись пика: насколько глубоким был провал
          const placed = [];
          // В пакетах подписываем, сколько набрал каждый отсчёт; совсем мелкие пропускаем
          const labels = drawn.flatMap(item => packets
            ? item.cell.line.filter(p => p.last && p.v >= hi * .06).map(point => ({ item, point }))
            : item.cell.top ? [{ item, point: item.cell.top }] : []);
          for (const { item, point: { t, v } } of labels.sort((a, b) => b.point.v - a.point.v)) {
            if (packets ? !v : v < col.limits.good) continue;
            const px = xPct(t);
            // Подписи не должны ложиться друг на друга и вылезать на соседнюю дорожку
            const near = packets ? (half ? 20 : 10) : half ? 36 : 18;
            const busy = (at) => placed.some(p => Math.abs(p.px - px) < near && Math.abs(p.top - at) < 19);
            const wanted = Math.min(height - 9, Math.max(9, y(v)));
            let top = wanted;
            while (busy(top)) top += 19;
            if (top > height - 9) { top = wanted; while (busy(top)) top -= 19; }
            placed.push({ px, top });
            lane.append(el('i', 'ts-cmp-dot', { left: `${px}%`, top: `${y(v)}px`, background: item.color }));
            const label = node('b', `ts-cmp-peak${px > (half ? 62 : 80) ? ' is-left' : ''}`, `${item.person.letter}: ${packets ? `${fmt(v)} пак.` : `${fmtBy(col, v)} в ${fmtHm(t)}`}`);
            Object.assign(label.style, { left: `${px}%`, top: `${top}px`, color: item.color });
            lane.append(label);
          }
          if (!drawn.length) lane.append(node('small', 'ts-cmp-nolane', 'нет замеров'));
          area.append(lane);
        }

        // Переподключения: сплошная черта через все дорожки и флажок над ними.
        // Несколько подряд — один флажок со счётчиком, иначе они закрывали бы друг друга
        const flags = el('div', 'ts-cmp-flags');
        const recons = people.flatMap(person => {
          const times = new Set(shown.filter(item => item.person.id === person.id).flatMap(item => cellOfMedia(item)?.reconnects || []).map(t => Math.round(t / 5000) * 5000));
          return [...times].sort((a, b) => a - b).map(t => ({ t, person }));
        });
        const groups = [];
        for (const recon of recons) {
          const line = el('i', 'ts-cmp-rline', { left: `${xPct(recon.t)}%`, background: recon.person.color });
          area.append(line);
          const last = groups[groups.length - 1];
          if (last && last.person === recon.person && xPct(recon.t) - xPct(last.times[last.times.length - 1]) < (half ? 6 : 3)) last.times.push(recon.t);
          else groups.push({ person: recon.person, times: [recon.t] });
        }
        const rows = [];
        for (const { person, times } of groups) {
          const px = xPct((times[0] + times[times.length - 1]) / 2);
          let row = 0;
          while (rows.some(r => r.row === row && Math.abs(r.px - px) < (half ? 8 : 4))) row++;
          rows.push({ px, row });
          const flag = el('b', 'ts-cmp-flag', { left: `${px}%`, bottom: `${row * 22}px`, background: person.color });
          flag.title = `${ROLE_TEXT[person.role]}: переподключение в ${times.map(fmtClock).join(', ')}`;
          const icon = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
          icon.append(svgEl('path', { d: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6' }));
          flag.append(icon, document.createTextNode(person.letter + (times.length > 1 ? ` ×${times.length}` : '')));
          flags.append(flag);
        }
        flags.style.height = rows.length ? `${(Math.max(...rows.map(r => r.row)) + 1) * 22 + 2}px` : '0';

        const axis = el('div', 'ts-cmp-axis');
        const marks = half ? 4 : 6;
        for (let i = 0; i <= marks; i++) axis.append(node('small', '', fmtHm(from + span * i / marks)));
        const cursor = el('i', 'ts-cmp-cursor');
        const band = el('i', 'ts-cmp-band');
        const tip = el('div', 'ts-cmp-tip');
        cursor.hidden = band.hidden = tip.hidden = true;
        area.append(band, cursor, tip);
        column.append(flags, area, axis);
        plot.append(column);
        return { area, cursor, band, tip, cellOfMedia, recons, flags };
      });
      // Одинаковая высота полосы флажков — чтобы дорожки слева и справа стояли вровень
      const flagsHeight = Math.max(...areas.map(({ flags }) => parseInt(flags.style.height, 10) || 0));
      for (const { flags } of areas) flags.style.height = `${flagsHeight}px`;
      plot.classList.toggle('is-half', half);

      // Курсор общий: наводим на звук — видно, что в ту же секунду было с видео
      const hover = (share) => {
        const t = from + share * span;
        for (const { cursor, tip, cellOfMedia, recons } of areas) {
          const near = recons.filter(recon => Math.abs(recon.t - t) <= span / 90);
          tip.replaceChildren(node('b', 'ts-cmp-time', fmtClock(t)), ...shown.map(item => {
            const point = (cellOfMedia(item)?.line || []).reduce((best, p) => !best || Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best, null);
            const row = node('p');
            const mark = node('b', '', `${item.person.letter} · ${item.col.title}`);
            mark.style.color = item.color;
            row.append(mark, node('b', '', point && Math.abs(point.t - t) <= maxGap ? show(item.col, point.v) + (point.added > 0 ? ` (+${fmt(point.added)})` : '') : 'нет замера'));
            return row;
          }), ...near.map(({ t: at, person }) => {
            const row = node('p', 'ts-cmp-tip-recon', `${person.letter} переподключился в ${fmtClock(at)}`);
            row.style.color = person.color;
            return row;
          }));
          tip.style.left = cursor.style.left = `${share * 100}%`;
          tip.classList.toggle('is-left', share > .5);
          cursor.hidden = tip.hidden = false;
        }
      };
      for (const { area } of areas) {
        area.addEventListener('mousemove', (event) => {
          const rect = area.getBoundingClientRect();
          if (rect.width) hover(Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)));
        });
        area.addEventListener('mouseleave', () => { for (const { cursor, tip } of areas) cursor.hidden = tip.hidden = true; });
      }

      // ---- самые тяжёлые провалы включённых линий
      const list = shown.flatMap(item => item.cell.dips.map(dip => ({ ...dip, item }))).sort((a, b) => b.weight - a.weight);
      const top = list.slice(0, 6).sort((a, b) => a.from - b.from);
      dips.replaceChildren(node('b', '', list.length ? 'Самые тяжёлые провалы' : 'Провалов за красной линией нет'));
      for (const dip of top) {
        const { item } = dip;
        const chip = button('ts-cmp-dip', '', 'Наведите, чтобы увидеть место на графике', () => {});
        const mark = node('b', '', `${item.person.letter} · ${item.col.title}`);
        mark.style.color = item.color;
        const time = fmtHm(dip.from) === fmtHm(dip.to) ? fmtHm(dip.from) : `${fmtHm(dip.from)}–${fmtHm(dip.to)}`;
        chip.append(node('small', '', time), mark, node('b', '', `до ${fmtBy(item.col, dip.peak)}`));
        if (half) chip.append(node('small', '', dip.media));
        const show = () => {
          for (const { band } of areas) {
            band.style.left = `${xPct(dip.from - 5000)}%`;
            band.style.width = `${Math.max(.6, xPct(dip.to + 5000) - xPct(dip.from - 5000))}%`;
            band.hidden = false;
          }
        };
        for (const type of ['mouseenter', 'focus', 'click']) chip.addEventListener(type, show);
        for (const type of ['mouseleave', 'blur']) chip.addEventListener(type, () => { for (const { band } of areas) band.hidden = true; });
        dips.append(chip);
      }
      if (list.length > top.length) dips.append(node('small', '', `и ещё ${list.length - top.length}`));
    }
    draw();
    return root;
  }

  const COMPARE_CSS = `
    .ts-cmp { --fg: #f1f5f9; --mut: #a6b4cb; --line: #344258; --card: #162133; --plot: #0f1929; --good: #86efac; --warn: #fdba74; --bad: #fca5a5; --tip: #1b283c; color: var(--fg); font: 13px/1.4 "Inter", -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
    .ts-cmp p { margin: 0; } .ts-cmp small { font-size: 12px; } .ts-cmp button { font: inherit; color: var(--fg); cursor: pointer; }
    .ts-cmp button:focus-visible { outline: 2px solid #7799e2; outline-offset: 2px; }
    .ts-cmp-table { display: grid; grid-template-columns: minmax(190px, 1.15fr) repeat(3, minmax(0, 1fr)); gap: 6px 8px; align-items: stretch; }
    .ts-cmp-quick { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 6px; }
    .ts-cmp-q { min-height: 28px; padding: 0 10px; background: none; border: 1px solid var(--line); border-radius: 8px; font-size: 12px !important; font-weight: 600 !important; }
    .ts-cmp-q:hover, .ts-cmp-dip:hover { border-color: #7799e2; }
    .ts-cmp-col { display: flex; flex-direction: column; justify-content: flex-end; padding: 2px 10px; background: none; border: 0; text-align: left; border-radius: 6px; }
    .ts-cmp-col b { font-size: 13.5px; } .ts-cmp-col small { color: var(--mut); } .ts-cmp-col:hover b { text-decoration: underline; text-underline-offset: 3px; }
    .ts-cmp-who { display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 4px 0 4px 10px; border-left: 3px solid; }
    .ts-cmp-who p { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 7px; } .ts-cmp-who p small { color: var(--mut); font-variant-numeric: tabular-nums; }
    .ts-cmp-letter { min-width: 20px; padding: 0 5px; color: #0b1322; border-radius: 5px; text-align: center; font-size: 12.5px; line-height: 20px; }
    .ts-cmp-note { line-height: 1.35; } .ts-cmp-note.good { color: var(--good); } .ts-cmp-note.warn { color: var(--warn); } .ts-cmp-note.bad { color: var(--bad); }
    .ts-cmp-none { display: grid; place-items: center; color: var(--mut); border: 1px dashed var(--line); border-radius: 10px; }
    .ts-cmp-toggle { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 1px 9px; align-items: center; align-content: center; min-width: 0; padding: 7px 10px; background: var(--card); border: 1px solid var(--line); border-radius: 10px; text-align: left; transition: border-color .15s, opacity .15s; }
    .ts-cmp-toggle b { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; } .ts-cmp-toggle b.good { color: var(--good); } .ts-cmp-toggle b.warn { color: var(--warn); } .ts-cmp-toggle b.bad { color: var(--bad); }
    .ts-cmp-toggle small { grid-column: 2; color: var(--mut); line-height: 1.3; }
    .ts-cmp-sw { position: relative; width: 30px; height: 17px; background: rgba(148, 163, 184, .4); border-radius: 9px; transition: background .15s; }
    .ts-cmp-sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 13px; height: 13px; background: #fff; border-radius: 50%; transition: transform .15s; }
    .ts-cmp-toggle[aria-checked="true"] { border-color: var(--c); } .ts-cmp-toggle[aria-checked="true"] .ts-cmp-sw { background: var(--c); } .ts-cmp-toggle[aria-checked="true"] .ts-cmp-sw::after { transform: translateX(13px); }
    .ts-cmp-toggle[aria-checked="false"] :is(b, small) { opacity: .55; }
    .ts-cmp-toggle:hover { border-color: var(--c); }
    .ts-cmp-media { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; margin-top: 14px; }
    .ts-cmp-unit { margin-left: 6px; color: var(--mut); }
    .ts-cmp-seg { display: flex; flex-wrap: wrap; gap: 3px; padding: 3px; background: var(--card); border: 1px solid var(--line); border-radius: 10px; }
    .ts-cmp-mode { min-height: 28px; padding: 0 12px; background: none; border: 0; border-radius: 7px; font-size: 12.5px !important; font-weight: 600 !important; }
    .ts-cmp-mode:hover { background: rgba(119, 153, 226, .18); } .ts-cmp-mode[aria-pressed="true"] { background: #4268c9; color: #fff !important; }
    .ts-cmp-plot { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px 18px; margin-top: 10px; } .ts-cmp-plot.is-half { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ts-cmp-column { min-width: 0; padding-left: 44px; } .ts-cmp-media-title { display: block; margin-bottom: 6px; font-size: 14px; }
    .ts-cmp-nolane { position: absolute; inset: 0; display: grid; place-items: center; color: var(--mut); }
    .ts-cmp-area { position: relative; cursor: crosshair; }
    .ts-cmp-lane { position: relative; background: var(--plot); border-radius: 6px; } .ts-cmp-lane + .ts-cmp-lane { margin-top: 10px; }
    .ts-cmp-lane svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .ts-cmp-lane svg * { vector-effect: non-scaling-stroke; }
    .ts-cmp-grid { stroke: var(--line); stroke-width: 1; } .ts-cmp-limit { stroke: var(--bad); stroke-width: 1; stroke-dasharray: 4 4; opacity: .75; }
    .ts-cmp-rline { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; opacity: .85; pointer-events: none; }
    .ts-cmp-flags { position: relative; }
    .ts-cmp-flag { position: absolute; display: inline-flex; align-items: center; gap: 3px; height: 20px; padding: 0 6px; transform: translateX(-50%); color: #0b1322; border-radius: 5px; font-size: 12px; white-space: nowrap; cursor: help; }
    .ts-cmp-flag svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
    .ts-cmp-tip p.ts-cmp-tip-recon { display: block; margin-top: 4px; font-weight: 700; }
    .ts-cmp-stroke { fill: none; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; } .ts-cmp-line { transition: opacity .15s; } .ts-cmp-line.is-dim { opacity: .12; }
    .ts-cmp-y { position: absolute; right: 100%; margin-right: 8px; transform: translateY(-50%); color: var(--mut); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .ts-cmp-lane-title { position: absolute; top: 5px; left: 9px; font-size: 12.5px; } 
    .ts-cmp-limit-label { position: absolute; z-index: 1; right: 6px; transform: translateY(-100%); color: var(--bad); font-weight: 600; font-size: 11.5px !important; }
    .ts-cmp-dot { position: absolute; z-index: 2; width: 8px; height: 8px; margin: -4px 0 0 -4px; border-radius: 50%; pointer-events: none; }
    .ts-cmp-peak { position: absolute; z-index: 2; margin-left: 8px; padding: 0 5px; transform: translateY(-50%); background: var(--plot); border-radius: 4px; white-space: nowrap; font-size: 12.5px; pointer-events: none; font-variant-numeric: tabular-nums; }
    .ts-cmp-peak.is-left { margin-left: -8px; transform: translate(-100%, -50%); }
    .ts-cmp-axis { display: flex; justify-content: space-between; margin-top: 5px; color: var(--mut); font-variant-numeric: tabular-nums; }
    .ts-cmp-cursor { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px solid var(--mut); pointer-events: none; }
    .ts-cmp-band { position: absolute; top: 0; bottom: 0; background: rgba(245, 158, 11, .25); border-radius: 3px; pointer-events: none; }
    .ts-cmp-tip { position: absolute; top: 8px; z-index: 3; margin-left: 12px; padding: 8px 11px; background: var(--tip); border: 1px solid var(--line); border-radius: 9px; box-shadow: 0 8px 24px rgba(3, 9, 22, .25); pointer-events: none; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .ts-cmp-tip.is-left { transform: translateX(-100%); margin-left: -12px; } .ts-cmp-tip p { display: grid; grid-template-columns: 122px auto; gap: 8px; } .ts-cmp-tip small { color: var(--mut); }
    .ts-cmp :is(.ts-cmp-cursor, .ts-cmp-band, .ts-cmp-tip)[hidden] { display: none; }
    .ts-cmp-dips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 12px; } .ts-cmp-dips > small { color: var(--mut); }
    .ts-cmp-dip { display: inline-flex; align-items: baseline; gap: 7px; padding: 4px 10px; background: var(--card); border: 1px solid var(--line); border-radius: 8px; font-variant-numeric: tabular-nums; } .ts-cmp-dip small { color: var(--mut); }
    .ts-cmp-help { margin-top: 14px; color: var(--mut); } .ts-cmp-help summary { width: fit-content; cursor: pointer; color: #a9c0ff; font-weight: 600; } .ts-cmp-help ul { margin: 8px 0 0; padding-left: 18px; line-height: 1.55; } .ts-cmp-help b { color: var(--fg); }
    .ts-cmp-empty { padding: 26px; color: var(--mut); text-align: center; }
    @media (max-width: 900px) { .ts-cmp-plot.is-half { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 760px) { .ts-cmp-table { grid-template-columns: repeat(3, minmax(0, 1fr)); } .ts-cmp-quick, .ts-cmp-who { grid-column: 1 / -1; } }
    @media (prefers-reduced-motion: reduce) { .ts-cmp * { transition: none !important; } }
  `;

  // ---------- график ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) n.setAttribute(name, String(value));
    return n;
  };

  // Цвета светлой темы страницы: в тёмной они инвертируются вместе с ней
  // «Красивые» деления оси: 0, 50, 100… вместо 0, 37, 74…
  function niceTicks(lo, hi, count = 4) {
    const range = hi - lo;
    if (!(range > 0)) return { ticks: [lo], step: 1 };
    const raw = range / count;
    const pow = 10 ** Math.floor(Math.log10(raw));
    const f = raw / pow;
    const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
    const ticks = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step) ticks.push(Number(v.toFixed(10)));
    return { ticks, step };
  }

  const el = (tag, cls, style) => {
    const n = node(tag, cls);
    if (style) Object.assign(n.style, style);
    return n;
  };

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    // Светлые цвета страницы: в тёмной теме инвертируются вместе с ней
    style.textContent = `
      .ts-field-hint[hidden] { display: none; }
      /* Описание метрики рядом с полями: было тонким серым текстом (font-weight 300) */
      .ts-field-hint { display: block; position: relative; flex: 1 1 360px; min-width: 0; align-self: flex-start;
        margin: 0 0 0 4px; padding: 9px 14px 9px 38px; background: #f1f5fb; border: 1px solid #d6e0f0; border-radius: 10px;
        color: #1e293b; font-weight: 500; font-size: 13.5px; line-height: 1.55; letter-spacing: .005em; }
      .ts-field-hint::before { content: 'i'; position: absolute; left: 12px; top: 10px; width: 17px; height: 17px;
        border-radius: 50%; background: #2f56b5; color: #fff; font: 700 11px/17px Georgia, serif; text-align: center; }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // Текст описания — «голый» текстовый узел внутри .controls-container.
  // Оборачиваем его в span (сам узел не пересоздаём — Angular продолжит его обновлять).
  function wrapHint(chart) {
    const container = chart.querySelector('.controls-container');
    if (!container) return;
    for (const textNode of [...container.childNodes]) {
      if (textNode.nodeType !== Node.TEXT_NODE || !textNode.textContent.trim()) continue;
      const span = node('span', 'ts-field-hint');
      textNode.before(span);
      span.append(textNode);
    }
    // Описание убрали (поле очищено) — пустую обёртку прячем
    container.querySelectorAll('.ts-field-hint').forEach(span => {
      span.hidden = !span.textContent.trim();
    });
  }

  function tick() {
    const charts = document.querySelectorAll('app-charts');
    if (!charts.length) return;
    injectStyle();
    charts.forEach(wrapHint);
  }

  return {
    /** Для окна диагностики: сводка по участникам или null, если замеров нет.
     *  warnings — что с данными не так: не всё дошло или не обновилось. */
    async summary(force = false) {
      const key = lessonKey(pageParams());
      const warnings = [];
      let data;
      try {
        data = await loadAll(force);
      } catch (error) {
        if (good?.key !== key) throw error;
        data = good.data;
        warnings.push(`Замеры не обновились: ${error.message}. Показаны данные за ${fmtHm(good.at)}.`);
      }
      const summary = summaryOf(data);
      if (summary && data.truncated) warnings.push(`Замеры показаны до ${fmtHm(summary.to)}, остальные не загрузились.`);
      return summary && { ...summary, warnings };
    },
    /** Почему замеров нет — словами. */
    async whyEmpty() {
      if (!pageParams().hash) return 'Урок не выбран: откройте журнал урока, и замеры появятся здесь.';
      const { users, start } = await loadAll();
      if (!users.size) return 'К видеосвязи этого урока за выбранное время никто не подключался.';
      const age = Date.now() - start;
      if (age < 10 * 60 * 1000) return 'Урок только начался, замеры ещё не пришли. Нажмите «Обновить» через пару минут.';
      const when = `${new Date(start).toLocaleDateString('ru-RU')} в ${fmtHm(start)}`;
      return age < 24 * 60 * 60 * 1000
        ? `Участники подключались ${when}, но замеров сервер не записал.`
        : `Участники подключались ${when}, но замеров уже нет: сервер хранит их недолго.`;
    },
    compare,
    compareCss: COMPARE_CSS,
    columns: OVERVIEW,
    start() {
      // Поля выбираются через автодополнение Angular без событий input — проверяем раз в секунду
      setInterval(tick, 1000);
      tick();
    }
  };
})();

if (window.location.href.includes('video-trouble-shooter.skyeng.ru')) {
  TS_STATS.start();
}
