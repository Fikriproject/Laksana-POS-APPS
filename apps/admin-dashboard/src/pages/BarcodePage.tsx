import { useState, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import api from '../services/api';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { formatRupiah } from '../utils/format';
import { BarcodePreview } from '../components/BarcodePreview';
import { generateBarcodePdf, downloadBlob, openPdfBlob, ProductForBarcode, BarcodePageLayout, formatBarcodeTitleWithCodePrefix } from '../utils/barcode128';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';

interface DashboardContextType {
    toggleSidebar: () => void;
}

interface Category {
    id: number | string;
    name: string;
}

export const BarcodePage = () => {
    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const { store } = useAuth();

    const [products, setProducts] = useState<ProductForBarcode[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);

    // Filters & Selection
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('all');
    const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());

    // Print & PDF Options
    const [layout, setLayout] = useState<BarcodePageLayout>('koala109');
    const [copiesPerProduct, setCopiesPerProduct] = useState(1);
    const [showStoreName, setShowStoreName] = useState(true);
    const [showPrice, setShowPrice] = useState(true);
    const [storeName, setStoreName] = useState(store?.name || 'TOKO LAKSANA');

    useEffect(() => {
        if (store?.name) {
            setStoreName(store.name);
        }
    }, [store?.name]);

    // Fine-Tuning & Calibration for Sticker Labels (Default terkunci sesuai settingan gambar teruji)
    const [barcodeWidthMm, setBarcodeWidthMm] = useState<number>(30);
    const [pitchYMm, setPitchYMm] = useState<number>(15.0);
    const [offsetX, setOffsetX] = useState<number>(0);
    const [offsetY, setOffsetY] = useState<number>(-4.5);
    const [koalaPaperSize, setKoalaPaperSize] = useState<'custom170' | 'a4'>('a4');

    // Build Progress State
    const [isBuilding, setIsBuilding] = useState(false);
    const [buildProgress, setBuildProgress] = useState(0);
    const [currentProcessingItem, setCurrentProcessingItem] = useState<string>('');
    const [generatedPdfBlob, setGeneratedPdfBlob] = useState<Blob | null>(null);
    const [isBuildComplete, setIsBuildComplete] = useState(false);

    // Fetch products & categories
    useEffect(() => {
        const loadData = async () => {
            setLoading(true);
            try {
                const [productsRes, categoriesRes] = await Promise.all([
                    api.get('/products?per_page=5000&active=true'),
                    api.get('/products/categories')
                ]);

                const prods: ProductForBarcode[] = (productsRes.data?.data?.products || []).map((p: any) => ({
                    id: String(p.id),
                    name: p.name || 'Produk Tanpa Nama',
                    sku: p.sku || `SKU-${p.id.substring(0, 6)}`,
                    price: Number(p.price || 0),
                    category_name: p.category_name || ''
                }));

                setProducts(prods);
                setCategories(categoriesRes.data?.data || []);

                // Default: pilih semua produk
                setSelectedProductIds(new Set(prods.map(p => p.id)));
            } catch (err) {
                console.error('Gagal memuat data produk:', err);
                toast.error('Gagal memuat daftar produk.');
            } finally {
                setLoading(false);
            }
        };

        loadData();
    }, []);

    // Filtered products list
    const filteredProducts = useMemo(() => {
        return products.filter(p => {
            const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                p.sku.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesCat = selectedCategory === 'all' || p.category_name === selectedCategory;
            return matchesSearch && matchesCat;
        });
    }, [products, searchTerm, selectedCategory]);

    // Produk terpilih yang sedang tampil sesuai filter aktif (kategori + pencarian)
    const selectedFilteredItems = useMemo(() => {
        return filteredProducts.filter(p => selectedProductIds.has(p.id));
    }, [filteredProducts, selectedProductIds]);

    const allFilteredSelected =
        filteredProducts.length > 0 && selectedFilteredItems.length === filteredProducts.length;

    // Handlers selection
    const handleSelectAll = () => {
        const next = new Set(selectedProductIds);
        if (allFilteredSelected) {
            filteredProducts.forEach(p => next.delete(p.id));
        } else {
            filteredProducts.forEach(p => next.add(p.id));
        }
        setSelectedProductIds(next);
    };

    const handleToggleProduct = (id: string) => {
        const next = new Set(selectedProductIds);
        if (next.has(id)) {
            next.delete(id);
        } else {
            next.add(id);
        }
        setSelectedProductIds(next);
    };

    // Build & Download Barcode PDF Massal (hanya produk yang sedang tampil & tercentang)
    const handleBuildPdf = async () => {
        const selectedItems = selectedFilteredItems;
        if (selectedItems.length === 0) {
            toast.error('Pilih setidaknya 1 produk untuk dibuat barcodenya.');
            return;
        }

        setIsBuilding(true);
        setBuildProgress(0);
        setIsBuildComplete(false);
        setGeneratedPdfBlob(null);

        try {
            const isKoala = layout === 'koala109';
            const blob = await generateBarcodePdf(selectedItems, {
                layout,
                copiesPerProduct,
                showStoreName: !isKoala && showStoreName,
                showPrice: !isKoala && showPrice,
                storeName,
                barcodeWidthMm: isKoala ? barcodeWidthMm : undefined,
                offsetX: isKoala ? offsetX : undefined,
                offsetY: isKoala ? offsetY : undefined,
                pitchYMm: isKoala ? pitchYMm : undefined,
                koalaPaperSize: isKoala ? koalaPaperSize : undefined,
                onProgress: (current, total) => {
                    const percent = Math.round((current / total) * 100);
                    setBuildProgress(percent);
                    const item = selectedItems[Math.min(current - 1, selectedItems.length - 1)];
                    if (item) {
                        setCurrentProcessingItem(item.name);
                    }
                }
            });

            setGeneratedPdfBlob(blob);
            setIsBuildComplete(true);

            // Otomatis download file PDF
            const dateStr = new Date().toISOString().split('T')[0];
            const categorySlug = selectedCategory === 'all'
                ? 'Semua-Produk'
                : selectedCategory.replace(/[^a-zA-Z0-9_-]+/g, '-');
            const filename = `Laksana-Barcode-${categorySlug}-${dateStr}.pdf`;
            downloadBlob(blob, filename);

            toast.success(`Berhasil membuat PDF barcode (${selectedItems.length} produk)!`);
        } catch (error) {
            console.error('Gagal membuat PDF barcode:', error);
            toast.error('Terjadi kesalahan saat memproses PDF barcode.');
            setIsBuilding(false);
        }
    };

    // Download PDF 1 Produk saja
    const handlePrintSingleProduct = async (product: ProductForBarcode, e?: React.MouseEvent) => {
        e?.stopPropagation();
        try {
            const isKoala = layout === 'koala109';
            const labelCount = isKoala ? 55 : (layout === 'grid4x10' ? 40 : (layout === 'grid3x7' ? 21 : 24));
            toast.loading(`Membuat barcode untuk ${product.name}...`, { id: 'single-pdf' });
            // Buat PDF 1 lembar penuh untuk produk ini
            const blob = await generateBarcodePdf([product], {
                layout,
                copiesPerProduct: labelCount,
                showStoreName: !isKoala && showStoreName,
                showPrice: !isKoala && showPrice,
                storeName,
                barcodeWidthMm: isKoala ? barcodeWidthMm : undefined,
                offsetX: isKoala ? offsetX : undefined,
                offsetY: isKoala ? offsetY : undefined,
                pitchYMm: isKoala ? pitchYMm : undefined,
                koalaPaperSize: isKoala ? koalaPaperSize : undefined
            });
            toast.dismiss('single-pdf');
            downloadBlob(blob, `Barcode-${product.sku}-${product.name.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
            toast.success(`PDF barcode 1 lembar (${product.name} - ${labelCount} label) siap dicetak!`);
        } catch {
            toast.dismiss('single-pdf');
            toast.error('Gagal membuat barcode produk.');
        }
    };

    const selectedCount = selectedFilteredItems.length;
    const itemsPerPage = layout === 'koala109' ? 55 : (layout === 'grid4x10' ? 40 : (layout === 'grid3x7' ? 21 : (layout === 'single' ? 1 : 24)));
    const paperLabelName = layout === 'koala109' ? 'Lembar Koala 109' : (layout === 'single' ? 'Label' : 'hal. A4');
    const estimatedPages = Math.ceil((selectedCount * copiesPerProduct) / itemsPerPage) || 1;

    return (
        <div className="flex flex-col gap-6 w-full p-4 sm:p-8 max-w-7xl mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-rule">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={toggleSidebar}
                        className="inline-flex items-center justify-center size-10 -ml-1 rounded-lg text-muted hover:text-ink hover:bg-paper-3 transition-colors"
                        title="Buka Menu"
                    >
                        <span className="material-symbols-outlined text-[22px]">menu</span>
                    </button>
                    <div>
                        <h1 className="font-display text-xl sm:text-2xl font-medium text-ink flex items-center gap-2">
                            <span className="material-symbols-outlined text-primary text-[26px]">barcode_scanner</span>
                            <span>Cetak &amp; Generator Barcode</span>
                        </h1>
                        <p className="text-xs sm:text-sm text-muted mt-0.5">
                            Generate barcode garis (Code 128) akurat untuk seluruh produk dan simpan sebagai file PDF.
                        </p>
                    </div>
                </div>

                {/* Primary Action Button & User Controls */}
                <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                    <button
                        type="button"
                        onClick={handleBuildPdf}
                        disabled={loading || selectedCount === 0 || isBuilding}
                        className="dusk-btn-primary w-full sm:w-auto h-10 px-4 text-xs sm:text-sm whitespace-nowrap"
                    >
                        <span className="material-symbols-outlined text-[18px]">picture_as_pdf</span>
                        <span>Mulai Unduh PDF ({selectedCount})</span>
                    </button>
                    <ThemeToggle />
                    <UserMenu />
                </div>
            </div>

            {/* Panel Pengaturan & Filter */}
            <div className="bg-paper-2 border border-rule rounded-xl p-5 flex flex-col gap-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {/* Pencarian */}
                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-muted">Cari Produk / SKU</label>
                        <div className="relative">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted text-[18px] pointer-events-none">search</span>
                            <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                placeholder="Cari nama barang atau SKU…"
                                className="dusk-input h-10 pl-9 pr-3 text-xs sm:text-sm"
                            />
                        </div>
                    </div>

                    {/* Kategori */}
                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-muted">Kategori</label>
                        <select
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            className="dusk-input h-10 px-3 text-xs sm:text-sm"
                        >
                            <option value="all">Semua Kategori ({products.length})</option>
                            {categories.map((c) => (
                                <option key={c.id} value={c.name}>{c.name}</option>
                            ))}
                        </select>
                    </div>

                    {/* Ukuran / Layout Halaman */}
                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-muted">Tata Letak (Layout)</label>
                        <select
                            value={layout}
                            onChange={(e) => setLayout(e.target.value as BarcodePageLayout)}
                            className="dusk-input h-10 px-3 text-xs sm:text-sm font-medium"
                        >
                            <option value="koala109">Koala / Tom &amp; Jerry No. 109 (55 Label/Lembar, 13x38 mm)</option>
                            <option value="grid3x8">A4 Grid 3x8 (24 Label/Lembar, Buku &amp; Kitab Standar)</option>
                            <option value="grid3x7">A4 Blueprint GL-A46 (21 Label/Lembar, Ukuran 66x40 mm)</option>
                            <option value="grid4x10">A4 Grid 4x10 (40 Label/Lembar, Stiker Kecil / Polos A4)</option>
                            <option value="single">Stiker Satuan (1 Label per Lembar)</option>
                        </select>
                    </div>

                    {/* Jumlah Lembar per Produk */}
                    <div className="flex flex-col gap-1.5">
                        <label className="text-xs font-medium text-muted">Salinan per Produk</label>
                        <div className="flex items-center gap-2">
                            <input
                                type="number"
                                min={1}
                                max={50}
                                value={copiesPerProduct}
                                onChange={(e) => setCopiesPerProduct(Math.max(1, parseInt(e.target.value) || 1))}
                                className="dusk-input h-10 px-3 text-xs sm:text-sm num"
                            />
                            <span className="text-xs text-muted whitespace-nowrap">label / item</span>
                        </div>
                    </div>
                </div>

                {/* Banner Info Khusus Koala 109 & Panel Pengaturan Terkunci */}
                {layout === 'koala109' && (
                    <div className="flex flex-col gap-3">
                        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-success-bg border border-success/35 text-success-ink text-xs">
                            <span className="material-symbols-outlined text-[20px] shrink-0">check_circle</span>
                            <div>
                                <span className="font-medium">Pengaturan Presisi Koala 109 Terkunci (Sesuai Pilihan Anda):</span>
                                <p className="mt-0.5 text-xs text-success-ink/90 leading-relaxed">
                                    Settingan cetak telah dikunci permanen: <strong>Lebar Barcode 30mm (Pas)</strong>, <strong>Jarak Baris 15.0 mm</strong>, <strong>Geser Vertikal -4.5 mm</strong>, dan <strong>Format Kertas A4</strong>. Label langsung siap dicetak pas dan presisi di lembar stiker Anda.
                                </p>
                            </div>
                        </div>

                        <div className="bg-paper-3 border border-rule rounded-xl p-3.5 flex flex-col gap-3">
                            <div className="flex items-center justify-between border-b border-rule pb-2">
                                <div className="flex items-center gap-2">
                                    <span className="material-symbols-outlined text-primary text-[18px]">verified</span>
                                    <span className="text-xs font-medium text-ink">
                                        Kalibrasi Presisi &amp; Format Terkunci
                                    </span>
                                </div>
                                <span className="text-xs font-medium text-success-ink flex items-center gap-1.5">
                                    Default Aktif
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-paper-2 border border-rule">
                                    <span className="text-xs font-medium text-ink-2 flex items-center justify-between">
                                        <span>Lebar Barcode Garis</span>
                                        <span className="font-medium text-primary num">30 mm</span>
                                    </span>
                                    <div className="py-1 px-3 text-xs font-medium text-center rounded-md bg-primary text-primary-ink num">
                                        30mm (Pas)
                                    </div>
                                    <span className="text-xs text-muted">
                                        30 mm pas di stiker 38 mm dengan batas aman 4 mm kiri &amp; kanan.
                                    </span>
                                </div>

                                <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-paper-2 border border-rule">
                                    <span className="text-xs font-medium text-ink-2 flex items-center justify-between">
                                        <span>Jarak Baris (Pitch)</span>
                                        <span className="font-medium text-primary num">15.0 mm</span>
                                    </span>
                                    <div className="py-1 px-3 text-xs font-medium text-center rounded-md bg-primary text-primary-ink num">
                                        15 (Std)
                                    </div>
                                    <span className="text-xs text-muted">
                                        Standar konsisten dari baris atas sampai baris bawah.
                                    </span>
                                </div>

                                <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-paper-2 border border-rule">
                                    <span className="text-xs font-medium text-ink-2">
                                        Geser Posisi Keseluruhan
                                    </span>
                                    <div className="grid grid-cols-2 gap-1.5 py-0.5">
                                        <div className="flex items-center justify-between bg-paper-3 rounded px-2 py-1 text-xs">
                                            <span className="text-muted">X</span>
                                            <span className="font-mono font-medium text-ink num">0</span>
                                        </div>
                                        <div className="flex items-center justify-between bg-primary-soft rounded px-2 py-1 text-xs">
                                            <span className="text-primary">Y</span>
                                            <span className="font-mono font-medium text-primary num">-4.5</span>
                                        </div>
                                    </div>
                                    <span className="text-xs text-muted">
                                        Posisi vertikal otomatis digeser -4.5 mm agar tepat pas di stiker.
                                    </span>
                                </div>

                                <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-paper-2 border border-rule">
                                    <span className="text-xs font-medium text-ink-2">
                                        Ukuran Lembar PDF
                                    </span>
                                    <div className="py-1 px-2.5 text-xs font-medium rounded-md bg-paper-3 text-ink border border-rule truncate num">
                                        Format Kertas A4 (210 x 297 mm)
                                    </div>
                                    <span className="text-xs text-muted">
                                        Langsung cetak menggunakan kertas A4 pada printer.
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Switch Opsi Tampilan & Ringkasan */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-rule">
                    <div className="flex flex-wrap items-center gap-4">
                        <label className={`flex items-center gap-2 text-xs sm:text-sm ${layout === 'koala109' ? 'opacity-50 cursor-not-allowed text-muted' : 'cursor-pointer text-ink-2'}`}>
                            <input
                                type="checkbox"
                                checked={layout === 'koala109' ? false : showStoreName}
                                disabled={layout === 'koala109'}
                                onChange={(e) => setShowStoreName(e.target.checked)}
                                className="rounded accent-primary size-4"
                            />
                            <span>Tampilkan Nama Toko {layout === 'koala109' && '(Off)'}</span>
                        </label>
                        <label className={`flex items-center gap-2 text-xs sm:text-sm ${layout === 'koala109' ? 'opacity-50 cursor-not-allowed text-muted' : 'cursor-pointer text-ink-2'}`}>
                            <input
                                type="checkbox"
                                checked={layout === 'koala109' ? false : showPrice}
                                disabled={layout === 'koala109'}
                                onChange={(e) => setShowPrice(e.target.checked)}
                                className="rounded accent-primary size-4"
                            />
                            <span>Tampilkan Harga Jual {layout === 'koala109' && '(Off)'}</span>
                        </label>
                        {layout !== 'koala109' && showStoreName && (
                            <input
                                type="text"
                                value={storeName}
                                onChange={(e) => setStoreName(e.target.value)}
                                placeholder="Nama Toko…"
                                className="dusk-input h-8 px-2.5 text-xs w-44"
                            />
                        )}
                    </div>

                    {/* Ringkasan Estimasi & Select All */}
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={handleSelectAll}
                            className="text-xs font-medium text-primary hover:underline"
                        >
                            {allFilteredSelected ? 'Batal Pilih Semua' : 'Pilih Semua'}
                        </button>
                        <span className="text-xs text-rule">|</span>
                        <div className="text-xs text-muted num">
                            Terpilih: <strong className="text-ink">{selectedCount}</strong> produk
                            {' '}(Total <strong className="text-ink">{selectedCount * copiesPerProduct}</strong> label, Estimasi <strong className="text-ink">{estimatedPages}</strong> {paperLabelName})
                        </div>
                    </div>
                </div>
            </div>

            {/* Modal Progress Build Barcode */}
            {isBuilding && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-shade/70 motion-safe:animate-fade-in motion-reduce:animate-none">
                    <div className="bg-paper-2 border border-rule rounded-xl p-6 sm:p-8 max-w-md w-full flex flex-col items-center text-center gap-5">
                        {!isBuildComplete ? (
                            <>
                                <div className="size-14 rounded-xl bg-primary-soft flex items-center justify-center text-primary">
                                    <span className="material-symbols-outlined text-[32px]">print</span>
                                </div>
                                <div>
                                    <h3 className="font-display text-lg font-medium text-ink">Membangun Barcode Produk…</h3>
                                    <p className="text-xs text-muted mt-1">
                                        Memproses kode batang garis secara presisi &amp; akurat. Mohon tunggu sebentar.
                                    </p>
                                </div>

                                <div className="w-full flex flex-col gap-1.5">
                                    <div className="w-full bg-paper-3 rounded-full h-3 overflow-hidden">
                                        <div
                                            className="bg-primary w-full h-full transition-transform duration-150 ease-out origin-left motion-reduce:transition-none rounded-full"
                                            style={{ transform: `scaleX(${Math.max(0, Math.min(100, buildProgress)) / 100})` }}
                                        />
                                    </div>
                                    <div className="flex justify-between text-xs text-muted font-medium num">
                                        <span>{buildProgress}% selesai</span>
                                        <span className="truncate max-w-[200px]">{currentProcessingItem}</span>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="size-14 rounded-xl bg-success-bg flex items-center justify-center text-success-ink">
                                    <span className="material-symbols-outlined text-[32px]">check_circle</span>
                                </div>
                                <div>
                                    <h3 className="font-display text-lg font-medium text-ink">File PDF Barcode Selesai</h3>
                                    <p className="text-xs text-muted mt-1">
                                        File PDF telah otomatis diunduh ke perangkat Anda. Anda dapat langsung membuka atau mencetaknya.
                                    </p>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-2 w-full mt-2">
                                    {generatedPdfBlob && (
                                        <button
                                            type="button"
                                            onClick={() => openPdfBlob(generatedPdfBlob)}
                                            className="dusk-btn-primary flex-1 h-10 text-sm whitespace-nowrap"
                                        >
                                            <span className="material-symbols-outlined text-[18px]">open_in_new</span>
                                            <span>Buka di Tab Baru</span>
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setIsBuilding(false)}
                                        className="flex-1 h-10 px-4 rounded-lg bg-paper-3 border border-rule text-ink text-sm font-medium hover:bg-paper transition-colors"
                                    >
                                        Tutup
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* Daftar Grid Preview Produk & Barcode */}
            {loading ? (
                <div className="p-12 text-center text-muted">
                    <span className="material-symbols-outlined animate-spin text-[34px] text-primary">progress_activity</span>
                    <p className="text-sm mt-2">Memuat daftar produk &amp; barcode…</p>
                </div>
            ) : filteredProducts.length === 0 ? (
                <div className="p-12 text-center text-muted bg-paper-2 rounded-xl border border-rule">
                    <span className="material-symbols-outlined text-[42px] text-muted">search_off</span>
                    <p className="text-sm mt-2 font-medium">Tidak ada produk yang sesuai dengan filter.</p>
                </div>
            ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {filteredProducts.map((p) => {
                        const isSelected = selectedProductIds.has(p.id);
                        return (
                            <div
                                key={p.id}
                                onClick={() => handleToggleProduct(p.id)}
                                className={`group relative bg-paper-2 rounded-xl border p-3 flex flex-col justify-between transition-colors cursor-pointer ${
                                    isSelected
                                        ? 'border-primary ring-2 ring-primary/25'
                                        : 'border-rule opacity-75 hover:opacity-100'
                                }`}
                            >
                                {/* Checkbox Pilihan & SKU Lengkap */}
                                <div className="flex items-center justify-between mb-1.5">
                                    <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => handleToggleProduct(p.id)}
                                        onClick={(e) => e.stopPropagation()}
                                        className="rounded accent-primary size-4"
                                    />
                                    <span className="text-[11px] font-mono text-muted truncate ml-2" title={p.sku}>
                                        {p.sku}
                                    </span>
                                </div>

                                {/* Preview Label Barcode: Nama Produk (2 digit kode) di atas, Batang Barcode di tengah, Harga di bawah */}
                                <div className="my-1 p-2 rounded-lg bg-paper border border-rule text-center">
                                    <div
                                        className="text-xs font-medium text-ink mb-1 truncate"
                                        title={`${p.name} (${p.sku})`}
                                    >
                                        {formatBarcodeTitleWithCodePrefix(p.name, p.sku, 26)}
                                    </div>
                                    <BarcodePreview
                                        sku={p.sku}
                                        height={34}
                                        showText={false}
                                        className="border-0 p-0 rounded-none bg-transparent"
                                    />
                                    <div className="text-xs font-medium text-ink mt-1 num">
                                        {formatRupiah(p.price)}
                                    </div>
                                </div>

                                {/* Action Cetak Satuan */}
                                <button
                                    type="button"
                                    onClick={(e) => handlePrintSingleProduct(p, e)}
                                    className="mt-2.5 w-full flex items-center justify-center gap-1 h-8 px-2 rounded-lg bg-paper-3 border border-rule text-ink-2 text-xs font-medium hover:bg-primary hover:text-primary-ink hover:border-primary transition-colors"
                                    title={`Unduh 1 lembar (${itemsPerPage} label) khusus untuk produk ini`}
                                >
                                    <span className="material-symbols-outlined text-[14px]">print</span>
                                    <span>Cetak 1 Lembar ({itemsPerPage})</span>
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default BarcodePage;
