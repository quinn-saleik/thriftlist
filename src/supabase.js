// Supabase: accounts, public reviews, photos, private notes, store requests.
// The app still works without it (map, list, filters, crawl); social features just show as off.
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const sb = url && key ? createClient(url, key) : null;

export const SCORES = [
  ["overall", "Overall"],
  ["prices", "Prices"],
  ["selection", "Selection"],
  ["quality", "Quality"],
  ["vibe", "Vibe"],
  ["organization", "Organization"],
];

export async function getRatings() {
  if (!sb) return {};
  const { data, error } = await sb.from("store_ratings").select("*");
  if (error) { console.warn(error); return {}; }
  return Object.fromEntries(data.map((r) => [r.store_id, r]));
}

export async function getReviews(storeId) {
  const { data, error } = await sb.from("reviews")
    .select("*, profiles(display_name)").eq("store_id", storeId).order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export const photoUrl = (path) => sb.storage.from("review-photos").getPublicUrl(path).data.publicUrl;

// Shrink photos in the browser before upload: keeps the 1 GB free storage tier going a long way.
async function shrink(file, max = 1600) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.82));
}

export async function uploadPhotos(userId, files) {
  const paths = [];
  for (const f of [...files].slice(0, 4)) {
    const blob = await shrink(f);
    const path = `${userId}/${crypto.randomUUID()}.jpg`;
    const { error } = await sb.storage.from("review-photos").upload(path, blob, { contentType: "image/jpeg" });
    if (error) throw error;
    paths.push(path);
  }
  return paths;
}

export async function saveReview(review) {
  const { error } = await sb.from("reviews")
    .upsert({ ...review, updated_at: new Date().toISOString() }, { onConflict: "store_id,user_id" });
  if (error) throw error;
}

export async function deleteReview(id) {
  const { error } = await sb.from("reviews").delete().eq("id", id);
  if (error) throw error;
}

export async function getNote(storeId) {
  const { data } = await sb.from("notes").select("body").eq("store_id", storeId).maybeSingle();
  return data?.body || "";
}

export async function saveNote(userId, storeId, body) {
  if (!body.trim()) return sb.from("notes").delete().eq("store_id", storeId);
  const { error } = await sb.from("notes")
    .upsert({ user_id: userId, store_id: storeId, body, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function submitRequest(kind, message, storeId = null) {
  const { error } = await sb.from("store_requests").insert({ kind, message, store_id: storeId });
  if (error) throw error;
}

export async function getProfile(userId) {
  const { data, error } = await sb.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) console.warn("Couldn't load profile", error);
  return data;
}

// Profiles are made by a database trigger at sign-up; this backs it up if the trigger missed one.
export async function ensureProfile(user) {
  const existing = await getProfile(user.id);
  if (existing) return existing;
  const name = (user.user_metadata?.full_name || user.email?.split("@")[0] || "thrifter").slice(0, 40);
  const { data, error } = await sb.from("profiles").insert({ id: user.id, display_name: name }).select().maybeSingle();
  if (error) console.warn("Couldn't create profile", error);
  return data;
}

export async function setDisplayName(userId, name) {
  const { data, error } = await sb.from("profiles").update({ display_name: name }).eq("id", userId).select();
  if (error) throw error;
  if (!data?.length) throw new Error("no profile row for this account");
}

export async function signIn(email) {
  const redirect = location.origin + location.pathname;
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
  if (error) throw error;
}

export async function signInWithGoogle() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) throw error;
}
