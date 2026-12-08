<?php
/**
 * Store Routes (Multi-Tenant Store Profile, Registration & Switch)
 */

use App\Utils\Response;
use App\Utils\Validator;
use App\Middleware\RoleMiddleware;

return function ($method, $path, $storeService, $user = null) {
    // GET /api/stores/check-code?code=... (Public)
    if ($method === 'GET' && $path === '/check-code') {
        $code = trim((string) ($_GET['code'] ?? ''));
        Response::success($storeService->isStoreCodeAvailable($code));
    }

    // POST /api/stores/register (Public self-service onboarding)
    if ($method === 'POST' && $path === '/register') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        $validator = new Validator($data);
        $validator->required('store_name')->required('store_code')->required('password');
        $validator->validate();

        try {
            $auth = $storeService->registerStore($data);
            Response::success($auth, 'Toko berhasil didaftarkan dan siap digunakan', 201);
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }

    // All routes below require authentication
    if (!$user) {
        Response::error('Otentikasi diperlukan', 401);
    }

    // GET /api/stores/current - Profil toko aktif
    if ($method === 'GET' && $path === '/current') {
        $store = $storeService->getStoreById($user['store_id']);
        if (!$store) {
            Response::error('Toko tidak ditemukan', 404);
        }
        Response::success($store);
    }

    // PUT /api/stores/current - Update profil & header/footer struk toko aktif (Admin only)
    if ($method === 'PUT' && $path === '/current') {
        RoleMiddleware::requireAdmin($user);
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        try {
            $updated = $storeService->updateStoreProfile($user['store_id'], $data);
            Response::success($updated, 'Profil toko berhasil diperbarui');
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }

    // GET /api/stores/my-stores - Daftar toko yang dimiliki/diakses user
    if ($method === 'GET' && $path === '/my-stores') {
        $stores = $storeService->getUserStores($user['id'], $user['store_id']);
        Response::success($stores);
    }

    // POST /api/stores/switch - Pindah cabang/toko bagi user yang memiliki keanggotaan resmi
    if ($method === 'POST' && $path === '/switch') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        $targetCode = trim((string) ($data['store_code'] ?? ''));
        if ($targetCode === '') {
            Response::error('Kode toko tujuan wajib diisi.', 400);
        }
        try {
            $auth = $storeService->switchStore($user['id'], $user['store_id'], $targetCode);
            Response::success($auth, 'Berhasil beralih ke toko ' . ($auth['store']['name'] ?? $targetCode));
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 403);
        }
    }

    Response::error('Rute toko tidak ditemukan', 404);
};
