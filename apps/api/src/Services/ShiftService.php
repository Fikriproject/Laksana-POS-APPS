<?php
/**
 * Shift Service
 * Mengelola pembukaan kasir, penutupan kasir, sinkronisasi uang fisik laci, dan rekapan shift
 */

namespace App\Services;

use App\Models\Shift;
use App\Models\Order;
use App\Config\TenantContext;
use PDO;

class ShiftService
{
    private Shift $shiftModel;
    private Order $orderModel;
    private PDO $db;

    public function __construct(Shift $shiftModel, Order $orderModel)
    {
        $this->shiftModel = $shiftModel;
        $this->orderModel = $orderModel;
        $this->db = $shiftModel->getDb();
    }

    /**
     * Mendapatkan shift kasir yang sedang aktif (open) beserta metrik langsung (live sales, cash in drawer)
     */
    public function getCurrentShift(?string $userId = null): ?array
    {
        $shift = $this->shiftModel->findCurrentOpen();
        if (!$shift && $userId) {
            $shift = $this->shiftModel->findOpenByUser($userId);
        }
        
        if (!$shift) {
            return null;
        }

        $shiftId = $shift['id'];
        $storeId = $shift['store_id'] ?? TenantContext::getStoreId();
        $startedAt = $shift['started_at'];
        $shiftDate = substr($startedAt, 0, 10);

        // Otomatis tautkan semua pesanan hari ini milik toko ini yang belum memiliki shift_id ke shift aktif ini
        try {
            $this->db->prepare(
                "UPDATE orders SET shift_id = :shift_id 
                 WHERE store_id = :store_id AND DATE(created_at) = :shift_date AND (shift_id IS NULL OR shift_id = '')"
            )->execute([
                'shift_id' => $shiftId,
                'store_id' => $storeId,
                'shift_date' => $shiftDate
            ]);
        } catch (\Exception $e) {
            // Abaikan jika update gagal
        }

        // Ambil metrik penjualan live selama shift ini berjalan & pisahkan Utama vs HVS/Peci (khusus toko ini)
        $flags = SettlementHelper::detectSchemaFlags($this->db);
        $groupExpr = SettlementHelper::itemGroupSqlExpr($flags);

        $stmtOrders = $this->db->prepare(
            "SELECT id, total_amount, subtotal, tax_amount, discount_amount, payment_method, status
             FROM orders
             WHERE store_id = :store_id
               AND (shift_id = :shift_id OR DATE(created_at) = :shift_date)
               AND status = 'completed'"
        );
        $stmtOrders->execute([
            'store_id' => $storeId,
            'shift_id' => $shiftId,
            'shift_date' => $shiftDate,
        ]);
        $shiftOrders = $stmtOrders->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $shiftItems = [];
        if (!empty($shiftOrders)) {
            $orderIds = array_column($shiftOrders, 'id');
            $inClause = implode(',', array_fill(0, count($orderIds), '?'));
            $stmtItems = $this->db->prepare(
                "SELECT oi.order_id, oi.product_name, oi.quantity, oi.unit_price, oi.purchase_price, oi.subtotal,
                        {$groupExpr} as settlement_group
                 FROM order_items oi
                 LEFT JOIN products p ON oi.product_id = p.id
                 LEFT JOIN categories c ON p.category_id = c.id
                 WHERE oi.order_id IN ($inClause)"
            );
            $stmtItems->execute($orderIds);
            $shiftItems = $stmtItems->fetchAll(PDO::FETCH_ASSOC) ?: [];
        }

        $cashSourceSelect = !empty($flags['exp_cash_source']) ? "COALESCE(NULLIF(cash_source, ''), 'utama')" : "'utama'";
        $stmtExpenses = $this->db->prepare(
            "SELECT amount, {$cashSourceSelect} as cash_source
             FROM expenses
             WHERE store_id = :store_id
               AND (created_at >= :started_at OR DATE(created_at) = :shift_date_1 OR date = :shift_date_2)"
        );
        $stmtExpenses->execute([
            'store_id' => $storeId,
            'started_at' => $startedAt,
            'shift_date_1' => $shiftDate,
            'shift_date_2' => $shiftDate,
        ]);
        $shiftExpenses = $stmtExpenses->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $split = SettlementHelper::splitLedgerData($shiftOrders, $shiftItems, $shiftExpenses);
        $utama = $split['summaries']['utama'];

        $openingCash = (float) ($shift['opening_cash'] ?? 0);
        $cashSales = (float) $utama['cash_sales'];
        $totalExpenses = (float) $utama['total_expenses'];
        $expectedCash = $openingCash + $cashSales - $totalExpenses;

        $shift['duration'] = $this->shiftModel->getShiftDuration($shiftId);
        $shift['opening_cash'] = $openingCash;
        $shift['total_orders'] = (int) $utama['total_orders'];
        $shift['total_sales'] = (float) $utama['gross_sales'];
        $shift['net_sales'] = (float) $utama['net_sales'];
        $shift['cash_sales'] = $cashSales;
        $shift['non_cash_sales'] = (float) $utama['non_cash_sales'];
        $shift['total_expenses'] = $totalExpenses;
        $shift['expected_cash'] = $expectedCash;
        $shift['sub_ledgers'] = [
            'hvs' => $split['summaries']['hvs'],
            'peci' => $split['summaries']['peci'],
        ];

        return $shift;
    }

