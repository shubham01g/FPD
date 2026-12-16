import { useEffect, useState, type ReactNode } from "react";
import { Download, ExternalLink, FileText, Loader2, X } from "lucide-react";
import { db } from "../services/supabase";
import { parseDocx, type DocxBlock, type DocxRun } from "../utils/docxPreview";

/* File Cabinet Preview. It used to open the stored file's link in a new tab,
 * which only previews what the browser itself can show (PDF, pictures); a
 * Word document or anything else simply downloaded. Now the file opens in a
 * window inside the vault: pictures, PDF, video, audio and text through the
 * browser, Word (.docx) read in the browser by utils/docxPreview, and
 * anything else says plainly that it can't be previewed and offers Download. */

const TEXT = "#EFF2F9";
const MUTED = "#A3ADC9";
const LINE = "rgba(255,255,255,0.08)";

type Kind = "image" | "pdf" | "video" | "audio" | "text" | "docx" | "none";

const ext = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";

function kindOf(name: string, type: string): Kind {
  const e = ext(name);
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"].includes(e)) return "image";
  if (e === "pdf") return "pdf";
  if (["mp4", "webm", "mov", "m4v", "ogv"].includes(e)) return "video";
  if (["mp3", "wav", "m4a", "aac", "ogg", "oga", "flac"].includes(e)) return "audio";
  if (["txt", "csv", "md", "log", "json", "tsv"].includes(e)) return "text";
  if (e === "docx") return "docx";
  if (e) return "none";
  // No extension in the name: fall back on the recorded type.
  return type === "image" ? "image" : type === "pdf" ? "pdf" : type === "video" ? "video" : "none";
}

const MAX_READ_BYTES = 25 * 1024 * 1024;   // .docx / text read into the page

export interface PreviewTarget { name: string; filePath: string; type: string }

export function FilePreviewModal({ file, onClose, onDownload }: {
  file: PreviewTarget;
  onClose: () => void;
  /** Download, with the same rules as the Download button that opened this. */
  onDownload: () => void;
}) {
  const kind = kindOf(file.name, file.type);
  const [url, setUrl] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<DocxBlock[] | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (kind === "none") return;
    let live = true;
    (async () => {
      try {
        const signed = await db.signVaultDocument(file.filePath);
        if (!live) return;
        if (kind !== "docx" && kind !== "text") { setUrl(signed); return; }
        const res = await fetch(signed);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (Number(res.headers.get("content-length") ?? 0) > MAX_READ_BYTES) throw new Error("too large");
        const buf = await res.arrayBuffer();
        if (!live) return;
        if (kind === "text") setText(new TextDecoder().decode(buf.slice(0, 2 * 1024 * 1024)));
        else setBlocks(await parseDocx(buf));
      } catch (err) {
        if (!live) return;
        setError(err instanceof Error && err.message === "too large"
          ? "This document is too large to preview here. Download it to open it."
          : kind === "docx"
            ? "This Word document couldn't be read for a preview. Download it to open it in Word."
            : "This file couldn't be opened. Please try again, or download it.");
      }
    })();
    return () => { live = false; };
  }, [file.filePath, kind]);

  const loading = !error && kind !== "none" && !url && !blocks && text === null;

  let body: ReactNode;
  if (error) body = <Notice>{error}</Notice>;
  else if (kind === "none") body = (
    <Notice>
      {ext(file.name) === "doc"
        ? "Older Word files (.doc) can't be previewed in the browser. Download it to open it in Word."
        : `${ext(file.name) ? `.${ext(file.name).toUpperCase()} files` : "This file"} can't be previewed in the browser. Download it to open it.`}
    </Notice>
  );
  else if (loading) body = <div className="flex items-center justify-center gap-2 h-full" style={{ color: MUTED, fontSize: 15 }}><Loader2 size={18} className="animate-spin"/> Opening…</div>;
  else if (kind === "image" && url) body = <div className="flex items-center justify-center h-full p-4"><img src={url} alt={file.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", borderRadius: 8 }}/></div>;
  else if (kind === "pdf" && url) body = <iframe src={url} title={file.name} style={{ width: "100%", height: "100%", border: "none", background: "#fff" }}/>;
  else if (kind === "video" && url) body = <div className="flex items-center justify-center h-full p-4"><video src={url} controls autoPlay style={{ maxWidth: "100%", maxHeight: "100%" }}/></div>;
  else if (kind === "audio" && url) body = <div className="flex items-center justify-center h-full p-6"><audio src={url} controls autoPlay style={{ width: "100%", maxWidth: 520 }}/></div>;
  else if (kind === "text" && text !== null) body = <pre style={{ margin: 0, padding: 24, color: TEXT, fontSize: 14, lineHeight: 1.6, whiteSpace: "pre-wrap", wordBreak: "break-word", fontFamily: "var(--font-mono)" }}>{text}</pre>;
  else if (kind === "docx" && blocks) body = <DocxView blocks={blocks}/>;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={`Preview: ${file.name}`}
      style={{ background: "rgba(3,6,14,0.78)", backdropFilter: "blur(6px)" }} onClick={onClose}>
      <div className="flex flex-col w-full" onClick={e => e.stopPropagation()}
        style={{ maxWidth: 980, height: "min(88vh, 1100px)", background: "#0F1624", border: `1px solid ${LINE}`, borderRadius: 18, overflow: "hidden", boxShadow: "0 30px 80px rgba(0,0,0,0.55)" }}>
        <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: `1px solid ${LINE}` }}>
          <FileText size={16} color={MUTED} style={{ flexShrink: 0 }}/>
          <div className="flex-1 min-w-0" style={{ color: TEXT, fontSize: 15.5, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={file.name}>{file.name}</div>
          {url && (kind === "pdf" || kind === "image" || kind === "video") && (
            <a href={url} target="_blank" rel="noopener noreferrer" title="Open in a new tab" className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full"
              style={{ color: MUTED, fontSize: 14, border: `1px solid ${LINE}` }}><ExternalLink size={13}/> New tab</a>
          )}
          <button onClick={onDownload} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full"
            style={{ color: "#6FAE8B", fontSize: 14, fontWeight: 600, border: `1px solid ${LINE}`, background: "#0A0F1A" }}><Download size={13}/> Download</button>
          <button onClick={onClose} aria-label="Close preview" className="inline-flex items-center justify-center rounded-full"
            style={{ width: 32, height: 32, color: MUTED, border: `1px solid ${LINE}` }}><X size={15}/></button>
        </div>
        <div className="flex-1 min-h-0 overflow-auto" style={{ background: kind === "docx" && blocks ? "#E9ECF2" : "#0A0F1A" }}>{body}</div>
      </div>
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center justify-center h-full p-8">
      <div style={{ maxWidth: 440, textAlign: "center", color: MUTED, fontSize: 16, lineHeight: 1.6 }}>
        <FileText size={34} color={MUTED} style={{ margin: "0 auto 14px" }}/>
        {children}
      </div>
    </div>
  );
}

