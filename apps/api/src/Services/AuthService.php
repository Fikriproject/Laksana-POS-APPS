<?php
/**
 * Authentication Service (Multi-Store Kode Toko + Rate Limiting + Token Versioning)
 */

namespace App\Services;

use PDO;
use App\Models\User;
use App\Models\Shift;
use App\Config\TenantContext;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;

class AuthService
{
    private User $userModel;
    private Shift $shiftModel;
    private ?PDO $db = null;
    private string $jwtSecret;
    private int $jwtExpiry;

    private const MAX_FAILED_ATTEMPTS = 5;
    private const LOCKOUT_SECONDS = 900; // 15 menit

    public function __construct(User $userModel, Shift $shiftModel)
    {
        $this->userModel = $userModel;
        $this->shiftModel = $shiftModel;
        try {
            $this->db = $userModel->getDb();
        } catch (\Throwable $e) {
            $this->db = null;
        }

        $configuredSecret = trim((string) ($_ENV['JWT_SECRET'] ?? getenv('JWT_SECRET') ?: ''));
        $isDebug = filter_var($_ENV['API_DEBUG'] ?? getenv('API_DEBUG') ?: false, FILTER_VALIDATE_BOOLEAN);
        $isWeakSecret = (
            $configuredSecret === ''
            || $configuredSecret === 'your-super-secret-jwt-key-change-this-in-production'
            || $configuredSecret === 'default-secret-key'
        );

        if ($isWeakSecret && (TenantContext::isSaasMode() || (PHP_SAPI !== 'cli' && !$isDebug))) {
            throw new \RuntimeException('JWT_SECRET produksi wajib dikonfigurasi dengan kunci rahasia yang kuat di .env');
        }
        $this->jwtSecret = $configuredSecret !== '' ? $configuredSecret : 'dev-local-only-secret-change-in-prod';
        // Default expiry extended to 24 hours (86400 seconds)
        $this->jwtExpiry = (int) ($_ENV['JWT_EXPIRY'] ?? 86400);
    }

    public function loginWithCredentials(string $usernameOrEmployeeId, string $password, ?string $storeCode = null, ?string $clientIp = null): ?array
    {
        $cleanLogin = trim($usernameOrEmployeeId);
        $cleanCode = strtolower(trim((string) $storeCode));
        $rateKey = 'pass:' . ($cleanCode ?: 'email') . ':' . strtolower($cleanLogin) . ':' . ($clientIp ?: 'local');

        $this->assertNotRateLimited($rateKey);

        $store = null;
        if ($cleanCode !== '') {
            $store = $this->findActiveStoreByCode($cleanCode);
            if (!$store) {
                $this->recordFailedAttempt($rateKey);
                return null;
            }
        } elseif (str_contains($cleanLogin, '@') && $this->db) {
            // Email-based smart lookup across stores
            $matches = $this->userModel->findAllActiveByEmail($cleanLogin);
            $validStores = [];
            $matchedUser = null;
            foreach ($matches as $m) {
                if ($this->userModel->verifyPassword($password, (string) ($m['password_hash'] ?? ''))) {
                    $validStores[] = [
                        'id' => $m['store_id'],
                        'store_code' => $m['store_code'],
                        'name' => $m['store_name'],
                        'status' => $m['store_status'],
                    ];
                    $matchedUser = $m;
                }
            }
            if (empty($validStores)) {
                $this->recordFailedAttempt($rateKey);
                return null;
            }
            if (count($validStores) > 1) {
                $this->clearAttempts($rateKey);
                return [
                    'requires_store_selection' => true,
                    'stores' => $validStores,
                ];
            }
            $store = $this->findActiveStoreById($matchedUser['store_id']);
            if (!$store) {
                return null;
            }
            $this->clearAttempts($rateKey);
            return $this->issueTokenForStoreUser($matchedUser, $store);
        } else {
            // Local single-store fallback when store_code omitted in APP_MODE=local
            if (TenantContext::isSaasMode()) {
                return null;
            }
            $store = $this->findActiveStoreByCode(TenantContext::DEFAULT_STORE_CODE)
                ?? $this->findActiveStoreById(TenantContext::DEFAULT_STORE_ID);
        }

        $targetStoreId = $store['id'] ?? TenantContext::DEFAULT_STORE_ID;

        if ($store) {
            $this->assertStoreCanOperate($store);
        }

        $user = $this->userModel->findByUsername($cleanLogin, $targetStoreId);
        if (!$user) {
            $user = $this->userModel->findByEmployeeId($cleanLogin, $targetStoreId);
        }
        if (!$user && str_contains($cleanLogin, '@')) {
            $user = $this->userModel->findByEmail($cleanLogin, $targetStoreId);
        }

        if (!$user || !$this->userModel->verifyPassword($password, $user['password_hash'])) {
            $this->recordFailedAttempt($rateKey);
            return null;
        }

        $this->clearAttempts($rateKey);
        return $this->issueTokenForStoreUser($user, $store);
    }

