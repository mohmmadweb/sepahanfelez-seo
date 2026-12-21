"""
Doing things on the networks: post to a channel, send a message, publish a story.

    act(net, kind, target=None, text="", media=None, link=None, item_id=None)
      net   telegram | instagram | linkedin | bale | eitaa | rubika | whatsapp
      kind  post (channel/feed) | story | message (to a person/chat)
      target  @username / channel / phone; empty → the channel from .env; "me" → Saved Messages

Every call passes through safety.py (lock, caps, gaps, 24h pause on pushback), and is written
to the publishing history (automation/history.py) and to the item's trace («روند تولید این محتوا»).

How each network is driven:
  telegram   official client API (Telethon) — messages, channel posts, stories
  instagram  instagrapi on one fixed device session (the @lenzit_org setup): feed photo, story
             (+link sticker), DM. Upload errors are verified on the page before anything is retried.
  linkedin   official REST API (Posts + Images) with the OAuth token from the dashboard
  bale/eitaa/rubika/whatsapp  their web apps in a logged-in headless browser. None of them offers
             a story API, so kind=story delivers the file to Saved Messages for the operator to repost.
"""

import json
import os
import re
import sys
import time
from datetime import datetime, timedelta

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "dashboard"))

import login as L  # noqa: E402
import safety  # noqa: E402
from history import record  # noqa: E402
from sf import trace  # noqa: E402
from sf.env import get  # noqa: E402

CAN = {
    "telegram": {"post", "story", "message"},
    "instagram": {"post", "story", "message"},
    "linkedin": {"post"},
    "bale": {"post", "story", "message"},
    "eitaa": {"post", "story", "message"},
    "rubika": {"post", "story", "message"},
    "whatsapp": {"story", "message"},
}
KIND_FA = {"post": "پست", "story": "استوری", "message": "پیام"}
CHANNEL_ENV = {"telegram": "TELEGRAM_CHANNEL", "bale": "BALE_CHANNEL", "eitaa": "EITAA_CHANNEL", "rubika": "RUBIKA_CHANNEL"}


class NotLoggedIn(Exception):
    pass


def _say(msg):
    L.IO.say(msg)


def _jpeg(path):
    """Instagram and some web apps want JPEG; convert PNG/WebP to a sibling .jpg."""
    if path.lower().endswith((".jpg", ".jpeg")):
        return path
    from PIL import Image
    out = os.path.splitext(path)[0] + ".jpg"
    Image.open(path).convert("RGB").save(out, quality=92)
    return out


def _seen(text, body):
    """Is the sent text on the page? Emoji are often drawn as images and spacing differs, so compare letters only."""
    norm = lambda t: re.sub(r"[^\w\u0600-\u06FF]+", "", (t or "").replace("\u200c", ""))  # noqa: E731
    core = norm(text)[:24]
    return bool(core) and core in norm(body)


def _is_video(path):
    return bool(path) and path.lower().endswith((".mp4", ".mov", ".m4v"))


# ================================================================ Telegram
def _telegram(kind, target, text, media, link):
    from telethon import functions, types
    from telethon.errors import FloodWaitError
    client = L._telegram_client()
    client.connect()
    try:
        if not client.is_user_authorized():
            raise NotLoggedIn("تلگرام وارد نشده است.")
        peer = "me" if (target or "me") in ("me", "saved") else target
        try:
            if kind == "story":
                ent = client.get_input_entity(peer)
                up = client.upload_file(media)
                med = (types.InputMediaUploadedDocument(file=up, mime_type="video/mp4", attributes=[
                    types.DocumentAttributeVideo(duration=15, w=1080, h=1920, supports_streaming=True)])
                       if _is_video(media) else types.InputMediaUploadedPhoto(file=up))
                client(functions.stories.SendStoryRequest(peer=ent, media=med, caption=text or None,
                                                          privacy_rules=[types.InputPrivacyValueAllowAll()], period=86400))
                return {"status": "published", "detail": "استوری تلگرام منتشر شد", "url": None, "message_id": None}
            msg = client.send_file(peer, media, caption=text or None) if media else client.send_message(peer, text, link_preview=True)
            ent = client.get_entity(peer)
            uname = getattr(ent, "username", None)
            url = f"https://t.me/{uname}/{msg.id}" if uname and peer != "me" else None
            return {"status": "published", "detail": f"ارسال شد به {uname or peer}", "url": url, "message_id": msg.id}
        except FloodWaitError as exc:
            if exc.seconds > 120:
                safety.raise_alert("telegram", "FloodWait", f"{exc.seconds}s", (L.ACCT or {}).get("id"))
            raise
    finally:
        client.disconnect()


