<?php
/**
 * Product Routes
 */

use App\Utils\Response;
use App\Utils\Validator;
use App\Middleware\RoleMiddleware;

return function ($method, $path, $productService, $user) {
    
    // All routes require authentication
    if (!$user) {
        Response::error('Otentikasi diperlukan', 401);
    }
    
    // GET /api/products/filter-counts - Get stock & price issue statistics
    if ($method === 'GET' && $path === '/filter-counts') {
        $categoryId = isset($_GET['category_id']) && $_GET['category_id'] !== 'all' ? (int) $_GET['category_id'] : null;
        $counts = $productService->getFilterCounts($categoryId);
        Response::success($counts);
    }

    // GET /api/products - List all products
    if ($method === 'GET' && $path === '') {
        if (!RoleMiddleware::hasPermission($user, 'products.view')) {
            Response::error('Akses ditolak. Anda tidak memiliki izin melihat daftar produk.', 403);
        }

        $page = (int) ($_GET['page'] ?? 1);
        $perPage = (int) ($_GET['per_page'] ?? 20);
        $categoryId = isset($_GET['category_id']) && $_GET['category_id'] !== 'all' ? (int) $_GET['category_id'] : null;
        $activeOnly = isset($_GET['active']) && $_GET['active'] !== 'all' ? filter_var($_GET['active'], FILTER_VALIDATE_BOOLEAN) : null;
        $condition = isset($_GET['condition']) && $_GET['condition'] !== 'all' ? (string) $_GET['condition'] : (isset($_GET['filter']) && $_GET['filter'] !== 'all' ? (string) $_GET['filter'] : null);
        
        $result = $productService->getAll($page, $perPage, $categoryId, $activeOnly, $condition);

        // Keamanan: Hapus harga modal (purchase_price) dari API jika user tidak punya izin
        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            if (isset($result['products']) && is_array($result['products'])) {
                foreach ($result['products'] as &$p) {
                    $p['purchase_price'] = null;
                }
            }
        }

        Response::success($result);
    }
    
    // GET /api/products/search?q=query - Search products
    if ($method === 'GET' && $path === '/search') {
        if (!RoleMiddleware::hasPermission($user, 'products.view') && !RoleMiddleware::hasPermission($user, 'pos.access')) {
            Response::error('Akses ditolak. Anda tidak memiliki izin mencari produk.', 403);
        }

        $query = trim((string)($_GET['q'] ?? ''));
        $condition = isset($_GET['condition']) && $_GET['condition'] !== 'all' ? (string) $_GET['condition'] : null;
        
        error_log("Search requested: " . $query);

        if (strlen($query) < 1) {
            Response::error('Kata kunci pencarian tidak boleh kosong', 400);
        }
        
        try {
            $products = $productService->search($query, 100, $condition);
            error_log("Search found " . count($products) . " items");

            // Keamanan: Sembunyikan harga beli jika tidak punya izin
            if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
                foreach ($products as &$p) {
                    $p['purchase_price'] = null;
                }
            }

            Response::success($products);
        } catch (\Exception $e) {
            error_log("Search Error: " . $e->getMessage());
            Response::error("Pencarian gagal: " . $e->getMessage(), 500);
        }
    }
    
    // GET /api/products/low-stock - Get low stock products
    if ($method === 'GET' && $path === '/low-stock') {
        $products = $productService->getLowStock();
        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            foreach ($products as &$p) {
                $p['purchase_price'] = null;
            }
        }
        Response::success($products);
    }
    
    // GET /api/products/top-selling - Get top selling products
    if ($method === 'GET' && $path === '/top-selling') {
        $limit = (int) ($_GET['limit'] ?? 10);
        $startDate = $_GET['start_date'] ?? null;
        $endDate = $_GET['end_date'] ?? null;
        
        $products = $productService->getTopSelling($limit, $startDate, $endDate);
        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            foreach ($products as &$p) {
                $p['purchase_price'] = null;
            }
        }
        Response::success($products);
    }
    
    // GET /api/products/categories - Get all categories
    if ($method === 'GET' && $path === '/categories') {
        $categories = $productService->getCategories();
        Response::success($categories);
    }
    
    // POST /api/products/categories - Create category
    if ($method === 'POST' && $path === '/categories') {
        RoleMiddleware::requirePermission($user, 'products.edit');
        
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        
        $validator = new Validator($data);
        $validator->required('name');
        $validator->validate();
        
        // Generate slug from name
        if (empty($data['slug'])) {
            $data['slug'] = strtolower(trim(preg_replace('/[^A-Za-z0-9-]+/', '-', $data['name'])));
        }
        
        $data['is_active'] = true;
        
        $categoryId = $productService->createCategory($data);
        
        Response::success(['id' => $categoryId], 'Kategori dibuat', 201);
    }
    
    // GET /api/products/:id - Get product by ID
    if ($method === 'GET' && preg_match('/^\/([a-zA-Z0-9-]+)$/', $path, $matches)) {
        $product = $productService->getById($matches[1]);
        
        if (!$product) {
            Response::error('Produk tidak ditemukan', 404);
        }

        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            $product['purchase_price'] = null;
        }
        
        Response::success($product);
    }
    
    // GET /api/products/sku/:sku - Get product by exact SKU or unit barcode
    if ($method === 'GET' && preg_match('/^\/sku\/([^\/]+)$/', $path, $matches)) {
        $skuCode = urldecode($matches[1]);
        $product = $productService->getByBarcode($skuCode);
        
        if (!$product) {
            Response::error('Produk tidak ditemukan', 404);
        }

        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            $product['purchase_price'] = null;
        }
        
        Response::success($product);
    }
    
    // POST /api/products/bulk-import - Import produk massal
    if ($method === 'POST' && $path === '/bulk-import') {
        RoleMiddleware::requirePermission($user, 'products.import_export');
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        $products = $data['products'] ?? [];
        $updateExisting = (bool)($data['update_existing'] ?? true);

        if (empty($products)) {
            Response::error('Data produk kosong', 400);
        }

        try {
            $result = $productService->bulkImport($products, $updateExisting);
            Response::success($result, 'Import produk berhasil');
        } catch (\Exception $e) {
            Response::error('Gagal import: ' . $e->getMessage(), 500);
        }
    }

    // POST /api/products/bulk-margin - Terapkan margin massal
    if ($method === 'POST' && $path === '/bulk-margin') {
        RoleMiddleware::requirePermission($user, 'products.edit_price');
        $data = json_decode(file_get_contents('php://input'), true) ?? [];

        try {
            $result = $productService->bulkSetMargin($data);
            Response::success($result, 'Margin massal berhasil diterapkan');
        } catch (\Exception $e) {
            Response::error('Gagal menerapkan margin: ' . $e->getMessage(), 500);
        }
    }

    // POST /api/products - Create product
    if ($method === 'POST' && $path === '') {
        RoleMiddleware::requirePermission($user, 'products.create');
        
        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        $canViewCost = RoleMiddleware::hasPermission($user, 'products.view_cost');
        $isAdmin = (($user['role'] ?? '') === 'admin');
        $requiresApproval = !$isAdmin && !$canViewCost;

        if ($requiresApproval) {
            // Kasir / staff tanpa akses harga modal: harga jual ecer/grosir/reseller boleh kosong,
            // harga modal dikunci 0, dan produk masuk antrean konfirmasi Admin (belum aktif di POS)
            $validator = new Validator($data);
            $validator->required('name');
            $validator->validate();

            if (!isset($data['price']) || $data['price'] === '' || $data['price'] === null) {
                $data['price'] = 0;
            }
            $data['purchase_price'] = 0;
            $data['approval_status'] = 'pending';
            $data['is_active'] = false;
            $data['submitted_by'] = $user['full_name'] ?? $user['username'] ?? 'Kasir';
        } else {
            $validator = new Validator($data);
            $validator->required('name')->required('price')->numeric('price');
            $validator->validate();

            $data['approval_status'] = 'approved';
            if (!isset($data['is_active'])) {
                $data['is_active'] = true;
            }
        }
        
        $productId = $productService->create($data);
        $product = $productService->getById($productId);

        if (!$canViewCost) {
            $product['purchase_price'] = null;
        }
        
        $message = $requiresApproval
            ? 'Produk berhasil diajukan dan menunggu konfirmasi harga modal dari Admin'
            : 'Produk dibuat';
        Response::success($product, $message, 201);
    }

    // PATCH /api/products/:id/approve - Admin approves pending product & sets purchase price (modal)
    if ($method === 'PATCH' && preg_match('/^\/([a-zA-Z0-9-]+)\/approve$/', $path, $matches)) {
        $isAdmin = (($user['role'] ?? '') === 'admin');
        $canApprove = $isAdmin || (RoleMiddleware::hasPermission($user, 'products.edit') && RoleMiddleware::hasPermission($user, 'products.view_cost'));
        if (!$canApprove) {
            Response::error('Akses ditolak. Hanya Admin yang dapat menyetujui produk dan mengisi harga modal.', 403);
        }

        $existing = $productService->getById($matches[1]);
        if (!$existing) {
            Response::error('Produk tidak ditemukan', 404);
        }

        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        if (!isset($data['purchase_price']) || $data['purchase_price'] === '' || !is_numeric($data['purchase_price']) || (float)$data['purchase_price'] < 0) {
            Response::error('Harga modal (HPP) wajib diisi dengan angka valid', 400);
        }
        if (!isset($data['price']) || $data['price'] === '' || !is_numeric($data['price']) || (float)$data['price'] <= 0) {
            Response::error('Harga jual eceran wajib diisi lebih dari 0 sebelum produk diaktifkan', 400);
        }

        $productService->approveProduct($matches[1], $data);
        $product = $productService->getById($matches[1]);

        Response::success($product, 'Produk disetujui dan telah aktif di katalog serta kasir POS');
    }

    // DELETE /api/products/:id/reject - Admin rejects & removes pending product submission
    if ($method === 'DELETE' && preg_match('/^\/([a-zA-Z0-9-]+)\/reject$/', $path, $matches)) {
        $isAdmin = (($user['role'] ?? '') === 'admin');
        $canReject = $isAdmin || (RoleMiddleware::hasPermission($user, 'products.view_cost') && (RoleMiddleware::hasPermission($user, 'products.edit') || RoleMiddleware::hasPermission($user, 'products.delete')));
        if (!$canReject) {
            Response::error('Akses ditolak. Anda tidak memiliki izin menolak pengajuan produk.', 403);
        }

        $existing = $productService->getById($matches[1]);
        if (!$existing) {
            Response::error('Produk tidak ditemukan', 404);
        }
        if (($existing['approval_status'] ?? 'approved') !== 'pending') {
            Response::error('Hanya pengajuan produk berstatus menunggu konfirmasi yang dapat ditolak.', 400);
        }

        $productService->delete($matches[1]);
        Response::success(null, 'Pengajuan produk ditolak dan dihapus dari antrean');
    }

    // PATCH /api/products/:id/stock - Quick stock update (Kasir / Staff with update_stock)
    if ($method === 'PATCH' && preg_match('/^\/([a-zA-Z0-9-]+)\/stock$/', $path, $matches)) {
        if (!RoleMiddleware::hasPermission($user, 'products.update_stock') && !RoleMiddleware::hasPermission($user, 'inventory.adjust')) {
            Response::error('Akses ditolak. Anda tidak memiliki izin memperbarui stok.', 403);
        }

        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        if (!isset($data['stock_quantity'])) {
            Response::error('Jumlah stok wajib diisi', 400);
        }

        $productService->update($matches[1], ['stock_quantity' => (int)$data['stock_quantity']]);
        Response::success(['stock_quantity' => (int)$data['stock_quantity']], 'Stok berhasil diperbarui');
    }

    // PATCH /api/products/:id/price - Quick price update (Kasir / Staff with edit_price)
    if ($method === 'PATCH' && preg_match('/^\/([a-zA-Z0-9-]+)\/price$/', $path, $matches)) {
        if (!RoleMiddleware::hasPermission($user, 'products.edit_price') && !RoleMiddleware::hasPermission($user, 'products.edit')) {
            Response::error('Akses ditolak. Anda tidak memiliki izin mengubah harga.', 403);
        }

        $data = json_decode(file_get_contents('php://input'), true) ?? [];
        if (!isset($data['price']) || $data['price'] === '') {
            Response::error('Harga jual eceran wajib diisi', 400);
        }

        $updateData = [
            'price' => (float)$data['price']
        ];

        if (array_key_exists('wholesale_price', $data)) {
            $updateData['wholesale_price'] = ($data['wholesale_price'] !== null && $data['wholesale_price'] !== '') 
                ? (float)$data['wholesale_price'] 
                : null;
        }
        if (array_key_exists('wholesale_min_qty', $data)) {
            $updateData['wholesale_min_qty'] = ($data['wholesale_min_qty'] !== null && $data['wholesale_min_qty'] !== '') 
                ? (int)$data['wholesale_min_qty'] 
                : null;
        }
        if (array_key_exists('reseller_price', $data)) {
            $updateData['reseller_price'] = ($data['reseller_price'] !== null && $data['reseller_price'] !== '') 
                ? (float)$data['reseller_price'] 
                : null;
        }

        $productService->update($matches[1], $updateData);
        $product = $productService->getById($matches[1]);

        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            $product['purchase_price'] = null;
        }

        Response::success($product, 'Harga produk berhasil diperbarui');
    }
    
    // PUT /api/products/:id - Update product
    if ($method === 'PUT' && preg_match('/^\/([a-zA-Z0-9-]+)$/', $path, $matches)) {
        $canEditMaster = RoleMiddleware::hasPermission($user, 'products.edit');
        $canEditName = $canEditMaster || RoleMiddleware::hasPermission($user, 'products.edit_name');
        $canEditBarcode = $canEditMaster || RoleMiddleware::hasPermission($user, 'products.edit_barcode');
        $canEditCategory = $canEditMaster || RoleMiddleware::hasPermission($user, 'products.edit_category');
        $canStock = RoleMiddleware::hasPermission($user, 'products.update_stock') || RoleMiddleware::hasPermission($user, 'inventory.adjust');
        $canPrice = RoleMiddleware::hasPermission($user, 'products.edit_price');

        if (!$canEditMaster && !$canEditName && !$canEditBarcode && !$canEditCategory && !$canStock && !$canPrice) {
            Response::error('Akses ditolak. Anda tidak memiliki izin mengedit produk, stok, atau harga.', 403);
        }
        
        $data = json_decode(file_get_contents('php://input'), true) ?? [];

        if (!$canEditMaster) {
            // Kasir / Staff memiliki akses spesifik terpecah (nama, barcode, kategori, stok, atau harga)
            $allowedData = [];
            
            // 1. Ubah Nama Barang
            if ($canEditName && isset($data['name']) && trim((string)$data['name']) !== '') {
                $allowedData['name'] = trim((string)$data['name']);
                if (empty($data['slug'])) {
                    $allowedData['slug'] = strtolower(trim(preg_replace('/[^A-Za-z0-9-]+/', '-', $allowedData['name'])));
                }
            }

            // 2. Ubah Barcode & SKU
            if ($canEditBarcode) {
                if (array_key_exists('sku', $data) && trim((string)$data['sku']) !== '') {
                    $allowedData['sku'] = trim((string)$data['sku']);
                }
                if (array_key_exists('barcode', $data)) {
                    $allowedData['barcode'] = ($data['barcode'] !== null && trim((string)$data['barcode']) !== '') ? trim((string)$data['barcode']) : null;
                }
            }

            // 3. Ubah Kategori
            if ($canEditCategory && array_key_exists('category_id', $data)) {
                $allowedData['category_id'] = ($data['category_id'] !== null && $data['category_id'] !== '') ? (int)$data['category_id'] : null;
            }

            // 4. Update Stok
            if ($canStock && isset($data['stock_quantity'])) {
                $allowedData['stock_quantity'] = (int)$data['stock_quantity'];
            }

            // 5. Ubah Harga Jual
            if ($canPrice) {
                if (isset($data['price']) && $data['price'] !== '') {
                    $allowedData['price'] = (float)$data['price'];
                }
                if (array_key_exists('wholesale_price', $data)) {
                    $allowedData['wholesale_price'] = ($data['wholesale_price'] !== null && $data['wholesale_price'] !== '') ? (float)$data['wholesale_price'] : null;
                }
                if (array_key_exists('wholesale_min_qty', $data)) {
                    $allowedData['wholesale_min_qty'] = ($data['wholesale_min_qty'] !== null && $data['wholesale_min_qty'] !== '') ? (int)$data['wholesale_min_qty'] : null;
                }
                if (array_key_exists('reseller_price', $data)) {
                    $allowedData['reseller_price'] = ($data['reseller_price'] !== null && $data['reseller_price'] !== '') ? (float)$data['reseller_price'] : null;
                }
            }

            if (empty($allowedData)) {
                Response::error('Tidak ada data yang diizinkan untuk diperbarui.', 403);
            }
            $data = $allowedData;
        } else {
            // Jika user tidak berhak ubah harga jual, buang perubahan harga
            if (!RoleMiddleware::hasPermission($user, 'products.edit_price')) {
                unset($data['price'], $data['wholesale_price'], $data['reseller_price']);
            }
            // Jika user tidak berhak lihat harga beli, buang perubahan modal
            if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
                unset($data['purchase_price']);
            }
        }

        $productService->update($matches[1], $data);
        $product = $productService->getById($matches[1]);

        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            $product['purchase_price'] = null;
        }
        
        Response::success($product, 'Produk diperbarui');
    }
    
    // PATCH /api/products/:id/status - Toggle product status
    if ($method === 'PATCH' && preg_match('/^\/([a-zA-Z0-9-]+)\/status$/', $path, $matches)) {
        RoleMiddleware::requirePermission($user, 'products.edit');
        
        $productService->toggleStatus($matches[1]);
        $product = $productService->getById($matches[1]);
        
        if (!RoleMiddleware::hasPermission($user, 'products.view_cost')) {
            $product['purchase_price'] = null;
        }

        Response::success($product, 'Status produk diperbarui');
    }
    
    // DELETE /api/products/:id - Delete product
    if ($method === 'DELETE' && preg_match('/^\/([a-zA-Z0-9-]+)$/', $path, $matches)) {
        RoleMiddleware::requirePermission($user, 'products.delete');
        
        $productService->delete($matches[1]);
        Response::success(null, 'Produk dihapus');
    }
    
    Response::error('Rute tidak ditemukan', 404);
};
