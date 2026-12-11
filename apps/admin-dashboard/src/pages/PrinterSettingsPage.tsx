import React, { useState, useEffect } from 'react';
import { useOutletContext } from 'react-router-dom';
import { DashboardContextType } from '../layouts/DashboardLayout';
import toast from 'react-hot-toast';
import PrintableTestReceipt, { PrinterConfig } from '../components/PrintableTestReceipt';
import api from '../services/api';
import ThemeToggle from '../components/ThemeToggle';
import UserMenu from '../components/UserMenu';
import {
    isWebUsbSupported,
    getPairedUsbDevice,
    requestUsbPrinter,
    connectUsbPrinter,
    disconnectUsbPrinter,
    printTestReceiptUsb,
    WebUSBDevice
} from '../utils/webUsbPrinter';

const DEFAULT_CONFIG: PrinterConfig = {
    name: 'Printer Kasir Thermal (POS-80 USB)',
    connectionType: 'usb',
    ipAddress: '192.168.1.200',
    port: 9100,
    paperWidth: '80mm',
    receiptCopies: 1,
    autoCut: true,
    openCashDrawer: true,
    storeName: 'Kasir Laksana',
    storeAddress: 'Kramat Dukupuntang',
    storePhone: '+62 851-8316-7100',
    receiptFooter: 'Terima kasih atas kunjungan Anda'
};

