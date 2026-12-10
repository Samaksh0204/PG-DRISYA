import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '../context/AppContext';
import { AdminPage } from '../pages/AdminPage';

const adminUser = { id: 'a1', fullName: 'Admin', email: 'admin@x.com', role: 'admin', emailVerified: true };
const stats = { users: 18, owners: 5, activeListings: 7, pendingListings: 0, openReports: 0, newInquiries: 0, pendingBookings: 3, reviews: 4 };
const liveListing = {
  _id: 'p1', title: 'Sunrise PG', city: 'Indore', locality: 'Vijay Nagar', price: 9000, photos: [], status: 'active',
  createdAt: new Date().toISOString(), ownerId: { _id: 'o1', fullName: 'Host Ravi', email: 'ravi@x.com' },
};

type Reply = [number, unknown];
function setup(route: (url: string) => Reply | undefined) {
  localStorage.setItem('drisya_token', 'T');
  window.location.hash = '#/admin';
  const calls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    calls.push(url);
    let res: Reply = route(url) || [200, {}];
    if (url.includes('/auth/me')) res = [200, { user: adminUser }];
    else if (url.includes('/notifications')) res = [200, { notifications: [], unreadCount: 0, total: 0, pages: 1 }];
    else if (url.includes('/favorites/ids')) res = [200, { ids: [] }];
    return new Response(JSON.stringify(res[1]), { status: res[0], headers: { 'Content-Type': 'application/json' } });
  });
  render(<AppProvider><AdminPage /></AppProvider>);
  return calls;
}

describe('AdminPage', () => {
  test('a failed load shows the reason and a retry instead of an empty dashboard', async () => {
    let fail = true;
    setup((url) => {
      if (url.includes('/admin/stats')) return fail ? [403, { message: 'Access denied' }] : [200, stats];
      if (url.includes('/admin/listings')) return fail ? [403, { message: 'Access denied' }] : [200, { listings: [], total: 0 }];
      return undefined;
    });
    expect(await screen.findAllByText('Access denied')).toHaveLength(2); // stats + listings
    expect(screen.queryByText(/No listings awaiting review/)).toBeNull();

    fail = false;
    for (const b of screen.getAllByRole('button', { name: /Try again/ })) await userEvent.click(b);
    expect(await screen.findByText('Live listings')).toBeInTheDocument();
    expect(await screen.findByText('No listings awaiting review')).toBeInTheDocument();
    expect(screen.queryByText('Access denied')).toBeNull();
  });

  test('an empty review queue points the admin to the live listings', async () => {
    const calls = setup((url) => {
      if (url.includes('/admin/stats')) return [200, stats];
      if (url.includes('/admin/listings?status=active')) return [200, { listings: [liveListing], total: 1 }];
      if (url.includes('/admin/listings')) return [200, { listings: [], total: 0 }];
      return undefined;
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Show live listings' }));
    expect(await screen.findByText('Sunrise PG')).toBeInTheDocument();
    expect(calls.some((u) => u.includes('/admin/listings?status=active'))).toBe(true);
    expect((screen.getByLabelText('Status filter') as HTMLSelectElement).value).toBe('active');
  });
});