    public function loginWithPin(string $pin, ?string $storeCode = null, ?string $clientIp = null): ?array
    {
        $cleanCode = strtolower(trim((string) $storeCode));
        $rateKey = 'pin:' . ($cleanCode ?: TenantContext::DEFAULT_STORE_CODE) . ':' . ($clientIp ?: 'local');

        $this->assertNotRateLimited($rateKey);

        $store = null;
        if ($cleanCode !== '') {
            $store = $this->findActiveStoreByCode($cleanCode);
            if (!$store) {
                $this->recordFailedAttempt($rateKey);
                return null;
            }
        } else {
            if (TenantContext::isSaasMode()) {
                return null;
            }
            $store = $this->findActiveStoreByCode(TenantContext::DEFAULT_STORE_CODE)
                ?? $this->findActiveStoreById(TenantContext::DEFAULT_STORE_ID);
        }

        if ($store) {
            $this->assertStoreCanOperate($store);
        }

        $targetStoreId = $store['id'] ?? TenantContext::DEFAULT_STORE_ID;
        $user = $this->userModel->findByPin($pin, $targetStoreId);

        if (!$user) {
            $this->recordFailedAttempt($rateKey);
            return null;
        }

        $this->clearAttempts($rateKey);
        return $this->issueTokenForStoreUser($user, $store);
    }

    public function validateToken(string $token): ?array
    {
        try {
            $decoded = JWT::decode($token, new Key($this->jwtSecret, 'HS256'));
            $storeId = (string) ($decoded->store_id ?? TenantContext::DEFAULT_STORE_ID);
            $storeCode = (string) ($decoded->store_code ?? TenantContext::DEFAULT_STORE_CODE);

            $store = null;
            if ($this->db) {
                $store = $this->findActiveStoreById($storeId);
                if ($store && (($store['status'] ?? 'active') === 'suspended' || empty($store['is_active']))) {
                    return null;
                }
            }

            TenantContext::setStore($storeId, $storeCode, $store);
            if (method_exists($this->userModel, 'setStoreId')) {
                $this->userModel->setStoreId($storeId);
            }

            // Look up user; for cross-store membership switch, query by id then attach active store_id
            $user = $this->findUserForToken((string) $decoded->sub, $storeId);
            if (!$user || empty($user['is_active'])) {
                return null;
            }

            // Verify token version (revocation support; treat missing claim as 1 against bumped token_version)
            $tokenVer = (int) ($decoded->tv ?? 1);
            $currentVer = (int) ($user['token_version'] ?? 1);
            if ($tokenVer !== $currentVer) {
                return null;
            }

            $sanitized = $this->sanitizeUser($user);
            $sanitized['store_id'] = $storeId;
            $sanitized['store_code'] = $store['store_code'] ?? $storeCode;
            if ($store) {
                $sanitized['store'] = $this->sanitizeStore($store);
            }

            return $sanitized;
        } catch (\Firebase\JWT\ExpiredException $e) {
            return null;
        } catch (\Firebase\JWT\SignatureInvalidException $e) {
            return null;
        } catch (\PDOException $e) {
            throw $e;
        } catch (\Exception $e) {
            if (strpos(get_class($e), 'Firebase\JWT') !== false) {
                return null;
            }
            throw $e;
        }
    }

    public function refreshToken(string $userId, ?string $storeId = null): ?array
    {
        $sid = $storeId ?: TenantContext::getStoreId();
        $user = $this->findUserForToken($userId, $sid);
        if (!$user || empty($user['is_active'])) {
            return null;
        }

        $store = $this->findActiveStoreById($sid);
        if ($store && ($store['status'] ?? 'active') === 'suspended') {
            return null;
        }

        return $this->issueTokenForStoreUser($user, $store);
    }

