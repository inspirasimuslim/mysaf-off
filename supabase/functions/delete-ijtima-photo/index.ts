import { CORS_HEADERS, RequestError, adminClient, json, readJson, requireIjtimaManager, text } from '../_shared/admin.ts';
import { deleteFileFromDrive, getDriveAccessToken } from '../_shared/google-drive.ts';

/**
 * Padam SATU gambar laporan IG — fail Drive DAN rekod. Kebenaran = `ijtima_can_manage`
 * bagi laporan pemilik gambar itu (Rais/Raisah generasi itu atau admin LPG can_edit).
 * Rekod DB TIDAK disentuh jika padam di Drive gagal.
 */
const LOG_TAG = '[DeleteIjtimaPhoto]';

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    if (request.method !== 'POST') throw new RequestError('Kaedah tidak dibenarkan.', 405);

    const body = await readJson(request);
    const photoId = text(body.photo_id);
    if (!photoId) throw new RequestError('photo_id diperlukan.');

    const admin = adminClient();
    const { data: photo, error: photoError } = await admin
      .from('ijtima_generasi_photos')
      .select('id, ijtima_id, drive_file_id')
      .eq('id', photoId)
      .maybeSingle();
    if (photoError) throw new RequestError('Gagal membaca rekod gambar.', 500);
    if (!photo) throw new RequestError('Gambar tidak dijumpai.', 404);

    await requireIjtimaManager(request, photo.ijtima_id as string);

    try {
      const accessToken = await getDriveAccessToken();
      await deleteFileFromDrive(accessToken, photo.drive_file_id as string);
    } catch (caught) {
      console.error(LOG_TAG, 'gagal padam fail Drive, rekod DB TIDAK disentuh:', caught);
      throw new RequestError('Gagal padam gambar dari storan, cuba lagi.', 502);
    }

    const { error: deleteError } = await admin.from('ijtima_generasi_photos').delete().eq('id', photoId);
    if (deleteError) throw new RequestError('Fail dipadam dari Drive tetapi rekod gagal dipadam.', 500);

    return json({ deleted: true });
  } catch (caught) {
    if (caught instanceof RequestError) return json({ error: caught.message }, caught.status);
    console.error(LOG_TAG, 'ralat tidak dijangka:', caught);
    return json({ error: 'Ralat tidak dijangka pada pelayan.' }, 500);
  }
});
