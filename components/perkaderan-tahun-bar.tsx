import { TabBar } from '@/components/ui/tab-bar';
import type { PerkaderanProgram } from '@/lib/perkaderan-program';

/** Pilihan tahun program. Tidak dipaparkan selagi hanya ada satu tahun. */
export function ProgramTahunBar({
  programs,
  value,
  onChange,
}: {
  programs: PerkaderanProgram[];
  value: string | null;
  onChange: (programId: string) => void;
}) {
  if (programs.length < 2 || !value) return null;
  return <TabBar value={value} options={programs.map((p) => ({ value: p.id, label: 'Tahun ' + p.tahun }))} onChange={onChange} />;
}
