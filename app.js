/* LAPP·COUNT — логика отсчёта, календаря, дневника и синхронизации */
(function () {
  'use strict';

  const DAY_MS = 86400000;
  const STORAGE = { journal: 'lapp-journal-v1', sync: 'lapp-sync-v1', theme: 'lapp-theme' };
  const KICK_DAYS = [2, 4, 6]; // вт, чт, сб
  const SHORT_MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const WEEKDAYS_FULL = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
  const MOODS = { 1: '😮‍💨', 2: '😔', 3: '😐', 4: '🙂', 5: '🔥' };
  const MOOD_LABELS = { 1: 'Пусто', 2: 'Так себе', 3: 'Норм', 4: 'Хорошо', 5: 'Огонь' };
  const OFFS_DATA = {
    label: 'Межсезонье · старт 1 ноября',
    name: 'Межсезонье',
    desc: 'Большой отсчёт этого сезона завершён. Новый стартует 1 ноября — и снова начнёт таять зима.',
    short: 'Межсезонье'
  };

  // Набережные Челны, Татарстан: широта/долгота и часовой пояс UTC+3 (без перевода часов)
  const SUN = { lat: 55.7436, lon: 52.3958, tzOffsetMin: 180, place: 'Набережные Челны' };
  // Время начала тренировки по кикбоксу (вт/чт/сб), от него считаем, светло ли идти
  const KICKBOX_TIME = { h: 18, m: 0 };
  const KICKBOX_LIGHT_MARGIN = 20; // минут света до заката, чтобы тренировка считалась «в свет»

  // end — день после окончания фазы (не включается)
  const PHASES = [
    { id: 'pre', num: '01', name: 'Предновогодняя', label: '1 ноя — 31 дек', start: [10, 1], end: [0, 1],
      desc: 'Первая часть пути: ноябрь и декабрь. Предновогодняя суета, длинные вечера и отсчёт, который только начинается.' },
    { id: 'post', num: '02', name: 'Посленовогодняя', label: '1 янв — 14 фев', start: [0, 1], end: [1, 15],
      desc: 'Праздники позади, впереди третья четверть. Зима ещё держится, но её заряд уже тает на глазах.' },
    { id: 'spring', num: '03', name: 'Весенняя', label: '15 фев — 31 мар', start: [1, 15], end: [3, 1],
      desc: 'Февральская развилка: холода отступают, а каникулы становятся всё ближе. Держись — зима на финишной прямой.' },
    { id: 'finish', num: '04', name: 'Финишная прямая', label: '1 апр — 31 мая', start: [3, 1], end: [5, 1],
      desc: 'Весенние каникулы до 4 апреля, майские выходные и финишная прямая. Летние каникулы начнутся 27 мая — а там и до 1 июня рукой подать.' }
  ];

  // end — последний день включительно
  const VACATIONS = [
    { id: 'winter', name: 'Зимние каникулы', icon: '❄️', kind: 'vacation', start: [11, 31], end: [0, 10], display: '31 декабря — 10 января', listLabel: '31 дек — 10 янв' },
    { id: 'feb', name: 'Отдых 22–23 февраля', icon: '🛡️', kind: 'rest', start: [1, 22], end: [1, 23], display: '22–23 февраля', listLabel: '22–23 фев' },
    { id: 'mar', name: 'Отдых 6–8 марта', icon: '🌷', kind: 'rest', start: [2, 6], end: [2, 8], display: '6–8 марта', listLabel: '6–8 мар' },
    { id: 'spring', name: 'Весенние каникулы', icon: '☀️', kind: 'vacation', start: [2, 27], end: [3, 4], display: '27 марта — 4 апреля', listLabel: '27 мар — 4 апр' },
    { id: 'may1', name: 'Отдых 1–3 мая', icon: '🎉', kind: 'rest', start: [4, 1], end: [4, 3], display: '1–3 мая', listLabel: '1–3 мая' },
    { id: 'may2', name: 'Отдых 8–10 мая', icon: '🎆', kind: 'rest', start: [4, 8], end: [4, 10], display: '8–10 мая', listLabel: '8–10 мая' },
    { id: 'summer', name: 'Летние каникулы', icon: '🏖️', kind: 'vacation', start: [4, 27], end: [4, 31], display: 'с 27 мая', listLabel: 'с 27 мая' }
  ];

  function pad2(n) { return String(n).padStart(2, '0'); }
  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function isoDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseIso(s) { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function dayDiff(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS); }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function plural(n, one, few, many) {
    const a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }
  function daysWord(n) { return plural(n, 'день', 'дня', 'дней'); }
  function daysShort(n) { return n + ' дн.'; }
  function formatDayShort(d) { return d.getDate() + ' ' + SHORT_MONTHS[d.getMonth()]; }
  function formatDayMonth(d) { return d.getDate() + ' ' + SHORT_MONTHS[d.getMonth()]; }
  function formatFull(d) {
    return WEEKDAYS_FULL[(d.getDay() + 6) % 7] + ', ' + d.getDate() + ' ' + MONTHS_GEN[d.getMonth()] + ' ' + d.getFullYear();
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Дата из спецификации [месяц, день] относительно года лета Y (ноябрь–декабрь = Y-1, остальное = Y)
  function cycleDate(spec, Y) {
    return new Date(spec[0] >= 10 ? Y - 1 : Y, spec[0], spec[1]);
  }

  function getSeasonYear(now) {
    return now.getMonth() >= 5 ? now.getFullYear() + 1 : now.getFullYear();
  }

  function getDayInfo(date) {
    const m = date.getMonth(), d = date.getDate(), dow = date.getDay();
    const kickbox = KICK_DAYS.indexOf(dow) !== -1;
    let type = 'study', label = 'Учёба 6/1', short = 'Учёба', vacId = null, restName = '';
    if ((m === 11 && d === 31) || (m === 0 && d <= 10)) {
      type = 'vacation'; label = 'Зимние каникулы'; short = 'Каникулы'; vacId = 'winter'; restName = 'Зимние каникулы';
    } else if (m === 1 && (d === 22 || d === 23)) {
      type = 'rest'; label = 'Отдых · 22–23 февраля'; short = 'Отдых'; vacId = 'feb'; restName = '22–23 февраля';
    } else if (m === 2 && d >= 6 && d <= 8) {
      type = 'rest'; label = 'Отдых · 6–8 марта'; short = 'Отдых'; vacId = 'mar'; restName = '6–8 марта';
    } else if ((m === 2 && d >= 27) || (m === 3 && d <= 4)) {
      type = 'vacation'; label = 'Весенние каникулы'; short = 'Каникулы'; vacId = 'spring'; restName = '27 марта — 4 апреля';
    } else if (m === 4 && d >= 1 && d <= 3) {
      type = 'rest'; label = 'Отдых · 1–3 мая'; short = 'Отдых'; vacId = 'may1'; restName = '1–3 мая';
    } else if (m === 4 && d >= 8 && d <= 10) {
      type = 'rest'; label = 'Отдых · 8–10 мая'; short = 'Отдых'; vacId = 'may2'; restName = '8–10 мая';
    } else if (m === 4 && d >= 27) {
      type = 'vacation'; label = 'Летние каникулы'; short = 'Каникулы'; vacId = 'summer'; restName = 'с 27 мая';
    } else if (dow === 0) {
      type = 'weekend'; label = 'Выходной'; short = 'Выходной';
    }
    return { type, label, short, vacId, restName, kickbox, dow };
  }

  function buildPhases(Y) {
    return PHASES.map(function (p) {
      const start = cycleDate(p.start, Y);
      const endExclusive = cycleDate(p.end, Y);
      return {
        id: p.id, num: p.num, name: p.name, label: p.label, desc: p.desc,
        start: start, endExclusive: endExclusive,
        totalDays: dayDiff(start, endExclusive)
      };
    });
  }

  function buildVacationWindows(Y) {
    return VACATIONS.map(function (v) {
      const start = cycleDate(v.start, Y);
      const end = cycleDate(v.end, Y);
      return {
        id: v.id, name: v.name, icon: v.icon, kind: v.kind, display: v.display, listLabel: v.listLabel,
        start: start, end: end, totalDays: dayDiff(start, end) + 1
      };
    });
  }

  function getState(now) {
    const Y = getSeasonYear(now);
    const today = startOfDay(now);
    const summerStart = new Date(Y, 5, 1);
    const countdownStart = new Date(Y - 1, 10, 1);
    const phases = buildPhases(Y);
    const activeIndex = phases.findIndex(function (p) { return now >= p.start && now < p.endExclusive; });
    const activePhase = activeIndex >= 0 ? phases[activeIndex] : null;
    const winterStart = countdownStart;
    const winterEnd = new Date(Y, 3, 1);
    const beforeStart = now < countdownStart;
    const afterSummer = now >= summerStart;
    const totalProgress = clamp01((now - countdownStart) / (summerStart - countdownStart));
    const winterProgress = clamp01((now - winterStart) / (winterEnd - winterStart));
    let phaseProgress = 0;
    if (activePhase) phaseProgress = clamp01((now - activePhase.start) / (activePhase.endExclusive - activePhase.start));
    else if (afterSummer) phaseProgress = 1;
    return {
      Y: Y, today: today, todayKey: isoDate(today), summerStart: summerStart, countdownStart: countdownStart,
      winterStart: winterStart, winterEnd: winterEnd, phases: phases, activeIndex: activeIndex, activePhase: activePhase,
      isOffseason: activeIndex < 0, beforeStart: beforeStart, afterSummer: afterSummer,
      totalProgress: totalProgress, winterProgress: winterProgress, phaseProgress: phaseProgress,
      daysLeft: Math.max(0, dayDiff(today, summerStart)),
      winterDaysLeft: Math.max(0, dayDiff(today, winterEnd)),
      phaseDaysLeft: activePhase ? Math.max(0, dayDiff(today, activePhase.endExclusive)) : 0,
      startDaysLeft: Math.max(0, dayDiff(today, countdownStart)),
      vacations: buildVacationWindows(Y)
    };
  }

  function getCycleMonths(Y) {
    const res = [];
    for (let m = 10; m <= 11; m++) res.push({ y: Y - 1, m: m });
    for (let m = 0; m <= 4; m++) res.push({ y: Y, m: m });
    return res;
  }

  function getNextKickbox(today, count) {
    const out = [];
    for (let i = 0; i < 30 && out.length < count; i++) {
      const d = addDays(today, i);
      if (KICK_DAYS.indexOf(d.getDay()) !== -1) out.push({ date: d, offset: i });
    }
    return out;
  }

  function getNextVacation(vacations, today) {
    let active = null, next = null;
    vacations.forEach(function (w) {
      if (today >= w.start && today <= w.end) active = w;
      else if (w.start > today && (!next || w.start < next.start)) next = w;
    });
    return { active: active, next: next, target: active || next };
  }

  // ---------- солнце над Набережными Челнами ----------
  const RAD = Math.PI / 180;
  const J1970 = 2440588, J2000 = 2451545, OBLIQUITY = RAD * 23.4397;

  function sunFromJulian(j) { return new Date((j + 0.5 - J1970) * 86400000); }

  // Восход/закат для календарного дня (y, m, d) по времени Челнов.
  // Формулы в духе SunCalc (Astronomical Algorithms), точность ~1–2 минуты.
  function getSunTimes(y, m, d) {
    const noonUtc = new Date(Date.UTC(y, m, d, 12 - SUN.tzOffsetMin / 60, 0, 0)); // 09:00 UTC = полдень в Челнах
    const lw = -SUN.lon * RAD, phi = SUN.lat * RAD;
    const days = noonUtc.valueOf() / 86400000 - 0.5 + J1970 - J2000;
    const n = Math.round(days - 0.0009 - lw / (2 * Math.PI));
    const ds = 0.0009 + lw / (2 * Math.PI) + n;
    const M = RAD * (357.5291 + 0.98560028 * ds);
    const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const L = M + C + RAD * 102.9372 + Math.PI;
    const dec = Math.asin(Math.sin(OBLIQUITY) * Math.sin(L));
    const Jnoon = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    const cosH = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    const H = Math.acos(Math.max(-1, Math.min(1, cosH)));
    const dsSet = 0.0009 + (H + lw) / (2 * Math.PI) + n;
    const Jset = J2000 + dsSet + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    const Jrise = Jnoon - (Jset - Jnoon);
    return { sunrise: sunFromJulian(Jrise), sunset: sunFromJulian(Jset), noon: sunFromJulian(Jnoon), lengthMs: (Jset - Jrise) * 86400000 };
  }

  const sunCache = {};
  function getDaylight(y, m, d) {
    const nd = new Date(Date.UTC(y, m, d));
    const key = nd.getUTCFullYear() + '-' + pad2(nd.getUTCMonth() + 1) + '-' + pad2(nd.getUTCDate());
    if (!sunCache[key]) sunCache[key] = getSunTimes(nd.getUTCFullYear(), nd.getUTCMonth(), nd.getUTCDate());
    return sunCache[key];
  }
  function chelnyParts(now) {
    const c = new Date(now.getTime() + SUN.tzOffsetMin * 60000);
    return { y: c.getUTCFullYear(), m: c.getUTCMonth(), d: c.getUTCDate() };
  }
  function fmtClock(ts) {
    const c = new Date(ts + SUN.tzOffsetMin * 60000);
    return pad2(c.getUTCHours()) + ':' + pad2(c.getUTCMinutes());
  }
  function fmtDur(totalMin) {
    totalMin = Math.max(0, Math.round(totalMin));
    const h = Math.floor(totalMin / 60), m = totalMin % 60;
    return h > 0 ? h + ' ч ' + m + ' мин' : m + ' мин';
  }
  function fmtGainMin(min) {
    const sign = min > 0 ? '+' : min < 0 ? '−' : '';
    const a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
    return sign + (h > 0 ? h + ' ч ' + m + ' мин' : m + ' мин');
  }
  function kickboxTrainingTs(y, m, d) {
    return Date.UTC(y, m, d, KICKBOX_TIME.h, KICKBOX_TIME.m) - SUN.tzOffsetMin * 60000;
  }
  function isLightAtKickbox(y, m, d) {
    return kickboxTrainingTs(y, m, d) <= getDaylight(y, m, d).sunset.getTime() - KICKBOX_LIGHT_MARGIN * 60000;
  }
  function findFirstLightKickbox(y, m, d) {
    for (let i = 0; i < 400; i++) {
      const nd = new Date(Date.UTC(y, m, d + i));
      const ny = nd.getUTCFullYear(), nm = nd.getUTCMonth(), ndd = nd.getUTCDate();
      if (KICK_DAYS.indexOf(nd.getUTCDay()) === -1) continue;
      if (isLightAtKickbox(ny, nm, ndd)) return { y: ny, m: nm, d: ndd, offset: i };
    }
    return null;
  }
  function shortDateParts(y, m, d) {
    const dow = new Date(Date.UTC(y, m, d)).getUTCDay();
    return WEEKDAYS_SHORT[(dow + 6) % 7].toLowerCase() + ', ' + d + ' ' + SHORT_MONTHS[m];
  }

  function getDaylightState(now) {
    const cp = chelnyParts(now);
    const today = getDaylight(cp.y, cp.m, cp.d);
    const yesterday = getDaylight(cp.y, cp.m, cp.d - 1);
    const tomorrow = getDaylight(cp.y, cp.m, cp.d + 1);
    const sunrise = today.sunrise.getTime(), sunset = today.sunset.getTime(), nowMs = now.getTime();
    let phase, pct, remainMin;
    if (nowMs < sunrise) {
      phase = 'dawn'; pct = 0; remainMin = Math.max(1, Math.ceil((sunrise - nowMs) / 60000));
    } else if (nowMs < sunset) {
      phase = 'day'; pct = (nowMs - sunrise) / (sunset - sunrise); remainMin = Math.max(1, Math.ceil((sunset - nowMs) / 60000));
    } else {
      phase = 'night'; pct = 1; remainMin = Math.max(1, Math.ceil((tomorrow.sunrise.getTime() - nowMs) / 60000));
    }

    const deltaMin = Math.round((today.lengthMs - yesterday.lengthMs) / 60000) || 0;
    const md = (cp.m + 1) * 100 + cp.d;
    const afterDec21 = md >= 1221 || md <= 621; // день растёт от 21 декабря до 21 июня
    let growth;
    if (afterDec21) {
      const solYear = md >= 1221 ? cp.y : cp.y - 1;
      const solstice = getDaylight(solYear, 11, 21);
      const gainMin = Math.max(0, Math.round((today.lengthMs - solstice.lengthMs) / 60000));
      const note = deltaMin > 0 ? 'день растёт · +' + deltaMin + ' мин в день' : gainMin === 0 ? 'солнцестояние — дальше день растёт' : 'день растёт';
      growth = { label: 'Прибыло с 21 декабря', value: fmtGainMin(gainMin), note: note };
    } else {
      const daysToSolstice = Math.max(0, Math.round((Date.UTC(cp.y, 11, 21) - Date.UTC(cp.y, cp.m, cp.d)) / 86400000));
      growth = { label: 'До зимнего солнцестояния', value: daysToSolstice + ' ' + daysWord(daysToSolstice), note: deltaMin < 0 ? 'день убывает · −' + Math.abs(deltaMin) + ' мин в день' : 'день убывает' };
    }
    const juneYear = (cp.m > 5 || (cp.m === 5 && cp.d > 21)) ? cp.y + 1 : cp.y;
    const toSummerSolstice = Math.max(0, Math.round((Date.UTC(juneYear, 5, 21) - Date.UTC(cp.y, cp.m, cp.d)) / 86400000));

    const dow = new Date(Date.UTC(cp.y, cp.m, cp.d)).getUTCDay();
    const kickToday = KICK_DAYS.indexOf(dow) !== -1;
    const first = findFirstLightKickbox(cp.y, cp.m, cp.d);
    const kick = {
      today: kickToday,
      todayLight: kickToday ? isLightAtKickbox(cp.y, cp.m, cp.d) : null,
      first: first,
      firstSunset: first ? getDaylight(first.y, first.m, first.d).sunset.getTime() : null
    };

    return {
      cp: cp, today: today, sunrise: sunrise, sunset: sunset, phase: phase, pct: pct, remainMin: remainMin,
      deltaMin: deltaMin, growth: growth, toSummerSolstice: toSummerSolstice,
      tomorrowSunrise: tomorrow.sunrise.getTime(), kick: kick
    };
  }

  function countStudyDays(y, m) {
    const total = new Date(y, m + 1, 0).getDate();
    let n = 0;
    for (let d = 1; d <= total; d++) if (getDayInfo(new Date(y, m, d)).type === 'study') n++;
    return n;
  }

  function countKickDays(y, m) {
    const total = new Date(y, m + 1, 0).getDate();
    let n = 0;
    for (let d = 1; d <= total; d++) if (getDayInfo(new Date(y, m, d)).kickbox) n++;
    return n;
  }

  // ---------- DOM helpers ----------
  function $(id) { return document.getElementById(id); }
  function setHTML(el, html) { if (el) el.innerHTML = html; }
  function setText(el, text) { if (el) el.textContent = text; }
  function setRing(id, p) {
    const el = $(id);
    if (el) el.style.strokeDashoffset = String(100 - clamp01(p) * 100);
  }
  // Перерисовку анимации перезапускаем одним пакетом: один reflow в секунду вместо четырёх
  function setUnit(el, val, touched) {
    if (!el || el.textContent === val) return;
    el.textContent = val;
    const block = el.closest('.time-block');
    if (block) {
      block.classList.remove('tick');
      if (touched) touched.push(block);
    }
  }

  function getCountdownParts(now, st) {
    const totalSec = Math.floor(Math.max(0, st.summerStart - now) / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    return { days: days, hours: hours, minutes: minutes, seconds: seconds, dStr: days < 10 ? '0' + days : String(days), hStr: pad2(hours), mStr: pad2(minutes), sStr: pad2(seconds) };
  }

  function updateCountdown(now, st) {
    const v = getCountdownParts(now, st);
    const touched = [];
    setUnit($('cd-days'), v.dStr, touched);
    setUnit($('cd-hours'), v.hStr, touched);
    setUnit($('cd-minutes'), v.mStr, touched);
    setUnit($('cd-seconds'), v.sStr, touched);
    if (touched.length) {
      void touched[0].offsetWidth;
      for (let i = 0; i < touched.length; i++) touched[i].classList.add('tick');
    }
    setText($('cd-days-label'), daysWord(v.days));
    setText($('cd-hours-label'), plural(v.hours, 'час', 'часа', 'часов'));
    setText($('cd-minutes-label'), plural(v.minutes, 'минута', 'минуты', 'минут'));
    setText($('cd-seconds-label'), plural(v.seconds, 'секунда', 'секунды', 'секунд'));
    setText($('w-days-word'), daysWord(v.days));
    setText($('w-days'), v.dStr);
    setText($('w-hours'), v.hStr);
    setText($('w-minutes'), v.mStr);
    setText($('w-seconds'), v.sStr);
  }

  function winterRemaining(passedInt) { return Math.max(0, 100 - passedInt); }

  function renderProgress(now, st) {
    const phase = st.activePhase;
    const phaseMeta = phase || OFFS_DATA;
    const passedWinter = Math.floor(st.winterProgress * 100);
    const passedTotal = Math.floor(st.totalProgress * 100);
    const passedPhase = Math.floor(st.phaseProgress * 100);
    const before = st.beforeStart;

    // hero copy
    setText($('hero-phase-label'), phase ? 'Фаза ' + phase.num + ' · ' + phase.name : OFFS_DATA.label);
    setText($('hero-lead'), phase ? phase.desc : OFFS_DATA.desc);
    setText($('hero-target'), '1 июня ' + st.Y);
    setText($('hero-season'), 'сезон ' + (st.Y - 1) + '/' + String(st.Y).slice(-2));

    // phase ring
    setRing('ring-phase', st.phaseProgress);
    setText($('ring-phase-pct'), passedPhase + '%');
    setText($('phase-badge'), phase ? 'Фаза ' + phase.num + ' / 04' : 'межсезонье');
    if (phase) {
      setText($('ring-phase-title'), phase.name);
      setText($('ring-phase-desc'), 'Осталось ' + st.phaseDaysLeft + ' ' + daysWord(st.phaseDaysLeft) + ' · до ' + formatDayShort(addDays(phase.endExclusive, -1)) + '.');
      setText($('ring-phase-days'), st.phaseDaysLeft + ' ' + daysWord(st.phaseDaysLeft) + ' до конца фазы');
      setText($('ring-phase-step'), 'Шаг ' + phase.num + ' из 04');
    } else {
      setText($('ring-phase-title'), before ? 'Отсчёт ещё не начался' : 'Сезон завершён');
      setText($('ring-phase-desc'), before ? 'Старт через ' + st.startDaysLeft + ' ' + daysWord(st.startDaysLeft) + ' — 1 ноября.' : 'Лето уже наступило.');
      setText($('ring-phase-days'), before ? 'До старта: ' + st.startDaysLeft + ' дн.' : 'Лето здесь');
      setText($('ring-phase-step'), 'Сезон ' + (st.Y - 1) + '/' + String(st.Y).slice(-2));
    }

    // winter ring
    const remainWinter = winterRemaining(passedWinter);
    setRing('ring-winter', st.winterProgress);
    setText($('ring-winter-pct'), passedWinter + '%');
    let wTitle, wDesc, wBadge;
    if (before) {
      wTitle = 'Зима ещё впереди'; wDesc = 'Старт — 1 ноября. До него ' + st.startDaysLeft + ' ' + daysWord(st.startDaysLeft) + '.'; wBadge = 'впереди';
    } else if (passedWinter >= 100) {
      wTitle = 'Зима пережита'; wDesc = 'Вся зима позади. Осталось только дождаться лета.'; wBadge = 'пережита';
    } else if (passedWinter >= 75) {
      wTitle = 'Последние деньки зимы'; wDesc = 'Пройдено ' + passedWinter + '% зимы. Осталось ' + st.winterDaysLeft + ' ' + daysWord(st.winterDaysLeft) + ' — всего ' + remainWinter + '% запаса.'; wBadge = 'тает';
    } else if (passedWinter >= 50) {
      wTitle = 'Экватор зимы позади'; wDesc = 'Пройдено ' + passedWinter + '% зимы. Осталось ' + st.winterDaysLeft + ' ' + daysWord(st.winterDaysLeft) + ' — ' + remainWinter + '% запаса.'; wBadge = 'тает';
    } else if (passedWinter >= 25) {
      wTitle = 'Зима набирает ход'; wDesc = 'Пройдено ' + passedWinter + '% зимы. Осталось ' + st.winterDaysLeft + ' ' + daysWord(st.winterDaysLeft) + ' — ' + remainWinter + '% запаса.'; wBadge = 'идёт';
    } else {
      wTitle = 'Зима только началась'; wDesc = 'Пройдено ' + passedWinter + '% зимы. Впереди ещё ' + st.winterDaysLeft + ' ' + daysWord(st.winterDaysLeft) + '.'; wBadge = 'идёт';
    }
    setText($('ring-winter-title'), wTitle);
    setText($('ring-winter-desc'), wDesc);
    setText($('winter-badge'), wBadge);
    setText($('ring-winter-days'), before ? 'Старт: 1 ноя' : passedWinter >= 100 ? 'Зима позади' : 'Осталось ' + st.winterDaysLeft + ' ' + daysWord(st.winterDaysLeft));

    // summer ring
    setRing('ring-summer', st.totalProgress);
    setText($('ring-summer-pct'), passedTotal + '%');
    let sTitle, sDesc;
    if (passedTotal >= 100) { sTitle = 'Лето наступило'; sDesc = 'Путь пройден на 100%.'; }
    else if (passedTotal >= 80) { sTitle = 'Совсем чуть-чуть'; sDesc = 'Пройдено ' + passedTotal + '% пути. До 1 июня — ' + st.daysLeft + ' ' + daysWord(st.daysLeft) + '.'; }
    else if (passedTotal >= 50) { sTitle = 'Больше половины пути'; sDesc = 'Пройдено ' + passedTotal + '% пути. До 1 июня — ' + st.daysLeft + ' ' + daysWord(st.daysLeft) + '.'; }
    else if (before) { sTitle = 'До лета'; sDesc = 'До 1 июня ' + st.Y + ' — ' + st.daysLeft + ' ' + daysWord(st.daysLeft) + '. Старт сезона — 1 ноября.'; }
    else { sTitle = 'Отсчёт запущен'; sDesc = 'Пройдено ' + passedTotal + '% пути. До 1 июня — ' + st.daysLeft + ' ' + daysWord(st.daysLeft) + '.'; }
    setText($('ring-summer-title'), sTitle);
    setText($('ring-summer-desc'), sDesc);
    setText($('summer-badge'), passedTotal >= 80 && passedTotal < 100 ? 'финиш близко' : passedTotal >= 100 ? 'лето' : 'до лета');
    setText($('ring-summer-days'), passedTotal >= 100 ? 'Лето здесь' : 'Осталось ' + st.daysLeft + ' ' + daysWord(st.daysLeft));

    // battery
    const battery = document.querySelector('.battery-card');
    const level = remainWinter > 50 ? 'high' : remainWinter > 20 ? 'mid' : remainWinter > 0 ? 'low' : 'empty';
    if (battery) battery.setAttribute('data-level', level);
    setText($('battery-pct'), remainWinter + '%');
    const fill = $('battery-fill');
    if (fill) fill.style.width = remainWinter + '%';
    const track = $('battery-track');
    if (track) track.setAttribute('aria-valuenow', String(remainWinter));
    let bTitle, bNote;
    if (before) { bTitle = 'Зима ещё впереди'; bNote = 'Заряд полный. Зима начнётся 1 ноября — до старта ' + st.startDaysLeft + ' ' + daysWord(st.startDaysLeft) + '.'; }
    else if (remainWinter <= 0) { bTitle = 'Зима пережита'; bNote = '100% зимы позади. Теперь только лето — до него ' + st.daysLeft + ' ' + daysWord(st.daysLeft) + '.'; }
    else {
      bTitle = remainWinter <= 20 ? 'Последние деньки зимы' : remainWinter <= 50 ? 'Зима на исходе' : 'Зима ещё в силе';
      bNote = '<strong>' + passedWinter + '% зимы позади.</strong> Осталось ' + st.winterDaysLeft + ' ' + daysWord(st.winterDaysLeft) + ' — это ' + remainWinter + '% заряда.';
    }
    setText($('battery-title'), bTitle);
    setHTML($('battery-note'), bNote);

    // art card
    setText($('art-status-pct'), passedWinter + '%');
    setText($('art-status-note'), before ? 'зима впереди · старт 1 ноя' : remainWinter <= 0 ? 'зима пережита · до лета ' + st.daysLeft + ' дн.' : 'зимы позади · осталось ' + st.winterDaysLeft + ' дн.');

    // chips
    let chipWinter;
    if (before) chipWinter = 'До старта зимы: <strong>' + st.startDaysLeft + ' ' + daysWord(st.startDaysLeft) + '</strong>';
    else if (st.winterDaysLeft > 0) chipWinter = 'До конца зимы: <strong>' + st.winterDaysLeft + ' ' + daysWord(st.winterDaysLeft) + '</strong> · запас ' + remainWinter + '%';
    else chipWinter = 'Зима пережита · <strong>100%</strong>';
    setHTML($('chip-winter'), chipWinter);

    const vac = getNextVacation(st.vacations, st.today);
    const todayInfo = getDayInfo(st.today);
    let chipNext;
    if (vac.active) {
      const left = dayDiff(st.today, vac.active.end) + 1;
      chipNext = 'Сейчас: <strong>' + esc(vac.active.name) + '</strong> · ещё ' + left + ' ' + daysWord(left);
    } else if (vac.next) {
      const dd = dayDiff(st.today, vac.next.start);
      chipNext = 'До ' + (vac.next.kind === 'rest' ? 'отдыха' : 'каникул') + ': <strong>' + dd + ' ' + daysWord(dd) + '</strong> · ' + esc(vac.next.listLabel);
    } else chipNext = 'Лето: <strong>' + formatDayShort(st.summerStart) + '</strong>';
    setHTML($('chip-next'), chipNext);
    setHTML($('chip-today'), 'Сегодня: <strong>' + todayInfo.short + (todayInfo.kickbox ? ' + кикбокс' : '') + '</strong>');

    // widget
    setText($('w-phase'), phase ? 'Фаза ' + phase.num + ' · ' + phase.name : 'межсезонье');
    setText($('w-winter'), before ? 'Зима стартует 1 ноя' : remainWinter <= 0 ? 'Зима пережита · 100%' : 'Зима ' + passedWinter + '% · осталось ' + st.winterDaysLeft + ' дн.');
    let wNext;
    if (vac.active) wNext = vac.active.name + ' · ещё ' + (dayDiff(st.today, vac.active.end) + 1) + ' дн.';
    else if (vac.next) wNext = (dayDiff(st.today, vac.next.start) === 1 ? 'завтра' : 'через ' + dayDiff(st.today, vac.next.start) + ' дн.') + ' · ' + (vac.next.kind === 'rest' ? 'отдых' : 'каникулы');
    else wNext = 'лето ' + formatDayShort(st.summerStart);
    setText($('w-next'), wNext);
    const wFill = $('w-fill');
    if (wFill) wFill.style.width = (st.winterProgress * 100).toFixed(1) + '%';

    // timeline
    st.phases.forEach(function (p) {
      let pct = 0, stateCls = 'future', stateText = 'впереди', daysText = p.totalDays + ' ' + daysWord(p.totalDays);
      if (now >= p.endExclusive) { pct = 1; stateCls = 'done'; stateText = 'пройдено'; daysText = '100%'; }
      else if (now >= p.start) {
        pct = clamp01((now - p.start) / (p.endExclusive - p.start)); stateCls = 'active'; stateText = 'сейчас';
        daysText = 'осталось ' + Math.max(0, dayDiff(st.today, p.endExclusive)) + ' дн.';
      }
      const card = document.querySelector('.phase-item[data-phase="' + p.id + '"]');
      if (card) {
        card.classList.remove('done', 'active', 'future'); card.classList.add(stateCls);
        const stEl = card.querySelector('.phase-state'); if (stEl) stEl.textContent = stateText;
        const fillEl = card.querySelector('.phase-bar i'); if (fillEl) fillEl.style.width = (pct * 100).toFixed(1) + '%';
        const daysEl = card.querySelector('.phase-days b'); if (daysEl) daysEl.textContent = daysText;
        const pctEl = card.querySelector('.phase-percent'); if (pctEl) pctEl.textContent = Math.floor(pct * 100) + '%';
      }
    });

    renderDaylight(now);
  }

  // ---------- плашка светового дня (Набережные Челны) ----------
  function renderDaylight(now) {
    const panel = $('daylight-panel');
    if (!panel) return;
    const d = getDaylightState(now);
    const pctInt = Math.floor(d.pct * 100 + 1e-6);

    setText($('dl-badge'), d.phase === 'day' ? 'светло' : d.phase === 'dawn' ? 'до рассвета' : 'темно');
    setText($('dl-sunrise'), fmtClock(d.sunrise));
    setText($('dl-sunset'), fmtClock(d.sunset));
    setText($('dl-bar-pct'), pctInt + '%');
    setText($('dl-bar-label'), d.phase === 'day' ? 'светового дня прошло' : d.phase === 'dawn' ? 'световой день ещё не начался' : 'световой день завершён');
    const fill = $('dl-fill');
    if (fill) fill.style.width = (d.pct * 100).toFixed(1) + '%';
    const track = $('dl-track');
    if (track) track.setAttribute('aria-valuenow', String(pctInt));

    let status;
    if (d.phase === 'dawn') status = 'До рассвета ещё ' + fmtDur(d.remainMin) + ' — солнце встанет в ' + fmtClock(d.sunrise) + '. Пока темно.';
    else if (d.phase === 'day') status = 'Светло ещё ' + fmtDur(d.remainMin) + ' · закат в ' + fmtClock(d.sunset) + '.';
    else status = 'Солнце село в ' + fmtClock(d.sunset) + '. До завтрашнего восхода (' + fmtClock(d.tomorrowSunrise) + ') — ' + fmtDur(d.remainMin) + '.';
    setText($('dl-status'), status);

    setText($('dl-length'), fmtDur(d.today.lengthMs / 60000));
    setText($('dl-delta'), d.deltaMin > 0 ? '+' + d.deltaMin + ' мин к вчера' : d.deltaMin < 0 ? '−' + Math.abs(d.deltaMin) + ' мин к вчера' : 'столько же, сколько вчера');
    setText($('dl-gain-label'), d.growth.label);
    setText($('dl-gain'), d.growth.value);
    setText($('dl-gain-note'), d.growth.note);
    setText($('dl-to-solstice'), d.toSummerSolstice + ' ' + daysWord(d.toSummerSolstice));

    // кикбокс в свет
    const kt = pad2(KICKBOX_TIME.h) + ':' + pad2(KICKBOX_TIME.m);
    setText($('dl-kick-time'), kt);
    const k = d.kick;
    const firstTxt = k.first ? shortDateParts(k.first.y, k.first.m, k.first.d) : null;
    const firstMargin = k.first && k.firstSunset ? Math.round((k.firstSunset - kickboxTrainingTs(k.first.y, k.first.m, k.first.d)) / 60000) : 0;
    let kTitle, kText, kBadge;
    if (k.today && k.todayLight) {
      kTitle = 'Сегодня в свет';
      kText = 'Тренировка в ' + kt + ', а закат только в ' + fmtClock(d.sunset) + ' — успеваешь на свету.';
      kBadge = 'сегодня · светло';
    } else if (k.today) {
      kTitle = 'Сегодня уже в темноте';
      kText = 'В ' + kt + ' солнце уже сядет — закат в ' + fmtClock(d.sunset) + '. Первый светлый кикбокс: ' + firstTxt + '.';
      kBadge = firstTxt ? 'свет с ' + firstTxt : 'скоро';
    } else {
      kTitle = k.first && k.first.offset === 1 ? 'Светлый кикбокс — уже завтра' : 'Первый светлый кикбокс';
      kText = firstTxt ? firstTxt + ': в ' + kt + ' закат только в ' + fmtClock(k.firstSunset) + ' — в запасе ' + fmtDur(firstMargin) + ' света.' : 'Скоро найдётся светлый день.';
      kBadge = !k.first ? 'скоро' : k.first.offset === 1 ? 'завтра' : 'через ' + k.first.offset + ' ' + daysWord(k.first.offset);
    }
    setText($('dl-kick-title'), kTitle);
    setText($('dl-kick-text'), kText);
    setText($('dl-kick-badge'), kBadge);
  }

  function renderTimeline(st) {
    setHTML($('phase-timeline'), st.phases.map(function (p) {
      return '<article class="phase-item future" data-phase="' + p.id + '">' +
        '<div class="phase-top"><span class="phase-num">' + p.num + '</span><span class="phase-state">впереди</span></div>' +
        '<h3>' + esc(p.name) + '</h3><div class="phase-dates">' + esc(p.label) + '</div>' +
        '<div class="phase-bar"><i style="width:0%"></i></div>' +
        '<div class="phase-days"><span><b>0 дн.</b></span><span class="phase-percent">0%</span></div>' +
        '</article>';
    }).join(''));
  }

  // ---------- calendar ----------
  let journal = { version: 1, entries: {} };
  let selectedDayKey = null;
  let appState = null;

  function renderCalendar(now, st) {
    const wrap = $('months-grid');
    if (!wrap) return;
    const months = getCycleMonths(st.Y);
    wrap.innerHTML = months.map(function (mo) {
      const y = mo.y, m = mo.m;
      const first = new Date(y, m, 1);
      const end = new Date(y, m + 1, 1);
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      const isPast = now >= end, isFuture = now < first, isCurrent = !isPast && !isFuture;
      const pct = isPast ? 1 : isFuture ? 0 : clamp01((now - first) / (end - first));
      let statusText = 'впереди';
      if (isPast) statusText = 'завершён';
      else if (isCurrent) { const left = Math.max(0, Math.ceil((end - now) / DAY_MS)); statusText = 'осталось ' + left + ' ' + daysWord(left); }
      const offset = (first.getDay() + 6) % 7;
      let cells = '';
      for (let i = 0; i < offset; i++) cells += '<span class="day blank" aria-hidden="true"></span>';
      for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(y, m, d);
        const info = getDayInfo(date);
        const key = isoDate(date);
        const hasEntry = !!(journal.entries && journal.entries[key]);
        const cls = ['day', info.type];
        if (info.kickbox) cls.push('kickbox');
        if (date < st.today) cls.push('past'); else if (date > st.today) cls.push('future');
        if (key === st.todayKey) cls.push('today');
        if (hasEntry) cls.push('has-entry');
        if (key === selectedDayKey) cls.push('selected');
        const tip = info.label + (info.kickbox ? ' · кикбокс' : '') + (hasEntry ? ' · есть запись' : '');
        const aria = d + ' ' + SHORT_MONTHS[m] + ' ' + y + ': ' + tip;
        cells += '<button type="button" class="' + cls.join(' ') + '" data-date="' + key + '" title="' + esc(tip) + '" aria-label="' + esc(aria) + '">' + d + '</button>';
      }
      const cardCls = 'month-card' + (isCurrent ? ' current' : isPast ? ' past' : ' future');
      return '<article class="' + cardCls + '">' +
        '<div class="month-head"><h3>' + MONTHS[m] + '<span class="month-year">' + y + '</span></h3><span class="month-pct">' + Math.floor(pct * 100) + '%</span></div>' +
        '<div class="month-bar"><i style="width:' + (pct * 100).toFixed(1) + '%"></i></div>' +
        '<div class="month-meta"><span>Учёба: <b>' + countStudyDays(y, m) + '</b> · Кикбокс: <b>' + countKickDays(y, m) + '</b></span><span>' + statusText + '</span></div>' +
        '<div class="cal-weekdays">' + WEEKDAYS_SHORT.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
        '<div class="cal-days">' + cells + '</div>' +
        '</article>';
    }).join('');
  }

  function renderDayView(key) {
    const date = parseIso(key);
    const info = getDayInfo(date);
    const st = appState;
    const inCycle = st && date >= st.countdownStart && date < st.summerStart;
    const toSummer = inCycle ? dayDiff(date, st.summerStart) : null;
    const entry = journal.entries && journal.entries[key];
    setText($('day-view-title'), formatFull(date));
    const parts = [];
    if (toSummer != null) parts.push(toSummer <= 0 ? 'Лето наступило!' : 'До лета оставалось ' + toSummer + ' ' + daysWord(toSummer) + '.');
    parts.push(info.kickbox ? 'День тренировки по кикбоксу.' : 'Без кикбокса.');
    if (entry) parts.push('Есть запись в дневнике' + (entry.mood && MOODS[entry.mood] ? ' · настроение ' + MOODS[entry.mood] : '') + '.');
    setText($('day-view-desc'), parts.join(' '));
    let badges = '<span class="badge ' + info.type + '">' + esc(info.label) + '</span>';
    if (info.kickbox) badges += '<span class="badge kick">Кикбокс</span>';
    if (toSummer != null) badges += '<span class="badge accent">До лета: ' + toSummer + ' ' + daysWord(toSummer) + '</span>';
    if (entry) badges += '<span class="badge">Запись есть</span>';
    setHTML($('day-view-badges'), badges);
  }

  function selectDay(key) {
    selectedDayKey = key;
    document.querySelectorAll('#months-grid .day.selected').forEach(function (el) { el.classList.remove('selected'); });
    const btn = document.querySelector('#months-grid .day[data-date="' + key + '"]');
    if (btn) btn.classList.add('selected');
    renderDayView(key);
  }

  function refreshEntryDots() {
    document.querySelectorAll('#months-grid .day[data-date]').forEach(function (btn) {
      const has = !!(journal.entries && journal.entries[btn.getAttribute('data-date')]);
      btn.classList.toggle('has-entry', has);
    });
    if (selectedDayKey) renderDayView(selectedDayKey);
  }

  // ---------- schedule ----------
  function renderSchedule(now, st) {
    const monday = addDays(st.today, -((st.today.getDay() + 6) % 7));
    setText($('week-range'), formatDayShort(monday) + ' — ' + formatDayShort(addDays(monday, 6)));
    const strip = $('week-strip');
    if (strip) {
      strip.innerHTML = WEEKDAYS_SHORT.map(function (name, i) {
        const d = addDays(monday, i);
        const info = getDayInfo(d);
        const isToday = isoDate(d) === st.todayKey;
        return '<div class="week-day' + (isToday ? ' today' : '') + '">' +
          (isToday ? '<span class="wd-today">сегодня</span>' : '') +
          '<span class="wd-name">' + name + '</span><span class="wd-num">' + d.getDate() + '</span>' +
          '<span class="wd-tag ' + info.type + '">' + info.short + '</span>' +
          '<span class="wd-kick' + (info.kickbox ? '' : ' off') + '">' + (info.kickbox ? 'Кикбокс' : '—') + '</span></div>';
      }).join('');
    }
    const todayInfo = getDayInfo(st.today);
    const nk = getNextKickbox(st.today, 1)[0];
    if (todayInfo.kickbox) setText($('rule-kick-today'), 'Сегодня тренировка — не забудь форму и воду.');
    else if (nk) setText($('rule-kick-today'), 'Сегодня без кикбокса. Ближайшая тренировка — ' + formatDayShort(nk.date) + (nk.offset === 1 ? ', завтра.' : ', через ' + nk.offset + ' ' + daysWord(nk.offset) + '.'));
    else setText($('rule-kick-today'), 'Тренировки по вторникам, четвергам и субботам.');

    const events = [];
    st.vacations.forEach(function (w) {
      if (st.today >= w.start && st.today <= w.end) {
        const left = dayDiff(st.today, w.end) + 1;
        events.push({ sort: st.today.getTime(), order: 0, icon: w.icon, cls: w.kind, title: w.name, sub: w.display, when: 'ещё ' + left + ' ' + daysWord(left), whenSub: 'идёт сейчас', active: true });
      } else if (w.start > st.today) {
        const dd = dayDiff(st.today, w.start);
        events.push({ sort: startOfDay(w.start).getTime(), order: 1, icon: w.icon, cls: w.kind, title: w.name, sub: w.display, when: dd === 1 ? 'завтра' : 'через ' + dd + ' ' + daysWord(dd), whenSub: formatDayShort(w.start) });
      }
    });
    getNextKickbox(st.today, 2).forEach(function (k, i) {
      events.push({ sort: startOfDay(k.date).getTime(), order: 2 + i * 0.01, icon: '🥊', cls: 'kick', title: 'Кикбокс', sub: WEEKDAYS_FULL[(k.date.getDay() + 6) % 7] + ', ' + formatDayShort(k.date), when: k.offset === 0 ? 'сегодня' : k.offset === 1 ? 'завтра' : 'через ' + k.offset + ' ' + daysWord(k.offset), whenSub: 'тренировка', active: k.offset === 0 });
    });
    const dsum = dayDiff(st.today, st.summerStart);
    events.push({ sort: startOfDay(st.summerStart).getTime(), order: 3, icon: '🌞', cls: 'summer', title: 'Лето!', sub: '1 июня ' + st.Y + ' · финиш отсчёта', when: dsum <= 0 ? 'сегодня' : 'через ' + dsum + ' ' + daysWord(dsum), whenSub: formatDayShort(st.summerStart) });
    events.sort(function (a, b) { return a.sort - b.sort || a.order - b.order; });
    const list = $('upcoming-list');
    if (list) {
      list.innerHTML = events.slice(0, 6).map(function (e) {
        return '<li class="up-item' + (e.active ? ' active' : '') + '">' +
          '<span class="up-ico ' + e.cls + '">' + e.icon + '</span>' +
          '<span class="up-body"><strong>' + esc(e.title) + '</strong><small>' + esc(e.sub) + '</small></span>' +
          '<span class="up-when">' + esc(e.when) + '<small>' + esc(e.whenSub) + '</small></span></li>';
      }).join('');
    }
  }

  // ---------- journal (local) ----------
  function emptyJournal() { return { version: 1, entries: {} }; }
  function normalizeJournal(raw) {
    const out = emptyJournal();
    if (raw && typeof raw === 'object' && raw.entries && typeof raw.entries === 'object') {
      Object.keys(raw.entries).forEach(function (k) {
        const e = raw.entries[k];
        if (!e || typeof e !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
        const mood = e.mood != null && MOODS[Number(e.mood)] ? Number(e.mood) : null;
        out.entries[k] = {
          date: k, mood: mood, kickbox: !!e.kickbox,
          note: typeof e.note === 'string' ? e.note.slice(0, 600) : '',
          updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString()
        };
      });
    }
    return out;
  }
  function mergeJournals(base, incoming) {
    const merged = normalizeJournal(base);
    const inc = normalizeJournal(incoming);
    let changed = false;
    Object.keys(inc.entries).forEach(function (k) {
      const cur = merged.entries[k], nxt = inc.entries[k];
      if (!cur || Date.parse(nxt.updatedAt || 0) > Date.parse(cur.updatedAt || 0)) { merged.entries[k] = nxt; changed = true; }
    });
    return { journal: merged, changed: changed };
  }
  function loadLocalJournal() {
    try { return normalizeJournal(JSON.parse(localStorage.getItem(STORAGE.journal) || 'null')); } catch (e) { return emptyJournal(); }
  }
  function saveLocalJournal() {
    try { localStorage.setItem(STORAGE.journal, JSON.stringify(journal)); return true; } catch (e) { return false; }
  }
  function applyJournal(next, persist) {
    journal = normalizeJournal(next);
    if (persist !== false) saveLocalJournal();
    renderJournal(); refreshEntryDots(); fillEntryForm();
  }
  function computeStreak() {
    const set = {};
    Object.keys(journal.entries).forEach(function (k) { set[k] = true; });
    let d = appState ? appState.today : startOfDay(new Date());
    if (!set[isoDate(d)]) d = addDays(d, -1);
    let n = 0;
    while (set[isoDate(d)]) { n++; d = addDays(d, -1); }
    return n;
  }
  function renderJournal() {
    const entries = journal.entries || {};
    const keys = Object.keys(entries).sort().reverse();
    setText($('stat-entries'), String(keys.length));
    setText($('stat-streak'), String(computeStreak()));
    setText($('stat-kickbox'), String(keys.filter(function (k) { return entries[k].kickbox; }).length));
    const list = $('journal-list');
    if (!list) return;
    if (!keys.length) {
      list.innerHTML = '<div class="journal-empty"><strong>Пока пусто</strong>Запиши первый день: настроение, тренировку и пару слов о том, как идёт путь до лета.</div>';
      return;
    }
    list.innerHTML = keys.map(function (k) {
      const e = entries[k];
      const d = parseIso(k);
      const info = getDayInfo(d);
      const mood = e.mood && MOODS[e.mood] ? MOODS[e.mood] : '';
      const noteHtml = e.note ? '<p class="j-note">' + esc(e.note) + '</p>' : '<p class="j-note empty">Без текста — только отметки дня.</p>';
      let tags = '';
      if (e.kickbox) tags += '<span class="j-tag kick">Кикбокс</span>';
      if (e.mood && MOOD_LABELS[e.mood]) tags += '<span class="j-tag">' + esc(MOOD_LABELS[e.mood]) + '</span>';
      return '<article class="journal-item">' +
        '<div class="j-date"><strong>' + d.getDate() + '</strong><span>' + SHORT_MONTHS[d.getMonth()] + '</span></div>' +
        '<div class="j-body"><div class="j-top"><strong>' + WEEKDAYS_SHORT[(d.getDay() + 6) % 7] + ' · ' + esc(info.label) + '</strong>' + (mood ? '<span class="j-mood" title="' + esc(MOOD_LABELS[e.mood]) + '">' + mood + '</span>' : '') + '</div>' +
        noteHtml + (tags ? '<div class="j-tags">' + tags + '</div>' : '') + '</div>' +
        '<button type="button" class="j-del" data-date="' + k + '" aria-label="Удалить запись за ' + k + '" title="Удалить запись">×</button></article>';
    }).join('');
  }

  function setSaveStatus(text, cls) {
    const el = $('save-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'save-status' + (cls ? ' ' + cls : '');
  }
  function updateMoodClasses() {
    document.querySelectorAll('#mood-row .mood-btn').forEach(function (label) {
      const input = label.querySelector('input');
      label.classList.toggle('selected', !!(input && input.checked));
    });
  }
  function updateNoteCount() {
    const note = $('entry-note');
    setText($('note-count'), (note ? note.value.length : 0) + ' / 600');
  }
  function fillEntryForm() {
    if (!appState) return;
    const st = appState, today = st.today, key = st.todayKey;
    const info = getDayInfo(today);
    const entry = journal.entries[key];
    setText($('entry-date'), today.getDate() + ' ' + MONTHS_GEN[today.getMonth()] + ', ' + WEEKDAYS_FULL[(today.getDay() + 6) % 7]);
    const badge = $('entry-status-badge');
    if (badge) { badge.textContent = info.label; badge.className = 'badge ' + info.type; }
    let meta = '<span class="badge ' + info.type + '">' + esc(info.label) + '</span>';
    if (info.kickbox) meta += '<span class="badge kick">День кикбокса</span>';
    meta += '<span class="badge accent">До лета: ' + st.daysLeft + ' ' + daysWord(st.daysLeft) + '</span>';
    if (entry) meta += '<span class="badge">Запись сохранена</span>';
    setHTML($('entry-meta'), meta);
    document.querySelectorAll('#mood-row input').forEach(function (inp) { inp.checked = !!(entry && Number(entry.mood) === Number(inp.value)); });
    updateMoodClasses();
    const kick = $('entry-kickbox'), row = $('kickbox-row'), hint = $('kickbox-hint');
    if (kick) { kick.checked = !!(entry && entry.kickbox); kick.disabled = !info.kickbox; }
    if (row) row.classList.toggle('disabled', !info.kickbox);
    if (hint) hint.textContent = info.kickbox ? (entry ? 'Отметка сохранена — можно изменить' : 'Сегодня тренировочный день') : 'Сегодня не вт, чт или сб — кикбокса нет';
    const note = $('entry-note');
    if (note) note.value = entry ? entry.note : '';
    updateNoteCount();
    setSaveStatus('', '');
  }

  function handleSaveEntry(ev) {
    if (ev) ev.preventDefault();
    if (!appState) return;
    const st = appState, key = st.todayKey, info = getDayInfo(st.today);
    const moodInput = document.querySelector('#mood-row input:checked');
    const mood = moodInput ? Number(moodInput.value) : null;
    const kickbox = info.kickbox ? !!$('entry-kickbox').checked : false;
    const noteEl = $('entry-note');
    const note = noteEl ? noteEl.value.trim() : '';
    const existing = journal.entries[key];
    if (!mood && !note && !kickbox && !existing) {
      setSaveStatus('Добавь запись, настроение или отметь тренировку.', 'err');
      return;
    }
    if (existing && !mood && !note && !kickbox) {
      delete journal.entries[key];
      saveLocalJournal(); renderJournal(); refreshEntryDots(); fillEntryForm(); setSaveStatus('Пустая запись удалена.', '');
      if (syncIsReady()) pushToGitHub(true).catch(function () {});
      return;
    }
    journal.entries[key] = { date: key, mood: mood, kickbox: kickbox, note: note, updatedAt: new Date().toISOString() };
    if (!saveLocalJournal()) { setSaveStatus('Не удалось сохранить: localStorage недоступен.', 'err'); return; }
    renderJournal(); refreshEntryDots(); fillEntryForm();
    setSaveStatus('Сохранено локально ✓', 'ok');
    toast('День записан ✦');
    if (syncIsReady()) pushToGitHub(true).catch(function () {});
  }

  function handleJournalClick(ev) {
    const del = ev.target.closest('.j-del');
    if (!del) return;
    const key = del.getAttribute('data-date');
    if (!key) return;
    if (!window.confirm('Удалить запись за ' + formatFull(parseIso(key)) + '?')) return;
    delete journal.entries[key];
    saveLocalJournal(); renderJournal();
    if (appState && key === appState.todayKey) fillEntryForm();
    refreshEntryDots();
    toast('Запись удалена');
    if (syncIsReady()) pushToGitHub(true).catch(function () {});
  }

  function exportJournal() {
    const blob = new Blob([JSON.stringify(journal, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'lapp-journal-' + (appState ? appState.todayKey : 'export') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    toast('Журнал экспортирован');
  }

  function importJournalFile(file) {
    if (!file) return;
    file.text().then(function (text) {
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { toast('Не получилось прочитать JSON'); return; }
      const incoming = normalizeJournal(parsed);
      const merged = mergeJournals(journal, incoming);
      if (!merged.changed) { toast('Новых записей в файле нет'); return; }
      applyJournal(merged.journal, true);
      toast('Импортировано записей: ' + Object.keys(merged.journal.entries).length);
      if (syncIsReady()) pushToGitHub(true).catch(function () {});
    }).catch(function () { toast('Не удалось открыть файл'); });
  }

  function loadRemotePublic() {
    if (!/^https?:$/.test(location.protocol)) return Promise.resolve();
    return fetch('data/journal.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (raw) {
      if (!raw) return;
      const merged = mergeJournals(journal, raw);
      if (merged.changed) { applyJournal(merged.journal, true); }
    }).catch(function () {});
  }

  // ---------- GitHub sync (optional, token stays in this browser) ----------
  const syncState = { sha: null, busy: false };

  function getSyncConfig() {
    try { const c = JSON.parse(localStorage.getItem(STORAGE.sync) || 'null'); return c && typeof c === 'object' ? c : null; } catch (e) { return null; }
  }
  function syncIsReady() {
    const c = getSyncConfig();
    return !!(c && c.owner && c.repo && c.path && c.token);
  }
  function setSyncStatus(text, cls) {
    const el = $('sync-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'sync-status' + (cls ? ' ' + cls : '');
  }
  function updateSyncIndicator(state, title) {
    const el = $('sync-indicator');
    if (!el) return;
    el.className = 'sync-dot' + (state ? ' ' + state : '');
    el.title = title || 'Не настроена';
  }
  function b64EncodeUtf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64DecodeUtf8(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function ghHeaders(cfg) {
    return { 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + cfg.token, 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
  }
  function ghUrl(cfg) {
    const path = String(cfg.path || 'data/journal.json').replace(/^\/+|\/+$/g, '').split('/').map(encodeURIComponent).join('/');
    return 'https://api.github.com/repos/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + '/contents/' + path;
  }
  function ghErrorMessage(status, data) {
    if (status === 401) return 'Токен не подошёл (401). Проверь, что он не истёк и скопирован полностью.';
    if (status === 403) return 'Доступ запрещён (403). Нужен fine-grained token с Contents: Read and write.';
    if (status === 404) return 'Репозиторий, ветка или файл не найдены (404). Проверь owner, repo и branch.';
    if (status === 409) return 'Конфликт версий (409). Подожди пару секунд и повтори.';
    if (status === 422) return 'GitHub отклонил коммит (422). Проверь ветку и путь к файлу.';
    return ((data && data.message) ? data.message : 'Ошибка GitHub') + ' (' + status + ')';
  }
  async function ghGetFile(cfg) {
    const res = await fetch(ghUrl(cfg) + '?ref=' + encodeURIComponent(cfg.branch || 'main'), { headers: ghHeaders(cfg), cache: 'no-store' });
    if (res.status === 404) return { raw: null, sha: null };
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(ghErrorMessage(res.status, data));
    let raw = null;
    if (data && data.content) { try { raw = JSON.parse(b64DecodeUtf8(data.content)); } catch (e) { raw = null; } }
    return { raw: raw, sha: data && data.sha ? data.sha : null };
  }
  async function ghPutFile(cfg, data, sha) {
    const body = {
      message: 'journal: update from Lapp Count (' + (appState ? appState.todayKey : '') + ')',
      content: b64EncodeUtf8(JSON.stringify(data, null, 2) + '\n'),
      branch: cfg.branch || 'main'
    };
    if (sha) body.sha = sha;
    const res = await fetch(ghUrl(cfg), { method: 'PUT', headers: ghHeaders(cfg), body: JSON.stringify(body) });
    const out = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(ghErrorMessage(res.status, out));
    return out && out.content ? out.content.sha : null;
  }
  function readSyncForm() {
    return {
      owner: ($('sync-owner') ? $('sync-owner').value : '').trim(),
      repo: ($('sync-repo') ? $('sync-repo').value : '').trim(),
      branch: (($('sync-branch') ? $('sync-branch').value : '') || 'main').trim() || 'main',
      path: (($('sync-path') ? $('sync-path').value : '') || 'data/journal.json').trim() || 'data/journal.json',
      token: ($('sync-token') ? $('sync-token').value : '').trim()
    };
  }
  function fillSyncForm() {
    const cfg = getSyncConfig() || {};
    if ($('sync-owner')) $('sync-owner').value = cfg.owner || '';
    if ($('sync-repo')) $('sync-repo').value = cfg.repo || '';
    if ($('sync-branch')) $('sync-branch').value = cfg.branch || 'main';
    if ($('sync-path')) $('sync-path').value = cfg.path || 'data/journal.json';
    if ($('sync-token')) $('sync-token').value = cfg.token || '';
  }
  async function pullFromGitHub(silent) {
    const cfg = getSyncConfig();
    if (!cfg || !cfg.owner || !cfg.repo || !cfg.token) {
      if (!silent) setSyncStatus('Заполни владельца, репозиторий и токен.', 'err');
      return false;
    }
    if (!silent) setSyncStatus('Загружаю данные из GitHub…', '');
    try {
      const remote = await ghGetFile(cfg);
      syncState.sha = remote.sha;
      const merged = mergeJournals(journal, remote.raw || emptyJournal());
      if (merged.changed) applyJournal(merged.journal, true);
      updateSyncIndicator('on', 'GitHub подключён');
      if (!silent) setSyncStatus('Загружено из GitHub. Всего записей: ' + Object.keys(merged.journal.entries).length + '.', 'ok');
      return true;
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      updateSyncIndicator('err', 'Ошибка синхронизации');
      setSyncStatus((silent ? 'GitHub недоступен: ' : '') + msg, 'err');
      return false;
    }
  }
  async function pushToGitHub(silent) {
    const cfg = getSyncConfig();
    if (!cfg || !cfg.owner || !cfg.repo || !cfg.token) {
      if (!silent) setSyncStatus('Сначала сохрани настройки синхронизации.', 'err');
      return false;
    }
    if (syncState.busy) return false;
    syncState.busy = true;
    if (!silent) setSyncStatus('Отправляю данные в GitHub…', '');
    try {
      const remote = await ghGetFile(cfg);
      syncState.sha = remote.sha;
      const merged = mergeJournals(journal, remote.raw || emptyJournal());
      if (merged.changed) applyJournal(merged.journal, true);
      syncState.sha = await ghPutFile(cfg, merged.journal, syncState.sha);
      updateSyncIndicator('on', 'GitHub подключён');
      setSaveStatus('Синхронизировано с GitHub ✓', 'ok');
      if (!silent) setSyncStatus('Готово: ' + cfg.path + ' обновлён в GitHub (' + Object.keys(merged.journal.entries).length + ' записей).', 'ok');
      return true;
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      updateSyncIndicator('err', 'Ошибка синхронизации');
      setSyncStatus((silent ? 'Локально сохранено, но GitHub недоступен: ' : '') + msg, 'err');
      if (!silent) toast('GitHub: ' + msg);
      return false;
    } finally {
      syncState.busy = false;
    }
  }
  async function handleSyncSave() {
    const cfg = readSyncForm();
    if (!cfg.owner || !cfg.repo || !cfg.token) { setSyncStatus('Нужны владелец, репозиторий и token.', 'err'); updateSyncIndicator('err', 'Заполни поля'); return; }
    try { localStorage.setItem(STORAGE.sync, JSON.stringify(cfg)); } catch (e) {}
    updateSyncIndicator('on', 'Синхронизация настроена');
    await pushToGitHub(false);
  }
  async function handleSyncPull() {
    const cfg = readSyncForm();
    if (!cfg.owner || !cfg.repo || !cfg.token) { setSyncStatus('Нужны владелец, репозиторий и token.', 'err'); return; }
    try { localStorage.setItem(STORAGE.sync, JSON.stringify(cfg)); } catch (e) {}
    await pullFromGitHub(false);
  }
  async function handleSyncPush() {
    const cfg = readSyncForm();
    if (!cfg.owner || !cfg.repo || !cfg.token) { setSyncStatus('Нужны владелец, репозиторий и token.', 'err'); return; }
    try { localStorage.setItem(STORAGE.sync, JSON.stringify(cfg)); } catch (e) {}
    await pushToGitHub(false);
  }
  function handleSyncForget() {
    try { localStorage.removeItem(STORAGE.sync); } catch (e) {}
    if ($('sync-token')) $('sync-token').value = '';
    syncState.sha = null;
    updateSyncIndicator('', 'Не настроена');
    setSyncStatus('Токен удалён из этого браузера. Записи остались локально.', '');
  }

  // ---------- app lifecycle ----------
  const THEME_COLORS = { dark: '#07060c', light: '#f2eff9', crimson: '#0d0608' };
  let fxApi = null;
  let toastTimer = null;
  let lastRenderedDayKey = null;
  let lastProgressSec = -1;

  function applyTheme(theme, persist) {
    if (!THEME_COLORS[theme]) theme = 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    if (persist !== false) { try { localStorage.setItem(STORAGE.theme, theme); } catch (e) {} }
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-theme-set') === theme ? 'true' : 'false');
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[theme]);
    if (fxApi) fxApi.refresh();
  }

  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function renderAll(now) {
    appState = getState(now);
    const key = appState.todayKey;
    if (!selectedDayKey || selectedDayKey === lastRenderedDayKey) selectedDayKey = key;
    lastRenderedDayKey = key;
    renderTimeline(appState);
    renderCalendar(now, appState);
    renderDayView(selectedDayKey);
    renderSchedule(now, appState);
    renderJournal();
    fillEntryForm();
    updateCountdown(now, appState);
    renderProgress(now, appState);
    setText($('year'), String(now.getFullYear()));
    lastProgressSec = Math.floor(now.getTime() / 1000);
  }

  let tickTimer = null;
  function scheduleTick() {
    clearTimeout(tickTimer);
    // Будимся ровно на границе секунды (+20 мс), а не 4 раза в секунду
    tickTimer = setTimeout(function () {
      tick();
      scheduleTick();
    }, 1000 - (Date.now() % 1000) + 20);
  }

  function tick() {
    if (!appState) return;
    const now = new Date();
    const key = isoDate(now);
    if (key !== appState.todayKey) {
      selectedDayKey = null;
      renderAll(now);
      toast('Новый день — новый отсчёт');
      return;
    }
    updateCountdown(now, appState);
    const sec = Math.floor(now.getTime() / 1000);
    // Прогресс/полосы пересчитываем раз в минуту (или после долгой паузы вкладки)
    if (lastProgressSec < 0 || sec - lastProgressSec >= 60) {
      lastProgressSec = sec;
      appState = getState(now);
      renderProgress(now, appState);
    }
  }

  function initReveal() {
    const els = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -36px 0px' });
    els.forEach(function (el) { io.observe(el); });
  }

  function initNavObserver() {
    const links = document.querySelectorAll('.site-nav a, .mobile-nav a');
    if (!('IntersectionObserver' in window) || !links.length) return;
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) links.forEach(function (a) { a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id); });
      });
    }, { rootMargin: '-35% 0px -55% 0px', threshold: 0 });
    document.querySelectorAll('main section[id]').forEach(function (s) { io.observe(s); });
  }

  function initFx() {
    const canvas = $('fx');
    if (!canvas || document.documentElement.classList.contains('is-widget')) return null;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    // На слабых устройствах и маленьких экранах декоративные частицы не запускаем вовсе
    const cores = navigator.hardwareConcurrency || 0;
    const mem = navigator.deviceMemory || 0;
    if ((cores && cores <= 4) || (mem && mem <= 4) || window.innerWidth < 760) return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let w = 0, h = 0, parts = [], raf = null, lastDraw = 0, color = '214, 200, 255', running = false;
    const FRAME_MS = 40; // ~25 кадров/с: для медленно плывущих точек этого достаточно
    function readColor() {
      const c = getComputedStyle(document.documentElement).getPropertyValue('--fx-rgb').trim();
      if (c) color = c;
    }
    function make() {
      return { x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.9 + 0.6, vx: (Math.random() - 0.5) * 0.12, vy: Math.random() * 0.22 + 0.04, a: Math.random() * 0.46 + 0.12, shape: Math.random() > 0.62 ? 'd' : 'c', tw: Math.random() * 6.283 };
    }
    function resize() {
      const scale = Math.min(window.devicePixelRatio || 1, 1.25);
      w = window.innerWidth; h = window.innerHeight;
      canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const n = Math.max(10, Math.min(24, Math.round(w / 64)));
      parts = [];
      for (let i = 0; i < n; i++) parts.push(make());
    }
    function draw(ts) {
      raf = requestAnimationFrame(draw);
      if (!lastDraw) lastDraw = ts - FRAME_MS;
      const elapsed = ts - lastDraw;
      if (elapsed < FRAME_MS) return;
      lastDraw = ts;
      const dt = Math.min(elapsed, 120);
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.tw += 0.0016 * dt;
        if (p.y > h + 12) { p.y = -12; p.x = Math.random() * w; }
        if (p.x < -12) p.x = w + 12; else if (p.x > w + 12) p.x = -12;
        const alpha = p.a * (0.62 + 0.38 * Math.sin(p.tw));
        ctx.fillStyle = 'rgba(' + color + ',' + alpha.toFixed(3) + ')';
        if (p.shape === 'd') {
          const sy = p.r * 1.75, sx = p.r * 0.95;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - sy); ctx.lineTo(p.x + sx, p.y); ctx.lineTo(p.x, p.y + sy); ctx.lineTo(p.x - sx, p.y);
          ctx.closePath(); ctx.fill();
        } else {
          ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.8, 0, 6.283); ctx.fill();
        }
      }
    }
    function start() { if (raf == null) { lastDraw = 0; raf = requestAnimationFrame(draw); } }
    function stop() { if (raf != null) { cancelAnimationFrame(raf); raf = null; } }
    // Анимируем частицы, только пока виден первый экран и вкладка активна
    function sync() {
      const should = !document.hidden && window.scrollY <= window.innerHeight * 1.25;
      if (should === running) return;
      running = should;
      if (should) start();
      else { stop(); ctx.clearRect(0, 0, w, h); }
    }
    readColor(); resize(); sync();
    window.addEventListener('resize', function () { resize(); sync(); });
    window.addEventListener('scroll', sync, { passive: true });
    document.addEventListener('visibilitychange', sync);
    return { refresh: readColor };
  }

  function bindEvents() {
    document.querySelectorAll('[data-theme-set]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyTheme(btn.getAttribute('data-theme-set'), true); });
    });
    const months = $('months-grid');
    if (months) months.addEventListener('click', function (ev) {
      const btn = ev.target.closest('button.day[data-date]');
      if (btn) selectDay(btn.getAttribute('data-date'));
    });
    const form = $('entry-form'); if (form) form.addEventListener('submit', handleSaveEntry);
    const moodRow = $('mood-row'); if (moodRow) moodRow.addEventListener('change', updateMoodClasses);
    const note = $('entry-note'); if (note) note.addEventListener('input', updateNoteCount);
    const jl = $('journal-list'); if (jl) jl.addEventListener('click', handleJournalClick);
    const exp = $('export-btn'); if (exp) exp.addEventListener('click', exportJournal);
    const imp = $('import-input'); if (imp) imp.addEventListener('change', function () { importJournalFile(imp.files && imp.files[0]); imp.value = ''; });
    const sSave = $('sync-save'); if (sSave) sSave.addEventListener('click', handleSyncSave);
    const sPull = $('sync-pull'); if (sPull) sPull.addEventListener('click', handleSyncPull);
    const sPush = $('sync-push'); if (sPush) sPush.addEventListener('click', handleSyncPush);
    const sForget = $('sync-forget'); if (sForget) sForget.addEventListener('click', handleSyncForget);
    window.addEventListener('storage', function (ev) {
      if (ev.key === STORAGE.journal && ev.newValue) {
        try {
          const merged = mergeJournals(journal, JSON.parse(ev.newValue));
          if (merged.changed) { journal = merged.journal; renderJournal(); refreshEntryDots(); fillEntryForm(); }
        } catch (e) {}
      }
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  }

  function init() {
    journal = loadLocalJournal();
    fxApi = initFx();
    applyTheme(document.documentElement.getAttribute('data-theme') || 'dark', false);
    bindEvents();
    fillSyncForm();
    renderAll(new Date());
    initReveal();
    initNavObserver();
    if (syncIsReady()) updateSyncIndicator('on', 'GitHub подключён');
    loadRemotePublic().then(function () { if (syncIsReady()) pullFromGitHub(true); });
    scheduleTick();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('./sw.js').catch(function () {}); });
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PHASES: PHASES, VACATIONS: VACATIONS, KICK_DAYS: KICK_DAYS, getState: getState, getDayInfo: getDayInfo, getSeasonYear: getSeasonYear, getCycleMonths: getCycleMonths, getNextKickbox: getNextKickbox, getNextVacation: getNextVacation, buildPhases: buildPhases, buildVacationWindows: buildVacationWindows, countStudyDays: countStudyDays, countKickDays: countKickDays, dayDiff: dayDiff, isoDate: isoDate, parseIso: parseIso, startOfDay: startOfDay, addDays: addDays, formatDayShort: formatDayShort, plural: plural, SUN: SUN, KICKBOX_TIME: KICKBOX_TIME, getSunTimes: getSunTimes, getDaylight: getDaylight, getDaylightState: getDaylightState, fmtClock: fmtClock, fmtDur: fmtDur, isLightAtKickbox: isLightAtKickbox, findFirstLightKickbox: findFirstLightKickbox, shortDateParts: shortDateParts };
    return;
  }

  init();
})();
