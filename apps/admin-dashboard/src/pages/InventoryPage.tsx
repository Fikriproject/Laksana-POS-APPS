import React, { useState, useEffect } from 'react';
import { useLocation, useOutletContext } from 'react-router-dom';
import api from '../services/api';
import { DashboardContextType } from '../layouts/DashboardLayout';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';
import PurchaseInvoiceScanner from '../components/PurchaseInvoiceScanner';

interface InventoryItem {
    id: string;
    name: string;
    sku: string;
    category_name: string;
    stock_quantity: number;
    low_stock_threshold: number;
    updated_at: string;
    image_url: string;
}

interface Category {
    id: number;
    name: string;
    slug: string;
    product_count: number;
}

interface Log {
    id: number;
    product_name: string;
    sku: string;
    type: 'in' | 'out' | 'adjustment';
    quantity: number;
    user_name: string;
    notes: string;
    created_at: string;
}

interface StockReport {
    id: string;
    product_name: string;
    sku: string;
    reporter_name: string;
    notes: string;
    status: 'pending' | 'resolved';
    created_at: string;
}

const InventoryPage = () => {
    const location = useLocation();

    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const [activeTab, setActiveTab] = useState<'purchase' | 'in' | 'out' | 'opname' | 'categories' | 'reports'>('in');

    // Data States
    const [logs, setLogs] = useState<Log[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [stockReports, setStockReports] = useState<StockReport[]>([]);
    const [loadingLogs, setLoadingLogs] = useState(false);

    // Action Form States
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState<InventoryItem[]>([]);
    const [selectedProduct, setSelectedProduct] = useState<InventoryItem | null>(null);
    const [quantity, setQuantity] = useState<number>(1);
    const [notes, setNotes] = useState('');
    const [supplier, setSupplier] = useState(''); // Only for Stock In
    const [submitting, setSubmitting] = useState(false);

    // Category Creation State
    const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState('');

    useEffect(() => {
        fetchLogs();

        // Check for navigation state action (e.g. from Dashboard or Reports)
        if (location.state?.action === 'stock-in' && location.state?.productId) {
            setActiveTab('in');
            // We need to fetch product details to set selectedProduct
            // But we might only have ID/Name. Let's try to search by exact name for now or fetch by ID if API supported
            // Assuming search by name works reasonably well or we can optimize later
            if (location.state.productName) {
                setSearchQuery(location.state.productName);
                api.get(`/products/search?q=${location.state.productName}`).then(res => {
                    const found = res.data.data.find((p: any) => p.id === location.state.productId);
                    if (found) handleProductSelect(found);
                });
            }
            // Clear state so it doesn't persist on reload
            window.history.replaceState({}, document.title);
        }
    }, [location.state]);

    useEffect(() => {
        if (activeTab === 'categories') {
            fetchCategories();
        } else if (activeTab === 'reports') {
            fetchStockReports();
        }
    }, [activeTab]);

    // Search Products
    useEffect(() => {
        const timeoutId = setTimeout(() => {
            if (searchQuery.length >= 2) {
                searchProducts();
            } else {
                setSearchResults([]);
            }
        }, 500);
        return () => clearTimeout(timeoutId);
    }, [searchQuery]);

    const fetchLogs = async () => {
        setLoadingLogs(true);
        try {
            const response = await api.get('/inventory/logs');
            setLogs(response.data.data.logs || []);
        } catch (error) {
            console.error("Failed to fetch logs", error);
        } finally {
            setLoadingLogs(false);
        }
    };

    const fetchCategories = async () => {
        try {
            const response = await api.get('/products/categories');
            setCategories(response.data.data);
        } catch (error) {
            console.error("Failed to fetch categories", error);
        }
    };

    const fetchStockReports = async () => {
        try {
            const response = await api.get('/stock-reports/pending');
            setStockReports(response.data.data);
        } catch (error) {
            console.error("Failed to fetch stock reports", error);
        }
    };

    const handleResolveReport = async (id: string) => {
        if (!confirm('Tandai laporan ini sebagai selesai?')) return;
        try {
            await api.patch(`/stock-reports/${id}/resolve`);
            fetchStockReports();
            alert('Laporan diselesaikan');
        } catch (error) {
            alert('Gagal menyelesaikan laporan');
        }
    };

    const searchProducts = async () => {
        try {
            const response = await api.get(`/products/search?q=${searchQuery}`);
            setSearchResults(response.data.data);
        } catch (error) {
            console.error("Search failed", error);
        }
    };

    const handleProductSelect = (product: InventoryItem) => {
        setSelectedProduct(product);
        setSearchQuery('');
        setSearchResults([]);
        // For opname, default quantity to current stock
        if (activeTab === 'opname') {
            setQuantity(product.stock_quantity);
        } else {
            setQuantity(1);
        }
    };

    const handleSubmit = async () => {
        if (!selectedProduct) return;
        setSubmitting(true);
        try {
            let endpoint = '';
            let payload: any = {
                product_id: selectedProduct.id,
                notes: notes
            };

            if (activeTab === 'in') {
                endpoint = '/inventory/stock-in';
                payload.quantity = quantity;
                payload.supplier_id = null; // Ideally select supplier ID, but backend accepts string matching? No, checks ID.
                // Currently API requires ID or NULL. If we want name string support, backend needs update. 
                // For now, let's omit supplier or treat as notes.
                // Assuming backend expects integer quantity.
            } else if (activeTab === 'out') {
                endpoint = '/inventory/stock-out';
                payload.quantity = quantity;
            } else if (activeTab === 'opname') {
                endpoint = '/inventory/adjustment';
                payload.new_quantity = quantity;
            }

            await api.post(endpoint, payload);

            // Success
            alert('Operasi berhasil');
            setSelectedProduct(null);
            setQuantity(1);
            setNotes('');
            setSupplier('');
            fetchLogs(); // Refresh logs
        } catch (error: any) {
            console.error("Submission failed", error);
            alert(error.response?.data?.message || "Operasi gagal");
        } finally {
            setSubmitting(false);
        }
    };

    const handleCreateCategory = async (e: React.FormEvent) => {
        e.preventDefault();
        setSubmitting(true);
        try {
            await api.post('/products/categories', { name: newCategoryName });
            setNewCategoryName('');
            setIsCategoryModalOpen(false);
            fetchCategories();
        } catch (error: any) {
            alert(error.response?.data?.message || 'Gagal membuat kategori');
        } finally {
            setSubmitting(false);
        }
    };

    const handleExportCSV = () => {
        const headers = ["ID", "Waktu", "Produk", "SKU", "Tipe", "Jml", "Pengguna", "Catatan"];
        const rows = logs.map(log => [
            log.id,
            new Date(log.created_at).toLocaleString('id-ID'),
            log.product_name,
            log.sku,
            log.type,
            log.quantity,
            log.user_name,
            log.notes
        ]);

        const csvContent = "data:text/csv;charset=utf-8,"
            + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", "laporan_inventaris.csv");
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    return (
        <div className="flex h-screen w-full overflow-hidden bg-paper font-sans text-ink">

            <main className="flex-1 flex flex-col h-full overflow-hidden relative">
                {/* Header */}
                <header className="flex-shrink-0 px-4 md:px-8 py-4 md:py-5 flex flex-col gap-3 border-b border-rule bg-paper-2 transition-colors">
                    <div className="flex items-center gap-2 text-sm">
                        <button
                            onClick={toggleSidebar}
                            className="p-1.5 mr-2 text-muted hover:text-primary transition-colors rounded-lg hover:bg-paper-3 shrink-0" title="Buka Menu"
                        >
                            <span className="material-symbols-outlined">menu</span>
                        </button>
                        <span className="text-muted">Beranda</span>
                        <span className="text-rule">/</span>
                        <span className="text-ink font-medium">Inventaris</span>
                    </div>
                    <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
                        <div className="flex flex-col gap-1">
                            <h1 className="font-display text-2xl md:text-3xl font-medium tracking-tight text-ink">Manajemen Inventaris</h1>
                            <p className="text-muted text-sm max-w-2xl">Kelola stok, kategori, dan lihat riwayat transaksi barang.</p>
                        </div>
                        <div className="flex items-center gap-2 sm:gap-3 w-full md:w-auto justify-end">
                            <button
                                onClick={handleExportCSV}
                                className="flex items-center justify-center gap-1.5 rounded-xl h-10 px-4 bg-paper border border-rule text-ink text-xs sm:text-sm font-semibold hover:bg-paper-3 transition-colors"
                            >
                                <span className="material-symbols-outlined text-[18px]">file_download</span>
                                <span>Ekspor CSV</span>
                            </button>
                            <ThemeToggle />
                            <UserMenu />
                        </div>
                    </div>
                </header>

                <div className="flex-1 overflow-y-auto px-4 md:px-8 pb-8 pt-6">
                    <div className="max-w-[1400px] w-full mx-auto flex flex-col gap-6">
                        {/* Main Tabs Card */}
                        <div className="dusk-surface flex flex-col overflow-visible transition-colors">
                            <div className="border-b border-rule px-6 overflow-x-auto no-scrollbar">
                                <nav className="flex gap-7 -mb-px whitespace-nowrap">
                                    <button onClick={() => setActiveTab('purchase')} className={`flex items-center gap-2 py-4 px-1 border-b-[3px] font-semibold text-sm transition-colors ${activeTab === 'purchase' ? 'border-success text-success-ink' : 'border-transparent text-muted hover:text-ink'}`}>
                                        <span className="material-symbols-outlined">document_scanner</span> Scan / Input Nota
                                    </button>
                                    <button onClick={() => setActiveTab('in')} className={`flex items-center gap-2 py-4 px-1 border-b-[3px] font-semibold text-sm transition-colors ${activeTab === 'in' ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`}>
                                        <span className="material-symbols-outlined">download</span> Masuk Stok
                                    </button>
                                    <button onClick={() => setActiveTab('out')} className={`flex items-center gap-2 py-4 px-1 border-b-[3px] font-semibold text-sm transition-colors ${activeTab === 'out' ? 'border-danger text-danger' : 'border-transparent text-muted hover:text-ink'}`}>
                                        <span className="material-symbols-outlined">upload</span> Keluar Stok
                                    </button>
                                    <button onClick={() => setActiveTab('opname')} className={`flex items-center gap-2 py-4 px-1 border-b-[3px] font-semibold text-sm transition-colors ${activeTab === 'opname' ? 'border-apricot text-apricot-ink' : 'border-transparent text-muted hover:text-ink'}`}>
                                        <span className="material-symbols-outlined">fact_check</span> Opname Stok
                                    </button>
                                    <button onClick={() => setActiveTab('categories')} className={`flex items-center gap-2 py-4 px-1 border-b-[3px] font-semibold text-sm transition-colors ${activeTab === 'categories' ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`}>
                                        <span className="material-symbols-outlined">category</span> Kategori
                                    </button>
                                    <button onClick={() => setActiveTab('reports')} className={`flex items-center gap-2 py-4 px-1 border-b-[3px] font-semibold text-sm transition-colors ${activeTab === 'reports' ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink'}`}>
                                        <span className="material-symbols-outlined">campaign</span> Laporan Stok
                                    </button>
                                </nav>
                            </div>

                            <div className="p-6 bg-paper transition-colors">
                                {activeTab === 'purchase' ? (
                                    <PurchaseInvoiceScanner onCommitted={fetchLogs} />
                                ) : activeTab === 'categories' ? (
                                    <div className="flex flex-col gap-4">
                                        <div className="flex justify-between items-center">
                                            <h3 className="font-display text-ink font-medium text-base">Kategori Produk</h3>
                                            <button
                                                onClick={() => setIsCategoryModalOpen(true)}
                                                className="dusk-btn-primary px-4 py-2 text-sm min-h-0"
                                            >
                                                <span className="material-symbols-outlined text-[18px]">add</span> Tambah Kategori
                                            </button>
                                        </div>
                                        <div className="overflow-x-auto rounded-lg border border-rule bg-paper-2">
                                            <table className="w-full text-left text-sm text-muted">
                                                <thead className="bg-paper-3 text-ink text-xs font-semibold border-b border-rule">
                                                    <tr>
                                                        <th className="px-6 py-3">ID</th>
                                                        <th className="px-6 py-3">Nama</th>
                                                        <th className="px-6 py-3">Slug</th>
                                                        <th className="px-6 py-3 text-right">Produk</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {categories.map(cat => (
                                                        <tr key={cat.id} className="hover:bg-paper transition-colors">
                                                            <td className="px-6 py-4 tabular-nums">{cat.id}</td>
                                                            <td className="px-6 py-4 font-medium text-ink">{cat.name}</td>
                                                            <td className="px-6 py-4">{cat.slug}</td>
                                                            <td className="px-6 py-4 text-right tabular-nums">{cat.product_count}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ) : activeTab === 'reports' ? (
                                    <div className="flex flex-col gap-4">
                                        <h3 className="font-display text-ink font-medium text-base flex items-center gap-2">
                                            <span className="material-symbols-outlined text-primary">campaign</span>
                                            Laporan Stok Menipis (Pending)
                                        </h3>
                                        <div className="overflow-x-auto rounded-lg border border-rule bg-paper-2">
                                            <table className="w-full text-left text-sm text-muted">
                                                <thead className="bg-paper-3 text-ink text-xs font-semibold border-b border-rule">
                                                    <tr>
                                                        <th className="px-6 py-3">Waktu</th>
                                                        <th className="px-6 py-3">Produk</th>
                                                        <th className="px-6 py-3">SKU</th>
                                                        <th className="px-6 py-3">Pelapor</th>
                                                        <th className="px-6 py-3">Catatan</th>
                                                        <th className="px-6 py-3 text-right">Aksi</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-rule">
                                                    {stockReports.length === 0 ? (
                                                        <tr><td colSpan={6} className="p-6 text-center">Tidak ada laporan pending.</td></tr>
                                                    ) : stockReports.map(report => (
                                                        <tr key={report.id} className="hover:bg-paper transition-colors">
                                                            <td className="px-6 py-4 tabular-nums">{new Date(report.created_at).toLocaleString('id-ID')}</td>
                                                            <td className="px-6 py-4 font-semibold text-ink">{report.product_name}</td>
                                                            <td className="px-6 py-4 tabular-nums">{report.sku}</td>
                                                            <td className="px-6 py-4">{report.reporter_name}</td>
                                                            <td className="px-6 py-4 italic">{report.notes}</td>
                                                            <td className="px-6 py-4 text-right flex justify-end gap-2">
                                                                <button
                                                                    onClick={() => {
                                                                        setActiveTab('in');
                                                                        // Resolving report implicitly if we restock? Maybe keep separate.
                                                                        // Auto-select product logic similar to dashboard
                                                                        api.get(`/products/search?q=${report.product_name}`).then(res => {
                                                                            const found = res.data.data.find((p: any) => p.sku === report.sku);
                                                                            if (found) handleProductSelect(found);
                                                                        });
                                                                    }}
                                                                    className="text-primary hover:bg-primary hover:text-primary-ink font-semibold text-xs border border-rule px-3 py-1 rounded-full transition-colors flex items-center gap-1"
                                                                >
                                                                    <span className="material-symbols-outlined text-[16px]">add_box</span>
                                                                    Isi Stok
                                                                </button>
                                                                <button
                                                                    onClick={() => handleResolveReport(report.id)}
                                                                    className="text-success-ink bg-success-bg hover:bg-success hover:text-primary-ink font-semibold text-xs border border-rule px-3 py-1 rounded-full transition-colors flex items-center gap-1"
                                                                >
                                                                    <span className="material-symbols-outlined text-[16px]">check</span>
                                                                    Selesai
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                ) : (
                                    /* Stock Action Form */
                                    <div className="flex flex-col gap-6">
                                        <h3 className="text-sm font-semibold text-ink-2 flex items-center gap-2">
                                            <span className="material-symbols-outlined text-lg text-primary">
                                                {activeTab === 'in' ? 'add_circle' : activeTab === 'out' ? 'remove_circle' : 'edit_square'}
                                            </span>
                                            {activeTab === 'in' ? 'Terima Barang Masuk' : activeTab === 'out' ? 'Proses Barang Keluar' : 'Sesuaikan Stok (Opname)'}
                                        </h3>

                                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                                            {/* Product Search */}
                                            <div className="lg:col-span-2 relative">
                                                <label className="block text-xs font-semibold text-muted mb-1.5">Cari Produk</label>
                                                <div className="relative">
                                                    <input
                                                        type="text"
                                                        value={selectedProduct ? selectedProduct.name : searchQuery}
                                                        onChange={e => {
                                                            setSearchQuery(e.target.value);
                                                            setSelectedProduct(null);
                                                        }}
                                                        placeholder="Ketik nama produk atau SKU…"
                                                        className="dusk-input pr-9"
                                                    />
                                                    {selectedProduct && (
                                                        <button
                                                            onClick={() => { setSelectedProduct(null); setSearchQuery(''); }}
                                                            className="absolute right-2 top-2.5 text-muted hover:text-ink"
                                                        >
                                                            <span className="material-symbols-outlined text-[20px]">close</span>
                                                        </button>
                                                    )}
                                                </div>
                                                {/* Search Results Dropdown */}
                                                {!selectedProduct && searchResults.length > 0 && (
                                                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-paper-2 border border-rule rounded-lg max-h-60 overflow-y-auto transition-colors">
                                                        {searchResults.map(product => (
                                                            <button
                                                                key={product.id}
                                                                onClick={() => handleProductSelect(product)}
                                                                className="w-full text-left px-4 py-3 hover:bg-paper-3 border-b border-rule last:border-0 flex items-center gap-3 transition-colors"
                                                            >
                                                                {product.image_url ? (
                                                                    <div
                                                                        className="size-8 rounded bg-paper-3 bg-cover bg-center shrink-0"
                                                                        style={{ backgroundImage: `url("${product.image_url}")` }}
                                                                    />
                                                                ) : (
                                                                    <div className="size-8 rounded bg-paper-3 border border-rule text-muted flex items-center justify-center shrink-0">
                                                                        <span className="material-symbols-outlined text-[16px]">inventory_2</span>
                                                                    </div>
                                                                )}
                                                                <div>
                                                                    <div className="text-ink font-medium text-sm">{product.name}</div>
                                                                    <div className="text-muted text-xs tabular-nums">SKU: {product.sku} | Stok: {product.stock_quantity}</div>
                                                                </div>
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Input Fields */}
                                            <div className="flex gap-4">
                                                <div className="flex-1">
                                                    <label className="block text-xs font-semibold text-muted mb-1.5">
                                                        {activeTab === 'opname' ? 'Jumlah Baru' : 'Jumlah'}
                                                    </label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={quantity}
                                                        onChange={e => setQuantity(parseInt(e.target.value) || 0)}
                                                        className="dusk-input tabular-nums font-semibold"
                                                    />
                                                </div>
                                                {activeTab === 'in' && (
                                                    <div className="flex-1">
                                                        <label className="block text-xs font-semibold text-muted mb-1.5">Pemasok</label>
                                                        <input
                                                            type="text"
                                                            placeholder="Opsional"
                                                            value={supplier}
                                                            onChange={e => setSupplier(e.target.value)}
                                                            className="dusk-input"
                                                        />
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex gap-4 items-end">
                                                <div className="flex-1">
                                                    <label className="block text-xs font-semibold text-muted mb-1.5">Catatan</label>
                                                    <input
                                                        type="text"
                                                        placeholder="Alasan atau ref…"
                                                        value={notes}
                                                        onChange={e => setNotes(e.target.value)}
                                                        className="dusk-input"
                                                    />
                                                </div>
                                                <button
                                                    onClick={handleSubmit}
                                                    disabled={!selectedProduct || submitting}
                                                    className={`h-[42px] px-6 rounded-xl font-semibold text-primary-ink transition-colors flex items-center gap-2 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed
                                                        ${activeTab === 'in' ? 'bg-primary hover:bg-primary-hi' :
                                                            activeTab === 'out' ? 'bg-danger hover:opacity-90' :
                                                                'bg-apricot hover:opacity-90'}`}
                                                >
                                                    {submitting ? 'Menyimpan…' : 'Konfirmasi'}
                                                </button>
                                            </div>
                                        </div>

                                        {selectedProduct && (
                                            <div className="dusk-well mt-2 p-3 flex items-center justify-between transition-colors">
                                                <div className="flex items-center gap-4">
                                                    <div className="text-sm text-muted">Stok Saat Ini: <span className="text-ink tabular-nums font-bold text-lg">{selectedProduct.stock_quantity}</span></div>
                                                    <div className="h-4 w-px bg-rule" />
                                                    <div className="text-sm text-muted">Kategori: <span className="text-ink">{selectedProduct.category_name}</span></div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Inventory Logs / History */}
                        <div className="dusk-surface flex flex-col overflow-hidden transition-colors">
                            <div className="px-6 py-5 border-b border-rule flex justify-between items-center bg-paper-2">
                                <h2 className="font-display text-lg font-medium text-ink">Riwayat Inventaris Terbaru</h2>
                                <button onClick={fetchLogs} className="text-muted hover:text-ink">
                                    <span className="material-symbols-outlined">refresh</span>
                                </button>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="bg-paper-3 text-muted text-xs font-semibold border-b border-rule">
                                        <tr>
                                            <th className="px-6 py-3">Waktu</th>
                                            <th className="px-6 py-3">Tipe</th>
                                            <th className="px-6 py-3">Produk</th>
                                            <th className="px-6 py-3 text-right">Jml</th>
                                            <th className="px-6 py-3">Pengguna</th>
                                            <th className="px-6 py-3">Catatan</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-rule">
                                        {loadingLogs ? (
                                            <tr><td colSpan={6} className="p-6 text-center text-muted">Memuat…</td></tr>
                                        ) : logs.length === 0 ? (
                                            <tr><td colSpan={6} className="p-6 text-center text-muted">Tidak ada riwayat.</td></tr>
                                        ) : logs.map(log => (
                                            <tr key={log.id} className="hover:bg-paper transition-colors">
                                                <td className="px-6 py-4 text-muted whitespace-nowrap tabular-nums">{new Date(log.created_at).toLocaleString('id-ID')}</td>
                                                <td className="px-6 py-4">
                                                    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold capitalize
                                                        ${log.type === 'in' ? 'bg-success-bg text-success-ink' :
                                                            log.type === 'out' ? 'bg-danger-bg text-danger-ink' :
                                                                'bg-apricot-bg text-apricot-ink'}`}>
                                                        {log.type}
                                                    </span>
                                                </td>
                                                <td className="px-6 py-4 font-medium text-ink">
                                                    <div>{log.product_name}</div>
                                                    <div className="text-xs text-muted tabular-nums">{log.sku}</div>
                                                </td>
                                                <td className={`px-6 py-4 text-right font-bold tabular-nums ${log.type === 'in' ? 'text-success-ink' : 'text-danger-ink'}`}>
                                                    {log.type === 'out' ? '-' : '+'}{log.quantity}
                                                </td>
                                                <td className="px-6 py-4 text-muted">{log.user_name}</td>
                                                <td className="px-6 py-4 text-muted italic">{log.notes || '-'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Add Category Modal */}
                {isCategoryModalOpen && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-shade/70 p-4">
                        <div className="bg-paper-2 rounded-2xl border border-rule w-full max-w-sm p-6 transition-colors">
                            <h3 className="font-display text-lg font-medium text-ink mb-4">Tambah Kategori Baru</h3>
                            <form onSubmit={handleCreateCategory} className="flex flex-col gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-ink-2 mb-1">Nama Kategori</label>
                                    <input
                                        type="text"
                                        required
                                        value={newCategoryName}
                                        onChange={e => setNewCategoryName(e.target.value)}
                                        className="dusk-input"
                                    />
                                </div>
                                <div className="flex justify-end gap-3 mt-2">
                                    <button
                                        type="button"
                                        onClick={() => setIsCategoryModalOpen(false)}
                                        className="px-4 py-2 rounded-xl border border-rule text-ink hover:bg-paper-3 text-sm font-medium"
                                    >
                                        Batal
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={submitting}
                                        className="dusk-btn-primary px-4 py-2 text-sm min-h-0"
                                    >
                                        Buat
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

export default InventoryPage;
