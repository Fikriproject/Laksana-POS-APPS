import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import DailySettlementPage from '../DailySettlementPage';
import api from '../../services/api';

vi.mock('react-router-dom', () => ({
    useOutletContext: () => ({ toggleSidebar: vi.fn() }),
}));

vi.mock('../../context/AuthContext', () => ({
    useAuth: () => ({
        user: { id: 'u1', username: 'admin', full_name: 'Fikri', role: 'admin' },
        hasPermission: () => true,
    }),
}));

vi.mock('../../services/api', () => ({
    default: {
        get: vi.fn(),
        post: vi.fn(),
        interceptors: { request: { use: vi.fn() }, response: { use: vi.fn() } },
    },
}));

vi.mock('../../components/PrintableZReport', () => ({ default: () => <div /> }));
vi.mock('../../components/PrintableReceipt', () => ({ default: () => <div /> }));
vi.mock('../../components/ThemeToggle', () => ({ default: () => <div /> }));
vi.mock('../../components/UserMenu', () => ({ default: () => <div /> }));
vi.mock('react-hot-toast', () => ({
    default: { success: vi.fn(), error: vi.fn(), loading: vi.fn(), dismiss: vi.fn() },
}));

describe('DailySettlementPage HVS & Peci sub-ledger tabs', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        (api.get as any).mockResolvedValue({
            data: {
                data: {
                    date: '2026-12-11',
                    summary: {
                        total_orders: 1,
                        gross_sales: 10000,
                        total_discount: 0,
                        total_tax: 0,
                        net_sales: 10000,
                        cash_sales: 10000,
                        non_cash_sales: 0,
                        total_cogs: 6000,
                        gross_profit: 4000,
                        total_expenses: 0,
                        net_profit: 4000,
                    },
                    cash_drawer: {
                        shifts_count: 1,
                        total_opening_cash: 100000,
                        cash_sales: 10000,
                        total_expenses: 0,
                        expected_cash: 110000,
                        actual_cash: null,
                        cash_difference: null,
                        is_reconciled: false,
                    },
                    shifts: [],
                    expenses: [],
                    orders: [
                        {
                            id: 'ord-mix',
                            order_number: 'ORD-001',
                            created_at: '2026-12-11 09:00:00',
                            payment_method: 'cash',
                            total_amount: 100000,
                            full_total_amount: 100000,
                            group_total: 10000,
                            is_mixed_order: true,
                            items: [{ product_name: 'Pulpen Gel', quantity: 2, unit_price: 5000, subtotal: 10000 }],
                            all_items: [
                                { product_name: 'Pulpen Gel', quantity: 2, unit_price: 5000, subtotal: 10000 },
                                { product_name: 'HVS A4 75gr', quantity: 1, unit_price: 50000, subtotal: 50000 },
                                { product_name: 'Peci Wadimor', quantity: 1, unit_price: 40000, subtotal: 40000 },
                            ],
                        },
                    ],
                    sub_ledgers: {
                        hvs: {
                            summary: {
                                total_orders: 2,
                                total_qty: 2,
                                net_sales: 110000,
                                cash_sales: 50000,
                                non_cash_sales: 60000,
                                total_cogs: 90000,
                                total_expenses: 0,
                                net_profit: 20000,
                            },
                            orders: [
                                {
                                    id: 'ord-mix',
                                    order_number: 'ORD-001',
                                    created_at: '2026-12-11 09:00:00',
                                    payment_method: 'cash',
                                    total_amount: 100000,
                                    full_total_amount: 100000,
                                    group_total: 50000,
                                    is_mixed_order: true,
                                    items: [{ product_name: 'HVS A4 75gr', quantity: 1, unit_price: 50000, subtotal: 50000 }],
                                    all_items: [
                                        { product_name: 'Pulpen Gel', quantity: 2, unit_price: 5000, subtotal: 10000 },
                                        { product_name: 'HVS A4 75gr', quantity: 1, unit_price: 50000, subtotal: 50000 },
                                        { product_name: 'Peci Wadimor', quantity: 1, unit_price: 40000, subtotal: 40000 },
                                    ],
                                },
                                {
                                    id: 'ord-hvs',
                                    order_number: 'ORD-002',
                                    created_at: '2026-12-11 10:00:00',
                                    payment_method: 'qris',
                                    total_amount: 60000,
                                    full_total_amount: 60000,
                                    group_total: 60000,
                                    is_mixed_order: false,
                                    items: [{ product_name: 'HVS F4 70gr', quantity: 1, unit_price: 60000, subtotal: 60000 }],
                                    all_items: [{ product_name: 'HVS F4 70gr', quantity: 1, unit_price: 60000, subtotal: 60000 }],
                                },
                            ],
                        },
                        peci: {
                            summary: {
                                total_orders: 1,
                                total_qty: 1,
                                net_sales: 40000,
                                cash_sales: 40000,
                                non_cash_sales: 0,
                                total_cogs: 28000,
                                total_expenses: 0,
                                net_profit: 12000,
                            },
                            orders: [
                                {
                                    id: 'ord-mix',
                                    order_number: 'ORD-001',
                                    created_at: '2026-12-11 09:00:00',
                                    payment_method: 'cash',
                                    total_amount: 100000,
                                    full_total_amount: 100000,
                                    group_total: 40000,
                                    is_mixed_order: true,
                                    items: [{ product_name: 'Peci Wadimor', quantity: 1, unit_price: 40000, subtotal: 40000 }],
                                    all_items: [
                                        { product_name: 'Pulpen Gel', quantity: 2, unit_price: 5000, subtotal: 10000 },
                                        { product_name: 'HVS A4 75gr', quantity: 1, unit_price: 50000, subtotal: 50000 },
                                        { product_name: 'Peci Wadimor', quantity: 1, unit_price: 40000, subtotal: 40000 },
                                    ],
                                },
                            ],
                        },
                    },
                    qris: {
                        pending_count: 1,
                        pending_amount: 55000,
                        pending_orders: [
                            {
                                id: 'ord-qris-1',
                                order_number: 'ORD-QR-001',
                                created_at: '2026-12-11 11:00:00',
                                payment_method: 'qris',
                                status: 'pending',
                                cashier_name: 'Kasir A',
                                total_amount: 55000,
                                group_breakdown: { utama: 30000, peci: 25000 },
                                items: [
                                    { product_name: 'Spidol', quantity: 3, unit_price: 10000, subtotal: 30000 },
                                    { product_name: 'Peci Polos', quantity: 1, unit_price: 25000, subtotal: 25000 },
                                ],
                                all_items: [
                                    { product_name: 'Spidol', quantity: 3, unit_price: 10000, subtotal: 30000 },
                                    { product_name: 'Peci Polos', quantity: 1, unit_price: 25000, subtotal: 25000 },
                                ],
                            },
                        ],
                        completed_count: 1,
                        completed_amount: 60000,
                        completed_orders: [
                            {
                                id: 'ord-hvs',
                                order_number: 'ORD-002',
                                created_at: '2026-12-11 10:00:00',
                                payment_method: 'qris',
                                status: 'completed',
                                cashier_name: 'Kasir A',
                                total_amount: 60000,
                                group_breakdown: { hvs: 60000 },
                                items: [{ product_name: 'HVS F4 70gr', quantity: 1, unit_price: 60000, subtotal: 60000 }],
                                all_items: [{ product_name: 'HVS F4 70gr', quantity: 1, unit_price: 60000, subtotal: 60000 }],
                            },
                        ],
                        by_group: {
                            utama: { pending: 30000, completed: 0 },
                            hvs: { pending: 0, completed: 60000 },
                            peci: { pending: 25000, completed: 0 },
                        },
                    },
                },
            },
        });
        (api.post as any).mockResolvedValue({ data: { success: true } });
    });

    it('renders Daftar Transaksi, Transaksi HVS, and Transaksi Peci tabs and switches cleanly', async () => {
        render(<DailySettlementPage />);

        await waitFor(() => {
            expect(screen.getByText('Daftar Transaksi (1)')).toBeInTheDocument();
            expect(screen.getByText('Transaksi HVS (2)')).toBeInTheDocument();
            expect(screen.getByText('Transaksi Peci (1)')).toBeInTheDocument();
        });

        // Switch to Transaksi HVS tab
        fireEvent.click(screen.getByText('Transaksi HVS (2)'));
        expect(screen.getByText('Total Penjualan HVS')).toBeInTheDocument();
        expect(screen.getByText('HVS F4 70gr (1)')).toBeInTheDocument();

        // Switch to Transaksi Peci tab
        fireEvent.click(screen.getByText('Transaksi Peci (1)'));
        expect(screen.getByText('Total Penjualan Peci')).toBeInTheDocument();
        expect(screen.getByText('Peci Wadimor (1)')).toBeInTheDocument();

        // Opening receipt modal from Peci tab still displays full original customer receipt items
        fireEvent.click(screen.getByRole('button', { name: 'Lihat Nota' }));
        expect(screen.getByText('Detail Nota ORD-001')).toBeInTheDocument();
        expect(screen.getByText('Pulpen Gel')).toBeInTheDocument();
        expect(screen.getByText('HVS A4 75gr')).toBeInTheDocument();
        expect(screen.getByText('Peci Wadimor')).toBeInTheDocument();
    });

    it('renders separated QRIS summary, shows pending QRIS queue, and confirms payment as Lunas', async () => {
        render(<DailySettlementPage />);

        await waitFor(() => {
            expect(screen.getByText(/Transaksi QRIS Menunggu Konfirmasi/i)).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole('button', { name: /Transaksi QRIS/i }));

        expect(screen.getByText('Antrean Pending QRIS (1)')).toBeInTheDocument();
        expect(screen.getByText('Riwayat Pembayaran QRIS Lunas (1)')).toBeInTheDocument();
        expect(screen.getByText('ORD-QR-001')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Uang Masuk & Lunas' }));

        await waitFor(() => {
            expect(api.post).toHaveBeenCalledWith('/orders/ord-qris-1/confirm-payment');
        });
    });
});
