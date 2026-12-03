'use client';

import React, { Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams as useNextSearchParams } from 'next/navigation';

/**
 * A component that safely uses useSearchParams inside a client component
 * This is an internal component used by SafeSearchParamsProvider
 */
function SearchParamsContent({ children }: { children: ReactNode }) {
  // IMPORTANT: do not call useSearchParams() here. This provider wraps the whole
  // site in the root layout, and calling the hook made every statically rendered
  // page (home, /stories, categories, about...) bail out to client-side rendering,
  // which shipped an empty HTML shell with no headline, links, content or ads for
  // crawlers. Components that really need search params call the hook themselves.
  return <>{children}</>;
}

/**
 * A client component that safely uses useSearchParams
 * This component should be used in place of direct useSearchParams calls
 *
 * @param props - Component props
 * @returns A component that safely uses useSearchParams
 */
export function SearchParamsProvider({
  children,
  fallback = <div>Loading...</div>
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return (
    <Suspense fallback={fallback}>
      <SearchParamsContent>
        {children}
      </SearchParamsContent>
    </Suspense>
  );
}

/**
 * A client component that safely uses useSearchParams and provides the search params to its children
 *
 * @param props - Component props
 * @returns A component that safely uses useSearchParams
 */
export function SafeSearchParamsProvider({
  children,
  fallback = <div>Loading...</div>
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  // This component is a client component that safely handles useSearchParams
  const [mounted, setMounted] = useState(false);

  // Use useEffect to ensure we're mounted on the client
  useEffect(() => {
    // Set a short timeout to ensure we don't get stuck in loading state
    const timer = setTimeout(() => {
      setMounted(true);
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  // Render children directly without the fallback to avoid getting stuck
  // This is a temporary fix to prevent the loading state from persisting
  return (
    <SearchParamsProvider fallback={null}>
      {children}
    </SearchParamsProvider>
  );
}

/**
 * A hook that safely uses useSearchParams
 * This hook should be used in place of direct useSearchParams calls
 *
 * IMPORTANT: This hook must be used inside a component wrapped with SafeSearchParamsProvider
 * or inside a component that is a child of SafeSearchParamsProvider
 *
 * @returns URLSearchParams object or null if not available
 */
export function useSafeSearchParams(): URLSearchParams | null {
  // Always call the hook unconditionally to follow React's rules of hooks
  // This will throw an error if not used inside a Client Component that's properly
  // wrapped in a Suspense boundary
  const nextSearchParams = useNextSearchParams();

  // Handle server-side rendering or cases where the hook returns null
  if (typeof window === 'undefined' || !nextSearchParams) {
    // Return an empty URLSearchParams object on the server
    return new URLSearchParams();
  }

  return nextSearchParams;
}

/**
 * A higher-order component (HOC) that wraps a component with SafeSearchParamsProvider
 * This ensures that the component has access to the search params and is properly
 * wrapped in a Suspense boundary
 *
 * @param Component - The component to wrap
 * @returns A wrapped component with SafeSearchParamsProvider
 */
export function withSafeSearchParams<P extends object>(
  Component: React.ComponentType<P & { searchParams: URLSearchParams }>
): React.FC<P> {
  // Define a client component that will be wrapped with SafeSearchParamsProvider
  function WithSafeSearchParams(props: P) {
    // Create a wrapper component that uses the search params
    function ComponentWithSearchParams() {
      // Get the search params from the URL
      const searchParams = useNextSearchParams();
      // Pass the search params to the wrapped component
      return <Component {...props} searchParams={searchParams || new URLSearchParams()} />;
    }

    // Wrap the component with SafeSearchParamsProvider to ensure proper Suspense boundary
    return (
      <SafeSearchParamsProvider>
        <ComponentWithSearchParams />
      </SafeSearchParamsProvider>
    );
  }

  // Add display name for debugging
  WithSafeSearchParams.displayName = `withSafeSearchParams(${Component.displayName || Component.name || 'Component'})`;

  return WithSafeSearchParams;
}
