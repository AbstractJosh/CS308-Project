// Tells the rest of the page that the wishlist changed (Sezin, for Sidar's header count, SCRUM-151).
// The wishlist API answers the whole list after every change, so the count goes with the event.
// Sender: WishlistButton and WishlistPage call announceWishlist(products) after a change.
// Listener: useEffect(() => onWishlistChanged(setCount), []) gets the new count at once.
export const WISHLIST_CHANGED = 'crema:wishlist-changed';

export function announceWishlist(products) {
  window.dispatchEvent(new CustomEvent(WISHLIST_CHANGED, { detail: { count: products.length } }));
}

// Calls callback(count) on every change; returns the function that stops listening.
export function onWishlistChanged(callback) {
  const listener = (event) => callback(event.detail.count);
  window.addEventListener(WISHLIST_CHANGED, listener);
  return () => window.removeEventListener(WISHLIST_CHANGED, listener);
}
