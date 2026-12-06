import React, { useState, useEffect, useMemo } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { matchesProductSearch } from '../utils/productSearch';

interface ProductCandidate {
    product_id: string;
    name: string;
    sku: string;
    category_name?: string;
    barcode?: string | null;
    units?: { unit_name?: string; barcode?: string | null }[];
    base_unit: string;
    purchase_price: number;
    score?: number;
}

interface ScannedRow {
    row_index: number;
    raw_name: string;
    qty: number;
    invoice_unit: string;
    unit_price: number;
    subtotal: number;
    product_id: string | null;
    product_name: string;
    product_sku: string;
    base_unit: string;
    current_purchase_price: number;
    conversion_factor: number;
    stock_qty_added: number;
    cost_per_base_unit: number;
    confidence: number;
    match_source: string;
    match_status: 'matched' | 'review' | 'unmatched';
    candidates: ProductCandidate[];
    save_mapping: boolean;
}

interface AliasMapping {
    id: string;
    supplier_name_normalized: string;
    raw_item_name: string;
    product_name: string;
    product_sku: string;
    invoice_unit: string;
    conversion_factor: number;
    usage_count: number;
    last_unit_price: number | null;
    updated_at: string;
}

interface PurchaseHistoryItem {
    id: string;
    supplier_name: string;
    doc_number: string | null;
    doc_date: string | null;
    is_paid: number | boolean;
    nett_total: number;
    items_count: number;
    user_name: string;
    created_at: string;
}

interface PurchaseInvoiceScannerProps {
    onCommitted?: () => void;
}

const SAMPLE_INVOICES: Record<string, { label: string; text: string }> = {
    serba_indah: {
        label: 'Contoh Nota Dot-Matrix (Serba Indah Paper)',
        text: `SERBA INDAH PAPER
No. Dok : JL-SIP-0020256
Tgl. Dok : 30/11/2026
Pelanggan : IBU LAKSANA
1 PLASTIK UNDANGAN 13.5 X 21    4 PAK    8,300    33,200
2 BLANGKO RAYYA 355             4 PAK   41,000   164,000
LUNAS 02 DEC 2026
Nett Total   197,200`,
    },
    atk_grosir: {
        label: 'Contoh Nota ATK & Packaging',
        text: `TOKO ATK NUSANTARA JAYA
No. Dok : INV-ATK-20261205
Tgl. Dok : 05/12/2026
1 BC 280                        2 LS    240,000   480,000
2 PB SM 18465-2                 5 PAK    32,500   162,500
3 LL B5 50                      10 PK    4,800    48,000
4 DISP LKB JENIA 2"             3 PCS   13,500    40,500
5 GNTG M2000 SM-0680            6 PCS    6,800    40,800
LUNAS
Grand Total   771,800`,
    },
};

const formatRupiah = (val: number) =>
    new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(Math.round(val || 0));

