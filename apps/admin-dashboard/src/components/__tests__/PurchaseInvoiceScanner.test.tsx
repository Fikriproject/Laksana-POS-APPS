import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import PurchaseInvoiceScanner from '../PurchaseInvoiceScanner';
import api from '../../services/api';

vi.mock('../../services/api', () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        delete: vi.fn(),
    },
}));

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

describe('PurchaseInvoiceScanner', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (api.get as any).mockImplementation((url: string) => {
            if (url.startsWith('/products?per_page=')) {
                return Promise.resolve({
                    data: {
                        data: {
                            products: [
                                {
                                    id: 'prod-1',
                                    name: 'Plastik OPP Undangan 13,5x21 cm',
                                    sku: 'PL-13521',
                                    base_unit: 'pcs',
                                    purchase_price: 80,
                                    category_name: 'Packaging',
                                },
                                {
                                    id: 'prod-2',
                                    name: 'Plastik Undangan Premium',
                                    sku: 'SN-LKS-138',
                                    base_unit: 'pcs',
                                    purchase_price: 8300,
                                    category_name: 'Packaging',
                                },
                            ],
                        },
                    },
                });
            }
            return Promise.resolve({ data: { data: [] } });
        });
    });

    it('renders scanner modes and allows loading and reviewing sample invoice', async () => {
        (api.post as any).mockResolvedValueOnce({
            data: {
                data: {
                    extraction_mode: 'text_parser',
                    supplier_name: 'SERBA INDAH PAPER',
                    doc_number: 'JL-SIP-0020256',
                    doc_date: '2026-11-30',
                    is_paid: true,
                    nett_total: 33200,
                    calculated_total: 33200,
                    duplicate_warning: null,
                    items: [
                        {
                            row_index: 0,
                            raw_name: 'PLASTIK UNDANGAN 13.5 X 21',
                            qty: 4,
                            invoice_unit: 'PAK',
                            unit_price: 8300,
                            subtotal: 33200,
                            product_id: 'prod-1',
                            product_name: 'Plastik OPP Undangan 13,5x21 cm',
                            product_sku: 'PL-13521',
                            base_unit: 'pcs',
                            current_purchase_price: 80,
                            conversion_factor: 100,
                            stock_qty_added: 400,
                            cost_per_base_unit: 83,
                            confidence: 0.95,
                            match_source: 'fuzzy',
                            match_status: 'matched',
                            candidates: [],
                        },
                    ],
                },
            },
        });

        render(<PurchaseInvoiceScanner />);

        expect(screen.getByText(/Scan & Review Nota Pembelian Supplier/i)).toBeInTheDocument();

        fireEvent.click(screen.getByText(/Paste Teks \/ Uji Contoh/i));
        fireEvent.click(screen.getByText(/Contoh Nota Dot-Matrix \(Serba Indah Paper\)/i));

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                '/inventory/purchase-scan',
                expect.objectContaining({
                    raw_text: expect.stringContaining('SERBA INDAH PAPER'),
                })
            );
        });

        expect(await screen.findByText('Plastik OPP Undangan 13,5x21 cm')).toBeInTheDocument();
        expect(screen.getByText('+400 pcs')).toBeInTheDocument();
        expect(screen.getByText('Total Cocok Rp0')).toBeInTheDocument();

        // Test Ganti Produk -> instant search using shared matchesProductSearch
        fireEvent.click(screen.getByText('Ganti Produk'));
        const searchInput = screen.getByPlaceholderText(/Ketik nama \/ SKU produk/i);
        fireEvent.change(searchInput, { target: { value: 'plasti' } });

        expect(await screen.findByText('Plastik Undangan Premium')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Plastik Undangan Premium'));
        expect(screen.getByText('Plastik Undangan Premium')).toBeInTheDocument();
    });
});
