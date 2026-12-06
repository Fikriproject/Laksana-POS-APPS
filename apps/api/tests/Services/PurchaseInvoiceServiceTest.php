<?php

namespace Tests\Services;

use PHPUnit\Framework\TestCase;
use App\Services\PurchaseInvoiceService;

class PurchaseInvoiceServiceTest extends TestCase
{
    private PurchaseInvoiceService $service;

    protected function setUp(): void
    {
        $this->service = new PurchaseInvoiceService();
    }

    public function testParsesDotMatrixSerbaIndahPaperInvoice(): void
    {
        $raw = <<<TXT
SERBA INDAH PAPER
No. Dok : JL-SIP-0020256
Tgl. Dok : 30/11/2026
Pelanggan : IBU LAKSANA
1 PLASTIK UNDANGAN 13.5 X 21    4 PAK    8,300    33,200
2 BLANGKO RAYYA 355             4 PAK   41,000   164,000
LUNAS 02 DEC 2026
Nett Total   197,200
TXT;

        $parsed = $this->service->parseRawInvoiceText($raw);

        $this->assertEquals('SERBA INDAH PAPER', $parsed['supplier_name']);
        $this->assertEquals('JL-SIP-0020256', $parsed['doc_number']);
        $this->assertEquals('2026-11-30', $parsed['doc_date']);
        $this->assertTrue($parsed['is_paid']);
        $this->assertEquals(197200.0, $parsed['nett_total']);
        $this->assertCount(2, $parsed['items']);
        $this->assertEquals('PLASTIK UNDANGAN 13.5 X 21', $parsed['items'][0]['raw_name']);
        $this->assertEquals(4, $parsed['items'][0]['qty']);
        $this->assertEquals('PAK', $parsed['items'][0]['unit']);
        $this->assertEquals(8300.0, $parsed['items'][0]['unit_price']);
        $this->assertEquals(33200.0, $parsed['items'][0]['subtotal']);
    }

    public function testPreventsFalseMatchBetweenSiblingModelCodes(): void
    {
        $products = [
            ['id' => 'p-280', 'sku' => 'BC-280', 'name' => 'Binderclip 280', 'base_unit' => 'pcs', 'purchase_price' => 20000, 'units' => []],
            ['id' => 'p-260', 'sku' => 'BC-260', 'name' => 'Binderclip 260', 'base_unit' => 'pcs', 'purchase_price' => 15000, 'units' => []],
            ['id' => 'p-111', 'sku' => 'BC-111', 'name' => 'Binderclip 111', 'base_unit' => 'pcs', 'purchase_price' => 4000, 'units' => []],
        ];

        $matched = $this->service->matchInvoiceItems(
            [['raw_name' => 'BC 260', 'qty' => 2, 'unit' => 'LS', 'unit_price' => 15000, 'subtotal' => 30000]],
            'TOKO ATK',
            $products,
            []
        );

        $this->assertEquals('p-260', $matched[0]['product_id']);
        $this->assertGreaterThan(0.7, $matched[0]['confidence']);
    }

    public function testAliasDictionaryOverridesWithUnitConversion(): void
    {
        $products = [
            [
                'id' => 'p-plastik',
                'sku' => 'PL-13521',
                'name' => 'Plastik OPP Undangan 13,5x21 cm',
                'base_unit' => 'pcs',
                'purchase_price' => 80,
                'units' => [['unit_name' => 'PAK', 'conversion_factor' => 100]],
            ],
        ];

        $mappings = [[
            'supplier_name_normalized' => 'serba indah paper',
            'raw_item_name' => 'PLASTIK UNDANGAN 13.5 X 21',
            'normalized_item_name' => $this->service->normalizeItemName('PLASTIK UNDANGAN 13.5 X 21'),
            'product_id' => 'p-plastik',
            'invoice_unit' => 'PAK',
            'conversion_factor' => 100,
        ]];

        $matched = $this->service->matchInvoiceItems(
            [['raw_name' => 'PLASTIK UNDANGAN 13.5 X 21', 'qty' => 4, 'unit' => 'PAK', 'unit_price' => 8300, 'subtotal' => 33200]],
            'SERBA INDAH PAPER',
            $products,
            $mappings
        );

        $this->assertEquals('alias', $matched[0]['match_source']);
        $this->assertEquals('matched', $matched[0]['match_status']);
        $this->assertEquals(1.0, $matched[0]['confidence']);
        $this->assertEquals(400, $matched[0]['stock_qty_added']);
        $this->assertEquals(83.0, $matched[0]['cost_per_base_unit']);
    }
}
