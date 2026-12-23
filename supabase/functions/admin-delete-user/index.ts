import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  if (!token) return json({ error: "Sign in as an administrator" }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "A valid user ID is required" }, 400);
  }
  if (!body || typeof body !== "object" || !("userId" in body) ||
      typeof body.userId !== "string" || !uuidPattern.test(body.userId)) {
    return json({ error: "A valid user ID is required" }, 400);
  }
  const targetUserId = body.userId;

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceRoleKey) {
    console.error("admin-delete-user is missing required Supabase environment variables");
    return json({ error: "User deletion is not configured. Please contact support." }, 500);
  }

  const userClient = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user: caller }, error: authError } = await userClient.auth.getUser(token);
  if (authError || !caller) return json({ error: "Your session is invalid or expired. Sign in again." }, 401);
  if (targetUserId === caller.id) return json({ error: "You cannot delete your own account here." }, 400);

  const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: callerProfile, error: callerProfileError } = await admin.from("profiles")
    .select("role,is_suspended").eq("id", caller.id).maybeSingle();
  if (callerProfileError) {
    console.error("admin-delete-user could not verify administrator:", callerProfileError.message);
    return json({ error: "Could not verify administrator access." }, 500);
  }
  if (!callerProfile || callerProfile.role !== "admin" || callerProfile.is_suspended) {
    return json({ error: "Administrators only" }, 403);
  }

  const { data: target, error: targetError } = await admin.from("profiles")
    .select("email,is_owner").eq("id", targetUserId).maybeSingle();
  if (targetError) {
    console.error("admin-delete-user could not read target account:", targetError.message);
    return json({ error: "Could not load the selected account." }, 500);
  }
  if (!target) return json({ error: "User account not found." }, 404);

  const { data: protectedEmail, error: protectedEmailError } = await admin.from("protected_owner_emails")
    .select("email").eq("email", target.email.toLowerCase()).maybeSingle();
  if (protectedEmailError) {
    console.error("admin-delete-user could not check protected owner status:", protectedEmailError.message);
    return json({ error: "Could not verify whether this account is protected." }, 500);
  }
  if (target.is_owner || protectedEmail) return json({ error: "Protected owner accounts cannot be deleted." }, 403);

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
          paths.push(...await listUserFiles(path));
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
    const paths = await listUserFiles(targetUserId);
    for (let index = 0; index < paths.length; index += 1000) {
      const { error } = await bucket.remove(paths.slice(index, index + 1000));
      if (error) throw error;
    }

    const { error } = await admin.auth.admin.deleteUser(targetUserId);
    if (error) throw error;
  } catch (error) {
    console.error("admin-delete-user failed:", error instanceof Error ? error.message : "Unknown error");
    return json({ error: "Account deletion failed. Please try again or contact support." }, 500);
  }

  return json({ deleted: true }, 200);
});