# ================================================================ Instagram
IG_SENSITIVE = ("ChallengeRequired", "FeedbackRequired", "LoginRequired", "PleaseWaitFewMinutes",
                "ClientThrottledError", "SentryBlock", "RateLimitError")


def _instagram(kind, target, text, media, link):
    from instagrapi import exceptions as E
    sensitive = tuple(getattr(E, x) for x in IG_SENSITIVE if hasattr(E, x))
    if not os.path.exists(L.IG_SESSION()):
        raise NotLoggedIn("اینستاگرام وارد نشده است.")
    cl = L._ig_client()
    cl.expose = lambda *a, **k: {}      # instagrapi calls a removed endpoint after uploads → false error → duplicate posts
    started = datetime.now().astimezone()
    try:
        try:
            if kind == "post":
                m = cl.video_upload(media, text) if _is_video(media) else cl.photo_upload(_jpeg(media), text)
                return {"status": "published", "url": f"https://www.instagram.com/p/{m.code}/", "message_id": str(m.pk),
                        "detail": "پست منتشر شد"}
            if kind == "story":
                from instagrapi.types import StoryLink
                links = [StoryLink(webUri=link, x=0.5, y=0.82, width=0.55, height=0.07)] if link else []
                st = cl.video_upload_to_story(media, "", links=links) if _is_video(media) else \
                    cl.photo_upload_to_story(_jpeg(media), "", links=links)
                return {"status": "published", "message_id": str(st.pk), "detail": "استوری منتشر شد",
                        "url": f"https://www.instagram.com/stories/{cl.username}/{st.pk}/"}
            if kind == "message":
                uid = cl.user_id_from_username(target.lstrip("@"))
                if media:
                    cl.direct_send_photo(_jpeg(media), user_ids=[uid])
                dm = cl.direct_send(text, user_ids=[uid]) if text else None
                return {"status": "published", "detail": f"دایرکت به @{target.lstrip('@')}", "message_id": str(getattr(dm, "id", "")), "url": None}
        except sensitive:
            raise
        except Exception:
            found = _ig_verify(cl, kind, started)        # maybe it went through and only a later call failed
            if found:
                _say("خطا بعد از آپلود؛ روی صفحه پیدا شد — دوباره ارسال نمی‌شود.")
                return found
            raise
    except sensitive as exc:
        safety.raise_alert("instagram", type(exc).__name__, str(exc), (L.ACCT or {}).get("id"))
        raise
    finally:
        try:
            cl.dump_settings(L.IG_SESSION())
        except Exception:                                              # noqa: BLE001
            pass
    raise ValueError(kind)


def _ig_verify(cl, kind, since):
    try:
        if kind == "post":
            for m in cl.user_medias_v1(cl.user_id, amount=3):
                if m.taken_at and m.taken_at >= since - timedelta(minutes=2):
                    return {"status": "published", "url": f"https://www.instagram.com/p/{m.code}/", "message_id": str(m.pk), "detail": "تأیید روی صفحه"}
        if kind == "story":
            for s in cl.user_stories(cl.user_id):
                if s.taken_at and s.taken_at >= since - timedelta(minutes=2):
                    return {"status": "published", "message_id": str(s.pk), "detail": "تأیید روی صفحه", "url": None}
    except Exception:                                                  # noqa: BLE001
        return None
    return None


# ================================================================ LinkedIn (official API)
LI_TOKEN = lambda: os.path.join(L.profile_dir("linkedin"), "token.json")  # noqa: E731


