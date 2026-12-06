<?php
/**
 * Benchmark Akurasi Pencocokan Nota Pembelian pada Katalog Nyata Laksana POS.
 * Menggabungkan produk dari products_data.json + excel_data_pasted.csv + produk undangan/blangko,
 * lalu menguji 5 skenario nota supplier (scan pertama vs scan ulang dengan kamus alias).
 */

require_once __DIR__ . '/../vendor/autoload.php';

use App\Services\PurchaseInvoiceService;

$service = new PurchaseInvoiceService();

// 1. Build realistic ~450-500 product catalog from real store datasets
$catalog = [];
$seenNames = [];

$jsonPath = __DIR__ . '/../database/products_data.json';
if (file_exists($jsonPath)) {
    $jsonData = json_decode((string) file_get_contents($jsonPath), true) ?: [];
    foreach ($jsonData as $p) {
        $key = mb_strtolower(trim((string) ($p['name'] ?? '')), 'UTF-8');
        if ($key === '' || isset($seenNames[$key])) continue;
        $seenNames[$key] = true;
        $catalog[] = [
            'id' => $p['id'],
            'sku' => $p['sku'] ?? '',
            'name' => $p['name'],
            'base_unit' => 'pcs',
            'purchase_price' => (float) ($p['purchase_price'] ?? 0),
            'units' => [],
        ];
    }
}

$csvPath = __DIR__ . '/../database/excel_data_pasted.csv';
if (file_exists($csvPath)) {
    $fh = fopen($csvPath, 'r');
    if ($fh) {
        $header = fgetcsv($fh);
        $i = 1;
        while (($row = fgetcsv($fh)) !== false && count($catalog) < 480) {
            $name = trim((string) ($row[0] ?? ''));
            if ($name === '') continue;
            $key = mb_strtolower($name, 'UTF-8');
            if (isset($seenNames[$key])) continue;
            $seenNames[$key] = true;
            $stokRaw = (string) ($row[1] ?? '');
            $baseUnit = preg_match('/pk/i', $stokRaw) ? 'pak' : 'pcs';
            $catalog[] = [
                'id' => 'csv-' . $i,
                'sku' => trim((string) ($row[3] ?? '')) ?: ('SKU-' . $i),
                'name' => $name,
                'base_unit' => $baseUnit,
                'purchase_price' => is_numeric($row[4] ?? null) ? (float) $row[4] : 0.0,
                'units' => $baseUnit === 'pcs' ? [['unit_name' => 'PAK', 'conversion_factor' => 10]] : [],
            ];
            $i++;
        }
        fclose($fh);
    }
}

// Inject invitation/printing items from user's real sample invoice if not already present
$extraProducts = [
    ['id' => 'inv-plastik-135', 'sku' => 'PL-13521', 'name' => 'Plastik OPP Undangan 13,5x21 cm', 'base_unit' => 'pcs', 'purchase_price' => 80, 'units' => [['unit_name' => 'PAK', 'conversion_factor' => 100]]],
    ['id' => 'inv-blangko-355', 'sku' => 'BLG-R355', 'name' => 'Blangko Undangan Rayya R-355', 'base_unit' => 'pak', 'purchase_price' => 40000, 'units' => []],
    ['id' => 'inv-blangko-356', 'sku' => 'BLG-R356', 'name' => 'Blangko Undangan Rayya R-356', 'base_unit' => 'pak', 'purchase_price' => 42000, 'units' => []],
    ['id' => 'inv-plastik-142', 'sku' => 'PL-14522', 'name' => 'Plastik OPP Undangan 14,5x22 cm', 'base_unit' => 'pcs', 'purchase_price' => 90, 'units' => [['unit_name' => 'PAK', 'conversion_factor' => 100]]],
];
foreach ($extraProducts as $ep) {
    $catalog[] = $ep;
}

