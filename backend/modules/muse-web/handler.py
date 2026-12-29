"""muse.ai via an isolated Playwright page. DOM adapted from muse2api (../LICENSE.muse2api)."""
import asyncio
import base64
import re
from contextlib import aclosing
from urllib.parse import urlsplit

from app.core.errors import ErrorCategory, RouterException, normalize_upstream_error
from app.core.http_client import http_client_manager
from app.modules.base import ChatStreamAccumulator
from app.modules.responses import invalid
from modules import _muse_web as web
from modules._omniroute import catalog, check_status
from modules.chatgpt_web.handler import playwright_proxy
from modules.workbuddy.handler import _image

SITE = 'https://muse.ai'
SESSION = ('hatch_sess', 'hatch_native_auth_device')
ROTATE = (*SESSION, 'hatch_gw', 'hatch_vml')
FILES = {'text/plain': 'txt', 'text/markdown': 'md', 'text/csv': 'csv',
         'application/json': 'json', 'application/pdf': 'pdf'}


def _attachment(part, index):
    if index >= 8:
        invalid('Muse Web: максимум 8 вложений')
    if part.get('type') in ('image_url', 'input_image'):
        try:
            image = _image(part.get('image_url'))['source']
        except RouterException:
            invalid('Muse Web: нужен PNG, JPEG, GIF или WebP в формате data URL')
        mime = image['media_type']
        return dict(name=f"image-{index}.{mime.split('/')[1]}", mimeType=mime, buffer=base64.b64decode(image['data']))
    file = part.get('file') if part.get('type') == 'file' else part if part.get('type') == 'input_file' else None
    url = file.get('file_data') if isinstance(file, dict) else None
    if not isinstance(url, str) or len(url) > ChatStreamAccumulator.MAX_BYTES:
        invalid('Muse Web: нужен file_data (data URL до 8 МиБ)')
    head, _, encoded = url.partition(',')
    mime = head.removeprefix('data:').removesuffix(';base64')
    if mime not in FILES or head != f'data:{mime};base64' or not encoded:
        invalid('Muse Web: поддерживаются TXT, Markdown, CSV, JSON и PDF в base64')
    name = file.get('filename', f'input-{index}.{FILES[mime]}')
    if (not isinstance(name, str) or not re.fullmatch(r'[\w-][\w. -]{0,126}', name)
            or not name.lower().endswith('.' + FILES[mime])):
        invalid('Muse Web: проверьте имя и расширение файла')
    try:
        data = base64.b64decode(encoded, validate=True)
        if mime == 'application/pdf':
            if not data.startswith(b'%PDF-'):
                raise ValueError
        elif '\0' in data.decode():
            raise ValueError
    except ValueError:
        invalid('Muse Web: неверное содержимое файла')
    return dict(name=name, mimeType=mime, buffer=data)


# Do not read the user's upload previews, the composer or assistant messages from an older turn.
STATE = r"""() => {
    const agent = e => !e.closest('.ms-auto,form');
    const all = sel => [...document.querySelectorAll(sel)].filter(agent);
    const bubbles = all('div[class*="hatch-agent-bubble-bg"]');
    const cards = all('[data-testid^="hatch-chat-attachment-presentation-"]');
    let busy = !!document.querySelector('button[aria-label*="Stop" i]');
    const texts = bubbles.map(b => {
        // Muse sizes its loading placeholder with a hidden, unformatted copy of the reply.
        if (b.querySelector('[data-hatch-loading-state]')) {
            busy = true;
            return '';
        }
        // Preserve code fences and inline formatting without a second HTML parser.
        const c = b.cloneNode(true);
        c.querySelectorAll('button,svg,script,style').forEach(e => e.remove());
        c.querySelectorAll('pre').forEach(e => {
            const code = e.querySelector('code') || e;
            const lang = code.className.match(/language-([\w+-]+)/)?.[1] || '';
            e.replaceWith('\n```' + lang + '\n' + code.textContent.trimEnd() + '\n```\n');
        });
        const tags = {CODE:'`', STRONG:'**', B:'**', EM:'*'};
        for (const e of c.querySelectorAll('code,strong,b,em,br,p,li,h1,h2,h3,div')) {
            const tag = tags[e.tagName];
            if (tag) {e.before(tag); e.after(tag)}
            else {if (e.tagName === 'LI') e.before('- '); e.after(e.tagName === 'P' ? '\n\n' : '\n')}
        }
        return c.textContent.trim();
    });
    return {texts, cards: cards.map(e => e.dataset.testid.endsWith('-video') || e.querySelector('video')
            ? 'video' : e.querySelector('img') ? 'image' : ''),
        busy,
        approval: !!document.querySelector('[data-testid="hatch-inline-approval-card"]'),
        limited: all('[role=alert],[role=status]').some(e => /out of credits|usage limit|limit reached|token limit/i.test(e.innerText))};
}"""


