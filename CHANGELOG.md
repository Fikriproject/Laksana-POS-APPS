# Changelog Laksana POS

Seluruh perubahan rilis aplikasi dicatat otomatis menggunakan Semantic Versioning (`vMAJOR.MINOR.PATCH`).

## [1.16.0] - 2026-12-15
### Ringkasan Rilis
- feat(pos): persist active cart across navigation and auto-sync updated product prices (`252720b`)

## [1.15.0] - 2026-12-11
### Ringkasan Rilis
- Sistem Version Control & Release Tag otomatis (`VERSION`, tag Git SemVer, `version.json`, dan `releases.json` dinamis) terintegrasi dengan pipeline CI/CD GitHub Actions.
- Alur pembayaran QRIS Pending vs Cash di Kasir POS serta pemisahan sub-kas HVS & Peci pada Rekap Harian.
- Penguatan keamanan API, autentikasi JWT, RBAC, validasi checkout, dan header keamanan Nginx serta perbaikan cache update PWA/Service Worker.

## [1.14.0] - 2026-12-08
### Ringkasan Rilis
- Sistem Update Terkontrol Per Perangkat: Halaman Update Sistem & penguncian versi PWA agar transaksi tidak terganggu saat server diupdate.

## [1.13.0] - 2026-12-08
### Ringkasan Rilis
- Penyeragaman Pencarian Halaman Produk: Live search instan 1+ karakter di Halaman Produk dengan logika pencarian yang sama dengan Halaman Kasir.

## [1.12.0] - 2026-12-07
### Ringkasan Rilis
- Pengaturan Cetak 1 / 2 Lembar Struk dengan auto-cut per lembar.

## [1.11.0] - 2026-12-07
### Ringkasan Rilis
- Edit Cepat Produk & Izin Master Terpecah serta tombol edit cepat produk di layar kasir.

## [1.10.0] - 2026-12-05
### Ringkasan Rilis
- Cetak Ulang Struk Lama & Sinkronisasi WIB (GMT+7).

## [1.9.0] - 2026-12-04
### Ringkasan Rilis
- Pencarian Cerdas Multi-Kata & Tanpa Strip serta sinkronisasi kapasitas produk.

## [1.8.0] - 2026-12-03
### Ringkasan Rilis
- Driver Cetak Langsung USB OTG (WebUSB) untuk printer thermal 80mm/58mm.

## [1.7.0] - 2026-12-02
### Ringkasan Rilis
- Antrean Konfirmasi Produk & preset stiker barcode Koala 109 / GL-A46.

## [1.6.0] - 2026-12-01
### Ringkasan Rilis
- Hak Akses Granular 30 Toggle per akun & proteksi harga modal.

## [1.5.0] - 2026-11-30
### Ringkasan Rilis
- Import Excel Massal & Generator Margin Harga Jual/Grosir/Reseller otomatis.

## [1.4.0] - 2026-11-29
### Ringkasan Rilis
- Harga Bertingkat (Ecer/Grosir/Reseller) & Satuan Kemasan Bertingkat.

## [1.3.0] - 2026-11-28
### Ringkasan Rilis
- Manajemen Shift Kasir, Kas Keluar, dan Laporan Z-Report Harian.

## [1.2.0] - 2026-11-27
### Ringkasan Rilis
- Generator Barcode Code 128 PDF & Scanner Hardware Global.

## [1.1.0] - 2026-11-25
### Ringkasan Rilis
- PWA Installable, Pengaturan Printer 80mm/58mm, dan Backup Database.

## [1.0.0] - 2026-11-20
### Ringkasan Rilis
- Rilis Inti Laksana POS: Modul Kasir POS, Produk, Inventaris, Laporan Penjualan, dan infrastruktur produksi Nginx/MySQL.
