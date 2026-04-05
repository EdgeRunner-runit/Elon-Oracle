# Elon Musk Oracle

Talk to Elon Musk — grounded in his actual documented thinking.

**Sources baked into the system prompt:**
- Walter Isaacson biography (688 pages, 2 years access)
- The Book of Elon (Eric Jorgenson, 401 pages)
- Lex Fridman Podcast episodes #1, #2, #3, #4, #438
- Joe Rogan Experience #1169, #1470, #2054, #2223, #2281
- Rolling Stone interview (Neil Strauss)
- Documented X/Twitter positions, xAI/Grok philosophy

---

## Local Setup

```bash
npm install
cp .env.example .env.local
# add your key from console.anthropic.com to .env.local
npm run dev
# → http://localhost:3000
```

## Deploy to Vercel (5 min)

```bash
git init && git add . && git commit -m "init"
# push to GitHub, then import at vercel.com
# add ANTHROPIC_API_KEY as environment variable
# deploy
```

## Features

- **Accurate character** — ~3,000-word system prompt from primary sources
- **Rate limit handling** — server auto-retries with exponential backoff on 429
- **Session budget** — tracks tokens, shows progress bar, auto-cooldown at 50k tokens
- **Secure** — API key lives server-side only (Next.js API routes)
- **SpaceX-dark UI** — clean, futuristic, readable

## Files

```
elon-oracle/
├── lib/elon.js          ← The full system prompt (all sources)
├── pages/
│   ├── api/chat.js      ← Secure proxy + retry logic
│   └── index.js         ← Full UI
├── .env.example
└── package.json
```
# Elon-Oracle
