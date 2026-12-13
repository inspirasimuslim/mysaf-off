import type {
  MySessionRow,
  NaqibAssignmentWithMember,
  NaqibOverview,
  NaqibSessionRow,
  PerkaderanExport,
  SessionViewDetail,
  UsrahGroup,
  UsrahMadU,
  UsrahSession,
} from '@/types/database';

import { UserError } from './errors';
import { supabase } from './supabase';

/**
 * Operasi pangkalan data untuk Usrah Sekolah (Naqib/Naqibah, Mad'u, Sesi) —
 * LAJNAH PERKADERAN.
 *
 * Sama seperti `lib/members.ts` / `lib/usrah-events.ts`: setiap fungsi
 * melontar ralat mentah Supabase dan tidak menyemak peranan sendiri. RLS pada
 * setiap table (lihat `20260922000050_sekolah_usrah.sql`) yang menentukan
 * sama ada operasi dibenarkan — super_admin, admin LAJNAH PERKADERAN, atau
 * naqib aktif bagi kumpulan SENDIRI.
 */

// =============================================================================
// Lantikan Naqib (skrin admin/urus-kumpulan.tsx)
// =============================================================================

export async function fetchActiveNaqibList(): Promise<NaqibAssignmentWithMember[]> {
  const { data, error } = await supabase.rpc('perkaderan_naqib_list');
  if (error) throw error;
  return (data as NaqibAssignmentWithMember[] | null) ?? [];
}

export async function assignNaqib(memberId: string): Promise<void> {
  const { data: session } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('perkaderan_naqib_assignments')
    .insert({ member_id: memberId, assigned_by: session.user?.id ?? null });
  if (error) throw error;
}

/** Set `is_active=false` — JANGAN hard delete, kumpulan/sesi lampau kekal wujud secara sejarah. */
export async function removeNaqib(assignmentId: string): Promise<void> {
  const { error } = await supabase
    .from('perkaderan_naqib_assignments')
    .update({ is_active: false })
    .eq('id', assignmentId);
  if (error) throw error;
}

// =============================================================================
// Kumpulan (hub naqib, perkaderan-group-detail.tsx)
// =============================================================================

/**
 * Rekod ahli untuk akaun semasa, atau `null` bila akaun ini tiada rekod
 * ahli terpaut. Dikongsi oleh setiap fungsi di bawah yang perlu tahu
 * "kumpulan MANA milik saya" — RLS menyemak perkara sama di pelayan, tetapi
 * app perlukannya untuk membina query dan menentukan `canEdit` UI.
 */
export async function fetchMyMemberId(): Promise<string | null> {
  const { data: session } = await supabase.auth.getUser();
  const uid = session.user?.id;
  if (!uid) return null;

  const { data: member, error } = await supabase.from('members').select('id').eq('user_id', uid).maybeSingle();
  if (error) throw error;
  return (member as { id: string } | null)?.id ?? null;
}

/** Kumpulan AKTIF milik naqib SENDIRI — untuk seksyen "Kumpulan Usrah Saya" di Hub Admin. */
export async function fetchMyGroups(): Promise<UsrahGroup[]> {
  const memberId = await fetchMyMemberId();
  if (!memberId) return [];

  const { data, error } = await supabase
    .from('sekolah_usrah_groups')
    .select('*')
    .or('naqib_member_id.eq.' + memberId + ',default_partner_naqib_member_id.eq.' + memberId + ',naqib_tambahan.cs.{' + memberId + '}')
    .eq('is_active', true)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as UsrahGroup[] | null) ?? [];
}

export async function fetchGroup(id: string): Promise<UsrahGroup | null> {
  const { data, error } = await supabase.from('sekolah_usrah_groups').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as UsrahGroup | null) ?? null;
}

