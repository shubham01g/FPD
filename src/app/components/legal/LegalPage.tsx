import React, { useEffect, useRef } from "react";
import { LegalLanguageNote } from "../../i18n/LanguageSwitcher";
import { Link } from "react-router";
import { ArrowLeft, ArrowDown, FileText, Mail, Printer } from "lucide-react";
import { FpdLogo } from "../FpdLogo";
import { LEGAL_DOCS, type LegalBlock, type LegalDoc } from "../../legal";

/* One page for every legal document (/terms, /privacy, /refund-policy,
   /security). The wording comes from src/app/legal/*.ts, word for word; this
   file only lays it out. Public: no sign-in needed. */

const BG = "#070A12", CARD = "#0D1322", TEXT = "#EFF2F9", SOFT = "#C2CADD", MUTED = "#8E99B6", ACCENT = "#7F8FF0";

const CSS = `
.fpd-legal{min-height:100%;background:${BG};color:${SOFT};font-family:var(--font-body);}
.fpd-legal a{color:${ACCENT};text-decoration:underline;text-underline-offset:3px;word-break:break-word;}
.fpd-legal .top{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 20px;background:rgba(7,10,18,0.9);backdrop-filter:blur(12px);border-bottom:1px solid rgba(127,143,240,0.12);}
.fpd-legal .back{display:inline-flex;align-items:center;gap:6px;color:${MUTED};font-size:14.5px;background:none;border:none;cursor:pointer;text-decoration:none;}
.fpd-legal .back:hover{color:${TEXT};}
.fpd-legal .tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:0 20px;max-width:1180px;margin:22px auto 0;}
.fpd-legal .tabs::-webkit-scrollbar{display:none;}
.fpd-legal .tab{flex-shrink:0;padding:8px 14px;border-radius:999px;font-size:14px;font-weight:600;color:${MUTED};border:1px solid rgba(127,143,240,0.16);text-decoration:none !important;white-space:nowrap;}
.fpd-legal .tab:hover{color:${TEXT};border-color:rgba(127,143,240,0.35);}
.fpd-legal .tab.on{color:#fff;background:linear-gradient(180deg,#7E6BD8,#5B6EE1);border-color:transparent;}
.fpd-legal .hero{max-width:1180px;margin:0 auto;padding:30px 20px 8px;}
.fpd-legal .kicker{display:inline-flex;align-items:center;gap:7px;color:#9FB0FF;font-size:12.5px;letter-spacing:.14em;font-weight:700;text-transform:uppercase;}
.fpd-legal h1{font-family:var(--font-display);color:${TEXT};font-size:clamp(1.9rem,4.2vw,2.9rem);line-height:1.15;margin:12px 0 14px;font-weight:700;}
.fpd-legal .meta{display:flex;flex-wrap:wrap;gap:8px;}
.fpd-legal .meta span{font-size:13.5px;color:${MUTED};padding:5px 10px;border-radius:8px;background:rgba(127,143,240,0.07);border:1px solid rgba(127,143,240,0.12);}
.fpd-legal .grid{max-width:1180px;margin:0 auto;padding:26px 20px 64px;display:grid;grid-template-columns:260px minmax(0,1fr);gap:48px;align-items:start;}
.fpd-legal .toc{position:sticky;top:84px;max-height:calc(100vh - 110px);overflow-y:auto;padding-right:6px;}
.fpd-legal .toc-h{font-size:12px;letter-spacing:.14em;font-weight:700;color:${MUTED};text-transform:uppercase;margin-bottom:10px;}
.fpd-legal .toc button{display:block;width:100%;text-align:left;background:none;border:none;border-left:2px solid rgba(127,143,240,0.14);padding:7px 0 7px 12px;color:${MUTED};font-size:14px;line-height:1.4;cursor:pointer;}
.fpd-legal .toc button:hover{color:${TEXT};border-left-color:${ACCENT};}
.fpd-legal .toc-mobile{display:none;margin-bottom:20px;border-radius:14px;background:${CARD};border:1px solid rgba(127,143,240,0.14);}
.fpd-legal .toc-mobile summary{cursor:pointer;padding:13px 16px;color:${TEXT};font-weight:600;font-size:15px;}
.fpd-legal .toc-mobile .toc{position:static;max-height:none;padding:0 16px 12px;}
.fpd-legal article{max-width:780px;}
.fpd-legal section{scroll-margin-top:84px;padding-bottom:12px;margin-bottom:28px;border-bottom:1px solid rgba(127,143,240,0.08);}
.fpd-legal section:last-of-type{border-bottom:none;}
.fpd-legal h2{font-family:var(--font-display);color:${TEXT};font-size:clamp(1.25rem,2.4vw,1.5rem);line-height:1.3;margin:0 0 14px;font-weight:700;}
.fpd-legal h3{font-family:var(--font-display);color:#DCE2F2;font-size:1.08rem;margin:22px 0 10px;font-weight:600;}
.fpd-legal p{font-size:16.5px;line-height:1.78;margin:0 0 14px;}
.fpd-legal strong{color:${TEXT};font-weight:700;}
.fpd-legal .caps{font-size:14.5px;line-height:1.75;letter-spacing:.01em;padding:14px 16px;border-radius:12px;background:rgba(127,143,240,0.06);border-left:3px solid ${ACCENT};color:#D3DAEC;}
.fpd-legal ul,.fpd-legal ol{margin:0 0 16px;padding-left:22px;}
.fpd-legal li{font-size:16.5px;line-height:1.75;margin-bottom:10px;padding-left:4px;}
.fpd-legal li::marker{color:${ACCENT};}
.fpd-legal li ul{margin:8px 0 0;list-style:circle;}
.fpd-legal .table-wrap{overflow-x:auto;margin:6px 0 18px;border-radius:14px;border:1px solid rgba(127,143,240,0.16);}
.fpd-legal table{width:100%;border-collapse:collapse;min-width:520px;}
.fpd-legal th{text-align:left;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:${MUTED};background:rgba(127,143,240,0.07);padding:12px 14px;font-weight:700;}
.fpd-legal td{font-size:15px;line-height:1.6;padding:12px 14px;border-top:1px solid rgba(127,143,240,0.1);vertical-align:top;}
.fpd-legal td:first-child{color:${TEXT};font-weight:600;}
.fpd-legal .diagram{margin:6px 0 20px;padding:18px;border-radius:16px;background:${CARD};border:1px solid rgba(127,143,240,0.16);}
.fpd-legal .diagram-h{font-size:12.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:#9FB0FF;margin-bottom:14px;text-align:center;}
.fpd-legal .step{display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:12px;background:rgba(127,143,240,0.06);border:1px solid rgba(127,143,240,0.14);}
.fpd-legal .step b{flex-shrink:0;min-width:118px;color:${TEXT};font-size:14.5px;}
.fpd-legal .step span{font-size:14.5px;color:${SOFT};}
.fpd-legal .arrow{display:flex;justify-content:center;color:${ACCENT};padding:4px 0;}
.fpd-legal .boundary{border:1.5px dashed rgba(127,143,240,0.3);border-radius:14px;padding:14px;}
.fpd-legal .boxes{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.fpd-legal .box{padding:12px 14px;border-radius:12px;background:rgba(127,143,240,0.06);border:1px solid rgba(127,143,240,0.16);}
.fpd-legal .box b{display:block;color:${TEXT};font-size:14.5px;margin-bottom:6px;}
.fpd-legal .box div{font-size:14px;color:${SOFT};line-height:1.6;}
.fpd-legal .box.base{background:rgba(111,174,139,0.07);border-color:rgba(111,174,139,0.25);}
.fpd-legal .address{padding:16px 18px;border-radius:14px;background:${CARD};border:1px solid rgba(127,143,240,0.14);font-size:15.5px;line-height:1.8;margin-bottom:16px;}
.fpd-legal .address div:first-child{color:${TEXT};font-weight:700;}
.fpd-legal .more{margin-top:36px;padding:20px;border-radius:16px;background:${CARD};border:1px solid rgba(127,143,240,0.14);}
.fpd-legal .more-h{color:${TEXT};font-weight:700;font-size:16px;margin-bottom:12px;}
.fpd-legal .more-links{display:flex;flex-wrap:wrap;gap:8px;}
.fpd-legal .actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;}
.fpd-legal .btn{display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:10px;font-size:14px;font-weight:600;color:#C9D1F5;background:rgba(127,143,240,0.1);border:1px solid rgba(127,143,240,0.22);cursor:pointer;text-decoration:none !important;}
.fpd-legal .foot{border-top:1px solid rgba(127,143,240,0.1);padding:22px 20px 30px;text-align:center;color:${MUTED};font-size:13.5px;}
@media (max-width:1023px){
  .fpd-legal .grid{grid-template-columns:minmax(0,1fr);gap:0;padding-top:18px;}
  .fpd-legal .grid > .toc{display:none;}
  .fpd-legal .toc-mobile{display:block;}
}
@media (max-width:560px){
  .fpd-legal .top{padding:10px 16px;}
  .fpd-legal .tabs,.fpd-legal .hero,.fpd-legal .grid{padding-left:16px;padding-right:16px;}
  .fpd-legal p,.fpd-legal li{font-size:16px;}
  .fpd-legal .boxes{grid-template-columns:1fr;}
  .fpd-legal .step{flex-direction:column;align-items:flex-start;gap:4px;}
  .fpd-legal .step b{min-width:0;}
}
@media print{
  .fpd-legal{background:#fff;color:#111;}
  .fpd-legal .top,.fpd-legal .tabs,.fpd-legal .toc,.fpd-legal .toc-mobile,.fpd-legal .actions,.fpd-legal .more{display:none !important;}
  .fpd-legal .grid{display:block;padding:0;}
  .fpd-legal h1,.fpd-legal h2,.fpd-legal h3,.fpd-legal strong,.fpd-legal td:first-child{color:#000;}
  .fpd-legal p,.fpd-legal li,.fpd-legal td,.fpd-legal .caps,.fpd-legal .meta span{color:#222;background:none;}
  .fpd-legal a{color:#000;}
}
`;

