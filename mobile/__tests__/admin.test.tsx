import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { AuthProvider } from '../src/context/AuthContext';
import { AdminScreen } from '../src/screens/AdminScreen';
import { setToken } from '../src/services/api';

const mockNav = { goBack: jest.fn(), navigate: jest.fn(), setOptions: jest.fn(), canGoBack: () => true };
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => mockNav }));

const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const adminUser = { id: 'a1', fullName: 'Admin', email: 'admin@x.com', role: 'admin', emailVerified: true };
const stats = { users: 18, owners: 5, activeListings: 7, pendingListings: 0, openReports: 0, newInquiries: 0, pendingBookings: 3, reviews: 4 };
const liveListing = {
  _id: 'p1', title: 'Sunrise PG', city: 'Indore', locality: 'Vijay Nagar', price: 9000, photos: [], status: 'active',
  createdAt: new Date().toISOString(), ownerId: { _id: 'o1', fullName: 'Host Ravi', email: 'ravi@x.com' },
};

describe('AdminScreen', () => {
  let fetchMock: jest.SpyInstance;
  afterEach(() => fetchMock.mockRestore());

  function serve(route: (url: string) => Promise<Response> | undefined) {
    fetchMock = jest.spyOn(global, 'fetch').mockImplementation((input: any) => {
      const url = String(input);
      if (url.includes('/auth/me')) return json(200, { user: adminUser });
      return route(url) || json(200, {});
    });
  }

  test('a failed load shows the reason and a retry instead of a blank screen', async () => {
    await setToken('T');
    let fail = true;
    serve((url) => {
      if (url.includes('/admin/stats')) return fail ? json(403, { message: 'Access denied' }) : json(200, stats);
      if (url.includes('/admin/listings')) return fail ? json(403, { message: 'Access denied' }) : json(200, { listings: [], total: 0 });
      return undefined;
    });
    await render(<AuthProvider><AdminScreen /></AuthProvider>);
    expect(await screen.findAllByText('Access denied')).toHaveLength(2); // stats + listings
    expect(screen.queryByText('No listings awaiting review')).toBeNull();

    fail = false;
    for (const b of screen.getAllByText('Try again')) await fireEvent.press(b);
    expect(await screen.findByText('Live listings')).toBeTruthy();
    expect(await screen.findByText('No listings awaiting review')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Access denied')).toBeNull());
  });

  test('an empty review queue points the admin to the live listings', async () => {
    await setToken('T');
    serve((url) => {
      if (url.includes('/admin/stats')) return json(200, stats);
      if (url.includes('/admin/listings?status=active')) return json(200, { listings: [liveListing], total: 1 });
      if (url.includes('/admin/listings')) return json(200, { listings: [], total: 0 });
      return undefined;
    });
    await render(<AuthProvider><AdminScreen /></AuthProvider>);
    await fireEvent.press(await screen.findByText('Show live listings'));
    expect(await screen.findByText('Sunrise PG')).toBeTruthy();
  });
});