/** Cadangan partner sahaja — tidak menjejaskan sesi sedia ada. */
export async function updateGroupDefaultPartner(groupId: string, partnerNaqibMemberId: string | null): Promise<void> {
  const { error } = await supabase
    .from('sekolah_usrah_groups')
    .update({ default_partner_naqib_member_id: partnerNaqibMemberId })
    .eq('id', groupId);
  if (error) throw error;
}

/**
 * Cipta kumpulan + senarai mad'u AWAL sekali gus — TIADA sesi dicipta di
 * sini. Sesi pertama dicipta kemudian melalui laluan "Kumpulan Sedia Ada"
 * -> "Tambah Sesi Baharu" di Hub, sama seperti sesi kedua dan seterusnya.
 */
export async function createGroupWithMadU(
  sekolah: string,
  defaultPartnerNaqibMemberId: string | null,
  madUList: { nama: string; tingkatan: string | null; kelas?: string | null; no_tel?: string | null }[],
): Promise<UsrahGroup> {
  const memberId = await fetchMyMemberId();
  if (!memberId) {
    throw new UserError(
      'Rekod ahli untuk akaun ini tidak dijumpai atau akaun masih memerlukan tukar kata laluan sementara. ' +
        'Log masuk semula dan tukar kata laluan dahulu jika masih diminta.',
    );
  }

  const { data: group, error: groupError } = await supabase
    .from('sekolah_usrah_groups')
    .insert({ naqib_member_id: memberId, sekolah, default_partner_naqib_member_id: defaultPartnerNaqibMemberId })
    .select('*')
    .single();
  if (groupError) throw groupError;

  if (madUList.length > 0) {
    const { error: madUError } = await supabase.from('sekolah_usrah_mad_u').insert(
      madUList.map((m) => ({
        group_id: (group as UsrahGroup).id,
        nama: m.nama.trim(),
        tingkatan: m.tingkatan,
        kelas: m.kelas?.trim() || null,
        no_tel: m.no_tel?.trim() || null,
      })),
    );
    if (madUError) throw madUError;
  }

  return group as UsrahGroup;
}

/** Padam SATU sesi terus — sesi & kehadirannya SATU unit, tiada sebab arkib berasingan. */
export async function deleteSession(sessionId: string): Promise<void> {
  const { error } = await supabase.from('sekolah_usrah_sessions').delete().eq('id', sessionId);
  if (error) throw error;
}

export type GroupRemoveResult = { outcome: 'deleted' | 'archived' };

/**
 * Padam kumpulan KOSONG (tiada sesi langsung) terus; kumpulan yang ADA
 * sejarah sesi diARKIBKAN (`is_active=false`) sebaliknya — sejarah sesi dan
 * kehadirannya tidak boleh hilang hanya kerana kumpulan itu ditutup.
 */
export async function deleteOrArchiveGroup(groupId: string): Promise<GroupRemoveResult> {
  const { count, error: countError } = await supabase
    .from('sekolah_usrah_sessions')
    .select('id', { count: 'exact', head: true })
    .eq('group_id', groupId);
  if (countError) throw countError;

  if ((count ?? 0) > 0) {
    const { error } = await supabase.from('sekolah_usrah_groups').update({ is_active: false }).eq('id', groupId);
    if (error) throw error;
    return { outcome: 'archived' };
  }

  const { error } = await supabase.from('sekolah_usrah_groups').delete().eq('id', groupId);
  if (error) throw error;
  return { outcome: 'deleted' };
}

// =============================================================================
// Mad'u (senarai dalam perkaderan-group-detail.tsx)
// =============================================================================

export async function fetchMadU(groupId: string, includeInactive = false): Promise<UsrahMadU[]> {
  let query = supabase.from('sekolah_usrah_mad_u').select('*').eq('group_id', groupId);
  if (!includeInactive) query = query.eq('is_active', true);

  const { data, error } = await query.order('nama', { ascending: true });
  if (error) throw error;
  return (data as UsrahMadU[] | null) ?? [];
}