// Helper to lookup expected ID by exact name in catalog
$findId = function (string $nameSubstr) use ($catalog): string {
    foreach ($catalog as $c) {
        if (mb_strtolower($c['name'], 'UTF-8') === mb_strtolower($nameSubstr, 'UTF-8')) {
            return $c['id'];
        }
    }
    foreach ($catalog as $c) {
        if (str_contains(mb_strtolower($c['name'], 'UTF-8'), mb_strtolower($nameSubstr, 'UTF-8'))) {
            return $c['id'];
        }
    }
    throw new RuntimeException("Benchmark setup error: product not found -> {$nameSubstr}");
};

// 2. Define multi-scenario benchmark datasets
$scenarios = [
    'S1_Nota_Undangan_DotMatrix' => [
        'supplier' => 'SERBA INDAH PAPER',
        'raw_text' => "SERBA INDAH PAPER\nNo. Dok : JL-SIP-0020256\nTgl. Dok : 30/11/2026\n1 PLASTIK UNDANGAN 13.5 X 21    4 PAK    8,300    33,200\n2 BLANGKO RAYYA 355             4 PAK   41,000   164,000\n3 PLASTIK UND 14.5 X 22 CM      2 PAK    9,200    18,400\n4 BLGK RAYYA R 356              3 PAK   42,000   126,000\nLUNAS\nNett Total   341,600",
        'expected' => [
            'inv-plastik-135',
            'inv-blangko-355',
            'inv-plastik-142',
            'inv-blangko-356',
        ],
    ],
    'S2_Nota_ATK_Singkatan_Supplier' => [
        'supplier' => 'TOKO ATK NUSANTARA',
        'raw_text' => "TOKO ATK NUSANTARA\nNo. Dok : ATK-9910\nTgl. Dok : 04/12/2026\n1 BC 280                     2 LS   240,000   480,000\n2 BC 260                     3 LS   180,000   540,000\n3 BC 155                     5 LS    84,000   420,000\n4 LL B5 50                  10 PK     4,900    49,000\n5 LL B5 100                  6 PK    10,800    64,800\n6 DISP LKB JENIA 2\"          4 PCS   13,500    54,000\n7 DISP LKB JOYKO 3\"          2 PCS   18,000    36,000\n8 GNTG M2000 SM-0680         5 PCS    6,800    34,000\n9 PFR 85 B                   1 PCS   38,000    38,000\n10 SRT PTR A98               4 PCS   22,000    88,000\nNett Total   1,803,800",
        'expected' => [
            $findId('Binderclip 280'),
            $findId('Binderclip 260'),
            $findId('Binderclip 155'),
            $findId('Looseleaf B5 50'),
            $findId('Looseleaf B5 100'),
            $findId('Dispenser Lakban Jenia 2"'),
            $findId('Dispenser lakban Joyko 3"'),
            $findId('Gunting M2000 SM-0680'),
            $findId('Perforator 85 B'),
            $findId('Serutan putar A98'),
        ],
    ],
    'S3_Nota_Paperbag_Kode_Mirip' => [
        'supplier' => 'GROSIR PACKAGING SENTOSA',
        'raw_text' => "GROSIR PACKAGING SENTOSA\nNo. Dok : GPS-2201\n1 PB YW 801-4                10 PCS    5,500    55,000\n2 PB SM 18465-2               8 PCS    7,000    56,000\n3 PB SM 16015-3               8 PCS    7,000    56,000\n4 PB HBD                     20 PCS    3,000    60,000\n5 PB BTK K                   15 PCS    1,200    18,000\n6 PB CKLT K                  15 PCS    1,200    18,000\n7 PB IDUL FITRI              12 PCS    4,000    48,000\n8 PAPER BAG XIMANG H2324-4    6 PCS    6,500    39,000\nGrand Total   350,000",
        'expected' => [
            $findId('Paperbag YW 801-4'),
            $findId('Paperbag SM 18465-2'),
            $findId('Paperbag SM 16015-3'),
            $findId('Paperbag Happy Birthday'),
            $findId('Paperbag batik K'),
            $findId('Paperbag coklat K'),
            $findId('Paperbag Idul fitri'),
            $findId('Paperbag Ximang H-2324-4'),
        ],
    ],
    'S4_Nota_Buku_Quran_Ejaan_Berbeda' => [
        'supplier' => 'PUSTAKA HIDAYAH',
        'raw_text' => "PUSTAKA HIDAYAH\nNo. Dok : PH-442\n1 AL-QURAN AN NUR            3 PCS   120,000   360,000\n2 QRN AL MAJID BSR           4 PCS    90,000   360,000\n3 QRN HVS PLS TGG            5 PCS    25,000   125,000\n4 TRJ RIYADUS SOLIHIN        2 PCS    95,000   190,000\n5 TRJ IHYA ULUMUDDIN         2 PCS    65,000   130,000\n6 TAFSIR JALALAIN            4 PCS    50,000   200,000\nTotal   1,365,000",
        'expected' => [
            $findId("Qur'an AN-NUR"),
            $findId("Qur'an Al Majid Besar"),
            $findId("Qur'an HVS Polos Tanggung"),
            $findId("Terjemah Riyadus Solihin"),
            $findId("Terjemah Ihya Ulumuddin"),
            $findId("Tafsir Jalalain"),
        ],
    ],
    'S5_Nota_Sulit_Ekstrim_Nama_Beda_Jauh' => [
        'supplier' => 'SUPPLIER CAMPURAN',
        'raw_text' => "SUPPLIER CAMPURAN\nNo. Dok : MIX-101\n1 KERTAS BINDER POLOS 50 LBR      5 PAK    5,000    25,000\n2 TAS KERTAS ULANG TAHUN         10 PCS    3,000    30,000\n3 RAUDAN PUTAR ANAK KARAKTER KRM   2 PCS   22,000    44,000\n4 ALAT PEMBOLONG KERTAS NO 85     2 PCS   38,000    76,000\n5 BUKU BULUGUL MARAM KECIL        3 PCS   28,000    84,000\nNett Total   259,000",
        'expected' => [
            $findId('Looseleaf B5 50'),
            $findId('Paperbag Happy Birthday'),
            $findId('Serutan putar Kuromi 889'),
            $findId('Perforator 85 B'),
            $findId('Bulgul Marom'),
        ],
    ],
];

