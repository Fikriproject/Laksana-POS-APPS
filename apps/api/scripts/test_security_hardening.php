<?php
/**
 * Security Hardening & Business Logic Verification Suite
 */

require_once __DIR__ . '/../vendor/autoload.php';

use App\Config\Cors;
use App\Config\TenantContext;
use App\Models\InventoryLog;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Shift;
use App\Models\Supplier;
use App\Models\User;
use App\Services\AuthService;
use App\Services\InventoryService;
use App\Services\OrderService;
use App\Services\UserService;

$passed = 0;
$failed = 0;

function secAssert(bool $cond, string $msg): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "[PASS] {$msg}\n";
    } else {
        $failed++;
        echo "[FAIL] {$msg}\n";
    }
}

function assertThrows(callable $fn, string $msg): void
{
    try {
        $fn();
        secAssert(false, "{$msg} (expected exception, none thrown)");
    } catch (\Throwable $e) {
        secAssert(true, "{$msg} ({$e->getMessage()})");
    }
}

// 1. CORS Origin Allowlist Tests
$_ENV['CORS_ORIGIN'] = 'https://poslaksana.my.id,https://admin.poslaksana.my.id';
$_ENV['API_DEBUG'] = 'false';
$_SERVER['HTTP_HOST'] = 'poslaksana.my.id';
secAssert(Cors::isOriginAllowed('https://poslaksana.my.id') === true, 'CORS allows whitelisted origin');
secAssert(Cors::isOriginAllowed('https://evil-attacker.com') === false, 'CORS blocks arbitrary external origin');
secAssert(Cors::isOriginAllowed('http://localhost:5173') === false, 'CORS blocks localhost when API_DEBUG=false');
$_ENV['API_DEBUG'] = 'true';
secAssert(Cors::isOriginAllowed('http://localhost:5173') === true, 'CORS allows localhost when API_DEBUG=true');

// 2. Setup isolated SQLite in-memory database for full service tests
$pdo = new PDO('sqlite::memory:');
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);