/* A Word document drawn as a white page. */
function DocxView({ blocks }: { blocks: DocxBlock[] }) {
  const empty = !blocks.some(b => b.kind === "table" || b.runs.some(r => r.text.trim()));
  return (
    <div style={{ padding: "24px 12px" }}>
      <div style={{ maxWidth: 780, margin: "0 auto", background: "#fff", color: "#1F2430", borderRadius: 6, boxShadow: "0 4px 18px rgba(15,22,36,0.18)",
        padding: "clamp(22px, 6vw, 64px)", fontFamily: "Calibri, 'Segoe UI', Arial, sans-serif", fontSize: 15.5, lineHeight: 1.55 }}>
        {empty ? <p style={{ color: "#6B7280", margin: 0 }}>This document has no text to preview (it may hold only pictures). Download it to see everything.</p>
          : <Blocks blocks={blocks}/>}
      </div>
      <p style={{ maxWidth: 780, margin: "10px auto 0", color: "#5B6475", fontSize: 13, textAlign: "center" }}>
        Text preview — pictures and exact page layout appear when you download the file.
      </p>
    </div>
  );
}

function Blocks({ blocks }: { blocks: DocxBlock[] }) {
  return <>{blocks.map((b, i) => {
    if (b.kind === "table") return (
      <table key={i} style={{ borderCollapse: "collapse", width: "100%", margin: "10px 0 14px" }}>
        <tbody>{b.rows.map((row, r) => (
          <tr key={r}>{row.map((cell, c) => (
            <td key={c} style={{ border: "1px solid #C9CED8", padding: "6px 8px", verticalAlign: "top" }}><Blocks blocks={cell}/></td>
          ))}</tr>
        ))}</tbody>
      </table>
    );
    const content = b.runs.length ? b.runs.map((r, j) => <Run key={j} run={r}/>) : <br/>;
    switch (b.style) {
      case "title": return <h1 key={i} style={{ fontSize: 28, fontWeight: 700, margin: "0 0 14px" }}>{content}</h1>;
      case "h1": return <h2 key={i} style={{ fontSize: 22, fontWeight: 700, margin: "18px 0 8px" }}>{content}</h2>;
      case "h2": return <h3 key={i} style={{ fontSize: 18.5, fontWeight: 700, margin: "16px 0 6px" }}>{content}</h3>;
      case "h3": return <h4 key={i} style={{ fontSize: 16.5, fontWeight: 700, margin: "14px 0 6px" }}>{content}</h4>;
      case "list": return <div key={i} style={{ display: "flex", gap: 8, margin: "0 0 4px 18px" }}><span>•</span><span style={{ whiteSpace: "pre-wrap" }}>{content}</span></div>;
      default: return <p key={i} style={{ margin: "0 0 10px", whiteSpace: "pre-wrap" }}>{content}</p>;
    }
  })}</>;
}

function Run({ run }: { run: DocxRun }) {
  return <span style={{ fontWeight: run.b ? 700 : undefined, fontStyle: run.i ? "italic" : undefined, textDecoration: run.u ? "underline" : undefined }}>{run.text}</span>;
}
