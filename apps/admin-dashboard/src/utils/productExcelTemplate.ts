import * as XLSX from 'xlsx';

export const PRODUCT_TEMPLATE_HEADERS = [
    'Kode / SKU',
    'Nama Barang',
    'Kategori',
    'Satuan',
    'Stok',
    'Harga Beli',
    'Harga Jual',
    'Harga Grosir',
    'Min Qty Grosir',
    'Harga Reseller',
] as const;

export const isGuideSheetName = (sheetName: string): boolean => {
    const clean = sheetName.trim().toLowerCase();
    return (
        clean.startsWith('panduan') ||
        clean.startsWith('petunjuk') ||
        clean.startsWith('instruksi') ||
        clean === 'guide' ||
        clean === 'readme'
    );
};

export const buildProductImportTemplateWorkbook = (): XLSX.WorkBook => {
    const wb = XLSX.utils.book_new();

    const productSheetRows: Array<Array<string | number>> = [
        [...PRODUCT_TEMPLATE_HEADERS],
        ['ATK-001', 'Pulpen Gel Hitam 0.5mm', 'ATK', 'pcs', 120, 2000, 3500, 2800, 12, 2500],
        ['KRT-001', 'Kertas HVS A4 75gsm', 'Kertas', 'rim', 40, 42000, 52000, 48000, 5, 46000],
        ['8991234560012', 'Buku Tulis 38 Lembar (Pack 10)', 'ATK', 'pack', 25, 28000, 36000, '', 6, ''],
    ];

    const wsProducts = XLSX.utils.aoa_to_sheet(productSheetRows);
    wsProducts['!cols'] = [
        { wch: 18 }, // Kode / SKU
        { wch: 36 }, // Nama Barang
        { wch: 16 }, // Kategori
        { wch: 10 }, // Satuan
        { wch: 10 }, // Stok
        { wch: 14 }, // Harga Beli
        { wch: 14 }, // Harga Jual
        { wch: 14 }, // Harga Grosir
        { wch: 15 }, // Min Qty Grosir
        { wch: 15 }, // Harga Reseller
    ];

    const guideRows: Array<Array<string>> = [
        ['PANDUAN PENGISIAN TEMPLATE IMPORT PRODUK KASIR LAKSANA'],
        ['Kolom', 'Status', 'Format / Keterangan'],
        ['Kode / SKU', 'Opsional', 'Isi SKU atau Barcode produk (contoh: ATK-001 atau 8991234560012). Jika kosong, sistem membuat SKU otomatis.'],
        ['Nama Barang', 'WAJIB', 'Nama lengkap produk. Jika sudah ada nama produk yang sama di toko ini dan opsi Update dicentang, data akan diperbarui.'],
        ['Kategori', 'Opsional', 'Nama kategori (contoh: ATK, Kertas, Umum). Kategori baru akan otomatis dibuatkan per toko jika belum ada.'],
        ['Satuan', 'Opsional', 'Satuan dasar jual, misal: pcs, rim, pack, box, lusin, kg, btl. Default: pcs.'],
        ['Stok', 'Opsional', 'Angka stok bulat >= 0 (contoh: 120 atau format penjumlahan seperti 24+12).'],
        ['Harga Beli', 'Disarankan', 'Angka polos harga modal per satuan tanpa "Rp" atau titik ribuan teks (contoh: 42000).'],
        ['Harga Jual', 'WAJIB / Disarankan', 'Angka polos harga jual eceran per satuan (contoh: 52000).'],
        ['Harga Grosir', 'Opsional', 'Jika diisi, sistem memakai harga ini. Jika dikosongkan, sistem otomatis menghitung dari Modal + Margin Grosir (%).'],
        ['Min Qty Grosir', 'Opsional', 'Jumlah minimal pembelian untuk dapat harga grosir (contoh: 12). Default: 12.'],
        ['Harga Reseller', 'Opsional', 'Jika diisi, sistem memakai harga ini. Jika dikosongkan, sistem otomatis menghitung dari Modal + Margin Reseller (%).'],
        ['Catatan Penting', 'Info', 'Sheet "Panduan Pengisian" ini otomatis dilewati saat import. Anda bebas menambah sheet produk lain jika diperlukan.'],
    ];

    const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
    wsGuide['!cols'] = [
        { wch: 20 },
        { wch: 18 },
        { wch: 95 },
    ];

    XLSX.utils.book_append_sheet(wb, wsProducts, 'Template Produk');
    XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan Pengisian');

    return wb;
};

export const downloadProductImportTemplate = (
    filename: string = 'Template_Import_Produk_Laksana.xlsx'
): void => {
    const wb = buildProductImportTemplateWorkbook();
    XLSX.writeFile(wb, filename);
};
