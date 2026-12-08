<?php
/**
 * Category Model
 */

namespace App\Models;

class Category extends Model
{
    protected string $table = 'categories';
    protected string $primaryKey = 'id';

    public function findBySlug(string $slug): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE slug = :slug AND store_id = :store_id LIMIT 1"
        );
        $stmt->execute(['slug' => $slug, 'store_id' => $this->getStoreId()]);
        
        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function findAllActive(): array
    {
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} WHERE store_id = :store_id AND is_active = true ORDER BY name"
        );
        $stmt->execute(['store_id' => $this->getStoreId()]);
        
        return $stmt->fetchAll();
    }

    public function getWithProductCount(): array
    {
        $stmt = $this->db->prepare(
            "SELECT c.*, COUNT(p.id) as product_count
             FROM {$this->table} c
             LEFT JOIN products p ON c.id = p.category_id AND p.is_active = true AND p.store_id = c.store_id
             WHERE c.store_id = :store_id AND c.is_active = true
             GROUP BY c.id
             ORDER BY c.name"
        );
        $stmt->execute(['store_id' => $this->getStoreId()]);
        
        return $stmt->fetchAll();
    }
}
