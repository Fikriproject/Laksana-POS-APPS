<?php
/**
 * Unit Verification Suite: Pemisahan Kas HVS & Peci vs Penjualan Utama
 */

require_once __DIR__ . '/../vendor/autoload.php';

use App\Services\SettlementHelper;

$passed = 0;
$failed = 0;

function assertTrue(bool $cond, string $msg): void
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

$orders = [
    [
        'id' => 'ord-mix',
        'order_number' => 'ORD-001',
        'created_at' => '2026-12-11 09:00:00',
        'payment_method' => 'cash',
        'subtotal' => 100000,
        'discount_amount' => 0,
        'tax_amount' => 0,
        'total_amount' => 100000,
        'amount_paid' => 100000,
        'status' => 'completed',
    ],
    [
        'id' => 'ord-hvs',
        'order_number' => 'ORD-002',
        'created_at' => '2026-12-11 10:00:00',
        'payment_method' => 'qris',
        'subtotal' => 60000,
        'discount_amount' => 0,
        'tax_amount' => 0,
        'total_amount' => 60000,
        'amount_paid' => 60000,
        'status' => 'completed',
    ],
    [
        'id' => 'ord-peci',
        'order_number' => 'ORD-003',
        'created_at' => '2026-12-11 11:00:00',
        'payment_method' => 'cash',
        'subtotal' => 30000,
        'discount_amount' => 0,
        'tax_amount' => 0,
        'total_amount' => 30000,
        'amount_paid' => 30000,
        'status' => 'completed',
    ],
    [
        'id' => 'ord-disc',
        'order_number' => 'ORD-004',
        'created_at' => '2026-12-11 12:00:00',
        'payment_method' => 'cash',
        'subtotal' => 100000,
        'discount_amount' => 10000,
        'tax_amount' => 0,
        'total_amount' => 90000,
        'amount_paid' => 90000,
        'status' => 'completed',
    ],
    [
        'id' => 'ord-qris-pending',
        'order_number' => 'ORD-005',
        'created_at' => '2026-12-11 13:00:00',
        'payment_method' => 'qris',
        'subtotal' => 55000,
        'discount_amount' => 0,
        'tax_amount' => 0,
        'total_amount' => 55000,
        'amount_paid' => 55000,
        'status' => 'pending',
    ],
];

$items = [
    // Mixed order: 10k Utama + 50k HVS + 40k Peci
    ['order_id' => 'ord-mix', 'product_name' => 'Pulpen Gel', 'quantity' => 2, 'unit_price' => 5000, 'purchase_price' => 3000, 'subtotal' => 10000, 'settlement_group' => 'utama'],
    ['order_id' => 'ord-mix', 'product_name' => 'HVS A4 75gr', 'quantity' => 1, 'unit_price' => 50000, 'purchase_price' => 42000, 'subtotal' => 50000, 'settlement_group' => 'hvs'],
    ['order_id' => 'ord-mix', 'product_name' => 'Peci Wadimor', 'quantity' => 1, 'unit_price' => 40000, 'purchase_price' => 28000, 'subtotal' => 40000, 'settlement_group' => 'peci'],
    // Pure HVS order (QRIS 60k)
    ['order_id' => 'ord-hvs', 'product_name' => 'HVS F4 70gr', 'quantity' => 1, 'unit_price' => 60000, 'purchase_price' => 48000, 'subtotal' => 60000, 'settlement_group' => 'hvs'],
    // Pure Peci order (Cash 30k)
    ['order_id' => 'ord-peci', 'product_name' => 'Peci Anak', 'quantity' => 1, 'unit_price' => 30000, 'purchase_price' => 20000, 'subtotal' => 30000, 'settlement_group' => 'peci'],
    // Discounted mixed order: 20k Utama + 80k HVS, 10k discount -> 90k net (18k Utama + 72k HVS)
    ['order_id' => 'ord-disc', 'product_name' => 'Map Plastik', 'quantity' => 4, 'unit_price' => 5000, 'purchase_price' => 2500, 'subtotal' => 20000, 'settlement_group' => 'utama'],
    ['order_id' => 'ord-disc', 'product_name' => 'HVS A4 80gr', 'quantity' => 2, 'unit_price' => 40000, 'purchase_price' => 35000, 'subtotal' => 80000, 'settlement_group' => 'hvs'],
    // Pending QRIS order (30k Utama + 25k Peci) - must NOT enter completed totals or completed order lists
    ['order_id' => 'ord-qris-pending', 'product_name' => 'Spidol', 'quantity' => 3, 'unit_price' => 10000, 'purchase_price' => 6000, 'subtotal' => 30000, 'settlement_group' => 'utama'],
    ['order_id' => 'ord-qris-pending', 'product_name' => 'Peci Polos', 'quantity' => 1, 'unit_price' => 25000, 'purchase_price' => 15000, 'subtotal' => 25000, 'settlement_group' => 'peci'],
];

