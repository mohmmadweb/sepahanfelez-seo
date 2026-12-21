"""
One message a day to the person who fixes things, through the company's own Telegram bot (@sepahanfelezbot).

Who: the chat in SF_ALERT_CHAT_ID (.env), else the chat remembered in dashboard/data/alert_chat.json,
else TELEGRAM_ADMIN_CHAT_ID. The bot token is SF_ALERT_BOT_TOKEN in this project's .env. Nothing is read
from the price bot's folder: this project only needs its own .env (SF_ALERT_MOBILE is shown in the UI).

Nothing is sent when a problem happens (that had become spam: 3–4 messages a day about the same thing).
Problems are noted, and the morning report carries them together with every connection, what went out
yesterday and what is planned today — one message, after the 07:40 check.

    alert.send(key, title, detail, fix)   # note a problem for the next report
    alert.resolved(key)                   # it is healthy again
    alert.digest_if_due()                 # send today's report once (also retried by the 15-minute watchdog)
    python3 alert.py preview | now        # print it | send it now
"""

import json
import os
import re
import socket
import sys
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, "dashboard"))
from sf.env import get, load_env  # noqa: E402
from sf.util import DATA, read_json, write_json  # noqa: E402

load_env()
CHAT_FILE = os.path.join(DATA, "alert_chat.json")
ISSUES = os.path.join(DATA, "alerts_open.json")
DIGEST = os.path.join(DATA, "alerts_digest.json")
LOG = os.path.join(DATA, "alerts_log.jsonl")
TEHRAN = timezone(timedelta(hours=3, minutes=30))
DASH = "https://sepahanfelezseo.lenzit.ir:9444/#integrations"


def _digits(m):
    d = re.sub(r"\D", "", (m or "").translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")))
    return "0" + d[2:] if d.startswith("98") else d


def token():
    return get("SF_ALERT_BOT_TOKEN", "")


def chat_id():
    saved = read_json(CHAT_FILE, {}) or {}
    return get("SF_ALERT_CHAT_ID", "") or saved.get("chat") or get("TELEGRAM_ADMIN_CHAT_ID", "") or None


def _post(text):
    import requests
    import urllib3.util.connection
    urllib3.util.connection.allowed_gai_family = lambda: socket.AF_INET     # IPv6 to Telegram hangs from this server
    tok, chat = token(), chat_id()
    if not (tok and chat):
        return False, "ربات یا گیرنده پیدا نشد (SF_ALERT_BOT_TOKEN و SF_ALERT_CHAT_ID در .env)"
    r = requests.post(f"https://api.telegram.org/bot{tok}/sendMessage", timeout=25,
                      data={"chat_id": chat, "text": text, "parse_mode": "HTML", "disable_web_page_preview": "true"})
    return r.ok, r.text[:200]


def _esc(t):
    return str(t or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _log(row):
    with open(LOG, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, ensure_ascii=False) + "\n")


def _now():
    return datetime.now(TEHRAN)


def send(key, title, detail="", fix="", every_h=None):
    """Note a problem for the next morning report (every_h is kept for the callers; one report a day now)."""
    iss = read_json(ISSUES, {}) or {}
    at = _now().isoformat(timespec="minutes")
    old = iss.get(key) or {}
    iss[key] = {"title": title, "detail": str(detail)[:400], "fix": fix, "first": old.get("first") if old.get("open") else at,
                "last": at, "count": (old.get("count", 0) if old.get("open") else 0) + 1, "open": True}
    cutoff = (_now() - timedelta(days=10)).isoformat()
    write_json(ISSUES, {k: v for k, v in iss.items() if v["last"] >= cutoff})
    _log({"at": at, "key": key, "title": title, "ok": True, "info": "noted"})
    return True


def resolved(key, title=""):
    iss = read_json(ISSUES, {}) or {}
    if not (iss.get(key) or {}).get("open"):
        return False
    iss[key].update(open=False, fixed=_now().isoformat(timespec="minutes"), title=title or iss[key]["title"])
    write_json(ISSUES, iss)
    return True


# ------------------------------------------------------------------ the morning report
def _fa(t):
    return str(t).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))


NET_FA = {"instagram": "اینستاگرام", "telegram": "تلگرام", "whatsapp": "واتساپ", "bale": "بله", "eitaa": "ایتا",
          "rubika": "روبیکا", "linkedin": "لینکدین", "site": "سایت"}
KIND = {"story": "استوری", "post": "پست", "article": "مقاله", "news": "خبر"}


def _published(day):
    """{network: {kind: n}} of what really went out on `day`."""
    out, pub = {}, os.path.join(DATA, "published")
    for net in NET_FA:
        path = os.path.join(pub, f"{net}.jsonl")
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                if r.get("ts", "")[:10] == day and r.get("status") in ("published", "sent-to-operator") and r.get("kind") in KIND:
                    out.setdefault(net, {}).setdefault(r["kind"], 0)
                    out[net][r["kind"]] += 1
    return out


