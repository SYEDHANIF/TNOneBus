import React, { useState, useRef, useEffect } from "react";
import { Sparkles, X, Send, Bot, User, Loader2 } from "lucide-react";
import { endpoints, apiError } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Button } from "@/components/ui/button";

const SUGGESTIONS = ["Where is my bus?", "Where is my refund?", "Find me a lower berth", "I feel unsafe"];

export function AskAI({ open, onClose }) {
  const { t } = useI18n();
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Vanakkam! I'm Ask OneBus AI. I can check your bus location, booking, refund, seats and safety — ask me in English or தமிழ்." },
  ]);
  const [input, setInput] = useState("");
  const [convId, setConvId] = useState(null);
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  const send = async (text) => {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: msg }]);
    setBusy(true);
    try {
      const r = await endpoints.aiChat(msg, convId);
      setConvId(r.data.conversation_id);
      setMessages((m) => [...m, { role: "assistant", content: r.data.reply, tools: r.data.tool_calls, unavailable: r.data.unavailable }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: apiError(e).message, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center" data-testid="ask-ai-drawer">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative w-full sm:max-w-md h-[82vh] sm:h-[70vh] bg-background rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col fade-up">
        <div className="flex items-center justify-between px-4 py-3 border-b app-gradient rounded-t-3xl">
          <div className="flex items-center gap-2 text-white">
            <div className="h-8 w-8 rounded-xl bg-white/15 flex items-center justify-center"><Sparkles className="h-4 w-4 text-gold" /></div>
            <div><p className="font-heading font-bold text-sm leading-none">Ask OneBus AI</p><p className="text-[11px] text-white/70 mt-0.5">EN · தமிழ் · Tanglish</p></div>
          </div>
          <button onClick={onClose} aria-label="Close" className="text-white/80 hover:text-white" data-testid="ask-ai-close"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 overflow-auto px-4 py-4 space-y-3 no-scrollbar">
          {messages.map((m, i) => (
            <div key={i} className={`flex gap-2 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
              <div className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${m.role === "user" ? "bg-primary text-primary-foreground" : m.error ? "bg-sosbg text-sos" : "bg-tnbluelight text-tnblue"}`}>
                {m.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.role === "user" ? "bg-primary text-primary-foreground" : m.error ? "bg-sosbg text-sos" : "bg-secondary"}`} data-testid={`ai-msg-${m.role}`}>
                <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                {m.tools?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {m.tools.map((tool, j) => <span key={j} className="text-[10px] font-mono bg-white/60 text-tnblue px-1.5 py-0.5 rounded">{tool.name}</span>)}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Thinking…</div>}
          <div ref={endRef} />
        </div>

        {messages.length <= 1 && (
          <div className="px-4 pb-2 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} className="text-xs border border-border rounded-full px-3 py-1.5 hover:bg-secondary" data-testid="ai-suggestion">{s}</button>
            ))}
          </div>
        )}

        <div className="p-3 border-t flex items-center gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder={t("askPlaceholder")}
            className="flex-1 h-11 rounded-xl border border-input px-3 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-tnblue"
            data-testid="ai-input"
          />
          <Button size="icon" className="h-11 w-11 rounded-xl" onClick={() => send()} disabled={busy} data-testid="ai-send-btn">
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