def _li_version():
    d = datetime.now() - timedelta(days=60)          # LinkedIn keeps ~12 months of monthly API versions
    return d.strftime("%Y%m")


def _linkedin(kind, target, text, media, link):
    import requests
    try:
        with open(LI_TOKEN(), encoding="utf-8") as fh:
            tok = json.load(fh)
    except FileNotFoundError:
        raise NotLoggedIn("لینکدین وصل نشده است.")
    if tok.get("expires_at", 0) < time.time():
        raise NotLoggedIn("توکن لینکدین منقضی شده؛ دوباره وصل کنید.")
    org = get("LINKEDIN_ORG_ID")
    author = f"urn:li:organization:{org}" if (target == "org" and org) else f"urn:li:person:{tok['sub']}"
    h = {"Authorization": f"Bearer {tok['access_token']}", "LinkedIn-Version": get("LINKEDIN_API_VERSION", _li_version()),
         "X-Restli-Protocol-Version": "2.0.0", "Content-Type": "application/json"}
    content = None
    if media and not _is_video(media):
        r = requests.post("https://api.linkedin.com/rest/images?action=initializeUpload", headers=h, timeout=30,
                          json={"initializeUploadRequest": {"owner": author}})
        r.raise_for_status()
        v = r.json()["value"]
        with open(_jpeg(media), "rb") as fh:
            requests.put(v["uploadUrl"], data=fh.read(), headers={"Authorization": h["Authorization"]}, timeout=120).raise_for_status()
        content = {"media": {"id": v["image"]}}
    body = {"author": author, "commentary": text + (f"\n\n{link}" if link else ""), "visibility": "PUBLIC",
            "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
            "lifecycleState": "PUBLISHED", "isReshareDisabledByAuthor": False}
    if content:
        body["content"] = content
    r = requests.post("https://api.linkedin.com/rest/posts", headers=h, json=body, timeout=60)
    if r.status_code == 429:
        safety.raise_alert("linkedin", "RateLimit", r.text[:200], (L.ACCT or {}).get("id"))
    if r.status_code >= 300:
        raise RuntimeError(f"LinkedIn {r.status_code}: {r.text[:300]}")
    urn = r.headers.get("x-restli-id", "")
    return {"status": "published", "url": f"https://www.linkedin.com/feed/update/{urn}/" if urn else None,
            "message_id": urn, "detail": "پست لینکدین منتشر شد" + (" (صفحه‌ی شرکت)" if author.startswith("urn:li:organization") else "")}


# ================================================================ web messengers
SAVED_NAMES = ["Saved Messages", "پیام‌های ذخیره‌شده", "پیام های ذخیره شده", "ذخیره شده", "Saved"]


def _must_be_in(page, net, seconds=60):
    """Signed out → NotLoggedIn (publishing waits for a sign-in). Did not load → NotLoaded (tried again in minutes)."""
    st = L._state(page, net, seconds)
    if st is None:
        raise L.NotLoaded(f"{L.WEB[net]['fa']} کامل باز نشد")
    if not st:
        raise NotLoggedIn(f"{L.WEB[net]['fa']} وارد نشده است.")


