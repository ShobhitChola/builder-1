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
      <section aria-labelledby="connect-h">
        <h2 id="connect-h">Connect your Swiggy account</h2>
        <p>
          To order food, connect your Swiggy account once. Your login lasts about
          five days, then you&apos;ll reconnect.
        </p>
        {announce ? (
          <p role="status" aria-live="assertive">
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

  return (
    <section aria-labelledby="assistant-h">
      <h2 id="assistant-h">Order by voice or text</h2>

      {typeof daysLeft === "number" && daysLeft <= 1 ? (
        <p role="alert">
          Your Swiggy connection expires soon.{" "}
          <a href="/api/auth/login">Reconnect now</a> so ordering doesn&apos;t stop
          mid-way.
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
      <ol aria-label="Conversation" style={{ listStyle: "none", padding: 0 }}>
        {history.map((t, i) => (
          <li key={i} style={{ margin: "0.75rem 0" }}>
            <strong>{t.role === "user" ? "You" : "Companion"}:</strong> {t.content}
          </li>
        ))}
      </ol>

      {/* Order confirmation gate. */}
      {pending ? (
        <div
          ref={confirmRef}
          tabIndex={-1}
          role="group"
          aria-labelledby="confirm-h"
          style={{
            border: "2px solid var(--accent)",
            borderRadius: "var(--radius)",
            padding: "1rem",
            margin: "1rem 0",
          }}
        >
          <h3 id="confirm-h">Confirm your order</h3>
          <p>{pending.summary}</p>
          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
            <button className="btn-primary" onClick={confirmOrder} disabled={busy}>
              Yes, place the order
            </button>
            <button onClick={declineOrder} disabled={busy}>
              No, cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Controls: push-to-talk + text fallback. */}
      <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem", flexWrap: "wrap" }}>
        {sttSupported ? (
          <button
            type="button"
            onClick={toggleSpeak}
            aria-pressed={listening}
            disabled={busy}
            className={listening ? "" : "btn-primary"}
          >
            {listening ? "🔴 " : "🎤 "}
            {speakLabel}
          </button>
        ) : null}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendText(input);
        }}
        style={{ display: "flex", gap: "0.5rem", marginTop: "0.75rem" }}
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
