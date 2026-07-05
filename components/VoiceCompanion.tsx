"use client";

// Full-page "Swiggy Voice Companion" — the kiki food buddy. Ported from the
// Claude Design handoff and reflowed to fill the whole viewport. Single typeface:
// Bricolage Grotesque (set on <body>); weights are tuned around the 800 heading.

import { useRef, useState } from "react";

type Dish = {
  id: string;
  name: string;
  place: string;
  rating: string;
  eta: string;
  price: number;
  veg: boolean;
  tag: string;
  emoji: string;
  tint: string;
};

type Msg = { role: "user" | "saathi"; text: string };

const DISHES: Dish[] = [
  { id: "dosa", name: "Masala Dosa", place: "Udupi Grand", rating: "4.5", eta: "25 min", price: 120, veg: true, tag: "Your usual", emoji: "🥞", tint: "#FFE9D2" },
  { id: "filtercoffee", name: "Filter Coffee", place: "Udupi Grand", rating: "4.5", eta: "15 min", price: 60, veg: true, tag: "", emoji: "☕", tint: "#EFE3D6" },
  { id: "dumbiryani", name: "Hyderabadi Dum Biryani", place: "Paradise Biryani House", rating: "4.6", eta: "35 min", price: 280, veg: false, tag: "Bestseller", emoji: "🍛", tint: "#FCE0D0" },
  { id: "vegbiryani", name: "Veg Dum Biryani", place: "Biryani Blues", rating: "4.3", eta: "30 min", price: 220, veg: true, tag: "", emoji: "🍚", tint: "#EAF3E0" },
  { id: "margherita", name: "Margherita Pizza", place: "Pizza Theory", rating: "4.4", eta: "28 min", price: 240, veg: true, tag: "", emoji: "🍕", tint: "#FFE6D9" },
  { id: "butterchicken", name: "Butter Chicken", place: "Punjab Express", rating: "4.5", eta: "32 min", price: 320, veg: false, tag: "Bestseller", emoji: "🍗", tint: "#FCE3D3" },
  { id: "gulab", name: "Gulab Jamun · 2 pc", place: "Sweet Truth", rating: "4.7", eta: "20 min", price: 90, veg: true, tag: "Sweet", emoji: "🍮", tint: "#F6E2E8" },
  { id: "coldcoffee", name: "Cold Coffee", place: "Brew Bakers", rating: "4.2", eta: "18 min", price: 150, veg: true, tag: "", emoji: "🥤", tint: "#E8ECF5" },
  { id: "paneerroll", name: "Paneer Tikka Roll", place: "Roll Junction", rating: "4.3", eta: "22 min", price: 160, veg: true, tag: "", emoji: "🌯", tint: "#F3ECD9" },
];

function respond(query: string): { reply: string; ids: string[] } {
  const q = (query || "").toLowerCase();
  if (/usual|reorder|again/.test(q)) return { reply: "Your usual, coming right up — masala dosa + filter coffee from Udupi Grand. Say the word. 🌟", ids: ["dosa", "filtercoffee"] };
  if (/biryani/.test(q)) return { reply: "Biryani radar on. Two piping-hot picks near you 👇", ids: ["dumbiryani", "vegbiryani"] };
  if (/pizza/.test(q)) return { reply: "Pizza incoming — the cheesiest pick nearby.", ids: ["margherita"] };
  if (/coffee|caffeine|chai/.test(q)) return { reply: "Caffeine loading… here's your fix. ☕", ids: ["filtercoffee", "coldcoffee"] };
  if (/sweet|dessert|gulab|jamun|mithai|meetha/.test(q)) return { reply: "Life's short. Dessert first — here you go. 🍮", ids: ["gulab"] };
  if (/chicken|butter|non.?veg|tikka/.test(q)) return { reply: "Butter chicken? Excellent life choice.", ids: ["butterchicken", "paneerroll"] };
  if (/roll|wrap|kathi|frankie/.test(q)) return { reply: "One paneer tikka roll — wrapped and ready.", ids: ["paneerroll"] };
  if (/track|where|status|coming/.test(q)) return { reply: "Your Butter Chicken from Punjab Express is 8 mins away. Sit tight 🛵", ids: [] };
  return { reply: "Hmm, didn't quite catch that — but here's what's hot near you right now.", ids: ["dumbiryani", "margherita", "butterchicken"] };
}

