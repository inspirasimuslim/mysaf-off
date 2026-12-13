import { useEffect, useState } from 'react';

import { fetchDepartments } from './admin';
import { KAWASAN_USRAH_OPTIONS } from '@/types/database';

import { NGO_DEPARTMENT } from './ngo';
import { usePermissions } from './permissions';

/**
 * Department yang memiliki modul Senarai Ahli.
 *
 * Nama ini mesti sepadan dengan `can_view_members()` / `can_edit_members()`
 * dalam `20260906000002_members.sql` — app dan RLS menyemak department yang
 * SAMA, cuma di lapisan berbeza.
 */
export const DATA_DEPARTMENT = 'JABATAN DATA & SUMBER MANUSIA';

export type DepartmentAccess = {
  loading: boolean;
  canView: boolean;
  canEdit: boolean;
};

/**
 * Terjemah nama department kepada kebenaran pengguna semasa.
 *
 * `usePermissions` menyimpan assignment mengikut `department_id`, sedangkan
 * modul merujuk department mengikut nama — jadi senarai department perlu dibaca
 * sekali untuk merapatkan kedua-duanya.
 *
 * Ini kawalan UI semata-mata. Bila bacaan gagal, kebenaran ditolak (`false`)
 * dan RLS tetap menjadi penentu muktamad di Supabase.
 */
export function useDepartmentAccess(name: string): DepartmentAccess {
  const { loading: permissionsLoading, isSuperAdmin, canView, canEdit } = usePermissions();

  const [departmentId, setDepartmentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const departments = await fetchDepartments();
        if (!active) return;
        setDepartmentId(departments.find((row) => row.name === name)?.id ?? null);
      } catch {
        // Kegagalan bacaan tidak boleh membuka akses — biarkan id kekal null.
        if (active) setDepartmentId(null);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [name]);

  // Super Admin melangkaui department, jadi tidak perlu menunggu senarai dibaca.
  if (!permissionsLoading && isSuperAdmin()) {
    return { loading: false, canView: true, canEdit: true };
  }

  if (permissionsLoading || loading) {
    return { loading: true, canView: false, canEdit: false };
  }

  if (!departmentId) return { loading: false, canView: false, canEdit: false };

  return { loading: false, canView: canView(departmentId), canEdit: canEdit(departmentId) };
}

/** Pintasan untuk modul Senarai Ahli. */
export function useMemberAccess(): DepartmentAccess {
  return useDepartmentAccess(DATA_DEPARTMENT);
}

/**
 * Department yang memiliki modul Usrah.
 *
 * Sama seperti `DATA_DEPARTMENT`, nama ini mesti sepadan dengan
 * `can_view_usrah()` / `can_edit_usrah()` dalam
 * `20260906000008_usrah_monthly_attendance.sql`.
 */
export const TARBIAH_DEPARTMENT = 'LAJNAH TARBIAH';

/** Pintasan untuk modul Usrah. */
export function useUsrahAccess(): DepartmentAccess {
  return useDepartmentAccess(TARBIAH_DEPARTMENT);
}

/**
 * Department yang memiliki modul Program am.
 *
 * Mesti sepadan dengan `event_department('program')` dalam
 * `20260907000011_event_types.sql`. Usrah dan Program berkongsi satu table
 * tetapi bukan satu pemilik — seorang admin boleh memegang satu tanpa yang
 * satu lagi.
 */
export const SETIAUSAHA_DEPARTMENT = 'JABATAN SETIAUSAHA';

/** Pintasan untuk modul Program am. */
export function useProgramAccess(): DepartmentAccess {
  return useDepartmentAccess(SETIAUSAHA_DEPARTMENT);
}

/**
 * Department yang memiliki modul Yuran.
 *
 * Sama seperti department lain, nama ini mesti sepadan dengan
 * `can_view_yuran()` / `can_edit_yuran()` dalam `20260907000014_yuran.sql`.
 */
export const BENDAHARI_DEPARTMENT = 'BENDAHARI';

/** Pintasan untuk modul Yuran. */
export function useYuranAccess(): DepartmentAccess {
  return useDepartmentAccess(BENDAHARI_DEPARTMENT);
}

