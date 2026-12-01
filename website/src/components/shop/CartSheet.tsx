import { useState } from "react";
import { Loader2, Minus, Plus, ShoppingCart, Trash2, Lock } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useCart } from "@/lib/cart";
import { checkoutProducts, formatNaira, goToPayment } from "@/lib/commerce";

export default function CartSheet() {
  const cart = useCart();
  const [step, setStep] = useState<"cart" | "details">("cart");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const close = (open: boolean) => {
    cart.setOpen(open);
    if (!open) {
      setStep("cart");
      setError("");
    }
  };

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await checkoutProducts(
        cart.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined }
      );
      // The cart is emptied on the success page, once payment is confirmed
      goToPayment(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed. Please try again.");
      setBusy(false);
    }
  };

  return (
    <Sheet open={cart.open} onOpenChange={close}>
      <SheetContent side="right" className="bg-background border-border w-full sm:max-w-md p-0 flex flex-col">
        <SheetTitle className="px-6 pt-6 pb-4 text-lg font-bold flex items-center gap-2">
          <ShoppingCart className="h-5 w-5 text-primary" /> Your cart
          {cart.count > 0 && <span className="text-sm font-normal text-muted-foreground">({cart.count})</span>}
        </SheetTitle>
        <Separator />

        {cart.items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center">
            <ShoppingCart className="h-10 w-10 text-muted-foreground" />
            <p className="text-muted-foreground">Your cart is empty.</p>
            <Button asChild variant="outline" onClick={() => close(false)}>
              <a href="/shop">Browse the shop</a>
            </Button>
          </div>
        ) : step === "cart" ? (
          <>
            <ul className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {cart.items.map((item) => (
                <li key={item.productId} className="flex gap-3">
                  {item.image && <img src={item.image} alt="" className="w-16 h-16 rounded-lg object-cover shrink-0" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm leading-snug">{item.title}</p>
                    <p className="text-primary text-sm font-semibold">{formatNaira(item.price)}</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Button variant="outline" size="icon" className="h-7 w-7" aria-label="Decrease quantity" onClick={() => cart.setQuantity(item.productId, item.quantity - 1)}>
                        <Minus className="h-3 w-3" />
                      </Button>
                      <span className="w-6 text-center text-sm">{item.quantity}</span>
                      <Button variant="outline" size="icon" className="h-7 w-7" aria-label="Increase quantity" onClick={() => cart.setQuantity(item.productId, item.quantity + 1)}>
                        <Plus className="h-3 w-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 ml-auto text-muted-foreground" aria-label={`Remove ${item.title}`} onClick={() => cart.remove(item.productId)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="border-t border-border px-6 py-5 space-y-4">
              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span className="text-primary">{formatNaira(cart.total)}</span>
              </div>
              <Button className="w-full" size="lg" onClick={() => setStep("details")}>
                Checkout
              </Button>
            </div>
          </>
        ) : (
          <form onSubmit={pay} className="flex-1 flex flex-col">
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              <p className="text-sm text-muted-foreground">Your download links are sent to this email straight after payment.</p>
              <div className="space-y-2">
                <Label htmlFor="cart-name">Full name *</Label>
                <Input id="cart-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoComplete="name" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cart-email">Email *</Label>
                <Input id="cart-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cart-phone">Phone (optional)</Label>
                <Input id="cart-phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} autoComplete="tel" />
              </div>
              {error && <p className="text-destructive text-sm">{error}</p>}
            </div>
            <div className="border-t border-border px-6 py-5 space-y-3">
              <div className="flex justify-between text-base font-semibold">
                <span>Total</span>
                <span className="text-primary">{formatNaira(cart.total)}</span>
              </div>
              <Button type="submit" className="w-full" size="lg" disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Lock className="h-4 w-4 mr-2" />}
                Pay {formatNaira(cart.total)}
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={() => setStep("cart")} disabled={busy}>
                Back to cart
              </Button>
              <p className="text-xs text-center text-muted-foreground">Secure payment by Paystack</p>
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
