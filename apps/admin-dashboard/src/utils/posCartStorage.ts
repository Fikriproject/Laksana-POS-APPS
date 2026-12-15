export type CartPriceTier = 'retail' | 'wholesale' | 'reseller';

export interface SyncableProductUnit {
    id?: string;
    product_id?: string;
    unit_name: string;
    conversion_factor: number;
    price: number;
    wholesale_price?: number | null;
    reseller_price?: number | null;
    barcode?: string | null;
}

export interface SyncableProduct {
    id: string;
    name: string;
    category_name: string;
    price: number;
    wholesale_price?: number | null;
    wholesale_min_qty?: number;
    reseller_price?: number | null;
    base_unit?: string;
    image_url: string;
    stock_quantity: number;
    sku?: string;
    units?: SyncableProductUnit[];
}

export interface SyncableCartItem {
    id: string;
    cartItemId: string;
    name: string;
    category_name: string;
    image_url: string;
    stock_quantity: number;
    sku?: string;
    unit_name: string;
    conversion_factor: number;
    price: number;
    base_retail_price: number;
    wholesale_price?: number | null;
    reseller_price?: number | null;
    wholesale_min_qty: number;
    price_tier: CartPriceTier;
    quantity: number;
    is_auto_wholesale?: boolean;
    available_units?: SyncableProductUnit[];
}

export interface PersistedPosDraft<TItem = SyncableCartItem> {
    cart: TItem[];
    activePriceTier: CartPriceTier;
    discountType: 'percent' | 'fixed';
    discountValue: number;
    taxRate: number;
    updatedAt: number;
}

export const POS_CART_DRAFT_PREFIX = 'laksana_pos_cart_draft_';
export const POS_CART_DRAFT_EVENT = 'pos-cart-draft-updated';

function getDraftKey(userId?: string | number | null): string {
    const scope = userId !== undefined && userId !== null && String(userId).trim() !== ''
        ? String(userId).trim()
        : 'default';
    return `${POS_CART_DRAFT_PREFIX}${scope}`;
}

function notifyDraftUpdated(): void {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(POS_CART_DRAFT_EVENT));
    }
}

/**
 * Loads the persisted POS cart draft for the current user from localStorage.
 */
export function loadPosDraft<TItem = SyncableCartItem>(
    userId?: string | number | null
): PersistedPosDraft<TItem> | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
        const raw = window.localStorage.getItem(getDraftKey(userId));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.cart)) return null;

        const tier: CartPriceTier =
            parsed.activePriceTier === 'wholesale' || parsed.activePriceTier === 'reseller'
                ? parsed.activePriceTier
                : 'retail';
        const discountType: 'percent' | 'fixed' =
            parsed.discountType === 'fixed' ? 'fixed' : 'percent';
        const discountValue = Number.isFinite(Number(parsed.discountValue))
            ? Math.max(0, Number(parsed.discountValue))
            : 0;
        const taxRate = Number.isFinite(Number(parsed.taxRate))
            ? Math.max(0, Number(parsed.taxRate))
            : 0;

        return {
            cart: parsed.cart,
            activePriceTier: tier,
            discountType,
            discountValue,
            taxRate,
            updatedAt: Number(parsed.updatedAt) || Date.now(),
        };
    } catch {
        return null;
    }
}

/**
 * Persists the active POS cart draft to localStorage, or clears it when empty and reset.
 */
export function savePosDraft<TItem = SyncableCartItem>(
    userId: string | number | null | undefined,
    draft: Omit<PersistedPosDraft<TItem>, 'updatedAt'>
): void {
    if (typeof window === 'undefined' || !window.localStorage) return;

    const isEmptyDefault =
        draft.cart.length === 0 &&
        draft.discountValue === 0 &&
        draft.taxRate === 0 &&
        draft.activePriceTier === 'retail';

    if (isEmptyDefault) {
        clearPosDraft(userId);
        return;
    }

    try {
        const payload: PersistedPosDraft<TItem> = {
            ...draft,
            updatedAt: Date.now(),
        };
        window.localStorage.setItem(getDraftKey(userId), JSON.stringify(payload));
        notifyDraftUpdated();
    } catch {
        // Ignore storage quota errors so POS checkout is never blocked
    }
}

/**
 * Clears the persisted POS cart draft for the given user.
 */
export function clearPosDraft(userId?: string | number | null): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        window.localStorage.removeItem(getDraftKey(userId));
        notifyDraftUpdated();
    } catch {
        // Ignore storage access errors
    }
}

