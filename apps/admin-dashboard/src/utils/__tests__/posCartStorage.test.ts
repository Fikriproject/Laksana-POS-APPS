import { describe, it, expect, beforeEach } from 'vitest';
import {
    loadPosDraft,
    savePosDraft,
    clearPosDraft,
    clearAllPosDrafts,
    getPosDraftItemCount,
    syncCartWithProducts,
    POS_CART_DRAFT_PREFIX,
    type SyncableCartItem,
    type SyncableProduct,
} from '../posCartStorage';

describe('posCartStorage', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('persists and restores draft cart scoped per user ID', () => {
        const sampleItem: SyncableCartItem = {
            id: 'prod-1',
            cartItemId: 'prod-1_pcs',
            name: 'Buku Tulis Sinar Dunia',
            category_name: 'ATK',
            image_url: '',
            stock_quantity: 50,
            unit_name: 'pcs',
            conversion_factor: 1,
            price: 4000,
            base_retail_price: 4000,
            wholesale_min_qty: 12,
            price_tier: 'retail',
            quantity: 3,
        };

        savePosDraft('cashier-1', {
            cart: [sampleItem],
            activePriceTier: 'retail',
            discountType: 'fixed',
            discountValue: 1000,
            taxRate: 0,
        });

        expect(getPosDraftItemCount('cashier-1')).toBe(3);
        expect(getPosDraftItemCount('cashier-2')).toBe(0);

        const loaded = loadPosDraft('cashier-1');
        expect(loaded?.cart).toHaveLength(1);
        expect(loaded?.cart[0].name).toBe('Buku Tulis Sinar Dunia');
        expect(loaded?.discountValue).toBe(1000);
        expect(loaded?.discountType).toBe('fixed');
    });

    it('clears storage when draft returns to empty defaults and on logout', () => {
        savePosDraft('cashier-1', {
            cart: [
                {
                    id: 'prod-1',
                    cartItemId: 'prod-1_pcs',
                    name: 'Pulpen',
                    category_name: 'ATK',
                    image_url: '',
                    stock_quantity: 20,
                    unit_name: 'pcs',
                    conversion_factor: 1,
                    price: 3000,
                    base_retail_price: 3000,
                    wholesale_min_qty: 12,
                    price_tier: 'retail',
                    quantity: 2,
                },
            ],
            activePriceTier: 'retail',
            discountType: 'percent',
            discountValue: 0,
            taxRate: 0,
        });

        expect(localStorage.getItem(`${POS_CART_DRAFT_PREFIX}cashier-1`)).not.toBeNull();

        savePosDraft('cashier-1', {
            cart: [],
            activePriceTier: 'retail',
            discountType: 'percent',
            discountValue: 0,
            taxRate: 0,
        });
        expect(localStorage.getItem(`${POS_CART_DRAFT_PREFIX}cashier-1`)).toBeNull();

        savePosDraft('cashier-2', {
            cart: [
                {
                    id: 'prod-2',
                    cartItemId: 'prod-2_pcs',
                    name: 'Spidol',
                    category_name: 'ATK',
                    image_url: '',
                    stock_quantity: 10,
                    unit_name: 'pcs',
                    conversion_factor: 1,
                    price: 8000,
                    base_retail_price: 8000,
                    wholesale_min_qty: 12,
                    price_tier: 'retail',
                    quantity: 1,
                },
            ],
            activePriceTier: 'retail',
            discountType: 'percent',
            discountValue: 0,
            taxRate: 0,
        });
        clearAllPosDrafts();
        expect(loadPosDraft('cashier-2')).toBeNull();
    });

    it('safely returns null when stored draft JSON is corrupted', () => {
        localStorage.setItem(`${POS_CART_DRAFT_PREFIX}cashier-1`, '{broken-json');
        expect(loadPosDraft('cashier-1')).toBeNull();
        clearPosDraft('cashier-1');
    });

    it('synchronizes cart items with updated catalog prices and names', () => {
        const initialCart: SyncableCartItem[] = [
            {
                id: 'prod-1',
                cartItemId: 'prod-1_pcs',
                name: 'Buku Lama',
                category_name: 'ATK',
                image_url: '',
                stock_quantity: 10,
                unit_name: 'pcs',
                conversion_factor: 1,
                price: 4000,
                base_retail_price: 4000,
                wholesale_min_qty: 12,
                price_tier: 'retail',
                quantity: 2,
            },
        ];

        const updatedCatalog: SyncableProduct[] = [
            {
                id: 'prod-1',
                name: 'Buku Revisi Harga',
                category_name: 'ATK',
                image_url: '',
                stock_quantity: 25,
                price: 5500,
                wholesale_price: 5000,
                wholesale_min_qty: 12,
            },
        ];

        const { nextCart, priceUpdatedCount, changed } = syncCartWithProducts(
            initialCart,
            updatedCatalog,
            'retail',
            (product, _unit, qty, tier) => {
                if (tier === 'retail' && product.wholesale_price && qty >= (product.wholesale_min_qty || 12)) {
                    return { price: Number(product.wholesale_price), isAutoWholesale: true };
                }
                return { price: Number(product.price), isAutoWholesale: false };
            }
        );

        expect(changed).toBe(true);
        expect(priceUpdatedCount).toBe(1);
        expect(nextCart[0].price).toBe(5500);
        expect(nextCart[0].base_retail_price).toBe(5500);
        expect(nextCart[0].name).toBe('Buku Revisi Harga');
        expect(nextCart[0].stock_quantity).toBe(25);
    });
});
