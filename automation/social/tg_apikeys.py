"""
TELEGRAM_API_ID / TELEGRAM_API_HASH without the owner visiting my.telegram.org.

my.telegram.org signs in with the phone number and a code that Telegram sends inside the Telegram app
(not by SMS). The code is asked through the same window as every other sign-in, then the developer
app is created if the account has none, and its api_id / api_hash are written to .env.

    fetch(phone, ask, store=path)  → (api_id, api_hash)      ask(prompt) returns what the person typed
    retry(store)                   → (api_id, api_hash) or None, with the saved sign-in, no code needed

The my.telegram.org sign-in is kept in `store` (0600) until the keys are there: when Telegram answers
«Too many attempts», the next try — the daily check does it by itself — needs no new code.
"""

import json
import os
import re

import requests

BASE = "https://my.telegram.org"
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9"}
XHR = {"X-Requested-With": "XMLHttpRequest", "Origin": BASE, "Referer": BASE + "/apps"}   # only on the form posts
DEBUG = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                     "dashboard", "data", "tg_apikeys_debug")


class TryLater(RuntimeError):
    """Telegram refuses the app creation for now; the sign-in is kept and tried again."""


def _keys(page):
    def near(name, pat):
        for m in re.finditer(name, page):                  # the value is text or an input's value, after its label
            v = re.search(pat, page[m.end():m.end() + 900])
            if v:
                return v.group(1)
        return None
    api_id, api_hash = near("api_id", r"[>\"']\s*(\d{5,12})\s*[<\"']"), near("api_hash", r"[>\"']\s*([0-9a-f]{32})\s*[<\"']")
    return (api_id, api_hash) if api_id and api_hash else (None, None)


def _keep(name, text):
    """What my.telegram.org answered, kept privately on the server when something does not match."""
    os.makedirs(DEBUG, mode=0o700, exist_ok=True)
    fd = os.open(os.path.join(DEBUG, name), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(text or "")


def _session(store):
    s = requests.Session()
    s.headers.update(UA)
    if store and os.path.exists(store):
        with open(store, encoding="utf-8") as fh:
            s.cookies.update(json.load(fh))
    return s


def _save(s, store):
    if store:
        fd = os.open(store, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(requests.utils.dict_from_cookiejar(s.cookies), fh)


def _finish(s, store):
    """The keys are saved by the caller; this sign-in has no further use."""
    try:
        s.get(f"{BASE}/auth/logout", timeout=15)
    except requests.RequestException:
        pass
    if store and os.path.exists(store):
        os.remove(store)


def _apps(s):
    """The /apps page when signed in, else None."""
    r = s.get(f"{BASE}/apps", timeout=30, allow_redirects=False)
    return r.text if r.status_code == 200 and ("api_id" in r.text or "app_create_form" in r.text) else None


def _read_or_create(s, page, store, say):
    _keep("apps-1.html", page)
    keys = _keys(page)
    if not keys[0]:
        h = re.search(r'name="hash"\s+value="([^"]+)"', page)
        if not h:
            raise RuntimeError("صفحه‌ی ساخت اپ در my.telegram.org باز نشد (پاسخ در سرور ذخیره شد).")
        say("ساخت اپ تلگرام برای سپاهان فلز…")
        r = s.post(f"{BASE}/apps/create", headers=XHR, timeout=30, data={
            "hash": h.group(1), "app_title": "SepahanFelez Publisher", "app_shortname": "sepahanfelezpub",
            "app_url": "https://sepahanfelez.ir", "app_platform": "desktop",
            "app_desc": "Publishing stories and channel posts for Sepahan Felez"})
        created = r.text.strip()
        _keep("create.txt", f"HTTP {r.status_code}\n{created}")
        page = s.get(f"{BASE}/apps", timeout=30).text
        _keep("apps-2.html", page)
        keys = _keys(page)
        if not keys[0]:
            why = re.sub(r"<[^>]+>|[{}\"]", " ", created)[:140].strip()
            _save(s, store)
            raise TryLater(f"تلگرام فعلاً ساخت کلید را قبول نکرد («{why}»). لازم نیست دوباره کد بگیرید: ورود my.telegram.org "
                           "نگه داشته شد و سیستم خودش هر روز دوباره امتحان می‌کند؛ وقتی کلید گرفته شد در گزارش صبح می‌گوید.")
    _finish(s, store)
    return keys


def retry(store, say=lambda *_: None):
    if not (store and os.path.exists(store)):
        return None
    s = _session(store)
    page = _apps(s)
    if not page:
        os.remove(store)                                   # that sign-in has expired; a new code is needed
        return None
    return _read_or_create(s, page, store, say)


def fetch(phone, ask, say=print, store=None):
    s = _session(store)
    page = _apps(s) if store and os.path.exists(store) else None
    if not page:
        s = requests.Session()
        s.headers.update(UA)
        r = s.post(f"{BASE}/auth/send_password", data={"phone": phone}, headers=XHR, timeout=30)
        if "too many" in r.text.lower():
            raise RuntimeError("my.telegram.org می‌گوید برای این شماره درخواست زیاد بوده؛ چند ساعت بعد دوباره «ورود» را بزنید.")
        try:
            rnd = r.json()["random_hash"]
        except (ValueError, KeyError):
            raise RuntimeError(f"my.telegram.org کد نفرستاد: {r.text[:120]}")
        say("کد my.telegram.org در خود اپ تلگرامِ همین شماره آمد (پیام از طرف «Telegram»)، نه پیامک.")
        for attempt in (1, 2, 3):
            code = ask("کد تلگرام برای ساخت کلید (پیام «Telegram» در اپ؛ یک رشته‌ی کوتاه حرف و عدد)" if attempt == 1
                       else "کد پذیرفته نشد؛ همان پیام را دقیق (با حرف بزرگ و کوچک) وارد کنید: کد حرف و عدد").strip()
            r = s.post(f"{BASE}/auth/login", data={"phone": phone, "random_hash": rnd, "password": code}, headers=XHR, timeout=30)
            if r.text.strip() == "true":
                break
        else:
            raise RuntimeError("کد my.telegram.org پذیرفته نشد؛ دوباره «ورود» را بزنید تا کد تازه بیاید.")
        _save(s, store)
        page = s.get(f"{BASE}/apps", timeout=30).text
    return _read_or_create(s, page, store, say)
