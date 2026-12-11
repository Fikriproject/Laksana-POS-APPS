import React from 'react';
import { formatRupiah, formatDateTime } from '../utils/format';

interface ReceiptItem {
    product_name: string;
    quantity: number;
    unit_price?: number;
    price?: number; // fallback
    subtotal: number;
    unit_name?: string;
    price_tier?: string;
}

interface ReceiptOrder {
    order_number: string;
    created_at: string;
    user_name?: string;
    items: ReceiptItem[];
    subtotal: number;
    discount_amount: number;
    tax_amount: number;
    total_amount: number;
    amount_paid?: number;
    payment_method?: string;
}

interface PrintableReceiptProps {
    order: ReceiptOrder | null;
    className?: string; // Allow custom styling/overrides
}

const PrintableReceipt: React.FC<PrintableReceiptProps> = ({ order, className = '' }) => {
    // Baca pengaturan printer aktif (refresh setiap kali order berubah agar selalu sinkron)
    const printerConfig = React.useMemo(() => {
        try {
            const saved = localStorage.getItem('pos_printer_settings');
            if (saved) return JSON.parse(saved);
        } catch (e) {}
        return {
            paperWidth: '80mm',
            receiptCopies: 1,
            storeName: 'Kasir Laksana',
            storeAddress: 'Kramat Dukupuntang',
            storePhone: '+62 851-8316-7100',
            receiptFooter: 'Barang yang sudah dibeli tidak dapat ditukar/dikembalikan'
        };
    }, [order]);

    const is80mm = (printerConfig.paperWidth || '80mm') === '80mm';
    const maxWidthClass = is80mm ? 'max-w-[80mm]' : 'max-w-[58mm]';
    const copies = printerConfig.receiptCopies === 2 ? 2 : 1;
    const copyLabels = copies === 2 ? ['ARSIP TOKO', 'UNTUK PELANGGAN'] : [''];

    // If no order, don't render anything in print
    if (!order) {
        return null;
    }

    return (
        <div id="printable-receipt" className={`hidden print:block print:w-full print:bg-white text-black font-mono bg-white ${className}`}>
            {copyLabels.map((copyLabel, copyIdx) => (
                <div
                    key={copyIdx}
                    className={`${maxWidthClass} mx-auto p-4 sm:p-6 ${copyIdx < copyLabels.length - 1 ? 'break-after-page' : ''}`}
                    style={copyIdx < copyLabels.length - 1 ? { pageBreakAfter: 'always' } : undefined}
                >
                    <div className="text-center mb-3">
                        <h2 className="font-bold text-lg sm:text-xl uppercase">{printerConfig.storeName || 'KASIR LAKSANA'}</h2>
                        {printerConfig.storeAddress && <p className="text-xs sm:text-sm">{printerConfig.storeAddress}</p>}
                        {printerConfig.storePhone && <p className="text-xs sm:text-sm">Telp: {printerConfig.storePhone}</p>}
                        {copyLabel && (
                            <p className="text-[10px] font-bold uppercase tracking-wider mt-1 border border-black inline-block px-2 py-0.5">
                                {copyLabel}
                            </p>
                        )}
                    </div>

                    <div className="border-b border-dashed border-black my-2"></div>

                    <div className="text-sm mb-2">
                        <div className="flex justify-between">
                            <span>No:</span>
                            <span>{order.order_number}</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Tgl:</span>
                            <span>{formatDateTime(order.created_at)}</span>
                        </div>
                        <div className="flex justify-between">
                            <span>Kasir:</span>
                            <span>{order.user_name || 'Admin'}</span>
                        </div>
                    </div>

                    <div className="border-b border-dashed border-black my-2"></div>

                    <div className="text-sm space-y-2">
                        {(order.items || []).map((item, index) => (
                            <div key={index}>
                                <div className="font-bold">{item.product_name}</div>
                                <div className="flex justify-between">
                                    <span>
                                        {item.quantity} {item.unit_name && item.unit_name !== 'pcs' ? item.unit_name : 'x'} {formatRupiah(Number(item.unit_price || item.price || 0))}
                                        {item.price_tier && item.price_tier !== 'retail' ? (
                                            <span className="text-[10px] ml-1 uppercase text-gray-700">({item.price_tier})</span>
                                        ) : null}
                                    </span>
                                    <span>{formatRupiah(Number(item.subtotal))}</span>
                                </div>
                            </div>
                        ))}
                        {(!order.items || order.items.length === 0) && (
                            <div className="text-center text-gray-400 italic">No Items Data</div>
                        )}
                    </div>

                    <div className="border-b border-dashed border-black my-2"></div>

                    <div className="text-sm space-y-1">
                        <div className="flex justify-between">
                            <span>Subtotal</span>
                            <span>{formatRupiah(Number(order.subtotal))}</span>
                        </div>
                        {Number(order.discount_amount) > 0 && (
                            <div className="flex justify-between text-red-600">
                                <span>Diskon</span>
                                <span>-{formatRupiah(Number(order.discount_amount))}</span>
                            </div>
                        )}
                        <div className="flex justify-between">
                            <span>Pajak</span>
                            <span>{formatRupiah(Number(order.tax_amount))}</span>
                        </div>
                        <div className="flex justify-between font-bold text-lg mt-2">
                            <span>TOTAL</span>
                            <span>{formatRupiah(Number(order.total_amount))}</span>
                        </div>
                        {order.amount_paid !== undefined && Number(order.amount_paid) > 0 && (
                            <>
                                <div className="flex justify-between mt-2">
                                    <span>Bayar</span>
                                    <span>{formatRupiah(Number(order.amount_paid))}</span>
                                </div>
                                <div className="flex justify-between">
                                    <span>Kembali</span>
                                    <span>{formatRupiah(Number(order.amount_paid) - Number(order.total_amount))}</span>
                                </div>
                            </>
                        )}
                        {order.payment_method && (
                            <div className="flex justify-between mt-1 text-xs uppercase">
                                <span>Metode</span>
                                <span>{order.payment_method}</span>
                            </div>
                        )}
                    </div>

                    <div className="border-b border-dashed border-black my-4"></div>

                    <div className="text-center text-sm">
                        <p>Terima Kasih</p>
                        <p>{printerConfig.receiptFooter || "Barang yang sudah dibeli tidak dapat ditukar/dikembalikan"}</p>
                    </div>

                    {/* Feed Spacing untuk Thermal Cutter */}
                    <div className="h-10"></div>
                </div>
            ))}
        </div>
    );
};

export default PrintableReceipt;

