import { useCallback, useEffect, useState } from 'react';

import { toMalayErrorVerbose } from './errors';
import { fetchPrograms, type PerkaderanProgram } from './perkaderan-program';

/**
 * Program semasa = program AKTIF bertahun tertinggi — sama seperti `perkaderan_program_resolve(null)`
 * di pangkalan data, supaya apa yang dipilih di skrin sepadan dengan apa yang RPC anggap "semasa".
 */
export function programSemasa(programs: PerkaderanProgram[]): PerkaderanProgram | null {
  return [...programs].filter((p) => p.aktif).sort((a, b) => b.tahun - a.tahun)[0] ?? null;
}

export function programUntukTahun(programs: PerkaderanProgram[], tahun: number): PerkaderanProgram | null {
  return programs.find((p) => p.tahun === tahun) ?? null;
}

/**
 * Senarai program (satu setiap tahun) dan program yang dipilih. Tahun baharu muncul sendiri
 * sebaik program tahun itu ditambah di Program & Tamrin — tiada senarai tahun tetap dalam kod.
 */
export function usePerkaderanProgram(enabled: boolean) {
  const [programs, setPrograms] = useState<PerkaderanProgram[]>([]);
  const [dipilih, setDipilih] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPrograms(await fetchPrograms());
    } catch (caught) {
      setError(toMalayErrorVerbose(caught, 'Gagal memuatkan senarai program.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  const semasa = programSemasa(programs);
  const program = programs.find((p) => p.id === dipilih) ?? semasa ?? programs[0] ?? null;

  return { programs, program, semasa, setProgramId: setDipilih, loading, error, reload };
}
