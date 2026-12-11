<?php
/**
 * Shared Settlement Split Helper
 * Memisahkan kalkulasi penjualan, modal, kas laci, dan laba antara Utama, HVS, dan Peci
 * di level item transaksi agar nota belanja campur tetap terpecah secara akurat.
 */

namespace App\Services;

use PDO;

class SettlementHelper
{
    public const GROUPS = ['utama', 'hvs', 'peci'];

    public static function detectSchemaFlags(PDO $db): array
    {
        $flags = [
            'oi_settlement_group' => false,
            'cat_settlement_group' => false,
            'exp_cash_source' => false,
        ];

        $checks = [
            'oi_settlement_group' => ['order_items', 'settlement_group'],
            'cat_settlement_group' => ['categories', 'settlement_group'],
            'exp_cash_source' => ['expenses', 'cash_source'],
        ];

        foreach ($checks as $key => [$table, $col]) {
            try {
                $stmt = $db->query("SHOW COLUMNS FROM {$table} LIKE '{$col}'");
                $flags[$key] = (bool) ($stmt && $stmt->fetch(PDO::FETCH_ASSOC));
            } catch (\Throwable $e) {
                try {
                    $stmt = $db->prepare(
                        "SELECT 1 FROM information_schema.columns WHERE table_name = :t AND column_name = :c LIMIT 1"
                    );
                    $stmt->execute(['t' => $table, 'c' => $col]);
                    $flags[$key] = (bool) $stmt->fetchColumn();
                } catch (\Throwable $ex) {
                    $flags[$key] = false;
                }
            }
        }

        return $flags;
    }

    /**
     * Ekspresi SQL portabel (MySQL/Postgres/SQLite) untuk mengklasifikasikan item ke 'utama' | 'hvs' | 'peci'.
     */
    public static function itemGroupSqlExpr(array $flags): string
    {
        $hasOi = !empty($flags['oi_settlement_group']);
        $hasCat = !empty($flags['cat_settlement_group']);

        $nameFallback = "WHEN LOWER(COALESCE(c.name, '')) LIKE '%hvs%' THEN 'hvs' " .
                        "WHEN LOWER(COALESCE(c.name, '')) LIKE '%peci%' THEN 'peci'";

        if ($hasOi && $hasCat) {
            return "CASE " .
                "WHEN oi.settlement_group IN ('utama', 'hvs', 'peci') THEN oi.settlement_group " .
                "WHEN c.settlement_group IN ('hvs', 'peci') THEN c.settlement_group " .
                "{$nameFallback} " .
                "ELSE 'utama' END";
        }
        if ($hasOi) {
            return "CASE " .
                "WHEN oi.settlement_group IN ('utama', 'hvs', 'peci') THEN oi.settlement_group " .
                "{$nameFallback} " .
                "ELSE 'utama' END";
        }
        if ($hasCat) {
            return "CASE " .
                "WHEN c.settlement_group IN ('hvs', 'peci') THEN c.settlement_group " .
                "{$nameFallback} " .
                "ELSE 'utama' END";
        }

        return "CASE {$nameFallback} ELSE 'utama' END";
    }

    private static bool $orderPaymentColumnsChecked = false;

