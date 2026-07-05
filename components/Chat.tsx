"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AgentResponse,
  ChatTurn,
  ConfirmResponse,
  PendingOrder,
} from "@/lib/agent/types";
import { useSpeech } from "@/lib/voice/useSpeech";
import { interpretConfirmation, sanitizeForSpeech } from "@/lib/voice/speechFormat";

type Props = {
  connected: boolean;
  daysLeft: number | null;
  initialBanner?: string | null;
};

export default function Chat({ connected, daysLeft, initialBanner }: Props) {
  const [history, setHistory] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingOrder | null>(null);
  const [announce, setAnnounce] = useState<string>(initialBanner ?? "");
  const [needsReauth, setNeedsReauth] = useState(false);

  const { listening, sttSupported, speak, startListening, stopListening } =
    useSpeech();

  const confirmRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (pending) confirmRef.current?.focus();
  }, [pending]);

  // Announce to the screen reader AND speak aloud (after the first user gesture).
  const say = useCallback(
    (text: string) => {
      setAnnounce(text);
      if (text) speak(sanitizeForSpeech(text));
    },
    [speak],
  );

  const sendText = useCallback(
    async (text: string) => {
      const msg = text.trim();
      if (!msg || busy) return;
      setBusy(true);
      setInput("");
      setHistory((h) => [...h, { role: "user", content: msg }]);
      say("Working on it.");
      try {
        const res = await fetch("/api/agent", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: msg, history }),
        });
        const data = (await res.json()) as AgentResponse;
        if (data.needsReauth) {
          setNeedsReauth(true);
          say(data.say || "Please reconnect your Swiggy account.");
          return;
        }
        if (data.history) setHistory(data.history);
        setPending(data.pendingOrder ?? null);
        say(data.say || "");
      } catch {
        say("I couldn't reach the server. Please try again.");
      } finally {
        setBusy(false);
        inputRef.current?.focus();
      }
    },
    [busy, history, say],
  );

  const confirmOrder = useCallback(async () => {
    if (!pending || busy) return;
    setBusy(true);
    say("Placing your order.");
    try {
      const res = await fetch("/api/order/confirm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: pending.token }),
      });
      const data = (await res.json()) as ConfirmResponse;
      if (data.needsReauth) setNeedsReauth(true);
      setPending(null);
      setHistory((h) => [...h, { role: "assistant", content: data.say }]);
      say(data.say);
    } catch {
      say(
        "I couldn't place the order. Please ask me to check your recent orders before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }, [pending, busy, say]);

  const declineOrder = useCallback(() => {
    setPending(null);
    const msg = "Okay, I won't place that order. What would you like to change?";
    setHistory((h) => [...h, { role: "assistant", content: msg }]);
    say(msg);
    inputRef.current?.focus();
  }, [say]);

  // Fresh each render so it closes over the current `pending`.
  const handleVoiceFinal = (text: string) => {
    stopListening();
    if (pending) {
      const verdict = interpretConfirmation(text);
      if (verdict === "yes") void confirmOrder();
      else if (verdict === "no") declineOrder();
      else
        say("I didn't catch that. Please say yes to place the order, or no to cancel.");
    } else {
      void sendText(text);
    }
  };

  const toggleSpeak = () => {
    if (listening) stopListening();
    else startListening(handleVoiceFinal);
  };

  if (!connected || needsReauth) {
    return (
      <section className="glass panel connect" aria-labelledby="connect-h">
        <span className="logo-mark" aria-hidden="true">
          🔗
        </span>
        <h2 id="connect-h">Connect your Swiggy account</h2>
        <p>
          To order food, connect your Swiggy account once. Your login lasts about
          five days, then you&apos;ll reconnect.
        </p>
        {announce ? (
          <p className="banner" role="status" aria-live="assertive">
            {announce}
          </p>
        ) : null}
        <a className="btn-primary" href="/api/auth/login" role="button">
          Connect Swiggy account
        </a>
      </section>
    );
  }

  const speakLabel = listening
    ? "Stop listening"
    : pending
      ? "Speak yes or no"
      : "Speak your request";

  const connectionLabel =
    typeof daysLeft === "number"
      ? daysLeft <= 1
        ? "Connection expires soon"
        : `Connected · ${daysLeft} days left`
      : "Connected";

  return (
    <section className="glass panel" aria-labelledby="assistant-h">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
          flexWrap: "wrap",
          marginBottom: "0.5rem",
        }}
      >
        <h2 id="assistant-h" style={{ margin: 0 }}>
          Order by voice or text
        </h2>
        <span
          className={`pill${typeof daysLeft === "number" && daysLeft <= 1 ? " warn" : ""}`}
        >
          <span className="dot" aria-hidden="true" />
          {connectionLabel}
        </span>
      </div>

      {typeof daysLeft === "number" && daysLeft <= 1 ? (
        <p className="banner alert" role="alert">
          <span aria-hidden="true">⚠️</span>
          <span>
            Your Swiggy connection expires soon.{" "}
            <a href="/api/auth/login">Reconnect now</a> so ordering doesn&apos;t stop
            mid-way.
          </span>
        </p>
      ) : null}

      {initialBanner ? (
        <p className="banner" role="status">
          <span aria-hidden="true">✨</span>
          <span>{initialBanner}</span>
        </p>
      ) : null}

      {/* Screen-reader announcement of the latest reply / status. */}
      <p className="sr-only" role="status" aria-live="assertive" aria-atomic="true">
        {announce}
      </p>
      <p className="sr-only" aria-live="polite">
        {listening ? "Listening." : ""}
      </p>

      {/* Visible transcript. */}
      {history.length === 0 && !busy ? (
        <p className="empty-hint">
          Tap the microphone and say something like{" "}
          <em>&ldquo;order my usual&rdquo;</em> or{" "}
          <em>&ldquo;find biryani near me.&rdquo;</em>
        </p>
      ) : (
        <ol className="transcript" aria-label="Conversation">
          {history.map((t, i) => (
            <li
              key={i}
              className={`bubble ${t.role === "user" ? "user" : "assistant"}`}
            >
              <span className="who">{t.role === "user" ? "You" : "Companion"}</span>
              {t.content}
            </li>
          ))}
          {busy ? (
            <li className="bubble assistant" aria-hidden="true">
              <span className="who">Companion</span>
              <span className="thinking">
                <span />
                <span />
                <span />
              </span>
            </li>
          ) : null}
        </ol>
      )}

      {/* Order confirmation gate. */}
      {pending ? (
        <div
          ref={confirmRef}
          tabIndex={-1}
          role="group"
          aria-labelledby="confirm-h"
          className="confirm"
        >
          <h3 id="confirm-h">Confirm your order</h3>
          <p className="summary">{pending.summary}</p>
          <div className="confirm-actions">
            <button className="btn-primary" onClick={confirmOrder} disabled={busy}>
              ✓ Yes, place the order
            </button>
            <button onClick={declineOrder} disabled={busy}>
              No, cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Controls: push-to-talk + text fallback. */}
      {sttSupported ? (
        <div className="mic-wrap">
          <button
            type="button"
            onClick={toggleSpeak}
            aria-pressed={listening}
            aria-label={speakLabel}
            disabled={busy}
            className={`mic-orb${listening ? " live" : ""}`}
          >
            <span aria-hidden="true">{listening ? "⏹" : "🎤"}</span>
          </button>
          <span className={`mic-label${listening ? " live" : ""}`}>{speakLabel}</span>
        </div>
      ) : null}

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void sendText(input);
        }}
      >
        <label htmlFor="msg" className="sr-only">
          Type your request
        </label>
        <input
          id="msg"
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. order my usual, or find biryani near me"
          disabled={busy}
          autoComplete="off"
        />
        <button className="btn-primary" type="submit" disabled={busy || !input.trim()}>
          Send
        </button>
      </form>

      {!sttSupported ? (
        <p className="sr-only" role="status">
          Voice input isn&apos;t available in this browser. You can type your request.
        </p>
      ) : null}
    </section>
  );
}