    /**
     * Membuka shift kasir baru dengan modal kas awal di laci
     */
    public function openShift(string $userId, float $openingCash = 0): array
    {
        // Cek jika sudah ada shift yang sedang terbuka di toko
        $existingShift = $this->shiftModel->findCurrentOpen();
        if ($existingShift) {
            // Jika sudah ada yang aktif, otomatis gunakan shift yang sedang aktif
            return $this->getCurrentShift($userId);
        }
        
        $shiftId = $this->shiftModel->openShift($userId, $openingCash);
        
        return $this->getCurrentShift($userId);
    }

    /**
     * Menutup shift kasir dan mencocokkan uang fisik laci dengan data sistem
     */
    public function closeShift(string $shiftId, string $userId, float $closingCash, ?string $userRole = null): array
    {
        $shift = $this->shiftModel->getShiftWithUser($shiftId);
        
        if (!$shift) {
            throw new \Exception('Data shift kasir tidak ditemukan.');
        }
        
        if ($shift['status'] === 'closed') {
            throw new \Exception('Shift kasir ini sudah ditutup sebelumnya.');
        }

        // Simpan waktu selesai dan nominal uang fisik di laci
        $this->shiftModel->closeShift($shiftId, $closingCash);
        
        // Buat dan kembalikan ringkasan tutup buku shift (Z-Report)
        return $this->getShiftSummary($shiftId);
    }

