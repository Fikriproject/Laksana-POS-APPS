<?php
/**
 * Order Service
 */

namespace App\Services;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\InventoryLog;
use App\Config\TenantContext;
use PDO;

class OrderService
{
    private Order $orderModel;
    private OrderItem $orderItemModel;
    private Product $productModel;
    private InventoryLog $inventoryLogModel;
    private PDO $db;

    public function __construct(
        Order $orderModel,
        OrderItem $orderItemModel,
        Product $productModel,
        InventoryLog $inventoryLogModel,
        PDO $db
    ) {
        $this->orderModel = $orderModel;
        $this->orderItemModel = $orderItemModel;
        $this->productModel = $productModel;
        $this->inventoryLogModel = $inventoryLogModel;
        $this->db = $db;
    }

    private function lockAndFindProduct(string $productId): ?array
    {
        $driver = strtolower((string) $this->db->getAttribute(PDO::ATTR_DRIVER_NAME));
        if ($driver === 'mysql' || $driver === 'pgsql') {
            $stmt = $this->db->prepare("SELECT * FROM products WHERE id = :id AND store_id = :store_id FOR UPDATE");
            $stmt->execute([
                'id' => $productId,
                'store_id' => TenantContext::getStoreId(),
            ]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            return $row ?: null;
        }
        return $this->productModel->findById($productId);
    }

    private function resolveAuthoritativeItemPricing(array $product, array $item, int $qty): array
    {
        $requestedUnit = trim((string) ($item['unit_name'] ?? ''));
        $baseUnit = trim((string) ($product['base_unit'] ?? 'pcs')) ?: 'pcs';
        $tier = strtolower(trim((string) ($item['price_tier'] ?? 'retail')));
        if (!in_array($tier, ['retail', 'wholesale', 'reseller'], true)) {
            $tier = 'retail';
        }

        $matchedUnit = null;
        if ($requestedUnit !== '') {
            try {
                $stmt = $this->db->prepare(
                    "SELECT unit_name, conversion_factor, price, wholesale_price, reseller_price
                     FROM product_units WHERE product_id = :pid"
                );
                $stmt->execute(['pid' => $product['id']]);
                foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $u) {
                    if (strcasecmp((string) ($u['unit_name'] ?? ''), $requestedUnit) === 0) {
                        $matchedUnit = $u;
                        break;
                    }
                }
            } catch (\Throwable $e) {
                $matchedUnit = null;
            }
        }

        if ($matchedUnit !== null) {
            $conversionFactor = max(1, (int) ($matchedUnit['conversion_factor'] ?? 1));
            $unitName = (string) $matchedUnit['unit_name'];
            if ($tier === 'reseller' && isset($matchedUnit['reseller_price']) && $matchedUnit['reseller_price'] !== null) {
                $unitPrice = (float) $matchedUnit['reseller_price'];
            } elseif ($tier === 'wholesale' && isset($matchedUnit['wholesale_price']) && $matchedUnit['wholesale_price'] !== null) {
                $unitPrice = (float) $matchedUnit['wholesale_price'];
            } else {
                $unitPrice = (float) ($matchedUnit['price'] ?? 0);
            }
            return [$unitName, $conversionFactor, $tier, max(0.0, $unitPrice)];
        }

        $conversionFactor = 1;
        $unitName = $baseUnit;
        if ($tier === 'reseller' && isset($product['reseller_price']) && $product['reseller_price'] !== null) {
            $unitPrice = (float) $product['reseller_price'];
        } elseif ($tier === 'wholesale' && isset($product['wholesale_price']) && $product['wholesale_price'] !== null) {
            $unitPrice = (float) $product['wholesale_price'];
        } else {
            $minQty = max(1, (int) ($product['wholesale_min_qty'] ?? 12));
            if (isset($product['wholesale_price']) && $product['wholesale_price'] !== null && $qty >= $minQty) {
                $unitPrice = (float) $product['wholesale_price'];
            } else {
                $unitPrice = (float) ($product['price'] ?? 0);
            }
        }

        return [$unitName, $conversionFactor, $tier, max(0.0, $unitPrice)];
    }