def _web(net, kind, target, text, media, link):
    """Bale/Eitaa/Rubika/WhatsApp through their web apps. Selectors are best-known; the first real
    send from the dashboard is the test, and every send leaves a screenshot in the job log."""
    from playwright.sync_api import sync_playwright
    cfg = L.WEB[net]
    if kind == "story" and net == "bale":
        return _bale_story(media, text)
    if kind == "story" and net == "whatsapp":
        return _whatsapp_status(media, text)
    if kind == "story":                         # no story button found in this web app yet → operator one-tap
        target = "me"
        text = ("📌 استوری برای انتشار — " + (text or "")).strip()
    target = (target or "me").strip()
    shot = os.path.join(L.profile_dir(net), "last-send.png")
    if link:
        text = (text + "\n" + link).strip()
    if net == "bale":
        return _bale_send(target, text, media, shot)
    with sync_playwright() as p:
        ctx = L._browser(p, net)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            if net == "whatsapp":
                phone = L.local_phone(L.ACCT["phone"]) if target == "me" else re.sub(r"\D", "", target)
                phone = phone if phone.startswith("98") else "98" + phone.lstrip("0")
                page.goto(f"https://web.whatsapp.com/send?phone={phone}", wait_until="domcontentloaded")
                box = page.locator("footer div[contenteditable=true]").first
                try:                                   # WhatsApp loads the chats for ~25 s after opening
                    box.wait_for(timeout=75000)
                except Exception:                      # noqa: BLE001
                    _must_be_in(page, net, 10)
                    raise RuntimeError("گفتگوی واتساپ باز نشد")
            else:
                L._open(page, net)
                _must_be_in(page, net)
                _open_chat(page, net, target)
                box = L._first_visible(page, [".input-message-input[contenteditable=true]", ".composer_rich_textarea[contenteditable=true]",
                                              "footer [contenteditable=true]",
                                              "[contenteditable=true][role=textbox]", "textarea"], timeout=20000)
                if not box:
                    raise RuntimeError("جعبه‌ی پیام پیدا نشد")
            wa_sent = None
            if media and net == "whatsapp":               # Attach → (image input) → caption → Send
                btn = _wa_attach_and_send(page, page.locator("footer button[aria-label=Attach]").first, media, text)
                for _ in range(40):                       # the preview closes once the photo is sent
                    page.wait_for_timeout(1500)
                    if not btn.count() or not btn.is_visible():
                        break
                wa_sent = not (btn.count() and btn.is_visible())
            elif media and net == "eitaa":
                page.locator(".chat .attach-file").first.click()          # attach menu → «عکس یا ویدئو» → file chooser
                page.wait_for_timeout(900)
                with page.expect_file_chooser(timeout=10000) as fc:
                    page.locator(".attach-file .btn-menu-item, .btn-menu.active .btn-menu-item").first.click()
                fc.value.set_files(media if _is_video(media) else _jpeg(media))
                pop = page.locator(".popup-send-photo")
                pop.first.wait_for(state="visible", timeout=20000)
                cap = pop.locator(".input-message-input[contenteditable=true]").first
                if text and cap.count():
                    cap.click()
                    page.keyboard.insert_text(text)
                page.wait_for_timeout(1200)
                pop.locator(".btn-primary, .btn-send").first.click()
                pop.first.wait_for(state="hidden", timeout=40000)
            elif media:
                files = page.locator("input[type=file]")
                if files.count() == 0:
                    for sel in ("[data-icon=plus]", "[data-icon=attach-menu-plus]", ".attach-file", "button[aria-label*=Attach]",
                                "button[aria-label*=پیوست]", "[class*=attach]"):
                        if page.locator(sel).count():
                            page.locator(sel).first.click()
                            page.wait_for_timeout(800)
                            break
                inp = page.locator("input[type=file][accept*=image], input[type=file][accept*='.jpg'], input[type=file]").first
                inp.set_input_files(media)
                page.wait_for_timeout(3000)
                cap = L._first_visible(page, [".popup-send-photo .input-message-input[contenteditable=true]",
                                              "div[contenteditable=true][data-tab]", "[role=dialog] [contenteditable=true]",
                                              "[role=dialog] textarea"], timeout=6000)
                if cap and text:
                    cap.click()
                    page.keyboard.insert_text(text)
                page.keyboard.press("Enter")
                page.wait_for_timeout(1500)
                send = L._first_visible(page, [".popup-send-photo .btn-primary", "[data-icon=send]", "[role=dialog] button[type=submit]"], timeout=2500)
                if send:
                    send.click()
            else:
                box.click()
                page.keyboard.insert_text(text)
                page.wait_for_timeout(500)
                page.keyboard.press("Enter")
            page.wait_for_timeout(5000)
            page.screenshot(path=shot)
            body = page.inner_text("body")
            sent = wa_sent if wa_sent is not None else (_seen(text, body) if text else True)
            return {"status": "sent-to-operator" if kind == "story" else ("published" if sent else "failed"),
                    "detail": (f"فرستاده شد به {target}" if sent else "ارسال تأیید نشد — تصویر: " + shot), "url": None, "message_id": None,
                    "screenshot": shot}
        finally:
            ctx.close()


