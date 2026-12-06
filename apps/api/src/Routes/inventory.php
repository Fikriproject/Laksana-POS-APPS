<?php
/**
 * Inventory Routes
 */

use App\Utils\Response;
use App\Utils\Validator;
use App\Middleware\RoleMiddleware;

return function ($method, $path, $inventoryService, $user, $purchaseInvoiceService = null) {
    
    // All routes require authentication
    if (!$user) {
        Response::error('Otentikasi diperlukan', 401);
    }
    
    // GET /api/inventory/logs - List inventory logs
    if ($method === 'GET' && $path === '/logs') {
        RoleMiddleware::requirePermission($user, 'inventory.view');
        $page = (int) ($_GET['page'] ?? 1);
        $perPage = (int) ($_GET['per_page'] ?? 20);
        $type = $_GET['type'] ?? null;
        
        $result = $inventoryService->getLogs($page, $perPage, $type);
        Response::success($result);
    }
    
    // GET /api/inventory/suppliers - Get all suppliers
    if ($method === 'GET' && $path === '/suppliers') {
        RoleMiddleware::requirePermission($user, 'inventory.supplier');
        $suppliers = $inventoryService->getSuppliers();
        Response::success($suppliers);
    }
    
    // GET /api/inventory/product/:id - Get product inventory history
    if ($method === 'GET' && preg_match('/^\/product\/([a-f0-9-]+)$/', $path, $matches)) {
        RoleMiddleware::requirePermission($user, 'inventory.view');
        $history = $inventoryService->getProductHistory($matches[1]);
        Response::success($history);
    }
    
    // POST /api/inventory/stock-in - Record stock in
    if ($method === 'POST' && $path === '/stock-in') {
        RoleMiddleware::requireAnyPermission($user, ['inventory.adjust', 'products.update_stock']);
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('product_id')->required('quantity')->numeric('quantity');
        $validator->validate();
        
        try {
            $result = $inventoryService->stockIn(
                $data['product_id'],
                $user['id'],
                (int) $data['quantity'],
                $data['supplier_id'] ?? null,
                $data['notes'] ?? null
            );
            
            Response::success($result, 'Stok masuk tercatat', 201);
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    // POST /api/inventory/stock-out - Record stock out
    if ($method === 'POST' && $path === '/stock-out') {
        RoleMiddleware::requireAnyPermission($user, ['inventory.adjust', 'products.update_stock']);
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('product_id')->required('quantity')->numeric('quantity');
        $validator->validate();
        
        try {
            $result = $inventoryService->stockOut(
                $data['product_id'],
                $user['id'],
                (int) $data['quantity'],
                $data['notes'] ?? null
            );
            
            Response::success($result, 'Stok keluar tercatat', 201);
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    // POST /api/inventory/adjustment - Record stock adjustment
    if ($method === 'POST' && $path === '/adjustment') {
        RoleMiddleware::requireAnyPermission($user, ['inventory.adjust', 'products.update_stock']);
        
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('product_id')->required('new_quantity')->numeric('new_quantity');
        $validator->validate();
        
        try {
            $result = $inventoryService->adjustment(
                $data['product_id'],
                $user['id'],
                (int) $data['new_quantity'],
                $data['notes'] ?? null
            );
            
            Response::success($result, 'Penyesuaian stok tercatat', 201);
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }

    // POST /api/inventory/purchase-scan - Scan foto nota / parse teks nota + cocokan produk
    if ($method === 'POST' && $path === '/purchase-scan') {
        RoleMiddleware::requireAnyPermission($user, ['inventory.adjust', 'products.update_stock']);
        if (!$purchaseInvoiceService) {
            Response::error('Layanan scan nota tidak tersedia', 500);
        }

        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        try {
            $result = $purchaseInvoiceService->scanAndMatch(
                $data['image_base64'] ?? null,
                $data['mime_type'] ?? null,
                $data['raw_text'] ?? null,
                $data['supplier_name'] ?? null,
                $data['gemini_api_key'] ?? null
            );
            Response::success($result, 'Nota berhasil dipindai dan dicocokkan');
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }

    // POST /api/inventory/purchase-commit - Simpan nota pembelian, tambah stok, update modal & simpan alias
    if ($method === 'POST' && $path === '/purchase-commit') {
        RoleMiddleware::requireAnyPermission($user, ['inventory.adjust', 'products.update_stock']);
        if (!$purchaseInvoiceService) {
            Response::error('Layanan pembelian nota tidak tersedia', 500);
        }

        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        try {
            $result = $purchaseInvoiceService->commitPurchaseInvoice($data, $user['id']);
            Response::success($result, 'Nota pembelian berhasil disimpan dan stok diperbarui', 201);
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }

    // GET /api/inventory/purchase-invoices - Riwayat nota pembelian
    if ($method === 'GET' && $path === '/purchase-invoices') {
        RoleMiddleware::requirePermission($user, 'inventory.view');
        if (!$purchaseInvoiceService) {
            Response::success([]);
        }
        $limit = min(100, max(1, (int) ($_GET['limit'] ?? 30)));
        Response::success($purchaseInvoiceService->getPurchaseInvoices($limit));
    }

    // GET /api/inventory/purchase-mappings - Kamus alias produk supplier
    if ($method === 'GET' && $path === '/purchase-mappings') {
        RoleMiddleware::requirePermission($user, 'inventory.view');
        if (!$purchaseInvoiceService) {
            Response::success([]);
        }
        $limit = min(500, max(1, (int) ($_GET['limit'] ?? 150)));
        Response::success($purchaseInvoiceService->getMappings($limit));
    }

    // DELETE /api/inventory/purchase-mappings/:id - Hapus alias produk supplier
    if ($method === 'DELETE' && preg_match('/^\/purchase-mappings\/([a-f0-9-]+)$/i', $path, $matches)) {
        RoleMiddleware::requireAnyPermission($user, ['inventory.adjust', 'products.update_stock']);
        if (!$purchaseInvoiceService) {
            Response::error('Layanan tidak tersedia', 500);
        }
        $ok = $purchaseInvoiceService->deleteMapping($matches[1]);
        if ($ok) {
            Response::success(null, 'Kamus alias berhasil dihapus');
        } else {
            Response::error('Gagal menghapus alias', 400);
        }
    }

    // GET /api/inventory/purchase-settings - Cek status Gemini API key di server
    if ($method === 'GET' && $path === '/purchase-settings') {
        RoleMiddleware::requirePermission($user, 'inventory.view');
        if (!$purchaseInvoiceService) {
            Response::success(['has_api_key' => false, 'source' => 'none', 'masked_key' => null]);
        }
        Response::success($purchaseInvoiceService->getGeminiSettingsStatus());
    }

    // POST /api/inventory/purchase-settings - Simpan Gemini API key permanen di database server
    if ($method === 'POST' && $path === '/purchase-settings') {
        RoleMiddleware::requireAnyPermission($user, ['inventory.adjust', 'products.update_stock']);
        if (!$purchaseInvoiceService) {
            Response::error('Layanan tidak tersedia', 500);
        }
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        try {
            $status = $purchaseInvoiceService->saveGeminiApiKey((string) ($data['gemini_api_key'] ?? ''));
            Response::success($status, 'Pengaturan Gemini API Key berhasil disimpan ke server');
        } catch (\Exception $e) {
            Response::error($e->getMessage(), 400);
        }
    }
    
    Response::error('Rute tidak ditemukan', 404);
};
