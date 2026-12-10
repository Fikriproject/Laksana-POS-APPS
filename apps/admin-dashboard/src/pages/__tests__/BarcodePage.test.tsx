import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import BarcodePage from '../BarcodePage';
import api from '../../services/api';
import { generateBarcodePdf, downloadBlob } from '../../utils/barcode128';

vi.mock('react-router-dom', () => ({
    useOutletContext: () => ({ toggleSidebar: vi.fn() }),
}));

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({
        user: { id: 'u1', username: 'admin', full_name: 'Admin', role: 'admin' },
        store: { id: 's1', store_code: 'omega-digital', name: 'Omega Digital' },
    }),
}));

vi.mock('../../services/api', () => ({
    default: {
        get: vi.fn(),
        interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
    },
}));

vi.mock('../../utils/barcode128', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../utils/barcode128')>();
    return {
        ...actual,
        generateBarcodePdf: vi.fn(),
        downloadBlob: vi.fn(),
        openPdfBlob: vi.fn(),
    };
});

vi.mock('../../components/BarcodePreview', () => ({
    BarcodePreview: ({ value }: { value: string }) => <div data-testid="barcode-preview">{value}</div>,
}));

vi.mock('../../components/ThemeToggle', () => ({ default: () => <div /> }));
vi.mock('../../components/UserMenu', () => ({ default: () => <div /> }));
vi.mock('react-hot-toast', () => ({
    default: { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() },
}));

describe('BarcodePage category filter and PDF export scoping', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (api.get as any).mockImplementation((url: string) => {
            if (url.startsWith('/products/categories')) {
                return Promise.resolve({
                    data: {
                        data: [
                            { id: 1, name: 'Kalkulator' },
                            { id: 2, name: 'Figura' },
                        ],
                    },
                });
            }
            return Promise.resolve({
                data: {
                    data: {
                        products: [
                            { id: 'p1', name: 'Calculator CC 11A', sku: 'IM-OMGA-012', price: 60000, category_name: 'Kalkulator' },
                            { id: 'p2', name: 'Calculator CC 40', sku: 'LO-OMGA-005', price: 55000, category_name: 'Kalkulator' },
                            { id: 'p3', name: 'Figura 10x15', sku: 'PRLKS008', price: 25000, category_name: 'Figura' },
                            { id: 'p4', name: 'Peci Aswad', sku: 'SKU-PEC-C6A9D', price: 35000, category_name: 'Busana' },
                        ],
                    },
                },
            });
        });
        (generateBarcodePdf as any).mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' }));
    });

    it('exports ONLY products matching the active category filter when generating barcode PDF', async () => {
        render(<BarcodePage />);

        await waitFor(() => {
            expect(screen.getByText(/Mulai Unduh PDF \(4\)/i)).toBeInTheDocument();
        });

        // Filter category to Kalkulator
        const categorySelect = screen.getByDisplayValue(/Semua Kategori/i);
        fireEvent.change(categorySelect, { target: { value: 'Kalkulator' } });

        await waitFor(() => {
            expect(screen.getByText(/Mulai Unduh PDF \(2\)/i)).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Batal Pilih Semua' })).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText(/Mulai Unduh PDF \(2\)/i));

        await waitFor(() => {
            expect(generateBarcodePdf).toHaveBeenCalledTimes(1);
            const exportedProducts = (generateBarcodePdf as any).mock.calls[0][0];
            expect(exportedProducts).toHaveLength(2);
            expect(exportedProducts.map((p: any) => p.name)).toEqual([
                'Calculator CC 11A',
                'Calculator CC 40',
            ]);
            expect(downloadBlob).toHaveBeenCalledWith(
                expect.any(Blob),
                expect.stringContaining('Laksana-Barcode-Kalkulator-')
            );
        });
    });
});
