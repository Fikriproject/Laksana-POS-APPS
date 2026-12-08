<?php
/**
 * Supplier Model
 */

namespace App\Models;

class Supplier extends Model
{
    protected string $table = 'suppliers';

    public function findAllActive(): array
    {
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE store_id = :store_id AND is_active = 1 ORDER BY name"
        );
        $stmt->execute(['store_id' => $this->getStoreId()]);
        
        return $stmt->fetchAll();
    }

    public function search(string $query): array
    {
        $searchTerm = "%{$query}%";
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} 
             WHERE store_id = :store_id AND name LIKE :query AND is_active = 1
             ORDER BY name
             LIMIT 20"
        );
        $stmt->execute(['store_id' => $this->getStoreId(), 'query' => $searchTerm]);
        
        return $stmt->fetchAll();
    }
}