def _planned(day):
    import glob
    n = {"story": 0, "post": 0}
    for f in glob.glob(os.path.join(DATA, "social", "queue", f"{day}-*.json")):
        q = read_json(f, {}) or {}
        if q.get("action") in n and q.get("status") not in ("needs_fix", "rejected", "expired"):
            n[q["action"]] += 1
    return n


def digest():
    """The whole morning report as one Telegram message (HTML, under 4096 characters)."""
    from sf.build import connections
    from sf.util import jalali
    now = _now()
    yday, today = (now - timedelta(days=1)).date().isoformat(), now.date().isoformat()
    rows = connections().get("rows", [])
    ok = [r for r in rows if r["state"] == "ok"]
    bad = [r for r in rows if r["state"] in ("broken", "warn")]
    missing = [r for r in rows if r["state"] == "missing"]
    wd = ["دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه", "یکشنبه"][now.weekday()]
    L = [f"<b>گزارش صبح سپاهان فلز</b> — {wd} {_fa(jalali(now))}", ""]
    L.append(f"<b>اتصال‌ها</b> ({_fa(len(ok))} سالم" + (f"، {_fa(len(bad))} مشکل" if bad else "") + ")")
    if ok:
        L.append("✓ " + "، ".join(_esc(r["name"].split(" — ")[0]) for r in ok))
    same = {}                                              # the same trouble on several networks is one line
    for r in bad:
        same.setdefault((r["state"], r["detail"], r.get("fix") or ""), []).append(r["name"])
    for (state, detail, fix), names in same.items():
        L.append(f"{'✗' if state == 'broken' else '!'} <b>{_esc('، '.join(n.split(' — ')[0] for n in names) if len(names) > 1 else names[0])}</b>: {_esc(detail[:140])}")
        if fix:
            L.append(f"   ← {_esc(fix)}")
    if missing:
        L.append("— هنوز اضافه نشده: " + "، ".join(_esc(r["name"]) for r in missing))
    p = _published(yday)
    L += ["", "<b>دیروز منتشر شد</b>"]
    L.append("؛ ".join(f"{NET_FA[n]}: " + "، ".join(f"{_fa(c)} {KIND[k]}" for k, c in ks.items()) for n, ks in p.items()) or "چیزی منتشر نشد")
    t = _planned(today)
    if any(t.values()):
        L += ["", "<b>برنامه‌ی امروز</b>", f"{_fa(t['story'])} استوری، {_fa(t['post'])} پست کانال"]
    last = (read_json(DIGEST, {}) or {}).get("at") or (now - timedelta(days=1)).isoformat()
    iss = read_json(ISSUES, {}) or {}
    down = {k for k, fa in NET_FA.items() if any(r["name"].startswith(fa) for r in bad)}
    seen = [v for k, v in iss.items() if v.get("open") and v["last"] >= last and not k.startswith("conn:")
            and not (k.startswith("pub:") and k[4:] in down)]                  # already said above, once
    if seen:
        L += ["", "<b>مشکل‌های یک روز گذشته</b>"]
        for v in sorted(seen, key=lambda v: v["last"], reverse=True)[:6]:
            L.append(f"• {_esc(v['title'])}" + (f" ({_fa(v['count'])} بار)" if v["count"] > 1 else "") + f": {_esc(v['detail'][:160])}")
            if v.get("fix"):
                L.append(f"   ← {_esc(v['fix'][:160])}")
    fixed = [v["title"] for v in iss.values() if not v.get("open") and (v.get("fixed") or "") >= last]
    if fixed:
        L += ["", "درست شد: " + "، ".join(_esc(x) for x in fixed[:6])]
    if not bad and not seen:
        L += ["", "کاری لازم نیست."]
    L += ["", DASH]
    text = "\n".join(L)
    while len(text) > 3900 and len(L) > 6:                                     # Telegram's limit is 4096
        L.pop(-3)
        text = "\n".join(L)
    return text


def digest_if_due(force=False):
    """Once a day, after the morning check (or at 08:30 without it). If Telegram cannot be reached nothing is
    recorded, and the 15-minute watchdog tries again."""
    now = _now()
    st = read_json(DIGEST, {}) or {}
    if not force:
        if (st.get("at") or "")[:10] == now.date().isoformat() or now.strftime("%H:%M") < "07:40":
            return False
        checked = (read_json(os.path.join(DATA, "connections.json"), {}) or {}).get("checked") or ""
        if checked[:16] < now.strftime("%Y-%m-%dT07:40") and now.strftime("%H:%M") < "08:30":
            return False
    try:
        ok, info = _post(digest())
    except Exception as exc:                                            # noqa: BLE001
        ok, info = False, f"{type(exc).__name__}: {exc}"
    _log({"at": now.isoformat(timespec="minutes"), "key": "digest", "title": "گزارش صبح", "ok": ok, "info": "" if ok else str(info)[:200]})
    if ok:
        write_json(DIGEST, {"at": now.isoformat(timespec="minutes")})
    return ok


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "preview":
        print(digest())
    elif cmd == "now":
        print("sent" if digest_if_due(force=True) else "failed (see alerts_log.jsonl)")
    else:
        print("chat:", "found" if chat_id() else "missing", "· token:", "ok" if token() else "missing")
