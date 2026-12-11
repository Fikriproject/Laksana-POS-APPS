<?php
/**
 * SaaS Multi-Tenant Isolation & Security Verification Suite
 * Runs deterministically via PHP CLI with zero external database dependency.
 */

require_once __DIR__ . '/../vendor/autoload.php';

use App\Config\TenantContext;
use App\Models\Product;
use App\Models\Order;
use App\Models\Shift;
use App\Models\User;
use App\Models\Category;
use App\Services\AuthService;
use App\Services\ExpenseService;
use App\Services\PurchaseInvoiceService;
use App\Services\ReportService;
use App\Services\StoreService;

class RecordingStatement extends PDOStatement
{
    public array $boundParams = [];
    private array $rows;
    private int $cursor = 0;

    protected function __construct(array $rows = [])
    {
        $this->rows = $rows;
    }

    public function setRows(array $rows): void
    {
        $this->rows = $rows;
        $this->cursor = 0;
    }

    public function bindValue($param, $value, $type = PDO::PARAM_STR): bool
    {
        $this->boundParams[$param] = $value;
        return true;
    }

    public function execute($params = null): bool
    {
        if (is_array($params)) {
            foreach ($params as $k => $v) {
                $this->boundParams[$k] = $v;
            }
        }
        return true;
    }

    public function fetch($mode = PDO::FETCH_DEFAULT, $cursorOrientation = PDO::FETCH_ORI_NEXT, $cursorOffset = 0): mixed
    {
        if (!isset($this->rows[$this->cursor])) {
            return false;
        }
        return $this->rows[$this->cursor++];
    }

    public function fetchAll($mode = PDO::FETCH_DEFAULT, ...$args): array
    {
        return $this->rows;
    }

    public function fetchColumn($column = 0): mixed
    {
        $row = $this->fetch(PDO::FETCH_NUM);
        if (!is_array($row)) {
            return false;
        }
        $vals = array_values($row);
        return $vals[$column] ?? false;
    }

    public function rowCount(): int
    {
        return count($this->rows);
    }
}

class RecordingPDO extends PDO
{
    public array $queries = [];
    public array $queuedResults = [];

    public function __construct()
    {
        // Intentionally avoid real DB socket connection
    }

    public function prepare($query, $options = []): PDOStatement|false
    {
        $rows = !empty($this->queuedResults) ? array_shift($this->queuedResults) : [];
        $stmt = new RecordingStatementMock($rows, function ($bound) use ($query) {
            $this->queries[] = ['sql' => $query, 'params' => $bound];
        });
        return $stmt;
    }

    public function query($query, $fetchMode = null, ...$fetchModeArgs): PDOStatement|false
    {
        $rows = !empty($this->queuedResults) ? array_shift($this->queuedResults) : [];
        $this->queries[] = ['sql' => $query, 'params' => []];
        return new RecordingStatementMock($rows);
    }

    public function exec($statement): int|false
    {
        $this->queries[] = ['sql' => $statement, 'params' => []];
        return 1;
    }

    public function beginTransaction(): bool { return true; }
    public function commit(): bool { return true; }
    public function rollBack(): bool { return true; }
    public function inTransaction(): bool { return false; }
    public function lastInsertId($name = null): string|false { return '1'; }
    public function getAttribute($attribute): mixed
    {
        if ($attribute === PDO::ATTR_DRIVER_NAME) {
            return 'mysql';
        }
        return null;
    }
}

class RecordingStatementMock extends PDOStatement
{
    public array $boundParams = [];
    private array $rows;
    private int $cursor = 0;
    private $onExecute;

    public function __construct(array $rows = [], ?callable $onExecute = null)
    {
        $this->rows = $rows;
        $this->onExecute = $onExecute;
    }

    public function bindValue($param, $value, $type = PDO::PARAM_STR): bool
    {
        $this->boundParams[$param] = $value;
        return true;
    }

    public function execute($params = null): bool
    {
        if (is_array($params)) {
            foreach ($params as $k => $v) {
                $this->boundParams[$k] = $v;
            }
        }
        if ($this->onExecute) {
            ($this->onExecute)($this->boundParams);
        }
        return true;
    }

    public function fetch($mode = PDO::FETCH_DEFAULT, $cursorOrientation = PDO::FETCH_ORI_NEXT, $cursorOffset = 0): mixed
    {
        if (!isset($this->rows[$this->cursor])) {
            return false;
        }
        return $this->rows[$this->cursor++];
    }

