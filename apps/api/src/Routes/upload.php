<?php
/**
 * Upload Routes - Hardened MIME Validation & Per-Store Directory Isolation
 */

use App\Utils\Response;
use App\Config\TenantContext;

return function ($method, $path, $user) {
    if (!$user) {
        Response::error('Otentikasi diperlukan', 401);
    }

    if ($method === 'POST' && $path === '') {
        if (!isset($_FILES['image']) || !is_array($_FILES['image'])) {
            Response::error('Tidak ada file gambar yang diunggah.', 400);
        }

        $file = $_FILES['image'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            Response::error('Upload gagal dengan kode error ' . (int)($file['error'] ?? 0), 400);
        }

        $maxSize = 2 * 1024 * 1024; // 2MB
        if (($file['size'] ?? 0) <= 0 || $file['size'] > $maxSize) {
            Response::error('Ukuran file tidak valid (maksimal 2MB).', 400);
        }

        if (empty($file['tmp_name']) || !is_uploaded_file($file['tmp_name'])) {
            Response::error('Sumber file upload tidak valid.', 400);
        }

        $mimeToExt = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/gif' => 'gif',
            'image/webp' => 'webp',
        ];

        $detectedMime = null;
        if (function_exists('finfo_open')) {
            $finfo = @finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo) {
                $detectedMime = @finfo_file($finfo, $file['tmp_name']) ?: null;
                @finfo_close($finfo);
            }
        }
        $imgInfo = @getimagesize($file['tmp_name']);
        if (!$imgInfo || empty($imgInfo['mime']) || !isset($mimeToExt[$imgInfo['mime']])) {
            Response::error('Tipe file tidak valid. Hanya gambar JPG, PNG, GIF, dan WEBP yang diizinkan.', 400);
        }
        if ($detectedMime !== null && $detectedMime !== $imgInfo['mime']) {
            Response::error('Tipe MIME gambar tidak konsisten.', 400);
        }

        $extension = $mimeToExt[$imgInfo['mime']];
        $safeStoreId = preg_replace('/[^a-zA-Z0-9\-]/', '', $user['store_id'] ?? TenantContext::getStoreId()) ?: TenantContext::DEFAULT_STORE_ID;
        $filename = 'img_' . bin2hex(random_bytes(16)) . '.' . $extension;
        $uploadDir = __DIR__ . '/../../public/uploads/' . $safeStoreId . '/';

        if (!is_dir($uploadDir)) {
            if (!@mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
                Response::error('Gagal membuat folder upload toko.', 500);
            }
        }

        $destination = $uploadDir . $filename;
        if (move_uploaded_file($file['tmp_name'], $destination)) {
            @chmod($destination, 0644);
            $relativeUrl = '/uploads/' . $safeStoreId . '/' . $filename;
            Response::success([
                'url' => $relativeUrl,
                'filename' => $filename,
            ], 'File berhasil diunggah', 201);
        }

        Response::error('Gagal menyimpan file yang diunggah.', 500);
    }

    Response::error('Rute upload tidak ditemukan', 404);
};
