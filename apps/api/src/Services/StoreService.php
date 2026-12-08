<?php
/**
 * Store Service (Multi-Tenant Store Management, Registration & Profile)
 */

namespace App\Services;

use PDO;
use App\Config\TenantContext;
use App\Models\User;

class StoreService
{
    private PDO $db;
    private User $userModel;
    private AuthService $authService;

    public function __construct(PDO $db, User $userModel, AuthService $authService)
    {
        $this->db = $db;
        $this->userModel = $userModel;
        $this->authService = $authService;
    }

    public function normalizeStoreCode(string $code): string
    {
        $s = strtolower(trim($code));
        $s = preg_replace('/[^a-z0-9\-]/', '', $s) ?? '';
        return trim($s, '-');
    }

    public function isStoreCodeAvailable(string $rawCode): array
    {
        $code = $this->normalizeStoreCode($rawCode);
        if (strlen($code) < 3 || strlen($code) > 40) {
            return ['valid' => false, 'available' => false, 'normalized_code' => $code, 'reason' => 'Kode toko harus 3-40 karakter (huruf, angka, atau strip).'];
        }
        $reserved = ['admin', 'superadmin', 'platform', 'api', 'auth', 'system', 'demo-invalid', 'www', 'root'];
        if (in_array($code, $reserved, true)) {
            return ['valid' => false, 'available' => false, 'normalized_code' => $code, 'reason' => 'Kode toko tidak diizinkan.'];
        }

        $stmt = $this->db->prepare("SELECT id FROM stores WHERE store_code = :code LIMIT 1");
        $stmt->execute(['code' => $code]);
        $exists = (bool) $stmt->fetchColumn();

        return [
            'valid' => true,
            'available' => !$exists,
            'normalized_code' => $code,
            'reason' => $exists ? 'Kode toko sudah digunakan oleh toko lain.' : null,
        ];
    }

