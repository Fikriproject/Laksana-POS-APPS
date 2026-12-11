import { useAuth } from '../context/AuthContext';
import { formatRupiah } from '../utils/format';

interface Product {
    id: string;
    name: string;
    category_name: string;
    price: string | number;
    total_sold: string | number;
    image_url: string;
}

interface TopSellingProductsProps {
    products: Product[];
}

const TopSellingProducts = ({ products }: TopSellingProductsProps) => {
    const { user } = useAuth();

    const formatPrice = (price: string | number) => {
        return formatRupiah(Number(price));
    };

    return (
        <section className="bg-paper-2 rounded-xl border border-rule flex flex-col h-full overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-rule flex justify-between items-center">
                <div>
                    <h3 className="font-display text-base sm:text-lg font-medium text-ink">Produk Terlaris</h3>
                    <p className="text-xs text-muted mt-0.5">Penjualan produk paling diminati</p>
                </div>
                {(user?.role === 'admin' || user?.role === 'manager') && (
                    <a href="/reports" className="text-primary text-xs font-medium hover:underline inline-flex items-center gap-1">
                        <span>Lihat Semua</span>
                        <span className="material-symbols-outlined text-[16px]">chevron_right</span>
                    </a>
                )}
            </div>
            <div className="p-4 sm:p-5 flex flex-col divide-y divide-rule">
                {products.length === 0 ? (
                    <div className="text-center text-muted py-8 text-xs font-medium">
                        Belum ada data penjualan produk
                    </div>
                ) : (
                    products.map((product) => (
                        <div key={product.id} className="flex items-center gap-3 sm:gap-4 py-3 first:pt-1 last:pb-1">
                            <div className="size-11 rounded-lg bg-paper-3 border border-rule overflow-hidden shrink-0">
                                {product.image_url ? (
                                    <img
                                        src={product.image_url}
                                        alt={product.name}
                                        className="w-full h-full object-cover"
                                    />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center text-muted">
                                        <span className="material-symbols-outlined text-[20px]">package_2</span>
                                    </div>
                                )}
                            </div>
                            <div className="flex-1 min-w-0">
                                <h4 className="font-medium text-xs sm:text-sm text-ink truncate">{product.name}</h4>
                                <p className="text-xs text-muted mt-0.5">{product.category_name || 'Umum'}</p>
                            </div>
                            <div className="text-right shrink-0">
                                <p className="font-medium text-xs sm:text-sm text-ink num">{formatPrice(product.price)}</p>
                                <p className="text-xs text-success-ink font-medium num">{product.total_sold} terjual</p>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </section>
    );
};

export default TopSellingProducts;
