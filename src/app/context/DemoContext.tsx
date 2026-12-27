import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { BILLING_CHANGED, notifyBillingChanged } from "../services/billing";
import { quotaReasonFromError, showQuotaRefusal } from "../utils/storageQuota";
import { useAuth } from "./AuthContext";
import {
  db, supabase, tables, type DBUser, type DBDocument, type DBContact, type DBIdVerification,
  type DBFinalWish, type DBAllergy, type DBMedication, type DBReminder, type DBMemory, type DBOccasion,
  type DBFuneralPlan, type DBEmergencyInfo, type DBVaultFolder, type ContactVerificationInput,
} from "../services/supabase";

/* ─── Types ─────────────────────────────────────────────────────── */
export interface Doc {
  id: string; name: string; category: string; size: number; sizeUnit: "MB"|"GB";
  uploaded: string; type: string; status: "verified"|"pending"|"rejected"; encrypted: boolean;
  /* Raw upload timestamp (ISO). `uploaded` is display text; this is what
     usage-over-time is derived from — see utils/storageBreakdown.ts. */
  uploadedAt: string;
  /* Storage path in the private vault-documents bucket. Needed to actually
     preview/download the file — see rowToDoc. */
  filePath: string;
  /* Which sub-folder (set of documents) inside its folder, by name. */
  subCategory?: string;
  /* Set when the doc lives in a user-created folder (category "custom"). */
  folderId?: string;
  /* The file belongs to a record elsewhere (an attachment on a warranty,
     pet, trip...) and this row only files it in the cabinet too. Deleting
     the row must not delete the file the record still points at. */
  linked?: boolean;
  /* Which section it came from, for linked docs ("Warranties"). */
  sourceSection?: string;
}
/* A user-created folder or sub-folder — see DBVaultFolder. */
export interface VaultFolder {
  id: string; name: string; description: string;
  parentId: string | null; parentCategory: string | null;
  color: string; createdAt: string;
}
export interface Contact {
  id: string; type: "legacy"|"guardian"|"emergency"|"pet_emergency";
  name: string; relationship: string; email: string; phone: string;
  verificationStatus: "verified"|"pending"|"not_sent"|"rejected"|"declined"|"expired"; accessLevel?: string;
  /** Invitation answer: accepted (with the ID-check deadline), declined, or cancelled (expired). */
  acceptedAt?: string | null; declinedAt?: string | null; identityDueAt?: string | null; expiredAt?: string | null; notes?: string; avatar: string; photo?: string;
  allowedFolderIds?: string[];
  idVerificationStatus?: "pending"|"approved"|"rejected" | null;
  idRejectionReason?: string | null;
  /** 1 = primary, 2 = secondary … within the contacts of one type. */
  priority?: number | null;
}
export interface FinalWish {
  id: string; category: string; item: string; recipient: string; notes: string;
}
export interface Allergy {
  id: string; allergen: string; severity: "severe"|"moderate"|"mild"; reaction: string; type: string; diagnosed: string;
  documentUrls?: string[];
}
export interface Medication {
  id: string; name: string; dose: string; frequency: string; condition: string; prescriber: string; pharmacy: string; refillDate: string;
  documentUrls?: string[];
}
export interface Reminder {
  id: string; title: string; dueDate: string; frequency: string; category: string; status: "upcoming"|"due_soon"|"overdue"|"completed"; notes: string;
}
export interface Memory {
  id: string; title: string; date: string;
  type: "photo"|"video"|"note"|"audio"|"message"|"keepsake"|"goal"|"award";
  description: string; tags: string[];
  recipient?: string; mediaUrl?: string; achieved?: boolean; issuer?: string; childName?: string;
  /* Goals only (migration 044) */
  goalStatus?: GoalStatus; startDate?: string; targetDate?: string; steps?: GoalStep[];
  /** Stored document paths (award certificates…), migration 054 */
  documents?: string[];
}
export type GoalStatus = "soon" | "in_progress" | "achieved";
export interface GoalStep { text: string; done: boolean; }
export interface Occasion {
  id: string; name: string; date: string; type: "birthday"|"anniversary"|"holiday"; recipient: string; notes: string; recurring: boolean;
}
export interface FuneralPlan {
  serviceType: string; location: string; preferredDate: string; budget: string; prearranged: boolean;
  music: string[]; readings: string[]; flowers: string; reception: string; obituaryDraft: string; specialRequests: string;
  /* Personal questions (migration 032) */
  disposition: "" | "burial" | "cremation"; religiousBeliefs: string; proposedBurialSite: string;
  prearrangedBurialSite: string; ashesWishes: string; burialCoveredByInsurance: boolean | null;
  attireForMe: string; itemsToTake: string; attireForAttendees: string; pallbearers: string[];
  finalPrayerOrSpeech: string; celebrationLocation: string; finalWords: string;
  gravestoneInscription: string; lifeRegrets: string;
}
export interface EmergencyInfo {
  bloodType: string; height: string; weight: string; primaryLanguage: string; codeStatus: string;
  dnr: boolean; organDonor: boolean; advanceDirective: boolean;
  conditions: string[];
  primaryDoctor: { name: string; specialty: string; phone: string; address: string };
  hospital: { name: string; phone: string };
  pharmacy: { name: string; phone: string };
  insurance: { carrier: string; policyNum: string; groupNum: string; memberId: string };
  /* Lifestyle + implants (migration 044) */
  alcoholUse: string; tobaccoUse: string; implantsProsthetics: string;
}
export interface Notification {
  id: string; title: string; message: string; type: "info"|"warning"|"success"|"error"; time: string; read: boolean;
}
export interface UserProfile {
  name: string; email: string; phone: string;
  /** "none" until the account buys a plan (migration 059; there is no free plan). */
  plan: "none"|"starter"|"foundation"|"family_archive"|"legacy_pro"|"legacy_vault";
  storageUsed: number; storageLimit: number; avatar: string;
  /* Profile photo (users.avatar_url): a record-photos storage path, "" if none. */
  photoUrl: string;
  /* Set once an admin marks the account holder deceased (migration 027);
     the portal is frozen from then on. */
  deceasedAt: string | null;
  /** Suspended by an admin (Master Admin → Users). Stored as plan_status "paused". */
  suspended: boolean;
  /** Set by billing: past_due while a failed renewal is retried, cancelled
   *  once a paid plan has ended (the portal then offers Reactivate). */
  planStatus: "active" | "paused" | "cancelled" | "past_due";
  /* Demographics (migration 020) — feed the admin Analytics tab. Blank for
     any account that hasn't filled them in; editable in Account Settings. */
  gender: string; birthdate: string; country: string; referralSource: string;
  /* Optional (migration 20261203140001): Analytics › Top States / Cities / Relationship. */
  state: string; city: string; relationshipStatus: string;
}

/* Fallback only; the real allowances are read from subscription_plans. */
const PLAN_STORAGE_GB: Record<UserProfile["plan"], number> = {
  none: 0, starter: 1, foundation: 50, family_archive: 250, legacy_pro: 500, legacy_vault: 1024,
};