/* ── inline text: **bold**, email addresses and https:// links ─────── */
const TOKEN = /(\*\*[^*]+\*\*|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|https:\/\/[^\s)]+[^\s).,;])/g;

function Inline({ text }: { text: string }) {
  const parts = text.split(TOKEN).filter(p => p !== "");
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (/^https:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a>;
        if (/^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(p)) return <a key={i} href={`mailto:${p}`}>{p}</a>;
        return <React.Fragment key={i}>{p}</React.Fragment>;
      })}
    </>
  );
}

/** A legal clause written in capitals reads better set apart than as a wall of text. */
function isCaps(text: string): boolean {
  const letters = text.replace(/\*\*/g, "").replace(/[^A-Za-z]/g, "");
  return letters.length > 80 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.85;
}

function Block({ b }: { b: LegalBlock }) {
  switch (b.t) {
    case "p":
      return <p className={isCaps(b.text) ? "caps" : undefined}><Inline text={b.text}/></p>;
    case "h3":
      return <h3>{b.text}</h3>;
    case "bullets": {
      const items = b.items.map((it, i) => (
        <li key={i}>
          {it.label && <strong>{it.label} </strong>}
          <Inline text={it.text}/>
          {it.sub && <ul>{it.sub.map((s, j) => <li key={j}><Inline text={s}/></li>)}</ul>}
        </li>
      ));
      return b.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case "table":
      return (
        <div className="table-wrap">
          <table>
            <thead><tr>{b.head.map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}><Inline text={c}/></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    case "flow":
      return (
        <div className="diagram" role="figure" aria-label={b.title}>
          <div className="diagram-h">{b.title}</div>
          {b.steps.map((s, i) => (
            <React.Fragment key={s.label}>
              {i > 0 && <div className="arrow" aria-hidden><ArrowDown size={18}/></div>}
              <div className="step"><b>{s.label}</b><span>{s.text}</span></div>
            </React.Fragment>
          ))}
        </div>
      );
    case "stack":
      return (
        <div className="diagram" role="figure" aria-label={b.title}>
          <div className="diagram-h">{b.title}</div>
          <div className="boundary">
            <div className="boxes">
              {b.top.map(t => (
                <div className="box" key={t.title}><b>{t.title}</b>{t.items.map(x => <div key={x}>– {x}</div>)}</div>
              ))}
            </div>
            <div className="arrow" aria-hidden><ArrowDown size={18}/></div>
            <div className="box base"><b>{b.base.title}</b>{b.base.items.map(x => <div key={x}>– {x}</div>)}</div>
          </div>
        </div>
      );
    case "address":
      return <div className="address">{b.lines.map(l => <div key={l}><Inline text={l}/></div>)}</div>;
  }
}

export function LegalPage({ doc }: { doc: LegalDoc }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.title;
    document.title = `${doc.shortTitle} — Final Pass Down`;
    // Public routes scroll inside their wrapper, not the window; start at the top.
    rootRef.current?.parentElement?.scrollTo({ top: 0 });
    // A link straight to a section (/terms#arbitration).
    const id = window.location.hash.slice(1);
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => { document.title = prev; };
  }, [doc]);

  const jump = (id: string, from?: HTMLElement) => {
    // On a phone the contents list is an open <details> above the text: fold
    // it first, then scroll on the next frame, so the target doesn't move
    // while we're scrolling to it.
    const details = from?.closest("details");
    if (details) details.open = false;
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    history.replaceState(null, "", `#${id}`);
  };

  const toc = (
    <nav className="toc" aria-label="On this page">
      <div className="toc-h">On this page</div>
      {doc.sections.map(s => <button key={s.id} translate="no" onClick={e => jump(s.id, e.currentTarget)}>{s.title}</button>)}
    </nav>
  );

  return (
    <div className="fpd-legal" ref={rootRef}>
      <style dangerouslySetInnerHTML={{ __html: CSS }}/>
      <header className="top">
        <Link to="/" aria-label="Final Pass Down home"><FpdLogo variant="inline" height={48}/></Link>
        <Link className="back" to="/"><ArrowLeft size={15}/> Back to Final Pass Down</Link>
      </header>

      <nav className="tabs" aria-label="Legal documents">
        {LEGAL_DOCS.map(d => (
          <Link key={d.slug} to={d.path} className={`tab${d.slug === doc.slug ? " on" : ""}`} aria-current={d.slug === doc.slug ? "page" : undefined}>
            {d.shortTitle}
          </Link>
        ))}
      </nav>

      <div className="hero">
        <div className="kicker"><FileText size={14}/> Legal · Final Pass Down, LLC</div>
        <h1 translate="no">{doc.title}</h1>
        <LegalLanguageNote style={{ marginTop: 10 }}/>
        <div className="meta" translate="no">{doc.meta.map(m => <span key={m}>{m}</span>)}</div>
      </div>

      <div className="grid">
        {toc}
        <article>
          <details className="toc-mobile"><summary>On this page</summary>{toc}</details>
          <div translate="no">{doc.intro?.map((b, i) => <Block key={i} b={b}/>)}</div>
          {doc.sections.map(s => (
            <section key={s.id} id={s.id} translate="no">
              <h2>{s.title}</h2>
              {s.blocks.map((b, i) => <Block key={i} b={b}/>)}
            </section>
          ))}

          <div className="more">
            <div className="more-h">Other Final Pass Down policies</div>
            <div className="more-links">
              {LEGAL_DOCS.filter(d => d.slug !== doc.slug).map(d => <Link key={d.slug} to={d.path} className="tab">{d.shortTitle}</Link>)}
            </div>
            <div className="actions">
              <button className="btn" onClick={() => window.print()}><Printer size={14}/> Print or save as PDF</button>
              <a className="btn" href="mailto:support@finalpassdown.com"><Mail size={14}/> support@finalpassdown.com</a>
            </div>
          </div>
        </article>
      </div>

      <footer className="foot">© {new Date().getFullYear()} Final Pass Down, LLC. All rights reserved.</footer>
    </div>
  );
}
