-- ==============================================================
-- Laksana POS - Full Complete Database Schema (MySQL / MariaDB)
-- Version: 3.0 (Multi-Tenant SaaS + Backward Compatible Store ID)
-- ==============================================================

SET FOREIGN_KEY_CHECKS = 0;

-- 0. Stores table (Multi-Tenant Master Toko)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. Users table (Admin, Cashier, Manager)
CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    username VARCHAR(50) NOT NULL,
    employee_id VARCHAR(20) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    pin_code VARCHAR(10),
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100),
    role ENUM('admin', 'cashier', 'manager') NOT NULL DEFAULT 'cashier',
    avatar_url VARCHAR(500),
    permissions TEXT DEFAULT NULL,
    token_version INT NOT NULL DEFAULT 1,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY idx_uniq_users_store_username (store_id, username),
    UNIQUE KEY idx_uniq_users_store_employee (store_id, employee_id),
    INDEX idx_users_store (store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1b. Store Memberships (Multi-Store access untuk pemilik >1 cabang)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1c. Login Attempts (Rate limiter PIN & Password per toko/IP)
CREATE TABLE IF NOT EXISTS login_attempts (
    id CHAR(36) PRIMARY KEY,
    attempt_key VARCHAR(150) UNIQUE NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    locked_until DATETIME NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1d. Store Usage (Kontrol Kuota AI Scan Nota Bulanan per Toko)
CREATE TABLE IF NOT EXISTS store_usage (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL,
    usage_month CHAR(7) NOT NULL,
    ai_scans_used INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY idx_uniq_su_store_month (store_id, usage_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Categories table
CREATE TABLE IF NOT EXISTS categories (
    id INT AUTO_INCREMENT PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    name VARCHAR(50) NOT NULL,
    icon VARCHAR(50),
    slug VARCHAR(50) NOT NULL,
    settlement_group VARCHAR(20) NOT NULL DEFAULT 'utama',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY idx_uniq_cat_store_name (store_id, name),
    UNIQUE KEY idx_uniq_cat_store_slug (store_id, slug),
    INDEX idx_categories_store (store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Products table
CREATE TABLE IF NOT EXISTS products (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    sku VARCHAR(50) NOT NULL,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    price DECIMAL(15, 2) NOT NULL DEFAULT 0,
    purchase_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
    wholesale_price DECIMAL(15, 2) DEFAULT NULL,
    wholesale_min_qty INT DEFAULT 12,
    reseller_price DECIMAL(15, 2) DEFAULT NULL,
    base_unit VARCHAR(20) NOT NULL DEFAULT 'pcs',
    stock_quantity INTEGER NOT NULL DEFAULT 0,
    low_stock_threshold INTEGER NOT NULL DEFAULT 10,
    category_id INT,
    image_url VARCHAR(500),
    approval_status VARCHAR(20) DEFAULT 'approved',
    submitted_by VARCHAR(100) DEFAULT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY idx_uniq_prod_store_sku (store_id, sku),
    INDEX idx_products_store (store_id),
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Customers table
CREATE TABLE IF NOT EXISTS customers (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(20),
    email VARCHAR(100),
    loyalty_points INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_customers_store (store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Suppliers table
CREATE TABLE IF NOT EXISTS suppliers (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    name VARCHAR(100) NOT NULL,
    contact_person VARCHAR(100),
    phone VARCHAR(20),
    email VARCHAR(100),
    address TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY idx_uniq_sup_store_name (store_id, name),
    INDEX idx_suppliers_store (store_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Shifts table
CREATE TABLE IF NOT EXISTS shifts (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    user_id CHAR(36) NOT NULL,
    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP NULL,
    opening_cash DECIMAL(15, 2) DEFAULT 0,
    closing_cash DECIMAL(15, 2),
    status ENUM('open', 'closed') DEFAULT 'open',
    INDEX idx_shifts_store (store_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Orders table
CREATE TABLE IF NOT EXISTS orders (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    order_number VARCHAR(50) NOT NULL,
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
    UNIQUE KEY idx_uniq_ord_store_number (store_id, order_number),
    INDEX idx_orders_store (store_id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL,
    FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Order Items table
CREATE TABLE IF NOT EXISTS order_items (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    order_id CHAR(36) NOT NULL,
    product_id CHAR(36) NOT NULL,
    product_name VARCHAR(100) NOT NULL,
    unit_name VARCHAR(50) NOT NULL DEFAULT 'pcs',
    conversion_factor INT NOT NULL DEFAULT 1,
    price_tier VARCHAR(20) NOT NULL DEFAULT 'retail',
    unit_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
    purchase_price DECIMAL(15, 2) NOT NULL DEFAULT 0,
    quantity INTEGER NOT NULL DEFAULT 1,
    subtotal DECIMAL(15, 2) NOT NULL DEFAULT 0,
    settlement_group VARCHAR(20) DEFAULT NULL,
    INDEX idx_order_items_store (store_id),
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8b. Product Units (Satuan Bertingkat: Lusin, Dus, Pack, Rim)
CREATE TABLE IF NOT EXISTS product_units (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    product_id CHAR(36) NOT NULL,
    unit_name VARCHAR(50) NOT NULL,
    conversion_factor INT NOT NULL DEFAULT 1,
    price DECIMAL(15, 2) NOT NULL DEFAULT 0,
    wholesale_price DECIMAL(15, 2) DEFAULT NULL,
    reseller_price DECIMAL(15, 2) DEFAULT NULL,
    barcode VARCHAR(100) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_pu_store (store_id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Inventory Logs table
CREATE TABLE IF NOT EXISTS inventory_logs (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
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
    INDEX idx_inventory_logs_store (store_id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Expenses table
CREATE TABLE IF NOT EXISTS expenses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    user_id CHAR(36) NOT NULL,
    title VARCHAR(255),
    category VARCHAR(100) NOT NULL DEFAULT 'Lainnya',
    amount DECIMAL(15, 2) NOT NULL DEFAULT 0,
    cash_source VARCHAR(20) NOT NULL DEFAULT 'utama',
    description TEXT,
    date DATE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_expenses_store (store_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Stock Reports table
CREATE TABLE IF NOT EXISTS stock_reports (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    product_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    notes TEXT,
    status VARCHAR(20) DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_sr_store (store_id),
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Supplier Product Mappings (Kamus Alias Nota Supplier -> Produk POS)
CREATE TABLE IF NOT EXISTS supplier_product_mappings (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    supplier_id CHAR(36) NULL,
    supplier_name_normalized VARCHAR(150) NOT NULL DEFAULT '',
    raw_item_name VARCHAR(255) NOT NULL,
    normalized_item_name VARCHAR(255) NOT NULL,
    product_id CHAR(36) NOT NULL,
    invoice_unit VARCHAR(50) NOT NULL DEFAULT 'pcs',
    conversion_factor INT NOT NULL DEFAULT 1,
    last_unit_price DECIMAL(15, 2) DEFAULT NULL,
    usage_count INT NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_spm_store_lookup (store_id, supplier_name_normalized, normalized_item_name),
    INDEX idx_spm_norm_item (normalized_item_name),
    INDEX idx_spm_product (product_id),
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Purchase Invoices (Arsip Nota Pembelian & Anti-Duplikat)
CREATE TABLE IF NOT EXISTS purchase_invoices (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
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
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_pi_store_doc (store_id, doc_number, supplier_name),
    INDEX idx_pi_created (created_at),
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. Purchase Invoice Items
CREATE TABLE IF NOT EXISTS purchase_invoice_items (
    id CHAR(36) PRIMARY KEY,
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    invoice_id CHAR(36) NOT NULL,
    product_id CHAR(36) NOT NULL,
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
    INDEX idx_pii_store (store_id),
    INDEX idx_pii_invoice (invoice_id),
    INDEX idx_pii_product (product_id),
    FOREIGN KEY (invoice_id) REFERENCES purchase_invoices(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. App Settings (Key-Value konfigurasi fitur per toko)
CREATE TABLE IF NOT EXISTS app_settings (
    store_id CHAR(36) NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    setting_key VARCHAR(100) NOT NULL,
    setting_value TEXT,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (store_id, setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Indexes for performance
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_sku ON products(sku);
CREATE INDEX idx_products_active ON products(is_active);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_date ON orders(created_at);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_shift ON orders(shift_id);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);
CREATE INDEX idx_inventory_logs_product ON inventory_logs(product_id);
CREATE INDEX idx_inventory_logs_date ON inventory_logs(created_at);
CREATE INDEX idx_inventory_logs_type ON inventory_logs(type);
CREATE INDEX idx_shifts_user ON shifts(user_id);
CREATE INDEX idx_shifts_status ON shifts(status);
CREATE INDEX idx_expenses_date ON expenses(created_at);
CREATE INDEX idx_expenses_category ON expenses(category);
CREATE INDEX idx_stock_reports_status ON stock_reports(status);

-- Default Store
INSERT IGNORE INTO stores (id, store_code, name, address, phone, receipt_footer, plan, status, max_ai_scans_monthly)
VALUES ('00000000-0000-4000-8000-000000000001', 'laksana1', 'Kasir Laksana', 'Toko Utama', '-', 'Terima kasih atas kunjungan Anda', 'pro', 'active', 500);

-- Default Admin (Password: admin123) and Cashier (PIN: 1234)
INSERT IGNORE INTO users (id, store_id, username, employee_id, password_hash, pin_code, full_name, email, role)
VALUES
('c2bc802f-508b-4a57-8974-9892c5890001', '00000000-0000-4000-8000-000000000001', 'admin', 'EMP001', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', NULL, 'Administrator', 'admin@pos.local', 'admin'),
('c2bc802f-508b-4a57-8974-9892c5890002', '00000000-0000-4000-8000-000000000001', 'cashier1', 'EMP002', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi', '1234', 'Alex Morgan', 'alex@pos.local', 'cashier');

-- Default Categories
INSERT IGNORE INTO categories (id, store_id, name, icon, slug) VALUES
(1, '00000000-0000-4000-8000-000000000001', 'Peci', 'domino', 'peci'),
(2, '00000000-0000-4000-8000-000000000001', 'Jam', 'schedule', 'jam'),
(3, '00000000-0000-4000-8000-000000000001', 'Kertas', 'description', 'kertas'),
(4, '00000000-0000-4000-8000-000000000001', 'ATK', 'edit', 'atk'),
(5, '00000000-0000-4000-8000-000000000001', 'Kalkulator', 'calculate', 'kalkulator'),
(6, '00000000-0000-4000-8000-000000000001', 'Jasa', 'design_services', 'jasa'),
(7, '00000000-0000-4000-8000-000000000001', 'Figura', 'crop_original', 'figura');

SET FOREIGN_KEY_CHECKS = 1;
