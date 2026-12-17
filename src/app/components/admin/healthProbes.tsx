/* Browser-side service probes (Settings → System status). Each resolves when
   the service answered correctly, and throws otherwise. Master Admin →
   System Health uses the server monitor instead (routes/adminSystemHealth.ts). */
import React from "react";
import { Database, Lock, HardDrive, Server, Shield, ScanFace } from "lucide-react";
import { supabase } from "../../services/supabase";
import { adminApi } from "../../services/adminApi";
import { SERVER_FUNCTION } from "../../services/serverBase";
import { adminIdentity } from "../../services/identityApi";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;



export interface ServiceDef {
  id: string; name: string; description: string; icon: React.ReactNode;
  /** Resolves when the service answered correctly; throws otherwise. */
  probe: () => Promise<void>;
}

async function authHeader(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {};
}

async function expectOk(res: Response) {
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export const SERVICES: ServiceDef[] = [
  {
    id:"database", name:"Database (PostgREST)", icon:<Database size={16}/>,
    description:"Reads subscription_plans through the Supabase REST API.",
    probe: async () => {
      const { error } = await supabase.from("subscription_plans").select("id", { head:true, count:"exact" });
      if (error) throw new Error(error.message);
    },
  },
  {
    id:"auth", name:"Authentication", icon:<Lock size={16}/>,
    description:"Supabase Auth health endpoint.",
    probe: async () => {
      await expectOk(await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: ANON_KEY ?? "" } }));
    },
  },
  {
    id:"storage", name:"File Storage", icon:<HardDrive size={16}/>,
    description:"Lists the private record-photos bucket as the signed-in admin.",
    probe: async () => {
      const { error } = await supabase.storage.from("record-photos").list("", { limit:1 });
      if (error) throw new Error(error.message);
    },
  },
  {
    id:"edge", name:"Backend Edge Function", icon:<Server size={16}/>,
    description:"The server function's public /health route.",
    probe: async () => {
      await expectOk(await fetch(`${SUPABASE_URL}/functions/v1/${SERVER_FUNCTION}/make-server-b5ad85e0/health`, {
        // No apikey header: the function's CORS list allows only Content-Type and
        // Authorization, so the browser would block the request.
        headers: await authHeader(),
      }));
    },
  },
  {
    id:"admin_api", name:"Admin API (authorized)", icon:<Shield size={16}/>,
    description:"An admin-only request, proving your session passes the admin check end to end.",
    // /me answers for every admin role, so a restricted role doesn't see a false "failing".
    probe: async () => { await adminApi.get("/me"); },
  },
  {
    id:"didit", name:"Didit (identity checks)", icon:<ScanFace size={16}/>,
    description:"Asks Didit about a session that can't exist (free): a valid API key gets \"not found\". Also lists any Didit secret that isn't set. Needs Admin Team access.",
    probe: async () => {
      const h = await adminIdentity.health();
      if (h.status !== "operational") throw new Error(h.detail);
    },
  },
];