export async function addMadU(
  groupId: string,
  nama: string,
  tingkatan: string | null,
  kelas: string | null = null,
  noTel: string | null = null,
): Promise<UsrahMadU> {
  const { data, error } = await supabase
    .from('sekolah_usrah_mad_u')
    .insert({
      group_id: groupId,
      nama: nama.trim(),
      tingkatan: tingkatan?.trim() || null,
      kelas: kelas?.trim() || null,
      no_tel: noTel?.trim() || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as UsrahMadU;
}

/** Sunting butiran mad'u (admin Lajnah Perkaderan; RLS UPDATE). */
/** Tambah ramai mad'u sekali gus (satu permintaan). Nama kosong dan nama yang sudah ada dalam kumpulan dilangkau; pulangkan bilangan ditambah. */
export async function addMadUBulk(groupId: string, names: string[], tingkatan: string | null): Promise<number> {
  const existing = new Set((await fetchMadU(groupId, true)).map((m) => m.nama.trim().toLowerCase()));
  const rows: { group_id: string; nama: string; tingkatan: string | null }[] = [];
  for (const raw of names) {
    const nama = raw.trim();
    const key = nama.toLowerCase();
    if (nama.length < 2 || existing.has(key)) continue;
    existing.add(key);
    rows.push({ group_id: groupId, nama, tingkatan: tingkatan?.trim() || null });
  }
  if (rows.length === 0) return 0;
  const { error } = await supabase.from('sekolah_usrah_mad_u').insert(rows);
  if (error) throw error;
  return rows.length;
}

/** Betulkan rekod usrah sebelum garis import bagi satu mad'u (admin Lajnah / Super Admin). */
export async function setMadUAsas(madUId: string, hadir: number, jumlah: number): Promise<void> {
  const { error } = await supabase.rpc('perkaderan_set_asas', { p_mad_u: madUId, p_hadir: hadir, p_jumlah: jumlah });
  if (error) throw error;
}

export async function updateMadU(
  id: string,
  nama: string,
  tingkatan: string | null,
  kelas: string | null,
  noTel: string | null,
): Promise<void> {
  const { error } = await supabase
    .from('sekolah_usrah_mad_u')
    .update({ nama: nama.trim(), tingkatan: tingkatan?.trim() || null, kelas: kelas?.trim() || null, no_tel: noTel?.trim() || null })
    .eq('id', id);
  if (error) throw error;
}

/** Padam kekal (admin LAJNAH PERKADERAN sahaja) — rekod kehadiran mad'u itu turut hilang. */
export async function padamMadUKekal(id: string): Promise<void> {
  const { error } = await supabase.rpc('perkaderan_padam_mad_u', { p_id: id });
  if (error) throw error;
}

/** Nyahaktif oleh naqib; dipadam kekal automatik 6 bulan kemudian. */
export async function removeMadU(id: string): Promise<void> {
  const { error } = await supabase.from('sekolah_usrah_mad_u').update({ is_active: false }).eq('id', id);
  if (error) throw error;
}

// =============================================================================
// Sesi (senarai + borang dalam perkaderan-group-detail.tsx)
// =============================================================================

export async function fetchSessions(groupId: string): Promise<UsrahSession[]> {
  const { data, error } = await supabase
    .from('sekolah_usrah_sessions')
    .select('*')
    .eq('group_id', groupId)
    .order('session_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as UsrahSession[] | null) ?? [];
}

export async function fetchSession(id: string): Promise<UsrahSession | null> {
  const { data, error } = await supabase.from('sekolah_usrah_sessions').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as UsrahSession | null) ?? null;
}

export type SessionInput = {
  session_date: string;
  location_text: string | null;
  topik: string | null;
  partner_naqib_member_id?: string | null;
  /** Diabaikan bila `partner_naqib_member_id` null — DB kekalkan `true` sebagai lalai. */
  partner_naqib_hadir?: boolean;
  jenis: 'fikrah' | 'bonding';
  silibus_ids: string[];
  refleksi: string | null;
  /** Id naqib/naqibah kumpulan yang hadir sesi ini. */
  naqib_hadir_ids?: string[] | null;
  /** Nama naqib/naqibah jemputan (teks bebas). */
  naqib_jemputan?: string | null;
  /** 'HH:MM' (24 jam) atau null. Tidak lagi dihantar borang (tarikh sahaja); jika tiada, lajur DB tidak disentuh. */
  masa_mula?: string | null;
  masa_tamat?: string | null;
};

/** Sesi Fikrah kumpulan ini (selain `kecuali`) — untuk menanda silibus yang sudah dilaksanakan. */
export async function fetchSesiFikrahKumpulan(groupId: string, kecuali: string | null): Promise<{ topik: string | null; silibus_ids: string[] | null }[]> {
  const rows = await fetchSesiRingkas(groupId);
  return rows.filter((r) => r.jenis === 'fikrah' && r.id !== kecuali);
}

export type SesiRingkas = { id: string; session_date: string; jenis: 'fikrah' | 'bonding'; topik: string | null; silibus_ids: string[] | null; pencatat: string | null };

/** Sesi yang sudah dilapor untuk sesebuah kumpulan (sesiapa pencatatnya) — cegah pendua. Migration 203. */
export async function fetchSesiRingkas(groupId: string): Promise<SesiRingkas[]> {
  const { data, error } = await supabase.rpc('perkaderan_sesi_ringkas', { p_group: groupId });
  if (error) throw error;
  return (data as SesiRingkas[] | null) ?? [];
}

export type KumpulanRekod = {
  group_id: string;
  sekolah: string;
  tingkatan: string | null;
  no_kumpulan: number | null;
  sendiri: boolean;
  naqib: { id: string; nama: string; gen: string | null }[];
};

/** Semua kumpulan aktif (untuk memilih kumpulan yang hendak dilapor, termasuk kumpulan lain). Migration 203. */
export async function fetchKumpulanRekod(): Promise<KumpulanRekod[]> {
  const { data, error } = await supabase.rpc('perkaderan_kumpulan_rekod');
  if (error) throw error;
  return (data as KumpulanRekod[] | null) ?? [];
}

/** Sebab mad'u tidak hadir pada sesi (peta mad_u_id -> sebab). */
export async function fetchTidakHadir(sessionId: string): Promise<Record<string, string>> {
  const { data, error } = await supabase.from('sekolah_usrah_tidak_hadir').select('mad_u_id, sebab').eq('session_id', sessionId);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const r of (data as { mad_u_id: string; sebab: string }[] | null) ?? []) out[r.mad_u_id] = r.sebab;
  return out;
}

/** Gantikan senarai sebab tidak hadir sesi ini (hanya yang ada sebab). */
export async function saveTidakHadir(sessionId: string, entries: { mad_u_id: string; sebab: string }[]): Promise<void> {
  const { error: delError } = await supabase.from('sekolah_usrah_tidak_hadir').delete().eq('session_id', sessionId);
  if (delError) throw delError;
  const rows = entries.map((e) => ({ session_id: sessionId, mad_u_id: e.mad_u_id, sebab: e.sebab.trim().slice(0, 300) })).filter((r) => r.sebab.length > 0);
  if (rows.length === 0) return;
  const { error } = await supabase.from('sekolah_usrah_tidak_hadir').insert(rows);
  if (error) throw error;
}

export async function createSession(groupId: string, input: SessionInput): Promise<UsrahSession> {
  const { data: session } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from('sekolah_usrah_sessions')
    .insert({ group_id: groupId, ...input, recorded_by: session.user?.id ?? null })
    .select('*')
    .single();
  if (error) throw error;
  return data as UsrahSession;
}

export async function updateSession(id: string, input: SessionInput): Promise<UsrahSession> {
  const { data, error } = await supabase.from('sekolah_usrah_sessions').update(input).eq('id', id).select('*').single();
  if (error) throw error;
  return data as UsrahSession;
}

// =============================================================================
// Kehadiran — checkbox dalam borang sesi
// =============================================================================

/** Satu mad'u dalam senarai checkbox sesi, dengan status hadir semasa. */
export type AttendanceCandidate = {
  mad_u_id: string;
  nama: string;
  tingkatan: string | null;
  /** Mad'u ini sudah dibuang (`is_active=false`) tetapi kekal papar kerana ada rekod hadir sejarah pada sesi ini. */
  removed: boolean;
  hadir: boolean;
};

/**
 * Senarai checkbox bagi SATU sesi: mad'u AKTIF sekarang, PLUS mana-mana
 * mad'u yang sudah dibuang tetapi ada rekod hadir sejarah pada sesi INI —
 * sejarah kehadiran tidak pernah hilang daripada paparan, walaupun mad'u itu
 * sudah tiada dalam senarai aktif kumpulan.
 *
 * Sesi BAHARU (`sessionId === null`) hanya memulangkan mad'u aktif — belum
 * ada sebarang rekod kehadiran untuk digabungkan.
 */
export async function fetchAttendanceCandidates(groupId: string, sessionId: string | null): Promise<AttendanceCandidate[]> {
  const { data, error } = await supabase.rpc('perkaderan_madu_rekod', { p_group: groupId, p_session: sessionId });
  if (error) throw error;
  return ((data as { mad_u_id: string; nama: string; tingkatan: string | null; removed: boolean; hadir: boolean }[] | null) ?? [])
    .map((r) => ({ mad_u_id: r.mad_u_id, nama: r.nama, tingkatan: r.tingkatan, removed: r.removed, hadir: r.hadir }))
    .sort((a, b) => a.nama.localeCompare(b.nama, 'ms', { sensitivity: 'base' }));
}

/**
 * Selaraskan kehadiran sesi dengan set `presentMadUIds` yang ditanda dalam
 * borang — baris ditambah untuk yang baharu ditanda, dipadam untuk yang
 * dinyahtanda. Checkbox tidak ditanda TIDAK PERNAH menulis baris "tidak
 * hadir"; ia hanya memastikan baris itu tiada.
 */
export async function saveAttendance(sessionId: string, presentMadUIds: string[]): Promise<void> {
  const { data: existing, error: existingError } = await supabase
    .from('sekolah_usrah_attendance')
    .select('mad_u_id')
    .eq('session_id', sessionId);
  if (existingError) throw existingError;

  const existingIds = new Set(((existing as { mad_u_id: string }[] | null) ?? []).map((row) => row.mad_u_id));
  const nextIds = new Set(presentMadUIds);

  const toInsert = [...nextIds].filter((id) => !existingIds.has(id));
  const toDelete = [...existingIds].filter((id) => !nextIds.has(id));

  if (toInsert.length > 0) {
    const { error } = await supabase
      .from('sekolah_usrah_attendance')
      .insert(toInsert.map((mad_u_id) => ({ session_id: sessionId, mad_u_id })));
    if (error) throw error;
  }

  if (toDelete.length > 0) {
    const { error } = await supabase
      .from('sekolah_usrah_attendance')
      .delete()
      .eq('session_id', sessionId)
      .in('mad_u_id', toDelete);
    if (error) throw error;
  }
}

// =============================================================================
// Eksport (admin/perkaderan-groups.tsx)
// =============================================================================

/** `month`/`year` null = tiada tapisan (semua). */
export async function fetchPerkaderanExport(
  groupId: string | null,
  month: number | null = null,
  year: number | null = null,
): Promise<PerkaderanExport> {
  const { data, error } = await supabase.rpc('perkaderan_export', { p_group_id: groupId, p_month: month, p_year: year });
  if (error) throw error;
  return (data as PerkaderanExport | null) ?? { ringkasan_sesi: [], kehadiran_terperinci: [] };
}

// =============================================================================
// Navigasi 3-peringkat admin: Naqib -> Sesi -> Butiran (butiran reuse
// usrah-session-form.tsx sedia ada, tiada fungsi tambahan diperlukan untuknya)
// =============================================================================

/** PERINGKAT 1 — senarai naqib, digabung merentasi semua kumpulan setiap satu. */
export async function fetchNaqibOverview(): Promise<NaqibOverview[]> {
  const { data, error } = await supabase.rpc('perkaderan_naqib_overview');
  if (error) throw error;
  return (data as NaqibOverview[] | null) ?? [];
}

/** PERINGKAT 2 — semua sesi SATU naqib, merentasi semua kumpulannya. */
export async function fetchNaqibSessions(naqibMemberId: string): Promise<NaqibSessionRow[]> {
  const { data, error } = await supabase.rpc('perkaderan_naqib_sessions', { p_naqib_member_id: naqibMemberId });
  if (error) throw error;
  return (data as NaqibSessionRow[] | null) ?? [];
}

// =============================================================================
// "Sesi Lampau" — naqib melihat sejarah sesinya SENDIRI (VIEW-ONLY, Hub Admin)
// =============================================================================

type SessionEmbedRow = {
  id: string;
  group_id: string;
  session_date: string;
  location_text: string | null;
  topik: string | null;
  partner_naqib_member_id: string | null;
  partner_naqib_hadir: boolean;
  group: { sekolah: string } | { sekolah: string }[] | null;
};

function embeddedSekolah(group: SessionEmbedRow['group']): string {
  if (!group) return '';
  return Array.isArray(group) ? (group[0]?.sekolah ?? '') : group.sekolah;
}

/**
 * Sesi naqib SENDIRI merentasi SEMUA kumpulannya — disenaraikan terus (bukan
 * RPC) kerana RLS `sekolah_usrah_sessions`/`sekolah_usrah_groups` sudah
 * membenarkan bacaan baris sendiri. `naqib_member_id` ditapis EKSPLISIT
 * (bukan bergantung semata-mata pada RLS) supaya seorang naqib yang KEBETULAN
 * turut admin/Super Admin tidak nampak sesi naqib LAIN di seksyen "sesi saya".
 */
export async function fetchMySessionsAcrossGroups(): Promise<MySessionRow[]> {
  const memberId = await fetchMyMemberId();
  if (!memberId) return [];

  const { data, error } = await supabase
    .from('sekolah_usrah_sessions')
    .select(
      'id, group_id, session_date, location_text, topik, partner_naqib_member_id, partner_naqib_hadir, group:sekolah_usrah_groups!inner(sekolah, naqib_member_id)',
    )
    .eq('group.naqib_member_id', memberId)
    .order('session_date', { ascending: false });
  if (error) throw error;

  return ((data as SessionEmbedRow[] | null) ?? []).map((row) => ({
    id: row.id,
    group_id: row.group_id,
    session_date: row.session_date,
    location_text: row.location_text,
    topik: row.topik,
    partner_naqib_member_id: row.partner_naqib_member_id,
    partner_naqib_hadir: row.partner_naqib_hadir,
    sekolah: embeddedSekolah(row.group),
  }));
}

/** Butiran PENUH satu sesi untuk paparan VIEW-ONLY sahaja — tiada senarai calon/checkbox. */
export async function fetchSessionViewDetail(sessionId: string): Promise<SessionViewDetail> {
  const [sessionResult, attendanceResult] = await Promise.all([
    supabase
      .from('sekolah_usrah_sessions')
      .select('*, group:sekolah_usrah_groups(sekolah)')
      .eq('id', sessionId)
      .single(),
    supabase.from('sekolah_usrah_attendance').select('mad_u:sekolah_usrah_mad_u(nama, tingkatan)').eq('session_id', sessionId),
  ]);
  if (sessionResult.error) throw sessionResult.error;
  if (attendanceResult.error) throw attendanceResult.error;

  const row = sessionResult.data as UsrahSession & { group: { sekolah: string } | { sekolah: string }[] | null };
  type MadURef = { nama: string; tingkatan: string | null };
  const attendeeRows = (attendanceResult.data as unknown as { mad_u: MadURef | MadURef[] | null }[] | null) ?? [];

  const attendees = attendeeRows
    .map((r) => (Array.isArray(r.mad_u) ? (r.mad_u[0] ?? null) : r.mad_u))
    .filter((mu): mu is MadURef => mu !== null)
    .sort((a, b) => a.nama.localeCompare(b.nama, 'ms', { sensitivity: 'base' }));

  return {
    session: row,
    sekolah: embeddedSekolah(row.group),
    attendees,
  };
}

// =============================================================================
// Struktur kumpulan: sekolah > tingkatan > kumpulan > naqib (migration 182)
// =============================================================================

export type PerkaderanSekolah = { id: string; nama: string };
export type PerkaderanSlot = {
  group_id: string;
  tingkatan: string;
  no_kumpulan: number;
  naqib_id: string;
  naqib_nama: string;
  partner_id: string | null;
  partner_nama: string | null;
  tambahan_ids: string[];
  tambahan_nama: string | null;
  madu: number;
};

export async function fetchSekolahList(): Promise<PerkaderanSekolah[]> {
  const { data, error } = await supabase.from('perkaderan_sekolah').select('id, nama').order('nama');
  if (error) throw error;
  return (data as PerkaderanSekolah[] | null) ?? [];
}

export async function addSekolah(nama: string): Promise<void> {
  const { error } = await supabase.from('perkaderan_sekolah').insert({ nama: nama.trim() });
  if (error) throw error;
}

export async function removeSekolah(id: string): Promise<void> {
  const { error } = await supabase.rpc('perkaderan_sekolah_padam', { p_id: id });
  if (error) throw error;
}

/** `programId` = kumpulan program (tahun) itu, termasuk yang sudah diarkibkan bila ia bukan program semasa; tanpanya = kumpulan aktif. */
export async function fetchSlots(sekolah: string, programId: string | null = null): Promise<PerkaderanSlot[]> {
  const { data, error } = await supabase.rpc('perkaderan_slots', { p_sekolah: sekolah, p_program: programId });
  if (error) throw error;
  return (data as PerkaderanSlot[] | null) ?? [];
}

export async function assignSlot(args: {
  sekolah: string;
  tingkatan: string;
  no: number;
  naqibId: string;
  partnerId: string | null;
  tambahanIds?: string[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('perkaderan_slot_assign', {
    p_sekolah: args.sekolah,
    p_tingkatan: args.tingkatan,
    p_no: args.no,
    p_naqib: args.naqibId,
    p_partner: args.partnerId,
    p_tambahan: args.tambahanIds ?? [],
  });
  if (error) throw error;
  // RPC memulangkan id kumpulan (dicipta atau dikemas kini).
  return data as string;
}

/** Nama naqib yang merekod setiap sesi kumpulan (peta `session_id` -> nama). Sesi import tiada pencatat. Migration 201. */
export async function fetchSessionPencatat(groupId: string): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc('perkaderan_sesi_pencatat', { p_group: groupId });
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const row of (data as { session_id: string; nama: string }[] | null) ?? []) out[row.session_id] = row.nama;
  return out;
}

/** Bilangan mad'u hadir bagi setiap sesi (satu pertanyaan) — untuk sejarah sesi naqib. */
export async function fetchAttendanceCounts(sessionIds: string[]): Promise<Record<string, number>> {
  if (sessionIds.length === 0) return {};
  const { data, error } = await supabase.from('sekolah_usrah_attendance').select('session_id').in('session_id', sessionIds);
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const row of (data as { session_id: string }[] | null) ?? []) counts[row.session_id] = (counts[row.session_id] ?? 0) + 1;
  return counts;
}


