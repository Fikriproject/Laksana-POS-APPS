<?php
/**
 * Purchase Invoice Service
 * Menangani scan/parsing nota pembelian supplier, pencocokan nama barang
 * (Kamus Alias + Normalisasi Kode/Ukuran + Fuzzy Matching + AI Vision),
 * konversi satuan beli -> stok eceran, dan pencatatan stok masuk massal.
 */

namespace App\Services;

use PDO;
use App\Models\Product;
use App\Models\InventoryLog;
use App\Models\Supplier;
use App\Config\TenantContext;

class PurchaseInvoiceService
{
    private ?PDO $db;
    private ?Product $productModel;
    private ?InventoryLog $inventoryLogModel;
    private ?Supplier $supplierModel;

    private const ABBREVIATION_MAP = [
        'grg' => 'goreng',
        'myk' => 'minyak',
        'gl' => 'gula',
        'plstk' => 'plastik',
        'plst' => 'plastik',
        'opp' => 'plastik',
        'und' => 'undangan',
        'undg' => 'undangan',
        'undgn' => 'undangan',
        'blg' => 'blangko',
        'blgk' => 'blangko',
        'blngk' => 'blangko',
        'll' => 'looseleaf',
        'lleaf' => 'looseleaf',
        'lsleaf' => 'looseleaf',
        'pb' => 'paperbag',
        'pbag' => 'paperbag',
        'bc' => 'binderclip',
        'bclip' => 'binderclip',
        'disp' => 'dispenser',
        'lkb' => 'lakban',
        'lkbn' => 'lakban',
        'srt' => 'serutan',
        'srtn' => 'serutan',
        'ptr' => 'putar',
        'pfr' => 'perforator',
        'perf' => 'perforator',
        'gnt' => 'gunting',
        'gntg' => 'gunting',
        'kcl' => 'kecil',
        'bsr' => 'besar',
        'tgg' => 'tanggung',
        'spr' => 'super',
        'btk' => 'batik',
        'cklt' => 'coklat',
        'ckt' => 'coklat',
        'pls' => 'polos',
        'hbd' => 'happy birthday',
        'trj' => 'terjemah',
        'terj' => 'terjemah',
        'trjmh' => 'terjemah',
        'qrn' => 'quran',
        'alquran' => 'quran',
        'lmp' => 'lampu',
        'btr' => 'baterai',
        'spdl' => 'spidol',
        'pnsl' => 'pensil',
        'plpn' => 'pulpen',
        'bp' => 'pulpen',
        'bk' => 'buku',
        'krt' => 'kertas',
        'amp' => 'amplop',
        'ampl' => 'amplop',
        'mika' => 'mika',
    ];

    private const COMPOUND_REPLACEMENTS = [
        'loose leaf' => 'looseleaf',
        'paper bag' => 'paperbag',
        'binder clip' => 'binderclip',
        'al quran' => 'quran',
        'al-quran' => 'quran',
        'qur\'an' => 'quran',
        'qur’an' => 'quran',
        'idul fitri' => 'idulfitri',
        'happy birthday' => 'happybirthday',
    ];

    private const IGNORED_TAIL_UNITS = [
        'pcs', 'pc', 'bh', 'buah', 'lembar', 'lbr', 'pak', 'pk', 'pack',
        'dus', 'ctn', 'krt', 'karton', 'box', 'bx', 'ls', 'lsn', 'lusin',
        'rim', 'zak', 'sak', 'bal', 'roll', 'rol', 'set', 'unit', 'btl', 'pch'
    ];

    public function __construct(
        ?PDO $db = null,
        ?Product $productModel = null,
        ?InventoryLog $inventoryLogModel = null,
        ?Supplier $supplierModel = null
    ) {
        $this->db = $db;
        $this->productModel = $productModel;
        $this->inventoryLogModel = $inventoryLogModel;
        $this->supplierModel = $supplierModel;
    }

    /**
     * Normalisasi string untuk pencarian & kamus alias.
     */
    public function normalizeItemName(string $text): string
    {
        $s = mb_strtolower(trim($text), 'UTF-8');
        if ($s === '') {
            return '';
        }

        foreach (self::COMPOUND_REPLACEMENTS as $from => $to) {
            $s = str_replace($from, $to, $s);
        }

        // Normalize decimal commas like 13,5 -> 13.5
        $s = preg_replace('/(\d),(\d)/', '$1.$2', $s) ?? $s;
        // Normalize dimensions like 13.5 X 21 or 13.5 * 21 -> 13.5x21
        $s = preg_replace('/(\d+(?:\.\d+)?)\s*[x×\*]\s*(\d+(?:\.\d+)?)/i', '$1x$2', $s) ?? $s;
        // Strip optional cm/mm suffix directly attached to dimensions
        $s = preg_replace('/(\d+(?:\.\d+)?x\d+(?:\.\d+)?)\s*(?:cm|mm)\b/i', '$1', $s) ?? $s;
        // Normalize inch notation like 2" or 3" -> 2inch
        $s = preg_replace('/(\d+(?:\.\d+)?)\s*(?:"|inch|inchi|inc)\b/i', '$1inch', $s) ?? $s;
        // Normalize apostrophes and letter-only hyphens (e.g. "an-nur" -> "an nur"), while keeping model-code hyphens like "18465-2" or "sm-0680"
        $s = preg_replace('/([a-z])\s*-\s*([a-z])/i', '$1 $2', $s) ?? $s;
        $s = preg_replace('/([a-z0-9])\s*-\s*(\d)/i', '$1-$2', $s) ?? $s;
        $s = preg_replace('/(\d)\s*-\s*([a-z0-9])/i', '$1-$2', $s) ?? $s;

        // Replace non-alphanumeric except dot inside numbers and hyphen
        $s = preg_replace('/[^a-z0-9.\-]+/', ' ', $s) ?? $s;
        $s = preg_replace('/(?<!\d)\.(?!\d)/', ' ', $s) ?? $s;
        $s = preg_replace('/\s+/', ' ', trim($s)) ?? '';

        return $s;
    }

    public function normalizeSupplierName(string $name): string
    {
        $s = mb_strtolower(trim($name), 'UTF-8');
        $s = preg_replace('/[^a-z0-9]+/', ' ', $s) ?? $s;
        return trim(preg_replace('/\s+/', ' ', $s) ?? '');
    }

    /**
     * Ekspansi singkatan ritel Indonesia & hapus kata satuan pembungkus di ekor jika bukan bagian nama inti.
     */
    public function expandNormalizedTokens(string $normalized, bool $stripPackagingUnits = true): array
    {
        if ($normalized === '') {
            return [];
        }

        $rawTokens = explode(' ', $normalized);
        $tokens = [];

        foreach ($rawTokens as $tok) {
            if ($tok === '') continue;

            // Remove pure numeric pack count annotations like 40 or 100 ONLY if handled separately? No, keep numbers!
            if ($stripPackagingUnits && in_array($tok, self::IGNORED_TAIL_UNITS, true)) {
                continue;
            }

            if (isset(self::ABBREVIATION_MAP[$tok])) {
                $expanded = explode(' ', self::ABBREVIATION_MAP[$tok]);
                foreach ($expanded as $ex) {
                    $tokens[] = $ex;
                }
            } else {
                $tokens[] = $tok;
            }
        }

        // Re-join any newly formed compounds (e.g., "paper" "bag" or "loose" "leaf")
        $joined = implode(' ', $tokens);
        foreach (self::COMPOUND_REPLACEMENTS as $from => $to) {
            $joined = str_replace($from, $to, $joined);
        }

        $finalTokens = array_values(array_filter(explode(' ', $joined), fn($t) => $t !== ''));
        return $finalTokens;
    }

    /**
     * Ekstrak kode seri / angka / ukuran produk (misal: 355, 13.5x21, 18465-2, 280, 2inch, b5, dl50).
     */
    public function extractModelCodes(string $normalized): array
    {
        $codes = [];
        $parts = explode(' ', $normalized);
        foreach ($parts as $p) {
            if ($p === '') continue;
            // Match dimensions (13.5x21), alphanumeric codes with digits (18465-2, sm-0680, b5, a4, dl50, 2inch, r-355), or pure digits (355, 280)
            if (preg_match('/\d/', $p)) {
                // Canonical without hyphen for variant comparison like SM-0680 vs SM0680
                $clean = str_replace('-', '', $p);
                $codes[$clean] = true;

                // Also extract trailing numeric part for prefix variants like R-355 vs 355
                if (preg_match('/^[a-z]{1,2}-?(\d{2,})$/', $clean, $m)) {
                    $codes[$m[1]] = true;
                }
            }
        }
        return array_keys($codes);
    }

