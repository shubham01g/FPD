/* Programs → Advertising (client 12-19, item 33), ported from Legacy
   Parenting's advertising portal. One place for:
     • the master switch, the default "Sponsored" label
     • campaigns: banner, link, dates, where it shows, on/off, results
     • advertisers
     • where banners can show, each place with its own switch
     • history (from the Audit Log)
   Banners are drawn by components/ads/AdBanner.tsx.
   Server: routes/adminAdvertising.ts. */
import React, { useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, ImagePlus, Loader2, Megaphone, MousePointerClick, Pencil, Percent, Plus, RefreshCw, Target, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { useAdminFetch } from "../../hooks/useAdminFetch";
import { useAdminMe } from "../../hooks/useAdminMe";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import { relativeTime } from "../../utils/formatDate";
import { AdBannerView } from "../ads/AdBanner";
import {
  AD_IMAGE_TYPES, adminAds, uploadAdImage,
  type AdImage, type AdminAdvertiser, type AdminAdvertising, type AdminCampaign, type AdPlacement, type AdvertiserInput,
  type AdvertiserStatus, type CampaignInput, type CampaignStatus,
} from "../../services/sponsorsApi";

const CARD: React.CSSProperties = { background: "#101728", border: "1px solid rgba(91,110,225,0.16)", borderRadius: 16 };
const FIELD: React.CSSProperties = { background: "#141B2E", border: "1px solid rgba(91,110,225,0.3)", borderRadius: 10, padding: "9px 12px", fontSize: 16, color: "#EFF2F9", width: "100%", colorScheme: "dark" };
const TEXT = "#EFF2F9", SOFT = "#BCC5DA", MUTED = "#8A9AB8", ACCENT = "#8FA0F0", POS = "#48BB78", WARN = "#F6AD55", NEG = "#FC8181";

const CAMPAIGN_STATUSES: CampaignStatus[] = ["draft", "scheduled", "active", "paused", "completed", "archived"];
const ADVERTISER_STATUSES: AdvertiserStatus[] = ["prospect", "active", "paused", "archived"];
const TABS = ["Campaigns", "Advertisers", "Where banners show", "History"] as const;
type Tab = (typeof TABS)[number];

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (n: number) => n.toLocaleString("en-US");
const count = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? "" : "s"}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const message = (err: unknown) => (err instanceof Error ? err.message : "Please try again.");

/** ISO time → what a datetime-local input shows (the browser's own time zone). */
function toLocalInput(iso: string) {
  const d = new Date(iso), two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Why a campaign is or isn't showing, in two words. */
function campaignState(k: AdminCampaign, data: AdminAdvertising): { label: string; color: string } {
  if (k.live) return { label: "Live", color: POS };
  if (k.status === "draft" || k.status === "paused" || k.status === "completed" || k.status === "archived") return { label: cap(k.status), color: k.status === "paused" ? WARN : MUTED };
  if (!k.enabled) return { label: "Switched off", color: MUTED };
  if (Date.parse(k.endsAt) <= Date.now()) return { label: "Ended", color: MUTED };
  if (Date.parse(k.startsAt) > Date.now()) return { label: `Starts ${day(k.startsAt)}`, color: ACCENT };
  if (!data.settings.enabled) return { label: "All ads are off", color: WARN };
  const owner = data.advertisers.find((a) => a.id === k.advertiserId);
  if (owner && (owner.status === "paused" || owner.status === "archived")) return { label: `Advertiser ${owner.status}`, color: WARN };
  return { label: "Its places are off", color: WARN };
}

// ── Small parts ──────────────────────────────────────────────────────────

function Switch({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      style={{ width: 46, height: 26, borderRadius: 99, border: "none", cursor: disabled ? "not-allowed" : "pointer", flexShrink: 0, position: "relative",
        background: on ? "linear-gradient(180deg,#7E6BD8,#5B6EE1)" : "rgba(255,255,255,0.12)", opacity: disabled ? 0.55 : 1 }}>
      <span style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "#fff", transition: "left .15s" }}/>
    </button>
  );
}

function Btn({ kind = "plain", busy, children, style, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "main" | "plain" | "danger"; busy?: boolean }) {
  const look: React.CSSProperties = kind === "main"
    ? { background: "linear-gradient(180deg,#7E6BD8,#5B6EE1)", color: "#fff", border: "1px solid transparent" }
    : kind === "danger"
      ? { background: "rgba(252,129,129,0.1)", color: NEG, border: "1px solid rgba(252,129,129,0.3)" }
      : { background: "rgba(255,255,255,0.04)", color: SOFT, border: "1px solid rgba(255,255,255,0.1)" };
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} className="inline-flex items-center justify-center gap-2"
      style={{ ...look, borderRadius: 10, padding: "9px 15px", fontSize: 14.5, fontWeight: 700, cursor: rest.disabled || busy ? "not-allowed" : "pointer", opacity: rest.disabled || busy ? 0.55 : 1, ...style }}>
      {busy && <Loader2 size={14} className="animate-spin"/>}{children}
    </button>
  );
}

