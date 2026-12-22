/**
 * TroubleshooterStats.js — video-trouble-shooter.skyeng.ru: аналитика под графиками «Статистики» (RTT, потери, джиттер…).
 * Источник — тот же API Elasticsearch, что и у самой страницы.
 */

// ==========================================
// «Статистика»: аналитика под графиком метрики (RTT, lost, lost-by-remote…)
// Данные берём там же, где страница: API video.skyeng.ru (Elasticsearch),
// с тем же токеном token_global из localStorage страницы.
//   1) logs_videocall (по хэшу урока) → какие janus-сессии у какого userId;
//   2) logs_janus_events (type 32 / subtype 3) → значения метрик по сессиям.
// Панель свёрстана в светлых цветах страницы: в тёмной теме она
// инвертируется вместе со страницей и становится тёмной сама.
// ==========================================
const TS_STATS = (() => {
  const API = 'https://video.skyeng.ru/api/analytics/logs/elasticsearch?options=';
  const STYLE_ID = 'chmaf-ts-stats-style';

  // Описание полей: подпись, единица, тип (gauge — мгновенное значение, counter — накопительный счётчик)
  const FIELDS = {
    // skipZero: 0 = «замера не было» (RTT без трафика не считается), в статистику не берём
    'rtt': { title: 'RTT (задержка)', unit: 'мс', kind: 'gauge', good: 150, bad: 300, lowerIsBetter: true, skipZero: true },
    'jitter-local': { title: 'Джиттер (локальный)', unit: 'мс', kind: 'gauge', good: 30, bad: 60, lowerIsBetter: true, skipZero: true },
    'jitter-remote': { title: 'Джиттер (удалённый)', unit: 'мс', kind: 'gauge', good: 30, bad: 60, lowerIsBetter: true, skipZero: true },
    'lost': { title: 'Потерянные пакеты (от пользователя к серверу)', unit: 'пак.', kind: 'counter', total: 'packets-received', lossy: true },
    'lost-by-remote': { title: 'Потерянные пакеты (от сервера к пользователю)', unit: 'пак.', kind: 'counter', total: 'packets-sent', lossy: true },
    'nacks-sent': { title: 'NACK отправлено', unit: 'шт.', kind: 'counter' },
    'nacks-received': { title: 'NACK получено', unit: 'шт.', kind: 'counter' },
    'retransmissions-received': { title: 'Повторные передачи', unit: 'шт.', kind: 'counter' },
    'packets-sent': { title: 'Пакетов отправлено', unit: 'пак.', kind: 'counter' },
    'packets-received': { title: 'Пакетов получено', unit: 'пак.', kind: 'counter' },
    'bytes-sent': { title: 'Отправлено данных', unit: 'МБ', kind: 'counter', scale: 1 / 1048576 },
    'bytes-received': { title: 'Получено данных', unit: 'МБ', kind: 'counter', scale: 1 / 1048576 },
    'bytes-sent-lastsec': { title: 'Скорость отправки', unit: 'кбит/с', kind: 'gauge', scale: 8 / 1000 },
    'bytes-received-lastsec': { title: 'Скорость приёма', unit: 'кбит/с', kind: 'gauge', scale: 8 / 1000 },
    'in-link-quality': { title: 'Качество канала (вход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'out-link-quality': { title: 'Качество канала (выход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'in-media-link-quality': { title: 'Качество медиа (вход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'out-media-link-quality': { title: 'Качество медиа (выход)', unit: '%', kind: 'gauge', good: 90, bad: 70 },
    'base': { title: 'base', unit: '', kind: 'gauge' }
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
  const ERROR_RETRY_MS = 30000;

  const token = () => {
    try { return localStorage.getItem('token_global') || ''; } catch (e) { return ''; }
  };

  async function es(options) {
    const response = await fetch(API + encodeURIComponent(JSON.stringify(options)), {
      credentials: 'include',
      headers: { Authorization: 'Bearer ' + token() }
    });
    if (response.status === 401) throw new Error('нет доступа к API (обновите страницу TroubleShooter и войдите заново)');
    if (!response.ok) throw new Error(`API ответил ${response.status}`);
    return response.json();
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

  // Замеры качества (type 32) сервер хранит недолго, а журнал подключений — дольше.
  // Самую раннюю сохранившуюся запись узнаём одним лёгким запросом и кэшируем на 10 минут.
  const RETENTION_CACHE_MS = 10 * 60 * 1000;
  let oldestStatPromise = null;
  let oldestStatAt = 0;

  function loadOldestStat() {
    if (oldestStatPromise && Date.now() - oldestStatAt < RETENTION_CACHE_MS) return oldestStatPromise;
    oldestStatAt = Date.now();
    oldestStatPromise = es({
      index: 'logs_janus_events*',
      from: 0,
      size: 1,
      body: {
        query: { bool: { filter: [{ match: { type: 32 } }, { match: { subtype: 3 } }] } },
        sort: [{ '@timestamp': { order: 'asc', unmapped_type: 'boolean' } }]
      }
    }).then(result => {
      const source = result?.hits?.hits?.[0]?._source;
      return source ? timeOf(source) : null;
    }).catch(() => null);
    return oldestStatPromise;
  }

  const MAX_HITS = 10000; // больше записей Elasticsearch за один запрос не отдаёт

  async function fetchStats(sessionIds) {
    const result = await es({
      index: 'logs_janus_events*',
      from: 0,
      size: MAX_HITS,
      body: {
        query: {
          bool: {
            filter: [
              { match: { type: 32 } },
              { match: { subtype: 3 } },
              { bool: { should: sessionIds.map(id => ({ match: { session_id: id } })), minimum_should_match: 1 } }
            ]
          }
        },
        sort: [{ timestamp: { order: 'asc', unmapped_type: 'boolean' } }]
      }
    });
    return (result?.hits?.hits || []).map(hit => hit._source).filter(Boolean);
  }

  // Длинный урок не помещается в один ответ — тогда спрашиваем каждую сессию отдельно.
  // truncated: и у отдельной сессии замеров больше предела, конец урока не учтён.
  async function loadStats(sessionIds) {
    if (!sessionIds.length) return { samples: [], truncated: false };
    const all = await fetchStats(sessionIds);
    if (all.length < MAX_HITS) return { samples: all, truncated: false };

    const samples = [];
    let truncated = false;
    for (let i = 0; i < sessionIds.length; i += 4) {
      for (const part of await Promise.all(sessionIds.slice(i, i + 4).map(id => fetchStats([id])))) {
        samples.push(...part);
        if (part.length >= MAX_HITS) truncated = true;
      }
    }
    return { samples, truncated };
  }

  function loadAll() {
    const params = pageParams();
    const key = `${params.hash}|${params.from}|${params.to}`;
    if (key === cacheKey && cachePromise) return cachePromise;

    // Пауза после ошибки: запросы в ES не отправляем, пока не прошло 30 с
    if (failedAt && Date.now() - failedAt < ERROR_RETRY_MS) {
      return Promise.reject(new Error('предыдущий запрос не удался — повтор через 30 с'));
    }

    cacheKey = key;
    cachePromise = (async () => {
      const { map: users, start } = await loadUserSessions(params);
      const all = [...new Set([...users.values()].flatMap(set => [...set]))];
      const { samples, truncated } = await loadStats(all);
      failedAt = 0;
      return { users, samples, start, truncated };
    })();
    cachePromise.catch(() => { failedAt = Date.now(); cacheKey = ''; cachePromise = null; });
    return cachePromise;
  }

  // ---------- расчёты ----------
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

  // Чем меньше значение, тем лучше (RTT, джиттер); для «качества» в % — наоборот
  const lowerBetter = (meta) => meta.lowerIsBetter !== false && meta.unit !== '%';

  // Прореживание ряда для графика: сохраняем «худшие» значения, а не усредняем их
  function downsample(points, from, to, pick, maxPoints = 120) {
    if (points.length <= maxPoints) return points;
    const span = Math.max(1, to - from);
    const buckets = Array.from({ length: maxPoints }, () => []);
    for (const point of points) {
      buckets[Math.min(maxPoints - 1, Math.floor((point[0] - from) / span * maxPoints))].push(point);
    }
    return buckets.filter(bucket => bucket.length).map(bucket => {
      const values = bucket.map(point => point[1]);
      const value = pick === 'max' ? Math.max(...values)
        : pick === 'min' ? Math.min(...values)
        : values.reduce((sum, v) => sum + v, 0) / values.length;
      return [bucket[Math.floor(bucket.length / 2)][0], value];
    });
  }

  // Приросты счётчика по времени: столбики по корзинам
  function bucketSum(points, from, to, maxBuckets = 60) {
    const count = Math.max(1, Math.min(maxBuckets, points.length));
    const span = Math.max(1, to - from);
    const sums = new Array(count).fill(0);
    for (const [t, v] of points) sums[Math.min(count - 1, Math.floor((t - from) / span * count))] += v;
    return sums;
  }

  function analyse(samples, field, mediaKey) {
    const meta = FIELDS[field] || { title: field, unit: '', kind: 'gauge' };
    const scale = meta.scale || 1;

    const ofMedia = samples.filter(s => s.event && s.event.media === mediaKey);

    // Сессии считаем по всем замерам (в т. ч. нулевым), чтобы число переподключений
    // не зависело от выбранной метрики
    const firstSeen = new Map();
    for (const s of ofMedia) {
      const id = String(s.session_id);
      const t = timeOf(s);
      if (!firstSeen.has(id) || t < firstSeen.get(id)) firstSeen.set(id, t);
    }
    const sessionCount = firstSeen.size;
    // Момент переподключения = первый замер каждой следующей сессии
    const reconnects = [...firstSeen.values()].sort((a, b) => a - b).slice(1);

    const rows = ofMedia
      .filter(s => typeof s.event[field] === 'number')
      .filter(s => !(meta.skipZero && s.event[field] === 0))
      .map(s => ({ t: timeOf(s), v: s.event[field], stream: `${s.session_id}|${s.handle_id}`, ev: s.event }))
      .sort((a, b) => a.t - b.t);

    if (!rows.length) return null;

    // Разрывы: пауза между соседними замерами заметно больше обычного шага
    const steps = [];
    for (let i = 1; i < rows.length; i++) steps.push(rows[i].t - rows[i - 1].t);
    const sortedSteps = [...steps].sort((a, b) => a - b);
    const typicalStep = median(sortedSteps) || 0;
    const gapLimit = Math.max(10000, typicalStep * 3);
    const gapList = [];
    steps.forEach((step, i) => {
      if (step > gapLimit) gapList.push({ from: rows[i].t, to: rows[i + 1].t });
    });

    const base = {
      meta,
      samples: rows.length,
      sessions: sessionCount,
      reconnects,
      gaps: gapList.length,
      gapList,
      gapLimit,
      gapTime: gapList.reduce((sum, g) => sum + (g.to - g.from), 0),
      from: rows[0].t,
      to: rows[rows.length - 1].t
    };

    if (meta.kind === 'counter') {
      // Накопительный счётчик: считаем прирост внутри каждого потока, сбросы — новый отсчёт
      const last = new Map();
      const lastTotal = new Map();
      const deltas = [];
      let total = 0, episodes = 0, burst = 0, denominator = 0;

      for (const r of rows) {
        const prev = last.get(r.stream);
        const delta = prev == null ? 0 : (r.v >= prev ? r.v - prev : r.v);
        last.set(r.stream, r.v);
        deltas.push([r.t, delta * scale]);
        if (delta > 0) { total += delta; episodes++; burst = Math.max(burst, delta); }

        if (meta.total && typeof r.ev[meta.total] === 'number') {
          const pt = lastTotal.get(r.stream);
          const dt = pt == null ? 0 : (r.ev[meta.total] >= pt ? r.ev[meta.total] - pt : r.ev[meta.total]);
          lastTotal.set(r.stream, r.ev[meta.total]);
          denominator += Math.max(0, dt);
        }
      }

      return {
        ...base,
        total: total * scale,
        episodes,
        burst: burst * scale,
        share: meta.total && denominator + total > 0 ? total / (denominator + total) * 100 : null,
        series: bucketSum(deltas, base.from, base.to)
      };
    }

    const values = rows.map(r => r.v * scale).sort((a, b) => a - b);
    const avg = values.reduce((sum, v) => sum + v, 0) / values.length;
    let badShare = null;
    if (meta.bad != null) {
      const badCount = values.filter(v => meta.lowerIsBetter ? v >= meta.bad : v < meta.bad).length;
      badShare = badCount / values.length * 100;
    }

    const pick = meta.good == null ? 'avg' : lowerBetter(meta) ? 'max' : 'min';

    return {
      ...base,
      min: values[0],
      max: values[values.length - 1],
      avg,
      median: median(values),
      // «95% замеров не хуже»: для RTT это верхний хвост, для качества канала (больше — лучше) — нижний
      p95: lowerBetter(meta) ? percentile(values, 95) : percentile(values, 5),
      badShare,
      series: downsample(rows.map(r => [r.t, r.v * scale]), base.from, base.to, pick)
    };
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

  function tone(meta, value) {
    if (meta.good == null || value == null) return '';
    if (lowerBetter(meta)) return value < meta.good ? 'good' : value < meta.bad ? 'warn' : 'bad';
    return value >= meta.good ? 'good' : value >= meta.bad ? 'warn' : 'bad';
  }

  // Итоговый тон по одному потоку: для счётчиков — доля потерь, для метрик — 95-й перцентиль
  function resultTone(result) {
    if (!result) return '';
    const { meta } = result;
    if (meta.kind === 'counter') {
      if (!meta.lossy) return '';
      return result.total === 0 ? 'good' : result.share == null ? 'warn'
        : result.share < 1 ? 'good' : result.share < 3 ? 'warn' : 'bad';
    }
    return tone(meta, result.p95);
  }

  const VERDICT_TEXT = { good: 'в норме', warn: 'есть просадки', bad: 'проблемы' };

  function overallVerdict(results) {
    const tones = results.map(resultTone).filter(Boolean);
    if (!tones.length) return null;
    const worst = tones.includes('bad') ? 'bad' : tones.includes('warn') ? 'warn' : 'good';
    return { tone: worst, text: VERDICT_TEXT[worst] };
  }

  const node = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function stat(label, value, cls = '', title = '') {
    const box = node('div', `ts-an-stat ${cls}`.trim());
    if (title) box.title = title;
    box.append(node('div', 'ts-an-stat-value', value), node('div', 'ts-an-stat-label', label));
    return box;
  }

  // ---------- график ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';
  let sparkSeq = 0;

  const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) n.setAttribute(name, String(value));
    return n;
  };

  // Цвета светлой темы страницы: в тёмной они инвертируются вместе с ней
  const SPARK = { line: '#2f56b5', good: '#157347', warn: '#d97706', bad: '#c02646', grid: '#d9e1ee' };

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

  const fmtAxisClock = (t, spanMs) => new Date(t).toLocaleTimeString('ru-RU',
    spanMs < 10 * 60 * 1000 ? { hour: '2-digit', minute: '2-digit', second: '2-digit' } : { hour: '2-digit', minute: '2-digit' });

  const el = (tag, cls, style) => {
    const n = node(tag, cls);
    if (style) Object.assign(n.style, style);
    return n;
  };

  function spark(result) {
    const { meta, series, from, to } = result;
    const isCounter = meta.kind === 'counter';
    if (!series || series.length < (isCounter ? 1 : 2)) return null;

    const W = 300, H = 96, PX = 3, PY = 8;
    const span = Math.max(1, to - from);
    const x = (t) => PX + (t - from) / span * (W - 2 * PX);
    const xPct = (t) => x(t) / W * 100;
    const unit = meta.unit || '';

    // ---- шкала Y ----
    let lo = 0, hi;
    if (isCounter) {
      hi = Math.max(...series, 0) || 1;
    } else {
      const values = series.map(point => point[1]);
      lo = Math.min(...values); hi = Math.max(...values);
      if (meta.unit === '%') { lo = Math.min(lo, meta.bad ?? lo) - 5; hi = Math.max(hi, 100); }
      else { lo = 0; hi = Math.max(hi, (meta.bad ?? 0) * 1.15); }
      if (hi <= lo) hi = lo + 1;
    }
    const { ticks, step } = niceTicks(lo, hi);
    const y = (v) => H - PY - (v - lo) / (hi - lo) * (H - 2 * PY);
    const yPct = (v) => y(v) / H * 100;
    const tickDigits = step < 1 ? 1 : 0;

    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', class: 'ts-an-spark', role: 'img', 'aria-label': `График: ${meta.title}` });
    const stroke = (extra) => ({ 'vector-effect': 'non-scaling-stroke', fill: 'none', ...extra });

    // Сетка: горизонтали по делениям Y, вертикали по делениям времени
    const xTicks = Array.from({ length: 5 }, (_, i) => from + span * i / 4);
    for (const v of ticks) svg.append(svgEl('line', stroke({ x1: PX, x2: W - PX, y1: y(v), y2: y(v), stroke: '#e3e9f3', 'stroke-width': 1 })));
    for (const t of xTicks.slice(1, -1)) svg.append(svgEl('line', stroke({ x1: x(t), x2: x(t), y1: PY / 2, y2: H - PY, stroke: '#eef2f8', 'stroke-width': 1 })));

    // Разрывы данных — янтарные полосы
    for (const gap of result.gapList) {
      svg.append(svgEl('rect', { x: x(gap.from), y: 0, width: Math.max(1.5, x(gap.to) - x(gap.from)), height: H, fill: '#f59e0b', 'fill-opacity': 0.2 }));
    }

    if (isCounter) {
      const slot = (W - 2 * PX) / series.length;
      series.forEach((value, i) => {
        if (value <= 0) return;
        const h = Math.max(2, (value - lo) / (hi - lo) * (H - 2 * PY));
        svg.append(svgEl('rect', {
          x: PX + i * slot + slot * 0.15, y: H - PY - h, width: Math.max(1, slot * 0.7), height: h, rx: 1,
          fill: meta.lossy ? SPARK.bad : SPARK.line, 'fill-opacity': 0.85
        }));
      });
    } else {
      let lineColor = SPARK.line;
      if (meta.good != null) {
        const gradId = `ts-an-grad-${++sparkSeq}`;
        const grad = svgEl('linearGradient', { id: gradId, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: y(hi), y2: y(lo) });
        const off = (v) => Math.min(1, Math.max(0, (y(v) - y(hi)) / (y(lo) - y(hi))));
        const lowGood = lowerBetter(meta);
        const top = lowGood ? SPARK.bad : SPARK.good;
        const bottom = lowGood ? SPARK.good : SPARK.bad;
        const o1 = off(lowGood ? meta.bad : meta.good);
        const o2 = off(lowGood ? meta.good : meta.bad);
        for (const [offset, color] of [[0, top], [o1, top], [o1, SPARK.warn], [o2, SPARK.warn], [o2, bottom], [1, bottom]]) {
          grad.append(svgEl('stop', { offset, 'stop-color': color }));
        }
        const defs = svgEl('defs');
        defs.append(grad);
        svg.append(defs);
        lineColor = `url(#${gradId})`;

        for (const [value, color] of [[meta.good, SPARK.good], [meta.bad, SPARK.bad]]) {
          if (value > lo && value < hi) {
            svg.append(svgEl('line', stroke({ x1: PX, x2: W - PX, y1: y(value), y2: y(value), stroke: color, 'stroke-opacity': 0.6, 'stroke-width': 1, 'stroke-dasharray': '3 3' })));
          }
        }
      }

      // На разрыве данных линия прерывается, а не тянется наклонным отрезком
      const breakAfter = Math.max(result.gapLimit, span / series.length * 2.5);
      const segments = [[]];
      series.forEach((point, i) => {
        if (i && point[0] - series[i - 1][0] > breakAfter) segments.push([]);
        segments[segments.length - 1].push(point);
      });
      const pathOf = (points) => points.map(([t, v], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
      const line = segments.map(pathOf).join(' ');
      const area = segments.filter(points => points.length > 1)
        .map(points => `${pathOf(points)} L${x(points[points.length - 1][0]).toFixed(1)} ${H - PY} L${x(points[0][0]).toFixed(1)} ${H - PY} Z`)
        .join(' ');
      svg.append(
        svgEl('path', { d: area, fill: lineColor, 'fill-opacity': 0.1, stroke: 'none' }),
        svgEl('path', stroke({ d: line, stroke: lineColor, 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }))
      );
    }

    svg.append(svgEl('line', stroke({ x1: PX, x2: W - PX, y1: y(lo), y2: y(lo), stroke: SPARK.grid, 'stroke-width': 1 })));
    for (const t of result.reconnects) {
      svg.append(svgEl('line', stroke({ x1: x(t), x2: x(t), y1: 0, y2: H, stroke: SPARK.line, 'stroke-width': 1, 'stroke-dasharray': '2 3' })));
    }

    // ---- HTML-слой: подписи не искажаются растяжением SVG ----
    const plot = el('div', 'ts-an-plot');
    plot.append(svg);

    if (!isCounter && meta.good != null) {
      for (const [value, label, cls] of [[meta.good, 'норма', 'good'], [meta.bad, 'плохо', 'bad']]) {
        if (value > lo && value < hi) {
          const tag = el('span', `ts-an-thr ${cls}`, { top: `${yPct(value)}%` });
          tag.textContent = `${label} ${lowerBetter(meta) ? '<' : '≥'} ${fmt(value)}`;
          if (cls === 'bad') tag.textContent = `${label} ${lowerBetter(meta) ? '≥' : '<'} ${fmt(value)}`;
          plot.append(tag);
        }
      }
    }

    const cursor = el('div', 'ts-an-cursor');
    const dot = el('div', 'ts-an-dot');
    const tip = el('div', 'ts-an-tip');
    cursor.hidden = dot.hidden = tip.hidden = true;
    plot.append(cursor, dot, tip);

    const yAxis = el('div', 'ts-an-yaxis');
    ticks.forEach((v, i) => {
      const label = el('span', '', { top: `${yPct(v)}%` });
      label.textContent = fmt(v, tickDigits) + (i === ticks.length - 1 && unit ? ` ${unit}` : '');
      yAxis.append(label);
    });

    const xAxis = el('div', 'ts-an-xaxis');
    xTicks.forEach((t, i) => {
      const label = el('span', i === 0 ? 'is-first' : i === xTicks.length - 1 ? 'is-last' : '', { left: `${xPct(t)}%` });
      label.textContent = fmtAxisClock(t, span);
      xAxis.append(label);
    });

    // Легенда: только то, что есть на графике
    const legend = el('div', 'ts-an-legend');
    const add = (swatch, text) => { const item = el('span'); item.append(el('i', swatch), document.createTextNode(text)); legend.append(item); };
    if (isCounter) {
      add(meta.lossy ? 'sw-bar-bad' : 'sw-bar', `${meta.lossy ? 'потери' : 'прирост'} за интервал ≈ ${fmtDuration(span / series.length)}`);
    } else {
      add('sw-line', 'значение');
      if (meta.good != null) { add('sw-good', 'норма'); add('sw-bad', 'плохо'); }
    }
    if (result.gapList.length) add('sw-gap', 'разрыв данных');
    if (result.reconnects.length) add('sw-recon', 'переподключение');

    const chart = el('div', 'ts-an-chart');
    chart.append(yAxis, plot, el('div'), xAxis, legend);

    // ---- подсказка при наведении ----
    const tipDigits = meta.unit === 'МБ' ? 1 : 0;
    plot.addEventListener('mousemove', (event) => {
      const rect = plot.getBoundingClientRect();
      if (!rect.width) return;
      const fx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const t = from + Math.min(1, Math.max(0, (fx * W - PX) / (W - 2 * PX))) * span;
      const nearRecon = result.reconnects.find(r => Math.abs(xPct(r) - fx * 100) < 1.2);
      const inGap = result.gapList.find(g => t >= g.from && t <= g.to);

      let text, point = null;
      if (nearRecon != null) {
        text = `Переподключение · ${fmtClock(nearRecon)}`;
      } else if (inGap) {
        text = `Разрыв данных · ${fmtClock(inGap.from)} → ${fmtClock(inGap.to)} (${fmtDuration(inGap.to - inGap.from)})`;
      } else if (isCounter) {
        const n = series.length;
        const i = Math.min(n - 1, Math.floor((t - from) / span * n));
        const width = span / n;
        text = `${fmtClock(from + i * width)} – ${fmtClock(from + (i + 1) * width)} · +${fmt(series[i], tipDigits)} ${unit}`;
      } else {
        point = series.reduce((best, p) => Math.abs(p[0] - t) < Math.abs(best[0] - t) ? p : best, series[0]);
        const level = tone(meta, point[1]);
        text = `${fmtClock(point[0])} · ${fmt(point[1], tipDigits)} ${unit}${level ? ` · ${VERDICT_TEXT[level]}` : ''}`;
      }

      tip.textContent = text;
      tip.style.left = `${fx * 100}%`;
      tip.style.transform = fx > 0.7 ? 'translateX(-100%)' : fx < 0.3 ? 'translateX(0)' : 'translateX(-50%)';
      cursor.style.left = `${fx * 100}%`;
      cursor.hidden = tip.hidden = false;
      if (point) {
        dot.style.left = `${xPct(point[0])}%`;
        dot.style.top = `${yPct(point[1])}%`;
        dot.hidden = false;
      } else {
        dot.hidden = true;
      }
    });
    plot.addEventListener('mouseleave', () => { cursor.hidden = dot.hidden = tip.hidden = true; });

    return chart;
  }

  // «Как читать»: раскрывающаяся справка под панелью. Состояние помним между перерисовками.
  let helpOpen = false;

  function helpBlock(field, meta) {
    const details = node('details', 'ts-an-help');
    details.open = helpOpen;
    details.addEventListener('toggle', () => { helpOpen = details.open; });
    details.append(node('summary', '', 'Как читать эту статистику'));

    const list = node('ul');
    const item = (term, text) => { const li = node('li'); li.append(node('b', '', `${term} `), document.createTextNode(text)); list.append(li); };

    if (meta.kind === 'counter') {
      if (field === 'lost') item('Что это.', 'Пакеты, которые не дошли от пользователя до сервера. Если их много, у собеседника рвётся картинка или звук этого человека.');
      else if (field === 'lost-by-remote') item('Что это.', 'Пакеты, которые сервер отправил пользователю, но тот не подтвердил получение. Если их много, рвётся то, что человек видит и слышит сам.');
      item('Всего за урок.', 'На сколько вырос счётчик за период.');
      item('Эпизодов.', 'Сколько раз значение увеличивалось, то есть сколько было отдельных всплесков.');
      item('Макс. за раз.', 'Самый крупный всплеск между двумя соседними замерами.');
      if (meta.lossy) item('Доля потерь.', 'Потерянные / (принятые или отправленные + потерянные). До 1 % — норма, 1–3 % — заметно, больше 3 % — качество страдает.');
      item('Столбики.', 'Прирост за интервал, высота — относительно самого крупного всплеска. Ось Y — пакеты за интервал.');
    } else {
      item('Медиана.', 'Типичное значение: половина замеров лучше, половина хуже. Устойчива к редким выбросам.');
      item('Среднее.', 'Чувствительно к выбросам: одна яркая «вспышка» заметно его сдвигает.');
      item('95%.', lowerBetter(meta)
        ? '95 % замеров не хуже этого значения, то есть почти «худший случай» без единичных выбросов.'
        : '95 % замеров не опускались ниже этого значения. Для качества канала это нижняя граница.');
      item('Линия.', 'Зелёная — норма, оранжевая — внимание, красная — плохо. Пунктиры — пороги.');
      if (field === 'rtt') item('Пустоты в RTT.', 'Задержка без трафика не считается, поэтому значения есть, только когда сервер отправляет данные пользователю.');
    }
    item('Янтарная полоса.', 'Разрыв: между замерами пауза заметно больше обычной (от 10 секунд). Связь пропадала, вкладка «засыпала» или сеть отваливалась.');
    item('Пунктирная вертикаль.', 'Переподключение: началась новая сессия Janus.');
    item('Курсор.', 'Наведите мышь на график: покажет точное время и значение, а над разрывом и переподключением — их время.');
    item('Вердикт.', meta.kind === 'counter' ? 'Считается по доле потерь.' : 'Считается по значению 95%.');
    details.append(list);
    return details;
  }

  // Строка «подпись + чипы» (разрывы, переподключения)
  function chipRow(caption, chips) {
    const row = node('div', 'ts-an-chiprow');
    row.append(node('span', 'ts-an-caption', caption));
    for (const chip of chips) row.append(chip);
    return row;
  }

  function renderMedia(column, label, result) {
    column.append(node('div', 'ts-an-media', label));
    if (!result) {
      column.append(node('div', 'ts-an-empty', 'нет данных'));
      return;
    }

    const { meta } = result;
    const unit = meta.unit ? ` ${meta.unit}` : '';
    const grid = node('div', 'ts-an-grid');
    const digits = meta.unit === 'МБ' ? 1 : 0;

    if (meta.kind === 'counter') {
      grid.append(
        stat('всего за урок', fmt(result.total, digits) + unit, `${meta.lossy ? resultTone(result) : ''} is-key`),
        stat('эпизодов', fmt(result.episodes), '', 'Сколько раз значение увеличивалось'),
        stat('макс. за раз', fmt(result.burst, digits) + unit)
      );
      if (result.share != null) {
        const share = result.share;
        grid.append(stat('доля потерь', `${fmt(share, share < 1 ? 2 : 1)} %`, share < 1 ? 'good' : share < 3 ? 'warn' : 'bad',
          'Потерянные / (полученные или отправленные + потерянные)'));
      }
    } else {
      grid.append(
        stat('медиана', fmt(result.median) + unit, `${tone(meta, result.median)} is-key`, 'Типичное значение: половина замеров не хуже'),
        stat('среднее', fmt(result.avg) + unit, tone(meta, result.avg)),
        stat('95%', fmt(result.p95) + unit, `${tone(meta, result.p95)} is-key`, '95% замеров не хуже этого значения'),
        stat('мин', fmt(result.min) + unit, tone(meta, result.min)),
        stat('макс', fmt(result.max) + unit, tone(meta, result.max))
      );
    }
    column.append(grid);

    const chart = spark(result);
    if (chart) column.append(chart);

    const facts = node('div', 'ts-an-facts');
    facts.append(node('span', '', `замеров: ${fmt(result.samples)}`));
    facts.append(node('span', result.gaps ? 'is-warn' : '',
      result.gaps ? `разрывов: ${result.gaps} (${fmtDuration(result.gapTime)} без данных)` : 'разрывов нет'));
    if (result.sessions > 1) facts.append(node('span', 'is-info', `переподключений: ${result.sessions - 1}`));
    if (result.badShare != null && result.badShare > 0) {
      facts.append(node('span', result.badShare > 20 ? 'is-bad' : 'is-warn',
        `плохих значений: ${fmt(result.badShare, 1)} %`));
    }
    column.append(facts);

    // Когда именно: самые долгие разрывы и моменты переподключений
    if (result.gapList.length) {
      const longest = [...result.gapList].sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, 3).sort((a, b) => a.from - b.from);
      const chips = longest.map(gap => node('span', 'is-warn', `${fmtClock(gap.from)} → ${fmtClock(gap.to)} · ${fmtDuration(gap.to - gap.from)}`));
      if (result.gapList.length > longest.length) chips.push(node('span', 'is-more', `и ещё ${result.gapList.length - longest.length}`));
      column.append(chipRow('Разрывы', chips));
    }
    if (result.reconnects.length) {
      const shown = result.reconnects.slice(0, 4).map(t => node('span', 'is-info', fmtClock(t)));
      if (result.reconnects.length > shown.length) shown.push(node('span', 'is-more', `и ещё ${result.reconnects.length - shown.length}`));
      column.append(chipRow('Переподключения', shown));
    }
  }

  async function update(chart) {
    const panel = chart.querySelector('.ts-an');
    const fieldInput = [...chart.querySelectorAll('input')].find(i => /fields/i.test(i.closest('mat-form-field')?.textContent || ''));
    const userInput = [...chart.querySelectorAll('input')].find(i => /пользовател/i.test(i.closest('mat-form-field')?.textContent || ''));
    const field = (fieldInput?.value || '').trim();
    // Бейдж роли больше не дописывается в value. Regex оставлен как страховка
    // (старая вкладка, ручной ввод с помехами) — берём из значения только номер
    const userId = ((userInput?.value || '').match(/\d{5,}/) || [''])[0];

    const state = `${field}|${userId}|${location.search}`;
    // После ошибки ждём паузу: иначе панель каждую секунду мигала бы загрузкой
    const retry = Number(panel.dataset.retryAt) || 0;
    if (panel.dataset.state === state && !(retry && Date.now() >= retry)) return;
    panel.dataset.state = state;
    delete panel.dataset.retryAt;

    if (!field || !FIELDS[field] && !/^[a-z-]+$/.test(field)) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.replaceChildren(node('div', 'ts-an-loading', 'Считаю аналитику…'));

    try {
      const { users, samples, start, truncated } = await loadAll();
      if (panel.dataset.state !== state) return; // пока грузили, выбрали другое

      const sessions = users.get(userId);
      const own = sessions ? samples.filter(s => sessions.has(String(s.session_id))) : [];

      // Замеров нет — объясняем почему, а не просто «нет данных»
      let emptyNote = null;
      if (!own.length) {
        emptyNote = { text: sessions ? 'Для этого пользователя замеров нет.' : 'Не нашёл сессий этого пользователя в уроке.', tone: '' };
        if (sessions) {
          const oldest = await loadOldestStat();
          if (panel.dataset.state !== state) return;
          const when = (t) => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
          if (oldest && start && start < oldest) {
            const days = Math.round((Date.now() - oldest) / 86400000);
            emptyNote = {
              tone: 'expired',
              text: `Замеры качества по этому уроку уже удалены: сервер хранит их около ${days} дн. (самая старая запись — ${when(oldest)}), а урок начался ${when(start)}. RTT и потери по нему больше недоступны. Журнал подключений при этом сохранён — вкладки «Логи» и «Ошибки» работают.`
            };
          } else if (!samples.length) {
            emptyNote = { tone: 'expired', text: 'В журнале Janus нет замеров качества ни по одной сессии этого урока (их могли не записывать).' };
          } else {
            emptyNote.text = 'Для этого пользователя замеров нет, хотя у других участников урока они есть.';
          }
        }
      }
      const meta = FIELDS[field] || { title: field, unit: '', kind: 'gauge' };

      const results = own.length ? MEDIA.map(media => analyse(own, field, media.key)) : [];
      const verdict = overallVerdict(results);

      const head = node('div', 'ts-an-head');
      head.append(node('span', 'ts-an-title', meta.title));
      if (verdict) head.append(node('span', `ts-an-verdict ${verdict.tone}`, verdict.text));
      if (meta.good != null) {
        const hint = meta.lowerIsBetter === false || meta.unit === '%'
          ? `норма ≥ ${meta.good}${meta.unit === '%' ? '%' : ''}`
          : `норма < ${meta.good} ${meta.unit}, плохо ≥ ${meta.bad} ${meta.unit}`;
        head.append(node('span', 'ts-an-hint', hint));
      }

      const body = node('div', 'ts-an-body');
      if (!own.length) {
        body.append(node('div', `ts-an-empty ${emptyNote.tone}`.trim(), emptyNote.text));
      } else {
        MEDIA.forEach((media, index) => {
          const col = node('div', `ts-an-col ts-an-${media.key}`);
          renderMedia(col, media.label, results[index]);
          body.append(col);
        });
      }
      const note = truncated ? [node('div', 'ts-an-empty expired', 'Замеров слишком много: учтены первые 10 000 на каждое подключение, конец урока мог не попасть.')] : [];
      panel.replaceChildren(head, ...note, body, helpBlock(field, meta));
    } catch (error) {
      if (panel.dataset.state !== state) return;
      panel.replaceChildren(node('div', 'ts-an-error', `Аналитика недоступна: ${error.message}. Повтор через 30 с.`));
      panel.dataset.retryAt = String(Date.now() + ERROR_RETRY_MS);
    }
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    // Светлые цвета страницы: в тёмной теме инвертируются вместе с ней
    style.textContent = `
      .ts-an { margin: 6px 0 14px; padding: 12px 14px; background: #ffffff; border: 1px solid #d9e1ee;
        border-radius: 12px; box-shadow: 0 1px 3px rgba(15, 23, 42, .06); font: 13px/1.45 "Inter", -apple-system, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; }
      .ts-an[hidden], .ts-field-hint[hidden] { display: none; }
      .ts-an-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
      .ts-an-title { font-weight: 700; font-size: 14px; color: #0f172a; }
      .ts-an-hint { color: #475569; font-size: 12.5px; font-weight: 500; }
      .ts-an-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; }
      .ts-an-col { padding: 10px 12px; border: 1px solid #e5eaf2; border-left: 3px solid #d6337a; border-radius: 10px; background: #fbfcfe; }
      .ts-an-audio { border-left-color: #0ea5c6; }
      .ts-an-media { margin-bottom: 8px; color: #1e293b; font-size: 11.5px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
      .ts-an-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(76px, 1fr)); gap: 6px; }
      .ts-an-stat { padding: 7px 8px; background: #f1f5fb; border-radius: 8px; text-align: center; }
      .ts-an-stat-value { font-size: 15px; font-weight: 800; color: #0f172a; white-space: nowrap; font-variant-numeric: tabular-nums; }
      .ts-an-stat-label { margin-top: 2px; color: #334155; font-size: 12px; font-weight: 500; }
      .ts-an-stat.good { background: #e8f7ee; } .ts-an-stat.good .ts-an-stat-value { color: #157347; }
      .ts-an-stat.warn { background: #fff4e0; } .ts-an-stat.warn .ts-an-stat-value { color: #b45309; }
      .ts-an-stat.bad  { background: #fdecef; } .ts-an-stat.bad  .ts-an-stat-value { color: #c02646; }
      .ts-an-facts { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
      .ts-an-facts span { padding: 2px 8px; background: #eef2f8; border-radius: 999px; color: #1e293b; font-size: 12px; font-weight: 600; }
      .ts-an-facts .is-warn { background: #fff4e0; color: #b45309; }
      .ts-an-facts .is-bad { background: #fdecef; color: #c02646; }
      .ts-an-facts .is-info { background: #e8efff; color: #2f56b5; }
      .ts-an-empty, .ts-an-loading { color: #334155; font-size: 13px; font-weight: 500; }
      .ts-an-error { color: #c02646; font-size: 12.5px; }

      .ts-an-empty.expired { grid-column: 1 / -1; padding: 10px 12px; background: #fff4e0; border: 1px solid #f1d6a0; border-radius: 10px; color: #7a4a05; font-weight: 500; line-height: 1.5; }
      .ts-an-verdict { padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; }
      .ts-an-verdict.good { background: #e8f7ee; color: #157347; }
      .ts-an-verdict.warn { background: #fff4e0; color: #b45309; }
      .ts-an-verdict.bad { background: #fdecef; color: #c02646; }
      .ts-an-stat.is-key { box-shadow: inset 0 0 0 1px rgba(47, 86, 181, .28); }
      .ts-an-chart { display: grid; grid-template-columns: 52px minmax(0, 1fr); column-gap: 6px; margin-top: 10px; }
      .ts-an-plot { position: relative; height: 96px; border-radius: 8px; background: #f6f8fc; cursor: crosshair; }
      .ts-an-spark { display: block; width: 100%; height: 100%; overflow: hidden; border-radius: 8px; }
      .ts-an-yaxis { position: relative; height: 96px; }
      .ts-an-yaxis span { position: absolute; right: 0; transform: translateY(-50%); color: #475569; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .ts-an-xaxis { position: relative; height: 16px; margin-top: 3px; }
      .ts-an-xaxis span { position: absolute; transform: translateX(-50%); color: #475569; font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .ts-an-xaxis span.is-first { transform: none; }
      .ts-an-xaxis span.is-last { transform: translateX(-100%); }
      .ts-an-thr { position: absolute; right: 4px; transform: translateY(-100%); padding: 0 5px; border-radius: 4px; background: rgba(255, 255, 255, .85); font-size: 10.5px; font-weight: 700; pointer-events: none; }
      .ts-an-thr.good { color: #157347; }
      .ts-an-thr.bad { color: #c02646; }
      .ts-an-cursor { position: absolute; top: 0; bottom: 0; width: 0; border-left: 1px solid rgba(15, 23, 42, .35); pointer-events: none; }
      .ts-an-dot { position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; background: #fff; border: 2px solid #2f56b5; pointer-events: none; }
      .ts-an-tip { position: absolute; top: 4px; z-index: 2; max-width: 92%; padding: 4px 8px; border-radius: 8px; background: #fff; border: 1px solid #cdd6e6; box-shadow: 0 4px 14px rgba(15, 23, 42, .18); color: #0f172a; font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none; font-variant-numeric: tabular-nums; }
      .ts-an-cursor[hidden], .ts-an-dot[hidden], .ts-an-tip[hidden] { display: none; }
      .ts-an-legend { grid-column: 2; display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 5px; color: #475569; font-size: 11px; font-weight: 500; }
      .ts-an-legend span { display: inline-flex; align-items: center; gap: 5px; }
      .ts-an-legend i { display: inline-block; width: 14px; height: 0; border-top: 2px solid #2f56b5; }
      .ts-an-legend i.sw-line { border-top: 2px solid #157347; }
      .ts-an-legend i.sw-good { border-top: 1px dashed #157347; }
      .ts-an-legend i.sw-bad { border-top: 1px dashed #c02646; }
      .ts-an-legend i.sw-recon { border-top: 1px dotted #2f56b5; }
      .ts-an-legend i.sw-gap, .ts-an-legend i.sw-bar, .ts-an-legend i.sw-bar-bad { width: 10px; height: 9px; border: 0; border-radius: 2px; }
      .ts-an-legend i.sw-gap { background: rgba(245, 158, 11, .35); }
      .ts-an-legend i.sw-bar { background: #2f56b5; }
      .ts-an-legend i.sw-bar-bad { background: #c02646; }
      .ts-an-help { margin-top: 12px; padding: 8px 12px; border: 1px solid #e5eaf2; border-radius: 10px; background: #fbfcfe; color: #1e293b; font-size: 12.5px; }
      .ts-an-help summary { cursor: pointer; font-weight: 700; color: #2f56b5; }
      .ts-an-help ul { margin: 8px 0 2px; padding-left: 18px; line-height: 1.5; }
      .ts-an-help li + li { margin-top: 3px; }
      .ts-an-axis { display: flex; justify-content: space-between; margin-top: 3px; color: #475569; font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .ts-an-chiprow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
      .ts-an-caption { color: #475569; font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
      .ts-an-chiprow span:not(.ts-an-caption) { padding: 2px 8px; background: #eef2f8; border-radius: 999px; color: #1e293b; font-size: 12px; font-weight: 600; font-variant-numeric: tabular-nums; }
      .ts-an-chiprow .is-warn { background: #fff4e0; color: #b45309; }
      .ts-an-chiprow .is-info { background: #e8efff; color: #2f56b5; }
      .ts-an-chiprow .is-more { background: transparent; color: #475569; padding-left: 0; }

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

  function attach(chart) {
    if (chart.querySelector('.ts-an')) return;
    const container = chart.querySelector('.charts-container');
    if (!container) return;
    const panel = node('div', 'ts-an');
    panel.hidden = true;
    container.prepend(panel);
  }

  function tick() {
    const charts = document.querySelectorAll('app-charts');
    if (!charts.length) return;
    injectStyle();
    charts.forEach(chart => {
      wrapHint(chart);
      attach(chart);
      if (chart.querySelector('.ts-an')) update(chart);
    });
  }

  return {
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
