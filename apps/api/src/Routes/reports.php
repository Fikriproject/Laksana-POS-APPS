<?php
/**
 * Report Routes
 */

use App\Utils\Response;
use App\Middleware\RoleMiddleware;

return function ($method, $path, $reportService, $user) {
    
    // All routes require authentication
    if (!$user) {
        Response::error('Otentikasi diperlukan', 401);
    }
    
    // Default date range (current month)
    $startDate = $_GET['start_date'] ?? date('Y-m-01');
    $endDate = $_GET['end_date'] ?? date('Y-m-d 23:59:59');

    // Ensure start_date covers start of day and end_date covers end of day if only YYYY-MM-DD is passed
    if (strlen($startDate) <= 10) {
        $startDate .= ' 00:00:00';
    }
    if (strlen($endDate) <= 10) {
        $endDate .= ' 23:59:59';
    }
    
    // GET /api/reports/sales/summary - Sales summary
    if ($method === 'GET' && $path === '/sales/summary') {
        if (!RoleMiddleware::hasPermission($user, 'reports.view')) {
            Response::error('Akses ditolak. Anda tidak memiliki izin melihat laporan.', 403);
        }
        $summary = $reportService->getSalesSummary($startDate, $endDate);
        if (!RoleMiddleware::hasPermission($user, 'reports.view_profit')) {
            if (isset($summary['total_cogs'])) $summary['total_cogs'] = null;
            if (isset($summary['gross_profit'])) $summary['gross_profit'] = null;
            if (isset($summary['net_profit'])) $summary['net_profit'] = null;
            if (isset($summary['profit_margin'])) $summary['profit_margin'] = null;
        }
        Response::success($summary);
    }
    
    // GET /api/reports/sales/by-date - Sales by date (Admin / Manager / reports.view)
    if ($method === 'GET' && $path === '/sales/by-date') {
        if (!RoleMiddleware::hasPermission($user, 'reports.view') && !in_array($user['role'] ?? '', ['admin', 'manager'], true)) {
            Response::error('Akses ditolak.', 403);
        }
        $groupBy = $_GET['group_by'] ?? 'day';
        $sales = $reportService->getSalesByDate($startDate, $endDate, $groupBy);
        Response::success($sales);
    }
    
    // GET /api/reports/sales/by-category - Sales by category
    if ($method === 'GET' && $path === '/sales/by-category') {
        if (!RoleMiddleware::hasPermission($user, 'reports.view')) {
            Response::error('Akses ditolak.', 403);
        }
        $sales = $reportService->getSalesByCategory($startDate, $endDate);
        Response::success($sales);
    }
    
    // GET /api/reports/sales/by-payment - Sales by payment method
    if ($method === 'GET' && $path === '/sales/by-payment') {
        if (!RoleMiddleware::hasPermission($user, 'reports.view')) {
            Response::error('Akses ditolak.', 403);
        }
        $sales = $reportService->getSalesByPaymentMethod($startDate, $endDate);
        Response::success($sales);
    }
    
    // GET /api/reports/products/top-selling - Top selling products (Report version)
    if ($method === 'GET' && $path === '/products/top-selling') {
        if (!RoleMiddleware::hasPermission($user, 'reports.view')) {
            Response::error('Akses ditolak.', 403);
        }
        $limit = (int) ($_GET['limit'] ?? 10);
        $products = $reportService->getTopProducts($startDate, $endDate, $limit);
        Response::success($products);
    }
    
    // GET /api/reports/employees/performance - Employee performance
    if ($method === 'GET' && $path === '/employees/performance') {
        if (!RoleMiddleware::hasPermission($user, 'users.manage') && ($user['role'] ?? '') !== 'admin') {
            Response::error('Akses ditolak.', 403);
        }
        $performance = $reportService->getEmployeePerformance($startDate, $endDate);
        Response::success($performance);
    }
    
    // GET /api/reports/inventory/status - Inventory status
    if ($method === 'GET' && $path === '/inventory/status') {
        if (!RoleMiddleware::hasPermission($user, 'reports.view') && !RoleMiddleware::hasPermission($user, 'inventory.view')) {
            Response::error('Akses ditolak.', 403);
        }
        $status = $reportService->getInventoryStatus();
        Response::success($status);
    }

    // GET /api/reports/employees/:id/transactions
    if ($method === 'GET' && preg_match('#^/employees/([^/]+)/transactions$#', $path, $matches)) {
        if (!RoleMiddleware::hasPermission($user, 'users.manage') && ($user['role'] ?? '') !== 'admin') {
            Response::error('Akses ditolak.', 403);
        }
        $employeeId = $matches[1];
        $transactions = $reportService->getEmployeeTransactions($employeeId, $startDate, $endDate);
        Response::success($transactions);
    }
    
    // GET /api/reports/sales/daily-financials
    if ($method === 'GET' && $path === '/sales/daily-financials') {
        if (!RoleMiddleware::hasPermission($user, 'reports.view')) {
            Response::error('Akses ditolak.', 403);
        }
        $groupBy = $_GET['group_by'] ?? 'day';
        $financials = $reportService->getDailyFinancials($startDate, $endDate, $groupBy);
        if (!RoleMiddleware::hasPermission($user, 'reports.view_profit')) {
            foreach ($financials as &$f) {
                if (isset($f['total_cogs'])) $f['total_cogs'] = null;
                if (isset($f['net_profit'])) $f['net_profit'] = null;
            }
        }
        Response::success($financials);
    }

    // GET /api/reports/daily-settlement - Rekap harian transaksi, kas, dan laba
    if ($method === 'GET' && $path === '/daily-settlement') {
        if (!RoleMiddleware::hasPermission($user, 'settlement.view')) {
            Response::error('Akses ditolak. Anda tidak memiliki izin melihat rekap harian.', 403);
        }
        $date = $_GET['date'] ?? date('Y-m-d');
        $settlement = $reportService->getDailySettlement($date);

        // Keamanan: Sembunyikan Modal Toko & Laba secara menyeluruh di summary, sub_ledgers, dan item nota
        if (!RoleMiddleware::hasPermission($user, 'settlement.view_profit')) {
            $redactSummaryProfit = function (&$sum) {
                if (is_array($sum)) {
                    $sum['total_cogs'] = null;
                    $sum['gross_profit'] = null;
                    $sum['net_profit'] = null;
                }
            };
            $redactOrdersCost = function (&$orderList) {
                if (!is_array($orderList)) return;
                foreach ($orderList as &$ord) {
                    foreach (['items', 'all_items'] as $key) {
                        if (!empty($ord[$key]) && is_array($ord[$key])) {
                            foreach ($ord[$key] as &$it) {
                                unset($it['purchase_price']);
                            }
                        }
                    }
                }
            };

            $redactSummaryProfit($settlement['summary']);
            $redactOrdersCost($settlement['orders']);

            foreach (['hvs', 'peci'] as $ledger) {
                if (isset($settlement['sub_ledgers'][$ledger])) {
                    $redactSummaryProfit($settlement['sub_ledgers'][$ledger]['summary']);
                    $redactOrdersCost($settlement['sub_ledgers'][$ledger]['orders']);
                }
            }
            if (isset($settlement['qris'])) {
                $redactOrdersCost($settlement['qris']['pending_orders']);
                $redactOrdersCost($settlement['qris']['completed_orders']);
            }
        }

        // Keamanan: Sembunyikan rekonsiliasi kas laci & shift jika tidak punya izin settlement.view_cash
        if (!RoleMiddleware::hasPermission($user, 'settlement.view_cash')) {
            $settlement['shifts'] = [];
            if (isset($settlement['cash_drawer']) && is_array($settlement['cash_drawer'])) {
                $settlement['cash_drawer'] = [
                    'shifts_count' => 0,
                    'total_opening_cash' => null,
                    'cash_sales' => null,
                    'total_expenses' => null,
                    'expected_cash' => null,
                    'actual_cash' => null,
                    'cash_difference' => null,
                    'is_reconciled' => false,
                ];
            }
        }

        Response::success($settlement);
    }

    // GET /api/reports/monthly-settlement - Rekap Bulanan per tanggal (khusus Role Admin)
    if ($method === 'GET' && $path === '/monthly-settlement') {
        RoleMiddleware::requireAdmin($user);

        $year = isset($_GET['year']) ? (int) $_GET['year'] : (int) date('Y');
        $month = isset($_GET['month']) ? (int) $_GET['month'] : (int) date('n');

        if ($month < 1 || $month > 12) {
            Response::error('Bulan tidak valid (harus 1-12).', 400);
        }
        if ($year < 2000 || $year > 2100) {
            Response::error('Tahun tidak valid.', 400);
        }

        $monthly = $reportService->getMonthlySettlement($year, $month);
        Response::success($monthly);
    }

    Response::error('Rute tidak ditemukan', 404);
};
