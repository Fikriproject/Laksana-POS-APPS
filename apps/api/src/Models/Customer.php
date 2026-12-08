<?php
/**
 * Customer Model
 */

namespace App\Models;

class Customer extends Model
{
    protected string $table = 'customers';

    public function search(string $query): array
    {
        $searchTerm = "%{$query}%";
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} 
             WHERE store_id = :store_id AND (name LIKE :q1 OR phone LIKE :q2 OR email LIKE :q3)
             ORDER BY name
             LIMIT 20"
        );
        $stmt->execute(['store_id' => $this->getStoreId(), 'q1' => $searchTerm, 'q2' => $searchTerm, 'q3' => $searchTerm]);
        
        return $stmt->fetchAll();
    }

    public function findByPhone(string $phone): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE phone = :phone AND store_id = :store_id LIMIT 1"
        );
        $stmt->execute(['phone' => $phone, 'store_id' => $this->getStoreId()]);
        
        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function addLoyaltyPoints(string $customerId, int $points): bool
    {
        $stmt = $this->db->prepare(
            "UPDATE {$this->table} 
             SET loyalty_points = loyalty_points + :points 
             WHERE id = :id AND store_id = :store_id"
        );
        
        return $stmt->execute(['points' => $points, 'id' => $customerId, 'store_id' => $this->getStoreId()]);
    }
}
