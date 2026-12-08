import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import * as XLSX from 'xlsx';
import {
    buildProductImportTemplateWorkbook,
    isGuideSheetName,
    PRODUCT_TEMPLATE_HEADERS,
} from '../productExcelTemplate';
import ImportExcelModal from '../../components/ImportExcelModal';
import api from '../../services/api';

vi.mock('../../services/api', () => ({
    default: {
        post: vi.fn(),
        interceptors: {
            request: { use: vi.fn() },
            response: { use: vi.fn() },
        },
    },
}));

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

describe('productExcelTemplate & ImportExcelModal compatibility', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('builds workbook with optimal headers, sample rows, and Panduan Pengisian sheet', () => {
        const wb = buildProductImportTemplateWorkbook();
        expect(wb.SheetNames).toEqual(['Template Produk', 'Panduan Pengisian']);
        expect(isGuideSheetName('Panduan Pengisian')).toBe(true);
        expect(isGuideSheetName('Template Produk')).toBe(false);

        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets['Template Produk'], { defval: '' });
        expect(rows).toHaveLength(3);
        expect(Object.keys(rows[0])).toEqual([...PRODUCT_TEMPLATE_HEADERS]);
        expect(rows[0]['Kode / SKU']).toBe('ATK-001');
        expect(rows[1]['Satuan']).toBe('rim');
    });

    it('parses generated template .xlsx cleanly in ImportExcelModal, preserves manual tiers & skips guide sheet', async () => {
        const wb = buildProductImportTemplateWorkbook();
        const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
        const mockFile = {
            name: 'Template_Import_Produk_Laksana.xlsx',
            arrayBuffer: async () => bytes,
        } as unknown as File;

        (api.post as any).mockResolvedValueOnce({
            data: { data: { inserted: 3, updated: 0, categories_created: 2 } },
        });

        const onSuccess = vi.fn();
        const onClose = vi.fn();

        const { container } = render(
            <ImportExcelModal isOpen={true} onClose={onClose} onSuccess={onSuccess} />
        );

        expect(screen.getByRole('button', { name: /Download Template/i })).toBeInTheDocument();

        const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(fileInput, { target: { files: [mockFile] } });

        await waitFor(() => {
            expect(screen.getByText('✓ 3 Produk Valid')).toBeInTheDocument();
        });

        // Verify exact SKUs preserved (not mangled into ATKLKS001) and manual vs auto wholesale price
        expect(screen.getByText('ATK-001')).toBeInTheDocument();
        expect(screen.getByText('KRT-001')).toBeInTheDocument();
        expect(screen.getByText('8991234560012')).toBeInTheDocument();
        expect(screen.getByText('40 rim')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Import 3 Produk/i }));

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith('/products/bulk-import', {
                products: [
                    expect.objectContaining({
                        sku: 'ATK-001',
                        name: 'Pulpen Gel Hitam 0.5mm',
                        base_unit: 'pcs',
                        wholesale_price: 2800,
                        wholesale_min_qty: 12,
                        reseller_price: 2500,
                    }),
                    expect.objectContaining({
                        sku: 'KRT-001',
                        name: 'Kertas HVS A4 75gsm',
                        base_unit: 'rim',
                        wholesale_price: 48000,
                        wholesale_min_qty: 5,
                        reseller_price: 46000,
                    }),
                    expect.objectContaining({
                        sku: '8991234560012',
                        name: 'Buku Tulis 38 Lembar (Pack 10)',
                        base_unit: 'pack',
                        wholesale_price: 35000, // 28000 * 1.25 = 35000 auto-calculated
                        wholesale_min_qty: 6,
                        reseller_price: 33600, // 28000 * 1.20 = 33600 auto-calculated
                    }),
                ],
                update_existing: true,
            });
            expect(onSuccess).toHaveBeenCalled();
            expect(onClose).toHaveBeenCalled();
        });
    });
});