function Chip({ label, color }: { label: string; color: string }) {
  return <span style={{ color, background: `${color}1F`, border: `1px solid ${color}44`, borderRadius: 99, padding: "3px 10px", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap" }}>{label}</span>;
}

function Stat({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div style={{ ...CARD, padding: "15px 17px" }}>
      <div className="flex items-center gap-2" style={{ color: MUTED, fontSize: 13.5, fontWeight: 600 }}>{icon}{label}</div>
      <div style={{ fontSize: 26, fontWeight: 750, color: TEXT, marginTop: 5, fontFamily: "var(--font-display)" }}>{value}</div>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 2 }}>{sub}</div>
    </div>
  );
}

/** A labelled field; `children` gets the id that ties the label to it. */
function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={id} style={{ display: "block", color: SOFT, fontSize: 14, fontWeight: 600, marginBottom: 5 }}>{label}</label>
      {children(id)}
      {hint && <div style={{ color: MUTED, fontSize: 13, marginTop: 4, lineHeight: 1.45 }}>{hint}</div>}
    </div>
  );
}

function Dialog({ title, onClose, width = 780, children }: { title: string; onClose: () => void; width?: number; children: React.ReactNode }) {
  useEscapeKey(true, onClose);
  // On the page body, so no panel around it can clip it.
  return createPortal(
    <div className="fixed inset-0 flex items-start sm:items-center justify-center p-3 sm:p-6" style={{ background: "rgba(3,6,14,0.78)", zIndex: 1000, fontFamily: "var(--font-body)" }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full flex flex-col" style={{ ...CARD, maxWidth: width, maxHeight: "calc(100dvh - 24px)" }}>
        <div className="flex items-center justify-between gap-3 px-5 py-4" style={{ borderBottom: "1px solid rgba(91,110,225,0.16)" }}>
          <div style={{ color: TEXT, fontSize: 18, fontWeight: 700, fontFamily: "var(--font-display)" }}>{title}</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", color: MUTED, cursor: "pointer", padding: 4 }}><X size={20}/></button>
        </div>
        {children}
      </div>
    </div>, document.body);
}

function ConfirmDialog({ title, body, action, onClose, onConfirm }: { title: string; body: string; action: string; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={title} onClose={onClose} width={460}>
      <div className="p-5">
        <p style={{ color: SOFT, fontSize: 15.5, lineHeight: 1.6 }}>{body}</p>
        <div className="flex justify-end gap-2 mt-5">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn kind="danger" busy={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>{action}</Btn>
        </div>
      </div>
    </Dialog>
  );
}

// ── The page ─────────────────────────────────────────────────────────────

export function Advertising() {
  const { can } = useAdminMe();
  const canEdit = can("advertising", "edit"), canDelete = can("advertising", "delete");
  const { data, loading, error, refetch } = useAdminFetch(() => adminAds.overview(), []);
  const [tab, setTab] = useState<Tab>("Campaigns");
  const [editing, setEditing] = useState<AdminCampaign | "new" | null>(null);
  const [advertiser, setAdvertiser] = useState<AdminAdvertiser | "new" | null>(null);

  if (!data) {
    return (
      <div className="p-6 md:p-8" style={{ color: MUTED, fontSize: 15.5 }}>
        {loading ? <><Loader2 size={16} className="animate-spin" style={{ display: "inline", marginRight: 8 }}/>Loading advertising…</> : (
          <div className="flex items-center gap-3 flex-wrap"><span style={{ color: NEG }}>{error ?? "Couldn't load advertising."}</span><Btn onClick={refetch}>Try again</Btn></div>
        )}
      </div>
    );
  }
  const m = data.metrics;
  const newCampaign = () => {
    if (data.advertisers.length) { setEditing("new"); return; }
    toast.info("Add the advertiser first", { description: "Every campaign belongs to an advertiser." });
    setTab("Advertisers");
    setAdvertiser("new");
  };

  return (
    <div className="p-4 md:p-8 space-y-5" style={{ maxWidth: 1240 }}>
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 style={{ color: TEXT, fontSize: 26, fontWeight: 750, fontFamily: "var(--font-display)" }}>Advertising</h1>
          <p style={{ color: MUTED, fontSize: 15, marginTop: 4, maxWidth: 640, lineHeight: 1.55 }}>
            Sponsor banners on the website, in the member app and in the Partner Portal.
          </p>
        </div>
        <div className="flex gap-2">
          {canEdit && <Btn kind="main" onClick={newCampaign}><Plus size={15}/>New campaign</Btn>}
          <Btn onClick={refetch} aria-label="Refresh" title="Refresh"><RefreshCw size={15}/></Btn>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <Stat icon={<Megaphone size={14}/>} label="Campaigns" value={num(m.campaigns)} sub="In total"/>
        <Stat icon={<Target size={14}/>} label="Live now" value={num(m.live)} sub="Showing somewhere"/>
        <Stat icon={<Eye size={14}/>} label="Views" value={num(m.impressions)} sub="On screen for 1 second"/>
        <Stat icon={<MousePointerClick size={14}/>} label="Clicks" value={num(m.clicks)} sub="Opened the link"/>
        <Stat icon={<Percent size={14}/>} label="Click rate" value={`${m.ctr.toFixed(2)}%`} sub="Clicks ÷ views"/>
        <Stat icon={<Users size={14}/>} label="Visitors reached" value={num(m.reach)} sub="Counted once per visit"/>
      </div>

      <SettingsCard data={data} canEdit={canEdit} onSaved={refetch}/>

      <div className="flex gap-2 flex-wrap" role="tablist" aria-label="Advertising">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            style={{ fontSize: 14.5, fontWeight: 700, padding: "8px 15px", borderRadius: 99, cursor: "pointer",
              background: tab === t ? "rgba(91,110,225,0.2)" : "rgba(255,255,255,0.04)", color: tab === t ? "#AEB9F5" : MUTED,
              border: `1px solid ${tab === t ? "rgba(91,110,225,0.5)" : "rgba(255,255,255,0.08)"}` }}>{t}</button>
        ))}
      </div>

      {tab === "Campaigns" && <Campaigns data={data} canEdit={canEdit} canDelete={canDelete} onEdit={setEditing} onNew={newCampaign} onChanged={refetch}/>}
      {tab === "Advertisers" && <Advertisers data={data} canEdit={canEdit} canDelete={canDelete} onEdit={setAdvertiser} onChanged={refetch}/>}
      {tab === "Where banners show" && <Places data={data} canEdit={canEdit} onChanged={refetch}/>}
      {tab === "History" && <History data={data}/>}

      {editing && <CampaignEditor data={data} campaign={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setTab("Campaigns"); refetch(); }}/>}
      {advertiser && <AdvertiserEditor advertiser={advertiser === "new" ? null : advertiser} onClose={() => setAdvertiser(null)} onSaved={() => { setAdvertiser(null); refetch(); }}/>}
    </div>
  );
}