    /**
     * Menghasilkan ringkasan lengkap shift (Z-Report): omset, modal awal, kas masuk, kas keluar, selisih uang, laba
     */
    public function getShiftSummary(string $shiftId): array
    {
        $shift = $this->shiftModel->getShiftWithUser($shiftId);
        
        if (!$shift) {
            throw new \Exception('Shift tidak ditemukan.');
        }

        $storeId = $shift['store_id'] ?? TenantContext::getStoreId();
        $startedAt = $shift['started_at'];
        $endedAt = $shift['ended_at'] ?: date('Y-m-d H:i:s');
        $shiftDate = substr($startedAt, 0, 10);

        // Pastikan semua pesanan hari ini milik toko ini tertaut ke shift ini
        try {
            $this->db->prepare(
                "UPDATE orders SET shift_id = :shift_id 
                 WHERE store_id = :store_id AND DATE(created_at) = :shift_date AND (shift_id IS NULL OR shift_id = '')"
            )->execute([
                'shift_id' => $shiftId,
                'store_id' => $storeId,
                'shift_date' => $shiftDate
            ]);
        } catch (\Exception $e) {}

        // 1. Data Transaksi Penjualan Shift (mencakup semua transaksi pada hari shift toko ini), dipisahkan Utama vs HVS/Peci
        $flags = SettlementHelper::detectSchemaFlags($this->db);
        $groupExpr = SettlementHelper::itemGroupSqlExpr($flags);

        $stmtOrders = $this->db->prepare(
            "SELECT id, total_amount, subtotal, tax_amount, discount_amount, payment_method, status
             FROM orders
             WHERE store_id = :store_id
               AND (shift_id = :shift_id OR DATE(created_at) = :shift_date)
               AND status = 'completed'"
        );
        $stmtOrders->execute([
            'store_id' => $storeId,
            'shift_id' => $shiftId,
            'shift_date' => $shiftDate,
        ]);
        $shiftOrders = $stmtOrders->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $shiftItems = [];
        if (!empty($shiftOrders)) {
            $orderIds = array_column($shiftOrders, 'id');
            $inClause = implode(',', array_fill(0, count($orderIds), '?'));
            $stmtItems = $this->db->prepare(
                "SELECT oi.order_id, oi.product_name, oi.quantity, oi.unit_price, oi.purchase_price, oi.subtotal,
                        {$groupExpr} as settlement_group
                 FROM order_items oi
                 LEFT JOIN products p ON oi.product_id = p.id
                 LEFT JOIN categories c ON p.category_id = c.id
                 WHERE oi.order_id IN ($inClause)"
            );
            $stmtItems->execute($orderIds);
            $shiftItems = $stmtItems->fetchAll(PDO::FETCH_ASSOC) ?: [];
        }

        // 2. Pengeluaran / Kas Keluar Selama Shift
        $cashSourceSelect = !empty($flags['exp_cash_source']) ? "COALESCE(NULLIF(e.cash_source, ''), 'utama')" : "'utama'";
        $stmtExpenses = $this->db->prepare(
            "SELECT e.*, {$cashSourceSelect} as cash_source, u.full_name as user_name
             FROM expenses e
             LEFT JOIN users u ON e.user_id = u.id
             WHERE e.store_id = :store_id
               AND (e.created_at >= :started_at OR DATE(e.created_at) = :shift_date_1 OR e.date = :shift_date_2)
               AND (e.created_at <= :ended_at OR DATE(e.created_at) = :shift_date_3)
             ORDER BY e.created_at ASC"
        );
        $stmtExpenses->execute([
            'store_id' => $storeId,
            'started_at' => $startedAt,
            'ended_at' => $endedAt,
            'shift_date_1' => $shiftDate,
            'shift_date_2' => $shiftDate,
            'shift_date_3' => $shiftDate,
        ]);
        $expenseList = $stmtExpenses->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $split = SettlementHelper::splitLedgerData($shiftOrders, $shiftItems, $expenseList);
        $utama = $split['summaries']['utama'];

        // 3. Kalkulasi Kas Laci (khusus Utama)
        $openingCash = (float) ($shift['opening_cash'] ?? 0);
        $cashSales = (float) $utama['cash_sales'];
        $nonCashSales = (float) $utama['non_cash_sales'];
        $totalSales = (float) $utama['gross_sales'];
        $netSales = (float) $utama['net_sales'];
        $totalCogs = (float) $utama['total_cogs'];
        $totalExpenses = (float) $utama['total_expenses'];

        $expectedCash = $openingCash + $cashSales - $totalExpenses;
        $actualCash = $shift['closing_cash'] !== null ? (float) $shift['closing_cash'] : $expectedCash;
        $cashDifference = $actualCash - $expectedCash;

        // 4. Kalkulasi Keuntungan Utama
        $grossProfit = (float) $utama['gross_profit'];
        $netProfit = (float) $utama['net_profit'];

        return [
            'shift' => $shift,
            'cash_drawer' => [
                'opening_cash' => $openingCash,
                'cash_sales' => $cashSales,
                'non_cash_sales' => $nonCashSales,
                'total_expenses' => $totalExpenses,
                'expected_cash' => $expectedCash,
                'actual_cash' => $actualCash,
                'cash_difference' => $cashDifference,
                'status' => $cashDifference == 0 ? 'balanced' : ($cashDifference < 0 ? 'shortage' : 'overage'),
            ],
            'sales_summary' => [
                'total_orders' => (int) $utama['total_orders'],
                'gross_sales' => $totalSales,
                'total_discount' => (float) $utama['total_discount'],
                'total_tax' => (float) $utama['total_tax'],
                'net_sales' => $netSales,
                'total_cogs' => $totalCogs,
                'gross_profit' => $grossProfit,
                'total_expenses' => $totalExpenses,
                'net_profit' => $netProfit,
            ],
            'expenses' => $expenseList,
            'sub_ledgers' => [
                'hvs' => $split['summaries']['hvs'],
                'peci' => $split['summaries']['peci'],
            ],
        ];
    }
}