    /**
     * Parse angka nominal / qty format Indonesia maupun dot-matrix koma (8,300 atau 8.300).
     */
    public function parseNumber(string $raw): float
    {
        $s = trim(str_ireplace(['Rp', 'IDR', ' '], '', $raw));
        if ($s === '') return 0.0;

        // Pattern 33,200.00 or 33.200,00
        if (preg_match('/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/', $s)) {
            return (float) str_replace(',', '', $s);
        }
        if (preg_match('/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/', $s)) {
            $s = str_replace('.', '', $s);
            $s = str_replace(',', '.', $s);
            return (float) $s;
        }
        // Single separator with 3 digits after -> thousands separator
        if (preg_match('/^\d+[.,]\d{3}$/', $s)) {
            return (float) str_replace(['.', ','], '', $s);
        }

        return (float) str_replace(',', '.', $s);
    }

    /**
     * Parser teks nota pembelian deterministik (mendukung format tabel dot-matrix, spasi/tab, pipa, dan nota WA).
     */
    public function parseRawInvoiceText(string $rawText): array
    {
        $lines = preg_split('/\r\n|\r|\n/', trim($rawText)) ?: [];
        $supplierName = '';
        $docNumber = '';
        $docDate = '';
        $isPaid = true;
        $nettTotal = null;
        $items = [];

        $unitPattern = 'PAK|PK|PACK|PCS|PC|DUS|CTN|KRT|KARTON|LSN|LS|LUSIN|BOX|BX|RIM|ZAK|SAK|BAL|ROL|ROLL|LBR|LEMBAR|SET|BTL|PCH';

        foreach ($lines as $idx => $rawLine) {
            $line = trim($rawLine);
            if ($line === '') continue;

            // Detect supplier name in first few lines if all caps header or labeled Supplier:
            if (preg_match('/^(?:Supplier|Toko|Distributor)\s*[:\-]\s*(.+)$/i', $line, $m)) {
                $supplierName = trim($m[1]);
                continue;
            }
            if ($supplierName === '' && $idx <= 2 && preg_match('/^[A-Z0-9\s\.\-&]{4,}$/', $line)
                && !preg_match('/^(NOTA|FAKTUR|INVOICE|NO\.?\s*DOK|TGL|PELANGGAN)/i', $line)) {
                $supplierName = trim($line);
                continue;
            }

            // Detect Doc Number
            if ($docNumber === '' && preg_match('/(?:No\.?\s*Dok(?:umen)?|No\.?\s*Nota|No\.?\s*Faktur|Invoice(?:\s*No)?)\s*[:\-]\s*([A-Z0-9\-\/\.]+)/i', $line, $m)) {
                $docNumber = trim($m[1]);
            }

            // Detect Date (DD/MM/YYYY or YYYY-MM-DD or DD-MM-YYYY)
            if ($docDate === '' && preg_match('/(?:Tgl\.?(?:\s*Dok)?|Tanggal|Date)\s*[:\-]?\s*(\d{2}[\/\-]\d{2}[\/\-]\d{4}|\d{4}[\/\-]\d{2}[\/\-]\d{2})/i', $line, $m)) {
                $docDate = $this->normalizeDateString($m[1]);
            } elseif ($docDate === '' && preg_match('/\b(\d{2}\/\d{2}\/\d{4})\b/', $line, $m)) {
                $docDate = $this->normalizeDateString($m[1]);
            }

            // Detect Payment status
            if (preg_match('/\b(HUTANG|TEMPO|KREDIT|BELUM LUNAS)\b/i', $line)) {
                $isPaid = false;
            } elseif (preg_match('/\bLUNAS\b/i', $line)) {
                $isPaid = true;
            }

            // Detect Nett Total / Grand Total
            if (preg_match('/(?:Nett\s*Total|Grand\s*Total|Total\s*Netto|Total\s*Bayar|Jumlah\s*Total|^Total)\s*[:=\-]?\s*(?:Rp\.?\s*)?([\d\.,]+)\s*$/i', $line, $m)) {
                $parsedTotal = $this->parseNumber($m[1]);
                if ($parsedTotal > 0) {
                    $nettTotal = $parsedTotal;
                }
                continue;
            }

            // Skip header / metadata / signature lines
            if (preg_match('/^(?:No\.?\s*Nama\s*Barang|Nama\s*Barang|No\.?\s*Dok|Termin|Kode\s*Sales|Nama\s*Sales|User\b|Pelanggan|Telp|Penerima|Ka\s*Pro|Kasir|Tanggal\s*Cetak|Total\s*Halaman|NOTA\s*PENJUALAN|ACC\b|LUNAS\b|[-=_]{3,})/i', $line)) {
                continue;
            }

            // Pattern A: Pipe or Tab delimited: "Name | 4 PAK | 8,300 | 33,200" or "Name\t4\tPAK\t8300\t33200"
            $parsedItem = $this->parseItemLine($line, $unitPattern);
            if ($parsedItem !== null) {
                $items[] = $parsedItem;
            }
        }

        $calcTotal = 0.0;
        foreach ($items as $it) {
            $calcTotal += $it['subtotal'];
        }
        if ($nettTotal === null) {
            $nettTotal = $calcTotal;
        }

        return [
            'supplier_name' => $supplierName,
            'doc_number' => $docNumber,
            'doc_date' => $docDate ?: date('Y-m-d'),
            'is_paid' => $isPaid,
            'nett_total' => round($nettTotal, 2),
            'calculated_total' => round($calcTotal, 2),
            'items' => $items,
        ];
    }

    private function parseItemLine(string $line, string $unitPattern): ?array
    {
        // Clean optional leading line number like "1 " or "1. " or "01 | "
        $clean = preg_replace('/^\s*\d{1,3}(?:[\.\)]|\s+|\s*\|\s*)(?=[A-Za-z])/', '', $line) ?? $line;

        // Delimited format (| or tab)
        if (str_contains($clean, '|') || str_contains($clean, "\t")) {
            $cols = preg_split('/\s*\|\s*|\t+/', trim($clean)) ?: [];
            $cols = array_values(array_filter(array_map('trim', $cols), fn($c) => $c !== ''));
            if (count($cols) >= 2) {
                $name = $cols[0];
                $qty = 1;
                $unit = 'pcs';
                $numbers = [];
                foreach (array_slice($cols, 1) as $c) {
                    if (preg_match('/^(\d+)\s*(' . $unitPattern . ')?$/i', $c, $qm)) {
                        $qty = max(1, (int) $qm[1]);
                        if (!empty($qm[2])) $unit = strtoupper($qm[2]);
                    } elseif (preg_match('/^(?:Rp\.?\s*)?([\d\.,]+)$/i', $c, $nm)) {
                        $numbers[] = $this->parseNumber($nm[1]);
                    } elseif (preg_match('/^(\d+)\s+(' . $unitPattern . ')\s+@?\s*(?:Rp\.?\s*)?([\d\.,]+)$/i', $c, $mix)) {
                        $qty = max(1, (int) $mix[1]);
                        $unit = strtoupper($mix[2]);
                        $numbers[] = $this->parseNumber($mix[3]);
                    }
                }
                if (!empty($numbers) || $qty > 0) {
                    $unitPrice = count($numbers) >= 2 ? $numbers[0] : (count($numbers) === 1 ? $numbers[0] : 0.0);
                    $subtotal = count($numbers) >= 2 ? $numbers[count($numbers) - 1] : ($qty * $unitPrice);
                    if (count($numbers) === 1 && $qty > 1 && $unitPrice > 0) {
                        // Heuristic: if single number matches clean division wait — assume unit_price unless marked total
                        $subtotal = $qty * $unitPrice;
                    }
                    return [
                        'raw_name' => $name,
                        'qty' => $qty,
                        'unit' => $unit,
                        'unit_price' => round($unitPrice, 2),
                        'subtotal' => round($subtotal, 2),
                    ];
                }
            }
        }

        // Pattern B: Dot-matrix / space columns with Qty+Unit followed by UnitPrice and optional Subtotal
        // e.g.: "PLASTIK UNDANGAN 13.5 X 21    4 PAK    8,300    33,200"
        // or:   "BLANGKO RAYYA 355   4 PAK   41,000"
        $regexFull = '/^(.+?)\s+(\d+)\s*(' . $unitPattern . ')\s+(?:@?\s*(?:Rp\.?\s*)?)([\d\.,]+)(?:\s+(?:=\s*)?(?:Rp\.?\s*)?([\d\.,]+))?\s*$/i';
        if (preg_match($regexFull, $clean, $m)) {
            $name = trim($m[1]);
            $qty = max(1, (int) $m[2]);
            $unit = strtoupper(trim($m[3]));
            $price = $this->parseNumber($m[4]);
            $subtotal = !empty($m[5]) ? $this->parseNumber($m[5]) : ($qty * $price);
            return [
                'raw_name' => $name,
                'qty' => $qty,
                'unit' => $unit,
                'unit_price' => round($price, 2),
                'subtotal' => round($subtotal, 2),
            ];
        }

        // Pattern C: "Name  4x  @8300 = 33200" or "Name  4 PAK"
        $regexSimple = '/^(.+?)\s+(\d+)\s*(' . $unitPattern . ')\s*$/i';
        if (preg_match($regexSimple, $clean, $m)) {
            return [
                'raw_name' => trim($m[1]),
                'qty' => max(1, (int) $m[2]),
                'unit' => strtoupper(trim($m[3])),
                'unit_price' => 0.0,
                'subtotal' => 0.0,
            ];
        }

        return null;
    }

