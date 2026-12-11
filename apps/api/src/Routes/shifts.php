<?php
/**
 * Shift Routes
 */

use App\Utils\Response;
use App\Utils\Validator;
use App\Middleware\RoleMiddleware;

return function ($method, $path, $shiftService, $user) {
    
    // All routes require authentication
    if (!$user) {
        Response::error('Authentication required', 401);
    }
    
    // GET /api/shifts/current - Get current shift
    if ($method === 'GET' && $path === '/current') {
        $shift = $shiftService->getCurrentShift($user['id']);
        Response::success($shift);
    }
    
    // POST /api/shifts/open - Open new shift
    if ($method === 'POST' && $path === '/open') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $openingCash = isset($data['opening_cash']) ? (float) $data['opening_cash'] : 0;
        if ($openingCash < 0) {
            Response::error('Modal kas awal tidak boleh bernilai negatif', 400);
        }
        
        try {
            $shift = $shiftService->openShift($user['id'], $openingCash);
            Response::success($shift, 'Shift opened', 201);
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    $redactShiftSummaryIfUnauthorized = function (array $summary) use ($user): array {
        if (RoleMiddleware::hasPermission($user, 'settlement.view_profit')) {
            return $summary;
        }
        if (isset($summary['sales_summary'])) {
            $summary['sales_summary']['total_cogs'] = null;
            $summary['sales_summary']['gross_profit'] = null;
            $summary['sales_summary']['net_profit'] = null;
        }
        foreach (['hvs', 'peci'] as $g) {
            if (isset($summary['sub_ledgers'][$g])) {
                $summary['sub_ledgers'][$g]['total_cogs'] = null;
                $summary['sub_ledgers'][$g]['gross_profit'] = null;
                $summary['sub_ledgers'][$g]['net_profit'] = null;
            }
        }
        return $summary;
    };

    // POST /api/shifts/close - Close current shift
    if ($method === 'POST' && $path === '/close') {
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('shift_id')->required('closing_cash')->numeric('closing_cash');
        $validator->validate();
        
        $closingCash = (float) $data['closing_cash'];
        if ($closingCash < 0) {
            Response::error('Uang fisik tutup kasir tidak boleh bernilai negatif', 400);
        }

        try {
            $summary = $shiftService->closeShift(
                $data['shift_id'],
                $user['id'],
                $closingCash,
                $user['role'] ?? 'cashier'
            );
            Response::success($redactShiftSummaryIfUnauthorized($summary), 'Shift berhasil ditutup');
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    // GET /api/shifts/:id/summary - Get shift summary (Z-Report)
    if ($method === 'GET' && preg_match('/^\/([a-f0-9-]+)\/summary$/', $path, $matches)) {
        try {
            $summary = $shiftService->getShiftSummary($matches[1]);
            Response::success($redactShiftSummaryIfUnauthorized($summary));
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    Response::error('Route not found', 404);
};