const PurchaseInvoiceScanner: React.FC<PurchaseInvoiceScannerProps> = ({ onCommitted }) => {
    const [inputMode, setInputMode] = useState<'image' | 'text' | 'manual'>('image');
    const [rawText, setRawText] = useState('');
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [imageBase64, setImageBase64] = useState<string | null>(null);
    const [imageMime, setImageMime] = useState<string>('image/jpeg');
    const [customGeminiKey, setCustomGeminiKey] = useState('');
    const [showApiConfig, setShowApiConfig] = useState(false);
    const [savingApiKey, setSavingApiKey] = useState(false);
    const [serverApiStatus, setServerApiStatus] = useState<{
        has_api_key: boolean;
        source: string;
        masked_key: string | null;
        model?: string;
    }>({ has_api_key: false, source: 'none', masked_key: null });

    const [scanning, setScanning] = useState(false);
    const [committing, setCommitting] = useState(false);

    // Reviewed Invoice Header
    const [supplierName, setSupplierName] = useState('');
    const [docNumber, setDocNumber] = useState('');
    const [docDate, setDocDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [isPaid, setIsPaid] = useState(true);
    const [nettTotal, setNettTotal] = useState<number>(0);
    const [duplicateWarning, setDuplicateWarning] = useState<any | null>(null);
    const [allowDuplicate, setAllowDuplicate] = useState(false);
    const [updateCostPrice, setUpdateCostPrice] = useState(true);
    const [recordExpense, setRecordExpense] = useState(false);
    const [notes, setNotes] = useState('');

    // Reviewed Rows
    const [rows, setRows] = useState<ScannedRow[]>([]);

    // Product Search Popover per row
    const [searchingRowIdx, setSearchingRowIdx] = useState<number | null>(null);
    const [rowSearchQuery, setRowSearchQuery] = useState('');
    const [rowSearchResults, setRowSearchResults] = useState<ProductCandidate[]>([]);
    const [rowSearching, setRowSearching] = useState(false);
    const [catalogProducts, setCatalogProducts] = useState<ProductCandidate[]>([]);

    // History & Alias Dictionary
    const [bottomTab, setBottomTab] = useState<'aliases' | 'history'>('aliases');
    const [aliases, setAliases] = useState<AliasMapping[]>([]);
    const [history, setHistory] = useState<PurchaseHistoryItem[]>([]);
    const [loadingMeta, setLoadingMeta] = useState(false);

    useEffect(() => {
        fetchMeta();
    }, []);

    const fetchMeta = async () => {
        setLoadingMeta(true);
        try {
            const [mapRes, histRes, settingsRes, catalogRes] = await Promise.all([
                api.get('/inventory/purchase-mappings?limit=100'),
                api.get('/inventory/purchase-invoices?limit=25'),
                api.get('/inventory/purchase-settings').catch(() => null),
                api.get('/products?per_page=5000').catch(() => null),
            ]);
            setAliases(mapRes.data?.data || []);
            setHistory(histRes.data?.data || []);
            if (settingsRes?.data?.data) {
                setServerApiStatus(settingsRes.data.data);
            }
            const rawProds = catalogRes?.data?.data?.products || [];
            if (Array.isArray(rawProds) && rawProds.length > 0) {
                setCatalogProducts(
                    rawProds.map((p: any) => ({
                        product_id: p.id,
                        name: p.name,
                        sku: p.sku || '',
                        category_name: p.category_name || '',
                        barcode: p.barcode || null,
                        units: p.units || [],
                        base_unit: p.base_unit || 'pcs',
                        purchase_price: Number(p.purchase_price || 0),
                    }))
                );
            }
        } catch (err) {
            // Optional silently handle if permissions differ
        } finally {
            setLoadingMeta(false);
        }
    };

    // Instant local catalog search (using shared Kasir & Produk matcher) + API fallback
    useEffect(() => {
        if (searchingRowIdx === null) {
            setRowSearchResults([]);
            return;
        }
        const trimmed = rowSearchQuery.trim();
        if (trimmed.length === 0) {
            setRowSearchResults([]);
            return;
        }

        if (catalogProducts.length > 0) {
            const localMatches = catalogProducts
                .filter((p) => matchesProductSearch(p, trimmed))
                .slice(0, 30);
            setRowSearchResults(localMatches);
            return;
        }

        const timer = setTimeout(async () => {
            setRowSearching(true);
            try {
                const res = await api.get(`/products/search?q=${encodeURIComponent(trimmed)}`);
                const rawList = Array.isArray(res.data?.data) ? res.data.data : [];
                const list = rawList.map((p: any) => ({
                    product_id: p.id,
                    name: p.name,
                    sku: p.sku || '',
                    category_name: p.category_name || '',
                    barcode: p.barcode || null,
                    units: p.units || [],
                    base_unit: p.base_unit || 'pcs',
                    purchase_price: Number(p.purchase_price || 0),
                }));
                setRowSearchResults(list);
            } catch {
                setRowSearchResults([]);
            } finally {
                setRowSearching(false);
            }
        }, 250);
        return () => clearTimeout(timer);
    }, [rowSearchQuery, searchingRowIdx, catalogProducts]);

    const calculatedTotal = useMemo(
        () => rows.reduce((sum, r) => sum + (Number(r.subtotal) || 0), 0),
        [rows]
    );

    const totalDiff = useMemo(() => {
        if (!nettTotal) return 0;
        return Math.round(calculatedTotal - nettTotal);
    }, [calculatedTotal, nettTotal]);

    const matchedSummary = useMemo(() => {
        let auto = 0;
        let review = 0;
        let unmatched = 0;
        rows.forEach((r) => {
            if (!r.product_id || r.match_status === 'unmatched') unmatched++;
            else if (r.match_status === 'review') review++;
            else auto++;
        });
        return { auto, review, unmatched };
    }, [rows]);

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setImageMime(file.type || 'image/jpeg');
        const reader = new FileReader();
        reader.onload = () => {
            const result = String(reader.result || '');
            setImagePreview(result);
            setImageBase64(result);
        };
        reader.readAsDataURL(file);
    };

    const handleScan = async (overrideText?: string) => {
        const textPayload = overrideText ?? rawText;
        if (inputMode === 'image' && !imageBase64) {
            toast.error('Pilih atau foto nota terlebih dahulu.');
            return;
        }
        if (inputMode === 'text' && !textPayload.trim()) {
            toast.error('Tempel teks nota terlebih dahulu.');
            return;
        }

        setScanning(true);
        try {
            const payload: Record<string, any> = {
                supplier_name: supplierName || undefined,
            };
            if (inputMode === 'image') {
                payload.image_base64 = imageBase64;
                payload.mime_type = imageMime;
                if (customGeminiKey.trim()) {
                    payload.gemini_api_key = customGeminiKey.trim();
                }
            } else {
                payload.raw_text = textPayload;
            }

            const res = await api.post('/inventory/purchase-scan', payload);
            const data = res.data?.data;
            if (!data) throw new Error('Respon server kosong');

            setSupplierName(data.supplier_name || '');
            setDocNumber(data.doc_number || '');
            setDocDate(data.doc_date || new Date().toISOString().slice(0, 10));
            setIsPaid(Boolean(data.is_paid));
            setNettTotal(Number(data.nett_total || 0));
            setDuplicateWarning(data.duplicate_warning || null);
            setAllowDuplicate(false);

            const mappedRows: ScannedRow[] = (data.items || []).map((it: any, i: number) => ({
                ...it,
                row_index: i,
                qty: Number(it.qty || 1),
                unit_price: Number(it.unit_price || 0),
                subtotal: Number(it.subtotal || 0),
                conversion_factor: Number(it.conversion_factor || 1),
                stock_qty_added: Number(it.stock_qty_added || it.qty || 1),
                cost_per_base_unit: Number(it.cost_per_base_unit || it.unit_price || 0),
                save_mapping: true,
            }));

            setRows(mappedRows);
            if (inputMode === 'image' && customGeminiKey.trim()) {
                setCustomGeminiKey('');
                setShowApiConfig(false);
                fetchMeta();
            }
            if (mappedRows.length === 0) {
                toast.error('Tidak ada baris barang yang terdeteksi. Anda bisa tambah baris manual di bawah.');
            } else {
                toast.success(`Berhasil membaca ${mappedRows.length} baris barang dari nota.`);
            }
        } catch (err: any) {
            const msg = err.response?.data?.message || err.message || 'Gagal memindai nota';
            if (typeof msg === 'string' && msg.includes('GEMINI_API_KEY')) {
                setShowApiConfig(true);
            }
            toast.error(msg);
        } finally {
            setScanning(false);
        }
    };

    const handleAddManualRow = () => {
        const nextIdx = rows.length;
        setRows([
            ...rows,
            {
                row_index: nextIdx,
                raw_name: '',
                qty: 1,
                invoice_unit: 'PAK',
                unit_price: 0,
                subtotal: 0,
                product_id: null,
                product_name: '',
                product_sku: '',
                base_unit: 'pcs',
                current_purchase_price: 0,
                conversion_factor: 1,
                stock_qty_added: 1,
                cost_per_base_unit: 0,
                confidence: 0,
                match_source: 'manual',
                match_status: 'unmatched',
                candidates: [],
                save_mapping: true,
            },
        ]);
        setSearchingRowIdx(nextIdx);
        setRowSearchQuery('');
    };

    const updateRow = (idx: number, patch: Partial<ScannedRow>) => {
        setRows((prev) =>
            prev.map((row, i) => {
                if (i !== idx) return row;
                const merged = { ...row, ...patch };
                const qty = Math.max(1, Number(merged.qty) || 1);
                const conv = Math.max(1, Number(merged.conversion_factor) || 1);
                const price = Math.max(0, Number(merged.unit_price) || 0);
                merged.qty = qty;
                merged.conversion_factor = conv;
                merged.stock_qty_added = qty * conv;
                merged.cost_per_base_unit = Math.round(price / conv);
                if (patch.qty !== undefined || patch.unit_price !== undefined) {
                    merged.subtotal = Math.round(qty * price);
                }
                return merged;
            })
        );
    };

    const selectProductForRow = (idx: number, prod: ProductCandidate) => {
        updateRow(idx, {
            product_id: prod.product_id,
            product_name: prod.name,
            product_sku: prod.sku,
            base_unit: prod.base_unit || 'pcs',
            current_purchase_price: Number(prod.purchase_price || 0),
            match_source: 'manual',
            match_status: 'matched',
            confidence: 1,
        });
        setSearchingRowIdx(null);
        setRowSearchQuery('');
    };

    const removeRow = (idx: number) => {
        setRows((prev) => prev.filter((_, i) => i !== idx));
        if (searchingRowIdx === idx) setSearchingRowIdx(null);
    };

    const handleCommit = async () => {
        if (rows.length === 0) {
            toast.error('Belum ada baris barang untuk disimpan.');
            return;
        }
        const unresolved = rows.filter((r) => !r.product_id);
        if (unresolved.length > 0) {
            toast.error(`${unresolved.length} baris belum dipasangkan ke produk POS.`);
            return;
        }
        if (duplicateWarning && !allowDuplicate) {
            toast.error('Nota ini terindikasi duplikat. Centang "Izinkan Duplikat" jika ingin tetap menyimpan.');
            return;
        }

        setCommitting(true);
        try {
            const res = await api.post('/inventory/purchase-commit', {
                supplier_name: supplierName,
                doc_number: docNumber,
                doc_date: docDate,
                is_paid: isPaid,
                nett_total: nettTotal || calculatedTotal,
                update_cost_price: updateCostPrice,
                record_expense: recordExpense,
                allow_duplicate: allowDuplicate,
                notes,
                items: rows.map((r) => ({
                    product_id: r.product_id,
                    raw_name: r.raw_name || r.product_name,
                    qty: r.qty,
                    invoice_unit: r.invoice_unit,
                    conversion_factor: r.conversion_factor,
                    unit_price: r.unit_price,
                    subtotal: r.subtotal,
                    match_source: r.match_source,
                    confidence: r.confidence,
                    save_mapping: r.save_mapping,
                })),
            });

            const summary = res.data?.data;
            toast.success(
                `Stok ${summary?.items_count ?? rows.length} produk berhasil diperbarui & kamus alias disimpan!`
            );

            // Reset form
            setRows([]);
            setSupplierName('');
            setDocNumber('');
            setNettTotal(0);
            setDuplicateWarning(null);
            setNotes('');
            setImagePreview(null);
            setImageBase64(null);
            setRawText('');
            fetchMeta();
            onCommitted?.();
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Gagal menyimpan nota pembelian');
        } finally {
            setCommitting(false);
        }
    };

    const handleSaveApiKey = async () => {
        if (!customGeminiKey.trim()) {
            toast.error('Masukkan Gemini API Key terlebih dahulu.');
            return;
        }
        setSavingApiKey(true);
        try {
            const res = await api.post('/inventory/purchase-settings', {
                gemini_api_key: customGeminiKey.trim(),
            });
            const status = res.data?.data;
            if (status) {
                setServerApiStatus(status);
            }
            setCustomGeminiKey('');
            setShowApiConfig(false);
            toast.success('Gemini API Key berhasil disimpan permanen di server!');
        } catch (err: any) {
            toast.error(err.response?.data?.message || 'Gagal menyimpan API Key');
        } finally {
            setSavingApiKey(false);
        }
    };

    const handleDeleteAlias = async (id: string) => {
        try {
            await api.delete(`/inventory/purchase-mappings/${id}`);
            toast.success('Alias dihapus dari kamus.');
            setAliases((prev) => prev.filter((a) => a.id !== id));
        } catch {
            toast.error('Gagal menghapus alias.');
        }
    };

    return (
        <div className="flex flex-col gap-6">
            {/* Mode Switcher & Info */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                        <span className="material-symbols-outlined text-primary">document_scanner</span>
                        Scan &amp; Review Nota Pembelian Supplier
                    </h3>
                    <p className="text-xs sm:text-sm text-gray-500 dark:text-[#9d9db9] mt-0.5">
                        Nama barang di nota dicocokkan otomatis ke produk POS. Sekali Anda cocokkan, kamus alias mengingat untuk belanja berikutnya.
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={() => setInputMode('image')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                            inputMode === 'image'
                                ? 'bg-primary text-white'
                                : 'bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] text-gray-700 dark:text-[#9d9db9]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">photo_camera</span>
                        Foto Nota (AI)
                    </button>
                    <button
                        type="button"
                        onClick={() => setInputMode('text')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                            inputMode === 'text'
                                ? 'bg-primary text-white'
                                : 'bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] text-gray-700 dark:text-[#9d9db9]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">article</span>
                        Paste Teks / Uji Contoh
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setInputMode('manual');
                            if (rows.length === 0) handleAddManualRow();
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                            inputMode === 'manual'
                                ? 'bg-primary text-white'
                                : 'bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] text-gray-700 dark:text-[#9d9db9]'
                        }`}
                    >
                        <span className="material-symbols-outlined text-[16px]">playlist_add</span>
                        Input Massal Manual
                    </button>
                </div>
            </div>

            {/* Input Panel */}
            {inputMode === 'image' && (
                <div className="bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] rounded-xl p-4 sm:p-5 flex flex-col gap-4">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center">
                        <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 dark:border-[#3b3c54] rounded-xl p-6 cursor-pointer hover:border-primary transition-colors text-center">
                            <span className="material-symbols-outlined text-4xl text-primary mb-2">add_a_photo</span>
                            <span className="text-sm font-bold text-gray-900 dark:text-white">
                                Ambil Foto / Pilih Gambar Nota
                            </span>
                            <span className="text-xs text-gray-500 dark:text-[#9d9db9] mt-1">
                                Pastikan 1 nota utuh hingga Nett Total terlihat jelas
                            </span>
                            <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                onChange={handleFileSelect}
                                className="hidden"
                            />
                        </label>

                        {imagePreview ? (
                            <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-[#3b3c54] bg-black/5 max-h-56 flex items-center justify-center">
                                <img src={imagePreview} alt="Preview Nota" className="max-h-56 object-contain" />
                                <button
                                    type="button"
                                    onClick={() => {
                                        setImagePreview(null);
                                        setImageBase64(null);
                                    }}
                                    className="absolute top-2 right-2 bg-black/60 text-white rounded-full p-1 hover:bg-black/80"
                                    title="Hapus foto"
                                >
                                    <span className="material-symbols-outlined text-[16px]">close</span>
                                </button>
                            </div>
                        ) : (
                            <div className="text-xs text-gray-500 dark:text-[#9d9db9] bg-gray-50 dark:bg-[#16161f] rounded-xl p-4 border border-slate-200 dark:border-[#3b3c54]">
                                <div className="font-bold text-gray-800 dark:text-white mb-1">Tips Foto Akurat:</div>
                                <ul className="list-disc pl-4 space-y-1">
                                    <li>Foto 1 nota per proses agar Nett Total terbaca untuk validasi otomatis.</li>
                                    <li>Hindari lipatan tepat di atas angka harga/jumlah.</li>
                                    <li>
                                        {serverApiStatus.has_api_key
                                            ? `Gemini AI Vision aktif (${serverApiStatus.model || 'gemini-3.5-flash-lite'}). Siap langsung scan.`
                                            : 'Simpan Gemini API Key 1 kali di bawah agar bisa dipakai permanen di semua perangkat.'}
                                    </li>
                                </ul>
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <div className="flex-1">
                            {serverApiStatus.has_api_key ? (
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold">
                                        <span className="material-symbols-outlined text-[14px]">check_circle</span>
                                        API Key Gemini Aktif ({serverApiStatus.masked_key})
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setShowApiConfig(!showApiConfig)}
                                        className="text-gray-500 dark:text-[#9d9db9] hover:text-primary underline"
                                    >
                                        {showApiConfig ? 'Batal' : 'Ganti Key'}
                                    </button>
                                </div>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => setShowApiConfig(!showApiConfig)}
                                    className="text-xs text-primary font-semibold hover:underline flex items-center gap-1"
                                >
                                    <span className="material-symbols-outlined text-[15px]">key</span>
                                    {showApiConfig ? 'Tutup Pengaturan API Key' : '+ Atur & Simpan Gemini API Key di Server (1 Kali Saja)'}
                                </button>
                            )}
                            {showApiConfig && (
                                <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <input
                                        type="password"
                                        value={customGeminiKey}
                                        onChange={(e) => setCustomGeminiKey(e.target.value)}
                                        placeholder="Tempel Gemini API Key (AQ... atau AIza...)"
                                        className="w-full max-w-sm bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded-lg px-3 py-1.5 text-xs text-gray-900 dark:text-white font-mono"
                                    />
                                    <button
                                        type="button"
                                        disabled={savingApiKey || !customGeminiKey.trim()}
                                        onClick={handleSaveApiKey}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                                    >
                                        {savingApiKey ? 'Menyimpan...' : 'Simpan Permanen'}
                                    </button>
                                </div>
                            )}
                        </div>
                        <button
                            type="button"
                            disabled={!imageBase64 || scanning}
                            onClick={() => handleScan()}
                            className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-bold hover:bg-primary/90 disabled:opacity-50 flex items-center gap-2 shrink-0 self-end sm:self-auto"
                        >
                            <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
                            {scanning ? 'Memindai & Mencocokkan...' : 'Scan Foto Nota Sekarang'}
                        </button>
                    </div>
                </div>
            )}

            {inputMode === 'text' && (
                <div className="bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] rounded-xl p-4 sm:p-5 flex flex-col gap-3">
                    <div className="flex flex-wrap gap-2 items-center justify-between">
                        <span className="text-xs font-semibold text-gray-600 dark:text-[#9d9db9] uppercase">
                            Tempel Teks Nota / Uji Contoh Langsung
                        </span>
                        <div className="flex flex-wrap gap-2">
                            {Object.entries(SAMPLE_INVOICES).map(([key, sample]) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => {
                                        setRawText(sample.text);
                                        handleScan(sample.text);
                                    }}
                                    className="px-3 py-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold hover:bg-emerald-500/20"
                                >
                                    {sample.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <textarea
                        rows={6}
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                        placeholder={`Contoh:\nSERBA INDAH PAPER\nNo. Dok : JL-SIP-0020256\n1 PLASTIK UNDANGAN 13.5 X 21    4 PAK    8,300    33,200`}
                        className="w-full bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded-lg p-3 text-xs sm:text-sm font-mono text-gray-900 dark:text-white focus:outline-none focus:border-primary"
                    />
                    <div className="flex justify-end">
                        <button
                            type="button"
                            disabled={!rawText.trim() || scanning}
                            onClick={() => handleScan()}
                            className="px-5 py-2.5 rounded-lg bg-primary text-white text-sm font-bold hover:bg-primary/90 disabled:opacity-50 flex items-center gap-2"
                        >
                            <span className="material-symbols-outlined text-[18px]">fact_check</span>
                            {scanning ? 'Mencocokkan...' : 'Proses & Cocokkan ke Produk'}
                        </button>
                    </div>
                </div>
            )}

            {/* Review & Confirmation Panel */}
            {(rows.length > 0 || inputMode === 'manual') && (
                <div className="bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] rounded-xl p-4 sm:p-5 flex flex-col gap-4">
                    {/* Duplicate Alert */}
                    {duplicateWarning && (
                        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-700 dark:text-red-300">
                            <div className="flex items-center gap-2 font-semibold">
                                <span className="material-symbols-outlined text-[18px]">warning</span>
                                <span>
                                    Peringatan Duplikat: No. Dok <strong>{duplicateWarning.doc_number}</strong> sudah pernah diinput pada{' '}
                                    {new Date(duplicateWarning.created_at).toLocaleString('id-ID')}.
                                </span>
                            </div>
                            <label className="flex items-center gap-1.5 font-bold cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={allowDuplicate}
                                    onChange={(e) => setAllowDuplicate(e.target.checked)}
                                />
                                Izinkan Input Ulang
                            </label>
                        </div>
                    )}

                    {/* Invoice Metadata */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                            <label className="block text-[11px] font-semibold uppercase text-gray-500 dark:text-[#9d9db9] mb-1">
                                Nama Supplier
                            </label>
                            <input
                                type="text"
                                value={supplierName}
                                onChange={(e) => setSupplierName(e.target.value)}
                                placeholder="Misal: SERBA INDAH PAPER"
                                className="w-full bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold uppercase text-gray-500 dark:text-[#9d9db9] mb-1">
                                No. Dokumen / Nota
                            </label>
                            <input
                                type="text"
                                value={docNumber}
                                onChange={(e) => setDocNumber(e.target.value)}
                                placeholder="Misal: JL-SIP-0020256"
                                className="w-full bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white font-mono"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold uppercase text-gray-500 dark:text-[#9d9db9] mb-1">
                                Tanggal Nota
                            </label>
                            <input
                                type="date"
                                value={docDate}
                                onChange={(e) => setDocDate(e.target.value)}
                                className="w-full bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-semibold uppercase text-gray-500 dark:text-[#9d9db9] mb-1">
                                Nett Total di Nota (Rp)
                            </label>
                            <input
                                type="number"
                                value={nettTotal}
                                onChange={(e) => setNettTotal(Number(e.target.value) || 0)}
                                className="w-full bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white font-mono"
                            />
                        </div>
                    </div>

                    {/* Matching Summary Pills */}
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 dark:bg-[#16161f] p-3 rounded-lg border border-slate-200 dark:border-[#3b3c54]">
                        <div className="flex flex-wrap gap-2 text-xs font-bold">
                            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                                Cocok Otomatis: {matchedSummary.auto}
                            </span>
                            <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400">
                                Perlu Cek: {matchedSummary.review}
                            </span>
                            <span className="px-2.5 py-1 rounded-full bg-red-500/15 text-red-700 dark:text-red-400">
                                Belum Cocok: {matchedSummary.unmatched}
                            </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                            <span className="text-gray-600 dark:text-[#9d9db9]">
                                Hitungan Baris: <strong className="font-mono text-gray-900 dark:text-white">{formatRupiah(calculatedTotal)}</strong>
                            </span>
                            {nettTotal > 0 && (
                                <span
                                    className={`px-2 py-0.5 rounded font-bold ${
                                        totalDiff === 0
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                    }`}
                                >
                                    {totalDiff === 0 ? 'Total Cocok Rp0' : `Selisih ${formatRupiah(Math.abs(totalDiff))}`}
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={handleAddManualRow}
                                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#282839] border border-slate-200 dark:border-[#3b3c54] font-bold text-gray-800 dark:text-white hover:bg-gray-100"
                            >
                                + Baris
                            </button>
                        </div>
                    </div>

                    {/* Items Table */}
                    <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#3b3c54]">
                        <table className="w-full text-left text-xs sm:text-sm">
                            <thead className="bg-gray-100 dark:bg-[#16161f] text-gray-700 dark:text-[#9d9db9] uppercase text-[11px] font-bold">
                                <tr>
                                    <th className="px-3 py-2.5">Status</th>
                                    <th className="px-3 py-2.5 min-w-[180px]">Nama di Nota Supplier</th>
                                    <th className="px-3 py-2.5 min-w-[230px]">Produk di POS Anda</th>
                                    <th className="px-3 py-2.5 w-24">Qty Beli</th>
                                    <th className="px-3 py-2.5 w-28">Isi / Satuan</th>
                                    <th className="px-3 py-2.5 w-32">Harga Beli Nota</th>
                                    <th className="px-3 py-2.5 text-right">Dampak Stok &amp; Modal</th>
                                    <th className="px-3 py-2.5 text-center">Alias</th>
                                    <th className="px-3 py-2.5"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-[#3b3c54]">
                                {rows.map((row, idx) => {
                                    const statusStyle =
                                        !row.product_id || row.match_status === 'unmatched'
                                            ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                                            : row.match_status === 'review'
                                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400';

                                    const statusLabel =
                                        !row.product_id || row.match_status === 'unmatched'
                                            ? 'Pilih Produk'
                                            : row.match_source === 'alias'
                                            ? 'Alias 100%'
                                            : row.match_status === 'matched'
                                            ? `Cocok ${Math.round(row.confidence * 100)}%`
                                            : `Cek ${Math.round(row.confidence * 100)}%`;

                                    return (
                                        <tr key={idx} className="align-top bg-white dark:bg-[#1c1c27]">
                                            <td className="px-3 py-3 whitespace-nowrap">
                                                <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${statusStyle}`}>
                                                    {statusLabel}
                                                </span>
                                            </td>
                                            <td className="px-3 py-3">
                                                <input
                                                    type="text"
                                                    value={row.raw_name}
                                                    onChange={(e) => updateRow(idx, { raw_name: e.target.value })}
                                                    placeholder="Nama barang di nota..."
                                                    className="w-full bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded px-2 py-1 text-xs font-medium text-gray-900 dark:text-white"
                                                />
                                            </td>
                                            <td className="px-3 py-3">
                                                {row.product_id ? (
                                                    <div className="flex flex-col gap-1">
                                                        <div className="font-bold text-gray-900 dark:text-white text-xs leading-snug">
                                                            {row.product_name}
                                                        </div>
                                                        <div className="text-[11px] text-gray-500 dark:text-[#9d9db9] flex items-center gap-2">
                                                            <span className="font-mono">{row.product_sku}</span>
                                                            <span>• Satuan POS: {row.base_unit}</span>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSearchingRowIdx(searchingRowIdx === idx ? null : idx);
                                                                setRowSearchQuery('');
                                                            }}
                                                            className="text-[11px] text-primary font-semibold text-left hover:underline"
                                                        >
                                                            Ganti Produk
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setSearchingRowIdx(idx);
                                                            setRowSearchQuery(row.raw_name.split(/\s+/).slice(0, 2).join(' '));
                                                        }}
                                                        className="px-2.5 py-1 rounded bg-red-500/10 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-500/20"
                                                    >
                                                        + Cari Produk POS
                                                    </button>
                                                )}

                                                {/* Quick Candidate + Live Search Box */}
                                                {searchingRowIdx === idx && (
                                                    <div className="mt-2 p-2 rounded-lg border border-primary/40 bg-gray-50 dark:bg-[#111118] flex flex-col gap-1.5">
                                                        <input
                                                            type="text"
                                                            autoFocus
                                                            value={rowSearchQuery}
                                                            onChange={(e) => setRowSearchQuery(e.target.value)}
                                                            placeholder="Ketik nama / SKU produk..."
                                                            className="w-full bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] rounded px-2 py-1 text-xs text-gray-900 dark:text-white"
                                                        />
                                                        {rowSearching && <span className="text-[11px] text-gray-400">Mencari...</span>}
                                                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-[#282839]">
                                                            {(rowSearchQuery.trim().length >= 1
                                                                ? rowSearchResults
                                                                : row.candidates.length > 0
                                                                ? row.candidates
                                                                : catalogProducts.slice(0, 20)
                                                            ).map((cand) => (
                                                                <button
                                                                    key={cand.product_id}
                                                                    type="button"
                                                                    onClick={() => selectProductForRow(idx, cand)}
                                                                    className="w-full text-left px-2 py-1.5 hover:bg-primary/10 text-xs flex justify-between items-center gap-2"
                                                                >
                                                                    <span className="font-medium text-gray-900 dark:text-white truncate">
                                                                        {cand.name}
                                                                    </span>
                                                                    <span className="text-[10px] font-mono text-gray-500 shrink-0">
                                                                        {cand.sku}
                                                                    </span>
                                                                </button>
                                                            ))}
                                                            {!rowSearching &&
                                                                rowSearchQuery.trim().length >= 1 &&
                                                                rowSearchResults.length === 0 && (
                                                                    <span className="text-[11px] text-gray-400 px-1 py-1 block">
                                                                        Tidak ditemukan di katalog.
                                                                    </span>
                                                                )}
                                                        </div>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-3 py-3">
                                                <div className="flex items-center gap-1">
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={row.qty}
                                                        onChange={(e) => updateRow(idx, { qty: Math.max(1, Number(e.target.value) || 1) })}
                                                        className="w-14 bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded px-2 py-1 text-xs font-mono text-gray-900 dark:text-white"
                                                    />
                                                    <span className="text-[11px] font-bold text-gray-500">{row.invoice_unit}</span>
                                                </div>
                                            </td>
                                            <td className="px-3 py-3">
                                                <div className="flex flex-col gap-1">
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        value={row.conversion_factor}
                                                        onChange={(e) =>
                                                            updateRow(idx, {
                                                                conversion_factor: Math.max(1, Number(e.target.value) || 1),
                                                            })
                                                        }
                                                        className="w-16 bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded px-2 py-1 text-xs font-mono text-gray-900 dark:text-white"
                                                        title="Jumlah isi per satuan nota (misal 1 jika jual pak, 100 jika 1 pak = 100 pcs)"
                                                    />
                                                    <span className="text-[10px] text-gray-500">
                                                        1 {row.invoice_unit} = {row.conversion_factor} {row.base_unit || 'pcs'}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="px-3 py-3">
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={row.unit_price}
                                                    onChange={(e) => updateRow(idx, { unit_price: Math.max(0, Number(e.target.value) || 0) })}
                                                    className="w-28 bg-gray-50 dark:bg-[#111118] border border-slate-200 dark:border-[#3b3c54] rounded px-2 py-1 text-xs font-mono text-gray-900 dark:text-white"
                                                />
                                            </td>
                                            <td className="px-3 py-3 text-right whitespace-nowrap">
                                                <div className="font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                                                    +{row.stock_qty_added} {row.base_unit || 'pcs'}
                                                </div>
                                                <div className="text-[11px] text-gray-500 dark:text-[#9d9db9] font-mono">
                                                    Modal: {formatRupiah(row.cost_per_base_unit)}/{row.base_unit || 'pcs'}
                                                </div>
                                                <div className="text-[10px] text-gray-400 font-mono">
                                                    Sub: {formatRupiah(row.subtotal)}
                                                </div>
                                            </td>
                                            <td className="px-3 py-3 text-center">
                                                <input
                                                    type="checkbox"
                                                    checked={row.save_mapping}
                                                    onChange={(e) => updateRow(idx, { save_mapping: e.target.checked })}
                                                    title="Simpan pasangan nama ini ke kamus alias supplier"
                                                />
                                            </td>
                                            <td className="px-3 py-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => removeRow(idx)}
                                                    className="text-gray-400 hover:text-red-500"
                                                    title="Hapus baris"
                                                >
                                                    <span className="material-symbols-outlined text-[18px]">delete</span>
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Commit Settings & Button */}
                    <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pt-2 border-t border-slate-200 dark:border-[#3b3c54]">
                        <div className="flex flex-wrap gap-4 text-xs text-gray-700 dark:text-[#d0d0e0]">
                            <label className="flex items-center gap-2 cursor-pointer font-medium">
                                <input
                                    type="checkbox"
                                    checked={updateCostPrice}
                                    onChange={(e) => setUpdateCostPrice(e.target.checked)}
                                />
                                Update Harga Modal (purchase_price) produk otomatis
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer font-medium">
                                <input
                                    type="checkbox"
                                    checked={recordExpense}
                                    onChange={(e) => setRecordExpense(e.target.checked)}
                                />
                                Catat otomatis ke Pengeluaran (sinkron Rekap Harian/Bulanan)
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer font-medium">
                                <input
                                    type="checkbox"
                                    checked={isPaid}
                                    onChange={(e) => setIsPaid(e.target.checked)}
                                />
                                Status Nota Lunas
                            </label>
                        </div>

                        <button
                            type="button"
                            disabled={committing || rows.length === 0 || matchedSummary.unmatched > 0}
                            onClick={handleCommit}
                            className="px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-lg shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                            <span className="material-symbols-outlined text-[18px]">save_alt</span>
                            {committing ? 'Menyimpan...' : `Simpan Nota & Tambah Stok (${rows.length} Item)`}
                        </button>
                    </div>
                </div>
            )}

            {/* Kamus Alias & Riwayat Nota */}
            <div className="bg-white dark:bg-[#1c1c27] border border-slate-200 dark:border-[#3b3c54] rounded-xl overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-[#3b3c54] bg-gray-50 dark:bg-[#16161f]">
                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={() => setBottomTab('aliases')}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg ${
                                bottomTab === 'aliases'
                                    ? 'bg-primary text-white'
                                    : 'text-gray-600 dark:text-[#9d9db9] hover:bg-gray-200 dark:hover:bg-[#282839]'
                            }`}
                        >
                            Kamus Alias Tersimpan ({aliases.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setBottomTab('history')}
                            className={`text-xs font-bold px-3 py-1.5 rounded-lg ${
                                bottomTab === 'history'
                                    ? 'bg-primary text-white'
                                    : 'text-gray-600 dark:text-[#9d9db9] hover:bg-gray-200 dark:hover:bg-[#282839]'
                            }`}
                        >
                            Riwayat Nota Pembelian ({history.length})
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={fetchMeta}
                        className="text-gray-500 hover:text-gray-900 dark:text-[#9d9db9] dark:hover:text-white"
                        title="Segarkan"
                    >
                        <span className="material-symbols-outlined text-[18px]">refresh</span>
                    </button>
                </div>

                {bottomTab === 'aliases' ? (
                    <div className="overflow-x-auto max-h-64">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-gray-50 dark:bg-[#16161f] text-gray-500 uppercase">
                                <tr>
                                    <th className="px-4 py-2">Supplier</th>
                                    <th className="px-4 py-2">Nama di Nota</th>
                                    <th className="px-4 py-2">Produk POS</th>
                                    <th className="px-4 py-2">Konversi</th>
                                    <th className="px-4 py-2 text-center">Dipakai</th>
                                    <th className="px-4 py-2"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-[#3b3c54]">
                                {loadingMeta ? (
                                    <tr>
                                        <td colSpan={6} className="p-4 text-center text-gray-400">
                                            Memuat kamus alias...
                                        </td>
                                    </tr>
                                ) : aliases.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="p-4 text-center text-gray-400">
                                            Belum ada kamus alias. Saat Anda menyimpan nota pertama, nama barang supplier akan otomatis diingat di sini.
                                        </td>
                                    </tr>
                                ) : (
                                    aliases.map((a) => (
                                        <tr key={a.id} className="hover:bg-gray-50 dark:hover:bg-[#242433]">
                                            <td className="px-4 py-2 font-medium uppercase text-gray-600 dark:text-[#9d9db9]">
                                                {a.supplier_name_normalized || '-'}
                                            </td>
                                            <td className="px-4 py-2 font-mono text-gray-900 dark:text-white">{a.raw_item_name}</td>
                                            <td className="px-4 py-2 font-bold text-primary">
                                                {a.product_name} <span className="text-gray-400 font-mono">({a.product_sku})</span>
                                            </td>
                                            <td className="px-4 py-2 font-mono">
                                                1 {a.invoice_unit} = {a.conversion_factor} {a.base_unit}
                                            </td>
                                            <td className="px-4 py-2 text-center font-bold">{a.usage_count}x</td>
                                            <td className="px-4 py-2 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteAlias(a.id)}
                                                    className="text-gray-400 hover:text-red-500"
                                                    title="Hapus alias"
                                                >
                                                    <span className="material-symbols-outlined text-[16px]">delete</span>
                                                </button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="overflow-x-auto max-h-64">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-gray-50 dark:bg-[#16161f] text-gray-500 uppercase">
                                <tr>
                                    <th className="px-4 py-2">Tanggal</th>
                                    <th className="px-4 py-2">No. Dok</th>
                                    <th className="px-4 py-2">Supplier</th>
                                    <th className="px-4 py-2 text-center">Item</th>
                                    <th className="px-4 py-2 text-right">Nett Total</th>
                                    <th className="px-4 py-2">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-[#3b3c54]">
                                {history.length === 0 ? (
                                    <tr>
                                        <td colSpan={6} className="p-4 text-center text-gray-400">
                                            Belum ada riwayat nota pembelian.
                                        </td>
                                    </tr>
                                ) : (
                                    history.map((h) => (
                                        <tr key={h.id} className="hover:bg-gray-50 dark:hover:bg-[#242433]">
                                            <td className="px-4 py-2">{h.doc_date || h.created_at}</td>
                                            <td className="px-4 py-2 font-mono font-bold text-gray-900 dark:text-white">
                                                {h.doc_number || '-'}
                                            </td>
                                            <td className="px-4 py-2">{h.supplier_name || '-'}</td>
                                            <td className="px-4 py-2 text-center">{h.items_count}</td>
                                            <td className="px-4 py-2 text-right font-mono font-bold">{formatRupiah(Number(h.nett_total))}</td>
                                            <td className="px-4 py-2">
                                                <span
                                                    className={`px-2 py-0.5 rounded font-bold ${
                                                        h.is_paid
                                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                                                    }`}
                                                >
                                                    {h.is_paid ? 'LUNAS' : 'TEMPO'}
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

export default PurchaseInvoiceScanner;
