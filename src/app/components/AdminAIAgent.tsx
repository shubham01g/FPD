import React, { useState, useRef, useEffect } from "react";
import { Send, X, Minimize2, Maximize2, RefreshCw, Crown, Bot } from "lucide-react";
import { usePlatform } from "../services/platform";
import { JOSH_TOPICS, JOSH_SUGGESTIONS, joshAnswer, joshTopic } from "../guides/joshGuide";
import { fillTokens, type GuideContext } from "../guides/carlosGuide";
import { useGuidePack } from "../guides/useGuidePack";
import { useOfferedLanguages } from "../i18n/LanguageSwitcher";

const MONO: React.CSSProperties = { fontFamily:"var(--font-mono)" };
interface Message { id:string; role:"user"|"agent"; text:string; time:string; topic?:string|null; }

/* The answers and keyword rules live in guides/joshGuide.ts (plain
   TypeScript, covered by guides.test.ts). This file is only the UI.
   Prices in the answers come from the live catalog (/public/platform). */

function renderMarkdown(text: string) {
  return text.split("\n").map((line, i) => {
    if (line.startsWith("| ")) {
      const cells = line.split("|").filter(c => c.trim());
      if (line.includes("---")) return null;
      return (
        <div key={i} className="flex gap-2 text-xs py-0.5 flex-wrap">
          {cells.map((cell,j) => <span key={j} style={{ color:j===0?"#E8EDF5":"#8A9AB8", minWidth:70, fontWeight:j===0?600:400 }}>{cell.trim().replace(/\*\*/g,"")}</span>)}
        </div>
      );
    }
    if (line.startsWith("• ") || line.startsWith("* ")) {
      const content = line.slice(2).replace(/\*\*([^*]+)\*\*/g,"$1");
      return <div key={i} className="flex items-start gap-2 text-sm" style={{ color:"#8A9AB8" }}><span style={{ color:"#6E90C9", flexShrink:0 }}>•</span><span>{content}</span></div>;
    }
    const parts = line.split(/\*\*([^*]+)\*\*/g);
    return (
      <p key={i} style={{ color:"#8A9AB8", fontSize:16, lineHeight:1.7, margin:"2px 0" }}>
        {parts.map((p,j) => j%2===1 ? <strong key={j} style={{ color:"#E8EDF5" }}>{p}</strong> : p)}
      </p>
    );
  }).filter(Boolean);
}

function TypingIndicator() {
  return (
    <div className="flex gap-1 items-center px-4 py-3">
      {[0,1,2].map(i => (
        <div key={i} style={{ width:7, height:7, borderRadius:"50%", background:"#5BA7D6", animation:`pulse 1.4s ease-in-out ${i*0.2}s infinite`, opacity:0.6 }}/>
      ))}
    </div>
  );
}

/**
 * Ask Josh. In the admin portal it is opened from the "Ask Josh" item in the
 * sidebar (client 2026-12-17: the floating circle sat on top of page buttons),
 * so AdminLayout passes `open` / `onClose`. Without them it keeps its own
 * floating button.
 */
