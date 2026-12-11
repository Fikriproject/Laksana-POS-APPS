import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import POSTerminal from '../POSTerminal';
import api from '../../services/api';

const mockConfirm = vi.fn();

vi.mock('react-router-dom', () => ({
    useLocation: () => ({ search: '', pathname: '/pos' }),
    useNavigate: () => vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({
        user: { id: 'u-cashier', username: 'kasir', full_name: 'Kasir Laksana', role: 'cashier' },
        hasPermission: () => false,
    }),
}));

vi.mock('../../context/ConfirmContext', () => ({
    useConfirm: () => ({ confirm: mockConfirm }),
}));

vi.mock('../../services/api', () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
    },
}));

vi.mock('../../components/Sidebar', () => ({ default: () => <div /> }));
vi.mock('../../components/ThemeToggle', () => ({ default: () => <div /> }));
vi.mock('../../components/UserMenu', () => ({ default: () => <div /> }));
vi.mock('../../components/PrintableReceipt', () => ({ default: () => <div /> }));
vi.mock('../../components/PrintableZReport', () => ({ default: () => <div /> }));
vi.mock('../../components/ShiftModals', () => ({
    OpenShiftModal: () => null,
    PettyCashModal: () => null,
    CloseShiftModal: () => null,
}));
vi.mock('react-hot-toast', () => ({
    default: Object.assign(vi.fn(), {
        success: vi.fn(),
        error: vi.fn(),
        loading: vi.fn(),
        dismiss: vi.fn(),
    }),
}));

describe('POSTerminal payment method choice (QRIS pending vs Cash)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (api.get as any).mockImplementation((url: string) => {
            if (url.startsWith('/products')) {
                return Promise.resolve({
                    data: {
                        data: [
                            {
                                id: 'prod-1',
                                name: 'Kertas HVS A4',
                                category_name: 'HVS',
                                price: 50000,
                                stock_quantity: 10,
                                image_url: '',
                                is_active: true,
                            },
                        ],
                    },
                });
            }
            if (url.startsWith('/categories')) {
                return Promise.resolve({ data: { data: [{ id: 1, name: 'HVS' }] } });
            }
            if (url.startsWith('/shifts/current')) {
                return Promise.resolve({ data: { data: { id: 'shift-1', status: 'open', opening_cash: 100000 } } });
            }
            return Promise.resolve({ data: { data: [] } });
        });
        (api.post as any).mockResolvedValue({
            data: {
                data: {
                    id: 'ord-qr-1',
                    order_number: 'ORD-QR-001',
                    payment_method: 'qris',
                    status: 'pending',
                    total_amount: 50000,
                    created_at: '2026-12-11 12:00:00',
                    items: [],
                },
            },
        });
    });

    it('opens QRIS vs Cash selection on Bayar Sekarang and submits QRIS as pending without blocking confirm dialogs', async () => {
        render(<POSTerminal />);

        await waitFor(() => {
            expect(screen.getByText('Kertas HVS A4')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Kertas HVS A4'));
        fireEvent.click(screen.getByRole('button', { name: /Bayar Sekarang/i }));

        // Should NOT invoke confirm('Proses Pembayaran') directly; must show method picker first
        expect(mockConfirm).not.toHaveBeenCalled();
        expect(screen.getByText('Pilih Metode Pembayaran')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Cash \(Tunai\)/i })).toBeInTheDocument();
        const qrisButton = screen.getByRole('button', { name: /QRIS/i });
        expect(qrisButton).toBeInTheDocument();

        fireEvent.click(qrisButton);
        expect(screen.getByText('Transaksi QRIS Masuk Status Pending')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: /Simpan QRIS \(Pending\)/i }));

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith(
                '/orders',
                expect.objectContaining({
                    payment_method: 'qris',
                    total_amount: 50000,
                })
            );
        });

        // Modal closes cleanly and print confirm dialog never blocks the cashier
        await waitFor(() => {
            expect(screen.queryByRole('dialog', { name: 'Pilih Metode Pembayaran' })).not.toBeInTheDocument();
        });
        expect(mockConfirm).not.toHaveBeenCalled();
    });
});
