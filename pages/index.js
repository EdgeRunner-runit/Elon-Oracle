import { useState, useRef, useEffect, useCallback } from "react";

// ─── Token budget ─────────────────────────────────────────────────────
const TOKEN_LIMIT = 50_000;
const COOLDOWN_SECS = 5 * 60;
const SK = "elon_oracle_session";

function loadSess() {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(sessionStorage.getItem(SK) || "null"); } catch { return null; }
}
function saveSess(d) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(SK, JSON.stringify(d));
}

// ─── Suggestions ─────────────────────────────────────────────────────
const SUGGESTIONS = [
  "What's your honest view on AI taking over jobs?",
  "Why do you need to be in love to be happy?",
  "Explain Mars like I'm five.",
  "What do you think about Tinder and modern dating?",
  "What's the biggest mistake you've ever made?",
  "How do you deal with your darkest days?",
  "What should someone do with their life at 20?",
  "Is consciousness more than just atoms?",
];

function fmt(s) {
  const m = Math.floor(s / 60), sec = s % 60;
  return m > 0 ? `${m}m ${sec.toString().padStart(2, "0")}s` : `${s}s`;
}

function Pulse({ color }) {
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
      {[0, 1, 2].map(i => (
        <span key={i} style={{
          width: 8, height: 8, borderRadius: "50%", background: color,
          display: "inline-block",
          animation: `blink 1.4s ease-in-out ${i * 0.22}s infinite`,
        }} />
      ))}
    </span>
  );
}

