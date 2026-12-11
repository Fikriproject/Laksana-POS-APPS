<?php
/**
 * Master Database Migration Script for Laksana POS
 * Supports both MySQL and PostgreSQL (Supabase, Railway, Neon, VPS, cPanel, Localhost)
 *
 * Usage:
 *   php migrate.php           -> Run all migrations safely (create missing tables & columns)
 *   php migrate.php --seed    -> Migrate and seed sample data
 *   php migrate.php --fresh   -> Drop all tables and re-migrate (requires confirmation or --force)
 *   php migrate.php --status  -> Show database connection and table status
 */

declare(strict_types=1);

// Locate autoload
$autoloadPaths = [
    __DIR__ . '/vendor/autoload.php',
    __DIR__ . '/../vendor/autoload.php',
    dirname(__DIR__, 2) . '/vendor/autoload.php'
];

$autoloadFound = false;
foreach ($autoloadPaths as $path) {
    if (file_exists($path)) {
        require_once $path;
        $autoloadFound = true;
        break;
    }
}

if (!$autoloadFound) {
    echo "\033[31m[ERROR] vendor/autoload.php tidak ditemukan. Jalankan 'composer install' terlebih dahulu.\033[0m\n";
    exit(1);
}

use Dotenv\Dotenv;
use App\Config\Database;

// Load environment variables safely from multiple possible locations
$envDirs = [__DIR__, dirname(__DIR__), dirname(__DIR__, 2)];
foreach ($envDirs as $dir) {
    if (file_exists($dir . '/.env')) {
        $dotenv = Dotenv::createImmutable($dir);
        $dotenv->safeLoad();
        break;
    }
}

// Colors for terminal output
class CliColor {
    public static function green(string $text): string { return "\033[32m{$text}\033[0m"; }
    public static function red(string $text): string { return "\033[31m{$text}\033[0m"; }
    public static function yellow(string $text): string { return "\033[33m{$text}\033[0m"; }
    public static function cyan(string $text): string { return "\033[36m{$text}\033[0m"; }
    public static function bold(string $text): string { return "\033[1m{$text}\033[0m"; }
}

// Parse arguments
$options = getopt('hfs', ['help', 'fresh', 'force', 'seed', 'status', 'import-products']);
$isHelp = isset($options['h']) || isset($options['help']);
$isFresh = isset($options['f']) || isset($options['fresh']);
$isForce = isset($options['force']);
$isSeed = isset($options['s']) || isset($options['seed']);
$isStatus = isset($options['status']);
$isImportProducts = isset($options['import-products']);

if ($isHelp) {
    echo "\n" . CliColor::bold("LAKSANA POS - DATABASE MIGRATION TOOL") . "\n";
    echo "========================================================\n";
    echo "Perintah untuk migrasi database satu langkah:\n\n";
    echo "  php migrate.php                    Migrasi aman (buat tabel & kolom baru tanpa hapus data)\n";
    echo "  php migrate.php --seed             Migrasi lengkap dan isi data sampel\n";
    echo "  php migrate.php --fresh            Reset total: hapus semua tabel dan migrasi ulang\n";
    echo "  php migrate.php --status           Cek status koneksi dan daftar tabel\n";
    echo "  php migrate.php --import-products  Import data produk terbaru dari database/products_data.json\n";
    echo "  php migrate.php --help             Tampilkan bantuan ini\n\n";
    exit(0);
}

echo "\n" . CliColor::cyan(CliColor::bold("========================================================")) . "\n";
echo CliColor::cyan(CliColor::bold("        LAKSANA POS - FULL DATABASE MIGRATION          ")) . "\n";
echo CliColor::cyan(CliColor::bold("========================================================")) . "\n";

// 1. Establish Database Connection
try {
    $dbConfig = new Database();
    $db = $dbConfig->getConnection();
    $driver = $dbConfig->getDriver();
    $dbName = $dbConfig->getDbName();
    $host = $dbConfig->getHost();

    echo " " . CliColor::green("✓") . " Terhubung ke Database: " . CliColor::bold($dbName) . " di " . CliColor::bold($host) . "\n";
    echo " " . CliColor::green("✓") . " Driver Database     : " . CliColor::bold(strtoupper($driver)) . "\n";
    echo "--------------------------------------------------------\n\n";
} catch (\Exception $e) {
    echo " " . CliColor::red("✗") . " Gagal terhubung ke database!\n";
    echo "   Detail: " . $e->getMessage() . "\n\n";
    echo "   Pastikan file .env sudah berisi kredensial yang benar:\n";
    echo "   - DB_CONNECTION=mysql (atau pgsql)\n";
    echo "   - DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD\n";
    echo "   - atau DATABASE_URL=postgresql://user:pass@host:port/dbname\n\n";
    exit(1);
}

// Helper functions for checking tables and columns
function tableExists(PDO $db, string $driver, string $tableName): bool {
    if ($driver === 'pgsql') {
        $stmt = $db->prepare("SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = :name");
    } else {
        $stmt = $db->prepare("SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = :name");
    }
    $stmt->execute(['name' => $tableName]);
    return (bool) $stmt->fetchColumn();
}

function columnExists(PDO $db, string $driver, string $tableName, string $columnName): bool {
    if ($driver === 'pgsql') {
        $stmt = $db->prepare("SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = :tbl AND column_name = :col");
    } else {
        $stmt = $db->prepare("SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = :tbl AND column_name = :col");
    }
    $stmt->execute(['tbl' => $tableName, 'col' => $columnName]);
    return (bool) $stmt->fetchColumn();
}

function indexExists(PDO $db, string $driver, string $tableName, string $indexName): bool {
    if ($driver === 'pgsql') {
        $stmt = $db->prepare("SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = :tbl AND indexname = :idx");
        $stmt->execute(['tbl' => $tableName, 'idx' => $indexName]);
        return (bool) $stmt->fetchColumn();
    } else {
        $stmt = $db->prepare("SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = :tbl AND index_name = :idx");
        $stmt->execute(['tbl' => $tableName, 'idx' => $indexName]);
        return (bool) $stmt->fetchColumn();
    }
}

// 2. Status Mode
$tableNames = [
    'stores', 'users', 'store_memberships', 'login_attempts', 'store_usage',
    'categories', 'products', 'product_units', 'customers', 'suppliers',
    'shifts', 'orders', 'order_items', 'inventory_logs', 'expenses', 'stock_reports',
    'supplier_product_mappings', 'purchase_invoices', 'purchase_invoice_items', 'app_settings'
];

if ($isStatus) {
    echo CliColor::bold("STATUS TABEL DATABASE:") . "\n";
    foreach ($tableNames as $tbl) {
        $exists = tableExists($db, $driver, $tbl);
        if ($exists) {
            $count = $db->query("SELECT COUNT(*) FROM {$tbl}")->fetchColumn();
            echo " - " . str_pad($tbl, 18) . ": " . CliColor::green("ADA") . " ({$count} baris data)\n";
        } else {
            echo " - " . str_pad($tbl, 18) . ": " . CliColor::yellow("BELUM ADA") . "\n";
        }
    }
    echo "\n";
    exit(0);
}

