"""
Runs the login flows of automation/social/login.py from the web UI.

A flow needs a human in the middle (the code the network texts to the phone), so each login
runs in its own thread and talks through a WebIO object: when the flow asks for a code the
job goes to phase "waiting", the UI shows an input, and the answer travels back on a queue.
One login at a time — the networks send codes to the same phone and parallel logins confuse
both the person and the networks.
"""

import os
import queue
import sys
import threading
import time
import uuid

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "automation", "social"))
sys.path.insert(0, os.path.join(ROOT, "automation"))
import login as L  # noqa: E402

NETS = {"eitaa": "ایتا", "bale": "بله", "rubika": "روبیکا", "whatsapp": "واتساپ",
        "telegram": "تلگرام", "instagram": "اینستاگرام", "linkedin": "لینکدین", "site": "پنل سایت"}
SITE_ACTIONS = {"login", "check", "logout", "urlfix-plan", "urlfix-apply", "write", "publish", "seo-apply", "social-send", "news-write"}
ANSWER_TIMEOUT = 300


class Job:
    def __init__(self, net, action):
        self.id = uuid.uuid4().hex[:10]
        self.account = None
        self.result = None
        self.net, self.action = net, action
        self.phase = "running"            # running | waiting | done | error
        self.prompt, self.secret, self.link_code, self.qr = None, False, None, None
        self.messages, self.ok = [], None
        self.started = time.time()
        self.answers = queue.Queue()

    def view(self):
        return {"id": self.id, "account": self.account, "result": self.result, "net": self.net, "net_fa": NETS.get(self.net, self.net), "action": self.action,
                "phase": self.phase, "prompt": self.prompt, "secret": self.secret, "link_code": self.link_code, "qr": self.qr,
                "messages": self.messages[-20:], "ok": self.ok, "elapsed": int(time.time() - self.started)}


class WebIO:
    def __init__(self, job):
        self.job = job

    def say(self, msg):
        self.job.messages.append(str(msg).strip())

    def ask(self, prompt, secret=False):
        j = self.job
        j.prompt, j.secret, j.phase = prompt, secret, "waiting"
        try:
            ans = j.answers.get(timeout=ANSWER_TIMEOUT)
        except queue.Empty:
            raise TimeoutError("۵ دقیقه کدی وارد نشد؛ دوباره «ورود» را بزنید.")
        j.prompt, j.secret, j.phase = None, False, "running"
        if ans is None:
            raise RuntimeError("لغو شد.")
        return ans.strip()

    def link_code(self, code, how):
        self.job.link_code = code
        self.say(how)

    def qr(self, png_b64):
        self.job.qr = png_b64


_lock = threading.Lock()
_current = None


def current():
    return _current.view() if _current else None


def start(net, action="login", params=None, account=None):
    global _current
    if net not in NETS:
        raise ValueError("unknown network")
    with _lock:
        if _current and _current.phase in ("running", "waiting"):
            raise RuntimeError(f"ورود به {NETS[_current.net]} هنوز در جریان است.")
        job = _current = Job(net, action)
        job.account = account

    if net == "site":
        if action not in SITE_ACTIONS:
            raise ValueError("unknown action")
        threading.Thread(target=_site_work, args=(job, action, params or {}), daemon=True, name="site").start()
        return job.view()

    def work():
        L.IO = WebIO(job)
        import accounts
        acct = accounts.get_account(account) if account else accounts.default(net)
        L.use(acct)
        if acct:
            job.messages.append(f"حساب: {acct['label']} — {acct.get('phone') or acct.get('username') or ''}".strip(" —"))
        try:
            L.load_env()
            if action == "logout":
                import shutil
                if not acct:
                    raise ValueError("حسابی انتخاب نشده")
                shutil.rmtree(os.path.join(L.SESSIONS, net, acct["id"]), ignore_errors=True)
                L.save_status(net, False, "logged out from dashboard")
                job.ok = True
                job.messages.append(f"از {NETS[net]} خارج شدید و نشست پاک شد.")
            elif action == "act":
                import actions
                p = params or {}
                res = actions.act(net, p.get("kind"), account=(acct or {}).get("id"), target=p.get("target"), text=p.get("text", ""),
                                  media=p.get("media"), link=p.get("link"), item_id=p.get("item_id"),
                                  content_type=p.get("content_type"), product=p.get("product"))
                job.ok = res.get("status") in ("published", "sent-to-operator")
                if res.get("url"):
                    job.messages.append("لینک: " + res["url"])
                job.messages.append("ثبت در تاریخچه‌ی انتشار و «روند تولید» (" + res["item_id"] + ")")
            elif action == "validate":
                import validate
                if not acct:
                    raise ValueError("حسابی انتخاب نشده")
                res = validate.validate(acct, public=bool((params or {}).get("public")))
                job.ok = res["fail"] == 0
                job.result = res
                job.messages.append(f"نتیجه: {res['ok']} موفق، {res['fail']} ناموفق، {res['skip']} رد شده")
            elif action == "check":
                fn = {"telegram": L.check_telegram, "instagram": L.check_instagram,
                      "linkedin": L.check_linkedin}.get(net, lambda: L.check_web(net))
                job.ok = bool(fn())
                job.messages.append("وارد هستید." if job.ok else "وارد نیستید.")
            else:
                fn = {"telegram": L.login_telegram, "instagram": L.login_instagram,
                      "linkedin": L.login_linkedin}.get(net, lambda: L.login_web(net))
                job.ok = bool(fn())
                if job.ok and net != "linkedin":       # the two-stage test right away: connected? can it post a story?
                    import validate
                    job.messages.append("— تست ۲ مرحله‌ای: ۱) اتصال  ۲) گذاشتن استوری —")
                    res = validate.validate(acct, story=True)    # each step reports itself in this window
                    job.messages.append(f"نتیجه‌ی تست: {res['ok']} موفق، {res['fail']} ناموفق، {res['skip']} رد شده")
                    job.result = res
                    L.use(acct)
                if job.ok:
                    _kick("social", "reschedule")
                    job.messages.append("محتوای عقب‌افتاده‌ی این شبکه دوباره زمان‌بندی شد؛ از این به بعد خودکار منتشر می‌شود (صف انتشار).")
            job.phase = "done"
        except SystemExit as exc:              # login.py exits with a message when .env is missing a value
            job.ok, job.phase = False, "error"
            job.messages.append(str(exc))
        except Exception as exc:               # noqa: BLE001
            job.ok, job.phase = False, "error"
            friendly = type(exc).__name__ in ("Blocked", "NotLoggedIn", "ValueError", "NotLoaded", "TryLater", "RuntimeError", "TimeoutError") \
                and "Call log" not in str(exc)
            job.messages.append(str(exc) if friendly else f"{type(exc).__name__}: {str(exc)[:240]}")
            if action not in ("act", "check", "validate"):   # a check that could not run says nothing about the sign-in
                L.save_status(net, False, f"{type(exc).__name__}")
        finally:
            L.IO = L.TerminalIO()
            L.use(None)

    threading.Thread(target=work, daemon=True, name=f"social-{net}").start()
    return job.view()


