<?php

namespace App\Services;

use App\Models\User;
use Exception;

class UserService
{
    private User $userModel;

    public function __construct(User $userModel)
    {
        $this->userModel = $userModel;
    }

    private const ALLOWED_ROLES = ['admin', 'manager', 'cashier'];
    private const ALLOWED_CREATE_FIELDS = ['username', 'password', 'full_name', 'email', 'employee_id', 'role', 'pin_code', 'is_active', 'permissions'];
    private const ALLOWED_UPDATE_FIELDS = ['full_name', 'email', 'employee_id', 'role', 'is_active', 'permissions', 'password', 'pin_code'];

    public function getAllUsers()
    {
        return $this->userModel->findAllWithStats();
    }

    public function createUser(array $data, ?array $actor = null)
    {
        $filtered = array_intersect_key($data, array_flip(self::ALLOWED_CREATE_FIELDS));

        $role = strtolower(trim((string) ($filtered['role'] ?? 'cashier')));
        if (!in_array($role, self::ALLOWED_ROLES, true)) {
            throw new Exception("Role pengguna tidak valid");
        }
        if ($role === 'admin' && $actor !== null && ($actor['role'] ?? '') !== 'admin') {
            throw new Exception("Hanya Admin yang dapat membuat akun Admin");
        }
        $filtered['role'] = $role;

        if (isset($filtered['pin_code']) && $filtered['pin_code'] !== '' && $filtered['pin_code'] !== null) {
            $pin = trim((string) $filtered['pin_code']);
            if (!preg_match('/^\d{4}$/', $pin)) {
                throw new Exception("PIN harus tepat 4 digit angka");
            }
            $filtered['pin_code'] = $pin;
        }

        // Check if username already exists
        if ($this->userModel->findByUsername($filtered['username'])) {
            throw new Exception("Username sudah digunakan");
        }
        
        // Check employee ID
        if (!empty($filtered['employee_id']) && $this->userModel->findByEmployeeId($filtered['employee_id'])) {
            throw new Exception("ID Karyawan sudah digunakan");
        }

        return $this->userModel->createUser($filtered);
    }

    public function updateUser(string $id, array $data, ?array $actor = null)
    {
        $target = $this->userModel->findById($id);
        if (!$target) {
            throw new Exception("User tidak ditemukan");
        }

        $actorIsAdmin = ($actor === null) || (($actor['role'] ?? '') === 'admin');
        if (!$actorIsAdmin && (($target['role'] ?? '') === 'admin')) {
            throw new Exception("Hanya Admin yang dapat mengubah data akun Admin");
        }

        $filtered = array_intersect_key($data, array_flip(self::ALLOWED_UPDATE_FIELDS));

        if (array_key_exists('role', $filtered)) {
            $newRole = strtolower(trim((string) $filtered['role']));
            if (!in_array($newRole, self::ALLOWED_ROLES, true)) {
                throw new Exception("Role pengguna tidak valid");
            }
            if ($newRole === 'admin' && !$actorIsAdmin) {
                throw new Exception("Hanya Admin yang dapat menetapkan role Admin");
            }
            $filtered['role'] = $newRole;
        }

        if (array_key_exists('is_active', $filtered)) {
            $isActive = (int) (bool) $filtered['is_active'];
            if ($actor !== null && ($actor['id'] ?? '') === $id && $isActive === 0) {
                throw new Exception("Tidak dapat menonaktifkan akun sendiri");
            }
            $filtered['is_active'] = $isActive;
        }

        if (array_key_exists('password', $filtered)) {
            if (trim((string) $filtered['password']) === '') {
                unset($filtered['password']);
            } elseif (strlen((string) $filtered['password']) < 6) {
                throw new Exception("Password minimal 6 karakter");
            }
        }

        if (array_key_exists('pin_code', $filtered)) {
            if ($filtered['pin_code'] === '' || $filtered['pin_code'] === null) {
                $filtered['pin_code'] = null;
            } elseif (!preg_match('/^\d{4}$/', (string) $filtered['pin_code'])) {
                throw new Exception("PIN harus tepat 4 digit angka");
            }
        }

        if (empty($filtered)) {
            throw new Exception("Tidak ada field valid untuk diperbarui");
        }

        return $this->userModel->update($id, $filtered);
    }

    public function deleteUser(string $id, ?array $actor = null)
    {
        $target = $this->userModel->findById($id);
        if (!$target) {
            throw new Exception("User tidak ditemukan");
        }
        if ($actor !== null && ($actor['id'] ?? '') === $id) {
            throw new Exception("Tidak dapat menonaktifkan akun sendiri");
        }
        if ($actor !== null && ($actor['role'] ?? '') !== 'admin' && (($target['role'] ?? '') === 'admin')) {
            throw new Exception("Hanya Admin yang dapat menonaktifkan akun Admin");
        }

        return $this->userModel->update($id, ['is_active' => 0]);
    }
}
