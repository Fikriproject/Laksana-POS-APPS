import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { AuthProvider, useAuth, StoreInfo, User } from '../AuthContext';
import LoginPage from '../../pages/LoginPage';
import RegisterStorePage from '../../pages/RegisterStorePage';
import api from '../../services/api';

vi.mock('../../services/api', () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        put: vi.fn(),
        patch: vi.fn(),
        delete: vi.fn(),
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
        loading: vi.fn(),
        dismiss: vi.fn(),
    },
}));

const StoreSessionHarness = () => {
    const { user, store, savedStoreCode, login, logout, updateCurrentStore } = useAuth();

    const storeA: StoreInfo = {
        id: 'store-a-id',
        store_code: 'laksana1',
        name: 'Toko Laksana Pusat',
        address: 'Jl. Merdeka 1',
        phone: '0811111111',
        receipt_footer: 'Terima kasih Laksana',
    };

    const storeB: StoreInfo = {
        id: 'store-b-id',
        store_code: 'tokobudi',
        name: 'Toko Budi Jaya',
        address: 'Jl. Sudirman 9',
        phone: '0822222222',
        receipt_footer: 'Terima kasih Budi',
    };

    const sampleUser: User = {
        id: 'user-1',
        username: 'admin',
        full_name: 'Admin Utama',
        role: 'admin',
    };

    return (
        <div>
            <div data-testid="user-name">{user?.username || 'none'}</div>
            <div data-testid="store-name">{store?.name || 'none'}</div>
            <div data-testid="store-code">{store?.store_code || 'none'}</div>
            <div data-testid="saved-code">{savedStoreCode || 'none'}</div>
            <button onClick={() => login('tok-a', sampleUser, storeA)}>Login A</button>
            <button onClick={() => login('tok-b', sampleUser, storeB)}>Login B</button>
            <button onClick={() => updateCurrentStore({ name: 'Toko Laksana Baru', receipt_footer: 'Footer Baru' })}>
                Update Store
            </button>
            <button onClick={() => logout()}>Logout</button>
        </div>
    );
};

describe('Multi-Tenant SaaS AuthContext & Auth Screens', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.clearAllMocks();
    });

    it('persists store identity, syncs printer_config, and clears POS cart across store switches', () => {
        localStorage.setItem('pos_cart', JSON.stringify([{ id: 'p-1', qty: 2 }]));
        localStorage.setItem('pos_held_orders', JSON.stringify([{ id: 'hold-1' }]));

        render(
            <AuthProvider>
                <StoreSessionHarness />
            </AuthProvider>
        );

        fireEvent.click(screen.getByText('Login A'));
        expect(screen.getByTestId('store-name')).toHaveTextContent('Toko Laksana Pusat');
        expect(screen.getByTestId('saved-code')).toHaveTextContent('laksana1');

        // pos_cart still intact on first login (no previous store mismatch)
        expect(localStorage.getItem('pos_cart')).not.toBeNull();

        const printerAfterA = JSON.parse(localStorage.getItem('printer_config') || '{}');
        expect(printerAfterA.storeName).toBe('Toko Laksana Pusat');
        expect(printerAfterA.receiptFooter).toBe('Terima kasih Laksana');

        // Switch to Store B: must wipe cached cart & held orders from Store A
        fireEvent.click(screen.getByText('Login B'));
        expect(screen.getByTestId('store-code')).toHaveTextContent('tokobudi');
        expect(localStorage.getItem('pos_cart')).toBeNull();
        expect(localStorage.getItem('pos_held_orders')).toBeNull();

        const printerAfterB = JSON.parse(localStorage.getItem('printer_config') || '{}');
        expect(printerAfterB.storeName).toBe('Toko Budi Jaya');
        expect(printerAfterB.receiptFooter).toBe('Terima kasih Budi');

        // Updating store syncs AuthContext + printer_config
        fireEvent.click(screen.getByText('Update Store'));
        expect(screen.getByTestId('store-name')).toHaveTextContent('Toko Laksana Baru');
        expect(JSON.parse(localStorage.getItem('printer_config') || '{}').receiptFooter).toBe('Footer Baru');

        // Logout clears active session but retains saved_store_code for quick cashier PIN login
        (api.post as any).mockResolvedValueOnce({ data: { success: true } });
        fireEvent.click(screen.getByText('Logout'));
        expect(screen.getByTestId('user-name')).toHaveTextContent('none');
        expect(screen.getByTestId('store-name')).toHaveTextContent('none');
        expect(screen.getByTestId('saved-code')).toHaveTextContent('tokobudi');
    });

    it('submits store_code on LoginPage and handles multi-store selection cleanly', async () => {
        (api.post as any).mockResolvedValueOnce({
            data: {
                success: true,
                data: {
                    requires_store_selection: true,
                    stores: [
                        { id: 's-1', store_code: 'laksana1', name: 'Laksana 1' },
                        { id: 's-2', store_code: 'laksana2', name: 'Laksana Cabang' },
                    ],
                },
            },
        });

        render(
            <MemoryRouter>
                <AuthProvider>
                    <LoginPage />
                </AuthProvider>
            </MemoryRouter>
        );

        expect(screen.getByPlaceholderText('kode-toko (atau kosongkan jika pakai email)')).toBeInTheDocument();
        expect(screen.getByText(/Daftar Toko Baru/i)).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('admin atau nama@email.com'), {
            target: { value: 'owner@laksana.id' },
        });
        fireEvent.change(screen.getByPlaceholderText('••••••••'), {
            target: { value: 'secret123' },
        });

        fireEvent.click(screen.getByRole('button', { name: /^Masuk/i }));

        await waitFor(() => {
            expect(screen.getByText('Pilih Toko untuk Masuk')).toBeInTheDocument();
            expect(screen.getByText('Laksana Cabang')).toBeInTheDocument();
        });
    });

    it('hides Kode Toko input above username when store code is set and reveals it on Ganti click', async () => {
        localStorage.setItem('saved_store_code', 'omega-digital');

        render(
            <MemoryRouter>
                <AuthProvider>
                    <LoginPage />
                </AuthProvider>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('omega-digital')).toBeInTheDocument();
            expect(screen.queryByPlaceholderText('kode-toko (atau kosongkan jika pakai email)')).not.toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: 'Ganti' }));
        expect(screen.getByPlaceholderText('kode-toko (atau kosongkan jika pakai email)')).toBeInTheDocument();

        const setButtons = screen.getAllByRole('button', { name: 'Set' });
        fireEvent.click(setButtons[0]);

        expect(screen.queryByPlaceholderText('kode-toko (atau kosongkan jika pakai email)')).not.toBeInTheDocument();
    });

    it('renders RegisterStorePage and auto-generates normalized store_code slug', async () => {
        (api.get as any).mockResolvedValue({
            data: {
                success: true,
                data: { valid: true, available: true, normalized_code: 'toko-berkah-jaya' },
            },
        });

        render(
            <MemoryRouter>
                <AuthProvider>
                    <RegisterStorePage />
                </AuthProvider>
            </MemoryRouter>
        );

        const storeNameInput = screen.getByPlaceholderText('Contoh: Toko Berkah Jaya');
        fireEvent.change(storeNameInput, { target: { value: 'Toko Berkah Jaya' } });

        const codeInput = screen.getByPlaceholderText('toko-berkah') as HTMLInputElement;
        expect(codeInput.value).toBe('toko-berkah-jaya');

        await waitFor(() => {
            expect(screen.getByText('Kode toko tersedia')).toBeInTheDocument();
        });
    });
});