const EMPTY_USER: UserProfile = {
  name: "", email: "", phone: "", plan: "foundation", storageUsed: 0, storageLimit: 50, avatar: "", photoUrl: "",
  deceasedAt: null, suspended: false, planStatus: "active",
  gender: "", birthdate: "", country: "", referralSource: "",
  state: "", city: "", relationshipStatus: "",
};

const EMPTY_FUNERAL_PLAN: FuneralPlan = {
  serviceType: "", location: "", preferredDate: "", budget: "", prearranged: false,
  music: [], readings: [], flowers: "", reception: "", obituaryDraft: "", specialRequests: "",
  disposition: "", religiousBeliefs: "", proposedBurialSite: "", prearrangedBurialSite: "", ashesWishes: "",
  burialCoveredByInsurance: null, attireForMe: "", itemsToTake: "", attireForAttendees: "", pallbearers: [],
  finalPrayerOrSpeech: "", celebrationLocation: "", finalWords: "", gravestoneInscription: "", lifeRegrets: "",
};

const EMPTY_EMERGENCY_INFO: EmergencyInfo = {
  bloodType: "", height: "", weight: "", primaryLanguage: "", codeStatus: "",
  dnr: false, organDonor: false, advanceDirective: false, conditions: [],
  primaryDoctor: { name: "", specialty: "", phone: "", address: "" },
  hospital: { name: "", phone: "" },
  pharmacy: { name: "", phone: "" },
  insurance: { carrier: "", policyNum: "", groupNum: "", memberId: "" },
  alcoholUse: "", tobaccoUse: "", implantsProsthetics: "",
};