// 3. Fresh Migration (Drop all tables)
if ($isFresh) {
    if (!$isForce) {
        echo CliColor::yellow("PERINGATAN: Perintah --fresh akan MENGHAPUS SEMUA DATA tabel POS!\n");
        echo "Ketik 'yes' untuk melanjutkan: ";
        $confirm = trim((string) fgets(STDIN));
        if (strtolower($confirm) !== 'yes') {
            echo "Dibatalkan.\n";
            exit(0);
        }
    }

    echo CliColor::yellow("Membersihkan tabel yang ada...") . "\n";
    $reverseTables = array_reverse($tableNames);

    if ($driver === 'pgsql') {
        foreach ($reverseTables as $tbl) {
            $db->exec("DROP TABLE IF EXISTS {$tbl} CASCADE");
            echo " - Dropped table: {$tbl}\n";
        }
    } else {
        $db->exec("SET FOREIGN_KEY_CHECKS = 0");
        foreach ($reverseTables as $tbl) {
            $db->exec("DROP TABLE IF EXISTS {$tbl}");
            echo " - Dropped table: {$tbl}\n";
        }
        $db->exec("SET FOREIGN_KEY_CHECKS = 1");
    }
    echo CliColor::green("✓ Semua tabel berhasil dibersihkan.") . "\n\n";
}

// 4. Table Definitions
$isPg = ($driver === 'pgsql');

if (!$isPg) {
    try {
        $db->exec("SET FOREIGN_KEY_CHECKS = 0;");
    } catch (\Exception $e) {}
}

$prodCollation = 'utf8mb4_unicode_ci';
$userCollation = 'utf8mb4_unicode_ci';
if (!$isPg && tableExists($db, $driver, 'products')) {
    try {
        $c = $db->query("SELECT COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'id'")->fetch(PDO::FETCH_ASSOC);
        if (!empty($c['COLLATION_NAME'])) $prodCollation = $c['COLLATION_NAME'];
    } catch (\Exception $e) {}
}
if (!$isPg && tableExists($db, $driver, 'users')) {
    try {
        $c = $db->query("SELECT COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'id'")->fetch(PDO::FETCH_ASSOC);
        if (!empty($c['COLLATION_NAME'])) $userCollation = $c['COLLATION_NAME'];
    } catch (\Exception $e) {}
}
if (!preg_match('/^[a-zA-Z0-9_]+$/', $userCollation)) {
    $userCollation = 'utf8mb4_unicode_ci';
}

