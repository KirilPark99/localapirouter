"""From the project root: backend/.venv/bin/python -B -m backend.modules.workbuddy list --profile ID"""
import argparse
import asyncio
import json
import logging
import re
import sys
import tempfile
from pathlib import Path


def print_table(rows, *, models=False):
    if not rows:
        print('Модели не найдены.' if models else 'Бесед не найдено.')
        return

    def cell(value, width=None):
        text = ' '.join(str(value if value is not None else '').split())
        text = ''.join(c for c in text if c.isprintable())
        return text[:width - 1] + '…' if width and len(text) > width else text

    if models:
        table = [['id', 'name', 'default', 'reasoning', 'credits']]
        for row in rows:
            table.append([cell(row['id']), cell(row.get('name'), 30), 'да' if row.get('isDefault') is True else '',
                          'да' if row.get('supportsReasoning') is True else '', cell(row.get('credits'))])
    else:
        columns = ('id', 'conversationOrigin', 'status', 'updatedAt')
        table = [['id', 'origin', 'status', 'updatedAt', 'name']]
        for row in rows:
            table.append([cell(row.get(k)) for k in columns] + [cell(row.get('name') or row.get('title'), 48)])
    widths = [max(map(len, col)) for col in zip(*table)]
    for row in table:
        print('  '.join(v.ljust(w) for v, w in zip(row, widths)).rstrip())
    label = 'Всего моделей' if models else 'Всего'
    print(f'\n{label}: {len(rows)}')


async def profile_context(profile_id):
    from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
    from app.adapters.module_adapter import CustomModuleAdapter
    from app.core.crypto import decrypt_secret
    from app.core.database import engine
    from app.services.credential_service import CredentialService
    from app.services.proxy_service import ProxyService

    # Avoid creating a missing database or switching its journal mode on a CLI read.
    url = engine.url
    if url.get_backend_name() == 'sqlite':
        url = url.set(database=Path(url.database).resolve().as_uri(), query={'mode': 'ro', 'uri': 'true'})
    reader = create_async_engine(url)
    try:
        async with AsyncSession(reader) as db:
            cred = await CredentialService.get_credential(db, profile_id)
    finally:
        await reader.dispose()
    if not cred or not cred.enabled or not cred.provider.enabled or cred.provider.slug != 'module_workbuddy':
        raise SystemExit('Активный профиль WorkBuddy не найден.')
    config = CredentialService.module_runtime_configuration(cred.provider, cred)
    if cred.provider.adapter_type != 'custom_module' or config.get('module_id') != 'workbuddy':
        raise SystemExit('Неверная конфигурация профиля WorkBuddy.')
    if cred.proxy_id is not None and (not cred.proxy or not cred.proxy.enabled):
        raise SystemExit('Прокси профиля недоступен.')
    proxy = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
    return CustomModuleAdapter()._resolve_context(decrypt_secret(cred.encrypted_api_key), config, proxy, timeout=30)


async def _acp_account(home, show_link=None):
    from .handler import _cli

    async with _cli(['--acp'], {}, home) as (proc, _):
        async def rpc(index, method, params):
            packet = {'jsonrpc': '2.0', 'id': index, 'method': method, 'params': params}
            proc.stdin.write((json.dumps(packet) + '\n').encode())
            await proc.stdin.drain()
            while line := await proc.stdout.readline():
                reply = json.loads(line)
                if reply.get('method') == '_codebuddy.ai/authUrl':
                    url = reply['params']['authUrl']
                    if method != 'authenticate' or not re.fullmatch(
                            r'https://www\.codebuddy\.ai/login\?platform=[\w.-]+&state=[\w.-]+&version=[\w.-]+', url, re.ASCII):
                        raise ValueError
                    show_link(url)
                elif reply.get('id') == index:
                    return reply['result']
            raise ValueError

        await rpc(1, 'initialize', {'protocolVersion': 1, 'clientCapabilities': {}})
        if show_link is None:
            result = await rpc(2, '_codebuddy.ai/getUserInfo', {})
            return result['userInfo']['userId']
        result = await rpc(2, 'authenticate', {'methodId': 'external'})
        return result['_meta']['codebuddy.ai/userinfo']['userId']


async def login(adapter, ctx, show_link):
    from app.core.errors import ErrorCategory, RouterException
    from .handler import _login_home

    home = _login_home(ctx)
    rows = await adapter.list_conversations(ctx, size=1)
    uid = rows[0].get('userId') if rows else None
    if not isinstance(uid, str) or not uid.strip():
        raise RouterException('Не удалось подтвердить аккаунт WorkBuddy по беседам.', ErrorCategory.AUTH_ERROR)
    try:
        home.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        # ACP authenticate logs out an existing session. Never point it at a saved login.
        with tempfile.TemporaryDirectory(dir=home.parent) as tmp:
            fresh = Path(tmp) / 'new'
            fresh.mkdir(mode=0o700)
            async with asyncio.timeout(330):
                if await _acp_account(fresh, show_link) != uid:
                    raise RouterException('Аккаунты CodeBuddy и WorkBuddy не совпали.', ErrorCategory.AUTH_ERROR)
            async with asyncio.timeout(30):
                session = fresh / 'session.info'
                if session.is_symlink() or not session.is_file() or session.stat().st_nlink != 1:
                    raise ValueError
                session.chmod(0o600)
                if await _acp_account(fresh) != uid:
                    raise RouterException('Не удалось повторно открыть вход CodeBuddy.', ErrorCategory.AUTH_ERROR)
            previous = Path(tmp) / 'previous'
            if home.exists():
                home.rename(previous)
            try:
                fresh.rename(home)
            except OSError:
                if previous.exists():
                    previous.rename(home)
                raise
    except TimeoutError:
        raise RouterException('Истекло время входа CodeBuddy.', ErrorCategory.TIMEOUT) from None
    except (OSError, ValueError, TypeError, KeyError, AttributeError, RecursionError):
        raise RouterException('Вход CodeBuddy не завершён. Проверьте CLI и сеть.', ErrorCategory.AUTH_ERROR) from None