// =============================================================================
// Tetamu sesi (mad'u kumpulan lain / orang tidak berdaftar yang hadir) — migration 191
// =============================================================================

export type SessionTetamu = { id: string; mad_u_id: string | null; nama: string };

export type MaduLainHasil = { mad_u_id: string; nama: string; sekolah: string; tingkatan: string | null; no_kumpulan: number | null };

export async function fetchSessionTetamu(sessionId: string): Promise<SessionTetamu[]> {
  const { data, error } = await supabase
    .from('sekolah_usrah_tetamu')
    .select('id, mad_u_id, nama, mad_u:sekolah_usrah_mad_u(nama)')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  type Row = { id: string; mad_u_id: string | null; nama: string | null; mad_u: { nama: string } | { nama: string }[] | null };
  return ((data as Row[] | null) ?? []).map((row) => {
    const joined = Array.isArray(row.mad_u) ? row.mad_u[0] : row.mad_u;
    return { id: row.id, mad_u_id: row.mad_u_id, nama: row.nama ?? joined?.nama ?? '(mad\'u dipadam)' };
  });
}

export async function cariMaduLain(groupId: string, q: string): Promise<MaduLainHasil[]> {
  const { data, error } = await supabase.rpc('perkaderan_cari_madu_lain', { p_group_id: groupId, p_q: q });
  if (error) throw error;
  return (data as MaduLainHasil[] | null) ?? [];
}

