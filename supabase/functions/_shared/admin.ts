import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

/**
 * Perkakas bersama untuk Edge Function pentadbiran ahli.
 *
 * Kedua-dua fungsi memerlukan `service_role` untuk menyentuh `auth.users`.
 * Kunci itu HANYA wujud di sini, dalam persekitaran Edge Function di pelayan
 * Supabase — ia tidak pernah dihantar ke app. Kerana kunci itu memintas RLS
 * sepenuhnya, setiap permintaan disahkan dahulu terhadap JWT PEMANGGIL, dan
 * tidak pernah mempercayai apa-apa peranan yang dihantar dalam badan mesej.
 */

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

/** Ralat yang mesejnya selamat dipapar kepada admin dalam app. */
export class RequestError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Klien `service_role` — memintas RLS. Jangan sesekali dedahkan kepada klien. */
export function adminClient(): SupabaseClient {
  return createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

/**
 * Rekod satu tindakan dalam Log Aktiviti Admin.
 *
 * Dipanggil SELEPAS tindakan berjaya. Klien service_role tidak membawa
 * `auth.uid()`, jadi pelaku dihantar sebagai `p_actor_id` — id yang sudah
 * disahkan daripada JWT pemanggil oleh `requireMemberEditor`/`requireSuperAdmin`.
 *
 * Tidak pernah melontar: tindakan sebenar sudah selesai, dan kegagalan menulis
 * log tidak patut mengubah respons kepada "gagal" bagi sesuatu yang berjaya.
 */
export async function logAdminActivity(
  admin: SupabaseClient,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  details: Record<string, unknown> | null = null,
): Promise<void> {
  try {
    const { error } = await admin.rpc('log_admin_activity', {
      p_action: action,
      p_target_type: targetType,
      p_target_id: targetId,
      p_details: details,
      p_actor_id: actorId,
    });
    if (error) console.error('log_admin_activity gagal:', error.message);
  } catch (caught) {
    console.error('log_admin_activity gagal:', caught);
  }
}

/**
 * Klien yang bertindak SEBAGAI pemanggil (bukan `service_role`) — RPC yang
 * dipanggil melaluinya menilai `auth.uid()` sebenar pemanggil. Dikongsi oleh
 * setiap fungsi `require*` di bawah supaya bentuk "sahkan Bearer token, cipta
 * klien, `auth.getUser()`" wujud SATU kali sahaja.
 */
async function callerClient(request: Request): Promise<{ client: SupabaseClient; userId: string }> {
  const authorization = request.headers.get('Authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) {
    throw new RequestError('Token akses tiada. Sila log masuk semula.', 401);
  }

  const client = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } },
  );

  const { data: userData, error: userError } = await client.auth.getUser();
  if (userError || !userData.user) {
    throw new RequestError('Sesi tidak sah. Sila log masuk semula.', 401);
  }

  return { client, userId: userData.user.id };
}

/**
 * Sahkan pemanggil ialah admin yang boleh menyunting rekod ahli.
 *
 * Semakan dibuat dengan MEMANGGIL SEMULA pangkalan data sebagai pemanggil
 * (`can_edit_members()` menilai `auth.uid()` sendiri), jadi peraturan kebenaran
 * hanya wujud di satu tempat — migration — dan bukan disalin ke dalam Deno.
 */
export async function requireMemberEditor(request: Request): Promise<string> {
  const { client, userId } = await callerClient(request);

  const { data: allowed, error: permissionError } = await client.rpc('can_edit_members');
  if (permissionError) {
    throw new RequestError('Gagal mengesahkan kebenaran akaun.', 500);
  }
  if (allowed !== true) {
    throw new RequestError('Anda tiada kebenaran menyunting rekod ahli.', 403);
  }

  return userId;
}

/**
 * Sahkan pemanggil ialah Super Admin.
 *
 * Lebih ketat daripada `requireMemberEditor()` dengan sengaja: mencipta akaun
 * secara PUKAL, dengan kata laluan yang diketahui umum, bukan perkara yang
 * patut dibuka kepada kebenaran department.
 */
