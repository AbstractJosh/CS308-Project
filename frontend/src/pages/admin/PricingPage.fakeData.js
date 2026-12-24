import { fakeProducts } from './ProductsPage.fakeData.js';

const startProducts = () =>
  fakeProducts.map((product) => ({ ...product, listPrice: product.price, discountPercent: 0 }));

let products = startProducts();

export function resetFakePricing() {
  products = startProducts();
}

export const fakePricingApi = {
  list: async () => ({ products: products.map((product) => ({ ...product })) }),
  setDiscount: async (id, discountPercent) => {
    const product = products.find((item) => item.id === id);
    if (!product) throw Object.assign(new Error('Product not found'), { status: 404 });
    product.discountPercent = discountPercent;
    product.price = Math.round(product.listPrice * (100 - discountPercent)) / 100;
    return { product: { ...product } };
  },
};
