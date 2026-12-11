import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

interface Product {
    id: string;
    name: string;
    sku: string;
    stock_quantity: number;
    low_stock_threshold: number;
    price: number;
}

interface LowStockReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    products: Product[];
    userRole?: string;
}

const LowStockReportModal = ({ isOpen, onClose, products, userRole }: LowStockReportModalProps) => {
    const [reportingId, setReportingId] = useState<string | null>(null);
    const navigate = useNavigate();

    const handleReport = async (product: Product) => {
        if (!confirm(`Laporkan stok menipis untuk ${product.name}?`)) return;

        setReportingId(product.id);
        try {
            await api.post('/stock-reports', {
                product_id: product.id,
                notes: `Stok tersisa: ${product.stock_quantity}. Ambang batas: ${product.low_stock_threshold}`
            });
            alert('Laporan berhasil dikirim ke Admin.');
        } catch (error) {
            console.error('Failed to report stock', error);
            alert('Gagal mengirim laporan.');
        } finally {
            setReportingId(null);
        }
    };

    const handleRestock = (product: Product) => {
        navigate('/inventory', { state: { action: 'stock-in', productId: product.id, productName: product.name } });
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-shade/70">
            <div className="bg-paper-2 border border-rule rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col transition-colors">
                <div className="p-6 border-b border-rule flex justify-between items-center">
                    <h2 className="font-display text-xl font-medium text-ink">Laporan Stok Menipis</h2>
                    <button onClick={onClose} className="text-muted hover:text-ink text-sm">
                        <span className="material-symbols-outlined">close</span>
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6">
                    {products.length === 0 ? (
                        <div className="text-center text-muted py-8">
                            Tidak ada produk dengan stok menipis saat ini.
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {products.map(product => (
                                <div key={product.id} className="flex items-center justify-between p-4 bg-paper rounded-xl border border-rule transition-colors">
                                    <div>
                                        <h3 className="font-semibold text-ink">{product.name}</h3>
                                        <p className="text-sm text-muted tabular-nums">SKU: {product.sku}</p>
                                        <div className="flex gap-4 mt-2 text-sm tabular-nums">
                                            <span className="text-danger-ink font-medium">Sisa: {product.stock_quantity}</span>
                                            <span className="text-muted">Min: {product.low_stock_threshold}</span>
                                        </div>
                                    </div>
                                    {userRole === 'admin' ? (
                                        <button
                                            onClick={() => handleRestock(product)}
                                            className="px-4 py-2 bg-success-bg text-success-ink border border-rule hover:bg-success hover:text-primary-ink rounded-lg transition-colors text-sm font-semibold flex items-center gap-2"
                                        >
                                            <span className="material-symbols-outlined text-sm">add_box</span>
                                            Isi Stok
                                        </button>
                                    ) : (
                                        <button
                                            onClick={() => handleReport(product)}
                                            disabled={reportingId === product.id}
                                            className="px-4 py-2 bg-primary-soft text-primary border border-rule hover:bg-primary hover:text-primary-ink rounded-lg transition-colors text-sm font-semibold flex items-center gap-2"
                                        >
                                            {reportingId === product.id ? (
                                                <span className="material-symbols-outlined animate-spin motion-reduce:animate-none text-sm">refresh</span>
                                            ) : (
                                                <span className="material-symbols-outlined text-sm">campaign</span>
                                            )}
                                            Lapor
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="p-6 border-t border-rule flex justify-end">
                    <button
                        onClick={onClose}
                        className="px-4 py-2 bg-paper-3 border border-rule text-ink rounded-lg hover:bg-paper transition-colors font-medium text-sm"
                    >
                        Tutup
                    </button>
                </div>
            </div>
        </div>
    );
};

export default LowStockReportModal;
