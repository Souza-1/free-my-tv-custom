import datetime
import json
import os
import re
import socket
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zoneinfo import ZoneInfo

TZ_NAME = os.environ.get("AGENDA_TZ", "America/Manaus")
TZ = ZoneInfo(TZ_NAME)
PORT = int(os.environ.get("AGENDA_PORT", "8787"))
CACHE_TTL_SEC = int(os.environ.get("AGENDA_CACHE_TTL", "120"))
ICS_TIMEOUT_SEC = int(os.environ.get("AGENDA_ICS_TIMEOUT", "8"))

# Configure 1 ou mais URLs secretas iCal do Google Agenda via env AGENDA_ICS_URLS (separadas por ;)
ICS_URLS = [u.strip() for u in os.environ.get("AGENDA_ICS_URLS", "").split(";") if u.strip()]

_cache_lock = threading.Lock()
_cache = {"payload": None, "at": 0.0, "last_error": "", "last_attempt_at": 0.0, "refreshing": False}
_refresh_event = threading.Event()


def _refresh_once():
    if not ICS_URLS:
        with _cache_lock:
            _cache["last_error"] = "AGENDA_ICS_URLS vazio"
            _cache["last_attempt_at"] = time.monotonic()
            _cache["refreshing"] = False
        return
    t0 = time.monotonic()
    with _cache_lock:
        _cache["refreshing"] = True
        _cache["last_attempt_at"] = t0
    ts = datetime.datetime.now(TZ).strftime("%Y-%m-%d %H:%M:%S")
    try:
        payload = fetch_events()
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        with _cache_lock:
            _cache["payload"] = payload
            _cache["at"] = time.monotonic()
            _cache["last_error"] = ""
            _cache["refreshing"] = False
        print(
            f"[{ts}] BG_REFRESH OK | today={len(payload['today'])} month={len(payload['month'])} {elapsed_ms}ms",
            flush=True,
        )
    except Exception as exc:
        elapsed_ms = int((time.monotonic() - t0) * 1000)
        with _cache_lock:
            _cache["last_error"] = str(exc)
            _cache["refreshing"] = False
        print(f"[{ts}] BG_REFRESH ERR | error={exc} {elapsed_ms}ms", flush=True)


def _refresh_loop():
    while True:
        _refresh_once()
        _refresh_event.wait(timeout=max(15, CACHE_TTL_SEC))
        _refresh_event.clear()


def local_ipv4_list():
    addrs = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                addrs.add(ip)
    except OSError:
        pass
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("192.168.100.1", 80))
        addrs.add(sock.getsockname()[0])
        sock.close()
    except OSError:
        pass
    return sorted(addrs)


def unfold_ics(text):
    return re.sub(r"\r?\n[ \t]", "", text)


def parse_ics_dt(raw):
    val = raw.strip()
    if re.fullmatch(r"\d{8}", val):
        d = datetime.date(int(val[0:4]), int(val[4:6]), int(val[6:8]))
        return d, None, True
    m = re.match(r"^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$", val)
    if not m:
        return None, None, False
    dt = datetime.datetime(
        int(m.group(1)), int(m.group(2)), int(m.group(3)),
        int(m.group(4)), int(m.group(5)), int(m.group(6)),
    )
    if m.group(7) == "Z":
        dt = dt.replace(tzinfo=datetime.timezone.utc).astimezone(TZ)
    else:
        dt = dt.replace(tzinfo=TZ)
    return dt.date(), dt.strftime("%H:%M"), False


def fetch_events():
    now_local = datetime.datetime.now(TZ)
    today = now_local.date()
    month_end = datetime.date(
        today.year + (1 if today.month == 12 else 0),
        1 if today.month == 12 else today.month + 1,
        1,
    ) - datetime.timedelta(days=1)

    today_items = []
    month_items = []

    for url in ICS_URLS:
        req = urllib.request.Request(url, headers={"User-Agent": "FreeMyTV-AgendaBridge/1.0"})
        with urllib.request.urlopen(req, timeout=ICS_TIMEOUT_SEC) as resp:
            raw = resp.read().decode("utf-8", errors="replace")

        text = unfold_ics(raw)
        blocks = re.findall(r"BEGIN:VEVENT(.*?)END:VEVENT", text, flags=re.S)
        for blk in blocks:
            summary_m = re.search(r"^SUMMARY[^:]*:(.*)$", blk, flags=re.M)
            start_m = re.search(r"^DTSTART([^:]*):(.*)$", blk, flags=re.M)
            loc_m = re.search(r"^LOCATION[^:]*:(.*)$", blk, flags=re.M)
            if not summary_m or not start_m:
                continue

            title = summary_m.group(1).replace("\\,", ",").replace("\\n", " ").strip()
            ev_date, ev_time, all_day = parse_ics_dt(start_m.group(2))
            if not ev_date:
                continue

            location = loc_m.group(1).replace("\\,", ",").strip() if loc_m else ""
            item = {
                "title": title or "Evento",
                "date": ev_date.isoformat(),
                "time": "Dia todo" if all_day else ev_time,
                "location": location,
            }

            if ev_date == today:
                today_items.append(item)
            elif today < ev_date <= month_end:
                month_items.append(item)

    today_items.sort(key=lambda x: (x["time"], x["title"]))
    month_items.sort(key=lambda x: (x["date"], x["time"], x["title"]))

    return {
        "updatedAt": now_local.isoformat(),
        "timezone": TZ_NAME,
        "todayLabel": today.strftime("%d/%m"),
        "monthLabel": now_local.strftime("%b/%Y"),
        "today": today_items[:8],
        "month": month_items[:12],
    }


