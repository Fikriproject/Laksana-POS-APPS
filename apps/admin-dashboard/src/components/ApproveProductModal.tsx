import React, { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { Product } from '../pages/ProductsPage';
import { useConfirm } from '../context/ConfirmContext';

interface CategoryOption {
    id: number | string;
    name: string;
}

interface ApproveProductModalProps {
    isOpen: boolean;
    product: Product | null;
    categories: CategoryOption[];
    onClose: () => void;
    onApproved: () => void;
    onRejected: () => void;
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

export const ApproveProductModal: React.FC<ApproveProductModalProps> = ({
    isOpen,
    product,
    categories,
    onClose,
    onApproved,
    onRejected
}) => {
    const { confirm } = useConfirm();

    const [name, setName] = useState('');
    const [sku, setSku] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [stockQuantity, setStockQuantity] = useState('0');
    const [baseUnit, setBaseUnit] = useState('pcs');
    const [purchasePrice, setPurchasePrice] = useState('');
    const [price, setPrice] = useState('');
    const [wholesalePrice, setWholesalePrice] = useState('');
    const [wholesaleMinQty, setWholesaleMinQty] = useState('12');
    const [resellerPrice, setResellerPrice] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    const [isRejecting, setIsRejecting] = useState(false);

    useEffect(() => {
        if (product && isOpen) {
            setName(product.name || '');
            setSku(product.sku || '');
            setCategoryId(product.category_id ? String(product.category_id) : '');
            setStockQuantity(String(product.stock_quantity ?? 0));
            setBaseUnit(product.base_unit || 'pcs');
            setPurchasePrice(product.purchase_price && Number(product.purchase_price) > 0 ? String(product.purchase_price) : '');
            setPrice(product.price && Number(product.price) > 0 ? String(product.price) : '');
            setWholesalePrice(product.wholesale_price ? String(product.wholesale_price) : '');
            setWholesaleMinQty(String(product.wholesale_min_qty || 12));
            setResellerPrice(product.reseller_price ? String(product.reseller_price) : '');
        }
    }, [product, isOpen]);

    if (!isOpen || !product) return null;

    const numCost = parseFloat(purchasePrice) || 0;
    const numPrice = parseFloat(price) || 0;
    const numWs = wholesalePrice !== '' ? parseFloat(wholesalePrice) : null;
    const numRs = resellerPrice !== '' ? parseFloat(resellerPrice) : null;

    const handleAutoMargin = () => {
        if (numCost <= 0) {
            toast.error('Isi Harga Modal (HPP) terlebih dahulu untuk menghitung margin otomatis.');
            return;
        }
        const round100 = (v: number) => Math.ceil(v / 100) * 100;
        setPrice(String(round100(numCost * 1.35)));
        setWholesalePrice(String(round100(numCost * 1.20)));
        setResellerPrice(String(round100(numCost * 1.10)));
        toast.success('Harga eceran (+35%), grosir (+20%), & reseller (+10%) otomatis dihitung!');
    };

    const calcMargin = (sellVal: number | null) => {
        if (!sellVal || sellVal <= 0 || numCost <= 0) return null;
        const profit = sellVal - numCost;
        const pct = ((profit / numCost) * 100).toFixed(1);
        return { profit, pct, isLoss: profit < 0 };
    };

    const handleApprove = async (e: React.FormEvent) => {
        e.preventDefault();
        if (purchasePrice === '' || isNaN(parseFloat(purchasePrice)) || parseFloat(purchasePrice) < 0) {
            toast.error('Harga Modal (HPP) wajib diisi.');
            return;
        }
        if (!numPrice || numPrice <= 0) {
            toast.error('Harga Jual Eceran wajib diisi (> Rp 0) sebelum produk diaktifkan.');
            return;
        }

        setIsSaving(true);
        try {
            await api.patch(`/products/${product.id}/approve`, {
                name: name.trim(),
                sku: sku.trim(),
                category_id: categoryId ? Number(categoryId) : null,
                stock_quantity: Math.max(0, parseInt(stockQuantity, 10) || 0),
                base_unit: baseUnit.trim() || 'pcs',
                purchase_price: parseFloat(purchasePrice),
                price: numPrice,
                wholesale_price: numWs,
                wholesale_min_qty: numWs !== null ? Math.max(1, parseInt(wholesaleMinQty, 10) || 12) : 12,
                reseller_price: numRs
            });
            toast.success(`"${name}" disetujui & kini aktif di katalog serta kasir POS!`);
            onApproved();
            onClose();
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Gagal menyetujui produk');
        } finally {
            setIsSaving(false);
        }
    };

    const handleReject = async () => {
        const ok = await confirm({
            title: 'Tolak Pengajuan Produk?',
            message: `Pengajuan "${product.name}" dari ${product.submitted_by || 'Kasir'} akan ditolak dan dihapus permanen dari antrean. Lanjutkan?`,
            confirmText: 'Ya, Tolak & Hapus',
            cancelText: 'Batal',
            type: 'danger'
        });
        if (!ok) return;

        setIsRejecting(true);
        try {
            await api.delete(`/products/${product.id}/reject`);
            toast.success(`Pengajuan "${product.name}" ditolak dan dihapus.`);
            onRejected();
            onClose();
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Gagal menolak pengajuan');
        } finally {
            setIsRejecting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-shade/70 p-4 overflow-y-auto">
            <div className="bg-paper-2 rounded-2xl border border-rule w-full max-w-2xl overflow-hidden my-auto">
                {/* Header */}
                <div className="p-5 border-b border-rule flex items-center justify-between bg-apricot-bg">
                    <div className="flex items-center gap-3">
                        <div className="size-10 rounded-xl bg-paper-2 border border-rule text-apricot-ink flex items-center justify-center">
                            <span className="material-symbols-outlined text-[22px]">fact_check</span>
                        </div>
                        <div>
                            <h3 className="font-display text-sm font-medium text-ink flex items-center gap-2 flex-wrap">
                                <span>Konfirmasi Produk Baru &amp; Input Modal</span>
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-paper-2 border border-rule text-apricot-ink">
                                    Diajukan: {product.submitted_by || 'Kasir'}
                                </span>
                            </h3>
                            <p className="text-xs text-muted">
                                Lengkapi harga modal (HPP) dan periksa data barang sebelum diaktifkan ke kasir POS.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-paper-2"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <form onSubmit={handleApprove} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
                    {/* Data Dasar Barang */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-paper border border-rule">
                        <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                                Nama Barang *
                            </label>
                            <input
                                type="text"
                                required
                                value={name}
                                onChange={e => setName(e.target.value)}
                                className="dusk-input py-2 text-sm font-semibold"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                                SKU / Barcode
                            </label>
                            <input
                                type="text"
                                value={sku}
                                onChange={e => setSku(e.target.value)}
                                className="dusk-input py-2 text-xs tabular-nums font-semibold"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                                Kategori
                            </label>
                            <select
                                value={categoryId}
                                onChange={e => setCategoryId(e.target.value)}
                                className="dusk-input py-2 text-xs font-medium"
                            >
                                <option value="">Tanpa Kategori</option>
                                {categories.map(c => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                                Stok Awal ({baseUnit})
                            </label>
                            <input
                                type="number"
                                min="0"
                                value={stockQuantity}
                                onChange={e => setStockQuantity(e.target.value)}
                                className="dusk-input py-2 text-sm font-bold tabular-nums"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                                Satuan Dasar
                            </label>
                            <input
                                type="text"
                                value={baseUnit}
                                onChange={e => setBaseUnit(e.target.value)}
                                className="dusk-input py-2 text-xs font-semibold"
                            />
                        </div>
                    </div>

                    {/* Input Utama Admin: Harga Modal (HPP) */}
                    <div className="p-4 rounded-xl border border-rule bg-apricot-bg">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <label className="text-xs font-bold text-apricot-ink flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[16px]">payments</span>
                                <span>Harga Pokok / Modal Kulakan (HPP) *</span>
                            </label>
                            <button
                                type="button"
                                onClick={handleAutoMargin}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary-soft hover:bg-paper-2 text-primary text-[11px] font-semibold border border-rule transition-colors"
                            >
                                <span className="material-symbols-outlined text-[14px]">bolt</span>
                                <span>Isi Otomatis Harga Jual dari Modal</span>
                            </button>
                        </div>
                        <div className="relative">
                            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-apricot-ink">Rp</span>
                            <input
                                type="number"
                                required
                                min="0"
                                step="any"
                                value={purchasePrice}
                                onChange={e => setPurchasePrice(e.target.value)}
                                placeholder="Masukkan harga beli / modal per satuan…"
                                className="w-full pl-10 pr-4 py-2.5 bg-paper-2 border border-rule rounded-xl text-lg font-bold text-ink tabular-nums focus:outline-none focus:border-primary"
                                autoFocus
                            />
                        </div>
                        <p className="text-[11px] text-apricot-ink mt-1 tabular-nums">
                            Modal: <strong>{formatRupiah(numCost)}</strong> / {baseUnit || 'pcs'} (hanya dilihat oleh Admin).
                        </p>
                    </div>

                    {/* Harga Jual Eceran, Grosir & Reseller */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {/* Eceran */}
                        <div className="p-3 rounded-xl border border-rule bg-paper">
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-soft text-primary">
                                    Eceran *
                                </span>
                                {!price && (
                                    <span className="text-[11px] font-semibold text-danger-ink">Belum diisi kasir</span>
                                )}
                            </div>
                            <div className="relative mt-1.5">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">Rp</span>
                                <input
                                    type="number"
                                    required
                                    min="1"
                                    step="any"
                                    value={price}
                                    onChange={e => setPrice(e.target.value)}
                                    placeholder="Minimal 1"
                                    className="w-full pl-8 pr-2.5 py-2 bg-paper-2 border border-rule rounded-lg text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-primary"
                                />
                            </div>
                            {(() => {
                                const m = calcMargin(numPrice);
                                if (!m) return <p className="text-[11px] text-muted mt-1">Harga jual utama</p>;
                                return (
                                    <p className={`text-[11px] font-semibold mt-1 tabular-nums ${m.isLoss ? 'text-danger-ink' : 'text-success-ink'}`}>
                                        {m.isLoss ? `Rugi ${formatRupiah(Math.abs(m.profit))}` : `Laba ${formatRupiah(m.profit)} (${m.pct}%)`}
                                    </p>
                                );
                            })()}
                        </div>

                        {/* Grosir */}
                        <div className="p-3 rounded-xl border border-rule bg-paper">
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-primary-soft text-primary">
                                    Grosir
                                </span>
                                <div className="flex items-center gap-1 text-[11px] text-muted">
                                    <span>Min:</span>
                                    <input
                                        type="number"
                                        min="1"
                                        value={wholesaleMinQty}
                                        onChange={e => setWholesaleMinQty(e.target.value)}
                                        className="w-11 px-1 py-0.5 text-center rounded bg-paper-2 border border-rule text-[11px] font-semibold text-ink tabular-nums"
                                    />
                                </div>
                            </div>
                            <div className="relative mt-1.5">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">Rp</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={wholesalePrice}
                                    onChange={e => setWholesalePrice(e.target.value)}
                                    placeholder="Opsional"
                                    className="w-full pl-8 pr-2.5 py-2 bg-paper-2 border border-rule rounded-lg text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-primary"
                                />
                            </div>
                            {(() => {
                                const m = calcMargin(numWs);
                                if (!m) return <p className="text-[11px] text-muted mt-1">Opsional</p>;
                                return (
                                    <p className={`text-[11px] font-semibold mt-1 tabular-nums ${m.isLoss ? 'text-danger-ink' : 'text-primary'}`}>
                                        {m.isLoss ? `Rugi ${formatRupiah(Math.abs(m.profit))}` : `Laba ${formatRupiah(m.profit)} (${m.pct}%)`}
                                    </p>
                                );
                            })()}
                        </div>

                        {/* Reseller */}
                        <div className="p-3 rounded-xl border border-rule bg-paper">
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-apricot-bg text-apricot-ink">
                                    Reseller
                                </span>
                            </div>
                            <div className="relative mt-1.5">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted">Rp</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={resellerPrice}
                                    onChange={e => setResellerPrice(e.target.value)}
                                    placeholder="Opsional"
                                    className="w-full pl-8 pr-2.5 py-2 bg-paper-2 border border-rule rounded-lg text-sm font-bold text-ink tabular-nums focus:outline-none focus:border-primary"
                                />
                            </div>
                            {(() => {
                                const m = calcMargin(numRs);
                                if (!m) return <p className="text-[11px] text-muted mt-1">Opsional</p>;
                                return (
                                    <p className={`text-[11px] font-semibold mt-1 tabular-nums ${m.isLoss ? 'text-danger-ink' : 'text-apricot-ink'}`}>
                                        {m.isLoss ? `Rugi ${formatRupiah(Math.abs(m.profit))}` : `Laba ${formatRupiah(m.profit)} (${m.pct}%)`}
                                    </p>
                                );
                            })()}
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="pt-3 border-t border-rule flex flex-wrap items-center justify-between gap-2">
                        <button
                            type="button"
                            onClick={handleReject}
                            disabled={isRejecting || isSaving}
                            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold border border-rule bg-danger-bg text-danger-ink hover:bg-danger hover:text-primary-ink transition-colors flex items-center gap-1.5"
                        >
                            <span className="material-symbols-outlined text-[16px]">delete_forever</span>
                            <span>{isRejecting ? 'Menghapus…' : 'Tolak & Hapus'}</span>
                        </button>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-rule text-ink hover:bg-paper-3 transition-colors"
                            >
                                Batal
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving || isRejecting}
                                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-success hover:opacity-90 text-primary-ink transition-opacity flex items-center gap-1.5"
                            >
                                {isSaving ? (
                                    <>
                                        <div className="size-3.5 border-2 border-primary-ink/30 border-t-primary-ink rounded-full animate-spin motion-reduce:animate-none" />
                                        <span>Mengaktifkan…</span>
                                    </>
                                ) : (
                                    <>
                                        <span className="material-symbols-outlined text-[16px]">check_circle</span>
                                        <span>Setujui &amp; Aktifkan Produk</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default ApproveProductModal;