$pdo->exec("
    CREATE TABLE stores (
        id TEXT PRIMARY KEY,
        store_code TEXT UNIQUE,
        name TEXT,
        status TEXT DEFAULT 'active',
        plan TEXT DEFAULT 'pro',
        is_active INTEGER DEFAULT 1
    );
    CREATE TABLE login_attempts (
        id TEXT PRIMARY KEY,
        attempt_key TEXT UNIQUE,
        attempts INTEGER DEFAULT 0,
        locked_until TEXT
    );
    CREATE TABLE users (
        id TEXT PRIMARY KEY,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        username TEXT UNIQUE,
        employee_id TEXT,
        password_hash TEXT,
        full_name TEXT,
        email TEXT,
        role TEXT,
        pin_code TEXT,
        avatar_url TEXT,
        is_active INTEGER DEFAULT 1,
        permissions TEXT,
        token_version INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        name TEXT,
        settlement_group TEXT DEFAULT 'utama'
    );
    CREATE TABLE products (
        id TEXT PRIMARY KEY,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        category_id INTEGER,
        sku TEXT,
        name TEXT,
        price REAL DEFAULT 0,
        purchase_price REAL DEFAULT 0,
        wholesale_price REAL,
        wholesale_min_qty INTEGER DEFAULT 12,
        reseller_price REAL,
        base_unit TEXT DEFAULT 'pcs',
        image_url TEXT,
        stock_quantity INTEGER DEFAULT 0,
        low_stock_threshold INTEGER DEFAULT 5,
        is_active INTEGER DEFAULT 1,
        approval_status TEXT DEFAULT 'approved',
        submitted_by TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE product_units (
        id TEXT PRIMARY KEY,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        product_id TEXT,
        unit_name TEXT,
        conversion_factor INTEGER DEFAULT 1,
        price REAL,
        wholesale_price REAL,
        reseller_price REAL
    );
    CREATE TABLE shifts (
        id TEXT PRIMARY KEY,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        user_id TEXT,
        started_at TEXT,
        ended_at TEXT,
        opening_cash REAL DEFAULT 0,
        closing_cash REAL,
        status TEXT DEFAULT 'open'
    );
    CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        order_number TEXT UNIQUE,
        user_id TEXT,
        customer_id TEXT,
        shift_id TEXT,
        subtotal REAL,
        tax_amount REAL DEFAULT 0,
        discount_amount REAL DEFAULT 0,
        total_amount REAL,
        amount_paid REAL DEFAULT 0,
        payment_method TEXT DEFAULT 'cash',
        status TEXT DEFAULT 'completed',
        notes TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE order_items (
        id TEXT PRIMARY KEY,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        order_id TEXT,
        product_id TEXT,
        product_name TEXT,
        unit_name TEXT,
        conversion_factor INTEGER DEFAULT 1,
        price_tier TEXT,
        unit_price REAL,
        purchase_price REAL,
        quantity INTEGER,
        subtotal REAL,
        settlement_group TEXT
    );
    CREATE TABLE inventory_logs (
        id TEXT PRIMARY KEY,
        store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001',
        product_id TEXT,
        user_id TEXT,
        supplier_id TEXT,
        type TEXT,
        quantity_change INTEGER,
        quantity_after INTEGER,
        reference_number TEXT,
        notes TEXT,
        status TEXT DEFAULT 'completed',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE customers (id TEXT PRIMARY KEY, store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001', name TEXT);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, store_id TEXT DEFAULT '00000000-0000-4000-8000-000000000001', name TEXT);
");

TenantContext::reset();
$pdo->exec("INSERT INTO stores (id, store_code, name, status, is_active) VALUES ('00000000-0000-4000-8000-000000000001', 'laksana1', 'Toko Utama', 'active', 1)");

$pdo->exec("INSERT INTO categories (id, name, settlement_group) VALUES (1, 'Kertas HVS', 'hvs')");
$pdo->exec("INSERT INTO products (id, category_id, sku, name, price, purchase_price, base_unit, stock_quantity) VALUES ('prod-1', 1, 'SKU-HVS', 'HVS A4 75gr', 50000, 40000, 'rim', 50)");
$pdo->exec("INSERT INTO product_units (id, product_id, unit_name, conversion_factor, price) VALUES ('unit-1', 'prod-1', 'Dus', 5, 240000)");
$pdo->exec("INSERT INTO shifts (id, user_id, started_at, opening_cash, status) VALUES ('shift-1', 'u-cashier', '2026-12-11 08:00:00', 100000, 'open')");

$adminPass = password_hash('StrongAdmin!99', PASSWORD_BCRYPT);
$mgrPass = password_hash('Manager!99', PASSWORD_BCRYPT);
$pdo->prepare("INSERT INTO users (id, username, password_hash, full_name, role, pin_code, is_active, token_version) VALUES
    ('u-admin', 'admin', ?, 'Admin Toko', 'admin', '9999', 1, 1),
    ('u-mgr', 'manager', ?, 'Manager Toko', 'manager', '8888', 1, 1),
    ('u-cashier', 'kasir', ?, 'Kasir 1', 'cashier', '1234', 1, 1)")
    ->execute([$adminPass, $mgrPass, $mgrPass]);

$_ENV['JWT_SECRET'] = 'unit-test-strong-secret-key-at-least-32-chars-long';
$userModel = new User($pdo);
$shiftModel = new Shift($pdo);
$orderModel = new Order($pdo);
$orderItemModel = new OrderItem($pdo);
$productModel = new Product($pdo);
$invLogModel = new InventoryLog($pdo);
$supplierModel = new Supplier($pdo);

$authService = new AuthService($userModel, $shiftModel);
$userService = new UserService($userModel);
$orderService = new OrderService($orderModel, $orderItemModel, $productModel, $invLogModel, $pdo);
$inventoryService = new InventoryService($productModel, $invLogModel, $supplierModel);

// 3. OrderService Security & Business Logic Tests
$orderTamperAttempt = $orderService->createOrder(
    'u-cashier',
    [['product_id' => 'prod-1', 'quantity' => 1, 'price' => 1, 'unit_name' => 'rim', 'conversion_factor' => 1]],
    'qris',
    null,
    'shift-1',
    0,
    null,
    0,
    0
);
secAssert(abs((float)$orderTamperAttempt['total_amount'] - 50000.0) < 0.01, 'OrderService ignores spoofed client price=1 and enforces DB price 50000');
secAssert($orderTamperAttempt['status'] === 'pending', 'QRIS order starts with status=pending');

assertThrows(function () use ($orderService) {
    $orderService->createOrder('u-cashier', [['product_id' => 'prod-1', 'quantity' => -2]], 'cash', null, 'shift-1', 0, null, 0, 0);
}, 'OrderService rejects negative quantity');

assertThrows(function () use ($orderService) {
    $orderService->createOrder('u-cashier', [['product_id' => 'prod-1', 'quantity' => 1]], 'cash', null, 'shift-1', 100000, null, 0, 0);
}, 'OrderService rejects discount exceeding subtotal');

assertThrows(function () use ($orderService) {
    $orderService->createOrder('u-cashier', [['product_id' => 'prod-1', 'quantity' => 1]], 'cash', null, 'shift-1', 0, null, 1000, 0);
}, 'OrderService rejects underpaid cash order');

// Multi-unit Dus order: 1 Dus = 5 rim, unit_price=240000, COGS=40000*5=200000
$multiUnitOrder = $orderService->createOrder(
    'u-cashier',
    [['product_id' => 'prod-1', 'quantity' => 1, 'price' => 10, 'unit_name' => 'Dus', 'conversion_factor' => -99]],
    'cash',
    null,
    'shift-1',
    0,
    null,
    240000,
    0
);
secAssert(abs((float)$multiUnitOrder['total_amount'] - 240000.0) < 0.01, 'Multi-unit order enforces DB Dus price 240000 despite tampered client price & conversion_factor');
secAssert((int)$multiUnitOrder['items'][0]['conversion_factor'] === 5, 'Multi-unit conversion_factor enforced from product_units (5)');
secAssert(abs((float)$multiUnitOrder['items'][0]['purchase_price'] - 200000.0) < 0.01, 'Multi-unit COGS scales purchase_price by conversion_factor (200000)');

// Atomic cancel & anti-double-restore check
$stockBeforeCancel = (int)$productModel->findById('prod-1')['stock_quantity']; // 50 - 1 - 5 = 44
secAssert($stockBeforeCancel === 44, 'Stock deducted cleanly (50 - 1 - 5 = 44)');
$orderService->cancelPendingOrder($orderTamperAttempt['id'], 'u-admin');
secAssert((int)$productModel->findById('prod-1')['stock_quantity'] === 45, 'Cancelling pending QRIS restores stock once (45)');
assertThrows(function () use ($orderService, $orderTamperAttempt) {
    $orderService->cancelPendingOrder($orderTamperAttempt['id'], 'u-admin');
}, 'Double-cancelling same pending order is blocked atomically');
secAssert((int)$productModel->findById('prod-1')['stock_quantity'] === 45, 'Stock stays 45 after rejected double-cancel');

// 4. UserService Role Escalation & Model SQL Identifier Check
assertThrows(function () use ($userModel) {
    $userModel->update('u-cashier', ['role = "admin", full_name' => 'pwned']);
}, 'Model::update rejects invalid SQL column identifier');

$mgrActor = ['id' => 'u-mgr', 'role' => 'manager'];
assertThrows(function () use ($userService, $mgrActor) {
    $userService->updateUser('u-cashier', ['role' => 'admin'], $mgrActor);
}, 'Manager cannot escalate user role to admin');

assertThrows(function () use ($userService, $mgrActor) {
    $userService->updateUser('u-admin', ['full_name' => 'Hacked Admin'], $mgrActor);
}, 'Manager cannot modify admin user');

assertThrows(function () use ($userService, $mgrActor) {
    $userService->deleteUser('u-mgr', $mgrActor);
}, 'User cannot deactivate self');

// 5. AuthService Token Revocation & PIN Brute-Force Lockout Tests
$loginOk = $authService->loginWithPin('1234', 'laksana1', '10.0.0.5');
secAssert(!empty($loginOk['token']), 'Valid PIN login succeeds');
secAssert($authService->validateToken($loginOk['token']) !== null, 'Issued JWT validates when token_version matches');
$authService->logout('u-cashier');
secAssert($authService->validateToken($loginOk['token']) === null, 'Logout increments token_version and invalidates old JWT');

for ($i = 0; $i < 5; $i++) {
    $authService->loginWithPin('0000', 'laksana1', '192.168.1.77');
}
assertThrows(function () use ($authService) {
    $authService->loginWithPin('1234', 'laksana1', '192.168.1.77');
}, 'PIN login locks out after 5 failed attempts');

// 6. InventoryService Negative Quantity Check
assertThrows(function () use ($inventoryService) {
    $inventoryService->stockOut('prod-1', 'u-admin', -10);
}, 'InventoryService::stockOut rejects negative quantity');
assertThrows(function () use ($inventoryService) {
    $inventoryService->stockIn('prod-1', 'u-admin', 0);
}, 'InventoryService::stockIn rejects zero quantity');

echo "\nSECURITY SUITE SUMMARY: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
