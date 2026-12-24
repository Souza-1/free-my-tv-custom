/*
- What the home screen shows, kept in localStorage so it opens with numbers:
-  - the picks: what's trending this week and recent releases, only from the streaming apps on this TV (TMDB, with
-    the person's own free key from config.properties), 3 per hour (up to 6 in Home Settings); without a key, and
-    only once switched on in Home Settings, the week's shows on those apps (TVmaze) instead;
-  - weather, sunrise and sunset (Open-Meteo, every 30 min) and optional crypto prices (Binance, every 5 min).
- Settings changed on the TV (Prefs) win over config.properties, as on Android. Built without a city (--generic), the
- TV's time zone gives the city, and its country the currency and the region (zones.js).
 */
var CONFIG = window.CONFIG || {};

/**
- Weekday and month names for formatDate on TVs without Intl (strings.js), here where translate.py finds them.
- "months" is the form next to a day ("28 октября"), as the catalogues' patterns use it.
 */
I18N.dateNames = function (kind) {
  if (kind === 'months') {
    return [tr('monthday|January'), tr('monthday|February'), tr('monthday|March'), tr('monthday|April'),
      tr('monthday|May'), tr('monthday|June'), tr('monthday|July'), tr('monthday|August'), tr('monthday|September'),
      tr('monthday|October'), tr('monthday|November'), tr('monthday|December')];
  }
  if (kind === 'shortMonths') {
    return [tr('month|Jan'), tr('month|Feb'), tr('month|Mar'), tr('month|Apr'), tr('month|May'), tr('month|Jun'),
      tr('month|Jul'), tr('month|Aug'), tr('month|Sep'), tr('month|Oct'), tr('month|Nov'), tr('month|Dec')];
  }
  if (kind === 'weekdays') {
    return [tr('weekday|Sunday'), tr('weekday|Monday'), tr('weekday|Tuesday'), tr('weekday|Wednesday'),
      tr('weekday|Thursday'), tr('weekday|Friday'), tr('weekday|Saturday')];
  }
  return [tr('weekday|Sun'), tr('weekday|Mon'), tr('weekday|Tue'), tr('weekday|Wed'), tr('weekday|Thu'),
    tr('weekday|Fri'), tr('weekday|Sat')];
};

var Place = (function () {
  'use strict';
  var EURO = /^(AT|BE|BG|CY|DE|EE|ES|FI|FR|GR|HR|IE|IT|LT|LU|LV|MT|NL|PT|SI|SK)$/;

  /** A time zone's main city: {country, lat, lon, name}, or null. */
  function zone(name) {
    var all = window.ZONES || {}, v = all[name], hops = 0;
    while (v && v.charAt(0) === '=' && hops++ < 3) { name = v.slice(1); v = all[name]; }
    if (!v) return null;
    var p = v.split(',');
    return {country: p[0], lat: p[1], lon: p[2], name: p[3] || name.slice(name.lastIndexOf('/') + 1).replace(/_/g, ' ')};
  }

  var tz = zone(TV.zone()), set = CONFIG.latitude !== '' && CONFIG.latitude !== undefined;
  var country = (CONFIG.tmdbRegion || (tz ? tz.country : '') || 'US').toUpperCase();
  return {
    lat: set ? CONFIG.latitude : tz ? tz.lat : '40.7128',
    lon: set ? CONFIG.longitude : tz ? tz.lon : '-74.0060',
    city: CONFIG.city || (!set && tz ? tz.name : ''),
    country: country,
    currency: (CONFIG.currency || (country === 'BR' ? 'BRL' : EURO.test(country) ? 'EUR' : 'USD')).toUpperCase(),
    /** Fahrenheit for TVs in the US (by their time zone, or their language when it doesn't tell). */
    fahrenheit: tz ? tz.country === 'US' : /-US$/i.test(navigator.language || '')
  };
})();

