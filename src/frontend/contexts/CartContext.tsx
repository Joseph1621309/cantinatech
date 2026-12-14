import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Product, ProductOption } from '../../shared/types.ts';

export interface CartItem {
  key: string;
  product: Product;
  quantity: number;
  selectedOptions: ProductOption[];
  notes: string;
}

interface CartContextValue {
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  isDrawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  addItem: (product: Product, quantity?: number, selectedOptions?: ProductOption[], notes?: string) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
}

const STORAGE_KEY = 'cantinatech_cart_draft_v1';
const CartContext = createContext<CartContextValue | null>(null);

function makeItemKey(productId: number, optionIds: number[], notes: string): string {
  const sorted = [...optionIds].sort((a, b) => a - b).join(',');
  return `${productId}:${sorted}:${notes.trim()}`;
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [isDrawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage quota errors
    }
  }, [items]);

  const addItem = useCallback(
    (product: Product, quantity = 1, selectedOptions: ProductOption[] = [], notes = '') => {
      if (!product.isAvailable) return;
      const key = makeItemKey(
        product.id,
        selectedOptions.map((o) => o.id),
        notes
      );
      setItems((prev) => {
        const existing = prev.find((i) => i.key === key);
        if (existing) {
          return prev.map((i) => (i.key === key ? { ...i, quantity: Math.min(50, i.quantity + quantity) } : i));
        }
        return [...prev, { key, product, quantity, selectedOptions, notes }];
      });
    },
    []
  );

  const updateQuantity = useCallback((key: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.key !== key));
      return;
    }
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: Math.min(50, quantity) } : i)));
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = Number(
    items
      .reduce((sum, i) => {
        const optSum = i.selectedOptions.reduce((oSum, o) => oSum + o.priceDelta, 0);
        const base = i.product.effectivePrice ?? i.product.price;
        return sum + Math.max(0.01, base + optSum) * i.quantity;
      }, 0)
      .toFixed(2)
  );

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        subtotal,
        isDrawerOpen,
        setDrawerOpen,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart deve ser usado dentro de CartProvider');
  return ctx;
}
