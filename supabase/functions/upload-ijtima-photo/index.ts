import { CORS_HEADERS, RequestError, adminClient, json, readJson, requireIjtimaManager, text } from '../_shared/admin.ts';
import { deleteFileFromDrive, findOrCreateEventFolder, getDriveAccessToken, uploadFileToDrive } from '../_shared/google-drive.ts';

/**
 * Muat naik SATU gambar laporan Ijtima' Generasi (IG) ke Google Drive Shared Drive
 * (migration 208). Hanya Rais/Raisah generasi itu atau admin LPG can_edit/Super Admin
 * (`ijtima_can_manage`). Subfolder "IG <generasi> - <tarikh>" dicipta pada muat naik
 * pertama dan disimpan pada `ijtima_generasi.drive_folder_id`.
 */

const MAX_BASE64_LENGTH = 8_000_000; // ~6MB bait mentah — gambar dimampatkan di klien.
const MAX_PHOTOS_PER_REPORT = 30;
const LOG_TAG = '[UploadIjtimaPhoto]';

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  try {
    if (request.method !== 'POST') throw new RequestError('Kaedah tidak dibenarkan.', 405);

    const body = await readJson(request);
    const ijtimaId = text(body.ijtima_id);
    const imageBase64 = text(body.image_base64);
    if (!ijtimaId) throw new RequestError('ijtima_id diperlukan.');
    if (!imageBase64) throw new RequestError('image_base64 diperlukan.');
    if (imageBase64.length > MAX_BASE64_LENGTH) throw new RequestError('Gambar terlalu besar. Sila cuba gambar lain.');

    const callerId = await requireIjtimaManager(request, ijtimaId);

    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(imageBase64), (char) => char.charCodeAt(0));
    } catch {
      throw new RequestError('image_base64 tidak sah.');
    }
    if (bytes.length < 2 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      throw new RequestError('Gambar mesti format JPEG.');
    }

    const admin = adminClient();

    const { data: report, error: reportError } = await admin
      .from('ijtima_generasi')
      .select('id, generasi, tarikh, drive_folder_id')
      .eq('id', ijtimaId)
      .maybeSingle();
    if (reportError) throw new RequestError('Gagal membaca laporan.', 500);
    if (!report) throw new RequestError('Laporan tidak dijumpai.', 404);

    const { count, error: countError } = await admin
      .from('ijtima_generasi_photos')
      .select('id', { count: 'exact', head: true })
      .eq('ijtima_id', ijtimaId);
    if (countError) throw new RequestError('Gagal menyemak bilangan gambar.', 500);
    if ((count ?? 0) >= MAX_PHOTOS_PER_REPORT) {
      throw new RequestError('Had ' + MAX_PHOTOS_PER_REPORT + ' gambar bagi satu laporan telah dicapai.');
    }

    const accessToken = await getDriveAccessToken();

    let folderId = report.drive_folder_id as string | null;
    if (!folderId) {
      folderId = await findOrCreateEventFolder(accessToken, 'IG ' + report.generasi + ' - ' + report.tarikh);
      const { error: folderUpdateError } = await admin
        .from('ijtima_generasi')
        .update({ drive_folder_id: folderId })
        .eq('id', ijtimaId);
      if (folderUpdateError) console.error(LOG_TAG, 'Gagal simpan drive_folder_id:', folderUpdateError.message);
    }

    const fileName = 'ig-' + Date.now() + '-' + crypto.randomUUID().slice(0, 8) + '.jpg';
    const driveFileId = await uploadFileToDrive(accessToken, folderId, fileName, 'image/jpeg', bytes);

    const { data: inserted, error: insertError } = await admin
      .from('ijtima_generasi_photos')
      .insert({ ijtima_id: ijtimaId, drive_file_id: driveFileId, uploaded_by: callerId })
      .select('id')
      .single();

    if (insertError || !inserted) {
      // Fail sudah di Drive tetapi rekod gagal — padam semula supaya tiada fail yatim.
      console.error(LOG_TAG, 'INSERT gagal, padam fail Drive semula:', insertError?.message);
      await deleteFileFromDrive(accessToken, driveFileId).catch(() => {});
      throw new RequestError('Gagal menyimpan rekod gambar.', 500);
    }

    return json({ photo_id: inserted.id, drive_file_id: driveFileId });
  } catch (caught) {
    if (caught instanceof RequestError) return json({ error: caught.message }, caught.status);
    console.error(LOG_TAG, 'ralat tidak dijangka:', caught);
    return json({ error: 'Ralat tidak dijangka pada pelayan.' }, 500);
  }
});