async def run(args):
    from app.core.errors import ErrorCategory, RouterException

    if args.profile is not None:
        try:
            adapter, ctx = await profile_context(args.profile)
        except Exception:
            sys.exit('Не удалось загрузить профиль WorkBuddy. Проверьте БД, ключ шифрования и прокси.')
    else:
        from app.modules.base import ModuleExecutionContext
        ctx = ModuleExecutionContext()
    try:
        if args.command == 'send':
            from .handler import send
            from app.schemas.chat import ChatCompletionRequest

            ctx.timeout = args.timeout
            text = sys.stdin.read() if args.prompt in (None, '-') else args.prompt
            req = ChatCompletionRequest(model=args.model, reasoning_effort=args.effort,
                                        messages=[{'role': 'user', 'content': text}])
            print((await send(req, ctx, local=args.profile is None)).content)
        elif args.command == 'login':
            await login(adapter, ctx, lambda url: print(url, flush=True))
            print('Вход CodeBuddy сохранён. Аккаунт WorkBuddy подтверждён.')
        elif args.command == 'check':
            print(await adapter.check_session(ctx))
        elif args.command == 'quota':
            print(json.dumps(await adapter.quota(ctx), ensure_ascii=False, indent=2))
        elif args.command == 'models':
            if args.enterprise is not None:
                ctx.credentials['enterprise_id'] = args.enterprise
            data = await adapter.model_catalog(ctx)
            if args.json:
                print(json.dumps(data, ensure_ascii=False, indent=2))
            else:
                print_table(data['models'], models=True)
        else:
            rows = await adapter.list_conversations(ctx, page=args.page, size=args.size, origin=args.origin,
                                                    view=args.view, conversation_type=args.type, fetch_all=args.all)
            if args.json:
                print(json.dumps(rows, ensure_ascii=False, indent=2))
            else:
                print_table(rows)
    except RouterException as exc:
        print(exc.message, file=sys.stderr)
        return 2 if exc.category == ErrorCategory.AUTH_ERROR else 1
    return 0


if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from .handler import DEFAULT_MODEL, EFFORTS

    parser = argparse.ArgumentParser(prog='workbuddy', description='Беседы WorkBuddy и запросы к CodeBuddy.')
    commands = parser.add_subparsers(dest='command', required=True)
    sending = commands.add_parser('send', help='Отправить запрос через CodeBuddy')
    sending.add_argument('prompt', nargs='?', help='Текст, «-» или без аргумента — читать stdin')
    sending.add_argument('--profile', type=int, help='ID профиля MyAIrouter; без него — локальный вход CodeBuddy')
    sending.add_argument('--model', default=DEFAULT_MODEL, help=f'ID модели (по умолчанию {DEFAULT_MODEL})')
    sending.add_argument('--effort', choices=EFFORTS, help='Глубина рассуждений')
    sending.add_argument('--timeout', type=int, default=180, help='Время ожидания в секундах (180)')
    auth = commands.add_parser('login', help='Отдельный вход CodeBuddy по ссылке, без прокси и API-ключа')
    auth.add_argument('--profile', type=int, required=True, help='ID профиля WorkBuddy в MyAIrouter')
    check = commands.add_parser('check', help='Проверить сессию')
    listing = commands.add_parser('list', help='Список бесед')
    models = commands.add_parser('models', help='Список моделей аккаунта WorkBuddy')
    models.add_argument('--enterprise', help='ID организации вместо указанного в профиле')
    models.add_argument('--json', action='store_true', help='Вывести данные каталога в JSON')
    quota = commands.add_parser('quota', help='Квота команды WorkBuddy в JSON')
    for command in (check, listing, models, quota):
        command.add_argument('--profile', type=int, required=True, help='ID профиля WorkBuddy в MyAIrouter')
        command.add_argument('--debug', action='store_true', help='Вывести URL запросов в stderr')
    listing.add_argument('--origin', help='Например, agents,scheduler')
    listing.add_argument('--view', choices=('active', 'all'))
    listing.add_argument('--type', default='cloud')
    listing.add_argument('--page', type=int, default=1)
    listing.add_argument('--size', type=int, default=20, help='От 1 до 100')
    listing.add_argument('--all', action='store_true', help='До 100 страниц, начиная с --page')
    listing.add_argument('--json', action='store_true')
    args = parser.parse_args()
    if getattr(args, 'debug', False):
        logging.basicConfig()
        logging.getLogger('httpx').setLevel(logging.INFO)
    raise SystemExit(asyncio.run(run(args)))