    /**
     * Memastikan kolom orders.payment_method dan orders.status tidak terkunci oleh ENUM lama
     * sehingga nilai 'qris' dan 'pending'/'cancelled' dapat tersimpan aman di MySQL.
     */
    public static function ensureOrderPaymentColumns(PDO $db, bool $force = false): void
    {
        if (self::$orderPaymentColumnsChecked && !$force) {
            return;
        }

        try {
            $driver = strtolower((string) $db->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($driver === 'mysql') {
                $stmt = $db->prepare(
                    "SELECT column_name AS col_name, data_type AS col_type
                     FROM information_schema.columns
                     WHERE table_schema = DATABASE()
                       AND table_name = 'orders'
                       AND column_name IN ('payment_method', 'status')"
                );
                $stmt->execute();
                $cols = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
                foreach ($cols as $rawCol) {
                    $col = array_change_key_case($rawCol, CASE_LOWER);
                    $name = strtolower((string) ($col['col_name'] ?? ''));
                    $type = strtolower((string) ($col['col_type'] ?? ''));
                    if ($type === 'enum' && $name === 'payment_method') {
                        $db->exec("ALTER TABLE orders MODIFY COLUMN payment_method VARCHAR(50) NOT NULL DEFAULT 'cash'");
                    } elseif ($type === 'enum' && $name === 'status') {
                        $db->exec("ALTER TABLE orders MODIFY COLUMN status VARCHAR(20) NOT NULL DEFAULT 'completed'");
                    }
                }
            }
            self::$orderPaymentColumnsChecked = true;
        } catch (\Throwable $e) {
            // Biarkan request berlanjut jika driver non-MySQL atau hak ALTER dibatasi
        }
    }

    public static function normalizeGroup(?string $group): string
    {
        $clean = strtolower(trim((string) $group));
        return in_array($clean, self::GROUPS, true) ? $clean : 'utama';
    }

    public static function emptyGroupSummary(string $key, string $label): array
    {
        return [
            'key' => $key,
            'label' => $label,
            'total_orders' => 0,
            'total_qty' => 0,
            'gross_sales' => 0.0,
            'total_discount' => 0.0,
            'total_tax' => 0.0,
            'net_sales' => 0.0,
            'cash_sales' => 0.0,
            'non_cash_sales' => 0.0,
            'qris_sales' => 0.0,
            'total_cogs' => 0.0,
            'gross_profit' => 0.0,
            'total_expenses' => 0.0,
            'net_profit' => 0.0,
        ];
    }

    /**
     * Memecah daftar order, item, dan pengeluaran ke dalam 3 kelompok kas: utama, hvs, peci.
     *
     * @param array $orders Baris dari tabel orders (harus memuat id, total_amount, subtotal, tax_amount, discount_amount, payment_method, status)
     * @param array $items Baris item dengan kolom order_id, product_name, quantity, unit_price, purchase_price, subtotal, settlement_group
     * @param array $expenses Baris pengeluaran dengan kolom amount dan opsional cash_source
     */
    public static function splitLedgerData(array $orders, array $items, array $expenses): array
    {
        $summaries = [
            'utama' => self::emptyGroupSummary('utama', 'Penjualan Utama'),
            'hvs' => self::emptyGroupSummary('hvs', 'Penjualan HVS'),
            'peci' => self::emptyGroupSummary('peci', 'Penjualan Peci'),
        ];

        $groupedItemsByOrder = [];
        foreach ($items as $it) {
            $oid = (string) ($it['order_id'] ?? '');
            if ($oid === '') {
                continue;
            }
            $it['settlement_group'] = self::normalizeGroup($it['settlement_group'] ?? 'utama');
            $groupedItemsByOrder[$oid][] = $it;
        }

        $ordersByGroup = [
            'utama' => [],
            'hvs' => [],
            'peci' => [],
        ];

        $qris = [
            'pending_count' => 0,
            'pending_amount' => 0.0,
            'pending_orders' => [],
            'completed_count' => 0,
            'completed_amount' => 0.0,
            'completed_orders' => [],
            'by_group' => [
                'utama' => ['pending' => 0.0, 'completed' => 0.0],
                'hvs' => ['pending' => 0.0, 'completed' => 0.0],
                'peci' => ['pending' => 0.0, 'completed' => 0.0],
            ],
        ];

        foreach ($orders as $ord) {
            $oid = (string) ($ord['id'] ?? '');
            $orderItems = $groupedItemsByOrder[$oid] ?? [];
            $status = strtolower((string) ($ord['status'] ?? ''));
            $method = strtolower((string) ($ord['payment_method'] ?? ''));
            $isCompleted = ($status === 'completed');
            $isPending = ($status === 'pending');
            $isCancelled = ($status === 'cancelled');
            $isCash = ($method === 'cash');
            $isQris = ($method === 'qris');

            $orderGross = (float) ($ord['total_amount'] ?? 0);
            $orderTax = (float) ($ord['tax_amount'] ?? 0);
            $orderDiscount = (float) ($ord['discount_amount'] ?? 0);
            $orderNet = $orderGross - $orderTax;

            // Total subtotal item untuk pembagian proporsional jika ada diskon/pajak nota
            $itemsSubtotalSum = 0.0;
            foreach ($orderItems as $it) {
                $itemsSubtotalSum += (float) ($it['subtotal'] ?? 0);
            }

            $bucketItems = ['utama' => [], 'hvs' => [], 'peci' => []];
            $bucketRawSubtotal = ['utama' => 0.0, 'hvs' => 0.0, 'peci' => 0.0];
            $bucketCogs = ['utama' => 0.0, 'hvs' => 0.0, 'peci' => 0.0];
            $bucketQty = ['utama' => 0, 'hvs' => 0, 'peci' => 0];

            if (empty($orderItems)) {
                $bucketRawSubtotal['utama'] = $orderGross;
            } else {
                foreach ($orderItems as $it) {
                    $g = $it['settlement_group'];
                    $qty = (int) ($it['quantity'] ?? 0);
                    $sub = (float) ($it['subtotal'] ?? 0);
                    $cost = (float) ($it['purchase_price'] ?? 0);

                    $bucketItems[$g][] = $it;
                    $bucketRawSubtotal[$g] += $sub;
                    $bucketCogs[$g] += ($cost * $qty);
                    $bucketQty[$g] += $qty;
                }
            }

            $activeGroupsInOrder = [];
            foreach (self::GROUPS as $g) {
                if (!empty($bucketItems[$g]) || ($g === 'utama' && empty($orderItems))) {
                    $activeGroupsInOrder[] = $g;
                }
            }
            $isMixedOrder = count($activeGroupsInOrder) > 1;

            // Hitung porsi gross, net, discount, tax yang persis jumlah total nota (tanpa drift selisih)
            $allocatedGross = [];
            $allocatedNet = [];
            $allocatedTax = [];
            $allocatedDiscount = [];

            if (empty($orderItems) || $itemsSubtotalSum <= 0) {
                foreach (self::GROUPS as $g) {
                    $allocatedGross[$g] = ($g === 'utama') ? $orderGross : 0.0;
                    $allocatedNet[$g] = ($g === 'utama') ? $orderNet : 0.0;
                    $allocatedTax[$g] = ($g === 'utama') ? $orderTax : 0.0;
                    $allocatedDiscount[$g] = ($g === 'utama') ? $orderDiscount : 0.0;
                }
            } else {
                $remGross = $orderGross;
                $remNet = $orderNet;
                $remTax = $orderTax;
                $remDiscount = $orderDiscount;
                $lastIdx = count($activeGroupsInOrder) - 1;

                foreach ($activeGroupsInOrder as $idx => $g) {
                    if ($idx === $lastIdx) {
                        $allocatedGross[$g] = round($remGross, 2);
                        $allocatedNet[$g] = round($remNet, 2);
                        $allocatedTax[$g] = round($remTax, 2);
                        $allocatedDiscount[$g] = round($remDiscount, 2);
                    } else {
                        $ratio = $bucketRawSubtotal[$g] / $itemsSubtotalSum;
                        $gShare = round($orderGross * $ratio, 2);
                        $nShare = round($orderNet * $ratio, 2);
                        $tShare = round($orderTax * $ratio, 2);
                        $dShare = round($orderDiscount * $ratio, 2);

                        $allocatedGross[$g] = $gShare;
                        $allocatedNet[$g] = $nShare;
                        $allocatedTax[$g] = $tShare;
                        $allocatedDiscount[$g] = $dShare;

                        $remGross -= $gShare;
                        $remNet -= $nShare;
                        $remTax -= $tShare;
                        $remDiscount -= $dShare;
                    }
                }
            }

            foreach ($activeGroupsInOrder as $g) {
                $gTotal = (float) ($allocatedGross[$g] ?? 0.0);
                $nTotal = (float) ($allocatedNet[$g] ?? 0.0);
                $tTotal = (float) ($allocatedTax[$g] ?? 0.0);
                $dTotal = (float) ($allocatedDiscount[$g] ?? 0.0);
                $cogs = round($bucketCogs[$g], 2);

                if ($isCompleted) {
                    $summaries[$g]['total_orders']++;
                    $summaries[$g]['total_qty'] += $bucketQty[$g];
                    $summaries[$g]['gross_sales'] += $gTotal;
                    $summaries[$g]['total_discount'] += $dTotal;
                    $summaries[$g]['total_tax'] += $tTotal;
                    $summaries[$g]['net_sales'] += $nTotal;
                    if ($isCash) {
                        $summaries[$g]['cash_sales'] += $gTotal;
                    } else {
                        $summaries[$g]['non_cash_sales'] += $gTotal;
                    }
                    if ($isQris) {
                        $summaries[$g]['qris_sales'] += $gTotal;
                        $qris['by_group'][$g]['completed'] += $gTotal;
                    }
                    $summaries[$g]['total_cogs'] += $cogs;
                } elseif ($isPending && $isQris) {
                    $qris['by_group'][$g]['pending'] += $gTotal;
                }

                // Pesanan pending / dibatalkan tidak masuk daftar transaksi lunas harian
                if (!$isPending && !$isCancelled) {
                    $entry = $ord;
                    $entry['settlement_group'] = $g;
                    $entry['group_total'] = $gTotal;
                    $entry['full_total_amount'] = $orderGross;
                    $entry['is_mixed_order'] = $isMixedOrder;
                    $entry['items'] = $bucketItems[$g];
                    $entry['all_items'] = $orderItems;
                    $ordersByGroup[$g][] = $entry;
                }
            }

            if ($isQris && ($isPending || $isCompleted)) {
                $qrisEntry = $ord;
                $qrisEntry['is_mixed_order'] = $isMixedOrder;
                $qrisEntry['items'] = $orderItems;
                $qrisEntry['all_items'] = $orderItems;
                $qrisEntry['groups'] = $activeGroupsInOrder;
                $qrisEntry['group_breakdown'] = array_intersect_key(
                    $allocatedGross,
                    array_flip($activeGroupsInOrder)
                );

                if ($isPending) {
                    $qris['pending_count']++;
                    $qris['pending_amount'] += $orderGross;
                    $qris['pending_orders'][] = $qrisEntry;
                } else {
                    $qris['completed_count']++;
                    $qris['completed_amount'] += $orderGross;
                    $qris['completed_orders'][] = $qrisEntry;
                }
            }
        }

        foreach ($expenses as $exp) {
            $source = self::normalizeGroup($exp['cash_source'] ?? 'utama');
            $summaries[$source]['total_expenses'] += (float) ($exp['amount'] ?? 0);
        }

        foreach (self::GROUPS as $g) {
            $summaries[$g]['gross_sales'] = round($summaries[$g]['gross_sales'], 2);
            $summaries[$g]['total_discount'] = round($summaries[$g]['total_discount'], 2);
            $summaries[$g]['total_tax'] = round($summaries[$g]['total_tax'], 2);
            $summaries[$g]['net_sales'] = round($summaries[$g]['net_sales'], 2);
            $summaries[$g]['cash_sales'] = round($summaries[$g]['cash_sales'], 2);
            $summaries[$g]['non_cash_sales'] = round($summaries[$g]['non_cash_sales'], 2);
            $summaries[$g]['qris_sales'] = round($summaries[$g]['qris_sales'], 2);
            $summaries[$g]['total_cogs'] = round($summaries[$g]['total_cogs'], 2);
            $summaries[$g]['total_expenses'] = round($summaries[$g]['total_expenses'], 2);
            $summaries[$g]['gross_profit'] = round($summaries[$g]['net_sales'] - $summaries[$g]['total_cogs'], 2);
            $summaries[$g]['net_profit'] = round(
                $summaries[$g]['net_sales'] - $summaries[$g]['total_cogs'] - $summaries[$g]['total_expenses'],
                2
            );
            $qris['by_group'][$g]['pending'] = round($qris['by_group'][$g]['pending'], 2);
            $qris['by_group'][$g]['completed'] = round($qris['by_group'][$g]['completed'], 2);
        }

        $qris['pending_amount'] = round($qris['pending_amount'], 2);
        $qris['completed_amount'] = round($qris['completed_amount'], 2);

        return [
            'summaries' => $summaries,
            'orders' => $ordersByGroup,
            'qris' => $qris,
        ];
    }
}