    public function fetchAll($mode = PDO::FETCH_DEFAULT, ...$args): array
    {
        return $this->rows;
    }

    public function fetchColumn($column = 0): mixed
    {
        $row = $this->fetch(PDO::FETCH_NUM);
        if (!is_array($row)) {
            return false;
        }
        $vals = array_values($row);
        return $vals[$column] ?? false;
    }

    public function rowCount(): int
    {
        return count($this->rows);
    }
}

$passed = 0;
$failed = 0;

function assertTrue(bool $cond, string $message): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "[PASS] {$message}\n";
    } else {
        $failed++;
        echo "[FAIL] {$message}\n";
    }
}

$storeA = [
    'id' => TenantContext::DEFAULT_STORE_ID,
    'store_code' => 'laksana1',
    'name' => 'Kasir Laksana',
    'status' => 'active',
    'plan' => 'pro',
    'is_active' => 1,
];

$storeB = [
    'id' => '00000000-0000-4000-8000-000000000002',
    'store_code' => 'tokobudi',
    'name' => 'Toko Budi Jaya',
    'status' => 'trial',
    'plan' => 'trial',
    'is_active' => 1,
];

// 1. TenantContext State & Isolation
TenantContext::reset();
assertTrue(TenantContext::getStoreId() === TenantContext::DEFAULT_STORE_ID, 'TenantContext defaults to laksana1 ID after reset');

TenantContext::setStore($storeB['id'], $storeB['store_code'], $storeB);
assertTrue(TenantContext::getStoreId() === $storeB['id'], 'TenantContext switches active store_id to Toko Budi');
assertTrue(TenantContext::getStoreCode() === 'tokobudi', 'TenantContext returns active store_code tokobudi');

// 2. StoreService Code Normalization & Validation
$pdo = new RecordingPDO();
$_ENV['JWT_SECRET'] = 'test_saas_secret_key_for_verification_1234567890';
$_ENV['APP_MODE'] = 'saas';
$_ENV['APP_ENCRYPTION_KEY'] = 'super-strong-aes-encryption-key-for-saas-2026';

$userModel = new User($pdo);
$shiftModelForAuth = new Shift($pdo);
$authService = new AuthService($userModel, $shiftModelForAuth);
$storeService = new StoreService($pdo, $userModel, $authService);

assertTrue(TenantContext::isSaasMode() === true, 'TenantContext::isSaasMode() reads APP_MODE=saas');
$reservedCheck = $storeService->isStoreCodeAvailable('admin');
assertTrue($reservedCheck['valid'] === false && $reservedCheck['available'] === false, 'Reserved store_code "admin" is rejected');
$shortCheck = $storeService->isStoreCodeAvailable('ab');
assertTrue($shortCheck['valid'] === false, 'Store code < 3 chars is rejected');
$pdo->queuedResults = [[]]; // No existing row found
$validCheck = $storeService->isStoreCodeAvailable('  Toko-Budi_99  ');
assertTrue($validCheck['valid'] === true && $validCheck['available'] === true && $validCheck['normalized_code'] === 'toko-budi99', 'Store code normalizes lowercase/alphanumeric cleanly');

// 3. Model-level Query Store Scoping Audit (Toko B must NEVER query without store_id = storeB.id)
TenantContext::setStore($storeB['id'], $storeB['store_code'], $storeB);
$pdo->queries = [];

$productModel = new Product($pdo);
$productModel->findAll(20, 0);
$lastSql = $pdo->queries[count($pdo->queries) - 1];
$boundStoreId = $lastSql['params'][':__store_id'] ?? $lastSql['params']['__store_id'] ?? null;
assertTrue(str_contains($lastSql['sql'], 'store_id = :__store_id') && $boundStoreId === $storeB['id'], 'Product::findAll scopes strictly by Store B store_id');

$productModel->findBySku('8999999123456');
$lastSql = $pdo->queries[count($pdo->queries) - 1];
$boundStoreId = $lastSql['params']['store_id'] ?? $lastSql['params'][':store_id'] ?? null;
assertTrue(str_contains($lastSql['sql'], 'store_id = :store_id') && $boundStoreId === $storeB['id'], 'Product::findBySku scopes identical SKU/barcode lookup by Store B store_id');