/* ─── Mappers: DB rows (canonical) <-> frontend shapes ─────────────── */
function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase() ?? "").join("") || "?";
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min${mins===1?"":"s"} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs===1?"":"s"} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} day${days===1?"":"s"} ago`;
  return formatDate(iso);
}

/* Bytes a document counts for (from its rounded display size). */
function docBytes(d: Doc): number {
  return d.size * (d.sizeUnit === "GB" ? 1024 ** 3 : 1024 ** 2);
}

function rowToDoc(row: DBDocument): Doc {
  const mb = row.file_size_bytes / (1024 * 1024);
  const useGb = mb >= 1024;
  return {
    id: row.id, name: row.name, category: row.category,
    size: Number((useGb ? mb / 1024 : mb).toFixed(1)), sizeUnit: useGb ? "GB" : "MB",
    uploaded: formatDate(row.uploaded_at), uploadedAt: row.uploaded_at, type: row.file_type,
    status: row.status, encrypted: row.is_encrypted, filePath: row.file_path,
    subCategory: row.sub_category ?? undefined, folderId: row.folder_id ?? undefined,
    linked: Boolean((row.metadata as Record<string, unknown> | null)?.linked),
    sourceSection: ((row.metadata as Record<string, unknown> | null)?.source_section as string | undefined) ?? undefined,
  };
}

function rowToFolder(row: DBVaultFolder): VaultFolder {
  return {
    id: row.id, name: row.name, description: row.description ?? "",
    parentId: row.parent_id ?? null, parentCategory: row.parent_category ?? null,
    color: row.color ?? "#5B6EE1", createdAt: row.created_at,
  };
}

function rowToContact(row: DBContact, latestIdv?: DBIdVerification): Contact {
  return {
    id: row.id, type: row.contact_type, name: row.full_name, relationship: row.relationship,
    email: row.email, phone: row.phone ?? "", verificationStatus: row.verification_status,
    accessLevel: row.access_level, notes: row.notes, avatar: initials(row.full_name),
    photo: row.photo_url ?? undefined,
    allowedFolderIds: row.allowed_folder_ids ?? [],
    idVerificationStatus: latestIdv?.status ?? null,
    idRejectionReason: latestIdv?.rejection_reason ?? null,
    acceptedAt: row.accepted_at ?? null, declinedAt: row.declined_at ?? null,
    identityDueAt: row.identity_due_at ?? null, expiredAt: row.expired_at ?? null,
    priority: row.priority ?? null,
  };
}

/** Primary first. A contact without a number (older rows) goes last. */
const byPriority = (a: Contact, b: Contact) => (a.priority ?? 1e9) - (b.priority ?? 1e9);

interface DBNotificationRow { id: string; title: string; message: string; type: Notification["type"]; read: boolean; created_at: string; }

const rowToWish = (r: DBFinalWish): FinalWish => ({ id: r.id, category: r.category, item: r.item, recipient: r.recipient ?? "", notes: r.notes ?? "" });
const rowToAllergy = (r: DBAllergy): Allergy => ({ id: r.id, allergen: r.allergen, severity: r.severity, reaction: r.reaction ?? "", type: r.type ?? "", diagnosed: r.diagnosed ?? "", documentUrls: r.document_urls ?? [] });
const rowToMed = (r: DBMedication): Medication => ({ id: r.id, name: r.name, dose: r.dose ?? "", frequency: r.frequency ?? "", condition: r.condition ?? "", prescriber: r.prescriber ?? "", pharmacy: r.pharmacy ?? "", refillDate: r.refill_date ?? "", documentUrls: r.document_urls ?? [] });
const rowToReminder = (r: DBReminder): Reminder => ({ id: r.id, title: r.title, dueDate: r.due_date ?? "", frequency: r.frequency ?? "", category: r.category ?? "", status: r.status, notes: r.notes ?? "" });
const rowToMemory = (r: DBMemory): Memory => ({
  id: r.id, title: r.title, date: r.memory_date ?? "", type: r.type, description: r.description ?? "", tags: r.tags ?? [],
  recipient: r.recipient ?? undefined, mediaUrl: r.media_url ?? undefined, achieved: r.achieved ?? undefined,
  issuer: r.issuer ?? undefined, childName: r.child_name ?? undefined,
  goalStatus: r.goal_status ?? undefined, startDate: r.start_date ?? undefined, targetDate: r.target_date ?? undefined,
  steps: r.steps ?? undefined,
  documents: r.document_urls ?? [],
});
/* start_date/target_date are DATE columns, so a cleared field must go as
   null rather than "" (which Postgres rejects); undefined leaves it alone. */
const dateOrNull = (v: string | undefined) => v === undefined ? undefined : (v || null);
const rowToOccasion = (r: DBOccasion): Occasion => ({ id: r.id, name: r.name, date: r.occasion_date ?? "", type: r.type, recipient: r.recipient ?? "", notes: r.notes ?? "", recurring: r.recurring });
const rowToNotif = (r: DBNotificationRow): Notification => ({ id: r.id, title: r.title, message: r.message, type: r.type, time: timeAgo(r.created_at), read: r.read });
const rowToFuneralPlan = (r: DBFuneralPlan): FuneralPlan => ({
  serviceType: r.service_type ?? "", location: r.location ?? "", preferredDate: r.preferred_date ?? "",
  budget: r.budget != null ? String(r.budget) : "", prearranged: r.prearranged,
  music: r.music ?? [], readings: r.readings ?? [], flowers: r.flowers ?? "", reception: r.reception ?? "",
  obituaryDraft: r.obituary_draft ?? "", specialRequests: r.special_requests ?? "",
  disposition: r.disposition ?? "", religiousBeliefs: r.religious_beliefs ?? "", proposedBurialSite: r.proposed_burial_site ?? "",
  prearrangedBurialSite: r.prearranged_burial_site ?? "", ashesWishes: r.ashes_wishes ?? "",
  burialCoveredByInsurance: r.burial_covered_by_insurance ?? null, attireForMe: r.attire_for_me ?? "",
  itemsToTake: r.items_to_take ?? "", attireForAttendees: r.attire_for_attendees ?? "", pallbearers: r.pallbearers ?? [],
  finalPrayerOrSpeech: r.final_prayer_or_speech ?? "", celebrationLocation: r.celebration_location ?? "",
  finalWords: r.final_words ?? "", gravestoneInscription: r.gravestone_inscription ?? "", lifeRegrets: r.life_regrets ?? "",
});
const rowToEmergencyInfo = (r: DBEmergencyInfo): EmergencyInfo => ({
  bloodType: r.blood_type ?? "", height: r.height ?? "", weight: r.weight ?? "", primaryLanguage: r.primary_language ?? "",
  codeStatus: r.code_status ?? "", dnr: r.dnr, organDonor: r.organ_donor, advanceDirective: r.advance_directive,
  conditions: r.conditions ?? [],
  primaryDoctor: { name: r.primary_doctor_name ?? "", specialty: r.primary_doctor_specialty ?? "", phone: r.primary_doctor_phone ?? "", address: r.primary_doctor_address ?? "" },
  hospital: { name: r.hospital_name ?? "", phone: r.hospital_phone ?? "" },
  pharmacy: { name: r.pharmacy_name ?? "", phone: r.pharmacy_phone ?? "" },
  insurance: { carrier: r.insurance_carrier ?? "", policyNum: r.insurance_policy_number ?? "", groupNum: r.insurance_group_number ?? "", memberId: r.insurance_member_id ?? "" },
  alcoholUse: r.alcohol_use ?? "", tobaccoUse: r.tobacco_use ?? "", implantsProsthetics: r.implants_prosthetics ?? "",
});

/* ─── Context ───────────────────────────────────────────────────── */
interface DemoCtx {
  user: UserProfile;
  /* Set when the account's data could not be loaded. Screens would otherwise
     show an empty account (and a "Foundation" plan) as if nothing was saved. */
  loadError: string | null;
  retryLoad: () => void;
  continuationFeePaid: boolean;
  setContinuationFeePaid: (paid: boolean) => void;
  /* True once Final Pass Down has marked the account holder deceased
     (users.deceased_at, set by an admin from a reviewed Legacy Claim). */
  deathVerified: boolean;
  docs: Doc[];
  folders: VaultFolder[];
  contacts: Contact[];
  wishes: FinalWish[];
  allergies: Allergy[];
  medications: Medication[];
  reminders: Reminder[];
  memories: Memory[];
  occasions: Occasion[];
  notifications: Notification[];
  funeralPlan: FuneralPlan;
  emergencyInfo: EmergencyInfo;
  updateUser: (data: Partial<UserProfile>) => Promise<void>;
  /** Re-reads the account's plan and billing status (after a purchase, a
   *  plan change or a cancellation). Plans only change through billing. */
  refreshUser: () => Promise<void>;
  /** Resolves true once the document is stored, false if it was refused. */
  addDoc: (doc: Omit<Doc,"id"|"uploaded"|"uploadedAt"|"filePath">, file?: File) => Promise<boolean>;
  deleteDoc: (id: string) => Promise<void>;
  /** Files an already-uploaded attachment (a vault-documents path) in the
   *  File Cabinet as well. Used by AttachDocumentField's auto-sync. */
  linkStoredDoc: (o: { path: string; name: string; sizeBytes: number; fileType: string; category: string; sourceSection: string }) => Promise<void>;
  addFolder: (f: { name: string; description?: string; parentId?: string | null; parentCategory?: string | null; color?: string }) => Promise<VaultFolder | null>;
  renameFolder: (id: string, name: string) => Promise<void>;
  /** Refuses (resolves false) while any document is still filed in the folder or its sub-folders. */
  deleteFolder: (id: string) => Promise<boolean>;
  /* One-shot handoff so another page can open the File
     Cabinet straight onto a folder. The cabinet consumes and clears it. */
  pendingFolderId: string | null;
  setPendingFolderId: (id: string | null) => void;
  addContact: (c: Omit<Contact,"id">, opts?: { invite?: boolean; verification?: ContactVerificationInput }) => Promise<boolean>;
  saveContactVerification: (id: string, v: ContactVerificationInput) => Promise<boolean>;
  removeContact: (id: string) => Promise<void>;
  updateContact: (id: string, updates: Partial<Omit<Contact,"id">>) => Promise<boolean>;
  sendVerificationInvite: (id: string) => Promise<void>;
  updateGuardianFolders: (id: string, folderIds: string[]) => Promise<void>;
  /** Saves a new order for one type's contacts: the first id becomes primary. */
  reorderContacts: (orderedIds: string[]) => Promise<boolean>;
  addWish: (w: Omit<FinalWish,"id">) => Promise<boolean>;
  updateWish: (id: string, w: Omit<FinalWish,"id">) => Promise<boolean>;
  removeWish: (id: string) => Promise<void>;
  addAllergy: (a: Omit<Allergy,"id">) => Promise<boolean>;
  removeAllergy: (id: string) => Promise<void>;
  updateAllergy: (id: string, a: Omit<Allergy,"id">) => Promise<boolean>;
  addMedication: (m: Omit<Medication,"id">) => Promise<boolean>;
  removeMedication: (id: string) => Promise<void>;
  updateMedication: (id: string, m: Omit<Medication,"id">) => Promise<boolean>;
  addReminder: (r: Omit<Reminder,"id">) => Promise<boolean>;
  completeReminder: (id: string) => Promise<void>;
  removeReminder: (id: string) => Promise<void>;
  addMemory: (m: Omit<Memory,"id">) => Promise<boolean>;
  updateMemory: (id: string, m: Partial<Omit<Memory,"id">>) => Promise<boolean>;
  removeMemory: (id: string) => Promise<void>;
  addOccasion: (o: Omit<Occasion,"id">) => Promise<boolean>;
  updateOccasion: (id: string, o: Omit<Occasion,"id">) => Promise<boolean>;
  removeOccasion: (id: string) => Promise<void>;
  updateReminder: (id: string, r: Omit<Reminder,"id">) => Promise<boolean>;
  saveFuneralPlan: (data: FuneralPlan) => Promise<boolean>;
  saveEmergencyInfo: (data: EmergencyInfo) => Promise<boolean>;
  markNotifRead: (id: string) => void;
  markAllRead: () => void;
  unreadCount: number;
}

const DemoContext = createContext<DemoCtx | null>(null);

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const { authUser } = useAuth();
  const uid = authUser?.id ?? null;

  const [user, setUser] = useState<UserProfile>(EMPTY_USER);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [folders, setFolders] = useState<VaultFolder[]>([]);
  const [pendingFolderId, setPendingFolderId] = useState<string | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [wishes, setWishes] = useState<FinalWish[]>([]);
  const [allergies, setAllergies] = useState<Allergy[]>([]);
  const [medications, setMeds] = useState<Medication[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [occasions, setOccasions] = useState<Occasion[]>([]);
  const [notifications, setNotifs] = useState<Notification[]>([]);
  const [funeralPlan, setFuneralPlan] = useState<FuneralPlan>(EMPTY_FUNERAL_PLAN);
  const [emergencyInfo, setEmergencyInfo] = useState<EmergencyInfo>(EMPTY_EMERGENCY_INFO);
  const [continuationFeePaid, setContinuationFeePaid] = useState(false);
  /* Storage allowance per plan, from subscription_plans. */
  const planGb = useRef<Record<string, number>>({ ...PLAN_STORAGE_GB });

  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadKey, setLoadKey] = useState(0);
  const retryLoad = useCallback(() => setLoadKey(k => k + 1), []);

  /* Load everything for the signed-in user, and keep notifications live. */
  useEffect(() => {
    if (!uid) {
      setUser(EMPTY_USER); setDocs([]); setFolders([]); setContacts([]); setWishes([]); setAllergies([]);
      setMeds([]); setReminders([]); setMemories([]); setOccasions([]); setNotifs([]);
      setFuneralPlan(EMPTY_FUNERAL_PLAN); setEmergencyInfo(EMPTY_EMERGENCY_INFO);
      return;
    }

    let cancelled = false;
    (async () => {
      const [
        userRes, docsRes, contactsRes, idvRes, wishesRes, allergiesRes,
        medsRes, remindersRes, memoriesRes, occasionsRes, notifsRes,
        feeRes, funeralPlanRes, emergencyInfoRes, foldersRes, plansRes,
      ] = await Promise.all([
        db.getUser(uid),
        db.listDocuments(uid),
        db.listContacts(uid),
        db.listIdVerificationsForOwner(uid),
        db.listFinalWishes(uid),
        db.listAllergies(uid),
        db.listMedications(uid),
        db.listReminders(uid),
        db.listMemories(uid),
        db.listOccasions(uid),
        db.listNotifications(uid),
        db.getContinuationFee(uid),
        db.getFuneralPlan(uid),
        db.getEmergencyInfo(uid),
        tables.vaultFolders.list(uid),
        supabase.from("subscription_plans").select("id, storage_gb"),
      ]);
      if (cancelled) return;
      // Any part that failed is reported once, instead of rendering as empty.
      const failed = [
        ["your profile", userRes], ["documents", docsRes], ["contacts", contactsRes], ["ID checks", idvRes],
        ["final wishes", wishesRes], ["allergies", allergiesRes], ["medications", medsRes], ["reminders", remindersRes],
        ["memories", memoriesRes], ["occasions", occasionsRes], ["notifications", notifsRes], ["the Legacy fee", feeRes],
        ["funeral plan", funeralPlanRes], ["emergency info", emergencyInfoRes], ["folders", foldersRes],
      ].filter(([, r]) => (r as { error?: unknown }).error).map(([label]) => label as string);
      if (!userRes.data && !userRes.error) failed.unshift("your profile");
      setLoadError(failed.length ? `Some of your account couldn't be loaded (${[...new Set(failed)].join(", ")}). What you see may be incomplete — nothing has been deleted.` : null);
      for (const p of (plansRes.data ?? []) as { id: string; storage_gb: number }[]) planGb.current[p.id] = p.storage_gb;

      if (userRes.data) {
        const used = (docsRes.data ?? []).reduce((sum, d) => sum + d.file_size_bytes, 0) / (1024 ** 3);
        setUser({
          name: userRes.data.full_name, email: userRes.data.email, phone: userRes.data.phone ?? "",
          plan: userRes.data.plan, storageUsed: used, storageLimit: planGb.current[userRes.data.plan] ?? PLAN_STORAGE_GB[userRes.data.plan],
          avatar: initials(userRes.data.full_name),
          photoUrl: userRes.data.avatar_url ?? "",
          deceasedAt: userRes.data.deceased_at ?? null,
          suspended: userRes.data.plan_status === "paused",
          planStatus: userRes.data.plan_status,
          gender: userRes.data.gender ?? "", birthdate: userRes.data.birthdate ?? "",
          country: userRes.data.country ?? "", referralSource: userRes.data.referral_source ?? "",
          state: userRes.data.state ?? "", city: userRes.data.city ?? "", relationshipStatus: userRes.data.relationship_status ?? "",
        });
      }
      setDocs((docsRes.data ?? []).map(rowToDoc));
      // Oldest first so folders keep the order they were created in.
      setFolders((foldersRes.data ?? []).map(rowToFolder).reverse());
      // idvRes is ordered submitted_at desc, so the first match per contact_id is the latest.
      const latestIdvByContact = new Map<string, DBIdVerification>();
      for (const v of idvRes.data ?? []) if (!latestIdvByContact.has(v.contact_id)) latestIdvByContact.set(v.contact_id, v);
      setContacts((contactsRes.data ?? []).map(row => rowToContact(row, latestIdvByContact.get(row.id))));
      setWishes((wishesRes.data ?? []).map(rowToWish));
      setAllergies((allergiesRes.data ?? []).map(rowToAllergy));
      setMeds((medsRes.data ?? []).map(rowToMed));
      setReminders((remindersRes.data ?? []).map(rowToReminder));
      setMemories((memoriesRes.data ?? []).map(rowToMemory));
      setOccasions((occasionsRes.data ?? []).map(rowToOccasion));
      setNotifs(((notifsRes.data ?? []) as DBNotificationRow[]).map(rowToNotif));
      setContinuationFeePaid(!!feeRes.data);
      setFuneralPlan(funeralPlanRes.data ? rowToFuneralPlan(funeralPlanRes.data) : EMPTY_FUNERAL_PLAN);
      setEmergencyInfo(emergencyInfoRes.data ? rowToEmergencyInfo(emergencyInfoRes.data) : EMPTY_EMERGENCY_INFO);
    })();

    const channel = db.subscribeToNotifications(uid, () => {
      db.listNotifications(uid).then(res => {
        if (!cancelled) setNotifs(((res.data ?? []) as DBNotificationRow[]).map(rowToNotif));
      });
    });

    return () => { cancelled = true; supabase.removeChannel(channel); };
  }, [uid, loadKey]);

  /* There is deliberately no way to "submit a record of passing" from the
     owner's own session. It used to accept any file name locally and toast
     "confirmation of passing verified". The real path: an admin marks the
     account deceased, the Legacy Contact uploads the record through the
     emailed claim link (/legacy-claim/:token), and an admin reviews it. */

  /* User */
  const updateUser = useCallback(async (data: Partial<UserProfile>) => {
    if (!uid) return;
    const tid = toast.loading("Saving profile...");
    /* Only the fields passed are written, so saving just the photo can't
       blank the demographics. Email is never written here: it is the
       sign-in address and changes only through requestEmailChange. */
    const row: Partial<DBUser> = {};
    if (data.name !== undefined) row.full_name = data.name;
    if (data.phone !== undefined) row.phone = data.phone;
    if (data.gender !== undefined) row.gender = (data.gender as DBUser["gender"]) || null;
    if (data.birthdate !== undefined) row.birthdate = data.birthdate || null;
    if (data.country !== undefined) row.country = data.country || null;
    if (data.referralSource !== undefined) row.referral_source = data.referralSource || null;
    if (data.state !== undefined) row.state = data.state.trim().slice(0, 80) || null;
    if (data.city !== undefined) row.city = data.city.trim().slice(0, 120) || null;
    if (data.relationshipStatus !== undefined) row.relationship_status = (data.relationshipStatus as DBUser["relationship_status"]) || null;
    if (data.photoUrl !== undefined) row.avatar_url = data.photoUrl || null;
    const { error } = await db.updateUser(uid, row);
    if (error) { toast.error("Could not save profile", { id: tid }); return; }
    const { email: _email, ...saved } = data;
    setUser(u => ({ ...u, ...saved, plan: u.plan, avatar: saved.name ? initials(saved.name) : u.avatar }));
    toast.success("Profile updated", { id: tid });
  }, [uid]);

  /* Plans change only through billing (Stripe Checkout, plan changes, the
     webhook), so after any of those the account row is simply re-read. */
  const refreshUser = useCallback(async () => {
    if (!uid) return;
    const { data } = await db.getUser(uid);
    if (!data) return;
    setUser(u => ({
      ...u, plan: data.plan, planStatus: data.plan_status, suspended: data.plan_status === "paused",
      storageLimit: planGb.current[data.plan] ?? PLAN_STORAGE_GB[data.plan],
    }));
  }, [uid]);

  useEffect(() => {
    const on = () => void refreshUser();
    window.addEventListener(BILLING_CHANGED, on);
    return () => window.removeEventListener(BILLING_CHANGED, on);
  }, [refreshUser]);

  /* Docs */
  const addDoc = useCallback(async (doc: Omit<Doc,"id"|"uploaded"|"uploadedAt"|"filePath">, file?: File): Promise<boolean> => {
    if (!uid) return false;
    const tid = toast.loading("Uploading document...");
    let uploadedPath: string | null = null;
    try {
      if (file) uploadedPath = await db.uploadVaultFile(uid, file);
      const filePath = uploadedPath ?? `${uid}/manual-${Date.now()}-${doc.name}`;
      const fileSizeBytes = file ? file.size : Math.round(doc.size * (doc.sizeUnit === "GB" ? 1024 ** 3 : 1024 ** 2));
      const { data, error } = await db.uploadDocument({
        user_id: uid, name: doc.name, category: doc.category, file_path: filePath,
        sub_category: doc.subCategory, folder_id: doc.folderId,
        file_size_bytes: fileSizeBytes, file_type: doc.type, is_encrypted: doc.encrypted,
        status: doc.status === "rejected" ? "pending" : doc.status, starred: false, locked: false, tags: [], metadata: {},
      });
      if (error || !data) throw error;
      setDocs(d => [rowToDoc(data), ...d]);
      // The database measured the stored file; count what it recorded.
      setUser(u => ({ ...u, storageUsed: u.storageUsed + data.file_size_bytes / 1024 ** 3 }));
      notifyBillingChanged();
      toast.success("Document uploaded", { id: tid });
      return true;
    } catch (err) {
      // The row was refused, so don't leave the stored file behind.
      if (uploadedPath) await db.removeVaultFile(uploadedPath).catch(() => undefined);
      const reason = quotaReasonFromError(err);
      if (reason) { toast.dismiss(tid); showQuotaRefusal(reason); }
      else {
        // Say why, so a refusal (e.g. a storage policy) can be reported and fixed.
        const why = err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : "";
        toast.error(why ? `Could not upload document: ${why}` : "Could not upload document", { id: tid });
        console.error("addDoc failed", err);
      }
      return false;
    }
  }, [uid]);

  const deleteDoc = useCallback(async (id: string) => {
    const tid = toast.loading("Deleting document...");
    const doc = docs.find(x => x.id === id);
    const { error } = await db.deleteDocument(id);
    if (error) { toast.error("Could not delete document", { id: tid }); return; }
    // The stored file goes too — storage you've deleted shouldn't count —
    // unless it is a linked attachment that its record still uses.
    if (doc?.filePath && !doc.linked && !doc.filePath.includes("/manual-")) await db.removeVaultFile(doc.filePath).catch(() => undefined);
    setDocs(d => d.filter(x => x.id !== id));
    if (doc) setUser(u => ({ ...u, storageUsed: Math.max(0, u.storageUsed - docBytes(doc) / 1024 ** 3) }));
    notifyBillingChanged();
    toast.success("Document permanently deleted", { id: tid });
  }, [docs]);

  const linkStoredDoc = useCallback(async (o: { path: string; name: string; sizeBytes: number; fileType: string; category: string; sourceSection: string }) => {
    if (!uid) return;
    const { data, error } = await db.uploadDocument({
      user_id: uid, name: o.name, category: o.category, file_path: o.path,
      file_size_bytes: o.sizeBytes, file_type: o.fileType, is_encrypted: false,
      status: "pending", starred: false, locked: false, tags: [],
      metadata: { linked: true, source_section: o.sourceSection },
    });
    if (error || !data) throw error ?? new Error("Could not file the document");
    setDocs(d => [rowToDoc(data), ...d]);
  }, [uid]);

  /* Folders */
  const addFolder = useCallback(async (f: { name: string; description?: string; parentId?: string | null; parentCategory?: string | null; color?: string }) => {
    if (!uid) return null;
    const name = f.name.trim();
    const { data, error } = await tables.vaultFolders.add(uid, {
      name, description: f.description?.trim() || null,
      parent_id: f.parentId ?? null, parent_category: f.parentCategory ?? null,
      ...(f.color ? { color: f.color } : {}),
    });
    if (error || !data) {
      // 23505 = the unique (place, name) index from migration 033.
      toast.error(error?.code === "23505" ? `A folder named "${name}" already exists here` : "Could not create folder");
      return null;
    }
    const folder = rowToFolder(data);
    setFolders(prev => [...prev, folder]);
    toast.success(`"${name}" created`);
    return folder;
  }, [uid]);

  const renameFolder = useCallback(async (id: string, name: string) => {
    const old = folders.find(x => x.id === id);
    const trimmed = name.trim();
    if (!old || !trimmed || trimmed === old.name) return;
    const { data, error } = await tables.vaultFolders.update(id, { name: trimmed });
    if (error || !data) {
      toast.error(error?.code === "23505" ? `A folder named "${trimmed}" already exists here` : "Could not rename folder");
      return;
    }
    setFolders(prev => prev.map(x => x.id === id ? rowToFolder(data) : x));
    // Docs in a sub-folder reference it by name, so carry them over.
    if (old.parentId || old.parentCategory) {
      const moved = docs.filter(d => d.subCategory === old.name &&
        (old.parentId ? d.folderId === old.parentId : d.category === old.parentCategory && !d.folderId));
      if (moved.length) {
        const { error: docErr } = await supabase.from("vault_documents")
          .update({ sub_category: trimmed }).in("id", moved.map(d => d.id));
        if (docErr) { toast.error("Folder renamed, but its documents could not be moved"); return; }
        const ids = new Set(moved.map(d => d.id));
        setDocs(prev => prev.map(d => ids.has(d.id) ? { ...d, subCategory: trimmed } : d));
      }
    }
    toast.success(`Renamed to "${trimmed}"`);
  }, [folders, docs]);

  const deleteFolder = useCallback(async (id: string) => {
    const f = folders.find(x => x.id === id);
    if (!f) return false;
    const childIds = new Set(folders.filter(x => x.parentId === id).map(x => x.id));
    const inUse = docs.some(d =>
      d.folderId === id || (d.folderId && childIds.has(d.folderId)) ||
      (f.parentId && d.folderId === f.parentId && d.subCategory === f.name) ||
      (f.parentCategory && !d.folderId && d.category === f.parentCategory && d.subCategory === f.name));
    if (inUse) { toast.error(`"${f.name}" still has documents — move or delete them first`); return false; }
    const { error } = await tables.vaultFolders.remove(id);
    if (error) { toast.error("Could not delete folder"); return false; }
    // parent_id cascades in the database; mirror that here.
    setFolders(prev => prev.filter(x => x.id !== id && x.parentId !== id));
    toast.success(`"${f.name}" deleted`);
    return true;
  }, [folders, docs]);

  /* Contacts */
  const addContact = useCallback(async (c: Omit<Contact,"id">, opts?: { invite?: boolean; verification?: ContactVerificationInput }) => {
    if (!uid) return false;
    const tid = toast.loading("Adding contact...");
    const { data, error } = await db.addContact({
      owner_user_id: uid, full_name: c.name, email: c.email, phone: c.phone, relationship: c.relationship,
      contact_type: c.type, access_level: c.accessLevel,
      notes: c.notes, allowed_folder_ids: c.allowedFolderIds ?? [], photo_url: c.photo ?? null,
    });
    if (error || !data) {
      // The database refuses contacts past the plan's limit (migration 058).
      const limit = /plan_contact_limit:\s*(.*)/.exec(error?.message ?? "");
      toast.error(limit ? limit[1] : "Could not add contact", { id: tid, duration: limit ? 8000 : undefined });
      return false;
    }
    // Added at the end of its type's order: it used to go first, so a new
    // Legacy Contact showed as PRIMARY until the page was reloaded.
    setContacts(prev => [...prev, rowToContact(data)].sort(byPriority));
    // Saved before the invite goes out, so a contact is never invited without
    // the protection the owner asked for. On failure the invite waits.
    if (opts?.verification) {
      const { error: vErr } = await db.setContactVerification(data.id, opts.verification);
      if (vErr) {
        toast.error(`Contact added, but the security word/question was not saved: ${vErr.message}. Open Edit to try again — no invite was sent.`, { id: tid, duration: 10000 });
        return true;
      }
    }
    // Only Legacy and Guardian Contacts are emailed, and never on a bulk
    // import — that would mail a whole address book in one click.
    const invitable = c.type === "legacy" || c.type === "guardian";
    if (!invitable || opts?.invite === false || !c.email) { toast.success("Contact added", { id: tid }); return true; }
    const sent = await db.sendContactInvite(data.id);
    if (sent.error) toast.error(`Contact added, but the invite email was not sent: ${sent.error}`, { id: tid });
    else {
      setContacts(prev => prev.map(x => x.id === data.id ? { ...x, verificationStatus: sent.verificationStatus ?? x.verificationStatus } : x));
      toast.success(`Invite emailed to ${c.email}`, { id: tid });
    }
    return true;
  }, [uid]);

  const removeContact = useCallback(async (id: string) => {
    const tid = toast.loading("Removing contact...");
    // Ask for the deleted row back: a delete that matches nothing isn't an error
    // to the database, and used to say "Contact removed" anyway.
    const { data, error } = await supabase.from("contacts").delete().eq("id", id).select("id");
    if (error || !data?.length) { toast.error("Could not remove contact", { id: tid }); return; }
    setContacts(c => c.filter(x => x.id !== id));
    toast.success("Contact removed", { id: tid });
  }, []);

  const updateContact = useCallback(async (id: string, updates: Partial<Omit<Contact,"id">>) => {
    const tid = toast.loading("Saving contact...");
    const { data, error } = await db.updateContact(id, {
      full_name: updates.name, email: updates.email, phone: updates.phone, relationship: updates.relationship,
      access_level: updates.accessLevel, notes: updates.notes,
      // Only sent when the edit actually touched the photo — spreading an
      // undefined would blank the column on every other kind of save.
      // "" means the photo was removed.
      ...(updates.photo === undefined ? {} : { photo_url: updates.photo || null }),
    });
    if (error || !data) { toast.error("Could not save contact", { id: tid }); return false; }
    // Merge only the edited fields — rowToContact would also reset idVerificationStatus/
    // idRejectionReason to null since `data` here has no joined id_verifications row.
    setContacts(c => c.map(x => x.id === id ? {
      ...x, name: data.full_name, email: data.email, phone: data.phone ?? "", relationship: data.relationship,
      accessLevel: data.access_level, notes: data.notes, avatar: initials(data.full_name),
      photo: data.photo_url ?? undefined,
      // A new email address unlinks the contact in the database (migration 20261227120002).
      verificationStatus: data.verification_status, acceptedAt: data.accepted_at ?? null, declinedAt: data.declined_at ?? null,
      identityDueAt: data.identity_due_at ?? null, expiredAt: data.expired_at ?? null,
    } : x));
    toast.success("Contact updated", { id: tid });
    return true;
  }, []);

  const sendVerificationInvite = useCallback(async (id: string) => {
    const tid = toast.loading("Sending verification invite...");
    const { error, verificationStatus } = await db.sendContactInvite(id);
    if (error) { toast.error(`Invite not sent: ${error}`, { id: tid }); return; }
    setContacts(c => c.map(x => x.id === id ? { ...x, verificationStatus: verificationStatus ?? x.verificationStatus, declinedAt: null, expiredAt: null } : x));
    toast.success("Invite email sent", { id: tid });
  }, []);

  const saveContactVerification = useCallback(async (id: string, v: ContactVerificationInput) => {
    const { error } = await db.setContactVerification(id, v);
    if (error) { toast.error(`Security word/question not saved: ${error.message}`); return false; }
    return true;
  }, []);

  const reorderContacts = useCallback(async (orderedIds: string[]) => {
    let before: Contact[] = [];
    const rank = new Map(orderedIds.map((id, i) => [id, i + 1]));
    setContacts(prev => {
      before = prev;
      return prev.map(x => rank.has(x.id) ? { ...x, priority: rank.get(x.id)! } : x).sort(byPriority);
    });
    const results = await Promise.all(orderedIds.map((id, i) =>
      supabase.from("contacts").update({ priority: i + 1 }).eq("id", id)));
    if (results.some(r => r.error)) {
      setContacts(before);
      toast.error("Could not save the new order. Please try again.");
      return false;
    }
    toast.success("Order saved");
    return true;
  }, []);

  const updateGuardianFolders = useCallback(async (id: string, folderIds: string[]) => {
    const tid = toast.loading("Updating folder access...");
    const { error } = await db.updateGuardianFolderAccess(id, folderIds);
    if (error) { toast.error("Could not update folder access", { id: tid }); return; }
    setContacts(c => c.map(x => x.id === id ? { ...x, allowedFolderIds: folderIds } : x));
    toast.success("Folder access updated", { id: tid });
  }, []);

  /* Final Wishes */
  const addWish = useCallback(async (w: Omit<FinalWish,"id">) => {
    if (!uid) return false;
    const tid = toast.loading("Saving final wish...");
    const { data, error } = await db.addFinalWish({ user_id: uid, category: w.category, item: w.item, recipient: w.recipient, notes: w.notes });
    if (error || !data) { toast.error("Could not save wish", { id: tid }); return false; }
    setWishes(prev => [rowToWish(data), ...prev]);
    toast.success("Final wish saved to vault", { id: tid });
    return true;
  }, [uid]);

  const updateWish = useCallback(async (id: string, w: Omit<FinalWish,"id">) => {
    const { data, error } = await db.updateFinalWish(id, { category: w.category, item: w.item, recipient: w.recipient, notes: w.notes });
    if (error || !data) { toast.error("Could not update wish"); return false; }
    setWishes(prev => prev.map(x => x.id === id ? rowToWish(data) : x));
    toast.success("Wish updated");
    return true;
  }, []);

  const removeWish = useCallback(async (id: string) => {
    const { error } = await db.deleteFinalWish(id);
    if (error) { toast.error("Could not remove wish"); return; }
    setWishes(w => w.filter(x => x.id !== id));
    toast.success("Final wish removed");
  }, []);

  /* Medical */
  const addAllergy = useCallback(async (a: Omit<Allergy,"id">) => {
    if (!uid) return false;
    const tid = toast.loading("Saving allergy...");
    const { data, error } = await db.addAllergy({ user_id: uid, allergen: a.allergen, severity: a.severity, reaction: a.reaction, type: a.type, diagnosed: a.diagnosed, document_urls: a.documentUrls ?? [] });
    if (error || !data) { toast.error("Could not save allergy", { id: tid }); return false; }
    setAllergies(prev => [rowToAllergy(data), ...prev]);
    toast.success("Allergy record saved", { id: tid });
    return true;
  }, [uid]);

  const removeAllergy = useCallback(async (id: string) => {
    const { error } = await db.deleteAllergy(id);
    if (error) { toast.error("Could not remove allergy"); return; }
    setAllergies(a => a.filter(x => x.id !== id));
    toast.success("Allergy removed");
  }, []);

  const updateAllergy = useCallback(async (id: string, a: Omit<Allergy,"id">) => {
    const { data, error } = await db.updateAllergy(id, {
      allergen: a.allergen, severity: a.severity, reaction: a.reaction,
      type: a.type, diagnosed: a.diagnosed, document_urls: a.documentUrls ?? [],
    });
    if (error || !data) { toast.error("Could not update allergy"); return false; }
    setAllergies(prev => prev.map(x => x.id === id ? rowToAllergy(data) : x));
    return true;
  }, []);

  const addMedication = useCallback(async (m: Omit<Medication,"id">) => {
    if (!uid) return false;
    const tid = toast.loading("Saving medication...");
    const { data, error } = await db.addMedication({ user_id: uid, name: m.name, dose: m.dose, frequency: m.frequency, condition: m.condition, prescriber: m.prescriber, pharmacy: m.pharmacy, refill_date: m.refillDate, document_urls: m.documentUrls ?? [] });
    if (error || !data) { toast.error("Could not save medication", { id: tid }); return false; }
    setMeds(prev => [rowToMed(data), ...prev]);
    toast.success("Medication record saved", { id: tid });
    return true;
  }, [uid]);

  const removeMedication = useCallback(async (id: string) => {
    const { error } = await db.deleteMedication(id);
    if (error) { toast.error("Could not remove medication"); return; }
    setMeds(m => m.filter(x => x.id !== id));
    toast.success("Medication removed");
  }, []);

  const updateMedication = useCallback(async (id: string, m: Omit<Medication,"id">) => {
    const { data, error } = await db.updateMedication(id, { name: m.name, dose: m.dose, frequency: m.frequency, condition: m.condition, prescriber: m.prescriber, pharmacy: m.pharmacy, refill_date: m.refillDate, document_urls: m.documentUrls ?? [] });
    if (error || !data) { toast.error("Could not update medication"); return false; }
    setMeds(prev => prev.map(x => x.id === id ? rowToMed(data) : x));
    return true;
  }, []);

  /* Reminders */
  const addReminder = useCallback(async (r: Omit<Reminder,"id">) => {
    if (!uid) return false;
    const tid = toast.loading("Creating reminder...");
    const { data, error } = await db.addReminder({ user_id: uid, title: r.title, due_date: r.dueDate, frequency: r.frequency, category: r.category, status: r.status, notes: r.notes });
    if (error || !data) { toast.error("Could not create reminder", { id: tid }); return false; }
    setReminders(prev => [rowToReminder(data), ...prev]);
    toast.success("Reminder created", { id: tid });
    return true;
  }, [uid]);

  /* These used to fire the request and report success without waiting, so
     a failed save still showed "marked complete" / "deleted". */
  const completeReminder = useCallback(async (id: string) => {
    const { error } = await db.updateReminder(id, { status: "completed" });
    if (error) { toast.error("Could not update the reminder"); return; }
    setReminders(r => r.map(x => x.id === id ? { ...x, status:"completed" } : x));
    toast.success("Reminder marked complete");
  }, []);

  const removeReminder = useCallback(async (id: string) => {
    const { error } = await db.deleteReminder(id);
    if (error) { toast.error("Could not delete the reminder"); return; }
    setReminders(r => r.filter(x => x.id !== id));
    toast.success("Reminder deleted");
  }, []);

  /* Memories */
  const addMemory = useCallback(async (m: Omit<Memory,"id">) => {
    if (!uid) return false;
    const tid = toast.loading("Saving memory...");
    const { data, error } = await db.addMemory({
      user_id: uid, title: m.title, memory_date: m.date, type: m.type, description: m.description, tags: m.tags,
      recipient: m.recipient, media_url: m.mediaUrl, achieved: m.achieved, issuer: m.issuer, child_name: m.childName,
      goal_status: m.goalStatus, start_date: dateOrNull(m.startDate), target_date: dateOrNull(m.targetDate), steps: m.steps,
      document_urls: m.documents,
    });
    if (error || !data) { toast.error(`Could not save memory${error?.message ? `: ${error.message}` : ""}`, { id: tid }); return false; }
    setMemories(prev => [rowToMemory(data), ...prev]);
    toast.success("Memory saved to vault", { id: tid });
    return true;
  }, [uid]);

  const updateMemory = useCallback(async (id: string, m: Partial<Omit<Memory,"id">>) => {
    const { data, error } = await db.updateMemory(id, {
      title: m.title, memory_date: m.date, type: m.type, description: m.description, tags: m.tags,
      recipient: m.recipient, media_url: m.mediaUrl, achieved: m.achieved, issuer: m.issuer, child_name: m.childName,
      goal_status: m.goalStatus, start_date: dateOrNull(m.startDate), target_date: dateOrNull(m.targetDate), steps: m.steps,
      document_urls: m.documents,
    });
    if (error || !data) { toast.error(`Could not update memory${error?.message ? `: ${error.message}` : ""}`); return false; }
    setMemories(prev => prev.map(x => x.id === id ? rowToMemory(data) : x));
    return true;
  }, []);

  const removeMemory = useCallback(async (id: string) => {
    const { error } = await db.deleteMemory(id);
    if (error) { toast.error("Could not remove memory"); return; }
    setMemories(m => m.filter(x => x.id !== id));
    toast.success("Memory removed");
  }, []);

  /* Occasions */
  const addOccasion = useCallback(async (o: Omit<Occasion,"id">) => {
    if (!uid) return false;
    const tid = toast.loading("Saving occasion...");
    const { data, error } = await db.addOccasion({ user_id: uid, name: o.name, occasion_date: o.date, type: o.type, recipient: o.recipient, notes: o.notes, recurring: o.recurring });
    if (error || !data) { toast.error("Could not save occasion", { id: tid }); return false; }
    setOccasions(prev => [rowToOccasion(data), ...prev]);
    toast.success("Occasion saved", { id: tid });
    return true;
  }, [uid]);

  const updateOccasion = useCallback(async (id: string, o: Omit<Occasion,"id">) => {
    const { data, error } = await db.updateOccasion(id, { name: o.name, occasion_date: o.date, type: o.type, recipient: o.recipient, notes: o.notes, recurring: o.recurring });
    if (error || !data) { toast.error("Could not update occasion"); return false; }
    setOccasions(prev => prev.map(x => x.id === id ? rowToOccasion(data) : x));
    toast.success("Occasion updated");
    return true;
  }, []);

  const removeOccasion = useCallback(async (id: string) => {
    const { error } = await db.deleteOccasion(id);
    if (error) { toast.error("Could not delete occasion"); return; }
    setOccasions(prev => prev.filter(x => x.id !== id));
    toast.success("Occasion deleted");
  }, []);

  const updateReminder = useCallback(async (id: string, r: Omit<Reminder,"id">) => {
    const { data, error } = await db.updateReminder(id, { title: r.title, due_date: r.dueDate, frequency: r.frequency, category: r.category, status: r.status, notes: r.notes });
    if (error || !data) { toast.error("Could not update reminder"); return false; }
    setReminders(prev => prev.map(x => x.id === id ? rowToReminder(data) : x));
    toast.success("Reminder updated");
    return true;
  }, []);

  /* Funeral plan (one row per user) */
  const saveFuneralPlan = useCallback(async (data: FuneralPlan) => {
    if (!uid) return false;
    const tid = toast.loading("Saving funeral plan...");
    const { data: row, error } = await db.saveFuneralPlan(uid, {
      service_type: data.serviceType, location: data.location, preferred_date: data.preferredDate,
      budget: data.budget ? Number(data.budget) : null, prearranged: data.prearranged,
      music: data.music, readings: data.readings, flowers: data.flowers, reception: data.reception,
      obituary_draft: data.obituaryDraft, special_requests: data.specialRequests,
      disposition: data.disposition || null, religious_beliefs: data.religiousBeliefs,
      proposed_burial_site: data.proposedBurialSite, prearranged_burial_site: data.prearrangedBurialSite,
      ashes_wishes: data.ashesWishes, burial_covered_by_insurance: data.burialCoveredByInsurance,
      attire_for_me: data.attireForMe, items_to_take: data.itemsToTake, attire_for_attendees: data.attireForAttendees,
      pallbearers: data.pallbearers, final_prayer_or_speech: data.finalPrayerOrSpeech,
      celebration_location: data.celebrationLocation, final_words: data.finalWords,
      gravestone_inscription: data.gravestoneInscription, life_regrets: data.lifeRegrets,
    });
    if (error || !row) { toast.error("Could not save funeral plan", { id: tid }); return false; }
    setFuneralPlan(rowToFuneralPlan(row));
    toast.success("Funeral plan saved", { id: tid });
    return true;
  }, [uid]);

  /* Medical emergency info (one row per user) */
  const saveEmergencyInfo = useCallback(async (data: EmergencyInfo) => {
    if (!uid) return false;
    const tid = toast.loading("Saving emergency information...");
    const { data: row, error } = await db.saveEmergencyInfo(uid, {
      blood_type: data.bloodType, height: data.height, weight: data.weight, primary_language: data.primaryLanguage,
      code_status: data.codeStatus, dnr: data.dnr, organ_donor: data.organDonor, advance_directive: data.advanceDirective,
      conditions: data.conditions,
      primary_doctor_name: data.primaryDoctor.name, primary_doctor_specialty: data.primaryDoctor.specialty,
      primary_doctor_phone: data.primaryDoctor.phone, primary_doctor_address: data.primaryDoctor.address,
      hospital_name: data.hospital.name, hospital_phone: data.hospital.phone,
      pharmacy_name: data.pharmacy.name, pharmacy_phone: data.pharmacy.phone,
      insurance_carrier: data.insurance.carrier, insurance_policy_number: data.insurance.policyNum,
      insurance_group_number: data.insurance.groupNum, insurance_member_id: data.insurance.memberId,
      alcohol_use: data.alcoholUse, tobacco_use: data.tobaccoUse, implants_prosthetics: data.implantsProsthetics,
    });
    if (error || !row) { toast.error("Could not save emergency information", { id: tid }); return false; }
    setEmergencyInfo(rowToEmergencyInfo(row));
    toast.success("Emergency information updated", { id: tid });
    return true;
  }, [uid]);

  /* Notifications */
  // Shown as read at once; put back (and said so) if the save fails, so a
  // notification never silently comes back as unread on the next visit.
  const markNotifRead = useCallback((id: string) => {
    setNotifs(n => n.map(x => x.id === id ? { ...x, read:true } : x));
    Promise.resolve(db.markNotificationRead(id)).then((res) => {
      if ((res as { error?: unknown } | undefined)?.error) {
        setNotifs(n => n.map(x => x.id === id ? { ...x, read:false } : x));
        toast.error("Couldn't mark that notification as read");
      }
    });
  }, []);
  const markAllRead = useCallback(() => {
    if (!uid) return;
    const before = notifications;
    setNotifs(n => n.map(x => ({ ...x, read:true })));
    Promise.resolve(db.markAllNotificationsRead(uid)).then((res) => {
      if ((res as { error?: unknown } | undefined)?.error) {
        setNotifs(before);
        toast.error("Couldn't mark notifications as read");
      }
    });
  }, [uid, notifications]);
  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <DemoContext.Provider value={{
      user, docs, folders, contacts, wishes, allergies, medications, reminders, memories, occasions, notifications,
      funeralPlan, emergencyInfo,
      updateUser, refreshUser, addDoc, deleteDoc, linkStoredDoc, addFolder, renameFolder, deleteFolder, pendingFolderId, setPendingFolderId, addContact, removeContact, updateContact,
      sendVerificationInvite, updateGuardianFolders, reorderContacts, saveContactVerification,
      addWish, updateWish, removeWish, addAllergy, removeAllergy, updateAllergy, addMedication, removeMedication, updateMedication,
      addReminder, completeReminder, removeReminder, addMemory, updateMemory, removeMemory, addOccasion, updateOccasion, removeOccasion, updateReminder,
      saveFuneralPlan, saveEmergencyInfo,
      markNotifRead, markAllRead, unreadCount,
      continuationFeePaid, setContinuationFeePaid,
      deathVerified: Boolean(user.deceasedAt),
      loadError, retryLoad,
    }}>
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error("useDemo must be used inside DemoProvider");
  return ctx;
}