export async function requireSuperAdmin(request: Request): Promise<string> {
  const { client, userId } = await callerClient(request);

  const { data: allowed, error: permissionError } = await client.rpc('is_super_admin');
  if (permissionError) {
    throw new RequestError('Gagal mengesahkan kebenaran akaun.', 500);
  }
  if (allowed !== true) {
    throw new RequestError('Tindakan ini khusus untuk Super Admin.', 403);
  }

  return userId;
}

/** Sahkan pemanggil mempunyai sesi sah sahaja — TIADA semakan kebenaran tambahan di atasnya. */
export async function requireAuthenticatedUser(request: Request): Promise<string> {
  const { userId } = await callerClient(request);
  return userId;
}

/**
 * Sahkan pemanggil boleh mengurus laporan Ijtima' Generasi `ijtimaId` (Rais/Raisah
 * generasi itu, atau admin LAJNAH PEMBANGUNAN GENERASI can_edit / Super Admin).
 * Peraturan hidup dalam `ijtima_can_manage()` (migration 208) dan dinilai sebagai
 * PEMANGGIL, jadi tidak disalin ke dalam Deno.
 */
export async function requireIjtimaManager(request: Request, ijtimaId: string): Promise<string> {
  const { client, userId } = await callerClient(request);
  const { data, error } = await client.rpc('ijtima_can_manage', { p_ijtima: ijtimaId });
  if (error) throw new RequestError('Gagal mengesahkan kebenaran.', 500);
  if (data !== true) throw new RequestError('Anda tiada kebenaran mengurus laporan IG ini.', 403);
  return userId;
}

/**
 * Sahkan pemanggil ialah AHLI SAH — akaun aktif, tidak disekat, dan bukan
 * kata laluan sementara yang belum ditukar. `can_read_shared()` sedia ada
 * (`20260913000017_security_hardening.sql`) ialah pintasan rasmi projek ini
 * untuk semakan "boleh baca data dikongsi", jadi digunakan terus di sini
 * dan bukan ditulis semula.
 */
export async function requireActiveMember(request: Request): Promise<string> {
  const { client, userId } = await callerClient(request);

  const { data: allowed, error: permissionError } = await client.rpc('can_read_shared');
  if (permissionError) {
    throw new RequestError('Gagal mengesahkan status akaun.', 500);
  }
  if (allowed !== true) {
    throw new RequestError('Akaun ini disekat atau belum aktif.', 403);
  }

  return userId;
}

/**
 * Kata laluan sementara — SATU nilai yang sama untuk setiap akaun baharu.
 *
 * Sebelum ini setiap ahli menerima 16 aksara rawak, yang bermakna admin perlu
 * menyampaikan rahsia yang berbeza kepada setiap orang secara individu. Itu
 * tidak boleh diskalakan kepada ratusan ahli: rahsia itu berakhir dalam satu
 * senarai WhatsApp, dan senarai sebegitu lebih teruk daripada tiada rahsia
 * langsung kerana ia kelihatan seperti rahsia.
 *
 * Jadi nilainya diketahui umum dengan sengaja, dan perlindungannya dipindahkan
 * ke tempat lain: akaun ditandakan `must_change_password` dan tetingkapnya TAMAT
 * dalam tiga hari. Selepas itu ia tidak lagi membuka apa-apa, dan hanya Super
 * Admin boleh membukanya semula.
 */
/*
  Huruf besar, huruf kecil dan nombor — syarat kerumitan kata laluan Supabase
  Auth semasa. Akaun yang diprovision atau direset sebelum pertukaran ini masih
  memegang nilai lama 'ikhwandihati' di Auth; `complete_password_change()`
  menolak kedua-duanya (migration 20260913000019). Nilai ini diulang dalam
  `lib/temp-password.ts` — tukar bersama.
*/
export const TEMP_PASSWORD = 'IKHWANdihati99';

/** Tempoh kata laluan sementara sah — sama untuk cipta seorang dan cipta pukal. */
export const TEMP_PASSWORD_DAYS = 3;

export function tempPasswordExpiry(): string {
  return new Date(Date.now() + TEMP_PASSWORD_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/** Baca badan JSON, dengan mesej BM bila bentuknya salah. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object') throw new Error('bukan objek');
    return body as Record<string, unknown>;
  } catch {
    throw new RequestError('Permintaan tidak sah.');
  }
}

export function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}
