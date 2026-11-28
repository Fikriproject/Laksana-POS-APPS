export interface SearchableProductUnit {
    unit_name?: string;
    barcode?: string | null;
}

export interface SearchableProduct {
    name?: string;
    sku?: string;
    category_name?: string;
    barcode?: string | null;
    units?: SearchableProductUnit[];
}

const SYMBOL_REGEX = /[-_./'"\\,()[\]]/g;

/**
 * Mencocokkan produk dengan kata kunci pencarian secara konsisten di Kasir (POS) & Halaman Produk:
 * - Mendukung pencarian parsial mulai dari 1 karakter
 * - Mencari lintas Nama Barang, SKU, Kategori, Barcode utama, dan Barcode/Satuan bertingkat
 * - Kebal terhadap tanda strip (-), garis miring (/), titik (.), garis bawah (_), atau spasi (misal "p88" cocok "P-88")
 * - Mendukung multi-kata acak / tokenized search (misal "spidol merah" atau "joyko p88")
 */
export function matchesProductSearch(product: SearchableProduct, query: string): boolean {
    if (!query || !query.trim()) return true;

    const q = query.trim().toLowerCase();
    const name = (product.name || '').toLowerCase();
    const sku = (product.sku || '').toLowerCase();
    const cat = (product.category_name || '').toLowerCase();
    const barcode = (product.barcode || '').toLowerCase();
    const unitText = (product.units || [])
        .map((u) => `${u.barcode || ''} ${u.unit_name || ''}`.toLowerCase())
        .join(' ');

    // 1. Pencocokan langsung teks asli utuh (prioritas utama/paling cepat)
    if (
        name.includes(q) ||
        sku.includes(q) ||
        cat.includes(q) ||
        barcode.includes(q) ||
        (unitText && unitText.includes(q))
    ) {
        return true;
    }

    // 2. Normalisasi tanda strip (-) dan simbol lain
    const productRaw = `${name} ${sku} ${cat} ${barcode} ${unitText}`;
    const productNoSymbols = productRaw.replace(SYMBOL_REGEX, '');
    const productSpaceSymbols = productRaw.replace(SYMBOL_REGEX, ' ');
    const allProductText = `${productRaw} ${productNoSymbols} ${productSpaceSymbols}`;

    const qNoSymbols = q.replace(SYMBOL_REGEX, '');
    if (allProductText.includes(q) || (qNoSymbols && allProductText.includes(qNoSymbols))) {
        return true;
    }

    // 3. Pencocokan multi-kata cerdas (Tokenized Search dengan toleransi simbol)
    const tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length <= 1) {
        return qNoSymbols ? allProductText.includes(qNoSymbols) : false;
    }

    return tokens.every((token) => {
        const cleanTok = token.replace(SYMBOL_REGEX, '');
        return allProductText.includes(token) || (cleanTok && allProductText.includes(cleanTok));
    });
}