async def _media(page, kind, index):
    card = page.locator('[data-testid^="hatch-chat-attachment-presentation-"]:not(.ms-auto *, form *)').nth(index)
    tag = 'img' if kind == 'image' else 'video'
    media = card.locator(tag).first
    opener = card.locator('[aria-label^="Open generated image"], [aria-label^="Open video"], [aria-label^="Open animated video"]').first
    if await opener.count() or not await media.count() or (await card.get_attribute('aria-label') or '').startswith('Open generated image'):
        await (opener if await opener.count() else card).click()
        media = page.locator(f':is([role=dialog],[aria-modal=true]):visible {tag}').last
    # Read the authenticated blob before closing Chromium; never download arbitrary links from model text.
    data = await media.evaluate(r"""async (el, limit) => {
        const url = new URL(el.currentSrc || el.src || el.querySelector('source')?.src);
        if (url.protocol !== 'data:' && url.origin !== location.origin &&
            !(url.protocol === 'https:' && /\.(muse\.ai|cloudflarestorage\.com|videodelivery\.net|cloudflarestream\.com)$/.test(url.hostname))) return;
        const r = await fetch(url, {redirect:'error'});
        if (!r.ok || !r.body) return;
        const reader = r.body.getReader(), parts = [];
        let size = 0;
        while (true) {
            const {value, done} = await reader.read();
            if (done) break;
            if ((size += value.length) > limit) {await reader.cancel(); return 'large'}
            parts.push(value);
        }
        const blob = new Blob(parts, {type:r.headers.get('Content-Type')?.split(';')[0]});
        const file = new FileReader();
        return new Promise((resolve,reject) => {
            file.onload = () => resolve(file.result); file.onerror = reject; file.readAsDataURL(blob);
        });
    }""", (ChatStreamAccumulator.MAX_BYTES - 4096) * 3 // 4)
    if data == 'large':
        raise RouterException('Muse Web: медиа превышает лимит чата 8 МиБ после base64',
                              ErrorCategory.UPSTREAM_5XX, replay_safe=False)
    if not data or not data.startswith('data:' + kind + '/'):
        raise ValueError
    if kind == 'image':
        try:
            _image(data)
        except RouterException:
            raise ValueError from None
    else:
        mime, _, encoded = data.partition(',')
        prefix = base64.b64decode(encoded[:16], validate=True)
        if mime == 'data:video/webm;base64':
            if not prefix.startswith(b'\x1aE\xdf\xa3'):
                raise ValueError
        elif mime not in ('data:video/mp4;base64', 'data:video/quicktime;base64') or prefix[4:8] != b'ftyp':
            raise ValueError
    return data


def _thread(page):
    url = urlsplit(page.url)
    if url.scheme != 'https' or url.netloc != 'muse.ai' or not re.fullmatch(r'/thread/[\w.-]+/?', url.path):
        raise RouterException('Muse Web: проверьте сессию muse.ai', ErrorCategory.AUTH_ERROR, replay_safe=False)
    return url.path.rstrip('/')


async def _open(page, path):
    result = await page.goto(SITE + path, wait_until='domcontentloaded')
    if result and not result.ok:
        if result.status == 404 and path != '/thread/new':
            return None
        raise normalize_upstream_error(status_code=result.status, response_body=f'Muse Web: HTTP {result.status}')
    _thread(page)
    await page.wait_for_function("""() => {
        const shell = document.querySelector('[data-hatch-shell-hydration-state]');
        return !!document.querySelector('textarea') && (!shell || shell.dataset.hatchShellHydrationState === 'hydrated')
            && !document.body.innerText.includes('Connecting...');
    }""")
    return await page.evaluate(STATE)


async def _chat(page, request, turn):
    fresh = '/thread/new'
    base = await _open(page, turn.thread or fresh)
    prompt = turn.prompt
    if turn.thread:
        if (base and _thread(page) == turn.thread and base['texts'] and base['texts'][-1] == request.messages[-2].content
                and not base['busy'] and not base['approval']):
            prompt = request.messages[-1].content
        else:
            turn.thread = ''
            base = await _open(page, fresh)
    if not turn.thread and (base['texts'] or base['cards'] or base['busy'] or base['approval']):
        raise ValueError('Expected a blank thread')
    kind = {'muse-image': 'image', 'muse-video': 'video'}.get(turn.model)
    if kind:
        prompt = f'Generate one {kind} and attach it directly here, without publishing it: {prompt}'
    if _thread(page) != (turn.thread or fresh):
        raise ValueError('Unexpected navigation')
    if turn.files:
        upload = page.locator('input[type=file]').first
        if await upload.evaluate('e => e.multiple'):
            await upload.set_input_files(turn.files)
        else:
            for file in turn.files:
                await upload.set_input_files(file)
    box = page.locator('textarea:visible').first
    await box.fill(prompt)
    if await box.input_value() != prompt.replace('\r\n', '\n').replace('\r', '\n'):
        invalid('Muse Web: сайт обрезал запрос')
    send = page.locator('button:visible:is([aria-label*="Send" i],[aria-label*="Submit" i],'
                        '[aria-label*="发送"],[aria-label*="發送"],[data-testid*="send" i])').first
    if _thread(page) != (turn.thread or fresh):
        raise ValueError('Thread changed before submission')
    object.__setattr__(request, '_upstream_submission_started', True)
    if await send.count():
        await send.click()
    else:
        await box.press('Enter')

    last, stable = None, 0
    while True:
        await asyncio.sleep(0.2)
        state = await page.evaluate(STATE)
        path = _thread(page)
        if turn.thread and path != turn.thread:
            raise ValueError('Thread changed')
        if state['approval']:
            raise RouterException('Muse Web: действие требует подтверждения на сайте', ErrorCategory.INVALID_REQUEST, replay_safe=False)
        if state['limited']:
            raise RouterException('Muse Web: исчерпан лимит', ErrorCategory.RATE_LIMIT, replay_safe=False)
        text = '\n\n'.join(filter(None, state['texts'][len(base['texts']):]))
        stable = stable + 1 if not state['busy'] and last == state else 0
        if not kind and text and state != last:
            yield text
        last = state
        if stable < 4:
            continue
        if kind:
            if kind not in state['cards']:
                continue
            yield await _media(page, kind, state['cards'].index(kind))
            return
        if text:
            turn.thread = path if path != fresh else ''
            return


class MuseWeb(web.WebChat):
    provider = 'muse-web'
    models = catalog(__file__)
    attachment = staticmethod(_attachment)

    async def validate_credentials(self, ctx):
        try:
            jar = web.cookies(ctx, *SESSION)
            async with await http_client_manager.get_client(ctx.proxy_url, ctx.timeout) as client:
                result = await client.get(SITE + '/api/session', follow_redirects=False,
                                          headers={'Cookie': web.header(jar), 'Accept': 'application/json'})
                check_status(result, 'Muse Web')
                if result.json().get('status') != 'assigned':
                    return False, 'Проверьте сессию muse.ai', 0
                await web.rotate(ctx, jar, {c.name: c.value for c in result.cookies.jar if c.name in ROTATE and c.value})
            return True, 'OK', len(self.models)
        except RouterException as exc:
            return False, exc.message, 0
        except Exception:
            return False, 'Не удалось проверить сессию muse.ai', 0

    def stream_chat(self, request, ctx):
        return self._stream(request, ctx)

    async def snapshots(self, request, ctx, turn):
        from playwright.async_api import TimeoutError as BrowserTimeout, async_playwright
        jar = web.cookies(ctx, *SESSION)
        try:
            async with async_playwright() as pw:
                browser = await pw.chromium.launch(proxy=playwright_proxy(ctx.proxy_url))
                try:
                    page = await browser.new_page(locale='en-US', accept_downloads=False)
                    page.set_default_timeout(ctx.timeout * 1000)
                    await page.context.add_cookies([dict(name=k, value=v, url=SITE, secure=True) for k, v in jar.items()])
                    async with aclosing(_chat(page, request, turn)) as source:
                        while True:
                            # A suspended yield belongs to the client, not the browser's idle timeout.
                            async with asyncio.timeout(ctx.timeout):
                                text = await anext(source, None)
                            if text is None:
                                break
                            yield text
                    cookies = await page.context.cookies(SITE)
                    await web.rotate(ctx, jar, {c['name']: c['value'] for c in cookies if c['name'] in ROTATE and c['value']})
                finally:
                    await browser.close()
        except RouterException:
            raise
        except (TimeoutError, BrowserTimeout):
            raise RouterException('Muse Web: время ожидания истекло', ErrorCategory.TIMEOUT, replay_safe=False) from None
        except Exception:
            raise RouterException('Muse Web: проверьте Playwright Chromium и интерфейс muse.ai',
                                  ErrorCategory.UPSTREAM_5XX, replay_safe=False) from None