def get_events_cached():
    """Le somente da memoria RAM (nunca bloqueia do_GET em rede externa)."""
    now_mono = time.monotonic()
    with _cache_lock:
        payload = _cache["payload"]
        at = _cache["at"]
        last_error = _cache["last_error"]
        refreshing = _cache["refreshing"]
    if payload is None:
        return None, "warming", 0, last_error, refreshing
    age_sec = max(0, int(now_mono - at))
    is_fresh = age_sec < CACHE_TTL_SEC and not last_error
    cache_state = "fresh" if is_fresh else "stale"
    enriched = dict(payload)
    enriched["cacheState"] = cache_state
    enriched["cacheAgeSec"] = age_sec
    if last_error:
        enriched["lastError"] = last_error
    return enriched, cache_state, age_sec, last_error, refreshing


class AgendaServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"

    def _send_cors_and_nocache(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Cache-Control")
        self.send_header("Access-Control-Expose-Headers", "X-Agenda-Cache, X-Agenda-Age-Sec")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Connection", "close")

    def _log_req(self, status, detail=""):
        ts = datetime.datetime.now(TZ).strftime("%Y-%m-%d %H:%M:%S")
        client = self.client_address[0] if self.client_address else "?"
        extra = f" | {detail}" if detail else ""
        print(f"[{ts}] {client} \"{self.command} {self.path}\" -> {status}{extra}", flush=True)

    def _write_json(self, status, obj, extra_headers=None):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self._send_cors_and_nocache()
            for k, v in (extra_headers or {}).items():
                self.send_header(k, v)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            self.wfile.flush()
            return len(body), True
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            return len(body), False

    def do_OPTIONS(self):
        try:
            self.send_response(204)
            self._send_cors_and_nocache()
            self.send_header("Content-Length", "0")
            self.end_headers()
            self._log_req(204, "CORS preflight")
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self._log_req("DISCONNECT", "OPTIONS closed by client")

    def do_GET(self):
        t0 = time.monotonic()
        path_only = self.path.split("?", 1)[0]
        if path_only == "/health":
            payload, cache_state, age_sec, last_error, refreshing = get_events_cached()
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            info = {
                "ok": payload is not None,
                "cacheState": cache_state,
                "cacheAgeSec": age_sec,
                "refreshing": refreshing,
                "icsCount": len(ICS_URLS),
                "lastError": last_error,
            }
            _, sent = self._write_json(200, info, {"X-Agenda-Cache": cache_state, "X-Agenda-Age-Sec": str(age_sec)})
            self._log_req("200" if sent else "DISCONNECT", f"health cache={cache_state} age={age_sec}s {elapsed_ms}ms")
            return
        if path_only != "/agenda.json":
            self._write_json(404, {"error": "not found"})
            self._log_req(404)
            return
        self._log_req("START", "incoming")
        try:
            payload, cache_state, age_sec, last_error, refreshing = get_events_cached()
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            if payload is None:
                _refresh_event.set()
                body = {"error": last_error or "warming up", "cacheState": "warming", "today": [], "month": []}
                _, sent = self._write_json(
                    503,
                    body,
                    {"Retry-After": "2", "X-Agenda-Cache": "warming", "X-Agenda-Age-Sec": "0"},
                )
                state = "503" if sent else "DISCONNECT"
                self._log_req(state, f"cache=warming refreshing={refreshing} error={last_error or '-'} {elapsed_ms}ms")
                return
            nbytes, sent = self._write_json(
                200,
                payload,
                {"X-Agenda-Cache": cache_state, "X-Agenda-Age-Sec": str(age_sec)},
            )
            state = "200" if sent else "DISCONNECT"
            self._log_req(
                state,
                f"cache={cache_state} age={age_sec}s today={len(payload['today'])} month={len(payload['month'])} bytes={nbytes} {elapsed_ms}ms",
            )
        except Exception as exc:
            elapsed_ms = int((time.monotonic() - t0) * 1000)
            _, sent = self._write_json(502, {"error": str(exc), "today": [], "month": []})
            state = "502" if sent else "DISCONNECT"
            self._log_req(state, f"error={exc} {elapsed_ms}ms")

    def log_message(self, fmt, *args):
        return


if __name__ == "__main__":
    if not ICS_URLS:
        print("Aviso: defina AGENDA_ICS_URLS com o link iCal secreto do Google Agenda.", flush=True)
    ips = local_ipv4_list()
    print(f"Agenda bridge em http://0.0.0.0:{PORT}/agenda.json ({TZ_NAME}, cache={CACHE_TTL_SEC}s, ics_timeout={ICS_TIMEOUT_SEC}s)", flush=True)
    if ips:
        print("IPs locais detectados: " + ", ".join(f"http://{ip}:{PORT}/agenda.json" for ip in ips), flush=True)
    print(f"URLs iCal configuradas: {len(ICS_URLS)}", flush=True)
    threading.Thread(target=_refresh_loop, daemon=True).start()
    AgendaServer(("0.0.0.0", PORT), Handler).serve_forever()