def _wa_attach_and_send(page, opener, media, text):
    """WhatsApp Web: open the attach/add menu, give the image to its file input, caption, Send.
    Only visible controls: the page keeps hidden copies of these menus (seen 11-10)."""
    photos = page.locator("button[aria-label='Photos & videos']:visible, li:has-text('Photos & videos'):visible, "
                          "[role=button]:has-text('Photos & videos'):visible").first
    page.wait_for_timeout(3000)                        # the chat settles (drafts, scroll) before the menu answers
    opened = False
    for i in range(5):
        try:
            target = opener if i % 2 == 0 else opener.locator("span").first      # the button, then its icon
            target.click(timeout=10000)               # a real click: a forced one only shows the tooltip
        except Exception:                              # noqa: BLE001
            opener.click(force=True)
        try:
            photos.wait_for(state="visible", timeout=4000)
            opened = True
            break
        except Exception:                                              # noqa: BLE001
            page.mouse.move(10, 10)
            page.wait_for_timeout(1500)
    if not opened:
        raise RuntimeError("منوی پیوست واتساپ باز نشد")
    with page.expect_file_chooser(timeout=10000) as fc:
        photos.click(force=True)
    fc.value.set_files(media if _is_video(media) else _jpeg(media))
    send = page.locator("[aria-label^='Send']:visible, [data-icon=send]:visible, [data-icon=wds-ic-send-filled]:visible").first
    send.wait_for(timeout=30000)
    cap = page.locator("[aria-label='Add a caption']:visible, [aria-placeholder*='caption' i]:visible").first
    if text:
        try:
            cap.wait_for(timeout=5000)
            cap.click()
            page.keyboard.insert_text(text[:700])
        except Exception:                                              # noqa: BLE001
            pass
    send.click(force=True)
    return send


def _whatsapp_status(media, text=""):
    """A real WhatsApp status from WhatsApp Web: Status → Add status → Photos & videos → file → Send."""
    from playwright.sync_api import sync_playwright
    if not media or not os.path.exists(media):
        raise ValueError("استوری واتساپ به عکس یا ویدئو نیاز دارد")
    shot = os.path.join(L.profile_dir("whatsapp"), "last-story.png")
    with sync_playwright() as p:
        ctx = L._browser(p, "whatsapp")
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            L._open(page, "whatsapp")
            _must_be_in(page, "whatsapp", 80)
            page.locator("#pane-side").wait_for(timeout=30000)
            page.locator("[aria-label=Status]").first.click()
            page.locator("[aria-label='Add status']").first.wait_for(timeout=20000)
            page.wait_for_timeout(2000)
            cap = _wa_attach_and_send(page, page.locator("[aria-label='Add status']").first, media, text)
            for _ in range(40):                                 # upload; the editor closes when it is posted
                page.wait_for_timeout(1500)
                if not cap.count() or not cap.is_visible():
                    break
            page.wait_for_timeout(3000)
            page.screenshot(path=shot)
            ok = not (cap.count() and cap.is_visible())
            return {"status": "published" if ok else "failed",
                    "detail": "استوری (Status) واتساپ منتشر شد" if ok else "پنجره‌ی ارسال استوری واتساپ بسته نشد — تصویر: " + shot,
                    "url": None, "message_id": None, "screenshot": shot}
        finally:
            ctx.close()


def _bale_me_uid(page):
    """Bale's Saved Messages is «فضای شخصی» in the profile menu — never found by search, because public channels
    named «پیام‌های ذخیره شده» come up there. Its chat address (uid) is remembered after the first visit."""
    f = os.path.join(L.profile_dir("bale"), "me_uid")
    if os.path.exists(f):
        return open(f, encoding="utf-8").read().strip()
    page.goto("https://web.bale.ai/chat", wait_until="domcontentloaded")
    _must_be_in(page, "bale")
    page.wait_for_timeout(3000)
    page.locator("[aria-label=profile]").first.click(force=True)
    page.wait_for_timeout(1500)
    page.get_by_text("فضای شخصی", exact=True).first.click(force=True)
    page.wait_for_timeout(3500)
    m = re.search(r"uid=(\d+)", page.url)
    if not m:
        raise RuntimeError("«فضای شخصی» بله باز نشد")
    with open(f, "w", encoding="utf-8") as fh:
        fh.write(m.group(1))
    return m.group(1)