    private function normalizeDateString(string $dateStr): string
    {
        if (preg_match('/^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/', $dateStr, $m)) {
            return "{$m[3]}-{$m[2]}-{$m[1]}";
        }
        return str_replace('/', '-', $dateStr);
    }

    /**
     * Hitung skor kemiripan antara nama barang di nota dengan 1 produk di database POS.
     *
     * @return array{score: float, matched_codes: array, conflicting_codes: array}
     */
    public function scoreProductMatch(string $rawItemName, array $product): array
    {
        $normQuery = $this->normalizeItemName($rawItemName);
        $normProduct = $this->normalizeItemName((string) ($product['name'] ?? ''));
        $skuNorm = mb_strtolower(trim((string) ($product['sku'] ?? '')), 'UTF-8');

        if ($normQuery === '' || $normProduct === '') {
            return ['score' => 0.0, 'matched_codes' => [], 'conflicting_codes' => []];
        }

        // Exact normalized name or authentic SKU match inside query (skip short 1-3 char alpha category tags like "AN", "SS")
        if ($normQuery === $normProduct) {
            return ['score' => 1.0, 'matched_codes' => ['exact'], 'conflicting_codes' => [], 'token_f1' => 1.0];
        }
        $isDistinctSku = $skuNorm !== '' && (strlen($skuNorm) >= 4 || (strlen($skuNorm) >= 2 && preg_match('/\d/', $skuNorm)));
        if ($isDistinctSku && preg_match('/\b' . preg_quote($skuNorm, '/') . '\b/i', $normQuery)) {
            return ['score' => 0.96, 'matched_codes' => ['sku:' . $skuNorm], 'conflicting_codes' => [], 'token_f1' => 1.0];
        }

        $qTokens = $this->expandNormalizedTokens($normQuery, true);
        $pTokens = $this->expandNormalizedTokens($normProduct, true);

        if (empty($qTokens) || empty($pTokens)) {
            return ['score' => 0.0, 'matched_codes' => [], 'conflicting_codes' => [], 'token_f1' => 0.0];
        }

        $qExpandedStr = implode(' ', $qTokens);
        $pExpandedStr = implode(' ', $pTokens);

        if ($qExpandedStr === $pExpandedStr) {
            return ['score' => 0.98, 'matched_codes' => ['expanded_exact'], 'conflicting_codes' => [], 'token_f1' => 1.0];
        }

        // 1. Token Jaccard & Asymmetric Coverage (handles abbreviations/substrings/fuzzy char typos)
        $matchedWeight = 0.0;
        $exactTokenMatches = 0;
        foreach ($qTokens as $qt) {
            $bestTokSim = 0.0;
            foreach ($pTokens as $pt) {
                if ($qt === $pt) {
                    $bestTokSim = 1.0;
                    $exactTokenMatches++;
                    break;
                }
                // Prefix match for abbreviations like "plst" -> "plastik" or "disp" -> "dispenser"
                if (strlen($qt) >= 3 && strlen($pt) >= 3) {
                    if (str_starts_with($pt, $qt) || str_starts_with($qt, $pt)) {
                        $ratio = min(strlen($qt), strlen($pt)) / max(strlen($qt), strlen($pt));
                        $bestTokSim = max($bestTokSim, 0.72 + (0.23 * $ratio));
                    } else {
                        similar_text($qt, $pt, $pct);
                        if ($pct >= 72) {
                            $bestTokSim = max($bestTokSim, ($pct / 100.0) * 0.90);
                        }
                    }
                }
            }
            $matchedWeight += $bestTokSim;
        }

        $qCoverage = $matchedWeight / count($qTokens);
        $pMatchedWeight = 0.0;
        foreach ($pTokens as $pt) {
            $bestTokSim = 0.0;
            foreach ($qTokens as $qt) {
                if ($qt === $pt) {
                    $bestTokSim = 1.0;
                    break;
                }
                if (strlen($qt) >= 3 && strlen($pt) >= 3) {
                    if (str_starts_with($pt, $qt) || str_starts_with($qt, $pt)) {
                        $ratio = min(strlen($qt), strlen($pt)) / max(strlen($qt), strlen($pt));
                        $bestTokSim = max($bestTokSim, 0.72 + (0.23 * $ratio));
                    } else {
                        similar_text($qt, $pt, $pct);
                        if ($pct >= 72) {
                            $bestTokSim = max($bestTokSim, ($pct / 100.0) * 0.90);
                        }
                    }
                }
            }
            $pMatchedWeight += $bestTokSim;
        }
        $pCoverage = $pMatchedWeight / count($pTokens);
        $tokenF1 = ($qCoverage + $pCoverage) > 0 ? (2 * $qCoverage * $pCoverage) / ($qCoverage + $pCoverage) : 0.0;

        // 2. Full string similarity (Dice/similar_text)
        similar_text($qExpandedStr, $pExpandedStr, $charPct);
        $charSim = $charPct / 100.0;

        $baseScore = (0.62 * $tokenF1) + (0.38 * $charSim);

        // 3. Model Code / Dimension Boosting & Conflict Penalty
        $qCodes = $this->extractModelCodes($qExpandedStr);
        $pCodes = $this->extractModelCodes($pExpandedStr);

        $matchedCodes = [];
        $conflictingCodes = [];

        if (!empty($qCodes) && !empty($pCodes)) {
            $qCodeSet = array_flip($qCodes);
            $pCodeSet = array_flip($pCodes);

            foreach ($qCodes as $qc) {
                if (isset($pCodeSet[$qc])) {
                    $matchedCodes[] = $qc;
                } else {
                    $conflictingCodes[] = $qc;
                }
            }

            if (!empty($matchedCodes) && empty($conflictingCodes)) {
                $baseScore += 0.18 * (0.4 + 0.6 * $tokenF1);
            } elseif (!empty($matchedCodes) && !empty($conflictingCodes)) {
                // Partial code match e.g. B5 matched, 50 vs 100 conflicted
                $baseScore -= 0.16;
            } else {
                // Numeric codes completely disagree (e.g. Binderclip 280 vs 260)
                $baseScore -= 0.34;
            }
        } elseif (!empty($qCodes) xor !empty($pCodes)) {
            // One has a specific numeric code and the other does not
            $baseScore -= 0.08;
        }

        // First core word alignment bonus
        if ($qTokens[0] === $pTokens[0]) {
            $baseScore += 0.05;
        }

        $finalScore = max(0.0, min(0.95, round($baseScore, 4)));

        return [
            'score' => $finalScore,
            'matched_codes' => $matchedCodes,
            'conflicting_codes' => $conflictingCodes,
            'token_f1' => round($tokenF1, 4),
        ];
    }