$productModel->count('is_active = ?', [1]);
$lastSql = $pdo->queries[count($pdo->queries) - 1];
assertTrue(str_contains($lastSql['sql'], 'AND store_id = ?') && ($lastSql['params'][1] ?? null) === $storeB['id'], 'Product::count positional params append Store B store_id');

$categoryModel = new Category($pdo);
$categoryModel->create(['name' => 'Snack', 'slug' => 'snack']);
$lastSql = $pdo->queries[count($pdo->queries) - 1];
assertTrue(($lastSql['params']['store_id'] ?? null) === $storeB['id'], 'Category::create automatically injects active Store B store_id');

$orderModel = new Order($pdo);
$orderModel->findByOrderNumber('ORD-0001');
$lastSql = $pdo->queries[count($pdo->queries) - 1];
assertTrue(str_contains($lastSql['sql'], 'store_id = :store_id') && ($lastSql['params']['store_id'] ?? null) === $storeB['id'], 'Order::findByOrderNumber isolates shared order numbers per store_id');

$shiftModel = new Shift($pdo);
$shiftModel->findOpenByUser('cashier-1');
$lastSql = $pdo->queries[count($pdo->queries) - 1];
assertTrue(str_contains($lastSql['sql'], 'store_id = :store_id') && ($lastSql['params']['store_id'] ?? null) === $storeB['id'], 'Shift::findOpenByUser scopes shift lookup per store_id');

// 4. Service-level Scoping: ExpenseService & ReportService
$pdo->queries = [];
$expenseService = new ExpenseService($pdo);
$expenseService->getExpenses('2026-12-01', '2026-12-31');
$lastSql = $pdo->queries[count($pdo->queries) - 1];
assertTrue(str_contains($lastSql['sql'], 'store_id = :store_id') && ($lastSql['params']['store_id'] ?? null) === $storeB['id'], 'ExpenseService::getExpenses scopes expenses by Store B store_id');

$pdo->queries = [];
$pdo->queuedResults = [[], [], [], [], [], []];
$reportService = new ReportService($pdo);
$reportService->getMonthlySettlement(2026, 12);
$dataQueriesCount = 0;
$allSettlementHaveStoreB = true;
foreach ($pdo->queries as $q) {
    if (stripos(trim($q['sql']), 'SHOW COLUMNS') === 0) {
        continue;
    }
    $dataQueriesCount++;
    $boundStore = $q['params']['store_id'] ?? null;
    if ($boundStore !== $storeB['id'] || !str_contains($q['sql'], 'store_id')) {
        $allSettlementHaveStoreB = false;
        break;
    }
}
$allSettlementHaveStoreB = $allSettlementHaveStoreB && $dataQueriesCount > 0;
assertTrue($allSettlementHaveStoreB, 'ReportService::getMonthlySettlement filters every aggregate query (orders, cogs, expenses, trend) by Store B store_id');

// 5. AuthService Multi-Tenant JWT Claims + Rate Limiter + Tenant Switch
$pdo->queries = [];
$passwordHash = password_hash('secret123', PASSWORD_BCRYPT);
$pinHash = password_hash('1234', PASSWORD_BCRYPT);

// Queue responses for loginWithCredentials:
// 1) assertNotRateLimited lookup -> empty
// 2) findActiveStoreByCode -> $storeB
// 3) findByUsername in storeB -> admin user
// 4) clearAttempts -> empty
// 5) updateLastLogin -> empty
// 6) issueTokenForStoreUser -> refresh active shift
$pdo->queuedResults = [
    [],
    [$storeB],
    [[
        'id' => 'user-b-1',
        'store_id' => $storeB['id'],
        'username' => 'admin',
        'email' => 'budi@tokobudi.id',
        'password_hash' => $passwordHash,
        'pin_code' => $pinHash,
        'full_name' => 'Budi Owner',
        'role' => 'admin',
        'token_version' => 3,
        'is_active' => 1,
    ]],
    [],
    [],
];
$loginRes = $authService->loginWithCredentials('admin', 'secret123', 'tokobudi', '127.0.0.1');
$decoded = \Firebase\JWT\JWT::decode($loginRes['token'], new \Firebase\JWT\Key($_ENV['JWT_SECRET'], 'HS256'));
assertTrue(($decoded->store_id ?? null) === $storeB['id'] && ($decoded->store_code ?? null) === 'tokobudi', 'JWT payload embeds store_id and store_code');
assertTrue((int) ($decoded->tv ?? 0) === 3, 'JWT payload embeds token_version for logout revocation');
assertTrue(($loginRes['store']['id'] ?? null) === $storeB['id'], 'Auth response returns active store profile');

