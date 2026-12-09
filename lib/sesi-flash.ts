/**
 * Mesej ringkas yang dibawa daripada borang sesi usrah ke halaman Urus Sesi selepas simpan, bersama kumpulan
 * yang baru direkod supaya halaman itu memaparkan kumpulan yang sama. Disimpan dalam memori dan dibaca SEKALI
 * (`ambil` mengosongkannya), jadi ia tidak muncul semula pada lawatan seterusnya.
 */
export type SesiFlash = { mesej: string; groupId: string };

let pesan: SesiFlash | null = null;

export const sesiFlash = {
  set(mesej: string, groupId: string): void {
    pesan = { mesej, groupId };
  },
  ambil(): SesiFlash | null {
    const nilai = pesan;
    pesan = null;
    return nilai;
  },
};