    /**
     * Cocokkan seluruh baris nota dengan Kamus Alias + Daftar Produk POS.
     *
     * @param array $rawItems  Baris item hasil ekstraksi/parsing
     * @param string $supplierName Nama supplier pada nota
     * @param array $products Daftar produk POS (masing-masing punya id, sku, name, base_unit, purchase_price, units[])
     * @param array $mappings Daftar mapping dari supplier_product_mappings
     */
    public function matchInvoiceItems(array $rawItems, string $supplierName, array $products, array $mappings = []): array
    {
        $normSupplier = $this->normalizeSupplierName($supplierName);

        // Index products by id for fast lookup
        $productsById = [];
        foreach ($products as $p) {
            if (!empty($p['id'])) {
                $productsById[$p['id']] = $p;
            }
        }

        // Index mappings: supplier-specific first, then global by normalized item name
        $supplierMapIndex = [];
        $globalMapIndex = [];
        foreach ($mappings as $m) {
            $itemKey = (string) ($m['normalized_item_name'] ?? $this->normalizeItemName((string) ($m['raw_item_name'] ?? '')));
            if ($itemKey === '') continue;
            $supKey = (string) ($m['supplier_name_normalized'] ?? '');
            if ($normSupplier !== '' && $supKey === $normSupplier) {
                $supplierMapIndex[$itemKey] = $m;
            }
            if (!isset($globalMapIndex[$itemKey])) {
                $globalMapIndex[$itemKey] = $m;
            }
        }

        $results = [];

        foreach ($rawItems as $rowIdx => $item) {
            $rawName = trim((string) ($item['raw_name'] ?? ''));
            $qty = max(1, (int) ($item['qty'] ?? 1));
            $invoiceUnit = strtoupper(trim((string) ($item['unit'] ?? 'PCS')));
            $unitPrice = (float) ($item['unit_price'] ?? 0);
            $subtotal = (float) ($item['subtotal'] ?? ($qty * $unitPrice));
            if ($unitPrice <= 0 && $subtotal > 0 && $qty > 0) {
                $unitPrice = round($subtotal / $qty, 2);
            }

            $normItem = $this->normalizeItemName($rawName);
            $matchedMapping = $supplierMapIndex[$normItem] ?? ($globalMapIndex[$normItem] ?? null);

            if ($matchedMapping && isset($productsById[$matchedMapping['product_id']])) {
                $prod = $productsById[$matchedMapping['product_id']];
                $conv = max(1, (int) ($matchedMapping['conversion_factor'] ?? 1));
                $results[] = [
                    'row_index' => $rowIdx,
                    'raw_name' => $rawName,
                    'qty' => $qty,
                    'invoice_unit' => $invoiceUnit,
                    'unit_price' => $unitPrice,
                    'subtotal' => $subtotal,
                    'product_id' => $prod['id'],
                    'product_name' => $prod['name'],
                    'product_sku' => $prod['sku'] ?? '',
                    'base_unit' => $prod['base_unit'] ?? 'pcs',
                    'current_purchase_price' => (float) ($prod['purchase_price'] ?? 0),
                    'conversion_factor' => $conv,
                    'stock_qty_added' => $qty * $conv,
                    'cost_per_base_unit' => round($unitPrice / $conv, 2),
                    'confidence' => 1.0,
                    'match_source' => 'alias',
                    'match_status' => 'matched',
                    'candidates' => [[
                        'product_id' => $prod['id'],
                        'name' => $prod['name'],
                        'sku' => $prod['sku'] ?? '',
                        'base_unit' => $prod['base_unit'] ?? 'pcs',
                        'purchase_price' => (float) ($prod['purchase_price'] ?? 0),
                        'score' => 1.0,
                    ]],
                ];
                continue;
            }

            // Score against all active products
            $scored = [];
            foreach ($products as $prod) {
                $eval = $this->scoreProductMatch($rawName, $prod);
                if ($eval['score'] > 0.15) {
                    $scored[] = [
                        'product' => $prod,
                        'score' => $eval['score'],
                        'token_f1' => $eval['token_f1'] ?? 0.0,
                        'matched_codes' => $eval['matched_codes'],
                        'conflicting_codes' => $eval['conflicting_codes'],
                    ];
                }
            }

            usort($scored, fn($a, $b) => $b['score'] <=> $a['score']);
            $topCandidates = array_slice($scored, 0, 5);

            $candidatesOut = array_map(fn($c) => [
                'product_id' => $c['product']['id'],
                'name' => $c['product']['name'],
                'sku' => $c['product']['sku'] ?? '',
                'base_unit' => $c['product']['base_unit'] ?? 'pcs',
                'purchase_price' => (float) ($c['product']['purchase_price'] ?? 0),
                'score' => $c['score'],
            ], $topCandidates);

            $best = $topCandidates[0] ?? null;
            $secondScore = isset($topCandidates[1]) ? $topCandidates[1]['score'] : 0.0;
            $bestScore = $best ? $best['score'] : 0.0;
            $bestTokenF1 = $best ? ($best['token_f1'] ?? 0.0) : 0.0;
            $gap = $bestScore - $secondScore;

            $matchStatus = 'unmatched';
            $matchSource = 'fuzzy';
            $selectedProduct = null;

            if ($best && ($bestScore >= 0.90 || ($bestScore >= 0.74 && $bestTokenF1 >= 0.58 && $gap >= 0.08))) {
                $matchStatus = 'matched';
                $matchSource = $bestScore >= 0.96 ? 'exact' : 'fuzzy';
                $selectedProduct = $best['product'];
            } elseif ($best && $bestScore >= 0.45) {
                $matchStatus = 'review';
                $selectedProduct = $best['product'];
            }

            $conv = 1;
            if ($selectedProduct) {
                $conv = $this->inferConversionFactor($selectedProduct, $invoiceUnit);
            }

            $results[] = [
                'row_index' => $rowIdx,
                'raw_name' => $rawName,
                'qty' => $qty,
                'invoice_unit' => $invoiceUnit,
                'unit_price' => $unitPrice,
                'subtotal' => $subtotal,
                'product_id' => $selectedProduct['id'] ?? null,
                'product_name' => $selectedProduct['name'] ?? '',
                'product_sku' => $selectedProduct['sku'] ?? '',
                'base_unit' => $selectedProduct['base_unit'] ?? 'pcs',
                'current_purchase_price' => (float) ($selectedProduct['purchase_price'] ?? 0),
                'conversion_factor' => $conv,
                'stock_qty_added' => $qty * $conv,
                'cost_per_base_unit' => $conv > 0 ? round($unitPrice / $conv, 2) : $unitPrice,
                'confidence' => $bestScore,
                'match_source' => $matchSource,
                'match_status' => $matchStatus,
                'candidates' => $candidatesOut,
            ];
        }

        return $results;
    }

    private function inferConversionFactor(array $product, string $invoiceUnit): int
    {
        $uNorm = strtolower(trim($invoiceUnit));
        $baseNorm = strtolower(trim((string) ($product['base_unit'] ?? 'pcs')));
        if ($uNorm === '' || $uNorm === $baseNorm) {
            return 1;
        }

        // Normalize synonyms e.g. pk == pak, lsn == lusin
        $unitAliases = [
            'pk' => 'pak',
            'pack' => 'pak',
            'ls' => 'lusin',
            'lsn' => 'lusin',
            'krt' => 'dus',
            'ctn' => 'dus',
            'karton' => 'dus',
        ];
        $target = $unitAliases[$uNorm] ?? $uNorm;
        $baseCanonical = $unitAliases[$baseNorm] ?? $baseNorm;
        if ($target === $baseCanonical) {
            return 1;
        }

        if (!empty($product['units']) && is_array($product['units'])) {
            foreach ($product['units'] as $pu) {
                $puName = strtolower(trim((string) ($pu['unit_name'] ?? '')));
                $puCanonical = $unitAliases[$puName] ?? $puName;
                if ($puName === $uNorm || $puCanonical === $target) {
                    return max(1, (int) ($pu['conversion_factor'] ?? 1));
                }
            }
        }

        return 1;
    }

