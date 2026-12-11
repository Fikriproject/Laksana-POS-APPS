<?php
/**
 * Order Routes
 */

use App\Utils\Response;
use App\Utils\Validator;
use App\Middleware\RoleMiddleware;

return function ($method, $path, $orderService, $shiftService, $user) {
    
    // All routes require authentication
    if (!$user) {
        Response::error('Otentikasi diperlukan', 401);
    }
    
    // GET /api/orders - List all orders
    if ($method === 'GET' && $path === '') {
        $page = (int) ($_GET['page'] ?? 1);
        $perPage = (int) ($_GET['per_page'] ?? 20);
        $startDate = $_GET['start_date'] ?? null;
        $endDate = $_GET['end_date'] ?? null;
        
        if (isset($_GET['date']) && !empty($_GET['date'])) {
            $d = trim((string)$_GET['date']);
            $startDate = $d . ' 00:00:00';
            $endDate = $d . ' 23:59:59';
        } elseif ($startDate && strlen($startDate) === 10) {
            $startDate .= ' 00:00:00';
            if ($endDate && strlen($endDate) === 10) {
                $endDate .= ' 23:59:59';
            }
        }
        
        $result = $orderService->getOrders($page, $perPage, $startDate, $endDate);
        Response::success($result);
    }
    
    // GET /api/orders/today - Get today's summary
    if ($method === 'GET' && $path === '/today') {
        $summary = $orderService->getTodaySummary();
        // Sembunyikan omset/pendapatan dan laba jika user bukan admin atau manager
        if (!in_array($user['role'] ?? '', ['admin', 'manager'])) {
            unset($summary['total_revenue'], $summary['net_sales'], $summary['net_profit'], $summary['total_cogs'], $summary['avg_order_value']);
        }
        Response::success($summary);
    }

    // GET /api/orders/stats - Get overall stats for dashboard
    if ($method === 'GET' && $path === '/stats') {
        $stats = $orderService->getDashboardStats();
        if (!in_array($user['role'] ?? '', ['admin', 'manager'], true) && !RoleMiddleware::hasPermission($user, 'reports.view')) {
            unset($stats['total_revenue'], $stats['avg_order_value']);
        }
        Response::success($stats);
    }
    
    // GET /api/orders/:id - Get order by ID
    if ($method === 'GET' && preg_match('/^\/([a-f0-9-]+)$/', $path, $matches)) {
        $order = $orderService->getOrder($matches[1]);
        
        if (!$order) {
            Response::error('Pesanan tidak ditemukan', 404);
        }

        if (!RoleMiddleware::hasPermission($user, 'products.view_cost') && !RoleMiddleware::hasPermission($user, 'settlement.view_profit') && !empty($order['items'])) {
            foreach ($order['items'] as &$it) {
                unset($it['purchase_price']);
            }
        }
        
        Response::success($order);
    }
    
    // POST /api/orders - Create new order
    if ($method === 'POST' && $path === '') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('items')->required('payment_method');
        $validator->in('payment_method', ['cash', 'qris', 'card', 'e-wallet', 'other']);
        $validator->validate();
        
        if (empty($data['items']) || !is_array($data['items'])) {
            Response::error('Item diperlukan', 400);
        }
        
        // Validate each item (tolak kuantitas <= 0 atau non-numerik)
        foreach ($data['items'] as $index => $item) {
            if (empty($item['product_id']) || !isset($item['quantity']) || !is_numeric($item['quantity']) || (int)$item['quantity'] <= 0 || (int)$item['quantity'] > 100000) {
                Response::error("Item {$index}: product_id dan kuantitas positif (> 0) diperlukan", 400);
            }
        }

        $discountAmount = isset($data['discount_amount']) ? (float)$data['discount_amount'] : 0.0;
        $taxAmount = isset($data['tax_amount']) ? (float)$data['tax_amount'] : 0.0;
        $amountPaid = isset($data['amount_paid']) ? (float)$data['amount_paid'] : 0.0;
        if ($discountAmount < 0 || $taxAmount < 0 || $amountPaid < 0) {
            Response::error('Nominal diskon, pajak, atau pembayaran tidak boleh bernilai negatif', 400);
        }
        if ($discountAmount > 0 && !RoleMiddleware::hasPermission($user, 'pos.discount') && !in_array($user['role'] ?? '', ['admin', 'manager'], true)) {
            Response::error('Akses ditolak. Anda tidak memiliki izin memberikan diskon.', 403);
        }
        
        // Get current shift
        $shift = $shiftService->getCurrentShift($user['id']);
        $shiftId = $shift ? $shift['id'] : null;
        
        try {
            $order = $orderService->createOrder(
                $user['id'],
                $data['items'],
                $data['payment_method'],
                $data['customer_id'] ?? null,
                $shiftId,
                $discountAmount,
                $data['notes'] ?? null,
                $amountPaid,
                $taxAmount
            );

            if (!RoleMiddleware::hasPermission($user, 'products.view_cost') && !RoleMiddleware::hasPermission($user, 'settlement.view_profit') && !empty($order['items'])) {
                foreach ($order['items'] as &$it) {
                    unset($it['purchase_price']);
                }
            }
            
            Response::success($order, 'Pesanan dibuat', 201);
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    // POST /api/orders/:id/confirm-payment - Confirm pending QRIS payment (Admin/Manager only)
    if ($method === 'POST' && preg_match('/^\/([a-f0-9-]+)\/confirm-payment$/', $path, $matches)) {
        RoleMiddleware::requireAdminOrManager($user);

        try {
            $order = $orderService->confirmPendingPayment($matches[1]);
            Response::success($order, 'Pembayaran QRIS dikonfirmasi lunas');
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }

    // POST /api/orders/:id/cancel - Cancel pending QRIS order & restore stock (Admin/Manager only)
    if ($method === 'POST' && preg_match('/^\/([a-f0-9-]+)\/cancel$/', $path, $matches)) {
        RoleMiddleware::requireAdminOrManager($user);

        try {
            $orderService->cancelPendingOrder($matches[1], $user['id']);
            $order = $orderService->getOrder($matches[1]);
            Response::success($order, 'Pesanan pending dibatalkan');
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }

    // POST /api/orders/:id/refund - Refund order (Admin/Manager only)
    if ($method === 'POST' && preg_match('/^\/([a-f0-9-]+)\/refund$/', $path, $matches)) {
        RoleMiddleware::requireAdminOrManager($user);
        
        try {
            $orderService->refundOrder($matches[1], $user['id']);
            $order = $orderService->getOrder($matches[1]);
            
            Response::success($order, 'Pesanan dikembalikan');
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    Response::error('Rute tidak ditemukan', 404);
};
