import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return json({ error: "Sign in to delete your account" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) {
    console.error("delete-account is missing required Supabase environment variables");
    return json({ error: "Account deletion is not configured. Please contact support." }, 500);
  }

  const userClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !user) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);
  const lastSignInAt = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : Number.NaN;
  if (!Number.isFinite(lastSignInAt) || Date.now() - lastSignInAt > 10 * 60 * 1000) {
    return json({ error: "For your security, verify your password before deleting your account." }, 403);
  }

  const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const bucket = admin.storage.from("item-images");

  async function listUserFiles(folder: string): Promise<string[]> {
    const paths: string[] = [];
    let offset = 0;

    while (true) {
      const { data, error } = await bucket.list(folder, { limit: 1000, offset });
      if (error) throw error;
      const entries = data ?? [];
      if (!entries.length) break;

      for (const entry of entries) {
        const path = `${folder}/${entry.name}`;
        if (entry.id === null) {
          for (const childPath of await listUserFiles(path)) paths.push(childPath);
        } else {
          paths.push(path);
        }
      }

      if (entries.length < 1000) break;
      offset += entries.length;
    }

    return paths;
  }

  try {
    const paths = await listUserFiles(user.id);
    for (let index = 0; index < paths.length; index += 1000) {
      const { error } = await bucket.remove(paths.slice(index, index + 1000));
      if (error) throw error;
    }

    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw error;
  } catch (error) {
    console.error("delete-account failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Account deletion failed. Please try again or contact support." }, 500);
  }

  return json({ deleted: true }, 200);
});