def _bale_send(target, text, media, shot):
    """Bale web: only the account's own «فضای شخصی» (Saved Messages) — the company has no Bale channel."""
    from playwright.sync_api import sync_playwright
    if target not in ("me", ""):
        raise ValueError("در بله فقط استوری و «فضای شخصی» استفاده می‌شود (کانال بله تعریف نشده).")
    with sync_playwright() as p:
        ctx = L._browser(p, "bale")
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            uid = _bale_me_uid(page)
            page.goto(f"https://web.bale.ai/chat?uid={uid}", wait_until="domcontentloaded")
            _must_be_in(page, "bale")
            page.wait_for_timeout(3000)
            if media:
                page.locator("input[type=file]").first.set_input_files(_jpeg(media) if not _is_video(media) else media)
                cap = page.locator("textarea[aria-label='توضیحات فایل']").first
                cap.wait_for(timeout=15000)
                if text:
                    cap.fill(text)
                page.locator("[data-testid=confirm-button]").first.click()
            else:
                box = page.locator("#editable-message-text").first
                box.wait_for(timeout=15000)
                box.click(force=True)
                page.keyboard.insert_text(text)
                page.wait_for_timeout(400)
                page.keyboard.press("Enter")
            page.wait_for_timeout(6000)
            page.screenshot(path=shot)
            sent = _seen(text, page.inner_text("body")) if text else True
            return {"status": "published" if sent else "failed",
                    "detail": "فرستاده شد به «فضای شخصی» بله" if sent else "ارسال تأیید نشد — تصویر: " + shot,
                    "url": None, "message_id": None, "screenshot": shot}
        finally:
            ctx.close()


def _bale_story(media, text=""):
    """A real Bale story («ماجرا») from web.bale.ai: (+) AddStatus → «نگارخانه» → file → «تایید و ارسال».
    Audience is Bale's own setting for the account (contacts by default)."""
    from playwright.sync_api import sync_playwright
    if not media or not os.path.exists(media):
        raise ValueError("استوری بله به عکس یا ویدئو نیاز دارد")
    shot = os.path.join(L.profile_dir("bale"), "last-story.png")
    with sync_playwright() as p:
        ctx = L._browser(p, "bale")
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            page.goto("https://web.bale.ai/chat", wait_until="domcontentloaded")
            _must_be_in(page, "bale")
            page.wait_for_timeout(4000)
            page.locator("svg[aria-label='AddStatus-icon']").first.click(timeout=15000, force=True)
            page.wait_for_timeout(1500)
            with page.expect_file_chooser(timeout=10000) as fc:
                page.get_by_text("نگارخانه", exact=True).first.click()
            fc.value.set_files(media if _is_video(media) else _jpeg(media))
            send = page.locator("button", has_text=re.compile(r"^\s*تایید و ارسال\s*$"))
            send.first.wait_for(timeout=30000)
            page.wait_for_timeout(1500)
            for _ in range(2):
                send.first.click(force=True)
                page.wait_for_timeout(2500)
                save = page.locator("button", has_text=re.compile(r"^\s*ذخیره\s*$"))
                if save.count() and save.first.is_visible():     # the audience window: keep the account's own choice
                    save.first.click(force=True)
                    page.wait_for_timeout(1500)
                    continue
                break
            for _ in range(40):                                 # upload, then the editor closes
                page.wait_for_timeout(1500)
                if not send.count() or not send.first.is_visible():
                    break
            page.wait_for_timeout(2000)
            page.screenshot(path=shot)
            ok = not (send.count() and send.first.is_visible())
            return {"status": "published" if ok else "failed",
                    "detail": "ماجرای بله منتشر شد" if ok else "پنجره‌ی ارسال ماجرا بسته نشد — تصویر: " + shot,
                    "url": None, "message_id": None, "screenshot": shot}
        finally:
            ctx.close()