    /**
     * Scan nota dari foto (Gemini Vision) atau teks mentah, lalu langsung cocokan ke katalog & kamus alias.
     */
    public function scanAndMatch(?string $imageBase64, ?string $mimeType, ?string $rawText, ?string $supplierHint = null, ?string $customApiKey = null): array
    {
        $products = $this->loadAllActiveProductsWithUnits();
        $mappings = $this->loadAllMappings();

        $parsed = null;
        $extractionMode = 'text';

        if (!empty($imageBase64)) {
            $dbStoredKey = $this->getStoredSetting('gemini_api_key');
            $usingPlatformQuota = empty(trim((string) $customApiKey)) && $dbStoredKey === '';
            if ($usingPlatformQuota) {
                $this->assertAiScanQuotaAvailable();
            }

            $apiKey = $this->resolveGeminiApiKey($customApiKey);
            if ($apiKey === '') {
                throw new \Exception('GEMINI_API_KEY belum tersimpan di server. Silakan masukkan dan simpan sekali pada halaman Scan Nota.');
            }
            $parsed = $this->extractWithGeminiVision($imageBase64, $mimeType ?: 'image/jpeg', $products, $apiKey);
            $extractionMode = 'gemini_vision';

            if ($usingPlatformQuota) {
                $this->incrementAiScanUsage();
            }

            // Jika scan berhasil memakai key dari UI sementara toko ini belum punya key, simpan otomatis untuk toko ini
            if (!empty(trim((string) $customApiKey)) && $this->db && $dbStoredKey === '') {
                try {
                    $this->saveGeminiApiKey(trim((string) $customApiKey));
                } catch (\Exception $e) {
                    // Non-fatal
                }
            }
        } elseif (!empty(trim((string) $rawText))) {
            $parsed = $this->parseRawInvoiceText((string) $rawText);
            $extractionMode = 'text_parser';
        } else {
            throw new \Exception('Foto nota atau teks nota harus diisi.');
        }

        $supplierName = trim((string) ($supplierHint ?: ($parsed['supplier_name'] ?? '')));
        $matchedItems = $this->matchInvoiceItems($parsed['items'] ?? [], $supplierName, $products, $mappings);

        // If AI Vision already suggested product_id for an unmatched/low-score item, apply as fallback suggestion
        if ($extractionMode === 'gemini_vision' && !empty($parsed['items'])) {
            $productsById = [];
            foreach ($products as $p) {
                $productsById[$p['id']] = $p;
            }
            foreach ($matchedItems as $i => &$mi) {
                $aiId = $parsed['items'][$i]['suggested_product_id'] ?? null;
                if ($mi['match_status'] === 'unmatched' && $aiId && isset($productsById[$aiId])) {
                    $prod = $productsById[$aiId];
                    $mi['product_id'] = $prod['id'];
                    $mi['product_name'] = $prod['name'];
                    $mi['product_sku'] = $prod['sku'] ?? '';
                    $mi['base_unit'] = $prod['base_unit'] ?? 'pcs';
                    $mi['current_purchase_price'] = (float) ($prod['purchase_price'] ?? 0);
                    $mi['conversion_factor'] = $this->inferConversionFactor($prod, $mi['invoice_unit']);
                    $mi['stock_qty_added'] = $mi['qty'] * $mi['conversion_factor'];
                    $mi['cost_per_base_unit'] = round($mi['unit_price'] / max(1, $mi['conversion_factor']), 2);
                    $mi['match_source'] = 'ai';
                    $mi['match_status'] = 'review';
                    $mi['confidence'] = max($mi['confidence'], 0.65);
                }
            }
            unset($mi);
        }

        // Check duplicate doc number in database
        $duplicateInvoice = null;
        if (!empty($parsed['doc_number']) && $this->db) {
            $duplicateInvoice = $this->findDuplicateInvoice((string) $parsed['doc_number'], $supplierName);
        }

        return [
            'extraction_mode' => $extractionMode,
            'supplier_name' => $supplierName,
            'doc_number' => $parsed['doc_number'] ?? '',
            'doc_date' => $parsed['doc_date'] ?? date('Y-m-d'),
            'is_paid' => $parsed['is_paid'] ?? true,
            'nett_total' => (float) ($parsed['nett_total'] ?? 0),
            'calculated_total' => (float) ($parsed['calculated_total'] ?? 0),
            'duplicate_warning' => $duplicateInvoice,
            'items' => $matchedItems,
        ];
    }

    /**
     * Panggil Gemini Vision API untuk mengekstrak struktur nota supplier Indonesia.
     */
    private function extractWithGeminiVision(string $base64Data, string $mimeType, array $products, string $apiKey): array
    {
        if (str_contains($base64Data, 'base64,')) {
            $parts = explode('base64,', $base64Data, 2);
            $base64Data = $parts[1];
        }

        $catalogLines = [];
        foreach (array_slice($products, 0, 600) as $p) {
            $catalogLines[] = "{$p['id']}|{$p['sku']}|{$p['name']}|{$p['base_unit']}";
        }
        $catalogText = implode("\n", $catalogLines);

        $prompt = "Anda adalah asisten akuntansi & inventaris toko di Indonesia. Baca foto nota pembelian supplier ini dengan teliti.\n"
            . "Ekstrak ke format JSON persis seperti skema di bawah (tanpa markdown fence):\n"
            . "{\n"
            . '  "supplier_name": "string",' . "\n"
            . '  "doc_number": "string",' . "\n"
            . '  "doc_date": "YYYY-MM-DD",' . "\n"
            . '  "is_paid": true,' . "\n"
            . '  "nett_total": 0,' . "\n"
            . '  "items": [' . "\n"
            . '    { "raw_name": "nama persis di nota", "qty": 1, "unit": "PAK", "unit_price": 0, "subtotal": 0, "suggested_product_id": "id dari katalog atau null" }' . "\n"
            . "  ]\n"
            . "}\n\n"
            . "Aturan penting:\n"
            . "- Semua harga dalam Rupiah integer (hilangkan koma/titik pemisah ribuan seperti 8,300 -> 8300).\n"
            . "- Jika dalam foto ada stempel LUNAS -> is_paid = true.\n"
            . "- Cocokkan tiap item dengan daftar katalog POS berikut (format: id|sku|nama|satuan_dasar) bila yakin:\n"
            . $catalogText;

        $primaryModel = trim((string) ($_ENV['GEMINI_VISION_MODEL'] ?? getenv('GEMINI_VISION_MODEL') ?: 'gemini-3.5-flash-lite'));
        if ($primaryModel === '' || $primaryModel === 'gemini-2.5-flash') {
            // Prefer current model for new API keys while still keeping fallback list
            $candidateModels = ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-lite'];
        } else {
            $candidateModels = array_values(array_unique([$primaryModel, 'gemini-3.5-flash-lite', 'gemini-2.5-flash-lite']));
        }

        $body = json_encode([
            'contents' => [[
                'parts' => [
                    ['text' => $prompt],
                    [
                        'inline_data' => [
                            'mime_type' => $mimeType,
                            'data' => $base64Data,
                        ],
                    ],
                ],
            ]],
            'generationConfig' => [
                'temperature' => 0.1,
                'responseMimeType' => 'application/json',
            ],
        ]);

        $decoded = null;
        $lastError = 'Gagal menghubungi Gemini Vision API';

        foreach ($candidateModels as $model) {
            $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent";
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_POSTFIELDS => $body,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_HTTPHEADER => [
                    'Content-Type: application/json',
                    'x-goog-api-key: ' . $apiKey,
                ],
                CURLOPT_TIMEOUT => 45,
            ]);

            $response = curl_exec($ch);
            $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $curlErr = curl_error($ch);
            curl_close($ch);

            if ($response === false || $curlErr !== '') {
                $lastError = 'Gagal menghubungi Gemini Vision API: ' . $curlErr;
                continue;
            }

            $tryDecoded = json_decode($response, true);
            if ($httpCode < 400 && !empty($tryDecoded['candidates'][0]['content']['parts'][0]['text'])) {
                $decoded = $tryDecoded;
                break;
            }

            $errMsg = $tryDecoded['error']['message'] ?? "HTTP {$httpCode}";
            $lastError = 'Gemini Vision API gagal: ' . $errMsg;

