<?php
/**
 * Authentication Routes
 */

use App\Utils\Response;
use App\Utils\Validator;

return function ($method, $path, $authService, $shiftService, $user = null) {
    $clientIp = trim((string) ($_SERVER['HTTP_CF_CONNECTING_IP'] ?? $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'));
    if (!filter_var($clientIp, FILTER_VALIDATE_IP)) {
        $clientIp = '0.0.0.0';
    }
    
    // POST /api/auth/login - Admin login
    if ($method === 'POST' && $path === '/login') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('username')->required('password');
        $validator->validate();
        
        $result = $authService->loginWithCredentials($data['username'], $data['password'], $clientIp);
        if (!empty($result['rate_limited'])) {
            $mins = max(1, (int) ceil(($result['retry_after'] ?? 900) / 60));
            Response::error("Terlalu banyak percobaan login gagal. Coba lagi dalam {$mins} menit.", 429);
        }
        
        if (!$result) {
            Response::error('Kredensial tidak valid', 401);
        }
        
        Response::success($result, 'Login berhasil');
    }
    
    // POST /api/auth/login/pin - Cashier PIN login
    if ($method === 'POST' && $path === '/login/pin') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('pin')->minLength('pin', 4)->maxLength('pin', 4);
        $validator->validate();
        
        $result = $authService->loginWithPin($data['pin'], $clientIp);
        if (!empty($result['rate_limited'])) {
            $mins = max(1, (int) ceil(($result['retry_after'] ?? 900) / 60));
            Response::error("Terlalu banyak percobaan PIN salah. Coba lagi dalam {$mins} menit.", 429);
        }
        
        if (!$result) {
            Response::error('PIN tidak valid', 401);
        }
        
        Response::success($result, 'Login berhasil');
    }
    
    // POST /api/auth/logout - Logout (requires auth & invalidates token)
    if ($method === 'POST' && $path === '/logout') {
        if (!$user) {
            Response::error('Otentikasi diperlukan', 401);
        }
        $authService->logout($user['id']);
        Response::success(null, 'Berhasil keluar');
    }
    
    // GET /api/auth/me - Get current user (requires auth)
    if ($method === 'GET' && $path === '/me') {
        if (!$user) {
            Response::error('Otentikasi diperlukan', 401);
        }
        
        $shift = $shiftService->getCurrentShift($user['id']);
        
        Response::success([
            'user' => $user,
            'shift' => $shift
        ]);
    }
    
    // POST /api/auth/refresh - Refresh token (requires auth)
    if ($method === 'POST' && $path === '/refresh') {
        if (!$user) {
            Response::error('Otentikasi diperlukan', 401);
        }
        
        $result = $authService->refreshToken($user['id']);
        
        if (!$result) {
            Response::error('Gagal memperbarui token', 401);
        }
        
        Response::success($result, 'Token diperbarui');
    }
    
    Response::error('Rute tidak ditemukan', 404);
};
