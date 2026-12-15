import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import toast from 'react-hot-toast';
import POSTerminal from '../POSTerminal';
import api from '../../services/api';

vi.mock('react-router-dom', () => ({
    useLocation: () => ({ search: '', pathname: '/pos' }),
    useNavigate: () => vi.fn(),
}));

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({
        user: { id: 'u-cashier-persist', username: 'kasir', full_name: 'Kasir Laksana', role: 'cashier' },
        hasPermission: () => false,
    }),
}));

vi.mock('../../context/ConfirmContext', () => ({
    useConfirm: () => ({ confirm: vi.fn() }),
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

describe('POSTerminal persistent cart across page navigation & price sync', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
    });

    it('keeps un-checked-out cart items after unmounting and syncs updated prices from Products page', async () => {
        let serverPrice = 50000;

        (api.get as any).mockImplementation((url: string) => {
            if (url.startsWith('/products/categories')) {
                return Promise.resolve({ data: { data: [{ id: 1, name: 'HVS' }] } });
            }
            if (url.startsWith('/products')) {
                return Promise.resolve({
                    data: {
                        data: [
                            {
                                id: 'prod-1',
                                name: 'Kertas HVS A4',
                                category_name: 'HVS',
                                price: serverPrice,
                                stock_quantity: 10,
                                image_url: '',
                                is_active: true,
                            },
                        ],
                    },
                });
            }
            if (url.startsWith('/shifts/current')) {
                return Promise.resolve({ data: { data: { id: 'shift-1', status: 'open', opening_cash: 100000 } } });
            }
            return Promise.resolve({ data: { data: [] } });
        });

        // 1. Kasir buka halaman POS dan tambah produk dengan harga lama 50.000
        const firstRender = render(<POSTerminal />);
        await waitFor(() => {
            expect(screen.getByText('Kertas HVS A4')).toBeInTheDocument();
        });

        fireEvent.click(screen.getByText('Kertas HVS A4'));
        await waitFor(() => {
            expect(screen.getByText('#1 Items')).toBeInTheDocument();
        });

        // 2. Kasir pindah ke halaman Produk (POSTerminal unmount) lalu ubah harga jadi 55.000
        firstRender.unmount();
        serverPrice = 55000;

        // 3. Kasir kembali ke halaman POS (POSTerminal mount ulang)
        render(<POSTerminal />);

        // Keranjang tetap ada (#1 Items) & harga otomatis tersinkron ke Rp 55.000
        await waitFor(() => {
            expect(screen.getByText('#1 Items')).toBeInTheDocument();
            expect(toast.success).toHaveBeenCalledWith(
                expect.stringContaining('Harga 1 barang di keranjang diperbarui otomatis'),
                expect.any(Object)
            );
        });

        const updatedDraft = JSON.parse(
            localStorage.getItem('laksana_pos_cart_draft_u-cashier-persist') || '{}'
        );
        expect(updatedDraft.cart).toHaveLength(1);
        expect(updatedDraft.cart[0].price).toBe(55000);
    });
});
