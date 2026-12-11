<?php
/**
 * Authentication Service
 */

namespace App\Services;

use App\Models\User;
use App\Models\Shift;
use Firebase\JWT\JWT;
use Firebase\JWT\Key;

class AuthService
{
    private User $userModel;
    private Shift $shiftModel;
    private \PDO $db;
    private string $jwtSecret;
    private int $jwtExpiry;
    private const MAX_LOGIN_ATTEMPTS = 5;
    private const LOCKOUT_SECONDS = 900; // 15 menit

    public function __construct(User $userModel, Shift $shiftModel)
    {
        $this->userModel = $userModel;
        $this->shiftModel = $shiftModel;
        $this->db = $userModel->getDb();

        $configuredSecret = trim((string) ($_ENV['JWT_SECRET'] ?? getenv('JWT_SECRET') ?: ''));
        $isDebug = filter_var($_ENV['API_DEBUG'] ?? getenv('API_DEBUG') ?: false, FILTER_VALIDATE_BOOLEAN);
        if (($configuredSecret === '' || $configuredSecret === 'default-secret-key') && PHP_SAPI !== 'cli' && !$isDebug) {
            throw new \RuntimeException('JWT_SECRET wajib dikonfigurasi dengan kunci rahasia yang kuat di .env');
        }
        $this->jwtSecret = $configuredSecret !== '' ? $configuredSecret : 'dev-local-only-secret-change-in-prod';
        // Default expiry extended to 24 hours (86400 seconds) to prevent frequent logouts
        $this->jwtExpiry = (int) ($_ENV['JWT_EXPIRY'] ?? 86400);
    }

