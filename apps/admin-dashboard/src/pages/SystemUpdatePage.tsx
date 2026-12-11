import React from 'react';
import { useOutletContext } from 'react-router-dom';
import { DashboardContextType } from '../layouts/DashboardLayout';
import { useAppUpdate } from '../context/UpdateContext';
import { formatDateTime } from '../utils/format';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';

const FALLBACK_RELEASE_HISTORY = [
    { version: '1.15.0', date: '11 Des 2026', title: 'Version Control, Release Tag & CI/CD + QRIS & HVS/Peci', desc: 'Pipeline CI/CD otomatis, release tag SemVer, alur QRIS Pending di kasir, sub-kas HVS/Peci, dan penguatan keamanan server.' },
    { version: '1.14.0', date: '28 Nov 2026', title: 'Sistem Update Terkontrol Per Perangkat', desc: 'Halaman khusus Update Sistem & penguncian versi PWA agar transaksi tidak terganggu saat server diupdate.' },
    { version: '1.13.0', date: '28 Nov 2026', title: 'Penyeragaman Pencarian Halaman Produk', desc: 'Live search instan 1+ karakter di Halaman Produk dengan logika pencarian yang sama dengan Halaman Kasir.' },
    { version: '1.12.0', date: '27 Nov 2026', title: 'Pengaturan Cetak 1 / 2 Lembar Struk', desc: 'Pilihan cetak 1 lembar (Pelanggan) atau 2 lembar (Arsip Toko & Pelanggan) dengan auto-cut per lembar.' },
    { version: '1.11.0', date: '27 Nov 2026', title: 'Edit Cepat Produk & Izin Master Terpecah', desc: 'Pemisahan hak akses ubah nama, barcode/SKU, dan kategori, serta tombol edit cepat produk di layar kasir.' },
    { version: '1.10.0', date: '21 Nov 2026', title: 'Cetak Ulang Struk Lama & Sinkronisasi WIB', desc: 'Menu Cetak Ulang Struk di sidebar dengan filter harian/tanggal serta sinkronisasi waktu WIB (GMT+7).' },
    { version: '1.9.0', date: '20 Nov 2026', title: 'Pencarian Cerdas Multi-Kata & Tanpa Strip', desc: 'Cari tanpa tanda strip (p88 cocok P-88), multi-kata acak, kapasitas sinkronisasi 5.000 produk, & perbaikan tombol Enter tablet.' },
    { version: '1.8.0', date: '20 Nov 2026', title: 'Driver Cetak Langsung USB OTG (WebUSB)', desc: 'Cetak struk 80mm/58mm langsung lewat kabel USB OTG dari Chrome tanpa aplikasi pihak ke-3 (RawBT).' },
    { version: '1.7.0', date: '18 Nov 2026', title: 'Antrean Konfirmasi Produk & Stiker Koala 109', desc: 'Pengajuan produk baru oleh kasir dengan konfirmasi modal Admin, edit harga cepat, serta preset label Koala 109 & GL-A46.' },
    { version: '1.6.0', date: '17 Nov 2026', title: 'Hak Akses Granular 30 Toggle & Standar UI', desc: 'Kontrol 30 toggle izin fitur per akun, proteksi harga modal, serta filter barang habis/menipis/rugi.' },
    { version: '1.5.0', date: '16 Nov 2026', title: 'Import Excel Massal & Generator Margin', desc: 'Import produk dari file Excel/CSV serta hitung harga jual/grosir/reseller otomatis.' },
    { version: '1.4.0', date: '16 Nov 2026', title: 'Harga Bertingkat & Satuan Kemasan', desc: 'Dukungan mode harga Ecer/Reseller dan satuan bertingkat (pcs, lusin, dus, dll).' },
    { version: '1.3.0', date: '15 Nov 2026', title: 'Manajemen Shift Kasir & Rekap Harian', desc: 'Pembukaan/tutup shift laci kas, pencatatan pengeluaran kas, dan laporan Z-Report harian.' },
    { version: '1.2.0', date: '15 Nov 2026', title: 'Generator Barcode Code 128 & Scanner Global', desc: 'Halaman cetak stiker barcode 1D PDF serta listener barcode scanner hardware dengan bunyi beep.' },
    { version: '1.1.0', date: '13 Nov 2026', title: 'PWA Installable, Pengaturan Printer & Backup', desc: 'Aplikasi dapat di-install ke tablet (PWA), pengaturan printer 80mm, dan backup database otomatis.' },
    { version: '1.0.0', date: 'Des 2025 – Okt 2026', title: 'Rilis Inti Laksana POS', desc: 'Modul Kasir POS, Produk, Inventaris, Laporan Penjualan, dan infrastruktur produksi Nginx/MySQL.' },
];

