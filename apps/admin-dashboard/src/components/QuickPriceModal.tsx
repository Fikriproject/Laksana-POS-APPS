import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { Product } from '../pages/ProductsPage';

interface QuickPriceModalProps {
    isOpen: boolean;
    product: Product | null;
    onClose: () => void;
    onSuccess: (updatedProduct: Partial<Product>) => void;
    onSwitchToStock?: (product: Product) => void;
    canViewCost?: boolean;
    canUpdateStock?: boolean;
}

const formatRupiah = (val: number | string | null | undefined): string => {
    if (val === null || val === undefined || val === '') return 'Rp 0';
    const num = typeof val === 'string' ? parseFloat(val) : val;
    if (isNaN(num)) return 'Rp 0';
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(num);
};

export const QuickPriceModal: React.FC<QuickPriceModalProps> = ({
    isOpen,
    product,
    onClose,
    onSuccess,
    onSwitchToStock,
    canViewCost = false,
    canUpdateStock = false
}) => {
    const [price, setPrice] = useState<string>('');
    const [wholesalePrice, setWholesalePrice] = useState<string>('');
    const [wholesaleMinQty, setWholesaleMinQty] = useState<number>(12);
    const [resellerPrice, setResellerPrice] = useState<string>('');
    const [isSaving, setIsSaving] = useState<boolean>(false);

    useEffect(() => {
        if (product && isOpen) {
            setPrice(product.price ? product.price.toString() : '');
            setWholesalePrice(product.wholesale_price ? product.wholesale_price.toString() : '');
            setWholesaleMinQty(Number(product.wholesale_min_qty) || 12);
            setResellerPrice(product.reseller_price ? product.reseller_price.toString() : '');
        }
    }, [product, isOpen]);

    if (!isOpen || !product) return null;

    const cost = Number(product.purchase_price) || 0;
    const numPrice = parseFloat(price) || 0;
    const numWs = wholesalePrice !== '' ? parseFloat(wholesalePrice) : null;
    const numRs = resellerPrice !== '' ? parseFloat(resellerPrice) : null;

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!numPrice || numPrice <= 0) {
            toast.error('Harga jual eceran wajib diisi dengan nilai yang valid');
            return;
        }

        setIsSaving(true);
        try {
            const payload: any = {
                price: numPrice,
                wholesale_price: numWs,
                wholesale_min_qty: numWs !== null ? Math.max(1, Number(wholesaleMinQty) || 1) : null,
                reseller_price: numRs
            };

            const response = await api.patch(`/products/${product.id}/price`, payload);
            toast.success(`Harga "${product.name}" berhasil diperbarui!`);
            
            const updatedData = response.data?.data || payload;
            onSuccess(updatedData);
            onClose();
        } catch (err: any) {
            const msg = err.response?.data?.message || err.message || 'Gagal memperbarui harga';
            toast.error(msg);
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-shade/70 p-4 overflow-y-auto">
            <div className="bg-paper-2 rounded-2xl border border-rule w-full max-w-lg overflow-hidden my-auto">
                {/* Header Modal */}
                <div className="p-5 border-b border-rule flex items-center justify-between bg-paper-3">
                    <div className="flex items-center gap-3">
                        <div className="size-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                            <span className="material-symbols-outlined text-[22px]">price_change</span>
                        </div>
                        <div>
                            <h3 className="font-display text-sm font-medium text-ink flex items-center gap-2">
                                <span>Ubah Harga Jual Barang</span>
                                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-soft text-primary">
                                    Kasir / Staff
                                </span>
                            </h3>
                            <p className="text-xs text-muted">
                                Sesuaikan harga eceran, grosir, dan reseller barang ini
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-paper transition-colors"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                {/* Info Ringkas Produk */}
                <div className="dusk-well p-4 mx-5 mt-5">
                    <div className="flex items-start justify-between gap-2">
                        <div>
                            <h4 className="text-sm font-semibold text-ink leading-snug">
                                {product.name}
                            </h4>
                            <div className="flex flex-wrap items-center gap-2.5 text-xs text-muted tabular-nums mt-1">
                                <span>SKU: {product.sku || '-'}</span>
                                <span aria-hidden="true">/</span>
                                <span>Satuan: {product.base_unit || 'pcs'}</span>
                                <span aria-hidden="true">/</span>
                                <span className="text-success-ink font-semibold">
                                    Stok: {product.stock_quantity} {product.base_unit || 'pcs'}
                                </span>
                            </div>
                        </div>

                        {canUpdateStock && onSwitchToStock && (
                            <button
                                type="button"
                                onClick={() => onSwitchToStock(product)}
                                className="px-2.5 py-1 rounded-lg bg-success-bg text-success-ink border border-rule hover:bg-success hover:text-primary-ink text-xs font-semibold flex items-center gap-1 transition-colors shrink-0"
                                title="Buka modal input stok fisik"
                            >
                                <span className="material-symbols-outlined text-[14px]">inventory</span>
                                <span>Stok</span>
                            </button>
                        )}
                    </div>

                    {canViewCost && cost > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-rule flex items-center justify-between text-xs">
                            <span className="text-muted">Harga Modal Kulakan:</span>
                            <span className="tabular-nums font-bold text-ink">
                                {formatRupiah(cost)}
                            </span>
                        </div>
                    )}
                </div>

                {/* Form Inputs Harga */}
                <form onSubmit={handleSave} className="p-5 space-y-4">
                    {/* 1. Harga Eceran (Utama) */}
                    <div className="p-3.5 rounded-xl border border-primary/40 bg-primary-soft/50">
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-ink flex items-center gap-1.5">
                                <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
                                1. Harga Jual Eceran (Utama) *
                            </label>
                            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-soft text-primary">
                                Wajib
                            </span>
                        </div>
                        <p className="text-[11px] text-muted mb-2">
                            Harga umum per {product.base_unit || 'pcs'} untuk pelanggan eceran
                        </p>
                        <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted">
                                Rp
                            </span>
                            <input
                                type="number"
                                required
                                min="0"
                                step="any"
                                value={price}
                                onChange={e => setPrice(e.target.value)}
                                placeholder="0"
                                className="w-full pl-10 pr-4 py-2.5 bg-paper-2 border border-rule rounded-xl text-lg font-bold text-ink tabular-nums focus:outline-none focus:border-primary transition-colors"
                                autoFocus
                            />
                        </div>
                        <div className="flex items-center justify-between mt-1.5 text-xs tabular-nums">
                            <span className="font-semibold text-primary">
                                Preview: {formatRupiah(numPrice)} / {product.base_unit || 'pcs'}
                            </span>
                            {canViewCost && cost > 0 && numPrice > 0 && (
                                <span className={`text-[11px] font-semibold ${numPrice < cost ? 'text-danger-ink' : 'text-success-ink'}`}>
                                    {numPrice < cost ? `Di bawah modal (Rugi Rp ${formatRupiah(cost - numPrice).replace(/^Rp\s?/, '')})` : `Margin: Rp ${formatRupiah(numPrice - cost).replace(/^Rp\s?/, '')}`}
                                </span>
                            )}
                        </div>
                    </div>

                    {/* 2. Harga Grosir */}
                    <div className="p-3.5 rounded-xl border border-rule bg-paper">
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-ink flex items-center gap-1.5">
                                <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
                                2. Harga Grosir (Opsional)
                            </label>
                            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-soft text-primary">
                                Grosir
                            </span>
                        </div>
                        <p className="text-[11px] text-muted mb-2">
                            Harga khusus bagi pelanggan yang beli dalam jumlah minimal
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label className="block text-[11px] font-semibold text-muted mb-1">
                                    Harga Grosir / {product.base_unit || 'pcs'}
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">
                                        Rp
                                    </span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="any"
                                        value={wholesalePrice}
                                        onChange={e => setWholesalePrice(e.target.value)}
                                        placeholder="Kosongkan jika tdk ada"
                                        className="w-full pl-9 pr-3 py-2 bg-paper-2 border border-rule rounded-xl text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-primary"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="block text-[11px] font-semibold text-muted mb-1">
                                    Min. Beli Grosir ({product.base_unit || 'pcs'})
                                </label>
                                <div className="relative">
                                    <input
                                        type="number"
                                        min="1"
                                        value={wholesaleMinQty}
                                        onChange={e => setWholesaleMinQty(Math.max(1, parseInt(e.target.value) || 1))}
                                        className="w-full px-3 py-2 bg-paper-2 border border-rule rounded-xl text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-primary"
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted font-semibold">
                                        {product.base_unit || 'pcs'}
                                    </span>
                                </div>
                            </div>
                        </div>

                        {numWs !== null && numWs > 0 && (
                            <div className="flex items-center justify-between mt-2 pt-2 border-t border-rule text-[11px] tabular-nums">
                                <span className="font-semibold text-primary">
                                    {formatRupiah(numWs)} (Min {wholesaleMinQty} {product.base_unit || 'pcs'})
                                </span>
                                {numPrice > 0 && (
                                    <span className="text-muted">
                                        Lebih hemat Rp {formatRupiah(Math.max(0, numPrice - numWs)).replace(/^Rp\s?/, '')} dari ecer
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    {/* 3. Harga Reseller */}
                    <div className="p-3.5 rounded-xl border border-rule bg-paper">
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-xs font-semibold text-ink flex items-center gap-1.5">
                                <span className="size-2 rounded-full bg-apricot" aria-hidden="true" />
                                3. Harga Reseller (Opsional)
                            </label>
                            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-apricot-bg text-apricot-ink">
                                Reseller
                            </span>
                        </div>
                        <p className="text-[11px] text-muted mb-2">
                            Harga spesial per {product.base_unit || 'pcs'} untuk mitra reseller atau member terdaftar
                        </p>
                        <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">
                                Rp
                            </span>
                            <input
                                type="number"
                                min="0"
                                step="any"
                                value={resellerPrice}
                                onChange={e => setResellerPrice(e.target.value)}
                                placeholder="Kosongkan jika tdk ada harga reseller"
                                className="w-full pl-9 pr-3 py-2 bg-paper-2 border border-rule rounded-xl text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-primary"
                            />
                        </div>
                        {numRs !== null && numRs > 0 && (
                            <div className="flex items-center justify-between mt-2 pt-2 border-t border-rule text-[11px] tabular-nums">
                                <span className="font-semibold text-apricot-ink">
                                    Reseller: {formatRupiah(numRs)} / {product.base_unit || 'pcs'}
                                </span>
                                {numPrice > 0 && (
                                    <span className="text-muted">
                                        Selisih Rp {formatRupiah(Math.max(0, numPrice - numRs)).replace(/^Rp\s?/, '')}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Footer Tombol Aksi */}
                    <div className="pt-2 flex items-center justify-end gap-2.5">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-rule text-ink hover:bg-paper-3 transition-colors"
                        >
                            Batal
                        </button>
                        <button
                            type="submit"
                            disabled={isSaving}
                            className="dusk-btn-primary px-5 py-2.5 text-xs min-h-0"
                        >
                            {isSaving ? (
                                <>
                                    <div className="size-3.5 border-2 border-primary-ink/30 border-t-primary-ink rounded-full animate-spin motion-reduce:animate-none" />
                                    <span>Menyimpan…</span>
                                </>
                            ) : (
                                <>
                                    <span className="material-symbols-outlined text-[16px]">check</span>
                                    <span>Simpan Perubahan Harga</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default QuickPriceModal;
