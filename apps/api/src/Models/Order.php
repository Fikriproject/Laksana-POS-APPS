<?php
/**
 * Order Model
 */

namespace App\Models;

use PDO;

class Order extends Model
{
    protected string $table = 'orders';

    public function findByOrderNumber(string $orderNumber): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT o.*, u.full_name as cashier_name, c.name as customer_name
             FROM {$this->table} o
             LEFT JOIN users u ON o.user_id = u.id
             LEFT JOIN customers c ON o.customer_id = c.id
             WHERE o.order_number = :order_number AND o.store_id = :store_id"
        );
        $stmt->execute(['order_number' => $orderNumber, 'store_id' => $this->getStoreId()]);
        
        $result = $stmt->fetch();
        return $result ?: null;
    }

    public function findAll(int $limit = 100, int $offset = 0): array
    {
        $stmt = $this->db->prepare(
            "SELECT o.*, u.full_name as cashier_name
             FROM {$this->table} o
             LEFT JOIN users u ON o.user_id = u.id
             WHERE o.store_id = :store_id
             ORDER BY o.created_at DESC
             LIMIT :limit OFFSET :offset"
        );
        $stmt->bindValue(':store_id', $this->getStoreId());
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();
        return $stmt->fetchAll();
    }

    public function findWithDetails(string $id): ?array
    {
        $stmt = $this->db->prepare(
            "SELECT o.*, u.full_name as cashier_name
             FROM {$this->table} o
             LEFT JOIN users u ON o.user_id = u.id
             WHERE o.id = :id AND o.store_id = :store_id"
        );
        $stmt->execute(['id' => $id, 'store_id' => $this->getStoreId()]);
        $order = $stmt->fetch();
        if (!$order) {
            return null;
        }
        
        // Get order items with product details
        $stmt = $this->db->prepare(
            "SELECT oi.*, p.name as product_name, p.image_url, p.sku
             FROM order_items oi
             LEFT JOIN products p ON oi.product_id = p.id
             WHERE oi.order_id = :order_id AND oi.store_id = :store_id"
        );
        $stmt->execute(['order_id' => $id, 'store_id' => $this->getStoreId()]);
        $items = $stmt->fetchAll();
        foreach ($items as &$item) {
            if (empty($item['product_name']) && !empty($item['name'])) {
                $item['product_name'] = $item['name'];
            }
        }
        $order['items'] = $items;
        
        return $order;
    }

    public function findByDateRange(string $startDate, string $endDate, int $limit = 100, int $offset = 0): array
    {
        $stmt = $this->db->prepare(
            "SELECT o.*, u.full_name as cashier_name
             FROM {$this->table} o
             LEFT JOIN users u ON o.user_id = u.id
             WHERE o.store_id = :store_id AND o.created_at BETWEEN :start_date AND :end_date
             ORDER BY o.created_at DESC
             LIMIT :limit OFFSET :offset"
        );
        $stmt->bindValue(':store_id', $this->getStoreId());
        $stmt->bindValue(':start_date', $startDate);
        $stmt->bindValue(':end_date', $endDate);
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();
        
        return $stmt->fetchAll();
    }

    public function findByUser(string $userId, int $limit = 50): array
    {
        $stmt = $this->db->prepare(
            "SELECT * FROM {$this->table} 
             WHERE user_id = :user_id AND store_id = :store_id
             ORDER BY created_at DESC 
             LIMIT :limit"
        );
        $stmt->bindValue(':user_id', $userId);
        $stmt->bindValue(':store_id', $this->getStoreId());
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->execute();
        
        return $stmt->fetchAll();
    }

    public function generateOrderNumber(): string
    {
        $date = date('Ymd');
        $prefix = "#{$date}-";
        $storeId = $this->getStoreId();

        $stmt = $this->db->prepare(
            "SELECT order_number FROM {$this->table}
             WHERE store_id = :store_id AND order_number LIKE :prefix
             ORDER BY order_number DESC
             LIMIT 1"
        );
        $stmt->execute(['store_id' => $storeId, 'prefix' => $prefix . '%']);
        $lastOrderNumber = $stmt->fetchColumn();

        $nextNumber = 1;
        if (is_string($lastOrderNumber) && preg_match('/-(\d+)$/', $lastOrderNumber, $m)) {
            $nextNumber = ((int) $m[1]) + 1;
        }

        for ($i = 0; $i < 10; $i++) {
            $candidate = sprintf('#%s-%04d', $date, $nextNumber + $i);
            $chk = $this->db->prepare("SELECT 1 FROM {$this->table} WHERE store_id = :store_id AND order_number = :num LIMIT 1");
            $chk->execute(['store_id' => $storeId, 'num' => $candidate]);
            if (!$chk->fetchColumn()) {
                return $candidate;
            }
        }

        return sprintf('#%s-%s', $date, strtoupper(substr(bin2hex(random_bytes(3)), 0, 6)));
    }

    public function updateStatus(string $orderId, string $status): bool
    {
        $stmt = $this->db->prepare(
            "UPDATE {$this->table} SET status = :status WHERE id = :id AND store_id = :store_id"
        );
        
        return $stmt->execute(['status' => $status, 'id' => $orderId, 'store_id' => $this->getStoreId()]);
    }

    public function getTodaySummary(): array
    {
        $today = date('Y-m-d');
        $storeId = $this->getStoreId();
        
        // Use DATE(created_at) = :today for compatibility
        $stmt = $this->db->prepare(
            "SELECT 
                COUNT(CASE WHEN status = 'completed' THEN 1 END) as total_transactions,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN total_amount ELSE 0 END), 0) as total_revenue,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN (total_amount - tax_amount) ELSE 0 END), 0) as net_sales,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN tax_amount ELSE 0 END), 0) as total_tax,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN discount_amount ELSE 0 END), 0) as total_discounts,
                COALESCE(
                    (SELECT SUM(oi.purchase_price * oi.quantity)
                     FROM order_items oi
                     JOIN orders o2 ON oi.order_id = o2.id
                     WHERE o2.store_id = :store_sub AND CAST(o2.created_at AS DATE) = :today_sub AND o2.status = 'completed')
                , 0) as total_cogs,
                COALESCE(AVG(CASE WHEN status = 'completed' THEN total_amount END), 0) as avg_order_value,
                COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_orders,
                COUNT(CASE WHEN status = 'refunded' THEN 1 END) as refunded_orders
             FROM {$this->table}
             WHERE store_id = :store_main AND CAST(created_at AS DATE) = :today_main"
        );
        $stmt->execute([
            'store_sub' => $storeId,
            'today_sub' => $today,
            'store_main' => $storeId,
            'today_main' => $today,
        ]);
        
        return $stmt->fetch();
    }

    public function getOverallStats(): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                COUNT(*) as total_transactions,
                COALESCE(SUM(total_amount), 0) as total_revenue,
                COALESCE(AVG(total_amount), 0) as avg_order_value
             FROM {$this->table}
             WHERE store_id = :store_id AND status = 'completed'"
        );
        $stmt->execute(['store_id' => $this->getStoreId()]);
        
        return $stmt->fetch();
    }
}
