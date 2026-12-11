<?php
/**
 * Upload Routes
 */

use App\Utils\Response;

return function ($method, $path, $user) {
    // All routes require authentication
    if (!$user) {
        Response::error('Authentication required', 401);
    }

    // POST /api/upload - Upload an image
    if ($method === 'POST' && $path === '') {
        if (!isset($_FILES['image']) || !is_array($_FILES['image'])) {
            Response::error('Tidak ada file gambar yang diunggah', 400);
        }

        $file = $_FILES['image'];
        $maxSize = 2 * 1024 * 1024; // 2MB

        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            Response::error('Upload gagal (error code ' . (int)($file['error'] ?? 0) . ')', 400);
        }

        if (($file['size'] ?? 0) <= 0 || $file['size'] > $maxSize) {
            Response::error('Ukuran file tidak valid (maksimal 2MB)', 400);
        }

        if (empty($file['tmp_name']) || !is_uploaded_file($file['tmp_name'])) {
            Response::error('Sumber file upload tidak valid', 400);
        }

        // Validasi MIME asli berdasarkan isi byte file (bukan header browser atau nama file)
        $mimeExtensionMap = [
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
        if (!$imgInfo || empty($imgInfo['mime']) || !isset($mimeExtensionMap[$imgInfo['mime']])) {
            Response::error('File bukan gambar valid (hanya JPG, PNG, GIF, dan WEBP yang diizinkan)', 400);
        }
        if ($detectedMime !== null && $detectedMime !== $imgInfo['mime']) {
            Response::error('Tipe MIME gambar tidak konsisten', 400);
        }

        $safeExtension = $mimeExtensionMap[$imgInfo['mime']];
        $filename = 'img_' . bin2hex(random_bytes(16)) . '.' . $safeExtension;
        $uploadDir = __DIR__ . '/../../public/uploads/';
        
        if (!is_dir($uploadDir)) {
            mkdir($uploadDir, 0755, true);
        }

        $destination = $uploadDir . $filename;

        if (move_uploaded_file($file['tmp_name'], $destination)) {
            @chmod($destination, 0644);
            Response::success([
                'url' => '/uploads/' . $filename,
                'filename' => $filename
            ], 'File uploaded successfully', 201);
        } else {
            Response::error('Failed to move uploaded file', 500);
        }
    }

    Response::error('Route not found', 404);
};