/**
 * Department yang memiliki modul Sumbangan PIPIS ASET.
 *
 * Bukan BENDAHARI walaupun kedua-duanya menyentuh wang: yuran ialah hutang
 * keahlian, PIPIS ialah dana aset. Nama ini mesti sepadan dengan
 * `can_view_pipis()` / `can_edit_pipis()` dalam `20260912000015_pipis.sql`.
 */
export const EKONOMI_DEPARTMENT = 'LAJNAH EKONOMI DAN ASET';

/** Pintasan untuk modul PIPIS ASET. */
export function usePipisAccess(): DepartmentAccess {
  return useDepartmentAccess(EKONOMI_DEPARTMENT);
}

/**
 * Department yang memiliki modul Aktiviti Terbaik (penarafan ahli & generasi).
 *
 * Mesti sepadan dengan semakan `has_department_access()` dalam
 * `member_activity_score()` / `generasi_terbaik()` —
 * `20260915000034_activity_ranking.sql`.
 */
export const PEMBANGUNAN_GENERASI_DEPARTMENT = 'LAJNAH PEMBANGUNAN GENERASI';

/** Pintasan untuk modul Aktiviti Terbaik. */
export function useGenerasiAccess(): DepartmentAccess {
  return useDepartmentAccess(PEMBANGUNAN_GENERASI_DEPARTMENT);
}

/**
 * Department yang memiliki modul Usrah Sekolah (Naqib/Naqibah).
 *
 * Mesti sepadan dengan `can_view_perkaderan()` / `can_edit_perkaderan()`
 * dalam `20260922000050_sekolah_usrah.sql`. Naqib aktif mendapat akses
 * berasingan kepada kumpulan SENDIRI sahaja — lihat `isActiveNaqib()` dalam
 * `usePermissions()` — tanpa perlu memegang department ini.
 */
export const PERKADERAN_DEPARTMENT = 'LAJNAH PERKADERAN';

/**
 * Mesti sepadan dengan `can_view_health()` dalam
 * `20260929000085_member_health_issues.sql` dan `members_export_kesihatan()`
 * dalam `20260929000095_member_export_sheets.sql`, seperti diubah oleh
 * `20261013000149_kesihatan_department_khusus.sql`.
 *
 * Department KHUSUS — sengaja BUKAN `LAJNAH KEBAJIKAN` (admin umum data ahli).
 */
export const KESIHATAN_DEPARTMENT = 'KESIHATAN AHLI';

/**
 * Department KHUSUS yang mengurus Permohonan Zakat (migration 148).
 *
 * Sengaja BUKAN `LAJNAH KEBAJIKAN` — admin Kebajikan yang mengurus data ahli
 * tidak otomatik melihat permohonan zakat. Mesti sepadan dengan
 * `can_view_bantuan_admin()` / `can_decide_bantuan()` dalam
 * `20261013000148_permohonan_bantuan.sql`. Tugaskan admin melalui Hub Admin.
 */
export const ZAKAT_DEPARTMENT = 'TABUNG ZAKAT';

/** Pintasan untuk modul Permohonan Zakat (TABUNG ZAKAT). */
export function useZakatAccess(): DepartmentAccess {
  return useDepartmentAccess(ZAKAT_DEPARTMENT);
}

/** Pintasan untuk data Kesihatan ahli (KESIHATAN AHLI). */
export function useKesihatanAccess(): DepartmentAccess {
  return useDepartmentAccess(KESIHATAN_DEPARTMENT);
}

/**
 * Lajnah Perkaderan dipecahkan kepada TIGA department (migration 205):
 *   - `LAJNAH PERKADERAN` (dipaparkan sebagai "MT") — Ranking, Statistik, Result dan lain-lain yang tinggal;
 *     MT ialah SUPERSET (boleh melihat/menyunting semua yang Usrah dan Tamrin boleh).
 *   - `LAJNAH PERKADERAN - JABATAN USRAH` — Urus Kumpulan, Pantauan, Silibus Fikrah, Analisa Usrah.
 *   - `LAJNAH PERKADERAN - JABATAN TAMRIN` — Program & Tamrin.
 * Mesti sepadan dengan `can_*_perkaderan_usrah()` / `can_*_perkaderan_tamrin()` dalam
 * `20261213000205_perkaderan_tiga_department.sql`.
 */