// Verify validateToken restores TenantContext + User for Toko B
$pdo->queuedResults = [
    [$storeB],
    [[
        'id' => 'user-b-1',
        'store_id' => $storeB['id'],
        'username' => 'admin',
        'full_name' => 'Budi Owner',
        'role' => 'admin',
        'token_version' => 3,
        'is_active' => 1,
    ]],
];
$validatedUser = $authService->validateToken($loginRes['token']);
assertTrue(($validatedUser['store_id'] ?? null) === $storeB['id'] && TenantContext::getStoreId() === $storeB['id'], 'validateToken restores Store B TenantContext from signed JWT');

// Verify Email login inside an explicitly selected store_code
// Queue: assertNotRateLimited -> findActiveStoreByCode -> findByUsername (miss) -> findByEmployeeId (miss) -> findByEmail (hit) -> clearAttempts -> findOpenByUser
$pdo->queuedResults = [
    [],
    [$storeB],
    [],
    [],
    [[
        'id' => 'user-b-1',
        'store_id' => $storeB['id'],
        'username' => 'admin',
        'email' => 'budi@tokobudi.id',
        'password_hash' => $passwordHash,
        'pin_code' => $pinHash,
        'full_name' => 'Budi Owner',
        'role' => 'admin',
        'token_version' => 3,
        'is_active' => 1,
    ]],
    [],
    [],
];
$emailInStoreRes = $authService->loginWithCredentials('budi@tokobudi.id', 'secret123', 'tokobudi', '127.0.0.1');
assertTrue(($emailInStoreRes['user']['id'] ?? null) === 'user-b-1' && ($emailInStoreRes['store']['store_code'] ?? null) === 'tokobudi', 'Email + password login works when store_code is explicitly set');

// Verify PIN login enforces store_code scoping
$pdo->queuedResults = [
    [],
    [$storeB],
    [[
        'id' => 'user-b-cashier',
        'store_id' => $storeB['id'],
        'username' => 'kasir1',
        'pin_code' => $pinHash,
        'full_name' => 'Kasir Budi',
        'role' => 'cashier',
        'token_version' => 1,
        'is_active' => 1,
    ]],
    [],
    [],
];
$pinRes = $authService->loginWithPin('1234', 'tokobudi', '127.0.0.1');
assertTrue(($pinRes['user']['id'] ?? null) === 'user-b-cashier' && ($pinRes['store']['store_code'] ?? null) === 'tokobudi', 'PIN login authenticates kasir only inside specified store_code');

// Verify Rate Limiter Lock when locked_until is active
$pdo->queuedResults = [
    [['attempts' => 5, 'locked_until' => date('Y-m-d H:i:s', time() + 600)]],
];
$rateLimited = false;
try {
    $authService->loginWithPin('9999', 'tokobudi', '127.0.0.1');
} catch (\Exception $e) {
    $rateLimited = str_contains($e->getMessage(), 'Terlalu banyak percobaan');
}
assertTrue($rateLimited, 'Rate limiter blocks login after 5 failed attempts in 15 minutes');

// 6. PurchaseInvoiceService AES-256-GCM Secret Encryption
$purchaseService = new PurchaseInvoiceService($pdo);
$refl = new ReflectionClass($purchaseService);
$encMethod = $refl->getMethod('encryptSettingValue');
$encMethod->setAccessible(true);
$decMethod = $refl->getMethod('decryptSettingValue');
$decMethod->setAccessible(true);

$plainApiKey = 'AIzaSyFakeSecretKeyForTestingOnly123';
$cipher = $encMethod->invoke($purchaseService, $plainApiKey);
$decrypted = $decMethod->invoke($purchaseService, $cipher);
assertTrue(str_starts_with($cipher, 'enc:v1:'), 'encryptSettingValue produces enc:v1: AES-256-GCM ciphertext');
assertTrue($decrypted === $plainApiKey, 'decryptSettingValue recovers exact Gemini API key');

$_ENV['APP_ENCRYPTION_KEY'] = 'different-key-must-not-decrypt';
$wrongKeyDecrypted = $decMethod->invoke($purchaseService, $cipher);
assertTrue($wrongKeyDecrypted === '', 'decryptSettingValue fails closed (returns empty string) when APP_ENCRYPTION_KEY differs');

TenantContext::reset();
echo "\nSUMMARY: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
