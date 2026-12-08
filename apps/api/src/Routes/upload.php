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
        if (!isset($_FILES['image'])) {
            Response::error('Tidak ada file gambar yang diunggah.', 400);
        }

        $file = $_FILES['image'];
        if ($file['error'] !== UPLOAD_ERR_OK) {
            Response::error('Upload gagal dengan kode error ' . $file['error'], 500);
        }

        $maxSize = 2 * 1024 * 1024; // 2MB
        if (($file['size'] ?? 0) > $maxSize) {
            Response::error('Ukuran file terlalu besar. Maksimal 2MB.', 400);
        }

        // Verify true server-side MIME type (never trust client Content-Type)
        $mimeToExt = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/gif' => 'gif',
            'image/webp' => 'webp',
        ];

        $detectedMime = null;
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo) {
                $detectedMime = finfo_file($finfo, $file['tmp_name']);
                finfo_close($finfo);
            }
        }
        if (!$detectedMime && function_exists('getimagesize')) {
            $imgInfo = @getimagesize($file['tmp_name']);
            if (!empty($imgInfo['mime'])) {
                $detectedMime = $imgInfo['mime'];
            }
        }

        if (!$detectedMime || !isset($mimeToExt[$detectedMime])) {
            Response::error('Tipe file tidak valid. Hanya gambar JPG, PNG, GIF, dan WEBP yang diizinkan.', 400);
        }

        $extension = $mimeToExt[$detectedMime];
        $safeStoreId = preg_replace('/[^a-zA-Z0-9\-]/', '', $user['store_id'] ?? TenantContext::getStoreId()) ?: TenantContext::DEFAULT_STORE_ID;
        $filename = uniqid('img_', true) . '.' . $extension;
        $uploadDir = __DIR__ . '/../../public/uploads/' . $safeStoreId . '/';

        if (!is_dir($uploadDir)) {
            if (!@mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
                Response::error('Gagal membuat folder upload toko.', 500);
            }
        }

        $destination = $uploadDir . $filename;
        if (move_uploaded_file($file['tmp_name'], $destination)) {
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
