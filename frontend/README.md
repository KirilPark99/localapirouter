# MyAIrouter admin console

The console uses React, TypeScript, Tailwind CSS and Vite. The [main setup guide](../README.md#start-locally) explains how to configure the API and admin account. Node.js 20.19+ on the 20.x line or 22.12+ and npm are required by the installed Vite toolchain.

## Run locally

Start the backend on port 8000, then use a separate shell at the repository root.

```bash
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open the address printed by Vite (normally `http://127.0.0.1:5173`). [vite.config.ts](vite.config.ts) proxies `/api` and `/v1` to `http://localhost:8000`. If the backend listens on another port or only on IPv4, adjust **both** proxy targets before starting Vite. For a single-server installation, run `npm run build` before launching FastAPI. It serves `dist` at the configured backend origin.

## In-app documentation and translation

Open `/#docs` after login. Search covers titles, descriptions, table cells, bullet points and code. Copying a request uses the current browser origin. Replace the placeholders with a router key, visible model ID or profile slug before use.

| Change | Source |
|---|---|
| Language codes, labels and direction | [types.ts](src/i18n/types.ts) and [context.tsx](src/i18n/context.tsx) |
| Navigation and common strings | [translations](src/i18n/translations) via `t` |
| UI messages with named parameters | [ui.ts](src/i18n/ui.ts) via `tr` |
| Router and upstream period quotas | [quotaTranslations.ts](src/i18n/quotaTranslations.ts) |
| Provider subscription limits and reset confirmations | [subscriptionTranslations.ts](src/i18n/subscriptionTranslations.ts) |
| Guide content and copyable samples | [docs](src/i18n/docs), [examples.ts](src/i18n/docs/examples.ts) and [audio.ts](src/i18n/docs/audio.ts) |

The supported locales are `en`, `zh`, `hi`, `es`, `fr`, `ar`, `bn`, `pt`, `ru`, `ja`, `de`, `uk` and `be`. English is the default. The browser stores the selected language in `myairouter_lang`. Arabic uses RTL layout. Code blocks keep LTR order.

Edit the TypeScript dictionaries directly. Keep section IDs, HTTP paths, JSON field names and named placeholders stable across languages. Localize instructions and labels. Keep user content, key values and upstream payloads out of the catalog. Shared examples use `{{origin}}` for the active server. The old Python generation scripts use historical section snapshots and cannot reproduce current translations.

## Checks

Run these from `frontend` after installing dependencies.

```bash
npm run test:i18n
node scripts/check_docs.mjs
node scripts/check_api_key_quotas.mjs
node scripts/check_credential_quotas.mjs
node scripts/check_subscription_limits.mjs
node scripts/check_ui_shell.mjs
node scripts/check_analytics_logs.mjs
npm run lint
npm run build
```

To avoid replacing a running installation's assets, use `npm run build -- --outDir "$(mktemp -d)"`. Dictionary checks detect missing keys and placeholder drift. Also exercise changed pages in a browser with synthetic data at narrow and wide widths. Check long text, Arabic direction, navigation, clipboard behavior and the language after reloading. A passing structural check cannot establish native fluency or find every string embedded in JSX.

### Find untranslated text

Run `node scripts/check_ui_translations.mjs --inventory` for a list of static JSX text and literal `title`, `placeholder` and `aria-label` attributes with source locations. The `catalog` flag means an existing English or Russian string matches a dictionary entry. Use `review` to find candidates that need new copy. Inspect the context before editing. Protocol names, literal HTTP headers such as `Authorization`, code and provider data often need to stay unchanged. Dynamic text and sentences split across elements need separate review.