def _open_self_chat(page, net):
    """The account's own «پیام‌های ذخیره‌شده», opened by the account's own id and checked before anything is typed.
    Never through search: public channels with that very name come up there (seen on Bale)."""
    if net == "eitaa":
        my = page.evaluate("async()=>{const r=window.rootScope; if(!r) return null; return String(r.myId || await r.managers.rootScope.getMyId() || '')}")
        if not my:
            raise RuntimeError("شناسه‌ی خود حساب در ایتا پیدا نشد")
        page.evaluate("id=>{location.hash='#'+id}", my)
        ok = "id=>[...document.querySelectorAll('.chat .chat-info [data-peer-id], .chat .topbar [data-peer-id]')].some(e=>e.offsetParent && e.dataset.peerId===id)"
        try:
            page.wait_for_function(ok, arg=my, timeout=20000)
        except Exception:                                              # noqa: BLE001
            raise RuntimeError("گفتگوی «پیام‌های ذخیره‌شده»ی ایتا باز نشد (چیزی فرستاده نشد)")
        page.wait_for_timeout(1500)
        return
    guid = page.evaluate("""()=>{for(const k of Object.keys(localStorage)){
        const m=(localStorage.getItem(k)||'').match(/"user_guid"\\s*:\\s*"(u0[0-9A-Za-z]{20,40})"/); if(m) return m[1];} return null}""")
    if guid:
        page.evaluate("g=>{location.hash='#c='+g}", guid)
    else:
        own = page.locator("[class*=rbico-saved]:visible").first
        if not own.count():
            page.locator(".sidebar-tools-button, .btn-menu-toggle").first.click(timeout=8000)
            page.wait_for_timeout(1000)
        page.locator("[class*=rbico-saved]:visible").first.click(timeout=8000)
    try:                                                   # the open chat's own header must carry the «saved» avatar
        page.locator(".chat-info [class*=rbico-saved], .topbar [class*=rbico-saved]").first.wait_for(state="visible", timeout=15000)
    except Exception:                                                  # noqa: BLE001
        raise RuntimeError("گفتگوی «پیام‌های ذخیره‌شده»ی روبیکا باز نشد (چیزی فرستاده نشد)")
    page.wait_for_timeout(1500)


def _open_chat(page, net, target):
    if target == "me" and net in ("eitaa", "rubika"):
        return _open_self_chat(page, net)
    if target == "me":
        names = SAVED_NAMES
    else:
        names = [target.lstrip("@")]
        if net in ("eitaa", "rubika"):       # Telegram-WebK forks understand #@username
            page.goto(L.WEB[net]["url"] + "#@" + target.lstrip("@"), wait_until="domcontentloaded")
            page.wait_for_timeout(5000)
            if page.locator(".input-message-input[contenteditable=true]").count():
                return
    search = L._first_visible(page, [".input-search input", "input[type=search]", "input[placeholder*=جستجو]",
                                     "input[placeholder*=Search]", "input[type=text]"], timeout=15000)
    if not search:
        raise RuntimeError("جستجوی گفتگو پیدا نشد")
    for name in names:
        search.click()
        search.fill(name)
        page.wait_for_timeout(2500)
        hit = L._first_visible(page, [f".search-super .chatlist-chat:has-text('{name}')", f".chatlist-chat:has-text('{name}')",
                                      f"[role=listitem]:has-text('{name}')", f"a:has-text('{name}')", f"div[role=button]:has-text('{name}')"],
                               timeout=4000)
        if hit:
            hit.click()
            page.wait_for_timeout(2500)
            return
    raise RuntimeError(f"گفتگوی «{target}» پیدا نشد")


IMPL = {"telegram": _telegram, "instagram": _instagram, "linkedin": _linkedin,
        "bale": lambda *a: _web("bale", *a), "eitaa": lambda *a: _web("eitaa", *a),
        "rubika": lambda *a: _web("rubika", *a), "whatsapp": lambda *a: _web("whatsapp", *a)}


