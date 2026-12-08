<?php

use App\Services\ExpenseService;
use App\Middleware\RoleMiddleware;
use App\Utils\Response;


return function ($method, $path, $user, $expenseService = null) {
    if (!$user) {
        Response::error('Otentikasi diperlukan', 401);
    }
    if (!$expenseService) {
        $expenseService = new \App\Services\ExpenseService();
    }

    // GET /expenses
    if ($method === 'GET' && ($path === '' || $path === '/')) {
        try {
            RoleMiddleware::requirePermission($user, 'expenses.view');
            
            $startDate = $_GET['start_date'] ?? date('Y-m-01');
            $endDate = $_GET['end_date'] ?? date('Y-m-d 23:59:59');
            
            if (isset($_GET['summary']) && $_GET['summary'] === 'true') {
                $data = $expenseService->getExpenseSummary($startDate, $endDate);
            } else {
                $data = $expenseService->getExpenses($startDate, $endDate);
            }
            
            Response::success($data);
        } catch (Exception $e) {
            Response::error('Failed to fetch expenses: ' . $e->getMessage(), 500);
        }
    }

    // POST /expenses - Catat pengeluaran toko / peti kas
    if ($method === 'POST' && ($path === '' || $path === '/')) {
        if (!$user) {
            Response::error('Otentikasi diperlukan', 401);
        }
        RoleMiddleware::requirePermission($user, 'expenses.create');

        $data = json_decode(file_get_contents('php://input'), true);

        if (!isset($data['category']) || !isset($data['amount'])) {
            Response::error('Kategori dan Jumlah pengeluaran wajib diisi', 400);
        }
        
        $data['user_id'] = $user['id'];
        if (empty($data['date'])) {
            $data['date'] = date('Y-m-d');
        }

        try {
            $result = $expenseService->createExpense($data);
            Response::success($result, 201);
        } catch (Exception $e) {
            Response::error($e->getMessage(), 500);
        }
    }
    
    Response::error('Rute tidak ditemukan: ' . $path, 404);
};

