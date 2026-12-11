import React, { useState } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';

interface BulkMarginModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    categories: Array<{ id: string | number; name: string }>;
}

export const BulkMarginModal: React.FC<BulkMarginModalProps> = ({
    isOpen,
    onClose,
    onSuccess,
    categories
}) => {
    const [baseMode, setBaseMode] = useState<'cost' | 'retail_discount'>('cost');
    const [wholesalePercent, setWholesalePercent] = useState<number>(25);
    const [resellerPercent, setResellerPercent] = useState<number>(20);
    const [minQty, setMinQty] = useState<number>(12);
    const [scope, setScope] = useState<'empty_only' | 'all'>('empty_only');
    const [selectedCategory, setSelectedCategory] = useState<string>('all');
    const [loading, setLoading] = useState<boolean>(false);

    if (!isOpen) return null;

    // Hitung simulasi interaktif dengan contoh modal 600 & ecer 2.000
    const sampleCost = 600;
    const sampleRetail = 2000;
    let rawWs = 0;
    let rawRs = 0;

    if (baseMode === 'retail_discount') {
        rawWs = sampleRetail * (1 - (wholesalePercent || 0) / 100);
        rawRs = sampleRetail * (1 - (resellerPercent || 0) / 100);
    } else {
        rawWs = sampleCost * (1 + (wholesalePercent || 0) / 100);
        rawRs = sampleCost * (1 + (resellerPercent || 0) / 100);
    }

    let previewWs = Math.round(rawWs / 100) * 100;
    let previewRs = Math.round(rawRs / 100) * 100;

    if (previewWs === previewRs && wholesalePercent !== resellerPercent && Math.abs(rawWs - rawRs) >= 1) {
        const ws50 = Math.round(rawWs / 50) * 50;
        const rs50 = Math.round(rawRs / 50) * 50;
        if (ws50 !== rs50) {
            previewWs = ws50;
            previewRs = rs50;
        } else {
            previewWs = Math.round(rawWs / 10) * 10;
            previewRs = Math.round(rawRs / 10) * 10;
        }
    }

    const handleApply = async () => {
        setLoading(true);
        try {
            const res = await api.post('/products/bulk-margin', {
                base_mode: baseMode,
                wholesale_percent: wholesalePercent,
                reseller_percent: resellerPercent,
                min_qty: minQty,
                scope,
                category_id: selectedCategory
            });

            const count = res.data?.data?.updated || 0;
            toast.success(`Berhasil menerapkan margin otomatis ke ${count} produk!`, { duration: 4000 });
            onSuccess();
            onClose();
        } catch (error: any) {
            console.error('Failed to apply bulk margin:', error);
            toast.error(error.response?.data?.message || 'Gagal menerapkan margin massal');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-shade/70">
            <div className="bg-paper-2 border border-rule rounded-2xl w-full max-w-md overflow-hidden flex flex-col">
                {/* Header */}
                <div className="px-5 py-4 border-b border-rule flex items-center justify-between shrink-0 bg-paper-3">
                    <div className="flex items-center gap-3">
                        <div className="size-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                            <span className="material-symbols-outlined text-[24px]">price_change</span>
                        </div>
                        <div>
                            <h3 className="font-display font-medium text-ink text-base">Terapkan Margin Massal</h3>
                            <p className="text-xs text-muted">Hitung otomatis harga grosir & reseller untuk produk toko</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        disabled={loading}
                        className="text-muted hover:text-ink p-1 rounded-lg"
                    >
                        <span className="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                {/* Form Controls */}
                <div className="p-5 space-y-4 text-xs">
                    {/* Metode Perhitungan Basis */}
                    <div className="space-y-1.5">
                        <label className="text-ink-2 font-semibold block">Basis Perhitungan:</label>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => setBaseMode('cost')}
                                className={`p-2.5 rounded-xl border text-left transition-colors ${
                                    baseMode === 'cost'
                                        ? 'border-primary bg-primary-soft text-primary font-semibold'
                                        : 'border-rule text-muted hover:bg-paper-3 hover:text-ink'
                                }`}
                            >
                                <div className="flex items-center gap-1.5 text-xs">
                                    <span className="material-symbols-outlined text-[16px]">trending_up</span>
                                    <span>Markup Modal</span>
                                </div>
                                <p className="text-[11px] text-muted mt-0.5 font-normal">Modal + Persen Markup</p>
                            </button>
                            <button
                                type="button"
                                onClick={() => setBaseMode('retail_discount')}
                                className={`p-2.5 rounded-xl border text-left transition-colors ${
                                    baseMode === 'retail_discount'
                                        ? 'border-primary bg-primary-soft text-primary font-semibold'
                                        : 'border-rule text-muted hover:bg-paper-3 hover:text-ink'
                                }`}
                            >
                                <div className="flex items-center gap-1.5 text-xs">
                                    <span className="material-symbols-outlined text-[16px]">sell</span>
                                    <span>Diskon dari Ecer</span>
                                </div>
                                <p className="text-[11px] text-muted mt-0.5 font-normal">Harga Jual - Diskon %</p>
                            </button>
                        </div>
                    </div>

                    {/* Cakupan Target */}
                    <div className="space-y-1.5">
                        <label className="text-ink-2 font-semibold block">Terapkan Ke:</label>
                        <div className="space-y-2 bg-paper p-3 rounded-xl border border-rule">
                            <label className="flex items-start gap-2 cursor-pointer font-medium text-ink">
                                <input
                                    type="radio"
                                    name="scope"
                                    value="empty_only"
                                    checked={scope === 'empty_only'}
                                    onChange={() => setScope('empty_only')}
                                    className="text-primary focus:ring-primary size-3.5 mt-0.5"
                                />
                                <div>
                                    <span>Hanya produk yang grosir/resellernya masih kosong</span>
                                    <span className="block text-[11px] text-muted font-normal">Tidak akan mengubah produk yang sudah memiliki harga</span>
                                </div>
                            </label>
                            <label className="flex items-start gap-2 cursor-pointer font-medium text-ink">
                                <input
                                    type="radio"
                                    name="scope"
                                    value="all"
                                    checked={scope === 'all'}
                                    onChange={() => setScope('all')}
                                    className="text-primary focus:ring-primary size-3.5 mt-0.5"
                                />
                                <div>
                                    <span className="font-semibold text-primary">Semua produk (timpa & perbarui harga lama)</span>
                                    <span className="block text-[11px] text-muted font-normal">Pilih opsi ini jika ingin merubah ulang harga yang sudah pernah diset</span>
                                </div>
                            </label>
                        </div>
                    </div>

                    {/* Filter Kategori */}
                    <div className="space-y-1">
                        <label className="text-ink-2 font-semibold block">Kategori Produk:</label>
                        <select
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            className="dusk-input h-9 font-medium"
                        >
                            <option value="all">Semua Kategori</option>
                            {categories.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Persentase Margin / Diskon */}
                    <div className="grid grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                            <label className="text-ink-2 font-semibold block">
                                {baseMode === 'cost' ? 'Margin Grosir (+%)' : 'Diskon Grosir (-%)'}
                            </label>
                            <div className="flex items-center gap-1.5">
                                <input
                                    type="number"
                                    value={wholesalePercent}
                                    onChange={(e) => setWholesalePercent(Number(e.target.value))}
                                    className="dusk-input h-9 font-bold tabular-nums"
                                />
                                <span className="font-bold text-muted">%</span>
                            </div>
                            <span className="text-[11px] text-muted tabular-nums">Min. beli {minQty} pcs</span>
                        </div>

                        <div className="space-y-1">
                            <label className="text-ink-2 font-semibold block">
                                {baseMode === 'cost' ? 'Margin Reseller (+%)' : 'Diskon Reseller (-%)'}
                            </label>
                            <div className="flex items-center gap-1.5">
                                <input
                                    type="number"
                                    value={resellerPercent}
                                    onChange={(e) => setResellerPercent(Number(e.target.value))}
                                    className="dusk-input h-9 font-bold tabular-nums"
                                />
                                <span className="font-bold text-muted">%</span>
                            </div>
                            <span className="text-[11px] text-muted">
                                {baseMode === 'cost' ? 'Di atas harga modal' : 'Potongan dari harga ecer'}
                            </span>
                        </div>
                    </div>

                    {/* Simulasi Interaktif Instan */}
                    <div className="p-3 bg-primary-soft rounded-xl border border-rule text-[11px] space-y-2">
                        <div className="flex items-center justify-between font-semibold text-primary">
                            <span className="flex items-center gap-1">
                                <span className="material-symbols-outlined text-[15px]">calculate</span>
                                <span>Simulasi Hasil Perhitungan:</span>
                            </span>
                            <span className="text-[11px] font-normal text-muted tabular-nums">
                                (Modal Rp 600 / Ecer Rp 2.000)
                            </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                            <div className="bg-paper-2 p-2 rounded-lg border border-rule">
                                <span className="text-[11px] text-muted block font-medium">Harga Grosir:</span>
                                <span className="font-bold text-primary text-sm tabular-nums">
                                    Rp {previewWs.toLocaleString('id-ID')}
                                </span>
                            </div>
                            <div className="bg-paper-2 p-2 rounded-lg border border-rule">
                                <span className="text-[11px] text-muted block font-medium">Harga Reseller:</span>
                                <span className="font-bold text-apricot-ink text-sm tabular-nums">
                                    Rp {previewRs.toLocaleString('id-ID')}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Footer Buttons */}
                <div className="px-5 py-3.5 border-t border-rule flex justify-end gap-2 shrink-0 bg-paper-3">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={loading}
                        className="px-4 py-2 rounded-xl border border-rule text-ink text-xs font-semibold hover:bg-paper"
                    >
                        Batal
                    </button>
                    <button
                        type="button"
                        onClick={handleApply}
                        disabled={loading}
                        className="dusk-btn-primary px-5 py-2 text-xs min-h-0"
                    >
                        {loading ? (
                            <>
                                <span className="material-symbols-outlined text-[16px] animate-spin motion-reduce:animate-none">progress_activity</span>
                                <span>Menghitung…</span>
                            </>
                        ) : (
                            <>
                                <span className="material-symbols-outlined text-[16px]">bolt</span>
                                <span>Terapkan Sekarang</span>
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default BulkMarginModal;