            // Retry with next fallback model only on model availability / not-found errors
            if (!preg_match('/no longer available|not found|not supported|deprecated/i', $errMsg) && $httpCode !== 404) {
                throw new \Exception($lastError);
            }
        }

        if ($decoded === null) {
            throw new \Exception($lastError);
        }

        $jsonText = trim($decoded['candidates'][0]['content']['parts'][0]['text']);
        $jsonText = preg_replace('/^```json\s*|\s*```$/', '', $jsonText) ?? $jsonText;
        $parsed = json_decode($jsonText, true);

        if (!is_array($parsed) || !isset($parsed['items'])) {
            throw new \Exception('Format JSON hasil pembacaan nota tidak valid.');
        }

        $calcTotal = 0.0;
        foreach ($parsed['items'] as &$it) {
            $it['raw_name'] = trim((string) ($it['raw_name'] ?? ''));
            $it['qty'] = max(1, (int) ($it['qty'] ?? 1));
            $it['unit'] = strtoupper(trim((string) ($it['unit'] ?? 'PCS')));
            $it['unit_price'] = (float) ($it['unit_price'] ?? 0);
            $it['subtotal'] = (float) ($it['subtotal'] ?? ($it['qty'] * $it['unit_price']));
            $calcTotal += $it['subtotal'];
        }
        unset($it);

        return [
            'supplier_name' => trim((string) ($parsed['supplier_name'] ?? '')),
            'doc_number' => trim((string) ($parsed['doc_number'] ?? '')),
            'doc_date' => trim((string) ($parsed['doc_date'] ?? date('Y-m-d'))),
            'is_paid' => (bool) ($parsed['is_paid'] ?? true),
            'nett_total' => (float) ($parsed['nett_total'] ?? $calcTotal),
            'calculated_total' => round($calcTotal, 2),
            'items' => $parsed['items'],
        ];
    }

    /**
     * Simpan nota pembelian secara atomik: tambah stok, update harga modal,
     * simpan kamus alias supplier, dan opsional catat pengeluaran.
     */
    public function commitPurchaseInvoice(array $payload, string $userId): array
    {
        if (!$this->db) {
            throw new \Exception('Database tidak tersedia.');
        }
        $this->ensurePurchaseTables();

        $supplierName = trim((string) ($payload['supplier_name'] ?? ''));
        $supplierId = !empty($payload['supplier_id']) ? (string) $payload['supplier_id'] : null;
        $docNumber = trim((string) ($payload['doc_number'] ?? ''));
        $docDate = !empty($payload['doc_date']) ? (string) $payload['doc_date'] : date('Y-m-d');
        $isPaid = isset($payload['is_paid']) ? (bool) $payload['is_paid'] : true;
        $updateCostPrice = isset($payload['update_cost_price']) ? (bool) $payload['update_cost_price'] : true;
        $recordExpense = !empty($payload['record_expense']);
        $allowDuplicate = !empty($payload['allow_duplicate']);
        $notes = trim((string) ($payload['notes'] ?? ''));
        $items = $payload['items'] ?? [];

        if (empty($items) || !is_array($items)) {
            throw new \Exception('Minimal harus ada 1 barang pada nota pembelian.');
        }

        if ($docNumber !== '' && !$allowDuplicate) {
            $dup = $this->findDuplicateInvoice($docNumber, $supplierName);
            if ($dup) {
                throw new \Exception("Nota dengan No. Dok '{$docNumber}' sudah pernah diinput pada {$dup['created_at']}. Centang 'Izinkan Duplikat' jika memang ingin input ulang.");
            }
        }

        // Validate every item has valid product_id
        foreach ($items as $idx => $it) {
            if (empty($it['product_id'])) {
                $rowNum = $idx + 1;
                $rawLabel = $it['raw_name'] ?? 'Baris #' . $rowNum;
                throw new \Exception("Baris {$rowNum} ({$rawLabel}) belum dipasangkan ke produk POS.");
            }
        }

        $this->db->beginTransaction();
        try {
            $storeId = TenantContext::getStoreId();
            $invoiceId = $this->generateUuid();
            $calculatedTotal = 0.0;
            foreach ($items as $it) {
                $qty = max(1, (int) ($it['qty'] ?? 1));
                $uPrice = (float) ($it['unit_price'] ?? 0);
                $calculatedTotal += isset($it['subtotal']) ? (float) $it['subtotal'] : ($qty * $uPrice);
            }
            $nettTotal = isset($payload['nett_total']) && (float) $payload['nett_total'] > 0
                ? (float) $payload['nett_total']
                : $calculatedTotal;

            $stmtInv = $this->db->prepare(
                "INSERT INTO purchase_invoices
                 (id, store_id, user_id, supplier_id, supplier_name, doc_number, doc_date, is_paid, nett_total, calculated_total, update_cost_price, record_expense, notes)
                 VALUES (:id, :store_id, :user_id, :supplier_id, :supplier_name, :doc_number, :doc_date, :is_paid, :nett_total, :calculated_total, :update_cost_price, :record_expense, :notes)"
            );
            $stmtInv->execute([
                'id' => $invoiceId,
                'store_id' => $storeId,
                'user_id' => $userId,
                'supplier_id' => $supplierId,
                'supplier_name' => $supplierName,
                'doc_number' => $docNumber !== '' ? $docNumber : null,
                'doc_date' => $docDate,
                'is_paid' => $isPaid ? 1 : 0,
                'nett_total' => round($nettTotal, 2),
                'calculated_total' => round($calculatedTotal, 2),
                'update_cost_price' => $updateCostPrice ? 1 : 0,
                'record_expense' => $recordExpense ? 1 : 0,
                'notes' => $notes !== '' ? $notes : null,
            ]);

            $normSupplier = $this->normalizeSupplierName($supplierName);
            $processedItems = [];

            foreach ($items as $it) {
                $productId = (string) $it['product_id'];
                $product = $this->productModel ? $this->productModel->findById($productId) : null;
                if (!$product) {
                    throw new \Exception("Produk dengan ID {$productId} tidak ditemukan.");
                }

                $rawName = trim((string) ($it['raw_name'] ?? $product['name']));
                $qty = max(1, (int) ($it['qty'] ?? 1));
                $invoiceUnit = strtoupper(trim((string) ($it['invoice_unit'] ?? ($it['unit'] ?? 'PCS'))));
                $conv = max(1, (int) ($it['conversion_factor'] ?? 1));
                $stockAdded = $qty * $conv;
                $unitPrice = max(0.0, (float) ($it['unit_price'] ?? 0));
                $subtotal = isset($it['subtotal']) ? (float) $it['subtotal'] : ($qty * $unitPrice);
                $costPerBaseUnit = round($unitPrice / $conv, 2);

                // 1. Update stock
                $this->productModel->updateStock($productId, $stockAdded);
                $newStock = (int) $product['stock_quantity'] + $stockAdded;

                // 2. Optionally update purchase_price (harga modal) if unit price > 0
                if ($updateCostPrice && $costPerBaseUnit > 0) {
                    $stmtPrice = $this->db->prepare("UPDATE products SET purchase_price = :cost WHERE id = :pid AND store_id = :sid");
                    $stmtPrice->execute(['cost' => $costPerBaseUnit, 'pid' => $productId, 'sid' => $storeId]);
                }

                // 3. Record inventory log
                $refNumber = $docNumber !== '' ? $docNumber : ('PI-' . date('Ymd') . '-' . strtoupper(substr(uniqid(), -5)));
                $logNote = "Pembelian Nota" . ($supplierName !== '' ? " ({$supplierName})" : '') . ": {$qty} {$invoiceUnit}";
                if ($conv > 1) {
                    $logNote .= " x {$conv} = {$stockAdded} " . ($product['base_unit'] ?? 'pcs');
                }
                $this->inventoryLogModel->recordStockChange(
                    $productId,
                    $userId,
                    'stock_in',
                    $stockAdded,
                    $newStock,
                    $supplierId,
                    $refNumber,
                    $logNote
                );

                // 4. Insert purchase_invoice_items
                $itemId = $this->generateUuid();
                $stmtItem = $this->db->prepare(
                    "INSERT INTO purchase_invoice_items
                     (id, store_id, invoice_id, product_id, raw_item_name, qty, invoice_unit, conversion_factor, stock_qty_added, invoice_unit_price, cost_per_base_unit, subtotal, match_source, confidence)
                     VALUES (:id, :store_id, :invoice_id, :product_id, :raw_item_name, :qty, :invoice_unit, :conversion_factor, :stock_qty_added, :invoice_unit_price, :cost_per_base_unit, :subtotal, :match_source, :confidence)"
                );
                $stmtItem->execute([
                    'id' => $itemId,
                    'store_id' => $storeId,
                    'invoice_id' => $invoiceId,
                    'product_id' => $productId,
                    'raw_item_name' => $rawName,
                    'qty' => $qty,
                    'invoice_unit' => $invoiceUnit,
                    'conversion_factor' => $conv,
                    'stock_qty_added' => $stockAdded,
                    'invoice_unit_price' => $unitPrice,
                    'cost_per_base_unit' => $costPerBaseUnit,
                    'subtotal' => round($subtotal, 2),
                    'match_source' => (string) ($it['match_source'] ?? 'manual'),
                    'confidence' => (float) ($it['confidence'] ?? 1.0),
                ]);

                // 5. Save/Update alias mapping if requested (default true when raw_name differs or mapping checked)
                $saveMapping = !isset($it['save_mapping']) || (bool) $it['save_mapping'];
                if ($saveMapping && $rawName !== '') {
                    $this->upsertMapping(
                        $supplierId,
                        $normSupplier,
                        $rawName,
                        $productId,
                        $invoiceUnit,
                        $conv,
                        $unitPrice > 0 ? $unitPrice : null
                    );
                }

                $processedItems[] = [
                    'product_id' => $productId,
                    'product_name' => $product['name'],
                    'stock_added' => $stockAdded,
                    'new_stock' => $newStock,
                    'new_purchase_price' => ($updateCostPrice && $costPerBaseUnit > 0) ? $costPerBaseUnit : (float) $product['purchase_price'],
                ];
            }

            // 6. Optional expense recording
            $expenseId = null;
            if ($recordExpense && $nettTotal > 0) {
                $expTitle = 'Belanja Stok: ' . ($supplierName !== '' ? $supplierName : 'Supplier') . ($docNumber !== '' ? " ({$docNumber})" : '');
                $stmtExp = $this->db->prepare(
                    "INSERT INTO expenses (store_id, user_id, title, category, amount, description, date)
                     VALUES (:store_id, :user_id, :title, :category, :amount, :description, :date)"
                );
                $stmtExp->execute([
                    'store_id' => $storeId,
                    'user_id' => $userId,
                    'title' => $expTitle,
                    'category' => 'Pembelian Stok',
                    'amount' => round($nettTotal, 2),
                    'description' => "Otomatis dari Nota Pembelian {$docNumber} (" . count($items) . " item)",
                    'date' => $docDate,
                ]);
                $expenseId = $this->db->lastInsertId();
            }

            $this->db->commit();

            return [
                'invoice_id' => $invoiceId,
                'doc_number' => $docNumber,
                'supplier_name' => $supplierName,
                'items_count' => count($processedItems),
                'nett_total' => round($nettTotal, 2),
                'expense_id' => $expenseId,
                'items' => $processedItems,
            ];
        } catch (\Exception $e) {
            $this->db->rollBack();
            throw $e;
        }
    }

    public function getGeminiSettingsStatus(): array
    {
        $dbKey = $this->getStoredSetting('gemini_api_key');
        $envKey = trim((string) ($_ENV['GEMINI_API_KEY'] ?? getenv('GEMINI_API_KEY') ?: ''));
        $activeKey = $dbKey !== '' ? $dbKey : $envKey;
        $source = $dbKey !== '' ? 'database' : ($envKey !== '' ? 'env' : 'none');

        $masked = null;
        if ($activeKey !== '') {
            $len = strlen($activeKey);
            $masked = $len > 10 ? (substr($activeKey, 0, 6) . '...' . substr($activeKey, -4)) : '***';
        }

        return [
            'has_api_key' => $activeKey !== '',
            'source' => $source,
            'masked_key' => $masked,
            'model' => trim((string) ($_ENV['GEMINI_VISION_MODEL'] ?? getenv('GEMINI_VISION_MODEL') ?: 'gemini-3.5-flash-lite')),
        ];
    }

    public function saveGeminiApiKey(string $apiKey): array
    {
        if (!$this->db) {
            throw new \Exception('Database tidak tersedia.');
        }
        $this->ensurePurchaseTables();
        $storeId = TenantContext::getStoreId();
        $cleanKey = trim($apiKey);

        if ($cleanKey === '') {
            $stmt = $this->db->prepare("DELETE FROM app_settings WHERE store_id = :sid AND setting_key = 'gemini_api_key'");
            $stmt->execute(['sid' => $storeId]);
        } else {
            $storedValue = $this->encryptSettingValue($cleanKey);
            $driver = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'pgsql') {
                $stmt = $this->db->prepare(
                    "INSERT INTO app_settings (store_id, setting_key, setting_value, updated_at)
                     VALUES (:sid, 'gemini_api_key', :val, CURRENT_TIMESTAMP)
                     ON CONFLICT (store_id, setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = CURRENT_TIMESTAMP"
                );
            } else {
                $stmt = $this->db->prepare(
                    "INSERT INTO app_settings (store_id, setting_key, setting_value)
                     VALUES (:sid, 'gemini_api_key', :val)
                     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)"
                );
            }
            $stmt->execute(['sid' => $storeId, 'val' => $storedValue]);
        }

        return $this->getGeminiSettingsStatus();
    }

    private function resolveGeminiApiKey(?string $customApiKey = null): string
    {
        $custom = trim((string) $customApiKey);
        if ($custom !== '') {
            return $custom;
        }
        $dbKey = $this->getStoredSetting('gemini_api_key');
        if ($dbKey !== '') {
            return $dbKey;
        }
        return trim((string) ($_ENV['GEMINI_API_KEY'] ?? getenv('GEMINI_API_KEY') ?: ''));
    }

    private function getStoredSetting(string $key): string
    {
        if (!$this->db) return '';
        try {
            $this->ensurePurchaseTables();
            $stmt = $this->db->prepare("SELECT setting_value FROM app_settings WHERE store_id = :sid AND setting_key = :k LIMIT 1");
            $stmt->execute(['sid' => TenantContext::getStoreId(), 'k' => $key]);
            $val = $stmt->fetchColumn();
            if ($val === false) return '';
            return trim($this->decryptSettingValue((string) $val));
        } catch (\Exception $e) {
            return '';
        }
    }

    private function encryptSettingValue(string $plain): string
    {
        $encKey = trim((string) ($_ENV['APP_ENCRYPTION_KEY'] ?? getenv('APP_ENCRYPTION_KEY') ?: ''));
        if ($encKey === '' || !function_exists('openssl_encrypt')) {
            return $plain;
        }
        $key = hash('sha256', $encKey, true);
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($cipher === false) return $plain;
        return 'enc:v1:' . base64_encode($iv . $tag . $cipher);
    }

    private function decryptSettingValue(string $stored): string
    {
        if (!str_starts_with($stored, 'enc:v1:')) {
            return $stored;
        }
        $encKey = trim((string) ($_ENV['APP_ENCRYPTION_KEY'] ?? getenv('APP_ENCRYPTION_KEY') ?: ''));
        if ($encKey === '' || !function_exists('openssl_decrypt')) {
            return '';
        }
        $raw = base64_decode(substr($stored, 7), true);
        if ($raw === false || strlen($raw) <= 28) return '';
        $iv = substr($raw, 0, 12);
        $tag = substr($raw, 12, 16);
        $cipher = substr($raw, 28);
        $key = hash('sha256', $encKey, true);
        $plain = openssl_decrypt($cipher, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        return $plain !== false ? $plain : '';
    }

    private function assertAiScanQuotaAvailable(): void
    {
        if (!$this->db || !TenantContext::isSaasMode()) return;
        try {
            $storeId = TenantContext::getStoreId();
            $store = TenantContext::getActiveStore();
            $limit = (int) ($store['max_ai_scans_monthly'] ?? 100);
            if ($limit <= 0) return;

            $monthKey = date('Y-m');
            $stmt = $this->db->prepare("SELECT ai_scans_used FROM store_usage WHERE store_id = :sid AND usage_month = :m LIMIT 1");
            $stmt->execute(['sid' => $storeId, 'm' => $monthKey]);
            $used = (int) ($stmt->fetchColumn() ?: 0);
            if ($used >= $limit) {
                throw new \Exception("Kuota Scan Foto Nota AI bulan ini ({$limit}/bulan) sudah habis. Masukkan Gemini API Key milik toko Anda sendiri atau upgrade paket.", 429);
            }
        } catch (\PDOException $e) {
            // Optional table
        }
    }

    private function incrementAiScanUsage(): void
    {
        if (!$this->db) return;
        try {
            $storeId = TenantContext::getStoreId();
            $monthKey = date('Y-m');
            $driver = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'pgsql') {
                $stmt = $this->db->prepare(
                    "INSERT INTO store_usage (id, store_id, usage_month, ai_scans_used)
                     VALUES (:id, :sid, :m, 1)
                     ON CONFLICT (store_id, usage_month) DO UPDATE SET ai_scans_used = store_usage.ai_scans_used + 1"
                );
            } else {
                $stmt = $this->db->prepare(
                    "INSERT INTO store_usage (id, store_id, usage_month, ai_scans_used)
                     VALUES (:id, :sid, :m, 1)
                     ON DUPLICATE KEY UPDATE ai_scans_used = ai_scans_used + 1"
                );
            }
            $stmt->execute(['id' => $this->generateUuid(), 'sid' => $storeId, 'm' => $monthKey]);
        } catch (\PDOException $e) {
            // Non-fatal
        }
    }

    public function getMappings(int $limit = 100): array
    {
        if (!$this->db) return [];
        $this->ensurePurchaseTables();

        $stmt = $this->db->prepare(
            "SELECT m.*, p.name AS product_name, p.sku AS product_sku, p.base_unit
             FROM supplier_product_mappings m
             JOIN products p ON m.product_id = p.id
             WHERE m.store_id = :sid
             ORDER BY m.updated_at DESC
             LIMIT :limit"
        );
        $stmt->bindValue(':sid', TenantContext::getStoreId());
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }

    public function deleteMapping(string $id): bool
    {
        if (!$this->db) return false;
        $this->ensurePurchaseTables();

        $stmt = $this->db->prepare("DELETE FROM supplier_product_mappings WHERE id = :id AND store_id = :sid");
        return $stmt->execute(['id' => $id, 'sid' => TenantContext::getStoreId()]);
    }

    public function getPurchaseInvoices(int $limit = 30): array
    {
        if (!$this->db) return [];
        $this->ensurePurchaseTables();

        $stmt = $this->db->prepare(
            "SELECT pi.*, u.full_name AS user_name,
                    (SELECT COUNT(*) FROM purchase_invoice_items pii WHERE pii.invoice_id = pi.id) AS items_count
             FROM purchase_invoices pi
             LEFT JOIN users u ON pi.user_id = u.id
             WHERE pi.store_id = :sid
             ORDER BY pi.created_at DESC
             LIMIT :limit"
        );
        $stmt->bindValue(':sid', TenantContext::getStoreId());
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->execute();
        return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    }

    private function upsertMapping(
        ?string $supplierId,
        string $normSupplier,
        string $rawName,
        string $productId,
        string $invoiceUnit,
        int $conversionFactor,
        ?float $lastUnitPrice
    ): void {
        $normItem = $this->normalizeItemName($rawName);
        if ($normItem === '') return;
        $storeId = TenantContext::getStoreId();

        $stmtFind = $this->db->prepare(
            "SELECT id, usage_count FROM supplier_product_mappings
             WHERE store_id = :sid AND supplier_name_normalized = :sup_name AND normalized_item_name = :item_name
             LIMIT 1"
        );
        $stmtFind->execute([
            'sid' => $storeId,
            'sup_name' => $normSupplier,
            'item_name' => $normItem,
        ]);
        $existing = $stmtFind->fetch(PDO::FETCH_ASSOC);

        if ($existing) {
            $stmtUpd = $this->db->prepare(
                "UPDATE supplier_product_mappings
                 SET product_id = :product_id,
                     invoice_unit = :invoice_unit,
                     conversion_factor = :conversion_factor,
                     last_unit_price = COALESCE(:last_price, last_unit_price),
                     usage_count = usage_count + 1
                 WHERE id = :id AND store_id = :sid"
            );
            $stmtUpd->execute([
                'product_id' => $productId,
                'invoice_unit' => $invoiceUnit,
                'conversion_factor' => $conversionFactor,
                'last_price' => $lastUnitPrice,
                'id' => $existing['id'],
                'sid' => $storeId,
            ]);
            return;
        }

        $stmtIns = $this->db->prepare(
            "INSERT INTO supplier_product_mappings
             (id, store_id, supplier_id, supplier_name_normalized, raw_item_name, normalized_item_name, product_id, invoice_unit, conversion_factor, last_unit_price, usage_count)
             VALUES (:id, :sid, :supplier_id, :sup_name, :raw_name, :norm_name, :product_id, :invoice_unit, :conversion_factor, :last_price, 1)"
        );
        $stmtIns->execute([
            'id' => $this->generateUuid(),
            'sid' => $storeId,
            'supplier_id' => $supplierId,
            'sup_name' => $normSupplier,
            'raw_name' => $rawName,
            'norm_name' => $normItem,
            'product_id' => $productId,
            'invoice_unit' => $invoiceUnit,
            'conversion_factor' => $conversionFactor,
            'last_price' => $lastUnitPrice,
        ]);
    }

    private function findDuplicateInvoice(string $docNumber, string $supplierName): ?array
    {
        if (!$this->db || trim($docNumber) === '') return null;
        try {
            $this->ensurePurchaseTables();
            $stmt = $this->db->prepare(
                "SELECT id, doc_number, supplier_name, nett_total, created_at
                 FROM purchase_invoices
                 WHERE store_id = :sid AND doc_number = :doc_number AND (supplier_name = :sup OR :sup_empty = '')
                 ORDER BY created_at DESC LIMIT 1"
            );
            $stmt->execute([
                'sid' => TenantContext::getStoreId(),
                'doc_number' => trim($docNumber),
                'sup' => trim($supplierName),
                'sup_empty' => trim($supplierName),
            ]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            return $row ?: null;
        } catch (\Exception $e) {
            return null;
        }
    }

    private function loadAllActiveProductsWithUnits(): array
    {
        if (!$this->db) return [];
        $storeId = TenantContext::getStoreId();
        $stmt = $this->db->prepare(
            "SELECT id, sku, name, base_unit, purchase_price, price, stock_quantity
             FROM products WHERE store_id = :sid AND is_active = 1 ORDER BY name ASC"
        );
        $stmt->execute(['sid' => $storeId]);
        $products = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $unitsByProduct = [];
        try {
            $uStmt = $this->db->prepare("SELECT product_id, unit_name, conversion_factor FROM product_units WHERE store_id = :sid");
            $uStmt->execute(['sid' => $storeId]);
            foreach ($uStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $u) {
                $unitsByProduct[$u['product_id']][] = $u;
            }
        } catch (\Exception $e) {
            // Optional table
        }

        foreach ($products as &$p) {
            $p['units'] = $unitsByProduct[$p['id']] ?? [];
        }
        unset($p);
        return $products;
    }

    private function loadAllMappings(): array
    {
        if (!$this->db) return [];
        try {
            $this->ensurePurchaseTables();
            $stmt = $this->db->prepare("SELECT * FROM supplier_product_mappings WHERE store_id = :sid ORDER BY usage_count DESC");
            $stmt->execute(['sid' => TenantContext::getStoreId()]);
            return $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        } catch (\Exception $e) {
            return [];
        }
    }

    private function ensurePurchaseTables(): void
    {
        if (!$this->db) return;
        static $ensured = false;
        if ($ensured) return;
        $ensured = true;

        $driver = $this->db->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver !== 'mysql') return;

        $defaultStoreId = TenantContext::DEFAULT_STORE_ID;

        $this->db->exec("
            CREATE TABLE IF NOT EXISTS supplier_product_mappings (
                id CHAR(36) PRIMARY KEY,
                store_id CHAR(36) NOT NULL DEFAULT '{$defaultStoreId}',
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
                INDEX idx_spm_product (product_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");

        $this->db->exec("
            CREATE TABLE IF NOT EXISTS purchase_invoices (
                id CHAR(36) PRIMARY KEY,
                store_id CHAR(36) NOT NULL DEFAULT '{$defaultStoreId}',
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
                INDEX idx_pi_created (created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");

        $this->db->exec("
            CREATE TABLE IF NOT EXISTS purchase_invoice_items (
                id CHAR(36) PRIMARY KEY,
                store_id CHAR(36) NOT NULL DEFAULT '{$defaultStoreId}',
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
                INDEX idx_pii_product (product_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");

        $this->db->exec("
            CREATE TABLE IF NOT EXISTS app_settings (
                store_id CHAR(36) NOT NULL DEFAULT '{$defaultStoreId}',
                setting_key VARCHAR(100) NOT NULL,
                setting_value TEXT,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (store_id, setting_key)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");
    }

    private function generateUuid(): string
    {
        $data = random_bytes(16);
        $data[6] = chr(ord($data[6]) & 0x0f | 0x40);
        $data[8] = chr(ord($data[8]) & 0x3f | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($data), 4));
    }
}