    public function revokeUserTokens(string $userId): bool
    {
        if ($this->db && method_exists($this->userModel, 'bumpTokenVersion')) {
            try {
                return (bool) $this->userModel->bumpTokenVersion($userId);
            } catch (\Throwable $e) {
                // Ignore if column doesn't exist yet
            }
        }
        return false;
    }

    public function logout(string $userId): bool
    {
        return $this->revokeUserTokens($userId);
    }

    public function issueTokenForStoreUser(array $user, ?array $store = null): array
    {
        $storeId = (string) ($store['id'] ?? ($user['store_id'] ?? TenantContext::DEFAULT_STORE_ID));
        $storeCode = (string) ($store['store_code'] ?? ($user['store_code'] ?? TenantContext::DEFAULT_STORE_CODE));

        TenantContext::setStore($storeId, $storeCode, $store);
        $user['store_id'] = $storeId;
        $user['store_code'] = $storeCode;

        $token = $this->generateToken($user, $storeId, $storeCode);
        $sanitizedUser = $this->sanitizeUser($user);
        $sanitizedUser['store_id'] = $storeId;
        $sanitizedUser['store_code'] = $storeCode;

        $sanitizedStore = $store ? $this->sanitizeStore($store) : [
            'id' => $storeId,
            'store_code' => $storeCode,
            'name' => 'Kasir Laksana',
            'address' => '-',
            'phone' => '-',
            'receipt_footer' => 'Terima kasih atas kunjungan Anda',
            'plan' => 'pro',
            'status' => 'active',
        ];
        $sanitizedUser['store'] = $sanitizedStore;

        if (method_exists($this->shiftModel, 'setStoreId')) {
            $this->shiftModel->setStoreId($storeId);
        }
        $openShift = $this->shiftModel->findOpenByUser((string) $user['id']);

        return [
            'token' => $token,
            'expires_in' => $this->jwtExpiry,
            'user' => $sanitizedUser,
            'store' => $sanitizedStore,
            'shift' => $openShift,
        ];
    }

    private function generateToken(array $user, string $storeId, string $storeCode): string
    {
        $issuedAt = time();
        $expiresAt = $issuedAt + $this->jwtExpiry;

        $payload = [
            'iss' => 'pos-api',
            'sub' => $user['id'],
            'store_id' => $storeId,
            'store_code' => $storeCode,
            'role' => $user['role'],
            'tv' => (int) ($user['token_version'] ?? 1),
            'iat' => $issuedAt,
            'exp' => $expiresAt,
        ];

        return JWT::encode($payload, $this->jwtSecret, 'HS256');
    }