/** Segerakkan tetamu sesi: tambah yang baharu, buang yang dinyahpilih. `nextMadU` = mad'u kumpulan lain; `nextNama` = nama bebas. */
export async function saveSessionTetamu(sessionId: string, nextMadU: string[], nextNama: string[]): Promise<void> {
  const current = await fetchSessionTetamu(sessionId);
  const keepMadU = new Set(nextMadU);
  const keepNama = new Set(nextNama.map((n) => n.trim().toLowerCase()));

  const toDelete = current.filter((t) => (t.mad_u_id ? !keepMadU.has(t.mad_u_id) : !keepNama.has(t.nama.trim().toLowerCase()))).map((t) => t.id);
  if (toDelete.length > 0) {
    const { error } = await supabase.from('sekolah_usrah_tetamu').delete().in('id', toDelete);
    if (error) throw error;
  }

  const haveMadU = new Set(current.filter((t) => t.mad_u_id).map((t) => t.mad_u_id as string));
  const haveNama = new Set(current.filter((t) => !t.mad_u_id).map((t) => t.nama.trim().toLowerCase()));
  const rows = [
    ...nextMadU.filter((id) => !haveMadU.has(id)).map((id) => ({ session_id: sessionId, mad_u_id: id })),
    ...[...new Set(nextNama.map((n) => n.trim()))].filter((n) => n.length >= 2 && !haveNama.has(n.toLowerCase())).map((n) => ({ session_id: sessionId, nama: n })),
  ];
  if (rows.length > 0) {
    const { error } = await supabase.from('sekolah_usrah_tetamu').insert(rows);
    if (error) throw error;
  }
}

// =============================================================================
// Laporan untuk kumpulan lain (migration 204)
// =============================================================================

export type SesiLaporanLain = {
  id: string;
  group_id: string;
  session_date: string;
  jenis: 'fikrah' | 'bonding';
  topik: string | null;
  location_text: string | null;
  sekolah: string;
  tingkatan: string | null;
  no_kumpulan: number | null;
};

/** Sesi yang saya rekod untuk kumpulan yang bukan kumpulan saya. */
export async function fetchSesiLaporanLain(): Promise<SesiLaporanLain[]> {
  const { data, error } = await supabase.rpc('perkaderan_sesi_laporan_lain');
  if (error) throw error;
  return (data as SesiLaporanLain[] | null) ?? [];
}

/** Padam sesi yang saya rekod sendiri (kehadiran ikut padam). Gagal jika tiada baris dipadam (bukan milik saya). */
export async function deleteSesiSendiri(id: string): Promise<void> {
  const { data, error } = await supabase.from('sekolah_usrah_sessions').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('Sesi tidak dapat dipadam.');
}
