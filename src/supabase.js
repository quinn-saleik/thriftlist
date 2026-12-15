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

// ---------- thrifter profile ----------
export async function updateProfile(userId, fields) {
  const { error } = await sb.from("profiles").update(fields).eq("id", userId);
  if (error) throw error;
}
export async function addDonation(row) {
  const { error } = await sb.from("donations").insert(row);
  if (error) throw error;
}
export async function deleteDonation(id) {
  const { error } = await sb.from("donations").delete().eq("id", id);
  if (error) throw error;
}
export async function myDonations(userId) {
  const { data, error } = await sb.from("donations").select("id, store_id, items, given_on, public").eq("user_id", userId).order("given_on", { ascending: false });
  if (error) throw error;
  return data;
}
export async function postCrawl(row) {
  const { error } = await sb.from("crawl_posts").insert(row);
  if (error) throw error;
}
export async function deleteCrawlPost(id) {
  const { error } = await sb.from("crawl_posts").delete().eq("id", id);
  if (error) throw error;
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

// ---------- favorites, visited, lists ----------
export async function getFlags() {
  const { data, error } = await sb.from("user_stores").select("store_id, favorite, visited");
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.store_id, r]));
}

export async function setFlags(userId, storeId, flags) {
  const { error } = await sb.from("user_stores").upsert({
    user_id: userId, store_id: storeId, favorite: !!flags.favorite, visited: !!flags.visited, updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function getMyLists(userId) {
  const cols = "id, name, shared, owner_id, created_at, list_items(store_id)";
  const own = await sb.from("lists").select(cols).eq("owner_id", userId).order("created_at");
  if (own.error) throw own.error;
  // Lists a friend invited you to edit (migration-004). Quietly skipped if that migration isn't run yet.
  let joined = [];
  const m = await sb.from("list_members").select("list_id").eq("user_id", userId);
  if (!m.error && m.data.length) {
    const r = await sb.from("lists").select(cols).in("id", m.data.map((x) => x.list_id));
    if (!r.error) joined = r.data;
  }
  return [...own.data.map((l) => ({ ...l, mine: true })), ...joined.map((l) => ({ ...l, mine: false }))]
    .map((l) => ({ ...l, items: l.list_items.map((i) => i.store_id) }));
}

export async function listInviteToken(listId) {
  const { data, error } = await sb.rpc("list_edit_token", { lid: listId });
  if (error) throw error;
  return data;
}
export async function joinList(listId, token) {
  const { data, error } = await sb.rpc("join_list", { lid: listId, token });
  if (error) throw error;
  return data;
}

// ---------- finds, follows, likes (migration-004) ----------
const FIND_COLS = "id, user_id, store_id, photo, caption, price, for_tag, status, created_at, profiles!user_id(display_name), find_likes(user_id)";
export async function getFinds({ userIds, storeId, limit = 60 } = {}) {
  let q = sb.from("finds").select(FIND_COLS).eq("status", "live").order("created_at", { ascending: false }).limit(limit);
  if (userIds) q = q.in("user_id", userIds.length ? userIds : ["00000000-0000-0000-0000-000000000000"]);
  if (storeId) q = q.eq("store_id", storeId);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}
export async function hiddenFinds() {
  const { data, error } = await sb.from("finds").select(FIND_COLS).eq("status", "hidden").order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export async function postFind(userId, file, storeId, caption, price, wish = null) {
  const [photo] = await uploadPhotos(userId, [file]);
  const row = { store_id: storeId, photo, caption: caption || null, price: price || null };
  if (wish) Object.assign(row, { for_user: wish.user, for_tag: wish.tag });
  const { error } = await sb.from("finds").insert(row);
  if (error) throw error;
}
export async function deleteFind(id) {
  const { error } = await sb.from("finds").delete().eq("id", id);
  if (error) throw error;
}
export async function setFindStatus(id, status) {
  const { error } = await sb.from("finds").update({ status }).eq("id", id);
  if (error) throw error;
  if (status === "live") await sb.from("find_reports").delete().eq("find_id", id); // fresh start after review
}
export async function likeFind(id, userId, on) {
  const q = on ? sb.from("find_likes").insert({ find_id: id }) : sb.from("find_likes").delete().eq("find_id", id).eq("user_id", userId);
  const { error } = await q;
  if (error) throw error;
}
export async function reportFind(id, reason) {
  const { error } = await sb.from("find_reports").insert({ find_id: id, reason: reason || null });
  if (error) throw error;
}
export async function getFollowing(userId) {
  const { data, error } = await sb.from("follows").select("followee").eq("follower", userId);
  if (error) throw error;
  return data.map((r) => r.followee);
}
export async function setFollow(userId, otherId, on) {
  const q = on ? sb.from("follows").insert({ followee: otherId }) : sb.from("follows").delete().eq("follower", userId).eq("followee", otherId);
  const { error } = await q;
  if (error) throw error;
}
export async function getProfileCard(id) {
  const [p, finds, followers, lists] = await Promise.all([
    sb.from("profiles").select("*").eq("id", id).maybeSingle(),
    getFinds({ userIds: [id], limit: 30 }),
    sb.from("follows").select("follower", { count: "exact", head: true }).eq("followee", id),
    sb.from("lists").select("id, name, list_items(store_id)").eq("owner_id", id).eq("shared", true),
  ]);
  const [dons, crawls] = await Promise.all([
    sb.from("donations").select("id, store_id, items, given_on, public").eq("user_id", id).order("given_on", { ascending: false }).limit(30),
    sb.from("crawl_posts").select("*").eq("user_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  return { profile: p.data, finds, donations: dons.data || [], crawls: crawls.data || [], followers: followers.count || 0, lists: (lists.data || []).map((l) => ({ ...l, items: l.list_items.map((i) => i.store_id) })) };
}

export async function getList(id) {
  const { data, error } = await sb.from("lists")
    .select("id, name, shared, owner_id, profiles!owner_id(display_name), list_items(store_id, added_at)").eq("id", id).maybeSingle();
  if (error) throw error;
  return data && { ...data, items: data.list_items.sort((a, b) => a.added_at.localeCompare(b.added_at)).map((i) => i.store_id) };
}

export async function createList(name) {
  const { data, error } = await sb.from("lists").insert({ name }).select("id, name, shared, owner_id, created_at").single();
  if (error) throw error;
  return { ...data, items: [] };
}

export async function updateList(id, fields) {
  const { error } = await sb.from("lists").update(fields).eq("id", id);
  if (error) throw error;
}

export async function deleteList(id) {
  const { error } = await sb.from("lists").delete().eq("id", id);
  if (error) throw error;
}

export async function setListItem(listId, storeId, on) {
  const q = on
    ? sb.from("list_items").upsert({ list_id: listId, store_id: storeId })
    : sb.from("list_items").delete().eq("list_id", listId).eq("store_id", storeId);
  const { error } = await q;
  if (error) throw error;
}

// ---------- events (migration-003) ----------
export async function getEvents() {
  const { data, error } = await sb.from("events").select("*").order("created_at");
  if (error) throw error;
  return data;
}
export async function suggestEvent(ev) {
  const { error } = await sb.from("events").insert({ ...ev, status: "pending" });
  if (error) throw error;
}
export async function setEventStatus(id, status) {
  const { error } = await sb.from("events").update({ status }).eq("id", id);
  if (error) throw error;
}

// ---------- Add a shop (migration-003) ----------
export async function sendFeedback(row) {
  const { error } = await sb.from("feedback").insert({ ...row, status: "new" });
  if (error) throw error;
}
export async function getFeedback() {
  const { data, error } = await sb.from("feedback").select("*").eq("status", "new").order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
export async function setFeedbackDone(id) {
  const { error } = await sb.from("feedback").update({ status: "done" }).eq("id", id);
  if (error) throw error;
}
export async function submitShop(row) {
  const { error } = await sb.from("shop_submissions").insert({ ...row, status: "pending" });
  if (error) throw error;
}
export async function pendingShops() {
  const { data, error } = await sb.from("shop_submissions").select("*").eq("status", "pending").order("created_at");
  if (error) throw error;
  return data;
}
export async function setShopStatus(id, status) {
  const { error } = await sb.from("shop_submissions").update({ status }).eq("id", id);
  if (error) throw error;
}