export default function Page() {
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [tokensUsed, setTokensUsed] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState(null);
  const [cooldownReason, setCooldownReason] = useState("budget");
  const [secsLeft, setSecsLeft] = useState(0);
  const [pendingRetry, setPendingRetry] = useState(null);
  const [showSugg, setShowSugg] = useState(true);

  const bottomRef = useRef(null);
  const textRef = useRef(null);
  const tokRef = useRef(0);

  // Restore session
  useEffect(() => {
    const s = loadSess();
    if (s) {
      const t = s.tokensUsed ?? 0;
      setTokensUsed(t);
      tokRef.current = t;
      if (s.cooldownUntil && s.cooldownUntil > Date.now()) {
        setCooldownUntil(s.cooldownUntil);
        setCooldownReason(s.cooldownReason ?? "budget");
      }
    }
  }, []);

  // Countdown ticker
  useEffect(() => {
    if (!cooldownUntil) return;
    const tick = () => {
      const left = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (left <= 0) {
        setCooldownUntil(null);
        setSecsLeft(0);
        tokRef.current = 0;
        setTokensUsed(0);
        saveSess({ tokensUsed: 0, cooldownUntil: null });
        if (pendingRetry) {
          const fn = pendingRetry;
          setPendingRetry(null);
          fn();
        }
      } else { setSecsLeft(left); }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [cooldownUntil, pendingRetry]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, loading]);

  const startCooldown = useCallback((durSec, reason, retryFn = null) => {
    const until = Date.now() + durSec * 1000;
    setCooldownUntil(until);
    setCooldownReason(reason);
    setSecsLeft(durSec);
    if (retryFn) setPendingRetry(() => retryFn);
    saveSess({ tokensUsed: tokRef.current, cooldownUntil: until, cooldownReason: reason });
  }, []);

  const send = useCallback(async (overrideMsgs) => {
    const q = input.trim();
    if (!overrideMsgs && (!q || loading)) return;
    if (cooldownUntil && cooldownUntil > Date.now()) return;

    setErr("");
    const base = overrideMsgs ?? [...msgs, { role: "user", content: q }];
    if (!overrideMsgs) {
      setInput("");
      setMsgs(base);
      setShowSugg(false);
      if (textRef.current) {
        textRef.current.style.height = "auto";
      }
    }
    setLoading(true);

    if (tokRef.current >= TOKEN_LIMIT) {
      setLoading(false);
      startCooldown(COOLDOWN_SECS, "budget", () => send(base));
      return;
    }

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: base }),
      });

      if (res.status === 429) {
        const d = await res.json().catch(() => ({}));
        setLoading(false);
        startCooldown(d.retryAfter ?? 60, "ratelimit", () => send(base));
        return;
      }

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `Error ${res.status}`);
      }

      const d = await res.json();
      const newTok = tokRef.current + (d.usage?.input ?? 0) + (d.usage?.output ?? 0);
      tokRef.current = newTok;
      setTokensUsed(newTok);
      saveSess({ tokensUsed: newTok, cooldownUntil: null });

      setMsgs([...base, { role: "assistant", content: d.reply }]);
    } catch (e) {
      setErr(e.message || "Something went wrong.");
    } finally {
      setLoading(false);
      setTimeout(() => textRef.current?.focus(), 80);
    }
  }, [input, loading, cooldownUntil, msgs, startCooldown]);

  const handleKey = (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  };

  const inCooldown = cooldownUntil && cooldownUntil > Date.now();
  const budgetPct = Math.min((tokensUsed / TOKEN_LIMIT) * 100, 100);
  const disabled = loading || !!inCooldown;

  return (
    <div className="root">
      <style dangerouslySetInnerHTML={{
        __html: `
        @import url('https://fonts.googleapis.com/css2?family=Syne:wght@400;700;800&family=IBM+Plex+Mono:wght@400;500&family=Source+Serif+4:ital,opsz,wght@0,8..60,300;0,8..60,400;1,8..60,300&display=swap');

        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        html, body { height: 100%; background: #050A14; color: #C8D8E8; }
        ::-webkit-scrollbar { width: 3px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #1E3050; border-radius: 99px; }

        @keyframes blink {
          0%, 100% { opacity: .15; transform: scale(.7); }
          50% { opacity: 1; transform: scale(1); }
        }
        @keyframes rise {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes scanline {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(100vh); }
        }

        .root {
          min-height: 100vh;
          background: #050A14;
          display: flex;
          flex-direction: column;
          position: relative;
          overflow: hidden;
        }

        /* subtle star field */
        .root::before {
          content: '';
          position: fixed;
          inset: 0;
          background-image:
            radial-gradient(1px 1px at 10% 15%, #ffffff18 0%, transparent 100%),
            radial-gradient(1px 1px at 80% 5%, #ffffff14 0%, transparent 100%),
            radial-gradient(1px 1px at 45% 80%, #ffffff10 0%, transparent 100%),
            radial-gradient(1px 1px at 90% 60%, #ffffff12 0%, transparent 100%),
            radial-gradient(1px 1px at 25% 50%, #ffffff0e 0%, transparent 100%),
            radial-gradient(1px 1px at 60% 35%, #ffffff16 0%, transparent 100%),
            radial-gradient(1px 1px at 15% 90%, #ffffff10 0%, transparent 100%),
            radial-gradient(1px 1px at 70% 70%, #ffffff12 0%, transparent 100%);
          pointer-events: none;
          z-index: 0;
        }

        /* horizon glow */
        .root::after {
          content: '';
          position: fixed;
          bottom: 0;
          left: 0; right: 0;
          height: 40vh;
          background: radial-gradient(ellipse 80% 60% at 50% 100%, #003A7A14, transparent);
          pointer-events: none;
          z-index: 0;
        }

        .header {
          position: sticky;
          top: 0;
          z-index: 20;
          background: rgba(5, 10, 20, 0.88);
          backdrop-filter: blur(20px);
          border-bottom: 1px solid #0E2040;
          padding: 0 28px;
          display: flex;
          align-items: center;
          gap: 20px;
          height: 64px;
          flex-shrink: 0;
        }

        .logo-mark {
          width: 38px;
          height: 38px;
          border-radius: 6px;
          border: 1.5px solid #1A6AC8;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 16px;
          font-weight: 500;
          color: #4DA6FF;
          background: rgba(26, 106, 200, 0.08);
          flex-shrink: 0;
        }

        .header-title {
          font-family: 'Syne', sans-serif;
          font-weight: 800;
          font-size: 16px;
          color: #D8E8F8;
          letter-spacing: 0.02em;
        }

        .header-sub {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 10px;
          color: #2A4A70;
          letter-spacing: 0.08em;
        }

        .header-right {
          margin-left: auto;
          display: flex;
          align-items: center;
          gap: 16px;
        }

        .token-bar-wrap {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .token-bar-bg {
          width: 80px;
          height: 2px;
          background: #0E2040;
          border-radius: 99px;
          overflow: hidden;
        }

        .token-bar-fill {
          height: 100%;
          border-radius: 99px;
          transition: width 0.5s ease, background 0.5s ease;
        }

        .token-label {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 9px;
          color: #1A3A60;
          letter-spacing: 0.05em;
          white-space: nowrap;
        }

        .status-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #0066CC;
          flex-shrink: 0;
          box-shadow: 0 0 6px #0066CC88;
        }

        .chat-area {
          flex: 1;
          overflow-y: auto;
          padding: 48px 28px 24px;
          position: relative;
          z-index: 1;
        }

        .chat-inner {
          max-width: 720px;
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 36px;
        }

        /* Intro block */
        .intro {
          animation: rise 0.6s ease forwards;
        }

        .intro-eyebrow {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 10px;
          color: #1A5090;
          letter-spacing: 0.15em;
          text-transform: uppercase;
          margin-bottom: 16px;
        }

        .intro-headline {
          font-family: 'Syne', sans-serif;
          font-weight: 800;
          font-size: clamp(28px, 5vw, 44px);
          line-height: 1.05;
          color: #E8F2FF;
          letter-spacing: -0.02em;
          margin-bottom: 20px;
        }

        .intro-headline span {
          color: #2A80FF;
        }

        .intro-body {
          font-family: 'Source Serif 4', serif;
          font-size: 16px;
          line-height: 1.75;
          color: #5A7A9A;
          max-width: 560px;
          margin-bottom: 40px;
        }

        .sugg-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }

        @media (max-width: 600px) {
          .sugg-grid { grid-template-columns: 1fr; }
        }

        .sugg-btn {
          text-align: left;
          background: rgba(14, 32, 64, 0.4);
          border: 1px solid #0E2040;
          border-radius: 8px;
          padding: 12px 14px;
          color: #4A6A8A;
          font-size: 13px;
          line-height: 1.4;
          font-family: 'Source Serif 4', serif;
          cursor: pointer;
          transition: all 0.18s ease;
        }

        .sugg-btn:hover {
          background: rgba(26, 80, 160, 0.12);
          border-color: #1A4080;
          color: #A0C0E0;
        }

        /* Message */
        .msg {
          animation: rise 0.25s ease forwards;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .msg-user {
          align-items: flex-end;
        }

        .msg-elon {
          align-items: flex-start;
        }

        .msg-label {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 9px;
          letter-spacing: 0.12em;
          text-transform: uppercase;
          color: #1A4070;
        }

        .msg-label.elon-label { color: #1A6AC8; }

        .bubble-user {
          max-width: 68%;
          background: #0A1E3C;
          border: 1px solid #0E2A50;
          border-radius: 14px 14px 3px 14px;
          padding: 13px 18px;
          font-family: 'Source Serif 4', serif;
          font-size: 15px;
          line-height: 1.65;
          color: #A0B8D0;
        }

        .elon-row {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          width: 100%;
        }

        .elon-avatar {
          width: 34px;
          height: 34px;
          border-radius: 6px;
          border: 1.5px solid #1A6AC8;
          background: rgba(26, 106, 200, 0.08);
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 13px;
          color: #2A80FF;
          flex-shrink: 0;
          margin-top: 2px;
        }

        .elon-text {
          flex: 1;
          font-family: 'Source Serif 4', serif;
          font-size: 16px;
          line-height: 1.82;
          color: #C8D8E8;
          white-space: pre-wrap;
        }

        /* Cooldown */
        .cooldown-box {
          animation: rise 0.3s ease forwards;
          border: 1px solid #0E2A50;
          border-radius: 10px;
          padding: 18px 22px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          background: rgba(10, 30, 60, 0.5);
          flex-wrap: wrap;
        }

        .cooldown-label {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 10px;
          color: #2A80FF;
          letter-spacing: 0.1em;
          margin-bottom: 6px;
        }

        .cooldown-desc {
          font-family: 'Source Serif 4', serif;
          font-size: 13px;
          color: #3A6090;
          line-height: 1.5;
        }

        .cooldown-timer {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 26px;
          font-weight: 500;
          color: #2A80FF;
          letter-spacing: 0.04em;
          white-space: nowrap;
        }

        .err-box {
          font-family: 'IBM Plex Mono', monospace;
          font-size: 11px;
          color: #8A3030;
          padding: 10px 14px;
          background: rgba(138, 48, 48, 0.06);
          border: 1px solid rgba(138, 48, 48, 0.15);
          border-radius: 6px;
        }

        /* Input area */
        .input-area {
          position: sticky;
          bottom: 0;
          z-index: 20;
          background: rgba(5, 10, 20, 0.92);
          backdrop-filter: blur(24px);
          border-top: 1px solid #0A1E3C;
          padding: 16px 28px 20px;
          flex-shrink: 0;
        }

        .input-inner {
          max-width: 720px;
          margin: 0 auto;
          display: flex;
          gap: 10px;
          align-items: flex-end;
        }

        .textarea-wrap {
          flex: 1;
          border: 1px solid #0E2040;
          border-radius: 12px;
          background: #080F1E;
          padding: 13px 16px;
          transition: border-color 0.2s;
        }

        .textarea-wrap:focus-within {
          border-color: #1A4A80;
        }

        textarea {
          width: 100%;
          background: transparent;
          border: none;
          outline: none;
          resize: none;
          color: #C0D4E8;
          font-family: 'Source Serif 4', serif;
          font-size: 15px;
          line-height: 1.6;
          max-height: 140px;
          overflow-y: auto;
        }

        textarea::placeholder { color: #1A3A60; }

        textarea:disabled { cursor: not-allowed; color: #1A3A60; }

        .send-btn {
          height: 44px;
          padding: 0 22px;
          border-radius: 10px;
          border: none;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 11px;
          font-weight: 500;
          letter-spacing: 0.08em;
          cursor: pointer;
          transition: all 0.18s ease;
          white-space: nowrap;
          flex-shrink: 0;
        }

        .send-btn:disabled {
          background: #0A1E3C;
          color: #1A3A60;
          cursor: not-allowed;
        }

        .send-btn:not(:disabled) {
          background: #1155CC;
          color: #E8F4FF;
        }

        .send-btn:not(:disabled):hover {
          background: #1A6AEE;
        }

        .input-footer {
          max-width: 720px;
          margin: 8px auto 0;
          font-family: 'IBM Plex Mono', monospace;
          font-size: 9px;
          color: #0A1E38;
          text-align: center;
          letter-spacing: 0.05em;
        }
      `}} />

      {/* Header */}
      <header className="header">
        <div className="logo-mark">E</div>
        <div>
          <div className="header-title">Elon Musk Oracle</div>
          <div className="header-sub">SOURCED · VERBATIM · FIRST-PRINCIPLES</div>
        </div>
        <div className="header-right">
          <div className="token-bar-wrap">
            <div className="token-bar-bg">
              <div className="token-bar-fill" style={{
                width: `${budgetPct}%`,
                background: budgetPct > 80 ? "#CC2222" : budgetPct > 55 ? "#CC8800" : "#1A6AC8",
              }} />
            </div>
            <span className="token-label">{Math.round(budgetPct)}%</span>
          </div>
          <div className="status-dot" style={{
            background: inCooldown ? "#CC6600" : "#0066CC",
            boxShadow: `0 0 6px ${inCooldown ? "#CC660088" : "#0066CC88"}`,
          }} />
        </div>
      </header>

      {/* Chat */}
      <div className="chat-area">
        <div className="chat-inner">

          {/* Intro */}
          {msgs.length === 0 && !inCooldown && (
            <div className="intro">
              <div className="intro-eyebrow">Direct Line · Documented Accurately</div>
              <h1 className="intro-headline">
                What do you<br />want to know,<br /><span>really?</span>
              </h1>
              <p className="intro-body">
                Built from the Isaacson biography, Lex Fridman transcripts, Joe Rogan conversations, Rolling Stone interviews, and 400+ pages of documented thinking. Not a performance — extrapolation from his actual framework.
              </p>
              {showSugg && (
                <div className="sugg-grid">
                  {SUGGESTIONS.map(s => (
                    <button key={s} className="sugg-btn" onClick={() => {
                      setInput(s);
                      textRef.current?.focus();
                    }}>{s}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Messages */}
          {msgs.map((m, i) => (
            <div key={i} className={`msg ${m.role === "user" ? "msg-user" : "msg-elon"}`}>
              {m.role === "user" ? (
                <>
                  <span className="msg-label">YOU</span>
                  <div className="bubble-user">{m.content}</div>
                </>
              ) : (
                <>
                  <span className="msg-label elon-label">ELON MUSK</span>
                  <div className="elon-row">
                    <div className="elon-avatar">E</div>
                    <div className="elon-text">{m.content}</div>
                  </div>
                </>
              )}
            </div>
          ))}

          {/* Loading */}
          {loading && (
            <div className="msg msg-elon">
              <span className="msg-label elon-label">ELON MUSK</span>
              <div className="elon-row">
                <div className="elon-avatar">E</div>
                <div style={{ paddingTop: 6 }}>
                  <Pulse color="#2A80FF" />
                </div>
              </div>
            </div>
          )}

          {/* Cooldown */}
          {inCooldown && (
            <div className="cooldown-box">
              <div>
                <div className="cooldown-label">
                  {cooldownReason === "budget" ? "SESSION BUDGET REACHED" : "API RATE LIMITED"}
                </div>
                <div className="cooldown-desc">
                  {cooldownReason === "budget"
                    ? "Token allowance exhausted. Auto-resuming when the clock hits zero."
                    : "Anthropic is rate-limiting requests. Will retry automatically."}
                </div>
              </div>
              <div className="cooldown-timer">{fmt(secsLeft)}</div>
            </div>
          )}

          {err && !inCooldown && (
            <div className="err-box">{err}</div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Input */}
      <div className="input-area">
        <div className="input-inner">
          <div className="textarea-wrap">
            <textarea
              ref={textRef}
              value={input}
              disabled={disabled}
              placeholder={inCooldown ? `Resuming in ${fmt(secsLeft)}…` : "Ask Elon anything…"}
              rows={1}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              onInput={e => {
                e.target.style.height = "auto";
                e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
              }}
            />
          </div>
          <button
            className="send-btn"
            disabled={disabled || !input.trim()}
            onClick={() => send()}
          >
            SEND ↑
          </button>
        </div>
        <div className="input-footer">
          Responses grounded in documented sources — not affiliated with Elon Musk
        </div>
      </div>
    </div>
  );
}
