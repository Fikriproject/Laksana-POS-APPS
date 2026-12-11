<?php
/**
 * User Model (Multi-Tenant Store-Scoped)
 */

namespace App\Models;

use PDO;

class User extends Model
{
    protected string $table = 'users';

    public function __construct(PDO $db)
    {
        parent::__construct($db);
        try {
            $this->db->exec("ALTER TABLE {$this->table} ADD COLUMN permissions TEXT DEFAULT NULL");
        } catch (\Exception $e) {
            // Column already exists or handled by DBMS
        }
        try {
            $this->db->exec("ALTER TABLE {$this->table} ADD COLUMN token_version INT NOT NULL DEFAULT 1");
        } catch (\Exception $e) {
            // Column already exists or handled by DBMS
        }
    }

    public function findByUsername(string $username, ?string $storeId = null): ?array
    {
        $sid = $storeId ?: $this->getStoreId();
        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $activeCheck = $isPg ? "is_active = true" : "is_active = 1";

        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE username = :username AND store_id = :store_id AND {$activeCheck} LIMIT 1"
        );
        $stmt->execute(['username' => $username, 'store_id' => $sid]);

        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function findByEmployeeId(string $employeeId, ?string $storeId = null): ?array
    {
        $sid = $storeId ?: $this->getStoreId();
        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $activeCheck = $isPg ? "is_active = true" : "is_active = 1";

        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE employee_id = :employee_id AND store_id = :store_id AND {$activeCheck} LIMIT 1"
        );
        $stmt->execute(['employee_id' => $employeeId, 'store_id' => $sid]);

        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function findByEmail(string $email, ?string $storeId = null): ?array
    {
        $sid = $storeId ?: $this->getStoreId();
        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $activeCheck = $isPg ? "is_active = true" : "is_active = 1";

        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE LOWER(TRIM(email)) = LOWER(TRIM(:email)) AND store_id = :store_id AND {$activeCheck} LIMIT 1"
        );
        $stmt->execute(['email' => $email, 'store_id' => $sid]);

        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function findAllActiveByEmail(string $email): array
    {
        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $activeCheck = $isPg ? "u.is_active = true" : "u.is_active = 1";
        $storeActiveCheck = $isPg ? "s.is_active = true" : "s.is_active = 1";

        $stmt = $this->db->prepare(
            "SELECT u.*, s.store_code, s.name AS store_name, s.status AS store_status
             FROM {$this->table} u
             JOIN stores s ON u.store_id = s.id
             WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(:email))
               AND {$activeCheck} AND {$storeActiveCheck}"
        );
        $stmt->execute(['email' => $email]);
        return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }

    public function findByPin(string $pin, ?string $storeId = null): ?array
    {
        $sid = $storeId ?: $this->getStoreId();
        $isPg = ($this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'pgsql');
        $activeCheck = $isPg ? "is_active = true" : "is_active = 1";

        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE pin_code = :pin AND store_id = :store_id AND {$activeCheck} LIMIT 1"
        );
        $stmt->execute(['pin' => $pin, 'store_id' => $sid]);

        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function findByRole(string $role): array
    {
        $stmt = $this->db->prepare(
            "SELECT id, store_id, username, employee_id, full_name, email, role, avatar_url, is_active, created_at
             FROM {$this->table} WHERE role = :role AND store_id = :store_id ORDER BY full_name"
        );
        $stmt->execute(['role' => $role, 'store_id' => $this->getStoreId()]);

        return $stmt->fetchAll();
    }

    public function createUser(array $data): string
    {
        $data['password_hash'] = password_hash($data['password'], PASSWORD_BCRYPT);
        unset($data['password']);

        if (empty($data['store_id'])) {
            $data['store_id'] = $this->getStoreId();
        }
        if (!isset($data['token_version'])) {
            $data['token_version'] = 1;
        }

        if (isset($data['permissions'])) {
            if (is_array($data['permissions'])) {
                $data['permissions'] = json_encode($data['permissions']);
            }
        }

        return $this->create($data);
    }

    public function verifyPassword(string $password, string $hash): bool
    {
        return password_verify($password, $hash);
    }

    public function updatePassword(string $userId, string $newPassword): bool
    {
        $hash = password_hash($newPassword, PASSWORD_BCRYPT);

        $stmt = $this->db->prepare(
            "UPDATE {$this->table} SET password_hash = :hash, token_version = COALESCE(token_version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND store_id = :store_id"
        );

        return $stmt->execute(['hash' => $hash, 'id' => $userId, 'store_id' => $this->getStoreId()]);
    }

    public function updatePin(string $userId, string $pin): bool
    {
        $stmt = $this->db->prepare(
            "UPDATE {$this->table} SET pin_code = :pin, token_version = COALESCE(token_version, 1) + 1, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND store_id = :store_id"
        );

        return $stmt->execute(['pin' => $pin, 'id' => $userId, 'store_id' => $this->getStoreId()]);
    }

    public function bumpTokenVersion(string $userId): bool
    {
        $stmt = $this->db->prepare(
            "UPDATE {$this->table} SET token_version = COALESCE(token_version, 1) + 1 WHERE id = :id"
        );
        return $stmt->execute(['id' => $userId]);
    }

    public function incrementTokenVersion(string $userId): bool
    {
        return $this->bumpTokenVersion($userId);
    }

    public function findAllWithStats(): array
    {
        $sql = "SELECT u.id, u.store_id, u.username, u.full_name, u.email, u.role, u.employee_id, u.is_active, u.created_at, u.permissions,
                (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.store_id = u.store_id) as total_transactions
                FROM {$this->table} u
                WHERE u.store_id = :store_id
                ORDER BY u.full_name ASC";

        $stmt = $this->db->prepare($sql);
        $stmt->execute(['store_id' => $this->getStoreId()]);

        $users = $stmt->fetchAll();
        foreach ($users as &$u) {
            if (isset($u['permissions'])) {
                if (is_string($u['permissions'])) {
                    $u['permissions'] = json_decode($u['permissions'], true) ?? [];
                }
            } else {
                $u['permissions'] = [];
            }
        }
        return $users;
    }

    public function update(string $id, array $data): bool
    {
        $bumpToken = isset($data['password']) || isset($data['pin_code']) || isset($data['role']) || array_key_exists('is_active', $data);
        if (isset($data['password'])) {
            $data['password_hash'] = password_hash($data['password'], PASSWORD_BCRYPT);
            unset($data['password']);
        }

        if (isset($data['permissions'])) {
            if (is_array($data['permissions'])) {
                $data['permissions'] = json_encode($data['permissions']);
            }
        }

        $ok = parent::update($id, $data);
        if ($ok && $bumpToken) {
            $this->bumpTokenVersion($id);
        }
        return $ok;
    }
}
