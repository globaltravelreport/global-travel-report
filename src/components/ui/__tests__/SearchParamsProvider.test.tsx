import React from 'react';
import { render, screen } from '@testing-library/react';

const useSearchParamsMock = jest.fn();
jest.mock('next/navigation', () => ({
  useSearchParams: () => useSearchParamsMock(),
}));

import { SearchParamsProvider } from '../SearchParamsProvider';

describe('SearchParamsProvider', () => {
  it('renders children without calling useSearchParams (keeps pages server-rendered)', () => {
    render(
      <SearchParamsProvider fallback={null}>
        <p>page content</p>
      </SearchParamsProvider>
    );

    expect(screen.getByText('page content')).toBeTruthy();
    // Calling the hook here forced every static page to bail out to client-side
    // rendering, leaving crawlers with an empty HTML shell.
    expect(useSearchParamsMock).not.toHaveBeenCalled();
  });
});
