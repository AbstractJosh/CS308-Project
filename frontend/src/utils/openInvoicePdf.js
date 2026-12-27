import { tokenStore } from '../api/client.js';

export async function openInvoicePdf(invoice) {
  const tab = window.open('', '_blank');
  if (!tab) throw new Error('Allow pop-ups for this site to open invoices');

  try {
    const res = await fetch(`/api/invoices/${encodeURIComponent(invoice.id)}/pdf`, {
      headers: { Authorization: `Bearer ${tokenStore.get()}` },
    }).catch(() => {
      throw new Error('Cannot reach the server. Is the backend running?');
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Could not open the invoice (${res.status})`);
    }
    const url = URL.createObjectURL(await res.blob());
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (err) {
    tab.close();
    throw err;
  }
}