// ── Master switch and default label ──────────────────────────────────────

function SettingsCard({ data, canEdit, onSaved }: { data: AdminAdvertising; canEdit: boolean; onSaved: () => void }) {
  const { enabled, defaultSponsorLabel } = data.settings;
  const [label, setLabel] = useState(defaultSponsorLabel);
  const [busy, setBusy] = useState(false);
  useEffect(() => setLabel(defaultSponsorLabel), [defaultSponsorLabel]);

  const save = async (change: { enabled?: boolean; defaultSponsorLabel?: string }, done: string) => {
    setBusy(true);
    try { await adminAds.saveSettings(change); toast.success(done); onSaved(); }
    catch (err) { toast.error("Not saved", { description: message(err) }); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid gap-5 md:grid-cols-2" style={{ ...CARD, padding: 18 }}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div style={{ color: TEXT, fontWeight: 700, fontSize: 15.5 }}>All advertising: {enabled ? "on" : "off"}</div>
          <div style={{ color: MUTED, fontSize: 14, lineHeight: 1.55, marginTop: 3 }}>Off hides every banner everywhere at once. Campaigns keep their own settings for when you switch it back on.</div>
        </div>
        <Switch on={enabled} disabled={!canEdit || busy} label="All advertising"
          onChange={(v) => void save({ enabled: v }, v ? "Advertising is on" : "Advertising is off: no banner shows anywhere")}/>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void save({ defaultSponsorLabel: label.trim() }, "Label saved"); }}>
        <Field label="Default label" hint="Shown above a banner that has no label of its own.">
          {(id) => (
            <div className="flex gap-2">
              <input id={id} value={label} maxLength={40} disabled={!canEdit} onChange={(e) => setLabel(e.target.value)} style={FIELD}/>
              {canEdit && <Btn type="submit" busy={busy} disabled={!label.trim() || label.trim() === defaultSponsorLabel}>Save</Btn>}
            </div>
          )}
        </Field>
      </form>
    </div>
  );
}

// ── Campaigns ────────────────────────────────────────────────────────────

const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-3 text-center" style={{ ...CARD, padding: "34px 20px", color: MUTED, fontSize: 15.5 }}>{children}</div>
);