const SystemUpdatePage: React.FC = () => {
    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const {
        currentInfo,
        serverInfo,
        releaseHistory,
        hasUpdate,
        isChecking,
        isUpdating,
        lastCheckedAt,
        checkError,
        swStatus,
        checkForUpdates,
        applyUpdate,
        forceCleanReload,
    } = useAppUpdate();

    const displayedReleases = releaseHistory.length > 0 ? releaseHistory : FALLBACK_RELEASE_HISTORY;

    const getSwLabel = () => {
        switch (swStatus) {
            case 'waiting':
                return 'Versi Baru Siap Dipasang (Menunggu Klik Update)';
            case 'installing':
                return 'Sedang Mengunduh Paket Pembaruan di Latar Belakang...';
            case 'active':
                return 'Aktif & Terkunci per Perangkat (PWA Offline Ready)';
            case 'unregistered':
                return 'Standar Browser (Belum Terdaftar SW)';
            case 'unsupported':
                return 'Mode Standar Browser (Non-HTTPS / Tidak Mendukung SW)';
        }
    };

    return (
        <div className="flex flex-col h-full w-full bg-background-light dark:bg-background-dark font-display text-slate-900 dark:text-white">
            {/* Header */}
            <header className="flex-shrink-0 px-4 md:px-8 py-4 md:py-6 border-b border-slate-200 dark:border-[#282839] bg-white dark:bg-surface-dark transition-colors flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-center gap-3">
                    <button
                        onClick={toggleSidebar}
                        className="p-2 -ml-2 text-gray-500 dark:text-text-secondary hover:text-primary transition-colors rounded-lg hover:bg-gray-100 dark:hover:bg-white/5 shrink-0"
                        title="Buka Menu"
                    >
                        <span className="material-symbols-outlined text-[24px]">menu</span>
                    </button>
                    <div>
                        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-gray-900 dark:text-white flex items-center gap-2">
                            <span className="material-symbols-outlined text-primary text-[26px]">system_update</span>
                            Update Sistem &amp; Versi Perangkat
                        </h1>
                        <p className="text-gray-500 dark:text-text-secondary text-xs mt-0.5">
                            Kelola pembaruan aplikasi untuk perangkat ini tanpa mengganggu transaksi kasir yang sedang berjalan.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-3 ml-auto md:ml-0">
                    <ThemeToggle />
                    <UserMenu />
                </div>
            </header>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">

                    {/* Main Update Status Banner */}
                    {hasUpdate ? (
                        <div className="rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/10 via-white to-indigo-50 dark:from-primary/20 dark:via-surface-dark dark:to-[#1a1a2e] p-6 shadow-md space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex items-start gap-3.5">
                                    <div className="size-12 rounded-2xl bg-primary text-white flex items-center justify-center shadow-lg shadow-primary/30 shrink-0 animate-pulse">
                                        <span className="material-symbols-outlined text-[26px]">rocket_launch</span>
                                    </div>
                                    <div>
                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-primary text-white mb-1.5">
                                            <span>PEMBARUAN TERSEDIA</span>
                                        </div>
                                        <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 dark:text-white">
                                            Versi Baru Aplikasi Siap Dipasang!
                                        </h2>
                                        <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 mt-0.5">
                                            Server sudah diperbarui. Klik tombol di bawah jika Anda siap memperbarui tampilan &amp; fitur di perangkat ini.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Perbandingan Versi */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="p-4 rounded-xl bg-white/80 dark:bg-[#111118]/80 border border-slate-200 dark:border-[#282839]">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-[#9d9db9]">
                                        Versi Perangkat Saat Ini
                                    </span>
                                    <div className="text-base font-extrabold text-gray-900 dark:text-white mt-1 font-mono">
                                        v{currentInfo.version}
                                    </div>
                                    <div className="text-xs text-gray-500 mt-0.5 font-mono">
                                        Build: {currentInfo.buildId}
                                    </div>
                                    <div className="text-[11px] text-gray-400 mt-1">
                                        Dibuild: {formatDateTime(currentInfo.builtAt)}
                                    </div>
                                </div>

                                <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                        Versi Terbaru di Server
                                    </span>
                                    <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 mt-1 font-mono">
                                        v{serverInfo?.version || 'Terbaru'}
                                    </div>
                                    <div className="text-xs text-emerald-700/80 dark:text-emerald-400/80 mt-0.5 font-mono">
                                        Build: {serverInfo?.buildId || '-'}
                                    </div>
                                    {serverInfo?.builtAt && (
                                        <div className="text-[11px] text-emerald-700/70 dark:text-emerald-400/70 mt-1">
                                            Rilis server: {formatDateTime(serverInfo.builtAt)}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {serverInfo?.notes && (
                                <div className="p-3.5 rounded-xl bg-white/70 dark:bg-white/5 border border-slate-200/80 dark:border-white/10 text-xs">
                                    <span className="font-bold text-gray-700 dark:text-gray-200">Catatan Pembaruan Terakhir: </span>
                                    <span className="text-gray-600 dark:text-gray-300 font-mono">{serverInfo.notes}</span>
                                </div>
                            )}

                            {/* Action Buttons */}
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={applyUpdate}
                                    disabled={isUpdating}
                                    className="flex-1 sm:flex-none px-6 py-3 rounded-xl bg-primary hover:bg-primary/90 active:scale-[0.99] text-white font-extrabold text-sm shadow-lg shadow-primary/30 flex items-center justify-center gap-2 transition-all disabled:opacity-60"
                                >
                                    <span className={`material-symbols-outlined text-[20px] ${isUpdating ? 'animate-spin' : ''}`}>
                                        {isUpdating ? 'refresh' : 'download_done'}
                                    </span>
                                    <span>{isUpdating ? 'Memasang Pembaruan...' : 'Update Perangkat Ini Sekarang'}</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => checkForUpdates(true)}
                                    disabled={isChecking || isUpdating}
                                    className="px-4 py-3 rounded-xl border border-slate-200 dark:border-[#282839] bg-white dark:bg-surface-dark text-gray-700 dark:text-gray-200 font-bold text-xs sm:text-sm hover:bg-gray-50 dark:hover:bg-white/5 flex items-center gap-1.5 transition-all disabled:opacity-50"
                                >
                                    <span className={`material-symbols-outlined text-[18px] ${isChecking ? 'animate-spin' : ''}`}>
                                        sync
                                    </span>
                                    <span>Cek Ulang</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-white dark:bg-surface-dark p-6 shadow-sm space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex items-start gap-3.5">
                                    <div className="size-12 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                        <span className="material-symbols-outlined text-[28px]">verified</span>
                                    </div>
                                    <div>
                                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 mb-1">
                                            SUDAH VERSI TERBARU
                                        </span>
                                        <h2 className="text-lg font-extrabold text-gray-900 dark:text-white">
                                            Aplikasi di Perangkat Ini Sudah Up-to-Date
                                        </h2>
                                        <p className="text-xs text-gray-500 dark:text-text-secondary mt-0.5">
                                            Versi aktif: <strong className="font-mono text-gray-800 dark:text-gray-200">v{currentInfo.version}</strong> • Build <span className="font-mono">{currentInfo.buildId}</span>
                                            {currentInfo.branch && (
                                                <> • Branch <span className="font-mono">{currentInfo.branch}</span></>
                                            )}
                                        </p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => checkForUpdates(true)}
                                    disabled={isChecking || isUpdating}
                                    className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-white font-bold text-xs sm:text-sm shadow-md shadow-primary/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 shrink-0"
                                >
                                    <span className={`material-symbols-outlined text-[18px] ${isChecking ? 'animate-spin' : ''}`}>
                                        refresh
                                    </span>
                                    <span>{isChecking ? 'Memeriksa Server...' : 'Cek Pembaruan'}</span>
                                </button>
                            </div>

                            {checkError && (
                                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                                    <span className="material-symbols-outlined text-[18px]">warning</span>
                                    <span>{checkError}</span>
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-[#282839] text-xs">
                                <div>
                                    <span className="text-gray-400 block">Build Perangkat</span>
                                    <span className="font-bold font-mono text-gray-800 dark:text-gray-200">{currentInfo.buildId}</span>
                                </div>
                                <div>
                                    <span className="text-gray-400 block">Waktu Rilis Build</span>
                                    <span className="font-semibold text-gray-800 dark:text-gray-200">{formatDateTime(currentInfo.builtAt)}</span>
                                </div>
                                <div>
                                    <span className="text-gray-400 block">Terakhir Dicek</span>
                                    <span className="font-semibold text-gray-800 dark:text-gray-200">
                                        {lastCheckedAt ? formatDateTime(lastCheckedAt) : 'Baru saja'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Info Cards: Status Cache & Cara Kerja */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-[#282839] p-5 shadow-sm space-y-3">
                            <div className="flex items-center gap-2.5">
                                <div className="size-8 rounded-xl bg-slate-100 dark:bg-white/10 text-gray-700 dark:text-gray-200 flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[18px]">devices</span>
                                </div>
                                <h3 className="font-bold text-sm text-gray-900 dark:text-white">
                                    Status Penguncian Versi Perangkat
                                </h3>
                            </div>

                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111118] border border-slate-200/80 dark:border-[#282839] text-xs space-y-1.5">
                                <div className="flex justify-between gap-2">
                                    <span className="text-gray-500">Mode Kontrol Update:</span>
                                    <span className="font-bold text-right text-gray-900 dark:text-white">{getSwLabel()}</span>
                                </div>
                                {currentInfo.notes && (
                                    <div className="flex justify-between gap-2 pt-1 border-t border-slate-200/60 dark:border-white/5">
                                        <span className="text-gray-500 shrink-0">Catatan Versi Ini:</span>
                                        <span className="font-mono text-right text-gray-700 dark:text-gray-300 truncate">{currentInfo.notes}</span>
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={forceCleanReload}
                                disabled={isUpdating}
                                className="w-full py-2.5 px-3 rounded-xl border border-slate-200 dark:border-[#282839] text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                                title="Gunakan jika tampilan halaman terasa bermasalah atau cache macet"
                            >
                                <span className="material-symbols-outlined text-[16px]">cleaning_services</span>
                                <span>Bersihkan Cache &amp; Muat Ulang Paksa</span>
                            </button>
                        </div>

                        <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-[#282839] p-5 shadow-sm space-y-3">
                            <div className="flex items-center gap-2.5">
                                <div className="size-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[18px]">info</span>
                                </div>
                                <h3 className="font-bold text-sm text-gray-900 dark:text-white">
                                    Cara Kerja Sistem Update
                                </h3>
                            </div>

                            <ul className="space-y-2 text-xs text-gray-600 dark:text-gray-300">
                                <li className="flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[16px] text-emerald-500 shrink-0 mt-0.5">check_circle</span>
                                    <span>
                                        <strong>Tidak Mengganggu Transaksi:</strong> Ketika server diperbarui, tablet/PC yang sedang melayani pembeli tetap berjalan stabil pada versi lama hingga selesai.
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[16px] text-emerald-500 shrink-0 mt-0.5">check_circle</span>
                                    <span>
                                        <strong>Update Per Perangkat:</strong> Versi baru hanya aktif di tablet/PC ini setelah Anda menekan tombol <em>Update Perangkat Ini Sekarang</em>.
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[16px] text-emerald-500 shrink-0 mt-0.5">check_circle</span>
                                    <span>
                                        <strong>Data &amp; Printer Aman:</strong> Sesi login, pengaturan printer USB/80mm, dan seluruh data transaksi server tidak ikut terhapus saat update.
                                    </span>
                                </li>
                            </ul>
                        </div>
                    </div>

                    {/* Riwayat Versi / Changelog Fitur Penting */}
                    <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-[#282839] p-5 sm:p-6 shadow-sm space-y-4">
                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#282839]">
                            <div className="flex items-center gap-2.5">
                                <div className="size-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[18px]">history</span>
                                </div>
                                <div>
                                    <h3 className="font-bold text-sm sm:text-base text-gray-900 dark:text-white">
                                        Riwayat Rilis &amp; Pembaruan Penting
                                    </h3>
                                    <p className="text-[11px] text-gray-500 dark:text-text-secondary">
                                        Catatan rilis utama dari v1.0.0 hingga v{currentInfo.version}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                            {displayedReleases.map((rel) => {
                                const isActiveVer = rel.version === currentInfo.version;
                                return (
                                    <div
                                        key={rel.version}
                                        className={`p-3.5 rounded-xl border transition-colors ${
                                            isActiveVer
                                                ? 'border-primary/40 bg-primary/5 dark:bg-primary/10'
                                                : 'border-slate-100 dark:border-[#282839] bg-slate-50/60 dark:bg-[#111118]/60'
                                        }`}
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                            <div className="flex items-center gap-2">
                                                <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary dark:text-indigo-300 font-mono text-xs font-extrabold">
                                                    v{rel.version}
                                                </span>
                                                <span className="font-bold text-xs sm:text-sm text-gray-900 dark:text-white">
                                                    {rel.title}
                                                </span>
                                                {isActiveVer && (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                                        Terpasang
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-[11px] text-gray-400 font-medium">{rel.date}</span>
                                        </div>
                                        <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                                            {rel.desc}
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                </div>
            </div>
        </div>
    );
};

export default SystemUpdatePage;