    public function createOrder(
        string $userId,
        array $items,
        string $paymentMethod,
        ?string $customerId = null,
        ?string $shiftId = null,
        float $discountAmount = 0,
        ?string $notes = null,
        float $amountPaid = 0,
        float $taxAmount = 0
    ): array {
        // Pastikan kolom orders.payment_method tidak terkunci oleh ENUM lama (harus di luar transaksi)
        SettlementHelper::ensureOrderPaymentColumns($this->db);

        $storeId = TenantContext::getStoreId();

        $this->db->beginTransaction();
        
        try {
            // Muat peta kategori -> settlement_group sekali per order khusus toko ini
            $categoryGroupMap = [];
            $hasOrderItemSettlementCol = false;
            try {
                $catStmt = $this->db->prepare("SELECT id, name, settlement_group FROM categories WHERE store_id = :store_id");
                $catStmt->execute(['store_id' => $storeId]);
                foreach ($catStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $catRow) {
                    $group = strtolower(trim((string) ($catRow['settlement_group'] ?? '')));
                    if (!in_array($group, ['utama', 'hvs', 'peci'], true) || $group === 'utama') {
                        $catNameLower = strtolower(trim((string) ($catRow['name'] ?? '')));
                        if (str_contains($catNameLower, 'hvs')) {
                            $group = 'hvs';
                        } elseif (str_contains($catNameLower, 'peci')) {
                            $group = 'peci';
                        } else {
                            $group = 'utama';
                        }
                    }
                    $categoryGroupMap[(string) $catRow['id']] = $group;
                }
            } catch (\Exception $e) {
                try {
                    $catStmt = $this->db->prepare("SELECT id, name FROM categories WHERE store_id = :store_id");
                    $catStmt->execute(['store_id' => $storeId]);
                    foreach ($catStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $catRow) {
                        $catNameLower = strtolower(trim((string) ($catRow['name'] ?? '')));
                        $categoryGroupMap[(string) $catRow['id']] = str_contains($catNameLower, 'hvs')
                            ? 'hvs'
                            : (str_contains($catNameLower, 'peci') ? 'peci' : 'utama');
                    }
                } catch (\Exception $ex) {}
            }

            try {
                $colCheck = $this->db->query("SHOW COLUMNS FROM order_items LIKE 'settlement_group'");
                $hasOrderItemSettlementCol = (bool) ($colCheck && $colCheck->fetch(PDO::FETCH_ASSOC));
            } catch (\Exception $e) {}

            // Calculate totals
            $subtotal = 0;
            $orderItems = [];
            
            foreach ($items as $item) {
                $qty = isset($item['quantity']) && is_numeric($item['quantity']) ? (int) $item['quantity'] : 0;
                if ($qty <= 0 || $qty > 100000) {
                    throw new \Exception('Kuantitas item harus lebih dari 0');
                }

                $product = $this->lockAndFindProduct((string) ($item['product_id'] ?? ''));
                
                if (!$product) {
                    throw new \Exception("Product not found: {$item['product_id']}");
                }

                [$unitName, $conversionFactor, $priceTier, $unitPrice] = $this->resolveAuthoritativeItemPricing($product, $item, $qty);
                $deductStock = $qty * $conversionFactor;
                
                if ((int) $product['stock_quantity'] < $deductStock) {
                    throw new \Exception("Insufficient stock for: {$product['name']} (Stok: {$product['stock_quantity']}, Butuh: {$deductStock})");
                }

                $itemSubtotal = round($unitPrice * $qty, 2);
                $subtotal += $itemSubtotal;

                $catIdKey = isset($product['category_id']) ? (string) $product['category_id'] : '';
                $settlementGroup = $categoryGroupMap[$catIdKey] ?? 'utama';

                $orderItemData = [
                    'product_id' => $product['id'],
                    'product_name' => $product['name'],
                    'unit_name' => $unitName,
                    'conversion_factor' => $conversionFactor,
                    'price_tier' => $priceTier,
                    'unit_price' => $unitPrice,
                    'purchase_price' => round((float) ($product['purchase_price'] ?? 0) * $conversionFactor, 2),
                    'quantity' => $qty,
                    'subtotal' => $itemSubtotal,
                    'deduct_stock' => $deductStock,
                    'current_stock' => (int) $product['stock_quantity'],
                ];
                if ($hasOrderItemSettlementCol) {
                    $orderItemData['settlement_group'] = $settlementGroup;
                }
                
                $orderItems[] = $orderItemData;
            }
            
            // Calculate & validate discount / total / cash payment
            $discountAmount = max(0.0, round((float) $discountAmount, 2));
            $taxAmount = max(0.0, round((float) $taxAmount, 2));
            if ($discountAmount > ($subtotal + $taxAmount)) {
                throw new \Exception('Diskon tidak boleh melebihi total belanja');
            }
            $totalAmount = round($subtotal + $taxAmount - $discountAmount, 2);
            
            // Generate order number
            $orderNumber = $this->orderModel->generateOrderNumber();
            
            // Otomatis tautkan pesanan ke shift kasir yang sedang aktif milik toko ini
            if (!$shiftId) {
                $stmtShift = $this->db->prepare("SELECT id FROM shifts WHERE store_id = :store_id AND status = 'open' ORDER BY started_at DESC LIMIT 1");
                $stmtShift->execute(['store_id' => TenantContext::getStoreId()]);
                $activeShift = $stmtShift->fetch(\PDO::FETCH_ASSOC) ?: null;
                if ($activeShift) {
                    $shiftId = $activeShift['id'];
                }
            }

            $storeId = TenantContext::getStoreId();
            $normalizedMethod = strtolower(trim($paymentMethod));
            $initialStatus = ($normalizedMethod === 'qris') ? 'pending' : 'completed';
            $effectiveAmountPaid = ($normalizedMethod === 'qris' && (float)$amountPaid <= 0)
                ? $totalAmount
                : round((float) $amountPaid, 2);

            if ($normalizedMethod === 'cash' && $effectiveAmountPaid < ($totalAmount - 0.01)) {
                throw new \Exception('Jumlah pembayaran tunai kurang dari total tagihan');
            }

            // Create order
            $orderId = $this->orderModel->create([
                'store_id' => $storeId,
                'order_number' => $orderNumber,
                'user_id' => $userId,
                'customer_id' => $customerId,
                'shift_id' => $shiftId,
                'subtotal' => $subtotal,
                'tax_amount' => $taxAmount,
                'discount_amount' => $discountAmount,
                'total_amount' => $totalAmount,
                'payment_method' => $normalizedMethod,
                'status' => $initialStatus,
                'notes' => $notes,
                'amount_paid' => $effectiveAmountPaid
            ]);
            
            // Create order items and atomically decrement stock
            $stmtDecStock = $this->db->prepare(
                "UPDATE products SET stock_quantity = stock_quantity - :qty WHERE id = :id AND store_id = :store_id AND stock_quantity >= :qty_check"
            );
            foreach ($orderItems as $item) {
                $deductQty = (int) $item['deduct_stock'];
                $prevStock = (int) $item['current_stock'];
                unset($item['deduct_stock'], $item['current_stock']);

                $item['order_id'] = $orderId;
                $item['store_id'] = $storeId;
                $this->orderItemModel->create($item);

                $stmtDecStock->execute([
                    'qty' => $deductQty,
                    'qty_check' => $deductQty,
                    'id' => $item['product_id'],
                    'store_id' => $storeId,
                ]);
                if ($stmtDecStock->rowCount() !== 1) {
                    throw new \Exception("Stok tidak mencukupi untuk: {$item['product_name']}");
                }
                $newStock = $prevStock - $deductQty;
                
                // Log inventory change
                $unitNote = $item['conversion_factor'] > 1 ? " ({$item['quantity']} {$item['unit_name']} = {$deductQty} pcs)" : "";
                $this->inventoryLogModel->recordStockChange(
                    $item['product_id'],
                    $userId,
                    'sale',
                    -$deductQty,
                    $newStock,
                    null,
                    $orderNumber,
                    "Sale: Order {$orderNumber}{$unitNote}"
                );
            }
            
            $this->db->commit();
            
            $orderDetails = $this->orderModel->findWithDetails($orderId);
            
            // Auto-save receipt (Wrapped in try-catch and output buffering to prevent JSON corruption)
            try {
                ob_start(); // Start output buffering to catch any stray warnings/errors
                $this->saveReceipt($orderDetails, $amountPaid);
                ob_end_clean(); // Discard any output
            } catch (\Exception $e) {
                ob_end_clean(); // Clean buffer even on error
                // Ignore error for receipt generation, don't stop the order flow
                error_log("Silenced receipt generation error: " . $e->getMessage());
            }

            return $orderDetails;
            
        } catch (\Exception $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    private function saveReceipt(array $order, float $amountPaid): void
    {
        // Safety Check: GD Library
        if (!extension_loaded('gd')) {
            error_log("GD Library not loaded. Skipping receipt image generation.");
            return;
        }

        try {
            $date = date('Y-m-d');
            $safeStoreId = preg_replace('/[^a-zA-Z0-9\-]/', '', TenantContext::getStoreId()) ?: TenantContext::DEFAULT_STORE_ID;
            $storageDir = __DIR__ . '/../../public/storage/receipts/' . $safeStoreId . '/' . $date;
            
            if (!is_dir($storageDir)) {
                // Suppress warnings for mkdir race conditions
                @mkdir($storageDir, 0777, true);
            }

            $filename = "{$storageDir}/{$order['order_number']}.jpg";
            $this->generateReceiptImage($order, $amountPaid, $filename);
            
        } catch (\Exception $e) {
            error_log("Failed to save receipt image: " . $e->getMessage());
        }
    }

    private function generateReceiptImage(array $order, float $amountPaid, string $outputPath): void
    {
        // Dimensions
        $width = 500; // Wider for better spacing
        $padding = 30;
        $lineHeight = 30;
        $fontSize = 4; // Larger font
        
        // Calculate dynamic height
        $headerHeight = 150;
        $itemHeight = count($order['items']) * ($lineHeight * 2); 
        $totalsHeight = 220;
        $footerHeight = 100;
        $height = $headerHeight + $itemHeight + $totalsHeight + $footerHeight;
        
        // Create canvas
        $img = imagecreatetruecolor($width, $height);
        
        // Colors
        $white = imagecolorallocate($img, 255, 255, 255);
        $black = imagecolorallocate($img, 0, 0, 0);
        $gray = imagecolorallocate($img, 80, 80, 80);
        
        // Fill background
        imagefill($img, 0, 0, $white);
        
        // Helper for Centered Text
        $center = function($text, $y, $font = 4, $color = null) use ($img, $width, $black) {
            $color = $color ?? $black;
            $len = strlen($text);
            $fontWidth = imagefontwidth($font);
            $x = (int) round(($width - ($len * $fontWidth)) / 2);
            imagestring($img, $font, $x, (int) $y, $text, $color);
        };

        // Helper for Left-Right Text
        $row = function($left, $right, $y, $font = 4, $color = null) use ($img, $width, $padding, $black) {
            $color = $color ?? $black;
            imagestring($img, $font, $padding, $y, $left, $color);
            
            $rightLen = strlen($right);
            $fontWidth = imagefontwidth($font);
            $x = $width - $padding - ($rightLen * $fontWidth);
            imagestring($img, $font, $x, $y, $right, $color);
        };

        // Helper for Dashed Line
        $dashedLine = function($y) use ($img, $width, $padding, $black) {
            $style = [$black, $black, $black, IMG_COLOR_TRANSPARENT, IMG_COLOR_TRANSPARENT, IMG_COLOR_TRANSPARENT];
            imagesetstyle($img, $style);
            imageline($img, $padding, $y, $width - $padding, $y, IMG_COLOR_STYLED);
        };
        
        $y = $padding;
        
        // --- Header Dinamis per Toko ---
        $store = TenantContext::getActiveStore();
        $storeTitle = strtoupper(trim((string) ($store['name'] ?? 'KASIR LAKSANA')));
        $storeAddress = trim((string) ($store['address'] ?? 'Jl. Contoh No. 123, Kota'));
        $storePhone = trim((string) ($store['phone'] ?? '0812-3456-7890'));
        $storeFooter = trim((string) ($store['receipt_footer'] ?? 'Barang yg dibeli tidak dapat ditukar'));

        $center($storeTitle, $y, 5);
        $y += 40;
        $center($storeAddress, $y, 4, $gray);
        $y += 25;
        $center("Telp: " . $storePhone, $y, 4, $gray);
        $y += 40;
        
        $dashedLine($y);
        $y += 15;
        
        // --- Metadata ---
        $date = date('d/m/Y H:i', strtotime($order['created_at']));
        $row("No Order:", $order['order_number'], $y);
        $y += $lineHeight;
        $row("Tanggal :", $date, $y);
        $y += $lineHeight;
        $row("Kasir   :", $order['user_name'] ?? 'Admin', $y);
        $y += $lineHeight + 10;
        
        $dashedLine($y);
        $y += 15;
        
        // --- Items ---
        foreach ($order['items'] as $item) {
            // Product Name
            imagestring($img, $fontSize, $padding, $y, substr($item['product_name'], 0, 45), $black);
            $y += $lineHeight;
            
            // Qty x Price .......... Total
            $priceStr = number_format($item['unit_price'], 0, ',', '.');
            $totalStr = number_format($item['subtotal'], 0, ',', '.');
            $qtyPrice = "{$item['quantity']} x {$priceStr}";
            
            $row($qtyPrice, $totalStr, $y, 4, $gray);
            $y += $lineHeight + 10;
        }
        
        $dashedLine($y);
        $y += 15;
        
        // --- Totals ---
        $row("Subtotal", number_format($order['subtotal'], 0, ',', '.'), $y);
        $y += $lineHeight;
        
        if ($order['discount_amount'] > 0) {
            $row("Diskon", '-' . number_format($order['discount_amount'], 0, ',', '.'), $y); 
            $y += $lineHeight;
        }
        
        $row("Pajak", number_format($order['tax_amount'], 0, ',', '.'), $y);
        $y += $lineHeight + 10;
        
        // Bold Total (Simulated)
        $row("TOTAL", number_format($order['total_amount'], 0, ',', '.'), $y, 5);
        $y += $lineHeight + 20;
        
        if ($amountPaid > 0) {
            $row("Bayar", number_format($amountPaid, 0, ',', '.'), $y);
            $y += $lineHeight;
            
            $change = $amountPaid - $order['total_amount'];
            $row("Kembali", number_format($change, 0, ',', '.'), $y);
            $y += $lineHeight;
        }
        
        $y += 30;
        $dashedLine($y);
        $y += 30;
        
        // --- Footer ---
        $center("Terima Kasih", $y, 4);
        $y += 30;
        $center(substr($storeFooter, 0, 50), $y, 3, $gray);
        
        // Save
        imagejpeg($img, $outputPath, 100); // 100 quality
        imagedestroy($img);
    }
    
    // Removed old helper functions from class to cleanliness or keep them if needed?
    // The previous implementation added them as private methods. 
    // Since I used closures here for simpler context capturing, I will remove the old private methods 
    // by ending the replace block before them or including them in replacement.
    // I'll assume I should just replace the `generateReceiptImage` method and let the old helpers be dead code or I can overwrite them.
    // To be safe and clean, I will overwrite the previous method and NOT include the old helpers if they were at the bottom.
    // Wait, I can't easily delete the *old* helper methods unless I include them in the TargetContent. 
    // They were `centerText` and `drawRow`.
    
    // Re-reading previous file content...
    // The previous file content had `centerText` and `drawRow` at the bottom.
    // I should include them in strict replacement or just leave them unused.
    // I'll leave them unused to keep the edit simple, or if they are inside the `class`, I can ignore them.
    // Actually, I can just replace the whole block including the helpers if I grab enough context.
    // The previous tool call output showed `generateReceiptImage` followed by `centerText` and `drawRow`.
    // I will try to target them to remove them.


    public function getOrder(string $id): ?array
    {
        return $this->orderModel->findWithDetails($id);
    }

    public function getOrders(int $page = 1, int $perPage = 20, ?string $startDate = null, ?string $endDate = null): array
    {
        $offset = ($page - 1) * $perPage;
        
        if ($startDate && $endDate) {
            $orders = $this->orderModel->findByDateRange($startDate, $endDate, $perPage, $offset);
        } else {
            $orders = $this->orderModel->findAll($perPage, $offset);
        }
        
        $total = $this->orderModel->count();
        
        return [
            'orders' => $orders,
            'pagination' => [
                'current_page' => $page,
                'per_page' => $perPage,
                'total' => $total,
                'total_pages' => ceil($total / $perPage)
            ]
        ];
    }

    private function restoreOrderStock(array $order, string $userId, string $reasonPrefix): void
    {
        foreach ($order['items'] as $item) {
            $product = $this->productModel->findById($item['product_id']);
            if (!$product) {
                continue;
            }
            $conversionFactor = isset($item['conversion_factor']) && (int)$item['conversion_factor'] > 0
                ? (int)$item['conversion_factor']
                : 1;
            $restoreStock = $item['quantity'] * $conversionFactor;
            $newStock = $product['stock_quantity'] + $restoreStock;
            $this->productModel->updateStock($item['product_id'], $restoreStock);

            $unitNote = $conversionFactor > 1 ? " ({$item['quantity']} " . ($item['unit_name'] ?? 'unit') . " = {$restoreStock} pcs)" : "";
            $this->inventoryLogModel->recordStockChange(
                $item['product_id'],
                $userId,
                'adjustment',
                $restoreStock,
                $newStock,
                null,
                $order['order_number'],
                "{$reasonPrefix}: Order {$order['order_number']}{$unitNote}"
            );
        }
    }

    private function transitionOrderStatusAtomically(string $orderId, string $expectedStatus, string $nextStatus): array
    {
        $storeId = TenantContext::getStoreId();
        $driver = strtolower((string) $this->db->getAttribute(PDO::ATTR_DRIVER_NAME));
        if ($driver === 'mysql' || $driver === 'pgsql') {
            $lockStmt = $this->db->prepare("SELECT id, status FROM orders WHERE id = :id AND store_id = :store_id FOR UPDATE");
            $lockStmt->execute(['id' => $orderId, 'store_id' => $storeId]);
            $locked = $lockStmt->fetch(PDO::FETCH_ASSOC);
            if (!$locked) {
                throw new \Exception('Pesanan tidak ditemukan');
            }
            if (($locked['status'] ?? '') !== $expectedStatus) {
                throw new \Exception("Status pesanan sudah berubah menjadi '{$locked['status']}'");
            }
        }

        $order = $this->orderModel->findWithDetails($orderId);
        if (!$order) {
            throw new \Exception('Pesanan tidak ditemukan');
        }
        if (($order['status'] ?? '') !== $expectedStatus) {
            throw new \Exception("Transisi status pesanan tidak valid (status saat ini: {$order['status']})");
        }

        $upd = $this->db->prepare("UPDATE orders SET status = :next WHERE id = :id AND store_id = :store_id AND status = :expected");
        $upd->execute([
            'next' => $nextStatus,
            'id' => $orderId,
            'store_id' => $storeId,
            'expected' => $expectedStatus,
        ]);
        if ($upd->rowCount() !== 1) {
            throw new \Exception('Konflik pembaruan status pesanan. Silakan muat ulang halaman.');
        }

        return $order;
    }

    public function confirmPendingPayment(string $orderId): array
    {
        $this->db->beginTransaction();

        try {
            $order = $this->transitionOrderStatusAtomically($orderId, 'pending', 'completed');

            if ((float)($order['amount_paid'] ?? 0) <= 0) {
                $stmt = $this->db->prepare("UPDATE orders SET amount_paid = :total WHERE id = :id AND store_id = :store_id");
                $stmt->execute([
                    'total' => (float)$order['total_amount'],
                    'id' => $orderId,
                    'store_id' => TenantContext::getStoreId(),
                ]);
            }

            $this->db->commit();
            return $this->getOrder($orderId) ?? [];
        } catch (\Exception $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function cancelPendingOrder(string $orderId, string $userId): bool
    {
        $this->db->beginTransaction();

        try {
            $order = $this->transitionOrderStatusAtomically($orderId, 'pending', 'cancelled');
            $this->restoreOrderStock($order, $userId, 'Batal Pending');

            $this->db->commit();
            return true;
        } catch (\Exception $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function refundOrder(string $orderId, string $userId): bool
    {
        $this->db->beginTransaction();
        
        try {
            $order = $this->transitionOrderStatusAtomically($orderId, 'completed', 'refunded');
            $this->restoreOrderStock($order, $userId, 'Refund');
            
            $this->db->commit();
            return true;
            
        } catch (\Exception $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function getTodaySummary(): array
    {
        $result = $this->orderModel->getTodaySummary();
        
        if ($result) {
            $result['net_profit'] = floatval($result['net_sales']) - floatval($result['total_cogs']);
        }
        
        return $result ?: [
            'total_transactions' => 0,
            'total_revenue' => 0,
            'net_sales' => 0,
            'net_profit' => 0,
            'avg_order_value' => 0,
            'completed_orders' => 0,
            'refunded_orders' => 0
        ];
    }

    public function getDashboardStats(): array
    {
        $result = $this->orderModel->getOverallStats();
        return $result ?: [
            'total_transactions' => 0,
            'total_revenue' => 0,
            'avg_order_value' => 0
        ];
    }
}
