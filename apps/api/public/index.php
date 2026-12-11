<?php
/**
 * POS API Entry Point
 */

require_once __DIR__ . '/../vendor/autoload.php';

use Dotenv\Dotenv;
use App\Config\Database;
use App\Config\Cors;
use App\Config\TenantContext;
use App\Utils\Response;

// Load environment variables
$dotenv = Dotenv::createImmutable(__DIR__ . '/..');
$dotenv->safeLoad();

TenantContext::reset();

// Set default timezone (WIB)
date_default_timezone_set($_ENV['APP_TIMEZONE'] ?? 'Asia/Jakarta');

// Set CORS headers
Cors::headers();

// Handle Preflight OPTIONS request immediately
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit(0);
}

// Error handling (never leak stack traces in SaaS mode)
set_exception_handler(function ($e) {
    $isDebug = !TenantContext::isSaasMode() && filter_var($_ENV['API_DEBUG'] ?? getenv('API_DEBUG') ?: false, FILTER_VALIDATE_BOOLEAN);
    Response::error(
        $isDebug ? $e->getMessage() : 'Terjadi kesalahan pada server.',
        500,
        $isDebug ? ['trace' => $e->getTraceAsString()] : null
    );
});

// Get database connection
$database = new Database();
$db = $database->getConnection();

// Initialize Models
$userModel = new App\Models\User($db);
$productModel = new App\Models\Product($db);
$categoryModel = new App\Models\Category($db);
$orderModel = new App\Models\Order($db);
$orderItemModel = new App\Models\OrderItem($db);
$inventoryLogModel = new App\Models\InventoryLog($db);
$customerModel = new App\Models\Customer($db);
$supplierModel = new App\Models\Supplier($db);
$shiftModel = new App\Models\Shift($db);
$stockReportModel = new App\Models\StockReport($db);
$productUnitModel = new App\Models\ProductUnit($db);

// Initialize Services
$authService = new App\Services\AuthService($userModel, $shiftModel);
$storeService = new App\Services\StoreService($db, $userModel, $authService);
$userService = new App\Services\UserService($userModel);
$productService = new App\Services\ProductService($productModel, $categoryModel, $productUnitModel);
$orderService = new App\Services\OrderService($orderModel, $orderItemModel, $productModel, $inventoryLogModel, $db);
$reportService = new App\Services\ReportService($db);
$inventoryService = new App\Services\InventoryService($productModel, $inventoryLogModel, $supplierModel);
$purchaseInvoiceService = new App\Services\PurchaseInvoiceService($db, $productModel, $inventoryLogModel, $supplierModel);
$expenseService = new App\Services\ExpenseService($db);
$shiftService = new App\Services\ShiftService($shiftModel, $orderModel);
$stockReportService = new App\Services\StockReportService($stockReportModel);

// Initialize Auth Middleware
$authMiddleware = new App\Middleware\AuthMiddleware($authService);

// Parse request
$method = $_SERVER['REQUEST_METHOD'];
$uri = $_SERVER['REQUEST_URI'];
$path = parse_url($uri, PHP_URL_PATH);

// Remove /api prefix and get route group
$path = preg_replace('/^\/api/', '', $path);

// Get authenticated user (if applicable)
$user = null;
$publicRoutes = ['/auth/login', '/auth/login/pin', '/stores/register', '/stores/check-code', '/health', '/'];

if (!in_array($path, $publicRoutes)) {
    try {
        $user = $authMiddleware->handle();
    } catch (\Exception $e) {
        // Continue without user for public routes
    }
}

// Route to appropriate handler
// Routes
// $path is already stripped of /api prefix 
$method = $_SERVER['REQUEST_METHOD'];

error_log("Router Debug - Path: " . $path . " Method: " . $method);

// Health check endpoint
if ($path === '/health' || $path === '/' || empty($path)) {
    Response::success([
        'status' => 'ok',
        'version' => '1.0.0',
        'timestamp' => date('c')
    ], 'POS API is running');
}

// Router
if (strpos($path, '/stores') === 0) {
    $routePath = substr($path, strlen('/stores'));
    $handler = require __DIR__ . '/../src/Routes/stores.php';
    $handler($method, $routePath, $storeService, $user);
} elseif (strpos($path, '/auth') === 0) {
    $routePath = substr($path, strlen('/auth'));
    $handler = require __DIR__ . '/../src/Routes/auth.php';
    $handler($method, $routePath, $authService, $shiftService, $user);
} elseif (strpos($path, '/users') === 0) {
    $routePath = substr($path, strlen('/users'));
    $handler = require __DIR__ . '/../src/Routes/users.php';
    $handler($method, $routePath, $userService, $user);
} elseif (strpos($path, '/products') === 0) {
    $routePath = substr($path, strlen('/products'));
    $handler = require __DIR__ . '/../src/Routes/products.php';
    $handler($method, $routePath, $productService, $user);
} elseif (strpos($path, '/orders') === 0) {
    $routePath = substr($path, strlen('/orders'));
    $handler = require __DIR__ . '/../src/Routes/orders.php';
    $handler($method, $routePath, $orderService, $shiftService, $user);
} elseif (strpos($path, '/inventory') === 0) {
    $routePath = substr($path, strlen('/inventory'));
    $handler = require __DIR__ . '/../src/Routes/inventory.php';
    $handler($method, $routePath, $inventoryService, $user, $purchaseInvoiceService);
} elseif (strpos($path, '/reports') === 0) {
    $routePath = substr($path, strlen('/reports'));
    $handler = require __DIR__ . '/../src/Routes/reports.php';
    $handler($method, $routePath, $reportService, $user);
} elseif (strpos($path, '/shifts') === 0) {
    $routePath = substr($path, strlen('/shifts'));
    $handler = require __DIR__ . '/../src/Routes/shifts.php';
    $handler($method, $routePath, $shiftService, $user);
} elseif (strpos($path, '/stock-reports') === 0) {
    $routePath = substr($path, strlen('/stock-reports'));
    $handler = require __DIR__ . '/../src/Routes/stock_reports.php';
    $handler($method, $routePath, $stockReportService, $user);
} elseif (strpos($path, '/upload') === 0) {
    $routePath = substr($path, strlen('/upload'));
    $handler = require __DIR__ . '/../src/Routes/upload.php';
    $handler($method, $routePath, $user);
} elseif (strpos($path, '/expenses') === 0) {
    $routePath = substr($path, strlen('/expenses'));
    $handler = require __DIR__ . '/../src/Routes/expenses.php';
    $handler($method, $routePath, $user, $expenseService);
} elseif (strpos($path, '/system') === 0) {
    $routePath = substr($path, strlen('/system'));
    $handler = require __DIR__ . '/../src/Routes/system.php';
    $handler($method, $routePath, $user);
} elseif (strpos($path, '/printer') === 0) {
    $routePath = substr($path, strlen('/printer'));
    $handler = require __DIR__ . '/../src/Routes/printer.php';
    $handler($method, $routePath, $user);
} else {
    App\Utils\Response::error('Endpoint tidak ditemukan: ' . $path, 404);
}