$tableDefinitions = [
    'stores' => $isPg ? "
        CREATE TABLE IF NOT EXISTS stores (
            id CHAR(36) PRIMARY KEY,
            store_code VARCHAR(50) UNIQUE NOT NULL,
            name VARCHAR(150) NOT NULL,
            address TEXT,
            phone VARCHAR(30),
            receipt_header TEXT,
            receipt_footer TEXT,
            plan VARCHAR(30) NOT NULL DEFAULT 'pro',
            status VARCHAR(20) NOT NULL DEFAULT 'active',
            trial_ends_at TIMESTAMP NULL,
            max_ai_scans_monthly INT NOT NULL DEFAULT 100,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS stores (
            id CHAR(36) PRIMARY KEY,
            store_code VARCHAR(50) UNIQUE NOT NULL,
            name VARCHAR(150) NOT NULL,
            address TEXT,
            phone VARCHAR(30),
            receipt_header TEXT,
            receipt_footer TEXT,
            plan VARCHAR(30) NOT NULL DEFAULT 'pro',
            status VARCHAR(20) NOT NULL DEFAULT 'active',
            trial_ends_at DATETIME NULL,
            max_ai_scans_monthly INT NOT NULL DEFAULT 100,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE={$userCollation};
    ",

    'store_memberships' => $isPg ? "
        CREATE TABLE IF NOT EXISTS store_memberships (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            store_id CHAR(36) NOT NULL,
            role VARCHAR(20) NOT NULL DEFAULT 'admin',
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (user_id, store_id)
        );
    " : "
        CREATE TABLE IF NOT EXISTS store_memberships (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            store_id CHAR(36) NOT NULL,
            role VARCHAR(20) NOT NULL DEFAULT 'admin',
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY idx_uniq_sm_user_store (user_id, store_id),
            INDEX idx_sm_user (user_id),
            INDEX idx_sm_store (store_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE={$userCollation};
    ",

    'login_attempts' => $isPg ? "
        CREATE TABLE IF NOT EXISTS login_attempts (
            id CHAR(36) PRIMARY KEY,
            attempt_key VARCHAR(150) UNIQUE NOT NULL,
            attempts INT NOT NULL DEFAULT 0,
            locked_until TIMESTAMP NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS login_attempts (
            id CHAR(36) PRIMARY KEY,
            attempt_key VARCHAR(150) UNIQUE NOT NULL,
            attempts INT NOT NULL DEFAULT 0,
            locked_until DATETIME NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE={$userCollation};
    ",

    'store_usage' => $isPg ? "
        CREATE TABLE IF NOT EXISTS store_usage (
            id CHAR(36) PRIMARY KEY,
            store_id CHAR(36) NOT NULL,
            usage_month CHAR(7) NOT NULL,
            ai_scans_used INT NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (store_id, usage_month)
        );
    " : "
        CREATE TABLE IF NOT EXISTS store_usage (
            id CHAR(36) PRIMARY KEY,
            store_id CHAR(36) NOT NULL,
            usage_month CHAR(7) NOT NULL,
            ai_scans_used INT NOT NULL DEFAULT 0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY idx_uniq_su_store_month (store_id, usage_month)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE={$userCollation};
    ",

    'users' => $isPg ? "
        CREATE TABLE IF NOT EXISTS users (
            id CHAR(36) PRIMARY KEY,
            username VARCHAR(50) UNIQUE NOT NULL,
            employee_id VARCHAR(20) UNIQUE NOT NULL,
            password_hash VARCHAR(255) NOT NULL,
            pin_code VARCHAR(10),
            full_name VARCHAR(100) NOT NULL,
            email VARCHAR(100),
            role VARCHAR(20) NOT NULL DEFAULT 'cashier',
            avatar_url VARCHAR(500),
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS users (
            id CHAR(36) PRIMARY KEY,
            username VARCHAR(50) UNIQUE NOT NULL,
            employee_id VARCHAR(20) UNIQUE NOT NULL,
            password_hash VARCHAR(255) NOT NULL,
            pin_code VARCHAR(10),
            full_name VARCHAR(100) NOT NULL,
            email VARCHAR(100),
            role ENUM('admin', 'cashier', 'manager') NOT NULL DEFAULT 'cashier',
            avatar_url VARCHAR(500),
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'categories' => $isPg ? "
        CREATE TABLE IF NOT EXISTS categories (
            id SERIAL PRIMARY KEY,
            name VARCHAR(50) UNIQUE NOT NULL,
            icon VARCHAR(50),
            slug VARCHAR(50) UNIQUE NOT NULL,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS categories (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(50) UNIQUE NOT NULL,
            icon VARCHAR(50),
            slug VARCHAR(50) UNIQUE NOT NULL,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'products' => $isPg ? "
        CREATE TABLE IF NOT EXISTS products (
            id CHAR(36) PRIMARY KEY,
            sku VARCHAR(50) UNIQUE NOT NULL,
            name VARCHAR(100) NOT NULL,
            description TEXT,
            price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            purchase_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            stock_quantity INTEGER NOT NULL DEFAULT 0,
            low_stock_threshold INTEGER NOT NULL DEFAULT 10,
            category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
            image_url VARCHAR(500),
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS products (
            id CHAR(36) PRIMARY KEY,
            sku VARCHAR(50) UNIQUE NOT NULL,
            name VARCHAR(100) NOT NULL,
            description TEXT,
            price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            purchase_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            stock_quantity INTEGER NOT NULL DEFAULT 0,
            low_stock_threshold INTEGER NOT NULL DEFAULT 10,
            category_id INT,
            image_url VARCHAR(500),
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'customers' => $isPg ? "
        CREATE TABLE IF NOT EXISTS customers (
            id CHAR(36) PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            phone VARCHAR(20),
            email VARCHAR(100),
            loyalty_points INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS customers (
            id CHAR(36) PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            phone VARCHAR(20),
            email VARCHAR(100),
            loyalty_points INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'suppliers' => $isPg ? "
        CREATE TABLE IF NOT EXISTS suppliers (
            id CHAR(36) PRIMARY KEY,
            name VARCHAR(100) UNIQUE NOT NULL,
            contact_person VARCHAR(100),
            phone VARCHAR(20),
            email VARCHAR(100),
            address TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS suppliers (
            id CHAR(36) PRIMARY KEY,
            name VARCHAR(100) UNIQUE NOT NULL,
            contact_person VARCHAR(100),
            phone VARCHAR(20),
            email VARCHAR(100),
            address TEXT,
            is_active BOOLEAN DEFAULT TRUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'shifts' => $isPg ? "
        CREATE TABLE IF NOT EXISTS shifts (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            ended_at TIMESTAMP NULL,
            opening_cash DECIMAL(15, 2) DEFAULT 0,
            closing_cash DECIMAL(15, 2),
            status VARCHAR(20) DEFAULT 'open'
        );
    " : "
        CREATE TABLE IF NOT EXISTS shifts (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            ended_at TIMESTAMP NULL,
            opening_cash DECIMAL(15, 2) DEFAULT 0,
            closing_cash DECIMAL(15, 2),
            status ENUM('open', 'closed') DEFAULT 'open',
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'orders' => $isPg ? "
        CREATE TABLE IF NOT EXISTS orders (
            id CHAR(36) PRIMARY KEY,
            order_number VARCHAR(50) UNIQUE NOT NULL,
            user_id CHAR(36) NOT NULL REFERENCES users(id),
            customer_id CHAR(36) REFERENCES customers(id) ON DELETE SET NULL,
            shift_id CHAR(36) REFERENCES shifts(id) ON DELETE SET NULL,
            subtotal DECIMAL(15, 2) NOT NULL DEFAULT 0,
            tax_amount DECIMAL(15, 2) DEFAULT 0,
            discount_amount DECIMAL(15, 2) DEFAULT 0,
            total_amount DECIMAL(15, 2) NOT NULL DEFAULT 0,
            amount_paid DECIMAL(15, 2) NOT NULL DEFAULT 0,
            payment_method VARCHAR(50) NOT NULL DEFAULT 'cash',
            status VARCHAR(20) DEFAULT 'completed',
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS orders (
            id CHAR(36) PRIMARY KEY,
            order_number VARCHAR(50) UNIQUE NOT NULL,
            user_id CHAR(36) NOT NULL,
            customer_id CHAR(36),
            shift_id CHAR(36),
            subtotal DECIMAL(15, 2) NOT NULL DEFAULT 0,
            tax_amount DECIMAL(15, 2) DEFAULT 0,
            discount_amount DECIMAL(15, 2) DEFAULT 0,
            total_amount DECIMAL(15, 2) NOT NULL DEFAULT 0,
            amount_paid DECIMAL(15, 2) NOT NULL DEFAULT 0,
            payment_method VARCHAR(50) NOT NULL DEFAULT 'cash',
            status VARCHAR(20) DEFAULT 'completed',
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
            FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'order_items' => $isPg ? "
        CREATE TABLE IF NOT EXISTS order_items (
            id CHAR(36) PRIMARY KEY,
            order_id CHAR(36) NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
            product_id CHAR(36) NOT NULL REFERENCES products(id),
            product_name VARCHAR(100) NOT NULL,
            unit_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            purchase_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            quantity INTEGER NOT NULL DEFAULT 1,
            subtotal DECIMAL(15, 2) NOT NULL DEFAULT 0
        );
    " : "
        CREATE TABLE IF NOT EXISTS order_items (
            id CHAR(36) PRIMARY KEY,
            order_id CHAR(36) NOT NULL,
            product_id CHAR(36) NOT NULL,
            product_name VARCHAR(100) NOT NULL,
            unit_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            purchase_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            quantity INTEGER NOT NULL DEFAULT 1,
            subtotal DECIMAL(15, 2) NOT NULL DEFAULT 0,
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
            FOREIGN KEY (product_id) REFERENCES products(id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'inventory_logs' => $isPg ? "
        CREATE TABLE IF NOT EXISTS inventory_logs (
            id CHAR(36) PRIMARY KEY,
            product_id CHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            user_id CHAR(36) NOT NULL REFERENCES users(id),
            supplier_id CHAR(36) REFERENCES suppliers(id) ON DELETE SET NULL,
            type VARCHAR(50) NOT NULL,
            quantity_change INTEGER NOT NULL,
            quantity_after INTEGER NOT NULL,
            reference_number VARCHAR(50),
            notes TEXT,
            status VARCHAR(20) DEFAULT 'completed',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS inventory_logs (
            id CHAR(36) PRIMARY KEY,
            product_id CHAR(36) NOT NULL,
            user_id CHAR(36) NOT NULL,
            supplier_id CHAR(36),
            type VARCHAR(50) NOT NULL,
            quantity_change INTEGER NOT NULL,
            quantity_after INTEGER NOT NULL,
            reference_number VARCHAR(50),
            notes TEXT,
            status VARCHAR(20) DEFAULT 'completed',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'expenses' => $isPg ? "
        CREATE TABLE IF NOT EXISTS expenses (
            id SERIAL PRIMARY KEY,
            user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title VARCHAR(255),
            category VARCHAR(50) NOT NULL,
            amount DECIMAL(15, 2) NOT NULL DEFAULT 0,
            description TEXT,
            date DATE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS expenses (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            title VARCHAR(255),
            category VARCHAR(50) NOT NULL,
            amount DECIMAL(15, 2) NOT NULL DEFAULT 0,
            description TEXT,
            date DATE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'stock_reports' => $isPg ? "
        CREATE TABLE IF NOT EXISTS stock_reports (
            id CHAR(36) PRIMARY KEY,
            product_id CHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            user_id CHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            notes TEXT,
            status VARCHAR(20) DEFAULT 'pending',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS stock_reports (
            id CHAR(36) PRIMARY KEY,
            product_id CHAR(36) CHARACTER SET utf8mb4 COLLATE {$prodCollation} NOT NULL,
            user_id CHAR(36) CHARACTER SET utf8mb4 COLLATE {$userCollation} NOT NULL,
            notes TEXT,
            status VARCHAR(20) DEFAULT 'pending',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_sr_product (product_id),
            INDEX idx_sr_user (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    ",

    'product_units' => $isPg ? "
        CREATE TABLE IF NOT EXISTS product_units (
            id CHAR(36) PRIMARY KEY,
            product_id CHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            unit_name VARCHAR(50) NOT NULL,
            conversion_factor INT NOT NULL DEFAULT 1,
            price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            wholesale_price DECIMAL(15, 2) DEFAULT NULL,
            reseller_price DECIMAL(15, 2) DEFAULT NULL,
            barcode VARCHAR(100) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS product_units (
            id CHAR(36) PRIMARY KEY,
            product_id CHAR(36) NOT NULL,
            unit_name VARCHAR(50) NOT NULL,
            conversion_factor INT NOT NULL DEFAULT 1,
            price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            wholesale_price DECIMAL(15, 2) DEFAULT NULL,
            reseller_price DECIMAL(15, 2) DEFAULT NULL,
            barcode VARCHAR(100) DEFAULT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_pu_product (product_id),
            INDEX idx_pu_barcode (barcode)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'supplier_product_mappings' => $isPg ? "
        CREATE TABLE IF NOT EXISTS supplier_product_mappings (
            id CHAR(36) PRIMARY KEY,
            supplier_id CHAR(36) NULL,
            supplier_name_normalized VARCHAR(150) NOT NULL DEFAULT '',
            raw_item_name VARCHAR(255) NOT NULL,
            normalized_item_name VARCHAR(255) NOT NULL,
            product_id CHAR(36) NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            invoice_unit VARCHAR(50) NOT NULL DEFAULT 'pcs',
            conversion_factor INT NOT NULL DEFAULT 1,
            last_unit_price DECIMAL(15, 2) DEFAULT NULL,
            usage_count INT NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS supplier_product_mappings (
            id CHAR(36) PRIMARY KEY,
            supplier_id CHAR(36) NULL,
            supplier_name_normalized VARCHAR(150) NOT NULL DEFAULT '',
            raw_item_name VARCHAR(255) NOT NULL,
            normalized_item_name VARCHAR(255) NOT NULL,
            product_id CHAR(36) CHARACTER SET utf8mb4 COLLATE {$prodCollation} NOT NULL,
            invoice_unit VARCHAR(50) NOT NULL DEFAULT 'pcs',
            conversion_factor INT NOT NULL DEFAULT 1,
            last_unit_price DECIMAL(15, 2) DEFAULT NULL,
            usage_count INT NOT NULL DEFAULT 1,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_spm_lookup (supplier_name_normalized, normalized_item_name),
            INDEX idx_spm_norm_item (normalized_item_name),
            INDEX idx_spm_product (product_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'purchase_invoices' => $isPg ? "
        CREATE TABLE IF NOT EXISTS purchase_invoices (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) NOT NULL,
            supplier_id CHAR(36) NULL,
            supplier_name VARCHAR(150) NOT NULL DEFAULT '',
            doc_number VARCHAR(100) NULL,
            doc_date DATE NULL,
            is_paid BOOLEAN DEFAULT TRUE,
            nett_total DECIMAL(15, 2) NOT NULL DEFAULT 0,
            calculated_total DECIMAL(15, 2) NOT NULL DEFAULT 0,
            update_cost_price BOOLEAN DEFAULT TRUE,
            record_expense BOOLEAN DEFAULT FALSE,
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS purchase_invoices (
            id CHAR(36) PRIMARY KEY,
            user_id CHAR(36) CHARACTER SET utf8mb4 COLLATE {$userCollation} NOT NULL,
            supplier_id CHAR(36) NULL,
            supplier_name VARCHAR(150) NOT NULL DEFAULT '',
            doc_number VARCHAR(100) NULL,
            doc_date DATE NULL,
            is_paid BOOLEAN DEFAULT TRUE,
            nett_total DECIMAL(15, 2) NOT NULL DEFAULT 0,
            calculated_total DECIMAL(15, 2) NOT NULL DEFAULT 0,
            update_cost_price BOOLEAN DEFAULT TRUE,
            record_expense BOOLEAN DEFAULT FALSE,
            notes TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_pi_doc (doc_number, supplier_name),
            INDEX idx_pi_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'purchase_invoice_items' => $isPg ? "
        CREATE TABLE IF NOT EXISTS purchase_invoice_items (
            id CHAR(36) PRIMARY KEY,
            invoice_id CHAR(36) NOT NULL REFERENCES purchase_invoices(id) ON DELETE CASCADE,
            product_id CHAR(36) NOT NULL REFERENCES products(id),
            raw_item_name VARCHAR(255) NOT NULL,
            qty INT NOT NULL DEFAULT 1,
            invoice_unit VARCHAR(50) NOT NULL DEFAULT 'pcs',
            conversion_factor INT NOT NULL DEFAULT 1,
            stock_qty_added INT NOT NULL DEFAULT 1,
            invoice_unit_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            cost_per_base_unit DECIMAL(15, 2) NOT NULL DEFAULT 0,
            subtotal DECIMAL(15, 2) NOT NULL DEFAULT 0,
            match_source VARCHAR(30) DEFAULT 'manual',
            confidence DECIMAL(5, 4) DEFAULT 1.0000,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    " : "
        CREATE TABLE IF NOT EXISTS purchase_invoice_items (
            id CHAR(36) PRIMARY KEY,
            invoice_id CHAR(36) NOT NULL,
            product_id CHAR(36) CHARACTER SET utf8mb4 COLLATE {$prodCollation} NOT NULL,
            raw_item_name VARCHAR(255) NOT NULL,
            qty INT NOT NULL DEFAULT 1,
            invoice_unit VARCHAR(50) NOT NULL DEFAULT 'pcs',
            conversion_factor INT NOT NULL DEFAULT 1,
            stock_qty_added INT NOT NULL DEFAULT 1,
            invoice_unit_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
            cost_per_base_unit DECIMAL(15, 2) NOT NULL DEFAULT 0,
            subtotal DECIMAL(15, 2) NOT NULL DEFAULT 0,
            match_source VARCHAR(30) DEFAULT 'manual',
            confidence DECIMAL(5, 4) DEFAULT 1.0000,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_pii_invoice (invoice_id),
            INDEX idx_pii_product (product_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ",

    'app_settings' => $isPg ? "
        CREATE TABLE IF NOT EXISTS app_settings (
            store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
            setting_key VARCHAR(100) NOT NULL,
            setting_value TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (store_id, setting_key)
        );
    " : "
        CREATE TABLE IF NOT EXISTS app_settings (
            store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
            setting_key VARCHAR(100) NOT NULL,
            setting_value TEXT,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (store_id, setting_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    "
];

// 5. Execute Table Creation
echo CliColor::bold("LANGKAH 1: MEMERIKSA & MEMBUAT TABEL") . "\n";
foreach ($tableDefinitions as $tableName => $sql) {
    $existsBefore = tableExists($db, $driver, $tableName);
    try {
        $db->exec($sql);
        if (!$existsBefore) {
            echo " [✓] Tabel " . CliColor::green(str_pad($tableName, 16)) . " : " . CliColor::green("BERHASIL DIBUAT") . "\n";
        } else {
            echo " [•] Tabel " . str_pad($tableName, 16) . " : " . CliColor::cyan("SUDAH ADA") . "\n";
        }
    } catch (\Exception $e) {
        if ($tableName === 'stock_reports' && !$isPg) {
            $fallbackSql = "CREATE TABLE IF NOT EXISTS stock_reports (
                id CHAR(36) PRIMARY KEY,
                product_id CHAR(36) NOT NULL,
                user_id CHAR(36) NOT NULL,
                notes TEXT,
                status VARCHAR(20) DEFAULT 'pending',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_stock_reports_product (product_id),
                INDEX idx_stock_reports_user (user_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;";
            $db->exec($fallbackSql);
            echo " [✓] Tabel " . CliColor::green(str_pad($tableName, 16)) . " : " . CliColor::green("BERHASIL DIBUAT (Compatibility Mode)") . "\n";
        } else {
            throw $e;
        }
    }
}
echo "\n";

// 6. Ensure Missing Columns on Existing Tables
echo CliColor::bold("LANGKAH 2: MEMERIKSA & MENYESUAIKAN KOLOM TABEL") . "\n";

$columnPatches = [
    [
        'table' => 'products',
        'column' => 'purchase_price',
        'type' => 'DECIMAL(15, 2) NOT NULL DEFAULT 0',
        'after' => 'price'
    ],
    [
        'table' => 'products',
        'column' => 'wholesale_price',
        'type' => 'DECIMAL(15, 2) DEFAULT NULL',
        'after' => 'purchase_price'
    ],
    [
        'table' => 'products',
        'column' => 'wholesale_min_qty',
        'type' => 'INT DEFAULT 12',
        'after' => 'wholesale_price'
    ],
    [
        'table' => 'products',
        'column' => 'reseller_price',
        'type' => 'DECIMAL(15, 2) DEFAULT NULL',
        'after' => 'wholesale_min_qty'
    ],
    [
        'table' => 'products',
        'column' => 'base_unit',
        'type' => "VARCHAR(20) NOT NULL DEFAULT 'pcs'",
        'after' => 'reseller_price'
    ],
    [
        'table' => 'order_items',
        'column' => 'purchase_price',
        'type' => 'DECIMAL(15, 2) NOT NULL DEFAULT 0',
        'after' => 'unit_price'
    ],
    [
        'table' => 'order_items',
        'column' => 'unit_name',
        'type' => "VARCHAR(50) NOT NULL DEFAULT 'pcs'",
        'after' => 'product_name'
    ],
    [
        'table' => 'order_items',
        'column' => 'conversion_factor',
        'type' => 'INT NOT NULL DEFAULT 1',
        'after' => 'unit_name'
    ],
    [
        'table' => 'order_items',
        'column' => 'price_tier',
        'type' => "VARCHAR(20) NOT NULL DEFAULT 'retail'",
        'after' => 'conversion_factor'
    ],
    [
        'table' => 'orders',
        'column' => 'amount_paid',
        'type' => 'DECIMAL(15, 2) NOT NULL DEFAULT 0',
        'after' => 'total_amount'
    ],
    [
        'table' => 'expenses',
        'column' => 'title',
        'type' => 'VARCHAR(255)',
        'after' => 'user_id'
    ],
    [
        'table' => 'expenses',
        'column' => 'date',
        'type' => 'DATE',
        'after' => 'description'
    ],
    [
        'table' => 'users',
        'column' => 'pin_code',
        'type' => 'VARCHAR(10)',
        'after' => 'password_hash'
    ],
    [
        'table' => 'users',
        'column' => 'avatar_url',
        'type' => 'VARCHAR(500)',
        'after' => 'role'
    ],
    [
        'table' => 'users',
        'column' => 'token_version',
        'type' => 'INT NOT NULL DEFAULT 1',
        'after' => 'is_active'
    ],
    [
        'table' => 'categories',
        'column' => 'settlement_group',
        'type' => "VARCHAR(20) NOT NULL DEFAULT 'utama'",
        'after' => 'slug'
    ],
    [
        'table' => 'order_items',
        'column' => 'settlement_group',
        'type' => 'VARCHAR(20) DEFAULT NULL',
        'after' => 'subtotal'
    ],
    [
        'table' => 'expenses',
        'column' => 'cash_source',
        'type' => "VARCHAR(20) NOT NULL DEFAULT 'utama'",
        'after' => 'amount'
    ]
];

$defaultStoreId = '00000000-0000-4000-8000-000000000001';
$tenantTables = [
    'users', 'categories', 'products', 'product_units', 'customers', 'suppliers',
    'shifts', 'orders', 'order_items', 'inventory_logs', 'expenses', 'stock_reports',
    'supplier_product_mappings', 'purchase_invoices', 'purchase_invoice_items', 'app_settings'
];
foreach ($tenantTables as $tTbl) {
    $columnPatches[] = [
        'table' => $tTbl,
        'column' => 'store_id',
        'type' => "CHAR(36) NOT NULL DEFAULT '{$defaultStoreId}'",
        'after' => ($tTbl === 'app_settings' ? null : 'id')
    ];
}

foreach ($columnPatches as $patch) {
    $tbl = $patch['table'];
    $col = $patch['column'];
    $type = $patch['type'];
    $after = $patch['after'] ?? null;

    if (!tableExists($db, $driver, $tbl)) {
        continue;
    }

    if (!columnExists($db, $driver, $tbl, $col)) {
        if ($isPg) {
            $alterSql = "ALTER TABLE {$tbl} ADD COLUMN {$col} {$type}";
        } else {
            $afterClause = $after ? " AFTER {$after}" : "";
            $alterSql = "ALTER TABLE {$tbl} ADD COLUMN {$col} {$type}{$afterClause}";
        }
        $db->exec($alterSql);
        echo " [✓] Tambah kolom {$tbl}.{$col} : " . CliColor::green("BERHASIL DITAMBAHKAN") . "\n";
    } else {
        echo " [•] Kolom {$tbl}.{$col} : " . CliColor::cyan("OK (Sudah ada)") . "\n";
    }
}
echo "\n";

// Seed / pastikan Toko Default ('laksana1') ada & backfill store_id NULL/kosong ke Toko Default
echo CliColor::bold("LANGKAH 2B: MULTI-TENANT STORE SEEDING & PENYESUAIAN UNIQUE KEY") . "\n";
try {
    if ($isPg) {
        $stmtStore = $db->prepare("INSERT INTO stores (id, store_code, name, address, phone, receipt_footer, plan, status, max_ai_scans_monthly) VALUES (:id, 'laksana1', 'Kasir Laksana', 'Toko Utama', '-', 'Terima kasih atas kunjungan Anda', 'pro', 'active', 500) ON CONFLICT (id) DO NOTHING");
    } else {
        $stmtStore = $db->prepare("INSERT IGNORE INTO stores (id, store_code, name, address, phone, receipt_footer, plan, status, max_ai_scans_monthly) VALUES (:id, 'laksana1', 'Kasir Laksana', 'Toko Utama', '-', 'Terima kasih atas kunjungan Anda', 'pro', 'active', 500)");
    }
    $stmtStore->execute(['id' => $defaultStoreId]);
    echo " [✓] Toko default (laksana1) dipastikan tersedia.\n";
} catch (\Exception $e) {
    echo " [•] Info toko default: " . $e->getMessage() . "\n";
}

foreach ($tenantTables as $tTbl) {
    if (!tableExists($db, $driver, $tTbl) || !columnExists($db, $driver, $tTbl, 'store_id')) {
        continue;
    }
    try {
        $db->exec("UPDATE {$tTbl} SET store_id = '{$defaultStoreId}' WHERE store_id IS NULL OR store_id = ''");
    } catch (\Exception $e) {
        // Skip silently
    }
}

// Samakan collation tabel SaaS & kolom store_id dengan users.id agar JOIN tidak error 1267
if (!$isPg) {
    foreach (['stores', 'store_memberships', 'login_attempts', 'store_usage'] as $saasTbl) {
        if (!tableExists($db, $driver, $saasTbl)) continue;
        try {
            $colInfo = $db->query("SELECT TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '{$saasTbl}'")->fetch(PDO::FETCH_ASSOC);
            if (!empty($colInfo['TABLE_COLLATION']) && $colInfo['TABLE_COLLATION'] !== $userCollation) {
                $db->exec("ALTER TABLE {$saasTbl} CONVERT TO CHARACTER SET utf8mb4 COLLATE {$userCollation}");
                echo " [✓] Selaraskan collation tabel {$saasTbl} -> {$userCollation}\n";
            }
        } catch (\Exception $e) {}
    }
    foreach ($tenantTables as $tTbl) {
        if (!tableExists($db, $driver, $tTbl) || !columnExists($db, $driver, $tTbl, 'store_id')) continue;
        try {
            $c = $db->query("SELECT COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '{$tTbl}' AND COLUMN_NAME = 'store_id'")->fetch(PDO::FETCH_ASSOC);
            if (!empty($c['COLLATION_NAME']) && $c['COLLATION_NAME'] !== $userCollation) {
                $db->exec("ALTER TABLE {$tTbl} MODIFY COLUMN store_id CHAR(36) CHARACTER SET utf8mb4 COLLATE {$userCollation} NOT NULL DEFAULT '{$defaultStoreId}'");
                echo " [✓] Selaraskan collation {$tTbl}.store_id -> {$userCollation}\n";
            }
        } catch (\Exception $e) {}
    }
}

// Upgrade global UNIQUE constraints to composite UNIQUE(store_id, column)
$uniqueUpgrades = [
    ['table' => 'users', 'col' => 'username', 'idx' => 'idx_uniq_users_store_username'],
    ['table' => 'users', 'col' => 'employee_id', 'idx' => 'idx_uniq_users_store_employee'],
    ['table' => 'categories', 'col' => 'name', 'idx' => 'idx_uniq_cat_store_name'],
    ['table' => 'categories', 'col' => 'slug', 'idx' => 'idx_uniq_cat_store_slug'],
    ['table' => 'products', 'col' => 'sku', 'idx' => 'idx_uniq_prod_store_sku'],
    ['table' => 'suppliers', 'col' => 'name', 'idx' => 'idx_uniq_sup_store_name'],
    ['table' => 'orders', 'col' => 'order_number', 'idx' => 'idx_uniq_ord_store_number'],
];

foreach ($uniqueUpgrades as $uu) {
    $tbl = $uu['table'];
    $col = $uu['col'];
    $newIdx = $uu['idx'];
    if (!tableExists($db, $driver, $tbl) || !columnExists($db, $driver, $tbl, 'store_id')) continue;

    try {
        if ($isPg) {
            $stmtPg = $db->prepare("SELECT conname FROM pg_constraint WHERE conrelid = :tbl::regclass AND contype = 'u'");
            $stmtPg->execute(['tbl' => $tbl]);
            foreach ($stmtPg->fetchAll(PDO::FETCH_COLUMN) ?: [] as $conName) {
                $stmtDef = $db->prepare("SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = :c");
                $stmtDef->execute(['c' => $conName]);
                $def = (string) $stmtDef->fetchColumn();
                if (preg_match('/UNIQUE\s*\(\s*' . preg_quote($col, '/') . '\s*\)/i', $def)) {
                    $db->exec("ALTER TABLE {$tbl} DROP CONSTRAINT IF EXISTS {$conName}");
                }
            }
            if (!indexExists($db, $driver, $tbl, $newIdx)) {
                $db->exec("CREATE UNIQUE INDEX {$newIdx} ON {$tbl}(store_id, {$col})");
            }
        } else {
            // Find any single-column UNIQUE index on $col
            $stmtMy = $db->prepare(
                "SELECT INDEX_NAME, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
                 FROM information_schema.statistics
                 WHERE table_schema = DATABASE() AND table_name = :tbl AND non_unique = 0 AND index_name != 'PRIMARY'
                 GROUP BY INDEX_NAME"
            );
            $stmtMy->execute(['tbl' => $tbl]);
            foreach ($stmtMy->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                if (strtolower(trim((string) $row['cols'])) === strtolower($col) && $row['INDEX_NAME'] !== $newIdx) {
                    $db->exec("ALTER TABLE {$tbl} DROP INDEX `{$row['INDEX_NAME']}`");
                }
            }
            if (!indexExists($db, $driver, $tbl, $newIdx)) {
                $db->exec("ALTER TABLE {$tbl} ADD UNIQUE INDEX {$newIdx} (store_id, {$col})");
            }
        }
        echo " [✓] Unique key {$tbl}(store_id, {$col}) : " . CliColor::green("OK") . "\n";
    } catch (\Exception $e) {
        echo " [•] Unique key {$tbl}.{$col}: " . CliColor::yellow($e->getMessage()) . "\n";
    }
}

// Upgrade app_settings Primary Key -> (store_id, setting_key)
if (tableExists($db, $driver, 'app_settings') && columnExists($db, $driver, 'app_settings', 'store_id')) {
    try {
        if (!$isPg) {
            $stmtPk = $db->query("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'app_settings' AND index_name = 'PRIMARY'");
            $pkCols = strtolower((string) $stmtPk->fetchColumn());
            if ($pkCols === 'setting_key') {
                $db->exec("ALTER TABLE app_settings DROP PRIMARY KEY, ADD PRIMARY KEY (store_id, setting_key)");
                echo " [✓] Primary key app_settings (store_id, setting_key) : " . CliColor::green("OK") . "\n";
            }
        }
    } catch (\Exception $e) {
        // Ignore if already composite
    }
}
echo "\n";

// Pastikan tipe kolom expenses.category fleksibel VARCHAR(100), bukan ENUM kaku
if (tableExists($db, $driver, 'expenses')) {
    try {
        if ($isPg) {
            $db->exec("ALTER TABLE expenses ALTER COLUMN category TYPE VARCHAR(100)");
        } else {
            $db->exec("ALTER TABLE expenses MODIFY category VARCHAR(100) NOT NULL DEFAULT 'Lainnya'");
        }
        echo " [✓] Modifikasi kolom expenses.category -> VARCHAR(100) : " . CliColor::green("BERHASIL DISESUAIKAN") . "\n\n";
    } catch (\Exception $e) {
        // Abaikan jika sudah VARCHAR atau tidak ada izin
    }
}

// 7. Ensure Indexes Exist
echo CliColor::bold("LANGKAH 3: MEMERIKSA & MEMBUAT INDEKS") . "\n";

$indexes = [
    ['table' => 'products', 'name' => 'idx_products_category', 'column' => 'category_id'],
    ['table' => 'products', 'name' => 'idx_products_sku', 'column' => 'sku'],
    ['table' => 'products', 'name' => 'idx_products_active', 'column' => 'is_active'],
    ['table' => 'orders', 'name' => 'idx_orders_user', 'column' => 'user_id'],
    ['table' => 'orders', 'name' => 'idx_orders_date', 'column' => 'created_at'],
    ['table' => 'orders', 'name' => 'idx_orders_status', 'column' => 'status'],
    ['table' => 'orders', 'name' => 'idx_orders_shift', 'column' => 'shift_id'],
    ['table' => 'order_items', 'name' => 'idx_order_items_order', 'column' => 'order_id'],
    ['table' => 'order_items', 'name' => 'idx_order_items_product', 'column' => 'product_id'],
    ['table' => 'inventory_logs', 'name' => 'idx_inventory_logs_product', 'column' => 'product_id'],
    ['table' => 'inventory_logs', 'name' => 'idx_inventory_logs_date', 'column' => 'created_at'],
    ['table' => 'inventory_logs', 'name' => 'idx_inventory_logs_type', 'column' => 'type'],
    ['table' => 'shifts', 'name' => 'idx_shifts_user', 'column' => 'user_id'],
    ['table' => 'shifts', 'name' => 'idx_shifts_status', 'column' => 'status'],
    ['table' => 'expenses', 'name' => 'idx_expenses_date', 'column' => 'created_at'],
    ['table' => 'expenses', 'name' => 'idx_expenses_category', 'column' => 'category'],
    ['table' => 'stock_reports', 'name' => 'idx_stock_reports_status', 'column' => 'status'],
    ['table' => 'product_units', 'name' => 'idx_product_units_product', 'column' => 'product_id'],
    ['table' => 'product_units', 'name' => 'idx_product_units_barcode', 'column' => 'barcode'],
    ['table' => 'users', 'name' => 'idx_users_store', 'column' => 'store_id'],
    ['table' => 'categories', 'name' => 'idx_categories_store', 'column' => 'store_id'],
    ['table' => 'products', 'name' => 'idx_products_store', 'column' => 'store_id'],
    ['table' => 'customers', 'name' => 'idx_customers_store', 'column' => 'store_id'],
    ['table' => 'suppliers', 'name' => 'idx_suppliers_store', 'column' => 'store_id'],
    ['table' => 'shifts', 'name' => 'idx_shifts_store', 'column' => 'store_id'],
    ['table' => 'orders', 'name' => 'idx_orders_store', 'column' => 'store_id'],
    ['table' => 'order_items', 'name' => 'idx_order_items_store', 'column' => 'store_id'],
    ['table' => 'inventory_logs', 'name' => 'idx_inventory_logs_store', 'column' => 'store_id'],
    ['table' => 'expenses', 'name' => 'idx_expenses_store', 'column' => 'store_id'],
    ['table' => 'stock_reports', 'name' => 'idx_sr_store', 'column' => 'store_id'],
    ['table' => 'purchase_invoice_items', 'name' => 'idx_pii_store', 'column' => 'store_id']
];

foreach ($indexes as $idx) {
    $tbl = $idx['table'];
    $idxName = $idx['name'];
    $col = $idx['column'];

    if (!tableExists($db, $driver, $tbl)) {
        continue;
    }

    if (!indexExists($db, $driver, $tbl, $idxName)) {
        try {
            $db->exec("CREATE INDEX {$idxName} ON {$tbl}({$col})");
            echo " [✓] Buat index {$idxName} : " . CliColor::green("OK") . "\n";
        } catch (\Exception $e) {
            // Index might already exist with another internal name
            echo " [•] Index {$idxName} : " . CliColor::yellow("Dilewati / Sudah ada") . "\n";
        }
    }
}
echo "\n";

// 8. Seed Initial Data if users is empty
echo CliColor::bold("LANGKAH 4: MEMERIKSA DATA AWAL (SEEDING)") . "\n";

$userCount = (int) $db->query("SELECT COUNT(*) FROM users")->fetchColumn();
if ($userCount === 0) {
    echo " [✓] Menambahkan user Admin & Kasir default...\n";
    
    // Hash for 'admin123'
    $defaultPasswordHash = password_hash('admin123', PASSWORD_BCRYPT);
    
    // Insert Admin
    $stmt = $db->prepare("
        INSERT INTO users (id, username, employee_id, password_hash, pin_code, full_name, email, role, is_active)
        VALUES (:id, :username, :employee_id, :password_hash, :pin_code, :full_name, :email, :role, :is_active)
    ");
    $stmt->execute([
        'id' => 'c2bc802f-508b-4a57-8974-9892c5890001',
        'username' => 'admin',
        'employee_id' => 'EMP001',
        'password_hash' => $defaultPasswordHash,
        'pin_code' => null,
        'full_name' => 'Administrator',
        'email' => 'admin@pos.local',
        'role' => 'admin',
        'is_active' => $isPg ? 'true' : 1
    ]);

    // Insert Cashier
    $stmt->execute([
        'id' => 'c2bc802f-508b-4a57-8974-9892c5890002',
        'username' => 'cashier1',
        'employee_id' => 'EMP002',
        'password_hash' => $defaultPasswordHash,
        'pin_code' => '1234',
        'full_name' => 'Alex Morgan',
        'email' => 'alex@pos.local',
        'role' => 'cashier',
        'is_active' => $isPg ? 'true' : 1
    ]);

    echo "     - Admin  : username=" . CliColor::bold("admin") . " | password=" . CliColor::bold("admin123") . "\n";
    echo "     - Kasir  : username=" . CliColor::bold("cashier1") . " | PIN=" . CliColor::bold("1234") . "\n";
} else {
    echo " [•] Tabel users sudah memiliki {$userCount} pengguna (dilewati).\n";
}

// Check Categories
$catCount = (int) $db->query("SELECT COUNT(*) FROM categories")->fetchColumn();
if ($catCount === 0) {
    $categories = [
        ['name' => 'Peci', 'icon' => 'domino', 'slug' => 'peci'],
        ['name' => 'Jam', 'icon' => 'schedule', 'slug' => 'jam'],
        ['name' => 'Kertas', 'icon' => 'description', 'slug' => 'kertas'],
        ['name' => 'ATK', 'icon' => 'edit', 'slug' => 'atk'],
        ['name' => 'Kalkulator', 'icon' => 'calculate', 'slug' => 'kalkulator'],
        ['name' => 'Jasa', 'icon' => 'design_services', 'slug' => 'jasa'],
        ['name' => 'Figura', 'icon' => 'crop_original', 'slug' => 'figura'],
        ['name' => "Al-Qur'an", 'icon' => 'menu_book', 'slug' => 'al-quran'],
        ['name' => 'Kitab & Buku Agama', 'icon' => 'auto_stories', 'slug' => 'kitab-buku'],
        ['name' => 'Pramuka & Sekolah', 'icon' => 'school', 'slug' => 'pramuka'],
        ['name' => 'Aksesoris & Kerajinan', 'icon' => 'palette', 'slug' => 'aksesoris'],
    ];

    $stmtCatInsert = $db->prepare("INSERT INTO categories (name, icon, slug, is_active) VALUES (:name, :icon, :slug, :is_active)");
    $addedCats = 0;
    foreach ($categories as $cat) {
        $stmtCatInsert->execute([
            'name' => $cat['name'],
            'icon' => $cat['icon'],
            'slug' => $cat['slug'],
            'is_active' => $isPg ? 'true' : 1
        ]);
        $addedCats++;
    }
    echo " [✓] Berhasil menambahkan {$addedCats} kategori standar awal ke tabel categories.\n";
} else {
    echo " [•] Tabel categories sudah memiliki {$catCount} kategori (dilewati).\n";
}

// Auto-tag kategori HVS & Peci ke kelompok kas terpisah masing-masing
if (tableExists($db, $driver, 'categories') && columnExists($db, $driver, 'categories', 'settlement_group')) {
    try {
        $db->exec("UPDATE categories SET settlement_group = 'peci' WHERE settlement_group = 'utama' AND LOWER(TRIM(name)) LIKE '%peci%'");
        $db->exec("UPDATE categories SET settlement_group = 'hvs' WHERE settlement_group = 'utama' AND LOWER(TRIM(name)) LIKE '%hvs%'");
        echo " [✓] Pemetaan otomatis kategori kas terpisah (HVS & Peci) diterapkan.\n";
    } catch (\Exception $e) {}
}

// Upgrade kolom orders.payment_method & orders.status dari ENUM lama agar mendukung QRIS & status Pending
if (tableExists($db, $driver, 'orders')) {
    \App\Services\SettlementHelper::ensureOrderPaymentColumns($db, true);
    echo " [✓] Kolom orders.payment_method & orders.status dipastikan mendukung QRIS & Pending.\n";
}

// Optional sample products if empty and requested or table has 0 products
$productCount = (int) $db->query("SELECT COUNT(*) FROM products")->fetchColumn();
if ($productCount === 0 && ($isSeed || $isFresh)) {
    echo " [✓] Menambahkan produk sampel...\n";
    $sampleProducts = [
        ['id' => 'p1bc802f-508b-4a57-8974-9892c5890001', 'sku' => 'SKU-CAP-001', 'name' => 'Cappuccino', 'price' => 25000, 'purchase_price' => 15000, 'stock' => 100, 'cat_id' => 1],
        ['id' => 'p1bc802f-508b-4a57-8974-9892c5890002', 'sku' => 'SKU-LAT-001', 'name' => 'Caffe Latte', 'price' => 28000, 'purchase_price' => 16000, 'stock' => 100, 'cat_id' => 1],
        ['id' => 'p1bc802f-508b-4a57-8974-9892c5890003', 'sku' => 'SKU-ICE-001', 'name' => 'Iced Latte', 'price' => 30000, 'purchase_price' => 18000, 'stock' => 100, 'cat_id' => 2],
        ['id' => 'p1bc802f-508b-4a57-8974-9892c5890004', 'sku' => 'SKU-CRO-001', 'name' => 'Croissant', 'price' => 20000, 'purchase_price' => 12000, 'stock' => 50, 'cat_id' => 3],
        ['id' => 'p1bc802f-508b-4a57-8974-9892c5890005', 'sku' => 'SKU-CHO-001', 'name' => 'Chocolate Cake', 'price' => 35000, 'purchase_price' => 20000, 'stock' => 25, 'cat_id' => 4],
    ];

    $stmtProd = $db->prepare("
        INSERT INTO products (id, sku, name, price, purchase_price, stock_quantity, low_stock_threshold, category_id, is_active)
        VALUES (:id, :sku, :name, :price, :purchase_price, :stock, 10, :cat_id, :is_active)
    ");

    foreach ($sampleProducts as $p) {
        $stmtProd->execute([
            'id' => $p['id'],
            'sku' => $p['sku'],
            'name' => $p['name'],
            'price' => $p['price'],
            'purchase_price' => $p['purchase_price'],
            'stock' => $p['stock'],
            'cat_id' => $p['cat_id'],
            'is_active' => $isPg ? 'true' : 1
        ]);
    }
    echo "     - Berhasil menambahkan " . count($sampleProducts) . " produk sampel.\n";
}

// 9. Optional bulk import products if requested
if ($isImportProducts) {
    echo "\n" . CliColor::bold("LANGKAH 5: IMPORT DATA PRODUK TERBARU") . "\n";
    $jsonPath = __DIR__ . '/database/products_data.json';
    if (file_exists($jsonPath)) {
        $importList = json_decode(file_get_contents($jsonPath), true);
        if (is_array($importList)) {
            $stmtCheck = $db->prepare("SELECT id FROM products WHERE sku = :sku OR name = :name LIMIT 1");
            $stmtInsert = $db->prepare("INSERT INTO products (
                id, sku, name, description, price, purchase_price, 
                stock_quantity, low_stock_threshold, category_id, image_url, 
                is_active, created_at, updated_at
            ) VALUES (
                :id, :sku, :name, NULL, :price, 0.00, 
                :stock_quantity, 10, :category_id, NULL, 
                :is_active, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
            )");
            $stmtUpdate = $db->prepare("UPDATE products SET 
                price = :price, 
                stock_quantity = :stock_quantity,
                category_id = COALESCE(:category_id, category_id),
                updated_at = CURRENT_TIMESTAMP
                WHERE id = :id");

            $newCount = 0;
            $upCount = 0;
            foreach ($importList as $item) {
                $stmtCheck->execute(['sku' => $item['sku'], 'name' => $item['name']]);
                $ex = $stmtCheck->fetch(PDO::FETCH_ASSOC);
                $catId = $item['category_id'] ?? null;
                if ($ex) {
                    $stmtUpdate->execute([
                        'id' => $ex['id'],
                        'price' => $item['price'],
                        'stock_quantity' => $item['stock_quantity'],
                        'category_id' => $catId
                    ]);
                    $upCount++;
                } else {
                    $stmtInsert->execute([
                        'id' => $item['id'],
                        'sku' => $item['sku'],
                        'name' => $item['name'],
                        'price' => $item['price'],
                        'stock_quantity' => $item['stock_quantity'],
                        'category_id' => $catId,
                        'is_active' => $isPg ? 'true' : 1
                    ]);
                    $newCount++;
                }
            }
            echo " [✓] Berhasil mengimpor " . CliColor::green((string)$newCount) . " produk baru (dan {$upCount} diperbarui).\n";
        }
    }
}

echo "\n" . CliColor::green(CliColor::bold("========================================================")) . "\n";
echo CliColor::green(CliColor::bold("   ✓ MIGRASI DATABASE LAKSANA POS BERHASIL SELESAI!     ")) . "\n";
echo CliColor::green(CliColor::bold("========================================================")) . "\n";
echo " Seluruh 11 tabel, kolom v2, indeks, dan akun admin default siap digunakan.\n\n";