var Prefs = (function () {
  'use strict';
  var KEY = 'fmtv.prefs';
  var v = {};
  try { v = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  function pick(name, fallback) { return v[name] === undefined ? fallback : v[name]; }
  function minuteOfDay(m, fallback) { return typeof m === 'number' && m >= 0 && m < 1440 && m % 1 === 0 ? m : fallback; }
  return {
    version: 0,
    language: function () { return pick('language', CONFIG.language || 'auto'); },
    temperature: function () { return pick('temperature', CONFIG.temperature || 'auto'); },
    theme: function () { return pick('theme', CONFIG.theme || 'auto'); },
    /** The Schedule theme's two times, in minutes since midnight (the end may be the earlier one: dark across midnight). */
    darkFrom: function () { return minuteOfDay(pick('darkFrom', 1140), 1140); },
    darkUntil: function () { return minuteOfDay(pick('darkUntil', 390), 390); },
    /** Background blur: 0 low, 1 medium (how it always was), 2 high, 3 off. */
    blur: function () { var b = pick('blur', 1); return b === 0 || b === 2 || b === 3 ? b : 1; },
    weather: function () { return pick('weather', true); },
    /** OK on the screensaver opens the title it shows, in its app; any other key only closes it (off by default). */
    saverWatch: function () { return pick('saverWatch', false) === true; },
    /** The time at the end of the top buttons' row while the picks show (Home Settings > Small clock, off by default). */
    cornerClock: function () { return pick('cornerClock', false) === true; },
    /** Home Settings > Top of the screen: the picks, or the big clock in their place, as on Android (#89). */
    topClock: function () { return pick('topClock', false) === true; },
    /** Thick focus frame: a white frame around the focused app, on the shelf and in All Apps (#630, off by default). */
    thickFocus: function () { return pick('thickFocus', false) === true; },
    /** What the screensaver shows: 'photos' (the picks' photos, as it always has) or 'clock' (a clock and the weather). */
    saver: function () { return pick('saver', 'photos') === 'clock' ? 'clock' : 'photos'; },
    /** Dimming over the picture, for a dark room: 'off', 'low', 'medium', 'high' or 'auto' (medium at night). */
    dim: function () { return pick('dim', 'off'); },
    /** The weather card's forecast: 'hours' (the next 6 hours) or 'days' (the next 5 days). */
    forecast: function () { return pick('forecast', 'hours') === 'days' ? 'days' : 'hours'; },
    quotes: function () { return pick('quotes', CONFIG.showCrypto !== false); },
    coin: function (i) { var c = pick('coins', null); return c ? c[i] !== false : true; },
    /** Picks per tab: 3 (as it was) up to 6. */
    cards: function () { var n = pick('cards', 3); return n < 3 ? 3 : n > 6 ? 6 : n; },
    /** Cartoons and anime out of the picks (Home Settings), or config.properties' hide_animation. */
    hideAnimation: function () { return pick('hideAnimation', CONFIG.hideAnimation === true) === true; },
    /** The shelf's app ids in order, each once (a shelf saved with repeats, #534, comes back whole), or null. */
    shelf: function () {
      var s = pick('shelf', null);
      if (!(s instanceof Array)) return null;
      var out = [];
      for (var i = 0; i < s.length; i++) if (typeof s[i] === 'string' && out.indexOf(s[i]) < 0) out.push(s[i]);
      return out;
    },
    /** The shelf_apps of the build that last set the shelf, so a new one wins once over the TV's choice. */
    shelfConfig: function () { return pick('shelfConfig', ''); },
    /** LG: come back to Free My TV when an app opened from here is closed (off until turned on, #432). */
    returnApp: function () { return pick('returnApp', false) === true; },
    /** The weather's city, picked on the TV (Home Settings → City), or config.properties' (or the time zone's). */
    city: function () { return pick('city', Place.city); },
    latitude: function () { return pick('latitude', Place.lat); },
    longitude: function () { return pick('longitude', Place.lon); },
    /** The TMDB key typed on the TV (Home Settings → TMDB key), or config.properties' ('' for none). */
    tmdbKey: function () { return String(pick('tmdbKey', CONFIG.tmdbKey || '')).trim(); },
    /** True when the key in use was typed on the TV (Remove takes it back to config.properties'). */
    tmdbKeyOnTV: function () { return v.tmdbKey !== undefined; },
    /** Home Settings > Picks without a key: shows from TVmaze while there's no TMDB key. Off until switched on there:
- it's one more service the TV talks to. */
    keylessPicks: function () { return pick('keylessPicks', false) === true; },
    /** The Watchmode key typed on the TV (Home Settings → Watchmode key), or config.properties' ('' for none). */
    watchmodeKey: function () { return String(pick('watchmodeKey', CONFIG.watchmodeKey || '')).trim(); },
    watchmodeKeyOnTV: function () { return v.watchmodeKey !== undefined; },
    /**
- Home Settings > Posters with ratings: 'off', one of RPDB's free styles ('bar', 'blocks', 'rounded', 'boxes') or
- 'custom' (a key of one's own). Off until picked, or custom where config.properties has an rpdb_key.
     */
    rpdbStyle: function () {
      var s = pick('rpdbStyle', CONFIG.rpdbKey ? 'custom' : 'off');
      return /^(off|bar|blocks|rounded|boxes|custom)$/.test(s) ? s : 'off';
    },
    /** The RPDB key typed on the TV (Home Settings → RPDB key), or config.properties' ('' for none). */
    rpdbKey: function () { return String(pick('rpdbKey', CONFIG.rpdbKey || '')).trim(); },
    rpdbKeyOnTV: function () { return v.rpdbKey !== undefined; },
    setCity: function (name, lat, lon) { v.city = name; v.latitude = lat; v.longitude = lon; save(); this.version++; },
    /** Streaming services (keys like "netflix") whose titles are left out of the picks: hide_services until switched on the TV. */
    serviceOff: function (key) { return pick('servicesOff', CONFIG.hideServices || []).indexOf(key) >= 0; },
    setServiceOff: function (key, off) {
      var list = pick('servicesOff', CONFIG.hideServices || []).filter(function (k) { return k !== key; });
      if (off) list.push(key);
      this.set('servicesOff', list);
    },
    jellyfinServer: function () { return String(pick('jellyfinServer', CONFIG.jellyfinServer || '')).trim(); },
    jellyfinServerOnTV: function () { return v.jellyfinServer !== undefined; },
    openPicks: function () { return pick('openPicks', ['nuvio', 'litefin'].indexOf(CONFIG.openPicksIn) >= 0 ? CONFIG.openPicksIn : 'apps'); },
    /** The input the first top button opens, picked on the TV (Home Settings > Live TV button): 'live' (Live TV),
- 'hdmi1'..'hdmi4' or, on Samsung, 'tvplus' (Samsung TV Plus). */
    boxInput: function () {
      var k = String(pick('boxInput', 'live')).toLowerCase();
      return /^(hdmi[1-4]|tvplus)$/.test(k) ? k : 'live';
    },
    /** The Live TV tile in the drawer's inputs, on until turned off on a TV with no antenna; the first top button
- still opens it. Home Settings > Inputs carries the choice over: this says it only until that's used. */
    liveInput: function () { return pick('liveInput', true) !== false; },
    /** The drawer's inputs in the person's order (Home Settings > Inputs): the shown ones' keys, an input the TV
- no longer lists keeping its place. Null until the editor is used: the TV's own order then. */
    inputsOrder: function () { var a = pick('inputsOrder', null); return a instanceof Array ? a : null; },
    /** The inputs hidden in Home Settings > Inputs; until that's used, the Live TV switch above is this list. */
    inputsHidden: function () {
      var a = pick('inputsHidden', null);
      return a instanceof Array ? a : (this.liveInput() ? [] : ['live']);
    },
    /** Samsung: Home pressed in an app opened from here brings Free My TV back (a build with samsung_home_button, until
- turned off on the TV; otherwise Smart Hub's Home). */
    homeReturns: function () { return pick('homeReturns', CONFIG.homeButton === true) === true; },
    /** Home Settings > Clock: '24' or '12', or 'auto' for the language's own; config.properties' clock_format until
- it's picked on the TV. */
    clockFormat: function () {
      var c = String(pick('clockFormat', CONFIG.clockFormat));
      return c === '24' || c === '12' ? c : 'auto';
    },
    set: function (name, value) { v[name] = value; save(); this.version++; },
    setCoin: function (i, on) {
      var c = (pick('coins', null) || [true, true, true, true]).slice();
      c[i] = on;
      this.set('coins', c);
    }
  };
})();

var Data = (function () {
  'use strict';

  function store(key, value) { try { localStorage.setItem('fmtv.' + key, JSON.stringify(value)); } catch (e) {} }
  function stored(key) { try { return JSON.parse(localStorage.getItem('fmtv.' + key)); } catch (e) { return null; } }

  /** GET a JSON document; done(error, json). */
  function get(url, headers, done) {
    var x = new XMLHttpRequest();
    var over = false;
    x.open('GET', url, true);
    x.timeout = 10000;
    for (var h in headers) if (headers.hasOwnProperty(h)) x.setRequestHeader(h, headers[h]);
    x.onreadystatechange = function () {
      if (x.readyState !== 4 || over) return;
      over = true;
      if (x.status !== 200) { done(new Error(x.status === 401 ? 'TMDB rejected the key' : 'HTTP ' + x.status)); return; }
      var json;
      try { json = JSON.parse(x.responseText); } catch (e) { done(e); return; }
      done(null, json);
    };
    x.ontimeout = x.onerror = function () { if (!over) { over = true; done(new Error('no connection')); } };
    x.send();
  }

  function getMeteo(path, done) {
    get('https://' + path, {}, function (err, body) {
      if (err && /^(no connection|HTTP 0)$/.test(err.message)) {
        get('http://' + path, {}, done);
        return;
      }
      done(err, body);
    });
  }

  var listeners = [];
  function changed() { for (var i = 0; i < listeners.length; i++) listeners[i](); }

  // MARK: - Weather

  function place() { return Prefs.latitude() + ',' + Prefs.longitude(); }
  var QUERY = '&current=temperature_2m,weather_code,is_day'
      + '&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,weather_code,uv_index_max'
      + '&minutely_15=precipitation,precipitation_probability&forecast_minutely_15=14'
      + '&hourly=temperature_2m,weather_code,is_day&timezone=auto&forecast_days=6&forecast_hours=48';
  var weather = null, weatherAt = 0, fetchingWeather = false;
  (function () {
    var w = stored('weather');
    if (w && w.place === place()) { weather = parseWeather(w.body); weatherAt = w.query === QUERY ? w.at : 0; }
  })();

  function localTime(iso, offsetSeconds) {
    var m = /^(\d+)-(\d+)-(\d+)T(\d+):(\d+)/.exec(iso || '');
    if (!m) return 0;
    return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) - offsetSeconds * 1000;
  }

  function parseWeather(o) {
    if (!o || !o.current) return null;
    var off = o.utc_offset_seconds || 0, dl = o.daily, now = Date.now();
    var w = {
      temp: o.current.temperature_2m, code: o.current.weather_code, isDay: o.current.is_day !== 0,
      max: dl.temperature_2m_max[0], min: dl.temperature_2m_min[0],
      uv: dl.uv_index_max ? dl.uv_index_max[0] : null,
      sunrise: localTime(dl.sunrise[0], off), sunset: localTime(dl.sunset[0], off), hours: [], days: []
    };
    var mr = o.minutely_15;
    if (mr && mr.time) {
      w.steps = [];
      for (var k = 0; k < mr.time.length; k++) {
        var pr = mr.precipitation_probability ? mr.precipitation_probability[k] || 0 : 0;
        var mm = mr.precipitation ? mr.precipitation[k] || 0 : 0;
        w.steps.push([localTime(mr.time[k], off), pr >= 50 || mm >= 0.2]);
      }
    }
    var hr = o.hourly;
    for (var i = 0; hr && i < hr.time.length && w.hours.length < 6; i++) {
      var at = localTime(hr.time[i], off);
      if (at <= now) continue;
      w.hours.push({at: at, temp: hr.temperature_2m[i], code: hr.weather_code[i], day: !hr.is_day || hr.is_day[i] !== 0});
    }
    for (var j = 0; dl.weather_code && j < dl.time.length && w.days.length < 5; j++) {
      if (localTime(dl.time[j] + 'T12:00', off) - 12 * 3600000 <= now) continue;
      var p = dl.time[j].split('-');
      w.days.push({at: new Date(+p[0], p[1] - 1, +p[2], 12).getTime(), max: dl.temperature_2m_max[j],
        min: dl.temperature_2m_min[j], code: dl.weather_code[j]});
    }
    return w;
  }

  function rainIn(now) {
    var s = weather && weather.steps, STEP = 15 * 60000, end = now + 2 * 3600000;
    if (!s || !s.length) return null;
    for (var i = 0; i < s.length && s[i][0] < end; i++) {
      if (s[i][0] + STEP <= now) continue;
      if (s[i][1]) return Math.max(0, Math.round((s[i][0] - now) / 60000));
    }
    return s[s.length - 1][0] + STEP >= end ? -1 : null;
  }

  function refreshWeather() {
    var now = Date.now();
    if (fetchingWeather || (now - weatherAt < 30 * 60000 && now >= weatherAt)) return;
    fetchingWeather = true;
    var at = place();
    getMeteo('api.open-meteo.com/v1/forecast?latitude=' + Prefs.latitude() + '&longitude=' + Prefs.longitude() + QUERY, function (err, body) {
      fetchingWeather = false;
      if (at !== place()) { refreshWeather(); return; }
      if (err) return;
      weather = parseWeather(body);
      weatherAt = Date.now();
      store('weather', {place: at, body: body, at: weatherAt, query: QUERY});
      changed();
    });
  }

  // MARK: - Air quality

  var AIR_QUERY = 'current=us_aqi,pm2_5&timezone=auto';
  var air = null, airAt = 0, airTried = 0, fetchingAir = false;
  (function () {
    var a = stored('air');
    if (a && a.place === place() && a.query === AIR_QUERY) { air = a.body; airAt = a.at; }
  })();

  function refreshAir() {
    var now = Date.now();
    if (!Prefs.weather() || fetchingAir || (now - airAt < 30 * 60000 && now >= airAt) || (now - airTried < 5 * 60000 && now >= airTried)) return;
    airTried = now;
    fetchingAir = true;
    var at = place();
    getMeteo('air-quality-api.open-meteo.com/v1/air-quality?latitude=' + Prefs.latitude() + '&longitude='
        + Prefs.longitude() + '&' + AIR_QUERY, function (err, body) {
      fetchingAir = false;
      if (at !== place()) { refreshAir(); return; }
      if (err || !body || !body.current) return;
      air = {aqi: body.current.us_aqi, pm25: body.current.pm2_5, at: Date.now()};
      airAt = air.at;
      store('air', {place: at, body: air, at: airAt, query: AIR_QUERY});
      changed();
    });
  }

  function findCity(name, done) {
    var lang = I18N.lang.replace(/-.*/, '');
    getMeteo('geocoding-api.open-meteo.com/v1/search?count=10&format=json&language=' + lang + '&name='
        + encodeURIComponent(name.trim()), function (err, body) {
      if (err) { done(err); return; }
      var results = (body && body.results) || [], out = [], seen = {};
      for (var i = 0; i < results.length; i++) {
        var r = results[i], city = r.name || '';
        if (!city || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') continue;
        var label = city, parts = [r.admin1, r.country];
        for (var j = 0; j < parts.length; j++) if (parts[j] && parts[j] !== city) label += ', ' + parts[j];
        if (seen['#' + label]) continue;
        seen['#' + label] = true;
        out.push({label: label, city: city, lat: r.latitude.toFixed(4), lon: r.longitude.toFixed(4)});
      }
      done(null, out);
    });
  }

  // MARK: - Agenda (Google Calendar bridge on LAN)

  var AGENDA_URL = (window.FMT_AGENDA_URL || (function () {
    try { return localStorage.getItem('fmt_agenda_url') || ''; } catch (e) { return ''; }
  })());
  var agendaData = { updatedAt: 0, todayLabel: '', monthLabel: '', today: [], month: [] };
  var agendaAt = 0, fetchingAgenda = false, fetchingAgendaAt = 0, agendaLastAttemptAt = 0, agendaStatus = '';
  var agendaRetryTimer = 0;

  (function loadStoredAgenda() {
    var cached = stored('agenda');
    if (cached && cached.body) {
      agendaData = cached.body;
      agendaAt = cached.at || 0;
      agendaStatus = 'cache';
    }
  })();

  function agendaUrl() {
    return window.FMT_AGENDA_URL || (function () {
      try { return localStorage.getItem('fmt_agenda_url') || ''; } catch (e) { return ''; }
    })() || AGENDA_URL;
  }

  function refreshAgenda(force, attempt) {
    var tryNum = typeof attempt === 'number' ? attempt : 0;
    var url = agendaUrl();
    if (!url) {
      if (agendaStatus !== 'sem URL') { agendaStatus = 'sem URL'; changed(); }
      return;
    }
    var now = Date.now();
    // Evita lock eterno se algum WebKit antigo nao disparar callback final.
    if (fetchingAgenda && (now - fetchingAgendaAt < 15000) && now >= fetchingAgendaAt) return;
    // Debounce de chamadas duplicadas em rajada (reopened + visibilitychange + openDrawer).
    if (tryNum === 0 && agendaLastAttemptAt > 0 && now >= agendaLastAttemptAt && (now - agendaLastAttemptAt < 1500)) return;
    if (!force && tryNum === 0 && agendaAt > 0 && now >= agendaAt && (now - agendaAt < 30000)) return;
    if (agendaRetryTimer) { clearTimeout(agendaRetryTimer); agendaRetryTimer = 0; }
    fetchingAgenda = true;
    fetchingAgendaAt = now;
    agendaLastAttemptAt = now;
    if (tryNum === 0 && (!agendaStatus || agendaStatus === 'cache' || agendaStatus === 'timeout' || agendaStatus === 'HTTP 0' || agendaStatus === 'network/CORS')) {
      agendaStatus = 'sync…';
      changed();
    } else if (tryNum > 0) {
      agendaStatus = 'retry…';
      changed();
    }
    var sep = url.indexOf('?') >= 0 ? '&' : '?';
    var reqUrl = url + sep + '_t=' + now;
    var x = new XMLHttpRequest();
    var over = false, fallbackTimer = 0, watchdogTimer = 0, outcome = '';
    function clearTimers() {
      if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = 0; }
      if (watchdogTimer) { clearTimeout(watchdogTimer); watchdogTimer = 0; }
    }
    function scheduleRetry(reason) {
      if (tryNum >= 1) return false;
      if (reason !== 'timeout' && reason !== 'network/CORS' && reason !== 'HTTP 0' && reason !== 'HTTP 503') return false;
      agendaRetryTimer = setTimeout(function () {
        agendaRetryTimer = 0;
        refreshAgenda(true, tryNum + 1);
      }, 1500);
      return true;
    }
    function finish(statusLabel, parsed, isStalePayload) {
      if (over) return;
      over = true;
      clearTimers();
      fetchingAgenda = false;
      fetchingAgendaAt = 0;
      if (!parsed && scheduleRetry(statusLabel)) {
        agendaStatus = 'retry…';
        changed();
        return;
      }
      agendaStatus = statusLabel;
      if (parsed) {
        agendaData = {
          updatedAt: parsed.updatedAt || Date.now(),
          todayLabel: parsed.todayLabel || '',
          monthLabel: parsed.monthLabel || '',
          today: parsed.today instanceof Array ? parsed.today : [],
          month: parsed.month instanceof Array ? parsed.month : []
        };
        if (isStalePayload) {
          var parsedTs = Date.parse(parsed.updatedAt || '');
          if (isFinite(parsedTs) && parsedTs > 0) agendaAt = parsedTs;
        } else {
          agendaAt = Date.now();
        }
        store('agenda', { body: agendaData, at: agendaAt });
      }
      changed();
    }
    function classifyZero(kind) {
      if (!outcome) outcome = kind;
      finish(outcome, null, false);
    }
    function readCacheHeader() {
      try { return String(x.getResponseHeader('X-Agenda-Cache') || '').toLowerCase(); } catch (e) { return ''; }
    }
    try {
      x.open('GET', reqUrl, true);
      x.timeout = 12000;
      // Fallback para WebKit antigo que ignora x.timeout.
      watchdogTimer = setTimeout(function () {
        if (over) return;
        outcome = 'timeout';
        try { x.abort(); } catch (e) {}
        finish('timeout', null, false);
      }, 13000);
      x.onreadystatechange = function () {
        if (x.readyState !== 4 || over) return;
        var st = x.status;
        var text = x.responseText || '';
        if (st === 200 || (st === 0 && text.replace(/^\s+/, '').charAt(0) === '{')) {
          var parsed;
          try { parsed = JSON.parse(text); } catch (e) { finish('parse err', null, false); return; }
          var cacheHdr = readCacheHeader();
          var cacheState = String(cacheHdr || parsed.cacheState || 'fresh').toLowerCase();
          var isStale = cacheState === 'stale';
          var okLabel = st === 0 ? (isStale ? 'stale 0' : 'HTTP 0 OK') : (isStale ? 'stale 200' : 'HTTP 200');
          finish(okLabel, parsed, isStale);
          return;
        }
        if (st > 0) {
          finish('HTTP ' + st, null, false);
          return;
        }
        // st === 0: no WebKit/Chromium readyState 4 chega ANTES de ontimeout/onabort/onerror.
        // Aguarda um tick para preservar a causa real em vez de mascarar tudo como "HTTP 0".
        if (!fallbackTimer) {
          fallbackTimer = setTimeout(function () {
            classifyZero('HTTP 0');
          }, 120);
        }
      };
      x.ontimeout = function () { classifyZero('timeout'); };
      x.onabort = function () { classifyZero('abort'); };
      x.onerror = function () { classifyZero(x.status ? 'HTTP ' + x.status : 'network/CORS'); };
      x.send();
    } catch (e) {
      finish('network/CORS', null, false);
    }
  }

  // MARK: - Prices (kept for compatibility, disabled in refresh/settingsChanged)

  var COINS = ['BTC', 'ETH', 'SOL', 'USDT'];
  var CURRENCY = Place.currency;
  var FX = 'USDT' + CURRENCY, inFx = false;
  var QUOTE = CURRENCY === 'USD' ? 'USDT' : CURRENCY;
  function inDollars() {
    store('dollarsFor', CURRENCY);
    CURRENCY = 'USD';
    QUOTE = 'USDT';
    inFx = false;
  }
  function fromUsdt() {
    inFx = true;
    QUOTE = 'USDT';
  }
  function halted(list) {
    for (var i = 0; list && i < list.length; i++) if (list[i].closeTime > 0 && Date.now() - list[i].closeTime > 864e5) return true;
    return false;
  }
  if (stored('dollarsFor') === CURRENCY && CURRENCY !== 'USD') {
    CURRENCY = 'USD';
    QUOTE = 'USDT';
  } else if (stored('fxFor') === CURRENCY && CURRENCY !== 'USD') {
    fromUsdt();
  }
  var prices = [NaN, NaN, NaN, NaN], changes = [NaN, NaN, NaN, NaN], pricesAt = 0, fetchingPrices = false;

  function dollarRow() {
    return CURRENCY !== 'USD' && (CURRENCY === 'BRL' || inFx);
  }

  function activeCoins() {
    var out = [];
    if (!Prefs.quotes()) return out;
    for (var i = 0; i < COINS.length; i++) if (Prefs.coin(i) && (i < 3 || dollarRow())) out.push(i);
    return out;
  }

  function parsePrices(list) {
    var found = 0, fx = NaN, fxOpen = NaN, got = [false, false, false, false];
    for (var i = 0; list && i < list.length; i++) {
      if (inFx && list[i].symbol === FX) {
        fx = parseFloat(list[i].lastPrice);
        fxOpen = parseFloat(list[i].openPrice);
        continue;
      }
      for (var k = 0; k < COINS.length; k++) {
        if (list[i].symbol !== COINS[k] + QUOTE) continue;
        found++;
        var last = parseFloat(list[i].lastPrice), open = parseFloat(list[i].openPrice);
        prices[k] = last;
        changes[k] = open > 0 ? (last - open) / open * 100 : NaN;
        got[k] = true;
      }
    }
    if (inFx) {
      if (!(fx > 0)) return 0;
      for (var c = 0; c < 3; c++) if (got[c]) prices[c] *= fx;
      prices[3] = fx;
      changes[3] = fxOpen > 0 ? (fx - fxOpen) / fxOpen * 100 : NaN;
      return found + 1;
    }
    return found;
  }

  (function () {
    var p = stored('prices');
    if (p && p.quote === (inFx ? FX : QUOTE) && parsePrices(p.body)) pricesAt = p.at;
  })();

  function refreshPrices() {
    var coins = activeCoins(), now = Date.now(), symbols = [];
    if (!coins.length || fetchingPrices || (now - pricesAt < 5 * 60000 && now >= pricesAt)) return;
    fetchingPrices = true;
    for (var i = 0; i < coins.length; i++) if (!(inFx && coins[i] === 3)) symbols.push('%22' + COINS[coins[i]] + QUOTE + '%22');
    if (inFx) symbols.push('%22' + FX + '%22');
    var path = '/api/v3/ticker/24hr?type=MINI&symbols=%5B' + symbols.join(',') + '%5D';
    var hosts = ['https://api.binance.com', 'https://data-api.binance.vision', 'https://api.binance.us'];
    (function next(h, refused) {
      get(hosts[h] + path, {}, function (err, body) {
        if (err && err.message === 'HTTP 400' && (inFx || QUOTE !== 'USDT') && (h < 2 || refused)) {
          fetchingPrices = false;
          if (inFx) inDollars(); else fromUsdt();
          refreshPrices();
          return;
        }
        if (!err && !inFx && QUOTE !== 'USDT' && halted(body)) { fetchingPrices = false; CURRENCY = 'USD'; QUOTE = 'USDT'; refreshPrices(); return; }
        if (err || !parsePrices(body)) {
          var refusal = !!err && err.message === 'HTTP 451';
          if (h + 1 < hosts.length && !(err && err.message === 'HTTP 400')) next(refusal ? 2 : h + 1, refused || refusal);
          else fetchingPrices = false;
          return;
        }
        fetchingPrices = false;
        pricesAt = Date.now();
        store('prices', {quote: inFx ? FX : QUOTE, body: body, at: pricesAt});
        if (inFx) store('fxFor', CURRENCY);
        changed();
      });
    })(0);
  }

  // MARK: - Picks (TMDB)

  var KEY = Prefs.tmdbKey();
  var REGION = Place.country;
  var API = 'https://api.tmdb.org/3';

  var SERVICES = [
    ['netflix', 'netflix', /^netflix$/, /netflix/i, 'Netflix'],
    ['prime video', 'prime', /^amazon$/, /prime video|^amazon( instant)? video$/i, 'Prime Video'],
    ['disney', 'disney', /disney/, /disney/i, 'Disney+'],
    ['hulu', 'hulu', /^hulu/, /hulu/i, 'Hulu'],
    ['paramount', 'paramount', /paramount|cbs/, /paramount/i, 'Paramount+'],
    ['peacock', 'peacock', /peacock/, /peacock/i, 'Peacock'],
    ['globoplay', 'globoplay', /globoplay/, /globoplay/i, 'Globoplay'],
    ['max', 'max', /hbo|wbd|\.max/, /^(hbo )?max$|hbo max/i, 'Max'],
    ['apple tv', 'appletv', /appletv|apple\.tv/, /apple tv/i, 'Apple TV'],
    ['hotstar', 'hotstar', /hotstar/, /hotstar/i, 'JioHotstar'],
    ['crunchyroll', 'crunchyroll', /crunchyroll/, /crunchyroll/i, 'Crunchyroll'],
    ['now tv', 'now', /nowtv|now\.tv/, /^now( tv)?$/i, 'NOW'],
    ['canal+', 'canalplus', /mycanal|canal[. _-]*plus/i, /mycanal|canal\s*\+|canal plus/i, 'CANAL+']
  ];

  var installed = [];

  function usable(key) { return !!appFor(key) && !Prefs.serviceOff(key); }

  function litefin() {
    if (TV.name !== 'webos') return null;
    for (var i = 0; i < installed.length; i++) if (/litefin/i.test(installed[i].id) || /^litefin\b/i.test(installed[i].title)) return installed[i];
    return null;
  }

  function jellyfinPicks() { return !!KEY && Prefs.openPicks() === 'litefin' && !!litefin() && Jellyfin.signedIn(); }

  function services() {
    var out = [];
    for (var s = 0; s < SERVICES.length; s++) if (appFor(SERVICES[s][1])) out.push({key: SERVICES[s][1], name: SERVICES[s][4]});
    return out;
  }

  function appFor(key) {
    for (var s = 0; s < SERVICES.length; s++) {
      if (SERVICES[s][1] !== key) continue;
      for (var i = 0; i < installed.length; i++) {
        if (SERVICES[s][2].test(installed[i].id) || SERVICES[s][3].test(installed[i].title)) return installed[i];
      }
    }
    return null;
  }

  function service(providerName, providerId) {
    var n = (providerName || '').toLowerCase();
    if (n.indexOf(' channel') >= 0) return null;
    for (var i = 0; i < SERVICES.length; i++) {
      var s = SERVICES[i];
      if (s[1] === 'appletv' && providerId !== 350) continue;
      if (s[0] === 'max' ? /\bmax\b/.test(n) : n.indexOf(s[0]) >= 0) return s;
    }
    return null;
  }

  // MARK: - Kids picks (kids_picks)

  var KIDS = CONFIG.kidsPicks === true;
  var KIDS_RATINGS = {'L': true, 'AL': true, 'LIVRE': true, '10': true};
  var KIDS_OUT = [27, 53, 80];
  var RATING_DAYS = 30, RATINGS_KEPT = 600;
  var ratings = KIDS ? (stored('ratings') || {}) : {};

  function badGenre(ids) {
    for (var i = 0; ids && i < ids.length; i++) if (KIDS_OUT.indexOf(ids[i]) >= 0) return true;
    return false;
  }

  function ratingsPart(kind) { return kind === 'movie' ? 'release_dates' : 'content_ratings'; }

  function brAllowed(o, kind) {
    var list = kind === 'movie' ? o.release_dates && o.release_dates.results : o.content_ratings && o.content_ratings.results;
    var found = false;
    for (var i = 0; list && i < list.length; i++) {
      if (list[i].iso_3166_1 !== 'BR') continue;
      var entries = kind === 'movie' ? list[i].release_dates || [] : [list[i]];
      for (var j = 0; j < entries.length; j++) {
        var c = String((kind === 'movie' ? entries[j].certification : entries[j].rating) || '').replace(/^\s+|\s+$/g, '').toUpperCase();
        if (!c) continue;
        if (!KIDS_RATINGS[c]) return false;
        found = true;
      }
    }
    return found;
  }

  function noteKids(p, o) {
    var genres = (o.genre_ids || []).slice();
    for (var i = 0; o.genres && i < o.genres.length; i++) genres.push(o.genres[i].id);
    var ok = !o.adult && !badGenre(genres) && brAllowed(o, p.kind);
    ratings[keyOf(p)] = {ok: ok, at: Date.now()};
    var ids = Object.keys(ratings);
    if (ids.length > RATINGS_KEPT) {
      ids.sort(function (a, b) { return ratings[a].at - ratings[b].at; });
      for (var d = 0; d < ids.length - RATINGS_KEPT; d++) delete ratings[ids[d]];
    }
    store('ratings', ratings);
    return ok;
  }

  function kidsOk(p) { var c = ratings[keyOf(p)]; return !!(c && c.ok); }

  function kidsCheck(p, done) {
    var c = ratings[keyOf(p)], t = Date.now();
    if (c && t >= c.at && t - c.at < RATING_DAYS * 86400000) { done(c.ok); return; }
    tmdb('/' + p.kind + '/' + p.id + '?append_to_response=' + ratingsPart(p.kind), function (err, o) {
      done(!err && !!o && noteKids(p, o));
    });
  }

  function kidsOnly(list, done) {
    if (!KIDS) { done(list); return; }
    var out = [];
    each(list, function (p, next) { kidsCheck(p, function (ok) { if (ok) out.push(p); next(); }); }, function () { done(out); });
  }

  function tmdb(path, done, key) {
    key = key || KEY;
    var bearer = key.indexOf('eyJ') === 0;
    var url = API + path + (bearer ? '' : (path.indexOf('?') >= 0 ? '&' : '?') + 'api_key=' + encodeURIComponent(key));
    get(url, bearer ? {Authorization: 'Bearer ' + key, Accept: 'application/json'} : {Accept: 'application/json'}, done);
  }

  // MARK: - Watchmode

  var WATCHMODE = 'https://api.watchmode.com/v1', wmRefused = false, wmRetryAt = 0;
  var WM_KEPT = 400;

  function titleLink(p, done) {
    var key = Prefs.watchmodeKey();
    if (!key || wmRefused || !p || !p.app || !(p.id > 0) || Date.now() < wmRetryAt) { done(''); return; }
    var links = stored('wm') || {}, id = p.kind + ':' + p.id + ':' + p.app;
    if (typeof links[id] === 'string') { done(links[id]); return; }
    var answered = false;
    function answer(link) { if (!answered) { answered = true; done(link); } }
    setTimeout(function () { answer(''); }, 4000);
    function keep(link) {
      links = stored('wm') || {};
      links[id] = link;
      var ids = Object.keys(links);
      for (var d = 0; d < ids.length - WM_KEPT; d++) delete links[ids[d]];
      store('wm', links);
      answer(link);
    }
    function failed(e) {
      if (e && /rejected/.test(e.message)) wmRefused = true;
      else wmRetryAt = Date.now() + 10 * 60000;
      answer('');
    }
    var k = '&apiKey=' + encodeURIComponent(key);
    get(WATCHMODE + '/search/?search_field=tmdb_' + p.kind + '_id&search_value=' + p.id + k, {}, function (e, r) {
      if (e) { failed(e); return; }
      var found = r && r.title_results && r.title_results[0];
      if (!found) { keep(''); return; }
      get(WATCHMODE + '/title/' + found.id + '/sources/?regions=' + REGION + k, {}, function (e2, sources) {
        if (e2) { failed(e2); return; }
        keep(sourceLink(sources || [], p.app));
      });
    });
  }

  function sourceLink(sources, app) {
    var want = '';
    for (var s = 0; s < SERVICES.length; s++) if (SERVICES[s][1] === app) want = SERVICES[s][0].replace(/ /g, '');
    if (!want) return '';
    for (var i = 0; i < sources.length; i++) {
      var words = String(sources[i].name || '').toLowerCase(), name = words.replace(/ /g, '');
      var resold = name.indexOf('channel') >= 0 || name.indexOf('(via') >= 0;
      var same = !resold && (want === 'max' ? /\bmax\b/.test(words) : name.indexOf(want) >= 0);
      var url = String(sources[i].web_url || '');
      if (same && sources[i].type === 'sub' && url.indexOf('https://') === 0) return url;
    }
    return '';
  }

  function checkWatchmodeKey(key, done) {
    get(WATCHMODE + '/status/?apiKey=' + encodeURIComponent(key), {}, function (err) {
      if (err && /rejected/.test(err.message)) err.rejected = true;
      done(err || null);
    });
  }

  // MARK: - RPDB

  var RPDB = 'https://api.ratingposterdb.com/';
  var RPDB_FREE = {bar: 't0-free-rpdb', blocks: 't0-free-rpdb-blocks', rounded: 't0-free-rpdb-rounded-blocks', boxes: 't0-free-rpdb-boxes'};

  function rpdbKey() {
    var style = Prefs.rpdbStyle();
    return style === 'custom' ? Prefs.rpdbKey() : RPDB_FREE[style] || '';
  }

  var rpdbFailed = {}, rpdbFailures = 0;

  function rpdbPoster(p) {
    var key = rpdbKey();
    if (!key || !(p.id > 0) || (p.kind !== 'movie' && p.kind !== 'tv')) return '';
    var address = RPDB + encodeURIComponent(key) + '/tmdb/poster-default/' + (p.kind === 'tv' ? 'series-' : 'movie-') + p.id + '.jpg?fallback=true';
    var since = Date.now() - rpdbFailed[address];
    return since >= 0 && since < 3600000 ? '' : address;
  }

  function checkRpdbKey(key, done) {
    get(RPDB + encodeURIComponent(key) + '/isValid', {}, function (err, r) {
      if (err && /403|rejected/.test(err.message)) err.rejected = true;
      done(err || (r && r.valid === false ? {rejected: true, message: 'invalid'} : null));
    });
  }

  function checkKey(key, done) {
    tmdb('/configuration', function (err) {
      if (err && /rejected/.test(err.message)) err.rejected = true;
      done(err || null);
    }, key);
  }

  var cache = stored('recs') || {};
  var picks = cache.picks || [], listAt = cache.listAt || 0, period = cache.period, listLang = cache.lang || '', stamp = cache.stamp || '';
  var traktActivity = cache.traktActivity || '', traktCheckedAt = cache.traktCheckedAt || 0;
  var serverActivity = cache.serverActivity || '', serverCheckedAt = cache.serverCheckedAt || 0;
  var fetchingRecs = false, failedAt = 0, failedFor = '', recsError = '';

  function saveRecs() {
    store('recs', {picks: picks, listAt: listAt, period: period, lang: listLang, stamp: stamp, traktActivity: traktActivity, traktCheckedAt: traktCheckedAt,
      serverActivity: serverActivity, serverCheckedAt: serverCheckedAt});
  }

  function hourPeriod(d) {
    var h = d.getHours();
    return h >= 5 && h < 12 ? 0 : h >= 12 && h < 18 ? 1 : 2;
  }

  function sourceStamp() {
    var s = KEY.length + ':' + KEY.slice(-6) + ':' + REGION + (Prefs.hideAnimation() ? ':no-animation' : '') + (KIDS ? ':kids' : '')
        + (Trakt.stamp() ? ':' + Trakt.stamp() : '') + (jellyfinPicks() ? ':' + Jellyfin.stamp() : '');
    for (var i = 0; i < SERVICES.length; i++) s += usable(SERVICES[i][1]) ? '1' : '0';
    return s;
  }

  function franchise(title) {
    var t = (title || '').toLowerCase(), cut = t.indexOf(':');
    if (cut < 0) cut = t.indexOf(' - ');
    return (cut > 0 ? t.slice(0, cut) : t).replace(/^\s+|\s+$/g, '');
  }

  function serverFailed() {
    if (!failedAt || failedFor !== sourceStamp()) return false;
    for (var i = 0; i < picks.length; i++) if (picks[i].source === 'jellyfin') return false;
    return true;
  }

  function now(kind) {
    var progress = [], liked = [], list = [], keyless = !KEY, server = jellyfinPicks() && !serverFailed();
    if (keyless && (KIDS || !Prefs.keylessPicks())) return list;
    for (var i = 0; i < picks.length; i++) {
      var p = picks[i];
      if ((p.source === 'tvmaze') !== keyless) continue;
      if ((p.source === 'jellyfin') !== server) continue;
      if (KIDS && !kidsOk(p)) continue;
      if ((kind === null || kind === p.kind) && (!p.detailed || server || (p.app && usable(p.app)))) {
        (p.mine === 'progress' ? progress : p.mine === 'liked' ? liked : list).push(p);
      }
    }
    var hour = Math.floor(Date.now() / 3600000), out = [], seen = {}, n = Prefs.cards();
    function take(from, start, max) {
      for (var j = 0; j < from.length && out.length < max; j++) {
        var q = from[(start + j) % from.length], f = franchise(q.title);
        if (!seen[f]) { seen[f] = true; out.push(q); }
      }
    }
    take(progress, 0, Math.max(1, Math.floor(n * 2 / 5)));
    take(liked, hour * n, Math.max(2, Math.floor(n * 3 / 5)));
    take(list, hour * n, n);
    take(progress, 0, n);
    take(liked, hour * n, n);
    return out;
  }

  function lang() {
    if (I18N.lang === 'es') return /-ES\b/i.test(navigator.language || '') ? 'es-ES' : 'es-MX';
    if (I18N.lang === 'de') return 'de-DE';
    return I18N.locale().replace(/-u-.*$/, '');
  }

  function day(offset) {
    var d = new Date(Date.now() + offset * 86400000);
    function two(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }

  function genre(name) {
    switch (name) {
      case 'Action & Adventure': return tr('genre|Action & Adventure');
      case 'Sci-Fi & Fantasy': return tr('genre|Sci-Fi & Fantasy');
      case 'War & Politics': return tr('genre|War & Politics');
      case 'Kids': return tr('genre|Kids');
      case 'News': return tr('genre|News');
      case 'Soap': return tr('genre|Soap');
      case 'Talk': return tr('genre|Talk');
      default: return name;
    }
  }

  function bestBackdrop(images) {
    var list = images && images.backdrops, best = null, score = -1;
    for (var i = 0; list && i < list.length; i++) {
      var b = list[i];
      if (!b.file_path) continue;
      var s = (b.iso_639_1 === null ? 1e7 : 0) + Math.min(b.width || 0, 3840) * 100 + (b.vote_average || 0);
      if (s > score) { score = s; best = b.file_path; }
    }
    return best;
  }

  function details(p, done) {
    tmdb('/' + p.kind + '/' + p.id + '?language=' + lang() + '&append_to_response=watch/providers,images'
        + (KIDS ? ',' + ratingsPart(p.kind) : '') + '&include_image_language=null,' + I18N.base + ',en', function (err, o) {
      if (err) { done(err); return; }
      if (KIDS) noteKids(p, o);
      var best = bestBackdrop(o.images);
      if (best) p.backdrop = best;
      if (o.poster_path) p.poster = o.poster_path;
      var parts = [];
      if (p.kind === 'tv') parts.push(tr('Series'));
      if (o.genres && o.genres.length) {
        parts.push(genre(o.genres[0].name));
      }
      if (p.kind === 'movie' && o.runtime > 0) {
        var h = Math.floor(o.runtime / 60), m = o.runtime % 60;
        parts.push(h ? trf('{h}h {m}m', {h: h, m: m}) : trf('{m}m', {m: m}));
      } else if (p.kind === 'tv' && o.number_of_seasons > 0) {
        parts.push(plural('plural|one:{n} season|other:{n} seasons', o.number_of_seasons));
      }
      p.animated = animated({genre_ids: (o.genres || []).map(function (g) { return g.id; })});
      p.app = null;
      if (p.source === 'jellyfin') {
        parts.push(I18N.name('Jellyfin'));
      } else {
        var wp = o['watch/providers'], here = wp && wp.results && wp.results[REGION], flat = here && here.flatrate;
        for (var i = 0; flat && i < flat.length && !p.app; i++) {
          var s = service(flat[i].provider_name, flat[i].provider_id);
          if (s && usable(s[1])) { p.app = s[1]; p.service = s[4]; }
        }
        if (p.service && p.app) parts.push(I18N.name(p.service));
      }
      if (p.tag) parts.unshift(p.tag);
      p.meta = parts.join(' · ');
      title(p, o, function () {
        p.detailed = true;
        done(null);
      });
    });
  }

  function title(p, o, done) {
    var field = p.kind === 'movie' ? 'title' : 'name', own = o[field] || p.title;
    p.title = own;
    if (I18N.lang === 'en' || !own || own !== o['original_' + field] || o.original_language === I18N.base
        || o.original_language === 'en') { done(); return; }
    tmdb('/' + p.kind + '/' + p.id + '?language=en-US', function (err, en) {
      if (!err && en && en[field]) p.title = en[field];
      done();
    });
  }

  var ANIMATION = 16;

  function animated(o) {
    for (var i = 0; o.genre_ids && i < o.genre_ids.length; i++) if (o.genre_ids[i] === ANIMATION) return true;
    return false;
  }

  function addPick(list, o, kind) {
    if (!o.backdrop_path) return;
    if (Prefs.hideAnimation() && animated(o)) return;
    if (KIDS && (o.adult || badGenre(o.genre_ids))) return;
    list.push(onServer({id: o.id, kind: kind, title: kind === 'movie' ? o.title : o.name, backdrop: o.backdrop_path, poster: o.poster_path || '', meta: '', app: null, detailed: false}));
  }

  var serverItems = null;

  function onServer(p) {
    var item = serverItems && serverItems[keyOf(p)];
    if (item) { p.source = 'jellyfin'; p.jellyfinId = item; }
    return p;
  }

  function wanted(p) { return serverItems ? p.source === 'jellyfin' : !!p.app; }

  function keyOf(p) { return p.kind + ':' + p.id; }

  function alternate(out, seen, a, b, max) {
    for (var i = 0; i < Math.max(a.length, b.length) && out.length < max; i++) {
      if (i < a.length && !seen[keyOf(a[i])]) { seen[keyOf(a[i])] = true; out.push(a[i]); }
      if (i < b.length && out.length < max && !seen[keyOf(b[i])]) { seen[keyOf(b[i])] = true; out.push(b[i]); }
    }
  }

  function each(items, fn, done) {
    var i = 0;
    (function next() {
      if (i >= items.length) { done(); return; }
      fn(items[i++], next);
    })();
  }

  var TRAKT_MAX = 6;

  function traktPicks(done) {
    if (!Trakt.signedIn()) { done({}, []); return; }
    Trakt.lists(function (err, L) {
      traktCheckedAt = Date.now();
      if (err || !L) { done({}, []); return; }
      traktActivity = L.activity;
      var progress = [], lm = [], ls = [], rm = [], rs = [], few = Math.max(1, Math.floor(TRAKT_MAX * 2 / 5));
      var got = {movie: 0, tv: 0}, todo = [];
      for (var i = 0; i < L.progress.length; i++) {
        var pr = L.progress[i];
        todo.push({key: pr.key, mine: 'progress', into: progress, tag: pr.season === 0 ? tr('Continue watching')
          : pr.paused ? trf('Continue: S{s} E{e}', {s: pr.season, e: pr.episode}) : trf('Up next: S{s} E{e}', {s: pr.season, e: pr.episode})});
      }
      function more(keys, tag, into) { for (var k = 0; k < keys.length; k++) if (!L.watched[keys[k]]) todo.push({key: keys[k], mine: 'liked', into: into, tag: tag}); }
      more(L.watchlistMovies, tr('On your watchlist'), lm);
      more(L.watchlistShows, tr('On your watchlist'), ls);
      more(L.recommendedMovies, tr('Recommended on Trakt'), rm);
      more(L.recommendedShows, tr('Recommended on Trakt'), rs);
      function full(t) {
        var kind = t.key.split(':')[0];
        if (t.mine === 'progress') return got[kind] >= few;
        return (kind === 'movie' ? lm.length + rm.length : ls.length + rs.length) >= Math.floor((TRAKT_MAX - progress.length + 1) / 2);
      }
      each(todo, function (t, next) {
        if (full(t)) { next(); return; }
        var k = t.key.split(':'), p = onServer({id: +k[1], kind: k[0], title: '', backdrop: '', poster: '', meta: '', app: null, detailed: false, tag: t.tag, mine: t.mine});
        if (serverItems && !wanted(p)) { next(); return; }
        details(p, function (e) {
          if (!e && wanted(p) && p.backdrop && !full(t)) { t.into.push(p); if (t.mine === 'progress') got[p.kind]++; }
          next();
        });
      }, function () {
        var ours = [], seen = {};
        for (var j = 0; j < progress.length; j++) if (!seen[keyOf(progress[j])]) { seen[keyOf(progress[j])] = true; ours.push(progress[j]); }
        alternate(ours, seen, lm, ls, TRAKT_MAX);
        alternate(ours, seen, rm, rs, TRAKT_MAX);
        done(L.watched, ours);
      });
    });
  }

  function fetchList(done) {
    if (!jellyfinPicks()) {
      serverItems = null;
      traktPicks(function (watched, ours) { fetchTmdb(watched, ours, done); });
      return;
    }
    Jellyfin.library(function (err, titles) {
      if (err) { done(err); return; }
      serverItems = {};
      var series = {};
      for (var i = 0; i < titles.length; i++) {
        serverItems[keyOf(titles[i])] = titles[i].item;
        if (titles[i].kind === 'tv') series[titles[i].item] = titles[i].id;
      }
      Jellyfin.continuing(function (err2, list) {
        serverActivity = err2 ? '' : activityOf(list);
        serverCheckedAt = Date.now();
        continuePicks(err2 ? [] : list, series, function (going) {
          traktPicks(function (watched, ours) {
            var mine = {};
            for (var g = 0; g < going.length; g++) mine[keyOf(going[g])] = true;
            fetchServer(titles, watched, going.concat(ours.filter(function (x) { return !mine[keyOf(x)]; })), done);
          });
        });
      });
    });
  }

  function activityOf(list) { return list.map(function (c) { return c.item + (c.paused ? '' : '+'); }).join(','); }

  function continuePicks(list, series, done) {
    var out = [];
    each(list, function (c, next) {
      var p = {id: c.movie || series[c.series], kind: c.movie ? 'movie' : 'tv', title: '', backdrop: '', poster: '', meta: '', app: null,
        detailed: false, tag: continueTag(c), mine: 'progress', source: 'jellyfin', jellyfinId: c.item, play: true};
      if (!p.id) { next(); return; }
      details(p, function (e) {
        if (!e && p.backdrop && (!KIDS || kidsOk(p))) out.push(p);
        next();
      });
    }, function () { done(out); });
  }

  function continueTag(c) {
    if (c.movie) return tr('Continue watching');
    var at = {s: c.season, e: c.episode};
    return c.paused ? trf('Continue: S{s} E{e}', at) : trf('Up next: S{s} E{e}', at);
  }

  var TRENDING_PAGES = [1, 2, 3], NEWEST_PER_KIND = 8, PICKS_MAX = 24;

  function fetchServer(titles, watched, ours, done) {
    var hot = {movie: [], tv: []}, newest = {movie: [], tv: []};
    function keepDetailed(p, into, next) {
      details(p, function (e) {
        if (!e && p.backdrop && (!KIDS || kidsOk(p)) && !(Prefs.hideAnimation() && p.animated)) into.push(p);
        next();
      });
    }
    each(['movie', 'tv'], function (kind, next) {
      var found = [];
      each(TRENDING_PAGES, function (page, n) {
        tmdb('/trending/' + kind + '/week?language=' + lang() + '&page=' + page, function (e, r) {
          for (var j = 0; !e && j < r.results.length; j++) if (!watched[kind + ':' + r.results[j].id]) addPick(found, r.results[j], kind);
          n();
        });
      }, function () {
        each(found.filter(wanted), function (p, n) { keepDetailed(p, hot[kind], n); }, next);
      });
    }, function () {
      var seen = {}, fill = [], counts = {movie: 0, tv: 0};
      ours.concat(hot.movie, hot.tv).forEach(function (p) { seen[keyOf(p)] = true; });
      for (var k = 0; k < titles.length; k++) {
        var x = titles[k], key = keyOf(x);
        if (seen[key] || watched[key] || counts[x.kind] >= NEWEST_PER_KIND) continue;
        counts[x.kind]++;
        fill.push(onServer({id: x.id, kind: x.kind, title: '', backdrop: '', poster: '', meta: '', app: null, detailed: false}));
      }
      each(fill, function (p, n) { keepDetailed(p, newest[p.kind], n); }, function () {
        var list = ours.slice(), taken = {};
        for (var o = 0; o < list.length; o++) taken[keyOf(list[o])] = true;
        alternate(list, taken, hot.movie, hot.tv, ours.length + PICKS_MAX);
        alternate(list, taken, newest.movie, newest.tv, ours.length + PICKS_MAX);
        if (!list.length) { done(new Error('none of the Jellyfin server\'s titles are on TMDB')); return; }
        picks = list;
        done(null);
      });
    });
  }

  function fetchTmdb(watched, ours, done) {
    tmdb('/watch/providers/movie?language=' + lang() + '&watch_region=' + REGION, function (err, res) {
      tmdb('/watch/providers/tv?language=' + lang() + '&watch_region=' + REGION, function (err2, res2) {
        if (err && err2) { done(err); return; }
        providerPicks((!err && res.results || []).concat(!err2 && res2.results || []), watched, ours, done);
      });
    });
  }

  function providerPicks(all, watched, ours, done) {
    var ids = [];
    for (var i = 0; i < all.length; i++) {
      var s = service(all[i].provider_name, all[i].provider_id);
      if (s && usable(s[1]) && ids.indexOf(all[i].provider_id) < 0) ids.push(all[i].provider_id);
    }
    if (!ids.length) { done(new Error("none of the TV's streaming apps are on TMDB (or switched on in Picks from)")); return; }
    var common = '&language=' + lang() + '&watch_region=' + REGION + '&with_watch_monetization_types=flatrate&include_adult=false'
        + '&sort_by=popularity.desc&with_watch_providers=' + encodeURIComponent(ids.join('|'))
        + (Prefs.hideAnimation() || KIDS ? '&without_genres=' + (Prefs.hideAnimation() ? [ANIMATION] : []).concat(KIDS ? KIDS_OUT : []).join(',') : '');
    var kidsMovies = KIDS ? '&certification_country=BR&certification.lte=10' : '';
    var hot = {movie: [], tv: []}, fresh = {movie: [], tv: []};
    each(['movie', 'tv'], function (kind, next) {
      tmdb('/trending/' + kind + '/week?language=' + lang(), function (e, r) {
        var candidates = [];
        for (var j = 0; !e && j < r.results.length && j < 16; j++) addPick(candidates, r.results[j], kind);
        each(candidates, function (p, n) {
          if (watched[keyOf(p)]) { n(); return; }
          details(p, function (de) { if (!de && p.app && (!KIDS || kidsOk(p))) hot[kind].push(p); n(); });
        }, next);
      });
    }, function () {
      tmdb('/discover/movie?vote_count.gte=30&primary_release_date.gte=' + day(-365) + '&primary_release_date.lte=' + day(0) + common + kidsMovies, function (e1, r1) {
        for (var j = 0; !e1 && j < r1.results.length; j++) if (!watched['movie:' + r1.results[j].id]) addPick(fresh.movie, r1.results[j], 'movie');
        tmdb('/discover/tv?vote_count.gte=20&air_date.gte=' + day(-90) + '&air_date.lte=' + day(0) + common, function (e2, r2) {
          for (var k = 0; !e2 && k < r2.results.length; k++) if (!watched['tv:' + r2.results[k].id]) addPick(fresh.tv, r2.results[k], 'tv');
          kidsOnly(fresh.movie, function (movies) {
            kidsOnly(fresh.tv, function (shows) {
              var list = ours.slice(), seen = {};
              for (var o = 0; o < list.length; o++) seen[keyOf(list[o])] = true;
              alternate(list, seen, hot.movie, hot.tv, ours.length + 24);
              alternate(list, seen, movies, shows, ours.length + 24);
              if (!list.length) { done(new Error('TMDB returned no recommendations')); return; }
              picks = list;
              done(null);
            });
          });
        });
      });
    });
  }

  // MARK: - Picks without a key (TVmaze)

  var MAZE = 'https://api.tvmaze.com';
  var SKIP_TYPES = ['News', 'Talk Show', 'Sports', 'Variety', 'Game Show', 'Award Show', 'Panel Show'];

  var MAZE_CHANNELS = {
    'netflix': 'netflix', 'prime video': 'prime', 'amazon prime video': 'prime', 'disney+': 'disney', 'hulu': 'hulu',
    'paramount+': 'paramount', 'peacock': 'peacock', 'globoplay': 'globoplay', 'hbo max': 'max', 'max': 'max',
    'apple tv': 'appletv', 'apple tv+': 'appletv', 'jiohotstar': 'hotstar', 'disney+ hotstar': 'hotstar',
    'crunchyroll': 'crunchyroll', 'now': 'now'
  };

  function mazeService(name) {
    var n = String(name || '').toLowerCase();
    if (!MAZE_CHANNELS.hasOwnProperty(n)) return null;
    for (var i = 0; i < SERVICES.length; i++) if (SERVICES[i][1] === MAZE_CHANNELS[n]) return SERVICES[i];
    return null;
  }

  function mazeImage(url) {
    return typeof url === 'string' && /^https:\/\/static\.tvmaze\.com\/[\w\/.\-]+$/.test(url) ? url : '';
  }

  function mazeBackground(imgs, small) {
    var best = '', top = 0;
    for (var i = 0; imgs && i < imgs.length; i++) {
      var im = imgs[i] || {}, r = im.resolutions && im.resolutions.original, w = r ? r.width : 0;
      if (im.type !== 'background' || !r || !mazeImage(r.url)) continue;
      var score = !(w >= 1000) || w > 3840 ? 0 : w < 1280 ? 10000 + w : w <= 1920 ? 30000 + w : small ? 0 : 20000 - w;
      if (score > top) { top = score; best = r.url; }
    }
    return best;
  }

  function fetchMaze(done) {
    var shows = {}, list = [], asks = [], failed = null;
    for (var d = 0; d < 7; d++) { asks.push(day(-d) + '&country=' + REGION); asks.push(day(-d) + '&country='); }
    each(asks, function (date, next) {
      get(MAZE + '/schedule/web?date=' + date, {}, function (err, eps) {
        if (err) failed = err;
        for (var i = 0; !err && eps && i < eps.length; i++) {
          var sh = eps[i] && eps[i]._embedded && eps[i]._embedded.show;
          if (!sh || !sh.id || !sh.name || shows[sh.id]) continue;
          var sv = mazeService(sh.webChannel && sh.webChannel.name);
          if (!sv || !usable(sv[1])) continue;
          if (SKIP_TYPES.indexOf(sh.type) >= 0) continue;
          if (Prefs.hideAnimation() && (sh.type === 'Animation' || (sh.genres || []).indexOf('Anime') >= 0)) continue;
          shows[sh.id] = true;
          list.push({sh: sh, sv: sv});
        }
        next();
      });
    }, function () {
      list.sort(function (a, b) { return (b.sh.weight || 0) - (a.sh.weight || 0) || a.sh.id - b.sh.id; });
      var out = [];
      each(list.slice(0, 20), function (c, next) {
        get(MAZE + '/shows/' + encodeURIComponent(c.sh.id) + '/images', {}, function (err, imgs) {
          var back = err ? '' : mazeBackground(imgs, TV.lite);
          if (back) {
            var meta = [tr('Series')];
            if (I18N.lang === 'en' && c.sh.genres && c.sh.genres.length) meta.push(String(c.sh.genres[0]));
            meta.push(I18N.name(c.sv[4]));
            out.push({id: 'maze' + c.sh.id, source: 'tvmaze', kind: 'tv', title: String(c.sh.name), backdrop: back,
              poster: mazeImage(c.sh.image && c.sh.image.medium), meta: meta.join(' · '), app: c.sv[1], service: c.sv[4],
              detailed: true});
          }
          next();
        });
      }, function () {
        if (!out.length) { done(failed || new Error('TVmaze had no new episodes on the TV\'s apps this week')); return; }
        picks = out;
        done(null);
      });
    });
  }

  var TRAKT_EVERY = 10 * 60000;
  function refreshRecs() {
    if ((!KEY && (KIDS || !Prefs.keylessPicks())) || fetchingRecs || !installed.length) return;
    var t = Date.now(), p = hourPeriod(new Date()), st = sourceStamp();
    if (st === failedFor && failedAt && t - failedAt < 10 * 60000 && t >= failedAt) return;
    var stale = st !== stamp || p !== period || t - listAt > 6 * 3600000 || t < listAt || !picks.length || listLang !== I18N.lang;
    var wanted = all(), missing = false;
    for (var i = 0; i < wanted.length; i++) missing = missing || !wanted[i].detailed;
    if (!stale && !missing) { checkActivity(t); return; }
    fetchingRecs = true;
    function finish(err) {
      fetchingRecs = false;
      if (err) { recsError = err.message; failedAt = Date.now(); failedFor = st; } else { recsError = ''; failedAt = 0; }
      saveRecs();
      changed();
    }
    function detailWanted() {
      var todo = all().filter(function (x) { return !x.detailed; });
      each(todo, function (x, next) { details(x, function () { next(); }); }, function () { finish(null); });
    }
    if (stale) {
      (KEY ? fetchList : fetchMaze)(function (err) {
        if (err) { finish(err); return; }
        stamp = st;
        listAt = Date.now();
        period = p;
        listLang = I18N.lang;
        detailWanted();
      });
    } else {
      detailWanted();
    }
  }

  var SERVER_EVERY = 60000;

  function checkActivity(t) {
    if (!jellyfinPicks() || (t - serverCheckedAt <= SERVER_EVERY && t >= serverCheckedAt)) { checkTrakt(t); return; }
    serverCheckedAt = t;
    Jellyfin.continuing(function (err, list) {
      if (!err && activityOf(list) !== serverActivity) { listAt = 0; refreshRecs(); return; }
      saveRecs();
      checkTrakt(t);
    });
  }

  function checkTrakt(t) {
    if (!KEY || !Trakt.signedIn() || (t - traktCheckedAt <= TRAKT_EVERY && t >= traktCheckedAt)) return;
    traktCheckedAt = t;
    Trakt.activity(function (err, a) {
      if (!err && a && a !== traktActivity) { listAt = 0; refreshRecs(); } else saveRecs();
    });
  }

  function all() {
    var out = [], seen = {}, kinds = [null, 'movie', 'tv'];
    for (var k = 0; k < kinds.length; k++) {
      var list = now(kinds[k]);
      for (var i = 0; i < list.length; i++) if (!seen[keyOf(list[i])]) { seen[keyOf(list[i])] = true; out.push(list[i]); }
    }
    return out;
  }

  // MARK: - Formatting

  function fmt(v, digits) {
    if (typeof Intl === 'undefined') return I18N.digits(v.toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
    try { return v.toLocaleString(I18N.locale(), {minimumFractionDigits: digits, maximumFractionDigits: digits}); } catch (e) { return I18N.digits(v.toFixed(digits)); }
  }

  var SYMBOLS = {USD: '$', BRL: 'R$ ', EUR: '€', GBP: '£', JPY: '¥'};

  return {
    COINS: COINS,
    get city() { return Prefs.city(); },
    get currency() { return CURRENCY; },
    onChange: function (fn) { listeners.push(fn); },
    setApps: function (apps) { installed = apps; },
    appFor: appFor,
    titleLink: titleLink,
    usable: usable,
    services: services,
    refresh: function () { refreshWeather(); refreshAir(); refreshAgenda(false); refreshRecs(); },
    traktChanged: function () { refreshRecs(); changed(); },
    jellyfinChanged: function () { refreshRecs(); changed(); },
    litefin: litefin,
    settingsChanged: function () { agendaAt = 0; refreshAgenda(true); changed(); },
    findCity: findCity,
    cityChanged: function () { weather = null; weatherAt = 0; air = null; airAt = 0; airTried = 0; refreshWeather(); refreshAir(); changed(); },
    get weather() { return weather; },
    get air() { return air; },
    rainIn: rainIn,
    get weatherAt() { return weatherAt; },
    get agenda() { return agendaData; },
    get agendaAt() { return agendaAt; },
    get agendaStatus() { return agendaStatus; },
    refreshAgenda: refreshAgenda,
    prices: prices,
    changes: changes,
    get pricesAt() { return pricesAt; },
    activeCoins: activeCoins,
    dollarRow: dollarRow,
    hasKey: function () { return !!KEY; },
    kidsPicks: KIDS,
    showsOnly: function () { return !KEY && now(null).length > 0; },
    checkKey: checkKey,
    checkWatchmodeKey: checkWatchmodeKey,
    checkRpdbKey: checkRpdbKey,
    rated: function (address) { return !!address && address.indexOf(RPDB) === 0; },
    posterFailed: function (address) {
      if (++rpdbFailures > 200) { rpdbFailed = {}; rpdbFailures = 1; }
      rpdbFailed[address] = Date.now();
    },
    rpdbChanged: function () { rpdbFailed = {}; rpdbFailures = 0; changed(); },
    watchmodeKeyChanged: function () { wmRefused = false; wmRetryAt = 0; },
    keyChanged: function () { KEY = Prefs.tmdbKey(); recsError = ''; failedAt = 0; refreshRecs(); changed(); },
    recsError: function () { return recsError; },
    picks: now,
    showcase: all,
    image: function (path, size) { return !path ? '' : path.charAt(0) === '/' ? 'https://image.tmdb.org/t/p/' + (size || 'w1280') + path : mazeImage(path); },
    poster: function (p, size) {
      return rpdbPoster(p) || (p.poster ? Data.image(p.poster, size || 'w342') : '');
    },
    isNight: function (at) {
      var theme = Prefs.theme();
      if (theme === 'dark') return true;
      if (theme === 'light') return false;
      var d = new Date(at), mins = d.getHours() * 60 + d.getMinutes();
      if (theme === 'schedule') {
        var from = Prefs.darkFrom(), until = Prefs.darkUntil();
        return from <= until ? mins >= from && mins < until : mins >= from || mins < until;
      }
      function hm(t, fallback) { if (!t) return fallback; var x = new Date(t); return x.getHours() * 60 + x.getMinutes(); }
      var rise = hm(weather && weather.sunrise, 360), set = hm(weather && weather.sunset, 1080);
      return mins < rise || mins >= set;
    },
    compact: function (v) {
      if (isNaN(v)) return '—';
      if (v >= 1000000) return fmt(v / 1000000, 2) + 'M';
      if (v >= 10000) return fmt(v / 1000, 1) + 'k';
      if (v >= 1000) return fmt(v / 1000, 2) + 'k';
      if (v >= 100) return fmt(v, 0);
      return fmt(v, 2);
    },
    money: function (v) {
      var s = SYMBOLS[CURRENCY] || CURRENCY + ' ';
      if (isNaN(v)) return s + '—';
      return s + (v >= 1000 ? fmt(v, 0) : fmt(v, 2));
    },
    change: function (v) { return isNaN(v) ? '' : (v >= 0 ? '+' : '−') + fmt(Math.abs(v), 1) + '%'; },
    degrees: function (v) {
      if (v === undefined || v === null || isNaN(v)) return '—';
      var unit = Prefs.temperature();
      var f = unit === 'F' || (unit === 'auto' && Place.fahrenheit);
      return I18N.digits(Math.round(f ? v * 9 / 5 + 32 : v)) + '°';
    },
    hour: function (at) { return formatDate('format|h a', at); },
    weekday: function (at) {
      var s = formatDate('format|EEE', at).replace(/\.$/, '');
      return s.charAt(0).toUpperCase() + s.substring(1);
    },
    time: function (at) { return formatDate('format|h:mm a', at); },
    staleness: function (at, every) {
      if (!at) return '';
      var age = Date.now() - at;
      if (age < every * 2) return '';
      var m = Math.floor(age / 60000), h = Math.floor(m / 60);
      return m < 60 ? trf('{n} min ago', {n: m}) : trf('{n} h ago', {n: h});
    },
    condition: function (code, day) {
      if (code === undefined || code === null || code < 0) return '';
      if (code === 0) return day ? tr('Clear') : tr('night|Clear');
      if (code === 1) return day ? tr('Mostly Sunny') : tr('Mostly Clear');
      if (code === 2) return tr('Partly Cloudy');
      if (code === 3) return tr('Cloudy');
      if (code === 45 || code === 48) return tr('Fog');
      if (code >= 51 && code <= 57) return tr('Drizzle');
      if (code === 65 || code === 67 || code === 82) return tr('Heavy Rain');
      if ((code >= 71 && code <= 77) || code === 85 || code === 86) return tr('Snow');
      if (code >= 95) return tr('Thunderstorms');
      return tr('Rain');
    },
    symbol: function (code, day) {
      if (code <= 1) return day ? 'sunny' : 'clear_night';
      if (code === 2) return day ? 'partly_cloudy_day' : 'partly_cloudy_night';
      if (code === 3) return 'cloud';
      if (code === 45 || code === 48) return 'foggy';
      if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snowflake';
      if (code >= 95) return 'thunderstorm';
      return 'rainy';
    },
    coinName: function (i) { return i === 3 ? tr('Dollar') : ['Bitcoin', 'Ethereum', 'Solana'][i]; }
  };
})();