$expenses = [
    ['amount' => 5000, 'cash_source' => 'utama'],
    ['amount' => 8000, 'cash_source' => 'hvs'],
];

$result = SettlementHelper::splitLedgerData($orders, $items, $expenses);

$u = $result['summaries']['utama'];
$h = $result['summaries']['hvs'];
$p = $result['summaries']['peci'];

// Utama: 10,000 + 18,000 = 28,000 cash, 2 orders, cogs = 6,000 + 10,000 = 16,000, expense = 5,000, net_profit = 7,000
assertTrue((int) $u['total_orders'] === 2, 'Utama counts only 2 orders having utama items (excludes pure HVS/Peci)');
assertTrue(abs($u['net_sales'] - 28000.0) < 0.01, 'Utama net_sales equals 28,000 (10k + 18k after proportional discount)');
assertTrue(abs($u['cash_sales'] - 28000.0) < 0.01, 'Utama cash_sales stays isolated at 28,000');
assertTrue(abs($u['total_cogs'] - 16000.0) < 0.01, 'Utama COGS equals 16,000');
assertTrue(abs($u['net_profit'] - 7000.0) < 0.01, 'Utama net_profit deducts only utama COGS & utama expenses (7,000)');

// HVS: 50,000 cash + 60,000 qris + 72,000 cash = 182,000 net, cash = 122,000, non_cash = 60,000, 3 orders
assertTrue((int) $h['total_orders'] === 3, 'HVS counts 3 orders containing HVS items');
assertTrue(abs($h['net_sales'] - 182000.0) < 0.01, 'HVS net_sales equals 182,000');
assertTrue(abs($h['cash_sales'] - 122000.0) < 0.01, 'HVS cash_sales equals 122,000');
assertTrue(abs($h['non_cash_sales'] - 60000.0) < 0.01, 'HVS non_cash_sales equals 60,000');
assertTrue(abs($h['total_expenses'] - 8000.0) < 0.01, 'HVS expenses track 8,000 spent from HVS box');

// Peci: 40,000 + 30,000 = 70,000 cash, 2 orders, cogs = 48,000, net_profit = 22,000
assertTrue((int) $p['total_orders'] === 2, 'Peci counts 2 orders containing Peci items');
assertTrue(abs($p['net_sales'] - 70000.0) < 0.01, 'Peci net_sales equals 70,000');
assertTrue(abs($p['cash_sales'] - 70000.0) < 0.01, 'Peci cash_sales equals 70,000');
assertTrue(abs($p['net_profit'] - 22000.0) < 0.01, 'Peci net_profit equals 22,000');

// Combined invariant: 28,000 + 182,000 + 70,000 = 280,000 (= 100k + 60k + 30k + 90k)
$sumGross = $u['gross_sales'] + $h['gross_sales'] + $p['gross_sales'];
assertTrue(abs($sumGross - 280000.0) < 0.01, 'Sum of Utama + HVS + Peci matches exact grand total of all orders (280,000)');

// Order list checks: mixed order appears in each relevant tab with only its group items, while all_items preserves full receipt
assertTrue(count($result['orders']['utama'][0]['items']) === 1, 'Mixed order in Utama shows only Utama items');
assertTrue(count($result['orders']['utama'][0]['all_items']) === 3, 'Mixed order keeps all_items for full receipt modal/print');
assertTrue($result['orders']['utama'][0]['is_mixed_order'] === true, 'Mixed order flagged with is_mixed_order = true');
assertTrue($result['orders']['hvs'][1]['is_mixed_order'] === false, 'Pure HVS order flagged with is_mixed_order = false');

// QRIS separation & Pending isolation checks
$qris = $result['qris'];
assertTrue((int) $qris['pending_count'] === 1, 'QRIS tracks 1 pending transaction');
assertTrue(abs($qris['pending_amount'] - 55000.0) < 0.01, 'QRIS pending_amount equals 55,000');
assertTrue((int) $qris['completed_count'] === 1, 'QRIS tracks 1 completed transaction (ORD-002)');
assertTrue(abs($qris['completed_amount'] - 60000.0) < 0.01, 'QRIS completed_amount equals 60,000');
assertTrue(abs($h['qris_sales'] - 60000.0) < 0.01, 'HVS qris_sales isolates 60,000 QRIS total');
assertTrue(abs($qris['by_group']['utama']['pending'] - 30000.0) < 0.01, 'QRIS pending by_group utama equals 30,000');
assertTrue(abs($qris['by_group']['peci']['pending'] - 25000.0) < 0.01, 'QRIS pending by_group peci equals 25,000');
assertTrue(count($result['orders']['utama']) === 2, 'Pending QRIS does NOT enter completed Utama orders table');
assertTrue(count($result['orders']['peci']) === 2, 'Pending QRIS does NOT enter completed Peci orders table');

echo "\nSUMMARY: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
