<?php
/**
 * Shift Model
 */

namespace App\Models;

class Shift extends Model
{
    protected string $table = 'shifts';

    public function findCurrentOpen(): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT s.*, u.full_name as user_name, u.role as user_role
             FROM {$this->table} s
             LEFT JOIN users u ON s.user_id = u.id
             WHERE s.store_id = :store_id AND s.status = 'open'
             ORDER BY s.started_at DESC
             LIMIT 1"
        );
        $stmt->execute(['store_id' => $this->getStoreId()]);
        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function findOpenByUser(string $userId): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT s.*, u.full_name as user_name, u.role as user_role
             FROM {$this->table} s
             LEFT JOIN users u ON s.user_id = u.id
             WHERE s.user_id = :user_id AND s.store_id = :store_id AND s.status = 'open'
             ORDER BY s.started_at DESC
             LIMIT 1"
        );
        $stmt->execute(['user_id' => $userId, 'store_id' => $this->getStoreId()]);
        
        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function getShiftWithUser(string $shiftId): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT s.*, u.full_name as user_name, u.role as user_role
             FROM {$this->table} s
             LEFT JOIN users u ON s.user_id = u.id
             WHERE s.id = :id AND s.store_id = :store_id"
        );
        $stmt->execute(['id' => $shiftId, 'store_id' => $this->getStoreId()]);
        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function getShiftsByDate(string $date): array
    {
        $stmt = $this->db->prepare(
            "SELECT s.*, u.full_name as user_name, u.role as user_role
             FROM {$this->table} s
             LEFT JOIN users u ON s.user_id = u.id
             WHERE s.store_id = :store_id AND DATE(s.started_at) = :date
             ORDER BY s.started_at ASC"
        );
        $stmt->execute(['store_id' => $this->getStoreId(), 'date' => $date]);
        return $stmt->fetchAll() ?: [];
    }

    public function openShift(string $userId, float $openingCash = 0): string
    {
        return $this->create([
            'store_id' => $this->getStoreId(),
            'user_id' => $userId,
            'opening_cash' => $openingCash,
            'status' => 'open'
        ]);
    }

    public function closeShift(string $shiftId, float $closingCash): bool
    {
        $stmt = $this->db->prepare(
            "UPDATE {$this->table} 
             SET status = 'closed', closing_cash = :closing_cash, ended_at = CURRENT_TIMESTAMP 
             WHERE id = :id AND store_id = :store_id"
        );
        
        return $stmt->execute(['closing_cash' => $closingCash, 'id' => $shiftId, 'store_id' => $this->getStoreId()]);
    }

    public function getShiftDuration(string $shiftId): ?string
    {
        $stmt = $this->db->prepare(
            "SELECT 
                CASE 
                    WHEN ended_at IS NOT NULL THEN ended_at - started_at
                    ELSE CURRENT_TIMESTAMP - started_at
                END as duration
             FROM {$this->table} WHERE id = :id AND store_id = :store_id"
        );
        $stmt->execute(['id' => $shiftId, 'store_id' => $this->getStoreId()]);
        
        $result = $stmt->fetch();
        return $result ? $result['duration'] : null;
    }
}