$totalItems = 0;
$parsedCorrectly = 0;
$top1CorrectFirstScan = 0;
$top3CorrectFirstScan = 0;
$autoMatchedCount = 0;
$autoMatchedCorrect = 0;
$reviewCount = 0;
$unmatchedCount = 0;
$falseAutoWrong = [];
$learnedMappings = [];

echo "=================================================================\n";
echo "BENCHMARK PENCOCOKAN NOTA PEMBELIAN LAKSANA POS\n";
echo "Total Produk di Katalog Pengujian: " . count($catalog) . " produk\n";
echo "=================================================================\n\n";

foreach ($scenarios as $name => $sc) {
    $parsed = $service->parseRawInvoiceText($sc['raw_text']);
    $items = $parsed['items'];
    $expected = $sc['expected'];
    $matched = $service->matchInvoiceItems($items, $sc['supplier'], $catalog, []);

    $scTop1 = 0;
    $scTop3 = 0;
    $scAuto = 0;

    echo "[{$name}] Supplier: {$sc['supplier']} | Item: " . count($items) . " | Selisih Total: Rp" . abs($parsed['nett_total'] - $parsed['calculated_total']) . "\n";
    if (count($items) === count($expected)) {
        $parsedCorrectly += count($items);
    }

    foreach ($matched as $i => $m) {
        $totalItems++;
        $expId = $expected[$i];
        $isTop1 = ($m['product_id'] === $expId);
        $inTop3 = false;
        foreach (array_slice($m['candidates'], 0, 3) as $c) {
            if ($c['product_id'] === $expId) {
                $inTop3 = true;
                break;
            }
        }

        if ($isTop1) {
            $top1CorrectFirstScan++;
            $scTop1++;
        }
        if ($inTop3) {
            $top3CorrectFirstScan++;
            $scTop3++;
        }

        if ($m['match_status'] === 'matched') {
            $autoMatchedCount++;
            $scAuto++;
            if ($isTop1) {
                $autoMatchedCorrect++;
            } else {
                $falseAutoWrong[] = "{$m['raw_name']} -> salah tebak '{$m['product_name']}' (conf: {$m['confidence']})";
            }
        } elseif ($m['match_status'] === 'review') {
            $reviewCount++;
        } else {
            $unmatchedCount++;
        }

        // Simulate user confirming/mapping once for Repeat Order test
        $learnedMappings[] = [
            'supplier_name_normalized' => $service->normalizeSupplierName($sc['supplier']),
            'raw_item_name' => $m['raw_name'],
            'normalized_item_name' => $service->normalizeItemName($m['raw_name']),
            'product_id' => $expId,
            'invoice_unit' => $m['invoice_unit'],
            'conversion_factor' => 1,
        ];

        $flag = $isTop1 ? 'OK' : ($inTop3 ? 'TOP3' : 'MISS');
        echo sprintf(
            "  - %-32s => %-32s | %-9s | conf %.2f | %s\n",
            substr($m['raw_name'], 0, 32),
            substr($m['product_name'] ?: '(tidak ada)', 0, 32),
            $m['match_status'],
            $m['confidence'],
            $flag
        );
    }
    echo "  -> Akurasi Top-1 Scan Pertama: {$scTop1}/" . count($items) . " | Top-3: {$scTop3}/" . count($items) . " | Auto-Hijau: {$scAuto}\n\n";
}

