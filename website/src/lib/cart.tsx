import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export interface CartItem {
  productId: string; // Strapi documentId
  slug: string;
  title: string;
  price: number;
  image?: string;
  quantity: number;
  /** 1 for digital items (one copy is enough); more for session products */
  maxQty?: number;
  /** buyer already said "yes, buy again" for an item they own */
  repurchaseConfirmed?: boolean;
}

interface CartContextValue {
  items: CartItem[];
  count: number;
  total: number;
  open: boolean;
  setOpen: (open: boolean) => void;
  add: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void;
  has: (productId: string) => boolean;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
}

const STORAGE_KEY = 'drobinna-cart-v1';
const CartContext = createContext<CartContextValue | null>(null);

function readStored(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed
          .filter((i) => i?.productId && i.quantity > 0)
          // carts saved before the one-per-order rule may hold more than allowed
          .map((i) => ({ ...i, quantity: Math.min(i.maxQty ?? 1, i.quantity) }))
      : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  // Load after mount (the server render has no localStorage)
  useEffect(() => {
    setItems(readStored());
    setLoaded(true);
    const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && setItems(readStored());
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      /* private mode: cart lasts for this page only */
    }
  }, [items, loaded]);

  const add = useCallback((item: Omit<CartItem, 'quantity'>, quantity = 1) => {
    setItems((prev) => {
      const max = item.maxQty ?? 1;
      const found = prev.find((i) => i.productId === item.productId);
      if (found) return prev.map((i) => (i.productId === item.productId ? { ...i, ...item, quantity: Math.min(max, i.quantity + quantity) } : i));
      return [...prev, { ...item, quantity: Math.min(max, quantity) }];
    });
    setOpen(true);
  }, []);

  const setQuantity = useCallback((productId: string, quantity: number) => {
    setItems((prev) =>
      quantity <= 0
        ? prev.filter((i) => i.productId !== productId)
        : prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.min(i.maxQty ?? 1, quantity) } : i))
    );
  }, []);

  const remove = useCallback((productId: string) => setItems((prev) => prev.filter((i) => i.productId !== productId)), []);
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      count: items.reduce((s, i) => s + i.quantity, 0),
      total: items.reduce((s, i) => s + i.price * i.quantity, 0),
      open,
      setOpen,
      add,
      has: (productId: string) => items.some((i) => i.productId === productId),
      setQuantity,
      remove,
      clear,
    }),
    [items, open, add, setQuantity, remove, clear]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
