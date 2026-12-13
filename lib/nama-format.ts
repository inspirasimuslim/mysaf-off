const KECIL = new Set(["bin", "binti", "bt", "bte", "b", "ibni", "a/l", "a/p"]);

/**
 * Seragamkan nama orang untuk paparan: "NIK NUR AMIRAH BT MOHD ASMAWI" -> "Nik Nur Amirah bt Mohd Asmawi".
 * Data sedia ada bercampur HURUF BESAR / huruf kecil kerana diimport daripada sumber berbeza. Hanya paparan; nilai asal tidak diubah.
 */
export function namaTajuk(nama: string | null | undefined): string {
  if (!nama) return "";
  return nama
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => {
      if (i > 0 && KECIL.has(w)) return w;
      return w.replace(/(^|[-(])([a-z])/g, (_m, a, b) => a + b.toUpperCase());
    })
    .join(" ");
}
