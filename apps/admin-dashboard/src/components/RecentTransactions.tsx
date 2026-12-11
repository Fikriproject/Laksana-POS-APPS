import { useAuth } from '../context/AuthContext';
import { formatRupiah } from '../utils/format';

type TransactionStatus = 'completed' | 'pending' | 'failed' | 'refunded' | 'cancelled';

interface Transaction {
    id: string;
    order_number: string;
    customer_name?: string;
    total_amount: string | number;
    status: TransactionStatus;
}

interface RecentTransactionsProps {
    transactions: Transaction[];
}

const statusStyles: Record<string, { bg: string; label: string }> = {
    completed: { bg: 'bg-success-bg text-success-ink border border-success/25', label: 'Selesai' },
    pending: { bg: 'bg-apricot-bg text-apricot-ink border border-apricot/30', label: 'Menunggu' },
    failed: { bg: 'bg-danger-bg text-danger-ink border border-danger/30', label: 'Gagal' },
    refunded: { bg: 'bg-primary-soft text-primary border border-primary/25', label: 'Refund' },
    cancelled: { bg: 'bg-paper-3 text-muted border border-rule', label: 'Dibatalkan' },
};

const RecentTransactions = ({ transactions }: RecentTransactionsProps) => {
    const { user } = useAuth();

    const formatCurrency = (amount: string | number) => {
        return formatRupiah(amount as number);
    };

    return (
        <section className="bg-paper-2 rounded-xl border border-rule flex flex-col h-full overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-rule flex justify-between items-center">
                <div>
                    <h3 className="font-display text-base sm:text-lg font-medium text-ink">Transaksi Terakhir</h3>
                    <p className="text-xs text-muted mt-0.5">Riwayat nota transaksi terbaru kasir</p>
                </div>
                {(user?.role === 'admin' || user?.role === 'manager') && (
                    <a href="/reports" className="text-primary text-xs font-medium hover:underline inline-flex items-center gap-1">
                        <span>Lihat Semua</span>
                        <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                    </a>
                )}
            </div>
            <div className="p-0 overflow-x-auto">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="text-xs font-medium text-muted border-b border-rule bg-paper-3/60">
                            <th className="px-5 py-3">No. Nota</th>
                            <th className="px-5 py-3">Pelanggan</th>
                            <th className="px-5 py-3">Total</th>
                            <th className="px-5 py-3 text-right">Status</th>
                        </tr>
                    </thead>
                    <tbody className="text-xs">
                        {transactions.length === 0 ? (
                            <tr>
                                <td colSpan={4} className="px-6 py-8 text-center text-muted font-medium">
                                    Belum ada transaksi terbaru
                                </td>
                            </tr>
                        ) : (
                            transactions.map((transaction, index) => {
                                const st = statusStyles[transaction.status] || statusStyles['completed'];
                                return (
                                    <tr
                                        key={transaction.id}
                                        className={`${index < transactions.length - 1 ? 'border-b border-rule' : ''} hover:bg-paper-3/60 transition-colors`}
                                    >
                                        <td className="px-5 py-3.5 font-medium text-ink font-mono">{transaction.order_number}</td>
                                        <td className="px-5 py-3.5 text-ink-2">{transaction.customer_name || 'Pelanggan Umum'}</td>
                                        <td className="px-5 py-3.5 font-medium text-ink num">{formatCurrency(transaction.total_amount)}</td>
                                        <td className="px-5 py-3.5 text-right">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${st.bg}`}>
                                                {st.label}
                                            </span>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    );
};

export default RecentTransactions;
