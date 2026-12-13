import { supabase } from "@/lib/supabase";

export type RumusanMadU = {
  mad_u_id: string;
  nama: string;
  sekolah: string;
  tingkatan: string;
  no_kumpulan: number | null;
  naqib: string[];
  usrah_hadir: number;
  usrah_jumlah: number;
  taq: boolean;
  tampenor: boolean;
  qtc: boolean;
  mata: number;
};

export type RumusanMadURank = RumusanMadU & { rank: number; tamrin: number };

/** Mad'u aktif program semasa. Mata = usrah dihadiri + TAQ + Tampenor + QTC (sama dengan Ranking Tamrin 3K). */
export async function fetchRumusanMadU(): Promise<RumusanMadU[]> {
  const { data, error } = await supabase.rpc("perkaderan_rumusan_madu");
  if (error) throw error;
  return ((data as RumusanMadU[] | null) ?? []).map((r) => ({
    ...r,
    naqib: r.naqib ?? [],
    usrah_hadir: Number(r.usrah_hadir),
    usrah_jumlah: Number(r.usrah_jumlah),
    mata: Number(r.mata),
  }));
}

/** Kedudukan global: mata tertinggi dahulu, kemudian usrah dihadiri; seri berkongsi kedudukan. */
export function rankMadU(rows: RumusanMadU[]): RumusanMadURank[] {
  const sorted = rows
    .map((r) => ({
      ...r,
      tamrin: Number(r.taq) + Number(r.tampenor) + Number(r.qtc),
      rank: 0,
    }))
    .sort(
      (a, b) =>
        b.mata - a.mata ||
        b.usrah_hadir - a.usrah_hadir ||
        a.nama.localeCompare(b.nama),
    );
  let prev: RumusanMadURank | null = null;
  sorted.forEach((r, i) => {
    r.rank =
      prev && prev.mata === r.mata && prev.usrah_hadir === r.usrah_hadir
        ? prev.rank
        : i + 1;
    prev = r;
  });
  return sorted;
}