// Parse a CSS declaration string into a React style object — lets us keep the
// design's exact declarations inline. No font-family here: everything inherits
// Bricolage Grotesque from <body>.
function css(str: string): React.CSSProperties {
  const o: Record<string, string> = {};
  for (const decl of str.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    if (!prop) continue;
    const val = decl.slice(i + 1).trim();
    const key = prop.startsWith("--") ? prop : prop.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    o[key] = val;
  }
  return o as React.CSSProperties;
}

const CHIP_LABELS = ["My usual", "Pizza", "Cold coffee", "Butter chicken", "Track order"];

export default function VoiceCompanion() {
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [results, setResults] = useState<Dish[]>([]);
  const [cart, setCart] = useState(0);
  const [toast, setToast] = useState("");
  const [vegOnly, setVegOnly] = useState(false);

  const listeningRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setListen = (v: boolean) => {
    listeningRef.current = v;
    setListening(v);
  };

  const send = (override?: string) => {
    const text = (override != null ? override : input).trim();
    if (!text) return;
    setListen(false);
    setInput("");
    setThinking(true);
    setMessages((m) => [...m, { role: "user", text }]);
    setTimeout(() => {
      const { reply, ids } = respond(text);
      const res = ids
        .map((id) => DISHES.find((d) => d.id === id))
        .filter(Boolean) as Dish[];
      setThinking(false);
      setMessages((m) => [...m, { role: "saathi", text: reply }]);
      setResults(res);
    }, 700);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      send();
    }
  };

  const tapMic = () => {
    if (listeningRef.current) {
      setListen(false);
      return;
    }
    setListen(true);
    const samples = ["order my usual", "find biryani near me", "something sweet", "track my order", "a good pizza nearby", "cold coffee please"];
    const q = samples[Math.floor(Math.random() * samples.length)];
    setTimeout(() => {
      if (!listeningRef.current) return;
      send(q);
    }, 1500);
  };

  const addToCart = (dish: Dish) => {
    setCart((c) => c + 1);
    setToast("Added " + dish.name + " ✓");
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 1700);
  };

  const toggleVeg = () => setVegOnly((v) => !v);

  const rawResults = vegOnly ? results.filter((d) => d.veg) : results;
  const heroEmpty = messages.length === 0 && !thinking;
  const vegAria = vegOnly ? "true" : "false";

  return (
    <main className="kk-app">
      {/* ── Header ── */}
      <header className="kk-header">
        <div style={css("display:flex;align-items:center;gap:12px;")}>
          <div style={css("width:44px;height:44px;border-radius:13px;background:linear-gradient(155deg,#FF7A3D,#FF5200);display:flex;align-items:center;justify-content:center;font-size:21px;box-shadow:0 7px 16px -5px rgba(251,122,18,.55);")}>🍴</div>
          <div className="kk-display" style={css("font-weight:800;font-size:30px;color:#2A211B;letter-spacing:-.02em")}>ki<span style={{ color: "rgb(251, 122, 18)" }}>ki</span></div>
        </div>
        <div className="kk-display" style={css("display:flex;align-items:center;gap:10px;background:#2A211B;color:#fff;font-weight:700;font-size:13px;padding:9px 15px;border-radius:999px;")}>🛒 <span>{cart}</span></div>
      </header>

      {/* ── Body ── */}
      <div className="kk-body">

        {/* LEFT */}
        <section className="kk-left">
          <h1 className="kk-display" style={css("font-weight:800;font-size:clamp(38px,4.6vw,62px);line-height:1.02;color:#2A211B;letter-spacing:-.025em;margin:0 0 18px;")}>Hungry?<br />Just say the word.</h1>
          <p style={css("font-size:clamp(15px,1.3vw,19px);line-height:1.55;color:#7A6E63;margin:0;max-width:460px;font-weight:500;")}>Speak it or type it, Kiki finds the dish, drops it in your cart, and remembers your favourites for next time.</p>

          <div style={css("margin-top:clamp(28px,4vh,48px);max-width:580px;")}>
            <div style={css("display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:15px;")}>
              <div style={css("font-weight:700;font-size:12.5px;letter-spacing:.06em;color:#8a7d70;")}>SPEAK OR TYPE — YOUR CALL</div>
              <button onClick={toggleVeg} role="switch" aria-checked={vegAria} aria-label="Pure veg only" style={css("display:flex;align-items:center;gap:9px;background:#fff;border:1.5px solid rgba(42,33,27,.12);padding:7px 12px;border-radius:999px;cursor:pointer;flex:none;")}>
                <span style={css("width:15px;height:15px;border-radius:4px;border:2px solid #3E8E41;display:inline-flex;align-items:center;justify-content:center;flex:none;")}><span style={css("width:6px;height:6px;border-radius:50%;background:#3E8E41;")}></span></span>
                {vegOnly ? (
                  <span style={css("width:34px;height:20px;border-radius:999px;background:#2E9E5B;position:relative;display:inline-block;flex:none;")}><span style={css("position:absolute;top:2px;right:2px;width:16px;height:16px;border-radius:50%;background:#fff;")}></span></span>
                ) : (
                  <span style={css("width:34px;height:20px;border-radius:999px;background:rgba(42,33,27,.16);position:relative;display:inline-block;flex:none;")}><span style={css("position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;")}></span></span>
                )}
              </button>
            </div>

            <div style={css("display:flex;gap:12px;align-items:center;")}>
              <button className="kk-mic" onClick={tapMic} aria-label="Speak your order" style={css("position:relative;width:66px;height:66px;border-radius:50%;border:none;cursor:pointer;background:linear-gradient(155deg,#FF7A3D,#FF5200);display:flex;align-items:center;justify-content:center;font-size:27px;flex:none;box-shadow:0 10px 22px -8px rgba(251,122,18,.6);")}>
                {listening ? <span style={css("position:absolute;inset:0;border-radius:50%;background:#FF5200;animation:micPulse 1.6s ease-out infinite;")}></span> : null}
                <span style={css("position:relative;")}>🎤</span>
              </button>
              <input className="kk-input" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} aria-label="Type your order" placeholder="Type an order…" style={css("flex:1;height:66px;border-radius:17px;border:1.5px solid rgba(42,33,27,.14);background:#fff;padding:0 20px;font-size:16px;font-weight:500;color:#2A211B;outline:none;")} />
            </div>

            <button className="kk-search" onClick={() => send()} style={css("width:100%;height:52px;margin-top:12px;border:none;border-radius:15px;background:#2A211B;color:#fff;font-weight:700;font-size:16px;cursor:pointer;")}>Search</button>

            <div style={css("display:flex;flex-wrap:wrap;gap:9px;margin-top:16px;")}>
              {CHIP_LABELS.map((label) => (
                <button key={label} className="kk-chip" onClick={() => send(label)} style={css("background:rgba(255,255,255,.7);border:1.5px solid rgba(42,33,27,.1);color:#4A4038;font-weight:700;font-size:13px;padding:9px 15px;border-radius:999px;cursor:pointer;")}>{label}</button>
              ))}
            </div>
          </div>

          <svg viewBox="0 0 560 280" aria-hidden="true" style={css("margin:auto -40px -40px;width:calc(100% + 80px);height:auto;pointer-events:none;display:block;")}>
            <g fill="none" strokeLinecap="round">
              <path d="M -40 250 C 90 220 190 276 300 244 S 470 212 640 246" stroke="#FFFFFF" strokeOpacity=".28" strokeWidth="1.75" />
              <path d="M -40 226 C 90 196 190 252 300 220 S 470 188 640 222" stroke="#E14200" strokeOpacity=".14" strokeWidth="1.5" />
              <path d="M -40 202 C 90 172 190 228 300 196 S 470 164 640 198" stroke="#FFFFFF" strokeOpacity=".34" strokeWidth="1.75" />
              <path d="M -40 178 C 90 148 190 204 300 172 S 470 140 640 174" stroke="#FF5200" strokeOpacity=".22" strokeWidth="2.25" />
              <path d="M -40 156 C 90 126 190 182 300 150 S 470 118 640 152" stroke="#FFFFFF" strokeOpacity=".26" strokeWidth="1.5" />
              <path d="M -40 134 C 90 104 190 160 300 128 S 470 96 640 130" stroke="#E14200" strokeOpacity=".13" strokeWidth="1.5" />
              <path d="M -40 114 C 90 84 190 140 300 108 S 470 76 640 110" stroke="#FFFFFF" strokeOpacity=".30" strokeWidth="1.75" />
              <path d="M -30 270 C 150 250 250 150 600 92" stroke="#FF5200" strokeOpacity=".30" strokeWidth="3" />
            </g>
            <g>
              <circle cx="132" cy="250" r="3.2" fill="#FF5200" fillOpacity=".38" />
              <circle cx="286" cy="176" r="3.2" fill="#FF5200" fillOpacity=".34" />
              <circle cx="452" cy="118" r="3.2" fill="#FF5200" fillOpacity=".3" />
              <circle cx="505" cy="214" r="16" fill="none" stroke="#FFFFFF" strokeOpacity=".3" strokeWidth="1.5" />
              <circle cx="66" cy="150" r="10" fill="none" stroke="#E14200" strokeOpacity=".18" strokeWidth="1.5" />
            </g>
          </svg>
        </section>

        {/* RIGHT feed */}
        <section className="kk-right">
          <div style={css("padding:18px clamp(20px,3vw,40px);border-bottom:1px solid rgba(42,33,27,.06);display:flex;align-items:center;justify-content:space-between;")}>
            <div className="kk-display" style={css("font-weight:700;font-size:16px;color:#2A211B;")}>Your conversation</div>
          </div>
          <div role="log" aria-live="polite" style={css("flex:1;overflow:auto;padding:24px clamp(20px,3vw,40px);display:flex;flex-direction:column;gap:15px;")}>

            {heroEmpty ? (
              <div style={css("flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:44px 20px;")}>
                <div style={css("font-size:72px;animation:floaty 3s ease-in-out infinite;")}>🍜</div>
                <div className="kk-display" style={css("font-weight:800;font-size:28px;color:#2A211B;margin-top:20px;")}>Your order shows up here</div>
                <p style={css("font-size:15px;color:#7A6E63;max-width:340px;margin:12px 0 0;line-height:1.55;font-weight:500;")}>Say <em style={css("font-style:normal;font-weight:700;color:rgb(74,64,56);")}>&quot;my usual&quot;</em> and watch Kiki line it up in seconds.</p>
              </div>
            ) : null}

            {messages.map((msg, i) => (
              <div key={i} style={css("display:flex;")}>
                {msg.role === "user" ? (
                  <div style={css("margin-left:auto;max-width:78%;background:#2A211B;color:#fff;padding:12px 17px;border-radius:17px 17px 5px 17px;font-size:15px;font-weight:500;line-height:1.45;animation:fadeUp .3s ease both;")}>{msg.text}</div>
                ) : (
                  <div style={css("display:flex;gap:11px;align-items:flex-start;max-width:86%;animation:fadeUp .3s ease both;")}>
                    <div style={css("width:34px;height:34px;border-radius:11px;background:linear-gradient(155deg,#FF7A3D,#FF5200);flex:none;display:flex;align-items:center;justify-content:center;font-size:16px;")}>🍽️</div>
                    <div style={css("background:#FFF1E6;color:#2A211B;padding:12px 17px;border-radius:5px 17px 17px 17px;font-size:15px;font-weight:500;line-height:1.5;")}>{msg.text}</div>
                  </div>
                )}
              </div>
            ))}

            {thinking ? (
              <div style={css("display:flex;gap:11px;align-items:center;")}>
                <div style={css("width:34px;height:34px;border-radius:11px;background:linear-gradient(155deg,#FF7A3D,#FF5200);flex:none;display:flex;align-items:center;justify-content:center;font-size:16px;")}>🍽️</div>
                <div style={css("display:flex;gap:5px;background:#FFF1E6;padding:16px 18px;border-radius:5px 17px 17px 17px;")}>
                  <span style={css("width:8px;height:8px;border-radius:50%;background:#FF5200;animation:dotb 1s infinite")}></span>
                  <span style={css("width:8px;height:8px;border-radius:50%;background:#FF5200;animation:dotb 1s infinite .15s")}></span>
                  <span style={css("width:8px;height:8px;border-radius:50%;background:#FF5200;animation:dotb 1s infinite .3s")}></span>
                </div>
              </div>
            ) : null}

            {rawResults.length > 0 ? (
              <div style={css("display:flex;flex-direction:column;gap:12px;margin-top:2px;")}>
                {rawResults.map((r) => {
                  const vegColor = r.veg ? "#3E8E41" : "#C0392B";
                  return (
                    <div key={r.id} style={css("display:flex;align-items:center;gap:16px;background:#fff;border:1px solid rgba(42,33,27,.09);border-radius:18px;padding:14px;box-shadow:0 8px 22px -14px rgba(42,33,27,.3);animation:fadeUp .35s ease both;")}>
                      <div style={css(`width:64px;height:64px;border-radius:15px;background:${r.tint};display:flex;align-items:center;justify-content:center;font-size:31px;flex:none;`)}>{r.emoji}</div>
                      <div style={css("flex:1;min-width:0;")}>
                        <div style={css("display:flex;align-items:center;gap:9px;flex-wrap:wrap;")}>
                          <span style={css(`width:16px;height:16px;border-radius:4px;border:2px solid ${vegColor};display:inline-flex;align-items:center;justify-content:center;flex:none;`)}><span style={css(`width:6px;height:6px;border-radius:50%;background:${vegColor};`)}></span></span>
                          <span className="kk-display" style={css("font-weight:700;font-size:17px;color:#2A211B;")}>{r.name}</span>
                          {r.tag ? <span style={css("font-size:11px;font-weight:700;color:#E14200;background:#FFECDD;padding:3px 9px;border-radius:6px;")}>{r.tag}</span> : null}
                        </div>
                        <div style={css("margin-top:6px;font-size:13px;color:#7A6E63;font-weight:500;")}>{r.place}{" · "}<span style={css("color:#E14200;font-weight:700;")}>★ {r.rating}</span>{" · "}{r.eta}</div>
                      </div>
                      <div style={css("display:flex;flex-direction:column;align-items:flex-end;gap:9px;")}>
                        <div className="kk-display" style={css("font-weight:800;font-size:17px;color:#2A211B;")}>{"₹" + r.price}</div>
                        <button className="kk-add" onClick={() => addToCart(r)} aria-label="Add to cart" style={css("border:1.5px solid #FF5200;color:#E14200;background:#fff;font-weight:800;font-size:12.5px;letter-spacing:.04em;padding:9px 19px;border-radius:12px;cursor:pointer;")}>ADD</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {toast ? <div style={css("position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#2A211B;color:#fff;font-weight:700;font-size:13.5px;padding:12px 20px;border-radius:13px;box-shadow:0 14px 34px -8px rgba(0,0,0,.45);animation:fadeUp .25s ease both;z-index:30;")}>{toast}</div> : null}
    </main>
  );
}