    private function ensureLoginAttemptsTable(): void
    {
        static $checked = false;
        if ($checked) return;
        $checked = true;

        try {
            $driver = strtolower((string) $this->db->getAttribute(\PDO::ATTR_DRIVER_NAME));
            if ($driver === 'mysql') {
                $this->db->exec(
                    "CREATE TABLE IF NOT EXISTS login_attempts (
                        id INT AUTO_INCREMENT PRIMARY KEY,
                        ip_address VARCHAR(64) NOT NULL,
                        identifier VARCHAR(120) NOT NULL,
                        attempts INT NOT NULL DEFAULT 0,
                        locked_until DATETIME NULL,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                        UNIQUE KEY uniq_ip_ident (ip_address, identifier)
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
                );
            } elseif ($driver === 'pgsql') {
                $this->db->exec(
                    "CREATE TABLE IF NOT EXISTS login_attempts (
                        id SERIAL PRIMARY KEY,
                        ip_address VARCHAR(64) NOT NULL,
                        identifier VARCHAR(120) NOT NULL,
                        attempts INT NOT NULL DEFAULT 0,
                        locked_until TIMESTAMP NULL,
                        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                        UNIQUE (ip_address, identifier)
                    )"
                );
            } else {
                $this->db->exec(
                    "CREATE TABLE IF NOT EXISTS login_attempts (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        ip_address TEXT NOT NULL,
                        identifier TEXT NOT NULL,
                        attempts INTEGER NOT NULL DEFAULT 0,
                        locked_until TEXT NULL,
                        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                        UNIQUE (ip_address, identifier)
                    )"
                );
            }
        } catch (\Throwable $e) {
            // Biarkan lanjut bila schema read-only
        }
    }

    public function getLockoutRemainingSeconds(string $ip, string $identifier): int
    {
        $this->ensureLoginAttemptsTable();
        try {
            $stmt = $this->db->prepare(
                "SELECT attempts, locked_until FROM login_attempts WHERE ip_address = :ip AND identifier = :ident LIMIT 1"
            );
            $stmt->execute(['ip' => $ip, 'ident' => $identifier]);
            $row = $stmt->fetch(\PDO::FETCH_ASSOC);
            if ($row && !empty($row['locked_until'])) {
                $lockedUntil = strtotime((string) $row['locked_until']);
                if ($lockedUntil !== false && $lockedUntil > time()) {
                    return $lockedUntil - time();
                }
            }
        } catch (\Throwable $e) {}
        return 0;
    }

    private function recordFailedAttempt(string $ip, string $identifier): void
    {
        $this->ensureLoginAttemptsTable();
        try {
            $stmt = $this->db->prepare(
                "SELECT id, attempts, locked_until FROM login_attempts WHERE ip_address = :ip AND identifier = :ident LIMIT 1"
            );
            $stmt->execute(['ip' => $ip, 'ident' => $identifier]);
            $row = $stmt->fetch(\PDO::FETCH_ASSOC);

            $attempts = $row ? ((int) $row['attempts']) + 1 : 1;
            if ($row && !empty($row['locked_until']) && strtotime((string) $row['locked_until']) <= time()) {
                $attempts = 1;
            }
            $lockedUntil = $attempts >= self::MAX_LOGIN_ATTEMPTS
                ? date('Y-m-d H:i:s', time() + self::LOCKOUT_SECONDS)
                : null;

            if ($row) {
                $upd = $this->db->prepare(
                    "UPDATE login_attempts SET attempts = :att, locked_until = :lu WHERE id = :id"
                );
                $upd->execute(['att' => $attempts, 'lu' => $lockedUntil, 'id' => $row['id']]);
            } else {
                $ins = $this->db->prepare(
                    "INSERT INTO login_attempts (ip_address, identifier, attempts, locked_until) VALUES (:ip, :ident, :att, :lu)"
                );
                $ins->execute(['ip' => $ip, 'ident' => $identifier, 'att' => $attempts, 'lu' => $lockedUntil]);
            }
        } catch (\Throwable $e) {}
    }

    private function clearFailedAttempts(string $ip, string $identifier): void
    {
        try {
            $stmt = $this->db->prepare(
                "DELETE FROM login_attempts WHERE ip_address = :ip AND identifier = :ident"
            );
            $stmt->execute(['ip' => $ip, 'ident' => $identifier]);
        } catch (\Throwable $e) {}
    }

    public function loginWithCredentials(string $usernameOrEmployeeId, string $password, string $ipAddress = '0.0.0.0'): ?array
    {
        $identKey = 'login:' . strtolower(trim($usernameOrEmployeeId));
        if ($this->getLockoutRemainingSeconds($ipAddress, $identKey) > 0) {
            return ['rate_limited' => true, 'retry_after' => $this->getLockoutRemainingSeconds($ipAddress, $identKey)];
        }

        // Try username first
        $user = $this->userModel->findByUsername($usernameOrEmployeeId);
        
        // Try employee ID if username not found
        if (!$user) {
            $user = $this->userModel->findByEmployeeId($usernameOrEmployeeId);
        }
        
        if (!$user || !$this->userModel->verifyPassword($password, $user['password_hash'])) {
            $this->recordFailedAttempt($ipAddress, $identKey);
            return null;
        }
        
        $this->clearFailedAttempts($ipAddress, $identKey);
        return $this->generateAuthResponse($user);
    }

    public function loginWithPin(string $pin, string $ipAddress = '0.0.0.0'): ?array
    {
        $pinKey = 'pin_login';
        if ($this->getLockoutRemainingSeconds($ipAddress, $pinKey) > 0) {
            return ['rate_limited' => true, 'retry_after' => $this->getLockoutRemainingSeconds($ipAddress, $pinKey)];
        }

        $user = $this->userModel->findByPin($pin);
        
        if (!$user) {
            $this->recordFailedAttempt($ipAddress, $pinKey);
            return null;
        }
        
        $this->clearFailedAttempts($ipAddress, $pinKey);
        return $this->generateAuthResponse($user);
    }

    public function logout(string $userId): bool
    {
        return $this->userModel->incrementTokenVersion($userId);
    }

    public function validateToken(string $token): ?array
    {
        try {
            $decoded = JWT::decode($token, new Key($this->jwtSecret, 'HS256'));
            $user = $this->userModel->findById($decoded->sub);
            
            if (!$user || !$user['is_active']) {
                return null;
            }

            $tokenVer = (int) ($decoded->tv ?? 1);
            $currentVer = (int) ($user['token_version'] ?? 1);
            if ($tokenVer !== $currentVer) {
                return null;
            }
            
            return $this->sanitizeUser($user);
        } catch (\Firebase\JWT\ExpiredException $e) {
            // Token expired -> Return null (401)
            return null;
        } catch (\Firebase\JWT\SignatureInvalidException $e) {
            // Invalid signature -> Return null (401)
            return null;
        } catch (\PDOException $e) {
            // Database Error -> Re-throw to cause 500 (NOT 401)
            throw $e;
        } catch (\Exception $e) {
            // Check if it's a JWT exception logic that isn't caught by above
            if (strpos(get_class($e), 'Firebase\JWT') !== false) {
                 return null;
            }
            // Unknown error -> Throw to cause 500
            throw $e;
        }
    }

    public function refreshToken(string $userId): ?array
    {
        $user = $this->userModel->findById($userId);
        
        if (!$user || !$user['is_active']) {
            return null;
        }
        
        return $this->generateAuthResponse($user);
    }

    private function generateAuthResponse(array $user): array
    {
        $token = $this->generateToken($user);
        $sanitizedUser = $this->sanitizeUser($user);
        
        // Check for open shift
        $openShift = $this->shiftModel->findOpenByUser($user['id']);
        
        return [
            'token' => $token,
            'expires_in' => $this->jwtExpiry,
            'user' => $sanitizedUser,
            'shift' => $openShift
        ];
    }

    private function generateToken(array $user): string
    {
        $issuedAt = time();
        $expiresAt = $issuedAt + $this->jwtExpiry;
        
        $payload = [
            'iss' => 'pos-api',
            'sub' => $user['id'],
            'iat' => $issuedAt,
            'exp' => $expiresAt,
            'role' => $user['role'],
            'tv' => (int) ($user['token_version'] ?? 1),
        ];
        
        return JWT::encode($payload, $this->jwtSecret, 'HS256');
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