    public function getStoreById(string $storeId): ?array
    {
        $stmt = $this->db->prepare("SELECT * FROM stores WHERE id = :id LIMIT 1");
        $stmt->execute(['id' => $storeId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public function updateStoreProfile(string $storeId, array $data): array
    {
        $allowed = ['name', 'address', 'phone', 'receipt_header', 'receipt_footer'];
        $sets = [];
        $params = ['id' => $storeId];

        foreach ($allowed as $col) {
            if (array_key_exists($col, $data)) {
                $sets[] = "{$col} = :{$col}";
                $params[$col] = trim((string) ($data[$col] ?? ''));
            }
        }

        if (isset($params['name']) && $params['name'] === '') {
            throw new \Exception('Nama toko tidak boleh kosong.');
        }

        if (!empty($sets)) {
            $sql = "UPDATE stores SET " . implode(', ', $sets) . " WHERE id = :id";
            $stmt = $this->db->prepare($sql);
            $stmt->execute($params);
        }

        $updated = $this->getStoreById($storeId);
        if (!$updated) {
            throw new \Exception('Toko tidak ditemukan.');
        }
        return $updated;
    }

    /**
     * Pendaftaran toko baru mandiri (Self-Service Onboarding)
     */
    public function registerStore(array $data): array
    {
        $storeName = trim((string) ($data['store_name'] ?? ''));
        $rawCode = (string) ($data['store_code'] ?? $storeName);
        $fullName = trim((string) ($data['full_name'] ?? 'Owner'));
        $username = trim((string) ($data['username'] ?? 'admin'));
        $email = trim((string) ($data['email'] ?? ''));
        $password = (string) ($data['password'] ?? '');
        $pin = trim((string) ($data['pin_code'] ?? '1234'));

        if ($storeName === '') {
            throw new \Exception('Nama toko wajib diisi.');
        }
        if (strlen($password) < 6) {
            throw new \Exception('Kata sandi minimal 6 karakter.');
        }
        if (!preg_match('/^[a-zA-Z0-9_.\-]{3,40}$/', $username)) {
            throw new \Exception('Username minimal 3 karakter (huruf, angka, titik, underscore, atau strip).');
        }
        if ($pin !== '' && !preg_match('/^\d{4,6}$/', $pin)) {
            throw new \Exception('PIN kasir harus 4-6 digit angka.');
        }

        $check = $this->isStoreCodeAvailable($rawCode);
        if (!$check['valid'] || !$check['available']) {
            throw new \Exception($check['reason'] ?? 'Kode toko tidak tersedia.');
        }
        $storeCode = $check['normalized_code'];

        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $storeId = $this->generateUuid();
        $userId = $this->generateUuid();
        $trialEnds = date('Y-m-d H:i:s', strtotime('+14 days'));

        $this->db->beginTransaction();
        try {
            $stmtStore = $this->db->prepare(
                "INSERT INTO stores (id, store_code, name, address, phone, receipt_footer, plan, status, trial_ends_at, max_ai_scans_monthly, is_active)
                 VALUES (:id, :store_code, :name, :address, :phone, :footer, 'trial', 'trial', :trial_ends, 50, :is_active)"
            );
            $stmtStore->execute([
                'id' => $storeId,
                'store_code' => $storeCode,
                'name' => $storeName,
                'address' => trim((string) ($data['address'] ?? '-')),
                'phone' => trim((string) ($data['phone'] ?? '-')),
                'footer' => 'Terima kasih telah berbelanja di ' . $storeName,
                'trial_ends' => $trialEnds,
                'is_active' => $isPg ? 'true' : 1,
            ]);

            // Create Admin User scoped to new store
            $stmtUser = $this->db->prepare(
                "INSERT INTO users (id, store_id, username, employee_id, password_hash, pin_code, full_name, email, role, is_active, token_version)
                 VALUES (:id, :store_id, :username, :emp_id, :hash, :pin, :full_name, :email, 'admin', :is_active, 1)"
            );
            $stmtUser->execute([
                'id' => $userId,
                'store_id' => $storeId,
                'username' => $username,
                'emp_id' => 'ADM001',
                'hash' => password_hash($password, PASSWORD_BCRYPT),
                'pin' => $pin !== '' ? $pin : null,
                'full_name' => $fullName !== '' ? $fullName : $storeName,
                'email' => $email !== '' ? $email : null,
                'is_active' => $isPg ? 'true' : 1,
            ]);

            // Create explicit membership record
            try {
                $stmtMem = $this->db->prepare(
                    "INSERT INTO store_memberships (id, user_id, store_id, role, is_active)
                     VALUES (:id, :user_id, :store_id, 'admin', :is_active)"
                );
                $stmtMem->execute([
                    'id' => $this->generateUuid(),
                    'user_id' => $userId,
                    'store_id' => $storeId,
                    'is_active' => $isPg ? 'true' : 1,
                ]);
            } catch (\Exception $e) {
                // Optional table if older DB
            }

            // Seed starter categories for the new store
            $starterCats = [
                ['Umum', 'category', 'umum'],
                ['ATK', 'edit', 'atk'],
                ['Kertas', 'description', 'kertas'],
                ['Packaging', 'inventory_2', 'packaging'],
                ['Jasa', 'design_services', 'jasa'],
            ];
            $stmtCat = $this->db->prepare(
                "INSERT INTO categories (store_id, name, icon, slug, is_active) VALUES (:store_id, :name, :icon, :slug, :is_active)"
            );
            foreach ($starterCats as $c) {
                $stmtCat->execute([
                    'store_id' => $storeId,
                    'name' => $c[0],
                    'icon' => $c[1],
                    'slug' => $c[2],
                    'is_active' => $isPg ? 'true' : 1,
                ]);
            }

            $this->db->commit();

            // Authenticate newly created store & admin user
            TenantContext::setStore($storeId, $storeCode);
            $auth = $this->authService->loginWithCredentials($username, $password, $storeCode);
            if (!$auth) {
                throw new \Exception('Toko berhasil dibuat, silakan login dengan kode toko Anda.');
            }
            return $auth;
        } catch (\Exception $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    /**
     * Daftar toko yang dapat diakses oleh user saat ini (primary + store_memberships).
     */
    public function getUserStores(string $userId, string $primaryStoreId): array
    {
        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $activeFlag = $isPg ? 'true' : '1';

        $stmt = $this->db->prepare(
            "SELECT DISTINCT s.id, s.store_code, s.name, s.status, s.plan, s.address, s.phone
             FROM stores s
             LEFT JOIN store_memberships sm ON sm.store_id = s.id AND sm.user_id = :uid AND sm.is_active = {$activeFlag}
             WHERE s.is_active = {$activeFlag}
               AND (s.id = :primary_sid OR sm.user_id IS NOT NULL)
             ORDER BY s.name ASC"
        );
        $stmt->execute([
            'uid' => $userId,
            'primary_sid' => $primaryStoreId,
        ]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }

    /**
     * Pindah toko aktif untuk pemilik yang terdaftar di >1 toko via store_memberships.
     */
    public function switchStore(string $userId, string $currentStoreId, string $targetStoreCode): array
    {
        $code = $this->normalizeStoreCode($targetStoreCode);
        if ($code === '') {
            throw new \Exception('Kode toko tujuan tidak valid.');
        }

        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $activeFlag = $isPg ? 'true' : '1';

        $stmt = $this->db->prepare(
            "SELECT s.*, COALESCE(sm.role, u.role) AS membership_role
             FROM stores s
             LEFT JOIN store_memberships sm ON sm.store_id = s.id AND sm.user_id = :uid_sm AND sm.is_active = {$activeFlag}
             LEFT JOIN users u ON u.id = :uid_u AND u.store_id = s.id AND u.is_active = {$activeFlag}
             WHERE s.store_code = :code AND s.is_active = {$activeFlag}
               AND (sm.id IS NOT NULL OR u.id IS NOT NULL)
             LIMIT 1"
        );
        $stmt->execute([
            'uid_sm' => $userId,
            'uid_u' => $userId,
            'code' => $code,
        ]);
        $targetStore = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$targetStore) {
            throw new \Exception('Anda tidak memiliki izin akses ke toko tersebut.');
        }

        if (($targetStore['status'] ?? 'active') === 'suspended') {
            throw new \Exception('Toko tujuan sedang dinonaktifkan.');
        }

        // Load user record (keep active user identity, override store context safely)
        $stmtUser = $this->db->prepare("SELECT * FROM users WHERE id = :id LIMIT 1");
        $stmtUser->execute(['id' => $userId]);
        $user = $stmtUser->fetch(PDO::FETCH_ASSOC);
        if (!$user || !$user['is_active']) {
            throw new \Exception('Akun pengguna tidak aktif.');
        }

        $user['store_id'] = $targetStore['id'];
        $user['store_code'] = $targetStore['store_code'];
        if (!empty($targetStore['membership_role'])) {
            $user['role'] = $targetStore['membership_role'];
        }

        TenantContext::setStore($targetStore['id'], $targetStore['store_code'], $targetStore);
        return $this->authService->issueTokenForStoreUser($user, $targetStore);
    }

    private function generateUuid(): string
    {
        $data = random_bytes(16);
        $data[6] = chr(ord($data[6]) & 0x0f | 0x40);
        $data[8] = chr(ord($data[8]) & 0x3f | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }
}