def _kick(kind, what):
    """Run the publishing tick in the background right after a sign-in, instead of waiting for the timer."""
    import subprocess
    py = os.path.join(ROOT, ".venv", "bin", "python")
    if kind == "site":
        cmd, cwd = [py, "tick.py"], os.path.join(ROOT, "automation", "site")
    else:
        cmd, cwd = [py, "publisher.py", what], os.path.join(ROOT, "automation", "social")
    subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def _site_work(job, action, params):
    """Site panel jobs: same window, same code prompt as the networks."""
    sys.path.insert(0, os.path.join(ROOT, "automation", "site"))
    import panel
    say = WebIO(job).say
    panel.IO = WebIO(job)
    try:
        if action == "login":
            job.ok = bool(panel.login(params.get("mobile")))
            if job.ok:
                _kick("site", "tick.py")
                say("مقاله و خبرهای منتظر از همین حالا (یکی‌یکی، با فاصله) روی سایت منتشر می‌شوند.")
        elif action == "check":
            job.ok = bool(panel.check())
            say("وارد پنل سایت هستید." if job.ok else "وارد پنل سایت نیستید.")
        elif action == "logout":
            job.ok = panel.logout()
            say("نشست پنل سایت پاک شد.")
        elif action == "urlfix-plan":
            import urlfix
            say("خواندن مقاله‌ها، دسته‌ها و ریدایرکت‌ها از پنل… (چند دقیقه)")
            res = urlfix.plan()
            job.result = {"counts": res["counts"], "middleware_live": res["middleware_live"]}
            c = res["counts"]
            say(f"{c['article']} مقاله، {c['blog_category'] + c['product_category']} دسته، {c['redirect_add'] + c['redirect_fix']} ریدایرکت، "
                f"{c['body_links']} مقاله با لینک قدیمی." + ("" if res["middleware_live"] else " — میان‌افزار ۳۰۱ هنوز روی سایت نیست."))
            job.ok = True
        elif action == "urlfix-apply":
            import urlfix
            res = urlfix.apply(say=say)
            bad = [v for v in res["verify"] if not v["ok"]]
            job.result = {"applied": res["applied"], "bad": len(bad)}
            job.ok = not bad
        elif action == "write":
            import articles
            d = articles.write(params.get("item_id"), say=say)
            job.result = {"id": d["id"], "status": d["status"]}
            job.ok = d["status"] == "draft"
        elif action == "news-write":
            import news
            news.collect(say=say)
            d = news.write(say=say)
            if not d:
                say("الان خبر تازه و مرتبطی (۴۸ ساعت اخیر) در منابع نبود؛ منابع هر ساعت دوباره خوانده می‌شوند.")
            job.result = {"id": d and d["id"]}
            job.ok = bool(d)
        elif action == "publish":
            import articles
            import news
            mod = news if "-news-" in params["item_id"] else articles
            d = mod.publish(params["item_id"], say=say)
            job.result = {"id": d["id"], "url": d.get("url")}
            if d.get("url"):
                say("لینک: " + d["url"])
            job.ok = d.get("status") == "published"
        elif action == "social-send":
            sys.path.insert(0, os.path.join(ROOT, "automation", "social"))
            import publisher
            q = publisher.publish(publisher.load(params["id"]), say=say, force=True)
            job.result = {"status": q["status"], "results": q.get("results")}
            job.ok = q["status"] == "done"
        elif action == "seo-apply":
            import seo_tasks
            seo_tasks.apply(params["id"], say=say)
            job.ok = True
        job.phase = "done"
    except Exception as exc:                   # noqa: BLE001
        job.ok, job.phase = False, "error"
        friendly = type(exc).__name__ in ("NotLoggedIn", "RuntimeError", "ValueError", "TimeoutError")
        job.messages.append(str(exc) if friendly else f"{type(exc).__name__}: {str(exc)[:240]}")
    finally:
        panel.IO = panel.TerminalIO()


def answer(text):
    if not _current or _current.phase != "waiting":
        raise RuntimeError("الان منتظر کدی نیستیم.")
    _current.answers.put(text)
    return _current.view()


def cancel():
    if _current and _current.phase == "waiting":
        _current.answers.put(None)
    return current()