function Campaigns({ data, canEdit, canDelete, onEdit, onNew, onChanged }: {
  data: AdminAdvertising; canEdit: boolean; canDelete: boolean; onEdit: (k: AdminCampaign) => void; onNew: () => void; onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AdminCampaign | null>(null);
  const placeName = (id: AdPlacement) => { const p = data.placements.find((x) => x.id === id); return p ? `${p.area}: ${p.label}` : id; };

  const flip = async (k: AdminCampaign, on: boolean) => {
    setBusy(k.id);
    try { await adminAds.switchCampaign(k.id, on); onChanged(); }
    catch (err) { toast.error("Not changed", { description: message(err) }); }
    finally { setBusy(null); }
  };

  if (!data.campaigns.length) {
    return <Empty><div>No campaigns yet. Banners show here once you add one.</div>{canEdit && <Btn kind="main" onClick={onNew}><Plus size={15}/>New campaign</Btn>}</Empty>;
  }
  return (
    <div className="space-y-3">
      {data.campaigns.map((k) => {
        const state = campaignState(k, data);
        return (
          <div key={k.id} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center" style={{ ...CARD, padding: 16 }}>
            <div className="flex gap-4 min-w-0">
              {(k.desktopImage ?? k.mobileImage) && <img src={(k.desktopImage ?? k.mobileImage)!.url} alt="" className="hidden sm:block shrink-0" style={{ width: 96, height: 72, objectFit: "cover", borderRadius: 10 }}/>}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span style={{ color: TEXT, fontWeight: 700, fontSize: 16, overflowWrap: "anywhere" }}>{k.name}</span>
                  <span data-i18n="ads"><Chip {...state}/></span>
                </div>
                <div style={{ color: SOFT, fontSize: 14.5, marginTop: 4, overflowWrap: "anywhere" }}>{k.advertiser} · {day(k.startsAt)} to {day(k.endsAt)}</div>
                <div title={k.placements.map(placeName).join("\n")} style={{ color: MUTED, fontSize: 14, marginTop: 3, overflowWrap: "anywhere" }}>
                  {k.placements.length === 1 ? placeName(k.placements[0]) : count(k.placements.length, "place")}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-x-5 gap-y-3 flex-wrap">
              {([["Views", num(k.impressions)], ["Clicks", num(k.clicks)], ["Click rate", `${k.ctr.toFixed(2)}%`]] as const).map(([label, value]) => (
                <div key={label} style={{ minWidth: 58 }}>
                  <div style={{ color: MUTED, fontSize: 13 }}>{label}</div>
                  <div style={{ color: TEXT, fontSize: 16, fontWeight: 700 }}>{value}</div>
                </div>
              ))}
              {k.impressionGoal && (
                <div style={{ minWidth: 90 }}>
                  <div style={{ color: MUTED, fontSize: 13 }}>Of {num(k.impressionGoal)} goal</div>
                  <div style={{ color: TEXT, fontSize: 16, fontWeight: 700 }}>{Math.min(100, Math.floor((k.impressions / k.impressionGoal) * 100))}%</div>
                </div>
              )}
              <div className="flex items-center gap-2">
                <Switch on={k.enabled} disabled={!canEdit || busy === k.id} label={`${k.name} on or off`} onChange={(v) => void flip(k, v)}/>
                {canEdit && <Btn onClick={() => onEdit(k)} aria-label={`Edit ${k.name}`} style={{ padding: 9 }}><Pencil size={15}/></Btn>}
                {canDelete && <Btn kind="danger" onClick={() => setRemoving(k)} aria-label={`Remove ${k.name}`} style={{ padding: 9 }}><Trash2 size={15}/></Btn>}
              </div>
            </div>
          </div>
        );
      })}
      {removing && (
        <ConfirmDialog title="Remove this campaign?" action="Remove" onClose={() => setRemoving(null)}
          body={`“${removing.name}” stops showing and leaves this list. This can't be undone. Its views and clicks stay in the totals.`}
          onConfirm={async () => {
            try { await adminAds.removeCampaign(removing.id); toast.success("Campaign removed"); setRemoving(null); onChanged(); }
            catch (err) { toast.error("Not removed", { description: message(err) }); }
          }}/>
      )}
    </div>
  );
}

interface Draft extends Omit<CampaignInput, "priority" | "rotationWeight" | "impressionGoal" | "contractValueCents" | "desktopImage" | "mobileImage"> {
  priority: string; rotationWeight: string; impressionGoal: string; contractValue: string; desktopImage: AdImage | null; mobileImage: AdImage | null;
}

function draftFrom(k: AdminCampaign | null, data: AdminAdvertising): Draft {
  const start = new Date(); start.setSeconds(0, 0);
  const end = new Date(start); end.setMonth(end.getMonth() + 1);
  if (!k) {
    return {
      name: "", advertiserId: data.advertisers[0]?.id ?? "", status: "active", enabled: true, startsAt: toLocalInput(start.toISOString()), endsAt: toLocalInput(end.toISOString()),
      placements: [], priority: "0", rotationWeight: "1", headline: "", description: "", callToAction: "Learn more", sponsorLabel: "", destinationUrl: "https://",
      altText: "", desktopImage: null, mobileImage: null, impressionGoal: "", contractValue: "",
    };
  }
  return {
    name: k.name, advertiserId: k.advertiserId, status: k.status, enabled: k.enabled, startsAt: toLocalInput(k.startsAt), endsAt: toLocalInput(k.endsAt),
    placements: k.placements, priority: String(k.priority), rotationWeight: String(k.rotationWeight), headline: k.headline, description: k.description,
    callToAction: k.callToAction, sponsorLabel: k.sponsorLabel, destinationUrl: k.destinationUrl, altText: k.altText, desktopImage: k.desktopImage, mobileImage: k.mobileImage,
    impressionGoal: k.impressionGoal === null ? "" : String(k.impressionGoal), contractValue: k.contractValueCents === null ? "" : (k.contractValueCents / 100).toFixed(2),
  };
}

const orNull = (v: string) => (v.trim() === "" ? null : Number(v));

function CampaignEditor({ data, campaign, onClose, onSaved }: { data: AdminAdvertising; campaign: AdminCampaign | null; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState<Draft>(() => draftFrom(campaign, data));
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }));
  const input = (key: "name" | "headline" | "description" | "callToAction" | "sponsorLabel" | "destinationUrl" | "altText" | "startsAt" | "endsAt" | "priority" | "rotationWeight" | "impressionGoal" | "contractValue") => ({
    value: d[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, e.target.value), style: FIELD,
  });
  const areas = [...new Set(data.placements.map((p) => p.area))];
  const togglePlaces = (ids: AdPlacement[], on: boolean) => set("placements", on ? [...new Set([...d.placements, ...ids])] : d.placements.filter((p) => !ids.includes(p)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!d.placements.length) { setProblem("Choose at least one place to show it."); return; }
    if (!d.startsAt || !d.endsAt) { setProblem("Pick a start and an end."); return; }
    const dollars = orNull(d.contractValue);
    setBusy(true); setProblem(null);
    try {
      await adminAds.saveCampaign(campaign?.id ?? null, {
        name: d.name, advertiserId: d.advertiserId, status: d.status, enabled: d.enabled, placements: d.placements, headline: d.headline, description: d.description,
        callToAction: d.callToAction, sponsorLabel: d.sponsorLabel, destinationUrl: d.destinationUrl, altText: d.altText,
        startsAt: new Date(d.startsAt).toISOString(), endsAt: new Date(d.endsAt).toISOString(),
        priority: orNull(d.priority) ?? 0, rotationWeight: orNull(d.rotationWeight) ?? 1, impressionGoal: orNull(d.impressionGoal),
        contractValueCents: dollars === null ? null : Math.round(dollars * 100),
        desktopImage: d.desktopImage?.key ?? null, mobileImage: d.mobileImage?.key ?? null,
      });
      toast.success(campaign ? "Campaign saved" : "Campaign added");
      onSaved();
    } catch (err) { setProblem(message(err)); } finally { setBusy(false); }
  };

  const image = (key: "desktopImage" | "mobileImage", label: string, hint: string) => (
    <ImageField label={label} hint={hint} value={d[key]} onChange={(v) => set(key, v)} onBusy={(on) => setUploading((n) => n + (on ? 1 : -1))}/>
  );

  return (
    <Dialog title={campaign ? "Edit campaign" : "New campaign"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col min-h-0">
        <div className="overflow-y-auto p-5 space-y-6">
          <div>
            <div className="flex items-center justify-between gap-3 mb-2">
              <span style={{ color: SOFT, fontSize: 14, fontWeight: 600 }}>Preview</span>
              <div className="flex gap-1">
                {([["Computer", false], ["Phone", true]] as const).map(([label, v]) => (
                  <button key={label} type="button" aria-pressed={phone === v} onClick={() => setPhone(v)}
                    style={{ fontSize: 13.5, fontWeight: 700, padding: "5px 12px", borderRadius: 99, cursor: "pointer", border: "1px solid rgba(255,255,255,0.08)",
                      background: phone === v ? "rgba(91,110,225,0.22)" : "transparent", color: phone === v ? "#AEB9F5" : MUTED }}>{label}</button>
                ))}
              </div>
            </div>
            <div style={{ background: "#070A12", borderRadius: 14, padding: 14 }}>
              <div style={{ maxWidth: phone ? 360 : undefined, margin: "0 auto" }}>
                <AdBannerView phone={phone} ad={{
                  advertiserName: data.advertisers.find((a) => a.id === d.advertiserId)?.name ?? "Advertiser", headline: d.headline || "Your headline", description: d.description,
                  callToAction: d.callToAction || "Learn more", sponsorLabel: d.sponsorLabel || data.settings.defaultSponsorLabel, altText: d.altText,
                  desktopImage: d.desktopImage?.url ?? null, mobileImage: d.mobileImage?.url ?? null,
                }}/>
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Campaign name" hint="Only admins see this.">{(id) => <input id={id} required maxLength={160} {...input("name")}/>}</Field>
            <Field label="Advertiser">{(id) => (
              <select id={id} value={d.advertiserId} onChange={(e) => set("advertiserId", e.target.value)} style={FIELD}>
                {data.advertisers.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>)}</Field>
            <Field label="Headline" wide>{(id) => <input id={id} required maxLength={120} {...input("headline")}/>}</Field>
            <Field label="Description" wide>{(id) => <textarea id={id} rows={2} maxLength={300} {...input("description")}/>}</Field>
            <Field label="Link" wide hint="The page that opens, in a new tab. It must start with https://">{(id) => <input id={id} required type="url" maxLength={2000} {...input("destinationUrl")}/>}</Field>
            <Field label="Button text">{(id) => <input id={id} maxLength={40} {...input("callToAction")}/>}</Field>
            <Field label="Label" hint={`Empty uses “${data.settings.defaultSponsorLabel}”.`}>{(id) => <input id={id} maxLength={40} {...input("sponsorLabel")}/>}</Field>
            {image("desktopImage", "Computer image", "About 700 × 420 fits best. PNG, JPEG or WebP, up to 5 MB. Without one, only the text shows.")}
            {image("mobileImage", "Phone image", "A tall one, about 400 × 800, fits best. Without one, phones show the middle of the computer image.")}
            <Field label="Image description" wide hint="Read aloud to people who can't see the image.">{(id) => <input id={id} required maxLength={250} {...input("altText")}/>}</Field>
          </div>

          <fieldset>
            <legend style={{ color: TEXT, fontSize: 15.5, fontWeight: 700, marginBottom: 8 }}>Where it shows</legend>
            <div className="space-y-4">
              {areas.map((area) => {
                const places = data.placements.filter((p) => p.area === area);
                const all = places.every((p) => d.placements.includes(p.id));
                return (
                  <div key={area}>
                    <div className="flex items-center justify-between gap-3 mb-1">
                      <span style={{ color: SOFT, fontSize: 14, fontWeight: 600 }}>{area}</span>
                      {places.length > 1 && <button type="button" onClick={() => togglePlaces(places.map((p) => p.id), !all)} style={{ background: "none", border: "none", color: ACCENT, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{all ? "Clear" : "Choose all"}</button>}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-x-4">
                      {places.map((p) => (
                        <label key={p.id} className="flex items-start gap-2.5 py-1.5" style={{ color: SOFT, fontSize: 14.5, lineHeight: 1.45, cursor: "pointer" }}>
                          <input type="checkbox" checked={d.placements.includes(p.id)} onChange={(e) => togglePlaces([p.id], e.target.checked)} style={{ width: 17, height: 17, marginTop: 2, accentColor: "#5B6EE1", flexShrink: 0 }}/>
                          <span>{p.label}{data.settings.placementsOff.includes(p.id) && <span style={{ color: WARN }}> (this place is switched off)</span>}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Starts" hint="In your own time zone.">{(id) => <input id={id} type="datetime-local" required {...input("startsAt")}/>}</Field>
            <Field label="Ends">{(id) => <input id={id} type="datetime-local" required {...input("endsAt")}/>}</Field>
            <Field label="Status" hint="Active and Scheduled show between the two dates. Every other status is hidden.">{(id) => (
              <select id={id} value={d.status} onChange={(e) => set("status", e.target.value as CampaignStatus)} style={FIELD}>
                {CAMPAIGN_STATUSES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}
              </select>)}</Field>
            <Field label="Share of turns" hint="1 to 20. When banners share a place, a 2 shows twice as often as a 1.">{(id) => <input id={id} type="number" min={1} max={20} step={1} {...input("rotationWeight")}/>}</Field>
            <Field label="Priority" hint="Only matters with more than 20 live banners in one place: the highest 20 take turns.">{(id) => <input id={id} type="number" min={-1000} max={1000} step={1} {...input("priority")}/>}</Field>
            <Field label="View goal (optional)" hint="Shows progress only. It doesn't stop the banner.">{(id) => <input id={id} type="number" min={1} max={1000000000} step={1} {...input("impressionGoal")}/>}</Field>
            <Field label="Contract value in dollars (optional)" hint="For your records. Nobody is charged.">{(id) => <input id={id} type="number" min={0} max={10000000} step={0.01} {...input("contractValue")}/>}</Field>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3 flex-wrap px-5 py-4" style={{ borderTop: "1px solid rgba(91,110,225,0.16)" }}>
          {problem && <span role="alert" style={{ color: NEG, fontSize: 14.5, marginRight: "auto" }}>{problem}</span>}
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn kind="main" type="submit" busy={busy} disabled={uploading > 0}>{uploading > 0 ? "Uploading image…" : campaign ? "Save" : "Add campaign"}</Btn>
        </div>
      </form>
    </Dialog>
  );
}

function ImageField({ label, hint, value, onChange, onBusy }: { label: string; hint: string; value: AdImage | null; onChange: (v: AdImage | null) => void; onBusy: (on: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); onBusy(true);
    try { onChange(await uploadAdImage(file)); }
    catch (err) { toast.error("Image not added", { description: message(err) }); }
    finally { setBusy(false); onBusy(false); }
  };
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="flex items-center gap-3">
          {value && <img src={value.url} alt="" style={{ width: 84, height: 60, objectFit: "cover", borderRadius: 9 }}/>}
          <label htmlFor={id} className="inline-flex items-center gap-2" style={{ ...FIELD, width: "auto", cursor: "pointer", fontSize: 14.5, color: SOFT, borderStyle: "dashed" }}>
            {busy ? <Loader2 size={15} className="animate-spin"/> : <ImagePlus size={15}/>}{busy ? "Uploading…" : value ? "Replace" : "Choose image"}
          </label>
          <input id={id} type="file" accept={AD_IMAGE_TYPES.join(",")} disabled={busy} className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }}/>
          {value && !busy && <button type="button" onClick={() => onChange(null)} style={{ background: "none", border: "none", color: NEG, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Remove</button>}
        </div>
      )}
    </Field>
  );
}

// ── Advertisers ──────────────────────────────────────────────────────────

function Advertisers({ data, canEdit, canDelete, onEdit, onChanged }: {
  data: AdminAdvertising; canEdit: boolean; canDelete: boolean; onEdit: (a: AdminAdvertiser | "new") => void; onChanged: () => void;
}) {
  const [removing, setRemoving] = useState<AdminAdvertiser | null>(null);
  const tone: Record<AdvertiserStatus, string> = { prospect: ACCENT, active: POS, paused: WARN, archived: MUTED };
  const add = canEdit && <Btn kind="main" onClick={() => onEdit("new")}><Plus size={15}/>Add advertiser</Btn>;
  if (!data.advertisers.length) return <Empty><div>No advertisers yet.</div>{add}</Empty>;
  return (
    <div className="space-y-3">
      <div className="flex justify-end">{add}</div>
      {data.advertisers.map((a) => (
        <div key={a.id} className="flex items-center justify-between gap-4 flex-wrap" style={{ ...CARD, padding: 16 }}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap"><span style={{ color: TEXT, fontWeight: 700, fontSize: 16, overflowWrap: "anywhere" }}>{a.name}</span><Chip label={cap(a.status)} color={tone[a.status]}/></div>
            <div style={{ color: MUTED, fontSize: 14.5, marginTop: 4, overflowWrap: "anywhere" }}>
              {[count(a.campaigns, "campaign"), a.contactName, a.contactEmail, a.website].filter(Boolean).join(" · ")}
            </div>
          </div>
          <div className="flex gap-2">
            {canEdit && <Btn onClick={() => onEdit(a)} aria-label={`Edit ${a.name}`} style={{ padding: 9 }}><Pencil size={15}/></Btn>}
            {canDelete && <Btn kind="danger" onClick={() => setRemoving(a)} aria-label={`Remove ${a.name}`} style={{ padding: 9 }}><Trash2 size={15}/></Btn>}
          </div>
        </div>
      ))}
      {removing && (
        <ConfirmDialog title="Remove this advertiser?" action="Remove" onClose={() => setRemoving(null)}
          body={`“${removing.name}” leaves this list. This can't be undone. Archive or remove its campaigns first.`}
          onConfirm={async () => {
            try { await adminAds.removeAdvertiser(removing.id); toast.success("Advertiser removed"); setRemoving(null); onChanged(); }
            catch (err) { toast.error("Not removed", { description: message(err) }); }
          }}/>
      )}
    </div>
  );
}

function AdvertiserEditor({ advertiser, onClose, onSaved }: { advertiser: AdminAdvertiser | null; onClose: () => void; onSaved: () => void }) {
  const [a, setA] = useState<AdvertiserInput>(() => advertiser
    ? { name: advertiser.name, status: advertiser.status, website: advertiser.website, contactName: advertiser.contactName, contactEmail: advertiser.contactEmail, notes: advertiser.notes }
    : { name: "", status: "active", website: "", contactName: "", contactEmail: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const input = (key: "name" | "website" | "contactName" | "contactEmail" | "notes") => ({
    value: a[key], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setA((p) => ({ ...p, [key]: e.target.value })), style: FIELD,
  });
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setProblem(null);
    try { await adminAds.saveAdvertiser(advertiser?.id ?? null, a); toast.success(advertiser ? "Advertiser saved" : "Advertiser added"); onSaved(); }
    catch (err) { setProblem(message(err)); } finally { setBusy(false); }
  };
  return (
    <Dialog title={advertiser ? "Edit advertiser" : "Add advertiser"} onClose={onClose} width={600}>
      <form onSubmit={save} className="flex flex-col min-h-0">
        <div className="overflow-y-auto p-5 grid gap-4 sm:grid-cols-2">
          <Field label="Name" hint="Shown on its banners.">{(id) => <input id={id} required maxLength={120} {...input("name")}/>}</Field>
          <Field label="Status" hint="Paused and Archived hide all of its banners.">{(id) => (
            <select id={id} value={a.status} onChange={(e) => setA((p) => ({ ...p, status: e.target.value as AdvertiserStatus }))} style={FIELD}>
              {ADVERTISER_STATUSES.map((s) => <option key={s} value={s}>{cap(s)}</option>)}
            </select>)}</Field>
          <Field label="Website (optional)" wide>{(id) => <input id={id} type="url" placeholder="https://" maxLength={500} {...input("website")}/>}</Field>
          <Field label="Contact name (optional)">{(id) => <input id={id} maxLength={120} {...input("contactName")}/>}</Field>
          <Field label="Contact email (optional)">{(id) => <input id={id} type="email" maxLength={254} {...input("contactEmail")}/>}</Field>
          <Field label="Notes (optional)" wide hint="Only admins see these.">{(id) => <textarea id={id} rows={3} maxLength={2000} {...input("notes")}/>}</Field>
        </div>
        <div className="flex items-center justify-end gap-3 flex-wrap px-5 py-4" style={{ borderTop: "1px solid rgba(91,110,225,0.16)" }}>
          {problem && <span role="alert" style={{ color: NEG, fontSize: 14.5, marginRight: "auto" }}>{problem}</span>}
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn kind="main" type="submit" busy={busy}>{advertiser ? "Save" : "Add advertiser"}</Btn>
        </div>
      </form>
    </Dialog>
  );
}

// ── Where banners show ───────────────────────────────────────────────────

function Places({ data, canEdit, onChanged }: { data: AdminAdvertising; canEdit: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const off = data.settings.placementsOff;
  const flip = async (id: AdPlacement, on: boolean) => {
    setBusy(true);
    try { await adminAds.saveSettings({ placementsOff: on ? off.filter((p) => p !== id) : [...off, id] }); onChanged(); }
    catch (err) { toast.error("Not changed", { description: message(err) }); }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {[...new Set(data.placements.map((p) => p.area))].map((area) => (
        <div key={area} style={{ ...CARD, padding: "14px 18px" }}>
          <div style={{ color: TEXT, fontWeight: 700, fontSize: 15.5, marginBottom: 4 }}>{area}</div>
          {data.placements.filter((p) => p.area === area).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-4 py-3" style={{ borderTop: "1px solid rgba(255,255,255,0.05)" }}>
              <div className="min-w-0">
                <div style={{ color: SOFT, fontSize: 15, fontWeight: 600 }}>{p.label}</div>
                <div style={{ color: MUTED, fontSize: 14, marginTop: 2 }}>{count(p.live, "live banner")} · {count(p.impressions, "view")} · {count(p.clicks, "click")}</div>
              </div>
              <Switch on={!off.includes(p.id)} disabled={!canEdit || busy} label={`${p.area}: ${p.label}`} onChange={(v) => void flip(p.id, v)}/>
            </div>
          ))}
        </div>
      ))}
      <p style={{ color: MUTED, fontSize: 14, lineHeight: 1.6 }}>
        Banners never show on sign-in, sign-up, checkout or legal pages, in the Secret Vault, on medical, money or legacy pages, in messages to loved ones, or in this admin portal.
      </p>
    </div>
  );
}

// ── History ──────────────────────────────────────────────────────────────

const EVENT_TEXT: Record<string, string> = {
  settings_changed: "Changed the settings", campaign_added: "Added the campaign", campaign_saved: "Edited the campaign", campaign_on: "Switched on the campaign",
  campaign_off: "Switched off the campaign", campaign_removed: "Removed the campaign", advertiser_added: "Added the advertiser",
  advertiser_saved: "Edited the advertiser", advertiser_removed: "Removed the advertiser",
};

function History({ data }: { data: AdminAdvertising }) {
  if (!data.history.length) return <Empty>No changes yet.</Empty>;
  return (
    <div style={{ ...CARD, padding: "6px 18px" }}>
      {data.history.map((h, i) => (
        <div key={h.id} className="py-3" style={{ borderTop: i ? "1px solid rgba(255,255,255,0.05)" : undefined }}>
          <div style={{ color: SOFT, fontSize: 15, overflowWrap: "anywhere" }}>
            {EVENT_TEXT[h.meta.event] ?? h.meta.event}{h.meta.name && <> <b style={{ color: TEXT }}>{h.meta.name}</b></>}
            {h.meta.changed && h.meta.changed.length > 0 && <span style={{ color: MUTED }}>: {h.meta.changed.join(", ")}</span>}
          </div>
          <div style={{ color: MUTED, fontSize: 13.5, marginTop: 2, overflowWrap: "anywhere" }}>{h.by ?? "Unknown admin"} · {relativeTime(h.at)}</div>
        </div>
      ))}
      {data.history.length >= 50 && <div className="py-3" style={{ color: MUTED, fontSize: 13.5 }}>The last 50 changes. Older ones are in the Audit Log.</div>}
    </div>
  );
}
