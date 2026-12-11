import React from 'react';
import { useOutletContext } from 'react-router-dom';
import { DashboardContextType } from '../layouts/DashboardLayout';
import { useAppUpdate } from '../context/UpdateContext';
import { formatDateTime } from '../utils/format';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';

const RELEASE_HISTORY = [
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
    { version: '1.0.0', date: 'Des 2025 - Okt 2026', title: 'Rilis Inti Laksana POS', desc: 'Modul Kasir POS, Produk, Inventaris, Laporan Penjualan, dan infrastruktur produksi Nginx/MySQL.' },
];

const SystemUpdatePage: React.FC = () => {
    const { toggleSidebar } = useOutletContext<DashboardContextType>();
    const {
        currentInfo,
        serverInfo,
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

    const getSwLabel = () => {
        switch (swStatus) {
            case 'waiting':
                return 'Versi Baru Siap Dipasang (Menunggu Klik Update)';
            case 'installing':
                return 'Sedang Mengunduh Paket Pembaruan di Latar Belakang…';
            case 'active':
                return 'Aktif & Terkunci per Perangkat (PWA Offline Ready)';
            case 'unregistered':
                return 'Standar Browser (Belum Terdaftar SW)';
            case 'unsupported':
                return 'Mode Standar Browser (Non-HTTPS / Tidak Mendukung SW)';
        }
    };

    return (
        <div className="flex flex-col h-full w-full bg-paper text-ink">
            <header className="flex-shrink-0 px-4 md:px-8 py-4 md:py-5 border-b border-rule bg-paper-2 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={toggleSidebar}
                        className="inline-flex items-center justify-center size-10 -ml-1 text-muted hover:text-ink transition-colors rounded-lg hover:bg-paper-3 shrink-0"
                        title="Buka Menu"
                    >
                        <span className="material-symbols-outlined text-[22px]">menu</span>
                    </button>
                    <div>
                        <h1 className="font-display text-xl sm:text-2xl font-medium text-ink flex items-center gap-2">
                            <span className="material-symbols-outlined text-primary text-[24px]">system_update</span>
                            <span>Update Sistem &amp; Versi Perangkat</span>
                        </h1>
                        <p className="text-muted text-xs mt-0.5">
                            Kelola pembaruan aplikasi untuk perangkat ini tanpa mengganggu transaksi kasir yang sedang berjalan.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-3 ml-auto md:ml-0">
                    <ThemeToggle />
                    <UserMenu />
                </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
                <div className="max-w-4xl mx-auto space-y-6">

                    {hasUpdate ? (
                        <div className="rounded-xl border border-primary/50 bg-paper-2 p-6 space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex items-start gap-3.5">
                                    <div className="size-11 rounded-xl bg-primary text-primary-ink flex items-center justify-center shrink-0">
                                        <span className="material-symbols-outlined text-[24px]">rocket_launch</span>
                                    </div>
                                    <div>
                                        <h2 className="font-display text-lg sm:text-xl font-medium text-ink">
                                            Versi Baru Aplikasi Siap Dipasang
                                        </h2>
                                        <p className="text-xs sm:text-sm text-muted mt-0.5">
                                            Server sudah diperbarui. Klik tombol di bawah jika Anda siap memperbarui tampilan &amp; fitur di perangkat ini.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="p-4 rounded-xl bg-paper-3 border border-rule">
                                    <span className="text-xs font-medium text-muted">
                                        Versi Perangkat Saat Ini
                                    </span>
                                    <div className="text-base font-medium text-ink mt-1 num">
                                        v{currentInfo.version}
                                    </div>
                                    <div className="text-xs text-muted mt-0.5 num">
                                        Build: <span className="font-mono">{currentInfo.buildId}</span>
                                    </div>
                                    <div className="text-xs text-muted mt-1 num">
                                        Dibuild: {formatDateTime(currentInfo.builtAt)}
                                    </div>
                                </div>

                                <div className="p-4 rounded-xl bg-success-bg border border-success/35">
                                    <span className="text-xs font-medium text-success-ink">
                                        Versi Terbaru di Server
                                    </span>
                                    <div className="text-base font-medium text-success-ink mt-1 num">
                                        v{serverInfo?.version || 'Terbaru'}
                                    </div>
                                    <div className="text-xs text-success-ink/80 mt-0.5 num">
                                        Build: <span className="font-mono">{serverInfo?.buildId || '-'}</span>
                                    </div>
                                    {serverInfo?.builtAt && (
                                        <div className="text-xs text-success-ink/80 mt-1 num">
                                            Rilis server: {formatDateTime(serverInfo.builtAt)}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {serverInfo?.notes && (
                                <div className="p-3.5 rounded-lg bg-paper-3 border border-rule text-xs">
                                    <span className="font-medium text-ink">Catatan Pembaruan Terakhir: </span>
                                    <span className="text-muted font-mono">{serverInfo.notes}</span>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={applyUpdate}
                                    disabled={isUpdating}
                                    className="dusk-btn-primary px-6 h-11 text-sm"
                                >
                                    <span className={`material-symbols-outlined text-[20px] ${isUpdating ? 'animate-spin' : ''}`}>
                                        {isUpdating ? 'refresh' : 'download_done'}
                                    </span>
                                    <span>{isUpdating ? 'Memasang Pembaruan…' : 'Update Perangkat Ini Sekarang'}</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => checkForUpdates(true)}
                                    disabled={isChecking || isUpdating}
                                    className="px-4 h-11 rounded-lg border border-rule bg-paper-2 text-ink font-medium text-xs sm:text-sm hover:bg-paper-3 flex items-center gap-1.5 transition-colors disabled:opacity-55"
                                >
                                    <span className={`material-symbols-outlined text-[18px] ${isChecking ? 'animate-spin' : ''}`}>
                                        sync
                                    </span>
                                    <span>Cek Ulang</span>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="rounded-xl border border-rule bg-paper-2 p-6 space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex items-start gap-3.5">
                                    <div className="size-11 rounded-xl bg-success-bg text-success-ink flex items-center justify-center shrink-0">
                                        <span className="material-symbols-outlined text-[24px]">verified</span>
                                    </div>
                                    <div>
                                        <h2 className="font-display text-lg font-medium text-ink">
                                            Aplikasi di Perangkat Ini Sudah Versi Terbaru
                                        </h2>
                                        <p className="text-xs text-muted mt-0.5 num">
                                            Versi aktif: <strong className="text-ink num">v{currentInfo.version}</strong>, Build <span className="font-mono">{currentInfo.buildId}</span>
                                        </p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => checkForUpdates(true)}
                                    disabled={isChecking || isUpdating}
                                    className="dusk-btn-primary h-10 px-4 text-xs sm:text-sm shrink-0"
                                >
                                    <span className={`material-symbols-outlined text-[18px] ${isChecking ? 'animate-spin' : ''}`}>
                                        refresh
                                    </span>
                                    <span>{isChecking ? 'Memeriksa Server…' : 'Cek Pembaruan'}</span>
                                </button>
                            </div>

                            {checkError && (
                                <div className="p-3 rounded-lg bg-apricot-bg border border-apricot/35 text-xs text-apricot-ink flex items-center gap-2">
                                    <span className="material-symbols-outlined text-[18px]">warning</span>
                                    <span>{checkError}</span>
                                </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-rule text-xs">
                                <div>
                                    <span className="text-muted block">Build Perangkat</span>
                                    <span className="font-medium font-mono text-ink">{currentInfo.buildId}</span>
                                </div>
                                <div>
                                    <span className="text-muted block">Waktu Rilis Build</span>
                                    <span className="font-medium text-ink num">{formatDateTime(currentInfo.builtAt)}</span>
                                </div>
                                <div>
                                    <span className="text-muted block">Terakhir Dicek</span>
                                    <span className="font-medium text-ink num">
                                        {lastCheckedAt ? formatDateTime(lastCheckedAt) : 'Baru saja'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="bg-paper-2 rounded-xl border border-rule p-5 space-y-3">
                            <div className="flex items-center gap-2.5">
                                <span className="material-symbols-outlined text-[20px] text-ink-2">devices</span>
                                <h3 className="font-display font-medium text-base text-ink">
                                    Status Penguncian Versi Perangkat
                                </h3>
                            </div>

                            <div className="p-3.5 rounded-lg bg-paper-3 border border-rule text-xs space-y-2">
                                <div className="flex justify-between gap-2">
                                    <span className="text-muted">Mode Kontrol Update</span>
                                    <span className="font-medium text-right text-ink">{getSwLabel()}</span>
                                </div>
                                {currentInfo.notes && (
                                    <div className="flex justify-between gap-2 pt-2 border-t border-rule">
                                        <span className="text-muted shrink-0">Catatan Versi Ini</span>
                                        <span className="font-mono text-right text-ink-2 truncate">{currentInfo.notes}</span>
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={forceCleanReload}
                                disabled={isUpdating}
                                className="w-full h-10 px-3 rounded-lg border border-rule text-xs font-medium text-ink-2 hover:bg-paper-3 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-55"
                                title="Gunakan jika tampilan halaman terasa bermasalah atau cache macet"
                            >
                                <span className="material-symbols-outlined text-[16px]">cleaning_services</span>
                                <span>Bersihkan Cache &amp; Muat Ulang Paksa</span>
                            </button>
                        </div>

                        <div className="bg-paper-2 rounded-xl border border-rule p-5 space-y-3">
                            <div className="flex items-center gap-2.5">
                                <span className="material-symbols-outlined text-[20px] text-primary">info</span>
                                <h3 className="font-display font-medium text-base text-ink">
                                    Cara Kerja Sistem Update
                                </h3>
                            </div>

                            <ul className="space-y-2 text-xs text-ink-2">
                                <li className="flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[16px] text-success shrink-0 mt-0.5">check_circle</span>
                                    <span>
                                        <strong>Tidak Mengganggu Transaksi:</strong> Ketika server diperbarui, tablet atau PC yang sedang melayani pembeli tetap berjalan stabil pada versi lama hingga selesai.
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[16px] text-success shrink-0 mt-0.5">check_circle</span>
                                    <span>
                                        <strong>Update Per Perangkat:</strong> Versi baru hanya aktif di tablet atau PC ini setelah Anda menekan tombol <em>Update Perangkat Ini Sekarang</em>.
                                    </span>
                                </li>
                                <li className="flex items-start gap-2">
                                    <span className="material-symbols-outlined text-[16px] text-success shrink-0 mt-0.5">check_circle</span>
                                    <span>
                                        <strong>Data &amp; Printer Aman:</strong> Sesi login, pengaturan printer USB/80mm, dan seluruh data transaksi server tidak ikut terhapus saat update.
                                    </span>
                                </li>
                            </ul>
                        </div>
                    </div>

                    <div className="bg-paper-2 rounded-xl border border-rule p-5 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-rule">
                            <div className="flex items-center gap-2.5">
                                <span className="material-symbols-outlined text-[20px] text-primary">history</span>
                                <div>
                                    <h3 className="font-display font-medium text-base text-ink">
                                        Riwayat Rilis &amp; Pembaruan Penting
                                    </h3>
                                    <p className="text-xs text-muted num">
                                        Catatan rilis utama dari v1.0.0 hingga v{currentInfo.version}
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
                            {RELEASE_HISTORY.map((rel) => {
                                const isActiveVer = rel.version === currentInfo.version;
                                return (
                                    <div
                                        key={rel.version}
                                        className={`p-3.5 rounded-xl border transition-colors ${
                                            isActiveVer
                                                ? 'border-primary/45 bg-primary-soft/50'
                                                : 'border-rule bg-paper-3/60'
                                        }`}
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                            <div className="flex items-center gap-2">
                                                <span className="px-2 py-0.5 rounded-md bg-primary-soft text-primary num text-xs font-medium">
                                                    v{rel.version}
                                                </span>
                                                <span className="font-medium text-xs sm:text-sm text-ink">
                                                    {rel.title}
                                                </span>
                                                {isActiveVer && (
                                                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-success-bg text-success-ink">
                                                        Terpasang
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-xs text-muted font-medium num">{rel.date}</span>
                                        </div>
                                        <p className="text-xs text-ink-2 leading-relaxed">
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
