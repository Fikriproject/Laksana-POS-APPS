<?php
/**
 * Report Service (Multi-Tenant + HVS/Peci Split Ledger + QRIS Pending/Completed)
 */

namespace App\Services;

use PDO;
use App\Config\TenantContext;

class ReportService
{
    private PDO $db;
    private ?string $storeIdOverride = null;

    public function __construct(PDO $db, ?string $storeId = null)
    {
        $this->db = $db;
        $this->storeIdOverride = $storeId;
    }

    public function setStoreId(string $storeId): void
    {
        $this->storeIdOverride = $storeId;
    }

    private function getStoreId(): string
    {
        return $this->storeIdOverride ?: TenantContext::getStoreId();
    }

    public function getSalesSummary(string $startDate, string $endDate): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                COUNT(CASE WHEN status = 'completed' THEN 1 END) as total_transactions,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN total_amount ELSE 0 END), 0) as total_revenue,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN (total_amount - tax_amount) ELSE 0 END), 0) as net_sales,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN tax_amount ELSE 0 END), 0) as total_tax,
                COALESCE(SUM(CASE WHEN status = 'completed' THEN discount_amount ELSE 0 END), 0) as total_discounts,
                COALESCE(AVG(CASE WHEN status = 'completed' THEN total_amount END), 0) as avg_order_value,
                COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_orders,
                COUNT(CASE WHEN status = 'refunded' THEN 1 END) as refunded_orders
             FROM orders
             WHERE store_id = :store_id AND created_at BETWEEN :start_date AND :end_date"
        );
        $stmt->execute(['store_id' => $this->getStoreId(), 'start_date' => $startDate, 'end_date' => $endDate]);

        return $stmt->fetch();
    }

    public function getSalesByDate(string $startDate, string $endDate, string $groupBy = 'day'): array
    {
        $dateFormat = $this->getDateFormat($groupBy);

        $stmt = $this->db->prepare(
            "SELECT 
                {$dateFormat} as date,
                COUNT(*) as transactions,
                COALESCE(SUM(total_amount), 0) as revenue
             FROM orders
             WHERE store_id = :store_id AND created_at BETWEEN :start_date AND :end_date AND status = 'completed'
             GROUP BY 1
             ORDER BY 1"
        );
        $stmt->execute(['store_id' => $this->getStoreId(), 'start_date' => $startDate, 'end_date' => $endDate]);

        return $stmt->fetchAll();
    }

    public function getSalesByCategory(string $startDate, string $endDate): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                c.name as category,
                COUNT(DISTINCT o.id) as transactions,
                SUM(oi.quantity) as items_sold,
                COALESCE(SUM(oi.subtotal), 0) as revenue
             FROM order_items oi
             JOIN orders o ON oi.order_id = o.id
             JOIN products p ON oi.product_id = p.id
             LEFT JOIN categories c ON p.category_id = c.id
             WHERE o.store_id = :store_id AND o.created_at BETWEEN :start_date AND :end_date AND o.status = 'completed'
             GROUP BY c.id, c.name
             ORDER BY revenue DESC"
        );
        $stmt->execute(['store_id' => $this->getStoreId(), 'start_date' => $startDate, 'end_date' => $endDate]);

        return $stmt->fetchAll();
    }

    public function getSalesByPaymentMethod(string $startDate, string $endDate): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                payment_method,
                COUNT(*) as transactions,
                COALESCE(SUM(total_amount), 0) as revenue
             FROM orders
             WHERE store_id = :store_id AND created_at BETWEEN :start_date AND :end_date AND status = 'completed'
             GROUP BY payment_method
             ORDER BY revenue DESC"
        );
        $stmt->execute(['store_id' => $this->getStoreId(), 'start_date' => $startDate, 'end_date' => $endDate]);

        return $stmt->fetchAll();
    }

    public function getTopProducts(string $startDate, string $endDate, int $limit = 10): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                p.id, p.name, p.sku, p.price, p.image_url,
                c.name as category,
                SUM(oi.quantity) as total_sold,
                COALESCE(SUM(oi.subtotal), 0) as total_revenue
             FROM order_items oi
             JOIN orders o ON oi.order_id = o.id
             JOIN products p ON oi.product_id = p.id
             LEFT JOIN categories c ON p.category_id = c.id
             WHERE o.store_id = :store_id AND o.created_at BETWEEN :start_date AND :end_date AND o.status = 'completed'
             GROUP BY p.id, p.name, p.sku, p.price, p.image_url, c.name
             ORDER BY total_sold DESC
             LIMIT :limit"
        );
        $stmt->bindValue(':store_id', $this->getStoreId());
        $stmt->bindValue(':start_date', $startDate);
        $stmt->bindValue(':end_date', $endDate);
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->execute();

        return $stmt->fetchAll();
    }

    public function getEmployeePerformance(string $startDate, string $endDate): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                u.id, u.full_name, u.employee_id, u.avatar_url,
                COUNT(o.id) as transactions,
                COALESCE(SUM(o.total_amount), 0) as total_sales,
                COALESCE(AVG(o.total_amount), 0) as avg_sale
             FROM users u
             LEFT JOIN orders o ON u.id = o.user_id 
                AND o.store_id = :store_order
                AND o.created_at BETWEEN :start_date AND :end_date
                AND o.status = 'completed'
             WHERE u.store_id = :store_user AND u.role IN ('cashier', 'admin')
             GROUP BY u.id, u.full_name, u.employee_id, u.avatar_url
             ORDER BY total_sales DESC"
        );
        $storeId = $this->getStoreId();
        $stmt->execute([
            'store_order' => $storeId,
            'start_date' => $startDate,
            'end_date' => $endDate,
            'store_user' => $storeId,
        ]);

        return $stmt->fetchAll();
    }

    private function getDateFormat(string $groupBy, string $column = 'created_at'): string
    {
        $driver = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME);

        if ($driver === 'pgsql') {
            return match($groupBy) {
                'hour' => "TO_CHAR({$column}, 'YYYY-MM-DD HH24:00')",
                'day' => "TO_CHAR({$column}, 'YYYY-MM-DD')",
                'week' => "TO_CHAR({$column}, 'IYYY-IW')",
                'month' => "TO_CHAR({$column}, 'YYYY-MM')",
                'year' => "TO_CHAR({$column}, 'YYYY')",
                default => "TO_CHAR({$column}, 'YYYY-MM-DD')"
            };
        }

        return match($groupBy) {
            'hour' => "DATE_FORMAT({$column}, '%Y-%m-%d %H:00')",
            'day' => "DATE_FORMAT({$column}, '%Y-%m-%d')",
            'week' => "DATE_FORMAT({$column}, '%x-%v')",
            'month' => "DATE_FORMAT({$column}, '%Y-%m')",
            'year' => "DATE_FORMAT({$column}, '%Y')",
            default => "DATE_FORMAT({$column}, '%Y-%m-%d')"
        };
    }

    public function getInventoryStatus(): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                COUNT(*) as total_products,
                COUNT(CASE WHEN is_active = true THEN 1 END) as active_products,
                COUNT(CASE WHEN stock_quantity <= low_stock_threshold THEN 1 END) as low_stock_products,
                COUNT(CASE WHEN stock_quantity = 0 THEN 1 END) as out_of_stock_products,
                COALESCE(SUM(stock_quantity * price), 0) as total_inventory_value
             FROM products
             WHERE store_id = :store_id"
        );
        $stmt->execute(['store_id' => $this->getStoreId()]);

        return $stmt->fetch();
    }

    public function getEmployeeTransactions(string $employeeId, string $startDate, string $endDate): array
    {
        $stmt = $this->db->prepare(
            "SELECT 
                o.id, o.created_at as transaction_date, o.order_number, 
                o.total_amount, o.subtotal, o.tax_amount,
                o.discount_amount, o.payment_method
             FROM orders o
             WHERE o.store_id = :store_id
                AND o.user_id = :employee_id 
                AND o.created_at BETWEEN :start_date AND :end_date
                AND o.status = 'completed'
             ORDER BY o.created_at DESC"
        );
        $stmt->execute([
            'store_id' => $this->getStoreId(),
            'employee_id' => $employeeId,
            'start_date' => $startDate,
            'end_date' => $endDate
        ]);
        $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);

        if (empty($orders)) {
            return [];
        }

        $orderIds = array_column($orders, 'id');
        $placeholders = implode(',', array_fill(0, count($orderIds), '?'));

        $stmtItems = $this->db->prepare(
            "SELECT 
                oi.order_id, oi.quantity, oi.unit_price as price, oi.subtotal,
                p.name as product_name
             FROM order_items oi
             JOIN products p ON oi.product_id = p.id
             WHERE oi.order_id IN ($placeholders)"
        );
        $stmtItems->execute($orderIds);
        $allItems = $stmtItems->fetchAll(PDO::FETCH_ASSOC);

        $itemsByOrder = [];
        foreach ($allItems as $item) {
            $itemsByOrder[$item['order_id']][] = [
                'product_name' => $item['product_name'],
                'quantity' => (int)$item['quantity'],
                'price' => (float)$item['price'],
                'subtotal' => (float)$item['subtotal']
            ];
        }

        $result = [];
        foreach ($orders as $order) {
            $order['total_amount'] = (float)$order['total_amount'];
            $order['subtotal'] = (float)$order['subtotal'];
            $order['tax_amount'] = (float)$order['tax_amount'];
            $order['payment_amount'] = (float)$order['total_amount'];
            $order['change_amount'] = 0;
            $order['discount_amount'] = (float)$order['discount_amount'];
            $order['items'] = $itemsByOrder[$order['id']] ?? [];
            $result[] = $order;
        }

        return $result;
    }

    public function getDailyFinancials(string $startDate, string $endDate, string $groupBy = 'day'): array
    {
        $storeId = $this->getStoreId();
        $sqlDateFormat = $this->getDateFormat($groupBy, 'o.created_at');
        $expenseDateFormat = $this->getDateFormat($groupBy, 'created_at');

        $stmtRevenue = $this->db->prepare(
            "SELECT 
                {$sqlDateFormat} as date,
                COALESCE(SUM(total_amount), 0) as revenue
             FROM orders o
             WHERE store_id = :store_id AND created_at BETWEEN :start_date AND :end_date AND status = 'completed'
             GROUP BY 1"
        );
        $stmtRevenue->execute(['store_id' => $storeId, 'start_date' => $startDate, 'end_date' => $endDate]);
        $revenueData = $stmtRevenue->fetchAll(PDO::FETCH_ASSOC);

        $stmtExpense = $this->db->prepare(
            "SELECT 
                {$expenseDateFormat} as date,
                COALESCE(SUM(amount), 0) as expense
             FROM expenses
             WHERE store_id = :store_id AND created_at BETWEEN :start_date AND :end_date
             GROUP BY 1"
        );
        $stmtExpense->execute(['store_id' => $storeId, 'start_date' => $startDate, 'end_date' => $endDate]);
        $expenseData = $stmtExpense->fetchAll(PDO::FETCH_ASSOC);

        $merged = [];

        $findDate = function($date) use (&$merged) {
            foreach ($merged as $key => $item) {
                if ($item['date'] === $date) return $key;
            }
            return false;
        };

        foreach ($revenueData as $r) {
            $merged[] = [
                'date' => $r['date'],
                'revenue' => (float)$r['revenue'],
                'expense' => 0
            ];
        }

        foreach ($expenseData as $e) {
            $key = $findDate($e['date']);
            if ($key !== false) {
                $merged[$key]['expense'] = (float)$e['expense'];
            } else {
                $merged[] = [
                    'date' => $e['date'],
                    'revenue' => 0,
                    'expense' => (float)$e['expense']
                ];
            }
        }

        usort($merged, function($a, $b) {
            return strcmp($b['date'], $a['date']);
        });

        foreach ($merged as &$item) {
            $item['net_profit'] = $item['revenue'] - $item['expense'];
        }

        return $merged;
    }

    /**
     * Rekap Harian Transaksi & Kasir Lengkap (Daily Settlement & Cash Reconciliation)
     * Memisahkan penjualan & kas antara Penjualan Utama, HVS, dan Peci khusus toko aktif.
     */
    public function getDailySettlement(string $date): array
    {
        $storeId = $this->getStoreId();
        $flags = SettlementHelper::detectSchemaFlags($this->db);
        $groupExpr = SettlementHelper::itemGroupSqlExpr($flags);

        // 1. Shifts pada tanggal ini khusus toko aktif
        $stmtShifts = $this->db->prepare(
            "SELECT s.*, u.full_name as user_name, u.role as user_role
             FROM shifts s
             LEFT JOIN users u ON s.user_id = u.id
             WHERE s.store_id = :store_id AND DATE(s.started_at) = :date
             ORDER BY s.started_at ASC"
        );
        $stmtShifts->execute(['store_id' => $storeId, 'date' => $date]);
        $shifts = $stmtShifts->fetchAll(PDO::FETCH_ASSOC) ?: [];

        // 2. Pengeluaran / Kas Keluar Toko pada tanggal ini khusus toko aktif
        $cashSourceSelect = !empty($flags['exp_cash_source']) ? "COALESCE(NULLIF(e.cash_source, ''), 'utama')" : "'utama'";
        $stmtExpenses = $this->db->prepare(
            "SELECT e.*, {$cashSourceSelect} as cash_source, u.full_name as user_name
             FROM expenses e
             LEFT JOIN users u ON e.user_id = u.id
             WHERE e.store_id = :store_id AND (DATE(e.created_at) = :date OR e.date = :date_only)
             ORDER BY e.created_at ASC"
        );
        $stmtExpenses->execute(['store_id' => $storeId, 'date' => $date, 'date_only' => $date]);
        $expenses = $stmtExpenses->fetchAll(PDO::FETCH_ASSOC) ?: [];

        // 3. Daftar Seluruh Transaksi / Nota Hari Ini khusus toko aktif
        $stmtOrders = $this->db->prepare(
            "SELECT o.id, o.order_number, o.created_at, o.payment_method, o.subtotal,
                    o.total_amount, o.discount_amount, o.tax_amount, o.amount_paid, o.status,
                    u.full_name as cashier_name
             FROM orders o
             LEFT JOIN users u ON o.user_id = u.id
             WHERE o.store_id = :store_id AND DATE(o.created_at) = :date
             ORDER BY o.created_at DESC"
        );
        $stmtOrders->execute(['store_id' => $storeId, 'date' => $date]);
        $rawOrders = $stmtOrders->fetchAll(PDO::FETCH_ASSOC) ?: [];

        // Ambil item produk + kelompok kas masing-masing transaksi
        $rawItems = [];
        if (!empty($rawOrders)) {
            $orderIds = array_column($rawOrders, 'id');
            $inClause = implode(',', array_fill(0, count($orderIds), '?'));
            $stmtItems = $this->db->prepare(
                "SELECT oi.order_id, oi.product_id, oi.product_name, oi.quantity,
                        oi.unit_price, oi.purchase_price, oi.subtotal,
                        c.name as category_name,
                        {$groupExpr} as settlement_group
                 FROM order_items oi
                 LEFT JOIN products p ON oi.product_id = p.id
                 LEFT JOIN categories c ON p.category_id = c.id
                 WHERE oi.order_id IN ($inClause)"
            );
            $stmtItems->execute($orderIds);
            $rawItems = $stmtItems->fetchAll(PDO::FETCH_ASSOC) ?: [];
        }

        // 4. Hitung pemisahan item-level menjadi Utama, HVS, dan Peci
        $split = SettlementHelper::splitLedgerData($rawOrders, $rawItems, $expenses);
        $utamaSummary = $split['summaries']['utama'];
        $hvsSummary = $split['summaries']['hvs'];
        $peciSummary = $split['summaries']['peci'];

        // 5. Rekonsiliasi Kas Laci Harian (khusus uang Utama, karena HVS & Peci langsung dipisah kotak)
        $totalOpeningCash = array_sum(array_column($shifts, 'opening_cash'));
        $cashSales = (float) $utamaSummary['cash_sales'];
        $utamaExpenses = (float) $utamaSummary['total_expenses'];
        $expectedCash = $totalOpeningCash + $cashSales - $utamaExpenses;

        $hasClosedShift = false;
        $totalClosingCash = 0;
        foreach ($shifts as $s) {
            if ($s['status'] === 'closed' && $s['closing_cash'] !== null) {
                $hasClosedShift = true;
                $totalClosingCash += (float) $s['closing_cash'];
            }
        }

        $actualCash = $hasClosedShift ? $totalClosingCash : null;
        $cashDifference = $actualCash !== null ? ($actualCash - $expectedCash) : null;

        return [
            'date' => $date,
            'summary' => $utamaSummary,
            'cash_drawer' => [
                'shifts_count' => count($shifts),
                'total_opening_cash' => $totalOpeningCash,
                'cash_sales' => $cashSales,
                'total_expenses' => $utamaExpenses,
                'expected_cash' => $expectedCash,
                'actual_cash' => $actualCash,
                'cash_difference' => $cashDifference,
                'is_reconciled' => $hasClosedShift && $cashDifference == 0,
            ],
            'shifts' => $shifts,
            'expenses' => $expenses,
            'orders' => $split['orders']['utama'],
            'sub_ledgers' => [
                'hvs' => [
                    'summary' => $hvsSummary,
                    'orders' => $split['orders']['hvs'],
                ],
                'peci' => [
                    'summary' => $peciSummary,
                    'orders' => $split['orders']['peci'],
                ],
            ],
            'qris' => $split['qris'],
        ];
    }

    /**
     * Rekap Bulanan per tanggal (khusus Role Admin, diisolasi per store_id)
     * Sinkron 100% dengan pemisahan Utama / HVS / Peci pada Rekap Harian.
     */
    public function getMonthlySettlement(int $year, int $month): array
    {
        $storeId = $this->getStoreId();
        $month = max(1, min(12, $month));
        $year = max(2000, min(2100, $year));

        $startDateStr = sprintf('%04d-%02d-01', $year, $month);
        $daysInMonth = (int) date('t', strtotime($startDateStr));
        $endDateStr = sprintf('%04d-%02d-%02d', $year, $month, $daysInMonth);

        $startTs = $startDateStr . ' 00:00:00';
        $endTs = $endDateStr . ' 23:59:59';

        $flags = SettlementHelper::detectSchemaFlags($this->db);
        $groupExpr = SettlementHelper::itemGroupSqlExpr($flags);

        // 1. Ambil order selesai & item bulan ini khusus toko aktif
        $stmtOrders = $this->db->prepare(
            "SELECT id, DATE(created_at) as dt, subtotal, tax_amount, discount_amount, total_amount, payment_method, status
             FROM orders
             WHERE store_id = :store_id
               AND created_at BETWEEN :start_ts AND :end_ts
               AND status = 'completed'"
        );
        $stmtOrders->execute(['store_id' => $storeId, 'start_ts' => $startTs, 'end_ts' => $endTs]);
        $monthOrders = $stmtOrders->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $monthItemsByOrder = [];
        if (!empty($monthOrders)) {
            $stmtItems = $this->db->prepare(
                "SELECT oi.order_id, oi.quantity, oi.purchase_price, oi.subtotal,
                        {$groupExpr} as settlement_group
                 FROM order_items oi
                 JOIN orders o ON oi.order_id = o.id
                 LEFT JOIN products p ON oi.product_id = p.id
                 LEFT JOIN categories c ON p.category_id = c.id
                 WHERE o.store_id = :store_id
                   AND o.created_at BETWEEN :start_ts AND :end_ts
                   AND o.status = 'completed'"
            );
            $stmtItems->execute(['store_id' => $storeId, 'start_ts' => $startTs, 'end_ts' => $endTs]);
            foreach ($stmtItems->fetchAll(PDO::FETCH_ASSOC) ?: [] as $it) {
                $monthItemsByOrder[(string) $it['order_id']][] = $it;
            }
        }

        $salesByGroupDate = ['utama' => [], 'hvs' => [], 'peci' => []];
        $cogsByGroupDate = ['utama' => [], 'hvs' => [], 'peci' => []];

        foreach ($monthOrders as $ord) {
            $dt = $ord['dt'] ?? '';
            if ($dt === '') {
                continue;
            }
            $oid = (string) $ord['id'];
            $ordItems = $monthItemsByOrder[$oid] ?? [];
            $ordNet = (float) $ord['total_amount'] - (float) ($ord['tax_amount'] ?? 0);

            $rawSubByGroup = ['utama' => 0.0, 'hvs' => 0.0, 'peci' => 0.0];
            $cogsByGroup = ['utama' => 0.0, 'hvs' => 0.0, 'peci' => 0.0];
            $itemsSubSum = 0.0;

            if (empty($ordItems)) {
                $rawSubByGroup['utama'] = $ordNet;
                $itemsSubSum = $ordNet;
            } else {
                foreach ($ordItems as $it) {
                    $g = SettlementHelper::normalizeGroup($it['settlement_group'] ?? 'utama');
                    $sub = (float) ($it['subtotal'] ?? 0);
                    $rawSubByGroup[$g] += $sub;
                    $cogsByGroup[$g] += ((float) ($it['purchase_price'] ?? 0) * (int) ($it['quantity'] ?? 0));
                    $itemsSubSum += $sub;
                }
            }

            $activeGroups = [];
            foreach (SettlementHelper::GROUPS as $g) {
                if ($rawSubByGroup[$g] > 0 || $cogsByGroup[$g] > 0 || ($g === 'utama' && empty($ordItems))) {
                    $activeGroups[] = $g;
                }
            }
            if (empty($activeGroups)) {
                $activeGroups = ['utama'];
            }

            if ($itemsSubSum <= 0) {
                $salesByGroupDate['utama'][$dt] = ($salesByGroupDate['utama'][$dt] ?? 0) + $ordNet;
                foreach ($activeGroups as $g) {
                    $cogsByGroupDate[$g][$dt] = ($cogsByGroupDate[$g][$dt] ?? 0) + $cogsByGroup[$g];
                }
            } else {
                $remNet = $ordNet;
                $lastIdx = count($activeGroups) - 1;
                foreach ($activeGroups as $idx => $g) {
                    $share = ($idx === $lastIdx)
                        ? round($remNet, 2)
                        : round($ordNet * ($rawSubByGroup[$g] / $itemsSubSum), 2);
                    $remNet -= $share;

                    $salesByGroupDate[$g][$dt] = ($salesByGroupDate[$g][$dt] ?? 0) + $share;
                    $cogsByGroupDate[$g][$dt] = ($cogsByGroupDate[$g][$dt] ?? 0) + $cogsByGroup[$g];
                }
            }
        }

        // 2. Pengeluaran per tanggal dan sumber kas (Utama / HVS / Peci) khusus toko aktif
        $expensesByGroupDate = ['utama' => [], 'hvs' => [], 'peci' => []];
        for ($d = 1; $d <= $daysInMonth; $d++) {
            $dtStr = sprintf('%04d-%02d-%02d', $year, $month, $d);
            foreach (SettlementHelper::GROUPS as $g) {
                $expensesByGroupDate[$g][$dtStr] = 0.0;
            }
        }

        $cashCol = !empty($flags['exp_cash_source']) ? "COALESCE(NULLIF(cash_source, ''), 'utama')" : "'utama'";
        $stmtExpenses = $this->db->prepare(
            "SELECT DATE(created_at) as created_dt, date as explicit_dt, amount, {$cashCol} as cash_source
             FROM expenses
             WHERE store_id = :store_id
               AND ((created_at BETWEEN :start_ts AND :end_ts)
                OR (date BETWEEN :start_date AND :end_date))"
        );
        $stmtExpenses->execute([
            'store_id' => $storeId,
            'start_ts' => $startTs,
            'end_ts' => $endTs,
            'start_date' => $startDateStr,
            'end_date' => $endDateStr,
        ]);

        foreach ($stmtExpenses->fetchAll(PDO::FETCH_ASSOC) ?: [] as $exp) {
            $source = SettlementHelper::normalizeGroup($exp['cash_source'] ?? 'utama');
            $datesForExpense = [];
            if (!empty($exp['created_dt'])) {
                $datesForExpense[$exp['created_dt']] = true;
            }
            if (!empty($exp['explicit_dt'])) {
                $datesForExpense[$exp['explicit_dt']] = true;
            }
            foreach (array_keys($datesForExpense) as $dt) {
                if (array_key_exists($dt, $expensesByGroupDate[$source])) {
                    $expensesByGroupDate[$source][$dt] += (float) $exp['amount'];
                }
            }
        }

        // 3. Susun tabel per kelompok kas (Utama sebagai primary, plus sub_ledgers hvs & peci)
        $buildMonthlyLedger = function (string $groupKey) use (
            $daysInMonth,
            $year,
            $month,
            $cogsByGroupDate,
            $salesByGroupDate,
            $expensesByGroupDate
        ): array {
            $days = [];
            $sumCogs = 0.0;
            $sumSales = 0.0;
            $sumExpenses = 0.0;

            for ($day = 1; $day <= $daysInMonth; $day++) {
                $dateStr = sprintf('%04d-%02d-%02d', $year, $month, $day);
                $cogs = round((float) ($cogsByGroupDate[$groupKey][$dateStr] ?? 0), 2);
                $sales = round((float) ($salesByGroupDate[$groupKey][$dateStr] ?? 0), 2);
                $expenses = round((float) ($expensesByGroupDate[$groupKey][$dateStr] ?? 0), 2);
                $netProfit = round($sales - $cogs - $expenses, 2);

                $sumCogs += $cogs;
                $sumSales += $sales;
                $sumExpenses += $expenses;

                $days[] = [
                    'day' => $day,
                    'date' => $dateStr,
                    'total_cogs' => $cogs,
                    'total_sales' => $sales,
                    'total_expenses' => $expenses,
                    'net_profit' => $netProfit,
                ];
            }

            $sumCogs = round($sumCogs, 2);
            $sumSales = round($sumSales, 2);
            $sumExpenses = round($sumExpenses, 2);
            $sumNetProfit = round($sumSales - $sumCogs - $sumExpenses, 2);

            return [
                'days' => $days,
                'totals' => [
                    'total_cogs' => $sumCogs,
                    'total_sales' => $sumSales,
                    'total_expenses' => $sumExpenses,
                    'net_profit' => $sumNetProfit,
                ],
            ];
        };

        $utamaMonthly = $buildMonthlyLedger('utama');
        $hvsMonthly = $buildMonthlyLedger('hvs');
        $peciMonthly = $buildMonthlyLedger('peci');

        return [
            'year' => $year,
            'month' => $month,
            'days_in_month' => $daysInMonth,
            'days' => $utamaMonthly['days'],
            'totals' => $utamaMonthly['totals'],
            'sub_ledgers' => [
                'hvs' => $hvsMonthly,
                'peci' => $peciMonthly,
            ],
        ];
    }
}