# ================================================================ entry point
def act(net, kind, target=None, text="", media=None, link=None, item_id=None, content_type=None, product=None, account=None):
    """account: account id (accounts.py); None → the network's default account."""
    import accounts
    if net not in IMPL or kind not in CAN.get(net, set()):
        raise ValueError(f"«{KIND_FA.get(kind, kind)}» برای {net} پشتیبانی نمی‌شود.")
    acct = accounts.get_account(account) if account else accounts.default(net)
    if not acct or acct["net"] != net:
        raise NotLoggedIn(f"برای {net} حسابی انتخاب یا اضافه نشده است.")
    L.use(acct)
    who = acct.get("phone") or ("@" + acct["username"] if acct.get("username") else acct["label"])
    if not target and kind == "post":
        target = get(CHANNEL_ENV.get(net, ""), "") if net in CHANNEL_ENV else ("org" if get("LINKEDIN_ORG_ID") else "me")
        if net in CHANNEL_ENV and not target:
            raise ValueError(f"کانال {net} در تنظیمات ({CHANNEL_ENV[net]}) خالی است.")
    if media and not os.path.isfile(media):
        raise ValueError("فایل رسانه پیدا نشد.")
    item_id = item_id or f"manual-{safety.now().strftime('%Y%m%d-%H%M%S')}-{net}"
    trace.step(item_id, "publish", f"درخواست {KIND_FA[kind]} در {net} با حساب {who}",
               detail=f"مقصد: {target or '—'} · متن: {len(text or '')} نویسه · رسانه: {os.path.basename(media) if media else '—'}",
               decision="از داشبورد درخواست شد" if item_id.startswith("manual-") else "زمانش در تقویم انتشار رسید")
    try:
        safety.check(net, kind, acct["id"])
    except safety.Blocked as exc:
        trace.step(item_id, "publish", "رد شد توسط قواعد ایمنی", detail=str(exc))
        L.use(None)
        record(net, kind if kind != "post" else "post", content_type=content_type, product=product, text=text,
               media=media, status="failed", plan_ref=item_id, account=acct["id"], error=str(exc))
        raise
    trace.step(item_id, "publish", "بررسی ایمنی", detail="سقف روزانه، فاصله‌ی حداقل و هشدار فعال بررسی شد — مجاز")
    _say(f"در حال ارسال {KIND_FA[kind]} به {net}…")
    try:
        with safety.lock(f"{net}-{acct['id']}"):
            try:
                res = IMPL[net](kind, target, text or "", media, link)
            except SystemExit as exc:            # login helpers exit with a message when a setting is missing
                raise NotLoggedIn(str(exc)) from None
    except Exception as exc:
        safety.note(net, kind, False, f"{type(exc).__name__}: {exc}", acct["id"])
        L.use(None)
        trace.step(item_id, "publish", "خطا", detail=f"{type(exc).__name__}: {str(exc)[:240]}",
                   decision="هشدار پلتفرم → توقف ۲۴ ساعته‌ی این شبکه" if safety.active_alert(net) else "دوباره به‌طور خودکار فرستاده نمی‌شود")
        record(net, kind, content_type=content_type, product=product, text=text, media=media, status="failed",
               plan_ref=item_id, account=acct["id"], error=f"{type(exc).__name__}: {exc}")
        raise
    ok = res.get("status") in ("published", "sent-to-operator")
    safety.note(net, kind, ok, res.get("detail", ""), acct["id"])
    L.use(None)
    trace.step(item_id, "publish", "نتیجه", detail=res.get("detail", ""), data={k: v for k, v in res.items() if k != "screenshot"})
    record(net, kind, content_type=content_type, product=f"{product or ''} · {who}".strip(" ·"), text=text, media=media, url=res.get("url"),
           message_id=res.get("message_id"), status=res.get("status", "published"), plan_ref=item_id, account=acct["id"])
    _say(("✓ " if ok else "✗ ") + res.get("detail", ""))
    res["item_id"] = item_id
    return res
