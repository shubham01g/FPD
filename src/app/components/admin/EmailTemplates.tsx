/* Admin → Email Templates (client 12-16, fix 14: "can't see the templates or
   edit them"). Every email the platform sends is listed with the REAL email
   people receive: its subject and body with {{variables}} where names,
   links and dates go (routes/emailTemplates.ts → lib/email.ts EMAIL_CATALOG).
   Edit it visually or as HTML, preview it with sample values, email yourself
   a test, save. "Reset to standard" goes back to the built-in wording; "Off"
   sends the built-in wording without deleting the edit. */
import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle, Code, Copy, Edit2, Eye, Loader2, Mail, RefreshCw, Save, Search, Send, Type } from "lucide-react";
import { toast } from "sonner";
import { adminApi } from "../../services/adminApi";
import { useAdminFetch } from "../../hooks/useAdminFetch";
import { copyWithToast } from "../../utils/clipboard";

const GLASS: React.CSSProperties = { background: "#101728", border: "1px solid rgba(255,255,255,0.06)", boxShadow: "0 10px 34px -18px rgba(0,0,0,0.6)", borderRadius: 22 };
const MONO: React.CSSProperties = { fontFamily: "var(--font-mono)" };
const BTN: React.CSSProperties = { background: "rgba(91,110,225,0.08)", color: "#AEB9F5", border: "1px solid rgba(91,110,225,0.25)" };

interface Standard { subject: string; body: string; preview: string; previewSubject: string; variables: string[]; note: string | null }
interface EmailTemplate {
  id: string; category: string; name: string; subject: string; trigger_event: string; variables: string[];
  html: string; is_active: boolean; customized: boolean; standard: Standard | null; updated_at?: string;
}

const STANDARD_SUBJECT = "{{subject}}";
const STANDARD_HTML = "{{content}}";

/** What the editor starts from: the saved edit, or the built-in email. */
function startingText(t: EmailTemplate): { subject: string; body: string } {
  if (t.customized) {
    return {
      subject: t.subject === STANDARD_SUBJECT && t.standard ? t.standard.subject : t.subject,
      body: t.html.trim() === STANDARD_HTML && t.standard ? t.standard.body : t.html,
    };
  }
  return { subject: t.standard?.subject ?? t.subject, body: t.standard?.body ?? t.html };
}

