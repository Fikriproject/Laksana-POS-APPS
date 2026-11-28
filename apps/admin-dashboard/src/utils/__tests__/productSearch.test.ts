import { describe, it, expect } from 'vitest';
import { matchesProductSearch, SearchableProduct } from '../productSearch';

describe('matchesProductSearch (Kasir & Produk shared search)', () => {
    const sampleProducts: SearchableProduct[] = [
        {
            name: 'Pensil Joyko P-88',
            sku: 'LM-6374',
            category_name: 'ATK',
            units: [{ unit_name: 'Lusin', barcode: '8991234567890' }]
        },
        {
            name: 'Spidol Snowman Permanent Merah',
            sku: 'SPD-MRH',
            category_name: 'Alat Tulis',
        },
        {
            name: 'Kertas HVS A4/70gr Sinar Dunia',
            sku: 'HVS.A4.70',
            category_name: 'Kertas & Buku',
        }
    ];

    it('supports 1-character search', () => {
        const res = sampleProducts.filter((p) => matchesProductSearch(p, 'j'));
        expect(res.map((p) => p.name)).toEqual(['Pensil Joyko P-88']);
    });

    it('matches hyphen, slash, and dot-stripped queries (p88, a470, p 88)', () => {
        expect(matchesProductSearch(sampleProducts[0], 'p88')).toBe(true);
        expect(matchesProductSearch(sampleProducts[0], 'p 88')).toBe(true);
        expect(matchesProductSearch(sampleProducts[0], 'lm6374')).toBe(true);
        expect(matchesProductSearch(sampleProducts[2], 'a470gr')).toBe(true);
        expect(matchesProductSearch(sampleProducts[2], 'hvsa470')).toBe(true);
    });

    it('supports multi-word tokenized search across fields', () => {
        expect(matchesProductSearch(sampleProducts[1], 'spidol merah')).toBe(true);
        expect(matchesProductSearch(sampleProducts[0], 'atk p88')).toBe(true);
        expect(matchesProductSearch(sampleProducts[1], 'spidol biru')).toBe(false);
    });

    it('matches category_name and unit barcodes', () => {
        expect(matchesProductSearch(sampleProducts[0], 'ATK')).toBe(true);
        expect(matchesProductSearch(sampleProducts[0], '8991234567890')).toBe(true);
        expect(matchesProductSearch(sampleProducts[0], 'lusin')).toBe(true);
    });
});