export const PERKADERAN_USRAH_DEPARTMENT = 'LAJNAH PERKADERAN - JABATAN USRAH';
export const PERKADERAN_TAMRIN_DEPARTMENT = 'LAJNAH PERKADERAN - JABATAN TAMRIN';

function gabungAkses(a: DepartmentAccess, b: DepartmentAccess): DepartmentAccess {
  if (a.loading || b.loading) return { loading: true, canView: false, canEdit: false };
  return { loading: false, canView: a.canView || b.canView, canEdit: a.canEdit || b.canEdit };
}

/** MT sahaja (Ranking, Statistik, Result, Laluan 3K). Sama seperti akses lama `LAJNAH PERKADERAN`. */
export function usePerkaderanMTAccess(): DepartmentAccess {
  return useDepartmentAccess(PERKADERAN_DEPARTMENT);
}

/** Jabatan Usrah ATAU MT. */
export function usePerkaderanUsrahAccess(): DepartmentAccess {
  const mt = useDepartmentAccess(PERKADERAN_DEPARTMENT);
  const usrah = useDepartmentAccess(PERKADERAN_USRAH_DEPARTMENT);
  return gabungAkses(mt, usrah);
}

/** Jabatan Tamrin ATAU MT. */
export function usePerkaderanTamrinAccess(): DepartmentAccess {
  const mt = useDepartmentAccess(PERKADERAN_DEPARTMENT);
  const tamrin = useDepartmentAccess(PERKADERAN_TAMRIN_DEPARTMENT);
  return gabungAkses(mt, tamrin);
}

/**
 * Akses modul Usrah yang sedar-kawasan (migration 147).
 *
 * `canView`/`canEdit` benar bagi admin LAJNAH TARBIAH/Super Admin (SEMUA kawasan)
 * ATAU admin kawasan (kawasan dilantik sahaja). Skrin yang memakainya
 * mendapat baris yang sudah ditapis oleh RLS/RPC; `kawasanOptions` ialah
 * senarai kawasan yang boleh dipilih apabila MENCIPTA sesuatu (admin kawasan
 * tidak boleh mencipta untuk kawasan lain — pangkalan data menolaknya juga).
 *
 * Bukan pengganti `useUsrahAccess()`: skrin yang tetap eksklusif Lajnah Tarbiah
 * (kehadiran bulanan, import pukal, pelantikan rais) terus memakai yang asal.
 */
export function useUsrahKawasanAccess() {
  const dept = useUsrahAccess();
  const { loading: permissionsLoading, kawasanAreas } = usePermissions();

  const loading = dept.loading || permissionsLoading;
  const editAll = dept.canEdit;

  return {
    loading,
    canView: dept.canView || kawasanAreas.length > 0,
    canEdit: dept.canEdit || kawasanAreas.length > 0,
    /** Boleh melihat SEMUA kawasan (Lajnah Tarbiah/Super Admin) — laporan tahunan merentas kawasan hanya untuk mereka. */
    viewAll: dept.canView,
    /** `true` jika boleh melihat/menyunting SEMUA kawasan (Lajnah Tarbiah/Super Admin). */
    editAll,
    areas: kawasanAreas,
    kawasanOptions: editAll
      ? KAWASAN_USRAH_OPTIONS
      : KAWASAN_USRAH_OPTIONS.filter((option) => kawasanAreas.includes(option.value)),
  };
}

/** Pintasan untuk modul NGO Rasmi (department LAJNAH PEMBANGUNAN NGO). */
export function useNgoAccess(): DepartmentAccess {
  return useDepartmentAccess(NGO_DEPARTMENT);
}

/** Department pemilik permohonan Majlis Baitul Muslim (MBM) — mesti sepadan dengan `can_view_mbm_admin()` (migration 171). */
export const MBM_DEPARTMENT = 'MAJLIS BAITUL MUSLIM';

export function useMbmAccess(): DepartmentAccess {
  return useDepartmentAccess(MBM_DEPARTMENT);
}