export function AdminAIAgent({ inline = false, open: openProp, onClose }: { inline?: boolean; open?: boolean; onClose?: () => void }) {
  const platform = usePlatform();
  const ctx: GuideContext = {
    feeAmount: platform.continuationFee.amount, feeMonths: platform.continuationFee.months,
    wgSetup: platform.prices.whiteGloveSetup, wgSession: platform.prices.whiteGloveSession,
    partnerFee: platform.prices.partnerSetup, drMonthly: platform.prices.drMonthly, drYearly: platform.prices.drYearly,
    supportEmail: platform.support.email || null,
    languages: useOfferedLanguages().map(l => l.code).filter(c => c !== "en"),
  };
  const pack = useGuidePack("josh");
  const answer = (question: string, topic?: string | null) => question ? joshAnswer(question, ctx, pack, topic) : fillTokens((pack?.topics ?? JOSH_TOPICS)["default"], ctx, pack?.words);
  const controlled = openProp !== undefined;
  const [openState, setOpenState] = useState(inline);
  const open = controlled ? openProp : openState;
  const setOpen = (v: boolean) => (controlled ? !v && onClose?.() : setOpenState(v));
  const [minimized, setMinimized] = useState(false);
  const [messages, setMessages] = useState<Message[]>([{
    id:"init", role:"agent",
    text: "",   // an answer keeps the question, so it follows the language
    time: new Date().toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"}),
  }]);
  const [input, setInput] = useState("");
  const typing = false;   // answers are instant; kept for the indicator markup
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior:"smooth" }); }, [messages, typing]);

  const reset = () => {
    setMessages([{ id:"init", role:"agent", text:"", time:new Date().toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"}) }]);
  };

  const send = (text: string) => {
    if (!text.trim()) return;
    const time = new Date().toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"});
    setMessages(prev => [...prev, { id:Date.now().toString(), role:"user", text, time }]);
    setInput("");
    // Answers come from the built-in guide, so they're shown straight away.
    setMessages(prev => [...prev, { id:(Date.now()+1).toString(), role:"agent", text, time, topic: joshTopic(text, pack) }]);
  };

  const wrapStyle: React.CSSProperties = inline
    ? { display:"flex", flexDirection:"column", height:"calc(100vh - 120px)", borderRadius:22, overflow:"hidden", border:"1.5px solid rgba(91,167,214,0.35)", background:"#101728", boxShadow:"0 0 0 1px rgba(91,167,214,0.12), 0 8px 24px rgba(0,0,0,0.35)" }
    : { position:"fixed", bottom:controlled ? 24 : 96, right:24, zIndex:50, display:"flex", flexDirection:"column", borderRadius:22, overflow:"hidden", boxShadow:"0 0 0 1px rgba(91,167,214,0.12), 0 20px 60px rgba(0,0,0,0.5)", width:"min(390px, calc(100vw - 48px))", maxHeight:controlled ? "calc(100vh - 48px)" : "calc(100vh - 116px)", height:minimized?"auto":580, background:"#101728", border:"1.5px solid rgba(91,167,214,0.35)" };

  if (!open && !inline && controlled) return null;
  if (!open && !inline) return (
    <button onClick={() => setOpen(true)} title="Ask Josh" aria-label="Ask Josh"
      className="flex items-center justify-center rounded-full shadow-2xl"
      style={{ position:"fixed", bottom:96, right:24, zIndex:50, width:58, height:58, background:"linear-gradient(135deg,#5BA7D6,#6F9E94)", color:"#04080F", boxShadow:"0 8px 32px rgba(91,167,214,0.45)" }}>
      <Crown size={22}/>
    </button>
  );

  return (
    <div style={wrapStyle}>
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 flex-shrink-0" style={{ background:"linear-gradient(135deg,#5BA7D6,#5B6EE1)" }}>
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center rounded-2xl" style={{ width:32, height:32, background:"rgba(255,255,255,0.15)" }}>
            <Crown size={18} color="#fff"/>
          </div>
          <div>
            <div style={{ color:"#fff", fontSize:16, fontWeight:700 }}>Ask Josh</div>
            <div className="flex items-center gap-1">
              <div style={{ width:6, height:6, borderRadius:"50%", background:"#48BB78", boxShadow:"0 0 6px #48BB78" }}/>
              <span style={{ color:"rgba(255,255,255,0.7)", fontSize:12.5, ...MONO }}>Command Center Expert</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={reset} title="Reset" style={{ color:"rgba(255,255,255,0.6)", padding:4 }}><RefreshCw size={13}/></button>
          {!inline && <button onClick={()=>setMinimized(m=>!m)} style={{ color:"rgba(255,255,255,0.6)", padding:4 }}>{minimized?<Maximize2 size={13}/>:<Minimize2 size={13}/>}</button>}
          {!inline && <button onClick={()=>setOpen(false)} title="Close" aria-label="Close Ask Josh" style={{ color:"rgba(255,255,255,0.6)", padding:4 }}><X size={14}/></button>}
        </div>
      </div>

      {!minimized && (
        <>
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3" style={{ background:"#070A12" }}>
            {messages.map(msg => (
              <div key={msg.id} className={`flex ${msg.role==="user"?"justify-end":"justify-start"}`}>
                <div style={{ maxWidth:"88%", background:msg.role==="user"?"linear-gradient(135deg,#5BA7D6,#5B6EE1)":"#141B2E", color:msg.role==="user"?"#fff":undefined, borderRadius:msg.role==="user"?"16px 16px 4px 16px":"16px 16px 16px 4px", padding:"10px 14px", boxShadow:msg.role==="agent"?"0 2px 8px rgba(0,0,0,0.3)":undefined, border:msg.role==="agent"?"1px solid rgba(91,167,214,0.25)":undefined }}>
                  {msg.role==="agent" ? <div className="space-y-1" translate={pack ? "no" : undefined}>{renderMarkdown(answer(msg.text, msg.topic))}</div> : <p style={{ fontSize:16, lineHeight:1.5 }}>{msg.text}</p>}
                  <div style={{ fontSize:12.5, opacity:0.5, marginTop:4, textAlign:"right", ...MONO }}>{msg.time}</div>
                </div>
              </div>
            ))}
            {typing && <div style={{ background:"#141B2E", borderRadius:22, border:"1px solid rgba(91,167,214,0.25)", width:"fit-content" }}><TypingIndicator/></div>}
            <div ref={endRef}/>
          </div>

          {/* Suggestions */}
          <div className="px-3 py-2 flex gap-2 overflow-x-auto flex-shrink-0" style={{ borderTop:"1px solid rgba(91,167,214,0.1)" }}>
            {(pack?.suggestions ?? JOSH_SUGGESTIONS).map(s => (
              <button key={s} onClick={()=>send(s)}
                className="text-xs px-3 py-1.5 rounded-full whitespace-nowrap flex-shrink-0"
                style={{ background:"rgba(91,167,214,0.08)", color:"#6FAE8B", border:"1px solid rgba(91,167,214,0.2)" }}>
                {s}
              </button>
            ))}
          </div>

          {/* Input */}
          <div className="flex gap-2 p-3 flex-shrink-0" style={{ borderTop:"1px solid rgba(91,167,214,0.2)", background:"#0A0F1A" }}>
            <input value={input} onChange={e=>setInput(e.target.value)}
              onKeyDown={e=>e.key==="Enter"&&send(input)}
              placeholder="Ask anything about the Command Center…"
              style={{ flex:1, border:"1px solid rgba(91,167,214,0.3)", borderRadius:12, padding:"8px 14px", fontSize:16, outline:"none", background:"#141B2E", color:"#FFFFFF" }}/>
            <button onClick={()=>send(input)} disabled={!input.trim()}
              className="flex items-center justify-center rounded-2xl flex-shrink-0"
              style={{ width:38, height:38, background:input.trim()?"linear-gradient(135deg,#5BA7D6,#5B6EE1)":"rgba(91,167,214,0.15)", color:input.trim()?"#fff":"#D68FA8" }}>
              <Send size={16}/>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