export function EmailTemplates() {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<"preview" | "visual" | "html">("preview");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const visualRef = useRef<HTMLDivElement>(null);
  const htmlRef = useRef<HTMLTextAreaElement>(null);

  const { data, loading, error, refetch } = useAdminFetch(() => adminApi.get<{ templates: EmailTemplate[] }>("/email-templates"), []);
  const { data: emailStatus } = useAdminFetch(
    () => adminApi.get<{ configured: boolean; provider: string | null; from: string }>("/settings/email-status").catch(() => null), []);

  const templates = data?.templates ?? [];
  const selected = templates.find((t) => t.id === selectedId) ?? null;
  const categories = ["All", ...Array.from(new Set(templates.map((t) => t.category).filter(Boolean))).sort()];

  const load = (t: EmailTemplate) => {
    const s = startingText(t);
    setSelectedId(t.id); setSubject(s.subject); setBody(s.body); setDirty(false); setMode("preview"); setPreview(null);
  };
  useEffect(() => {
    if (!selectedId && templates.length) load(templates[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates.length]);

  // The visual editor is uncontrolled: fill it when it opens or the template changes.
  useEffect(() => {
    if (mode === "visual" && visualRef.current) visualRef.current.innerHTML = body;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedId]);

  // Preview with sample values, from the server (the same code that sends it).
  useEffect(() => {
    if (!selected || mode !== "preview") return;
    if (!dirty && !selected.customized && selected.standard) { setPreview({ subject: selected.standard.previewSubject, html: selected.standard.preview }); return; }
    let live = true;
    adminApi.post<{ subject: string; html: string }>(`/email-templates/${selected.id}/preview`, { subject, html: body })
      .then((p) => { if (live) setPreview(p); }).catch((e) => { if (live) toast.error((e as Error).message); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedId, selected?.customized]);

  const vars = selected?.standard?.variables ?? selected?.variables ?? [];
  const insertVariable = (v: string) => {
    const token = `{{${v.replace(/[{}]/g, "")}}}`;
    if (mode === "visual" && visualRef.current) {
      visualRef.current.focus();
      document.execCommand("insertText", false, token);
      setBody(visualRef.current.innerHTML); setDirty(true);
    } else if (mode === "html" && htmlRef.current) {
      const el = htmlRef.current;
      const a = el.selectionStart ?? body.length, b = el.selectionEnd ?? body.length;
      setBody(body.slice(0, a) + token + body.slice(b)); setDirty(true);
      requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + token.length; });
    } else {
      void copyWithToast(token, `${token} copied`);
    }
  };
  const switchMode = (m: "preview" | "visual" | "html") => {
    if (mode === "visual" && visualRef.current) setBody(visualRef.current.innerHTML);
    setMode(m);
  };

  const save = async () => {
    if (!selected) return;
    const html = mode === "visual" && visualRef.current ? visualRef.current.innerHTML : body;
    setBusy("save");
    try {
      await adminApi.put(`/email-templates/${selected.id}`, { subject, html, is_active: true });
      toast.success(`"${selected.name}" saved. Emails sent from now on use it.`);
      setBody(html); setDirty(false); setMode("preview"); refetch();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(null);
  };
  const reset = async () => {
    if (!selected || !window.confirm(`Go back to the built-in "${selected.name}" email? Your edits to it are removed.`)) return;
    setBusy("reset");
    try {
      await adminApi.put(`/email-templates/${selected.id}`, { subject: STANDARD_SUBJECT, html: STANDARD_HTML });
      toast.success("Back to the standard email");
      if (selected.standard) { setSubject(selected.standard.subject); setBody(selected.standard.body); }
      setDirty(false); setMode("preview"); refetch();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(null);
  };
  const toggleActive = async () => {
    if (!selected) return;
    setBusy("active");
    try {
      await adminApi.put(`/email-templates/${selected.id}`, { is_active: !selected.is_active });
      toast.success(!selected.is_active ? "On: emails use your edited version" : "Off: emails use the standard wording");
      refetch();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(null);
  };
  const sendTest = async () => {
    if (!selected) return;
    const html = mode === "visual" && visualRef.current ? visualRef.current.innerHTML : body;
    setBusy("test");
    try {
      const r = await adminApi.post<{ to: string }>(`/email-templates/${selected.id}/test`, { subject, html });
      toast.success(`Test sent to ${r.to}`);
    } catch (e) { toast.error((e as Error).message); }
    setBusy(null);
  };
  const refreshPreview = async () => {
    if (!selected) return;
    try { setPreview(await adminApi.post<{ subject: string; html: string }>(`/email-templates/${selected.id}/preview`, { subject, html: body })); }
    catch (e) { toast.error((e as Error).message); }
  };
  useEffect(() => { if (mode === "preview" && dirty) void refreshPreview(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [mode]);

  const filtered = templates.filter((t) =>
    (activeCategory === "All" || t.category === activeCategory) &&
    (t.name.toLowerCase().includes(search.toLowerCase()) || t.trigger_event.toLowerCase().includes(search.toLowerCase())));

  const status = !selected ? null : !selected.customized ? { label: "Standard", color: "#8A9AB8" }
    : selected.is_active ? { label: "Edited · on", color: "#48BB78" } : { label: "Edited · off", color: "#F6AD55" };

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Mail size={15} color="#FFFFFF"/>
            <span style={{ color: "#6E90C9", fontSize: 14, ...MONO, letterSpacing: "0.12em" }}>ADMIN · EMAIL TEMPLATES</span>
          </div>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: 32.5, color: "#E8EDF5" }}>Email Template Manager</h1>
          <p style={{ color: "#8A9AB8", fontSize: 16, marginTop: 4, maxWidth: 820 }}>
            Every email Final Pass Down sends, exactly as people receive it. Words in {"{{double braces}}"} are filled in for each
            person (their name, a link, a date). Click <strong>Edit</strong> to change the wording, <strong>Preview</strong> to see it with example details,
            and <strong>Send me a test</strong> to get it in your inbox. Changes apply to emails sent from then on.
          </p>
        </div>
        {emailStatus && (
          <div className="flex items-center gap-2 px-4 py-2 rounded-2xl" style={GLASS} title={emailStatus.configured ? `Sending from ${emailStatus.from}` : undefined}>
            <div style={{ width: 7, height: 7, borderRadius: "50%", background: emailStatus.configured ? "#48BB78" : "#FC8181" }}/>
            <span style={{ color: emailStatus.configured ? "#48BB78" : "#FC8181", fontSize: 14, ...MONO }}>
              {emailStatus.configured ? `${(emailStatus.provider ?? "EMAIL").toUpperCase()} CONNECTED` : "NO EMAIL PROVIDER CONNECTED"}
            </span>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl" style={{ background: "rgba(252,129,129,0.1)", border: "1px solid rgba(252,129,129,0.25)" }}>
          <AlertCircle size={15} color="#FC8181"/><span style={{ color: "#FC8181", fontSize: 16 }}>{error}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center gap-2 py-12 justify-center" style={{ color: "#8A9AB8" }}><Loader2 size={18} className="animate-spin"/> Loading templates…</div>
      ) : (
      <div className="grid grid-cols-1 lg:[grid-template-columns:320px_1fr]" style={{ gap: 16, minHeight: 720 }}>
        <div className="rounded-2xl overflow-hidden flex flex-col" style={GLASS}>
          <div className="p-3 border-b space-y-2" style={{ borderColor: "rgba(91,110,225,0.1)" }}>
            <div className="flex items-center gap-2 px-3 py-2 rounded-2xl" style={{ background: "#141B2E", border: "1px solid rgba(91,110,225,0.3)" }}>
              <Search size={12} color="#8A9AB8"/>
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search templates…" aria-label="Search templates"
                style={{ background: "transparent", border: "none", outline: "none", color: "#FFFFFF", fontSize: 15, width: "100%" }}/>
            </div>
            <div className="flex flex-wrap gap-1">
              {categories.map((cat) => (
                <button key={cat} onClick={() => setActiveCategory(cat)} className="px-2.5 py-1 rounded-xl text-xs"
                  style={{ background: activeCategory === cat ? "#5B6EE1" : "rgba(91,110,225,0.06)", color: activeCategory === cat ? "#F0F4FA" : "#8A9AB8", fontWeight: activeCategory === cat ? 700 : 400 }}>
                  {cat}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto" style={{ maxHeight: 760 }}>
            {filtered.length === 0 && <div className="px-4 py-6 text-center" style={{ color: "#8A9AB8", fontSize: 14 }}>No templates match this search.</div>}
            {filtered.map((t) => (
              <button key={t.id} onClick={() => { if (dirty && !window.confirm("Discard your unsaved changes?")) return; load(t); }}
                className="w-full text-left px-4 py-3 border-b"
                style={{ borderColor: "rgba(91,110,225,0.06)", background: selectedId === t.id ? "rgba(91,110,225,0.1)" : "transparent", borderLeft: selectedId === t.id ? "2px solid #5B6EE1" : "2px solid transparent" }}>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 rounded" style={{ background: "rgba(91,110,225,0.08)", color: "#6E90C9", fontSize: 11, ...MONO }}>{t.category.toUpperCase()}</span>
                  {t.customized && <span className="px-2 py-0.5 rounded" style={{ background: t.is_active ? "rgba(72,187,120,0.12)" : "rgba(246,173,85,0.12)", color: t.is_active ? "#48BB78" : "#F6AD55", fontSize: 11, ...MONO }}>{t.is_active ? "EDITED" : "EDITED · OFF"}</span>}
                </div>
                <div style={{ color: selectedId === t.id ? "#E8EDF5" : "#BCC5DA", fontSize: 15.5, fontWeight: 500 }}>{t.name}</div>
                <div style={{ color: "#8A9AB8", fontSize: 13, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.standard?.previewSubject ?? t.trigger_event}</div>
              </button>
            ))}
          </div>
        </div>

        {selected && (
          <div className="rounded-2xl overflow-hidden flex flex-col" style={GLASS}>
            <div className="flex items-center justify-between gap-2 flex-wrap px-5 py-3 border-b" style={{ borderColor: "rgba(91,110,225,0.1)", background: "rgba(3,7,16,0.6)" }}>
              <div>
                <div className="flex items-center gap-2" style={{ color: "#E8EDF5", fontSize: 19, fontWeight: 600 }}>
                  {selected.name}
                  {status && <span style={{ fontSize: 12, padding: "2px 9px", borderRadius: 99, color: status.color, border: `1px solid ${status.color}55`, ...MONO }}>{status.label}</span>}
                </div>
                <div style={{ color: "#8A9AB8", fontSize: 13.5, marginTop: 2 }}>Template key: {selected.trigger_event}{dirty ? " · unsaved changes" : ""}</div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {(["preview", "visual", "html"] as const).map((m) => (
                  <button key={m} onClick={() => switchMode(m)} className="flex items-center gap-1.5 px-3 py-2 rounded-2xl text-sm"
                    style={mode === m ? { background: "rgba(91,110,225,0.22)", color: "#DDE3F7", border: "1px solid rgba(91,110,225,0.5)" } : BTN}>
                    {m === "preview" ? <Eye size={13}/> : m === "visual" ? <Edit2 size={13}/> : <Code size={13}/>}
                    {m === "preview" ? "Preview" : m === "visual" ? "Edit" : "HTML"}
                  </button>
                ))}
                <button onClick={() => void save()} disabled={busy !== null || !dirty} className="flex items-center gap-1.5 px-4 py-2 rounded-2xl text-sm disabled:opacity-50"
                  style={{ background: "linear-gradient(135deg,#7E6BD8,#5B6EE1)", color: "#F0F4FA", fontWeight: 700 }}>
                  {busy === "save" ? <Loader2 size={13} className="animate-spin"/> : <Save size={13}/>} Save
                </button>
                <button onClick={() => void sendTest()} disabled={busy !== null || !emailStatus?.configured} title={emailStatus?.configured ? "Email this version to yourself" : "Email isn't set up"}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-2xl text-sm disabled:opacity-50" style={BTN}>
                  {busy === "test" ? <Loader2 size={13} className="animate-spin"/> : <Send size={13}/>} Send me a test
                </button>
                {selected.customized && (
                  <>
                    <button data-i18n="two-step" onClick={() => void toggleActive()} disabled={busy !== null} title="Off sends the standard wording, without deleting your edit"
                      className="px-3 py-2 rounded-2xl text-sm" style={{ background: selected.is_active ? "rgba(72,187,120,0.1)" : "rgba(246,173,85,0.1)", color: selected.is_active ? "#48BB78" : "#F6AD55", border: `1px solid ${selected.is_active ? "rgba(72,187,120,0.3)" : "rgba(246,173,85,0.3)"}` }}>
                      {selected.is_active ? "On" : "Off"}
                    </button>
                    <button onClick={() => void reset()} disabled={busy !== null} className="flex items-center gap-1.5 px-3 py-2 rounded-2xl text-sm"
                      style={{ background: "rgba(246,173,85,0.08)", color: "#F6AD55", border: "1px solid rgba(246,173,85,0.2)" }}>
                      <RefreshCw size={12}/> Reset to standard
                    </button>
                  </>
                )}
                <button onClick={() => { void copyWithToast(body, "HTML copied"); }} title="Copy the HTML" aria-label="Copy the HTML" style={{ color: "#8A9AB8", padding: 6 }}><Copy size={14}/></button>
              </div>
            </div>

            {selected.standard?.note && (
              <div className="px-5 py-2 border-b" style={{ borderColor: "rgba(91,110,225,0.06)", color: "#E6C07B", fontSize: 13.5, background: "rgba(217,165,94,0.06)" }}>{selected.standard.note}</div>
            )}
            {!selected.standard && (
              <div className="px-5 py-2 border-b" style={{ borderColor: "rgba(91,110,225,0.06)", color: "#E6C07B", fontSize: 13.5 }}>
                This email can only be wrapped: {"{{content}}"} is the built-in message, and you can add text around it.
              </div>
            )}

            <div className="px-5 py-2 border-b flex flex-wrap gap-2 items-center" style={{ borderColor: "rgba(91,110,225,0.06)", background: "rgba(91,110,225,0.04)" }}>
              <span style={{ color: "#8A9AB8", fontSize: 12.5, ...MONO }}>FILLED IN FOR EACH PERSON:</span>
              {vars.map((v) => (
                <button key={v} onClick={() => insertVariable(v)} title={mode === "preview" ? "Copy" : "Insert where the cursor is"}
                  className="px-2 py-0.5 rounded" style={{ background: "rgba(91,110,225,0.1)", color: "#AEB9F5", fontSize: 12.5, ...MONO, border: "none", cursor: "pointer" }}>
                  {`{{${v}}}`}
                </button>
              ))}
            </div>

            <div className="px-5 py-3 border-b" style={{ borderColor: "rgba(91,110,225,0.08)" }}>
              <div style={{ color: "#8A9AB8", fontSize: 12.5, ...MONO, marginBottom: 6 }}>SUBJECT LINE</div>
              {mode === "preview" ? (
                <div style={{ color: "#E8EDF5", fontSize: 17 }}>{preview?.subject ?? subject}</div>
              ) : (
                <input value={subject} onChange={(e) => { setSubject(e.target.value); setDirty(true); }} aria-label="Subject line"
                  className="w-full px-3 py-2 rounded-2xl" style={{ background: "#141B2E", border: "1px solid rgba(91,110,225,0.3)", color: "#FFFFFF", fontSize: 16.5, outline: "none" }}/>
              )}
            </div>

            <div className="flex-1" style={{ minHeight: 560 }}>
              {mode === "preview" && (
                <div className="h-full p-4" style={{ background: "#eef0f3" }}>
                  {preview ? (
                    <iframe srcDoc={preview.html} title="Email preview" sandbox="" style={{ width: "100%", height: "100%", minHeight: 620, border: "none", borderRadius: 8, background: "#fff" }}/>
                  ) : <div className="flex items-center gap-2 justify-center py-20" style={{ color: "#6e7781" }}><Loader2 size={16} className="animate-spin"/> Building the preview…</div>}
                </div>
              )}
              {mode === "visual" && (
                <div className="p-4" style={{ background: "#eef0f3", height: "100%" }}>
                  <div style={{ maxWidth: 600, margin: "0 auto", background: "#fff", borderRadius: 12, border: "1px solid #e3e5e8" }}>
                    <div style={{ background: "#0B1530", padding: "18px 28px", borderRadius: "12px 12px 0 0", borderBottom: "3px solid #5B6EE1", color: "#fff", fontWeight: 700, fontSize: 18 }}>Final Pass Down</div>
                    <div ref={visualRef} contentEditable suppressContentEditableWarning aria-label="Email body" role="textbox" aria-multiline="true"
                      onInput={() => { if (visualRef.current) { setBody(visualRef.current.innerHTML); setDirty(true); } }}
                      style={{ padding: "26px 30px", color: "#1f2328", fontFamily: "-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif", outline: "none", minHeight: 360, lineHeight: 1.6 }}/>
                    <div style={{ padding: "14px 28px", borderTop: "1px solid #e3e5e8", color: "#6e7781", fontSize: 12 }}>The footer (contact address and copyright) is added automatically.</div>
                  </div>
                  <div className="flex items-center gap-2 justify-center" style={{ color: "#6e7781", fontSize: 13, marginTop: 10 }}>
                    <Type size={13}/> Click into the email and type. Use the {"{{…}}"} buttons above to add a name, link or date.
                  </div>
                </div>
              )}
              {mode === "html" && (
                <textarea ref={htmlRef} value={body} onChange={(e) => { setBody(e.target.value); setDirty(true); }} aria-label="Email body HTML"
                  className="w-full h-full p-5" spellCheck={false}
                  style={{ background: "#0B111E", border: "none", color: "#68D391", fontSize: 14, ...MONO, outline: "none", resize: "vertical", lineHeight: 1.65, minHeight: 620 }}/>
              )}
            </div>
            {dirty && (
              <div className="flex items-center gap-2 px-5 py-2" style={{ borderTop: "1px solid rgba(91,110,225,0.1)", color: "#F6AD55", fontSize: 13.5 }}>
                <AlertCircle size={13}/> Unsaved changes. Preview them, send yourself a test, then Save.
              </div>
            )}
            {!dirty && selected.customized && selected.updated_at && (
              <div className="flex items-center gap-2 px-5 py-2" style={{ borderTop: "1px solid rgba(91,110,225,0.1)", color: "#8A9AB8", fontSize: 13 }}>
                <CheckCircle size={13} color="#48BB78"/> Edited version saved {new Date(selected.updated_at).toLocaleString()}
              </div>
            )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