/**
 * Clears all POS cart drafts on logout so another cashier never inherits stale items.
 */
export function clearAllPosDrafts(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        const keysToDelete: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
            const key = window.localStorage.key(i);
            if (key && key.startsWith(POS_CART_DRAFT_PREFIX)) {
                keysToDelete.push(key);
            }
        }
        keysToDelete.forEach((k) => window.localStorage.removeItem(k));
        notifyDraftUpdated();
    } catch {
        // Ignore storage access errors
    }
}

/**
 * Returns total item quantity stored in the active POS draft for badge indicators.
 */
export function getPosDraftItemCount(userId?: string | number | null): number {
    const draft = loadPosDraft(userId);
    if (!draft || draft.cart.length === 0) return 0;
    return draft.cart.reduce((sum, item) => sum + Math.max(0, Number(item.quantity) || 0), 0);
}

/**
 * Synchronizes cart items against the latest server product catalog so edits made on
 * the Products page (prices, wholesale/reseller tiers, units, names, stock) apply automatically
 * when the cashier returns to the POS terminal.
 */
export function syncCartWithProducts<
    TItem extends SyncableCartItem,
    TProduct extends SyncableProduct
>(
    cart: TItem[],
    products: TProduct[],
    tier: CartPriceTier,
    calculatePriceFn: (
        product: TProduct,
        unitName: string,
        quantity: number,
        priceTier: CartPriceTier
    ) => { price: number; isAutoWholesale: boolean }
): { nextCart: TItem[]; priceUpdatedCount: number; changed: boolean } {
    if (cart.length === 0 || products.length === 0) {
        return { nextCart: cart, priceUpdatedCount: 0, changed: false };
    }

    const productMap = new Map<string, TProduct>();
    for (const product of products) {
        productMap.set(String(product.id), product);
    }

    let priceUpdatedCount = 0;
    let changed = false;

    const nextCart = cart.map((item) => {
        const fresh = productMap.get(String(item.id));
        if (!fresh) return item;

        const matchedUnit = fresh.units?.find(
            (u) => u.unit_name.toLowerCase() === item.unit_name.toLowerCase()
        );
        const factor = matchedUnit ? matchedUnit.conversion_factor || 1 : 1;
        const { price: freshPrice, isAutoWholesale } = calculatePriceFn(
            fresh,
            item.unit_name,
            item.quantity,
            tier
        );

        const nextWholesale =
            fresh.wholesale_price !== null && fresh.wholesale_price !== undefined
                ? Number(fresh.wholesale_price)
                : null;
        const nextReseller =
            fresh.reseller_price !== null && fresh.reseller_price !== undefined
                ? Number(fresh.reseller_price)
                : null;
        const nextWholesaleMinQty = fresh.wholesale_min_qty || 12;
        const nextUnits = fresh.units || [];

        const priceChanged = Number(item.price) !== Number(freshPrice);
        if (priceChanged) {
            priceUpdatedCount += 1;
        }

        const itemChanged =
            priceChanged ||
            item.name !== fresh.name ||
            item.category_name !== fresh.category_name ||
            item.image_url !== fresh.image_url ||
            Number(item.stock_quantity) !== Number(fresh.stock_quantity) ||
            item.sku !== fresh.sku ||
            Number(item.conversion_factor) !== Number(factor) ||
            Number(item.base_retail_price) !== Number(fresh.price) ||
            item.wholesale_price !== nextWholesale ||
            item.reseller_price !== nextReseller ||
            item.wholesale_min_qty !== nextWholesaleMinQty ||
            Boolean(item.is_auto_wholesale) !== Boolean(isAutoWholesale) ||
            item.price_tier !== tier ||
            JSON.stringify(item.available_units || []) !== JSON.stringify(nextUnits);

        if (!itemChanged) {
            return item;
        }

        changed = true;
        return {
            ...item,
            name: fresh.name,
            category_name: fresh.category_name,
            image_url: fresh.image_url,
            stock_quantity: fresh.stock_quantity,
            sku: fresh.sku,
            conversion_factor: factor,
            price: freshPrice,
            base_retail_price: Number(fresh.price),
            wholesale_price: nextWholesale,
            reseller_price: nextReseller,
            wholesale_min_qty: nextWholesaleMinQty,
            price_tier: tier,
            is_auto_wholesale: isAutoWholesale,
            available_units: nextUnits,
        };
    });

    return { nextCart, priceUpdatedCount, changed };
}