// Repeat Order Test using learned mappings
$repeatCorrect = 0;
foreach ($scenarios as $sc) {
    $parsed = $service->parseRawInvoiceText($sc['raw_text']);
    $matchedRepeat = $service->matchInvoiceItems($parsed['items'], $sc['supplier'], $catalog, $learnedMappings);
    foreach ($matchedRepeat as $i => $m) {
        if ($m['product_id'] === $sc['expected'][$i] && $m['match_status'] === 'matched' && $m['match_source'] === 'alias') {
            $repeatCorrect++;
        }
    }
}

echo "=================================================================\n";
echo "RINGKASAN HASIL PENGUJIAN ({$totalItems} baris dari 5 skenario)\n";
echo "-----------------------------------------------------------------\n";
echo sprintf("Parsing Kolom Nota & Hitung Total : %d/%d (%.1f%%)\n", $parsedCorrectly, $totalItems, ($parsedCorrectly / $totalItems) * 100);
echo sprintf("Scan ke-1 Top-1 Akurat            : %d/%d (%.1f%%)\n", $top1CorrectFirstScan, $totalItems, ($top1CorrectFirstScan / $totalItems) * 100);
echo sprintf("Scan ke-1 Masuk Kandidat Top-3    : %d/%d (%.1f%%)\n", $top3CorrectFirstScan, $totalItems, ($top3CorrectFirstScan / $totalItems) * 100);
echo sprintf("Status Hijau (Auto) Akurat        : %d/%d (%.1f%%)\n", $autoMatchedCorrect, max(1, $autoMatchedCount), $autoMatchedCount > 0 ? ($autoMatchedCorrect / $autoMatchedCount) * 100 : 0);
echo sprintf("Perlu Cek (Kuning)                : %d baris\n", $reviewCount);
echo sprintf("Belum Dikenali (Merah)            : %d baris\n", $unmatchedCount);
echo sprintf("Salah Auto-Match (False Positive) : %d baris\n", count($falseAutoWrong));
if (!empty($falseAutoWrong)) {
    foreach ($falseAutoWrong as $fw) {
        echo "   * {$fw}\n";
    }
}
echo sprintf("Scan ke-2+ (Dengan Kamus Alias)   : %d/%d (%.1f%%)\n", $repeatCorrect, $totalItems, ($repeatCorrect / $totalItems) * 100);
echo "=================================================================\n";