    private function findUserForToken(string $userId, string $storeId): ?array
    {
        if (!$this->db) {
            return $this->userModel->findById($userId);
        }

        // First try primary store match
        $stmt = $this->db->prepare("SELECT * FROM users WHERE id = :id AND store_id = :sid LIMIT 1");
        $stmt->execute(['id' => $userId, 'sid' => $storeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row) {
            return $row;
        }

        // Fallback: check multi-store membership (for owners accessing 2nd branch)
        try {
            $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
            $activeFlag = $isPg ? 'true' : '1';
            $stmtMem = $this->db->prepare(
                "SELECT u.*, sm.role AS membership_role
                 FROM users u
                 JOIN store_memberships sm ON sm.user_id = u.id
                 WHERE u.id = :id AND sm.store_id = :sid AND sm.is_active = {$activeFlag}
                 LIMIT 1"
            );
            $stmtMem->execute(['id' => $userId, 'sid' => $storeId]);
            $memRow = $stmtMem->fetch(PDO::FETCH_ASSOC);
            if ($memRow) {
                $memRow['role'] = $memRow['membership_role'] ?: $memRow['role'];
                $memRow['store_id'] = $storeId;
                return $memRow;
            }
        } catch (\Throwable $e) {
            // Table might not exist yet
        }

        return null;
    }

    private function findActiveStoreByCode(string $code): ?array
    {
        if (!$this->db || $code === '') return null;
        try {
            $stmt = $this->db->prepare("SELECT * FROM stores WHERE store_code = :code LIMIT 1");
            $stmt->execute(['code' => $code]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            return ($row && !empty($row['is_active'])) ? $row : null;
        } catch (\Throwable $e) {
            return null;
        }
    }

    private function findActiveStoreById(string $storeId): ?array
    {
        if (!$this->db || $storeId === '') return null;
        try {
            $stmt = $this->db->prepare("SELECT * FROM stores WHERE id = :id LIMIT 1");
            $stmt->execute(['id' => $storeId]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            return ($row && !empty($row['is_active'])) ? $row : null;
        } catch (\Throwable $e) {
            return null;
        }
    }

    private function assertStoreCanOperate(array $store): void
    {
        $status = strtolower((string) ($store['status'] ?? 'active'));
        if ($status === 'suspended' || empty($store['is_active'])) {
            throw new \Exception('Akun toko ini sedang dinonaktifkan. Hubungi admin layanan.', 403);
        }
    }

    private function assertNotRateLimited(string $attemptKey): void
    {
        if (!$this->db) return;
        try {
            $stmt = $this->db->prepare("SELECT attempts, locked_until FROM login_attempts WHERE attempt_key = :k LIMIT 1");
            $stmt->execute(['k' => $attemptKey]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ($row && !empty($row['locked_until'])) {
                $lockedTs = strtotime((string) $row['locked_until']);
                if ($lockedTs && $lockedTs > time()) {
                    $mins = max(1, (int) ceil(($lockedTs - time()) / 60));
                    throw new \Exception("Terlalu banyak percobaan gagal. Coba lagi dalam {$mins} menit.", 429);
                }
            }
        } catch (\PDOException $e) {
            // Table not migrated yet -> skip gracefully
        }
    }

    private function recordFailedAttempt(string $attemptKey): void
    {
        if (!$this->db) return;
        try {
            $stmt = $this->db->prepare("SELECT id, attempts, locked_until FROM login_attempts WHERE attempt_key = :k LIMIT 1");
            $stmt->execute(['k' => $attemptKey]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);

            $attempts = $row ? ((int) $row['attempts'] + 1) : 1;
            if ($row && !empty($row['locked_until']) && strtotime((string) $row['locked_until']) < time()) {
                $attempts = 1;
            }

            $lockedUntil = $attempts >= self::MAX_FAILED_ATTEMPTS
                ? date('Y-m-d H:i:s', time() + self::LOCKOUT_SECONDS)
                : null;

            if ($row) {
                $upd = $this->db->prepare("UPDATE login_attempts SET attempts = :a, locked_until = :l WHERE id = :id");
                $upd->execute(['a' => $attempts, 'l' => $lockedUntil, 'id' => $row['id']]);
            } else {
                $id = sprintf(
                    '%04x%04x-%04x-%04x-%04x-%04x%04x%04x',
                    mt_rand(0, 0xffff), mt_rand(0, 0xffff), mt_rand(0, 0xffff),
                    mt_rand(0, 0x0fff) | 0x4000, mt_rand(0, 0x3fff) | 0x8000,
                    mt_rand(0, 0xffff), mt_rand(0, 0xffff), mt_rand(0, 0xffff)
                );
                $ins = $this->db->prepare("INSERT INTO login_attempts (id, attempt_key, attempts, locked_until) VALUES (:id, :k, :a, :l)");
                $ins->execute(['id' => $id, 'k' => $attemptKey, 'a' => $attempts, 'l' => $lockedUntil]);
            }
        } catch (\PDOException $e) {
            // Ignore if table not migrated
        }
    }

    private function clearAttempts(string $attemptKey): void
    {
        if (!$this->db) return;
        try {
            $stmt = $this->db->prepare("DELETE FROM login_attempts WHERE attempt_key = :k");
            $stmt->execute(['k' => $attemptKey]);
        } catch (\PDOException $e) {
            // Ignore
        }
    }

    private function sanitizeStore(array $store): array
    {
        return [
            'id' => $store['id'],
            'store_code' => $store['store_code'],
            'name' => $store['name'],
            'address' => $store['address'] ?? '',
            'phone' => $store['phone'] ?? '',
            'receipt_header' => $store['receipt_header'] ?? '',
            'receipt_footer' => $store['receipt_footer'] ?? '',
            'plan' => $store['plan'] ?? 'pro',
            'status' => $store['status'] ?? 'active',
            'trial_ends_at' => $store['trial_ends_at'] ?? null,
            'max_ai_scans_monthly' => (int) ($store['max_ai_scans_monthly'] ?? 100),
        ];
    }

    private function sanitizeUser(array $user): array
    {
        unset($user['password_hash'], $user['pin_code']);
        if (isset($user['permissions'])) {
            if (is_string($user['permissions'])) {
                $user['permissions'] = json_decode($user['permissions'], true) ?? [];
            }
        } else {
            $user['permissions'] = [];
        }
        return $user;
    }
}