const PrinterSettingsPage: React.FC = () => {
    const { toggleSidebar } = useOutletContext<DashboardContextType>();

    const [config, setConfig] = useState<PrinterConfig>(() => {
        try {
            const saved = localStorage.getItem('pos_printer_settings');
            if (saved) {
                return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
            }
        } catch (e) {
            console.error('Failed to parse printer settings from localStorage', e);
        }
        return DEFAULT_CONFIG;
    });

    const [isTestingSocket, setIsTestingSocket] = useState(false);
    const [socketStatus, setSocketStatus] = useState<'idle' | 'success' | 'failed'>('idle');
    const [usbDevice, setUsbDevice] = useState<WebUSBDevice | null>(null);
    const [isConnectingUsb, setIsConnectingUsb] = useState(false);

    // Cek apakah ada printer USB yang sebelumnya sudah pernah diberi izin
    useEffect(() => {
        if (isWebUsbSupported()) {
            getPairedUsbDevice().then((dev) => {
                if (dev) {
                    setUsbDevice(dev);
                }
            });
        }
    }, []);

    // Sambungkan printer USB via browser prompt
    const handleConnectUsb = async () => {
        if (!isWebUsbSupported()) {
            toast.error('Browser ini tidak mendukung WebUSB. Silakan gunakan Google Chrome pada Android/PC.');
            return;
        }
        setIsConnectingUsb(true);
        try {
            const dev = await requestUsbPrinter();
            await connectUsbPrinter(dev);
            setUsbDevice(dev);
            const updated = {
                ...config,
                connectionType: 'usb' as const,
                name: dev.productName || 'POS80 Printer USB'
            };
            setConfig(updated);
            localStorage.setItem('pos_printer_settings', JSON.stringify(updated));
            toast.success(`Berhasil terhubung ke ${dev.productName || 'Thermal Printer USB'}!`, { duration: 4000 });
        } catch (err: any) {
            if (err.name !== 'NotFoundError') {
                toast.error(err.message || 'Gagal menyambungkan printer USB', { duration: 6000 });
            }
        } finally {
            setIsConnectingUsb(false);
        }
    };

    // Putuskan koneksi printer USB
    const handleDisconnectUsb = async () => {
        await disconnectUsbPrinter();
        setUsbDevice(null);
        toast.success('Koneksi printer USB diputuskan.');
    };

    // Save to localStorage
    const handleSave = () => {
        try {
            localStorage.setItem('pos_printer_settings', JSON.stringify(config));
            toast.success('Pengaturan printer berhasil disimpan!', {
                duration: 3000
            });
        } catch (e) {
            toast.error('Gagal menyimpan pengaturan.');
        }
    };

    // Reset to default settings
    const handleReset = () => {
        if (window.confirm('Kembalikan konfigurasi printer ke pengaturan bawaan (Kertas 80mm, USB OTG)?')) {
            setConfig(DEFAULT_CONFIG);
            localStorage.setItem('pos_printer_settings', JSON.stringify(DEFAULT_CONFIG));
            toast.success('Pengaturan printer dikembalikan ke default.');
        }
    };

    // Test print via USB OTG langsung atau browser dialog
    const handleTestPrint = async () => {
        // Simpan dulu setting aktif
        localStorage.setItem('pos_printer_settings', JSON.stringify(config));

        if (config.connectionType === 'usb') {
            if (!isWebUsbSupported()) {
                toast.error('Browser ini tidak mendukung WebUSB. Mengalihkan ke jendela cetak sistem…');
                setTimeout(() => window.print(), 300);
                return;
            }

            toast.loading('Mencetak struk uji coba via USB OTG…', { id: 'test-print' });
            try {
                await printTestReceiptUsb(config);
                toast.success('Struk uji coba berhasil dicetak via kabel USB OTG!', { id: 'test-print' });
            } catch (err: any) {
                console.error(err);
                toast.error(
                    `${err.message || 'Printer USB belum terhubung'}. Pastikan kabel OTG tercolok lalu klik tombol Sambungkan Printer USB.`,
                    { id: 'test-print', duration: 5000 }
                );
            }
        } else {
            toast.loading('Menyiapkan struk uji coba…', { id: 'test-print', duration: 1500 });
            setTimeout(() => {
                window.print();
                toast.success('Perintah cetak uji coba terkirim!', { id: 'test-print' });
            }, 300);
        }
    };

    // Test connection direct socket ke backend jika server lokal
    const handleTestSocket = async () => {
        setIsTestingSocket(true);
        setSocketStatus('idle');
        try {
            const res = await api.post('/printer/test-connection', {
                ip: config.ipAddress,
                port: config.port
            });
            if (res.data?.success) {
                setSocketStatus('success');
                toast.success(res.data.message || `Berhasil terhubung ke ${config.ipAddress}:${config.port}!`);
            } else {
                setSocketStatus('failed');
                toast.error(res.data?.message || `Gagal terhubung ke printer ${config.ipAddress}:${config.port}`);
            }
        } catch (err: any) {
            setSocketStatus('failed');
            // Jika backend offline atau cloud tidak bisa jangkau IP lokal, beri tahu dengan ramah
            toast(
                `Catatan: Direct socket backend tidak dapat menjangkau ${config.ipAddress} jika server berada di cloud. Cetak dari tablet tetap berjalan via driver sistem POS-80.`,
                { duration: 5000 }
            );
        } finally {
            setIsTestingSocket(false);
        }
    };

    return (
        <div className="flex flex-col h-full w-full bg-paper font-sans text-ink print:hidden">
            {/* Header */}
            <header className="flex-shrink-0 px-4 md:px-8 py-4 md:py-5 border-b border-rule bg-paper-2 transition-colors flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-center gap-3">
                    <button
                        onClick={toggleSidebar}
                        className="p-2 -ml-2 text-muted hover:text-primary transition-colors rounded-lg hover:bg-paper-3 shrink-0"
                        title="Buka Menu"
                    >
                        <span className="material-symbols-outlined text-[24px]">menu</span>
                    </button>
                    <div>
                        <h1 className="font-display text-xl sm:text-2xl font-medium tracking-tight text-ink flex items-center gap-2">
                            <span className="material-symbols-outlined text-primary text-[24px]">print</span>
                            Pengaturan Printer
                        </h1>
                        <p className="text-muted text-xs mt-0.5">
                            Konfigurasi printer thermal LAN, WiFi, dan Bluetooth untuk mencetak nota dari tablet, HP, dan PC.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-3 ml-auto md:ml-0">
                    <ThemeToggle />
                    <UserMenu />
                </div>
            </header>

            {/* Content Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
                <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">

                    {/* Left Column: Form Pengaturan */}
                    <div className="lg:col-span-7 flex flex-col gap-6">
                        {/* Card 1: Konfigurasi Jaringan & Perangkat */}
                        <div className="dusk-surface p-5 sm:p-6 space-y-5">
                            <div className="flex items-center justify-between pb-3 border-b border-rule">
                                <div className="flex items-center gap-2.5">
                                    <div className="size-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                                        <span className="material-symbols-outlined text-[20px]">router</span>
                                    </div>
                                    <div>
                                        <h2 className="font-display font-medium text-base text-ink">Koneksi & Perangkat Printer</h2>
                                        <p className="text-xs text-muted">Pilih tipe koneksi dan alamat IP printer</p>
                                    </div>
                                </div>
                                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-success-bg text-success-ink border border-rule">
                                    Aktif
                                </span>
                            </div>

                            {/* Nama Printer */}
                            <div className="space-y-1.5">
                                <label className="text-xs sm:text-sm font-semibold text-ink-2">
                                    Nama Printer / Device Label
                                </label>
                                <input
                                    type="text"
                                    value={config.name}
                                    onChange={(e) => setConfig({ ...config, name: e.target.value })}
                                    placeholder="Contoh: Printer Kasir Utama (POS-80)"
                                    className="dusk-input"
                                />
                            </div>

                            {/* Jenis Koneksi / Interface */}
                            <div className="space-y-1.5">
                                <label className="text-xs sm:text-sm font-semibold text-ink-2">
                                    Jenis Koneksi / Interface
                                </label>
                                <select
                                    value={config.connectionType}
                                    onChange={(e) => {
                                        const newType = e.target.value as any;
                                        const updated = { ...config, connectionType: newType };
                                        setConfig(updated);
                                        localStorage.setItem('pos_printer_settings', JSON.stringify(updated));
                                    }}
                                    className="dusk-input"
                                >
                                    <option value="usb">Kabel USB OTG Direct (Rekomendasi Utama, Cepat & Bebas Kuota)</option>
                                    <option value="tcp">LAN, WiFi, Ethernet, atau TCP/IP (Jaringan Lokal Toko)</option>
                                    <option value="bluetooth">Bluetooth Thermal Printer</option>
                                    <option value="system">Driver Sistem / Dialog Cetak Standar (window.print)</option>
                                </select>
                            </div>

                            {/* Section Khusus USB OTG */}
                            {config.connectionType === 'usb' && (
                                <div className="p-4 rounded-xl border border-rule bg-paper space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span className="material-symbols-outlined text-primary text-[22px]">
                                                usb
                                            </span>
                                            <div>
                                                <h3 className="text-xs sm:text-sm font-semibold text-ink">
                                                    Status Koneksi USB OTG
                                                </h3>
                                                <p className="text-[11px] text-muted">
                                                    Direct WebUSB, Tanpa RawBT & Instan
                                                </p>
                                            </div>
                                        </div>
                                        <span
                                            className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full border border-rule ${
                                                usbDevice
                                                    ? 'bg-success-bg text-success-ink'
                                                    : 'bg-apricot-bg text-apricot-ink'
                                            }`}
                                        >
                                            <span className={`size-1.5 rounded-full ${usbDevice ? 'bg-success' : 'bg-apricot'}`} aria-hidden="true" />
                                            {usbDevice ? 'Terhubung' : 'Belum Terhubung'}
                                        </span>
                                    </div>

                                    {usbDevice ? (
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-paper-2 rounded-xl border border-rule">
                                            <div className="text-xs">
                                                <div className="font-semibold text-ink flex items-center gap-1.5">
                                                    <span className="material-symbols-outlined text-[16px] text-primary">print</span>
                                                    {usbDevice.productName || config.name || 'Thermal Printer USB'}
                                                </div>
                                                <div className="text-[11px] text-muted tabular-nums">
                                                    Vendor ID: 0x{usbDevice.vendorId.toString(16)} | Product ID: 0x{usbDevice.productId.toString(16)}
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    type="button"
                                                    onClick={handleConnectUsb}
                                                    disabled={isConnectingUsb}
                                                    className="dusk-btn-primary px-3 py-1.5 min-h-0 text-xs"
                                                >
                                                    Ganti Printer
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={handleDisconnectUsb}
                                                    className="px-3 py-1.5 rounded-lg border border-rule bg-danger-bg text-danger-ink hover:bg-paper-3 text-xs font-semibold transition-colors"
                                                >
                                                    Putuskan
                                                </button>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-2.5">
                                            <button
                                                type="button"
                                                onClick={handleConnectUsb}
                                                disabled={isConnectingUsb}
                                                className="dusk-btn-primary w-full py-2.5 px-4 text-xs sm:text-sm"
                                            >
                                                {isConnectingUsb ? (
                                                    <>
                                                        <span className="material-symbols-outlined text-[18px] animate-spin motion-reduce:animate-none">refresh</span>
                                                        <span>Menghubungkan ke USB…</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <span className="material-symbols-outlined text-[18px]">cable</span>
                                                        <span>Pilih & Sambungkan Printer USB OTG</span>
                                                    </>
                                                )}
                                            </button>
                                            <p className="text-[11px] text-muted leading-relaxed">
                                                <strong>Petunjuk:</strong> Tancapkan kabel USB printer ke tablet/HP lewat adapter OTG. Klik tombol di atas, lalu pada jendela pop-up Chrome, pilih printer Anda dan klik <em>Sambungkan (Connect)</em>.
                                            </p>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* IP Address & Port */}
                            {config.connectionType === 'tcp' && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div className="sm:col-span-2 space-y-1.5">
                                        <label className="text-xs sm:text-sm font-semibold text-ink-2">
                                            Alamat IP (IP Address)
                                        </label>
                                        <div className="relative">
                                            <input
                                                type="text"
                                                value={config.ipAddress}
                                                onChange={(e) => setConfig({ ...config, ipAddress: e.target.value.trim() })}
                                                placeholder="192.168.1.200"
                                                className="dusk-input pl-9 font-semibold tabular-nums"
                                            />
                                            <span className="material-symbols-outlined absolute left-3 top-2.5 text-muted text-[18px]">
                                                lan
                                            </span>
                                        </div>
                                        <p className="text-[11px] text-muted">
                                            IP static printer thermal di jaringan lokal toko Anda.
                                        </p>
                                    </div>

                                    <div className="space-y-1.5">
                                        <label className="text-xs sm:text-sm font-semibold text-ink-2">
                                            Port (Default: 9100)
                                        </label>
                                        <input
                                            type="number"
                                            value={config.port}
                                            onChange={(e) => setConfig({ ...config, port: parseInt(e.target.value) || 9100 })}
                                            placeholder="9100"
                                            className="dusk-input font-semibold tabular-nums"
                                        />
                                        <p className="text-[11px] text-muted">
                                            Standard RAW port
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* Ukuran Kertas */}
                            <div className="space-y-2">
                                <label className="text-xs sm:text-sm font-semibold text-ink-2">
                                    Ukuran Kertas (Paper Width)
                                </label>
                                <div className="grid grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setConfig({ ...config, paperWidth: '80mm' })}
                                        className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-colors ${
                                            config.paperWidth === '80mm'
                                                ? 'border-primary bg-primary-soft text-primary font-semibold'
                                                : 'border-rule hover:bg-paper-3 text-ink-2'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <span className="material-symbols-outlined text-[20px]">receipt_long</span>
                                            <div>
                                                <div className="text-sm font-semibold">80mm (Standar POS-80)</div>
                                                <div className="text-[11px] text-muted">Lebar, jelas, pas untuk driver POS-80</div>
                                            </div>
                                        </div>
                                        {config.paperWidth === '80mm' && (
                                            <span className="material-symbols-outlined text-primary text-[20px]">check_circle</span>
                                        )}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => setConfig({ ...config, paperWidth: '58mm' })}
                                        className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-colors ${
                                            config.paperWidth === '58mm'
                                                ? 'border-primary bg-primary-soft text-primary font-semibold'
                                                : 'border-rule hover:bg-paper-3 text-ink-2'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <span className="material-symbols-outlined text-[20px]">receipt</span>
                                            <div>
                                                <div className="text-sm font-semibold">58mm (Ringkas / Mini)</div>
                                                <div className="text-[11px] text-muted">Format sempit untuk printer mobile</div>
                                            </div>
                                        </div>
                                        {config.paperWidth === '58mm' && (
                                            <span className="material-symbols-outlined text-primary text-[20px]">check_circle</span>
                                        )}
                                    </button>
                                </div>
                            </div>

                            {/* Jumlah Lembar Cetak Struk */}
                            <div className="space-y-2">
                                <label className="text-xs sm:text-sm font-semibold text-ink-2">
                                    Jumlah Lembar Cetak Struk (Copies)
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const updated = { ...config, receiptCopies: 1 as const };
                                            setConfig(updated);
                                            localStorage.setItem('pos_printer_settings', JSON.stringify(updated));
                                        }}
                                        className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-colors ${
                                            (config.receiptCopies ?? 1) === 1
                                                ? 'border-primary bg-primary-soft text-primary font-semibold'
                                                : 'border-rule hover:bg-paper-3 text-ink-2'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <span className="material-symbols-outlined text-[20px]">receipt</span>
                                            <div>
                                                <div className="text-sm font-semibold">1 Lembar (Pelanggan)</div>
                                                <div className="text-[11px] text-muted">Hanya mencetak 1 lembar untuk pelanggan</div>
                                            </div>
                                        </div>
                                        {(config.receiptCopies ?? 1) === 1 && (
                                            <span className="material-symbols-outlined text-primary text-[20px]">check_circle</span>
                                        )}
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            const updated = { ...config, receiptCopies: 2 as const };
                                            setConfig(updated);
                                            localStorage.setItem('pos_printer_settings', JSON.stringify(updated));
                                        }}
                                        className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-colors ${
                                            config.receiptCopies === 2
                                                ? 'border-primary bg-primary-soft text-primary font-semibold'
                                                : 'border-rule hover:bg-paper-3 text-ink-2'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <span className="material-symbols-outlined text-[20px]">content_copy</span>
                                            <div>
                                                <div className="text-sm font-semibold">2 Lembar (Toko & Pelanggan)</div>
                                                <div className="text-[11px] text-muted">Cetak 2 lembar & auto-cut setiap 1 lembar</div>
                                            </div>
                                        </div>
                                        {config.receiptCopies === 2 && (
                                            <span className="material-symbols-outlined text-primary text-[20px]">check_circle</span>
                                        )}
                                    </button>
                                </div>
                                {config.receiptCopies === 2 && (
                                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary-soft border border-rule text-[11px] text-ink-2">
                                        <span className="material-symbols-outlined text-[16px] text-primary shrink-0">content_cut</span>
                                        <span>
                                            Printer akan mencetak <strong>2 lembar terpisah</strong> (Arsip Toko &amp; Untuk Pelanggan) dan otomatis melakukan <strong>auto-cut setiap 1 lembar</strong>.
                                        </span>
                                    </div>
                                )}
                            </div>

                            {/* Fitur Hardware: Auto Cut & Cash Drawer */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                                <label className="flex items-center gap-3 p-3 rounded-xl border border-rule cursor-pointer hover:bg-paper-3 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={config.autoCut}
                                        onChange={(e) => setConfig({ ...config, autoCut: e.target.checked })}
                                        className="size-4 rounded text-primary focus:ring-primary bg-paper"
                                    />
                                    <div>
                                        <div className="text-xs sm:text-sm font-semibold text-ink">Auto-Cut Paper</div>
                                        <div className="text-[11px] text-muted">Potong kertas otomatis setelah struk selesai</div>
                                    </div>
                                </label>

                                <label className="flex items-center gap-3 p-3 rounded-xl border border-rule cursor-pointer hover:bg-paper-3 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={config.openCashDrawer}
                                        onChange={(e) => setConfig({ ...config, openCashDrawer: e.target.checked })}
                                        className="size-4 rounded text-primary focus:ring-primary bg-paper"
                                    />
                                    <div>
                                        <div className="text-xs sm:text-sm font-semibold text-ink">Buka Laci Uang (RJ11)</div>
                                        <div className="text-[11px] text-muted">Kirim sinyal buka cash drawer saat mencetak</div>
                                    </div>
                                </label>
                            </div>
                        </div>

                        {/* Card 2: Header & Footer Struk */}
                        <div className="dusk-surface p-5 sm:p-6 space-y-4">
                            <div className="flex items-center gap-2.5 pb-3 border-b border-rule">
                                <div className="size-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
                                    <span className="material-symbols-outlined text-[20px]">badge</span>
                                </div>
                                <div>
                                    <h2 className="font-display font-medium text-base text-ink">Informasi Struk / Nota</h2>
                                    <p className="text-xs text-muted">Identitas toko yang tercetak di atas dan bawah nota</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <label className="text-xs sm:text-sm font-semibold text-ink-2">Nama Toko</label>
                                    <input
                                        type="text"
                                        value={config.storeName}
                                        onChange={(e) => setConfig({ ...config, storeName: e.target.value })}
                                        className="dusk-input font-semibold"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs sm:text-sm font-semibold text-ink-2">No. Telepon Toko</label>
                                    <input
                                        type="text"
                                        value={config.storePhone}
                                        onChange={(e) => setConfig({ ...config, storePhone: e.target.value })}
                                        className="dusk-input tabular-nums"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs sm:text-sm font-semibold text-ink-2">Alamat Toko</label>
                                <input
                                    type="text"
                                    value={config.storeAddress}
                                    onChange={(e) => setConfig({ ...config, storeAddress: e.target.value })}
                                    className="dusk-input"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-xs sm:text-sm font-semibold text-ink-2">Pesan Penutup Struk (Footer)</label>
                                <textarea
                                    rows={2}
                                    value={config.receiptFooter}
                                    onChange={(e) => setConfig({ ...config, receiptFooter: e.target.value })}
                                    className="dusk-input resize-none"
                                />
                            </div>
                        </div>

                        {/* Action Buttons: Simpan & Reset */}
                        <div className="flex items-center gap-3 pt-2">
                            <button
                                type="button"
                                onClick={handleSave}
                                className="dusk-btn-primary flex-1 h-12 text-sm sm:text-base"
                            >
                                <span className="material-symbols-outlined text-[20px]">save</span>
                                <span>Simpan Pengaturan</span>
                            </button>
                            <button
                                type="button"
                                onClick={handleReset}
                                className="h-12 px-5 border border-rule bg-paper-2 text-ink font-semibold rounded-xl hover:bg-paper-3 transition-colors text-sm"
                                title="Kembalikan ke default"
                            >
                                Reset
                            </button>
                        </div>
                    </div>

                    {/* Right Column: Live Struk Preview & Testing */}
                    <div className="lg:col-span-5 flex flex-col gap-6">

                        {/* Verification / Test Print Card */}
                        <div className="dusk-surface p-5 sm:p-6 space-y-4">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <span className="material-symbols-outlined text-primary text-[24px]">verified</span>
                                    <h3 className="font-display font-medium text-base text-ink">Uji Coba Cetak (Test Print)</h3>
                                </div>
                            </div>

                            <p className="text-xs text-muted leading-relaxed">
                                {config.connectionType === 'usb' ? (
                                    <>
                                        Pastikan kabel USB printer tercolok ke tablet/HP via OTG. Klik tombol di bawah untuk mencetak struk uji coba langsung ke printer:
                                    </>
                                ) : (
                                    <>
                                        Pastikan tablet/HP Anda sudah terhubung ke WiFi toko atau driver printer aktif. Klik tombol di bawah untuk mencetak struk uji coba:
                                    </>
                                )}
                            </p>

                            {/* Tombol Test Print Utama */}
                            <button
                                type="button"
                                onClick={handleTestPrint}
                                className="w-full h-12 bg-success hover:opacity-90 text-primary-ink font-semibold text-sm sm:text-base rounded-xl transition-opacity flex items-center justify-center gap-2.5"
                            >
                                <span className="material-symbols-outlined text-[20px]">print</span>
                                <span>
                                    {config.connectionType === 'usb'
                                        ? 'Test Print USB OTG (Direct ESC/POS)'
                                        : 'Test Print / Cetak Uji Coba'}
                                </span>
                            </button>

                            {/* Opsi Ping / Socket Test */}
                            {config.connectionType === 'tcp' ? (
                                <div className="pt-2 border-t border-rule flex items-center justify-between text-xs">
                                    <span className="text-muted">
                                        Target Socket: <code className="font-bold text-ink tabular-nums">{config.ipAddress}:{config.port}</code>
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleTestSocket}
                                        disabled={isTestingSocket}
                                        className="text-primary hover:underline font-semibold flex items-center gap-1 disabled:opacity-50"
                                    >
                                        {isTestingSocket ? (
                                            <>
                                                <span className="material-symbols-outlined text-[14px] animate-spin motion-reduce:animate-none">refresh</span>
                                                <span>Mengecek…</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="material-symbols-outlined text-[14px]">sensors</span>
                                                <span>Tes Sambungan</span>
                                            </>
                                        )}
                                    </button>
                                </div>
                            ) : config.connectionType === 'usb' ? (
                                <div className="pt-2 border-t border-rule flex items-center justify-between text-xs text-success-ink font-medium">
                                    <span className="flex items-center gap-1">
                                        <span className="material-symbols-outlined text-[16px]">verified</span>
                                        Direct WebUSB OTG Aktif
                                    </span>
                                    <span className="text-muted">100% Bebas Kuota & Cepat</span>
                                </div>
                            ) : null}
                        </div>

                        {/* Struk Thermal Mockup / Live Preview */}
                        <div className="dusk-surface p-5 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="font-display font-medium text-sm text-ink flex items-center gap-1.5">
                                    <span className="material-symbols-outlined text-[18px] text-muted">preview</span>
                                    Preview Tampilan Nota ({config.paperWidth})
                                </h3>
                                <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] tabular-nums bg-primary-soft text-primary px-2 py-0.5 rounded font-semibold">
                                        {config.receiptCopies === 2 ? '2 Lembar (Auto-Cut/Lembar)' : '1 Lembar'}
                                    </span>
                                    <span className="text-[11px] tabular-nums bg-paper-3 text-ink-2 px-2 py-0.5 rounded font-semibold">
                                        {config.paperWidth === '80mm' ? 'Lebar 80mm / 48 char' : 'Lebar 58mm / 32 char'}
                                    </span>
                                </div>
                            </div>

                            {/* Kertas Struk Simulasi */}
                            <div className="bg-paper border-2 border-dashed border-rule rounded-xl p-4 tabular-nums text-[11px] text-ink space-y-2 select-none max-w-[340px] mx-auto">
                                <div className="text-center">
                                    <div className="font-bold text-sm">{config.storeName || 'Kasir Laksana'}</div>
                                    <div className="text-[11px] text-muted">{config.storeAddress || 'Alamat Toko'}</div>
                                    <div className="text-[11px] text-muted tabular-nums">Telp: {config.storePhone || '-'}</div>
                                    {config.receiptCopies === 2 && (
                                        <div className="text-[11px] font-semibold text-primary mt-0.5">
                                            [ Arsip Toko / Untuk Pelanggan ]
                                        </div>
                                    )}
                                </div>
                                <div className="border-b border-dashed border-rule my-1"></div>
                                <div className="text-[11px] flex justify-between tabular-nums">
                                    <span>Tgl: {new Date().toLocaleDateString('id-ID')}</span>
                                    <span>Kasir: Kasir 1</span>
                                </div>
                                <div className="border-b border-dashed border-rule my-1"></div>
                                <div className="space-y-1">
                                    <div>
                                        <div className="font-semibold">Buku Catatan A5</div>
                                        <div className="flex justify-between text-muted tabular-nums">
                                            <span>2 x Rp 15.000</span>
                                            <span>Rp 30.000</span>
                                        </div>
                                    </div>
                                    <div>
                                        <div className="font-semibold">Pulpen Gel 0.5mm</div>
                                        <div className="flex justify-between text-muted tabular-nums">
                                            <span>1 x Rp 5.000</span>
                                            <span>Rp 5.000</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="border-b border-dashed border-rule my-1"></div>
                                <div className="space-y-0.5 tabular-nums">
                                    <div className="flex justify-between font-bold text-xs">
                                        <span>Total</span>
                                        <span>Rp 35.000</span>
                                    </div>
                                    <div className="flex justify-between text-[11px]">
                                        <span>Tunai</span>
                                        <span>Rp 50.000</span>
                                    </div>
                                    <div className="flex justify-between text-[11px]">
                                        <span>Kembali</span>
                                        <span>Rp 15.000</span>
                                    </div>
                                </div>
                                <div className="border-b border-dashed border-rule my-2"></div>
                                <div className="text-center text-[11px] text-muted">
                                    <div>{config.receiptFooter || 'Terima kasih atas kunjungan Anda'}</div>
                                </div>
                            </div>
                        </div>

                        {/* Petunjuk Koneksi Singkat */}
                        <div className="dusk-well p-4 text-xs space-y-2 text-ink-2">
                            <h4 className="font-semibold text-ink flex items-center gap-1.5">
                                <span className="material-symbols-outlined text-[16px] text-apricot-ink">lightbulb</span>
                                Tips Cetak Praktis & Bebas Biaya:
                            </h4>
                            <ul className="list-disc pl-4 space-y-1.5">
                                <li>
                                    <strong>Koneksi Kabel USB OTG (Paling Direkomendasikan):</strong> Sambungkan kabel USB printer ke tablet/HP lewat adapter OTG. Klik tombol <em>“Pilih & Sambungkan Printer USB OTG”</em> di atas dan klik Sambungkan pada Chrome. Struk akan langsung keluar seketika tanpa perlu aplikasi RawBT lagi (100% Bebas Kuota & Gratis).
                                </li>
                                <li>
                                    <strong>Cetak dari PC / Laptop:</strong> Jika kasir menggunakan PC Windows, cukup gunakan driver bawaan printer POS-80 untuk cetak langsung tanpa batas.
                                </li>
                                <li>
                                    <strong>Koneksi Jaringan WiFi / LAN:</strong> Pastikan tablet dan printer berada dalam satu router yang sama (<code className="font-bold">192.168.1.xxx</code>).
                                </li>
                            </ul>
                        </div>

                    </div>
                </div>
            </div>

            {/* Hidden Component Khusus Test Print (Hanya Muncul Saat window.print) */}
            <PrintableTestReceipt config={config} />
        </div>
    );
};

export default PrinterSettingsPage;

