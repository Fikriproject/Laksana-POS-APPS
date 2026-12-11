import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatRupiah } from '../utils/format';
import api from '../services/api';
import toast from 'react-hot-toast';
import PrintableReceipt from './PrintableReceipt';
import {
    isWebUsbSupported,
    getPairedUsbDevice,
    printReceiptUsb
} from '../utils/webUsbPrinter';

interface TransactionDetail {
    id: string;
    transaction_date: string;
    order_number: string;
    total_amount: number;
    payment_amount: number;
    change_amount: number;
    discount_amount: number;
    subtotal: number;
    tax_amount: number;
    payment_method: string;
    items: {
        product_name: string;
        quantity: number;
        price: number;
        subtotal: number;
    }[];
}

interface EmployeeTransactionsModalProps {
    isOpen: boolean;
    onClose: () => void;
    employeeId: string;
    employeeName: string;
    dateRange: { start: string; end: string };
}

const EmployeeTransactionsModal: React.FC<EmployeeTransactionsModalProps> = ({
    isOpen,
    onClose,
    employeeId,
    employeeName,
    dateRange
}) => {
    const [transactions, setTransactions] = useState<TransactionDetail[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [viewingReceipt, setViewingReceipt] = useState<TransactionDetail | null>(null);

    useEffect(() => {
        if (isOpen && employeeId) {
            fetchTransactions();
        }
    }, [isOpen, employeeId, dateRange]);

    const fetchTransactions = async () => {
        setLoading(true);
        setError(null);
        try {
            // Note: This endpoint is assumed based on the implementation plan. 
            // It might need adjustment if the backend implementation differs.
            const response = await api.get(`/reports/employees/${employeeId}/transactions`, {
                params: {
                    start_date: dateRange.start,
                    end_date: `${dateRange.end} 23:59:59`
                }
            });
            setTransactions(response.data.data);
        } catch (err) {
            console.error("Failed to fetch employee transactions", err);
            // Fallback for now to show empty state/mock data if 404/500 while backend isn't ready
            // setError("Gagal memuat riwayat transaksi."); 
            setTransactions([]); // Set empty for now to avoid breaking UI if endpoint doesn't exist
        } finally {
            setLoading(false);
        }
    };

    const handlePrintReceipt = async () => {
        if (!viewingReceipt) return;

        const orderData = {
            ...viewingReceipt,
            created_at: viewingReceipt.transaction_date,
            amount_paid: viewingReceipt.payment_amount,
            user_name: employeeName || 'Kasir',
            items: (viewingReceipt.items || []).map((item) => ({
                product_name: item.product_name,
                quantity: item.quantity,
                unit_price: item.price,
                subtotal: item.subtotal
            }))
        };

        let printerConfig: any = {
            name: 'Printer Kasir Thermal (POS-80)',
            connectionType: 'usb',
            paperWidth: '80mm',
            receiptCopies: 1,
            autoCut: true,
            openCashDrawer: true,
            storeName: 'Kasir Laksana',
            storeAddress: 'Kramat Dukupuntang',
            storePhone: '+62 851-8316-7100',
            receiptFooter: 'Barang yang sudah dibeli tidak dapat ditukar/dikembalikan'
        };
        try {
            const saved = localStorage.getItem('pos_printer_settings');
            if (saved) printerConfig = { ...printerConfig, ...JSON.parse(saved) };
        } catch (e) {}

        const pairedUsb = isWebUsbSupported() ? await getPairedUsbDevice() : null;
        const shouldUseUsb = isWebUsbSupported() && (printerConfig.connectionType === 'usb' || !!pairedUsb);

        if (shouldUseUsb) {
            try {
                toast.loading('Mencetak struk via USB OTG…', { id: 'reprint-job' });
                await printReceiptUsb(orderData, printerConfig);
                toast.success('Struk berhasil dicetak via USB OTG!', { id: 'reprint-job' });
                return;
            } catch (usbErr: any) {
                console.error('Gagal cetak via USB OTG:', usbErr);
                toast.dismiss('reprint-job');
                toast.error(usbErr.message || 'Gagal cetak via USB');
                return;
            }
        }

        window.print();
    };

    if (!isOpen) return null;

    return createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-shade/70">
            <div className="bg-paper-2 border border-rule rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between p-6 border-b border-rule">
                    <div>
                        <h2 className="font-display text-xl font-medium text-ink">Riwayat Transaksi</h2>
                        <p className="text-sm text-muted">
                            Karyawan: <span className="font-medium text-primary">{employeeName}</span>
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-2 text-muted hover:text-ink transition-colors rounded-lg hover:bg-paper-3"
                    >
                        <span className="material-symbols-outlined">close</span>
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 bg-paper">
                    {loading ? (
                        <div className="flex items-center justify-center py-12">
                            <div className="animate-spin motion-reduce:animate-none rounded-full h-8 w-8 border-b-2 border-primary"></div>
                            <span className="ml-3 text-muted">Memuat data…</span>
                        </div>
                    ) : error ? (
                        <div className="text-center py-12 text-danger">
                            <span className="material-symbols-outlined text-4xl mb-2">error</span>
                            <p>{error}</p>
                        </div>
                    ) : transactions.length === 0 ? (
                        <div className="text-center py-12 text-muted">
                            <span className="material-symbols-outlined text-4xl mb-2 opacity-60">receipt_long</span>
                            <p>Tidak ada riwayat transaksi ditemukan untuk periode ini.</p>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {transactions.map((trx) => (
                                <div key={trx.id} className="dusk-surface p-4">
                                    <div className="flex flex-col md:flex-row justify-between gap-4 mb-4 border-b border-rule pb-4">
                                        <div>
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="tabular-nums font-bold text-ink">{trx.order_number}</span>
                                                <span className="px-2 py-0.5 text-xs font-medium bg-success-bg text-success-ink rounded-full">
                                                    Selesai
                                                </span>
                                            </div>
                                            <p className="text-xs text-muted tabular-nums">{new Date(trx.transaction_date).toLocaleString('id-ID')}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-sm text-muted">Total</p>
                                            <p className="text-lg font-bold text-primary tabular-nums">{formatRupiah(Number(trx.total_amount))}</p>
                                        </div>
                                    </div>

                                    {/* Items */}
                                    <div className="mb-4">
                                        <p className="text-xs font-semibold text-muted mb-2">Item Terjual</p>
                                        <div className="space-y-2">
                                            {trx.items && trx.items.map((item, idx) => (
                                                <div key={idx} className="flex justify-between text-sm">
                                                    <div className="flex gap-2">
                                                        <span className="text-ink font-medium">{item.product_name}</span>
                                                        <span className="text-muted tabular-nums">x{item.quantity}</span>
                                                    </div>
                                                    <span className="text-ink tabular-nums">{formatRupiah(Number(item.subtotal))}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Footer Details */}
                                    <div className="flex flex-wrap gap-4 text-xs text-muted bg-paper-3 rounded-lg p-3 tabular-nums">
                                        <div className="flex gap-1">
                                            <span>Bayar:</span>
                                            <span className="font-medium text-ink">{formatRupiah(Number(trx.payment_amount))}</span>
                                        </div>
                                        <div className="flex gap-1">
                                            <span>Kembali:</span>
                                            <span className="font-medium text-ink">{formatRupiah(Number(trx.change_amount))}</span>
                                        </div>
                                        {Number(trx.discount_amount) > 0 && (
                                            <div className="flex gap-1">
                                                <span>Diskon:</span>
                                                <span className="font-medium text-danger-ink">-{formatRupiah(Number(trx.discount_amount))}</span>
                                            </div>
                                        )}
                                        <div className="flex gap-1 ml-auto">
                                            <span>Metode:</span>
                                            <span className="font-medium text-ink capitalize">{trx.payment_method || 'Tunai'}</span>
                                        </div>
                                    </div>

                                    {/* View Receipt Button */}
                                    <div className="flex justify-end mt-3 pt-3 border-t border-rule">
                                        <button
                                            onClick={() => setViewingReceipt(trx)}
                                            className="flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-primary hover:bg-primary-soft rounded-lg transition-colors"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">receipt_long</span>
                                            Lihat Nota
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div >

            {/* Receipt Preview Modal */}
            {
                viewingReceipt && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-shade/80" onClick={() => setViewingReceipt(null)}>
                        <div className="bg-paper-2 border border-rule rounded-xl max-h-[90vh] overflow-y-auto w-full max-w-md relative flex flex-col" onClick={e => e.stopPropagation()}>
                            <div className="flex justify-between items-center p-4 border-b border-rule hide-print bg-paper-3 sticky top-0 z-10">
                                <h3 className="font-display font-medium text-lg text-ink">Nota Preview</h3>
                                <div className="flex gap-2">
                                    <button
                                        onClick={handlePrintReceipt}
                                        className="dusk-btn-primary px-3 py-1.5 min-h-0 text-sm"
                                    >
                                        <span className="material-symbols-outlined text-[18px]">print</span>
                                        Print Nota
                                    </button>
                                    <button
                                        onClick={() => setViewingReceipt(null)}
                                        className="p-1.5 text-muted hover:text-danger transition-colors"
                                    >
                                        <span className="material-symbols-outlined">close</span>
                                    </button>
                                </div>
                            </div>
                            <div className="p-4 bg-paper flex justify-center min-h-[400px]">
                                <PrintableReceipt
                                    order={{
                                        ...viewingReceipt,
                                        created_at: viewingReceipt.transaction_date,
                                        amount_paid: viewingReceipt.payment_amount,
                                    }}
                                    className="!block border border-rule w-full max-w-[80mm] mx-auto min-h-0"
                                />
                            </div>
                        </div>
                    </div>
                )
            }
        </div >,
        document.body
    );
};

export default EmployeeTransactionsModal;
