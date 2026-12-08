<?php
/**
 * Authentication Routes (Multi-Store Kode Toko + Rate Limit + Token Revoke)
 */

use App\Utils\Response;
use App\Utils\Validator;

return function ($method, $path, $authService, $shiftService, $user = null) {
    $clientIp = $_SERVER['HTTP_CF_CONNECTING_IP']
        ?? $_SERVER['HTTP_X_FORWARDED_FOR']
        ?? $_SERVER['REMOTE_ADDR']
        ?? 'unknown';
    if (str_contains($clientIp, ',')) {
        $clientIp = trim(explode(',', $clientIp)[0]);
    }

    // POST /api/auth/login - Admin / Staff login
    if ($method === 'POST' && $path === '/login') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];

        $validator = new Validator($data);
        $validator->required('username')->required('password');
        $validator->validate();

        $storeCode = isset($data['store_code']) ? trim((string) $data['store_code']) : null;

        try {
            $result = $authService->loginWithCredentials($data['username'], $data['password'], $storeCode, $clientIp);
        } catch (\Exception $e) {
            $code = (int) $e->getCode();
            Response::error($e->getMessage(), ($code >= 400 && $code < 500) ? $code : 403);
        }

        if (!$result) {
            Response::error('Kode toko, nama pengguna, atau kata sandi tidak valid', 401);
        }

        if (!empty($result['requires_store_selection'])) {
            Response::success($result, 'Pilih toko tujuan');
        }

        Response::success($result, 'Login berhasil');
    }

    // POST /api/auth/login/pin - Cashier PIN login scoped by store_code
    if ($method === 'POST' && $path === '/login/pin') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];

        $validator = new Validator($data);
        $validator->required('pin')->minLength('pin', 4)->maxLength('pin', 6);
        $validator->validate();

        $storeCode = isset($data['store_code']) ? trim((string) $data['store_code']) : null;

        try {
            $result = $authService->loginWithPin($data['pin'], $storeCode, $clientIp);
        } catch (\Exception $e) {
            $code = (int) $e->getCode();
            Response::error($e->getMessage(), ($code >= 400 && $code < 500) ? $code : 403);
        }

        if (!$result) {
            Response::error('Kode toko atau PIN tidak valid', 401);
        }

        Response::success($result, 'Login berhasil');
    }

    // POST /api/auth/logout - Logout & revoke active tokens
    if ($method === 'POST' && $path === '/logout') {
        if (!$user) {
            Response::error('Otentikasi diperlukan', 401);
        }
        $authService->revokeUserTokens($user['id']);
        Response::success(null, 'Berhasil keluar');
    }

    // GET /api/auth/me - Get current user + active store + shift
    if ($method === 'GET' && $path === '/me') {
        if (!$user) {
            Response::error('Otentikasi diperlukan', 401);
        }

        $shift = $shiftService->getCurrentShift($user['id']);

        Response::success([
            'user' => $user,
            'store' => $user['store'] ?? null,
            'shift' => $shift,
        ]);
    }

    // POST /api/auth/refresh - Refresh token preserving active store_id
    if ($method === 'POST' && $path === '/refresh') {
        if (!$user) {
            Response::error('Otentikasi diperlukan', 401);
        }

        $result = $authService->refreshToken($user['id'], $user['store_id'] ?? null);

        if (!$result) {
            Response::error('Gagal memperbarui token', 401);
        }

        Response::success($result, 'Token diperbarui');
    }

    Response::error('Rute otentikasi tidak ditemukan', 404);
};
